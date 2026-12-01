import crypto from 'crypto'
import { EncryptionService } from '@/services/EncryptionService'
import { getAuthSecret } from '@/lib/auth/secret'
import { ensureSeriesPublishingSchema } from '@/lib/database/migrateSeriesPublishing'
import {
  fetchYouTubeChannelProfileWithToken,
  refreshYouTubeTokensWithOAuthClient,
  type YouTubeTokens,
} from '@/lib/publish/youtubeClient'
import { Series, type SeriesEpisodeBlueprint } from '@/models/Series'
import { SeriesChannelBinding } from '@/models/SeriesChannelBinding'
import {
  SeriesPublishHandoff,
  type SeriesHandoffAction,
  type SeriesHandoffRecipientRole,
  type SeriesHandoffStatus,
} from '@/models/SeriesPublishHandoff'
import {
  buildSeriesJoinUrl,
  buildSeriesPremiereHubUrl,
  getSeriesPublishingConfig,
} from '@/lib/series/seriesPublishing'
import { buildFamilyShareAnnouncement } from '@/lib/series/seriesSubscribers'
import type {
  SeriesChapterTimestamp,
  SeriesPlaylistBinding,
  SeriesPublishingBranding,
  SeriesPublishingMode,
  YouTubePrivacyStatus,
} from '@/types/seriesPublishing'

export const DEFAULT_HANDOFF_TTL_DAYS = 14

export function isClientOAuthHandoffEnabled(): boolean {
  return process.env.SERIES_CLIENT_OAUTH_HANDOFF_ENABLED === 'true'
}

export function generateHandoffToken(): string {
  return crypto.randomBytes(32).toString('base64url')
}

export function hashHandoffToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex')
}

export interface SignedSeriesOAuthStatePayload {
  kind: 'series_handoff'
  seriesId: string
  handoffTokenHash: string
  returnTo: string
  redirectUri?: string
  openerOrigin?: string
  popup?: boolean
  exp: number
}

function signStateString(raw: string): string {
  return crypto.createHmac('sha256', getAuthSecret()).update(`yt-series-state|${raw}`).digest('hex')
}

export function signSeriesOAuthState(
  payload: Omit<SignedSeriesOAuthStatePayload, 'kind' | 'exp'>,
  now = Date.now(),
  ttlMs = 15 * 60 * 1000
): string {
  const full: SignedSeriesOAuthStatePayload = {
    kind: 'series_handoff',
    ...payload,
    exp: now + ttlMs,
  }
  const encodedBody = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url')
  const sig = signStateString(encodedBody)
  return Buffer.from(JSON.stringify({ kind: 'series_handoff', body: encodedBody, sig }), 'utf8').toString(
    'base64url'
  )
}

export function verifySeriesOAuthState(
  stateRaw: string | null | undefined,
  now = Date.now()
): SignedSeriesOAuthStatePayload | null {
  if (!stateRaw) return null
  try {
    const outer = JSON.parse(Buffer.from(stateRaw, 'base64url').toString('utf8')) as {
      kind?: string
      body?: string
      sig?: string
    }
    if (outer.kind !== 'series_handoff' || !outer.body || !outer.sig) return null
    const expectedSig = signStateString(outer.body)
    const a = Buffer.from(outer.sig)
    const b = Buffer.from(expectedSig)
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null

    const parsed = JSON.parse(
      Buffer.from(outer.body, 'base64url').toString('utf8')
    ) as SignedSeriesOAuthStatePayload
    if (parsed.kind !== 'series_handoff' || !parsed.seriesId || !parsed.handoffTokenHash) {
      return null
    }
    if (!Number.isFinite(parsed.exp) || now > parsed.exp) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export interface ClientDeliveryPayload {
  handoffStatus: SeriesHandoffStatus
  recipientRole: SeriesHandoffRecipientRole
  recipientName?: string
  allowedActions: SeriesHandoffAction[]
  expiresAt: string
  approvedAt?: string
  publishedAt?: string
  seriesTitle: string
  mode: SeriesPublishingMode
  branding?: SeriesPublishingBranding
  premiereHubUrl?: string
  joinCode?: string
  joinUrl?: string
  episode: {
    episodeId: string
    episodeNumber: number
    title: string
    logline?: string
    synopsis?: string
    thumbnailUrl?: string
    videoUrl?: string
    watchUrlsByLanguage?: Record<string, string>
    chapters?: SeriesChapterTimestamp[]
    packagedTitle: string
    packagedDescription: string
    packagedTags: string[]
    shareAnnouncement: string
    assignedPlaylistKeys: string[]
    youtube?: {
      videoId: string
      videoUrl: string
      privacyStatus: YouTubePrivacyStatus
      publishedAt: string
    }
  }
  playlists: Array<{
    key: string
    label: string
    category: SeriesPlaylistBinding['category']
    youtubePlaylistId?: string
    youtubePlaylistUrl?: string
    privacyStatus: YouTubePrivacyStatus
  }>
  defaultPrivacy: YouTubePrivacyStatus
  clientOAuthEnabled: boolean
  connectedChannel: {
    connected: boolean
    channelId?: string
    channelTitle?: string
    channelUrl?: string
    allowPmPublish?: boolean
  }
}

/**
 * Strict allowlist DTO builder for `/api/deliver/[handoffToken]`.
 * Never leaks `encrypted_credentials`, internal user/project IDs, or subscriber emails.
 */
export function buildClientDeliveryPayload(args: {
  handoff: {
    status: SeriesHandoffStatus
    recipient_role: SeriesHandoffRecipientRole
    recipient_name?: string | null
    allowed_actions: SeriesHandoffAction[]
    expires_at: Date | string
    approved_at?: Date | string | null
    published_at?: Date | string | null
    episode_id: string
    episode_number: number
  }
  seriesTitle: string
  seriesMetadata: Record<string, unknown> | null | undefined
  episodeBlueprint: Pick<SeriesEpisodeBlueprint, 'id' | 'episodeNumber' | 'title' | 'logline' | 'synopsis'>
  binding?: {
    external_channel_id: string
    external_channel_title: string
    external_channel_url?: string | null
    allow_pm_publish: boolean
    revoked_at?: Date | string | null
  } | null
  clientOAuthEnabled?: boolean
  appOrigin?: string
}): ClientDeliveryPayload {
  const publishing = getSeriesPublishingConfig(args.seriesMetadata, args.seriesTitle)
  const epRec = publishing.episodes[args.episodeBlueprint.id]
  const primaryLang = publishing.defaultLanguages[0] || 'en'
  const locMeta = epRec?.metadataByLanguage?.[primaryLang]
  const watchUrls = epRec?.watchUrlsByLanguage || {}
  const videoUrl = watchUrls[primaryLang] || Object.values(watchUrls)[0]

  const shareToken =
    args.seriesMetadata && typeof args.seriesMetadata.shareToken === 'string'
      ? args.seriesMetadata.shareToken
      : undefined
  const premiereHubUrl = publishing.premierePageEnabled
    ? buildSeriesPremiereHubUrl(shareToken, args.appOrigin)
    : undefined

  const joinCode =
    publishing.joinCode?.enabled && publishing.joinCode.code
      ? publishing.joinCode.code
      : undefined
  const joinUrl = joinCode
    ? buildSeriesJoinUrl(joinCode, {
        studioIntakeToken: publishing.joinCode?.studioIntakeToken,
        appOrigin: args.appOrigin,
      })
    : undefined

  const packagedTitle =
    locMeta?.title ||
    `${args.seriesTitle} · Ep. ${args.episodeBlueprint.episodeNumber}: ${args.episodeBlueprint.title}`
  const packagedDescription =
    locMeta?.youtubeDescription ||
    args.episodeBlueprint.synopsis ||
    args.episodeBlueprint.logline ||
    args.episodeBlueprint.title

  const shareAnnouncement =
    locMeta?.socialPostCopy ||
    buildFamilyShareAnnouncement({
      seriesTitle: args.seriesTitle,
      episodeNumber: args.episodeBlueprint.episodeNumber,
      episodeTitle: args.episodeBlueprint.title,
      mode: publishing.mode,
      watchUrl: premiereHubUrl ? `${premiereHubUrl}?ep=${args.episodeBlueprint.episodeNumber}` : undefined,
      youtubeUrl: epRec?.youtube?.videoUrl,
      joinCode,
      joinUrl,
    })

  const activeBinding = args.binding && !args.binding.revoked_at ? args.binding : null

  return {
    handoffStatus: args.handoff.status,
    recipientRole: args.handoff.recipient_role,
    recipientName: args.handoff.recipient_name || undefined,
    allowedActions: Array.isArray(args.handoff.allowed_actions)
      ? args.handoff.allowed_actions
      : ['preview', 'approve'],
    expiresAt: new Date(args.handoff.expires_at).toISOString(),
    approvedAt: args.handoff.approved_at
      ? new Date(args.handoff.approved_at).toISOString()
      : undefined,
    publishedAt: args.handoff.published_at
      ? new Date(args.handoff.published_at).toISOString()
      : undefined,
    seriesTitle: args.seriesTitle,
    mode: publishing.mode,
    branding: publishing.branding,
    premiereHubUrl,
    joinCode,
    joinUrl,
    episode: {
      episodeId: args.episodeBlueprint.id,
      episodeNumber: args.episodeBlueprint.episodeNumber,
      title: args.episodeBlueprint.title,
      logline: args.episodeBlueprint.logline,
      synopsis: args.episodeBlueprint.synopsis,
      thumbnailUrl: epRec?.thumbnailUrl,
      videoUrl,
      watchUrlsByLanguage: Object.keys(watchUrls).length > 0 ? watchUrls : undefined,
      chapters: epRec?.chapters,
      packagedTitle,
      packagedDescription,
      packagedTags: locMeta?.tags || [],
      shareAnnouncement,
      assignedPlaylistKeys:
        epRec?.assignedPlaylistKeys && epRec.assignedPlaylistKeys.length > 0
          ? epRec.assignedPlaylistKeys
          : ['all_chapters'],
      youtube: epRec?.youtube
        ? {
            videoId: epRec.youtube.videoId,
            videoUrl: epRec.youtube.videoUrl,
            privacyStatus: epRec.youtube.privacyStatus,
            publishedAt: epRec.youtube.publishedAt,
          }
        : undefined,
    },
    playlists: publishing.youtube.playlists.map((pl) => ({
      key: pl.key,
      label: pl.label,
      category: pl.category,
      youtubePlaylistId: pl.youtubePlaylistId,
      youtubePlaylistUrl: pl.youtubePlaylistUrl,
      privacyStatus: pl.privacyStatus,
    })),
    defaultPrivacy: publishing.youtube.defaultPrivacy,
    clientOAuthEnabled:
      args.clientOAuthEnabled !== undefined
        ? args.clientOAuthEnabled
        : isClientOAuthHandoffEnabled(),
    connectedChannel: activeBinding
      ? {
          connected: true,
          channelId: activeBinding.external_channel_id,
          channelTitle: activeBinding.external_channel_title,
          channelUrl: activeBinding.external_channel_url || undefined,
          allowPmPublish: activeBinding.allow_pm_publish,
        }
      : { connected: false },
  }
}

export async function findActiveHandoffByRawToken(rawToken: string): Promise<{
  handoff: SeriesPublishHandoff
  series: Series
  blueprint: SeriesEpisodeBlueprint
  binding: SeriesChannelBinding | null
} | null> {
  if (!rawToken?.trim()) return null
  await ensureSeriesPublishingSchema()

  const tokenHash = hashHandoffToken(rawToken)
  const handoff = await SeriesPublishHandoff.findOne({ where: { token_hash: tokenHash } })
  if (!handoff) return null
  if (handoff.status === 'revoked') return null
  if (new Date(handoff.expires_at).getTime() < Date.now()) {
    if (handoff.status !== 'expired') {
      await handoff.update({ status: 'expired' })
    }
    return null
  }

  const series = await Series.findByPk(handoff.series_id)
  if (!series) return null
  const blueprint = (series.episode_blueprints || []).find((ep) => ep.id === handoff.episode_id)
  if (!blueprint) return null

  const binding = await SeriesChannelBinding.findOne({
    where: { series_id: series.id, provider: 'youtube' },
  })

  return { handoff, series, blueprint, binding }
}

/**
 * Save or update a Series-scoped YouTube channel binding (encrypted via EncryptionService).
 */
export async function saveSeriesYouTubeChannelBinding(args: {
  seriesId: string
  tokens: YouTubeTokens
  stewardName?: string | null
  stewardEmail?: string | null
  allowPmPublish?: boolean
}): Promise<SeriesChannelBinding> {
  await ensureSeriesPublishingSchema()
  const profile = await fetchYouTubeChannelProfileWithToken(args.tokens.access_token)
  const channelId = profile?.id || 'connected-channel'
  const channelTitle = profile?.title || 'Family YouTube Channel'
  const channelUrl = profile?.customUrl
    ? `https://www.youtube.com/${profile.customUrl}`
    : profile?.id
      ? `https://www.youtube.com/channel/${profile.id}`
      : null

  const encrypted = EncryptionService.encrypt(JSON.stringify(args.tokens))
  const existing = await SeriesChannelBinding.findOne({
    where: { series_id: args.seriesId, provider: 'youtube' },
  })

  if (existing) {
    await existing.update({
      external_channel_id: channelId,
      external_channel_title: channelTitle,
      external_channel_url: channelUrl,
      steward_name: args.stewardName ?? existing.steward_name,
      steward_email: args.stewardEmail ?? existing.steward_email,
      allow_pm_publish: args.allowPmPublish ?? existing.allow_pm_publish,
      encrypted_credentials: encrypted,
      scopes: args.tokens.scope || existing.scopes,
      revoked_at: null,
    })
    return existing
  }

  return SeriesChannelBinding.create({
    series_id: args.seriesId,
    provider: 'youtube',
    owner_type: 'steward',
    steward_name: args.stewardName || null,
    steward_email: args.stewardEmail || null,
    external_channel_id: channelId,
    external_channel_title: channelTitle,
    external_channel_url: channelUrl,
    allow_pm_publish: Boolean(args.allowPmPublish),
    encrypted_credentials: encrypted,
    scopes: args.tokens.scope || null,
  })
}

export async function getValidSeriesYouTubeAccessToken(
  seriesId: string
): Promise<{ accessToken: string; binding: SeriesChannelBinding }> {
  await ensureSeriesPublishingSchema()
  const binding = await SeriesChannelBinding.findOne({
    where: { series_id: seriesId, provider: 'youtube' },
  })
  if (!binding || binding.revoked_at) {
    throw new Error('No active YouTube channel is connected to this series')
  }

  const decrypted = EncryptionService.decrypt(binding.encrypted_credentials)
  const stored = JSON.parse(decrypted) as YouTubeTokens
  if (!stored?.access_token && !stored?.refresh_token) {
    throw new Error('Connected YouTube credentials are invalid; please reconnect')
  }

  const { accessToken, updatedTokens } = await refreshYouTubeTokensWithOAuthClient(stored)
  if (updatedTokens.access_token !== stored.access_token) {
    await binding.update({
      encrypted_credentials: EncryptionService.encrypt(JSON.stringify(updatedTokens)),
    })
  }

  return { accessToken, binding }
}

export async function revokeSeriesChannelBinding(seriesId: string): Promise<boolean> {
  await ensureSeriesPublishingSchema()
  const binding = await SeriesChannelBinding.findOne({
    where: { series_id: seriesId, provider: 'youtube' },
  })
  if (!binding) return false
  await binding.update({
    encrypted_credentials: EncryptionService.encrypt(JSON.stringify({})),
    allow_pm_publish: false,
    revoked_at: new Date(),
  })
  return true
}

import crypto from 'crypto'
import type {
  PublicSeriesJoinResolution,
  SeriesChapterTimestamp,
  SeriesEpisodeLinkRef,
  SeriesEpisodePublicationRecord,
  SeriesMetadataContext,
  SeriesPlaylistBinding,
  SeriesPlaylistTaxonomy,
  SeriesPublishingConfig,
  SeriesPublishingMode,
  YouTubePrivacyStatus,
} from '@/types/seriesPublishing'
import type { SeriesEpisodeBlueprint } from '@/models/Series'

const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/**
 * Normalize a Series Join Code for case-insensitive matching and clean URLs.
 * Keeps uppercase A-Z, 0-9, and hyphens.
 */
export function normalizeSeriesJoinCode(raw: string | null | undefined): string {
  if (!raw) return ''
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32)
}

/**
 * Generate a human-friendly Series Join Code derived from the series title
 * (e.g., "The Anderson Family Stories" -> "ANDERSON-48K2").
 */
export function generateSeriesJoinCode(seriesTitle?: string | null): string {
  const stopWords = new Set(['the', 'a', 'an', 'our', 'my', 'family', 'series', 'stories', 'story'])
  const tokens = (seriesTitle || '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)

  const meaningful =
    tokens.find((t) => !stopWords.has(t.toLowerCase()) && t.length >= 3) ||
    tokens[0] ||
    'SERIES'

  const prefix = meaningful
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10) || 'SERIES'

  const bytes = crypto.randomBytes(4)
  let suffix = ''
  for (let i = 0; i < 4; i++) {
    suffix += JOIN_CODE_ALPHABET[bytes[i] % JOIN_CODE_ALPHABET.length]
  }

  return `${prefix}-${suffix}`
}

export function defaultPrivacyForMode(mode: SeriesPublishingMode): YouTubePrivacyStatus {
  return mode === 'creator_public' ? 'public' : 'unlisted'
}

/**
 * Build structured default playlist bindings for a Series taxonomy.
 * YouTube supports assigning one video to multiple playlists simultaneously,
 * so `all_chapters` acts as the master playlist alongside Branch or Era lists.
 */
export function buildDefaultPlaylistsForTaxonomy(
  seriesTitle: string,
  taxonomy: SeriesPlaylistTaxonomy,
  privacyStatus: YouTubePrivacyStatus = 'unlisted'
): SeriesPlaylistBinding[] {
  const cleanTitle = (seriesTitle || 'Series').trim()
  const master: SeriesPlaylistBinding = {
    key: 'all_chapters',
    label: taxonomy === 'family_branch' || taxonomy === 'time_period'
      ? `${cleanTitle} — All Chapters`
      : cleanTitle,
    category: 'master',
    description: `Complete ordered playlist for ${cleanTitle}.`,
    privacyStatus,
  }

  if (taxonomy === 'family_branch') {
    return [
      master,
      {
        key: 'grandparents',
        label: `${cleanTitle} — Grandparents`,
        category: 'branch',
        description: `Stories and memoirs from the grandparents generation of ${cleanTitle}.`,
        privacyStatus,
      },
      {
        key: 'parents',
        label: `${cleanTitle} — Parents`,
        category: 'branch',
        description: `Stories and memoirs from parents in ${cleanTitle}.`,
        privacyStatus,
      },
      {
        key: 'aunts_uncles',
        label: `${cleanTitle} — Aunts & Uncles`,
        category: 'branch',
        description: `Stories and memories from aunts and uncles in ${cleanTitle}.`,
        privacyStatus,
      },
      {
        key: 'siblings_cousins',
        label: `${cleanTitle} — Siblings & Cousins`,
        category: 'branch',
        description: `Chapters from siblings and cousins in ${cleanTitle}.`,
        privacyStatus,
      },
      {
        key: 'celebrations_tributes',
        label: `${cleanTitle} — Celebrations & Tributes`,
        category: 'branch',
        description: `Milestones, anniversaries, reunions, and tributes in ${cleanTitle}.`,
        privacyStatus,
      },
    ]
  }

  if (taxonomy === 'time_period') {
    return [
      master,
      {
        key: 'era_1930s_1950s',
        label: `${cleanTitle} — 1930s–1950s Roots`,
        category: 'era',
        description: `Early roots and memories from the 1930s through 1950s.`,
        privacyStatus,
      },
      {
        key: 'era_1960s_1970s',
        label: `${cleanTitle} — 1960s–1970s`,
        category: 'era',
        description: `Chapters spanning the 1960s and 1970s.`,
        privacyStatus,
      },
      {
        key: 'era_1980s_1990s',
        label: `${cleanTitle} — 1980s–1990s`,
        category: 'era',
        description: `Chapters spanning the 1980s and 1990s.`,
        privacyStatus,
      },
      {
        key: 'era_2000s_present',
        label: `${cleanTitle} — 2000s–Present`,
        category: 'era',
        description: `Recent chapters, milestones, and messages for future generations.`,
        privacyStatus,
      },
    ]
  }

  return [master]
}

export function createDefaultSeriesPublishingConfig(
  seriesTitle: string,
  mode: SeriesPublishingMode = 'creator_public'
): SeriesPublishingConfig {
  const defaultPrivacy = defaultPrivacyForMode(mode)
  const taxonomy: SeriesPlaylistTaxonomy = mode === 'family_legacy' ? 'family_branch' : 'single'
  return {
    mode,
    ownershipMode: mode === 'family_legacy' ? 'client_handoff' : 'creator_direct',
    premierePageEnabled: true,
    searchEngineNoIndex: mode === 'family_legacy',
    showUpcomingEpisodes: true,
    allowPublicSubscriptions: true,
    defaultLanguages: ['en'],
    youtube: {
      taxonomy,
      defaultPrivacy,
      categoryId: mode === 'family_legacy' ? '22' : '24', // 22 = People & Blogs, 24 = Entertainment
      playlists: buildDefaultPlaylistsForTaxonomy(seriesTitle, taxonomy, defaultPrivacy),
      autoBackfillEpisodeLinks: true,
      hypeCtaEnabled: mode === 'creator_public',
      syntheticMediaDisclosureReminder: true,
    },
    tiktok: {
      defaultMode: mode === 'family_legacy' ? 'draft_inbox' : 'direct_post',
    },
    episodes: {},
  }
}

/**
 * Safely extract and normalize `SeriesPublishingConfig` from a Series metadata object.
 */
export function getSeriesPublishingConfig(
  metadata: Record<string, unknown> | null | undefined,
  seriesTitle = 'Untitled Series'
): SeriesPublishingConfig {
  const raw =
    metadata && typeof metadata.publishing === 'object' && metadata.publishing !== null
      ? (metadata.publishing as Partial<SeriesPublishingConfig>)
      : null

  const mode: SeriesPublishingMode =
    raw?.mode === 'family_legacy' ||
    raw?.mode === 'creator_public' ||
    raw?.mode === 'brand_studio'
      ? raw.mode
      : 'creator_public'

  const defaults = createDefaultSeriesPublishingConfig(seriesTitle, mode)
  const rawYt = raw?.youtube

  const playlists =
    Array.isArray(rawYt?.playlists) && rawYt.playlists.length > 0
      ? rawYt.playlists
      : defaults.youtube.playlists

  return {
    ...defaults,
    ...(raw || {}),
    mode,
    youtube: {
      ...defaults.youtube,
      ...(rawYt || {}),
      playlists,
    },
    tiktok: {
      defaultMode:
        raw?.tiktok?.defaultMode ?? defaults.tiktok?.defaultMode ?? 'direct_post',
    },
    episodes:
      raw?.episodes && typeof raw.episodes === 'object' && !Array.isArray(raw.episodes)
        ? (raw.episodes as Record<string, SeriesEpisodePublicationRecord>)
        : {},
  }
}

export function mergeSeriesPublishingConfig(
  current: SeriesPublishingConfig,
  patch: Partial<SeriesPublishingConfig> & {
    applyTaxonomyPreset?: SeriesPlaylistTaxonomy
    seriesTitle?: string
  }
): SeriesPublishingConfig {
  const nextMode = patch.mode ?? current.mode
  const nextYoutube = {
    ...current.youtube,
    ...(patch.youtube || {}),
  }

  if (patch.applyTaxonomyPreset) {
    const presetLists = buildDefaultPlaylistsForTaxonomy(
      patch.seriesTitle || 'Series',
      patch.applyTaxonomyPreset,
      nextYoutube.defaultPrivacy
    )
    // Preserve any already-provisioned YouTube playlist IDs matching the same keys
    const existingByKey = new Map(current.youtube.playlists.map((p) => [p.key, p]))
    nextYoutube.taxonomy = patch.applyTaxonomyPreset
    nextYoutube.playlists = presetLists.map((item) => {
      const prev = existingByKey.get(item.key)
      return prev?.youtubePlaylistId
        ? {
            ...item,
            youtubePlaylistId: prev.youtubePlaylistId,
            youtubePlaylistUrl: prev.youtubePlaylistUrl,
          }
        : item
    })
  }

  const nextJoinCode =
    patch.joinCode !== undefined
      ? patch.joinCode
        ? {
            ...current.joinCode,
            ...patch.joinCode,
            code: normalizeSeriesJoinCode(patch.joinCode.code || current.joinCode?.code || ''),
          }
        : undefined
      : current.joinCode

  const nextEpisodes: Record<string, SeriesEpisodePublicationRecord> = {
    ...current.episodes,
  }
  if (patch.episodes) {
    for (const [epId, epRecord] of Object.entries(patch.episodes)) {
      nextEpisodes[epId] = {
        ...(current.episodes[epId] || {}),
        ...epRecord,
      }
    }
  }

  return {
    ...current,
    ...patch,
    mode: nextMode,
    joinCode: nextJoinCode,
    youtube: nextYoutube,
    facebook: patch.facebook !== undefined ? patch.facebook : current.facebook,
    tiktok: patch.tiktok ? { ...current.tiktok, ...patch.tiktok } : current.tiktok,
    branding: patch.branding ? { ...current.branding, ...patch.branding } : current.branding,
    bumpers: patch.bumpers ? { ...current.bumpers, ...patch.bumpers } : current.bumpers,
    episodes: nextEpisodes,
  }
}

export function buildSeriesJoinUrl(
  code: string,
  options?: { studioIntakeToken?: string; appOrigin?: string }
): string {
  const normalized = normalizeSeriesJoinCode(code)
  const origin = (
    options?.appOrigin ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'https://sceneflowai.studio'
  ).replace(/\/$/, '')

  if (options?.studioIntakeToken?.trim()) {
    return `${origin}/intake/${encodeURIComponent(options.studioIntakeToken.trim())}?seriesCode=${encodeURIComponent(normalized)}`
  }
  return `${origin}/join/${encodeURIComponent(normalized)}`
}

export function buildSeriesPremiereHubUrl(
  shareToken: string | null | undefined,
  appOrigin?: string
): string | undefined {
  const cleanToken = shareToken?.trim()
  if (!cleanToken) return undefined
  const origin = (
    appOrigin ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'https://sceneflowai.studio'
  ).replace(/\/$/, '')
  return `${origin}/s/series/${encodeURIComponent(cleanToken)}`
}

/**
 * Extract deterministic chapter timestamps (`{ startSec, label }`) from a
 * Project's metadata (rendered scene durations + script headings).
 */
export function resolveEpisodeChaptersFromProjectMetadata(
  projectMetadata: Record<string, unknown> | null | undefined
): SeriesChapterTimestamp[] {
  if (!projectMetadata || typeof projectMetadata !== 'object') return []

  const visionPhase = projectMetadata.visionPhase as Record<string, unknown> | undefined
  const scriptObj =
    (visionPhase?.script as Record<string, unknown> | undefined) ||
    (projectMetadata.script as Record<string, unknown> | undefined)
  const rawScenes = Array.isArray(scriptObj?.scenes)
    ? (scriptObj.scenes as Array<Record<string, unknown>>)
    : Array.isArray(projectMetadata.scenes)
      ? (projectMetadata.scenes as Array<Record<string, unknown>>)
      : []

  if (rawScenes.length === 0) return []

  const productionState =
    (visionPhase?.sceneProductionState as Record<string, Record<string, unknown>> | undefined) ||
    (projectMetadata.sceneProductionState as Record<string, Record<string, unknown>> | undefined) ||
    {}

  const chapters: SeriesChapterTimestamp[] = []
  let cursorSec = 0

  for (let idx = 0; idx < rawScenes.length; idx++) {
    const scene = rawScenes[idx]
    const sceneId =
      typeof scene.sceneId === 'string'
        ? scene.sceneId
        : typeof scene.id === 'string'
          ? scene.id
          : `scene-${idx + 1}`

    const rawLabel =
      (typeof scene.chapterTitle === 'string' && scene.chapterTitle.trim()) ||
      (typeof scene.title === 'string' && scene.title.trim()) ||
      (typeof scene.heading === 'string' && scene.heading.trim()) ||
      `Scene ${idx + 1}`

    // Strip standard screenplay prefixes (INT. / EXT.) for viewer-friendly chapter labels
    const cleanLabel = rawLabel
      .replace(/^(?:INT\.\/EXT\.|EXT\.\/INT\.|INT\.|EXT\.)\s*/i, '')
      .replace(/\s*-\s*(?:DAY|NIGHT|DAWN|DUSK|CONTINUOUS|LATER)\s*$/i, '')
      .trim() || `Scene ${idx + 1}`

    chapters.push({
      startSec: Math.round(cursorSec),
      label: cleanLabel.slice(0, 80),
    })

    // Determine scene duration from rendered production segments first, then scene duration fields
    let sceneDurationSec = 0
    const prod = productionState[sceneId] || productionState[String(idx + 1)]
    if (prod && Array.isArray(prod.segments)) {
      for (const seg of prod.segments as Array<Record<string, unknown>>) {
        const dur =
          typeof seg.actualDuration === 'number'
            ? seg.actualDuration
            : typeof seg.duration === 'number'
              ? seg.duration
              : typeof seg.endTime === 'number' && typeof seg.startTime === 'number'
                ? Math.max(0, seg.endTime - seg.startTime)
                : 0
        sceneDurationSec += Math.max(0, dur)
      }
    }

    if (sceneDurationSec <= 0) {
      const explicitDur =
        typeof scene.durationSec === 'number'
          ? scene.durationSec
          : typeof scene.duration === 'number'
            ? scene.duration
            : typeof scene.estimatedDuration === 'number'
              ? scene.estimatedDuration
              : 0
      sceneDurationSec = explicitDur > 0 ? explicitDur : 30
    }

    cursorSec += sceneDurationSec
  }

  return chapters
}

/**
 * Build Series navigation & publishing context for a specific episode
 * (Prev/Next published episode links, assigned YouTube playlists, Join Code, Premiere Hub URL).
 */
export function buildSeriesEpisodeNavigationContext(args: {
  seriesTitle: string
  metadata: Record<string, unknown> | null | undefined
  episodeBlueprints: SeriesEpisodeBlueprint[]
  episodeId: string
  chapters?: SeriesChapterTimestamp[]
  appOrigin?: string
}): SeriesMetadataContext | null {
  const blueprints = [...(args.episodeBlueprints || [])].sort(
    (a, b) => a.episodeNumber - b.episodeNumber
  )
  const targetIdx = blueprints.findIndex((ep) => ep.id === args.episodeId)
  if (targetIdx < 0) return null

  const targetEp = blueprints[targetIdx]
  const publishing = getSeriesPublishingConfig(args.metadata, args.seriesTitle)
  const epRecord = publishing.episodes[targetEp.id]

  const resolveEpisodeLink = (ep?: SeriesEpisodeBlueprint): SeriesEpisodeLinkRef | undefined => {
    if (!ep) return undefined
    const rec = publishing.episodes[ep.id]
    const url =
      rec?.youtube?.videoUrl ||
      (rec?.watchUrlsByLanguage ? Object.values(rec.watchUrlsByLanguage)[0] : undefined)
    if (!url) return undefined
    return {
      episodeNumber: ep.episodeNumber,
      title: ep.title,
      url,
    }
  }

  const assignedKeys = new Set(
    epRecord?.assignedPlaylistKeys && epRecord.assignedPlaylistKeys.length > 0
      ? epRecord.assignedPlaylistKeys
      : ['all_chapters']
  )

  const playlists = publishing.youtube.playlists
    .filter((pl) => Boolean(pl.youtubePlaylistUrl) && (assignedKeys.has(pl.key) || pl.category === 'master'))
    .map((pl) => ({ label: pl.label, url: pl.youtubePlaylistUrl! }))

  const shareToken =
    args.metadata && typeof args.metadata.shareToken === 'string'
      ? args.metadata.shareToken
      : undefined
  const premiereHubUrl = publishing.premierePageEnabled
    ? buildSeriesPremiereHubUrl(shareToken, args.appOrigin)
    : undefined

  const joinEnabled = Boolean(publishing.joinCode?.enabled && publishing.joinCode.code)
  const joinCode = joinEnabled ? normalizeSeriesJoinCode(publishing.joinCode!.code) : undefined
  const joinUrl = joinCode
    ? buildSeriesJoinUrl(joinCode, {
        studioIntakeToken: publishing.joinCode?.studioIntakeToken,
        appOrigin: args.appOrigin,
      })
    : undefined

  return {
    seriesTitle: args.seriesTitle,
    episodeNumber: targetEp.episodeNumber,
    totalEpisodes: blueprints.length,
    publishingMode: publishing.mode,
    playlists: playlists.length > 0 ? playlists : undefined,
    previousEpisode: resolveEpisodeLink(blueprints[targetIdx - 1]),
    nextEpisode: resolveEpisodeLink(blueprints[targetIdx + 1]),
    chapters: args.chapters && args.chapters.length > 0 ? args.chapters : epRecord?.chapters,
    premiereHubUrl,
    joinCode,
    joinUrl,
    joinCtaText: publishing.joinCode?.customCtaText,
    dedicationFooter: publishing.dedicationFooter,
    studioName: publishing.branding?.studioName,
  }
}

/**
 * Build the safe public DTO returned by `GET /api/series/join/[code]`.
 * Strips all internal IDs, emails, and OAuth data.
 */
export function buildPublicSeriesJoinResolution(args: {
  seriesTitle: string
  metadata: Record<string, unknown> | null | undefined
  appOrigin?: string
}): PublicSeriesJoinResolution | null {
  const publishing = getSeriesPublishingConfig(args.metadata, args.seriesTitle)
  if (!publishing.joinCode?.enabled || !publishing.joinCode.code) {
    return null
  }

  const code = normalizeSeriesJoinCode(publishing.joinCode.code)
  if (!code) return null

  const shareToken =
    args.metadata && typeof args.metadata.shareToken === 'string'
      ? args.metadata.shareToken
      : undefined

  return {
    code,
    seriesTitle: args.seriesTitle,
    mode: publishing.mode,
    studioName: publishing.branding?.studioName,
    logoUrl: publishing.branding?.logoUrl,
    accentColor: publishing.branding?.accentColor,
    customCtaText: publishing.joinCode.customCtaText,
    studioIntakeToken: publishing.joinCode.studioIntakeToken,
    intakeUrl: buildSeriesJoinUrl(code, {
      studioIntakeToken: publishing.joinCode.studioIntakeToken,
      appOrigin: args.appOrigin,
    }),
    premiereHubUrl: publishing.premierePageEnabled
      ? buildSeriesPremiereHubUrl(shareToken, args.appOrigin)
      : undefined,
    playlists: publishing.youtube.playlists.map((p) => ({
      key: p.key,
      label: p.label,
      category: p.category,
    })),
  }
}

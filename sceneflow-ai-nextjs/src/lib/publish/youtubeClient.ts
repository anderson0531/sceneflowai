/**
 * YouTube OAuth + upload client for SceneFlow Publish.
 *
 * Multi-Language Audio (MLA):
 * - Requires channel advanced-features access (YouTube rolls out gradually).
 * - OAuth scope `youtube.force-ssl` is required for audiotracks API.
 * - Users who connected before MLA support must reconnect to grant the new scope.
 */
import { OAuth2Client } from 'google-auth-library'
import { EncryptionService } from '@/services/EncryptionService'
import type UserIntegrationModel from '@/models/UserIntegration'

async function getUserIntegrationModel(): Promise<typeof UserIntegrationModel> {
  const mod = await import('@/models/UserIntegration')
  return mod.default
}

const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.force-ssl',
]

export type YouTubeTokens = {
  access_token: string
  refresh_token?: string
  expiry_date?: number
  scope?: string
  token_type?: string
}

export interface YouTubeChannelProfile {
  id: string
  title: string
  customUrl?: string
  thumbnailUrl?: string
}

export interface YouTubeVideoLocalizationEntry {
  title: string
  description: string
}

/** Registered on the Google OAuth web client. The publish callback remains an alias. */
export const YOUTUBE_OAUTH_CALLBACK_PATH = '/api/auth/callback/youtube'

function trimEnv(value: string | undefined): string {
  return value?.trim().replace(/^["']|["']$/g, '').trim() || ''
}

function normalizeStudioOrigin(origin: string): string {
  const cleaned = origin.trim().replace(/\/$/, '')
  if (/^https:\/\/www\.sceneflowai\.studio$/i.test(cleaned)) {
    return 'https://sceneflowai.studio'
  }
  return cleaned
}

/**
 * Parse a Google Cloud Console OAuth client JSON payload (`{"web":{...}}`, `{"installed":{...}}`,
 * or flat `{client_id, client_secret}`) into `{ clientId, clientSecret }`.
 */
export function parseGoogleOAuthClientJson(
  raw: string | undefined | null
): { clientId: string; clientSecret: string } | null {
  const text = raw?.trim()
  if (!text || !text.startsWith('{')) return null
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>
    const container =
      (parsed.web as Record<string, unknown> | undefined) ||
      (parsed.installed as Record<string, unknown> | undefined) ||
      parsed
    const clientId = trimEnv(
      (container.client_id as string | undefined) || (container.clientId as string | undefined)
    )
    const clientSecret = trimEnv(
      (container.client_secret as string | undefined) ||
        (container.clientSecret as string | undefined)
    )
    if (clientId && clientSecret) {
      return { clientId, clientSecret }
    }
  } catch {
    // Not valid JSON
  }
  return null
}

function lookupEnvTrimmedKey(targetKeys: readonly string[]): string {
  const upperTargets = new Set(targetKeys.map((k) => k.toUpperCase()))
  for (const [rawKey, rawVal] of Object.entries(process.env)) {
    if (upperTargets.has(rawKey.trim().toUpperCase())) {
      const val = trimEnv(rawVal)
      if (val) return val
    }
  }
  return ''
}

/** Public site first. VERCEL_URL is the deployment host and is not a registered callback. */
function youtubeAppBaseUrl(): string {
  const explicit =
    trimEnv(process.env.NEXT_PUBLIC_APP_URL) || trimEnv(process.env.NEXTAUTH_URL)
  if (explicit) return normalizeStudioOrigin(explicit)
  const vercel = trimEnv(process.env.VERCEL_URL).replace(/^https?:\/\//, '')
  if (vercel) return `https://${vercel}`
  return 'http://localhost:3000'
}

/**
 * Callback Google must send the user back to.
 * An explicit redirect wins. Otherwise use the host the connect click came from
 * (normalizing www.sceneflowai.studio to sceneflowai.studio), then the public app URL,
 * then the deployment host.
 */
export function youtubeRedirectUri(requestOrigin?: string): string {
  const explicit = trimEnv(process.env.GOOGLE_OAUTH_REDIRECT_URI)
  if (explicit) return explicit
  const origin = requestOrigin?.trim().replace(/\/$/, '')
  if (
    origin &&
    /^https?:\/\//i.test(origin) &&
    (origin.endsWith(YOUTUBE_OAUTH_CALLBACK_PATH) ||
      origin.endsWith('/api/publish/youtube/callback'))
  ) {
    return origin
  }
  const base =
    origin && /^https?:\/\//i.test(origin)
      ? normalizeStudioOrigin(origin)
      : youtubeAppBaseUrl()
  return `${base}${YOUTUBE_OAUTH_CALLBACK_PATH}`
}

const CLIENT_ID_ENV_KEYS = [
  'GOOGLE_OAUTH_CLIENT_ID',
  'GOOGLE_CLIENT_ID',
  'YOUTUBE_OAUTH_CLIENT_ID',
  'YOUTUBE_CLIENT_ID',
  'AUTH_GOOGLE_ID',
  'NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID',
  'NEXT_PUBLIC_GOOGLE_CLIENT_ID',
] as const

const CLIENT_SECRET_ENV_KEYS = [
  'GOOGLE_OAUTH_CLIENT_SECRET',
  'GOOGLE_CLIENT_SECRET',
  'YOUTUBE_OAUTH_CLIENT_SECRET',
  'YOUTUBE_CLIENT_SECRET',
  'AUTH_GOOGLE_SECRET',
] as const

const CLIENT_JSON_ENV_KEYS = [
  'GOOGLE_OAUTH_CREDENTIALS_JSON',
  'YOUTUBE_OAUTH_CREDENTIALS_JSON',
  'GOOGLE_CLIENT_SECRET_JSON',
] as const

export function youtubeOAuthCredentials(): { clientId: string; clientSecret: string } {
  const jsonPayload =
    trimEnv(process.env.GOOGLE_OAUTH_CREDENTIALS_JSON) ||
    trimEnv(process.env.YOUTUBE_OAUTH_CREDENTIALS_JSON) ||
    trimEnv(process.env.GOOGLE_CLIENT_SECRET_JSON) ||
    lookupEnvTrimmedKey(CLIENT_JSON_ENV_KEYS)
  const fromJson =
    parseGoogleOAuthClientJson(jsonPayload) ||
    parseGoogleOAuthClientJson(process.env.GOOGLE_OAUTH_CLIENT_ID) ||
    parseGoogleOAuthClientJson(process.env.GOOGLE_OAUTH_CLIENT_SECRET)
  if (fromJson) return fromJson

  const clientId =
    trimEnv(process.env.GOOGLE_OAUTH_CLIENT_ID) ||
    trimEnv(process.env.GOOGLE_CLIENT_ID) ||
    trimEnv(process.env.YOUTUBE_OAUTH_CLIENT_ID) ||
    trimEnv(process.env.YOUTUBE_CLIENT_ID) ||
    trimEnv(process.env.AUTH_GOOGLE_ID) ||
    trimEnv(process.env.NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID) ||
    trimEnv(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID) ||
    lookupEnvTrimmedKey(CLIENT_ID_ENV_KEYS)
  const clientSecret =
    trimEnv(process.env.GOOGLE_OAUTH_CLIENT_SECRET) ||
    trimEnv(process.env.GOOGLE_CLIENT_SECRET) ||
    trimEnv(process.env.YOUTUBE_OAUTH_CLIENT_SECRET) ||
    trimEnv(process.env.YOUTUBE_CLIENT_SECRET) ||
    trimEnv(process.env.AUTH_GOOGLE_SECRET) ||
    lookupEnvTrimmedKey(CLIENT_SECRET_ENV_KEYS)
  if (!clientId || !clientSecret) {
    throw new Error(
      'YouTube OAuth is not configured (GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET)'
    )
  }
  return { clientId, clientSecret }
}

let userIntegrationTableEnsured = false
async function ensureUserIntegrationTable(): Promise<typeof UserIntegrationModel> {
  const UserIntegration = await getUserIntegrationModel()
  if (userIntegrationTableEnsured) return UserIntegration
  try {
    await UserIntegration.sync({ force: false })
    userIntegrationTableEnsured = true
  } catch (err) {
    console.warn('[YouTube OAuth] UserIntegration table sync check failed:', err)
  }
  return UserIntegration
}

export async function saveYouTubeOAuthClientConfig(
  userId: string,
  creds: { clientId: string; clientSecret: string }
): Promise<void> {
  const clientId = trimEnv(creds.clientId)
  const clientSecret = trimEnv(creds.clientSecret)
  if (!clientId || !clientSecret) {
    throw new Error('Both Google OAuth Client ID and Client Secret are required.')
  }
  const UserIntegration = await ensureUserIntegrationTable()
  const encrypted = EncryptionService.encrypt(JSON.stringify({ clientId, clientSecret }))
  const [row] = await UserIntegration.findOrCreate({
    where: { user_id: userId, provider: 'youtube_oauth_app' },
    defaults: {
      user_id: userId,
      provider: 'youtube_oauth_app',
      encrypted_credentials: encrypted,
      is_valid: true,
    },
  })
  if (row) {
    await row.update({ encrypted_credentials: encrypted, is_valid: true })
  }
}

/**
 * Load SceneFlow's platform-wide Google OAuth Web Client credentials when set via
 * Admin Settings (fallback when GOOGLE_OAUTH_CLIENT_ID / SECRET env vars are not present).
 * Never per-user: end users only authorize their own YouTube channel against SceneFlow's OAuth app.
 */
export async function loadYouTubeOAuthClientConfig(
  _unusedUserId?: string
): Promise<{ clientId: string; clientSecret: string } | null> {
  try {
    const UserIntegration = await ensureUserIntegrationTable()
    const row = await UserIntegration.findOne({
      where: { provider: 'youtube_oauth_app', is_valid: true },
      order: [['updated_at', 'DESC']],
    })
    if (!row) return null
    const raw = EncryptionService.decrypt(row.encrypted_credentials)
    const parsed = JSON.parse(raw) as { clientId?: string; clientSecret?: string }
    const clientId = trimEnv(parsed.clientId)
    const clientSecret = trimEnv(parsed.clientSecret)
    if (clientId && clientSecret) {
      return { clientId, clientSecret }
    }
    return null
  } catch {
    return null
  }
}

export async function getYouTubeOAuthPlatformSource(): Promise<'env' | 'admin_db' | 'none'> {
  try {
    youtubeOAuthCredentials()
    return 'env'
  } catch {
    const stored = await loadYouTubeOAuthClientConfig()
    return stored ? 'admin_db' : 'none'
  }
}

export async function resolveYouTubeOAuthCredentials(
  _unusedUserId?: string
): Promise<{ clientId: string; clientSecret: string }> {
  try {
    return youtubeOAuthCredentials()
  } catch (envErr) {
    const stored = await loadYouTubeOAuthClientConfig()
    if (stored) return stored
    throw envErr
  }
}

export async function isYouTubeOAuthConfigured(_unusedUserId?: string): Promise<boolean> {
  try {
    await resolveYouTubeOAuthCredentials()
    return true
  } catch {
    return false
  }
}

function getOAuthClient(
  requestOrigin?: string,
  credentialsOverride?: { clientId: string; clientSecret: string }
): OAuth2Client {
  const { clientId, clientSecret } = credentialsOverride ?? youtubeOAuthCredentials()
  return new OAuth2Client(clientId, clientSecret, youtubeRedirectUri(requestOrigin))
}

export function getYouTubeAuthUrl(
  state: string,
  requestOrigin?: string,
  credentialsOverride?: { clientId: string; clientSecret: string }
): string {
  const client = getOAuthClient(requestOrigin, credentialsOverride)
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: true,
    scope: YOUTUBE_SCOPES,
    state,
  })
}

export async function exchangeYouTubeCode(
  code: string,
  requestOrigin?: string,
  userId?: string
): Promise<YouTubeTokens> {
  const creds = await resolveYouTubeOAuthCredentials(userId)
  const client = getOAuthClient(requestOrigin, creds)
  const { tokens } = await client.getToken(code)
  return tokens as YouTubeTokens
}

export async function saveYouTubeTokens(userId: string, tokens: YouTubeTokens): Promise<void> {
  const UserIntegration = await ensureUserIntegrationTable()
  const existing = await loadYouTubeTokens(userId).catch(() => null)
  const merged: YouTubeTokens = {
    ...(existing || {}),
    ...tokens,
    refresh_token: tokens.refresh_token || existing?.refresh_token,
  }
  const encrypted = EncryptionService.encrypt(JSON.stringify(merged))
  const [row] = await UserIntegration.findOrCreate({
    where: { user_id: userId, provider: 'youtube' },
    defaults: {
      user_id: userId,
      provider: 'youtube',
      encrypted_credentials: encrypted,
      is_valid: true,
    },
  })
  if (row) {
    await row.update({ encrypted_credentials: encrypted, is_valid: true })
  }
}

export async function disconnectYouTubeAccount(userId: string): Promise<void> {
  const UserIntegration = await ensureUserIntegrationTable()
  const row = await UserIntegration.findOne({
    where: { user_id: userId, provider: 'youtube' },
  })
  if (row) {
    await row.update({
      encrypted_credentials: EncryptionService.encrypt(JSON.stringify({})),
      is_valid: false,
    })
  }
}

export async function loadYouTubeTokens(userId: string): Promise<YouTubeTokens | null> {
  const UserIntegration = await ensureUserIntegrationTable()
  const row = await UserIntegration.findOne({
    where: { user_id: userId, provider: 'youtube', is_valid: true },
  })
  if (!row) return null
  try {
    const raw = EncryptionService.decrypt(row.encrypted_credentials)
    const parsed = JSON.parse(raw) as YouTubeTokens
    if (!parsed?.access_token && !parsed?.refresh_token) return null
    return parsed
  } catch {
    return null
  }
}

export async function getAuthorizedYouTubeClient(userId: string): Promise<OAuth2Client | null> {
  const tokens = await loadYouTubeTokens(userId)
  if (!tokens?.access_token && !tokens?.refresh_token) return null
  const creds = await resolveYouTubeOAuthCredentials(userId)
  const client = getOAuthClient(undefined, creds)
  client.setCredentials(tokens)

  client.on('tokens', async (newTokens) => {
    const merged: YouTubeTokens = {
      ...tokens,
      ...(newTokens as Partial<YouTubeTokens>),
      access_token: newTokens.access_token || tokens.access_token,
      refresh_token: newTokens.refresh_token || tokens.refresh_token,
    }
    await saveYouTubeTokens(userId, merged).catch((err) => {
      console.warn('[YouTube OAuth] Failed to persist refreshed token from event:', err)
    })
  })

  return client
}

async function getValidYouTubeAccessToken(userId: string): Promise<string> {
  const tokens = await loadYouTubeTokens(userId)
  const client = await getAuthorizedYouTubeClient(userId)
  if (!client) {
    throw new Error('YouTube account not connected. Please authorize first.')
  }
  const { token } = await client.getAccessToken()
  if (!token) throw new Error('YouTube access token unavailable')

  const latest = client.credentials as Partial<YouTubeTokens>
  if (
    latest.access_token &&
    (latest.access_token !== tokens?.access_token ||
      (latest.refresh_token && latest.refresh_token !== tokens?.refresh_token))
  ) {
    await saveYouTubeTokens(userId, {
      ...(tokens || { access_token: latest.access_token }),
      ...latest,
      access_token: latest.access_token,
      refresh_token: latest.refresh_token || tokens?.refresh_token,
    }).catch((err) => {
      console.warn('[YouTube OAuth] Explicit refreshed token persistence failed:', err)
    })
  }
  return token
}

export type YouTubeAuthTarget = string | { accessToken: string }

async function resolveYouTubeAccessToken(auth: YouTubeAuthTarget): Promise<string> {
  if (typeof auth === 'string') {
    return getValidYouTubeAccessToken(auth)
  }
  if (!auth?.accessToken) {
    throw new Error('YouTube access token unavailable')
  }
  return auth.accessToken
}

/**
 * Refresh an externally stored YouTube OAuth token pair (e.g. `SeriesChannelBinding`)
 * using SceneFlow's registered Google OAuth client.
 */
export async function refreshYouTubeTokensWithOAuthClient(
  tokens: YouTubeTokens
): Promise<{ accessToken: string; updatedTokens: YouTubeTokens }> {
  const creds = await resolveYouTubeOAuthCredentials()
  const client = getOAuthClient(undefined, creds)
  client.setCredentials(tokens)
  const { token } = await client.getAccessToken()
  if (!token) throw new Error('YouTube access token unavailable')
  const latest = client.credentials as Partial<YouTubeTokens>
  return {
    accessToken: token,
    updatedTokens: {
      ...tokens,
      ...latest,
      access_token: latest.access_token || token,
      refresh_token: latest.refresh_token || tokens.refresh_token,
    },
  }
}

/**
 * Fetch the YouTube channel profile for a raw access token (used during series channel binding).
 */
export async function fetchYouTubeChannelProfileWithToken(
  accessToken: string
): Promise<YouTubeChannelProfile | null> {
  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    }
  )
  if (!res.ok) return null
  const data = (await res.json()) as {
    items?: Array<{
      id?: string
      snippet?: {
        title?: string
        customUrl?: string
        thumbnails?: {
          default?: { url?: string }
          medium?: { url?: string }
        }
      }
    }>
  }
  const first = data.items?.[0]
  if (!first?.id) return null
  return {
    id: first.id,
    title: first.snippet?.title || 'YouTube Channel',
    customUrl: first.snippet?.customUrl,
    thumbnailUrl:
      first.snippet?.thumbnails?.medium?.url || first.snippet?.thumbnails?.default?.url,
  }
}

export async function getYouTubeChannelProfile(
  userId: string
): Promise<{
  connected: boolean
  needsReconnect?: boolean
  channel?: YouTubeChannelProfile
}> {
  const tokens = await loadYouTubeTokens(userId)
  if (!tokens?.access_token && !tokens?.refresh_token) {
    return { connected: false }
  }
  try {
    const token = await getValidYouTubeAccessToken(userId)
    const res = await fetch(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(6500),
      }
    )
    if (res.status === 401) {
      return { connected: false, needsReconnect: true }
    }
    if (!res.ok) {
      return { connected: true }
    }
    const data = (await res.json()) as {
      items?: Array<{
        id?: string
        snippet?: {
          title?: string
          customUrl?: string
          thumbnails?: {
            default?: { url?: string }
            medium?: { url?: string }
          }
        }
      }>
    }
    const first = data.items?.[0]
    if (!first?.id) {
      return { connected: true }
    }
    return {
      connected: true,
      channel: {
        id: first.id,
        title: first.snippet?.title || 'YouTube Channel',
        customUrl: first.snippet?.customUrl,
        thumbnailUrl:
          first.snippet?.thumbnails?.medium?.url || first.snippet?.thumbnails?.default?.url,
      },
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message.toLowerCase() : ''
    if (msg.includes('invalid_grant') || msg.includes('token has been expired or revoked')) {
      return { connected: false, needsReconnect: true }
    }
    return { connected: Boolean(tokens?.access_token) }
  }
}

const YOUTUBE_MAX_TITLE_LENGTH = 100
const YOUTUBE_MAX_DESCRIPTION_LENGTH = 5000
const YOUTUBE_MAX_THUMBNAIL_BYTES = 1_850_000

/**
 * YouTube Data API v3 rejects any title or description containing `<` or `>`,
 * and enforces <= 100 chars on title and <= 5000 chars on description.
 */
export function sanitizeYouTubeTitle(rawTitle: string, fallback = 'SceneFlow Video'): string {
  const cleaned = (rawTitle || '')
    .replace(/</g, '‹')
    .replace(/>/g, '›')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const effective = cleaned || fallback
  const chars = Array.from(effective)
  if (chars.length <= YOUTUBE_MAX_TITLE_LENGTH) return effective
  return `${chars.slice(0, YOUTUBE_MAX_TITLE_LENGTH - 1).join('').trimEnd()}…`
}

export function sanitizeYouTubeDescription(rawDescription: string): string {
  const cleaned = (rawDescription || '')
    .replace(/</g, '‹')
    .replace(/>/g, '›')
    .replace(/\r\n/g, '\n')
    .trim()
  const chars = Array.from(cleaned)
  if (chars.length <= YOUTUBE_MAX_DESCRIPTION_LENGTH) return cleaned
  return `${chars.slice(0, YOUTUBE_MAX_DESCRIPTION_LENGTH - 1).join('').trimEnd()}…`
}

export function sanitizeYouTubeTags(rawTags?: string[]): string[] | undefined {
  if (!Array.isArray(rawTags) || rawTags.length === 0) return undefined
  const out: string[] = []
  const seen = new Set<string>()
  let budget = 0
  for (const raw of rawTags) {
    if (typeof raw !== 'string') continue
    const cleaned = raw
      .replace(/[<>"]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!cleaned || cleaned.length > 60) continue
    const lower = cleaned.toLowerCase()
    if (seen.has(lower)) continue
    // YouTube counts quotes around multi-word tags + comma separators toward 500 chars
    const cost = cleaned.includes(' ') ? cleaned.length + 3 : cleaned.length + 1
    if (budget + cost > 460) break
    seen.add(lower)
    out.push(cleaned)
    budget += cost
  }
  return out.length > 0 ? out : undefined
}

async function normalizeThumbnailForYouTube(
  inputBuffer: Buffer,
  inputContentType: string
): Promise<{ buffer: Buffer; contentType: string }> {
  const lowerType = inputContentType.toLowerCase()
  const supportedType = lowerType.includes('jpeg') || lowerType.includes('jpg') || lowerType.includes('png')
  if (supportedType && inputBuffer.length <= YOUTUBE_MAX_THUMBNAIL_BYTES) {
    return {
      buffer: inputBuffer,
      contentType: lowerType.includes('png') ? 'image/png' : 'image/jpeg',
    }
  }
  try {
    const sharp = (await import('sharp')).default
    const compressed = await sharp(inputBuffer)
      .resize({
        width: 1280,
        height: 720,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer()
    return { buffer: compressed, contentType: 'image/jpeg' }
  } catch (err) {
    console.warn('[YouTube Thumbnail] sharp compression fallback:', err)
    return { buffer: inputBuffer, contentType: supportedType ? inputContentType : 'image/jpeg' }
  }
}

export async function uploadYouTubeThumbnail(
  accessToken: string,
  videoId: string,
  thumbnailUrl: string
): Promise<void> {
  let rawBuffer: Buffer
  let rawContentType = 'image/jpeg'

  if (thumbnailUrl.startsWith('data:image')) {
    const match = thumbnailUrl.match(/^data:([^;]+);base64,(.+)$/)
    if (!match) {
      throw new Error('Invalid base64 thumbnail data URI')
    }
    rawContentType = match[1] || 'image/png'
    rawBuffer = Buffer.from(match[2], 'base64')
  } else {
    const thumbRes = await fetch(thumbnailUrl)
    if (!thumbRes.ok) {
      throw new Error(`Failed to fetch thumbnail: ${thumbRes.status}`)
    }
    rawContentType = thumbRes.headers.get('content-type') || 'image/jpeg'
    rawBuffer = Buffer.from(await thumbRes.arrayBuffer())
  }

  const { buffer: thumbBuffer, contentType } = await normalizeThumbnailForYouTube(
    rawBuffer,
    rawContentType
  )

  const setRes = await fetch(
    `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': contentType,
      },
      body: new Uint8Array(thumbBuffer),
    }
  )

  if (!setRes.ok) {
    const errText = await setRes.text()
    throw new Error(`YouTube thumbnail upload failed: ${setRes.status} ${errText}`)
  }
}

const YT_LOCALIZATION_CODE_MAP: Record<string, string> = {
  pt: 'pt-BR',
  zh: 'zh-CN',
  no: 'no',
  nb: 'no',
  fil: 'fil',
  tl: 'fil',
  he: 'iw',
}

export function toYouTubeLocalizationCode(lang: string): string {
  const trimmed = (lang || 'en').trim()
  if (!trimmed) return 'en'
  if (trimmed.includes('-')) return trimmed
  const lower = trimmed.toLowerCase()
  return YT_LOCALIZATION_CODE_MAP[lower] || lower
}

export async function uploadVideoToYouTube(
  auth: YouTubeAuthTarget,
  options: {
    videoUrl: string
    title: string
    description: string
    privacyStatus: 'private' | 'unlisted' | 'public'
    language?: string
    tags?: string[]
    categoryId?: string
    madeForKids?: boolean
    thumbnailUrl?: string
  }
): Promise<{
  videoId: string
  url: string
  thumbnailUploaded: boolean
  thumbnailError?: string
}> {
  const token = await resolveYouTubeAccessToken(auth)

  const videoRes = await fetch(options.videoUrl)
  if (!videoRes.ok) {
    throw new Error(`Failed to fetch video for upload: ${videoRes.status}`)
  }
  const videoBuffer = Buffer.from(await videoRes.arrayBuffer())

  const safeTitle = sanitizeYouTubeTitle(options.title)
  const safeDescription = sanitizeYouTubeDescription(options.description)
  const safeTags = sanitizeYouTubeTags(options.tags)
  const ytLang = toYouTubeLocalizationCode(options.language || 'en')

  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Upload-Content-Type': 'video/mp4',
        'X-Upload-Content-Length': String(videoBuffer.length),
      },
      body: JSON.stringify({
        snippet: {
          title: safeTitle,
          description: safeDescription,
          ...(safeTags ? { tags: safeTags } : {}),
          categoryId: options.categoryId || '24',
          defaultLanguage: ytLang,
          defaultAudioLanguage: ytLang,
        },
        status: {
          privacyStatus: options.privacyStatus,
          selfDeclaredMadeForKids: Boolean(options.madeForKids),
        },
      }),
    }
  )

  if (!initRes.ok) {
    const errText = await initRes.text()
    throw new Error(`YouTube upload init failed: ${initRes.status} ${errText}`)
  }

  const uploadUrl = initRes.headers.get('location')
  if (!uploadUrl) throw new Error('YouTube did not return an upload URL')

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Length': String(videoBuffer.length),
    },
    body: new Uint8Array(videoBuffer),
  })

  if (!uploadRes.ok) {
    const errText = await uploadRes.text()
    throw new Error(`YouTube upload failed: ${uploadRes.status} ${errText}`)
  }

  const data = (await uploadRes.json()) as { id?: string }
  const videoId = data.id
  if (!videoId) throw new Error('YouTube upload succeeded but no video ID returned')

  let thumbnailUploaded = false
  let thumbnailError: string | undefined
  if (options.thumbnailUrl) {
    try {
      await uploadYouTubeThumbnail(token, videoId, options.thumbnailUrl)
      thumbnailUploaded = true
    } catch (err) {
      thumbnailError = err instanceof Error ? err.message : 'Thumbnail upload failed'
      console.warn('[YouTube Upload] Thumbnail upload failed:', err)
    }
  }

  return {
    videoId,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnailUploaded,
    ...(thumbnailError ? { thumbnailError } : {}),
  }
}

/**
 * Attach multi-language translated titles and descriptions onto an uploaded YouTube video
 * using YouTube Data API v3 `videos.update` (`part=snippet,localizations`).
 * Works on ALL YouTube channels (no partner MLA gate).
 */
export async function setYouTubeVideoLocalizations(
  auth: YouTubeAuthTarget,
  options: {
    videoId: string
    defaultLanguage: string
    defaultTitle: string
    defaultDescription: string
    categoryId?: string
    tags?: string[]
    localizations: Record<string, YouTubeVideoLocalizationEntry>
  }
): Promise<{ appliedLanguages: string[] }> {
  const entries = Object.entries(options.localizations || {}).filter(
    ([, val]) => Boolean(val?.title?.trim())
  )
  if (entries.length === 0) {
    return { appliedLanguages: [] }
  }

  const token = await resolveYouTubeAccessToken(auth)
  const defaultCode = toYouTubeLocalizationCode(options.defaultLanguage || 'en')
  const safeDefaultTitle = sanitizeYouTubeTitle(options.defaultTitle)
  const safeDefaultDesc = sanitizeYouTubeDescription(options.defaultDescription)
  const safeTags = sanitizeYouTubeTags(options.tags)

  const formattedLocalizations: Record<string, { title: string; description: string }> = {
    [defaultCode]: {
      title: safeDefaultTitle,
      description: safeDefaultDesc,
    },
  }
  const appliedLanguages: string[] = []

  for (const [rawLang, loc] of entries) {
    const code = toYouTubeLocalizationCode(rawLang)
    const locTitle = sanitizeYouTubeTitle(loc.title, safeDefaultTitle)
    const locDesc = sanitizeYouTubeDescription(loc.description || safeDefaultDesc)
    formattedLocalizations[code] = {
      title: locTitle,
      description: locDesc,
    }
    if (!appliedLanguages.includes(rawLang)) {
      appliedLanguages.push(rawLang)
    }
  }

  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/videos?part=snippet,localizations',
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: options.videoId,
        snippet: {
          title: safeDefaultTitle,
          description: safeDefaultDesc,
          categoryId: options.categoryId || '24',
          defaultLanguage: defaultCode,
          defaultAudioLanguage: defaultCode,
          ...(safeTags ? { tags: safeTags } : {}),
        },
        localizations: formattedLocalizations,
      }),
    }
  )

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`YouTube localizations update failed: ${res.status} ${errText}`)
  }

  return { appliedLanguages }
}

/** Map SceneFlow language codes to BCP-47 for YouTube MLA */
const BCP47_MAP: Record<string, string> = {
  en: 'en-US',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
  pt: 'pt-BR',
  it: 'it-IT',
  nl: 'nl-NL',
  ru: 'ru-RU',
  pl: 'pl-PL',
  ja: 'ja-JP',
  ko: 'ko-KR',
  zh: 'zh-CN',
  ar: 'ar-SA',
  he: 'he-IL',
  hi: 'hi-IN',
  th: 'th-TH',
  vi: 'vi-VN',
  id: 'id-ID',
  tr: 'tr-TR',
  sv: 'sv-SE',
  da: 'da-DK',
  fi: 'fi-FI',
  no: 'nb-NO',
  cs: 'cs-CZ',
  uk: 'uk-UA',
  ro: 'ro-RO',
  hu: 'hu-HU',
  el: 'el-GR',
  fil: 'fil-PH',
  ms: 'ms-MY',
}

export function toBcp47(lang: string): string {
  if (lang.includes('-')) return lang
  return BCP47_MAP[lang] || `${lang}-${lang.toUpperCase()}`
}

export class MlaNotAvailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MlaNotAvailableError'
  }
}

export async function uploadAudioTrackToYouTube(
  userId: string,
  options: {
    videoId: string
    languageCode: string
    audioUrl: string
  }
): Promise<{ audioTrackId?: string }> {
  const client = await getAuthorizedYouTubeClient(userId)
  if (!client) {
    throw new Error('YouTube account not connected. Please authorize first.')
  }

  const { token } = await client.getAccessToken()
  if (!token) throw new Error('YouTube access token unavailable')

  const bcp47 = toBcp47(options.languageCode)

  const audioRes = await fetch(options.audioUrl)
  if (!audioRes.ok) {
    throw new Error(`Failed to fetch audio for MLA upload: ${audioRes.status}`)
  }
  const audioBuffer = Buffer.from(await audioRes.arrayBuffer())

  const initUrl = new URL('https://www.googleapis.com/upload/youtube/v3/audiotracks')
  initUrl.searchParams.set('uploadType', 'resumable')
  initUrl.searchParams.set('part', 'snippet')
  initUrl.searchParams.set('videoId', options.videoId)
  initUrl.searchParams.set('languageCode', bcp47)

  const initRes = await fetch(initUrl.toString(), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Upload-Content-Type': 'audio/mpeg',
      'X-Upload-Content-Length': String(audioBuffer.length),
    },
    body: JSON.stringify({
      snippet: {
        videoId: options.videoId,
        language: bcp47,
      },
    }),
  })

  if (initRes.status === 403 || initRes.status === 401) {
    const errText = await initRes.text()
    throw new MlaNotAvailableError(
      `YouTube Multi-Language Audio is not available for this channel (${initRes.status}). ${errText}`
    )
  }

  if (!initRes.ok) {
    const errText = await initRes.text()
    const lower = errText.toLowerCase()
    if (
      initRes.status === 400 &&
      (lower.includes('not enabled') ||
        lower.includes('not available') ||
        lower.includes('permission'))
    ) {
      throw new MlaNotAvailableError(`MLA not enabled: ${errText}`)
    }
    throw new Error(`YouTube audio track init failed: ${initRes.status} ${errText}`)
  }

  const uploadUrl = initRes.headers.get('location')
  if (!uploadUrl) throw new Error('YouTube did not return an audio upload URL')

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(audioBuffer.length),
    },
    body: audioBuffer,
  })

  if (uploadRes.status === 403) {
    const errText = await uploadRes.text()
    throw new MlaNotAvailableError(`MLA upload denied: ${errText}`)
  }

  if (!uploadRes.ok) {
    const errText = await uploadRes.text()
    throw new Error(`YouTube audio track upload failed: ${uploadRes.status} ${errText}`)
  }

  const data = (await uploadRes.json()) as { id?: string }
  return { audioTrackId: data.id }
}

export interface YouTubePlaylistSummary {
  playlistId: string
  title: string
  description?: string
  privacyStatus?: 'private' | 'unlisted' | 'public'
  url: string
}

export interface YouTubePlaylistItemResult {
  playlistItemId: string
  playlistId: string
  videoId: string
}

/**
 * List the authenticated channel's existing playlists (up to 50) so Series Studio
 * can reuse or reconcile playlists cleanly without creating duplicates.
 */
export async function listYouTubePlaylists(
  auth: YouTubeAuthTarget,
  maxResults = 50
): Promise<YouTubePlaylistSummary[]> {
  const token = await resolveYouTubeAccessToken(auth)
  const clamped = Math.max(1, Math.min(50, Math.round(maxResults)))
  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/playlists?part=snippet,status&mine=true&maxResults=${clamped}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    }
  )
  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`YouTube list playlists failed: ${res.status} ${errText}`)
  }

  const data = (await res.json()) as {
    items?: Array<{
      id?: string
      snippet?: { title?: string; description?: string }
      status?: { privacyStatus?: 'private' | 'unlisted' | 'public' }
    }>
  }

  return (data.items || [])
    .filter((item): item is typeof item & { id: string } => Boolean(item.id))
    .map((item) => ({
      playlistId: item.id,
      title: item.snippet?.title || 'Untitled Playlist',
      description: item.snippet?.description,
      privacyStatus: item.status?.privacyStatus,
      url: `https://www.youtube.com/playlist?list=${item.id}`,
    }))
}

/**
 * Create a new YouTube Playlist (`playlists.insert`) on the connected channel.
 * Covered by the existing `youtube.force-ssl` OAuth scope.
 */
export async function createYouTubePlaylist(
  auth: YouTubeAuthTarget,
  options: {
    title: string
    description?: string
    privacyStatus?: 'private' | 'unlisted' | 'public'
    defaultLanguage?: string
  }
): Promise<YouTubePlaylistSummary> {
  const token = await resolveYouTubeAccessToken(auth)
  const safeTitle = sanitizeYouTubeTitle(options.title, 'Untitled Series Playlist')
  const safeDescription = sanitizeYouTubeDescription(options.description || '')
  const privacyStatus = options.privacyStatus || 'unlisted'
  const defaultLanguage = options.defaultLanguage
    ? toYouTubeLocalizationCode(options.defaultLanguage)
    : undefined

  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/playlists?part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        snippet: {
          title: safeTitle,
          description: safeDescription,
          ...(defaultLanguage ? { defaultLanguage } : {}),
        },
        status: {
          privacyStatus,
        },
      }),
    }
  )

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`YouTube create playlist failed: ${res.status} ${errText}`)
  }

  const data = (await res.json()) as {
    id?: string
    snippet?: { title?: string; description?: string }
    status?: { privacyStatus?: 'private' | 'unlisted' | 'public' }
  }
  const playlistId = data.id
  if (!playlistId) {
    throw new Error('YouTube create playlist succeeded without returning a playlist ID')
  }

  return {
    playlistId,
    title: data.snippet?.title || safeTitle,
    description: data.snippet?.description ?? safeDescription,
    privacyStatus: data.status?.privacyStatus || privacyStatus,
    url: `https://www.youtube.com/playlist?list=${playlistId}`,
  }
}

/**
 * Append a YouTube video to a YouTube playlist (`playlistItems.insert`).
 * Because YouTube supports a video belonging to multiple playlists simultaneously,
 * Series Studio can assign an episode to both Master (`All Chapters`) and Branch/Era playlists.
 */
export async function addVideoToYouTubePlaylist(
  auth: YouTubeAuthTarget,
  options: {
    playlistId: string
    videoId: string
    position?: number
  }
): Promise<YouTubePlaylistItemResult> {
  const token = await resolveYouTubeAccessToken(auth)
  const snippet: Record<string, unknown> = {
    playlistId: options.playlistId,
    resourceId: {
      kind: 'youtube#video',
      videoId: options.videoId,
    },
  }
  if (typeof options.position === 'number' && Number.isFinite(options.position) && options.position >= 0) {
    snippet.position = Math.floor(options.position)
  }

  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ snippet }),
    }
  )

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`YouTube add video to playlist failed: ${res.status} ${errText}`)
  }

  const data = (await res.json()) as { id?: string }
  return {
    playlistItemId: data.id || `${options.playlistId}:${options.videoId}`,
    playlistId: options.playlistId,
    videoId: options.videoId,
  }
}

/**
 * Update an existing YouTube video's snippet (`videos.update` `part=snippet`).
 * Used by Series Publishing to backfill "Next Episode" links and refreshed playlist
 * links onto previously published episodes automatically.
 */
export async function updateYouTubeVideoSnippet(
  auth: YouTubeAuthTarget,
  options: {
    videoId: string
    title: string
    description: string
    categoryId?: string
    tags?: string[]
    defaultLanguage?: string
  }
): Promise<{ videoId: string; title: string; description: string }> {
  const token = await resolveYouTubeAccessToken(auth)
  const safeTitle = sanitizeYouTubeTitle(options.title)
  const safeDescription = sanitizeYouTubeDescription(options.description)
  const safeTags = sanitizeYouTubeTags(options.tags)
  const defaultCode = options.defaultLanguage
    ? toYouTubeLocalizationCode(options.defaultLanguage)
    : undefined

  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/videos?part=snippet',
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: options.videoId,
        snippet: {
          title: safeTitle,
          description: safeDescription,
          categoryId: options.categoryId || '24',
          ...(safeTags ? { tags: safeTags } : {}),
          ...(defaultCode ? { defaultLanguage: defaultCode } : {}),
        },
      }),
    }
  )

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`YouTube video snippet update failed: ${res.status} ${errText}`)
  }

  return {
    videoId: options.videoId,
    title: safeTitle,
    description: safeDescription,
  }
}

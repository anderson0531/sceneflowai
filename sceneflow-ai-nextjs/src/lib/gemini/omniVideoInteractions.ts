/**
 * Shared helpers for Gemini Omni Flash video generation via the Interactions API.
 * Omni models do not support predictLongRunning — they require POST/GET .../interactions.
 */

import {
  clampOmniDurationForMethod,
  type GeminiThinkingLevel,
  type VeoClipDuration,
} from '@/lib/config/modelConfig'
import { MAX_OMNI_VIDEO_REFERENCE_IMAGES } from '@/lib/vision/referenceLimits'
import { CLOSING_FRAME_CAPTION, OPENING_FRAME_CAPTION } from '@/lib/vision/referenceImageBinding'
import { WIDE_OPENING_FRAME_CAPTION } from '@/lib/imagen/proportionalScaleLock'
import {
  getOmniVideoSafetySettings,
  isOmniVideoSafetySettingsEnabled,
  type ImagenPersonGeneration,
} from '@/lib/vertexai/safety'

export interface OmniReferenceImage {
  imageUrl?: string
  url?: string
  base64Image?: string
  referenceType?: 'asset' | 'style' | 'ASSET' | 'STYLE'
  type?: 'style' | 'character'
  /** Human-readable role label for multimodal preamble */
  label?: string
}

export interface OmniAudioReference {
  /** HTTPS or gs:// URI pointing to clean WAV/MP3 speaker reference clip */
  url?: string
  /** Optional inline base64 audio bytes */
  base64?: string
  mimeType?: string
  /** Optional label prepended before audio part */
  label?: string
}

/**
 * Feature gate for Vertex AI Omni 1.2 Flash audio-reference conditioning.
 * Behind Google Cloud project allowlisting today — flip OMNI_AUDIO_REFERENCE_ENABLED=true
 * once Google Startups allowlist is approved (zero code rewrite, strip-on-400 safe).
 */
export function isOmniAudioReferenceEnabled(): boolean {
  return (
    process.env.OMNI_AUDIO_REFERENCE_ENABLED === 'true' ||
    process.env.OMNI_AUDIO_REFERENCE_ENABLED === '1'
  )
}

export type OmniVideoResolution = '360p' | '720p' | '1080p' | '4k'
export type OmniVideoTask =
  | 'text_to_video'
  | 'image_to_video'
  | 'reference_to_video'
  | 'edit'
  | 'extend'
  | 'upscale'
export type OmniVideoDelivery = 'inline' | 'uri'

/** Paid Vertex AI Interactions retain multi-turn video context for 7 days. */
export const OMNI_INTERACTION_TTL_HOURS = 168

/**
 * Valid standalone Omni 1.2 Flash upscale transitions (`task: 'upscale'`).
 * Direct 360p -> 4k is unsupported by Omni 1.2 Flash (must step via 720p or 1080p).
 */
export const ALLOWED_OMNI_UPSCALE_PATHS: Readonly<
  Record<OmniVideoResolution, readonly OmniVideoResolution[]>
> = {
  '360p': ['720p', '1080p'],
  '720p': ['1080p', '4k'],
  '1080p': ['4k'],
  '4k': [],
}

export function isValidOmniUpscaleTransition(
  fromResolution?: string | null,
  toResolution?: string | null
): boolean {
  if (!fromResolution || !toResolution) return false
  const from = normalizeOmniResolution(fromResolution)
  const to = normalizeOmniResolution(toResolution)
  return ALLOWED_OMNI_UPSCALE_PATHS[from].includes(to)
}

export function isOmniInteractionRefFresh(
  veoVideoRef?: string | null,
  veoVideoRefExpiry?: string | null,
  nowMs = Date.now()
): boolean {
  const id = resolveOmniPreviousInteractionId(veoVideoRef ?? undefined)
  if (!id) return false
  if (!veoVideoRefExpiry?.trim()) return true
  const expMs = Date.parse(veoVideoRefExpiry)
  if (!Number.isFinite(expMs)) return false
  // Leave a 5-minute safety margin before server expiry
  return expMs - 5 * 60 * 1000 > nowMs
}

export interface OmniInteractionBuildOptions {
  aspectRatio?: '16:9' | '9:16'
  durationSeconds?: VeoClipDuration
  resolution?: OmniVideoResolution
  frameRate?: 24 | 30
  thinkingLevel?: GeminiThinkingLevel
  /** Omni cinematic multi-shot (not Kling storyboard rows). */
  omniMultiShot?: boolean
  negativePrompt?: string
  personGeneration?: ImagenPersonGeneration
  /** Explicit Interactions video task (omitted automatically when previousInteractionId is set). */
  task?: OmniVideoTask
  /** GCS URI (`gs://...`) for stateless `task: 'upscale'` or `task: 'edit'` source clip. */
  sourceVideoUri?: string
  /** Base64 source video bytes (inline fallback for stateless `upscale` / `edit`). */
  sourceVideoBase64?: string
  sourceVideoMimeType?: string
  /** Delivery mode (`'uri'` requires `gcsOutputUri`, e.g. `gs://bucket/prefix/`). */
  delivery?: OmniVideoDelivery
  /** Output GCS directory prefix when `delivery === 'uri'`. */
  gcsOutputUri?: string
  /** Omit `response_format.aspect_ratio` (required by Vertex for `edit` and `upscale`). */
  omitAspectRatio?: boolean
  /** When true, omit safety_settings (retry after 400 from preview endpoint). */
  omitSafetySettings?: boolean
  /**
   * Legacy retry flags. Interactions does not accept thinking_level or frame_rate;
   * they are never written onto the request.
   */
  omitThinkingLevel?: boolean
  omitFrameRate?: boolean
  /** When true, omit response_format.delivery (retry after 400 naming delivery). */
  omitDelivery?: boolean
  /** When true, omit audio reference part (automatic retry after allowlist 400). */
  omitAudioReference?: boolean
  /** Allowlist-gated speaker voice reference WAV/MP3 for Omni multimodal audio conditioning. */
  audioReference?: OmniAudioReference | null
  startFrame?: string
  lastFrame?: string
  referenceImages?: OmniReferenceImage[]
  /** Pre-built labeled reference preamble (prepended before images) */
  referencePromptPreamble?: string
  /** Prior interaction id for stateful EXT / conversational edit continuation */
  previousInteractionId?: string
  /**
   * Labeled reference plates that must appear as image parts. When this is
   * greater than the reference image parts in the built body, generation throws
   * instead of sending text_to_video.
   */
  requiredReferenceCount?: number
}

export type OmniInteractionInput =
  | string
  | Array<{ type: string; text?: string; data?: string; mime_type?: string; uri?: string }>

/** Format clip duration for Omni response_format.duration */
export function formatOmniDuration(seconds: VeoClipDuration | number): string {
  return `${seconds}s`
}

/** Normalize resolution for Interactions response_format (API uses lowercase 4k). */
export function normalizeOmniResolution(
  resolution?: string | null
): OmniVideoResolution {
  const r = (resolution || '720p').toLowerCase()
  if (r === '360p') return '360p'
  if (r === '1080p') return '1080p'
  if (r === '4k' || r === '4K') return '4k'
  return '720p'
}

/** Minimum length before base64/uri blobs are redacted in logs */
const OMNI_LOG_REDACT_MIN_CHARS = 80

/** Deep-clone an interaction payload, replacing large base64/uri blobs for safe logging */
export function redactOmniPayloadForLog(data: unknown): unknown {
  if (data === null || data === undefined) return data
  if (Array.isArray(data)) return data.map(redactOmniPayloadForLog)
  if (typeof data !== 'object') return data

  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (
      typeof value === 'string' &&
      (key === 'data' || key === 'uri') &&
      value.length > OMNI_LOG_REDACT_MIN_CHARS
    ) {
      out[key] = `[${key} omitted: ${value.length} chars]`
    } else {
      out[key] = redactOmniPayloadForLog(value)
    }
  }
  return out
}

/** Log interaction response/status without truncating away error details behind base64 */
export function logOmniInteractionPayload(prefix: string, data: Record<string, unknown>): void {
  console.log(
    `${prefix} id=${String(data.id ?? '')} status=${String(data.status ?? '')} error=${JSON.stringify(data.error ?? null)} errors=${JSON.stringify(data.errors ?? null)} status_message=${JSON.stringify(data.status_message ?? null)}`
  )
  console.log(`${prefix} payload:`, JSON.stringify(redactOmniPayloadForLog(data)))
}

/** Build a user-visible error from all signals in a failed interaction payload */
export function formatOmniInteractionErrorMessage(
  data: Record<string, unknown>,
  fallback = 'Omni video generation failed',
  formatRai?: (payload: unknown) => string | null
): string {
  const parts: string[] = []

  const err = data.error
  if (err && typeof err === 'object') {
    const errObj = err as Record<string, unknown>
    if (errObj.message) parts.push(String(errObj.message))
    else parts.push(JSON.stringify(redactOmniPayloadForLog(errObj)))
  } else if (typeof err === 'string' && err.trim()) {
    parts.push(err)
  }

  if (Array.isArray(data.errors)) {
    for (const item of data.errors) {
      if (typeof item === 'string' && item.trim()) {
        parts.push(item.trim())
        continue
      }
      if (!item || typeof item !== 'object') continue
      const errItem = item as Record<string, unknown>
      const code =
        typeof errItem.code === 'string' || typeof errItem.code === 'number'
          ? String(errItem.code).trim()
          : ''
      const msg = typeof errItem.message === 'string' ? errItem.message.trim() : ''
      if (code && msg) {
        parts.push(`[${code}] ${msg}`)
      } else if (msg) {
        parts.push(msg)
      } else if (code) {
        parts.push(code)
      } else {
        parts.push(JSON.stringify(redactOmniPayloadForLog(errItem)))
      }
    }
  }

  if (typeof data.status_message === 'string' && data.status_message.trim()) {
    parts.push(data.status_message)
  }

  const steps = Array.isArray(data.steps) ? data.steps : []
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue
    const stepObj = step as Record<string, unknown>
    if (stepObj.type === 'error' || stepObj.error) {
      parts.push(JSON.stringify(redactOmniPayloadForLog(stepObj)))
    }
  }

  let errMsg = parts.length > 0 ? parts.join(' | ') : fallback

  if (formatRai) {
    const rai = formatRai(data)
    if (rai) errMsg += `\n\nResponsible AI / safety detail:\n${rai}`
  }

  const lower = errMsg.toLowerCase()
  if (
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('fixed quota') ||
    lower.includes('not entitled') ||
    lower.includes('allowlist')
  ) {
    errMsg +=
      '\n\nHint: Gemini Omni Flash on Vertex may require fixed-quota allocation and Agent Platform API enablement on your GCP project.'
  }

  if (parts.length === 0) {
    errMsg += `: ${JSON.stringify(redactOmniPayloadForLog(data))}`
  }

  return errMsg
}

/**
 * Normalize build options for Omni Interactions API:
 * - Omni 1.2 Flash natively supports first+last frame interpolation (FTV) up to 1080p/4k
 * - End frame without a start frame is invalid — omit lastFrame if startFrame is missing
 * - EXT without a valid previous_interaction_id is unsupported — omit continuation
 */
export function normalizeOmniInteractionBuildOptions(
  options: OmniInteractionBuildOptions,
  ctx: { isFTV?: boolean; isEXT?: boolean; hasValidPreviousInteraction?: boolean }
): OmniInteractionBuildOptions {
  const normalized = { ...options }

  if (!normalized.startFrame && normalized.lastFrame) {
    normalized.lastFrame = undefined
  }

  if (ctx.isEXT && !ctx.hasValidPreviousInteraction) {
    normalized.previousInteractionId = undefined
  }

  // Hard API cap protection: Omni 1.2 Flash supports 3-15s for T2V/REF/I2V,
  // but enforces a hard 10s ceiling on bookend FTV (start+lastFrame) and EXT continuations.
  if (normalized.durationSeconds != null) {
    const effectiveIsFTV = Boolean(ctx.isFTV || (normalized.startFrame && normalized.lastFrame))
    const effectiveIsEXT = Boolean(
      (ctx.isEXT && ctx.hasValidPreviousInteraction !== false) || normalized.previousInteractionId
    )
    const method = effectiveIsFTV
      ? 'FTV'
      : effectiveIsEXT
        ? 'EXT'
        : (normalized.referenceImages?.length ?? 0) > 0
          ? 'REF'
          : normalized.startFrame
            ? 'I2V'
            : 'T2V'
    normalized.durationSeconds = clampOmniDurationForMethod(normalized.durationSeconds, method)
  }

  return normalized
}

/** Returns true when an operationName refers to an Interactions API resource (not Veo LRO) */
export function isOmniInteractionOperation(operationName: string): boolean {
  if (!operationName || operationName === 'completed') return false
  if (operationName.startsWith('interaction:')) return true
  if (operationName.startsWith('v1_')) return true
  return operationName.includes('/interactions/')
}

/**
 * Detect Vertex `gemini-omni-1.2-flash` preview stalls (our 240s poll timeout or
 * Google's own `deadline_exceeded`) so callers can cleanly fail over to GA Veo 3.1.
 */
export function isOmniTimeoutOrDeadlineError(message: string | null | undefined): boolean {
  if (!message) return false
  const lower = message.toLowerCase()
  if (
    lower.includes('content_blocked') ||
    lower.includes('content safety') ||
    lower.includes('policy') ||
    lower.includes('429') ||
    lower.includes('too_many_requests') ||
    lower.includes('rate limit')
  ) {
    return false
  }
  return (
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('deadline exceeded')
  )
}

/** Normalize interaction id for polling (strip optional prefix) */
export function normalizeOmniInteractionId(operationName: string): string {
  if (operationName.startsWith('interaction:')) {
    return operationName.slice('interaction:'.length)
  }
  return operationName
}

/** Resolve EXT continuation id from legacy veoVideoRef / sourceVideo values */
export function resolveOmniPreviousInteractionId(sourceVideo?: string): string | undefined {
  if (!sourceVideo?.trim()) return undefined
  const ref = sourceVideo.trim()
  if (ref.startsWith('interaction:') || ref.startsWith('v1_') || ref.includes('/interactions/')) {
    return normalizeOmniInteractionId(ref)
  }
  // Legacy files/ refs are not valid Omni continuation handles
  return undefined
}

/** Images above 350 KB (e.g. 2–8 MB uncompressed PNGs) are re-encoded to JPEG q=90 before inline video conditioning. */
export const VIDEO_CONDITIONING_IMAGE_COMPRESS_THRESHOLD_BYTES = 350 * 1024
const VIDEO_CONDITIONING_IMAGE_MAX_EDGE = 1920
const VIDEO_CONDITIONING_IMAGE_JPEG_QUALITY = 90

/**
 * Re-encode oversized inline reference/frame images (especially 2–8 MB PNGs) to
 * visually lossless 1080p JPEG so Vertex Interactions requests and echoed status
 * poll responses stay lean instead of moving 40–70 MB of base64 per clip.
 */
export async function compressVideoConditioningImageBuffer(
  buffer: Buffer,
  mimeType: string
): Promise<{ buffer: Buffer; mimeType: string; compressed: boolean }> {
  const cleanMime = (mimeType || 'image/png').split(';')[0].trim().toLowerCase()
  if (buffer.length <= VIDEO_CONDITIONING_IMAGE_COMPRESS_THRESHOLD_BYTES) {
    return { buffer, mimeType: cleanMime, compressed: false }
  }
  try {
    const { default: sharp } = await import('sharp')
    const compressed = await sharp(buffer, { limitInputPixels: 64_000_000 })
      .rotate()
      .resize({
        width: VIDEO_CONDITIONING_IMAGE_MAX_EDGE,
        height: VIDEO_CONDITIONING_IMAGE_MAX_EDGE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: { r: 0, g: 0, b: 0 } })
      .jpeg({ quality: VIDEO_CONDITIONING_IMAGE_JPEG_QUALITY, mozjpeg: true })
      .toBuffer()

    if (compressed.length > 0 && compressed.length < buffer.length) {
      console.log(
        `[Omni Video] Compressed inline image (${cleanMime} ${Math.round(buffer.length / 1024)}KB -> image/jpeg ${Math.round(compressed.length / 1024)}KB)`
      )
      return { buffer: compressed, mimeType: 'image/jpeg', compressed: true }
    }
  } catch (err) {
    console.warn(
      '[Omni Video] Inline image compression skipped; using original bytes:',
      err instanceof Error ? err.message : String(err)
    )
  }
  return { buffer, mimeType: cleanMime, compressed: false }
}

async function urlToBase64(url: string): Promise<{ base64: string; mimeType: string }> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Failed to fetch image: ${response.status}`)
  }
  const contentType = response.headers.get('content-type') || 'image/png'
  const rawBuffer = Buffer.from(await response.arrayBuffer())
  const { buffer, mimeType } = await compressVideoConditioningImageBuffer(rawBuffer, contentType)
  return {
    base64: buffer.toString('base64'),
    mimeType,
  }
}

async function resolveImageBase64(
  source: string
): Promise<{ base64: string; mimeType: string }> {
  if (source.startsWith('http')) {
    return urlToBase64(source)
  }
  if (source.startsWith('data:')) {
    const match = source.match(/^data:([^;]+);base64,(.+)$/)
    if (match) {
      const rawBuffer = Buffer.from(match[2], 'base64')
      const { buffer, mimeType } = await compressVideoConditioningImageBuffer(rawBuffer, match[1])
      return { mimeType, base64: buffer.toString('base64') }
    }
  }
  const rawBuffer = Buffer.from(source, 'base64')
  if (rawBuffer.length > VIDEO_CONDITIONING_IMAGE_COMPRESS_THRESHOLD_BYTES) {
    const { buffer, mimeType, compressed } = await compressVideoConditioningImageBuffer(
      rawBuffer,
      'image/png'
    )
    if (compressed) {
      return { base64: buffer.toString('base64'), mimeType }
    }
  }
  return { base64: source, mimeType: 'image/png' }
}

/** Dedupe and cap negative prompt terms for Omni (reduces false-positive safety triggers). */
export function compactOmniNegativePrompt(raw?: string, maxTerms = 24): string {
  if (!raw?.trim()) return ''
  const terms = raw
    .split(/[,;]/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
  const unique = [...new Set(terms)]
  return unique.slice(0, maxTerms).join(', ')
}

export function appendNegativePrompt(prompt: string, negativePrompt?: string): string {
  const compact = compactOmniNegativePrompt(negativePrompt)
  if (!compact) return prompt
  return `${prompt.trim()}\n\nNegative prompt (exclude): ${compact}`
}

/** Image parts that are reference plates, not the start or end frame. */
export function countOmniReferenceImageParts(
  input: unknown,
  options: { startFrame?: string; lastFrame?: string } = {}
): number {
  if (!Array.isArray(input)) return 0
  const images = input.filter(
    (part) =>
      part &&
      typeof part === 'object' &&
      (part as { type?: string }).type === 'image'
  ).length
  let reserved = 0
  if (options.startFrame) reserved += 1
  if (options.lastFrame) reserved += 1
  return Math.max(0, images - reserved)
}

/**
 * Refuse a text-only Omni call when labeled references were resolved.
 * Returns the reference image-part count that will be logged.
 */
export function assertOmniReferenceImagesAttached(
  input: unknown,
  options: OmniInteractionBuildOptions = {}
): number {
  const count = countOmniReferenceImageParts(input, options)
  const required = options.requiredReferenceCount ?? 0
  if (required > 0 && count < required) {
    throw new Error(
      `Omni reference images were resolved (${required}) but the Interactions body has ${count} reference image part(s). Refusing text-only generation.`
    )
  }
  return count
}

function inferOmniVideoTask(options: OmniInteractionBuildOptions): OmniVideoTask | undefined {
  // Vertex AI Interactions API rejects `previous_interaction_id` whenever `video_config.task` is set.
  if (options.previousInteractionId) return undefined
  if (options.task) return options.task
  if ((options.referenceImages?.length ?? 0) > 0) return 'reference_to_video'
  if (options.startFrame) return 'image_to_video'
  return 'text_to_video'
}

function buildSourceVideoPart(
  options: OmniInteractionBuildOptions
): { type: 'video'; uri?: string; data?: string; mime_type: string } | null {
  const mimeType = options.sourceVideoMimeType || 'video/mp4'
  if (options.sourceVideoUri?.trim()) {
    return {
      type: 'video',
      uri: options.sourceVideoUri.trim(),
      mime_type: mimeType,
    }
  }
  if (options.sourceVideoBase64?.trim()) {
    return {
      type: 'video',
      data: options.sourceVideoBase64.trim(),
      mime_type: mimeType,
    }
  }
  return null
}

function buildRefPositiveGuardrails(prompt: string, negativePrompt?: string): string {
  const neg = (negativePrompt || '').toLowerCase()
  if (!neg) return ''
  const lowerPrompt = prompt.toLowerCase()
  const clauses: string[] = []
  if (
    (/\blip\s*sync\b|\btalking\b|\bdialogue\b/.test(neg)) &&
    !/\bmouth(?:s)?\s+remain(?:s)?\s+closed\b|\bno\s+lip[- ]?sync\b/.test(lowerPrompt)
  ) {
    clauses.push('Silent visual action only; mouths remain closed with no lip-sync')
  }
  if (
    /\bover-the-shoulder foreground person\b|\bback of second person head\b/.test(neg) &&
    !/\bno foreground silhouette\b|\bno extra people\b/.test(lowerPrompt)
  ) {
    clauses.push('Keep frame clear of any unreferenced foreground person or second head')
  }
  if (
    /\bteleport|floating|morphing|extra fingers|gravity\b/.test(neg) &&
    !/\brigid object permanence\b/.test(lowerPrompt)
  ) {
    clauses.push('Maintain rigid object permanence, natural gravity, and consistent spatial scale')
  }
  if (
    /\bno\s+subtitles\b|\bno\s+on-screen\s+captions\b|\bsubtitles\b/.test(neg) &&
    !/\bno\s+subtitles\b|\bno\s+on-screen\s+text\b/.test(lowerPrompt)
  ) {
    clauses.push('Clean frame with no subtitles, no captions, and no overlaid text')
  }
  if (
    /\bno\s+background\s+music\b|\bno\s+music\b/.test(neg) &&
    !/\bno\s+background\s+music\b|\bno\s+music\b/.test(lowerPrompt)
  ) {
    clauses.push('Natural dialogue and room tone only with no background music')
  }
  return clauses.join('. ')
}

async function resolveAudioReferencePart(
  audioRef?: OmniAudioReference | null
): Promise<{ type: 'audio'; uri?: string; data?: string; mime_type: string } | null> {
  if (!audioRef) return null
  const fallbackMime = audioRef.mimeType || 'audio/wav'
  if (audioRef.base64?.trim()) {
    return {
      type: 'audio',
      data: audioRef.base64.trim(),
      mime_type: fallbackMime,
    }
  }
  const url = audioRef.url?.trim()
  if (!url) return null
  if (url.startsWith('gs://')) {
    return {
      type: 'audio',
      uri: url,
      mime_type: fallbackMime,
    }
  }
  if (url.startsWith('data:')) {
    const match = url.match(/^data:([^;]+);base64,(.+)$/)
    if (match) {
      return { type: 'audio', data: match[2], mime_type: match[1] }
    }
  }
  if (url.startsWith('http')) {
    try {
      const response = await fetch(url)
      if (!response.ok) return null
      const buf = Buffer.from(await response.arrayBuffer())
      if (buf.length === 0 || buf.length > 10 * 1024 * 1024) return null
      const mimeType = (response.headers.get('content-type') || fallbackMime).split(';')[0].trim()
      return {
        type: 'audio',
        data: buf.toString('base64'),
        mime_type: mimeType,
      }
    } catch (err) {
      console.warn('[Omni Video] Audio reference fetch skipped:', err)
      return null
    }
  }
  return null
}

/** Build multimodal input array for the Interactions API */
export async function buildOmniInteractionInput(
  prompt: string,
  options: OmniInteractionBuildOptions = {}
): Promise<OmniInteractionInput> {
  const sourceVideoPart = buildSourceVideoPart(options)

  // Live-verified Vertex rule: `task: 'upscale'` rejects any text input parts.
  // It accepts ONLY the source video part (`{ type: 'video', uri | data, mime_type }`).
  if (options.task === 'upscale') {
    if (!sourceVideoPart) {
      throw new Error('Omni upscale requires a source video URI or base64 payload')
    }
    return [sourceVideoPart]
  }

  const hasReferenceImages = (options.referenceImages?.length ?? 0) > 0
  const isBookendFTV = Boolean(options.startFrame && options.lastFrame && !hasReferenceImages)
  const refGuardrails = hasReferenceImages
    ? buildRefPositiveGuardrails(prompt, options.negativePrompt)
    : ''
  const textPrompt = hasReferenceImages
    ? refGuardrails
      ? `${prompt.trim().replace(/\.+$/, '')}. ${refGuardrails}.`
      : prompt.trim()
    : appendNegativePrompt(prompt, options.negativePrompt)
  const baseCinematicPrompt = options.omniMultiShot
    ? `${textPrompt.trim()}\n\nCinematic multi-shot sequence: vary coverage with smooth transitions between distinct shots in one continuous clip.`
    : textPrompt
  const FTV_BOOKEND_ANCHOR =
    'First-and-last-frame interpolation: the first attached image is the exact opening frame (0s) and the second attached image is the exact closing frame (final frame). Transition smoothly and continuously from the opening frame to arrive precisely at the closing frame composition, pose, and framing.'
  const cinematicPrompt =
    isBookendFTV && !/\bfirst attached image is the exact opening frame\b/i.test(baseCinematicPrompt)
      ? `${FTV_BOOKEND_ANCHOR}\n\n${baseCinematicPrompt.trim()}`
      : baseCinematicPrompt
  const parts: Array<{ type: string; text?: string; data?: string; mime_type?: string; uri?: string }> = []

  if (sourceVideoPart) {
    parts.push(sourceVideoPart)
  }

  if (options.referencePromptPreamble?.trim()) {
    parts.push({ type: 'text', text: options.referencePromptPreamble.trim() })
  }

  // Pure 2-frame Bookend FTV on Omni 1.2 Flash: pass [startImage, endImage, textPrompt]
  // contiguously without interleaved text captions between the two keyframes so the Interactions
  // API pairs them strictly as first-and-last-frame interpolation endpoints.
  if (isBookendFTV) {
    const startImg = await resolveImageBase64(options.startFrame!)
    parts.push({ type: 'image', data: startImg.base64, mime_type: startImg.mimeType })
    const endImg = await resolveImageBase64(options.lastFrame!)
    parts.push({ type: 'image', data: endImg.base64, mime_type: endImg.mimeType })
  } else {
    if (options.startFrame) {
      if (hasReferenceImages) {
        parts.push({ type: 'text', text: WIDE_OPENING_FRAME_CAPTION })
      } else if (Boolean(options.lastFrame)) {
        parts.push({ type: 'text', text: OPENING_FRAME_CAPTION })
      }
      const { base64, mimeType } = await resolveImageBase64(options.startFrame)
      parts.push({ type: 'image', data: base64, mime_type: mimeType })
    }

    if (options.lastFrame) {
      parts.push({ type: 'text', text: CLOSING_FRAME_CAPTION })
      const { base64, mimeType } = await resolveImageBase64(options.lastFrame)
      parts.push({ type: 'image', data: base64, mime_type: mimeType })
    }
  }

  if (options.referenceImages?.length) {
    for (const ref of options.referenceImages.slice(0, MAX_OMNI_VIDEO_REFERENCE_IMAGES)) {
      const imageSource = ref.base64Image || ref.imageUrl || ref.url
      if (!imageSource) continue
      if (ref.label?.trim()) {
        parts.push({ type: 'text', text: ref.label.trim() })
      }
      const { base64, mimeType } = await resolveImageBase64(imageSource)
      parts.push({ type: 'image', data: base64, mime_type: mimeType })
    }
  }

  // Allowlist-gated Omni Audio Reference input (enabled via OMNI_AUDIO_REFERENCE_ENABLED=true;
  // automatically stripped on 400 retry inside videoClient.ts if GCP project is not allowlisted).
  if (isOmniAudioReferenceEnabled() && options.audioReference && !options.omitAudioReference) {
    const audioPart = await resolveAudioReferencePart(options.audioReference)
    if (audioPart) {
      if (options.audioReference.label?.trim()) {
        parts.push({ type: 'text', text: options.audioReference.label.trim() })
      }
      parts.push(audioPart)
    }
  }

  parts.push({ type: 'text', text: cinematicPrompt })

  if (
    hasReferenceImages &&
    (process.env.OMNI_LOG_FINAL_PROMPT === 'true' ||
      process.env.OMNI_LOG_FINAL_PROMPT === '1')
  ) {
    const textParts = parts
      .filter((p) => p.type === 'text' && p.text?.trim())
      .map((p) => p.text!.trim())
    console.log('[Omni Video] Final REF text parts:', JSON.stringify(textParts))
  }

  if (parts.length === 1 && parts[0].type === 'text') {
    return cinematicPrompt
  }
  return parts
}

/** Build Interactions API request body for Omni video generation, upscaling, or editing */
export async function buildOmniInteractionRequestBody(
  model: string,
  prompt: string,
  options: OmniInteractionBuildOptions = {},
  background = true
): Promise<Record<string, unknown>> {
  const task = inferOmniVideoTask(options)
  const input = await buildOmniInteractionInput(prompt, options)
  const isUpscale = task === 'upscale'
  const isEdit = task === 'edit' || Boolean(options.previousInteractionId && options.omitAspectRatio)

  const responseFormat: Record<string, unknown> = {
    type: 'video',
  }

  // Vertex rejects `aspect_ratio` on `edit` and `upscale` (preserves input aspect ratio)
  if (!isUpscale && !isEdit && !options.omitAspectRatio) {
    responseFormat.aspect_ratio = options.aspectRatio || '16:9'
  }

  if (!options.omitDelivery) {
    if (options.delivery === 'uri' && options.gcsOutputUri?.trim()) {
      responseFormat.delivery = 'uri'
      responseFormat.gcs_uri = options.gcsOutputUri.trim()
    } else {
      responseFormat.delivery = 'inline'
    }
  }

  // Upscale preserves the source video duration and must not send a duration override
  if (!isUpscale && options.durationSeconds != null) {
    responseFormat.duration = formatOmniDuration(options.durationSeconds)
  }
  responseFormat.resolution = normalizeOmniResolution(options.resolution)

  const body: Record<string, unknown> = {
    model,
    input,
    response_format: responseFormat,
    background,
  }

  // frame_rate, thinking_level, and multi_shot are not in the Interactions
  // video schema. Sending them returns 400. Multi-shot direction stays in the
  // prompt text (see buildOmniInteractionInput).
  // Additionally, `generation_config.video_config.task` must be omitted when
  // `previous_interaction_id` is provided (live-verified Vertex constraint).
  if (task) {
    body.generation_config = {
      video_config: {
        task,
      },
    }
  }

  if (isOmniVideoSafetySettingsEnabled() && !options.omitSafetySettings) {
    body.safety_settings = getOmniVideoSafetySettings()
  }

  if (options.previousInteractionId) {
    body.previous_interaction_id = normalizeOmniInteractionId(options.previousInteractionId)
  }

  return body
}

export interface ExtractedOmniVideo {
  videoUrl?: string
  videoBase64?: string
  mimeType?: string
  veoVideoRef?: string
  veoVideoRefExpiry?: string
}

function interactionRefFromId(interactionId?: string): string | undefined {
  if (!interactionId) return undefined
  return interactionId.startsWith('interaction:')
    ? interactionId
    : `interaction:${interactionId}`
}

function expiryIso(hours = OMNI_INTERACTION_TTL_HOURS): string {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()
}

/** Extract video output from a completed Interactions API response */
export function extractVideoFromOmniInteraction(
  data: Record<string, unknown>
): ExtractedOmniVideo | null {
  const interactionId = typeof data.id === 'string' ? data.id : undefined
  const veoVideoRef = interactionRefFromId(interactionId)
  const veoVideoRefExpiry = veoVideoRef ? expiryIso() : undefined

  const steps = Array.isArray(data.steps) ? data.steps : []
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue
    const stepObj = step as Record<string, unknown>
    if (stepObj.type !== 'model_output') continue
    const content = Array.isArray(stepObj.content) ? stepObj.content : []
    for (const item of content) {
      if (!item || typeof item !== 'object') continue
      const contentObj = item as Record<string, unknown>
      if (contentObj.type !== 'video') continue

      const mimeType = typeof contentObj.mime_type === 'string' ? contentObj.mime_type : 'video/mp4'
      if (typeof contentObj.data === 'string' && contentObj.data.length > 0) {
        return {
          videoUrl: `data:${mimeType};base64,${contentObj.data}`,
          videoBase64: contentObj.data,
          mimeType,
          veoVideoRef,
          veoVideoRefExpiry,
        }
      }
      if (typeof contentObj.uri === 'string' && contentObj.uri.length > 0) {
        let extractedRef: string | undefined
        const fileMatch = contentObj.uri.match(/files\/([^/?]+)/)
        if (fileMatch) extractedRef = `files/${fileMatch[1]}`
        return {
          videoUrl: contentObj.uri,
          mimeType,
          veoVideoRef: veoVideoRef ?? extractedRef,
          veoVideoRefExpiry: veoVideoRef ? veoVideoRefExpiry : extractedRef ? expiryIso() : undefined,
        }
      }
    }
  }

  // SDK-only convenience field (some responses may include it)
  const outputVideo = data.output_video as Record<string, unknown> | undefined
  if (outputVideo) {
    const mimeType = typeof outputVideo.mime_type === 'string' ? outputVideo.mime_type : 'video/mp4'
    if (typeof outputVideo.data === 'string') {
      return {
        videoUrl: `data:${mimeType};base64,${outputVideo.data}`,
        videoBase64: outputVideo.data,
        mimeType,
        veoVideoRef,
        veoVideoRefExpiry,
      }
    }
    if (typeof outputVideo.uri === 'string') {
      return {
        videoUrl: outputVideo.uri,
        mimeType,
        veoVideoRef,
        veoVideoRefExpiry,
      }
    }
  }

  return null
}

/** Map Interactions API status string to internal video status */
export function mapOmniInteractionStatus(
  status: string | undefined
): 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' {
  const normalized = (status || '').toLowerCase()
  if (normalized === 'completed') return 'COMPLETED'
  if (normalized === 'failed' || normalized === 'cancelled') return 'FAILED'
  if (normalized === 'in_progress' || normalized === 'processing') return 'PROCESSING'
  return 'PROCESSING'
}

/**
 * Vertex AI image generation (production media path).
 *
 * All Imagen endpoints were retired 2026-06-30, so every image request — with or
 * without reference images — goes through Gemini Image on Vertex (generateContent).
 */

import { AsyncLocalStorage } from 'node:async_hooks'
import { GoogleAuth } from 'google-auth-library'
import { getVertexAIAuthToken } from '@/lib/vertexai/client'
import {
  ByokRateLimitError,
  parseGoogleServiceAccountJson,
  type ResolvedVertexCredential,
} from '@/lib/byok/resolveProviderCredential'
import { fetchReferenceImageAsBase64 } from '@/lib/storage/fetchReferenceImage'
import { escalateImagePromptForRetry } from '@/lib/generation/imagePolicyEscalation'
import {
  GEMINI_IMAGE_MODELS,
  isDesignerGeminiImageModel,
  resolveDesignerGeminiImageModel,
  resolveDraftGeminiImageModel,
  resolveNanoBanana3Model,
  supportsGeminiImageThinkingLevel,
  supportsNanoBanana3Features,
} from '@/lib/config/modelConfig'
import { priorityPaygoHeaders } from '@/lib/vertexai/priorityPaygo'
import { runInVertexImageGate } from '@/lib/vertexai/vertexImageGate'
import {
  acquireImageGenerationLease,
  getImageAdmissionCooldownMs,
  noteImageGenerationCooldown,
  paceOutboundVertexFetch,
  recordNestedVertexDispatchAttempt,
  recordVertexRollingTokens,
  VertexDispatchDeferredError,
} from '@/lib/vertexai/vertexDispatchBucket'
import { fullJitterDelayMs } from '@/lib/utils/retry'
import { getGeminiImageSafetySettings } from '@/lib/vertexai/safety'
import { MAX_REFERENCE_IMAGES_ECO } from '@/lib/vision/referenceLimits'
import { combineAbortSignals } from '@/lib/utils/abortSignals'
import { identityPlatesNeed560Warn } from '@/lib/vertexai/identityReferencePartName'
import {
  measureKeyframeVisualDelta,
  resolveImageSourceToBuffer,
} from '@/lib/vision/keyframeDeltaCheck'

export { identityPlatesNeed560Warn, isIdentityReferencePartName } from '@/lib/vertexai/identityReferencePartName'

export type VertexImageTier = 'eco' | 'designer' | 'director'
export type VertexThinkingLevel = 'minimal' | 'low' | 'medium' | 'high'

const GEMINI_IMAGE_TIER_CONFIG = {
  eco: { model: GEMINI_IMAGE_MODELS.flash, maxResolution: '2K' },
  designer: { model: GEMINI_IMAGE_MODELS.nanoBanana3, maxResolution: '4K' },
  director: { model: GEMINI_IMAGE_MODELS.nanoBanana3, maxResolution: '4K' },
} as const

let proModelRateLimitedUntil: number | null = null
const RATE_LIMIT_COOLDOWN_MS = 60_000
const MAX_RETRIES = 3
const INITIAL_RETRY_DELAY_MS = 2000
const MAX_RETRY_DELAY_MS = 10_000
/**
 * 429 ladder for Flash and identity-ref Pro. Generic 2s/4s/8s burned ~45s of
 * short retries on flash then failed (production 2026-09-11 draft beats).
 */
const RATE_LIMIT_RETRY_DELAYS_MS = [5_000, 15_000, 30_000] as const
/**
 * Flash image defaults to minimal thinking and should finish inside this.
 * Pro image (`gemini-3-pro-image`) only supports thinking level HIGH, which
 * is also its default, so Final 2K stills need a longer ceiling or they are
 * cancelled while Gemini is still rendering. Both stay well under the 280s
 * route budget. Do not hold the fetch until that budget — that is what stacked
 * orphaned calls into 429s.
 */
const FLASH_REQUEST_TIMEOUT_MS = 90_000
const PRO_REQUEST_TIMEOUT_MS = 180_000
/**
 * Reference attach and auth. Kept off the provider timer so a slow download
 * cannot consume the render budget or cancel a call that was never sent.
 */
const PREP_TIMEOUT_MS = 20_000
/** Below this there is no point issuing the request at all. */
const MIN_REQUEST_TIMEOUT_MS = 10_000

/** Marker so scene route does not re-burst another full outer×inner 429 ladder. */
export const IDENTITY_REF_RATE_LIMIT_EXHAUSTED =
  'identity-ref rate limit exhausted'

/**
 * Marker for a 429 surrendered on the first attempt rather than slept through.
 * Distinct from the exhausted ladder above: the beat is stamped failed so
 * sibling frames can finish; the user regenerates this still later.
 */
export const RATE_LIMIT_FAILED_FAST = 'rate limit failed fast'

/** Marker for a caller-supplied budget running out mid-ladder. */
export const IMAGE_DEADLINE_EXCEEDED = 'image generation deadline exceeded'

/** Parent generate-image / Express abort — stop Vertex, do not eco-fallback or retry. */
export const VERTEX_IMAGE_ABORTED_BY_CLIENT = 'abortedByClient'

export function isVertexImageAbortedByClient(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true
  const msg = String((err as { message?: unknown })?.message || err || '')
  return msg.includes(VERTEX_IMAGE_ABORTED_BY_CLIENT)
}

function throwAbortedByClient(model?: string): never {
  console.warn(
    `[Vertex Gemini Image] abortedByClient${model ? ` (model=${model})` : ''} — Vertex fetch cancelled`
  )
  throw new Error(`Vertex Gemini Image error: ${VERTEX_IMAGE_ABORTED_BY_CLIENT}`)
}

function deadlinePassed(deadlineAt?: number): boolean {
  return deadlineAt != null && Date.now() >= deadlineAt
}

/**
 * Per-attempt timeout, shortened to land inside the caller's deadline. Without
 * this the client's own timeout plus its retry ladder can outlast the
 * serverless function that is waiting on it.
 *
 * Flash fail-fast stills abort at 90s. Pro/Final abort at 180s so HIGH thinking
 * can finish. Leaving the fetch open until the route deadline kept Gemini
 * generating after the beat should have been cancelled, and the next admit
 * then walked into a 429.
 */
function boundedTimeout(ceiling: number, deadlineAt: number | undefined): number {
  if (deadlineAt == null) return ceiling
  const remaining = deadlineAt - Date.now()
  return Math.min(ceiling, Math.max(MIN_REQUEST_TIMEOUT_MS, remaining))
}

function providerTimeoutFor(model: string, deadlineAt: number | undefined): number {
  const ceiling = isDesignerGeminiImageModel(model) ? PRO_REQUEST_TIMEOUT_MS : FLASH_REQUEST_TIMEOUT_MS
  return boundedTimeout(ceiling, deadlineAt)
}

function logImageAttemptAbort(details: {
  model: string
  phase: 'attach' | 'vertex'
  attachMs: number
  vertexMs: number
  timeoutMs: number
}): void {
  console.warn(
    `[Vertex Gemini Image] aborted phase=${details.phase} model=${details.model} attachMs=${details.attachMs} vertexMs=${details.vertexMs} timeoutMs=${details.timeoutMs}`
  )
}

function abortError(): Error {
  const aborted = new Error('The operation was aborted')
  aborted.name = 'AbortError'
  return aborted
}

/**
 * Parent cancel and our own provider timer share one signal. A parent cancel is
 * reported as abortedByClient; the timer stays an AbortError so the lease
 * layer can tell a pre-dispatch cancel from a provider call we disconnected.
 */
function throwIfImageAborted(signal: AbortSignal, parent?: AbortSignal, model?: string): void {
  if (!signal.aborted && !parent?.aborted) return
  if (parent?.aborted) throwAbortedByClient(model)
  throw abortError()
}

/**
 * Unblock when `signal` aborts. The underlying work may still be running.
 * `Promise.resolve` covers mocks that return a bare value instead of a thenable.
 */
function awaitWithAbort<T>(work: Promise<T> | T, signal: AbortSignal): Promise<T> {
  const promise = Promise.resolve(work)
  if (signal.aborted) {
    promise.catch(() => {})
    return Promise.reject(abortError())
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', onAbort)
      fn()
    }
    const onAbort = () => finish(() => reject(abortError()))
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => finish(() => resolve(value)),
      (err) => finish(() => reject(err))
    )
  })
}

/**
 * Once generateContent is on the wire, Gemini keeps the job after we abort.
 * The shared slot stays occupied until its score expires. Releasing is only
 * correct before that request is sent (a cancel while still waiting to dispatch).
 */
function shouldAbandonImageLease(err: unknown, providerRequestSent: boolean): boolean {
  if (!providerRequestSent) return false
  if (isVertexImageAbortedByClient(err)) return true
  return err instanceof Error && err.name === 'AbortError'
}

function referenceCountExceedsEcoCap(referenceImages?: VertexReferenceImage[]): boolean {
  return (referenceImages?.length ?? 0) > MAX_REFERENCE_IMAGES_ECO
}

function hasIdentityReferenceImages(options: GenerateVertexImageOptions): boolean {
  return (options.referenceImages?.length ?? 0) > 0
}

function canFallbackToEcoTier(options: GenerateVertexImageOptions): boolean {
  // Express fail-fast: stay on the requested tier. A salvage frame from eco
  // (or a later pro retry) is the result the user would regenerate anyway.
  if (options.failFastOnRateLimit) return false
  // Identity / wardrobe lock jobs must stay on the pro image model. A warm-instance
  // 429 cooldown previously forced flash, which then rate-limited and still hit
  // IMAGE_SAFETY (production 2026-08-07 Scene Headshot logs).
  if (hasIdentityReferenceImages(options)) return false
  return !referenceCountExceedsEcoCap(options.referenceImages)
}

/**
 * One pro retry when flash refuses an identity-ref frame.
 *
 * `canFallbackToEcoTier` refuses the reverse move because flash both rate-limited
 * and hit IMAGE_SAFETY on identity work (production 2026-08-07). Animatic beats
 * request eco explicitly, which bypasses that guard, so the protection has to be
 * restored from this side: a refusal costs one pro attempt, not the frame.
 *
 * The escalated attempt carries a softened prompt. Re-sending the refused
 * wording verbatim produced a rendered frame that ignored its identity
 * references — pro kept the composition and put an invented face in it, which
 * likeness validation then scored at 30% (production 2026-09-12 beat frames).
 * A caller cannot tell that apart from ordinary drift, so the result is flagged.
 */
function escalateEcoRefusalToPro(
  model: string,
  options: GenerateVertexImageOptions,
  reason: string
): Promise<VertexImageResult> | null {
  if (
    !model.includes('flash-image') ||
    !hasIdentityReferenceImages(options) ||
    options.escalatedFromEcoTier ||
    deadlinePassed(options.deadlineAt)
  ) {
    return null
  }
  console.warn(
    `[Vertex Gemini Image] ${model} returned no image for an identity-ref frame (${reason}); escalating to ${resolveDesignerGeminiImageModel()}`
  )
  const softenedPrompt = escalateImagePromptForRetry(options.prompt, 1, {
    skipProductionStillFraming: options.skipProductionStillFraming,
  })
  if (softenedPrompt !== options.prompt) {
    console.warn(
      '[Vertex Gemini Image] Softened the refused action language before the pro attempt — an unchanged prompt returns a frame that ignores the identity references'
    )
  }
  return generateVertexGeminiImage(
    {
      ...options,
      prompt: softenedPrompt,
      modelTier: 'designer',
      escalatedFromEcoTier: true,
    },
    0
  ).then((result) => ({ ...result, policyRefusalRecovered: true }))
}

async function sleepWithBackoff(attempt: number): Promise<void> {
  const delay = fullJitterDelayMs({
    attempt,
    baseMs: INITIAL_RETRY_DELAY_MS,
    capMs: MAX_RETRY_DELAY_MS,
  })
  await new Promise((r) => setTimeout(r, delay))
}

function parseRetryAfterMs(response: Response): number | null {
  const raw = response.headers.get('retry-after')
  if (!raw?.trim()) return null
  const asSeconds = Number(raw)
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.min(60_000, Math.max(1_000, asSeconds * 1000))
  }
  const asDate = Date.parse(raw)
  if (Number.isFinite(asDate)) {
    const delta = asDate - Date.now()
    if (delta > 0) return Math.min(60_000, Math.max(1_000, delta))
  }
  return null
}

async function sleepRateLimitBackoff(
  attempt: number,
  response?: Response
): Promise<void> {
  const retryAfter = response ? parseRetryAfterMs(response) : null
  const scheduled =
    RATE_LIMIT_RETRY_DELAYS_MS[
      Math.min(attempt, RATE_LIMIT_RETRY_DELAYS_MS.length - 1)
    ] ?? 30_000
  const delay = fullJitterDelayMs({
    attempt: 0,
    baseMs: scheduled,
    capMs: scheduled,
    retryAfterMs: retryAfter ?? 0,
  })
  await new Promise((r) => setTimeout(r, delay))
}

const byokImageAuthClientCache = new Map<string, Promise<any>>()

async function getByokServiceAccountAccessToken(serviceAccountJson: string): Promise<{
  accessToken: string
  projectId: string
}> {
  const parsed = parseGoogleServiceAccountJson(serviceAccountJson)
  if (!parsed) {
    throw new Error('Invalid BYOK Google Service Account JSON for image generation')
  }
  const cacheKey = `${parsed.project_id}:${parsed.client_email}`
  let clientPromise = byokImageAuthClientCache.get(cacheKey)
  if (!clientPromise) {
    const auth = new GoogleAuth({
      credentials: parsed,
      scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    })
    clientPromise = auth.getClient().catch((err) => {
      byokImageAuthClientCache.delete(cacheKey)
      throw err
    })
    byokImageAuthClientCache.set(cacheKey, clientPromise)
  }
  const client = await clientPromise
  const tokenResponse = await client.getAccessToken()
  if (!tokenResponse?.token) {
    throw new Error('Failed to mint OAuth2 access token for BYOK service account')
  }
  return { accessToken: tokenResponse.token, projectId: parsed.project_id }
}

let platformImageProjectRotationIndex = 0

export function getConfiguredVertexImageProjectIds(): string[] {
  const fromList = (process.env.VERTEX_PROJECT_IDS || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  if (fromList.length > 0) return fromList
  const fallback = (process.env.VERTEX_PROJECT_ID || process.env.GCP_PROJECT_ID || '').trim()
  return fallback ? [fallback] : []
}

function getVertexImageConfig(triedProjectIds?: ReadonlySet<string>) {
  const projectIds = getConfiguredVertexImageProjectIds()
  // Only the image-specific variable pins a region. VERTEX_LOCATION is set for
  // text and Cloud SQL on every deployment, so treating it as a pin would keep
  // image traffic regional everywhere and defeat the global default below.
  const pinnedLocation = process.env.VERTEX_IMAGE_LOCATION?.trim()
  const location =
    pinnedLocation ||
    process.env.VERTEX_LOCATION ||
    process.env.GCP_REGION ||
    'us-central1'
  if (projectIds.length === 0) {
    throw new Error('VERTEX_PROJECT_ID or GCP_PROJECT_ID must be configured for image generation')
  }
  let projectId: string
  if (projectIds.length === 1) {
    projectId = projectIds[0]
  } else {
    const untried = triedProjectIds?.size
      ? projectIds.filter((id) => !triedProjectIds.has(id))
      : projectIds
    const pool = untried.length > 0 ? untried : projectIds
    const idx = platformImageProjectRotationIndex % pool.length
    platformImageProjectRotationIndex = (platformImageProjectRotationIndex + 1) % 100_000
    projectId = pool[idx]
  }
  return {
    projectId,
    projectIds,
    location,
    regionPinned: Boolean(pinnedLocation),
  }
}

function resolveImageBucketNamespace(options: {
  bucketNamespace?: string
  byokCredential?: ResolvedVertexCredential
}): string {
  return options.bucketNamespace ?? options.byokCredential?.bucketNamespace ?? 'platform'
}

/**
 * Resolve Vertex location + endpoint for Gemini image models.
 *
 * Global is the default for every Gemini image model, not just Gemini 3.
 * A 429 here is Dynamic Shared Quota contention rather than a project limit,
 * and the global endpoint answers it by routing each request to whichever
 * region currently has capacity — Google's documented first remedy. Pinning
 * `VERTEX_IMAGE_LOCATION` opts back into one region for data residency, which
 * Gemini 3 image models cannot honor because they are global-only.
 */
export function resolveVertexGeminiImageEndpoint(args: {
  model: string
  projectId: string
  regionalLocation: string
  regionPinned?: boolean
}): { endpoint: string; effectiveLocation: string; apiVersion: string } {
  const requiresGlobalEndpoint =
    args.model.includes('gemini-3') || args.model.includes('nano-banana')
  const effectiveLocation =
    requiresGlobalEndpoint || !args.regionPinned ? 'global' : args.regionalLocation
  const isPreview = args.model.includes('preview')
  const apiVersion = isPreview ? 'v1beta1' : 'v1'
  const baseUrl =
    effectiveLocation === 'global'
      ? 'https://aiplatform.googleapis.com'
      : `https://${effectiveLocation}-aiplatform.googleapis.com`
  const endpoint = `${baseUrl}/${apiVersion}/projects/${args.projectId}/locations/${effectiveLocation}/publishers/google/models/${args.model}:generateContent`
  return { endpoint, effectiveLocation, apiVersion }
}

export type VertexImageSize = '1K' | '2K' | '4K' | '8K'
export type VertexImageTask = 'UPSCALE' | 'SVG_LAYERING'
export type VertexImageBackground = 'TRANSPARENT' | 'OPAQUE' | 'AUTO'
export type VertexImageReferenceType = 'BASE_IMAGE' | 'MASK'

export interface VertexReferenceImage {
  imageUrl?: string
  base64Image?: string
  mimeType?: string
  name?: string
  proIdentityCrop?: 'cropped' | 'already-tight' | 'skipped'
  /** Nano Banana 3 hard-mask metadata: marks the base image vs binary edit mask (white=edit, black=lock). */
  referenceType?: VertexImageReferenceType
}

export interface GenerateVertexImageOptions {
  prompt: string
  aspectRatio?: '1:1' | '2:3' | '3:2' | '3:4' | '4:3' | '4:5' | '5:4' | '9:16' | '16:9' | '21:9' | '2:1'
  imageSize?: VertexImageSize
  referenceImages?: VertexReferenceImage[]
  modelTier?: VertexImageTier
  /** Explicit Vertex model override (e.g. `GEMINI_IMAGE_MODELS.nanoBanana3` for NB3-only tasks). */
  modelOverride?: string
  thinkingLevel?: VertexThinkingLevel
  /** Nano Banana 3 specialized task (`UPSCALE` for 2K/4K/8K direct upsampling, `SVG_LAYERING` for layered SVG). */
  imageTask?: VertexImageTask
  /** Nano Banana 3 alpha transparency / background mode (`TRANSPARENT` for RGBA PNG cutouts). */
  imageBackground?: VertexImageBackground
  /** Override response modalities (e.g. `['IMAGE']` for direct upscale / mask edits). */
  responseModalities?: Array<'TEXT' | 'IMAGE'>
  negativePrompt?: string
  /**
   * Express fail-fast: one Vertex attempt, then throw.
   *
   * Skips the 429 sleep ladder, timeout/503 inner retries, and eco↔pro
   * fallback. IMAGE_SAFETY still escalates flash→rewritten pro so Express
   * exhausts Google before failing the frame.
   */
  failFastOnRateLimit?: boolean
  /** Internal: this call is already the pro retry of a refused eco request. */
  escalatedFromEcoTier?: boolean
  /** Throw if any requested reference image fails to download instead of silently dropping it. */
  requireAllReferenceImages?: boolean
  /** Policy ladder attempts (used by vertexImageWithKlingFallback). */
  policyMaxAttempts?: number
  /** Un-escalated prompt for policy retries (Safety passes the pre-rewritten prompt separately). */
  policyBasePrompt?: string
  /** Escalation steps already applied to `prompt` before the policy ladder (Safety: 1). */
  policyEscalationOffset?: number
  /** Skip wardrobe “production still” framing on policy retries (scene/beat frames). */
  skipProductionStillFraming?: boolean
  /** Shot scale so a structured still can reassemble TASK occupancy after a policy rewrite. */
  shotType?: string
  allowTypography?: boolean
  /**
   * Absolute epoch-ms cutoff covering this call and every retry it makes.
   * Attempts are shortened to fit it and no further attempt starts past it.
   */
  deadlineAt?: number
  /**
   * Parent generate-image request abort (client disconnect / Express timeout).
   * Combined with the per-attempt timeout so Vertex stops when the child is cancelled.
   */
  signal?: AbortSignal
  /** Optional resolved BYOK Google credential (API key or Service Account JSON). */
  byokCredential?: ResolvedVertexCredential
  /** Isolated dispatch bucket namespace ('platform' or 'byok:<hash>'). */
  bucketNamespace?: string
  /** Internal: platform project IDs already tried on 429 in this request. */
  _triedProjectIds?: ReadonlySet<string>
}

export type VertexImageOptions = GenerateVertexImageOptions

export interface VertexImageResult {
  imageBase64: string
  mimeType: string
  text?: string
  provider: 'vertex'
  modelId: string
  /**
   * This frame only exists because a refusal was recovered from: the eco model
   * declined the request on content policy and the pro attempt carried softened
   * wording. A refused frame is also the frame most likely to come back with the
   * identity references ignored, so callers use this to decide what to escalate.
   */
  policyRefusalRecovered?: boolean
}

/** Flash and Pro both send labeled images-first. Vertex Image rejects mediaResolution. */
export type VertexImageReferenceLayout = 'flash' | 'pro'

export type VertexTextPart = { text: string }

export type VertexInlineImagePart = {
  inlineData: { mimeType: string; data: string }
  imageMetadata?: { referenceType: VertexImageReferenceType }
}

export type VertexMultimodalPart = VertexTextPart | VertexInlineImagePart

export type VertexResponsePart = {
  text?: string
  thought?: boolean
  inlineData?: { data?: string; mimeType?: string }
  inline_data?: { data?: string; mime_type?: string }
}

export function usesProImageReferenceLayout(model: string): boolean {
  return isDesignerGeminiImageModel(model)
}

export function resolveGeminiImageThinkingConfig(
  model: string,
  thinkingLevel?: VertexThinkingLevel
): { thinkingLevel: 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' } | undefined {
  if (!supportsGeminiImageThinkingLevel(model)) return undefined
  const envLevel =
    typeof process !== 'undefined'
      ? (process.env.VERTEX_GEMINI_IMAGE_THINKING_LEVEL?.trim().toLowerCase() as
          | VertexThinkingLevel
          | undefined)
      : undefined
  const resolved = thinkingLevel || envLevel
  if (!resolved) return undefined
  const upper = resolved.toUpperCase()
  if (upper === 'MINIMAL' || upper === 'LOW' || upper === 'MEDIUM' || upper === 'HIGH') {
    return { thinkingLevel: upper }
  }
  return undefined
}

export function effectiveImageSizeForModel(
  model: string,
  imageSize?: VertexImageSize
): VertexImageSize | undefined {
  if (model.includes('flash-image')) return undefined
  if (imageSize === '8K' && !supportsNanoBanana3Features(model)) return '4K'
  return imageSize
}

type AttachedReferenceImage = {
  mimeType: string
  data: string
  name?: string
  referenceType?: VertexImageReferenceType
}

async function resolveAttachedReferenceImages(
  referenceImages: VertexReferenceImage[],
  requireAllReferenceImages?: boolean
): Promise<AttachedReferenceImage[]> {
  const resolved = await Promise.all(
    referenceImages.map(async (ref): Promise<AttachedReferenceImage | null> => {
      let base64Data = ref.base64Image
      let mimeType = ref.mimeType || 'image/jpeg'

      if (!base64Data && ref.imageUrl) {
        const downloaded = await fetchReferenceImageAsBase64(ref.imageUrl, { label: ref.name })
        base64Data = downloaded.base64
        mimeType = downloaded.mimeType
      }

      if (!base64Data) {
        const label = ref.name || ref.imageUrl || 'unnamed reference'
        if (requireAllReferenceImages) {
          throw new Error(`Failed to download reference image: ${label}`)
        }
        console.warn(`[Vertex Gemini Image] Skipping reference that failed to download: ${label}`)
        return null
      }
      if (base64Data.includes(',')) base64Data = base64Data.split(',')[1] || base64Data

      return {
        mimeType,
        data: base64Data,
        name: ref.name,
        ...(ref.referenceType ? { referenceType: ref.referenceType } : {}),
      }
    })
  )
  const attached = resolved.filter((item): item is AttachedReferenceImage => item != null)

  console.log(
    `[Vertex Gemini Image] Attached ${attached.length}/${referenceImages.length} reference image(s)`
  )
  if (requireAllReferenceImages && attached.length < referenceImages.length) {
    throw new Error(
      `Failed to attach all reference images (${attached.length}/${referenceImages.length})`
    )
  }

  return attached
}

/**
 * Labeled images lead, instruction text follows. Prompt-first caused Flash
 * to commit to a subject before it had seen the identity (right composition,
 * wrong person). Unlabeled plates made `person [1]` and `location [1]` collide
 * on image 1 (Gideon CU Final, 2026-09-18).
 *
 * Gemini 3 Pro Image 400s `mediaResolution` (`MediaResolution is not supported`
 * for ULTRA_HIGH and HIGH). Identity lock is the face CU + landmark legend.
 *
 * Caption text is emitted as-is. Wrapping `ref.name` in another `[...]` made
 * Pro typeset `[person [1]]` / send-index HUD onto the still.
 */
export async function buildMultimodalParts(
  fullPrompt: string,
  referenceImages?: VertexReferenceImage[],
  requireAllReferenceImages?: boolean,
  _layout: VertexImageReferenceLayout = 'flash'
): Promise<VertexMultimodalPart[]> {
  if (!referenceImages?.length) return [{ text: fullPrompt }]

  const attached = await resolveAttachedReferenceImages(
    referenceImages,
    requireAllReferenceImages
  )

  const parts: VertexMultimodalPart[] = []
  for (const ref of attached) {
    const caption = (ref.name || '').trim()
    if (caption) {
      parts.push({ text: caption.endsWith('\n') ? caption : `${caption}\n` })
    }
    parts.push({
      inlineData: { mimeType: ref.mimeType, data: ref.data },
      ...(ref.referenceType
        ? { imageMetadata: { referenceType: ref.referenceType } }
        : {}),
    })
  }
  if (fullPrompt.trim().length > 0) {
    parts.push({ text: fullPrompt })
  }
  return parts
}

/**
 * Prefer the last non-thought image. Pro thinking can emit interim composition
 * tests; Google's last thought image is the final render only when no later
 * non-thought image exists.
 */
export function pickGeneratedImageFromParts(parts: VertexResponsePart[]): {
  imageBase64?: string
  mimeType: string
  text?: string
} {
  let lastAny: { data: string; mimeType: string } | undefined
  let lastNonThought: { data: string; mimeType: string } | undefined
  let text: string | undefined

  for (const part of parts) {
    const inline = part.inlineData || part.inline_data
    if (inline?.data) {
      const image = {
        data: inline.data,
        mimeType: inline.mimeType || inline.mime_type || 'image/png',
      }
      lastAny = image
      if (!part.thought) lastNonThought = image
    } else if (part.text && !part.thought) {
      text = part.text
    }
  }

  const picked = lastNonThought ?? lastAny
  return {
    imageBase64: picked?.data,
    mimeType: picked?.mimeType ?? 'image/png',
    text,
  }
}

export function countPromptImageTokens(usageMetadata: unknown): number | null {
  if (!usageMetadata || typeof usageMetadata !== 'object') return null
  const meta = usageMetadata as Record<string, unknown>
  const details = meta.promptTokensDetails ?? meta.prompt_tokens_details
  if (!Array.isArray(details)) return null

  let total = 0
  let found = false
  for (const entry of details) {
    if (!entry || typeof entry !== 'object') continue
    const rec = entry as Record<string, unknown>
    const modality = String(rec.modality ?? '').toUpperCase()
    if (modality !== 'IMAGE') continue
    const count = Number(rec.tokenCount ?? rec.token_count)
    if (!Number.isFinite(count)) continue
    found = true
    total += count
  }
  return found ? total : null
}

function logPromptImageTokenUsage(
  usageMetadata: unknown,
  model: string,
  referenceImages?: VertexReferenceImage[],
  bucketNamespace: string = 'platform'
): void {
  const referenceCount = referenceImages?.length ?? 0
  if (referenceCount <= 0) return
  const imageTokens = countPromptImageTokens(usageMetadata)
  if (imageTokens == null) {
    console.log(
      `[Vertex Gemini Image] usageMetadata has no IMAGE promptTokensDetails (refs=${referenceCount}, model=${model})`
    )
    return
  }
  const perRef =
    referenceCount > 0 ? Math.round(imageTokens / referenceCount) : null
  console.log(
    `[Vertex Gemini Image] Prompt IMAGE tokens: ${imageTokens} (refs=${referenceCount}${
      perRef != null ? `, perRef=${perRef}` : ''
    }, model=${model})`
  )
  recordVertexRollingTokens('image', imageTokens + 800, Date.now(), bucketNamespace)
  if (imageTokens === 0) {
    console.warn(
      `[Vertex Gemini Image] 0 IMAGE tokens with ${referenceCount} reference(s) attached — Vertex dropped the parts`
    )
  } else if (
    isDesignerGeminiImageModel(model) &&
    perRef != null &&
    perRef <= 560 &&
    identityPlatesNeed560Warn(referenceImages)
  ) {
    console.warn(
      `[Vertex Gemini Image] Pro IMAGE token density ${perRef}/ref — documented 560-token cap; identity lock relies on face crop + landmarks`
    )
  }
}

/** Shared with nested retries so a fetch inside a re-entry still marks the outer lease. */
interface ImageLeaseAttempt {
  providerRequestSent: boolean
  providerAttemptCount: number
}

const imageLeaseHeld = new AsyncLocalStorage<ImageLeaseAttempt>()

/**
 * Hold the shared image lease for the whole top-level call, including the
 * start-gap sleep. Nested retries see the store and do not take a second slot.
 * The sleep happens before `runInVertexImageGate`, so it does not occupy the
 * process gate.
 */
async function runWithinImageLease<T>(
  options: GenerateVertexImageOptions,
  fn: () => Promise<T>
): Promise<T> {
  if (imageLeaseHeld.getStore()) return fn()
  if (options.signal?.aborted) throwAbortedByClient()
  if (options.deadlineAt != null && Date.now() >= options.deadlineAt) return fn()

  const bucketNamespace = resolveImageBucketNamespace(options)
  const isByok = options.byokCredential?.source === 'byok'
  const maxWaitMs =
    options.deadlineAt != null ? Math.max(0, options.deadlineAt - Date.now()) : undefined
  const estimatedTokens = Math.max(800, (options.referenceImages?.length ?? 0) * 1120 + 800)
  const attempt: ImageLeaseAttempt = { providerRequestSent: false, providerAttemptCount: 0 }
  let finishLease: (mode?: 'release' | 'abandon') => Promise<void> = async () => {}
  let finished = false
  const finish = async (mode: 'release' | 'abandon') => {
    if (finished) return
    finished = true
    await finishLease(mode)
  }
  try {
    try {
      finishLease = await acquireImageGenerationLease({
        maxWaitMs,
        signal: options.signal,
        estimatedTokens,
        bucketNamespace,
        ...(isByok && options.byokCredential?.recommendedConcurrency
          ? { maxInFlight: options.byokCredential.recommendedConcurrency }
          : {}),
      })
    } catch (err) {
      if (options.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        throwAbortedByClient()
      }
      if (err instanceof VertexDispatchDeferredError) {
        if (isByok) {
          throw new ByokRateLimitError(
            `BYOK Google image quota deferred (429): retry after ${Math.max(1, Math.ceil(err.retryAfterMs / 1000))}s`,
            {
              provider: 'vertex',
              status: 429,
              retryAfterMs: err.retryAfterMs,
              bucketNamespace,
            }
          )
        }
        const marker = hasIdentityReferenceImages(options)
          ? IDENTITY_REF_RATE_LIMIT_EXHAUSTED
          : RATE_LIMIT_FAILED_FAST
        throw new Error(
          `Vertex Gemini Image error 429: ${marker} after 1 attempt(s): dispatch wait ${err.retryAfterMs}ms`
        )
      }
      throw err
    }
    const result = await imageLeaseHeld.run(attempt, fn)
    await finish('release')
    return result
  } catch (err) {
    await finish(
      shouldAbandonImageLease(err, attempt.providerRequestSent) ? 'abandon' : 'release'
    )
    throw err
  }
}

/**
 * Gemini Image on Vertex (multimodal generateContent).
 *
 * Fail-fast holds the process-wide slot for the whole attempt so a sibling
 * cannot start another generateContent while this 429 is being stamped.
 * Nested re-entry (IMAGE_SAFETY escalate, retryCount reset) is reentrant on
 * the gate and on the image lease. Non-fail-fast still wraps only the outbound
 * fetch so backoff sleeps do not occupy a process slot. The shared lease is
 * the cross-instance cap. It is released when Vertex answers. Once the
 * generateContent request has been sent, a timeout or a disconnect leaves the
 * lease in place so the orphaned provider call still counts.
 */
export async function generateVertexGeminiImage(
  options: GenerateVertexImageOptions,
  retryCount = 0
): Promise<VertexImageResult> {
  return runWithinImageLease(options, () => {
    if (options.failFastOnRateLimit && retryCount === 0) {
      return runInVertexImageGate(() =>
        generateVertexGeminiImageAttempt(options, retryCount)
      )
    }
    return generateVertexGeminiImageAttempt(options, retryCount)
  })
}

async function generateVertexGeminiImageAttempt(
  options: GenerateVertexImageOptions,
  retryCount = 0
): Promise<VertexImageResult> {
  if (options.signal?.aborted) {
    throwAbortedByClient()
  }
  if (deadlinePassed(options.deadlineAt)) {
    throw new Error(`Vertex Gemini Image error: ${IMAGE_DEADLINE_EXCEEDED}`)
  }
  const bucketNamespace = resolveImageBucketNamespace(options)
  const byokCred = options.byokCredential?.source === 'byok' ? options.byokCredential : undefined
  const isByok = Boolean(byokCred)

  const tier = options.modelTier || 'designer'
  const useFlashFallback =
    !isByok &&
    tier !== 'eco' &&
    canFallbackToEcoTier(options) &&
    proModelRateLimitedUntil != null &&
    Date.now() < proModelRateLimitedUntil

  let model: string
  if (options.modelOverride?.trim()) {
    model = options.modelOverride.trim()
  } else if (useFlashFallback) {
    // Separate quota pool fallback when designer model is rate-limited
    model = GEMINI_IMAGE_TIER_CONFIG.eco.model
  } else if (tier === 'eco') {
    model = resolveDraftGeminiImageModel()
  } else {
    model = resolveDesignerGeminiImageModel()
  }

  let endpoint: string
  let effectiveLocation: string
  let activePlatformProjectId: string | undefined
  let platformProjectIds: string[] = []
  let useApiKeyAuth = false

  if (byokCred?.mode === 'byok_api_key' && byokCred.apiKey) {
    endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      byokCred.apiKey
    )}`
    effectiveLocation = 'gemini-api-byok'
    useApiKeyAuth = true
  } else if (byokCred?.mode === 'byok_service_account' && byokCred.serviceAccountJson) {
    const parsedSa = parseGoogleServiceAccountJson(byokCred.serviceAccountJson)
    const byokProjectId = byokCred.projectId || parsedSa?.project_id
    if (!byokProjectId) {
      throw new Error('BYOK Google Service Account is missing project_id')
    }
    const pinnedLocation = process.env.VERTEX_IMAGE_LOCATION?.trim()
    const location =
      pinnedLocation ||
      process.env.VERTEX_LOCATION ||
      process.env.GCP_REGION ||
      'us-central1'
    const resolved = resolveVertexGeminiImageEndpoint({
      model,
      projectId: byokProjectId,
      regionalLocation: location,
      regionPinned: Boolean(pinnedLocation),
    })
    endpoint = resolved.endpoint
    effectiveLocation = resolved.effectiveLocation
  } else {
    const { projectId, projectIds, location, regionPinned } = getVertexImageConfig(
      options._triedProjectIds
    )
    activePlatformProjectId = projectId
    platformProjectIds = projectIds
    const resolved = resolveVertexGeminiImageEndpoint({
      model,
      projectId,
      regionalLocation: location,
      regionPinned,
    })
    endpoint = resolved.endpoint
    effectiveLocation = resolved.effectiveLocation
  }

  if (retryCount === 0) {
    console.log(
      `[Vertex Gemini Image] Generating (tier=${tier}, model=${model}, refs=${options.referenceImages?.length ?? 0}, aspect=${options.aspectRatio ?? 'unset'}, bucket=${bucketNamespace})`
    )
  }

  if (effectiveLocation === 'global') {
    console.log(
      `[Vertex Gemini Image] Using global endpoint for ${model} (routes to the region with spare capacity)`
    )
  } else if (effectiveLocation === 'gemini-api-byok') {
    console.log(`[Vertex Gemini Image] Using BYOK Gemini Developer API endpoint for ${model}`)
  } else {
    console.log(
      `[Vertex Gemini Image] Using pinned region ${effectiveLocation} for ${model} (VERTEX_IMAGE_LOCATION set)`
    )
  }

  let fullPrompt = options.prompt
  if (options.negativePrompt) {
    fullPrompt += `\n\nAVOID the following in the generated image: ${options.negativePrompt}`
  }

  const proLayout = usesProImageReferenceLayout(model)
  const attemptStarted = Date.now()
  const prepController = new AbortController()
  const prepTimeoutMs = boundedTimeout(PREP_TIMEOUT_MS, options.deadlineAt)
  const prepTimeoutId = setTimeout(() => prepController.abort(), prepTimeoutMs)
  const prepSignal = combineAbortSignals(prepController.signal, options.signal)

  let parts: Awaited<ReturnType<typeof buildMultimodalParts>>
  let accessToken = ''
  try {
    throwIfImageAborted(prepSignal, options.signal, model)
    parts = await awaitWithAbort(
      buildMultimodalParts(
        fullPrompt,
        options.referenceImages,
        options.requireAllReferenceImages,
        proLayout ? 'pro' : 'flash'
      ),
      prepSignal
    )
    throwIfImageAborted(prepSignal, options.signal, model)
    if (!useApiKeyAuth) {
      if (byokCred?.mode === 'byok_service_account' && byokCred.serviceAccountJson) {
        const minted = await awaitWithAbort(
          getByokServiceAccountAccessToken(byokCred.serviceAccountJson),
          prepSignal
        )
        accessToken = minted.accessToken
      } else {
        accessToken = await awaitWithAbort(getVertexAIAuthToken(), prepSignal)
      }
    }
    throwIfImageAborted(prepSignal, options.signal, model)
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      logImageAttemptAbort({
        model,
        phase: 'attach',
        attachMs: Date.now() - attemptStarted,
        vertexMs: 0,
        timeoutMs: prepTimeoutMs,
      })
      if (options.signal?.aborted) throwAbortedByClient(model)
    }
    throw error
  } finally {
    clearTimeout(prepTimeoutId)
  }
  const attachMs = Date.now() - attemptStarted

  // For eco/draft Nano Banana 3 calls, default explicitly to 1K ($0.0336/image) and minimal thinking
  // so draft iterations stay fast and 50% cheaper than legacy Flash ($0.067/image).
  const requestedSize: VertexImageSize | undefined =
    options.imageSize ?? (tier === 'eco' && supportsNanoBanana3Features(model) ? '1K' : undefined)
  const effectiveImageSize = effectiveImageSizeForModel(model, requestedSize)
  const requestedThinkingLevel: VertexThinkingLevel | undefined =
    options.thinkingLevel ?? (tier === 'eco' && supportsNanoBanana3Features(model) ? 'minimal' : undefined)
  const thinkingConfig = resolveGeminiImageThinkingConfig(model, requestedThinkingLevel)
  const effectiveTask = supportsNanoBanana3Features(model) ? options.imageTask : undefined
  const effectiveBackground = supportsNanoBanana3Features(model)
    ? options.imageBackground
    : undefined
  const hasImageConfig = Boolean(
    options.aspectRatio || effectiveImageSize || effectiveTask || effectiveBackground
  )
  const requestBody = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseModalities: options.responseModalities ?? ['TEXT', 'IMAGE'],
      ...(thinkingConfig ? { thinkingConfig } : {}),
      ...(hasImageConfig
        ? {
            imageConfig: {
              ...(options.aspectRatio && { aspectRatio: options.aspectRatio }),
              ...(effectiveImageSize && { imageSize: effectiveImageSize }),
              ...(effectiveTask && { task: effectiveTask }),
              ...(effectiveBackground && { background: effectiveBackground }),
            },
          }
        : {}),
    },
    safetySettings: getGeminiImageSafetySettings(),
  }

  let response: Response
  try {
    // The provider ceiling starts here, after refs and auth. A hang in those
    // used to share this timer and cancel the render before Vertex was called.
    response = await runInVertexImageGate(async () => {
      const providerController = new AbortController()
      const requestTimeoutMs = providerTimeoutFor(model, options.deadlineAt)
      const timeoutId = setTimeout(() => providerController.abort(), requestTimeoutMs)
      const requestSignal = combineAbortSignals(providerController.signal, options.signal)
      const vertexStartedAt = Date.now()
      try {
        throwIfImageAborted(requestSignal, options.signal, model)
        await paceOutboundVertexFetch('image', { signal: requestSignal, bucketNamespace })
        throwIfImageAborted(requestSignal, options.signal, model)
        const leaseAttempt = imageLeaseHeld.getStore()
        if (leaseAttempt) {
          if (leaseAttempt.providerAttemptCount > 0) {
            const attemptTokens = Math.max(
              800,
              (options.referenceImages?.length ?? 0) * 1120 + 800
            )
            recordNestedVertexDispatchAttempt('image', attemptTokens, Date.now(), bucketNamespace)
          }
          leaseAttempt.providerRequestSent = true
          leaseAttempt.providerAttemptCount += 1
        }
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        }
        if (!useApiKeyAuth) {
          headers.Authorization = `Bearer ${accessToken}`
          if (!isByok) {
            Object.assign(headers, priorityPaygoHeaders())
          }
        }
        return await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(requestBody),
          signal: requestSignal,
        })
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          logImageAttemptAbort({
            model,
            phase: 'vertex',
            attachMs,
            vertexMs: Date.now() - vertexStartedAt,
            timeoutMs: requestTimeoutMs,
          })
          if (options.signal?.aborted) throwAbortedByClient(model)
        }
        throw error
      } finally {
        clearTimeout(timeoutId)
      }
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      if (isDesignerGeminiImageModel(model) && canFallbackToEcoTier(options)) {
        console.warn(
          `[Vertex Gemini Image] ${model} timed out after ${providerTimeoutFor(model, options.deadlineAt)}ms, falling back to ${GEMINI_IMAGE_TIER_CONFIG.eco.model}`
        )
        if (!isByok) {
          proModelRateLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS
        }
        return generateVertexGeminiImage(
          { ...options, modelTier: 'eco', modelOverride: GEMINI_IMAGE_TIER_CONFIG.eco.model },
          0
        )
      }
      if (isDesignerGeminiImageModel(model) && referenceCountExceedsEcoCap(options.referenceImages)) {
        console.warn(
          `[Vertex Gemini Image] ${model} timed out with ${options.referenceImages?.length ?? 0} refs (exceeds eco cap ${MAX_REFERENCE_IMAGES_ECO}); retrying pro model`
        )
      }
      if (
        !options.failFastOnRateLimit &&
        retryCount < MAX_RETRIES &&
        !deadlinePassed(options.deadlineAt)
      ) {
        await sleepWithBackoff(retryCount)
        return generateVertexGeminiImage(options, retryCount + 1)
      }
    }
    throw error
  }

  if (!response.ok) {
    const errorText = await response.text()
    const retryAfterMs = response.status === 429 ? parseRetryAfterMs(response) : null
    if (response.status === 429) {
      const effectiveCooldown =
        retryAfterMs != null ? Math.max(getImageAdmissionCooldownMs(), retryAfterMs) : undefined
      if (bucketNamespace !== 'platform') {
        await noteImageGenerationCooldown(effectiveCooldown, bucketNamespace)
      } else {
        await noteImageGenerationCooldown(effectiveCooldown)
      }

      // Platform multi-project rotation on 429: try an untried project in VERTEX_PROJECT_IDS
      if (
        !isByok &&
        !options.failFastOnRateLimit &&
        activePlatformProjectId &&
        platformProjectIds.length > 1 &&
        !deadlinePassed(options.deadlineAt)
      ) {
        const nextTried = new Set(options._triedProjectIds ?? [])
        nextTried.add(activePlatformProjectId)
        const remainingProjects = platformProjectIds.filter((id) => !nextTried.has(id))
        if (remainingProjects.length > 0) {
          console.warn(
            `[Vertex Gemini Image] 429 on project ${activePlatformProjectId}; rotating to another project in VERTEX_PROJECT_IDS (${remainingProjects.length} remaining)`
          )
          return generateVertexGeminiImage(
            { ...options, _triedProjectIds: nextTried },
            retryCount
          )
        }
      }
    }
    if (response.status === 429 && options.failFastOnRateLimit) {
      // The shared admission pause, not an immediate re-admit, keeps the next
      // still off a quota that just returned 429. Sibling beats wait that
      // pause out instead of stacking another generateContent.
      console.warn(
        `[Vertex Gemini Image] Rate limit on ${model} — failing fast without eco fallback; pausing new admits`
      )
      if (isByok) {
        throw new ByokRateLimitError(
          `BYOK Google image rate limited (429) on ${model}: ${errorText.slice(0, 200)}`,
          {
            provider: 'vertex',
            status: 429,
            retryAfterMs: retryAfterMs ?? undefined,
            bucketNamespace,
          }
        )
      }
      throw new Error(
        `Vertex Gemini Image error ${response.status}: ${
          hasIdentityReferenceImages(options)
            ? IDENTITY_REF_RATE_LIMIT_EXHAUSTED
            : RATE_LIMIT_FAILED_FAST
        } after ${retryCount + 1} attempt(s): ${errorText}`
      )
    }
    if (response.status === 429 && tier !== 'eco' && isDesignerGeminiImageModel(model)) {
      if (hasIdentityReferenceImages(options)) {
        const allowIdentityRefRetry =
          retryCount < MAX_RETRIES && !deadlinePassed(options.deadlineAt)
        if (allowIdentityRefRetry) {
          console.warn(
            `[Vertex Gemini Image] Rate limit on ${model} with reference images (attempt ${retryCount + 1}/${MAX_RETRIES}) — backing off without eco fallback`
          )
          await sleepRateLimitBackoff(retryCount, response)
          return generateVertexGeminiImage(options, retryCount + 1)
        }
        console.warn(
          `[Vertex Gemini Image] Rate limit on ${model} with reference images — failing fast without eco fallback; pausing new admits`
        )
        if (isByok) {
          throw new ByokRateLimitError(
            `BYOK Google image rate limited (429) on ${model} after ${retryCount + 1} attempt(s): ${errorText.slice(0, 200)}`,
            {
              provider: 'vertex',
              status: 429,
              retryAfterMs: retryAfterMs ?? undefined,
              bucketNamespace,
            }
          )
        }
        throw new Error(
          `Vertex Gemini Image error ${response.status}: ${IDENTITY_REF_RATE_LIMIT_EXHAUSTED} after ${retryCount + 1} attempt(s): ${errorText}`
        )
      }
      if (!isByok && !useFlashFallback) {
        proModelRateLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS
        return generateVertexGeminiImage(options, 0)
      }
    }
    if (response.status === 429 && retryCount < MAX_RETRIES && !deadlinePassed(options.deadlineAt)) {
      console.warn(
        `[Vertex Gemini Image] Rate limit on ${model} (attempt ${retryCount + 1}/${MAX_RETRIES}). Backing off...`
      )
      if (model.includes('flash-image') || tier === 'eco') {
        await sleepRateLimitBackoff(retryCount, response)
      } else {
        await sleepWithBackoff(retryCount)
      }
      return generateVertexGeminiImage(options, retryCount + 1)
    }
    if (response.status === 429 && isByok) {
      throw new ByokRateLimitError(
        `BYOK Google image rate limited (429) on ${model} after ${retryCount + 1} attempt(s): ${errorText.slice(0, 200)}`,
        {
          provider: 'vertex',
          status: 429,
          retryAfterMs: retryAfterMs ?? undefined,
          bucketNamespace,
        }
      )
    }
    // Pro preview models require allowlist access; fall back to GA flash-image model
    if (
      response.status === 404 &&
      model !== GEMINI_IMAGE_TIER_CONFIG.eco.model &&
      (errorText.includes('NOT_FOUND') || errorText.includes('not found')) &&
      canFallbackToEcoTier(options)
    ) {
      console.warn(
        `[Vertex Gemini Image] Model ${model} unavailable (404), falling back to ${GEMINI_IMAGE_TIER_CONFIG.eco.model}`
      )
      return generateVertexGeminiImage(
        { ...options, modelTier: 'eco', modelOverride: GEMINI_IMAGE_TIER_CONFIG.eco.model },
        0
      )
    }
    if (
      response.status === 404 &&
      isDesignerGeminiImageModel(model) &&
      referenceCountExceedsEcoCap(options.referenceImages)
    ) {
      console.warn(
        `[Vertex Gemini Image] Model ${model} unavailable (404) with ${options.referenceImages?.length ?? 0} refs; cannot fall back to eco (cap ${MAX_REFERENCE_IMAGES_ECO})`
      )
    }
    if (
      response.status === 503 &&
      !options.failFastOnRateLimit &&
      retryCount < MAX_RETRIES &&
      !deadlinePassed(options.deadlineAt)
    ) {
      await sleepWithBackoff(retryCount)
      return generateVertexGeminiImage(options, retryCount + 1)
    }
    throw new Error(`Vertex Gemini Image error ${response.status}: ${errorText}`)
  }

  if (!isByok && isDesignerGeminiImageModel(model)) proModelRateLimitedUntil = null

  const data = await response.json()
  logPromptImageTokenUsage(
    data.usageMetadata ?? data.usage_metadata,
    model,
    options.referenceImages,
    bucketNamespace
  )
  if (data.promptFeedback?.blockReason) {
    const escalated = escalateEcoRefusalToPro(
      model,
      options,
      `blockReason=${data.promptFeedback.blockReason}`
    )
    if (escalated) return escalated
    throw new Error(
      `Image generation blocked by safety: ${data.promptFeedback.blockReason}`
    )
  }

  const candidates = data.candidates
  if (!candidates?.length) {
    const block = data.promptFeedback?.blockReason
    const escalated = escalateEcoRefusalToPro(model, options, 'empty candidates')
    if (escalated) return escalated
    throw new Error(
      block
        ? `Image generation blocked by safety: ${block}`
        : 'No image generated from Vertex Gemini Image (blocked by safety or empty candidates)'
    )
  }

  const candidate = candidates[0]
  const picked = pickGeneratedImageFromParts(candidate.content?.parts || [])
  const imageBase64 = picked.imageBase64
  const imageMimeType = picked.mimeType
  const responseText = picked.text

  if (!imageBase64) {
    const finishReason = String(
      candidate.finishReason || candidate.finish_reason || 'unknown'
    )
    const textSnippet = (responseText || '').slice(0, 200)
    const detail = `model=${model}, finishReason=${finishReason}${
      textSnippet ? `, text=${JSON.stringify(textSnippet)}` : ''
    }`
    const escalated = escalateEcoRefusalToPro(model, options, `finishReason=${finishReason}`)
    if (escalated) return escalated
    // Soft refusals (text-only 200 / SAFETY finish) — mark as safety so sanitize retries run.
    throw new Error(
      `No image in Vertex Gemini Image response — blocked by safety (${detail})`
    )
  }

  return {
    imageBase64,
    mimeType: imageMimeType,
    text: responseText,
    provider: 'vertex',
    modelId: model,
  }
}

/**
 * Unified Vertex image entry. Text-only and reference-based generation both use
 * Gemini Image; the Imagen `:predict` path was removed after the 2026-06-30 retirement.
 */
export async function generateVertexImage(
  options: GenerateVertexImageOptions
): Promise<VertexImageResult> {
  return generateVertexGeminiImage(options)
}

export interface VertexImageEditOptions {
  sourceImage: string
  instruction: string
  referenceImage?: string
  referenceImages?: Array<{ imageUrl: string; name?: string }>
  aspectRatio?: GenerateVertexImageOptions['aspectRatio']
  imageSize?: '1K' | '2K' | '4K'
  editIntent?: 'default' | 'keyframeStart' | 'keyframeEnd' | 'preVisEdit'
  segmentDurationSeconds?: number
  modelTier?: VertexImageTier
  modelOverride?: string
  thinkingLevel?: VertexThinkingLevel
  negativePrompt?: string
  /** Appended when identity + wardrobe refs are both sent. */
  dualReferenceInstruction?: string
  failFastOnRateLimit?: boolean
  deadlineAt?: number
  signal?: AbortSignal
  byokCredential?: ResolvedVertexCredential
  bucketNamespace?: string
  /** Internal guard to avoid infinite clone-retry recursion on keyframeEnd. */
  _skipCloneCheck?: boolean
}

export const KEYFRAME_END_OPENING_FRAME_CAPTION =
  'OPENING FRAME REFERENCE (t=0s — continuity anchor ONLY; do NOT pixel-copy static poses, expressions, or identical framing; generate the distinct later film frame at t=T)'

export const KEYFRAME_END_RECOMPOSE_OPENING_CAPTION =
  'PREVIOUS OPENING FRAME (t=0s — DO NOT DUPLICATE THIS POSE, EXPRESSION, OR CAMERA CROP; re-compose the new t=T concluding frame distinctly)'

function parseImageInputToVertexRef(
  input: string,
  meta: { name?: string; referenceType?: VertexImageReferenceType; defaultMimeType?: string } = {}
): VertexReferenceImage {
  const trimmed = input.trim()
  if (trimmed.startsWith('data:')) {
    const m = trimmed.match(/^data:([^;]+);base64,(.+)$/)
    if (m) {
      return {
        base64Image: m[2],
        mimeType: m[1],
        ...(meta.name ? { name: meta.name } : {}),
        ...(meta.referenceType ? { referenceType: meta.referenceType } : {}),
      }
    }
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return {
      imageUrl: trimmed,
      ...(meta.name ? { name: meta.name } : {}),
      ...(meta.referenceType ? { referenceType: meta.referenceType } : {}),
    }
  }
  // Treat raw base64 strings directly as inlineData
  return {
    base64Image: trimmed,
    mimeType: meta.defaultMimeType || 'image/png',
    ...(meta.name ? { name: meta.name } : {}),
    ...(meta.referenceType ? { referenceType: meta.referenceType } : {}),
  }
}

/**
 * Build the prompt and reference-image array for `editVertexImage`.
 *
 * Crucially, `keyframeEnd` must NOT caption the opening frame `"source-to-edit"` or open
 * with `"DIRECTED EDIT: Edit the start frame..."`, because Nano Banana 3 interprets that
 * phrasing as surgical in-place image editing and pixel-locks 99%+ of the start frame.
 */
export function buildVertexImageEditRequest(
  options: Pick<
    VertexImageEditOptions,
    | 'sourceImage'
    | 'instruction'
    | 'referenceImage'
    | 'referenceImages'
    | 'editIntent'
    | 'segmentDurationSeconds'
    | 'dualReferenceInstruction'
  >,
  recomposeRetry = false
): { editPrompt: string; referenceImages: VertexReferenceImage[] } {
  const intent = options.editIntent ?? 'default'
  const dur =
    typeof options.segmentDurationSeconds === 'number' &&
    Number.isFinite(options.segmentDurationSeconds)
      ? options.segmentDurationSeconds
      : undefined

  let editPrompt: string
  if (intent === 'keyframeStart') {
    const durLine =
      dur != null && dur > 0
        ? `START keyframe (t=0s) of a ~${dur}s clip. Primary image is the reference Shot Still.`
        : `START keyframe (t=0s). Primary image is the reference Shot Still.`
    editPrompt = `${durLine}\n\nDIRECTED EDIT:\n${options.instruction}\n\nPreserve scene architecture, cast identity, and lighting continuity.`
  } else if (intent === 'keyframeEnd') {
    const isNoPeople = /\bno people in frame\b/i.test(options.instruction)
    const durLine =
      dur != null && dur > 0
        ? `SEQUENTIAL FILM FRAME GENERATION — CONCLUDING END KEYFRAME (t=T) captured ~${dur}s AFTER the attached Opening Frame (t=0s) for Frame-to-Video (F2V) interpolation.`
        : `SEQUENTIAL FILM FRAME GENERATION — CONCLUDING END KEYFRAME (t=T) captured AFTER the attached Opening Frame (t=0s) for Frame-to-Video (F2V) interpolation.`
    const recomposeHeader = recomposeRetry
      ? isNoPeople
        ? '\n\nRE-COMPOSE OVERRIDE (CRITICAL): The prior render copied the opening frame too closely. Generate a freshly re-composed, visibly distinct concluding film still — advance camera perspective/scale/crop, lighting sweep, and environmental dynamics noticeably while keeping world architecture and lighting mood consistent without adding people.'
        : '\n\nRE-COMPOSE OVERRIDE (CRITICAL): The prior render copied the opening frame too closely. Generate a freshly re-staged, visibly distinct concluding film still — move active characters into their completed t=T blocking/posture, change head turns/facial expressions/gaze/hand gestures, advance props, and shift camera perspective/scale/crop noticeably while keeping actor identities, wardrobe, location architecture, and lighting mood consistent.'
      : ''
    const mandatoryDelta = isNoPeople
      ? 'Execute the full camera movement (perspective shift, focal scale change, 3D parallax, framing progression) and environmental or lighting motion so the concluding keyframe is unmistakably advanced from t=0s while preserving world architecture and lighting atmosphere. Do not add people.'
      : 'Physically re-stage and re-pose every active character (body orientation, stance, hand gestures, head turn, facial expression, and gaze) and execute the full camera movement (perspective shift, focal scale change, 3D parallax, framing progression) so the concluding keyframe is unmistakably advanced from t=0s while preserving cast identity, wardrobe, world architecture, and lighting atmosphere.'
    editPrompt =
      `${durLine}\n` +
      'The attached Opening Frame (t=0s) shows ONLY how the shot begins. Generate a NEW, visibly progressed concluding still frame at t=T — NEVER pixel-copy or return a frozen version of the opening frame.' +
      `${recomposeHeader}\n\nREQUIRED VISUAL PROGRESSION (t=0s → t=T):\n${options.instruction}\n\n` +
      `MANDATORY DIFFERENCE FROM OPENING FRAME:\n${mandatoryDelta}`
  } else if (intent === 'preVisEdit') {
    editPrompt =
      `PRE-VIS STORYBOARD EDIT:\n${options.instruction}\n\n` +
      'Apply a minimal, localized change only. Preserve exact composition, framing, aspect ratio, character identities, and overall scene layout unless the instruction explicitly requires otherwise.'
    if (options.dualReferenceInstruction?.trim()) {
      editPrompt += `\n\n${options.dualReferenceInstruction.trim()}`
    }
  } else {
    editPrompt = `Edit this image: ${options.instruction}\nPreserve identity, framing, and lighting unless the edit requires otherwise.`
  }

  const sourceCaption =
    intent === 'keyframeEnd'
      ? recomposeRetry
        ? KEYFRAME_END_RECOMPOSE_OPENING_CAPTION
        : KEYFRAME_END_OPENING_FRAME_CAPTION
      : 'source-to-edit'

  const sourceRef = parseImageInputToVertexRef(options.sourceImage, { name: sourceCaption })
  const auxRefs: VertexReferenceImage[] = []

  if (options.referenceImage) {
    auxRefs.push(parseImageInputToVertexRef(options.referenceImage, { name: 'identity-reference' }))
  }

  for (const ref of options.referenceImages ?? []) {
    if (!ref.imageUrl?.trim()) continue
    auxRefs.push(parseImageInputToVertexRef(ref.imageUrl.trim(), { name: ref.name || 'reference' }))
  }

  // On a clone-retry recompose pass, place cast/location/prop plates BEFORE the opening frame
  // so Nano Banana 3 treats the opening frame as secondary continuity rather than an image-0 pixel canvas.
  const referenceImages: VertexReferenceImage[] =
    intent === 'keyframeEnd' && recomposeRetry && auxRefs.length > 0
      ? [...auxRefs, sourceRef]
      : [sourceRef, ...auxRefs]

  return { editPrompt, referenceImages }
}

export async function editVertexImage(options: VertexImageEditOptions): Promise<VertexImageResult> {
  const intent = options.editIntent ?? 'default'
  const firstBuilt = buildVertexImageEditRequest(options, false)

  const firstResult = await generateVertexGeminiImage({
    prompt: firstBuilt.editPrompt,
    aspectRatio: options.aspectRatio || '1:1',
    imageSize: options.imageSize || '1K',
    referenceImages: firstBuilt.referenceImages,
    modelTier: options.modelTier,
    modelOverride: options.modelOverride,
    thinkingLevel: options.thinkingLevel,
    negativePrompt: options.negativePrompt,
    failFastOnRateLimit: options.failFastOnRateLimit,
    deadlineAt: options.deadlineAt,
    signal: options.signal,
    byokCredential: options.byokCredential,
    bucketNamespace: options.bucketNamespace,
  })

  if (
    intent !== 'keyframeEnd' ||
    options._skipCloneCheck ||
    options.signal?.aborted ||
    deadlinePassed(options.deadlineAt)
  ) {
    return firstResult
  }

  try {
    const [startBuf, endBuf1] = await Promise.all([
      resolveImageSourceToBuffer(options.sourceImage),
      resolveImageSourceToBuffer(firstResult.imageBase64),
    ])
    const delta1 = startBuf && endBuf1 ? await measureKeyframeVisualDelta(startBuf, endBuf1) : null
    if (delta1) {
      console.log(
        `[Vertex Gemini Image] keyframeEnd visual delta (attempt 1): meanAbsDiff=${delta1.meanAbsDiff}, pctChanged=${delta1.pctPixelsChanged}%, isNearClone=${delta1.isNearClone}`
      )
    }
    if (delta1?.isNearClone && startBuf && !options.signal?.aborted && !deadlinePassed(options.deadlineAt)) {
      console.warn(
        `[Vertex Gemini Image] keyframeEnd near-clone detected (meanAbsDiff=${delta1.meanAbsDiff}, pctChanged=${delta1.pctPixelsChanged}%) — retrying once with re-compose override`
      )
      const retryBuilt = buildVertexImageEditRequest(options, true)
      const retryResult = await generateVertexGeminiImage({
        prompt: retryBuilt.editPrompt,
        aspectRatio: options.aspectRatio || '1:1',
        imageSize: options.imageSize || '1K',
        referenceImages: retryBuilt.referenceImages,
        modelTier: options.modelTier,
        modelOverride: options.modelOverride,
        thinkingLevel: options.thinkingLevel,
        negativePrompt: options.negativePrompt,
        failFastOnRateLimit: options.failFastOnRateLimit,
        deadlineAt: options.deadlineAt,
        signal: options.signal,
        byokCredential: options.byokCredential,
        bucketNamespace: options.bucketNamespace,
      })
      const endBuf2 = await resolveImageSourceToBuffer(retryResult.imageBase64)
      const delta2 = endBuf2 ? await measureKeyframeVisualDelta(startBuf, endBuf2) : null
      if (delta2) {
        console.log(
          `[Vertex Gemini Image] keyframeEnd visual delta (re-compose retry): meanAbsDiff=${delta2.meanAbsDiff}, pctChanged=${delta2.pctPixelsChanged}%, isNearClone=${delta2.isNearClone}`
        )
      }
      if (!delta2 || delta2.meanAbsDiff >= delta1.meanAbsDiff || delta2.pctPixelsChanged > delta1.pctPixelsChanged) {
        return retryResult
      }
    }
  } catch (deltaErr) {
    console.warn(
      '[Vertex Gemini Image] keyframeEnd clone guard skipped:',
      deltaErr instanceof Error ? deltaErr.message : String(deltaErr)
    )
  }

  return firstResult
}

// =============================================================================
// NANO BANANA 3 EXCLUSIVE OPERATIONS (HARD MASKS, 8K UPSCALE, RGBA CUTOUT, DEPTH)
// =============================================================================

export interface VertexMaskInpaintOptions {
  /** Base image (data URL, HTTP URL, or raw base64) */
  sourceImage: string
  /** Binary PNG mask (white = region to edit, black = pixel-locked region) */
  maskImage: string
  /** Natural-language instruction for the masked region */
  instruction: string
  /** Optional additional consistency references (characters, props, materials) */
  referenceImages?: Array<{ imageUrl: string; name?: string }>
  aspectRatio?: GenerateVertexImageOptions['aspectRatio']
  imageSize?: '1K' | '2K' | '4K'
  thinkingLevel?: VertexThinkingLevel
  negativePrompt?: string
  deadlineAt?: number
  signal?: AbortSignal
  byokCredential?: ResolvedVertexCredential
  bucketNamespace?: string
}

/**
 * Hard mask-based regional editing via Nano Banana 3 (`gemini-nano-banana-3`).
 * Supplies `BASE_IMAGE` and `MASK` via `Part.imageMetadata.referenceType` so unmasked
 * pixels remain strictly locked (ideal for continuity fixes and pixel-locked virtual staging).
 */
export async function inpaintVertexImageWithMask(
  options: VertexMaskInpaintOptions
): Promise<VertexImageResult> {
  const refs: VertexReferenceImage[] = [
    parseImageInputToVertexRef(options.sourceImage, {
      referenceType: 'BASE_IMAGE',
      defaultMimeType: 'image/jpeg',
    }),
    parseImageInputToVertexRef(options.maskImage, {
      referenceType: 'MASK',
      defaultMimeType: 'image/png',
    }),
  ]

  for (const ref of options.referenceImages ?? []) {
    if (!ref.imageUrl?.trim()) continue
    refs.push(parseImageInputToVertexRef(ref.imageUrl, { name: ref.name || 'reference' }))
  }

  const prompt =
    `Edit ONLY the white masked region of the base image according to this direction: ${options.instruction.trim()}\n` +
    'Strictly preserve all unmasked (black) pixels, camera perspective, lighting continuity, and boundaries unchanged.'

  return generateVertexGeminiImage({
    prompt,
    referenceImages: refs,
    aspectRatio: options.aspectRatio,
    imageSize: options.imageSize || '2K',
    modelTier: 'designer',
    modelOverride: resolveNanoBanana3Model(),
    thinkingLevel: options.thinkingLevel ?? 'medium',
    responseModalities: ['IMAGE'],
    negativePrompt: options.negativePrompt,
    requireAllReferenceImages: true,
    deadlineAt: options.deadlineAt,
    signal: options.signal,
    byokCredential: options.byokCredential,
    bucketNamespace: options.bucketNamespace,
  })
}

export interface VertexImageUpscaleOptions {
  /** Source image to upsample (data URL, HTTP URL, or raw base64; 8K requires ~2K input) */
  sourceImage: string
  /** Target upscale resolution tier */
  targetSize: '2K' | '4K' | '8K'
  deadlineAt?: number
  signal?: AbortSignal
  byokCredential?: ResolvedVertexCredential
  bucketNamespace?: string
}

/**
 * Direct image upscaling (2K, 4K, or 8K) via Nano Banana 3 (`imageConfig.task = 'UPSCALE'`).
 * Preserves exact composition, layout, and aspect ratio without generative redraw.
 * Per Vertex AI REST specification, sends image-only input (no text prompt).
 */
export async function upscaleVertexImage(
  options: VertexImageUpscaleOptions
): Promise<VertexImageResult> {
  const sourceRef = parseImageInputToVertexRef(options.sourceImage, {
    defaultMimeType: 'image/png',
  })

  return generateVertexGeminiImage({
    prompt: '',
    referenceImages: [sourceRef],
    imageSize: options.targetSize,
    imageTask: 'UPSCALE',
    modelTier: 'designer',
    modelOverride: resolveNanoBanana3Model(),
    responseModalities: ['IMAGE'],
    requireAllReferenceImages: true,
    deadlineAt: options.deadlineAt,
    signal: options.signal,
    byokCredential: options.byokCredential,
    bucketNamespace: options.bucketNamespace,
  })
}

export interface VertexImageCutoutOptions {
  /** Source image containing the subject/prop/wardrobe to isolate */
  sourceImage: string
  /** What to isolate onto a transparent background (e.g. "the brass compass on the desk") */
  subjectDescription: string
  imageSize?: '1K' | '2K' | '4K'
  thinkingLevel?: VertexThinkingLevel
  deadlineAt?: number
  signal?: AbortSignal
  byokCredential?: ResolvedVertexCredential
  bucketNamespace?: string
}

/**
 * Native RGBA transparent cutout via Nano Banana 3 (`imageConfig.background = 'TRANSPARENT'`).
 * Extracts a clean, isolated character, wardrobe, or prop plate onto a transparent alpha canvas.
 */
export async function generateVertexImageCutout(
  options: VertexImageCutoutOptions
): Promise<VertexImageResult> {
  const sourceRef = parseImageInputToVertexRef(options.sourceImage, {
    name: 'Source frame',
    defaultMimeType: 'image/png',
  })
  const subject = options.subjectDescription.trim() || 'the primary foreground subject'
  const prompt =
    `Isolate ${subject} cleanly from the source image onto a completely transparent RGBA background. ` +
    'Preserve exact appearance, proportions, fine edges, textures, and lighting of the isolated subject; remove all surrounding background elements.'

  return generateVertexGeminiImage({
    prompt,
    referenceImages: [sourceRef],
    imageSize: options.imageSize || '2K',
    imageBackground: 'TRANSPARENT',
    modelTier: 'designer',
    modelOverride: resolveNanoBanana3Model(),
    thinkingLevel: options.thinkingLevel ?? 'medium',
    responseModalities: ['IMAGE'],
    requireAllReferenceImages: true,
    deadlineAt: options.deadlineAt,
    signal: options.signal,
    byokCredential: options.byokCredential,
    bucketNamespace: options.bucketNamespace,
  })
}

export interface VertexImageDepthMapOptions {
  /** Source scene or room image */
  sourceImage: string
  /** 'depth' = pixel-aligned metric depth map; 'normals' = camera-space 3D surface normals */
  mapType?: 'depth' | 'normals'
  imageSize?: '1K' | '2K'
  aspectRatio?: GenerateVertexImageOptions['aspectRatio']
  deadlineAt?: number
  signal?: AbortSignal
  byokCredential?: ResolvedVertexCredential
  bucketNamespace?: string
}

/**
 * Promptable Dense Visual Perception via Nano Banana 3 (`gemini-nano-banana-3`).
 * Generates a pixel-aligned metric depth map or camera-space 3D surface normal map
 * for 2.5D/3D real estate parallax and camera-consistent staging workflows.
 */
export async function generateVertexImageDepthMap(
  options: VertexImageDepthMapOptions
): Promise<VertexImageResult> {
  const mapType = options.mapType ?? 'depth'
  const sourceRef = parseImageInputToVertexRef(options.sourceImage, {
    name: 'Source architectural view',
    defaultMimeType: 'image/jpeg',
  })

  const prompt =
    mapType === 'normals'
      ? 'Generate an exact pixel-aligned camera-space 3D surface normal map (XYZ-to-RGB encoded) of this scene. Strip all textures, colors, and lighting; output only accurate geometric surface orientations matching every wall, floor, ceiling, and object edge.'
      : 'Generate an exact pixel-aligned smooth grayscale metric depth map of this scene (white = closest to camera, black = farthest distance in meters). Match every architectural boundary, doorway, furniture contour, and perspective line with exact pixel registration. No text, no legend, no borders.'

  return generateVertexGeminiImage({
    prompt,
    referenceImages: [sourceRef],
    aspectRatio: options.aspectRatio,
    imageSize: options.imageSize || '2K',
    modelTier: 'designer',
    modelOverride: resolveNanoBanana3Model(),
    thinkingLevel: 'medium',
    responseModalities: ['IMAGE'],
    requireAllReferenceImages: true,
    deadlineAt: options.deadlineAt,
    signal: options.signal,
    byokCredential: options.byokCredential,
    bucketNamespace: options.bucketNamespace,
  })
}

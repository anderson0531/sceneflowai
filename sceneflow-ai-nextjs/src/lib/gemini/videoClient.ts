import { JWT } from 'google-auth-library';
import { getVeoModel, DEFAULT_VIDEO_QUALITY, DEFAULT_VEO_CLIP_DURATION, MAX_OMNI_VIDEO_CLIP_SECONDS, isOmniVideoModel, getVertexLocation, getVertexHostname, getVertexApiBaseUrl, VEO_MODELS, resolveVideoModel, clampDurationForVeoPredictLongRunning, clampOmniDurationForMethod, type VeoQualityTier, type VeoClipDuration } from '@/lib/config/modelConfig';
import {
  getVeoSafetySetting,
  getVeoIncludeRaiReason,
  getImagenPersonGeneration,
  formatVeoRaiDetailsFromPayload,
} from '@/lib/vertexai/safety'
import {
  isVeoDiagnosticLogEnabled,
  logVeoPredictLongRunningSubmitDiagnostics,
  logVeoFetchPredictOperationResponseDiagnostics,
} from '@/lib/gemini/veoRequestDiagnostics'
import {
  normalizeRefsForVeoPredictLongRunning,
  inferVeoPredictReferenceType,
} from '@/lib/video/normalizeReferenceImages'
import {
  assertOmniReferenceImagesAttached,
  buildOmniInteractionRequestBody,
  type OmniAudioReference,
  compressVideoConditioningImageBuffer,
  extractVideoFromOmniInteraction,
  formatOmniDuration,
  formatOmniInteractionErrorMessage,
  isOmniInteractionOperation,
  isOmniInteractionRefFresh,
  logOmniInteractionPayload,
  mapOmniInteractionStatus,
  normalizeOmniInteractionBuildOptions,
  normalizeOmniInteractionId,
  normalizeOmniResolution,
  resolveOmniPreviousInteractionId,
  type OmniReferenceImage,
  type OmniVideoResolution,
} from '@/lib/gemini/omniVideoInteractions'
import {
  downloadVideoFromGcsUri,
  getOmniGcsOutputPrefix,
  isOmniGcsStagingConfigured,
  stageVideoUrlToGcs,
} from '@/lib/storage/omniGcsStaging'
import { parseVertexRetryAfterSeconds } from '@/lib/gemini/vertexRateLimit'
import { fullJitterDelayMs } from '@/lib/utils/retry'
import {
  noteVideoGenerationCooldown,
  paceOutboundVertexFetch,
} from '@/lib/vertexai/vertexDispatchBucket'
import {
  ByokRateLimitError,
  parseGoogleServiceAccountJson,
  type ResolvedVertexCredential,
} from '@/lib/byok/resolveProviderCredential'
import { getVertexAIAuthToken } from '@/lib/vertexai/client'

/**
 * Get Google OAuth2 Bearer token for Vertex AI
 * Uses JWT client directly for better serverless compatibility.
 * Supports optional BYOK Service Account credentials.
 */
async function getVertexAccessToken(
  byokCredential?: ResolvedVertexCredential
): Promise<string> {
  if (byokCredential?.source === 'byok') {
    if (byokCredential.mode !== 'byok_service_account' || !byokCredential.serviceAccountJson) {
      throw new Error(
        'Vertex AI Veo video generation requires a Google Cloud Service Account JSON when using BYOK (API keys do not support Vertex AI Veo endpoints).'
      )
    }
    const credentials = parseGoogleServiceAccountJson(byokCredential.serviceAccountJson)
    if (!credentials) {
      throw new Error('Invalid BYOK Google Service Account JSON for video generation')
    }
    const jwtClient = new JWT({
      email: credentials.client_email,
      key: credentials.private_key,
      scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    })
    const tokenResponse = await jwtClient.getAccessToken()
    if (!tokenResponse?.token) {
      throw new Error('Failed to obtain BYOK Vertex AI access token - empty response')
    }
    return tokenResponse.token
  }

  return getVertexAIAuthToken();
}

/**
 * Words that commonly trigger Veo's content safety filters
 * Mapped to cinematically-appropriate alternatives
 */
const TRIGGER_WORD_ALTERNATIVES: Record<string, string[]> = {
  'necrotic': ['darkened', 'discolored', 'shadowed', 'blackened', 'withered'],
  'rotting': ['deteriorating', 'decaying slowly', 'weathered', 'aged'],
  'decaying': ['deteriorating', 'fading', 'withering', 'crumbling'],
  'gore': ['visceral detail', 'intense imagery', 'dramatic effect'],
  'blood': ['dark liquid', 'crimson', 'red fluid'],
  'bloody': ['stained', 'marked', 'crimson-covered'],
  'corpse': ['motionless figure', 'still form', 'lifeless body'],
  'dead body': ['motionless figure', 'fallen form', 'still figure'],
  'wound': ['injury', 'mark', 'damage'],
  'mutilated': ['damaged', 'scarred', 'marked'],
  'severed': ['separated', 'detached', 'cut'],
  'dismembered': ['broken apart', 'separated'],
  'death': ['end', 'final moment', 'passing'],
  'dying': ['fading', 'weakening', 'failing'],
  'kill': ['stop', 'end', 'defeat'],
  'murder': ['crime', 'act', 'incident'],
  'torture': ['suffering', 'ordeal', 'distress'],
  'violent': ['intense', 'dramatic', 'forceful'],
  'gruesome': ['unsettling', 'disturbing', 'haunting'],
};

/**
 * Build a helpful error message when content is filtered by RAI
 * Includes explanation and specific recommendations
 */
function buildRAIFilteredErrorMessage(originalReason: string): string {
  const lines: string[] = [
    '⚠️ Content Safety Filter Triggered',
    '',
    'Veo\'s AI safety system flagged this prompt as potentially containing sensitive content.',
    ''
  ];
  
  // Add the original reason
  lines.push(`Original message: ${originalReason}`);
  lines.push('');
  
  // Add recommendations
  lines.push('📝 Recommendations to fix this:');
  lines.push('');
  lines.push('1. **Rephrase trigger words** - Replace medical/graphic terms with cinematic alternatives:');
  
  // List common replacements
  const commonReplacements = [
    '   • "necrotic" → "darkened", "discolored", "shadowed"',
    '   • "rotting/decaying" → "deteriorating", "weathered", "aged"',
    '   • "blood/bloody" → "crimson", "stained", "marked"',
    '   • "corpse/dead body" → "motionless figure", "still form"',
    '   • "wound" → "injury", "mark"',
    '   • "violent" → "intense", "dramatic", "forceful"',
  ];
  lines.push(...commonReplacements);
  lines.push('');
  lines.push('2. **Focus on visual description** - Describe what the camera sees, not the medical/violent nature');
  lines.push('');
  lines.push('3. **Edit the segment prompt** - Use the edit button to modify the prompt before regenerating');
  
  return lines.join('\n');
}

/**
 * Gemini API Video Generation Client
 * Uses Veo 3.1 (veo-3.1-generate-preview) for video generation
 * 
 * Supported Generation Modes:
 * 1. T2V (Text-to-Video): Prompt only, basic generation
 * 2. REF (Reference Images): T2V + up to 3 reference images for style/character guidance
 *    - CANNOT be combined with startFrame (I2V)
 *    - referenceImages goes in 'config' object per Gemini API format
 * 3. I2V (Image-to-Video): Uses startFrame as the first frame
 *    - Animates from a static image
 * 4. FTV (Frame-to-Video/Interpolation): Uses BOTH startFrame AND lastFrame
 *    - Creates smooth transition between two frames
 *    - lastFrame is REQUIRED for proper interpolation
 * 5. EXT (Extension): Extends a previous Veo-generated video
 *    - Only works with videos still in Gemini's system
 *    - For external videos, use I2V with last frame instead
 * 
 * Based on: https://ai.google.dev/gemini-api/docs/video
 */

interface ReferenceImage {
  imageUrl?: string
  url?: string  // Alternative URL field name
  base64Image?: string
  referenceType?: 'asset' | 'style'
  type?: 'style' | 'character'  // Alternative type field name (maps to referenceType)
}

export interface VideoGenerationOptions {
  aspectRatio?: '16:9' | '9:16'
  resolution?: '360p' | '720p' | '1080p' | '4k' | '4K'
  durationSeconds?: VeoClipDuration
  frameRate?: 24 | 30
  thinkingLevel?: import('@/lib/config/modelConfig').GeminiThinkingLevel
  omniMultiShot?: boolean
  /** Standard take: always use Gemini Omni Flash Interactions API. */
  preferOmni?: boolean
  negativePrompt?: string
  personGeneration?: 'allow_adult' | 'allow_all' | 'dont_allow'
  safetySetting?: 'block_most' | 'block_some' | 'block_few' | 'block_only_high' | 'block_none' // Vertex safetySetting
  startFrame?: string // Base64 or URL for I2V
  lastFrame?: string // For interpolation
  referenceImages?: ReferenceImage[] // Up to 3 for Veo 3.1, up to 10 for Omni 1.2 Flash
  /** Allowlist-gated speaker voice reference WAV/MP3 for Omni multimodal audio conditioning. */
  audioReference?: OmniAudioReference | null
  /** Labeled plates that must be image parts in the Omni body. 0 skips the check. */
  requiredReferenceCount?: number
  sourceVideoUrl?: string // URL of video to extend (EXT mode) - Veo handles frame continuity automatically (legacy)
  sourceVideo?: string // Gemini Files API reference (e.g., "files/xxx") for video extension (EXT mode)
  quality?: VeoQualityTier | 'standard' // lite | fast | premium (standard → premium)
  /** Optional resolved BYOK Vertex Service Account credential. */
  byokCredential?: ResolvedVertexCredential
  /** Isolated dispatch bucket namespace ('platform' or 'byok:<hash>'). */
  bucketNamespace?: string
}

export interface VideoGenerationResult {
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED'
  operationName?: string
  videoUrl?: string
  veoVideoRef?: string
  veoVideoRefExpiry?: string
  error?: string
  estimatedWaitSeconds?: number
  /** Seconds to wait before the next poll after a 429 status check. */
  retryAfterSeconds?: number
}

/**
 * Convert URL to base64 image data with mimeType
 */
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

function resolveVideoProjectId(byokCredential?: ResolvedVertexCredential): string {
  if (byokCredential?.source === 'byok') {
    const parsed = byokCredential.serviceAccountJson
      ? parseGoogleServiceAccountJson(byokCredential.serviceAccountJson)
      : null
    const projectId = byokCredential.projectId || parsed?.project_id
    if (!projectId) {
      throw new Error('BYOK Google Service Account is missing project_id for video generation')
    }
    return projectId
  }
  const project = process.env.VERTEX_PROJECT_ID
  if (!project) throw new Error('VERTEX_PROJECT_ID not configured')
  return project
}

/**
 * Generate video using Gemini Omni Flash via Vertex AI Interactions API
 */
async function generateVideoWithOmniInteractions(
  prompt: string,
  options: VideoGenerationOptions,
  model: string,
  quality: VeoQualityTier | 'standard',
  stabilityDuration: VeoClipDuration
): Promise<VideoGenerationResult> {
  const byokCredential =
    options.byokCredential?.source === 'byok' ? options.byokCredential : undefined
  const bucketNamespace =
    options.bucketNamespace ?? options.byokCredential?.bucketNamespace ?? 'platform'
  const project = resolveVideoProjectId(byokCredential)

  const location = getVertexLocation(model)
  const apiBase = getVertexApiBaseUrl(project, location, 'v1beta1')

  const isFTV = !!options.startFrame && !!options.lastFrame
  const isEXT = !!options.sourceVideo && !options.startFrame
  const previousInteractionId = resolveOmniPreviousInteractionId(options.sourceVideo)
  const hasValidPreviousInteraction = !!previousInteractionId

  if (isEXT && !hasValidPreviousInteraction) {
    console.warn(
      '[Omni Video] EXT without valid previous_interaction_id — degrading to I2V/T2V (Omni does not support legacy video refs)'
    )
  }

  const omniMethod: 'FTV' | 'EXT' | 'REF' | 'I2V' | 'T2V' = isFTV
    ? 'FTV'
    : isEXT && hasValidPreviousInteraction
      ? 'EXT'
      : (options.referenceImages?.length ?? 0) > 0
        ? 'REF'
        : options.startFrame
          ? 'I2V'
          : 'T2V'

  const effectiveDuration: VeoClipDuration = clampOmniDurationForMethod(
    options.durationSeconds ?? MAX_OMNI_VIDEO_CLIP_SECONDS,
    omniMethod
  )

  const defaultOmniResolution =
    quality === 'premium' || quality === 'standard' ? '1080p' : '720p'
  const requestedResolution = options.resolution ?? defaultOmniResolution

  const omniBuildOptions = normalizeOmniInteractionBuildOptions(
    {
      aspectRatio: options.aspectRatio,
      durationSeconds: effectiveDuration,
      resolution:
        requestedResolution.toLowerCase() === '4k'
          ? '4k'
          : (requestedResolution as '360p' | '720p' | '1080p'),
      frameRate: options.frameRate,
      thinkingLevel: options.thinkingLevel,
      omniMultiShot: options.omniMultiShot,
      negativePrompt: options.negativePrompt,
      personGeneration: options.personGeneration,
      startFrame: options.startFrame,
      lastFrame: options.lastFrame,
      referenceImages: options.referenceImages,
      audioReference: options.audioReference,
      previousInteractionId,
      requiredReferenceCount: options.requiredReferenceCount,
    },
    { isFTV, isEXT, hasValidPreviousInteraction }
  )

  const endpoint = `${apiBase}/interactions`

  const postOmniInteraction = async (
    bodyToPost: Record<string, unknown>,
    buildOptions: typeof omniBuildOptions
  ): Promise<Response> => {
    assertOmniReferenceImagesAttached(bodyToPost.input, buildOptions)
    const accessToken = await getVertexAccessToken(byokCredential)
    await paceOutboundVertexFetch('video', { bucketNamespace })
    return fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(bodyToPost),
    })
  }

  let requestBody = await buildOmniInteractionRequestBody(model, prompt, omniBuildOptions)
  const imagePartCount = assertOmniReferenceImagesAttached(requestBody.input, omniBuildOptions)

  console.log(`[Omni Video] Generating via Interactions API with ${model} (quality: ${quality}) at ${location}`)
  console.log('[Omni Video] Request summary:', JSON.stringify({
    aspectRatio: options.aspectRatio || '16:9',
    duration: formatOmniDuration(effectiveDuration),
    resolution: omniBuildOptions.resolution ?? normalizeOmniResolution(options.resolution),
    frameRate: omniBuildOptions.frameRate,
    thinkingLevel: omniBuildOptions.thinkingLevel,
    omniMultiShot: omniBuildOptions.omniMultiShot,
    task: (requestBody.generation_config as Record<string, unknown>)?.video_config,
    hasStartFrame: !!omniBuildOptions.startFrame,
    hasLastFrame: !!omniBuildOptions.lastFrame,
    hasPreviousInteraction: !!omniBuildOptions.previousInteractionId,
    imagePartCount,
    personGenerationIntent: omniBuildOptions.personGeneration ?? 'allow_adult',
    personGenerationSentToInteractions: false,
    hasSafetySettings: Array.isArray(requestBody.safety_settings),
    background: requestBody.background,
  }))

  const formatInteractionsHttpError = (status: number, errorText: string): string => {
    let errorMsg = `Vertex AI Interactions error ${status}: ${errorText}`
    try {
      const parsed = JSON.parse(errorText) as unknown
      const rai = formatVeoRaiDetailsFromPayload(parsed)
      if (rai) errorMsg += `\n\nResponsible AI / safety detail:\n${rai}`
    } catch {
      /* not JSON */
    }
    return errorMsg
  }

  try {
    let response = await postOmniInteraction(requestBody, omniBuildOptions)
    let strippedUnsupported = false

    if (!response.ok && response.status === 400 && !strippedUnsupported) {
      const errorText = await response.text()
      const lower = errorText.toLowerCase()
      const safetyHit =
        lower.includes('safety_settings') ||
        (lower.includes('unknown') && lower.includes('safety'))
      const audioHit =
        Boolean(omniBuildOptions.audioReference) &&
        (lower.includes('audio') ||
          lower.includes('allowlist') ||
          lower.includes('not entitled') ||
          lower.includes('unsupported mime'))
      const deliveryHit =
        lower.includes('delivery') ||
        lower.includes('unknown parameter') ||
        lower.includes('unknown field') ||
        lower.includes('unknown name')
      // A non-safety 400 is not final until delivery/audio is omitted. Safety is
      // dropped only when the error names it. frame_rate, thinking_level, and
      // multi_shot are never sent.
      strippedUnsupported = true
      const retryOptions = {
        ...omniBuildOptions,
        omitSafetySettings: safetyHit || omniBuildOptions.omitSafetySettings === true,
        omitAudioReference: audioHit || omniBuildOptions.omitAudioReference === true,
        omitDelivery: deliveryHit || (!safetyHit && !audioHit),
      }
      console.warn(
        `[Omni Video] Interactions 400 — retrying without ${[
          retryOptions.omitSafetySettings ? 'safety_settings' : null,
          retryOptions.omitAudioReference ? 'audioReference' : null,
          retryOptions.omitDelivery ? 'delivery' : null,
        ]
          .filter(Boolean)
          .join(' and ')}`
      )
      requestBody = await buildOmniInteractionRequestBody(model, prompt, retryOptions)
      response = await postOmniInteraction(requestBody, retryOptions)
    }

    if (!response.ok) {
      const errorText = await response.text()
      console.error('[Omni Video] Error response:', errorText)
      if (response.status === 429 && byokCredential) {
        const retryAfterSec = parseVertexRetryAfterSeconds(
          response.headers.get('retry-after'),
          errorText
        )
        const cooldownMs = Math.max(15_000, retryAfterSec * 1000)
        await noteVideoGenerationCooldown(cooldownMs, bucketNamespace)
        throw new ByokRateLimitError(
          `BYOK Vertex Omni video rate limited (429): ${errorText.slice(0, 200)}`,
          {
            provider: 'vertex',
            status: 429,
            retryAfterMs: cooldownMs,
            bucketNamespace,
          }
        )
      }
      return { status: 'FAILED', error: formatInteractionsHttpError(response.status, errorText) }
    }

    const data = (await response.json()) as Record<string, unknown>
    logOmniInteractionPayload('[Omni Video] Response', data)

    if (data.error || (Array.isArray(data.errors) && data.errors.length > 0)) {
      const errMsg = formatOmniInteractionErrorMessage(
        data,
        'Unknown Vertex AI Interactions error',
        formatVeoRaiDetailsFromPayload
      )
      return { status: 'FAILED', error: errMsg }
    }

    const interactionId = typeof data.id === 'string' ? data.id : undefined
    const status = mapOmniInteractionStatus(typeof data.status === 'string' ? data.status : undefined)

    if (status === 'COMPLETED') {
      const video = extractVideoFromOmniInteraction(data)
      if (video?.videoUrl) {
        return {
          status: 'COMPLETED',
          videoUrl: video.videoUrl,
          veoVideoRef: video.veoVideoRef,
          veoVideoRefExpiry: video.veoVideoRefExpiry,
          operationName: interactionId ? `interaction:${interactionId}` : 'completed',
        }
      }
      return { status: 'FAILED', error: 'Omni interaction completed but no video was returned' }
    }

    if (status === 'FAILED') {
      return {
        status: 'FAILED',
        error: formatOmniInteractionErrorMessage(data, 'Omni video generation failed', formatVeoRaiDetailsFromPayload),
      }
    }

    if (!interactionId) {
      return { status: 'FAILED', error: 'No interaction ID returned from Vertex AI Interactions API' }
    }

    return {
      status: 'QUEUED',
      operationName: `interaction:${interactionId}`,
      estimatedWaitSeconds: 120,
    }
  } catch (error: unknown) {
    if (error instanceof ByokRateLimitError) {
      throw error
    }
    const message = error instanceof Error ? error.message : 'Failed to initiate Omni video generation'
    console.error('[Omni Video] Request error:', error)
    return { status: 'FAILED', error: message }
  }
}

/**
 * Poll Vertex AI Interactions API for Omni video generation status
 */
async function checkOmniInteractionStatus(
  operationName: string,
  opts?: { byokCredential?: ResolvedVertexCredential }
): Promise<VideoGenerationResult> {
  const byokCredential =
    opts?.byokCredential?.source === 'byok' ? opts.byokCredential : undefined
  const project = resolveVideoProjectId(byokCredential)

  const location = getVertexLocation(VEO_MODELS.omni)
  const apiBase = getVertexApiBaseUrl(project, location, 'v1beta1')
  const interactionId = normalizeOmniInteractionId(operationName)
  const endpoint = `${apiBase}/interactions/${encodeURIComponent(interactionId)}`

  console.log('[Omni Video] Checking interaction status:', interactionId, 'at', location)

  try {
    const accessToken = await getVertexAccessToken(byokCredential)
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error('[Omni Video] Status check error:', errorText)
      if (response.status === 429) {
        const retryAfterSeconds = parseVertexRetryAfterSeconds(
          response.headers.get('retry-after'),
          errorText
        )
        console.warn(
          `[Omni Video] Status check rate limited (429). Next poll in ${retryAfterSeconds}s`
        )
        return {
          status: 'PROCESSING',
          operationName,
          retryAfterSeconds,
        }
      }
      return {
        status: 'FAILED',
        error: `Omni interaction status check failed: ${response.status}`,
      }
    }

    const data = (await response.json()) as Record<string, unknown>
    logOmniInteractionPayload('[Omni Video] Status response', data)

    const mappedStatus = mapOmniInteractionStatus(typeof data.status === 'string' ? data.status : undefined)

    if (mappedStatus === 'FAILED') {
      const errMsg = formatOmniInteractionErrorMessage(
        data,
        'Omni video generation failed',
        formatVeoRaiDetailsFromPayload
      )
      return { status: 'FAILED', error: errMsg, operationName }
    }

    if (mappedStatus === 'COMPLETED') {
      const video = extractVideoFromOmniInteraction(data)
      if (video?.videoUrl) {
        return {
          status: 'COMPLETED',
          videoUrl: video.videoUrl,
          veoVideoRef: video.veoVideoRef,
          veoVideoRefExpiry: video.veoVideoRefExpiry,
          operationName,
        }
      }
      return { status: 'FAILED', error: 'Omni interaction completed but no video was returned', operationName }
    }

    return {
      status: mappedStatus === 'QUEUED' ? 'QUEUED' : 'PROCESSING',
      operationName,
      estimatedWaitSeconds: 60,
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Omni status check failed'
    console.error('[Omni Video] Status check error:', error)
    return { status: 'FAILED', error: message }
  }
}

/**
 * Trigger video generation using Veo
 * Returns an operation name for polling
 */
export async function generateVideoWithVeo(
  prompt: string,
  options: VideoGenerationOptions = {}
): Promise<VideoGenerationResult> {
  const byokCredential =
    options.byokCredential?.source === 'byok' ? options.byokCredential : undefined
  const bucketNamespace =
    options.bucketNamespace ?? options.byokCredential?.bucketNamespace ?? 'platform'
  // Vertex AI endpoint config
  const project = resolveVideoProjectId(byokCredential)
  // Select model based on quality tier (default: fast for cost efficiency)
  const quality = options.quality || DEFAULT_VIDEO_QUALITY
  const hasReferenceImages =
    !options.startFrame &&
    (options.referenceImages?.length ?? 0) > 0
  const model = resolveVideoModel(quality, {
    durationSeconds: options.durationSeconds,
    sourceVideo: options.sourceVideo,
    hasReferenceImages,
    preferOmni: options.preferOmni,
  })
  const usingOmni = isOmniVideoModel(model)
  const stabilityDuration: VeoClipDuration = usingOmni ? 10 : 8
  const location = getVertexLocation(model)

  // Gemini Omni Flash requires the Interactions API (not predictLongRunning)
  if (usingOmni) {
    return generateVideoWithOmniInteractions(prompt, options, model, quality, stabilityDuration)
  }

  // Veo predictLongRunning: clamp duration to 8s max
  const veoOptions: VideoGenerationOptions = {
    ...options,
    durationSeconds: clampDurationForVeoPredictLongRunning(options.durationSeconds),
  }

  // Vertex endpoint: https://HOST/v1/projects/PROJECT_ID/locations/LOCATION/publishers/google/models/MODEL:predictLongRunning
  const host = getVertexHostname(location)
  const endpoint = `https://${host}/v1/projects/${project}/locations/${location}/publishers/google/models/${model}:predictLongRunning`
  console.log(`[Veo Video] Generating video with ${model} (quality: ${quality}) on Vertex AI...`)
  {
    const len = prompt.length
    const head = 380
    const tail = 280
    const excerpt =
      len <= head + tail
        ? prompt
        : `${prompt.slice(0, head)} ... [${len - head - tail} chars omitted] ... ${prompt.slice(-tail)}`
    console.log('[Veo Video] Prompt length:', len)
    console.log('[Veo Video] Prompt excerpt:', excerpt)
  }
  console.log('[Veo Video] Options:', JSON.stringify({
    aspectRatio: veoOptions.aspectRatio || '16:9',
    resolution: veoOptions.resolution || '720p',
    duration: veoOptions.durationSeconds || DEFAULT_VEO_CLIP_DURATION,
    hasStartFrame: !!veoOptions.startFrame,
    hasLastFrame: !!veoOptions.lastFrame,
    hasSourceVideo: !!veoOptions.sourceVideo,
    referenceImagesCount: veoOptions.referenceImages?.length || 0
  }))

  // Build instances array (Veo uses Vertex AI-style request format)
  const instance: Record<string, any> = {
    prompt: prompt
  }

  // Add start frame for I2V
  if (veoOptions.startFrame) {
    let startFrameData: string
    let mimeType = 'image/png'
    
    if (veoOptions.startFrame.startsWith('http')) {
      const result = await urlToBase64(veoOptions.startFrame)
      startFrameData = result.base64
      mimeType = result.mimeType
    } else {
      startFrameData = veoOptions.startFrame
    }
    
    instance.image = {
      bytesBase64Encoded: startFrameData,
      mimeType: mimeType
    }
    console.log('[Veo Video] Added start frame for I2V generation, mimeType:', mimeType)
  }

  // EXT: extend a prior Veo output (Vertex resource name, GCS URI, or files/ ref from prior gen)
  if (veoOptions.sourceVideo && !veoOptions.startFrame) {
    const ref = veoOptions.sourceVideo
    if (ref.startsWith('gs://')) {
      instance.video = { gcsUri: ref, mimeType: 'video/mp4' }
    } else if (ref.startsWith('http://') || ref.startsWith('https://')) {
      instance.video = { uri: ref, mimeType: 'video/mp4' }
    } else if (ref.startsWith('projects/')) {
      instance.video = { name: ref }
    } else if (ref.startsWith('files/')) {
      instance.video = { uri: ref, mimeType: 'video/mp4' }
    } else {
      instance.video = { name: ref, mimeType: 'video/mp4' }
    }
    console.log('[Veo Video] EXT mode with source video ref:', ref.substring(0, 80))
  } else if (veoOptions.sourceVideoUrl) {
    console.log('[Veo Video] sourceVideoUrl legacy — use sourceVideo (Veo ref) for EXT on Vertex')
  }

  // Build parameters object
  // Note: For Veo 3 text-to-video, personGeneration must be 'allow_all'
  // For image-to-video, it should be 'allow_adult'
  const isImageToVideo = !!veoOptions.startFrame
  const isEXT = !!veoOptions.sourceVideo && !veoOptions.startFrame
  const isFTV = !!veoOptions.startFrame && !!veoOptions.lastFrame
  
  // FTV/EXT Stability Constraints (Veo predictLongRunning):
  // - duration MUST be 8s; EXT requires 720p, while FTV supports 720p and 1080p
  if (isFTV) {
    if (veoOptions.durationSeconds && veoOptions.durationSeconds !== stabilityDuration) {
      console.warn(`[Veo Video] FTV mode: Overriding duration ${veoOptions.durationSeconds}s → ${stabilityDuration}s (required for stability)`)
    }
    console.log(`[Veo Video] FTV MODE: Enforcing duration stability constraint (${stabilityDuration}s duration, ${veoOptions.resolution || '720p'} resolution)`)
  }
  
  // Safety setting: Use configurable setting from environment (default: 'block_only_high')
  const safetySetting = veoOptions.safetySetting || getVeoSafetySetting()
  const personGeneration = isImageToVideo ? getImagenPersonGeneration() : 'allow_all'
  
  const parameters: Record<string, any> = {
    aspectRatio: veoOptions.aspectRatio || '16:9',
    durationSeconds: isFTV || isEXT ? stabilityDuration : (veoOptions.durationSeconds || DEFAULT_VEO_CLIP_DURATION),
    personGeneration: personGeneration,
    safetySetting: safetySetting,
    includeRaiReason: getVeoIncludeRaiReason(),
  }

  console.log('[Veo Video] Safety settings:', {
    safetySetting,
    includeRaiReason: parameters.includeRaiReason,
    personGeneration,
    isImageToVideo,
    isFTV,
  })

  // Add resolution - legacy Veo EXT requires 720p, while FTV/I2V/T2V support 1080p
  if (isEXT) {
    parameters.resolution = '720p'
    parameters.durationSeconds = stabilityDuration
  } else if (isFTV) {
    parameters.durationSeconds = stabilityDuration
    parameters.resolution = veoOptions.resolution === '1080p' ? '1080p' : '720p'
  } else if (veoOptions.resolution === '1080p') {
    parameters.resolution = '1080p'
  }

  // Add negative prompt if provided (same string safety scoring as main prompt in practice).
  if (veoOptions.negativePrompt) {
    parameters.negativePrompt = veoOptions.negativePrompt
  }

  // Add last frame for FTV interpolation mode
  if (veoOptions.lastFrame) {
    let lastFrameData: string
    let mimeType = 'image/png'
    
    if (veoOptions.lastFrame.startsWith('http')) {
      const result = await urlToBase64(veoOptions.lastFrame)
      lastFrameData = result.base64
      mimeType = result.mimeType
    } else {
      lastFrameData = veoOptions.lastFrame
    }
    
    // lastFrame structure must match instance.image - flat structure, not nested
    instance.lastFrame = {
      bytesBase64Encoded: lastFrameData,
      mimeType: mimeType
    }
    console.log('[Veo Video] Added last frame for FTV interpolation, mimeType:', mimeType)
  }

  // Add reference images to instance (Veo 3.1 feature - T2V only, NOT compatible with I2V)
  // Vertex AI uses instance.referenceImages, not a separate config object
  // IMPORTANT: referenceImages cannot be used with startFrame (image parameter)
  if (veoOptions.referenceImages && veoOptions.referenceImages.length > 0) {
    // Safety check: referenceImages is T2V only
    if (veoOptions.startFrame) {
      console.warn('[Veo Video] WARNING: referenceImages cannot be used with startFrame (I2V)')
      console.warn('[Veo Video] Ignoring referenceImages - using I2V mode instead')
      // Skip adding referenceImages when startFrame is present
    } else {
      const normalizedRefs = normalizeRefsForVeoPredictLongRunning(veoOptions.referenceImages)
      if (
        normalizedRefs &&
        veoOptions.referenceImages.length !== normalizedRefs.refs.length
      ) {
        console.log(
          `[Veo Video] Normalized reference images for predictLongRunning: ${veoOptions.referenceImages.length} → ${normalizedRefs.refs.length} (${normalizedRefs.referenceType})`
        )
      }
      const refs = await Promise.all(
        (normalizedRefs?.refs ?? []).map(async (ref) => {
          // Support both imageUrl and url field names
          const imageSource = ref.base64Image || ref.imageUrl || ref.url
          if (!imageSource) return null
          
          let imageData: string
          let mimeType = 'image/png'
          
          if (imageSource.startsWith('http')) {
            const result = await urlToBase64(imageSource)
            imageData = result.base64
            mimeType = result.mimeType
          } else {
            imageData = imageSource
          }

          const refType = normalizedRefs?.referenceType ?? inferVeoPredictReferenceType(ref)
          
          return {
            image: {
              bytesBase64Encoded: imageData,
              mimeType: mimeType
            },
            referenceType: refType
          }
        })
      )
      const validRefs = refs.filter(Boolean)
      if (validRefs.length > 0) {
        // Vertex AI: referenceImages goes in the instance object
        instance.referenceImages = validRefs
        console.log('[Veo Video] Added', validRefs.length, 'reference images to instance')
      }
    }
  }

  // Build request body
  // Vertex AI predictLongRunning uses instances + parameters structure
  const requestBody: Record<string, any> = {
    instances: [instance],
    parameters: parameters
  }

  logVeoPredictLongRunningSubmitDiagnostics({
    endpoint,
    model,
    quality,
    prompt,
    requestBody,
  })

  // FTV Debug: Confirm frame fields are at correct level (instance, not parameters)
  console.log('[Veo Video] Instance keys:', Object.keys(instance))
  console.log('[Veo Video] Parameters keys:', Object.keys(parameters))
  if (instance.image && instance.lastFrame) {
    console.log('[Veo Video] FTV MODE CONFIRMED:')
    console.log('[Veo Video]   - image (start frame): Present at instance level ✓')
    console.log('[Veo Video]   - lastFrame (end frame): Present at instance level ✓')
    console.log('[Veo Video]   - referenceImages: ', instance.referenceImages ? 'PRESENT (may conflict!)' : 'Not present ✓')
  } else if (instance.image) {
    console.log('[Veo Video] I2V MODE: image present, no lastFrame')
  }

  try {
    const accessToken = await getVertexAccessToken(byokCredential);
    await paceOutboundVertexFetch('video', { bucketNamespace })
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`
      },
      body: JSON.stringify(requestBody)
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error('[Veo Video] Error response:', errorText)
      if (response.status === 429 && byokCredential) {
        const retryAfterSec = parseVertexRetryAfterSeconds(
          response.headers.get('retry-after'),
          errorText
        )
        const cooldownMs = Math.max(15_000, retryAfterSec * 1000)
        await noteVideoGenerationCooldown(cooldownMs, bucketNamespace)
        throw new ByokRateLimitError(
          `BYOK Vertex Veo rate limited (429): ${errorText.slice(0, 200)}`,
          {
            provider: 'vertex',
            status: 429,
            retryAfterMs: cooldownMs,
            bucketNamespace,
          }
        )
      }
      let errorMsg = `Vertex AI error ${response.status}: ${errorText}`
      try {
        const parsed = JSON.parse(errorText) as unknown
        const rai = formatVeoRaiDetailsFromPayload(parsed)
        if (rai) errorMsg += `\n\nResponsible AI / safety detail:\n${rai}`
      } catch {
        /* not JSON */
      }
      return {
        status: 'FAILED',
        error: errorMsg,
      }
    }

    const data = await response.json()
    console.log('[Veo Video] Response:', JSON.stringify(data).substring(0, 500))

    // Check for immediate error in response
    if (data.error) {
      let errMsg = data.error.message || 'Unknown Vertex AI error'
      const rai = formatVeoRaiDetailsFromPayload(data)
      if (rai) errMsg += `\n\nResponsible AI / safety detail:\n${rai}`
      return {
        status: 'FAILED',
        error: errMsg,
      }
    }

    // Vertex AI returns an operation for async processing
    // The operation name is used for polling
    // Vertex AI returns the full operation name as data.name
    const operationName = data.name || data.operation?.name;
    if (!operationName) {
      // Check if video is already done (unlikely but possible)
      if (data.done && data.response?.generatedVideos?.[0]?.video) {
        const videoFile = data.response.generatedVideos[0].video;
        return {
          status: 'COMPLETED',
          videoUrl: videoFile.uri || videoFile.url,
          operationName: 'completed'
        };
      }
      console.error('[Veo Video] No operation name in response:', data);
      return {
        status: 'FAILED',
        error: 'No operation ID returned from Vertex AI'
      };
    }

    return {
      status: 'QUEUED',
      operationName: operationName,
      estimatedWaitSeconds: 120 // Veo typically takes 1-3 minutes
    };
  } catch (error: any) {
    if (error instanceof ByokRateLimitError) {
      throw error
    }
    console.error('[Veo Video] Request error:', error)
    return {
      status: 'FAILED',
      error: error.message || 'Failed to initiate video generation'
    }
  }
}

/**
 * Check the status of a video generation operation
 * For Veo predictLongRunning, we use fetchPredictOperation endpoint
 */
export async function checkVideoGenerationStatus(
  operationName: string,
  opts?: { byokCredential?: ResolvedVertexCredential }
): Promise<VideoGenerationResult> {
  // Omni Flash interactions are polled via GET .../interactions/{id}
  if (isOmniInteractionOperation(operationName)) {
    return checkOmniInteractionStatus(operationName, opts)
  }

  const byokCredential =
    opts?.byokCredential?.source === 'byok' ? opts.byokCredential : undefined
  // Veo predictLongRunning operations use regional endpoints (not global)
  const project = resolveVideoProjectId(byokCredential)

  // Extract model from operation name if present, otherwise use default (fast)
  // Format: projects/{project}/locations/{location}/publishers/google/models/{model}/operations/{opId}
  let model: string
  const modelMatch = operationName.match(/models\/([^\/]+)\/operations/)
  if (modelMatch) {
    model = modelMatch[1]
    console.log('[Veo Video] Extracted model from operation name:', model)
  } else {
    model = getVeoModel(DEFAULT_VIDEO_QUALITY)
    console.log('[Veo Video] Using default model for status check:', model)
  }

  const locationMatch = operationName.match(/locations\/([^/]+)\//)
  const location = locationMatch?.[1] ?? getVertexLocation(model)
  
  let opId = operationName
  if (operationName.includes('/operations/')) {
    opId = operationName.split('/operations/').pop() || operationName
  }
  
  // Use the fetchPredictOperation endpoint for Veo
  const host = getVertexHostname(location)
  const endpoint = `https://${host}/v1/projects/${project}/locations/${location}/publishers/google/models/${model}:fetchPredictOperation`
  
  console.log('[Veo Video] Checking status at:', endpoint)
  console.log('[Veo Video] Operation ID:', opId)

  try {
    const accessToken = await getVertexAccessToken(byokCredential);
    
    // fetchPredictOperation requires POST with the operation ID in the body
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`
      },
      body: JSON.stringify({
        operationName: operationName
      })
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error('[Veo Video] Status check error:', errorText)
      if (response.status === 429) {
        const retryAfterSeconds = parseVertexRetryAfterSeconds(
          response.headers.get('retry-after'),
          errorText
        )
        console.warn(
          `[Veo Video] Status check rate limited (429). Next poll in ${retryAfterSeconds}s`
        )
        return {
          status: 'PROCESSING',
          operationName,
          retryAfterSeconds,
        }
      }
      return {
        status: 'FAILED',
        error: `Status check failed: ${response.status}`
      }
    }

    const data = await response.json()
    if (isVeoDiagnosticLogEnabled()) {
      logVeoFetchPredictOperationResponseDiagnostics(data)
    } else {
      console.log('[Veo Video] Status check response:', JSON.stringify(data).substring(0, 500))
    }

    if (data.done) {
      // Check for error in completed operation (e.g., content policy violation)
      // Vertex AI returns { done: true, error: { code: 3, message: "..." } } for policy violations
      if (data.error) {
        let errMsg = data.error.message || 'Generation failed'
        const rai = formatVeoRaiDetailsFromPayload(data)
        if (rai) errMsg += `\n\nResponsible AI / safety detail:\n${rai}`
        return {
          status: 'FAILED',
          error: errMsg,
        }
      }
    } else if (data.error) {
      let errMsg = data.error.message || 'Generation failed'
      const rai = formatVeoRaiDetailsFromPayload(data)
      if (rai) errMsg += `\n\nResponsible AI / safety detail:\n${rai}`
      return {
        status: 'FAILED',
        error: errMsg,
      }
    }

    if (data.done) {
      
      // Check for RAI (Responsible AI) content filtering
      const raiFilteredCount = data.response?.raiMediaFilteredCount
      const raiReasons = data.response?.raiMediaFilteredReasons
      if (raiFilteredCount && raiFilteredCount > 0) {
        const reason =
          Array.isArray(raiReasons) && raiReasons.length > 0
            ? raiReasons.map(String).join('; ')
            : 'Content was filtered by safety policies'
        console.error('[Veo Video] Content filtered by RAI:', reason)

        const extra = formatVeoRaiDetailsFromPayload(data)
        const errorMessage =
          buildRAIFilteredErrorMessage(reason) +
          (extra && !extra.includes(reason) ? `\n\nResponsible AI / safety detail:\n${extra}` : '')

        return {
          status: 'FAILED',
          error: errorMessage,
        }
      }

      // Extract video URL from response
      // Vertex AI Veo response format:
      // data.response.generatedSamples[].video.uri (for Vertex AI predictLongRunning)
      // data.response.generatedSamples[].video.gcsUri (alternative GCS format)
      const generatedSamples = data.response?.generatedSamples
      
      // Try generatedSamples first (Vertex AI predictLongRunning response format)
      if (generatedSamples && generatedSamples.length > 0) {
        const sample = generatedSamples[0]
        const video = sample.video
        const videoUrl = video?.uri || video?.gcsUri || video?.url
        const veoVideoRef = video?.name  // Store the reference for video extension
        
        if (videoUrl) {
          console.log('[Veo Video] Video completed! URI:', videoUrl.substring(0, 100))
          console.log('[Veo Video] Video reference for extension:', veoVideoRef)
          return {
            status: 'COMPLETED',
            videoUrl: videoUrl,
            veoVideoRef: veoVideoRef,
            operationName: operationName
          }
        } else if (video?.name) {
          // Video may need to be downloaded using Files API
          return {
            status: 'COMPLETED',
            operationName: operationName,
            videoUrl: `file:${video.name}`,
            veoVideoRef: video.name
          }
        }
      }
      
      // Alternative: check for videos directly in response (Vertex AI Veo 3.1 format)
      // Response format: { videos: [{ bytesBase64Encoded: "..." }] }
      const videos = data.response?.videos
      if (videos && videos.length > 0) {
        const video = videos[0]
        
        // Handle inline base64-encoded video data (Vertex AI Veo 3.1 response format)
        if (video.bytesBase64Encoded) {
          console.log('[Veo Video] Video completed with inline base64 data!')
          console.log('[Veo Video] Base64 data length:', video.bytesBase64Encoded.length)
          // Return as data URL for direct use
          const dataUrl = `data:video/mp4;base64,${video.bytesBase64Encoded}`
          return {
            status: 'COMPLETED',
            videoUrl: dataUrl,
            veoVideoRef: video?.name || operationName,
            operationName: operationName
          }
        }
        
        // Handle URL-based video response
        const videoUrl = video?.uri || video?.url || video?.gcsUri
        const veoVideoRef = video?.name
        
        if (videoUrl) {
          console.log('[Veo Video] Video completed! URI:', videoUrl.substring(0, 100))
          console.log('[Veo Video] Video reference for extension:', veoVideoRef)
          return {
            status: 'COMPLETED',
            videoUrl: videoUrl,
            veoVideoRef: veoVideoRef,
            operationName: operationName
          }
        } else if (video?.name) {
          return {
            status: 'COMPLETED',
            operationName: operationName,
            videoUrl: `file:${video.name}`,
            veoVideoRef: video.name
          }
        }
      }
      
      // Legacy format: check for generatedVideos (older API versions)
      const generatedVideos = data.response?.generatedVideos || data.result?.generatedVideos
      if (generatedVideos && generatedVideos.length > 0) {
        const video = generatedVideos[0].video
        const videoUrl = video?.uri || video?.url
        const veoVideoRef = video?.name
        
        if (videoUrl) {
          console.log('[Veo Video] Video completed! URI:', videoUrl.substring(0, 100))
          return {
            status: 'COMPLETED',
            videoUrl: videoUrl,
            veoVideoRef: veoVideoRef,
            operationName: operationName
          }
        }
      }

      // Log full response for debugging if we couldn't extract the video
      console.error('[Veo Video] Could not extract video from response:', JSON.stringify(data).substring(0, 500))
      return {
        status: 'FAILED',
        error: 'No video in completed response'
      }
    }

    // Still processing
    const metadata = data.metadata || {}
    return {
      status: 'PROCESSING',
      operationName: operationName,
      estimatedWaitSeconds: metadata.estimatedTimeRemaining || 60
    }
  } catch (error: any) {
    console.error('[Veo Video] Status check error:', error)
    return {
      status: 'FAILED',
      error: error.message || 'Status check failed'
    }
  }
}

/**
 * Download a video file from Gemini Files API
 */
export async function downloadVideoFile(
  fileName: string,
  opts?: { byokCredential?: ResolvedVertexCredential }
): Promise<Buffer | null> {
  if (fileName.startsWith('data:')) {
    const commaIdx = fileName.indexOf(',')
    if (commaIdx === -1) return null
    const base64Data = fileName.slice(commaIdx + 1)
    return base64Data ? Buffer.from(base64Data, 'base64') : null
  }
  if (fileName.startsWith('gs://')) {
    try {
      return await downloadVideoFromGcsUri(fileName)
    } catch (error) {
      console.error('[Veo Video] GCS URI download error:', error)
      return null
    }
  }
  if (fileName.startsWith('https://') || fileName.startsWith('http://')) {
    try {
      const response = await fetch(fileName)
      if (!response.ok) {
        console.error('[Veo Video] Direct URL download failed:', response.status)
        return null
      }
      return Buffer.from(await response.arrayBuffer())
    } catch (error) {
      console.error('[Veo Video] Direct URL download error:', error)
      return null
    }
  }

  const byokCredential =
    opts?.byokCredential?.source === 'byok' ? opts.byokCredential : undefined
  const project = resolveVideoProjectId(byokCredential)
  const location = getVertexLocation(VEO_MODELS.fast)
  // Extract file name from file: prefix if present
  const cleanName = fileName.startsWith('file:') ? fileName.substring(5) : fileName
  const host = getVertexHostname(location)
  // Vertex AI files endpoint: https://HOST/v1/projects/PROJECT_ID/locations/LOCATION/files/FILE_ID:download
  const endpoint = `https://${host}/v1/projects/${project}/locations/${location}/files/${cleanName}:download`

  try {
    const accessToken = await getVertexAccessToken(byokCredential);
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });
    if (!response.ok) {
      console.error('[Veo Video] File download failed:', response.status)
      return null;
    }
    const buffer = await response.arrayBuffer();
    return Buffer.from(buffer);
  } catch (error) {
    console.error('[Veo Video] File download error:', error);
    return null;
  }
}

/**
 * Poll for video completion with timeout
 */
export async function waitForVideoCompletion(
  operationName: string,
  maxWaitSeconds: number = 300,
  pollIntervalSeconds: number = 10,
  opts?: { byokCredential?: ResolvedVertexCredential; initialDelaySeconds?: number }
): Promise<VideoGenerationResult> {
  const startTime = Date.now()
  const maxWaitMs = maxWaitSeconds * 1000
  const initialDelayMs = Math.max(0, (opts?.initialDelaySeconds ?? 0) * 1000)

  if (initialDelayMs > 0) {
    const remainingMs = maxWaitMs - (Date.now() - startTime)
    if (remainingMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(initialDelayMs, remainingMs)))
    }
  }

  let sleptIntoDeadline = false

  while (Date.now() - startTime < maxWaitMs) {
    sleptIntoDeadline = false
    const status = await checkVideoGenerationStatus(operationName, opts)

    if (status.status === 'COMPLETED' || status.status === 'FAILED') {
      return status
    }

    const pollWindowMs = Math.max(0, pollIntervalSeconds) * 1000
    const hasExplicitRetryAfter =
      typeof status.retryAfterSeconds === 'number' && status.retryAfterSeconds > 0
    const delayMs = hasExplicitRetryAfter
      ? fullJitterDelayMs({
          attempt: 0,
          baseMs: pollWindowMs,
          capMs: pollWindowMs,
          retryAfterMs: status.retryAfterSeconds! * 1000,
        })
      : // Normal PROCESSING poll: stay within [80%, 100%] of pollIntervalSeconds
        // rather than adding a full extra poll window on top (which turned 20s into 20–40s).
        Math.round(pollWindowMs * (0.8 + Math.random() * 0.2))
    const remainingMs = maxWaitMs - (Date.now() - startTime)
    if (remainingMs <= 0) break
    await new Promise((resolve) => setTimeout(resolve, Math.min(delayMs, remainingMs)))
    sleptIntoDeadline = true
  }

  if (sleptIntoDeadline) {
    const finalStatus = await checkVideoGenerationStatus(operationName, opts)
    if (finalStatus.status === 'COMPLETED' || finalStatus.status === 'FAILED') {
      return finalStatus
    }
  }

  return {
    status: 'FAILED',
    error: `Video generation timed out after ${maxWaitSeconds} seconds`,
    operationName: operationName
  }
}

export interface OmniUpscaleVideoOptions {
  /** Source video URL (`https://...`, `gs://...`, or `data:video/mp4;base64,...`) */
  sourceVideoUrl: string
  /** Target output resolution (`'720p' | '1080p' | '4k'`). */
  targetResolution: Exclude<OmniVideoResolution, '360p'>
  /** Optional scope identifier for GCS output path organization (e.g. projectId). */
  scopeId?: string
  byokCredential?: ResolvedVertexCredential
  bucketNamespace?: string
}

export interface OmniUpscaleVideoResult extends VideoGenerationResult {
  stagedInputGcsUri?: string
}

export interface OmniEditVideoOptions {
  /** Natural-language edit instruction describing what to change while preserving the rest. */
  instruction: string
  /** Source video URL (required for stateless fallback if `previousInteractionId` is absent/expired). */
  sourceVideoUrl?: string
  /** Optional prior Omni interaction handle (`interaction:...` or raw id) for fast stateful edit. */
  previousInteractionId?: string
  /** Optional ISO expiry for `previousInteractionId`. */
  previousInteractionExpiry?: string
  /** Target output resolution (default `'720p'`). */
  resolution?: OmniVideoResolution
  /** Optional Continuity Library reference images (character/prop/decor plates). */
  referenceImages?: OmniReferenceImage[]
  /** Optional scope identifier for GCS output path organization (e.g. projectId). */
  scopeId?: string
  byokCredential?: ResolvedVertexCredential
  bucketNamespace?: string
}

export interface OmniEditVideoResult extends VideoGenerationResult {
  editMode: 'stateful' | 'stateless'
  stagedInputGcsUri?: string
}

async function submitOmniInteractionRequest(args: {
  requestBody: Record<string, unknown>
  logPrefix: string
  byokCredential?: ResolvedVertexCredential
  bucketNamespace: string
}): Promise<VideoGenerationResult & { httpStatus?: number }> {
  const project = resolveVideoProjectId(args.byokCredential)
  const model = VEO_MODELS.omni
  const location = getVertexLocation(model)
  const apiBase = getVertexApiBaseUrl(project, location, 'v1beta1')
  const endpoint = `${apiBase}/interactions`

  try {
    const accessToken = await getVertexAccessToken(args.byokCredential)
    await paceOutboundVertexFetch('video', { bucketNamespace: args.bucketNamespace })
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(args.requestBody),
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error(`${args.logPrefix} HTTP ${response.status}:`, errorText.slice(0, 600))
      if (response.status === 429 && args.byokCredential) {
        const retryAfterSec = parseVertexRetryAfterSeconds(
          response.headers.get('retry-after'),
          errorText
        )
        const cooldownMs = Math.max(15_000, retryAfterSec * 1000)
        await noteVideoGenerationCooldown(cooldownMs, args.bucketNamespace)
        throw new ByokRateLimitError(
          `BYOK Vertex Omni rate limited (429): ${errorText.slice(0, 200)}`,
          {
            provider: 'vertex',
            status: 429,
            retryAfterMs: cooldownMs,
            bucketNamespace: args.bucketNamespace,
          }
        )
      }
      let errorMsg = `Vertex AI Interactions error ${response.status}: ${errorText}`
      try {
        const parsed = JSON.parse(errorText) as unknown
        const rai = formatVeoRaiDetailsFromPayload(parsed)
        if (rai) errorMsg += `\n\nResponsible AI / safety detail:\n${rai}`
      } catch {
        /* not JSON */
      }
      return { status: 'FAILED', error: errorMsg, httpStatus: response.status }
    }

    const data = (await response.json()) as Record<string, unknown>
    logOmniInteractionPayload(args.logPrefix, data)

    if (data.error || (Array.isArray(data.errors) && data.errors.length > 0)) {
      return {
        status: 'FAILED',
        error: formatOmniInteractionErrorMessage(
          data,
          'Omni interaction failed',
          formatVeoRaiDetailsFromPayload
        ),
      }
    }

    const interactionId = typeof data.id === 'string' ? data.id : undefined
    const status = mapOmniInteractionStatus(
      typeof data.status === 'string' ? data.status : undefined
    )

    if (status === 'COMPLETED') {
      const video = extractVideoFromOmniInteraction(data)
      if (video?.videoUrl) {
        return {
          status: 'COMPLETED',
          videoUrl: video.videoUrl,
          veoVideoRef: video.veoVideoRef,
          veoVideoRefExpiry: video.veoVideoRefExpiry,
          operationName: interactionId ? `interaction:${interactionId}` : 'completed',
        }
      }
      return { status: 'FAILED', error: 'Omni interaction completed without a video output' }
    }

    if (status === 'FAILED') {
      return {
        status: 'FAILED',
        error: formatOmniInteractionErrorMessage(
          data,
          'Omni interaction failed',
          formatVeoRaiDetailsFromPayload
        ),
      }
    }

    if (!interactionId) {
      return { status: 'FAILED', error: 'No interaction ID returned from Vertex AI Interactions API' }
    }

    return {
      status: 'QUEUED',
      operationName: `interaction:${interactionId}`,
      estimatedWaitSeconds: 60,
    }
  } catch (error: unknown) {
    if (error instanceof ByokRateLimitError) {
      throw error
    }
    const message = error instanceof Error ? error.message : 'Omni interaction request failed'
    console.error(`${args.logPrefix} Request error:`, error)
    return { status: 'FAILED', error: message }
  }
}

async function resolveVideoInputForOmni(
  sourceVideoUrl: string,
  keyPrefix: string,
  useGcs: boolean
): Promise<{
  sourceVideoUri?: string
  sourceVideoBase64?: string
  sourceVideoMimeType: string
  stagedInputGcsUri?: string
}> {
  const trimmed = sourceVideoUrl.trim()
  if (trimmed.startsWith('gs://')) {
    return { sourceVideoUri: trimmed, sourceVideoMimeType: 'video/mp4' }
  }
  if (useGcs && isOmniGcsStagingConfigured()) {
    const staged = await stageVideoUrlToGcs(trimmed, keyPrefix)
    return {
      sourceVideoUri: staged.gcsUri,
      sourceVideoMimeType: staged.mimeType,
      stagedInputGcsUri: staged.staged ? staged.gcsUri : undefined,
    }
  }
  // Inline fallback when GCS is unavailable
  if (trimmed.startsWith('data:')) {
    const match = trimmed.match(/^data:([^;]+);base64,(.+)$/)
    if (!match) throw new Error('Invalid video data URI')
    return { sourceVideoBase64: match[2], sourceVideoMimeType: match[1] }
  }
  const res = await fetch(trimmed)
  if (!res.ok) throw new Error(`Failed to fetch source video (HTTP ${res.status})`)
  const mime = res.headers.get('content-type')?.split(';')[0]?.trim() || 'video/mp4'
  const buf = Buffer.from(await res.arrayBuffer())
  return { sourceVideoBase64: buf.toString('base64'), sourceVideoMimeType: mime }
}

/**
 * Upscale an existing video clip using Gemini Omni 1.2 Flash (`task: 'upscale'`).
 *
 * Uses zero-input-token standalone upscaling (2,896 tok/s for 720p->1080p or 360p->720p,
 * 5,792 tok/s for 360p->1080p, 11,584 tok/s for ->4K) and GCS URI delivery for large outputs.
 */
export async function upscaleVideoWithOmni(
  options: OmniUpscaleVideoOptions
): Promise<OmniUpscaleVideoResult> {
  const byokCredential =
    options.byokCredential?.source === 'byok' ? options.byokCredential : undefined
  const bucketNamespace =
    options.bucketNamespace ?? options.byokCredential?.bucketNamespace ?? 'platform'
  const useGcs = !byokCredential && isOmniGcsStagingConfigured()
  const model = VEO_MODELS.omni

  const videoInput = await resolveVideoInputForOmni(
    options.sourceVideoUrl,
    `upscale-${options.scopeId || 'clip'}`,
    useGcs
  )

  const requestBody = await buildOmniInteractionRequestBody(model, '', {
    task: 'upscale',
    resolution: normalizeOmniResolution(options.targetResolution),
    sourceVideoUri: videoInput.sourceVideoUri,
    sourceVideoBase64: videoInput.sourceVideoBase64,
    sourceVideoMimeType: videoInput.sourceVideoMimeType,
    delivery: useGcs ? 'uri' : 'inline',
    gcsOutputUri: useGcs ? getOmniGcsOutputPrefix(options.scopeId || 'upscale') : undefined,
    omitAspectRatio: true,
  })

  console.log(
    `[Omni Upscale] Submitting ${model} upscale -> ${options.targetResolution} (delivery=${useGcs ? 'uri' : 'inline'})`
  )

  const result = await submitOmniInteractionRequest({
    requestBody,
    logPrefix: '[Omni Upscale]',
    byokCredential,
    bucketNamespace,
  })

  return {
    ...result,
    stagedInputGcsUri: videoInput.stagedInputGcsUri,
  }
}

/**
 * Edit an existing video clip with natural language using Gemini Omni 1.2 Flash.
 *
 * Prefers stateful `previous_interaction_id` when a fresh Omni handle (<7 days) is provided
 * (omitting `video_config.task` per Vertex schema rules), and automatically falls back to
 * stateless `task: 'edit'` via GCS video input if the handle is absent, expired, or rejected.
 */
export async function editVideoWithOmni(
  options: OmniEditVideoOptions
): Promise<OmniEditVideoResult> {
  const byokCredential =
    options.byokCredential?.source === 'byok' ? options.byokCredential : undefined
  const bucketNamespace =
    options.bucketNamespace ?? options.byokCredential?.bucketNamespace ?? 'platform'
  const useGcs = !byokCredential && isOmniGcsStagingConfigured()
  const model = VEO_MODELS.omni
  const resolution = normalizeOmniResolution(options.resolution ?? '720p')
  const gcsOutputUri = useGcs ? getOmniGcsOutputPrefix(options.scopeId || 'edit') : undefined

  const canTryStateful =
    isOmniInteractionRefFresh(options.previousInteractionId, options.previousInteractionExpiry) &&
    Boolean(resolveOmniPreviousInteractionId(options.previousInteractionId))

  if (canTryStateful) {
    const prevId = resolveOmniPreviousInteractionId(options.previousInteractionId)!
    const statefulBody = await buildOmniInteractionRequestBody(model, options.instruction.trim(), {
      previousInteractionId: prevId,
      resolution,
      referenceImages: options.referenceImages,
      delivery: useGcs ? 'uri' : 'inline',
      gcsOutputUri,
      omitAspectRatio: true,
    })

    console.log(
      `[Omni Edit] Submitting stateful ${model} edit via previous_interaction_id (${resolution}, delivery=${useGcs ? 'uri' : 'inline'})`
    )

    const statefulRes = await submitOmniInteractionRequest({
      requestBody: statefulBody,
      logPrefix: '[Omni Edit Stateful]',
      byokCredential,
      bucketNamespace,
    })

    if (statefulRes.status !== 'FAILED' || !options.sourceVideoUrl?.trim()) {
      return {
        ...statefulRes,
        editMode: 'stateful',
      }
    }

    // If stateful failed due to expired/unknown interaction or 400/404, seamlessly fall back to stateless video input!
    const errLower = (statefulRes.error || '').toLowerCase()
    const isContentPolicy =
      errLower.includes('content_blocked') ||
      errLower.includes('safety') ||
      errLower.includes('policy')
    if (isContentPolicy) {
      return {
        ...statefulRes,
        editMode: 'stateful',
      }
    }
    console.warn(
      `[Omni Edit] Stateful previous_interaction_id failed (${statefulRes.error?.slice(0, 160)}); falling back to stateless video input`
    )
  }

  if (!options.sourceVideoUrl?.trim()) {
    return {
      status: 'FAILED',
      error: 'A source video URL or valid recent Omni interaction ID is required to edit a clip.',
      editMode: 'stateless',
    }
  }

  const videoInput = await resolveVideoInputForOmni(
    options.sourceVideoUrl,
    `edit-${options.scopeId || 'clip'}`,
    useGcs
  )

  const statelessBody = await buildOmniInteractionRequestBody(model, options.instruction.trim(), {
    task: 'edit',
    resolution,
    sourceVideoUri: videoInput.sourceVideoUri,
    sourceVideoBase64: videoInput.sourceVideoBase64,
    sourceVideoMimeType: videoInput.sourceVideoMimeType,
    referenceImages: options.referenceImages,
    delivery: useGcs ? 'uri' : 'inline',
    gcsOutputUri,
    omitAspectRatio: true,
  })

  console.log(
    `[Omni Edit] Submitting stateless ${model} task=edit (${resolution}, delivery=${useGcs ? 'uri' : 'inline'})`
  )

  const statelessRes = await submitOmniInteractionRequest({
    requestBody: statelessBody,
    logPrefix: '[Omni Edit Stateless]',
    byokCredential,
    bucketNamespace,
  })

  return {
    ...statelessRes,
    editMode: 'stateless',
    stagedInputGcsUri: videoInput.stagedInputGcsUri,
  }
}

/**
 * Shared Veo 3.1 segment video generation (used by generate-asset and generate-continuous).
 */

import { downloadProductionVideo } from '@/lib/gemini/productionVideoClient'
import { generateVideoWithVeoKlingFallback } from '@/lib/generation/veoWithKlingFallback'
import {
  ContentPolicyExhaustedError,
  isVertexContentPolicyError,
} from '@/lib/generation/contentPolicy'
import {
  deidentifyPromptForProminentPersonPolicy,
  deidentifyReferenceImageLabel,
  softenVideoSafetyTriggerClusters,
} from '@/lib/generation/prominentPersonSafePrompt'
import { neutralizePromptForVeo } from '@/lib/generation/preflightPromptGuard'
import { autoSanitizePrompt } from '@/utils/promptModerator'
import {
  moderateKlingVideoBuffer,
  KlingSafetyGuardBlockedError,
} from '@/lib/moderation/klingSafetyGuard'
import { AssetProvenanceService } from '@/services/AssetProvenanceService'
import type { VideoGenerationOptions } from '@/lib/gemini/videoClient'
import { uploadVideoToBlob } from '@/lib/storage/blob'
import { extractAndStoreLastFrame } from '@/lib/videoUtils'
import {
  getMethodWithFallback,
  buildMethodSelectionContext,
  promoteMethodForResolvedRefs,
  type VideoGenerationMethod,
  type MethodSelectionResult,
} from '@/lib/vision/intelligentMethodSelection'
import {
  clampDurationForVeoPredictLongRunning,
  clampOmniDurationForMethod,
  DEFAULT_VEO_CLIP_DURATION,
  getQualityForMethod,
  MAX_OMNI_VIDEO_CLIP_SECONDS,
  resolveVideoModel,
  type VeoClipDuration,
} from '@/lib/config/modelConfig'
import { sanitizeOmniRefLabel } from '@/lib/gemini/cleanOmniRefPrompt'
import {
  bindingsFromReferenceRecords,
  formatNextImageCaption,
  isNextImageCaption,
} from '@/lib/vision/referenceImageBinding'
import { isVertexRateLimitMessage, VERTEX_RATE_LIMIT_RETRY_AFTER_SECONDS } from '@/lib/gemini/vertexRateLimit'
import { isOmniTimeoutOrDeadlineError } from '@/lib/gemini/omniVideoInteractions'
export { isOmniTimeoutOrDeadlineError }
import {
  buildOmniTimeoutActionableDetails,
  planProfitableOmniTimeoutFailover,
  type OmniTimeoutFailoverBlockReason,
} from '@/lib/video/omniTimeoutFailover'
export {
  buildOmniTimeoutActionableDetails,
  planProfitableOmniTimeoutFailover,
  type OmniTimeoutFailoverBlockReason,
}
import { neutralizeReferenceConflictPrompt } from '@/lib/gemini/neutralizeReferenceConflictPrompt'
import {
  prioritizeAndCapOmniVideoReferences,
  veoRefsToPrioritized,
} from '@/lib/video/normalizeReferenceImages'
import { isVeoVideoRefValid } from '@/lib/gemini/geminiStudioVideoClient'
import {
  getVideoDurationFromBuffer,
  probeSpeechWindowFromBuffer,
} from '@/lib/video/serverVideoDuration'
import { separateAudioStemsWithRetry, type StemSeparationResult } from '@/lib/audio/stemSeparation'
import { computeSourceHash } from '@/lib/audio/stemJobs'
import {
  buildSegmentEnhancedPrompt,
  type I2VPromptMode,
} from '@/lib/video/buildSegmentEnhancedPrompt'
import {
  extractExpectedDialogueFromPrompt,
  inspectDraftClipWithGemini,
  type DraftClipQaResult,
} from '@/lib/video/draftClipQaService'
import { isAggregatorEnabled } from '@/lib/aggregator/config'
import { generateVideoWithAggregator } from '@/lib/aggregator/generateVideoWithAggregator'
import { getDefaultAggregatorModelId } from '@/lib/aggregator/modelRegistry'
import { uploadVideo as uploadVideoToGCS } from '@/lib/storage/gcsAssets'
import { isKlingConfigured, getKlingDefaultModel, resolveKlingQuality, getKlingAggregatorFallbackModelId, isKlingAggregatorFallbackEnabled } from '@/lib/kling/config'
import {
  generateVideoWithKlingVeoFallback,
  generateVertexVideoFallbackOnly,
  KlingVideoAsyncSubmittedError,
} from '@/lib/kling/klingWithVeoFallback'
import {
  isBasicSegmentEligibleForAggregator,
  formatAdvancedKlingFailureMessage,
  formatBasicKlingFailureMessage,
} from '@/lib/video/klingAggregatorFallback'
import type {
  KlingQuality,
  KlingShotType,
  KlingMultiPromptEntry,
  KlingCreativePreset,
} from '@/lib/kling/types'
import { resolveKlingApiModelName } from '@/lib/kling/types'
import {
  injectElementTagsIntoPrompt,
  type ElementPromptBinding,
} from '@/lib/kling/elementPromptTags'

export class SegmentVideoRateLimitError extends Error {
  retryAfter: number
  constructor(message: string, retryAfter = VERTEX_RATE_LIMIT_RETRY_AFTER_SECONDS) {
    super(message)
    this.name = 'SegmentVideoRateLimitError'
    this.retryAfter = retryAfter
  }
}

function throwIfVertexRateLimited(message: string): void {
  if (isVertexRateLimitMessage(message)) {
    throw new SegmentVideoRateLimitError(message, VERTEX_RATE_LIMIT_RETRY_AFTER_SECONDS)
  }
}

export class SegmentVideoExtRefRequiredError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SegmentVideoExtRefRequiredError'
  }
}

export interface GenerateSegmentVideoInput {
  segmentId: string
  projectId: string
  sceneId: string
  userId: string
  prompt: string
  negativePrompt?: string
  genType?: 'T2V' | 'I2V'
  generationMethod?: VideoGenerationMethod
  startFrameUrl?: string
  endFrameUrl?: string
  sourceVideoUrl?: string
  previousSegmentVeoRef?: string
  previousSegmentVeoRefExpiry?: string
  previousSegmentAssetUrl?: string
  /** Prior chain segment last frame — used when Kling EXT downgrades to I2V. */
  previousSegmentLastFrameUrl?: string
  referenceImages?: Array<{
    url: string
    type: 'style' | 'character'
    name?: string
    role?: string
    refRole?: string
    characterName?: string
    propName?: string
    locationName?: string
    promptToken?: string
    subjectOrdinal?: number
    wardrobeDescription?: string
    identityTraits?: string
    /** Measured vocal matching cue from Acoustic Voice DNA */
    veoVoiceCue?: string
  }>
  sceneImageUrl?: string
  segmentIndex?: number
  totalSegments?: number
  duration?: number
  aspectRatio?: '16:9' | '9:16'
  resolution?: '360p' | '720p' | '1080p' | '4k' | '4K'
  frameRate?: 24 | 30
  thinkingLevel?: import('@/lib/config/modelConfig').GeminiThinkingLevel
  /** Omni cinematic multi-shot (Standard take; not Kling storyboard). */
  omniMultiShot?: boolean
  /**
   * Vertex Standard engine selector:
   * - true / undefined -> Gemini Omni 1.2 Flash (Interactions API)
   * - false -> Veo 3.1 predictLongRunning (`veo-3.1-generate-001` / `veo-3.1-fast-generate-001`)
   *   used by the per-shot auto-router for kinetic `hero_action` F2V shots.
   */
  preferOmni?: boolean
  qualityTier?: 'fast' | 'premium'
  guidePrompt?: string
  isEstablishingShot?: boolean
  /** Start-Frame I2V prompt mode (`'presenter_lock'` strips unseen objects/props while keeping Voice DNA). */
  i2vPromptMode?: I2VPromptMode
  /** Phase 1B/2A: Activates Podcast Host Cloning prompt rules + automatic 720p draft ASR/VLM QA. */
  hostPodcastMode?: boolean
  /** Adds centered 9:16 crop safe-zone framing guidance onto 16:9 host masters (T4). */
  shortsSafeZone?: boolean
  /** Explicitly opt into Phase 2A 720p draft ASR + VLM continuity QA inspection. */
  enableDraftQa?: boolean
  /** Expected spoken dialogue line for deterministic WER/stutter/truncation diffing in Draft QA. */
  expectedDialogue?: string
  /** Optional studio backdrop description for visual continuity check in Draft QA. */
  expectedStudioDescription?: string
  /** Current retry attempt index (0 = first draft, 1 = auto-retry) for Draft QA retry cap. */
  draftQaAttemptIndex?: number
  audioContext?: {
    hasNarration?: boolean
    narrationText?: string
    emotionalTone?: string
    dialogueBeat?: string
    suggestedAtmosphere?: string
    speakerVoiceCues?: Array<{ characterName: string; cue: string }>
  }
  /** Optional allowlist-gated speaker voice WAV/MP3 bound automatically for Verified Cast Avatars. */
  audioReference?: {
    url?: string
    base64?: string
    mimeType?: string
    label?: string
  } | null
  existingStemSourceAudioUrl?: string
  existingStemSourceHash?: string
  existingStemStatus?: string
  existingStemJobId?: string
  /** When true, EXT without a Veo ref fails instead of I2V fallback. */
  requireVeoRefForExt?: boolean
  /** When set, used as the full API prompt (skips assembly and pre-flight rewrite). */
  apiPromptOverride?: string
  /** Opt-in Vertex Veo backup when Kling policy blocks. Default true on Kling path. */
  allowPolicyFallback?: boolean
  /** Primary video backend: kling (default), vertex, or multiplatform aggregator. */
  videoProvider?: 'kling' | 'vertex' | 'aggregator'
  /** Aggregator model id from modelRegistry (e.g. kling-2.6). */
  videoModel?: string
  /** Direct Kling model (e.g. kling-v3-omni). */
  klingModel?: string
  klingQuality?: KlingQuality
  cfgScale?: number
  sound?: boolean
  watermarkEnabled?: boolean
  elementList?: string[]
  /** Kling tags placed on the subject token after the clip prompt is assembled. */
  elementBindings?: ElementPromptBinding[]
  voiceList?: Array<{ voice_id: string; name?: string }>
  multiShot?: boolean
  shotType?: KlingShotType
  multiPrompt?: KlingMultiPromptEntry[]
  preset?: KlingCreativePreset
  allowVeoFallback?: boolean
  expressMode?: boolean
  /** Attach beat/animatic frame as start image. Default false for REF ingredients. */
  useBeatFrameAsStart?: boolean
}

export class SegmentVideoKlingNotConfiguredError extends Error {
  constructor() {
    super(
      'Direct Kling API is not configured on the server (KLING_API_KEY or KLING_ACCESS_KEY + KLING_SECRET_KEY missing)'
    )
    this.name = 'SegmentVideoKlingNotConfiguredError'
  }
}

export class SegmentVideoKlingAsyncError extends Error {
  jobId: string
  taskId: string
  modelName: string

  constructor(jobId: string, taskId: string, modelName: string) {
    super('Kling video job submitted — awaiting webhook completion')
    this.name = 'SegmentVideoKlingAsyncError'
    this.jobId = jobId
    this.taskId = taskId
    this.modelName = modelName
  }
}

export class SegmentVideoAggregatorAsyncError extends Error {
  jobId: string
  vendor: string
  vendorModelId: string

  constructor(jobId: string, vendor: string, vendorModelId: string) {
    super('Aggregator video job submitted — awaiting webhook completion')
    this.name = 'SegmentVideoAggregatorAsyncError'
    this.jobId = jobId
    this.vendor = vendor
    this.vendorModelId = vendorModelId
  }
}

export class SegmentVideoAggregatorNotConfiguredError extends Error {
  constructor() {
    super(
      'Multiplatform video aggregator is not configured on the server (VIDEO_AGGREGATOR_API_KEY missing)'
    )
    this.name = 'SegmentVideoAggregatorNotConfiguredError'
  }
}

export class SegmentVideoOmniTimeoutError extends Error {
  readonly code = 'OMNI_TIMEOUT_RETRY_OR_UPGRADE'
  readonly reason: OmniTimeoutFailoverBlockReason
  readonly method: VideoGenerationMethod
  readonly resolution: string
  readonly suggestedActions: readonly string[]

  constructor(args: {
    message: string
    reason: OmniTimeoutFailoverBlockReason
    method: VideoGenerationMethod
    resolution: string
    suggestedActions: readonly string[]
  }) {
    super(args.message)
    this.name = 'SegmentVideoOmniTimeoutError'
    this.reason = args.reason
    this.method = args.method
    this.resolution = args.resolution
    this.suggestedActions = args.suggestedActions
  }
}

export interface GenerateSegmentVideoResult {
  assetUrl: string
  assetType: 'video'
  lastFrameUrl: string | null
  veoVideoRef?: string
  veoVideoRefExpiry?: string
  requestedDurationSeconds?: number
  actualDurationSeconds?: number | null
  /** Detected active speech start (seconds from clip t=0) from post-gen FFmpeg VAD probe. */
  detectedSpeechStartSec?: number | null
  /** Detected active speech end (seconds from clip t=0) from post-gen FFmpeg VAD probe. */
  detectedSpeechEndSec?: number | null
  methodSelection?: MethodSelectionResult
  stemSeparation?: StemSeparationResult
  generationProvider?: 'vertex' | 'fal' | 'kling' | 'aggregator'
  fallbackModelFamily?: 'kling'
  wasPolicyFallback?: boolean
  usedBackupEngine?: boolean
  vertexPolicyAttempts?: number
  provenanceId?: string
  contentHash?: string
  videoModel?: string
  billingModelId?: string
  modelUpgraded?: boolean
  effectiveAggregatorType?: string
  upgradeLabel?: string
  aggregatorVendor?: string
  aggregatorJobId?: string
  klingJobId?: string
  wasVeoFallback?: boolean
  wasOmniTimeoutFailover?: boolean
  klingModel?: string
  asyncPending?: boolean
  resolution?: '360p' | '720p' | '1080p' | '4k' | '4K'
  qualityTier?: 'fast' | 'premium'
  /** Phase 2A: Automated 720p draft ASR + VLM continuity QA result (populated when QA runs). */
  draftQa?: DraftClipQaResult
}

export { KlingSafetyGuardBlockedError } from '@/lib/moderation/klingSafetyGuard'

export async function generateSegmentVideoCore(
  input: GenerateSegmentVideoInput
): Promise<GenerateSegmentVideoResult> {
  const {
    segmentId,
    projectId,
    sceneId,
    userId,
    prompt,
    negativePrompt,
    genType = 'I2V',
    generationMethod,
    startFrameUrl,
    endFrameUrl,
    sourceVideoUrl,
    previousSegmentVeoRef,
    previousSegmentVeoRefExpiry,
    previousSegmentAssetUrl,
    previousSegmentLastFrameUrl,
    referenceImages: rawReferenceImages,
    sceneImageUrl,
    segmentIndex = 0,
    totalSegments = 1,
    duration,
    aspectRatio,
    resolution,
    frameRate,
    thinkingLevel,
    omniMultiShot,
    preferOmni,
    qualityTier,
    guidePrompt,
    isEstablishingShot = false,
    i2vPromptMode,
    hostPodcastMode = false,
    shortsSafeZone = false,
    enableDraftQa = false,
    expectedDialogue,
    expectedStudioDescription,
    draftQaAttemptIndex = 0,
    audioContext,
    existingStemSourceAudioUrl,
    existingStemSourceHash,
    existingStemStatus,
    existingStemJobId,
    requireVeoRefForExt = false,
    apiPromptOverride,
    allowPolicyFallback = false,
    videoProvider = 'kling',
    videoModel,
    klingModel,
    klingQuality,
    cfgScale,
    sound,
    watermarkEnabled,
    elementList,
    elementBindings,
    voiceList,
    multiShot,
    shotType,
    multiPrompt,
    preset,
    allowVeoFallback,
    expressMode,
    useBeatFrameAsStart = false,
  } = input

  // Enforce Omni reference cap (max 8) and strict priority: Character -> Wardrobe -> Location -> Props
  const referenceImages = prioritizeAndCapOmniVideoReferences(rawReferenceImages)

  const labeledRefUrls =
    referenceImages?.map((r) => r.url).filter((url): url is string => Boolean(url)) || []

  const methodContext = buildMethodSelectionContext(
    {
      segmentId,
      sequenceIndex: segmentIndex,
      generatedPrompt: prompt,
      isEstablishingShot,
      references: {
        startFrameUrl,
        endFrameUrl,
        characterIds: labeledRefUrls.map((_, i) => `ref-${i}`),
      },
    },
    { imageUrl: sceneImageUrl },
    previousSegmentAssetUrl
      ? {
          activeAssetUrl: previousSegmentAssetUrl,
          takes: previousSegmentVeoRef ? [{ veoVideoRef: previousSegmentVeoRef }] : [],
        }
      : undefined,
    totalSegments,
    labeledRefUrls
  )

  const requestedMethod = promoteMethodForResolvedRefs(
    generationMethod,
    genType,
    labeledRefUrls.length
  )
  const methodSelectionResult = getMethodWithFallback(requestedMethod, methodContext)
  let method = methodSelectionResult.method

  const isKlingExtContinuation =
    videoProvider === 'kling' &&
    requestedMethod === 'EXT' &&
    !(sourceVideoUrl || previousSegmentVeoRef)

  if (
    requestedMethod === 'EXT' &&
    videoProvider !== 'kling' &&
    requireVeoRefForExt &&
    !(sourceVideoUrl || previousSegmentVeoRef)
  ) {
    throw new SegmentVideoExtRefRequiredError(
      'Veo extension requires the previous part’s video reference. Generate earlier parts in order within ~2 days, or regenerate the previous clip.'
    )
  }

  if (method === 'FTV' && (!startFrameUrl?.trim?.() || !endFrameUrl?.trim?.())) {
    const coerced: Exclude<VideoGenerationMethod, 'AUTO'> = startFrameUrl?.trim() ? 'I2V' : 'T2V'
    method = coerced
  }

  const isImageBasedMethod =
    method === 'I2V' ||
    method === 'FTV' ||
    method === 'EXT' ||
    (method === 'REF' && referenceImages && referenceImages.length > 0)

  let effectiveDuration: VeoClipDuration = DEFAULT_VEO_CLIP_DURATION
  let klingDurationSeconds = duration ?? (expressMode ? 10 : 10)

  const isStandardOmni = videoProvider === 'vertex' && preferOmni !== false

  if (videoProvider === 'kling') {
    // Kling 4.5 supports 3–45s single-pass takes (30s action sequences native).
    klingDurationSeconds = Math.min(45, Math.max(3, Math.round(duration ?? 15)))
    effectiveDuration = clampOmniDurationForMethod(Math.min(15, klingDurationSeconds), 'REF')
  } else if (method === 'EXT') {
    effectiveDuration = isStandardOmni ? 10 : DEFAULT_VEO_CLIP_DURATION
  } else if (isStandardOmni) {
    effectiveDuration = clampOmniDurationForMethod(
      duration ?? MAX_OMNI_VIDEO_CLIP_SECONDS,
      method
    )
  } else {
    // Veo 3.1 predictLongRunning (`preferOmni === false`): FTV mandates 8s stability,
    // I2V/T2V clamp to 4/6/8s max (never 10s, which would silently re-route back to Omni).
    const requiresStabilityDuration =
      method === 'FTV' ||
      (method === 'REF' && referenceImages && referenceImages.length > 0)
    if (requiresStabilityDuration) {
      effectiveDuration = DEFAULT_VEO_CLIP_DURATION
    } else if (duration) {
      effectiveDuration = clampDurationForVeoPredictLongRunning(duration)
    } else {
      effectiveDuration = method === 'I2V' ? 6 : DEFAULT_VEO_CLIP_DURATION
    }
  }

  const defaultMethodTier = getQualityForMethod(method)
  let effectiveQualityTier: 'fast' | 'premium' =
    qualityTier || (defaultMethodTier === 'premium' ? 'premium' : 'fast')
  const defaultVertexResolution =
    effectiveQualityTier === 'premium' ? '1080p' : '720p'
  let effectiveResolution =
    videoProvider === 'kling'
      ? (klingQuality === 'pro'
          ? '1080p'
          : klingQuality === '4k'
            ? '4k'
            : klingQuality === 'std'
              ? '720p'
              : resolution === '1080p' || resolution === '4k'
                ? resolution
                : '720p')
      : method === 'EXT' && !isStandardOmni
        ? '720p'
        : resolution || defaultVertexResolution

  const videoOptions: Record<string, unknown> = {
    aspectRatio: aspectRatio || '16:9',
    resolution: effectiveResolution,
    durationSeconds: effectiveDuration,
    frameRate: frameRate ?? 24,
    thinkingLevel,
    omniMultiShot: isStandardOmni ? omniMultiShot : undefined,
    preferOmni: isStandardOmni,
    negativePrompt,
    personGeneration: isImageBasedMethod ? 'allow_adult' : 'allow_all',
    quality: effectiveQualityTier,
  }

  if (isKlingExtContinuation) {
    method = 'I2V'
    const continuationFrame =
      previousSegmentLastFrameUrl?.trim() || startFrameUrl?.trim()
    if (continuationFrame) {
      videoOptions.startFrame = continuationFrame
    }
    console.log(
      '[Segment Video] Kling chain continuation: downgraded EXT -> I2V with prior last frame'
    )
  } else if ((method === 'I2V' || method === 'FTV') && startFrameUrl) {
    videoOptions.startFrame = startFrameUrl
  } else if (method === 'REF' && startFrameUrl && useBeatFrameAsStart) {
    videoOptions.startFrame = startFrameUrl
    console.log(
      `[Segment Video] Option A wideStartAnchored=true identityRefs=${referenceImages?.length ?? 0} startFrame=attached`
    )
  }

  if (method === 'EXT') {
    let veoRefToUse = sourceVideoUrl || previousSegmentVeoRef
    if (
      veoRefToUse &&
      previousSegmentVeoRefExpiry &&
      !isVeoVideoRefValid(previousSegmentVeoRefExpiry)
    ) {
      console.warn('[Segment Video] Veo extension ref expired (48h cache window)')
      if (requireVeoRefForExt) {
        throw new SegmentVideoExtRefRequiredError(
          'Veo extension reference expired (~48h). Regenerate the previous part in the chain, then retry.'
        )
      }
      veoRefToUse = undefined
    }
    if (veoRefToUse) {
      videoOptions.sourceVideo = veoRefToUse
    } else if (requireVeoRefForExt) {
      throw new SegmentVideoExtRefRequiredError(
        'Veo extension requires the previous part’s video reference. Generate earlier parts in order within ~2 days, or regenerate the previous clip.'
      )
    } else if (startFrameUrl) {
      videoOptions.startFrame = startFrameUrl
    }
  } else if (method === 'FTV' && startFrameUrl && !videoOptions.startFrame) {
    videoOptions.startFrame = startFrameUrl
  } else if (method === 'I2V' && startFrameUrl && !videoOptions.startFrame) {
    videoOptions.startFrame = startFrameUrl
  }

  if (method === 'FTV' && endFrameUrl) {
    videoOptions.lastFrame = endFrameUrl
  }

  if (input.audioReference) {
    videoOptions.audioReference = input.audioReference
  }

  let referenceFallbackPrompt: string | undefined

  const usesFrameConditioningOnly = method === 'FTV' || method === 'I2V'

  if (!usesFrameConditioningOnly && referenceImages && referenceImages.length > 0) {
    const prioritized = veoRefsToPrioritized(referenceImages)
    const bindings = bindingsFromReferenceRecords(prioritized)

    videoOptions.referenceImages = referenceImages.map((img, i) => {
      const binding = bindings[i]
      const caption = binding ? formatNextImageCaption(binding) : ''
      const rawLabel = img.name || prioritized[i]?.name || ''
      const baseLabel = isNextImageCaption(caption)
        ? caption
        : sanitizeOmniRefLabel(neutralizeReferenceConflictPrompt(rawLabel))
      const sanitizedLabel = autoSanitizePrompt(baseLabel, { logChanges: false })
      return {
        url: img.url,
        type: img.type,
        label: sanitizedLabel.wasModified ? sanitizedLabel.sanitizedPrompt : baseLabel,
        role: prioritized[i]?.role,
      }
    })
    videoOptions.requiredReferenceCount = labeledRefUrls.length
  }

  // Preserve Acoustic Voice DNA cues from character references even when
  // Frame-only conditioning (`I2V`/`FTV`) omits visual reference image slots.
  const harvestedVoiceCues: Array<{ characterName: string; cue: string }> = [
    ...(audioContext?.speakerVoiceCues ?? []),
  ]
  const seenVoiceNames = new Set(
    harvestedVoiceCues.map((entry) => entry.characterName.trim().toLowerCase())
  )
  for (const ref of rawReferenceImages ?? []) {
    const cue = ref.veoVoiceCue?.trim()
    const name = (ref.characterName || ref.name || '').trim()
    if (cue && name && !seenVoiceNames.has(name.toLowerCase())) {
      seenVoiceNames.add(name.toLowerCase())
      harvestedVoiceCues.push({ characterName: name, cue })
    }
  }
  const effectiveAudioContext =
    audioContext || harvestedVoiceCues.length > 0
      ? {
          ...(audioContext ?? {}),
          ...(harvestedVoiceCues.length > 0 ? { speakerVoiceCues: harvestedVoiceCues } : {}),
        }
      : undefined

  const built = buildSegmentEnhancedPrompt({
    prompt,
    guidePrompt,
    method,
    referenceImages: usesFrameConditioningOnly ? undefined : referenceImages,
    segmentIndex,
    hasEndFrame: Boolean(method === 'FTV' && endFrameUrl),
    hasOpeningFrame: Boolean(videoOptions.startFrame),
    i2vPromptMode,
    hostPodcastMode,
    shortsSafeZone,
    audioContext: effectiveAudioContext,
  })
  referenceFallbackPrompt = built.referenceFallbackPrompt
  let enhancedPrompt = built.enhancedPrompt

  const override = apiPromptOverride?.trim()
  let selectedVideoModel = videoModel || getDefaultAggregatorModelId()
  const selectedKlingModel = klingModel || getKlingDefaultModel()
  const resolvedKlingQuality =
    klingQuality || resolveKlingQuality(undefined, effectiveResolution as '720p' | '1080p' | '4k')

  if (videoProvider === 'kling' && !isKlingConfigured()) {
    throw new SegmentVideoKlingNotConfiguredError()
  }

  if (videoProvider === 'aggregator' && !isAggregatorEnabled()) {
    throw new SegmentVideoAggregatorNotConfiguredError()
  }

  const useAggregator =
    videoProvider === 'aggregator' && isAggregatorEnabled()

  const useKling = videoProvider === 'kling' && isKlingConfigured()

  if (override) {
    enhancedPrompt = override
  } else if (!useAggregator && !useKling) {
    const knownCharacterNames = (rawReferenceImages ?? [])
      .map((r) => {
        if (r.characterName?.trim()) return r.characterName.trim()
        if (r.type === 'character' && r.name && !isNextImageCaption(r.name)) {
          return r.name
            .replace(/^(?:identity|wardrobe|character)\s+reference(?:\s+\d+)?:\s*/i, '')
            .replace(/\s*\([^)]*outfit[^)]*\)\s*$/i, '')
            .split('—')[0]
            ?.trim()
        }
        return undefined
      })
      .filter((name): name is string => Boolean(name))
    const activeBindings =
      !usesFrameConditioningOnly && referenceImages && referenceImages.length > 0
        ? bindingsFromReferenceRecords(veoRefsToPrioritized(referenceImages))
        : undefined
    const deidentified = deidentifyPromptForProminentPersonPolicy(enhancedPrompt, {
      characterNames: knownCharacterNames,
      boundReplacements: activeBindings,
    })
    const clusterSoftened = softenVideoSafetyTriggerClusters(deidentified.prompt)
    if (deidentified.wasModified || clusterSoftened.wasModified) {
      console.log(
        '[Segment Video] Sanitized Vertex prompt names and semantic safety clusters to prevent false-positive blocks'
      )
      enhancedPrompt = clusterSoftened.prompt
    }
    if (referenceFallbackPrompt) {
      const fbDeid = deidentifyPromptForProminentPersonPolicy(
        referenceFallbackPrompt,
        { characterNames: knownCharacterNames }
      ).prompt
      referenceFallbackPrompt = softenVideoSafetyTriggerClusters(fbDeid).prompt
    }
    if (Array.isArray(videoOptions.referenceImages)) {
      videoOptions.referenceImages = (
        videoOptions.referenceImages as Array<Record<string, unknown>>
      ).map((ref, idx) => ({
        ...ref,
        label:
          typeof ref.label === 'string'
            ? deidentifyReferenceImageLabel(ref.label, idx + 1)
            : ref.label,
      }))
    }

    const preflight = await neutralizePromptForVeo({
      prompt: enhancedPrompt,
      guidePrompt,
      method,
      startFrameUrl:
        typeof videoOptions.startFrame === 'string' ? videoOptions.startFrame : undefined,
    })
    if (preflight.wasRewritten) {
      console.log(
        `[Segment Video] Pre-flight rewrite applied (risk=${preflight.riskScore.level}, triggers=${preflight.riskScore.triggers.join(',')})`
      )
    }
    enhancedPrompt = preflight.prompt
  }

  if (useKling && elementBindings?.length) {
    enhancedPrompt = injectElementTagsIntoPrompt(enhancedPrompt, elementBindings)
  }

  let generationProvider: 'vertex' | 'fal' | 'kling' | 'aggregator' = 'kling'
  let fallbackModelFamily: 'kling' | undefined
  let wasPolicyFallback = false
  let wasVeoFallback = false
  let vertexPolicyAttempts = 0
  let klingJobId: string | undefined
  let responseKlingModel: string | undefined
  let aggregatorVendor: string | undefined
  let billingModelId: string | undefined
  let executedVertexModel: string | undefined
  let wasOmniTimeoutFailover = false
  let modelUpgraded: boolean | undefined
  let effectiveAggregatorType: string | undefined
  let upgradeLabel: string | undefined

  let videoBuffer: Buffer | null = null
  let finalVeoRef: string | undefined
  let finalVeoRefExpiry: string | undefined

  if (useAggregator) {
    const aggResult = await generateVideoWithAggregator({
      prompt: enhancedPrompt,
      negativePrompt,
      method,
      videoModel: selectedVideoModel,
      durationSeconds: effectiveDuration,
      aspectRatio: (aspectRatio || '16:9') as '16:9' | '9:16',
      startFrameUrl:
        typeof videoOptions.startFrame === 'string' ? videoOptions.startFrame : undefined,
      endFrameUrl:
        typeof videoOptions.lastFrame === 'string' ? videoOptions.lastFrame : undefined,
      referenceImages,
      segmentId,
      projectId,
      sceneId,
      userId,
    })

    if (aggResult.mode === 'async') {
      throw new SegmentVideoAggregatorAsyncError(
        aggResult.jobId,
        aggResult.vendor,
        aggResult.vendorModelId
      )
    }

    videoBuffer = aggResult.videoBuffer
    generationProvider = 'aggregator'
    aggregatorVendor = aggResult.vendor
    billingModelId = aggResult.billingModelId
    modelUpgraded = aggResult.modelUpgraded
    effectiveAggregatorType = aggResult.effectiveType
    upgradeLabel = aggResult.upgradeLabel
    console.log(
      `[Segment Video] Aggregator ${aggResult.vendor} completed job ${aggResult.jobId} model=${selectedVideoModel}${modelUpgraded ? ` (upgraded to ${billingModelId})` : ''}`
    )
  } else if (useKling) {
    console.log(
      `[Segment Video] Routing to Kling (catalog=${selectedKlingModel}, api=${resolveKlingApiModelName(selectedKlingModel)})`
    )
    const aggregatorEligible = isBasicSegmentEligibleForAggregator({
      method,
      multiShot,
      elementList,
      voiceList,
      preset,
      endFrameUrl,
      sourceVideoUrl,
    })
    const veoFallbackAllowed = allowVeoFallback === true

    try {
      let genResult = await generateVideoWithKlingVeoFallback({
        prompt: enhancedPrompt,
        negativePrompt,
        method,
        videoOptions: {
          ...(videoOptions as VideoGenerationOptions),
          durationSeconds: klingDurationSeconds as VeoClipDuration,
        },
        guidePrompt,
        referenceFallbackPrompt,
        allowVeoFallback: false,
        klingModel: selectedKlingModel,
        klingQuality: resolvedKlingQuality,
        cfgScale,
        sound,
        watermarkEnabled,
        elementList,
        voiceList,
        multiShot,
        shotType,
        multiPrompt,
        preset,
        segmentId,
        projectId,
        sceneId,
        userId,
      })

      generationProvider = genResult.generationProvider
      wasVeoFallback = genResult.wasVeoFallback
      wasPolicyFallback = genResult.wasVeoFallback
      vertexPolicyAttempts = genResult.klingAttempts
      responseKlingModel = genResult.klingModel || selectedKlingModel
      klingJobId = genResult.klingJobId

      if (genResult.status === 'FAILED') {
        const directError = genResult.error || 'Kling video generation failed'
        let aggregatorError: string | undefined

        if (
          aggregatorEligible &&
          isAggregatorEnabled() &&
          isKlingAggregatorFallbackEnabled()
        ) {
          const backupModel = getKlingAggregatorFallbackModelId()
          console.log(
            `[Segment Video] Direct Kling failed; trying all-platform backup (model=${backupModel})`
          )
          try {
            const aggResult = await generateVideoWithAggregator({
              prompt: enhancedPrompt,
              negativePrompt,
              method,
              videoModel: backupModel,
              durationSeconds: effectiveDuration,
              aspectRatio: (aspectRatio || '16:9') as '16:9' | '9:16',
              startFrameUrl:
                typeof videoOptions.startFrame === 'string' ? videoOptions.startFrame : undefined,
              referenceImages,
              segmentId,
              projectId,
              sceneId,
              userId,
            })

            if (aggResult.mode === 'async') {
              throw new SegmentVideoAggregatorAsyncError(
                aggResult.jobId,
                aggResult.vendor,
                aggResult.vendorModelId
              )
            }

            videoBuffer = aggResult.videoBuffer
            generationProvider = 'aggregator'
            aggregatorVendor = aggResult.vendor
            billingModelId = aggResult.billingModelId
            modelUpgraded = aggResult.modelUpgraded
            effectiveAggregatorType = aggResult.effectiveType
            upgradeLabel = aggResult.upgradeLabel
            selectedVideoModel = backupModel
            fallbackModelFamily = 'kling'
            wasPolicyFallback = true
            wasVeoFallback = false
            console.log(
              `[Segment Video] All-platform Kling backup succeeded via ${aggResult.vendor} job ${aggResult.jobId}`
            )
          } catch (aggErr) {
            if (aggErr instanceof SegmentVideoAggregatorAsyncError) throw aggErr
            aggregatorError = aggErr instanceof Error ? aggErr.message : String(aggErr)
          }
        }

        if (!videoBuffer) {
          if (veoFallbackAllowed) {
            console.log('[Segment Video] Trying opt-in Vertex fallback after Kling failure')
            genResult = await generateVertexVideoFallbackOnly({
              prompt: enhancedPrompt,
              guidePrompt,
              videoOptions: {
                ...(videoOptions as VideoGenerationOptions),
                durationSeconds: klingDurationSeconds as VeoClipDuration,
              },
            })
            generationProvider = genResult.generationProvider
            wasVeoFallback = genResult.wasVeoFallback
            wasPolicyFallback = genResult.wasVeoFallback
            vertexPolicyAttempts = genResult.klingAttempts
            klingJobId = genResult.klingJobId

            if (genResult.status === 'FAILED') {
              const veoErr = genResult.error || 'Vertex fallback failed'
              throwIfVertexRateLimited(veoErr)
              if (!aggregatorEligible) {
                throw new Error(
                  `${formatAdvancedKlingFailureMessage(directError)} Vertex fallback: ${veoErr}`
                )
              }
              throw new Error(
                `${formatBasicKlingFailureMessage(directError, aggregatorError)} Vertex fallback: ${veoErr}`
              )
            }

            videoBuffer = genResult.videoBuffer ?? null
            finalVeoRef = genResult.veoVideoRef
            finalVeoRefExpiry = genResult.veoVideoRefExpiry
          } else {
            const err = directError
            throwIfVertexRateLimited(err)
            if (!aggregatorEligible) {
              throw new Error(formatAdvancedKlingFailureMessage(err))
            }
            throw new Error(formatBasicKlingFailureMessage(err, aggregatorError))
          }
        }
      } else if (genResult.status !== 'FAILED') {
        videoBuffer = genResult.videoBuffer ?? null
        finalVeoRef = genResult.veoVideoRef
        finalVeoRefExpiry = genResult.veoVideoRefExpiry

        if (!videoBuffer && genResult.videoUrl) {
          if (genResult.videoUrl.startsWith('data:video/')) {
            const base64Match = genResult.videoUrl.match(/^data:video\/[^;]+;base64,(.+)$/)
            if (!base64Match) throw new Error('Invalid base64 video data format')
            videoBuffer = Buffer.from(base64Match[1], 'base64')
          }
        }
      }
    } catch (e) {
      if (e instanceof KlingVideoAsyncSubmittedError) {
        throw new SegmentVideoKlingAsyncError(e.jobId, e.taskId, selectedKlingModel)
      }
      throw e
    }
  } else try {
    const plannedVertexModel = resolveVideoModel(effectiveQualityTier, {
      durationSeconds: effectiveDuration,
      sourceVideo:
        typeof videoOptions.sourceVideo === 'string' ? videoOptions.sourceVideo : undefined,
      hasReferenceImages: Boolean(
        !usesFrameConditioningOnly && referenceImages && referenceImages.length > 0
      ),
      preferOmni: isStandardOmni,
    })
    console.log(
      `[Segment Video] requestedMethod=${generationMethod || genType || 'T2V'} effectiveMethod=${method} preferOmni=${isStandardOmni} plannedModel=${plannedVertexModel} duration=${effectiveDuration}s hasStartFrame=${Boolean(videoOptions.startFrame)} hasEndFrame=${Boolean(videoOptions.lastFrame)} referenceImages=${labeledRefUrls.length} requiredReferenceCount=${String(videoOptions.requiredReferenceCount ?? 0)}`
    )
    console.log('[Segment Video] Routing to Vertex')
    let genResult = await generateVideoWithVeoKlingFallback({
      prompt: enhancedPrompt,
      negativePrompt,
      method,
      videoOptions: videoOptions as VideoGenerationOptions,
      referenceFallbackPrompt,
      allowPolicyFallback,
    })
    executedVertexModel = plannedVertexModel

    // Profitable-only GA failover: when Preview `gemini-omni-1.2-flash` (`global` Interactions API)
    // stalls at our 240s poll ceiling or fails with Google's `deadline_exceeded`, ONLY fail over
    // automatically to `veo-3.1-fast-generate-001` ($0.15/s) when the capped Omni hold covers 100%
    // of Veo Fast COGS after payment fees. Never silently absorb $0.40/s Veo Premium COGS (e.g. REF
    // shots or negative-margin 360p/short-duration holds) — instead release the hold (0 credits) and
    // surface a retry/upgrade prompt.
    if (
      genResult.status === 'FAILED' &&
      isStandardOmni &&
      isOmniTimeoutOrDeadlineError(genResult.error)
    ) {
      const hasDialogueSpeech =
        Boolean(audioContext?.dialogueBeat?.trim()) ||
        /\b(?:speaks\b[^"]*"|The only spoken line is:\s*"|Voiceover narration:\s*")/i.test(
          `${enhancedPrompt} ${guidePrompt || ''}`
        )
      const failoverPlan = planProfitableOmniTimeoutFailover({
        method,
        hasStartFrame: Boolean(videoOptions.startFrame),
        effectiveDuration,
        effectiveResolution,
        hasDialogue: hasDialogueSpeech,
      })

      if (!failoverPlan.allowed) {
        console.warn(
          `[Segment Video] Omni 1.2 Flash stalled/timed out (${(genResult.error || '').slice(0, 140)}); skipping automatic Veo failover (reason=${failoverPlan.reason}, method=${method}, duration=${effectiveDuration}s, resolution=${effectiveResolution})`
        )
        const details = buildOmniTimeoutActionableDetails({
          reason: failoverPlan.reason,
          method,
          resolution: effectiveResolution,
        })
        throw new SegmentVideoOmniTimeoutError({
          message: details.message,
          reason: failoverPlan.reason,
          method,
          resolution: effectiveResolution,
          suggestedActions: details.suggestedActions,
        })
      }

      const {
        failoverMethod,
        failoverQuality,
        failoverModel,
        failoverDuration,
        failoverResolution,
      } = failoverPlan

      console.warn(
        `[Segment Video] Omni 1.2 Flash stalled/timed out (${(genResult.error || '').slice(0, 140)}); failing over to GA ${failoverModel} (method=${failoverMethod}, duration=${failoverDuration}s, resolution=${failoverResolution}, estCogs=$${failoverPlan.estimatedFailoverCogsUsd.toFixed(2)}, minNetRev=$${failoverPlan.worstCaseNetRevenueUsd.toFixed(2)})`
      )

      const {
        requiredReferenceCount: _omitRequiredRefCount,
        sourceVideo: _omitSourceVideo,
        ...baseVeoOptions
      } = videoOptions as VideoGenerationOptions
      const veoFailoverOptions: VideoGenerationOptions = {
        ...baseVeoOptions,
        quality: failoverQuality,
        durationSeconds: failoverDuration,
        resolution: failoverResolution,
        preferOmni: false,
      }

      const failoverResult = await generateVideoWithVeoKlingFallback({
        prompt: enhancedPrompt,
        negativePrompt,
        method: failoverMethod,
        videoOptions: veoFailoverOptions,
        referenceFallbackPrompt,
        allowPolicyFallback,
      })

      if (failoverResult.status === 'COMPLETED') {
        genResult = failoverResult
        executedVertexModel = failoverModel
        effectiveDuration = failoverDuration
        effectiveResolution = failoverResolution
        effectiveQualityTier = failoverQuality
        wasOmniTimeoutFailover = true
      } else {
        console.warn(
          `[Segment Video] GA ${failoverModel} failover after Omni timeout also failed: ${(failoverResult.error || '').slice(0, 180)}`
        )
      }
    }

    // Quality-first safety net: when Veo 3.1 Premium (`veo-3.1-generate-001`) handles a kinetic
    // action F2V shot and hits a transient non-policy/non-429 backend/VRAM error, automatically
    // retry once on Veo 3.1 Fast (`veo-3.1-fast-generate-001`) so the user still gets clean F2V.
    if (
      genResult.status === 'FAILED' &&
      !isStandardOmni &&
      effectiveQualityTier === 'premium' &&
      !isVertexContentPolicyError(genResult.error || '') &&
      !isVertexRateLimitMessage(genResult.error || '')
    ) {
      console.warn(
        `[Segment Video] Veo 3.1 Premium action F2V failed with transient backend error (${(genResult.error || '').slice(0, 140)}); retrying on Veo 3.1 Fast`
      )
      effectiveQualityTier = 'fast'
      const fastVideoOptions: VideoGenerationOptions = {
        ...(videoOptions as VideoGenerationOptions),
        quality: 'fast',
        preferOmni: false,
      }
      executedVertexModel = resolveVideoModel('fast', {
        durationSeconds: effectiveDuration,
        preferOmni: false,
      })
      genResult = await generateVideoWithVeoKlingFallback({
        prompt: enhancedPrompt,
        negativePrompt,
        method,
        videoOptions: fastVideoOptions,
        referenceFallbackPrompt,
        allowPolicyFallback,
      })
    }

    generationProvider = genResult.generationProvider
    fallbackModelFamily = genResult.fallbackModelFamily
    wasPolicyFallback = genResult.wasPolicyFallback
    vertexPolicyAttempts = genResult.vertexAttempts

    if (genResult.status === 'FAILED') {
      const err = genResult.error || 'Video generation failed'
      throwIfVertexRateLimited(err)
      throw new Error(err)
    }

    videoBuffer = genResult.videoBuffer ?? null
    finalVeoRef = genResult.veoVideoRef
    finalVeoRefExpiry = genResult.veoVideoRefExpiry

    if (!videoBuffer && genResult.videoUrl) {
      if (genResult.videoUrl.startsWith('data:video/')) {
        const base64Match = genResult.videoUrl.match(/^data:video\/[^;]+;base64,(.+)$/)
        if (!base64Match) throw new Error('Invalid base64 video data format')
        videoBuffer = Buffer.from(base64Match[1], 'base64')
      } else if (genResult.videoUrl.startsWith('file:')) {
        videoBuffer = await downloadProductionVideo(
          genResult.videoUrl.replace(/^file:/, ''),
          'vertex'
        )
      }
    }
  } catch (e) {
    if (e instanceof ContentPolicyExhaustedError) {
      throw new Error(
        `Content Policy Violation: ${e.message}`
      )
    }
    throw e
  }

  if (!videoBuffer) {
    throw new Error('Video generation did not produce output')
  }

  // Non-Vertex output: mandatory Hive audit before storage.
  // Explicit Direct Kling clips allow PG-13/R cinematic stunts/combat/weapons while strictly
  // blocking deepfakes, non-consensual likeness, CSAM, self-harm, and extreme gore.
  if (generationProvider !== 'vertex') {
    await moderateKlingVideoBuffer(videoBuffer, {
      userId,
      projectId,
      sceneId,
      segmentId,
      segmentIndex,
      allowCinematicAction: generationProvider === 'kling',
    })
  }

  const provenanceStamp = await AssetProvenanceService.stampVideoAsset({
    videoBuffer,
    userId,
    projectId,
    sceneId,
    segmentId,
    generationProvider,
    wasPolicyFallback,
    vertexPolicyAttempts: vertexPolicyAttempts,
    videoModel: generationProvider === 'aggregator' ? selectedVideoModel : undefined,
    aggregatorVendor,
  })

  let actualVideoDurationSeconds: number | null = null
  let detectedSpeechStartSec: number | null = null
  let detectedSpeechEndSec: number | null = null
  const probeAndLogDuration = async (buf: Buffer) => {
    const sec = await getVideoDurationFromBuffer(buf)
    if (sec != null) actualVideoDurationSeconds = sec
    const speechWindow = await probeSpeechWindowFromBuffer(
      buf,
      actualVideoDurationSeconds ?? effectiveDuration
    )
    if (speechWindow) {
      detectedSpeechStartSec = speechWindow.detectedSpeechStartSec
      detectedSpeechEndSec = speechWindow.detectedSpeechEndSec
    }
  }

  await probeAndLogDuration(videoBuffer)
  const assetUrl =
    generationProvider === 'aggregator'
      ? await uploadVideoToGCS(
          videoBuffer,
          `segments/${segmentId}-${Date.now()}.mp4`,
          projectId
        )
      : await uploadVideoToBlob(
          videoBuffer,
          `segments/${segmentId}-${Date.now()}.mp4`,
          projectId,
          provenanceStamp.gcsMetadata
        )

  await AssetProvenanceService.attachAssetUrl(provenanceStamp.provenanceId, assetUrl)
  await AssetProvenanceService.scheduleC2paSigning({
    provenanceId: provenanceStamp.provenanceId,
    assetUrl,
    contentHash: provenanceStamp.contentHash,
  })

  let lastFrameUrl: string | null = null
  try {
    lastFrameUrl = await extractAndStoreLastFrame(assetUrl, segmentId)
  } catch {
    // non-fatal
  }

  let stemSeparation: StemSeparationResult | undefined
  const stemFeatureEnabled = process.env.STEM_SEPARATION_ENABLED === 'true'
  if (stemFeatureEnabled) {
    try {
      const sourceForStem = assetUrl
      const sourceHash = computeSourceHash(sourceForStem)
      if (
        existingStemStatus === 'complete' &&
        (existingStemSourceHash === sourceHash ||
          existingStemSourceAudioUrl === sourceForStem)
      ) {
        stemSeparation = {
          status: 'skipped',
          provider: (process.env.STEM_SEPARATION_PROVIDER || 'none').toLowerCase(),
          sourceHash,
          sourceAudioUrl: sourceForStem,
          jobId: existingStemJobId,
          error: 'Stem separation skipped: source unchanged and already complete',
        }
      } else {
        stemSeparation = await separateAudioStemsWithRetry(sourceForStem, {
          maxAttempts: 3,
          mode: (process.env.STEM_SEPARATION_MODE || 'async').toLowerCase() as 'sync' | 'async',
          context: { projectId, sceneId, segmentId, userId },
          model: process.env.DEMUCS_MODEL || 'htdemucs_ft',
        })
        stemSeparation = {
          ...stemSeparation,
          sourceHash: stemSeparation.sourceHash || sourceHash,
          sourceAudioUrl: stemSeparation.sourceAudioUrl || sourceForStem,
        }
      }
    } catch (stemError: unknown) {
      stemSeparation = {
        status: 'failed',
        provider: (process.env.STEM_SEPARATION_PROVIDER || 'none').toLowerCase(),
        error:
          stemError instanceof Error
            ? stemError.message
            : 'Stem separation failed unexpectedly',
      }
    }
  } else {
    stemSeparation = { status: 'skipped', provider: 'none' }
  }

  // Phase 2A: Automated 720p Draft ASR + VLM Continuity QA Gate (opt-in or hostPodcastMode)
  let draftQa: DraftClipQaResult | undefined
  const shouldRunDraftQa =
    (enableDraftQa || hostPodcastMode) &&
    (effectiveResolution === '720p' || effectiveResolution === '360p')
  if (shouldRunDraftQa) {
    const targetDialogue =
      expectedDialogue?.trim() ||
      extractExpectedDialogueFromPrompt(prompt) ||
      extractExpectedDialogueFromPrompt(guidePrompt || '')
    if (targetDialogue) {
      const spokenDur =
        typeof detectedSpeechStartSec === 'number' &&
        typeof detectedSpeechEndSec === 'number' &&
        detectedSpeechEndSec > detectedSpeechStartSec
          ? detectedSpeechEndSec - detectedSpeechStartSec
          : null
      draftQa = await inspectDraftClipWithGemini({
        videoUrl: assetUrl,
        targetDialogue,
        expectedStudioDescription,
        spokenDurationSeconds: spokenDur,
        clipDurationSeconds: actualVideoDurationSeconds ?? effectiveDuration,
        resolution: effectiveResolution as '360p' | '720p' | '1080p' | '4k' | '4K',
        attemptIndex: draftQaAttemptIndex,
      })
    }
  }

  return {
    assetUrl,
    assetType: 'video',
    lastFrameUrl,
    veoVideoRef: finalVeoRef,
    veoVideoRefExpiry: finalVeoRefExpiry,
    generationProvider,
    fallbackModelFamily,
    wasPolicyFallback,
    usedBackupEngine: wasPolicyFallback,
    vertexPolicyAttempts,
    provenanceId: provenanceStamp.provenanceId,
    contentHash: provenanceStamp.contentHash,
    requestedDurationSeconds:
      videoProvider === 'kling' ? klingDurationSeconds : effectiveDuration,
    actualDurationSeconds: actualVideoDurationSeconds,
    detectedSpeechStartSec,
    detectedSpeechEndSec,
    methodSelection: methodSelectionResult,
    stemSeparation,
    videoModel:
      generationProvider === 'aggregator'
        ? selectedVideoModel
        : generationProvider === 'kling'
          ? responseKlingModel
          : executedVertexModel,
    billingModelId: billingModelId ?? executedVertexModel,
    modelUpgraded,
    effectiveAggregatorType,
    upgradeLabel,
    aggregatorVendor,
    klingJobId,
    wasVeoFallback,
    wasOmniTimeoutFailover,
    klingModel: responseKlingModel,
    resolution: effectiveResolution as '360p' | '720p' | '1080p' | '4k' | '4K',
    qualityTier: effectiveQualityTier,
    ...(draftQa ? { draftQa } : {}),
  }
}

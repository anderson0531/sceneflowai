/**
 * Universal Blueprint Room Cost & Scope Estimator
 *
 * Because Blueprint story beats map 1:1 to Production Stage Chapters via
 * `planSceneDecomposition` (`AVG_BEAT_SECONDS = 15`, `TARGET_BEATS_PER_SCENE = 10`,
 * aligned with Gemini Omni 1.2 Flash 15s shots / 240 shots per 60 min),
 * we can deterministically forecast Production credits & USD right inside the
 * Blueprint Room—powering both:
 * 1. Cinematic Creators scoping chapters, Draft Fast & Upscale workflows, or Animatic-first builds to a target budget
 * 2. Video Service Providers pricing client quotes, hybrid archival/AI mixes, and net profit margins
 */

import {
  AVG_BEAT_SECONDS,
  extractBlueprintBeats,
  parseBlueprintBeatMinutes,
  planSceneDecomposition,
  type BlueprintBeatInput,
} from '@/lib/script/sceneDecomposition'
import { resolveBaselineRuntimeMinutes } from '@/lib/treatment/duration'
import {
  ANIMATIC_CREDITS,
  AUDIO_CREDITS,
  BLUEPRINT_CREDITS,
  byokMediaCredits,
  creditsToUsd,
  IMAGE_CREDITS,
  RENDER_CREDITS,
  TEXT_CREDITS,
  VIDEO_CREDITS,
} from './creditCosts'
import {
  GEMINI_NANO_BANANA_STILL_MODEL_ID,
  GEMINI_PRO_STILL_MODEL_ID,
  GEMINI_STILL_MODEL_ID,
  quoteAudienceResonanceCredits,
  quoteCloudRunRenderCredits,
  quoteGenerationCredits,
  quoteOperationFromRateCard,
  quoteScriptGenerationCredits,
  quoteVideoUpscaleCredits,
  type RateCardMap,
  type VideoResolution,
} from './quoteGenerationCredits'
import { quoteUnifiedFrameUnit } from './unifiedBudgetEngine'
import {
  estimateVideoClipCredits,
  resolveClipDurationForBudgetEngine,
  SCENEFLOW_ENGINE_ID,
  VERTEX_OMNI_ENGINE_ID,
  type BudgetVideoEngineId,
  type OmniQualityTierId,
} from './videoEnginePricing'
import {
  calculateClientQuoteMargin,
  type ClientQuoteMarginAnalysis,
} from './projectCalculator'
import { readProjectBudgetScope } from './productionBudgetManager'
import { resolveProductionStrategyFromMetadata } from '@/lib/production/productionStrategy'

export type BlueprintProductionMode = 'animatic_only' | 'hybrid' | 'full_ai_video'
export type BlueprintUpscaleTarget = 'none' | '1080p' | '4k'

/** Canonical Production Stage primary engine: Gemini Omni 1.2 Flash (Google Vertex). */
export const DEFAULT_BLUEPRINT_ENGINE: BudgetVideoEngineId = VERTEX_OMNI_ENGINE_ID
/** Canonical Production Stage default working tier: 720p Draft (matches videoGenerationPolicy & ProductionBudgetManager). */
export const DEFAULT_BLUEPRINT_QUALITY_TIER: OmniQualityTierId = 'standard'

const VALID_BUDGET_ENGINES = new Set<string>([
  VERTEX_OMNI_ENGINE_ID,
  SCENEFLOW_ENGINE_ID,
  'natural-dialogue',
  'premium-cinematic',
  'fast-economical',
  'lowest-cost',
  'veo',
  'aggregator',
])

const VALID_QUALITY_TIERS = new Set<string>([
  'preview',
  'standard',
  'cinematic',
  'ultra-4k',
])

export interface BlueprintEstimatorOptions {
  productionMode: BlueprintProductionMode
  engine: BudgetVideoEngineId
  qualityTier: OmniQualityTierId
  /** Optional Draft Fast -> Upscale target for approved Vertex Omni shots (1x, not multiplied by retakes) */
  upscaleTo?: BlueprintUpscaleTarget
  /** Share of shots rendered as AI video (0..1) when productionMode === 'hybrid' */
  hybridVideoShare: number
  /** Share of runtime filmed live by the creator (camera/screen/desktop studio, 0..0.95). Live A-roll uses 0 AI visual credits. */
  liveStudioShare?: number
  /** Retake factor applied to generated frames & clips (1.0 = zero retakes, 1.2 = 20% buffer) */
  retakeMultiplier: number
  /** Include 16:9 storyboard illustrations per Blueprint beat (for rich client share links) */
  includeBeatStoryboardStills: boolean
  /** Include multi-section / per-beat TTS audio narration on shared Blueprint */
  includeShareAudio: boolean
  /** Producer / Creator uses BYOK credentials (20% platform fee on media) */
  byokExcludeMedia: boolean
  /** Optional Creator target credit budget for live variance tracking */
  targetBudgetCredits?: number
  /** Include 1 Lyria background music cue per chapter (default true) */
  includeMusic?: boolean
  /** Include opt-in per-scene SFX extraction (default false — Omni/Kling include native audio/SFX) */
  includeSfx?: boolean
  /** Optional SFX clips per scene when includeSfx is enabled (default 1) */
  sfxPerScene?: number
  /** Optional TTS provider ('gemini' | 'elevenlabs', default 'gemini') */
  ttsProvider?: 'gemini' | 'elevenlabs'
  /** Optional average continuity reference images per clip (auto-derived as 2 when refs exist) */
  avgReferenceImages?: number
  /** Optional live published Admin Rate Card map */
  rateCard?: RateCardMap
  /** Optional subscriber billing tier (`express`, `starter`, `pro`, `studio`) for wholesale compute pricing */
  tierName?: string | null
  /** Optional explicit shot pacing in seconds (e.g. 6s Standard Doc / 10s Memoir / 15s Full-Motion Omni) */
  secondsPerShot?: number
}

export interface BlueprintChapterCostBreakdown {
  chapterNumber: number
  title: string
  minutes: number
  deliveryFormat: 'archival_photo' | 'ai_reenactment'
  hasStoryboardStill: boolean
  targetScenes: number
  targetShots: number
  aiVideoShots: number
  archivalShots: number
  liveStudioShots?: number
  keyframeCredits: number
  videoCredits: number
  audioAndScriptCredits: number
  totalChapterCredits: number
  totalChapterUsd: number
}

export interface BlueprintCostEstimateResult {
  options: BlueprintEstimatorOptions
  chapters: BlueprintChapterCostBreakdown[]
  summary: {
    chapterCount: number
    totalMinutes: number
    totalScenes: number
    totalShots: number
    shotDurationSeconds: number
    clipDurationSeconds: number
    aiVideoShots: number
    archivalShots: number
    liveStudioShots: number
    completedFrames: number
    completedVideos: number
    derivedHybridShareFromBeats: number
    ungeneratedReferences: {
      cast: number
      locations: number
      props: number
      total: number
    }
    frameUnitCredits: number
    clipLabel: string
    clipCreditsEach: number
    upscaleLabel: string | null
    upscaleCreditsEach: number
    upscaleCredits: number
  }
  categories: {
    sunkBlueprintCredits: number
    intelligenceAndScriptCredits: number
    continuityReferenceCredits: number
    keyframeStillCredits: number
    videoGenerationCredits: number
    audioAndRenderCredits: number
  }
  /** Clean from-scratch production cost for the selected delivery method (ignores sunk spend & partial completion). */
  plannedProductionCredits: number
  plannedProductionUsd: number
  /** Remaining credits required to finish the selected delivery method (excludes historical sunk spend). */
  remainingEstimatedCredits: number
  remainingEstimatedUsd: number
  /** Cumulative project lifecycle forecast (`sunkBlueprintCredits + remainingEstimatedCredits`). */
  lifecycleTotalCredits: number
  lifecycleTotalUsd: number
  /** Primary Blueprint production estimate (`remainingEstimatedCredits`, never inflated by historical spend). */
  totalEstimatedCredits: number
  totalEstimatedUsd: number
  budgetVariance: {
    targetCredits: number
    deltaCredits: number
    withinBudget: boolean
    utilizationPercent: number
  } | null
  creditsBudgetParams: {
    estimatorVersion: 2
    engine: BudgetVideoEngineId
    qualityTier?: OmniQualityTierId
    upscaleTo?: BlueprintUpscaleTarget
    segmentDuration: number
    byokExcludeMedia?: boolean
    productionMode: BlueprintProductionMode
    hybridVideoShare: number
    liveStudioShare?: number
    retakeMultiplier: number
    includeSfx?: boolean
    includeMusic?: boolean
    includeBeatStoryboardStills?: boolean
    includeShareAudio?: boolean
  }
}

/**
 * Safely normalizes persisted `metadata.creditsBudgetParams` (from either
 * BlueprintCostEstimatorPanel or ProductionBudgetManager v2/v3) and optional
 * `clientOrder` metadata into `BlueprintEstimatorOptions` overrides so every
 * surface (header pill, Start Production dialog, Cost Estimator drawer, Client
 * Order banner) displays identical numbers.
 */
export function parseBlueprintEstimatorOptionsFromSavedParams(
  savedParamsRaw: unknown,
  clientOrderRaw?: unknown
): Partial<BlueprintEstimatorOptions> {
  const saved =
    savedParamsRaw && typeof savedParamsRaw === 'object'
      ? (savedParamsRaw as Record<string, unknown>)
      : {}
  const clientOrder =
    clientOrderRaw && typeof clientOrderRaw === 'object'
      ? (clientOrderRaw as Record<string, unknown>)
      : null

  const out: Partial<BlueprintEstimatorOptions> = {}
  const isProductionV2V3 =
    (saved.version === 2 || saved.version === 3) &&
    saved.productionMode === undefined

  const rawMode = saved.productionMode
  if (
    rawMode === 'animatic_only' ||
    rawMode === 'hybrid' ||
    rawMode === 'full_ai_video'
  ) {
    out.productionMode = rawMode
  } else if (
    saved.videoQuality === 'none' ||
    saved.method === 'animatic_first'
  ) {
    out.productionMode = 'animatic_only'
  } else if (clientOrder?.tourDeliveryMode === 'stills_audio') {
    out.productionMode = 'animatic_only'
  }

  const hasExplicitV2Estimator = Number(saved.estimatorVersion || 0) >= 2

  if (isProductionV2V3) {
    // ProductionBudgetManager v2/v3 always prices video using Vertex Omni 1.2 Flash
    // even though buildProductionBudgetParams stores legacy `engine: 'sceneflow'`.
    out.engine = VERTEX_OMNI_ENGINE_ID
    if (saved.videoQuality === 'final') {
      out.qualityTier = 'cinematic'
    } else if (saved.videoQuality === 'draft') {
      out.qualityTier = 'standard'
    }
  } else {
    if (typeof saved.engine === 'string' && VALID_BUDGET_ENGINES.has(saved.engine)) {
      // Legacy pre-Omni Blueprint budgets saved `engine: 'sceneflow'` (Kling) before
      // Omni 1.2 Flash became the primary engine. Auto-migrate unversioned 'sceneflow'
      // params to vertex_omni while honoring explicit Kling selections saved with estimatorVersion >= 2.
      out.engine =
        saved.engine === SCENEFLOW_ENGINE_ID && !hasExplicitV2Estimator
          ? VERTEX_OMNI_ENGINE_ID
          : (saved.engine as BudgetVideoEngineId)
    }
    if (
      typeof saved.qualityTier === 'string' &&
      VALID_QUALITY_TIERS.has(saved.qualityTier)
    ) {
      out.qualityTier = saved.qualityTier as OmniQualityTierId
    }
  }

  if (
    saved.upscaleTo === 'none' ||
    saved.upscaleTo === '1080p' ||
    saved.upscaleTo === '4k'
  ) {
    out.upscaleTo = saved.upscaleTo
  }

  if (
    typeof saved.hybridVideoShare === 'number' &&
    Number.isFinite(saved.hybridVideoShare)
  ) {
    out.hybridVideoShare = Math.min(1, Math.max(0, saved.hybridVideoShare))
  }

  if (
    typeof saved.liveStudioShare === 'number' &&
    Number.isFinite(saved.liveStudioShare)
  ) {
    out.liveStudioShare = Math.min(0.95, Math.max(0, saved.liveStudioShare))
  }

  if (
    typeof saved.retakeMultiplier === 'number' &&
    Number.isFinite(saved.retakeMultiplier) &&
    saved.retakeMultiplier >= 1
  ) {
    out.retakeMultiplier = Math.min(3, Math.max(1, saved.retakeMultiplier))
  } else if (
    isProductionV2V3 &&
    typeof saved.videoIterations === 'number' &&
    Number.isFinite(saved.videoIterations) &&
    saved.videoIterations >= 1
  ) {
    out.retakeMultiplier = Math.min(
      3,
      Math.max(1, Number(saved.videoIterations.toFixed(2)))
    )
  }

  if (typeof saved.byokExcludeMedia === 'boolean') {
    out.byokExcludeMedia = saved.byokExcludeMedia
  }
  if (typeof saved.includeSfx === 'boolean') {
    out.includeSfx = saved.includeSfx
  }
  if (typeof saved.includeMusic === 'boolean') {
    out.includeMusic = saved.includeMusic
  }
  if (typeof saved.includeBeatStoryboardStills === 'boolean') {
    out.includeBeatStoryboardStills = saved.includeBeatStoryboardStills
  }
  if (typeof saved.includeShareAudio === 'boolean') {
    out.includeShareAudio = saved.includeShareAudio
  }

  return out
}

interface NormalizedBlueprintBeatRecord extends Record<string, unknown> {
  minutes: number
}

/**
 * Resolves beats with accurate positive durations in minutes:
 * - Accepts numeric strings ("0.5", "1.5") and `durationSeconds`/`duration_seconds`.
 * - When some or all beats omit `minutes`, distributes the treatment's baseline
 *   runtime (`estimatedDurationMinutes`, `total_duration_seconds`, or `format_length`)
 *   instead of blindly inflating every beat to 2 minutes.
 * - When a treatment has a known runtime but no beats yet, synthesizes a 1-chapter
 *   baseline beat so Scope & Cost are never erroneously zeroed.
 */
function resolveNormalizedBlueprintBeats(
  treatment: Record<string, unknown> | null | undefined
): NormalizedBlueprintBeatRecord[] {
  if (!treatment || typeof treatment !== 'object') return []

  const rawBeats = extractBlueprintBeats(treatment) as Array<
    Record<string, unknown>
  >
  const baselineFromTreatmentFields = resolveBaselineRuntimeMinutes({
    ...treatment,
    beats: [],
  })

  if (rawBeats.length === 0) {
    if (baselineFromTreatmentFields != null && baselineFromTreatmentFields > 0) {
      return [
        {
          title:
            (typeof treatment.title === 'string' && treatment.title.trim()) ||
            'Main Production',
          minutes: baselineFromTreatmentFields,
        },
      ]
    }
    return []
  }

  const parsedDurations = rawBeats.map((beat) =>
    parseBlueprintBeatMinutes(beat as BlueprintBeatInput)
  )
  const missingCount = parsedDurations.filter((m) => m == null).length
  const knownSum = parsedDurations.reduce<number>(
    (sum, m) => sum + (m ?? 0),
    0
  )

  let fallbackPerMissingBeat = 2
  if (
    missingCount > 0 &&
    baselineFromTreatmentFields != null &&
    baselineFromTreatmentFields > 0
  ) {
    const remaining =
      knownSum > 0
        ? Math.max(0.25 * missingCount, baselineFromTreatmentFields - knownSum)
        : baselineFromTreatmentFields
    fallbackPerMissingBeat = Math.max(
      0.25,
      Number((remaining / missingCount).toFixed(2))
    )
  }

  let resolvedDurations = parsedDurations.map(
    (m) => m ?? fallbackPerMissingBeat
  )

  // Guardrail: if beat durations were accidentally stored in seconds (e.g. sum ~= 60x treatment runtime),
  // convert back to minutes so scope & cost are not inflated 60x.
  const resolvedSum = resolvedDurations.reduce((sum, m) => sum + m, 0)
  if (
    baselineFromTreatmentFields != null &&
    baselineFromTreatmentFields > 0 &&
    resolvedSum > 180 &&
    Math.abs(resolvedSum / baselineFromTreatmentFields - 60) <= 15
  ) {
    resolvedDurations = resolvedDurations.map((m) =>
      Math.max(0.25, Number((m / 60).toFixed(2)))
    )
  }

  return rawBeats.map((beat, idx) => ({
    ...beat,
    minutes: resolvedDurations[idx] ?? fallbackPerMissingBeat,
  }))
}

export function deriveHybridVideoShareFromBeats(
  treatment: Record<string, unknown> | null | undefined
): { hasArchivalBeats: boolean; share: number } {
  if (!treatment) return { hasArchivalBeats: false, share: 1 }
  const normalizedBeats = resolveNormalizedBlueprintBeats(treatment)
  if (normalizedBeats.length === 0) return { hasArchivalBeats: false, share: 1 }

  let totalMins = 0
  let aiMins = 0
  let archivalCount = 0

  for (const beat of normalizedBeats) {
    const mins = beat.minutes
    totalMins += mins
    if (beat.deliveryFormat === 'archival_photo') {
      archivalCount++
    } else {
      aiMins += mins
    }
  }

  if (archivalCount === 0) {
    return { hasArchivalBeats: false, share: 1 }
  }

  const ratio = totalMins > 0 ? aiMins / totalMins : 0.35
  return {
    hasArchivalBeats: true,
    share: Math.min(1, Math.max(0, Number(ratio.toFixed(2)))),
  }
}

function countUngeneratedContinuityReferences(
  treatment: Record<string, unknown> | null | undefined,
  visionPhase?: Record<string, unknown> | null
): { cast: number; locations: number; props: number; total: number } {
  if (!treatment) return { cast: 0, locations: 0, props: 0, total: 0 }

  const visionChars = Array.isArray(visionPhase?.characters)
    ? (visionPhase!.characters as Array<Record<string, unknown>>)
    : []
  const refs = (visionPhase?.references || {}) as Record<string, unknown>
  const visionLocs = [
    ...(Array.isArray(refs.locationReferences)
      ? (refs.locationReferences as Array<Record<string, unknown>>)
      : []),
    ...(Array.isArray(refs.sceneReferences)
      ? (refs.sceneReferences as Array<Record<string, unknown>>)
      : []),
  ]
  const visionProps = Array.isArray(refs.objectReferences)
    ? (refs.objectReferences as Array<Record<string, unknown>>)
    : []

  const hasPortraitByName = (
    list: Array<Record<string, unknown>>,
    name: unknown
  ): boolean => {
    const clean = String(name || '').trim().toLowerCase()
    if (!clean) return false
    return list.some(
      (item) =>
        String(item?.name || '').trim().toLowerCase() === clean &&
        Boolean(item?.referenceImage || item?.imageUrl)
    )
  }

  const castArr = Array.isArray(treatment.character_descriptions)
    ? (treatment.character_descriptions as Array<Record<string, unknown>>)
    : []
  const locArr = Array.isArray(treatment.scene_descriptions)
    ? (treatment.scene_descriptions as Array<Record<string, unknown>>)
    : []
  const propArr = Array.isArray(treatment.prop_descriptions)
    ? (treatment.prop_descriptions as Array<Record<string, unknown>>)
    : []

  const ungenCast = castArr.filter(
    (c) => !c?.referenceImage && !hasPortraitByName(visionChars, c?.name)
  ).length
  const ungenLocs = locArr.filter(
    (l) => !l?.referenceImage && !hasPortraitByName(visionLocs, l?.name)
  ).length
  const ungenProps = propArr.filter(
    (p) => !p?.referenceImage && !hasPortraitByName(visionProps, p?.name)
  ).length

  return {
    cast: ungenCast,
    locations: ungenLocs,
    props: ungenProps,
    total: ungenCast + ungenLocs + ungenProps,
  }
}

function resolveOmniResolutionForTier(tier: OmniQualityTierId): VideoResolution {
  if (tier === 'preview') return '360p'
  if (tier === 'standard') return '720p'
  if (tier === 'ultra-4k') return '4k'
  return '1080p'
}

/**
 * Quote standalone Gemini Omni 1.2 Flash upscale cost for 1 approved shot.
 * Supports 360p->1080p, 720p->1080p, 720p->4k, 1080p->4k, and 360p->4k (360p->720p + 720p->4k).
 */
function quoteOmniDraftUpscale(args: {
  fromResolution: VideoResolution
  upscaleTo: BlueprintUpscaleTarget
  durationSeconds: number
  rateCard?: RateCardMap
  byokExcludeMedia: boolean
}): { creditsEach: number; label: string | null } {
  const { fromResolution, upscaleTo, durationSeconds, rateCard, byokExcludeMedia } = args
  if (upscaleTo === 'none') return { creditsEach: 0, label: null }
  if (fromResolution === '4k') return { creditsEach: 0, label: null }
  if (upscaleTo === '1080p' && fromResolution === '1080p') {
    return { creditsEach: 0, label: null }
  }

  let rawCredits = 0
  if (fromResolution === '360p' && upscaleTo === '4k') {
    const step1 = quoteVideoUpscaleCredits({
      fromResolution: '360p',
      toResolution: '720p',
      durationSeconds,
      rateCard,
    })
    const step2 = quoteVideoUpscaleCredits({
      fromResolution: '720p',
      toResolution: '4k',
      durationSeconds,
      rateCard,
    })
    rawCredits = (step1?.credits ?? 0) + (step2?.credits ?? 0)
  } else {
    const direct = quoteVideoUpscaleCredits({
      fromResolution,
      toResolution: upscaleTo,
      durationSeconds,
      rateCard,
    })
    rawCredits = direct?.credits ?? 0
  }

  if (rawCredits <= 0) return { creditsEach: 0, label: null }
  const creditsEach = byokExcludeMedia ? byokMediaCredits(rawCredits) : rawCredits
  const targetLabel = upscaleTo === '4k' ? '4K' : '1080p'
  return {
    creditsEach,
    label: `Upscale ${fromResolution} → ${targetLabel}`,
  }
}

export function estimateBlueprintProjectCost(input: {
  treatment: Record<string, unknown> | null | undefined
  visionPhase?: Record<string, unknown> | null
  /** Optional full project metadata (used to detect legacy top-level `sceneProductionState` completed videos). */
  projectMetadata?: Record<string, unknown> | null
  sunkCreditsUsed?: number
  options?: Partial<BlueprintEstimatorOptions>
  rateCard?: RateCardMap
}): BlueprintCostEstimateResult {
  const treatment = input.treatment || {}
  const rateCard = input.rateCard ?? input.options?.rateCard
  const normalizedBeats = resolveNormalizedBlueprintBeats(treatment)
  const decomposition = planSceneDecomposition(normalizedBeats)
  const derivedHybrid = deriveHybridVideoShareFromBeats(treatment)

  const defaultMode: BlueprintProductionMode = derivedHybrid.hasArchivalBeats
    ? 'hybrid'
    : 'full_ai_video'

  const productionMode = input.options?.productionMode ?? defaultMode
  const engine: BudgetVideoEngineId =
    input.options?.engine && VALID_BUDGET_ENGINES.has(input.options.engine)
      ? input.options.engine
      : DEFAULT_BLUEPRINT_ENGINE
  const defaultTierForEngine: OmniQualityTierId =
    engine === VERTEX_OMNI_ENGINE_ID ? DEFAULT_BLUEPRINT_QUALITY_TIER : 'cinematic'
  const requestedTier = input.options?.qualityTier ?? defaultTierForEngine
  const qualityTier: OmniQualityTierId =
    engine === SCENEFLOW_ENGINE_ID && requestedTier === 'preview'
      ? 'standard'
      : requestedTier

  const upscaleTo: BlueprintUpscaleTarget =
    engine === VERTEX_OMNI_ENGINE_ID &&
    productionMode !== 'animatic_only' &&
    (input.options?.upscaleTo === '1080p' || input.options?.upscaleTo === '4k')
      ? input.options.upscaleTo
      : 'none'

  const hybridVideoShare =
    productionMode === 'animatic_only'
      ? 0
      : productionMode === 'full_ai_video'
        ? 1
        : Math.min(
            1,
            Math.max(
              0,
              input.options?.hybridVideoShare ?? derivedHybrid.share
            )
          )
  const metadataStrategy = resolveProductionStrategyFromMetadata(input.projectMetadata)
  const rawLiveShare =
    input.options?.liveStudioShare !== undefined
      ? input.options.liveStudioShare
      : metadataStrategy && metadataStrategy.livePct > 0
        ? metadataStrategy.livePct / 100
        : 0
  const liveStudioShare = Math.min(0.95, Math.max(0, Number(rawLiveShare) || 0))

  const retakeMultiplier = Math.min(
    3,
    Math.max(1, Number(input.options?.retakeMultiplier ?? 1.2))
  )
  const includeBeatStoryboardStills = Boolean(
    input.options?.includeBeatStoryboardStills ?? true
  )
  const includeShareAudio = Boolean(input.options?.includeShareAudio ?? true)
  const includeMusic = input.options?.includeMusic !== false
  // Default false: Omni 1.2 Flash & Kling clips include native audio/SFX (matches ExpressGenerateAllConfirmDialog).
  const includeSfx = Boolean(input.options?.includeSfx ?? false)
  const sfxPerScene = Math.max(0, Number(input.options?.sfxPerScene ?? 1) || 0)
  const ttsProvider = input.options?.ttsProvider ?? 'gemini'
  const byokExcludeMedia = Boolean(input.options?.byokExcludeMedia ?? false)

  const totalMinutes =
    decomposition.entries.reduce((sum, e) => sum + e.minutes, 0) ||
    resolveBaselineRuntimeMinutes(treatment) ||
    Math.max(
      1,
      Number(treatment.estimatedDurationMinutes || treatment.durationMinutes || 3)
    )

  const hasContinuityRefs =
    (Array.isArray(treatment.character_descriptions) &&
      treatment.character_descriptions.length > 0) ||
    (Array.isArray(treatment.scene_descriptions) &&
      treatment.scene_descriptions.length > 0) ||
    (Array.isArray(input.visionPhase?.characters) &&
      (input.visionPhase!.characters as unknown[]).length > 0)
  const referenceImageCount =
    input.options?.avgReferenceImages !== undefined
      ? Math.max(0, Math.round(input.options.avgReferenceImages))
      : hasContinuityRefs
        ? 2
        : 0

  const clipDurationSeconds = resolveClipDurationForBudgetEngine(
    AVG_BEAT_SECONDS,
    engine
  )
  const clipEstimate = estimateVideoClipCredits(
    {
      engine,
      qualityTier,
      segmentDuration: AVG_BEAT_SECONDS,
      totalMinutes,
      veoQuality: qualityTier === 'ultra-4k' ? 'max' : 'fast',
      referenceImageCount,
    },
    {
      rateCard,
      referenceImageCount,
    }
  )
  const effectiveClipCredits = byokExcludeMedia
    ? byokMediaCredits(clipEstimate.creditsEach)
    : clipEstimate.creditsEach

  const omniResolution = resolveOmniResolutionForTier(qualityTier)
  const upscaleQuote =
    engine === VERTEX_OMNI_ENGINE_ID && productionMode !== 'animatic_only'
      ? quoteOmniDraftUpscale({
          fromResolution: omniResolution,
          upscaleTo,
          durationSeconds: clipDurationSeconds,
          rateCard,
          byokExcludeMedia,
        })
      : { creditsEach: 0, label: null }

  const tierName = input.options?.tierName ?? null
  const customFlashPublished =
    rateCard?.gemini_still?.source === 'published' &&
    rateCard?.gemini_nano_banana_still_1k?.source !== 'published'
  const rawFrameUnitCredits = customFlashPublished
    ? quoteGenerationCredits({
        kind: 'still',
        model: GEMINI_STILL_MODEL_ID,
        rateCard,
        tierName,
      }).credits
    : quoteUnifiedFrameUnit({
        quality: productionMode === 'animatic_only' ? 'final' : 'draft',
        referenceImageCount,
        rateCard,
        tierName,
      }).credits
  const frameUnitCredits = byokExcludeMedia
    ? byokMediaCredits(rawFrameUnitCredits)
    : rawFrameUnitCredits

  // Role-specific continuity reference costing (Nano Banana 3 2K cast/location, 1K prop)
  const rawCastRefCredits = quoteGenerationCredits({
    kind: 'reference',
    model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
    resolution: '2k',
    imageCount: 2,
    rateCard,
    tierName,
  }).credits
  const rawLocationRefCredits = quoteGenerationCredits({
    kind: 'reference',
    model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
    resolution: '2k',
    imageCount: 1,
    rateCard,
    tierName,
  }).credits
  const rawPropRefCredits = customFlashPublished
    ? quoteGenerationCredits({
        kind: 'reference',
        model: GEMINI_STILL_MODEL_ID,
        rateCard,
        tierName,
      }).credits
    : quoteGenerationCredits({
        kind: 'reference',
        model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
        resolution: '1k',
        imageCount: 1,
        rateCard,
        tierName,
      }).credits

  const castRefUnitCredits = byokExcludeMedia
    ? byokMediaCredits(rawCastRefCredits)
    : rawCastRefCredits
  const locationRefUnitCredits = byokExcludeMedia
    ? byokMediaCredits(rawLocationRefCredits)
    : rawLocationRefCredits
  const propRefUnitCredits = byokExcludeMedia
    ? byokMediaCredits(rawPropRefCredits)
    : rawPropRefCredits

  const sunkBlueprintCredits = Math.max(
    0,
    Math.round(Number(input.sunkCreditsUsed) || 0)
  )

  // Read any already-completed Production frames/videos from visionPhase and legacy sceneProductionState
  // so we never double-count completed assets.
  const scopeMetadata: Record<string, unknown> | null =
    input.visionPhase || input.projectMetadata
      ? {
          ...(input.projectMetadata || {}),
          ...(input.visionPhase ? { visionPhase: input.visionPhase } : {}),
        }
      : null
  const actualScope = scopeMetadata
    ? readProjectBudgetScope({ metadata: scopeMetadata })
    : null
  const hasExistingScript = Boolean(actualScope && actualScope.scenes > 0)
  let remainingCompletedFramesToCredit = actualScope?.framesDone ?? 0
  let remainingCompletedVideosToCredit = actualScope?.videosDone ?? 0

  const ungeneratedReferences = countUngeneratedContinuityReferences(
    treatment,
    input.visionPhase
  )
  const continuityReferenceCredits = Math.round(
    (ungeneratedReferences.cast * castRefUnitCredits +
      ungeneratedReferences.locations * locationRefUnitCredits +
      ungeneratedReferences.props * propRefUnitCredits) *
      Math.min(1.25, retakeMultiplier)
  )

  // Live rate-card audio unit quotes
  const ttsUnitCredits = quoteOperationFromRateCard({
    operation: ttsProvider === 'elevenlabs' ? 'elevenlabs_tts' : 'gemini_tts',
    units: 1,
    rateCard,
    tierName,
    floorCredits:
      ttsProvider === 'elevenlabs'
        ? AUDIO_CREDITS.ELEVENLABS_PER_1K_CHARS
        : AUDIO_CREDITS.GEMINI_TTS_PER_1K_CHARS,
  }).credits
  const musicUnitCredits = includeMusic
    ? quoteOperationFromRateCard({
        operation: 'lyria_music',
        units: 1,
        rateCard,
        tierName,
        floorCredits: AUDIO_CREDITS.MUSIC_TRACK,
      }).credits
    : 0
  // In animatic_only mode, opt-in SFX uses audio SFX (ElevenLabs SFX), never Veo Lite video extraction.
  const sfxOperation =
    productionMode === 'animatic_only' ? 'elevenlabs_sfx' : 'veo_lite_sfx'
  const sfxFloor =
    productionMode === 'animatic_only'
      ? AUDIO_CREDITS.SOUND_EFFECT
      : VIDEO_CREDITS.VEO_LITE
  const sfxUnitCredits =
    includeSfx && sfxPerScene > 0
      ? quoteOperationFromRateCard({
          operation: sfxOperation,
          units: 1,
          rateCard,
          tierName,
          floorCredits: sfxFloor,
        }).credits
      : 0

  const renderRatePerMinute =
    productionMode === 'animatic_only'
      ? quoteCloudRunRenderCredits({
          durationSeconds: 60,
          resolution: '4K',
          tierName,
          rateCard,
        }).credits
      : RENDER_CREDITS.PER_MINUTE

  // Chapter-by-Chapter breakdown (1 Blueprint Beat === 1 Production Stage Chapter)
  let unillustratedBeats = 0
  let totalUpscaleCredits = 0
  let totalChapterScriptCredits = 0
  let totalPlannedKeyframeCredits = 0
  let totalPlannedVideoCredits = 0
  let totalPlannedScriptCredits = 0
  let totalCompletedFramesApplied = 0
  let totalCompletedVideosApplied = 0

  const chapters: BlueprintChapterCostBreakdown[] = decomposition.entries.map(
    (entry, idx) => {
      const rawBeat = normalizedBeats[idx] || {}
      const deliveryFormat: 'archival_photo' | 'ai_reenactment' =
        rawBeat.deliveryFormat === 'archival_photo'
          ? 'archival_photo'
          : 'ai_reenactment'
      const hasStoryboardStill = Boolean(
        rawBeat.imageUrl || rawBeat.storyboardStillUrl || rawBeat.stillUrl
      )
      if (!hasStoryboardStill) {
        unillustratedBeats++
      }

      const chapterVideoShare =
        productionMode === 'animatic_only'
          ? 0
          : productionMode === 'full_ai_video'
            ? 1
            : input.options?.hybridVideoShare !== undefined
              ? hybridVideoShare
              : deliveryFormat === 'archival_photo'
                ? 0.15
                : 0.85

      const liveStudioShots = Math.round(entry.targetBeats * liveStudioShare)
      const aiTargetBeats = Math.max(0, entry.targetBeats - liveStudioShots)
      const aiVideoShots = Math.round(aiTargetBeats * chapterVideoShare)
      const archivalShots = Math.max(0, aiTargetBeats - aiVideoShots)

      // Archival beats supply ~50% uploaded client photos; narrative/animatic beats generate 100% of shot stills.
      const totalChapterKeyframes =
        deliveryFormat === 'archival_photo'
          ? aiVideoShots + Math.ceil(archivalShots * 0.5)
          : aiVideoShots + archivalShots

      const chapterFramesDone = Math.min(
        totalChapterKeyframes,
        remainingCompletedFramesToCredit
      )
      remainingCompletedFramesToCredit = Math.max(
        0,
        remainingCompletedFramesToCredit - chapterFramesDone
      )
      totalCompletedFramesApplied += chapterFramesDone
      const remainingKeyframes = Math.max(
        0,
        totalChapterKeyframes - chapterFramesDone
      )

      const chapterVideosDone = Math.min(
        aiVideoShots,
        remainingCompletedVideosToCredit
      )
      remainingCompletedVideosToCredit = Math.max(
        0,
        remainingCompletedVideosToCredit - chapterVideosDone
      )
      totalCompletedVideosApplied += chapterVideosDone
      const remainingAiVideoShots = Math.max(0, aiVideoShots - chapterVideosDone)

      // Clean from-scratch planned chapter media costs (for scope comparison & client quoting)
      totalPlannedKeyframeCredits += Math.round(
        totalChapterKeyframes * frameUnitCredits * retakeMultiplier
      )
      totalPlannedVideoCredits +=
        Math.round(aiVideoShots * effectiveClipCredits * retakeMultiplier) +
        Math.round(aiVideoShots * upscaleQuote.creditsEach)
      const plannedChapterScriptCredits =
        Math.max(1, entry.targetScenes) * TEXT_CREDITS.SCRIPT_PER_SCENE
      totalPlannedScriptCredits += plannedChapterScriptCredits

      const keyframeCredits = Math.round(
        remainingKeyframes * frameUnitCredits * retakeMultiplier
      )
      const baseVideoCredits = Math.round(
        remainingAiVideoShots * effectiveClipCredits * retakeMultiplier
      )
      // Upscale only runs 1x on the approved take (not multiplied by retakeMultiplier).
      const chapterUpscaleCredits = Math.round(
        remainingAiVideoShots * upscaleQuote.creditsEach
      )
      totalUpscaleCredits += chapterUpscaleCredits
      const videoCredits = baseVideoCredits + chapterUpscaleCredits

      // Script generation (5 cr/scene, aligned with productionBudgetManager) — 0 if script already exists
      const scriptCredits = hasExistingScript ? 0 : plannedChapterScriptCredits
      totalChapterScriptCredits += scriptCredits

      // Proportional TTS narration/dialogue (scaled to non-live share), 1 Lyria music cue per chapter, opt-in SFX, and accurate render rate
      const ttsEffectiveMinutes = entry.minutes * (1 - liveStudioShare)
      const chapterTtsCredits =
        liveStudioShare > 0
          ? Math.round(ttsEffectiveMinutes * ttsUnitCredits)
          : Math.max(1, Math.round(entry.minutes * ttsUnitCredits))
      const chapterMusicCredits = includeMusic ? musicUnitCredits : 0
      const chapterSfxCredits =
        includeSfx && sfxPerScene > 0
          ? Math.round(entry.targetScenes * sfxPerScene * sfxUnitCredits)
          : 0
      const sceneAudioCredits =
        chapterTtsCredits + chapterMusicCredits + chapterSfxCredits
      const renderCredits = Math.max(
        1,
        Math.round(entry.minutes * renderRatePerMinute)
      )
      const audioAndScriptCredits =
        scriptCredits + sceneAudioCredits + renderCredits

      const totalChapterCredits =
        keyframeCredits + videoCredits + audioAndScriptCredits

      return {
        chapterNumber: idx + 1,
        title: entry.title,
        minutes: entry.minutes,
        deliveryFormat,
        hasStoryboardStill,
        targetScenes: entry.targetScenes,
        targetShots: entry.targetBeats,
        aiVideoShots,
        archivalShots,
        ...(liveStudioShots > 0 ? { liveStudioShots } : {}),
        keyframeCredits,
        videoCredits,
        audioAndScriptCredits,
        totalChapterCredits,
        totalChapterUsd: Number(creditsToUsd(totalChapterCredits).toFixed(2)),
      }
    }
  )

  const storyboardBeatStillCredits = includeBeatStoryboardStills
    ? unillustratedBeats * frameUnitCredits
    : 0
  const shareAudioCredits = includeShareAudio
    ? Math.max(4, chapters.length * 2)
    : 0
  // Skip AR estimate if script already started or AR spend is already captured in sunkBlueprintCredits
  const arCredits =
    hasExistingScript ||
    sunkBlueprintCredits >= BLUEPRINT_CREDITS.AUDIENCE_RESONANCE_ANALYSIS
      ? 0
      : 15

  const intelligenceAndScriptCredits =
    arCredits +
    storyboardBeatStillCredits +
    shareAudioCredits +
    totalChapterScriptCredits

  const keyframeStillCredits = chapters.reduce(
    (sum, c) => sum + c.keyframeCredits,
    0
  )
  const videoGenerationCredits = chapters.reduce(
    (sum, c) => sum + c.videoCredits,
    0
  )
  const chapterAudioAndRenderCredits = chapters.reduce((sum, c) => {
    const chScript = hasExistingScript
      ? 0
      : Math.max(1, c.targetScenes) * TEXT_CREDITS.SCRIPT_PER_SCENE
    return sum + Math.max(0, c.audioAndScriptCredits - chScript)
  }, 0)
  const masterExportCredits = chapters.length > 0 ? RENDER_CREDITS.MP4_EXPORT : 0
  const audioAndRenderCredits = chapterAudioAndRenderCredits + masterExportCredits

  const remainingEstimatedCredits =
    intelligenceAndScriptCredits +
    continuityReferenceCredits +
    keyframeStillCredits +
    videoGenerationCredits +
    audioAndRenderCredits

  const remainingEstimatedUsd = Number(
    creditsToUsd(remainingEstimatedCredits).toFixed(2)
  )

  const plannedCastCount = Array.isArray(treatment.character_descriptions)
    ? treatment.character_descriptions.length
    : 0
  const plannedLocCount = Array.isArray(treatment.scene_descriptions)
    ? treatment.scene_descriptions.length
    : 0
  const plannedPropCount = Array.isArray(treatment.prop_descriptions)
    ? treatment.prop_descriptions.length
    : 0
  const plannedContinuityCredits = Math.round(
    (plannedCastCount * castRefUnitCredits +
      plannedLocCount * locationRefUnitCredits +
      plannedPropCount * propRefUnitCredits) *
      Math.min(1.25, retakeMultiplier)
  )
  const plannedBeatStillCredits = includeBeatStoryboardStills
    ? chapters.length * frameUnitCredits
    : 0
  const plannedIntelligenceAndScriptCredits =
    15 + plannedBeatStillCredits + shareAudioCredits + totalPlannedScriptCredits
  const plannedProductionCredits =
    plannedIntelligenceAndScriptCredits +
    plannedContinuityCredits +
    totalPlannedKeyframeCredits +
    totalPlannedVideoCredits +
    audioAndRenderCredits
  const plannedProductionUsd = Number(
    creditsToUsd(plannedProductionCredits).toFixed(2)
  )

  const lifecycleTotalCredits = sunkBlueprintCredits + remainingEstimatedCredits
  const lifecycleTotalUsd = Number(
    creditsToUsd(lifecycleTotalCredits).toFixed(2)
  )

  // Primary Blueprint estimate represents remaining production cost (never inflated by historical spend).
  const totalEstimatedCredits = remainingEstimatedCredits
  const totalEstimatedUsd = remainingEstimatedUsd

  const totalScenes = chapters.reduce((s, c) => s + c.targetScenes, 0)
  const totalShots = chapters.reduce((s, c) => s + c.targetShots, 0)
  const aiVideoShots = chapters.reduce((s, c) => s + c.aiVideoShots, 0)
  const archivalShots = chapters.reduce((s, c) => s + c.archivalShots, 0)
  const liveStudioShots = chapters.reduce((s, c) => s + (c.liveStudioShots ?? 0), 0)

  // Target Credit Budget (`metadata.creditsBudget`) is a cumulative project budget cap, so compare lifecycleTotalCredits against it.
  const rawTarget = Number(input.options?.targetBudgetCredits)
  const budgetComparisonCredits =
    sunkBlueprintCredits > 0 ? lifecycleTotalCredits : totalEstimatedCredits
  const budgetVariance =
    Number.isFinite(rawTarget) && rawTarget > 0
      ? {
          targetCredits: Math.round(rawTarget),
          deltaCredits: Math.round(rawTarget) - budgetComparisonCredits,
          withinBudget: budgetComparisonCredits <= Math.round(rawTarget),
          utilizationPercent: Math.round(
            (budgetComparisonCredits / Math.round(rawTarget)) * 100
          ),
        }
      : null

  const resolvedOptions: BlueprintEstimatorOptions = {
    productionMode,
    engine,
    qualityTier,
    upscaleTo,
    hybridVideoShare,
    ...(liveStudioShare > 0 ? { liveStudioShare } : {}),
    retakeMultiplier,
    includeBeatStoryboardStills,
    includeShareAudio,
    includeMusic,
    includeSfx,
    sfxPerScene,
    ttsProvider,
    byokExcludeMedia,
    ...(Number.isFinite(rawTarget) && rawTarget > 0
      ? { targetBudgetCredits: Math.round(rawTarget) }
      : {}),
  }

  return {
    options: resolvedOptions,
    chapters,
    summary: {
      chapterCount: chapters.length,
      totalMinutes: Number(totalMinutes.toFixed(1)),
      totalScenes,
      totalShots,
      shotDurationSeconds: AVG_BEAT_SECONDS,
      clipDurationSeconds,
      aiVideoShots,
      archivalShots,
      liveStudioShots,
      completedFrames: totalCompletedFramesApplied,
      completedVideos: totalCompletedVideosApplied,
      derivedHybridShareFromBeats: derivedHybrid.share,
      ungeneratedReferences,
      frameUnitCredits,
      clipLabel: clipEstimate.label,
      clipCreditsEach: effectiveClipCredits,
      upscaleLabel: upscaleQuote.label,
      upscaleCreditsEach: upscaleQuote.creditsEach,
      upscaleCredits: totalUpscaleCredits,
    },
    categories: {
      sunkBlueprintCredits,
      intelligenceAndScriptCredits,
      continuityReferenceCredits,
      keyframeStillCredits,
      videoGenerationCredits,
      audioAndRenderCredits,
    },
    plannedProductionCredits,
    plannedProductionUsd,
    remainingEstimatedCredits,
    remainingEstimatedUsd,
    lifecycleTotalCredits,
    lifecycleTotalUsd,
    totalEstimatedCredits,
    totalEstimatedUsd,
    budgetVariance,
    creditsBudgetParams: {
      estimatorVersion: 2,
      engine,
      ...(engine === VERTEX_OMNI_ENGINE_ID || engine === SCENEFLOW_ENGINE_ID
        ? { qualityTier }
        : {}),
      ...(upscaleTo !== 'none' ? { upscaleTo } : {}),
      segmentDuration: AVG_BEAT_SECONDS,
      ...(byokExcludeMedia ? { byokExcludeMedia: true } : {}),
      productionMode,
      hybridVideoShare,
      ...(liveStudioShare > 0 ? { liveStudioShare } : {}),
      retakeMultiplier,
      includeSfx,
      includeMusic,
      includeBeatStoryboardStills,
      includeShareAudio,
    },
  }
}

export function estimateBlueprintMarginSummary(input: {
  estimate: BlueprintCostEstimateResult
  clientPriceUsd: number
  includedRevisionRounds?: number
  rateCard?: RateCardMap
}): ClientQuoteMarginAnalysis {
  return calculateClientQuoteMargin({
    baseProjectCredits: input.estimate.plannedProductionCredits,
    clientPriceUsd: input.clientPriceUsd,
    includedRevisionRounds: input.includedRevisionRounds ?? 2,
  })
}

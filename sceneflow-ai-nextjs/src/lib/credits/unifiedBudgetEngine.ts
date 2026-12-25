/**
 * Unified Production Budget Engine — Single Source of Truth
 *
 * Shared pure estimator backing:
 * - Blueprint Cost Estimator (`blueprintCostEstimator.ts`)
 * - Production Budget Manager (`productionBudgetManager.ts`)
 * - Project Cost Calculator (`projectCalculator.ts`)
 * - Legacy Studio/Creation cost widgets (`src/lib/cost/*`)
 *
 * Guarantees identical unit quotes, shot-pacing math, Nano Banana 3 1K/2K/4K
 * rates, Cloud Run 4K/1080p render credits, Gemini 4 Neon script + AR scaling,
 * and unbundled subscriber wholesale compute multipliers (1.30×–1.40×) across
 * every calculator and live billing route.
 */

import {
  getTierComputeMarkup,
  TIER_CATALOG,
  type BillingTierName,
} from '@/lib/billing/tierCatalog'
import {
  AUDIO_CREDITS,
  CREDIT_EXCHANGE_RATE,
  IMAGE_CREDITS,
  VIDEO_CREDITS,
} from './creditCosts'
import {
  GEMINI_NANO_BANANA_STILL_MODEL_ID,
  OMNI_MODEL_ID,
  quoteAudienceResonanceCredits,
  quoteCloudRunRenderCredits,
  quoteGenerationCredits,
  quoteOperationFromRateCard,
  quoteScriptGenerationCredits,
  type GenerationQuote,
  type RateCardMap,
} from './quoteGenerationCredits'

/** International Whop MoR worst-case fee rate (5.4% + $0.30). */
export const WHOP_INTL_FEE_RATE = 0.054
export const WHOP_FIXED_FEE_USD = 0.3

/** Realistic spoken narration/dialogue rate (~155 WPM ≈ 950–1,000 chars/min). */
export const REALISTIC_TTS_CHARS_PER_MINUTE = 950

export type ShotPacingPresetId =
  | 'archival_memoir'
  | 'standard_doc'
  | 'fast_youtube'
  | 'cinematic_omni'

export interface ShotPacingPreset {
  id: ShotPacingPresetId
  label: string
  secondsPerShot: number
  description: string
}

export const SHOT_PACING_PRESETS: Record<ShotPacingPresetId, ShotPacingPreset> = {
  archival_memoir: {
    id: 'archival_memoir',
    label: 'Archival Memoir (10s / shot)',
    secondsPerShot: 10,
    description: 'Slow Ken Burns pans & family photo tributes (~360 frames / 60 min)',
  },
  standard_doc: {
    id: 'standard_doc',
    label: 'Standard Documentary (6s / shot)',
    secondsPerShot: 6,
    description: 'Longform YouTube storytelling & mysteries (~500 frames / 50 min)',
  },
  fast_youtube: {
    id: 'fast_youtube',
    label: 'Fast YouTube Edit (4s / shot)',
    secondsPerShot: 4,
    description: 'High-retention visual cadence (~750 frames / 50 min)',
  },
  cinematic_omni: {
    id: 'cinematic_omni',
    label: 'Full-Motion Omni Beats (15s / clip)',
    secondsPerShot: 15,
    description: 'Gemini Omni 1.2 Flash 15-second continuous motion shots',
  },
}

export type UnifiedPipelineMode =
  | 'smart_4k_express'
  | 'express_2k_uhd'
  | 'native_4k_sync'
  | 'doc_hybrid_15'
  | 'doc_hybrid_20'
  | 'full_motion_720p'
  | 'full_motion_1080p'

export interface UnifiedPipelineSpec {
  id: UnifiedPipelineMode
  label: string
  slaLabel: string
  /** Fraction of timeline delivered as full-motion AI video (0 to 1). */
  fullMotionShare: number
  /** Full-motion resolution when `fullMotionShare > 0`. */
  videoResolution: '720p' | '1080p'
  /** Fraction of kept stills generated at native NB3 4K (remainder at NB3 2K). */
  native4kStillShare: number
  /** Whether rejected retakes run at 1K NB3 draft before final 2K/4K commit. */
  draftRejectionsAt1k: boolean
  /** Default output master resolution for Cloud Run render. */
  masterResolution: '1080p' | '4K'
}

export const UNIFIED_PIPELINE_SPECS: Record<UnifiedPipelineMode, UnifiedPipelineSpec> = {
  smart_4k_express: {
    id: 'smart_4k_express',
    label: 'Smart 4K Express (80% 2K + 20% Native 4K)',
    slaLabel: 'Same-Day (2–4 hr Sync)',
    fullMotionShare: 0,
    videoResolution: '720p',
    native4kStillShare: 0.2,
    draftRejectionsAt1k: true,
    masterResolution: '4K',
  },
  express_2k_uhd: {
    id: 'express_2k_uhd',
    label: 'Express 2K→4K UHD Mastered',
    slaLabel: 'Same-Day (2–4 hr Sync)',
    fullMotionShare: 0,
    videoResolution: '720p',
    native4kStillShare: 0,
    draftRejectionsAt1k: true,
    masterResolution: '4K',
  },
  native_4k_sync: {
    id: 'native_4k_sync',
    label: 'Native 4K Cinema (100% NB3 4K + 1K Drafts)',
    slaLabel: 'Same-Day (2–4 hr Sync)',
    fullMotionShare: 0,
    videoResolution: '720p',
    native4kStillShare: 1.0,
    draftRejectionsAt1k: true,
    masterResolution: '4K',
  },
  doc_hybrid_15: {
    id: 'doc_hybrid_15',
    label: 'Documentary Hybrid (15% Omni 720p + 85% Smart 4K)',
    slaLabel: 'Same-Day (3–5 hr Sync)',
    fullMotionShare: 0.15,
    videoResolution: '720p',
    native4kStillShare: 0.2,
    draftRejectionsAt1k: true,
    masterResolution: '4K',
  },
  doc_hybrid_20: {
    id: 'doc_hybrid_20',
    label: 'Documentary Hybrid Pro (20% Omni 1080p + 80% Native 4K)',
    slaLabel: 'Same-Day (3–5 hr Sync)',
    fullMotionShare: 0.2,
    videoResolution: '1080p',
    native4kStillShare: 1.0,
    draftRejectionsAt1k: true,
    masterResolution: '4K',
  },
  full_motion_720p: {
    id: 'full_motion_720p',
    label: '100% Full-Motion Omni 720p',
    slaLabel: '4–6 hr Sync',
    fullMotionShare: 1.0,
    videoResolution: '720p',
    native4kStillShare: 0,
    draftRejectionsAt1k: true,
    masterResolution: '1080p',
  },
  full_motion_1080p: {
    id: 'full_motion_1080p',
    label: '100% Full-Motion Omni 1080p',
    slaLabel: '4–6 hr Sync',
    fullMotionShare: 1.0,
    videoResolution: '1080p',
    native4kStillShare: 0,
    draftRejectionsAt1k: true,
    masterResolution: '1080p',
  },
}

/**
 * Canonical single-frame quote shared by all calculators and UI estimators.
 * Routes Draft → Nano Banana 3 1K ($0.0336) and Final → Nano Banana 3 2K ($0.0504)
 * or Native 4K ($0.1134) without legacy 30/50 cr Pro overcharge floors.
 */
export function quoteUnifiedFrameUnit(args: {
  quality: 'draft' | 'final' | '4k'
  referenceImageCount?: number
  tierName?: string | null
  rateCard?: RateCardMap
  userKeyUsed?: boolean
  modelOverride?: string
}): GenerationQuote {
  const resolution =
    args.quality === '4k' ? '4k' : args.quality === 'final' ? '2k' : '1k'
  const model = args.modelOverride || GEMINI_NANO_BANANA_STILL_MODEL_ID
  const isKling = model.toLowerCase().includes('kling')
  return quoteGenerationCredits({
    kind: 'still',
    provider: isKling ? 'kling' : 'google_vertex',
    model,
    resolution,
    imageCount: 1,
    referenceImageCount: args.referenceImageCount ?? 0,
    tierName: args.tierName,
    rateCard: args.rateCard,
    userKeyUsed: args.userKeyUsed,
    floorCredits: isKling ? IMAGE_CREDITS.FAL_KLING_IMAGE : undefined,
  })
}

export interface UnifiedProductionBudgetInput {
  /** Target runtime in minutes (e.g. 15 for YouTube ep, 50 for documentary, 60 for memoir). */
  durationMinutes: number
  /** Production pipeline mode (defaults to `smart_4k_express`). */
  pipeline?: UnifiedPipelineMode
  /** Shot pacing preset or explicit seconds per still shot. */
  pacingPreset?: ShotPacingPresetId
  secondsPerShot?: number
  /** Retake buffer multiplier (default 1.20 = 20% retakes). */
  retakeMultiplier?: number
  /** Number of script scenes (defaults to ceil(durationMinutes / 2)). */
  sceneCount?: number
  /** Continuity reference counts. */
  castCount?: number
  locationCount?: number
  propCount?: number
  /** Average reference images attached per still/clip (default 2). */
  avgReferenceImages?: number
  /** Voiceover TTS provider ('gemini' | 'elevenlabs', defaults to 'gemini'). */
  ttsProvider?: 'gemini' | 'elevenlabs'
  /** Number of dubbed delivery languages (default 1). */
  languages?: number
  /** Number of Lyria background music tracks (default ceil(durationMinutes / 8)). */
  musicTracks?: number
  /** Optional Veo Lite SFX clips (default 0 for Express). */
  soundEffects?: number
  /** Include script generation & Audience Resonance (default true). */
  includeScriptAndAr?: boolean
  /** Billing tier for unbundled wholesale compute multiplier (defaults to `starter` 1.35× when omitted if wholesale, or pass explicit tier). */
  tierName?: BillingTierName | string | null
  /** Optional live Admin Rate Card map. */
  rateCard?: RateCardMap
  /** BYOK mode for media generations. */
  userKeyUsed?: boolean
  /** Fraction of total runtime filmed live by the creator (camera/screen/desktop studio, 0..0.95). Live A-roll incurs $0 visual AI compute and scales TTS proportionally. */
  liveStudioShare?: number
}

export interface UnifiedBudgetCategory {
  credits: number
  usd: number
  providerCogsUsd: number
}

export interface UnifiedProductionBudgetResult {
  pipeline: UnifiedPipelineSpec
  durationMinutes: number
  liveStudioShare: number
  liveStudioMinutes: number
  secondsPerShot: number
  retakeMultiplier: number
  tierName: string
  computeMarkup: number
  keptStillFrames: number
  rejectedDraftFrames: number
  videoClips: number
  categories: {
    scriptAndAr: UnifiedBudgetCategory
    continuityRefs: UnifiedBudgetCategory
    stills: UnifiedBudgetCategory
    videoClips: UnifiedBudgetCategory
    audio: UnifiedBudgetCategory
    render: UnifiedBudgetCategory
  }
  totalCredits: number
  totalUsd: number
  totalProviderCogsUsd: number
  estimatedStorageAndEgressUsd: number
  allInCogsUsd: number
  intlWhopFeeUsd: number
  netGrossProfitUsd: number
  netMarginPercent: number
}

export function estimateUnifiedProductionBudget(
  input: UnifiedProductionBudgetInput
): UnifiedProductionBudgetResult {
  const durationMinutes = Math.max(1, Number(input.durationMinutes) || 1)
  const durationSeconds = durationMinutes * 60
  const pipeline = UNIFIED_PIPELINE_SPECS[input.pipeline ?? 'smart_4k_express']
  const secondsPerShot = Math.max(
    2,
    input.secondsPerShot ??
      SHOT_PACING_PRESETS[input.pacingPreset ?? 'standard_doc'].secondsPerShot
  )
  const retakeMultiplier = Math.max(1, input.retakeMultiplier ?? 1.2)
  const retakeExtraFraction = Math.max(0, retakeMultiplier - 1)
  const tierName = input.tierName || 'explorer'
  const computeMarkup = getTierComputeMarkup(tierName)
  const avgRefs = Math.max(0, Math.round(input.avgReferenceImages ?? 2))
  const sceneCount = Math.max(1, Math.round(input.sceneCount ?? Math.ceil(durationMinutes / 2)))
  const languages = Math.max(1, Math.round(input.languages ?? 1))
  const musicTracks = Math.max(0, Math.round(input.musicTracks ?? Math.ceil(durationMinutes / 8)))
  const soundEffects = Math.max(0, Math.round(input.soundEffects ?? 0))
  const includeScriptAndAr = input.includeScriptAndAr !== false
  const rateCard = input.rateCard
  const userKeyUsed = Boolean(input.userKeyUsed)
  const liveStudioShare = Math.min(0.95, Math.max(0, Number(input.liveStudioShare) || 0))
  const aiVisualShare = 1 - liveStudioShare
  const liveStudioMinutes = Number((durationMinutes * liveStudioShare).toFixed(1))
  const aiVisualSeconds = durationSeconds * aiVisualShare

  // 1. Script + Audience Resonance
  const scriptQuote = includeScriptAndAr
    ? quoteScriptGenerationCredits({ sceneCount, tierName, rateCard })
    : null
  const arQuote = includeScriptAndAr
    ? quoteAudienceResonanceCredits({ sceneCount, tierName, rateCard })
    : null
  const scriptAndArCredits = (scriptQuote?.credits ?? 0) + (arQuote?.credits ?? 0)
  const scriptAndArCogs = (scriptQuote?.cogsUsd ?? 0) + (arQuote?.cogsUsd ?? 0)

  // 2. Continuity References (Cast = 2 NB3 2K passes, Location = 1 NB3 2K, Prop = 1 NB3 1K)
  const castCount = Math.max(0, Math.round(input.castCount ?? Math.min(6, Math.max(2, Math.ceil(durationMinutes / 10)))))
  const locationCount = Math.max(0, Math.round(input.locationCount ?? Math.min(8, Math.max(2, Math.ceil(durationMinutes / 8)))))
  const propCount = Math.max(0, Math.round(input.propCount ?? Math.min(4, Math.ceil(durationMinutes / 15))))
  const ref2k = quoteUnifiedFrameUnit({ quality: 'final', tierName, rateCard, userKeyUsed })
  const ref1k = quoteUnifiedFrameUnit({ quality: 'draft', tierName, rateCard, userKeyUsed })
  const continuityCredits = castCount * 2 * ref2k.credits + locationCount * ref2k.credits + propCount * ref1k.credits
  const continuityCogs = castCount * 2 * ref2k.cogsUsd + locationCount * ref2k.cogsUsd + propCount * ref1k.cogsUsd

  // 3. Visual Stills (Express portion of AI-generated timeline; Live Studio A-roll = $0 visual compute)
  const stillSeconds = aiVisualSeconds * (1 - pipeline.fullMotionShare)
  const keptStillFrames = stillSeconds > 0 ? Math.ceil(stillSeconds / secondsPerShot) : 0
  const rejectedDraftFrames = Math.ceil(keptStillFrames * retakeExtraFraction)
  const kept4kFrames = Math.round(keptStillFrames * pipeline.native4kStillShare)
  const kept2kFrames = Math.max(0, keptStillFrames - kept4kFrames)

  const unit1k = quoteUnifiedFrameUnit({
    quality: 'draft',
    referenceImageCount: avgRefs,
    tierName,
    rateCard,
    userKeyUsed,
  })
  const unit2k = quoteUnifiedFrameUnit({
    quality: 'final',
    referenceImageCount: avgRefs,
    tierName,
    rateCard,
    userKeyUsed,
  })
  const unit4k = quoteUnifiedFrameUnit({
    quality: '4k',
    referenceImageCount: avgRefs,
    tierName,
    rateCard,
    userKeyUsed,
  })

  const rejectedUnit = pipeline.draftRejectionsAt1k
    ? unit1k
    : pipeline.native4kStillShare >= 0.5
      ? unit4k
      : unit2k

  const stillsCredits =
    kept2kFrames * unit2k.credits +
    kept4kFrames * unit4k.credits +
    rejectedDraftFrames * rejectedUnit.credits
  const stillsCogs =
    kept2kFrames * unit2k.cogsUsd +
    kept4kFrames * unit4k.cogsUsd +
    rejectedDraftFrames * rejectedUnit.cogsUsd

  // 4. Full-Motion Video Clips (Omni 1.2 Flash 15s shots on AI-generated portion)
  const motionSeconds = aiVisualSeconds * pipeline.fullMotionShare
  const keptVideoClips = motionSeconds > 0 ? Math.ceil(motionSeconds / 15) : 0
  const totalVideoClips = Math.ceil(keptVideoClips * retakeMultiplier)
  const clipQuote =
    totalVideoClips > 0
      ? quoteGenerationCredits({
          kind: 'clip',
          provider: 'google_vertex',
          model: OMNI_MODEL_ID,
          resolution: pipeline.videoResolution,
          durationSeconds: 15,
          referenceImageCount: avgRefs,
          tierName,
          rateCard,
          userKeyUsed,
        })
      : null
  const videoCredits = totalVideoClips * (clipQuote?.credits ?? 0)
  const videoCogs = totalVideoClips * (clipQuote?.cogsUsd ?? 0)

  // 5. Audio (TTS scaled to non-live narration/dialogue + Music + Optional SFX)
  const ttsDurationMinutes = durationMinutes * aiVisualShare
  const tts1kUnits = (ttsDurationMinutes * REALISTIC_TTS_CHARS_PER_MINUTE * languages) / 1000
  const ttsProvider = input.ttsProvider ?? 'gemini'
  const ttsQuote =
    tts1kUnits > 0
      ? quoteOperationFromRateCard({
          operation: ttsProvider === 'elevenlabs' ? 'elevenlabs_tts' : 'gemini_tts',
          units: tts1kUnits,
          tierName,
          rateCard,
          floorCredits: Math.ceil(
            tts1kUnits *
              (ttsProvider === 'elevenlabs'
                ? AUDIO_CREDITS.ELEVENLABS_PER_1K_CHARS
                : AUDIO_CREDITS.GEMINI_TTS_PER_1K_CHARS)
          ),
        })
      : { credits: 0, cogsUsd: 0 }
  const musicQuote =
    musicTracks > 0
      ? quoteOperationFromRateCard({
          operation: 'lyria_music',
          units: musicTracks,
          tierName,
          rateCard,
        })
      : null
  const sfxQuote =
    soundEffects > 0
      ? quoteOperationFromRateCard({
          operation: 'veo_lite_sfx',
          units: soundEffects,
          tierName,
          rateCard,
          floorCredits: soundEffects * VIDEO_CREDITS.VEO_LITE,
        })
      : null
  const audioCredits = ttsQuote.credits + (musicQuote?.credits ?? 0) + (sfxQuote?.credits ?? 0)
  const audioCogs = ttsQuote.cogsUsd + (musicQuote?.cogsUsd ?? 0) + (sfxQuote?.cogsUsd ?? 0)

  // 6. Cloud Run FFmpeg Master Render (per language)
  const renderQuote = quoteCloudRunRenderCredits({
    durationSeconds: durationSeconds * languages,
    resolution: pipeline.masterResolution,
    tierName,
    rateCard,
  })
  const renderCredits = renderQuote.credits
  const renderCogs = renderQuote.cogsUsd

  const totalCredits =
    scriptAndArCredits +
    continuityCredits +
    stillsCredits +
    videoCredits +
    audioCredits +
    renderCredits
  const totalUsd = Number((totalCredits / CREDIT_EXCHANGE_RATE).toFixed(2))
  const totalProviderCogsUsd = Number(
    (scriptAndArCogs + continuityCogs + stillsCogs + videoCogs + audioCogs + renderCogs).toFixed(2)
  )
  // Estimated 12-month GCS/Blob Vault storage + CDN egress (~$0.05/min of 4K master)
  const estimatedStorageAndEgressUsd = Number((durationMinutes * 0.05 * languages).toFixed(2))
  const allInCogsUsd = Number((totalProviderCogsUsd + estimatedStorageAndEgressUsd).toFixed(2))
  const intlWhopFeeUsd = Number((totalUsd * WHOP_INTL_FEE_RATE + WHOP_FIXED_FEE_USD).toFixed(2))
  const netGrossProfitUsd = Number((totalUsd - allInCogsUsd - intlWhopFeeUsd).toFixed(2))
  const netMarginPercent = totalUsd > 0 ? Number(((netGrossProfitUsd / totalUsd) * 100).toFixed(1)) : 0

  return {
    pipeline,
    durationMinutes,
    liveStudioShare,
    liveStudioMinutes,
    secondsPerShot,
    retakeMultiplier,
    tierName: TIER_CATALOG[tierName as BillingTierName]?.name || tierName,
    computeMarkup,
    keptStillFrames,
    rejectedDraftFrames,
    videoClips: totalVideoClips,
    categories: {
      scriptAndAr: {
        credits: scriptAndArCredits,
        usd: Number((scriptAndArCredits / CREDIT_EXCHANGE_RATE).toFixed(2)),
        providerCogsUsd: Number(scriptAndArCogs.toFixed(2)),
      },
      continuityRefs: {
        credits: continuityCredits,
        usd: Number((continuityCredits / CREDIT_EXCHANGE_RATE).toFixed(2)),
        providerCogsUsd: Number(continuityCogs.toFixed(2)),
      },
      stills: {
        credits: stillsCredits,
        usd: Number((stillsCredits / CREDIT_EXCHANGE_RATE).toFixed(2)),
        providerCogsUsd: Number(stillsCogs.toFixed(2)),
      },
      videoClips: {
        credits: videoCredits,
        usd: Number((videoCredits / CREDIT_EXCHANGE_RATE).toFixed(2)),
        providerCogsUsd: Number(videoCogs.toFixed(2)),
      },
      audio: {
        credits: audioCredits,
        usd: Number((audioCredits / CREDIT_EXCHANGE_RATE).toFixed(2)),
        providerCogsUsd: Number(audioCogs.toFixed(2)),
      },
      render: {
        credits: renderCredits,
        usd: Number((renderCredits / CREDIT_EXCHANGE_RATE).toFixed(2)),
        providerCogsUsd: Number(renderCogs.toFixed(2)),
      },
    },
    totalCredits,
    totalUsd,
    totalProviderCogsUsd,
    estimatedStorageAndEgressUsd,
    allInCogsUsd,
    intlWhopFeeUsd,
    netGrossProfitUsd,
    netMarginPercent,
  }
}

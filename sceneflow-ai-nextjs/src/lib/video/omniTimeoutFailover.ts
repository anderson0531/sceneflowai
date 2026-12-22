/**
 * Profitable-only automatic failover planner for Gemini Omni timeout / deadline_exceeded.
 *
 * Prevents SceneFlow from ever silently absorbing negative-margin COGS (such as
 * $0.40/s `veo-3.1-generate-001` Premium COGS against an Omni credit hold).
 *
 * Rules:
 * 1. `REF` shots are NEVER auto-failed over because Veo 3.1 reference-image conditioning
 *    requires `veo-3.1-generate-001` ($0.40/s), which loses money on 360p/720p/1080p Omni holds.
 *    Instead, release the hold (0 credits charged) and prompt the user to retry or upgrade.
 * 2. `EXT` without a startFrame cannot fail over to frame-conditioned Veo.
 * 3. Eligible frame/text modes (`T2V`, `I2V`, `FTV`, `EXT` with startFrame → `I2V`) may ONLY
 *    fail over to `veo-3.1-fast-generate-001` ($0.15/s) AND ONLY when the capped user charge
 *    covers 100% of Veo Fast COGS even at worst-case net cash per credit after MoR fees.
 */

import {
  clampDurationForVeoPredictLongRunning,
  MAX_VEO_PREDICT_LONG_RUNNING_SECONDS,
  resolveVideoModel,
  type VeoClipDuration,
} from '@/lib/config/modelConfig'
import {
  normalizeResolution,
  OMNI_MODEL_ID,
  quoteGenerationCredits,
  VEO_FAST_MODEL_ID,
} from '@/lib/credits/quoteGenerationCredits'
import type { VideoGenerationMethod } from '@/lib/vision/intelligentMethodSelection'

/**
 * Worst-case net cash received per credit after ~5.2% Whop MoR fees on the lowest-priced
 * annual plan (Creator Studio Annual: $490 / 54,000 cr = $0.00907 gross → ~$0.0086 net).
 * Requiring `failoverCogsUsd <= cappedCredits * 0.0085` guarantees COGS never exceeds
 * net revenue on any tier or credit pack.
 */
export const WORST_CASE_NET_USD_PER_CREDIT = 0.0085

export type OmniTimeoutFailoverBlockReason =
  | 'ref_requires_premium_veo'
  | 'ext_requires_start_frame'
  | 'negative_margin_failover'
  | 'dialogue_duration_truncation'

export type OmniTimeoutFailoverPlan =
  | {
      allowed: true
      failoverMethod: Exclude<VideoGenerationMethod, 'REF' | 'EXT'>
      failoverQuality: 'fast'
      failoverModel: string
      failoverDuration: VeoClipDuration
      failoverResolution: '720p' | '1080p'
      estimatedFailoverCogsUsd: number
      omniHoldCredits: number
      cappedCredits: number
      worstCaseNetRevenueUsd: number
    }
  | {
      allowed: false
      reason: OmniTimeoutFailoverBlockReason
      estimatedFailoverCogsUsd?: number
      omniHoldCredits?: number
      worstCaseNetRevenueUsd?: number
    }

export function planProfitableOmniTimeoutFailover(args: {
  method: VideoGenerationMethod
  hasStartFrame: boolean
  effectiveDuration: number
  effectiveResolution: string
  /** True when the clip contains spoken dialogue that cannot be silently truncated to 8s. */
  hasDialogue?: boolean
}): OmniTimeoutFailoverPlan {
  if (args.method === 'EXT' && !args.hasStartFrame) {
    return { allowed: false, reason: 'ext_requires_start_frame' }
  }

  // Veo 3.1 `referenceImages` (`asset` mode) strictly requires `veo-3.1-generate-001` ($0.40/s).
  // Never silently absorb Premium Veo COGS on an Omni timeout.
  if (args.method === 'REF') {
    return { allowed: false, reason: 'ref_requires_premium_veo' }
  }

  // Never silently downgrade a >8s (e.g., 15s) dialogue clip onto 8s Veo Fast, which
  // would truncate or rush the actor's spoken line and destroy multi-language timing.
  if (args.hasDialogue && args.effectiveDuration > MAX_VEO_PREDICT_LONG_RUNNING_SECONDS) {
    return { allowed: false, reason: 'dialogue_duration_truncation' }
  }

  const failoverMethod: Exclude<VideoGenerationMethod, 'REF' | 'EXT'> =
    args.method === 'EXT' ? 'I2V' : args.method
  const normalizedRes = normalizeResolution(args.effectiveResolution)
  const failoverDuration = clampDurationForVeoPredictLongRunning(args.effectiveDuration)
  const failoverResolution: '720p' | '1080p' =
    normalizedRes === '720p' ? '720p' : '1080p'

  // Quote Omni conservatively with 0 reference add-on credits so failover profitability
  // never depends on extra reference fees.
  const omniQuote = quoteGenerationCredits({
    kind: 'clip',
    provider: 'google_vertex',
    model: OMNI_MODEL_ID,
    resolution: normalizedRes,
    durationSeconds: args.effectiveDuration,
    audio: true,
    referenceImageCount: 0,
  })
  const veoFastQuote = quoteGenerationCredits({
    kind: 'clip',
    provider: 'google_vertex',
    model: VEO_FAST_MODEL_ID,
    resolution: failoverResolution,
    durationSeconds: failoverDuration,
    audio: true,
    referenceImageCount: 0,
  })

  const cappedCredits = Math.min(veoFastQuote.credits, omniQuote.credits)
  const worstCaseNetRevenueUsd = Number(
    (cappedCredits * WORST_CASE_NET_USD_PER_CREDIT).toFixed(4)
  )

  if (normalizedRes === '360p' || veoFastQuote.cogsUsd > worstCaseNetRevenueUsd) {
    return {
      allowed: false,
      reason: 'negative_margin_failover',
      estimatedFailoverCogsUsd: veoFastQuote.cogsUsd,
      omniHoldCredits: omniQuote.credits,
      worstCaseNetRevenueUsd,
    }
  }

  const failoverModel = resolveVideoModel('fast', {
    durationSeconds: failoverDuration,
    preferOmni: false,
  })

  return {
    allowed: true,
    failoverMethod,
    failoverQuality: 'fast',
    failoverModel,
    failoverDuration,
    failoverResolution,
    estimatedFailoverCogsUsd: veoFastQuote.cogsUsd,
    omniHoldCredits: omniQuote.credits,
    cappedCredits,
    worstCaseNetRevenueUsd,
  }
}

export function buildOmniTimeoutActionableDetails(args: {
  reason: OmniTimeoutFailoverBlockReason
  method: VideoGenerationMethod
  resolution: string
}): { message: string; suggestedActions: readonly string[] } {
  if (args.reason === 'ref_requires_premium_veo') {
    return {
      message:
        'Gemini Omni timed out before completing this reference-locked clip (no credits were charged). Please retry Omni, switch to Start/End Frame (FTV/I2V) mode, or explicitly select Veo 3.1 Quality.',
      suggestedActions: ['retry_omni', 'use_frame_mode', 'switch_to_veo_premium'],
    }
  }

  if (args.reason === 'ext_requires_start_frame') {
    return {
      message:
        'Gemini Omni timed out while extending this clip (no credits were charged). Please retry Omni or generate from a Start Frame (I2V).',
      suggestedActions: ['retry_omni', 'use_frame_mode'],
    }
  }

  if (args.reason === 'dialogue_duration_truncation') {
    return {
      message:
        'Gemini Omni timed out on this extended dialogue clip (no credits were charged). Automatic 8s Veo fallback was skipped to prevent truncating spoken dialogue — please retry Omni.',
      suggestedActions: ['retry_omni'],
    }
  }

  return {
    message:
      `Gemini Omni timed out at ${args.resolution} before completing this clip (no credits were charged). Please retry Omni or switch to 720p/1080p Veo 3.1 Fast.`,
    suggestedActions: ['retry_omni', 'switch_to_veo_fast'],
  }
}

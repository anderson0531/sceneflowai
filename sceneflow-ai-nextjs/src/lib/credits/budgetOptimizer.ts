/**
 * Quantified, Scene-Aware Budget Optimization Engine.
 *
 * Analyzes per-scene actuals, retake drivers, shot composition, resolution mix,
 * and multilanguage streams to generate ranked, 1-click savings actions with
 * exact credit savings and Before → After EAC previews.
 */

import {
  byokMediaCredits,
} from '@/lib/credits/creditCosts'
import {
  getVideoUnitCost,
  type BudgetRollup,
  type FrameQuality,
  type VideoQuality,
} from '@/lib/credits/productionBudgetManager'
import {
  buildSurplusSweepPatch,
  flattenRollupScenes,
  type BudgetCalibrationReport,
} from '@/lib/credits/budgetCalibration'
import type { SceneSubBudgetOverride } from '@/lib/credits/sceneBudgetTypes'
import type { RateCardMap } from '@/lib/credits/quoteGenerationCredits'

export type SmartRecommendationId =
  | 'draft_retake_shield'
  | 'static_establishing_ken_burns'
  | 'hybrid_multilanguage_dub'
  | 'defer_topaz_upscale'
  | 'sweep_finished_surplus'
  | 'enable_byok_media'
  | 'reduce_retake_velocity'

export interface SmartBudgetApplyPatch {
  videoQuality?: VideoQuality
  frameQuality?: FrameQuality
  frameIterations?: number
  videoIterations?: number
  topazEnabled?: boolean
  byokExcludeMedia?: boolean
  sceneSubBudgets?: Record<string, SceneSubBudgetOverride>
  contingencyCredits?: number
}

export interface SmartBudgetRecommendation {
  id: SmartRecommendationId
  title: string
  /** Concrete diagnostic citing actual scenes/retakes driving this opportunity. */
  evidence: string
  /** Estimated credit savings on remaining work. */
  savingsCredits: number
  /** Projected new project EAC after applying this action. */
  newForecastTotal: number
  affectedSceneIds: string[]
  impact: 'high' | 'medium' | 'low'
  actionLabel: string
  applyPatch: SmartBudgetApplyPatch
}

const STATIC_ESTABLISHING_RE =
  /\b(?:establishing|wide\s+shot|aerial|landscape|exterior\s+view|skyline|archival|photo|still\s+life|montage\s+still|title\s+card)\b/i

export interface GenerateSmartRecommendationsArgs {
  rollup: BudgetRollup
  calibration: BudgetCalibrationReport
  videoQuality: VideoQuality
  frameQuality: FrameQuality
  videoIterations: number
  frameIterations: number
  topazEnabled: boolean
  byokExcludeMedia: boolean
  hasByokKeys: boolean
  segmentDurationSec: number
  targetLanguageCount?: number
  rateCard?: RateCardMap
  tierName?: string | null
  existingOverrides?: Record<string, SceneSubBudgetOverride>
  existingContingencyCredits?: number
}

export function generateSmartBudgetRecommendations(
  args: GenerateSmartRecommendationsArgs
): SmartBudgetRecommendation[] {
  const recs: SmartBudgetRecommendation[] = []
  const scenes = flattenRollupScenes(args.rollup)
  const unfinishedScenes = scenes.filter((s) => !s.finished)
  const currentEac = args.calibration.calibratedProjectEac

  const draftUnitRaw = getVideoUnitCost('draft', args.segmentDurationSec, {
    rateCard: args.rateCard,
    tierName: args.tierName,
  })
  const finalUnitRaw = getVideoUnitCost('final', args.segmentDurationSec, {
    rateCard: args.rateCard,
    tierName: args.tierName,
  })
  const draftUnit = args.byokExcludeMedia ? byokMediaCredits(draftUnitRaw) : draftUnitRaw
  const finalUnit = args.byokExcludeMedia ? byokMediaCredits(finalUnitRaw) : finalUnitRaw

  // 1. Draft-First 720p Retake Shield for unfinished 1080p scenes
  if (args.videoQuality === 'final' && unfinishedScenes.length > 0 && finalUnit > draftUnit) {
    const remainingClipShots = unfinishedScenes.reduce(
      (sum, s) => sum + s.shots.filter((sh) => sh.clipAttempts < 1).length,
      0
    )
    if (remainingClipShots > 0) {
      const effectiveIter =
        args.calibration.observedVideoIterations ?? Math.max(1, args.videoIterations)
      const savings = Math.round(remainingClipShots * effectiveIter * (finalUnit - draftUnit))
      if (savings >= 50) {
        const nextOverrides: Record<string, SceneSubBudgetOverride> = {
          ...(args.existingOverrides || {}),
        }
        for (const s of unfinishedScenes) {
          nextOverrides[s.sceneId] = {
            ...(nextOverrides[s.sceneId] || {}),
            videoQualityOverride: 'draft',
          }
        }
        recs.push({
          id: 'draft_retake_shield',
          title: 'Draft remaining scenes at 720p before locking 1080p winners',
          evidence:
            args.calibration.totalRetakeCredits > 0
              ? `Observed ${args.calibration.observedVideoIterations?.toFixed(1) ?? args.videoIterations.toFixed(1)}× clip takes/shot with ${args.calibration.totalRetakeCredits.toLocaleString()} cr in retakes. Drafting ${remainingClipShots} remaining shot(s) at 720p avoids paying 1080p rates on discarded takes.`
              : `Switching ${remainingClipShots} remaining shot(s) across ${unfinishedScenes.length} unfinished scene(s) from 1080p (${finalUnit} cr) to 720p Draft (${draftUnit} cr) cuts burn immediately.`,
          savingsCredits: savings,
          newForecastTotal: Math.max(0, currentEac - savings),
          affectedSceneIds: unfinishedScenes.map((s) => s.sceneId),
          impact: savings >= 1500 ? 'high' : 'medium',
          actionLabel: `Switch ${unfinishedScenes.length} Scene${unfinishedScenes.length === 1 ? '' : 's'} to 720p Draft`,
          applyPatch: {
            sceneSubBudgets: nextOverrides,
          },
        })
      }
    }
  }

  // 2. Convert Static / Establishing Scenes to Still + Ken Burns
  if (args.videoQuality !== 'none' && unfinishedScenes.length > 0) {
    const activeUnit = args.videoQuality === 'final' ? finalUnit : draftUnit
    const staticScenes = unfinishedScenes.filter((s) => {
      if (s.override?.deliveryModeOverride === 'still_ken_burns') return false
      if (s.shotCount === 0) return false
      const staticShots = s.shots.filter((sh) => STATIC_ESTABLISHING_RE.test(sh.label))
      return staticShots.length >= Math.ceil(s.shotCount * 0.6)
    })
    if (staticScenes.length > 0) {
      const staticShotCount = staticScenes.reduce(
        (sum, s) => sum + s.shots.filter((sh) => sh.clipAttempts < 1).length,
        0
      )
      const savings = Math.round(
        staticShotCount * Math.max(1, args.videoIterations) * activeUnit
      )
      if (savings >= 50) {
        const nextOverrides: Record<string, SceneSubBudgetOverride> = {
          ...(args.existingOverrides || {}),
        }
        for (const s of staticScenes) {
          nextOverrides[s.sceneId] = {
            ...(nextOverrides[s.sceneId] || {}),
            deliveryModeOverride: 'still_ken_burns',
            videoQualityOverride: 'none',
          }
        }
        recs.push({
          id: 'static_establishing_ken_burns',
          title: 'Use Still + Ken Burns motion on establishing/archival scenes',
          evidence: `${staticScenes.length} unfinished scene(s) (${staticScenes.map((s) => s.title).slice(0, 2).join(', ')}) are primarily wide establishing or archival beats where 2K stills + camera motion preserve quality with 0 video clip spend.`,
          savingsCredits: savings,
          newForecastTotal: Math.max(0, currentEac - savings),
          affectedSceneIds: staticScenes.map((s) => s.sceneId),
          impact: savings >= 1000 ? 'high' : 'medium',
          actionLabel: `Convert ${staticScenes.length} Scene${staticScenes.length === 1 ? '' : 's'} to Ken Burns`,
          applyPatch: {
            sceneSubBudgets: nextOverrides,
          },
        })
      }
    }
  }

  // 3. Defer Topaz 4K Upscaling Until Picture Lock
  if (args.topazEnabled && args.rollup.topazCredits > 0 && args.calibration.shotCompletionRatio < 0.85) {
    const savings = args.rollup.topazCredits
    recs.push({
      id: 'defer_topaz_upscale',
      title: 'Defer Topaz 4K upscaling until picture lock',
      evidence: `Topaz 4K upscale adds ${savings.toLocaleString()} cr while production is ${Math.round(args.calibration.shotCompletionRatio * 100)}% complete. Turn it back on only for final locked shots.`,
      savingsCredits: savings,
      newForecastTotal: Math.max(0, currentEac - savings),
      affectedSceneIds: unfinishedScenes.map((s) => s.sceneId),
      impact: savings >= 500 ? 'medium' : 'low',
      actionLabel: 'Defer Topaz Upscale',
      applyPatch: { topazEnabled: false },
    })
  }

  // 4. Sweep Finished Under-Budget Surplus
  if (
    args.calibration.surplusCreditsAvailable >= 50 &&
    args.calibration.overrunSceneIds.length > 0
  ) {
    const sweep = buildSurplusSweepPatch({
      rollup: args.rollup,
      existingOverrides: args.existingOverrides,
      existingContingencyCredits: args.existingContingencyCredits,
    })
    recs.push({
      id: 'sweep_finished_surplus',
      title: 'Reallocate unused surplus from under-budget scenes',
      evidence: `${args.calibration.underBudgetFinishedSceneIds.length} finished scene(s) came in ${sweep.sweptCredits.toLocaleString()} cr under sub-budget — sweep it to offset ${sweep.offsetOverrunCredits.toLocaleString()} cr of overrun in active scenes.`,
      savingsCredits: sweep.offsetOverrunCredits || sweep.sweptCredits,
      newForecastTotal: currentEac,
      affectedSceneIds: [
        ...args.calibration.underBudgetFinishedSceneIds,
        ...args.calibration.overrunSceneIds,
      ],
      impact: 'medium',
      actionLabel: `Sweep ${sweep.sweptCredits.toLocaleString()} cr Surplus`,
      applyPatch: {
        sceneSubBudgets: sweep.sceneSubBudgets,
        contingencyCredits: sweep.contingencyCredits,
      },
    })
  }

  // 5. Hybrid Multilanguage Savings Hint (when multiple languages configured)
  const extraLangs = Math.max(0, (args.targetLanguageCount ?? 1) - 1)
  if (extraLangs > 0 && args.videoQuality !== 'none' && args.rollup.totalShots > 0) {
    const activeUnit = args.videoQuality === 'final' ? finalUnit : draftUnit
    // Hybrid Cinema skips video regen on ~55% of shots (V.O., off-camera, pure action)
    const estHybridSavings = Math.round(args.rollup.totalShots * 0.55 * extraLangs * activeUnit)
    if (estHybridSavings >= 200) {
      recs.push({
        id: 'hybrid_multilanguage_dub',
        title: `Use 15s Hybrid Cinema for ${extraLangs} localized language stream${extraLangs === 1 ? '' : 's'}`,
        evidence: `Regenerating only on-camera dialogue shots while dubbing V.O. & action over 15s Master handles saves ~55% (${estHybridSavings.toLocaleString()} cr) vs full video regeneration.`,
        savingsCredits: estHybridSavings,
        newForecastTotal: Math.max(0, currentEac - estHybridSavings),
        affectedSceneIds: scenes.map((s) => s.sceneId),
        impact: 'high',
        actionLabel: 'Use Hybrid Cinema Preset',
        applyPatch: {},
      })
    }
  }

  // 6. Enable BYOK Media Keys (only if keys are configured)
  if (args.hasByokKeys && !args.byokExcludeMedia) {
    const remainingMedia = unfinishedScenes.reduce((sum, s) => sum + s.remainingForecastCredits, 0)
    const savings = Math.max(0, remainingMedia - byokMediaCredits(remainingMedia))
    if (savings >= 100) {
      recs.push({
        id: 'enable_byok_media',
        title: 'Route remaining stills & clips through your BYOK API keys',
        evidence: `You have BYOK provider keys configured. Switching remaining media to BYOK reduces platform charge to the 20% platform fee, saving ${savings.toLocaleString()} cr.`,
        savingsCredits: savings,
        newForecastTotal: Math.max(0, currentEac - savings),
        affectedSceneIds: unfinishedScenes.map((s) => s.sceneId),
        impact: 'high',
        actionLabel: 'Enable BYOK Media',
        applyPatch: { byokExcludeMedia: true },
      })
    }
  }

  return recs.sort((a, b) => b.savingsCredits - a.savingsCredits)
}

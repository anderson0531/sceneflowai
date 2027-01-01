/**
 * Empirical Budget Calibration Engine.
 *
 * After >= 2 completed scenes (or >= 25% of project shots on short projects),
 * compares observed per-scene spend & retake velocity against the initial
 * Blueprint estimate to produce:
 *  - Calibrated Estimate at Completion (EAC)
 *  - Retake Share of Overrun attribution
 *  - One-click remaining scene sub-budget re-baselining
 *  - One-click surplus sweep from finished under-budget scenes
 */

import type {
  BudgetRollup,
  BudgetSceneLine,
} from '@/lib/credits/productionBudgetManager'
import type { SceneSubBudgetOverride } from '@/lib/credits/sceneBudgetTypes'

export interface BudgetCalibrationReport {
  /** True once >= 2 scenes OR >= 25% of shots are completed. */
  calibrationAvailable: boolean
  completedSceneCount: number
  totalSceneCount: number
  shotCompletionRatio: number
  observedFrameIterations: number | null
  observedVideoIterations: number | null
  /** Ratio of actual credits spent on finished/in-progress shots vs. their planned allocation. */
  empiricalBurnMultiplier: number
  /** Total actual credits spent across all scenes so far. */
  actualSpentCredits: number
  /** Total retake credits spent across all scenes so far. */
  totalRetakeCredits: number
  /** Share (0..100%) of positive variance directly caused by unplanned retakes. */
  retakeShareOfOverrunPercent: number
  /** Forecasted remaining credits calibrated by observed burn velocity. */
  calibratedRemainingCredits: number
  /** Calibrated project Estimate at Completion (Actual + Calibrated Remaining + fixed overhead). */
  calibratedProjectEac: number
  /** Variance of calibrated EAC vs. current planned project budget (`masterCredits`). */
  calibratedVarianceCredits: number
  calibratedVariancePercent: number
  /** Unused credits available to sweep from finished under-budget scenes. */
  surplusCreditsAvailable: number
  overrunSceneIds: string[]
  underBudgetFinishedSceneIds: string[]
}

export function flattenRollupScenes(rollup: BudgetRollup): BudgetSceneLine[] {
  return rollup.chapters.flatMap((c) => c.scenes)
}

export function computeBudgetCalibration(args: {
  rollup: BudgetRollup
  creditsBudget?: number
  projectCreditsUsed?: number
  videoOn: boolean
}): BudgetCalibrationReport {
  const scenes = flattenRollupScenes(args.rollup)
  const totalSceneCount = scenes.length
  const completedScenes = scenes.filter((s) => s.finished)
  const completedSceneCount = completedScenes.length
  const shotCompletionRatio =
    args.rollup.totalShots > 0 ? args.rollup.completedShots / args.rollup.totalShots : 0

  const calibrationAvailable =
    totalSceneCount > 0 && (completedSceneCount >= 2 || shotCompletionRatio >= 0.25)

  // Compute empirical burn multiplier from completed scenes (or scenes with >= 50% progress)
  const sampleScenes =
    completedScenes.length > 0
      ? completedScenes
      : scenes.filter((s) => s.completionRatio >= 0.5 && s.actualCredits > 0)

  let sampleActual = 0
  let samplePlanned = 0
  for (const s of sampleScenes) {
    sampleActual += s.actualCredits
    samplePlanned += s.baselineCredits * Math.max(0.1, s.completionRatio)
  }

  const rawMultiplier =
    samplePlanned > 0 && sampleActual > 0 ? sampleActual / samplePlanned : 1
  // Clamp multiplier to sane producer bounds (0.65x .. 2.5x) so a single outlier doesn't explode forecasts
  const empiricalBurnMultiplier = Math.round(Math.min(2.5, Math.max(0.65, rawMultiplier)) * 100) / 100

  const actualSpentCredits = Math.max(
    args.rollup.totalActualCredits,
    Math.round(args.projectCreditsUsed ?? 0)
  )
  const totalRetakeCredits = args.rollup.totalRetakeCredits

  const rawRemaining = scenes.reduce((sum, s) => sum + s.remainingForecastCredits, 0)
  const calibratedRemainingCredits = calibrationAvailable
    ? Math.round(rawRemaining * empiricalBurnMultiplier)
    : rawRemaining

  const overheadCredits = Math.max(
    0,
    args.rollup.masterCredits - args.rollup.mediaCredits
  )
  const remainingOverhead = actualSpentCredits > 0 ? args.rollup.topazCredits : overheadCredits
  const calibratedProjectEac = actualSpentCredits + calibratedRemainingCredits + remainingOverhead

  const targetBudget =
    args.creditsBudget && args.creditsBudget > 0 ? args.creditsBudget : args.rollup.masterCredits
  const calibratedVarianceCredits = calibratedProjectEac - targetBudget
  const calibratedVariancePercent =
    targetBudget > 0 ? Math.round((calibratedVarianceCredits / targetBudget) * 100) : 0

  const positiveSceneOverrun = scenes.reduce(
    (sum, s) => sum + Math.max(0, s.varianceCredits),
    0
  )
  const retakeShareOfOverrunPercent =
    positiveSceneOverrun > 0
      ? Math.min(100, Math.round((totalRetakeCredits / positiveSceneOverrun) * 100))
      : totalRetakeCredits > 0
        ? 100
        : 0

  const overrunSceneIds = scenes
    .filter((s) => s.status === 'over_budget')
    .map((s) => s.sceneId)

  const underBudgetFinishedSceneIds: string[] = []
  let surplusCreditsAvailable = 0
  for (const s of completedScenes) {
    const surplus = s.subBudgetCredits - s.actualCredits
    if (surplus > 0) {
      surplusCreditsAvailable += surplus
      underBudgetFinishedSceneIds.push(s.sceneId)
    }
  }

  return {
    calibrationAvailable,
    completedSceneCount,
    totalSceneCount,
    shotCompletionRatio,
    observedFrameIterations: args.rollup.completedStillActual
      ? Math.round(args.rollup.completedStillActual * 100) / 100
      : null,
    observedVideoIterations:
      args.videoOn && args.rollup.completedClipActual
        ? Math.round(args.rollup.completedClipActual * 100) / 100
        : null,
    empiricalBurnMultiplier,
    actualSpentCredits,
    totalRetakeCredits,
    retakeShareOfOverrunPercent,
    calibratedRemainingCredits,
    calibratedProjectEac,
    calibratedVarianceCredits,
    calibratedVariancePercent,
    surplusCreditsAvailable,
    overrunSceneIds,
    underBudgetFinishedSceneIds,
  }
}

/**
 * Build a recalibrated `sceneSubBudgets` patch for unfinished scenes using the
 * observed empirical burn multiplier, while locking completed scenes' actuals cleanly.
 */
export function buildRecalibratedSceneSubBudgets(args: {
  rollup: BudgetRollup
  calibration: BudgetCalibrationReport
  existingOverrides?: Record<string, SceneSubBudgetOverride>
}): {
  sceneSubBudgets: Record<string, SceneSubBudgetOverride>
  frameIterations?: number
  videoIterations?: number
  newProjectBudget: number
} {
  const next: Record<string, SceneSubBudgetOverride> = {
    ...(args.existingOverrides || {}),
  }
  const scenes = flattenRollupScenes(args.rollup)
  const mult = args.calibration.empiricalBurnMultiplier

  for (const scene of scenes) {
    const prev = next[scene.sceneId] || {}
    if (scene.finished) {
      // Preserve finished scenes at their actual spent amount so remaining scenes carry true forecast
      next[scene.sceneId] = {
        ...prev,
        subBudgetCredits: scene.actualCredits,
      }
    } else {
      const calibratedRemaining = Math.round(scene.remainingForecastCredits * mult)
      const nextSub = Math.max(scene.actualCredits, scene.actualCredits + calibratedRemaining)
      next[scene.sceneId] = {
        ...prev,
        subBudgetCredits: nextSub,
      }
    }
  }

  const mediaTotal = Object.values(next).reduce(
    (sum, item) => sum + (item.subBudgetCredits ?? 0),
    0
  )
  const overhead = Math.max(0, args.rollup.masterCredits - args.rollup.mediaCredits)

  return {
    sceneSubBudgets: next,
    ...(args.calibration.observedFrameIterations !== null
      ? { frameIterations: Math.max(1, Math.min(5, args.calibration.observedFrameIterations)) }
      : {}),
    ...(args.calibration.observedVideoIterations !== null
      ? { videoIterations: Math.max(1, Math.min(5, args.calibration.observedVideoIterations)) }
      : {}),
    newProjectBudget: mediaTotal + overhead,
  }
}

/**
 * Sweep unused surplus from finished under-budget scenes to cover over-budget
 * scenes first, placing any leftover surplus into the Project Contingency Pool.
 */
export function buildSurplusSweepPatch(args: {
  rollup: BudgetRollup
  existingOverrides?: Record<string, SceneSubBudgetOverride>
  existingContingencyCredits?: number
}): {
  sceneSubBudgets: Record<string, SceneSubBudgetOverride>
  contingencyCredits: number
  sweptCredits: number
  offsetOverrunCredits: number
} {
  const next: Record<string, SceneSubBudgetOverride> = {
    ...(args.existingOverrides || {}),
  }
  const scenes = flattenRollupScenes(args.rollup)

  let pool = 0
  for (const scene of scenes) {
    if (!scene.finished) continue
    const surplus = scene.subBudgetCredits - scene.actualCredits
    if (surplus > 0) {
      pool += surplus
      next[scene.sceneId] = {
        ...(next[scene.sceneId] || {}),
        subBudgetCredits: scene.actualCredits,
      }
    }
  }

  const sweptCredits = pool
  let offsetOverrunCredits = 0

  // Offset over-budget scenes in order of largest overrun first
  const overScenes = scenes
    .filter((s) => s.varianceCredits > 0)
    .sort((a, b) => b.varianceCredits - a.varianceCredits)

  for (const scene of overScenes) {
    if (pool <= 0) break
    const grant = Math.min(pool, scene.varianceCredits)
    pool -= grant
    offsetOverrunCredits += grant
    next[scene.sceneId] = {
      ...(next[scene.sceneId] || {}),
      subBudgetCredits: scene.subBudgetCredits + grant,
    }
  }

  return {
    sceneSubBudgets: next,
    contingencyCredits: Math.max(0, Math.round((args.existingContingencyCredits ?? 0) + pool)),
    sweptCredits,
    offsetOverrunCredits,
  }
}

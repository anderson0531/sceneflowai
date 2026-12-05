import type {
  PreviousScores,
  SceneAnalysis,
  SceneRecommendation,
  ScoreCategory,
} from './types'
import {
  ALL_PRODUCTION_DIMENSION_WEIGHTS,
  PRODUCTION_ANALYSIS_PROFILES,
  type ProductionAnalysisProfile,
} from './contentProfiles'

/** Dimension weights across all 8 production profiles (each profile sums to 100). */
export const DIMENSION_WEIGHTS: Record<string, number> = {
  ...ALL_PRODUCTION_DIMENSION_WEIGHTS,
}

export const REAL_ESTATE_DEFAULT_CATEGORIES: ScoreCategory[] =
  PRODUCTION_ANALYSIS_PROFILES.real_estate_tour.categories.map((c) => ({
    name: c.name,
    score: 75,
    weight: c.weight,
  }))

export const DEFAULT_CATEGORIES: ScoreCategory[] =
  PRODUCTION_ANALYSIS_PROFILES.cinematic_drama.categories.map((c) => ({
    name: c.name,
    score: 70,
    weight: c.weight,
  }))

export function defaultCategoriesForProfile(profile?: ProductionAnalysisProfile): ScoreCategory[] {
  const target = profile ?? PRODUCTION_ANALYSIS_PROFILES.cinematic_drama
  const base = target.id === 'real_estate_tour' ? 75 : 70
  return target.categories.map((c) => ({
    name: c.name,
    score: base,
    weight: c.weight,
  }))
}

/** Diminishing deduction curve aligned with Blueprint AR so thorough polish notes never crater a solid scene. */
const SCENE_DEDUCTION_WEIGHTS = [1, 0.65, 0.4, 0.25, 0.15, 0.1] as const
const SCENE_DEDUCTION_TAIL = 0.05

const PRIORITY_DEFAULT_POINTS: Record<SceneRecommendation['priority'], { min: number; max: number; mid: number }> = {
  high: { min: 10, max: 15, mid: 12 },
  medium: { min: 5, max: 9, mid: 7 },
  low: { min: 1, max: 4, mid: 2 },
}

export function clampScore(n: number, min = 1, max = 100): number {
  if (!Number.isFinite(n)) return 70
  return Math.max(min, Math.min(max, Math.round(n)))
}

/**
 * Deterministically compute a calibrated scene score from its recommendations
 * using diminishing weights. Keeps thorough feedback fair and prevents raw
 * additive deductions from tanking a strong scene with minor polish items.
 */
export function computeDiminishingSceneScore(
  recommendations: SceneRecommendation[] | undefined,
  modelScore?: number
): number {
  const recs = Array.isArray(recommendations) ? recommendations.filter((r) => r?.text) : []
  if (recs.length === 0) {
    return typeof modelScore === 'number' && Number.isFinite(modelScore)
      ? clampScore(modelScore, 1, 100)
      : 92
  }

  const normalizedPoints = recs
    .map((rec) => {
      const band = PRIORITY_DEFAULT_POINTS[rec.priority] ?? PRIORITY_DEFAULT_POINTS.medium
      const raw =
        typeof rec.pointsDeducted === 'number' && Number.isFinite(rec.pointsDeducted)
          ? Math.max(1, Math.min(band.max, rec.pointsDeducted))
          : band.mid
      return raw
    })
    .sort((a, b) => b - a)

  const weightedLoss = normalizedPoints.reduce((sum, pts, idx) => {
    const w = idx < SCENE_DEDUCTION_WEIGHTS.length ? SCENE_DEDUCTION_WEIGHTS[idx] : SCENE_DEDUCTION_TAIL
    return sum + pts * w
  }, 0)

  const computed = clampScore(100 - weightedLoss, 15, 98)

  // If the model supplied an explicit calibrated score within a reasonable range
  // of the diminishing deduction score, blend lightly (75% deterministic / 25% model)
  // so genuine holistic craft nuances are respected without hallucinated drift.
  if (typeof modelScore === 'number' && Number.isFinite(modelScore)) {
    const clampedModel = clampScore(modelScore, 15, 100)
    if (Math.abs(clampedModel - computed) <= 18) {
      return clampScore(computed * 0.75 + clampedModel * 0.25, 15, 99)
    }
  }
  return computed
}

const ANCHOR_STRENGTH = 0.2
const MAX_DELTA = 15

/**
 * Anchors new dimensional scores toward the previous run so repeat analysis of
 * an unchanged script does not swing (the "slot machine" effect).
 * 20% previous + 80% new, clamped to +/-15 points per dimension.
 */
export function applyHysteresis(
  categories: ScoreCategory[],
  previousScores?: PreviousScores
): ScoreCategory[] {
  if (!previousScores?.categories?.length || !categories.length) return categories

  const previousByName = new Map(previousScores.categories.map((c) => [c.name, c.score]))

  return categories.map((cat) => {
    const prevScore = previousByName.get(cat.name)
    if (prevScore === undefined) return cat

    let anchored = Math.round(prevScore * ANCHOR_STRENGTH + cat.score * (1 - ANCHOR_STRENGTH))
    const delta = anchored - prevScore
    if (Math.abs(delta) > MAX_DELTA) {
      anchored = prevScore + (delta > 0 ? MAX_DELTA : -MAX_DELTA)
    }
    return { ...cat, score: anchored }
  })
}

/** Story-weighted average of scene scores, or null when weights are unusable. */
export function sceneWeightedScore(sceneAnalysis: SceneAnalysis[]): number | null {
  if (!sceneAnalysis?.length) return null

  let weightedTotal = 0
  let weightTotal = 0
  let allWeightsValid = true

  for (const scene of sceneAnalysis) {
    if (typeof scene.score === 'number' && typeof scene.storyWeight === 'number' && scene.storyWeight > 0) {
      weightedTotal += scene.score * scene.storyWeight
      weightTotal += scene.storyWeight
    } else {
      allWeightsValid = false
      break
    }
  }

  if (allWeightsValid && weightTotal > 0) {
    return Math.round(weightedTotal / weightTotal)
  }

  const scored = sceneAnalysis.filter((s) => typeof s.score === 'number')
  if (!scored.length) return null
  return Math.round(scored.reduce((sum, s) => sum + s.score, 0) / scored.length)
}

/** Weighted average of dimensional scores, used when scene scores are absent. */
export function dimensionalScore(categories: ScoreCategory[]): number | null {
  if (!categories?.length) return null
  let weightedSum = 0
  let totalWeight = 0
  for (const cat of categories) {
    const weight = DIMENSION_WEIGHTS[cat.name] || cat.weight || 0
    weightedSum += (cat.score ?? 70) * weight
    totalWeight += weight
  }
  return totalWeight > 0 ? Math.round(weightedSum / totalWeight) : null
}

const SCENE_BLEND_WEIGHT = 0.65
const DIMENSIONAL_BLEND_WEIGHT = 0.35

/**
 * Final overall score:
 * - When both per-scene analysis and cross-script dimensional synthesis exist,
 *   blend 65% scene-weighted quality + 35% dimensional synthesis so cross-scene
 *   structure, CTA, or learning-arc issues move the headline score and align
 *   with the displayed category chart.
 * - Falls back cleanly to scene-only or dimensional-only when one is absent,
 *   then applies the narration auto-cap.
 */
export function resolveOverallScore(input: {
  sceneAnalysis: SceneAnalysis[]
  categories: ScoreCategory[]
  autoScoreCap: number
}): {
  score: number
  basis: 'blended' | 'scene' | 'dimensional' | 'default'
  sceneScore: number | null
  dimensionalScore: number | null
} {
  const fromScenes = sceneWeightedScore(input.sceneAnalysis)
  const fromDimensions = dimensionalScore(input.categories)

  if (fromScenes !== null && fromDimensions !== null) {
    const blended = Math.round(
      fromScenes * SCENE_BLEND_WEIGHT + fromDimensions * DIMENSIONAL_BLEND_WEIGHT
    )
    return {
      score: Math.min(blended, input.autoScoreCap),
      basis: 'blended',
      sceneScore: fromScenes,
      dimensionalScore: fromDimensions,
    }
  }
  if (fromScenes !== null) {
    return {
      score: Math.min(fromScenes, input.autoScoreCap),
      basis: 'scene',
      sceneScore: fromScenes,
      dimensionalScore: null,
    }
  }
  if (fromDimensions !== null) {
    return {
      score: Math.min(fromDimensions, input.autoScoreCap),
      basis: 'dimensional',
      sceneScore: null,
      dimensionalScore: fromDimensions,
    }
  }
  return {
    score: Math.min(70, input.autoScoreCap),
    basis: 'default',
    sceneScore: null,
    dimensionalScore: null,
  }
}

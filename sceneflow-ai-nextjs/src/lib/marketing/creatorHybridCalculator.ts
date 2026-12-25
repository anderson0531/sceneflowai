/**
 * Pure economics estimator for the Interactive Creator Production Mix Dial on `/for/creators`.
 *
 * Uses SceneFlow's canonical Creator Studio (`1.35×` wholesale, `$0.01/cr` top-ups) unit rates:
 * - Live Studio / Interview A-Roll: $0.00 / finished minute (creator's own camera footage)
 * - Smart 4K Express Editorial Illustrations (80% 2K + 20% 4K, 1K draft retakes, 6s/shot): ~$1.00 / min
 * - Selective Full-Motion Clips (360p Draft w/ 20% retakes -> 1080p Upscale): ~$7.88 / min
 * - Shared orchestration overhead (script/AR QA, continuity refs, score, Cloud Run 4K master):
 *   ~$10.00 per 60 min (scales linearly with runtime; adds ~$5.50/60m Gemini TTS when faceless / livePct === 0).
 */

export type CreatorMixPresetId =
  | 'growing_hybrid'
  | 'showrunner_cut'
  | 'all_digital_4k'
  | 'flagship_hybrid'
  | 'full_motion'

export interface CreatorMixPreset {
  id: CreatorMixPresetId
  livePct: number
  expressPct: number
  motionPct: number
  recommendedTier: 'express' | 'studio'
  defaultDurationMin: 15 | 30 | 60
  targetViewsRange: string
}

export const CREATOR_MIX_PRESETS: readonly CreatorMixPreset[] = [
  {
    id: 'growing_hybrid',
    livePct: 50,
    expressPct: 45,
    motionPct: 5,
    recommendedTier: 'express',
    defaultDurationMin: 60,
    targetViewsRange: '10K–50K views/ep',
  },
  {
    id: 'showrunner_cut',
    livePct: 50,
    expressPct: 35,
    motionPct: 15,
    recommendedTier: 'studio',
    defaultDurationMin: 60,
    targetViewsRange: '100K–300K+ views/ep',
  },
  {
    id: 'all_digital_4k',
    livePct: 0,
    expressPct: 100,
    motionPct: 0,
    recommendedTier: 'express',
    defaultDurationMin: 60,
    targetViewsRange: 'Faceless Docs & Essays',
  },
  {
    id: 'flagship_hybrid',
    livePct: 50,
    expressPct: 25,
    motionPct: 25,
    recommendedTier: 'studio',
    defaultDurationMin: 60,
    targetViewsRange: 'Sponsor Specials + Dubs',
  },
  {
    id: 'full_motion',
    livePct: 0,
    expressPct: 0,
    motionPct: 100,
    recommendedTier: 'studio',
    defaultDurationMin: 15,
    targetViewsRange: 'Prestige Series / TV',
  },
] as const

export const CREATOR_UNIT_RATES_USD_PER_MIN = {
  liveStudio: 0,
  expressSmart4k: 1.0,
  fullMotionDraftUpscale: 7.88,
  baseOverheadPer60Min: 10.0,
  facelessTtsPer60Min: 5.5,
  smartTvRpmUsd: 5.0,
} as const

export interface CreatorMixEstimateInput {
  durationMinutes: number
  livePct: number
  expressPct: number
  motionPct: number
  /** Long-form / Smart TV RPM assumption (defaults to $5.00). */
  rpmUsd?: number
}

export interface CreatorMixEstimate {
  durationMinutes: number
  liveMinutes: number
  expressMinutes: number
  motionMinutes: number
  generatedVisualMinutes: number
  sceneFlowCostUsd: number
  sceneFlowCredits: number
  costPerFinishedMinUsd: number
  breakEvenViews: number
  traditionalLowUsd: number
  traditionalHighUsd: number
  savingsPct: number
  postProdHoursLabel: string
  recommendedTier: 'express' | 'studio'
}

export function normalizeMixPercentages(
  livePct: number,
  expressPct: number,
  motionPct: number
): { livePct: number; expressPct: number; motionPct: number } {
  const l = Math.max(0, Math.min(100, Math.round(livePct)))
  const m = Math.max(0, Math.min(100 - l, Math.round(motionPct)))
  const e = Math.max(0, 100 - l - m)
  return { livePct: l, expressPct: e, motionPct: m }
}

export function estimateCreatorHybridEpisode(input: CreatorMixEstimateInput): CreatorMixEstimate {
  const durationMinutes = Math.max(5, Math.min(120, Math.round(input.durationMinutes || 60)))
  const { livePct, expressPct, motionPct } = normalizeMixPercentages(
    input.livePct,
    input.expressPct,
    input.motionPct
  )
  const rpmUsd = Math.max(1, input.rpmUsd ?? CREATOR_UNIT_RATES_USD_PER_MIN.smartTvRpmUsd)

  const liveMinutes = Number(((durationMinutes * livePct) / 100).toFixed(1))
  const expressMinutes = Number(((durationMinutes * expressPct) / 100).toFixed(1))
  const motionMinutes = Number(((durationMinutes * motionPct) / 100).toFixed(1))
  const generatedVisualMinutes = Number((expressMinutes + motionMinutes).toFixed(1))

  const scale = durationMinutes / 60
  const overheadUsd = CREATOR_UNIT_RATES_USD_PER_MIN.baseOverheadPer60Min * scale
  // Only add full AI voiceover TTS when host isn't recording live studio A-roll
  const ttsFraction = livePct >= 25 ? 0 : (25 - livePct) / 25
  const ttsUsd = CREATOR_UNIT_RATES_USD_PER_MIN.facelessTtsPer60Min * scale * ttsFraction

  const rawUsd =
    overheadUsd +
    ttsUsd +
    expressMinutes * CREATOR_UNIT_RATES_USD_PER_MIN.expressSmart4k +
    motionMinutes * CREATOR_UNIT_RATES_USD_PER_MIN.fullMotionDraftUpscale

  const sceneFlowCostUsd = Math.max(1, Math.round(rawUsd))
  const sceneFlowCredits = sceneFlowCostUsd * 100
  const costPerFinishedMinUsd = Number((sceneFlowCostUsd / durationMinutes).toFixed(2))
  const breakEvenViews = Math.max(1000, Math.round((sceneFlowCostUsd / rpmUsd) * 1000))

  // Traditional freelance visual post-production (editor + stock licensing + motion graphics)
  // Scales conservatively from ~$45/generated min (stills/B-roll) up to ~$140/min (heavy motion)
  const motionWeight = generatedVisualMinutes > 0 ? motionMinutes / generatedVisualMinutes : 0
  const tradRateLow = 42 + motionWeight * 55
  const tradRateHigh = 95 + motionWeight * 115
  const traditionalLowUsd = Math.max(250, Math.round((generatedVisualMinutes * tradRateLow) / 50) * 50)
  const traditionalHighUsd = Math.max(
    traditionalLowUsd + 250,
    Math.round((generatedVisualMinutes * tradRateHigh) / 50) * 50
  )
  const tradMid = (traditionalLowUsd + traditionalHighUsd) / 2
  const savingsPct = Math.max(
    50,
    Math.min(97, Math.round(((tradMid - sceneFlowCostUsd) / tradMid) * 100))
  )

  let postProdHoursLabel = '2–4 hrs'
  if (durationMinutes <= 20) {
    postProdHoursLabel = motionMinutes >= 8 ? '1.5–3 hrs' : '1–2 hrs'
  } else if (motionMinutes >= 12 || generatedVisualMinutes >= 45) {
    postProdHoursLabel = '4–6 hrs'
  } else if (motionMinutes >= 6) {
    postProdHoursLabel = '3–5 hrs'
  } else {
    postProdHoursLabel = '2–3 hrs'
  }

  const recommendedTier: 'express' | 'studio' =
    motionPct >= 10 || sceneFlowCostUsd >= 90 ? 'studio' : 'express'

  return {
    durationMinutes,
    liveMinutes,
    expressMinutes,
    motionMinutes,
    generatedVisualMinutes,
    sceneFlowCostUsd,
    sceneFlowCredits,
    costPerFinishedMinUsd,
    breakEvenViews,
    traditionalLowUsd,
    traditionalHighUsd,
    savingsPct,
    postProdHoursLabel,
    recommendedTier,
  }
}

import { describe, expect, it } from 'vitest'
import {
  rollupProductionBudget,
  sceneIsFinished,
  type SceneActual,
} from '@/lib/credits/productionBudgetManager'
import {
  buildRecalibratedSceneSubBudgets,
  buildSurplusSweepPatch,
  computeBudgetCalibration,
  flattenRollupScenes,
} from '@/lib/credits/budgetCalibration'
import { generateSmartBudgetRecommendations } from '@/lib/credits/budgetOptimizer'
import type { SceneSpendActualRecord } from '@/lib/credits/sceneBudgetTypes'

function makeScene(
  id: string,
  title: string,
  shots: Array<{ id: string; label: string; stillAttempts: number; clipAttempts: number }>,
  chapterKey = 'act-1',
  chapterTitle = 'Act 1'
): SceneActual {
  return {
    sceneId: id,
    title,
    chapterKey,
    chapterTitle,
    shots,
  }
}

function makeLedgerRecord(partial: Partial<SceneSpendActualRecord>): SceneSpendActualRecord {
  return {
    totalCredits: partial.totalCredits ?? 0,
    baseCredits: partial.baseCredits ?? 0,
    retakeCredits: partial.retakeCredits ?? 0,
    retakeCount: partial.retakeCount ?? 0,
    byCategory: {
      stills: partial.byCategory?.stills ?? 0,
      clips: partial.byCategory?.clips ?? 0,
      audio: partial.byCategory?.audio ?? 0,
      render: partial.byCategory?.render ?? 0,
      localization: partial.byCategory?.localization ?? 0,
      other: partial.byCategory?.other ?? 0,
    },
    byResolution: partial.byResolution ?? {},
  }
}

describe('Scene-level rollup, post-scene calibration, and quantified optimizer', () => {
  it('evaluates sceneIsFinished cleanly in both stills-only and video modes', () => {
    const stillsOnlyScene = makeScene('scene-1', 'Scene 1', [
      { id: 's1-1', label: 'Shot 1', stillAttempts: 1, clipAttempts: 0 },
      { id: 's1-2', label: 'Shot 2', stillAttempts: 2, clipAttempts: 0 },
    ])
    expect(sceneIsFinished(stillsOnlyScene, false)).toBe(true)
    expect(sceneIsFinished(stillsOnlyScene, true)).toBe(false)

    const videoCompleteScene = makeScene('scene-2', 'Scene 2', [
      { id: 's2-1', label: 'Shot 1', stillAttempts: 1, clipAttempts: 1 },
      { id: 's2-2', label: 'Shot 2', stillAttempts: 1, clipAttempts: 2 },
    ])
    expect(sceneIsFinished(videoCompleteScene, true)).toBe(true)
  })

  it('uses ledger sceneSpendBySceneId when present and identifies retake overrun drivers', () => {
    const scenes: SceneActual[] = [
      makeScene('scene-1', 'Scene 1: Dialogue', [
        { id: 'b1', label: 'Close-up dialogue', stillAttempts: 1, clipAttempts: 3 },
        { id: 'b2', label: 'Reaction shot', stillAttempts: 1, clipAttempts: 2 },
      ]),
      makeScene('scene-2', 'Scene 2: Exterior Wide', [
        { id: 'b3', label: 'Wide establishing shot of city', stillAttempts: 0, clipAttempts: 0 },
        { id: 'b4', label: 'Aerial landscape establishing view', stillAttempts: 0, clipAttempts: 0 },
      ]),
    ]

    const rollup = rollupProductionBudget({
      scenes,
      frameIterations: 1,
      videoIterations: 1,
      frameUnit: 10,
      videoUnit: 200,
      topazCredits: 0,
      intelligenceCredits: 100,
      videoOn: true,
      segmentDurationSec: 8,
      sceneSpendBySceneId: {
        'scene-1': makeLedgerRecord({
          totalCredits: 1020,
          baseCredits: 420,
          retakeCredits: 600,
          retakeCount: 3,
          byCategory: { stills: 20, clips: 1000, audio: 0, render: 0, localization: 0, other: 0 },
        }),
      },
    })

    const flat = flattenRollupScenes(rollup)
    const s1 = flat.find((s) => s.sceneId === 'scene-1')!
    const s2 = flat.find((s) => s.sceneId === 'scene-2')!

    expect(s1.actualSource).toBe('ledger')
    expect(s1.actualCredits).toBe(1020)
    expect(s1.baseCredits).toBe(420)
    expect(s1.retakeCredits).toBe(600)
    expect(s1.retakeCount).toBe(3)
    expect(s1.subBudgetCredits).toBe(420)
    expect(s1.status).toBe('over_budget')
    expect(s1.overrunDriver).toBe('unplanned_retakes')

    expect(s2.actualSource).toBe('estimated_from_takes')
    expect(s2.actualCredits).toBe(0)
    expect(s2.remainingForecastCredits).toBe(420)
  })

  it('honors per-scene deliveryModeOverride (still_ken_burns) and explicit subBudgetCredits', () => {
    const scenes: SceneActual[] = [
      makeScene('scene-1', 'Scene 1: Establishing', [
        { id: 'b1', label: 'Wide establishing skyline', stillAttempts: 0, clipAttempts: 0 },
        { id: 'b2', label: 'Exterior view of tower', stillAttempts: 0, clipAttempts: 0 },
      ]),
      makeScene('scene-2', 'Scene 2: Hero Climax', [
        { id: 'b3', label: 'Hero leap', stillAttempts: 0, clipAttempts: 0 },
      ]),
    ]

    const rollup = rollupProductionBudget({
      scenes,
      frameIterations: 1,
      videoIterations: 1,
      frameUnit: 10,
      videoUnit: 250,
      topazCredits: 0,
      intelligenceCredits: 0,
      videoOn: true,
      segmentDurationSec: 8,
      sceneSubBudgets: {
        'scene-1': { deliveryModeOverride: 'still_ken_burns', videoQualityOverride: 'none' },
        'scene-2': { subBudgetCredits: 600 },
      },
    })

    const flat = flattenRollupScenes(rollup)
    const s1 = flat.find((s) => s.sceneId === 'scene-1')!
    const s2 = flat.find((s) => s.sceneId === 'scene-2')!

    // Still + Ken Burns zeroes clip cost: 2 shots * 10 cr = 20 cr
    expect(s1.subBudgetCredits).toBe(20)
    expect(s2.subBudgetCredits).toBe(600)
    expect(rollup.mediaCredits).toBe(620)
  })

  it('triggers budget calibration at >= 2 completed scenes OR >= 25% shot completion', () => {
    // 6-scene project with only 1 of 6 scenes complete (< 2 scenes and ~16.7% shots) -> NOT triggered
    const sixScenes: SceneActual[] = Array.from({ length: 6 }, (_, i) =>
      makeScene(`scene-${i + 1}`, `Scene ${i + 1}`, [
        { id: `s${i}-1`, label: 'Shot 1', stillAttempts: i === 0 ? 1 : 0, clipAttempts: i === 0 ? 1 : 0 },
        { id: `s${i}-2`, label: 'Shot 2', stillAttempts: i === 0 ? 1 : 0, clipAttempts: i === 0 ? 1 : 0 },
      ])
    )
    const rollup1 = rollupProductionBudget({
      scenes: sixScenes,
      frameIterations: 1,
      videoIterations: 1,
      frameUnit: 10,
      videoUnit: 200,
      topazCredits: 0,
      intelligenceCredits: 0,
      videoOn: true,
    })
    const cal1 = computeBudgetCalibration({ rollup: rollup1, videoOn: true })
    expect(cal1.completedSceneCount).toBe(1)
    expect(cal1.calibrationAvailable).toBe(false)

    // Complete Scene 2 as well -> >= 2 scenes complete -> calibration activates!
    sixScenes[1].shots[0].stillAttempts = 1
    sixScenes[1].shots[0].clipAttempts = 2
    sixScenes[1].shots[1].stillAttempts = 1
    sixScenes[1].shots[1].clipAttempts = 2

    const rollup2 = rollupProductionBudget({
      scenes: sixScenes,
      frameIterations: 1,
      videoIterations: 1,
      frameUnit: 10,
      videoUnit: 200,
      topazCredits: 0,
      intelligenceCredits: 0,
      videoOn: true,
    })
    const cal2 = computeBudgetCalibration({ rollup: rollup2, videoOn: true })
    expect(cal2.completedSceneCount).toBe(2)
    expect(cal2.calibrationAvailable).toBe(true)
    expect(cal2.empiricalBurnMultiplier).toBeGreaterThan(1)
    expect(cal2.calibratedProjectEac).toBeGreaterThan(rollup2.masterCredits)

    // Recalibrate remaining scenes patch scales unfinished scenes & locks completed scenes
    const recal = buildRecalibratedSceneSubBudgets({
      rollup: rollup2,
      calibration: cal2,
    })
    expect(recal.sceneSubBudgets['scene-1'].subBudgetCredits).toBe(420)
    expect(recal.sceneSubBudgets['scene-2'].subBudgetCredits).toBe(820)
    expect(recal.sceneSubBudgets['scene-3'].subBudgetCredits).toBeGreaterThan(420)
    expect(recal.newProjectBudget).toBeGreaterThan(rollup2.masterCredits)
  })

  it('sweeps surplus from finished under-budget scenes to offset overruns and fund contingency', () => {
    const scenes: SceneActual[] = [
      makeScene('scene-1', 'Scene 1 (Under)', [
        { id: 's1-1', label: 'Shot 1', stillAttempts: 1, clipAttempts: 1 },
      ]),
      makeScene('scene-2', 'Scene 2 (Over)', [
        { id: 's2-1', label: 'Shot 1', stillAttempts: 1, clipAttempts: 2 },
      ]),
    ]
    const rollup = rollupProductionBudget({
      scenes,
      frameIterations: 1,
      videoIterations: 1,
      frameUnit: 10,
      videoUnit: 200,
      topazCredits: 0,
      intelligenceCredits: 0,
      videoOn: true,
      sceneSubBudgets: {
        'scene-1': { subBudgetCredits: 600 }, // actual = 210 -> 390 cr surplus
        'scene-2': { subBudgetCredits: 250 }, // actual = 410 -> 160 cr overrun
      },
    })

    const cal = computeBudgetCalibration({ rollup, videoOn: true })
    expect(cal.surplusCreditsAvailable).toBe(390)
    expect(cal.underBudgetFinishedSceneIds).toEqual(['scene-1'])
    expect(cal.overrunSceneIds).toEqual(['scene-2'])

    const sweep = buildSurplusSweepPatch({ rollup })
    expect(sweep.sweptCredits).toBe(390)
    expect(sweep.offsetOverrunCredits).toBe(160)
    expect(sweep.contingencyCredits).toBe(230)
    expect(sweep.sceneSubBudgets['scene-1'].subBudgetCredits).toBe(210)
    expect(sweep.sceneSubBudgets['scene-2'].subBudgetCredits).toBe(410)
  })

  it('generates ranked, quantified 1-click optimization recommendations', () => {
    const scenes: SceneActual[] = [
      makeScene('scene-1', 'Scene 1: Completed Dialogue', [
        { id: 'b1', label: 'Dialogue shot', stillAttempts: 1, clipAttempts: 3 },
        { id: 'b2', label: 'Reaction shot', stillAttempts: 1, clipAttempts: 2 },
      ]),
      makeScene('scene-2', 'Scene 2: Establishing City', [
        { id: 'b3', label: 'Wide establishing skyline', stillAttempts: 0, clipAttempts: 0 },
        { id: 'b4', label: 'Aerial landscape establishing shot', stillAttempts: 0, clipAttempts: 0 },
      ]),
      makeScene('scene-3', 'Scene 3: Action Finale', [
        { id: 'b5', label: 'Car chase', stillAttempts: 0, clipAttempts: 0 },
        { id: 'b6', label: 'Close-up confrontation', stillAttempts: 0, clipAttempts: 0 },
      ]),
    ]

    const rollup = rollupProductionBudget({
      scenes,
      frameIterations: 1,
      videoIterations: 1.5,
      frameUnit: 10,
      videoUnit: 250,
      topazCredits: 800,
      intelligenceCredits: 100,
      videoOn: true,
      segmentDurationSec: 10,
    })
    const calibration = computeBudgetCalibration({ rollup, videoOn: true })

    const recs = generateSmartBudgetRecommendations({
      rollup,
      calibration,
      videoQuality: 'final',
      frameQuality: 'final',
      videoIterations: 1.5,
      frameIterations: 1,
      topazEnabled: true,
      byokExcludeMedia: false,
      hasByokKeys: true,
      segmentDurationSec: 10,
      targetLanguageCount: 3,
    })

    expect(recs.length).toBeGreaterThanOrEqual(4)
    const ids = recs.map((r) => r.id)
    expect(ids).toContain('draft_retake_shield')
    expect(ids).toContain('static_establishing_ken_burns')
    expect(ids).toContain('defer_topaz_upscale')
    expect(ids).toContain('enable_byok_media')
    expect(ids).toContain('hybrid_multilanguage_dub')

    // Sorted descending by savingsCredits
    for (let i = 1; i < recs.length; i += 1) {
      expect(recs[i - 1].savingsCredits).toBeGreaterThanOrEqual(recs[i].savingsCredits)
    }

    const kenBurnsRec = recs.find((r) => r.id === 'static_establishing_ken_burns')!
    expect(kenBurnsRec.affectedSceneIds).toEqual(['scene-2'])
    expect(kenBurnsRec.applyPatch.sceneSubBudgets?.['scene-2']?.deliveryModeOverride).toBe(
      'still_ken_burns'
    )
    expect(kenBurnsRec.newForecastTotal).toBeLessThan(calibration.calibratedProjectEac)
  })
})

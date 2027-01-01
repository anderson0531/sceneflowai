import { describe, expect, it, vi, beforeEach } from 'vitest'

vi.mock('@/lib/vertexai/gemini', () => ({
  generateText: vi.fn(),
}))

import { generateText } from '@/lib/vertexai/gemini'
import {
  buildMultilanguagePlan,
  classifyShotForLocalization,
  resolveMasterClipResolution,
} from '@/lib/streams/hybridShotClassifier'
import { translateSceneLocalizationBatch } from '@/lib/translation/scriptAdaptation'
import type { SceneProductionData, SceneSegment } from '@/components/vision/scene-production/types'
import type { SceneBeat } from '@/lib/script/segmentTypes'

function makeSegment(overrides: Partial<SceneSegment> & { segmentId: string }): SceneSegment {
  return {
    sequenceIndex: 0,
    startTime: 0,
    endTime: 15,
    status: 'COMPLETE',
    assetType: 'video',
    activeAssetUrl: `https://example.com/${overrides.segmentId}.mp4`,
    actualVideoDuration: 15,
    references: { characterIds: [], sceneRefIds: [], objectRefIds: [] },
    takes: [
      {
        id: `take-${overrides.segmentId}`,
        createdAt: '2026-01-01T00:00:00.000Z',
        assetUrl: `https://example.com/${overrides.segmentId}.mp4`,
        status: 'COMPLETE',
        durationSec: 15,
        resolution: '1080p',
      } as any,
    ],
    currentTakeId: `take-${overrides.segmentId}`,
    ...overrides,
  }
}

describe('classifyShotForLocalization', () => {
  it('classifies on-camera dialogue as regenerate under hybrid_cinema and double under budget_dub_only', () => {
    const beat: SceneBeat = {
      beatId: 'b1',
      sequenceIndex: 0,
      kind: 'dialogue',
      character: 'ELARA',
      line: 'We only get one chance to open the vault before sunrise.',
      durationSeconds: 15,
      beatDirection: {
        shotType: 'Medium close-up',
        castInFrame: ['ELARA'],
      },
    }
    const seg = makeSegment({ segmentId: 's1', beatId: 'b1' })

    const hybrid = classifyShotForLocalization({ beat, segment: seg, preset: 'hybrid_cinema' })
    expect(hybrid.classification).toBe('on_camera_dialogue')
    expect(hybrid.recommendedMethod).toBe('regenerate')

    const budget = classifyShotForLocalization({ beat, segment: seg, preset: 'budget_dub_only' })
    expect(budget.classification).toBe('on_camera_dialogue')
    expect(budget.recommendedMethod).toBe('double')
  })

  it('classifies off-screen / V.O. / Narrator / back-of-head dialogue as double', () => {
    const voBeat: SceneBeat = {
      beatId: 'b-vo',
      sequenceIndex: 1,
      kind: 'dialogue',
      character: 'MARCUS (V.O.)',
      line: 'No one knew what waited on the far side of the ridge.',
    }
    expect(
      classifyShotForLocalization({ beat: voBeat, preset: 'hybrid_cinema' })
    ).toMatchObject({
      classification: 'off_screen_or_vo_dialogue',
      recommendedMethod: 'double',
    })

    const backOfHeadBeat: SceneBeat = {
      beatId: 'b-rear',
      sequenceIndex: 2,
      kind: 'dialogue',
      character: 'ELARA',
      line: 'Stay close to the wall.',
      beatDirection: {
        shotType: 'Over-the-shoulder away, back of her head facing away',
      },
    }
    expect(
      classifyShotForLocalization({ beat: backOfHeadBeat, preset: 'hybrid_cinema' })
    ).toMatchObject({
      classification: 'off_screen_or_vo_dialogue',
      recommendedMethod: 'double',
    })
  })

  it('classifies signage/title shots as double by default and regenerate when includeSignageRegen is enabled', () => {
    const signageBeat: SceneBeat = {
      beatId: 'b-sign',
      sequenceIndex: 3,
      kind: 'action',
      actionDescription: 'Close-up on the neon storefront sign reading "OPEN 24 HOURS" in the rain.',
    }

    const withoutToggle = classifyShotForLocalization({
      beat: signageBeat,
      includeSignageRegen: false,
      preset: 'hybrid_cinema',
    })
    expect(withoutToggle.classification).toBe('signage_or_title')
    expect(withoutToggle.recommendedMethod).toBe('double')
    expect(withoutToggle.detectedSignage).toContain('OPEN 24 HOURS')

    const withToggle = classifyShotForLocalization({
      beat: signageBeat,
      includeSignageRegen: true,
      preset: 'hybrid_cinema',
    })
    expect(withToggle.classification).toBe('signage_or_title')
    expect(withToggle.recommendedMethod).toBe('regenerate')
  })

  it('classifies pure silent action shots and locked uploads as double', () => {
    const actionBeat: SceneBeat = {
      beatId: 'b-act',
      sequenceIndex: 4,
      kind: 'action',
      actionDescription: 'Wide establishing shot of misty pine forest at dawn.',
    }
    expect(classifyShotForLocalization({ beat: actionBeat })).toMatchObject({
      classification: 'pure_action_or_establishing',
      recommendedMethod: 'double',
      hasSpeech: false,
    })

    const uploadSeg = makeSegment({
      segmentId: 's-upload',
      generationType: 'UPLOAD' as any,
    })
    const dialBeat: SceneBeat = {
      beatId: 'b-up',
      sequenceIndex: 5,
      kind: 'dialogue',
      character: 'HOST',
      line: 'Welcome to the live studio.',
    }
    expect(
      classifyShotForLocalization({ beat: dialBeat, segment: uploadSeg })
    ).toMatchObject({
      classification: 'live_studio_or_upload_or_archival',
      recommendedMethod: 'double',
    })
  })
})

describe('buildMultilanguagePlan', () => {
  it('matches Master clip resolution, calculates hybrid savings, supports non-English Master, and respects missingOnly', () => {
    const scene = {
      id: 'scene-1',
      sceneNumber: 1,
      heading: 'INT. LAB - NIGHT',
      beats: [
        {
          beatId: 'b1',
          sequenceIndex: 0,
          kind: 'dialogue',
          character: 'ELARA',
          lineId: 'line-1',
          line: 'El reactor está estabilizado.',
          durationSeconds: 15,
          beatDirection: { shotType: 'Close-up', castInFrame: ['ELARA'] },
        },
        {
          beatId: 'b2',
          sequenceIndex: 1,
          kind: 'narration',
          character: 'NARRATOR',
          lineId: 'line-2',
          line: 'Afuera la tormenta crecía.',
          durationSeconds: 15,
        },
        {
          beatId: 'b3',
          sequenceIndex: 2,
          kind: 'action',
          actionDescription: 'Rain streaks across the observatory glass.',
          durationSeconds: 15,
        },
      ],
    }

    const seg1 = makeSegment({
      segmentId: 'seg-1',
      beatId: 'b1',
      sequenceIndex: 0,
      dialogueLineIds: ['line-1'],
      // English regen already exists — should be skipped when missingOnly=true!
      languageVersions: {
        en: {
          takes: [
            {
              id: 'en-take-1',
              createdAt: '2026-01-01T00:00:00.000Z',
              assetUrl: 'https://example.com/en-seg-1.mp4',
              status: 'COMPLETE',
            },
          ],
          currentTakeId: 'en-take-1',
        },
      },
    })
    const seg2 = makeSegment({
      segmentId: 'seg-2',
      beatId: 'b2',
      sequenceIndex: 1,
      dialogueLineIds: ['line-2'],
    })
    const seg3 = makeSegment({
      segmentId: 'seg-3',
      beatId: 'b3',
      sequenceIndex: 2,
    })

    const sceneProductions: Record<string, SceneProductionData> = {
      'scene-1': {
        isSegmented: true,
        targetSegmentDuration: 15,
        segments: [seg1, seg2, seg3],
      },
    }

    expect(resolveMasterClipResolution(seg1)).toBe('1080p')

    const plan = buildMultilanguagePlan({
      projectMetadata: { i18n: { sourceLocale: 'es' } },
      scenes: [scene],
      sceneProductions,
      // Include 'es' to verify Master is filtered out and 'en' + 'ja' stay!
      targetLanguages: ['es', 'en', 'ja'],
      preset: 'hybrid_cinema',
      resolutionPolicy: 'match_master',
      missingOnly: true,
      concurrency: 4,
    })

    expect(plan.masterLanguage).toBe('es')
    expect(plan.masterResolution).toBe('1080p')
    expect(plan.targetLanguages).toEqual(['en', 'ja'])
    expect(plan.totals.totalShots).toBe(3)
    expect(plan.totals.regenerateShotsPerLanguage).toBe(1)
    expect(plan.totals.dubSpeechShotsPerLanguage).toBe(1)
    expect(plan.totals.silentMasterShotsPerLanguage).toBe(1)
    // Only 'ja' needs video generation because 'en' already exists on seg-1!
    expect(plan.totals.pendingVideoGenerations).toBe(1)
    expect(plan.totals.uniqueDemucsStemsNeeded).toBe(1)
    // Hybrid savings vs full regeneration baseline (3 shots x 2 langs = 6 clips)
    expect(plan.credits.savingsCredits).toBeGreaterThan(0)
    expect(plan.credits.savingsPercent).toBeGreaterThan(50)
    expect(plan.scenes[0].shots[0].targetResolution).toBe('1080p')
    expect(plan.scenes[0].shots[2].needsDemucsStem).toBe(false)
    expect(plan.scenes[0].shots[2].needsDubTts).toBe(false)
  })
})

describe('translateSceneLocalizationBatch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('translates dialogue, narration, and signage in 1 structured JSON call and preserves cues', async () => {
    vi.mocked(generateText).mockResolvedValueOnce({
      text: JSON.stringify({
        heading: 'INT. LABORATORIO - NOCHE',
        narration: 'El reloj marcaba la medianoche.',
        dialogue: {
          'line-1': 'No podemos detenernos ahora.',
          'line-2': 'Escucha con atención antes de abrir esa puerta.',
        },
        signage: {
          'AUTHORIZED PERSONNEL ONLY': 'SOLO PERSONAL AUTORIZADO',
        },
      }),
      finishReason: 'STOP',
    } as any)

    const res = await translateSceneLocalizationBatch({
      sourceLanguage: 'en',
      targetLanguage: 'es',
      heading: 'INT. LAB - NIGHT',
      narration: 'The clock struck midnight.',
      dialogueLines: [
        { id: 'line-1', character: 'ELARA', text: '[urgent] We cannot stop now.', method: 'regenerate' },
        { id: 'line-2', character: 'MARCUS', text: 'Listen carefully before opening that door.', method: 'double' },
      ],
      signageTexts: ['AUTHORIZED PERSONNEL ONLY'],
    })

    expect(res).not.toBeNull()
    expect(vi.mocked(generateText)).toHaveBeenCalledTimes(1)
    expect(res!.heading).toBe('INT. LABORATORIO - NOCHE')
    expect(res!.dialogueById['line-1']).toBe('[urgent] No podemos detenernos ahora.')
    expect(res!.dialogueById['line-2']).toBe('Escucha con atención antes de abrir esa puerta.')
    expect(res!.signageByText['AUTHORIZED PERSONNEL ONLY']).toBe('SOLO PERSONAL AUTORIZADO')
  })

  it('fails over to workhorse model and returns null cleanly when both fail JSON parse', async () => {
    vi.mocked(generateText)
      .mockResolvedValueOnce({ text: 'NOT JSON AT ALL', finishReason: 'STOP' } as any)
      .mockRejectedValueOnce(new Error('429 quota'))

    const res = await translateSceneLocalizationBatch({
      sourceLanguage: 'en',
      targetLanguage: 'ja',
      dialogueLines: [{ id: 'line-1', text: 'Hello world.' }],
    })

    expect(res).toBeNull()
    expect(vi.mocked(generateText)).toHaveBeenCalledTimes(2)
  })
})

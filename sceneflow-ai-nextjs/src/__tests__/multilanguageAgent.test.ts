import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import {
  MULTILANG_AGENT_RUN_ID_PREFIX,
  assessLanguageCoverage,
  assessMultilanguageProjectReadiness,
  normalizeMultilanguageBatchList,
  runMultilanguageAgent,
} from '@/lib/production/multilanguageAgent'
import { useAgentRunStore } from '@/store/useAgentRunStore'
import { ensureLanguageStreamTranslations } from '@/lib/storyboard/playerTranslations.server'
import { translateWithVertexAI } from '@/lib/vertexai/translate'
import { translateAndAdaptTimedDialogue } from '@/lib/translation/scriptAdaptation'

vi.mock('@/lib/vertexai/translate', () => ({
  translateWithVertexAI: vi.fn(async ({ text, targetLanguage }: { text: string; targetLanguage: string }) => ({
    translatedText: `[${targetLanguage}] ${text}`,
  })),
}))

vi.mock('@/lib/translation/scriptAdaptation', () => ({
  translateAndAdaptTimedDialogue: vi.fn(
    async ({ sourceText, targetLanguage }: { sourceText: string; targetLanguage: string }) => ({
      translatedText: `[${targetLanguage}] ${sourceText}`,
    })
  ),
}))

function readSource(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), 'utf8')
}

const SAMPLE_SCENES = [
  {
    id: 'scene-0',
    imageUrl: 'https://cdn.example/s0.png',
    dialogue: [
      { lineId: 'l1', character: 'ALICE', line: 'Check the valve pressure.' },
      { lineId: 'l2', character: 'BOB', line: 'Holding steady at forty.' },
    ],
    dialogueAudio: {
      en: [
        { audioUrl: 'https://cdn.example/en-0-0.mp3' },
        { audioUrl: 'https://cdn.example/en-0-1.mp3' },
      ],
      es: [
        { audioUrl: 'https://cdn.example/es-0-0.mp3' },
        { audioUrl: 'https://cdn.example/es-0-1.mp3' },
      ],
      ja: [{ audioUrl: 'https://cdn.example/ja-0-0.mp3' }],
    },
    sceneNarrationCues: [
      {
        cueId: 'ncue-0-0',
        beatStart: 0,
        beatEnd: 0,
        speakerType: 'narrator',
        byLanguage: {
          en: { text: 'The turbine whines below.', audioUrl: 'https://cdn.example/en-cue-0.mp3' },
          es: { text: 'La turbina ruge abajo.', audioUrl: 'https://cdn.example/es-cue-0.mp3' },
        },
      },
    ],
  },
  {
    id: 'scene-1',
    beats: [{ beatId: 'b1', storyboardImageUrl: 'https://cdn.example/s1-b1.png', kind: 'dialogue', line: 'Move now.' }],
    dialogue: [{ lineId: 'l3', character: 'ALICE', line: 'Move now.' }],
    dialogueAudio: {
      en: [{ audioUrl: 'https://cdn.example/en-1-0.mp3' }],
      es: [{ audioUrl: 'https://cdn.example/es-1-0.mp3' }],
    },
  },
  {
    id: 'promo-1',
    isPromoScene: true,
    cinematicType: 'promo',
    dialogue: [{ lineId: 'p1', character: 'ALICE', line: 'Trailer line' }],
  },
]

describe('Multi-Language Agent assessment & normalization', () => {
  it('assesses baseline 4K/Pre-Vis, Full Motion clips, and excludes Promo scenes from story speech counts', () => {
    const readiness = assessMultilanguageProjectReadiness({
      scenes: SAMPLE_SCENES,
      sceneProductionState: {
        'scene-0': {
          isInitialized: true,
          segments: [
            { segmentId: 'seg-1', sequenceIndex: 0, startTime: 0, endTime: 5, status: 'COMPLETE', activeAssetUrl: 'https://cdn.example/clip1.mp4', assetType: 'video' },
            { segmentId: 'seg-2', sequenceIndex: 1, startTime: 5, endTime: 10, status: 'IDLE', activeAssetUrl: null },
          ],
        } as any,
      },
      streams: [{ id: 'stream-es', language: 'es', format: 'full-video', status: 'draft' }],
    })

    expect(readiness.totalStoryScenes).toBe(2)
    expect(readiness.promoSceneCount).toBe(1)
    expect(readiness.totalDialogueLines).toBe(3)
    expect(readiness.totalNarrationCues).toBe(1)
    expect(readiness.stillsReadyScenes).toBe(2)
    expect(readiness.clipsReadySegments).toBe(1)
    expect(readiness.totalSegments).toBe(2)
    expect(readiness.hasBaseline4KOrPreVis).toBe(true)
    expect(readiness.hasBaselineFullMotion).toBe(true)
    expect(readiness.recommendedMode).toBe('previs_dialogue_audio')
    expect(readiness.configuredLanguages).toEqual(expect.arrayContaining(['en', 'es', 'ja']))
  })

  it('computes ready, partial, and missing language coverage accurately', () => {
    const es = assessLanguageCoverage({ scenes: SAMPLE_SCENES, language: 'es' })
    expect(es.status).toBe('ready')
    expect(es.readyScenes).toBe(2)
    expect(es.missingDialogueLines).toBe(0)
    expect(es.missingNarrationCues).toBe(0)

    const ja = assessLanguageCoverage({ scenes: SAMPLE_SCENES, language: 'ja' })
    expect(ja.status).toBe('partial')
    expect(ja.readyScenes).toBe(0)
    expect(ja.missingDialogueLines).toBe(2) // scene-0 line 1 + scene-1 line 0
    expect(ja.missingNarrationCues).toBe(1)

    const ar = assessLanguageCoverage({ scenes: SAMPLE_SCENES, language: 'ar' })
    expect(ar.status).toBe('missing')
    expect(ar.missingDialogueLines).toBe(3)
    expect(ar.missingNarrationCues).toBe(1)
  })

  it('normalizes, ignores blank strings, and deduplicates multi-language selection batches', () => {
    expect(normalizeMultilanguageBatchList(['ES', 'es', 'ja', 'ar', '', '   '])).toEqual([
      'es',
      'ja',
      'ar',
    ])
  })
})

describe('runMultilanguageAgent execution', () => {
  beforeEach(() => {
    useAgentRunStore.setState({ runs: [] })
  })

  it('skips already-complete languages in missingOnly mode, registers drafts, and runs missing ones cleanly', async () => {
    const executeSpy = vi.fn(async ({ onSceneProgress }) => {
      onSceneProgress?.(1, 2)
      onSceneProgress?.(2, 2)
    })
    const postSpy = vi.fn(async () => {})
    const draftsSpy = vi.fn(async () => {})

    const res = await runMultilanguageAgent({
      projectId: 'proj-1',
      options: {
        languages: ['es', 'ja', 'ar'],
        mode: 'previs_dialogue_audio',
        missingOnly: true,
        includeNarrationCues: true,
        includeCaptionsAndLabels: true,
        autoCreateStreams: true,
        concurrencyProfile: 'safe',
      },
      callbacks: {
        getLatestScenes: () => SAMPLE_SCENES,
        getLatestStreams: () => [],
        ensureDraftStreams: draftsSpy,
        executeLanguageAudioPass: executeSpy,
        postProcessLanguage: postSpy,
      },
    })

    expect(draftsSpy).toHaveBeenCalledWith(['es', 'ja', 'ar'])
    // Spanish is already complete so skipped cleanly; Japanese and Arabic execute with regenerate: false
    expect(res.skippedLanguages).toEqual(['es'])
    expect(res.succeededLanguages).toEqual(['ja', 'ar'])
    expect(res.failedLanguages).toEqual([])
    expect(executeSpy).toHaveBeenCalledTimes(2)
    expect(executeSpy.mock.calls[0]?.[0]).toMatchObject({ language: 'ja', regenerate: false })
    expect(executeSpy.mock.calls[1]?.[0]).toMatchObject({ language: 'ar', regenerate: false })
    expect(postSpy).toHaveBeenCalledTimes(3)

    const run = useAgentRunStore
      .getState()
      .runs.find((r) => r.id === `${MULTILANG_AGENT_RUN_ID_PREFIX}-proj-1`)
    expect(run?.finished).toBe(true)
    expect(run?.tone).toBe('success')
    expect(run?.items.every((item) => item.status === 'done')).toBe(true)
  })

  it('isolates single-language errors so remaining languages continue', async () => {
    const executeSpy = vi.fn(async ({ language }: { language: string }) => {
      if (language === 'ja') throw new Error('TTS quota exceeded')
    })

    const res = await runMultilanguageAgent({
      projectId: 'proj-2',
      options: {
        languages: ['ja', 'ar'],
        mode: 'full_motion_dub',
        missingOnly: true,
        includeNarrationCues: true,
        includeCaptionsAndLabels: false,
        autoCreateStreams: false,
      },
      callbacks: {
        getLatestScenes: () => SAMPLE_SCENES,
        getLatestStreams: () => [],
        executeLanguageAudioPass: executeSpy,
      },
    })

    expect(res.failedLanguages).toEqual([{ language: 'ja', error: 'TTS quota exceeded' }])
    expect(res.succeededLanguages).toEqual(['ar'])
    const run = useAgentRunStore
      .getState()
      .runs.find((r) => r.id === `${MULTILANG_AGENT_RUN_ID_PREFIX}-proj-2`)
    expect(run?.tone).toBe('warning')
    expect(run?.items.find((i) => i.key === 'ja')?.status).toBe('error')
    expect(run?.items.find((i) => i.key === 'ar')?.status).toBe('done')
  })
})

describe('Incremental translation caching & source wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('reuses cached complete scene translations unless forceRetranslate is true', async () => {
    const project = {
      metadata: {
        visionPhase: {
          playerLabels: { es: { Scene: 'Escena' } },
          translations: {
            es: {
              0: {
                heading: 'Escena 1',
                dialogue: ['Comprueba la presión.', 'Estable en cuarenta.'],
              },
            },
          },
        },
      },
    }

    await ensureLanguageStreamTranslations(project, SAMPLE_SCENES as any, 'es', [0], {
      forceRetranslate: false,
    })
    expect(translateAndAdaptTimedDialogue).not.toHaveBeenCalled()
    expect(translateWithVertexAI).not.toHaveBeenCalled()

    await ensureLanguageStreamTranslations(project, SAMPLE_SCENES as any, 'es', [0], {
      forceRetranslate: true,
    })
    expect(translateAndAdaptTimedDialogue).toHaveBeenCalled()
  })

  it('verifies orchestrator, audio generator, and UI launch points for Multi-Language Agent', () => {
    const orchestrator = readSource('src/lib/sceneGeneration/expressOrchestrator.ts')
    expect(orchestrator).toContain('DEFAULT_BLUEPRINT_GEMINI_VOICE')
    expect(orchestrator).toContain('synthesizeCuesForLanguages')
    expect(orchestrator).toContain('skipExisting: !options.regenerate')
    expect(orchestrator).toContain('if (!options.regenerate && !sceneNeedsAudio(scene, language))')

    const generateAudio = readSource('src/lib/sceneGeneration/generateAudio.ts')
    expect(generateAudio).toContain('skipExisting = false')

    const cleanupAudio = readSource('src/lib/audio/cleanupAudio.ts')
    expect(cleanupAudio).toContain("'sceneNarrationCues'")

    const streamsMgr = readSource('src/components/production/ProductionStreamsManager.tsx')
    expect(streamsMgr).toContain('streams-open-multilang-agent-btn')
    expect(streamsMgr).toContain('Multi-Language Agent')

    const page = readSource('src/app/dashboard/workflow/vision/[projectId]/page.tsx')
    expect(page).toContain('header-multilang-agent-btn')
    expect(page).toContain('MultilanguageAgentDialog')
    expect(page).toContain('handleRunMultilanguageAgent')
  })

  it('matches Arabic dialogue audio by lineId/dialogueIndex when Scene Audio Agent wrote entries out of positional order and tolerates translation errors', async () => {
    const outOfOrderScenes = [
      {
        id: 'scene-ar',
        dialogue: [
          { lineId: 'ln_0', character: 'ALICE', line: 'First line.' },
          { lineId: 'ln_1', character: 'BOB', line: 'Second line... SCAD.' },
        ],
        dialogueAudio: {
          ar: [
            // Generated only line 1 via Scene Audio Agent first (sitting at index 0)
            { lineId: 'ln_1', dialogueIndex: 1, character: 'BOB', audioUrl: 'https://cdn.example/ar-1.mp3' },
          ],
        },
      },
    ]

    const arCoverage = assessLanguageCoverage({ scenes: outOfOrderScenes, language: 'ar' })
    expect(arCoverage.status).toBe('partial')
    expect(arCoverage.totalDialogueLines).toBe(2)
    expect(arCoverage.missingDialogueLines).toBe(1)

    vi.mocked(translateWithVertexAI).mockRejectedValueOnce(new Error('Transient translate failure'))
    const project = {
      metadata: {
        visionPhase: {
          translations: {
            ar: {
              0: {
                beatsByBeatId: { b1: { overlayText: 'تسمية توضيحية', overlayEdited: true } },
              },
            },
          },
        },
      },
    }

    await expect(
      ensureLanguageStreamTranslations(project, outOfOrderScenes as any, 'ar', [0], {
        forceRetranslate: true,
      })
    ).resolves.toBeUndefined()

    const savedSceneTrans = (project.metadata.visionPhase.translations as Record<string, any>).ar[0]
    expect(savedSceneTrans.dialogue).toHaveLength(2)
    expect(savedSceneTrans.beatsByBeatId).toEqual({
      b1: { overlayText: 'تسمية توضيحية', overlayEdited: true },
    })
  })
})

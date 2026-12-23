import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  analyzeSceneFor15sConsolidation,
  analyzeScriptFor15sConsolidation,
  build15sBeatConsolidationPromptBlock,
  countMinimumSpokenTurnsFor15s,
} from '@/lib/script/sceneBeatConsolidation'
import {
  build15sConsolidationRevisionGroups,
  runPreVisScenePreparation,
} from '@/lib/vision/prepareScenesForPreVis'
import type { SceneBeat } from '@/lib/script/segmentTypes'

function makeActionBeat(id: string, desc = 'Character shifts weight and scans the room.'): SceneBeat {
  return {
    beatId: id,
    order: 0,
    kind: 'action',
    actionDescription: desc,
  }
}

function makeDialogueBeat(id: string, character: string, line: string): SceneBeat {
  return {
    beatId: id,
    order: 0,
    kind: 'dialogue',
    character,
    line,
  }
}

describe('sceneBeatConsolidation', () => {
  it('respects alternating speakers and 26-word cap in countMinimumSpokenTurnsFor15s', () => {
    const alternating: SceneBeat[] = [
      makeDialogueBeat('b1', 'ELENA', '[calm] We need to move before dawn.'),
      makeActionBeat('b2'),
      makeDialogueBeat('b3', 'MARCUS', '[tense] The eastern gate is still watched.'),
      makeDialogueBeat('b4', 'ELENA', '[firm] Then we take the drainage tunnel.'),
    ]
    expect(countMinimumSpokenTurnsFor15s(alternating)).toBe(3)

    const sameSpeakerShortFragments: SceneBeat[] = [
      makeDialogueBeat('b1', 'ELENA', '[quiet] Look at the ledger again.'),
      makeActionBeat('b2', 'Elena taps the margin with her thumb.'),
      makeDialogueBeat('b3', 'ELENA', '[pointed] Every date after March was rewritten in fresh ink.'),
    ]
    // 5 words + 9 words = 14 <= 26 → can merge into 1 spoken beat
    expect(countMinimumSpokenTurnsFor15s(sameSpeakerShortFragments)).toBe(1)

    const sameSpeakerLongMonologue: SceneBeat[] = [
      makeDialogueBeat(
        'b1',
        'ELENA',
        '[urgent] We spent six months tracing every manifest through Rotterdam and Antwerp while the port authority looked straight past the duplicate manifests.'
      ),
      makeDialogueBeat(
        'b2',
        'ELENA',
        '[steady] If we hand this file to the tribunal tomorrow morning without a witness, they will bury it before noon.'
      ),
    ]
    // 22 + 20 = 42 > 26 → must remain 2 distinct spoken turns
    expect(countMinimumSpokenTurnsFor15s(sameSpeakerLongMonologue)).toBe(2)
  })

  it('computes 2/3 consolidated targets and prevents unnecessary >18-beat scene splits', () => {
    // 15-beat legacy scene: 6 alternating dialogue + 9 action
    const beats15: SceneBeat[] = []
    for (let i = 0; i < 6; i++) {
      beats15.push(makeActionBeat(`a${i}`))
      beats15.push(
        makeDialogueBeat(
          `d${i}`,
          i % 2 === 0 ? 'ELENA' : 'MARCUS',
          '[focused] Keep your voice low while we check the lock.'
        )
      )
    }
    beats15.push(makeActionBeat('a6'), makeActionBeat('a7'), makeActionBeat('a8'))

    const analysis15 = analyzeSceneFor15sConsolidation(
      { sceneNumber: 2, heading: 'INT. ARCHIVE - NIGHT', beats: beats15 },
      1
    )
    expect(analysis15.currentBeatCount).toBe(15)
    expect(analysis15.targetBeats).toBe(10)
    expect(analysis15.estimatedBeatsSaved).toBe(5)
    expect(analysis15.isCandidate).toBe(true)
    expect(analysis15.exceedsMaxBeatsPerScene).toBe(false)

    // 24-beat oversized legacy scene: 12 alternating dialogue + 12 action
    const beats24: SceneBeat[] = []
    for (let i = 0; i < 12; i++) {
      beats24.push(makeActionBeat(`oa${i}`))
      beats24.push(
        makeDialogueBeat(
          `od${i}`,
          i % 2 === 0 ? 'ELENA' : 'MARCUS',
          '[urgent] Check the ledger entry before the guards return.'
        )
      )
    }
    const analysis24 = analyzeSceneFor15sConsolidation(
      { sceneNumber: 3, heading: 'INT. VAULT - NIGHT', beats: beats24 },
      2
    )
    expect(analysis24.currentBeatCount).toBe(24)
    expect(analysis24.exceedsMaxBeatsPerScene).toBe(true)
    expect(analysis24.targetBeats).toBe(16) // <= 18 so scene stays whole without splitting
    expect(analysis24.estimatedBeatsSaved).toBe(8)
    expect(analysis24.isCandidate).toBe(true)
  })

  it('never targets below alternating speaker turn count and skips bookends / compact scenes', () => {
    const dialogueHeavy15: SceneBeat[] = []
    for (let i = 0; i < 13; i++) {
      dialogueHeavy15.push(
        makeDialogueBeat(
          `dh${i}`,
          i % 2 === 0 ? 'ELENA' : 'MARCUS',
          '[sharp] Answer the question directly.'
        )
      )
    }
    dialogueHeavy15.push(makeActionBeat('dha1'), makeActionBeat('dha2'))

    const heavy = analyzeSceneFor15sConsolidation(
      { sceneNumber: 4, heading: 'INT. INTERROGATION ROOM - DAY', beats: dialogueHeavy15 },
      3
    )
    expect(heavy.minSpokenTurns).toBe(13)
    expect(heavy.targetBeats).toBe(13)
    expect(heavy.estimatedBeatsSaved).toBe(2)

    const titleScene = analyzeSceneFor15sConsolidation(
      {
        sceneNumber: 1,
        heading: 'OPENING TITLE SEQUENCE',
        cinematicType: 'title',
        beats: Array.from({ length: 14 }, (_, i) => makeActionBeat(`t${i}`)),
      },
      0
    )
    expect(titleScene.isBookend).toBe(true)
    expect(titleScene.isCandidate).toBe(false)
    expect(titleScene.canConsolidate).toBe(false)

    const compactScene = analyzeSceneFor15sConsolidation(
      {
        sceneNumber: 5,
        heading: 'EXT. COURTYARD - DAWN',
        beats: Array.from({ length: 10 }, (_, i) => makeActionBeat(`c${i}`)),
      },
      4
    )
    expect(compactScene.isCandidate).toBe(false)
    expect(compactScene.canConsolidate).toBe(true)
  })

  it('summarizes script-wide 15s consolidation savings and builds targeted batch groups', () => {
    const scenes = [
      {
        sceneNumber: 1,
        heading: 'OPENING TITLE SEQUENCE',
        cinematicType: 'title',
        beats: Array.from({ length: 4 }, (_, i) => makeActionBeat(`t${i}`)),
      },
      {
        sceneNumber: 2,
        heading: 'INT. OFFICE - DAY',
        beats: Array.from({ length: 18 }, (_, i) => makeActionBeat(`s2_${i}`)),
      },
      {
        sceneNumber: 3,
        heading: 'EXT. HARBOR - NIGHT',
        beats: Array.from({ length: 10 }, (_, i) => makeActionBeat(`s3_${i}`)),
      },
      {
        sceneNumber: 4,
        heading: 'INT. WAREHOUSE - NIGHT',
        beats: Array.from({ length: 24 }, (_, i) => makeActionBeat(`s4_${i}`)),
      },
    ]

    const summary = analyzeScriptFor15sConsolidation(scenes)
    expect(summary.candidateCount).toBe(2)
    expect(summary.oversizedSceneCount).toBe(1)
    expect(summary.totalBeatsBefore).toBe(56)
    // Scene 2: 18 -> 12 (-6), Scene 4: 24 -> 16 (-8), Scenes 1 & 3 unchanged -> 42 total (-14)
    expect(summary.totalBeatsAfter).toBe(42)
    expect(summary.estimatedBeatsSaved).toBe(14)

    const groups = build15sConsolidationRevisionGroups(scenes, 'candidates')
    expect(groups.map((g) => g.sceneNumber)).toEqual([2, 4])
    expect(groups[1].selectedRecommendations[0].priority).toBe('high')
  })

  it('builds explicit consolidation prompt guidance relaxing the beat-count floor', () => {
    const block = build15sBeatConsolidationPromptBlock({
      currentBeatCount: 24,
      targetBeats: 16,
      maxBeats: 18,
    })
    expect(block).toContain('15-SECOND BEAT CONSOLIDATION MODE')
    expect(block).toContain('Do NOT preserve the legacy 24-beat count')
    expect(block).toContain('target ~16 beats')
    expect(block).toContain('at or under 18 beats')
    expect(block).toContain('ABSORB SPEAKER MICRO-ACTIONS INTO DIALOGUE BEATS')
    expect(block).toContain('NEVER MERGE DIFFERENT SPEAKERS')
  })

  it('forwards consolidateFor15s and upgrades light depth to moderate in runPreVisScenePreparation', async () => {
    const scenes = [
      {
        sceneNumber: 1,
        heading: 'INT. LAB - NIGHT',
        beats: Array.from({ length: 18 }, (_, i) => makeActionBeat(`l${i}`)),
      },
    ]
    const groups = build15sConsolidationRevisionGroups(scenes, 'candidates')
    const capturedBodies: Array<Record<string, unknown>> = []

    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBodies.push(JSON.parse(String(init?.body || '{}')))
      return new Response(
        JSON.stringify({
          success: true,
          revisedScene: {
            sceneNumber: 1,
            heading: 'INT. LAB - NIGHT',
            beats: Array.from({ length: 12 }, (_, i) => makeActionBeat(`l${i}`)),
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    })

    const onPersist = vi.fn(async () => ({ sceneCount: 1 }))
    const result = await runPreVisScenePreparation({
      projectId: 'proj-15s',
      sceneAnalysis: [],
      selectedKeys: new Set(),
      scriptScenes: scenes,
      explicitGroups: groups,
      revisionDepth: 'light',
      consolidateFor15s: true,
      onPersistRevisedScenes: onPersist,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })

    expect(result.revisedSceneCount).toBe(1)
    expect(capturedBodies).toHaveLength(1)
    expect(capturedBodies[0].consolidateFor15s).toBe(true)
    expect(capturedBodies[0].revisionDepth).toBe('moderate')
    expect(onPersist).toHaveBeenCalledTimes(1)
  })

  it('wires 15s Beat Consolidation cleanly into Scene Director route and modals', () => {
    const routeSrc = readFileSync(
      path.join(process.cwd(), 'src/app/api/vision/revise-scene/route.ts'),
      'utf8'
    )
    expect(routeSrc).toContain('consolidateFor15s')
    expect(routeSrc).toContain('build15sBeatConsolidationPromptBlock')
    expect(routeSrc).toContain('delete finalized.navigationSecondsPerBeat')

    const editorSrc = readFileSync(
      path.join(process.cwd(), 'src/components/vision/SceneEditorModalV2.tsx'),
      'utf8'
    )
    expect(editorSrc).toContain('15s Beat Consolidation')
    expect(editorSrc).not.toContain('(Omni 1.2 Flash)')
    expect(editorSrc).toContain('consolidateFor15s')
    expect(editorSrc).not.toContain('past 30 shots')
    expect(editorSrc).toContain('past {MAX_BEATS_PER_SCENE} shots')

    const reviewModalSrc = readFileSync(
      path.join(process.cwd(), 'src/components/vision/ScriptReviewModal.tsx'),
      'utf8'
    )
    expect(reviewModalSrc).toContain('build15sConsolidationRevisionGroups')
    expect(reviewModalSrc).toContain('Consolidate for 15s')
    expect(reviewModalSrc).toContain('Consolidate beats for 15s pacing')
  })

  it('bounds Scene Director DB context, total LLM deadline, and compact beatDirection preservation to avoid 300s 504 timeouts', async () => {
    const routeSrc = readFileSync(
      path.join(process.cwd(), 'src/app/api/vision/revise-scene/route.ts'),
      'utf8'
    )
    expect(routeSrc).toContain('REVISION_ROUTE_SOFT_DEADLINE_MS')
    expect(routeSrc).toContain('totalTimeoutMs: totalLlmBudgetMs')
    expect(routeSrc).toContain('REVISION_DB_CONTEXT_TIMEOUT_MS')
    expect(routeSrc).toContain('revisionThinkingLevel')
    expect(routeSrc).not.toContain('Project.findByPk(projectId)')

    const { finalizeStructuredRevisedScene } = await import(
      '@/lib/script/structuredSceneRevision'
    )
    const { getSceneBeats } = await import('@/lib/script/beatMigration')

    const originalScene = {
      heading: 'INT. SUBSTATION - NIGHT',
      beats: [
        {
          beatId: 'bt_keep',
          sequenceIndex: 0,
          kind: 'dialogue' as const,
          character: 'NADIA',
          line: '[tense] Hold the line.',
          voiceDirection: 'Low and steady under humming switchgear.',
          beatDirection: {
            castInFrame: ['NADIA'],
            shotType: 'Medium Close-Up',
            blocking: 'Nadia grips the red priority handset.',
            frozenMoment: 'Nadia pressing the red handset to her ear.',
            transition: 'CUT' as const,
          },
        },
      ],
    }

    // When the LLM omits beatDirection + voiceDirection on an unchanged kept beat,
    // moderate/light revisions preserve them verbatim instead of dropping them.
    const revised = finalizeStructuredRevisedScene(
      {
        beats: [
          {
            beatId: 'bt_keep',
            kind: 'dialogue',
            character: 'NADIA',
            line: '[tense] Hold the line.',
          },
        ],
      },
      originalScene,
      [],
      {},
      { revisionDepth: 'moderate' }
    )
    const [keptBeat] = getSceneBeats(revised)
    expect(keptBeat.beatDirection?.shotType).toBe('Medium Close-Up')
    expect(keptBeat.beatDirection?.frozenMoment).toBe('Nadia pressing the red handset to her ear.')
    expect(keptBeat.voiceDirection).toBe('Low and steady under humming switchgear.')
  })
})

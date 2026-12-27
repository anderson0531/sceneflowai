import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

import {
  formatScoreBiblePromptBlock,
  resolveFilmScoreBible,
} from '@/lib/audio/scoreBible'
import { repairTreatment } from '@/lib/treatment/validate'
import {
  createEmptyContinuityLedger,
  updateContinuityLedgerDeterministic,
} from '@/lib/script/continuityLedger'
import { extractBlueprintBeats } from '@/lib/script/sceneDecomposition'
import {
  applyShowVsTellAutoCap,
  countNarrationWordsInScene,
  resolveNarrationPolicy,
} from '@/lib/script/narrationPolicy'
import { applyBeatsToScene } from '@/lib/script/beatMigration'
import {
  ensureEstablishingShotsAcrossScenes,
  ensureSceneHasEstablishingShot,
  isBeatEstablishingShot,
} from '@/lib/script/establishingShots'
import { detectOpeningEstablishingShot } from '@/lib/script/filmingStyle'
import {
  applyBeatKeyframePlansToScene,
  buildFallbackBeatPlans,
} from '@/lib/intelligence/beat-sequence-planner-fallback'
import { deriveSegmentsFromBeats } from '@/lib/scene/deriveSegmentsFromBeats'
import { migrateProjectToSegmented } from '@/lib/script/migrateToSegmented'
import { compileLyriaSpottedPrompt } from '@/lib/audio/lyriaPromptAdapter'
import {
  buildLyria3SpottedPrompt,
  LYRIA_3_PRO_MODEL,
  selectLyriaModel,
} from '@/lib/audio/lyriaClient'
import { buildElevenLabsCompositionPlan } from '@/lib/audio/elevenLabsCompositionPlan'
import { resolveCueTransitionDefaults } from '@/lib/audio/loopingAudioSync'
import {
  buildMusicCueId,
  estimateProductionMusicCueDuration,
  parsePersistedMusicCues,
  planSceneMusicCues,
} from '@/lib/script/sceneMusicCues'
import { buildProductionMusicCueClips } from '@/lib/scene/productionMusicCues'
import { buildPacingPhilosophyBlock } from '@/lib/content/contentIntent'
import { buildBatchDigest } from '@/lib/script/audienceResonance/synthesisPass'
import { finalizeStructuredRevisedScene } from '@/lib/script/structuredSceneRevision'
import {
  buildStillDirectorSystemPrompt,
  buildStillDirectorUserPrompt,
} from '@/lib/intelligence/beat-still-director-fallback'
import { runShotDirectionChunks } from '@/lib/vision/shotDirectionBatch'
import {
  applyMusicCueDirection,
  buildMusicCueDirectorUserPrompt,
  parseMusicCueDirectionPatch,
} from '@/lib/intelligence/music-cue-director-fallback'
import type { SceneBeat, SceneMusicCue } from '@/lib/script/segmentTypes'

const ROOT = process.cwd()
const readSource = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

describe('SceneFlow Cinema Engine — Phase 1: Dramatic Data Spine & Establishing Shots', () => {
  it('preserves voiceFingerprint, opening_hook, and scoreBible through repairTreatment validation', () => {
    const parsed = repairTreatment({
      title: 'Iron Tide',
      logline: 'A harbor inspector uncovers a ghost manifest before dawn.',
      genre: 'Thriller',
      opening_hook: 'Fog swallows a dead freighter drifting straight at Pier 9.',
      character_descriptions: [
        {
          name: 'Elena Vance',
          role: 'protagonist',
          voiceFingerprint: 'Clipped naval cadence, terse questions, never repeats herself.',
          externalGoal: 'Expose the smuggled manifest before the tide turns.',
          internalNeed: 'Stop blaming herself for her brother’s disappearance.',
          fatalFlaw: 'Refuses backup even when cornered.',
        },
      ],
      scoreBible: {
        sonicPalette: 'muted chamber cello, cold analog sub-bass, distant brass swells',
        keyAndTempo: 'D minor, 72-88 BPM',
        emotionalProgression: 'sparse solo tension -> relentless pulse -> stark silence',
        silenceRule: 'Drop all score right before a betrayal lands.',
        leitmotifs: [
          {
            name: 'Elena Motif',
            subject: 'Elena Vance',
            instruments: 'solo cello',
            harmonicMood: 'taut unresolved minor ninth',
          },
        ],
      },
    })

    expect(parsed.character_descriptions?.[0]?.voiceFingerprint).toContain('Clipped naval cadence')
    expect(parsed.opening_hook).toContain('Pier 9')
    expect(parsed.scoreBible?.sonicPalette).toContain('chamber cello')
    expect(parsed.scoreBible?.leitmotifs?.[0]?.name).toBe('Elena Motif')
  })

  it('updates continuity ledger from actual SceneBeat fields across chunks', () => {
    const ledger = createEmptyContinuityLedger()
    const next = updateContinuityLedgerDeterministic(ledger, [
      {
        sceneNumber: 1,
        heading: 'INT. HARBOR ARCHIVE - NIGHT',
        characters: ['Elena Vance', 'Marcus Cole'],
        sceneMovements: [
          {
            index: 0,
            summary: 'Elena discovers the forged shipping manifest hidden behind the bulkhead.',
            beatStart: 0,
            beatEnd: 1,
          },
        ],
        beats: [
          {
            beatId: 'bt_1',
            sequenceIndex: 0,
            kind: 'action',
            actionDescription: 'Elena pries open the rusted locker with a brass marlinspike.',
            beatDirection: {
              frozenMoment: 'Elena kneels beside the open locker gripping the oil-stained manifest.',
              keyProps: ['Oil-stained manifest', 'Brass marlinspike'],
            },
          },
          {
            beatId: 'bt_2',
            sequenceIndex: 1,
            kind: 'dialogue',
            character: 'Elena Vance',
            line: '[tense] Marcus signed the customs seal himself.',
          },
        ],
      },
    ])

    expect(next.lastHeading).toBe('INT. HARBOR ARCHIVE - NIGHT')
    expect(next.sceneExitBaton).toContain('Marcus signed')
    expect(next.characterKnowledge['Elena Vance']).toContain('Marcus signed')
    expect(next.wardrobeAndPropState.some((entry) => entry.includes('Oil-stained manifest'))).toBe(true)
  })

  it('preserves Blueprint beat.intent alongside beat.synopsis', () => {
    const beats = extractBlueprintBeats({
      beats: [
        {
          title: 'The Forged Seal',
          intent: 'Shift polarity from trust to betrayal as Elena realizes Marcus is complicit.',
          synopsis: 'Elena inspects the archive ledger at midnight and spots Marcus’s signature.',
          minutes: 3,
        },
      ],
    })
    expect(beats).toHaveLength(1)
    expect(beats[0].intent).toContain('trust to betrayal')
    expect(beats[0].synopsis).toContain('archive ledger')
  })

  it('deduplicates mirrored narration words on beat-first scenes and exempts blueprintHasNarrator from auto-cap', () => {
    const rawScene = applyBeatsToScene(
      { heading: 'EXT. PIER - DAWN' },
      [
        {
          beatId: 'bt_n1',
          sequenceIndex: 0,
          kind: 'narration',
          character: 'NARRATOR',
          line: 'Every ship leaves a shadow on the water.',
        },
      ]
    )
    // applyBeatsToScene mirrors beat.line into BOTH scene.narration and scene.dialogue;
    // countNarrationWordsInScene must count those 8 words ONCE, not 24!
    expect(countNarrationWordsInScene(rawScene)).toBe(8)

    const policy = resolveNarrationPolicy({
      format: 'short-film',
      treatment: {
        character_descriptions: [{ name: 'Old Captain (Narrator)', role: 'narrator' }],
      },
    })
    expect(policy.blueprintHasNarrator).toBe(true)
    expect(applyShowVsTellAutoCap(60, policy).autoScoreCap).toBe(100)
  })

  it('fixes the inverted visual/action percentage formula in StoryboardAudienceResonancePanel', () => {
    const src = readSource('src/components/vision/storyboard-review/StoryboardAudienceResonancePanel.tsx')
    expect(src).toContain('Math.round(100 - data.showVsTellRatio)))')
    expect(src).toContain('% visual/action')
  })

  it('rejects Beat 0 Medium Two-Shot blocking as establishing, shifts music cues cleanly, and honors GlobalFilmingStyle policies', () => {
    const mediumBeat: SceneBeat = {
      beatId: 'bt_med',
      sequenceIndex: 0,
      kind: 'action',
      actionDescription: 'Elena slides the envelope across the coffee table toward Marcus.',
      beatDirection: {
        shotType: 'Medium Two-Shot',
        castInFrame: ['Elena', 'Marcus'],
      },
    }
    expect(isBeatEstablishingShot(mediumBeat, true)).toBe(false)

    const scene = {
      sceneNumber: 2,
      heading: 'INT. HARBOR DINER - NIGHT',
      beats: [
        mediumBeat,
        {
          beatId: 'bt_d1',
          sequenceIndex: 1,
          kind: 'dialogue' as const,
          character: 'Elena',
          line: '[cold] Open it.',
        },
      ],
      sceneMusicCues: [
        {
          cueId: 'cue-0-1',
          beatStart: 0,
          beatEnd: 1,
          description: 'Cinematic thriller score, ominous cello, slow tempo',
          intent: 'rising suspicion',
        },
      ],
    }

    const res = ensureSceneHasEstablishingShot(scene, { heading: 'EXT. DOCKS - NIGHT' }, 1)
    expect(res.injected).toBe(true)
    const nextBeats = res.scene.beats as SceneBeat[]
    expect(nextBeats[0].beatRole).toBe('establishing')
    expect(nextBeats).toHaveLength(3)

    // Music cue shifted cleanly by +1 with updated cueId instead of stretching across Beat 0
    const nextCues = res.scene.sceneMusicCues as SceneMusicCue[]
    expect(nextCues[0]).toMatchObject({
      cueId: buildMusicCueId(1, 2),
      beatStart: 1,
      beatEnd: 2,
    })

    // detectOpeningEstablishingShot reads beatRole & actionDescription
    expect(detectOpeningEstablishingShot(res.scene)).toBe(true)

    // GlobalFilmingStyle policy: minimal_in_media_res skips auto-injection
    const minimalRes = ensureEstablishingShotsAcrossScenes([scene], {
      policy: 'minimal_in_media_res',
    })
    expect(minimalRes.injectedCount).toBe(0)

    // GlobalFilmingStyle policy: first_visit_only skips repeat visits to the same location
    const revisit = ensureEstablishingShotsAcrossScenes(
      [
        {
          heading: 'INT. HARBOR DINER - DAY',
          beats: [{ beatId: 'a', sequenceIndex: 0, kind: 'dialogue', character: 'Elena', line: 'Hi.' }],
        },
        {
          heading: 'EXT. PIER - DAY',
          beats: [{ beatId: 'b', sequenceIndex: 0, kind: 'dialogue', character: 'Elena', line: 'Cold.' }],
        },
        {
          heading: 'INT. HARBOR DINER - NIGHT',
          beats: [{ beatId: 'c', sequenceIndex: 0, kind: 'dialogue', character: 'Elena', line: 'Back.' }],
        },
      ],
      { policy: 'first_visit_only' }
    )
    expect(revisit.injectedCount).toBe(2) // Diner (1st) + Pier (1st), NOT Diner (2nd)
  })

  it('preserves beatRole=establishing through keyframe planner, deriveSegmentsFromBeats, and migrateProjectToSegmented', () => {
    const estBeat: SceneBeat = {
      beatId: 'bt_est_0',
      sequenceIndex: 0,
      kind: 'action',
      beatRole: 'establishing',
      durationSeconds: 6,
      actionDescription: 'Wide establishing shot of the rain-swept harbor pier at dawn.',
      storyboardImageUrl: 'https://example.com/est.jpg',
      beatDirection: {
        shotType: 'Wide Establishing Shot',
        castInFrame: [],
      },
    }
    const dlgBeat: SceneBeat = {
      beatId: 'bt_dlg_1',
      sequenceIndex: 1,
      kind: 'dialogue',
      character: 'Elena',
      line: 'The manifest is gone.',
      lineId: 'ln_1',
      storyboardImageUrl: 'https://example.com/dlg.jpg',
      beatDirection: {
        shotType: 'Medium Close-Up',
        castInFrame: ['Elena'],
      },
    }
    const scene: Record<string, unknown> = {
      id: 'scene-1',
      sceneNumber: 1,
      heading: 'EXT. HARBOR PIER - DAWN',
      storyboardStatus: 'approved',
      beats: [estBeat, dlgBeat],
      dialogue: [{ id: 'ln_1', character: 'Elena', line: 'The manifest is gone.' }],
      sceneMusicCues: [
        {
          cueId: 'cue-0-1',
          beatStart: 0,
          beatEnd: 1,
          description: 'Cinematic thriller score, low cello drone, slow tempo',
          intent: 'cold harbor dread',
        },
      ],
    }

    const plans = buildFallbackBeatPlans({ scene, beats: [estBeat, dlgBeat], sceneNumber: 1 })
    expect(plans[0].beatRole).toBe('establishing')
    const plannedScene = applyBeatKeyframePlansToScene(scene, plans)
    expect((plannedScene.beats as SceneBeat[])[0].beatRole).toBe('establishing')

    const derived = deriveSegmentsFromBeats(plannedScene)
    expect(derived.segments[0].isEstablishingShot).toBe(true)
    expect(derived.segments[0].endTime - derived.segments[0].startTime).toBe(6)
    expect(derived.segments[0].generatedPrompt).toContain('cold harbor dread')
    expect(derived.segments[1].isEstablishingShot).toBeUndefined()

    const migrated = migrateProjectToSegmented({
      visionPhase: { script: { scenes: [scene] } },
    })
    const migratedSegs = migrated.metadata.visionPhase.script.scenes[0].segments
    expect(migratedSegs[0].isEstablishingShot).toBe(true)
    expect(migratedSegs[0].beatId).toBe('bt_est_0')
  })
})

describe('SceneFlow Cinema Engine — Phase 2: Composer Spotting Engine', () => {
  const thrillerBible = resolveFilmScoreBible({
    genre: 'Psychological Thriller',
    tone: 'Tense, moody',
    characters: [{ name: 'Elena Vance', role: 'protagonist' }],
  })

  it('compiles Lyria 3 Pro spotted [mm:ss] prompts grounded in the Score Bible and selects Pro model for multi-phase cues', () => {
    const prompt = buildLyria3SpottedPrompt({
      description: 'Cinematic thriller score, tense muted strings, slow tempo',
      generationSec: 28,
      scoreBible: thrillerBible,
      entry: 'swell',
      exit: 'hard',
      phases: [
        { beatOffset: 0, role: 'tension_bed', direction: 'sparse low cello pulse and sub-bass hum' },
        { beatOffset: 1, role: 'turn_swell', direction: 'rising dissonant strings swelling abruptly' },
      ],
    })

    expect(prompt).toContain('Create a 28-second instrumental film underscore')
    expect(prompt).toContain('[0:00-0:14]')
    expect(prompt).toContain('[0:14-0:28]')
    expect(prompt).toContain('Palette:')
    expect(prompt).toContain('abrupt hard stop into sudden silence')
    expect(selectLyriaModel(28, { hasSpottedPhases: true })).toBe(LYRIA_3_PRO_MODEL)
    expect(selectLyriaModel(28)).not.toBe(LYRIA_3_PRO_MODEL)
    expect(formatScoreBiblePromptBlock(thrillerBible)).toContain('FILM SCORE BIBLE')
  })

  it('builds exact millisecond ElevenLabs composition_plan with instrumental-only negative styles', () => {
    const plan = buildElevenLabsCompositionPlan({
      description: 'Cinematic thriller score, low cello and felt piano, slow tempo',
      durationSec: 24,
      scoreBible: thrillerBible,
      motif: 'Elena Vance Motif',
      entry: 'swell',
      exit: 'hard',
      phases: [
        { beatOffset: 0, role: 'tension_bed', direction: 'muted cello ostinato' },
        { beatOffset: 1, role: 'climax_hit', direction: 'brass swell and sudden silence cut' },
      ],
      beatDurationsSec: [10, 14],
    })

    expect(plan.negative_global_styles).toContain('vocals')
    expect(plan.negative_global_styles).toContain('lyrics')
    expect(plan.sections).toHaveLength(2)
    expect(plan.sections[0].duration_ms).toBe(10_000)
    expect(plan.sections[1].duration_ms).toBe(14_000)
    expect(plan.sections[0].duration_ms + plan.sections[1].duration_ms).toBe(24_000)
  })

  it('wires real entry/exit fade curves, J-cut pre-lap, L-cut tail overhang, and production segment cue durations', () => {
    expect(resolveCueTransitionDefaults('swell', 'hard')).toEqual({
      fadeInSec: 2.5,
      fadeOutSec: 0.05,
      preLapSec: 1.5,
      tailOverhangSec: 0,
    })
    expect(resolveCueTransitionDefaults('fade', 'tail')).toEqual({
      fadeInSec: 2.0,
      fadeOutSec: 2.5,
      preLapSec: 0,
      tailOverhangSec: 2.5,
    })

    const beats: SceneBeat[] = [
      { beatId: 'b0', sequenceIndex: 0, kind: 'action', actionDescription: 'Wide harbor.' },
      { beatId: 'b1', sequenceIndex: 1, kind: 'action', actionDescription: 'Door opens.' },
      { beatId: 'b2', sequenceIndex: 2, kind: 'dialogue', character: 'Elena', line: 'Who is there?' },
    ]
    const cues = planSceneMusicCues(
      [
        {
          beatStart: 1,
          beatEnd: 1,
          intent: 'sudden dread before the confrontation',
          motif: 'Elena Motif',
          description: 'Cinematic thriller score, ominous cello swell, slow tempo',
          entry: 'swell',
          exit: 'tail',
          phases: [
            { beatOffset: 0, role: 'turn_swell', direction: 'rising cello crescendo' },
          ],
        },
      ],
      beats
    )
    expect(cues[0].motif).toBe('Elena Motif')
    expect(cues[0].phases).toHaveLength(1)

    const scoredCue: SceneMusicCue = { ...cues[0], url: 'https://blob.example/cue.mp3', fileDuration: 30 }
    const segments = [
      { beatId: 'b0', sequenceIndex: 0, startTime: 0, endTime: 6 },
      { beatId: 'b1', sequenceIndex: 1, startTime: 6, endTime: 21 },
      { beatId: 'b2', sequenceIndex: 2, startTime: 21, endTime: 31 },
    ]

    const { totalSeconds, beatDurationsSec } = estimateProductionMusicCueDuration(
      scoredCue,
      beats,
      segments
    )
    // 15s segment + 1.5s swell pre-lap + 2.5s tail overhang = 19s
    expect(beatDurationsSec).toEqual([15])
    expect(totalSeconds).toBe(19)

    const clips = buildProductionMusicCueClips(
      { beats, sceneMusicCues: [scoredCue] },
      segments
    )
    expect(clips).toHaveLength(1)
    // J-cut pre-lap pulled startTime from 6 -> 4.5, L-cut overhang extended end from 21 -> 23.5 (duration 19s)
    expect(clips[0].startTime).toBe(4.5)
    expect(clips[0].duration).toBe(19)
    expect(clips[0].fadeInSec).toBe(2.5)
    expect(clips[0].fadeOutSec).toBe(2.5)
    expect(parsePersistedMusicCues([scoredCue], beats)[0].motif).toBe('Elena Motif')
  })
})

describe('SceneFlow Cinema Engine — Phase 3: Dramatic Writing & Closed-Loop AR', () => {
  it('enforces active friction, polarity turns, and contrast in fiction pacing philosophy', () => {
    const pacing = buildPacingPhilosophyBlock('fiction')
    expect(pacing).toContain('polarity')
    expect(pacing).toContain('subtext')
    expect(pacing).toContain('hard silence drops')
  })

  it('feeds scene arc turns, key dialogue lines, and music spotting evidence into AR Synthesis', () => {
    const digest = buildBatchDigest(
      [
        {
          sceneNumber: 1,
          sceneHeading: 'INT. HARBOR ARCHIVE - NIGHT',
          score: 78,
          pacing: 'moderate',
          tension: 'medium',
          characterDevelopment: 'moderate',
          visualPotential: 'high',
          notes: 'Strong reveal.',
          recommendations: [],
        },
      ],
      undefined,
      [
        {
          duration: 90,
          sceneMovements: [
            { index: 0, summary: 'Elena breaks into the archive.', beatStart: 0, beatEnd: 0 },
            { index: 1, summary: 'Elena discovers Marcus forged the seal.', beatStart: 1, beatEnd: 1 },
          ],
          beats: [
            { beatId: 'b0', sequenceIndex: 0, kind: 'action', actionDescription: 'Wide archive.' },
            { beatId: 'b1', sequenceIndex: 1, kind: 'dialogue', character: 'Elena', line: 'Marcus signed it.' },
          ],
          sceneMusicCues: [
            {
              cueId: 'cue-1-1',
              beatStart: 1,
              beatEnd: 1,
              intent: 'betrayal landing',
              description: 'Ominous cello',
              exit: 'hard',
            },
          ],
        },
      ]
    )

    expect(digest).toContain('Elena breaks into the archive')
    expect(digest).toContain('Marcus signed it.')
    expect(digest).toContain('[hard-cut silence]')
  })

  it('persists refreshed LLM musicCues during structured scene revision', () => {
    const currentScene = {
      heading: 'INT. ARCHIVE - NIGHT',
      beats: [
        { beatId: 'b0', sequenceIndex: 0, kind: 'action', actionDescription: 'Wide archive.' },
        { beatId: 'b1', sequenceIndex: 1, kind: 'dialogue', character: 'Elena', line: 'Who signed this?' },
      ],
    }
    const revised = finalizeStructuredRevisedScene(
      {
        beats: currentScene.beats,
        musicCues: [
          {
            beatStart: 1,
            beatEnd: 1,
            intent: 'stunned betrayal',
            motif: 'Elena Motif',
            description: 'Cinematic thriller score, stark solo cello, slow tempo',
            entry: 'swell',
            exit: 'hard',
          },
        ],
      },
      currentScene,
      [],
      {}
    )
    const cues = revised.sceneMusicCues as SceneMusicCue[]
    expect(cues).toHaveLength(1)
    expect(cues[0].intent).toBe('stunned betrayal')
    expect(cues[0].exit).toBe('hard')
    expect(cues[0].motif).toBe('Elena Motif')
  })

  it('wires closed-loop AR recommendations in SceneEditorModalV2 and Script-Wide Directives in ScriptReviewModal', () => {
    const editorSrc = readSource('src/components/vision/SceneEditorModalV2.tsx')
    expect(editorSrc).toContain('selectedRecommendations: activeSelectedRecs')
    expect(editorSrc).toContain("resolvedRevisionMode: 'recommendations' | 'hybrid' | 'instruction'")

    const modalSrc = readSource('src/components/vision/ScriptReviewModal.tsx')
    expect(modalSrc).toContain('Script-Wide Strategic Directives')
  })
})

describe('SceneFlow Cinema Engine — Phase 4: Score-Aware Cinematography', () => {
  it('removes stale 10s references from Still Director and threads active musicCue into Still Director prompts', async () => {
    const systemPrompt = buildStillDirectorSystemPrompt()
    expect(systemPrompt).not.toContain('10s clip')
    expect(systemPrompt).not.toContain('t=10s')
    expect(systemPrompt).toContain('SCORE-AWARE CINEMATOGRAPHY')

    const capturedRequests: any[] = []
    await runShotDirectionChunks({
      scene: {
        heading: 'INT. VAULT - NIGHT',
        beats: [
          {
            beatId: 'bt_0',
            sequenceIndex: 0,
            kind: 'action',
            actionDescription: 'Elena stares at the empty safe.',
          },
        ],
        sceneMusicCues: [
          {
            cueId: 'cue-0-0',
            beatStart: 0,
            beatEnd: 0,
            intent: 'cold shock before silence',
            motif: 'Elena Motif',
            description: 'Cinematic thriller score, low cello drone, slow tempo',
            entry: 'swell',
            exit: 'hard',
          },
        ],
      },
      direct: async (req) => {
        capturedRequests.push(req)
        return { usedAI: true, patches: [] }
      },
    })

    expect(capturedRequests).toHaveLength(1)
    expect(capturedRequests[0].beats[0].musicCue).toMatchObject({
      intent: 'cold shock before silence',
      motif: 'Elena Motif',
      isSilenceDrop: true,
    })

    const userPrompt = buildStillDirectorUserPrompt(capturedRequests[0])
    expect(userPrompt).toContain('SCORE / MUSIC CUE')
    expect(userPrompt).toContain('HARD SILENCE DROP AT CUT')
    expect(userPrompt).not.toContain('10s Clip')
  })

  it('feeds Film Score Bible, directed shot framing, SFX collision notes, and adjacent cues into Music Cue Director', () => {
    const bible = resolveFilmScoreBible({ genre: 'Sci-Fi', tone: 'Cold wonder' })
    const cue: SceneMusicCue = {
      cueId: 'cue-0-1',
      beatStart: 0,
      beatEnd: 1,
      description: 'Cinematic synth score, cold pads, slow tempo',
      intent: 'rising unease',
      entry: 'fade',
      exit: 'hard',
    }
    const beats: SceneBeat[] = [
      {
        beatId: 'b0',
        sequenceIndex: 0,
        kind: 'action',
        durationSeconds: 6,
        actionDescription: 'Airlock valve hisses open.',
        beatDirection: {
          shotType: 'Extreme Close-Up',
          cameraMovement: 'slow push-in',
          audioCue: 'pressurized airlock valve hiss',
          transition: 'CUT',
        },
      },
      {
        beatId: 'b1',
        sequenceIndex: 1,
        kind: 'dialogue',
        character: 'Aria',
        line: 'No oxygen readings.',
        beatDirection: {
          shotType: 'Medium Close-Up',
          cameraMovement: 'static lock-off',
        },
      },
    ]

    const prompt = buildMusicCueDirectorUserPrompt({
      mode: 'optimize',
      cue,
      beats,
      scene: { heading: 'INT. AIRLOCK - NIGHT', beats },
      scoreBible: bible,
      playSeconds: 18,
      adjacentCues: {
        next: {
          cueId: 'cue-2-2',
          beatStart: 2,
          beatEnd: 2,
          description: 'Cinematic pulse',
          intent: 'frantic escape',
          entry: 'hard',
        },
      },
    })

    expect(prompt).toContain('FILM SCORE BIBLE')
    expect(prompt).toContain('shot=Extreme Close-Up')
    expect(prompt).toContain('camera=slow push-in')
    expect(prompt).toContain('SFX="pressurized airlock valve hiss" (leave frequency room)')
    expect(prompt).toContain('Next cue (beats 3-3): intent="frantic escape"')

    const patch = parseMusicCueDirectionPatch({
      description: 'Cinematic sci-fi score, hollow analog pad, slow tempo',
      intent: 'suffocating dread',
      motif: 'Void Motif',
      entry: 'swell',
      exit: 'hard',
      phases: [
        { beatOffset: 0, role: 'tension_bed', direction: 'sub-bass drone leaving mid-high open' },
        { beatOffset: 1, role: 'silence_drop', direction: 'abrupt cut to silence' },
      ],
    })
    expect(patch?.motif).toBe('Void Motif')
    expect(patch?.phases).toHaveLength(2)

    const saved = applyMusicCueDirection(
      { beats, sceneMusicCues: [cue] },
      'cue-0-1',
      patch!
    )
    expect(saved.cue?.motif).toBe('Void Motif')
    expect(saved.cue?.exit).toBe('hard')
    expect(saved.cue?.phases).toHaveLength(2)
  })
})

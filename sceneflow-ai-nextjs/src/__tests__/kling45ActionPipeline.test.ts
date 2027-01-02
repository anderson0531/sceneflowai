import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  buildKlingVideoBody,
} from '@/lib/kling/klingDirectClient'
import {
  getKlingDefaultModel,
  getKlingDefaultQuality,
  isKlingAggregatorFallbackEnabled,
} from '@/lib/kling/config'
import {
  KLING_SINGLE_CLIP_MAX_SEC,
  resolveKlingApiModelName,
} from '@/lib/kling/types'
import {
  getAggregatorDiagnostics,
  isAggregatorEnabled,
} from '@/lib/aggregator/config'
import { evaluateKlingHiveResult } from '@/lib/moderation/klingSafetyGuard'
import {
  buildPromoteKlingTo1080pConfig,
  resolveVideoGeneration,
  SCENEFLOW_VIDEO_KLING_MODEL,
} from '@/lib/video/videoGenerationPolicy'
import { getKlingCreditsForGeneration } from '@/lib/credits/creditCosts'
import { resolveShotClipRoute } from '@/lib/video/resolveShotClipRoute'
import { buildConsolidatedTakeConfig } from '@/lib/vision/segmentConfigBuilder'
import { deriveSegmentsFromBeats } from '@/lib/scene/deriveSegmentsFromBeats'
import {
  compileBeatVideoPromptFromDirection,
  computeShotTemporalEnvelope,
} from '@/lib/scene/beatVideoPromptCompiler'
import { getSceneBeats } from '@/lib/script/beatMigration'
import { saveDirectorPatchToScenes } from '@/lib/vision/saveBeatDirection'
import {
  buildAudienceResonanceKlingActionCheck,
  buildKlingActionChoreographyTemplate,
  buildScriptKlingActionEscalationBlock,
  detectBeatKlingRecommendation,
  KLING_V45_SEPARATE_SCORE_AUDIO_GUARDRAIL,
} from '@/lib/script/klingActionDirectives'
import { buildBeatDirectionPromptBlock } from '@/lib/script/narrationPolicy'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import type { SceneSegment } from '@/components/vision/scene-production/types'

describe('Phase 1 — Direct Official Kling 4.5 API, 720p Default & Renderful Deprecation', () => {
  const envBackup = { ...process.env }

  beforeEach(() => {
    delete process.env.KLING_DEFAULT_MODEL
    delete process.env.KLING_MODEL_NAME
    delete process.env.KLING_DEFAULT_QUALITY
    delete process.env.KLING_V45_API_MODEL_NAME
    delete process.env.KLING_AGGREGATOR_FALLBACK_ENABLED
    delete process.env.VIDEO_AGGREGATOR_ENABLED
    delete process.env.VIDEO_AGGREGATOR_API_KEY
  })

  afterEach(() => {
    process.env = { ...envBackup }
  })

  it('defaults Direct Kling to kling-v4.5 (720p std) with 3–45s duration and 50k prompt limit', () => {
    expect(KLING_SINGLE_CLIP_MAX_SEC).toBe(45)
    expect(SCENEFLOW_VIDEO_KLING_MODEL).toBe('kling-v4.5')
    expect(getKlingDefaultModel()).toBe('kling-v4.5')
    expect(getKlingDefaultQuality()).toBe('std')
    expect(resolveKlingApiModelName('kling-v4.5')).toBe('kling-v4-5')

    const longChoreography = `${'Fast rooftop pursuit across neon ledges. '.repeat(90)}` // >3600 chars
    const { body, endpoint } = buildKlingVideoBody({
      prompt: longChoreography,
      duration: 30,
      startFrame: 'https://cdn.example.com/start.jpg',
      lastFrame: 'https://cdn.example.com/end.jpg',
    })

    expect(endpoint).toBe('image2video')
    expect(body.model_name).toBe('kling-v4-5')
    expect(body.duration).toBe('30')
    expect(body.mode).toBe('std') // Kling 4.5 keeps 720p default even with endFrame
    expect(body.sound).toBe('on')
    expect(String(body.prompt).length).toBeGreaterThan(3000)
    expect(String(body.prompt)).toContain(KLING_V45_SEPARATE_SCORE_AUDIO_GUARDRAIL)

    // Promote to 1080p Final ('pro') + 45s ceiling
    const promoted = buildKlingVideoBody({
      prompt: 'Continuous 45s stunt sequence. No musical score.',
      model_name: 'kling-v4.5',
      mode: 'pro',
      duration: 60, // clamps to 45
    })
    expect(promoted.body.mode).toBe('pro')
    expect(promoted.body.duration).toBe('45')
  })

  it('deprecates Renderful / video aggregator fallback by default', () => {
    process.env.VIDEO_AGGREGATOR_API_KEY = 'legacy-renderful-key'
    expect(isAggregatorEnabled()).toBe(false)
    expect(isKlingAggregatorFallbackEnabled()).toBe(false)
    const diag = getAggregatorDiagnostics()
    expect(diag.enabled).toBe(false)
    expect(diag.disabledReason).toBe('deprecated')
  })

  it('calibrates Hive safety guard for explicit Kling cinematic action while blocking deepfakes/gore/CSAM', () => {
    const cinematicFight = evaluateKlingHiveResult(
      {
        allowed: false,
        action: 'blocked',
        flaggedCategories: ['violence', 'weapon'],
        categoryScores: { violence: 0.78, weapon: 0.72 },
        highestScore: 0.78,
        threshold: 0.7,
        hiveClasses: [
          { class: 'violence', score: 0.78 },
          { class: 'weapon', score: 0.72 },
        ],
      },
      { allowCinematicAction: true }
    )
    expect(cinematicFight.blocked).toBe(false)

    const deepfake = evaluateKlingHiveResult(
      {
        allowed: true,
        action: 'allowed',
        flaggedCategories: [],
        categoryScores: {},
        highestScore: 0.8,
        threshold: 0.7,
        hiveClasses: [{ class: 'deepfake_face_swap', score: 0.8 }],
      },
      { allowCinematicAction: true }
    )
    expect(deepfake.blocked).toBe(true)
    expect(deepfake.categories).toContain('deepfake')

    const extremeGore = evaluateKlingHiveResult(
      {
        allowed: false,
        action: 'blocked',
        flaggedCategories: ['violence'],
        categoryScores: { violence: 0.98 },
        highestScore: 0.98,
        threshold: 0.7,
        hiveClasses: [{ class: 'violence', score: 0.98 }],
      },
      { allowCinematicAction: true }
    )
    expect(extremeGore.blocked).toBe(true)
  })

  it('defaults Creative Kling 4.5 to 720p std and promotes cleanly to 1080p pro with accurate credit scaling', () => {
    const draftPolicy = resolveVideoGeneration({ quality: 'draft', mode: 'creative' })
    expect(draftPolicy.videoProvider).toBe('kling')
    expect(draftPolicy.klingModel).toBe('kling-v4.5')
    expect(draftPolicy.klingQuality).toBe('std')
    expect(draftPolicy.resolution).toBe('720p')

    const promoted = buildPromoteKlingTo1080pConfig({
      mode: 'I2V',
      prompt: '30s chase',
      duration: 30,
      videoProvider: 'kling',
      klingModel: 'kling-v4.5',
      klingQuality: 'std',
      resolution: '720p',
    } as any)
    expect(promoted.klingQuality).toBe('pro')
    expect(promoted.resolution).toBe('1080p')
    expect(promoted.duration).toBe(30)

    const cr720 = getKlingCreditsForGeneration({
      model: 'kling-v4.5',
      quality: 'std',
      durationSeconds: 30,
    })
    const cr1080 = getKlingCreditsForGeneration({
      model: 'kling-v4.5',
      quality: 'pro',
      durationSeconds: 30,
    })
    expect(cr1080).toBeGreaterThan(cr720)
  })

  it('auto-routes Kling Action (30s) & Kling Creative beats inside Standard mixed-engine scenes', () => {
    const actionRoute = resolveShotClipRoute({
      requestedSourceMethod: 'auto',
      mode: 'standard',
      quality: 'draft',
      productionLane: 'kling_action',
      klingReason: 'kinetic_action',
      targetDurationSeconds: 30,
      shotType: 'Wide Tracking Shot',
      actionText: 'Elena sprints across rain-slicked rooftops dodging debris.',
      hasStartFrame: true,
      hasEndFrame: false,
      refCount: 2,
    })
    expect(actionRoute.recommendedProvider).toBe('kling')
    expect(actionRoute.recommendedKlingModel).toBe('kling-v4.5')
    expect(actionRoute.recommendedKlingQuality).toBe('std')
    expect(actionRoute.klingDurationSeconds).toBe(30)
    expect(actionRoute.archetype).toBe('kling_action_sequence')

    const beat: SceneBeat = {
      beatId: 'b-act-30',
      sequenceIndex: 0,
      kind: 'action',
      actionDescription: 'Elena leaps across rooftops in a continuous 30s pursuit.',
      beatDirection: {
        shotType: 'Wide Tracking Shot',
        castInFrame: ['Elena'],
        productionLane: 'kling_action',
        klingReason: 'kinetic_action',
        targetDurationSeconds: 30,
        policyCompliance: true, // should be bypassed for Kling beats
      },
    }

    const derived = deriveSegmentsFromBeats(
      { heading: 'EXT. ROOFTOPS - NIGHT', beats: [beat] },
      { requireApproved: false }
    )
    expect(derived.segments).toHaveLength(1)
    expect(Math.round(derived.segments[0]!.endTime - derived.segments[0]!.startTime)).toBe(30)

    const segment: SceneSegment = {
      ...derived.segments[0]!,
      startFrameUrl: 'https://cdn.example.com/rooftop-start.jpg',
    }
    const config = buildConsolidatedTakeConfig({
      segment,
      allSegments: [segment],
      sceneImageUrl: undefined,
      savedConfig: null,
      guideContext: {
        scene: { heading: 'EXT. ROOFTOPS - NIGHT', action: 'Elena flees across rooftops.' },
        fullScene: { heading: 'EXT. ROOFTOPS - NIGHT', beats: [beat] },
      },
      sourceMethod: 'auto',
      generationMode: 'standard',
      quality: 'draft',
    })
    expect(config.videoProvider).toBe('kling')
    expect(config.klingModel).toBe('kling-v4.5')
    expect(config.klingQuality).toBe('std')
    expect(config.resolution).toBe('720p')
    expect(config.duration).toBe(30)

    const env30 = computeShotTemporalEnvelope(30)
    expect(env30.totalSec).toBe(30)
    expect(env30.startEndSec).toBeGreaterThanOrEqual(6)
    expect(env30.actionEndSec).toBeGreaterThanOrEqual(25)

    const compiled = compileBeatVideoPromptFromDirection(beat, null, { durationSeconds: 30 })
    expect(compiled.prompt).toContain(KLING_V45_SEPARATE_SCORE_AUDIO_GUARDRAIL)
    expect(compiled.prompt).not.toContain('Wide-shot stability:')
  })
})

describe('Phase 2 — Bounded Inception, Beat Persistence, Choreography Templates & AR Checks', () => {
  it('preserves productionLane, klingReason, and targetDurationSeconds through beatMigration and saveBeatDirection', () => {
    const rawScene = {
      heading: 'EXT. ALLEY - NIGHT',
      beats: [
        {
          beatId: 'b-1',
          kind: 'action',
          actionDescription: 'Hand-to-hand alley pursuit.',
          beatDirection: {
            shotType: 'Wide Shot',
            productionLane: 'kling_action',
            klingReason: 'kinetic_action',
            targetDurationSeconds: 30,
          },
        },
      ],
    }
    const normalized = getSceneBeats(rawScene)
    expect(normalized[0]?.beatDirection?.productionLane).toBe('kling_action')
    expect(normalized[0]?.beatDirection?.klingReason).toBe('kinetic_action')
    expect(normalized[0]?.beatDirection?.targetDurationSeconds).toBe(30)

    const updatedScenes = saveDirectorPatchToScenes({
      scenes: [rawScene],
      sceneIdx: 0,
      beatId: 'b-1',
      patch: { shotType: 'Wide Tracking Shot' },
      referenceSelection: { source: 'auto', characterIds: [], objectRefIds: [] },
      productionLane: 'kling_creative',
      klingReason: 'policy_creative',
      targetDurationSeconds: 15,
      policyCompliance: true,
    })
    const savedBeat = getSceneBeats(updatedScenes[0] ?? {})[0]
    expect(savedBeat?.beatDirection?.productionLane).toBe('kling_creative')
    expect(savedBeat?.beatDirection?.klingReason).toBe('policy_creative')
    expect(savedBeat?.beatDirection?.targetDurationSeconds).toBe(15)
    expect(savedBeat?.beatDirection?.policyCompliance).toBeUndefined()
  })

  it('detects Kling Action vs Creative Policy recommendations and generates 3-phase 30s choreography', () => {
    expect(detectBeatKlingRecommendation('High-speed rooftop parkour pursuit across neon gaps').lane).toBe(
      'kling_action'
    )
    expect(detectBeatKlingRecommendation('Gunfire erupts in the hallway as he shoots back').lane).toBe(
      'kling_creative'
    )
    expect(detectBeatKlingRecommendation('Two old friends share quiet coffee by the window').lane).toBe(
      'standard_omni'
    )

    const scaffold = buildKlingActionChoreographyTemplate({
      durationSeconds: 30,
      subject: 'Elena',
      setting: 'rain-slicked rooftops',
    })
    expect(scaffold).toContain('Continuous 30s kinetic action choreography (Kling 4.5)')
    expect(scaffold).toContain('0–10s')
    expect(scaffold).toContain('22–30s')
    expect(scaffold).toContain('no background music')
  })

  it('injects bounded Kling 4.5 inception and AR checks only for appropriate formats', () => {
    const scriptBlock = buildScriptKlingActionEscalationBlock()
    expect(scriptBlock).toContain('kling_action')
    expect(scriptBlock).toContain('kling_creative')
    expect(scriptBlock).toContain('EXEMPT from the Google Vertex')

    const beatDirBlock = buildBeatDirectionPromptBlock({ compact: true })
    expect(beatDirBlock).toContain('productionLane')
    expect(beatDirBlock).toContain('targetDurationSeconds')

    const dramaArCheck = buildAudienceResonanceKlingActionCheck('cinematic_drama')
    expect(dramaArCheck).toContain('[Action / Kling 4.5]')
    expect(dramaArCheck).toContain('[Creative / Kling]')
    expect(buildAudienceResonanceKlingActionCheck('real_estate_tour')).toBe('')
    expect(buildAudienceResonanceKlingActionCheck('creator_podcast')).toBe('')
  })
})

import { readFileSync } from 'fs'
import { join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GEMINI_IMAGE_MODELS,
  getImagenModel,
  isDesignerGeminiImageModel,
  resolveDesignerGeminiImageModel,
  resolveVideoModel,
  VEO_MODELS,
} from '@/lib/config/modelConfig'
import { capPatchSize } from '@/lib/treatment/blueprintRevisionDiff'
import { finalizeGuidedRevise } from '@/lib/treatment/runGuidedRevise'
import { autoFixScript, runScriptQA } from '@/lib/script/qualityAssurance'
import { finalizeStructuredRevisedScene } from '@/lib/script/structuredSceneRevision'
import {
  parseReferenceAdherenceResponse,
  selectFullContinuityAuditPlates,
} from '@/lib/imagen/referenceAdherence'
import { resolveShotClipRoute } from '@/lib/video/resolveShotClipRoute'
import { buildConsolidatedTakeConfig } from '@/lib/vision/segmentConfigBuilder'
import {
  buildMethodSelectionContext,
  selectOptimalMethod,
} from '@/lib/vision/intelligentMethodSelection'
import {
  buildVideoDirectorSystemPrompt,
  buildVideoDirectorUserPrompt,
} from '@/lib/intelligence/beat-video-director-fallback'
import {
  runProductionAgent,
  type ProductionAgentDeps,
  type ProductionAgentShotDescriptor,
  type ProductionBuilderOptions,
} from '@/lib/production/runProductionAgent'
import { VIDEO_PROVIDER_CAPABILITIES } from '@/lib/video/videoGenerationPolicy'
import type { SceneSegment } from '@/components/vision/scene-production/types'

function readSource(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), 'utf8')
}

describe('Track A — Nano Banana 3 direct default promotion & instant rollback', () => {
  const origOverride = process.env.VERTEX_GEMINI_IMAGE_PRO_MODEL

  afterEach(() => {
    if (origOverride === undefined) {
      delete process.env.VERTEX_GEMINI_IMAGE_PRO_MODEL
    } else {
      process.env.VERTEX_GEMINI_IMAGE_PRO_MODEL = origOverride
    }
  })

  it('defaults Designer/Final stills to gemini-nano-banana-3 and supports instant env rollback', () => {
    delete process.env.VERTEX_GEMINI_IMAGE_PRO_MODEL
    expect(resolveDesignerGeminiImageModel()).toBe(GEMINI_IMAGE_MODELS.nanoBanana3)
    expect(getImagenModel('standard')).toBe(GEMINI_IMAGE_MODELS.nanoBanana3)
    expect(getImagenModel('fast')).toBe(GEMINI_IMAGE_MODELS.nanoBanana3)
    expect(isDesignerGeminiImageModel(GEMINI_IMAGE_MODELS.nanoBanana3)).toBe(true)

    process.env.VERTEX_GEMINI_IMAGE_DRAFT_MODEL = GEMINI_IMAGE_MODELS.flash
    expect(getImagenModel('fast')).toBe(GEMINI_IMAGE_MODELS.flash)
    delete process.env.VERTEX_GEMINI_IMAGE_DRAFT_MODEL

    process.env.VERTEX_GEMINI_IMAGE_PRO_MODEL = GEMINI_IMAGE_MODELS.pro
    expect(resolveDesignerGeminiImageModel()).toBe(GEMINI_IMAGE_MODELS.pro)
    expect(getImagenModel('standard')).toBe(GEMINI_IMAGE_MODELS.pro)
  })
})

describe('Track B — Phase 0 surgical data-wiring & pre-flight fixes', () => {
  it('caps blueprint character/scene/prop patch arrays at 12 instead of 8', () => {
    const tenChars = Array.from({ length: 10 }, (_, i) => ({ name: `Character ${i + 1}` }))
    const fourteenProps = Array.from({ length: 14 }, (_, i) => ({ name: `Prop ${i + 1}` }))
    const capped = capPatchSize({
      character_descriptions: tenChars,
      prop_descriptions: fourteenProps,
    })
    expect(capped.character_descriptions).toHaveLength(10)
    expect(capped.prop_descriptions).toHaveLength(12)
  })

  it('re-attaches continuityManifest during finalizeGuidedRevise when cast/locations/props change', () => {
    const rawVariant = {
      title: 'Test Film',
      character_descriptions: [{ name: 'Elena Vance', role: 'protagonist' }],
      scene_descriptions: [{ name: 'Old Pier', description: 'Misty wooden pier' }],
      prop_descriptions: [{ name: 'Brass Compass', description: 'Cracked dial' }],
      beats: [{ title: 'Act 1', synopsis: 'Opening', estimated_minutes: 5 }],
    }
    const result = finalizeGuidedRevise(
      {
        rawVariant,
        preservedCharacterAssets: {},
        variant: rawVariant,
        intentText: 'Add new supporting detective',
        selectedRecs: [],
        contentIntent: 'fiction',
      },
      {
        primaryGoal: 'Add supporting detective',
        sectionsToUpdate: ['characters'],
        crossSectionDependencies: [],
        preserveConstraints: [],
        coherenceActions: [],
      },
      {
        character_descriptions: [
          { name: 'Elena Vance', role: 'protagonist' },
          { name: 'Marcus Cole', role: 'supporting', voiceFingerprint: 'Clipped, dry baritone' },
        ],
      }
    )

    const manifest = result.patch.continuityManifest as {
      characters: Array<{ canonicalId: string; name: string; voiceFingerprint?: string }>
    }
    expect(manifest).toBeDefined()
    expect(manifest.characters).toHaveLength(2)
    expect(manifest.characters[1].canonicalId).toBe('char_02')
    expect(manifest.characters[1].voiceFingerprint).toBe('Clipped, dry baritone')
  })

  it('mirrors autoFixScript character name & emotion-tag fixes onto structured scene.beats[]', () => {
    const scenes = [
      {
        heading: 'INT. STUDY - NIGHT',
        visualDescription: 'A dimly lit oak study.',
        action: 'Dr. Ben Anderson sets down the envelope.',
        dialogue: [{ character: "Dr. Ben Anderson (CONT'D)", line: 'We cannot wait until morning.' }],
        beats: [
          {
            beatId: 'b-0',
            kind: 'action',
            actionDescription: 'Wide establishing shot of the oak study at night.',
            beatDirection: { shotType: 'Wide Establishing Shot', castInFrame: [] },
          },
          {
            beatId: 'b-1',
            kind: 'dialogue',
            character: "Dr. Ben Anderson (CONT'D)",
            line: 'We cannot wait until morning.',
            beatDirection: { castInFrame: ["Dr. Ben Anderson (CONT'D)"] },
          },
        ],
      },
    ]
    const approved = [{ id: 'char-ben', name: 'Dr. Ben Anderson' }]
    const qa = runScriptQA(scenes as any, approved)
    const { scenes: fixed, fixedCount } = autoFixScript(scenes as any, approved, qa)

    const fixedDialogueBeat = (fixed[0].beats as any[])?.find((b) => b.kind === 'dialogue')
    expect(fixedCount).toBeGreaterThanOrEqual(2)
    expect(fixed[0].dialogue?.[0].character).toBe('Dr. Ben Anderson')
    expect(fixed[0].dialogue?.[0].line).toMatch(/^\[neutral\]/)
    expect(fixedDialogueBeat.character).toBe('Dr. Ben Anderson')
    expect(fixedDialogueBeat.characterId).toBe('char-ben')
    expect(fixedDialogueBeat.line).toMatch(/^\[neutral\]/)
    expect(fixedDialogueBeat.beatDirection.castInFrame).toEqual(['Dr. Ben Anderson'])
  })

  it('skips falsely restamping sceneDirection contentHash when skipDirectionHash is true', () => {
    const currentScene = {
      heading: 'INT. GARAGE - NIGHT',
      action: 'Old action.',
      dialogue: [],
      sceneDirection: {
        basedOnContentHash: 'stale-original-hash',
        camera: { shots: ['Wide Shot'] },
      },
      beats: [{ beatId: 'b1', kind: 'action', actionDescription: 'Old action.' }],
    }
    const revised = finalizeStructuredRevisedScene(
      {
        beats: [
          {
            beatId: 'b1',
            kind: 'action',
            actionDescription: 'Completely new garage explosion and rescue.',
          },
        ],
      },
      currentScene,
      [],
      { characters: [] },
      { revisionDepth: 'moderate', skipDirectionHash: true }
    )
    expect((revised.sceneDirection as any)?.basedOnContentHash).toBe('stale-original-hash')
  })

  it('wires all upstream data-wiring and pre-flight linter hooks across script/still routes', () => {
    expect(readSource('src/app/api/ideation/film-treatment/route.ts')).toContain('voiceFingerprint')
    expect(readSource('src/app/api/treatment/refine/route.ts')).toContain('eraOrAge')
    expect(readSource('src/lib/script/audienceResonance/persistReview.ts')).toContain(
      'formatAudienceDefinitionForPrompt'
    )
    expect(readSource('src/app/api/vision/generate-script-v2/route.ts')).toContain(
      'BLUEPRINT LOCATIONS & KEY PROPS'
    )
    expect(readSource('src/app/api/vision/revise-scene/route.ts')).toContain(
      'BOUND PROJECT LOCATIONS & KEY PROPS'
    )
    expect(readSource('src/app/api/scene/generate-image/route.ts')).toContain(
      'lintShotPromptConsistency'
    )
    expect(readSource('src/app/api/production/generate-segment-frames/route.ts')).toContain(
      'lintShotPromptConsistency'
    )
  })
})

describe('Track C — Phase 1B async non-blocking VLM still continuity auto-flagger', () => {
  it('selects up to 3 identities, wardrobe, location, held/picture props, and preceding frame while dropping furniture', () => {
    const plates = selectFullContinuityAuditPlates({
      identities: [
        { name: 'Elena', imageUrl: 'https://cdn.example.com/elena.jpg' },
        { name: 'Marcus', imageUrl: 'https://cdn.example.com/marcus.jpg' },
        { name: 'Sora', imageUrl: 'https://cdn.example.com/sora.jpg' },
        { name: 'Extra', imageUrl: 'https://cdn.example.com/extra.jpg' },
      ],
      wardrobes: [{ name: 'Elena wardrobe', imageUrl: 'https://cdn.example.com/elena-coat.jpg' }],
      locations: [{ name: 'Freight Tunnel', imageUrl: 'https://cdn.example.com/tunnel.jpg' }],
      objects: [
        {
          name: 'Oak Desk',
          description: 'Heavy oak desk in the corner',
          imageUrl: 'https://cdn.example.com/desk.jpg',
        },
        {
          name: 'Framed Photo of Sarah',
          description: 'Vintage family photograph in silver frame',
          imageUrl: 'https://cdn.example.com/photo.jpg',
        },
      ],
      precedingFrameUrl: 'https://cdn.example.com/prev-beat.jpg',
    })

    expect(plates.filter((p) => p.role === 'identity')).toHaveLength(3)
    expect(plates.some((p) => p.role === 'wardrobe')).toBe(true)
    expect(plates.some((p) => p.role === 'location')).toBe(true)
    expect(plates.some((p) => p.role === 'picture')).toBe(true)
    expect(plates.some((p) => p.role === 'preceding')).toBe(true)
    expect(plates.some((p) => p.name === 'Oak Desk')).toBe(false)
  })

  it('parses structured defectCategory, recommendedRepair, and frameEditInstruction when present', () => {
    const parsed = parseReferenceAdherenceResponse({
      band: 'drift',
      reason: 'Elena is wearing a red sweater instead of her charcoal trench coat.',
      defectCategory: 'wardrobe_drift',
      recommendedRepair: 'inpaint_mask',
      frameEditInstruction: 'Change Elena sweater to her dark charcoal wool trench coat.',
    })
    expect(parsed).toEqual({
      band: 'drift',
      reason: 'Elena is wearing a red sweater instead of her charcoal trench coat.',
      defectCategory: 'wardrobe_drift',
      recommendedRepair: 'inpaint_mask',
      frameEditInstruction: 'Change Elena sweater to her dark charcoal wool trench coat.',
    })
  })

  it('schedules async post-upload audit in generate-image route without synchronous blocking vision calls', () => {
    const route = readSource('src/app/api/scene/generate-image/route.ts')
    expect(route).toContain('scheduleAsyncStillContinuityAudit')
    expect(route).toContain('selectFullContinuityAuditPlates')
    expect(route).not.toContain('scoreReferenceAdherence')
    expect(route).not.toContain('validateCharacterLikeness')
  })
})

describe('Track D — Phase 2 Per-Shot Clip Auto-Router & Quality-First Veo 3.1 Action F2V', () => {
  it('updates Vertex capability ceiling to 15s (with 10s FTV/EXT cap)', () => {
    expect(VIDEO_PROVIDER_CAPABILITIES.vertex.maxSingleTakeSeconds).toBe(15)
    expect(VIDEO_PROVIDER_CAPABILITIES.vertex.maxFtvExtSeconds).toBe(10)
  })

  it('routes Continuation shots to EXT (when Omni ref exists) or F2V (when prior frame exists)', () => {
    const extRoute = resolveShotClipRoute({
      requestedSourceMethod: 'auto',
      mode: 'standard',
      quality: 'final',
      isContinuation: true,
      hasStartFrame: true,
      hasEndFrame: false,
      hasPreviousOmniRef: true,
      refCount: 2,
    })
    expect(extRoute.method).toBe('EXT')
    expect(extRoute.preferOmni).toBe(true)
    expect(extRoute.archetype).toBe('continuation')

    const f2vRoute = resolveShotClipRoute({
      requestedSourceMethod: 'auto',
      mode: 'standard',
      quality: 'final',
      isContinuation: true,
      hasStartFrame: true,
      hasEndFrame: false,
      hasPreviousOmniRef: false,
      refCount: 2,
    })
    expect(f2vRoute.method).toBe('I2V')
    expect(f2vRoute.resolvedSourceMethod).toBe('frame')
    expect(f2vRoute.preferOmni).toBe(true)
  })

  it('routes high-kinetic hero_action Bookend FTV to Omni 1.2 Flash (8s) and start-only I2V to Veo 3.1 (6s) — NEVER Omni REF', () => {
    const finalBookend = resolveShotClipRoute({
      requestedSourceMethod: 'auto',
      mode: 'standard',
      quality: 'final',
      actionText: 'Elena sprints across the collapsing bridge and leaps over the chasm.',
      cameraMovement: 'Fast tracking shot',
      hasStartFrame: true,
      hasEndFrame: true,
      refCount: 3,
    })
    expect(finalBookend.motionClass).toBe('hero_action')
    expect(finalBookend.method).toBe('FTV')
    expect(finalBookend.resolvedSourceMethod).toBe('frame')
    expect(finalBookend.preferOmni).toBe(true)
    expect(finalBookend.duration).toBe(8)
    expect(finalBookend.bookendRecommended).toBe(false)
    expect(
      resolveVideoModel('premium', {
        durationSeconds: finalBookend.duration,
        preferOmni: finalBookend.preferOmni,
      })
    ).toBe(VEO_MODELS.omni)

    const draftSingleFrame = resolveShotClipRoute({
      requestedSourceMethod: 'auto',
      mode: 'standard',
      quality: 'draft',
      actionText: 'Marcus dives behind the concrete pillar during the explosion.',
      hasStartFrame: true,
      hasEndFrame: false,
      refCount: 2,
    })
    expect(draftSingleFrame.method).toBe('I2V')
    expect(draftSingleFrame.preferOmni).toBe(false)
    expect(draftSingleFrame.qualityTierOverride).toBe('fast')
    expect(draftSingleFrame.duration).toBe(6)
    expect(draftSingleFrame.bookendRecommended).toBe(true)
    expect(
      resolveVideoModel(draftSingleFrame.qualityTierOverride, {
        durationSeconds: draftSingleFrame.duration,
        preferOmni: draftSingleFrame.preferOmni,
      })
    ).toBe(VEO_MODELS.fast)
  })

  it('routes dialogue Close-Ups to Omni F2V, fresh medium staging to Omni REF, and empty Hero Stills to Omni F2V', () => {
    const dialogueCu = resolveShotClipRoute({
      requestedSourceMethod: 'auto',
      mode: 'standard',
      quality: 'final',
      shotType: 'Close-Up',
      beatKind: 'dialogue',
      dialogueText: 'You promised me we would never come back here.',
      hasStartFrame: true,
      hasEndFrame: false,
      refCount: 2,
      spokenDurationSeconds: 4,
    })
    expect(dialogueCu.method).toBe('I2V')
    expect(dialogueCu.resolvedSourceMethod).toBe('frame')
    expect(dialogueCu.preferOmni).toBe(true)
    expect(dialogueCu.archetype).toBe('dialogue_closeup_f2v')

    const freshMedium = resolveShotClipRoute({
      requestedSourceMethod: 'auto',
      mode: 'standard',
      quality: 'final',
      shotType: 'Medium Two-Shot',
      actionText: 'Elena and Marcus walk slowly down the quiet hallway comparing notes.',
      dialogueText: 'Did you check the archive logs?',
      hasStartFrame: true,
      hasEndFrame: false,
      refCount: 3,
    })
    expect(freshMedium.method).toBe('REF')
    expect(freshMedium.resolvedSourceMethod).toBe('reference')
    expect(freshMedium.preferOmni).toBe(true)
    expect(freshMedium.archetype).toBe('fresh_staging_omni_ref')

    const establishingStill = resolveShotClipRoute({
      requestedSourceMethod: 'auto',
      mode: 'standard',
      quality: 'final',
      shotType: 'Wide Establishing Shot',
      actionText: 'Fog drifts over the silent harbor lighthouse at dawn.',
      isEstablishingShot: true,
      castCount: 0,
      hasStartFrame: true,
      hasEndFrame: false,
      refCount: 1,
    })
    expect(establishingStill.method).toBe('I2V')
    expect(establishingStill.resolvedSourceMethod).toBe('frame')
    expect(establishingStill.preferOmni).toBe(true)
    expect(establishingStill.archetype).toBe('establishing_still_f2v')
  })

  it('builds a Veo 3.1 Bookend FTV config in buildConsolidatedTakeConfig for kinetic action beats in auto mode', () => {
    const segment: SceneSegment = {
      segmentId: 'seg-action',
      sequenceIndex: 0,
      startTime: 0,
      endTime: 8,
      status: 'DRAFT',
      assetType: null,
      takes: [],
      segmentDirection: null,
      transitionType: 'CUT',
      beatId: 'b-action',
      startFrameUrl: 'https://example.com/action-start.jpg',
      endFrameUrl: 'https://example.com/action-end.jpg',
      references: {
        startFrameUrl: 'https://example.com/action-start.jpg',
        endFrameUrl: 'https://example.com/action-end.jpg',
        characterIds: ['c1'],
        sceneRefIds: [],
        objectRefIds: [],
      },
    }
    const beat = {
      beatId: 'b-action',
      kind: 'action',
      actionDescription: 'Elena leaps across the rooftop gap as glass shatters behind her.',
      storyboardStartImageUrl: 'https://example.com/action-start.jpg',
      storyboardEndImageUrl: 'https://example.com/action-end.jpg',
      beatDirection: {
        shotType: 'Wide Tracking Shot',
        cameraMovement: 'Fast tracking shot',
        castInFrame: ['Elena'],
      },
      referenceSelection: { characterIds: ['c1'] },
    }
    const config = buildConsolidatedTakeConfig({
      segment,
      allSegments: [segment],
      guideContext: {
        scene: { heading: 'EXT. ROOFTOP - NIGHT' } as never,
        sceneIndex: 0,
        projectCharacters: [
          { id: 'c1', name: 'Elena', referenceImage: 'https://example.com/elena.jpg' },
        ],
        locationReferences: [],
        objectReferences: [],
        fullScene: { heading: 'EXT. ROOFTOP - NIGHT', beats: [beat] },
      },
      quality: 'final',
      generationMode: 'standard',
      sourceMethod: 'auto',
    })

    expect(config.mode).toBe('FTV')
    expect(config.preferOmni).toBe(true)
    expect(config.duration).toBe(8)
    expect(config.qualityTier).toBe('premium')
    expect(config.startFrameUrl).toBe('https://example.com/action-start.jpg')
    expect(config.endFrameUrl).toBe('https://example.com/action-end.jpg')
  })

  it('fixes intelligentMethodSelection previousShotType bug and evaluates kinetic action before generic REF', () => {
    const ctx = buildMethodSelectionContext(
      {
        segmentId: 'seg-2',
        sequenceIndex: 1,
        generatedPrompt: 'Close-up of Elena as she leaps across the chasm during the chase.',
        references: {
          startFrameUrl: 'https://example.com/start.jpg',
          endFrameUrl: 'https://example.com/end.jpg',
          characterIds: ['c1'],
        },
      },
      {},
      {
        activeAssetUrl: 'https://example.com/prev.mp4',
        generatedPrompt: 'Wide establishing shot of the canyon.',
      },
      2,
      ['https://example.com/elena.jpg']
    )

    expect(ctx.shotType).toBe('close-up')
    expect(ctx.previousShotType).toBe('wide')
    expect(selectOptimalMethod(ctx).method).toBe('FTV')
  })

  it('switches Video Director system & user prompts to F2V choreography mode when targetMethod is frame', () => {
    const frameSys = buildVideoDirectorSystemPrompt('frame')
    const refSys = buildVideoDirectorSystemPrompt('reference')
    expect(frameSys).toContain('Frame-to-Video')
    expect(frameSys).toContain('Start Frame ALREADY owns static identity')
    expect(refSys).toContain('reference-to-video')

    const frameUser = buildVideoDirectorUserPrompt({
      mode: 'optimize',
      targetMethod: 'frame',
      currentPrompt: 'Elena runs across the room.',
      actionFraming: 'Elena crouched near the doorway.',
    })
    expect(frameUser).toContain('START FRAME COMPOSITION')
    expect(frameUser).not.toContain('do not treat as a start frame to animate')
  })

  it('keeps hero_action F2V (preferOmni: false) during Production Agent Attempt 2 policy retry', async () => {
    const calls: Array<{ sourceMethod: string; preferOmni?: boolean; mode: string; endFrameUrl?: string }> = []
    let attempt = 0
    const actionShot: ProductionAgentShotDescriptor = {
      segmentId: 'seg-action-1',
      beatId: 'b-action-1',
      sequenceIndex: 0,
      label: 'Rooftop Chase Leap',
      actionText: 'Elena sprints across the rooftop and leaps over the gap during the chase.',
      durationSec: 10,
      hasClip: false,
      hasStartFrame: true,
      hasEndFrame: true,
      startFrameUrl: 'https://example.com/start.jpg',
      endFrameUrl: 'https://example.com/end.jpg',
      refCount: 2,
    }
    const deps: ProductionAgentDeps = {
      projectId: 'proj-1',
      projectTitle: 'Test Action',
      ensureSceneDirection: async () => {},
      ensureSceneReferences: async () => {},
      runSceneAudio: async () => 0,
      runSceneStills: async () => 0,
      ensureSceneSegments: async () => [actionShot],
      optimizeShotDirection: vi.fn(async () => {}),
      generateSegmentClip: vi.fn(async (input) => {
        calls.push({
          sourceMethod: input.sourceMethod,
          preferOmni: input.preferOmni,
          mode: input.mode,
          endFrameUrl: input.endFrameUrl,
        })
        attempt += 1
        if (attempt === 1) {
          throw new Error('Request blocked by Google content safety policy (RAI filter)')
        }
      }),
      renderSceneMp4: async () => undefined,
      assembleMasterStream: async () => undefined,
      mintScreeningLink: async () => undefined,
      onProgress: () => {},
      onNotify: async () => {},
    }
    const options: ProductionBuilderOptions = {
      scopeMode: 'custom',
      selectedSceneIndices: [0],
      stages: ['clips'],
      quality: 'final',
      language: 'en',
      missingOnly: false,
      optimizeShotDirection: true,
      autoRerunFailedShots: true,
      creativeClipPolicyFallback: true,
      checkpointMode: 'autonomous',
      notificationFrequency: 'completion_only',
      mintScreeningLink: false,
    }
    await runProductionAgent(options, deps)

    expect(calls).toHaveLength(2)
    expect(calls[0]).toEqual({
      sourceMethod: 'frame',
      preferOmni: undefined,
      mode: 'standard',
      endFrameUrl: 'https://example.com/end.jpg',
    })
    // Attempt 2 must NOT downgrade hero_action FTV -> Omni REF or drop endFrameUrl!
    expect(calls[1]).toEqual({
      sourceMethod: 'frame',
      preferOmni: undefined,
      mode: 'standard',
      endFrameUrl: 'https://example.com/end.jpg',
    })
  })

  it('keeps resolveShotClipRoute strictly free of server-only imports', () => {
    const src = readSource('src/lib/video/resolveShotClipRoute.ts')
    expect(src).not.toMatch(/from\s+['"]server-only['"]/)
    expect(src).not.toMatch(/from\s+['"]@\/lib\/vertexai\//)
    expect(src).not.toMatch(/from\s+['"]@\/models\//)
  })
})

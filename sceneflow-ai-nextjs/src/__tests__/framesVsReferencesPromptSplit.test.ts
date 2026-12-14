import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  compileBeatVideoPromptFromDirection,
  isStaleSavedVideoPrompt,
} from '@/lib/scene/beatVideoPromptCompiler'
import { buildSegmentEnhancedPrompt } from '@/lib/video/buildSegmentEnhancedPrompt'
import { compileFtvTransitionPrompt } from '@/lib/vision/ftvPromptNormalize'
import { buildConsolidatedTakeConfig } from '@/lib/vision/segmentConfigBuilder'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import type { SceneSegment } from '@/components/vision/scene-production/types'

const ROOT = process.cwd()

function makeActionBeat(): SceneBeat {
  return {
    beatId: 'bt_split_1',
    sequenceIndex: 1,
    kind: 'action',
    actionDescription: 'Elena crosses the study and places the brass compass beside the map.',
    beatDirection: {
      generatedBy: 'director',
      shotType: 'Medium Shot',
      cameraAngle: 'Eye-level slightly off-axis',
      cameraMovement: 'Slow dolly push-in',
      castInFrame: ['Elena'],
      keyProps: ['Brass Compass', 'Map'],
      blocking: 'Elena stands at the far edge of the desk before leaning in.',
      gaze: 'Her gaze shifts from the doorway down to the compass needle',
      emotion: 'Guarded apprehension softening into quiet determination',
      startFrame: 'Elena stands rigid near the study doorway gripping the brass compass.',
      clipAction:
        '2s–5s (Action): Elena crosses smoothly toward the desk with measured steps. 5s–8s (Action progression): She lowers the brass compass cleanly onto the unfolded map and steadies her fingers.',
      endFrame: 'Elena leans gently over the desk with the brass compass resting still on the map.',
      audioCue: 'soft metallic tap of brass against paper',
    },
  }
}

function makePreviousBeat(): SceneBeat {
  return {
    beatId: 'bt_split_0',
    sequenceIndex: 0,
    kind: 'action',
    actionDescription: 'Elena enters the study.',
    beatDirection: {
      generatedBy: 'director',
      shotType: 'Wide Establishing Shot',
      cameraAngle: 'High angle',
      castInFrame: ['Elena'],
      keyProps: ['Brass Compass'],
      gaze: 'Looking toward the study desk',
    },
  }
}

describe('Frames vs References Clip Prompt Split', () => {
  it('emits a detailed Reference prompt for REF and a lean emotion+choreography prompt for FTV and I2V', () => {
    const beat = makeActionBeat()
    const previousBeat = makePreviousBeat()

    const refPrompt = compileBeatVideoPromptFromDirection(beat, null, {
      targetMethod: 'reference',
      previousBeat,
    }).prompt

    // Reference mode keeps explicit static inventory, cast/prop guardrails, and timed holds
    expect(refPrompt).toContain('0s–2s (Start frame):')
    expect(refPrompt).toContain('8s–10s (End frame):')
    expect(refPrompt).toContain('Only these people are visible: Elena')
    expect(refPrompt).toContain('Only these objects: Brass Compass, Map')
    expect(refPrompt).toContain('Incoming continuity from Wide Establishing Shot')
    expect(refPrompt).toContain('photorealistic, cinematic motion')

    // Start + End Frame mode (FTV) focuses on smooth motion, emotion/gaze arc, camera, and arrival
    const ftvPrompt = compileBeatVideoPromptFromDirection(beat, null, {
      targetMethod: 'frame',
      hasEndFrame: true,
      previousBeat,
    }).prompt

    expect(ftvPrompt).toContain('Smooth continuous motion from start frame to end frame:')
    expect(ftvPrompt).toContain(
      'Emotion & expression: Guarded apprehension softening into quiet determination; Her gaze shifts from the doorway down to the compass needle'
    )
    expect(ftvPrompt).toContain('Arrive naturally at the end frame:')
    expect(ftvPrompt).toContain('Camera: Slow dolly push-in')
    expect(ftvPrompt).toContain('Mouths remain closed; no spoken dialogue')
    expect(ftvPrompt).not.toContain('(0s–10s)')
    expect(ftvPrompt).not.toContain('0s–2s (Start frame):')
    expect(ftvPrompt).not.toContain('Shot:')
    expect(ftvPrompt).not.toContain('Angle:')
    expect(ftvPrompt).not.toContain('Props:')
    expect(ftvPrompt).not.toContain('Only these people are visible:')
    expect(ftvPrompt).not.toContain('Only these objects:')
    expect(ftvPrompt).not.toContain('Incoming continuity from')
    expect(ftvPrompt).not.toContain('photorealistic, cinematic motion')

    // Start Frame only mode (I2V) animates out of start frame without referencing an end frame
    const i2vPrompt = compileBeatVideoPromptFromDirection(beat, null, {
      targetMethod: 'frame',
      hasEndFrame: false,
      previousBeat,
    }).prompt

    expect(i2vPrompt).toContain('Smooth continuous motion from the start frame:')
    expect(i2vPrompt).toContain('Animate smoothly and continuously out of the start frame')
    expect(i2vPrompt).not.toContain('Arrive naturally at the end frame:')
    expect(i2vPrompt).not.toContain('from start frame to end frame')
    expect(i2vPrompt).not.toContain('Only these people are visible:')

    // Freshly compiled Frame prompt must NOT be flagged stale in frame mode,
    // while a REF prompt MUST be flagged stale in frame mode and vice-versa.
    expect(isStaleSavedVideoPrompt(beat, ftvPrompt, undefined, 'frame')).toBe(false)
    expect(isStaleSavedVideoPrompt(beat, refPrompt, undefined, 'frame')).toBe(true)
    expect(isStaleSavedVideoPrompt(beat, ftvPrompt, undefined, 'reference')).toBe(true)
  })

  it('preserves non-photorealistic art style tags in Frame mode so stylized animation stays on-model', () => {
    const beat = makeActionBeat()
    const animeFramePrompt = compileBeatVideoPromptFromDirection(beat, null, {
      targetMethod: 'frame',
      hasEndFrame: true,
      artStyleId: 'anime',
    }).prompt
    expect(animeFramePrompt.toLowerCase()).toContain('anime')
  })

  it('strips leaked Reference bloat in buildSegmentEnhancedPrompt for both FTV and I2V without stacking transition boilerplate or silent lip cues', () => {
    const beat = makeActionBeat()
    const refPrompt = compileBeatVideoPromptFromDirection(beat, null, {
      targetMethod: 'reference',
      previousBeat: makePreviousBeat(),
    }).prompt

    // FTV from compiled frame prompt: zero duplicate bridge sentences and zero silent lip cues
    const compiledFtv = compileBeatVideoPromptFromDirection(beat, null, {
      targetMethod: 'frame',
      hasEndFrame: true,
    }).prompt
    const ftvEnhanced = buildSegmentEnhancedPrompt({
      prompt: compiledFtv,
      method: 'FTV',
      hasEndFrame: true,
    }).enhancedPrompt

    expect(ftvEnhanced).toContain('Smooth continuous motion from start frame to end frame:')
    expect(ftvEnhanced).toContain('Emotion & expression:')
    expect(ftvEnhanced).not.toContain('Transition smoothly from the start frame composition and pose')
    expect(ftvEnhanced).not.toContain('prioritize natural lip movement')

    // I2V receiving a legacy Reference prompt strips REF static clutter while preserving voice/audio context
    const i2vEnhanced = buildSegmentEnhancedPrompt({
      prompt: refPrompt,
      method: 'I2V',
      audioContext: {
        emotionalTone: 'quiet tension',
      },
    }).enhancedPrompt

    expect(i2vEnhanced).toContain('Smooth continuous motion from the start frame:')
    expect(i2vEnhanced).not.toContain('0s–2s (Start frame):')
    expect(i2vEnhanced).not.toContain('Only these people are visible:')
    expect(i2vEnhanced).not.toContain('Only these objects:')
    expect(i2vEnhanced).not.toContain('Incoming continuity from')
    expect(i2vEnhanced).toContain('[Audio-Visual Sync Context]')
    expect(i2vEnhanced).toContain('quiet tension')

    // Direct compileFtvTransitionPrompt with hasEndFrame=false omits end-frame wording
    const narrowedI2v = compileFtvTransitionPrompt(refPrompt, { hasEndFrame: false })
    expect(narrowedI2v).toContain('Smooth continuous motion from the start frame:')
    expect(narrowedI2v).not.toContain('Arrive naturally at the end frame:')
  })

  it('compiles frame-targeted prompts in buildConsolidatedTakeConfig for FTV (start+end) and I2V (start-only) while keeping detailed REF prompts in reference mode', () => {
    const beat = makeActionBeat()
    const baseSegment: SceneSegment = {
      segmentId: 'seg_split_1',
      beatId: beat.beatId,
      sequenceIndex: 1,
      startTime: 0,
      endTime: 8,
      status: 'DRAFT',
      startFrameUrl: 'https://blob.test/start.jpg',
      endFrameUrl: 'https://blob.test/end.jpg',
      references: {
        startFrameUrl: 'https://blob.test/start.jpg',
        endFrameUrl: 'https://blob.test/end.jpg',
      },
    } as SceneSegment

    const guideContext = {
      fullScene: {
        sceneNumber: 1,
        beats: [makePreviousBeat(), beat],
      },
      projectCharacters: [
        {
          id: 'char_elena',
          name: 'Elena',
          referenceImage: 'https://blob.test/elena.jpg',
        },
      ],
    }

    const ftvTake = buildConsolidatedTakeConfig({
      segment: baseSegment,
      quality: 'final',
      generationMode: 'standard',
      sourceMethod: 'frame',
      allSegments: [baseSegment],
      guideContext,
    })
    expect(ftvTake.mode).toBe('FTV')
    expect(ftvTake.prompt).toContain('Smooth continuous motion from start frame to end frame:')
    expect(ftvTake.prompt).toContain('Emotion & expression:')
    expect(ftvTake.prompt).toContain('Arrive naturally at the end frame:')
    expect(ftvTake.prompt).not.toContain('0s–2s (Start frame):')
    expect(ftvTake.prompt).not.toContain('Only these people are visible:')

    const startOnlySegment: SceneSegment = {
      ...baseSegment,
      endFrameUrl: undefined,
      references: { startFrameUrl: 'https://blob.test/start.jpg' },
    }
    const i2vTake = buildConsolidatedTakeConfig({
      segment: startOnlySegment,
      quality: 'final',
      generationMode: 'standard',
      sourceMethod: 'frame',
      allSegments: [startOnlySegment],
      guideContext,
    })
    expect(i2vTake.mode).toBe('I2V')
    expect(i2vTake.prompt).toContain('Smooth continuous motion from the start frame:')
    expect(i2vTake.prompt).not.toContain('Arrive naturally at the end frame:')
    expect(i2vTake.prompt).not.toContain('Only these people are visible:')

    const refTake = buildConsolidatedTakeConfig({
      segment: baseSegment,
      quality: 'final',
      generationMode: 'standard',
      sourceMethod: 'reference',
      allSegments: [baseSegment],
      guideContext,
    })
    expect(refTake.mode).toBe('REF')
    expect(refTake.prompt).toContain('0s–2s (Start frame):')
    expect(refTake.prompt).toContain('Only these people are visible: Elena')
  })

  it('wires mode-aware prompt switching in DirectorDialog and AUTO/stale-start-frame ordering in generate-asset', () => {
    const dialogSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/vision/scene-production/DirectorDialog.tsx'),
      'utf8'
    )
    expect(dialogSrc).toContain('resolveDialogPromptForTargetMethod')
    expect(dialogSrc).toContain('syncDialogPromptForTargetMethod')
    expect(dialogSrc).toContain("syncDialogPromptForTargetMethod('frame'")
    expect(dialogSrc).toContain("syncDialogPromptForTargetMethod('reference'")

    const routeSrc = fs.readFileSync(
      path.join(ROOT, 'src/app/api/segments/[segmentId]/generate-asset/route.ts'),
      'utf8'
    )
    const dropIdx = routeSrc.indexOf('dropStaleStartFrameIfNeeded(beat)')
    const targetIdx = routeSrc.indexOf('const initialPromptTarget = resolveTargetMethodForPrompt()')
    expect(dropIdx).toBeGreaterThan(-1)
    expect(targetIdx).toBeGreaterThan(dropIdx)
    expect(routeSrc).toContain("resolvedGenerationMethod === 'AUTO'")
    expect(routeSrc).toContain('hasEndFrame: initialPromptTarget.hasEndFrame')
  })
})

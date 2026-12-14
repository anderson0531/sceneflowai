import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import {
  buildVertexImageEditRequest,
  KEYFRAME_END_OPENING_FRAME_CAPTION,
  KEYFRAME_END_RECOMPOSE_OPENING_CAPTION,
} from '@/lib/vertexai/vertexImageClient'
import {
  buildPreVisEndFrameEditInstruction,
  stripFrameEditPreamble,
} from '@/lib/vision/framePromptBaseline'
import { measureKeyframeVisualDelta } from '@/lib/vision/keyframeDeltaCheck'
import {
  buildClipBookendDirectorCacheKey,
  buildClipBookendDirectorUserPrompt,
} from '@/lib/intelligence/clip-frame-bookend-director-fallback'

const ROOT = process.cwd()

async function makeTestPng(paint: (x: number, y: number, w: number, h: number) => [number, number, number]): Promise<Buffer> {
  const w = 160
  const h = 90
  const raw = Buffer.alloc(w * h * 3)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = paint(x, y, w, h)
      const i = (y * w + x) * 3
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
    }
  }
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer()
}

describe('End Frame Progression & Anti-Clone Guard', () => {
  it('detects near-identical End Frames (micro-patch clone) and passes genuinely re-staged End Frames', async () => {
    const startPng = await makeTestPng((x, y) => [
      x < 80 ? 35 : 55,
      y < 45 ? 60 : 40,
      90,
    ])
    // Clone with only a tiny 6x6 bright splash (<0.5% of pixels, mirroring the observed Nano Banana 3 edit clone)
    const clonedEndPng = await makeTestPng((x, y) => {
      if (x >= 110 && x < 116 && y >= 70 && y < 76) return [240, 240, 250]
      return [x < 80 ? 35 : 55, y < 45 ? 60 : 40, 90]
    })
    // Progressed end frame with shifted character framing and closer camera scale
    const progressedEndPng = await makeTestPng((x, y) => {
      if (x >= 45 && x < 125 && y >= 15 && y < 85) return [185, 130, 95]
      return [20, 40, 75]
    })

    const cloneDelta = await measureKeyframeVisualDelta(startPng, clonedEndPng)
    expect(cloneDelta).not.toBeNull()
    expect(cloneDelta!.isNearClone).toBe(true)
    expect(cloneDelta!.pctPixelsChanged).toBeLessThan(5)

    const progressedDelta = await measureKeyframeVisualDelta(startPng, progressedEndPng)
    expect(progressedDelta).not.toBeNull()
    expect(progressedDelta!.isNearClone).toBe(false)
    expect(progressedDelta!.meanAbsDiff).toBeGreaterThan(20)
    expect(progressedDelta!.pctPixelsChanged).toBeGreaterThan(30)
  })

  it('reframes keyframeEnd away from Nano Banana 3 pixel-locked source-to-edit and reorders refs on recompose retry', () => {
    const opts = {
      sourceImage: 'https://blob.test/shot1-end.png',
      instruction: 'Marcus steps forward into the foreground beside the desk as Elara turns sharply to confront him.',
      referenceImages: [
        { imageUrl: 'https://blob.test/elara.png', name: 'Character identity reference: Elara Vance' },
        { imageUrl: 'https://blob.test/marcus.png', name: 'Character identity reference: Marcus Thorne' },
      ],
      editIntent: 'keyframeEnd' as const,
      segmentDurationSeconds: 8,
    }

    const first = buildVertexImageEditRequest(opts, false)
    expect(first.editPrompt).toContain('SEQUENTIAL FILM FRAME GENERATION')
    expect(first.editPrompt).toContain('NEVER pixel-copy')
    expect(first.editPrompt).not.toContain('DIRECTED EDIT:')
    expect(first.referenceImages[0].name).toBe(KEYFRAME_END_OPENING_FRAME_CAPTION)
    expect(first.referenceImages[0].name).not.toBe('source-to-edit')

    const retry = buildVertexImageEditRequest(opts, true)
    expect(retry.editPrompt).toContain('RE-COMPOSE OVERRIDE')
    // Auxiliary character plates precede the opening frame on clone-retry to break image-0 pixel locking
    expect(retry.referenceImages[0].imageUrl).toBe('https://blob.test/elara.png')
    expect(retry.referenceImages[retry.referenceImages.length - 1].imageUrl).toBe(
      'https://blob.test/shot1-end.png'
    )
    expect(retry.referenceImages[retry.referenceImages.length - 1].name).toBe(
      KEYFRAME_END_RECOMPOSE_OPENING_CAPTION
    )

    // Pre-Vis localized edit & Start Frame preserve source-to-edit semantics untouched
    const preVis = buildVertexImageEditRequest({ ...opts, editIntent: 'preVisEdit' }, false)
    expect(preVis.referenceImages[0].name).toBe('source-to-edit')
    expect(preVis.editPrompt).toContain('PRE-VIS STORYBOARD EDIT:')
  })

  it('includes actionProgression, emotionShift, and previous-shot carryover cue in buildPreVisEndFrameEditInstruction and strips cleanly', () => {
    const instruction = buildPreVisEndFrameEditInstruction({
      endFramePrompt: 'Marcus stands close across the ledger while Elara straightens in sharp defiance.',
      actionProgression: 'Marcus steps out from the stone archway to the edge of the oak desk while Elara slams the ledger shut.',
      emotionShift: 'quiet unease hardening into fierce confrontation',
      startFrameCopiedFromPreviousShot: true,
      durationSeconds: 8,
    })

    expect(instruction).toContain('Generate a NEW, visibly distinct concluding film frame (t=T)')
    expect(instruction).not.toContain('Edit the start frame image')
    expect(instruction).toContain('preceding shot\'s closing composition')
    expect(instruction).toContain('Action & blocking completed between t=0s and t=T:')
    expect(instruction).toContain('Emotional & expression shift by t=T: quiet unease hardening into fierce confrontation')
    expect(instruction).toContain('Concluding end frame direction (t=T): Marcus stands close across the ledger')

    // Idempotent preamble stripping returns only the clean concluding end-frame direction
    expect(stripFrameEditPreamble(instruction)).toBe(
      'Marcus stands close across the ledger while Elara straightens in sharp defiance.'
    )
  })

  it('keys bookend cache by startFrameUrl and instructs visual FROM->TO progression when opening frame image is attached', () => {
    const baseReq = {
      clipPrompt: 'Marcus steps forward to the desk as Elara confronts him over the ledger.',
      shotStillPrompt: 'Two-shot inside the subterranean archive vault.',
      durationSeconds: 8,
      beat: { beatId: 'bt_s1_2', kind: 'dialogue' as const, beatDirection: { castInFrame: ['Elara Vance', 'Marcus Thorne'] } },
    }

    const keyA = buildClipBookendDirectorCacheKey({
      ...baseReq,
      startFrameUrl: 'https://blob.test/shot2-own-start.png',
      startFrameCopiedFromPreviousShot: false,
    })
    const keyB = buildClipBookendDirectorCacheKey({
      ...baseReq,
      startFrameUrl: 'https://blob.test/shot1-end-copied.png',
      startFrameCopiedFromPreviousShot: true,
    })
    expect(keyA).not.toBe(keyB)

    const visionPrompt = buildClipBookendDirectorUserPrompt(
      {
        ...baseReq,
        startFrameUrl: 'https://blob.test/shot1-end-copied.png',
        startFrameCopiedFromPreviousShot: true,
      },
      { hasOpeningFrameImage: true }
    )
    expect(visionPrompt).toContain('ATTACHED OPENING FRAME IMAGE (t=0s):')
    expect(visionPrompt).toContain('copied from the previous shot\'s End Frame')
    expect(visionPrompt).toContain('FROM this opening image TO this shot\'s clearly progressed concluding t=T state')
  })

  it('wires previous-shot carryover detection in /api/scene/generate-image and syncs continuous mode in FramePromptDialog', () => {
    const sceneImgRoute = fs.readFileSync(
      path.join(ROOT, 'src/app/api/scene/generate-image/route.ts'),
      'utf8'
    )
    expect(sceneImgRoute).toContain('startFrameCopiedFromPreviousShot')
    expect(sceneImgRoute).toContain('startFrameUrl: resolvedStartUrl')
    expect(sceneImgRoute).toContain('actionProgression: beatActionProgression')
    expect(sceneImgRoute).toContain('emotionShift: beatEmotionShift')

    const dialogSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/vision/scene-production/FramePromptDialog.tsx'),
      'utf8'
    )
    expect(dialogSrc).toContain("setStartTransitionMode(enabled ? 'continuous' : 'camera_cut')")
    expect(dialogSrc).toContain('usePreviousEndFrame, startTransitionMode, previousEndFrameUrl')
  })
})

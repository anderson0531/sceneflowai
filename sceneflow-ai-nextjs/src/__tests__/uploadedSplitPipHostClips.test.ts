import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  buildHostPipCompositeFilterComplex,
  clampPipScaleFraction,
  isCompositeHostLayout,
  isPunchInSafeForLayout,
  isValidUploadedClipLayout,
  resolvePortraitReframeForUploadedLayout,
  UPLOADED_CLIP_LAYOUT_OPTIONS,
} from '@/lib/creator/uploadedClipLayout'
import { analyzeSceneRetentionPacing } from '@/lib/creator/retentionPacingEngine'
import { recommendShortsReframeMode } from '@/lib/creator/shortsAndAutopilot'
import type { SceneSegment } from '@/components/vision/scene-production/types'

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

describe('Phase 2C — Uploaded Split-Screen / PiP Host Clips & Zero-Credit FFmpeg Compositor', () => {
  it('validates layout catalog, punch-in safety guards, and 9:16 stacking resolution', () => {
    expect(UPLOADED_CLIP_LAYOUT_OPTIONS).toHaveLength(6)
    expect(isValidUploadedClipLayout('split_side_by_side')).toBe(true)
    expect(isValidUploadedClipLayout('screen_with_pip_br')).toBe(true)
    expect(isValidUploadedClipLayout('unknown_layout')).toBe(false)

    expect(isCompositeHostLayout('single_host')).toBe(false)
    expect(isCompositeHostLayout('split_side_by_side')).toBe(true)
    expect(isCompositeHostLayout('screen_with_pip_bl')).toBe(true)

    // Punch-ins disabled on composite split/PiP layouts AND desktop_pip recordings
    expect(isPunchInSafeForLayout('single_host', 'file_upload')).toBe(true)
    expect(isPunchInSafeForLayout('split_side_by_side', 'file_upload')).toBe(false)
    expect(isPunchInSafeForLayout('screen_with_pip_br', 'file_upload')).toBe(false)
    expect(isPunchInSafeForLayout('single_host', 'desktop_pip')).toBe(false)

    // Smart 9:16 portrait reframe mapping
    expect(resolvePortraitReframeForUploadedLayout('split_side_by_side')).toBe('split_lr_stack')
    expect(resolvePortraitReframeForUploadedLayout('screen_with_pip_br')).toBe('pip_br_stack')
    expect(resolvePortraitReframeForUploadedLayout('screen_with_pip_bl')).toBe('pip_bl_stack')
    expect(resolvePortraitReframeForUploadedLayout('screen_with_pip_tr')).toBe('pip_tr_stack')
    expect(resolvePortraitReframeForUploadedLayout('screen_with_pip_tl')).toBe('pip_tl_stack')
    expect(resolvePortraitReframeForUploadedLayout('single_host')).toBe('crop_fill')

    // recommendShortsReframeMode automatically routes uploaded split/PiP clips cleanly
    expect(
      recommendShortsReframeMode({
        isTalkingHead: true,
        uploadedClipLayout: 'split_side_by_side',
      })
    ).toBe('split_lr_stack')
    expect(
      recommendShortsReframeMode({
        isTalkingHead: true,
        uploadedClipLayout: 'screen_with_pip_br',
      })
    ).toBe('pip_br_stack')
  })

  it('disables unsafe centered 1.12x zoom punch-ins on uploaded split-screen and PiP host clips in retentionPacingEngine', () => {
    const segments = [
      {
        segmentId: 'seg_live_1',
        sequenceIndex: 0,
        startTime: 0,
        endTime: 10,
        uploadedClipLayout: 'screen_with_pip_br',
        recordingSource: 'file_upload',
        dialogueLines: [{ id: 'd1', character: 'Host', line: 'Welcome to the live walkthrough.', covered: true }],
      },
      {
        segmentId: 'seg_live_2',
        sequenceIndex: 1,
        startTime: 10,
        endTime: 20,
        uploadedClipLayout: 'screen_with_pip_br',
        recordingSource: 'file_upload',
        dialogueLines: [{ id: 'd2', character: 'Host', line: 'Here are 3 steps to automate your show.', covered: true }],
      },
      {
        segmentId: 'seg_live_3',
        sequenceIndex: 2,
        startTime: 20,
        endTime: 50,
        actualVideoDuration: 30,
        uploadedClipLayout: 'split_side_by_side',
        recordingSource: 'file_upload',
        dialogueLines: [{ id: 'd3', character: 'Host', line: 'Long side-by-side discussion with co-host.', covered: true }],
      },
    ] as unknown as SceneSegment[]

    const audit = analyzeSceneRetentionPacing(segments)
    // Never applies 1.12x center zoom that would crop off a corner PiP bubble or slice a split screen
    for (const action of audit.actions) {
      expect(action.recommendedPunchInScale).toBe(1.0)
      expect(action.interruptType).not.toBe('ffmpeg_punch_in')
    }
    expect(audit.actions[1].interruptType).toBe('graphic_callout')
    expect(audit.actions[1].reason).toContain('protect PiP framing')
  })

  it('builds valid FFmpeg filter_complex strings for Corner PiP, 50/50 Split-Screen, and 9:16 Stacked composites', () => {
    expect(clampPipScaleFraction(0.05)).toBe(0.18)
    expect(clampPipScaleFraction(0.9)).toBe(0.36)
    expect(clampPipScaleFraction(undefined)).toBe(0.26)

    // 16:9 Corner PiP (bottom-right)
    const pipBr = buildHostPipCompositeFilterComplex(
      {
        mode: 'pip_corner',
        hostVideoUrl: 'https://blob.test/host.mp4',
        backgroundVideoUrl: 'https://blob.test/screen.mp4',
        corner: 'br',
        scaleFraction: 0.25,
        marginPx: 32,
        borderPx: 4,
      },
      1920,
      1080
    )
    expect(pipBr).toContain('scale=480:270')
    expect(pipBr).toContain('overlay=W-w-32:H-h-32:shortest=1')
    expect(pipBr).toContain('[vout]')

    // 16:9 50/50 Side-by-Side Split
    const split16x9 = buildHostPipCompositeFilterComplex(
      {
        mode: 'split_side_by_side',
        hostVideoUrl: 'https://blob.test/host.mp4',
        backgroundVideoUrl: 'https://blob.test/screen.mp4',
      },
      1920,
      1080
    )
    expect(split16x9).toContain('scale=960:1080')
    expect(split16x9).toContain('hstack=inputs=2')

    // 9:16 Vertical Top-Bottom Stack
    const stack9x16 = buildHostPipCompositeFilterComplex(
      {
        mode: 'pip_corner',
        hostVideoUrl: 'https://blob.test/host.mp4',
        backgroundVideoUrl: 'https://blob.test/screen.mp4',
      },
      1080,
      1920
    )
    expect(stack9x16).toContain('scale=1080:960')
    expect(stack9x16).toContain('vstack=inputs=2')
  })

  it('wires Cloud Run FFmpeg split_lr_stack / pip_*_stack filters, detect-layout route, and BeatVideoGallery upload layout selector', () => {
    const py = readRepoFile('docker/ffmpeg-renderer/ffmpeg_utils.py')
    expect(py).toContain('def is_composite_uploaded_layout')
    expect(py).toContain('def build_host_pip_composite_filter')
    expect(py).toContain("framing_mode == 'split_lr_stack'")
    expect(py).toContain("'pip_br_stack'")
    expect(py).toContain('crop=iw/2:ih:0:0')
    expect(py).toContain('crop=iw/2:ih:iw/2:0')
    expect(py).toContain('crop=iw*0.34:ih*0.36:iw*0.66:ih*0.64')

    const detectRoute = readRepoFile('src/app/api/creator/clips/detect-layout/route.ts')
    expect(detectRoute).toContain('getServerSession')
    expect(detectRoute).toContain('generateWithVision')
    expect(detectRoute).toContain('split_side_by_side')
    expect(detectRoute).toContain('screen_with_pip_br')

    const shortsRenderRoute = readRepoFile('src/app/api/creator/shorts/render/route.ts')
    expect(shortsRenderRoute).toContain('split_lr_stack')
    expect(shortsRenderRoute).toContain('pip_br_stack')
    expect(shortsRenderRoute).toContain('uploadedClipLayout')

    const gallery = readRepoFile('src/components/vision/scene-production/BeatVideoGallery.tsx')
    expect(gallery).toContain('UPLOADED_CLIP_LAYOUT_OPTIONS')
    expect(gallery).toContain('uploadedClipLayout: uploadClipLayout')

    const visionPage = readRepoFile('src/app/dashboard/workflow/vision/[projectId]/page.tsx')
    expect(visionPage).toContain('resolvedUploadedClipLayout')
  })
})

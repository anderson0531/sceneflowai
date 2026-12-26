import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

import {
  buildProductionStrategyPromptBlock,
  createProductionStrategyProfile,
  isLiveStudioBeat,
  isLiveStudioSegment,
  isUncappedDurationSegment,
  normalizeLiveShotDirection,
  normalizeProductionStrategy,
  resolveProductionStrategyFromMetadata,
} from '@/lib/production/productionStrategy'
import { parseLlmBeats } from '@/lib/script/beatMigration'
import { deriveSegmentsFromBeats } from '@/lib/scene/deriveSegmentsFromBeats'
import { planShotWaves } from '@/lib/production/shotWaveScheduler'
import { estimateUnifiedProductionBudget } from '@/lib/credits/unifiedBudgetEngine'
import { estimateBlueprintProjectCost } from '@/lib/credits/blueprintCostEstimator'
import { normalizeRecommendationMixerPatch } from '@/lib/intelligence/scene-video-reviewer-types'
import { buildShotContextLedger } from '@/lib/intelligence/scene-video-reviewer'
import { selectPreferredRecordingMime } from '@/components/vision/scene-production/DesktopCameraStudioModal'
import {
  DEFAULT_STUDIO_LOOK_SETTINGS,
  STUDIO_AI_BACKDROP_TEMPLATES,
  STUDIO_COLOR_PRESET_LIST,
  STUDIO_VOICE_PRESET_LIST,
  applyChromaKeyMask,
  buildStudioCanvasFilterString,
  needsStudioCanvasPipeline,
  resolveCanvasSafeBackgroundUrl,
} from '@/lib/vision/desktopCameraStudioEngine'
import { buildKlingAvatarBody } from '@/lib/kling/klingDirectClient'
import { getKlingCreditsForGeneration, VIDEO_CREDITS } from '@/lib/credits/creditCosts'
import {
  CURATED_AI_STUDIO_VOICES,
  encodeAudioBufferToWavBlob,
} from '@/components/vision/scene-production/StudioHostPresenterModal'

describe('Phase 1: Unified Production Strategy & Uncapped Live Studio Pipeline', () => {
  it('normalizes production strategy presets and resolves metadata cleanly', () => {
    const liveHybrid = createProductionStrategyProfile('live_studio_hybrid', {
      liveStudioNotes: 'Desk webcam + screen demos + AI B-roll',
    })
    expect(liveHybrid.presetId).toBe('live_studio_hybrid')
    expect(liveHybrid.livePct + liveHybrid.expressPct + liveHybrid.motionPct).toBe(100)
    expect(liveHybrid.livePct).toBe(50)
    expect(liveHybrid.enableDesktopCameraStudio).toBe(true)

    const resolved = resolveProductionStrategyFromMetadata({
      productionStrategy: liveHybrid,
    })
    expect(resolved?.presetId).toBe('live_studio_hybrid')
    expect(resolved?.liveStudioNotes).toContain('Desk webcam')

    const customNormalized = normalizeProductionStrategy({
      presetId: 'live_studio_hybrid',
      livePct: 50,
      expressPct: 30,
      motionPct: 20,
    })
    expect(customNormalized?.livePct).toBe(50)
    expect(customNormalized?.expressPct).toBe(30)
    expect(customNormalized?.motionPct).toBe(20)
  })

  it('builds a Script/Blueprint prompt block specifying liveDirection and NO 15-second cap', () => {
    const liveHybrid = createProductionStrategyProfile('live_studio_hybrid')
    const block = buildProductionStrategyPromptBlock(liveHybrid)
    expect(block).toContain('NO 15-SECOND CAP')
    expect(block).toContain('live_studio')
    expect(block).toContain('liveDirection')
    expect(block).toContain('cameraSetup')
    expect(block).toContain('lightingSetup')
    expect(block).toContain('audioNotes')
    expect(block).toContain('performanceNotes')
  })

  it('parses LLM beats with captureMode=live_studio + liveDirection and exempts long live monologues from split flags', () => {
    const longLiveLine = Array.from({ length: 180 }, (_, i) => `word${i + 1}`).join(' ')
    const parsed = parseLlmBeats([
      {
        kind: 'dialogue',
        character: 'Host',
        line: longLiveLine,
        captureMode: 'live_studio',
        liveDirection: {
          cameraSetup: 'Eye-level 35mm medium close-up',
          lightingSetup: 'Soft 45-degree key light',
          audioNotes: 'Desk cardioid mic at -12 dB',
          performanceNotes: 'Direct eye contact, conversational pacing',
          targetDurationSec: 75,
          recommendedCapture: 'desktop_camera',
        },
      },
      {
        kind: 'dialogue',
        character: 'Narrator',
        line: longLiveLine,
        captureMode: 'ai_motion',
      },
    ])

    expect(parsed).toHaveLength(2)
    expect(parsed[0].captureMode).toBe('live_studio')
    expect(isLiveStudioBeat(parsed[0])).toBe(true)
    expect(parsed[0].liveDirection?.targetDurationSec).toBe(75)
    // 'desktop_camera' alias normalizes cleanly to canonical 'camera'
    expect(parsed[0].liveDirection?.recommendedCapture).toBe('camera')

    // parseLlmBeats runs normalizeBeatsForProduction -> computeSplitFlags automatically:
    // Live Studio monologue is NEVER flagged for 15s AI clip splitting
    expect(parsed[0].needsSplit).toBe(false)
    // AI motion monologue >15s IS still flagged for AI clip splitting
    expect(parsed[1].needsSplit).toBe(true)
  })

  it('derives a 75s live_studio beat as a SINGLE uncut segment and preserves actualVideoDuration on merge', () => {
    const longLiveSpeech = Array.from({ length: 160 }, () => 'creator').join(' ')
    const scene = {
      id: 'scene-live-1',
      beats: [
        {
          beatId: 'beat-live-1',
          kind: 'dialogue',
          character: 'Host',
          line: longLiveSpeech,
          captureMode: 'live_studio',
          liveDirection: normalizeLiveShotDirection({
            cameraSetup: 'Eye-level desktop webcam',
            lightingSetup: 'Soft key light',
            audioNotes: 'USB condenser mic',
            performanceNotes: 'Warm host intro',
            targetDurationSec: 75,
            recommendedCapture: 'desktop_camera',
          }),
        },
        {
          beatId: 'beat-ai-2',
          kind: 'action',
          captureMode: 'ai_motion',
          actionDescription: 'B-roll aerial shot of sunlit mountain studio',
          durationSeconds: 8,
          storyboardImageUrl: 'https://example.com/broll.png',
        },
      ],
    }

    const derived = deriveSegmentsFromBeats(scene)
    expect(derived.errors).toEqual([])
    expect(derived.segments).toHaveLength(2)

    const liveSeg = derived.segments[0]
    expect(liveSeg.beatId).toBe('beat-live-1')
    expect(liveSeg.captureMode).toBe('live_studio')
    expect(isLiveStudioSegment(liveSeg)).toBe(true)
    expect(isUncappedDurationSegment(liveSeg)).toBe(true)
    expect(liveSeg.endTime - liveSeg.startTime).toBe(75)
    expect(liveSeg.liveDirection?.cameraSetup).toContain('webcam')

    // Re-deriving after the creator records a 92.5s take must preserve full 92.5s duration and ripple Beat 2
    const rederived = deriveSegmentsFromBeats(scene, {
      existingSegments: [
        {
          ...liveSeg,
          status: 'COMPLETE',
          assetType: 'video',
          activeAssetUrl: 'https://blob.example.com/live-take.mp4',
          isUserUpload: true,
          actualVideoDuration: 92.5,
          recordingSource: 'desktop_camera',
        },
        derived.segments[1],
      ],
    })

    expect(rederived.segments).toHaveLength(2)
    expect(rederived.segments[0].startTime).toBe(0)
    expect(rederived.segments[0].endTime).toBe(92.5)
    expect(rederived.segments[0].recordingSource).toBe('desktop_camera')
    expect(rederived.segments[1].startTime).toBe(92.5)
  })

  it('protects live_studio and user-uploaded shots from Autonomous Production Agent AI clip overwrites even when missingOnly is false', () => {
    const plan = planShotWaves(
      [
        {
          segmentId: 'seg-live-1',
          sequenceIndex: 0,
          captureMode: 'live_studio',
          hasClip: false,
        },
        {
          segmentId: 'seg-upload-2',
          sequenceIndex: 1,
          isUserUpload: true,
          hasClip: true,
        },
        {
          segmentId: 'seg-ai-3',
          sequenceIndex: 2,
          captureMode: 'ai_motion',
          hasClip: false,
        },
      ],
      {
        concurrency: 2,
        missingOnly: false,
      }
    )

    expect(plan.preservedLiveShots.map((s) => s.segmentId)).toEqual(['seg-live-1', 'seg-upload-2'])
    expect(plan.totalPendingClips).toBe(1)
    expect(plan.waves.flat().map((s) => s.segmentId)).toEqual(['seg-ai-3'])
  })

  it('prices Live Studio A-Roll share accurately in Unified Budget Engine and Blueprint Cost Estimator', () => {
    const allAi = estimateUnifiedProductionBudget({
      durationMinutes: 20,
      pipeline: 'doc_hybrid_15',
      tierName: 'starter',
    })
    const liveHybrid = estimateUnifiedProductionBudget({
      durationMinutes: 20,
      pipeline: 'doc_hybrid_15',
      tierName: 'starter',
      liveStudioShare: 0.6,
    })

    expect(liveHybrid.liveStudioMinutes).toBe(12)
    expect(liveHybrid.keptStillFrames).toBeLessThan(allAi.keptStillFrames)
    expect(liveHybrid.videoClips).toBeLessThan(allAi.videoClips)
    expect(liveHybrid.categories.audio.credits).toBeLessThan(allAi.categories.audio.credits)
    // Cloud Run master render still covers full 20-minute final composite
    expect(liveHybrid.categories.render.credits).toBe(allAi.categories.render.credits)
    expect(liveHybrid.totalCredits).toBeLessThan(allAi.totalCredits)

    const treatment = {
      title: 'Creator Hybrid Deep Dive',
      beats: [
        { title: 'Host Cold Open + Breakdown', minutes: 10 },
        { title: 'Case Study & Demo', minutes: 10 },
      ],
    }
    const bpAi = estimateBlueprintProjectCost({
      treatment,
      options: { productionMode: 'hybrid', hybridVideoShare: 0.3 },
    })
    const bpLive = estimateBlueprintProjectCost({
      treatment,
      projectMetadata: {
        productionStrategy: createProductionStrategyProfile('live_studio_hybrid'),
      },
      options: { productionMode: 'hybrid', hybridVideoShare: 0.3 },
    })

    expect(bpLive.summary.liveStudioShots).toBeGreaterThan(0)
    expect(bpLive.totalEstimatedCredits).toBeLessThan(bpAi.totalEstimatedCredits)
  })

  it('allows FlowDirector mixer trims beyond 30s and tags LIVE_STUDIO shots in the reviewer ledger', () => {
    const patch = normalizeRecommendationMixerPatch({
      summary: 'Trim 3s dead air from 85s host monologue',
      videoTrimInSec: 1.5,
      videoTrimOutSec: 82.0,
      trimEndBySec: 3.0,
    })
    expect(patch?.videoTrimInSec).toBe(1.5)
    expect(patch?.videoTrimOutSec).toBe(82.0)

    const ledger = buildShotContextLedger(
      {
        beats: [
          {
            beatId: 'beat-live-1',
            kind: 'dialogue',
            character: 'Host',
            line: 'Welcome back to the studio.',
            captureMode: 'live_studio',
          },
        ],
      },
      [
        {
          segmentId: 'seg-live-1',
          beatId: 'beat-live-1',
          startTime: 0,
          endTime: 65,
          actualVideoDuration: 65,
          captureMode: 'live_studio',
          isUserUpload: true,
        } as any,
      ]
    )
    expect(ledger).toHaveLength(1)
    expect(ledger[0].isLiveStudio).toBe(true)
    expect(ledger[0].isUserUpload).toBe(true)
    expect(ledger[0].clipDurationSec).toBe(65)
  })
})

describe('Phase 2: Desktop Camera & Teleprompter Studio & FFmpeg Silent-Clip Guard', () => {
  it('selects a safe fallback recording MIME in non-DOM test environments', () => {
    const mime = selectPreferredRecordingMime()
    expect(mime.mimeType).toMatch(/^video\/(mp4|webm)/)
    expect(['mp4', 'webm']).toContain(mime.extension)
  })

  it('includes Camera/Screen/PiP capture, teleprompter, studio backgrounds, appearance filters, broadcast voice DSP, and track cleanup in DesktopCameraStudioModal', () => {
    const modalSource = fs.readFileSync(
      path.join(
        process.cwd(),
        'src/components/vision/scene-production/DesktopCameraStudioModal.tsx'
      ),
      'utf8'
    )
    expect(modalSource).toContain('getUserMedia')
    expect(modalSource).toContain('getDisplayMedia')
    expect(modalSource).toContain('buildBroadcastVoiceGraph')
    expect(modalSource).toContain('createSelfieSegmenter')
    expect(modalSource).toContain('Continuity Locations')
    expect(modalSource).toContain('/api/vision/generate-backdrop')
    expect(modalSource).toContain('/api/upload/image')
    expect(modalSource).toContain('Skin Softening (Pro-Mist)')
    expect(modalSource).toContain('Wardrobe Continuity Check')
    expect(modalSource).toContain('Teleprompter (Lens-Aligned)')
    expect(modalSource).toContain('No 15s Cap')
    expect(modalSource).toContain('track.stop()')
    expect(modalSource).toContain('URL.revokeObjectURL')
  })

  it('computes broadcast color filters, CORS-safe Continuity backdrop URLs, and chroma key matte accurately', () => {
    expect(STUDIO_COLOR_PRESET_LIST.length).toBe(6)
    expect(STUDIO_VOICE_PRESET_LIST.length).toBe(4)
    expect(STUDIO_AI_BACKDROP_TEMPLATES.length).toBeGreaterThanOrEqual(4)

    const warmFilter = buildStudioCanvasFilterString({
      ...DEFAULT_STUDIO_LOOK_SETTINGS,
      colorPreset: 'warm_cinema',
      exposure: 10,
      warmth: 12,
    })
    expect(warmFilter).toContain('brightness(')
    expect(warmFilter).toContain('contrast(')
    expect(warmFilter).toContain('sepia(')

    const noirFilter = buildStudioCanvasFilterString({
      ...DEFAULT_STUDIO_LOOK_SETTINGS,
      colorPreset: 'bw_noir',
    })
    expect(noirFilter).toContain('grayscale(1.00)')
    expect(noirFilter).toContain('saturate(0.000)')

    expect(
      resolveCanvasSafeBackgroundUrl('https://storage.googleapis.com/sceneflow-bucket/loc-1.png')
    ).toBe('/api/proxy/image?url=https%3A%2F%2Fstorage.googleapis.com%2Fsceneflow-bucket%2Floc-1.png')
    expect(
      resolveCanvasSafeBackgroundUrl('https://abc.public.blob.vercel-storage.com/set.png')
    ).toBe('https://abc.public.blob.vercel-storage.com/set.png')

    expect(
      needsStudioCanvasPipeline(DEFAULT_STUDIO_LOOK_SETTINGS)
    ).toBe(false)
    expect(DEFAULT_STUDIO_LOOK_SETTINGS.backgroundBlurPx).toBe(0)
    expect(buildStudioCanvasFilterString(DEFAULT_STUDIO_LOOK_SETTINGS)).toBe('none')
    expect(
      needsStudioCanvasPipeline({
        ...DEFAULT_STUDIO_LOOK_SETTINGS,
        backgroundMode: 'image',
      })
    ).toBe(true)

    expect(
      needsStudioCanvasPipeline({
        ...DEFAULT_STUDIO_LOOK_SETTINGS,
        sharpness: 30,
      })
    ).toBe(true)

    // Regression checks for GPU WebGL compositor, off-thread AI worker, crisp Studio Sets, 48kHz audio & Floating PiP Controls
    const modalSrc = fs.readFileSync(
      path.join(
        process.cwd(),
        'src/components/vision/scene-production/DesktopCameraStudioModal.tsx'
      ),
      'utf8'
    )
    const dockSrc = fs.readFileSync(
      path.join(
        process.cwd(),
        'src/components/vision/scene-production/FloatingStudioControlDock.tsx'
      ),
      'utf8'
    )
    const engineSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/vision/desktopCameraStudioEngine.ts'),
      'utf8'
    )
    const workerSrc = fs.readFileSync(
      path.join(process.cwd(), 'public/workers/selfie-segmenter.worker.js'),
      'utf8'
    )
    expect(modalSrc).not.toContain('<video ref={rawCamVideoRef} className="hidden"')
    expect(modalSrc).not.toContain('<video ref={pipScreenVideoRef} className="hidden"')
    expect(modalSrc).not.toContain('video/mp4;codecs=avc1.42E01E')
    expect(modalSrc).not.toContain('canvas.captureStream(0)')
    expect(modalSrc).toContain('echoCancellation: false')
    expect(modalSrc).toContain('sampleRate: { ideal: 48000 }')
    expect(modalSrc).toContain('FloatingStudioControlDock')
    expect(modalSrc).toContain('documentPictureInPicture')
    expect(modalSrc).toContain('handleSwitchSharedScreen')
    expect(modalSrc).toContain('Close-Up Detail Clarity (Sharpness)')
    expect(dockSrc).toContain('Screen + Cam')
    expect(dockSrc).toContain('Full Cam')
    expect(dockSrc).toContain('SceneFlow')
    expect(engineSrc).toContain('uSharpness')
    expect(engineSrc).toContain('inspectHardwareCapture')
    expect(engineSrc).toContain('playStudioChime')
    expect(modalSrc).toContain('video/mp4;codecs=avc1.640028,mp4a.40.2')
    expect(modalSrc).toContain('createWorkerSelfieSegmenter')
    expect(modalSrc).toContain('createStudioWebGLCompositor')
    expect(modalSrc).toContain('createCanvasRecordingTrack')
    expect(modalSrc).toContain('startBackgroundSafeHeartbeat')
    expect(modalSrc).toContain('perfBadgeRef')
    expect(modalSrc).toContain('vuFillRef')
    expect(engineSrc).toContain('preserveDrawingBuffer: true')
    expect(workerSrc).toContain('selfie_segmenter_landscape.tflite')
    expect(workerSrc).toContain('confidenceMasks')
    expect(workerSrc).toContain('.close()')

    // Chroma key: pixel 0 is bright green screen (keyed out), pixel 1 is warm skin tone (preserved opaque)
    const pixels = new Uint8ClampedArray([
      25, 220, 35, 255,
      210, 165, 138, 255,
    ])
    applyChromaKeyMask(pixels, 'green', 55)
    expect(pixels[3]).toBe(0)
    expect(pixels[7]).toBe(255)
  })

  it('guards silent uploaded video streams in docker/ffmpeg-renderer/ffmpeg_utils.py', () => {
    const pySource = fs.readFileSync(
      path.join(process.cwd(), 'docker/ffmpeg-renderer/ffmpeg_utils.py'),
      'utf8'
    )
    expect(pySource).toContain("bool(seg_probe.get('audio_codec'))")
    expect(pySource).toContain("if not is_still and audio_source == 'original' and has_input_audio:")
  })

  it('surfaces Desktop Camera & Teleprompter Studio on the Landing Page, /for/creators, Key Features, and translations', () => {
    const landingSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/LandingPageClient.tsx'),
      'utf8'
    )
    const creatorsSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/marketing/SocialCreatorsSolutionPage.tsx'),
      'utf8'
    )
    const catalogSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/config/landing/platformFeatureCatalog.ts'),
      'utf8'
    )
    const enJson = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'messages/en.json'), 'utf8')
    ) as Record<string, any>
    const esJson = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'messages/es.json'), 'utf8')
    ) as Record<string, any>

    expect(landingSrc).toContain('DesktopCameraStudioSpotlightStrip')
    expect(creatorsSrc).toContain('DesktopCameraStudioSpotlightStrip')
    expect(catalogSrc).toContain("icon: 'desktopCameraStudio'")
    expect(enJson.desktopStudioSpotlight?.cards?.length).toBe(4)
    expect(esJson.desktopStudioSpotlight?.headlineLead).toBeTruthy()
    expect(esJson.desktopStudioSpotlight?.headlineLead).not.toBe(
      enJson.desktopStudioSpotlight?.headlineLead
    )
  })

  it('builds Kling Avatar payloads & computes per-second credits for std (720p) and pro (1080p)', () => {
    const body = buildKlingAvatarBody(
      {
        image: 'https://cdn.example.com/host-2k.png',
        soundFile: 'https://cdn.example.com/voice.wav',
        prompt: 'A'.repeat(3000),
        mode: 'pro',
        externalTaskId: 'host-seg-1',
      },
      'https://cdn.example.com/host-2k.png'
    )
    expect(body.image).toBe('https://cdn.example.com/host-2k.png')
    expect(body.sound_file).toBe('https://cdn.example.com/voice.wav')
    expect(body.mode).toBe('pro')
    expect(body.external_task_id).toBe('host-seg-1')
    expect(String(body.prompt).length).toBe(2500)

    expect(VIDEO_CREDITS.KLING_AVATAR_STD_PER_SEC).toBe(18)
    expect(VIDEO_CREDITS.KLING_AVATAR_PRO_PER_SEC).toBe(28)
    expect(
      getKlingCreditsForGeneration({ durationSeconds: 10, quality: 'std', operation: 'avatar' })
    ).toBe(180)
    expect(
      getKlingCreditsForGeneration({ durationSeconds: 10, quality: 'pro', operation: 'avatar' })
    ).toBe(280)
    expect(
      getKlingCreditsForGeneration({ durationSeconds: 1, quality: 'std', operation: 'avatar' })
    ).toBe(54) // clamped to 3s minimum billed duration
  })

  it('encodes 48 kHz mono browser PCM audio into standard RIFF/WAVE blobs for Kling compatibility', async () => {
    const sampleRate = 48000
    const samples = new Float32Array([0, 0.5, -0.5, 1.0, -1.0, 0.25])
    const mockBuffer = {
      sampleRate,
      length: samples.length,
      numberOfChannels: 1,
      getChannelData: () => samples,
    } as unknown as AudioBuffer

    const wavBlob = encodeAudioBufferToWavBlob(mockBuffer)
    expect(wavBlob.type).toBe('audio/wav')
    expect(wavBlob.size).toBe(44 + samples.length * 2)

    const bytes = new Uint8Array(await wavBlob.arrayBuffer())
    const header = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3])
    const waveTag = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11])
    expect(header).toBe('RIFF')
    expect(waveTag).toBe('WAVE')
    expect(CURATED_AI_STUDIO_VOICES.length).toBeGreaterThanOrEqual(8)
  })

  it('ships Phase 1 & Phase 2 Studio Host APIs with auth, credit metering, i18n, and 2K Continuity Relight', () => {
    const avatarRoute = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/kling/avatar/route.ts'),
      'utf8'
    )
    const f2vLipsyncRoute = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/kling/host-f2v-lipsync/route.ts'),
      'utf8'
    )
    const composePlateRoute = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/vision/compose-host-plate/route.ts'),
      'utf8'
    )

    for (const src of [avatarRoute, f2vLipsyncRoute, composePlateRoute]) {
      expect(src).toContain('getServerSession')
      expect(src).toContain('CreditService.ensureCredits')
      expect(src).toContain('CreditService.charge')
      expect(src).toContain('resolveRequestStoryLocale')
      expect(src).toContain('englishForModel')
    }

    expect(avatarRoute).toContain('runKlingAvatar')
    expect(avatarRoute).toContain("operation: 'avatar'")
    expect(f2vLipsyncRoute).toContain('runKlingVideo')
    expect(f2vLipsyncRoute).toContain('runKlingLipSync')
    expect(composePlateRoute).toContain("imageSize: '2K'")
    expect(composePlateRoute).toContain("personGeneration: 'allow_adult'")
    expect(composePlateRoute).toContain("pose === 'closing'")
  })

  it('wires StudioHostPresenterModal with all 4 voice options, Phase 2 relight, and multi-language dub streams', () => {
    const modalSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/vision/scene-production/StudioHostPresenterModal.tsx'),
      'utf8'
    )
    const gallerySrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/vision/scene-production/BeatVideoGallery.tsx'),
      'utf8'
    )
    const consoleSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/vision/scene-production/DirectorConsoleImpl.tsx'),
      'utf8'
    )

    // All 4 voice options + Phase 2 Continuity Relight + 3 motion engines
    expect(modalSrc).toContain('/api/tts/google')
    expect(modalSrc).toContain('/api/tts/elevenlabs')
    expect(modalSrc).toContain('buildBroadcastVoiceGraph')
    expect(modalSrc).toContain('encodeAudioBufferToWavBlob')
    expect(modalSrc).toContain('/api/vision/compose-host-plate')
    expect(modalSrc).toContain('/api/kling/avatar')
    expect(modalSrc).toContain('/api/kling/host-f2v-lipsync')
    expect(modalSrc).toContain('/api/kling/lipsync/segment')

    // Gallery & DirectorConsole integration (works on English master + dubbed language streams)
    expect(gallerySrc).toContain('StudioHostPresenterModal')
    expect(gallerySrc).toContain('2K Host Studio')
    expect(gallerySrc).toContain('Host Dub')
    expect(consoleSrc).toContain('studioHostCharacters')
    expect(consoleSrc).toContain('studioSceneAudioTracks')
    expect(consoleSrc).toContain('handleAttachStudioHostClip')
  })
})

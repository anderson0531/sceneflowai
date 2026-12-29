import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

import {
  ANTI_SLOP_THUMBNAIL_NEGATIVE_PROMPT,
  buildEditorialThumbnailPhotoPrompt,
  evaluatePackagingHeuristics,
  PACKAGING_ARCHETYPES,
  PACKAGING_TYPOGRAPHY_STYLES,
} from '@/lib/creator/packagingLab'
import {
  buildHostPodcastVideoPrompt,
  buildMultiCamHostPlatePrompt,
  DARK_KEY_STUDIO_PRESETS,
  DEFAULT_HOST_STUDIO_PRESET_ID,
  DEFAULT_THREE_CAM_PACK,
  evaluateStudioBackdropLuminance,
  HOST_BOOM_MIC_CLEARANCE_DIRECTIVE,
  selectNextHostCameraAngle,
  VIRTUAL_CAMERA_ANGLES,
} from '@/lib/creator/multiCamVirtualStudio'
import { analyzeSceneRetentionPacing } from '@/lib/creator/retentionPacingEngine'
import {
  applyBroadcastPolish,
  computeKeepRanges,
  computeRoughCutStats,
  normalizeTranscriptTokens,
  spliceAudioBufferToCleanWavBlob,
} from '@/lib/creator/roughCutEngine'
import {
  buildCaptionCuesFromSpokenSegments,
  compileKineticCaptionsToRenderOverlays,
  exportCaptionCuesToAss,
  exportCaptionCuesToSrt,
  KINETIC_CAPTION_PRESETS,
} from '@/lib/creator/kineticCaptionsEngine'
import {
  computeGlobalAutopilotMatrix,
  HOST_SHORTS_SAFE_ZONE_PROMPT_HINT,
  recommendShortsReframeMode,
  shouldRenderHostMasterIn16x9,
} from '@/lib/creator/shortsAndAutopilot'
import {
  DEFAULT_CREATOR_BRAND_KIT,
  mergeBrandKitIntoMetadata,
  readBrandKitFromMetadata,
} from '@/lib/creator/brandKit'
import type { SceneSegment } from '@/components/vision/scene-production/types'

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

describe('8-Pillar SceneFlow Creator Automation Suite', () => {
  it('Pillar 1: enforces anti-cartoon / zero-AI-text photography and pro CTR non-redundancy heuristics', () => {
    const prompt = buildEditorialThumbnailPhotoPrompt({
      archetype: 'documentary_authority',
      episodeConcept: 'How solo creators build studio-grade episodes without retakes',
      hasRealHostPhoto: true,
      hasStudioReference: true,
      visualPropHint: 'broadcast condenser microphone',
    })

    expect(prompt).toContain('EXACT real person from Reference [1]')
    expect(prompt).toContain('ABSOLUTELY ZERO text')
    expect(prompt).toContain('zero cartoon shading')
    expect(ANTI_SLOP_THUMBNAIL_NEGATIVE_PROMPT).toContain('cartoon')
    expect(ANTI_SLOP_THUMBNAIL_NEGATIVE_PROMPT).toContain('neon glow outline')
    expect(Object.keys(PACKAGING_ARCHETYPES)).toHaveLength(3)
    expect(Object.keys(PACKAGING_TYPOGRAPHY_STYLES)).toHaveLength(4)

    // Strong non-redundant packaging
    const good = evaluatePackagingHeuristics({
      videoTitle: 'Why 1 Real Photo Beats a $3,000 Studio Camera',
      thumbnailHeadline: 'ZERO RETAKES',
      placement: 'left',
      hasRealHostPhoto: true,
    })
    expect(good.isTooWordy).toBe(false)
    expect(good.isRedundantWithTitle).toBe(false)
    expect(good.warnings).toHaveLength(0)
    expect(good.score).toBeGreaterThanOrEqual(90)

    // Wordy + redundant + missing real host photo
    const bad = evaluatePackagingHeuristics({
      videoTitle: 'How to Fix Your Studio Camera Lighting Today For YouTube Creators Fast',
      thumbnailHeadline: 'How To Fix Your Studio Camera Lighting Today',
      placement: 'left',
      hasRealHostPhoto: false,
    })
    expect(bad.isTooWordy).toBe(true)
    expect(bad.isRedundantWithTitle).toBe(true)
    expect(bad.warnings.length).toBeGreaterThanOrEqual(3)
    expect(bad.score).toBeLessThan(55)
  })

  it('Pillar 2: builds matched 3-Angle Multi-Cam Virtual Studio prompts anchored to the exact studio set', () => {
    expect(DEFAULT_THREE_CAM_PACK).toEqual(['wide_desk', 'tight_closeup', 'side_45_left'])
    expect(VIRTUAL_CAMERA_ANGLES.side_45_left.camLabel).toContain('45°')

    const camCPrompt = buildMultiCamHostPlatePrompt({
      angle: 'side_45_left',
      hasStudioLocation: true,
      hasAnchorPlate: true,
      directionNote: 'Warm key light from camera-left',
    })
    expect(camCPrompt).toContain('simultaneous second-camera angle')
    expect(camCPrompt).toContain('EXACT same studio shoot as Reference [2]')
    expect(camCPrompt).toContain('zero cartoon stylization')
  })

  it('Pillar 3: audits talking-head cadence and schedules zero-credit FFmpeg 112% punch-ins, angle cuts & B-roll cutaways', () => {
    const mockSegments = [
      {
        segmentId: 'seg-1',
        sequenceIndex: 0,
        startTime: 0,
        endTime: 8,
        dialogueLines: [{ id: 'l1', character: 'Host', line: 'Welcome back to the studio.', covered: true }],
      },
      {
        segmentId: 'seg-2',
        sequenceIndex: 1,
        startTime: 8,
        endTime: 16,
        dialogueLines: [{ id: 'l2', character: 'Host', line: 'Here are 3 rules that save 80% of editing time.', covered: true }],
      },
      {
        segmentId: 'seg-3',
        sequenceIndex: 2,
        startTime: 16,
        endTime: 24,
        dialogueLines: [{ id: 'l3', character: 'Host', line: 'Most creators still waste hours on retakes.', covered: true }],
      },
      {
        segmentId: 'seg-4',
        sequenceIndex: 3,
        startTime: 24,
        endTime: 50,
        captureMode: 'live_studio',
        actualVideoDuration: 26,
        dialogueLines: [{ id: 'l4', character: 'Host', line: 'Long uncut studio breakdown explaining every detail.', covered: true }],
      },
    ] as unknown as SceneSegment[]

    const audit = analyzeSceneRetentionPacing(mockSegments)
    expect(audit.flaggedShots).toBeGreaterThanOrEqual(3)
    expect(audit.longestStaticStretchSec).toBe(50)
    expect(audit.actions[1].recommendedPunchInScale).toBe(1.12)
    expect(audit.actions[1].graphicCalloutText).toBe('3 RULES')
    expect(audit.actions[2].interruptType).toBe('broll_cutaway')
    expect(audit.actions[3].brollSuggestion).toContain('26s')
  })

  it('Pillar 4: detects silences, fillers, and false-start retakes and splices lossless crossfaded WAV audio', async () => {
    const tokens = normalizeTranscriptTokens(
      [
        { text: 'So', startSec: 0.1, endSec: 0.3 },
        { text: 'um', startSec: 0.35, endSec: 0.6 },
        { text: 'today', startSec: 1.4, endSec: 1.7 },
        { text: 'we', startSec: 1.72, endSec: 1.9 },
        { text: 'today', startSec: 2.0, endSec: 2.3 },
        { text: 'we', startSec: 2.32, endSec: 2.5 },
        { text: 'ship', startSec: 2.55, endSec: 2.9 },
      ],
      0.45
    )

    expect(tokens.some((t) => t.kind === 'filler')).toBe(true)
    expect(tokens.some((t) => t.kind === 'silence')).toBe(true)
    expect(tokens.some((t) => t.kind === 'retake')).toBe(true)

    const polished = applyBroadcastPolish(tokens)
    const stats = computeRoughCutStats(polished)
    expect(stats.removedCount).toBeGreaterThanOrEqual(4)
    expect(stats.savedSec).toBeGreaterThan(0.5)

    const keepRanges = computeKeepRanges(polished, 0.02)
    expect(keepRanges.length).toBeGreaterThanOrEqual(1)

    // Splice a synthetic 3s mono AudioBuffer cleanly into a valid RIFF/WAVE Blob
    const sr = 16000
    const pcm = new Float32Array(sr * 3).fill(0.15)
    const mockAudio = {
      sampleRate: sr,
      length: pcm.length,
      numberOfChannels: 1,
      getChannelData: () => pcm,
    } as unknown as AudioBuffer

    const { blob, durationSec } = spliceAudioBufferToCleanWavBlob(mockAudio, keepRanges, 12)
    expect(blob.type).toBe('audio/wav')
    expect(durationSec).toBeGreaterThan(0.5)
    expect(durationSec).toBeLessThan(2.5)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    expect(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3])).toBe('RIFF')
    expect(String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11])).toBe('WAVE')
  })

  it('Pillar 5: compiles viral kinetic captions (.SRT, .ASS, FFmpeg overlays) & upgrades Cloud Run FFmpeg mastering', () => {
    const cues = buildCaptionCuesFromSpokenSegments(
      [{ text: 'Zero retakes and broadcast sound every single episode.', startSec: 0, endSec: 4.5 }],
      'hormozi_pop'
    )
    expect(cues.length).toBeGreaterThanOrEqual(3)
    expect(cues[0].text).toBe('ZERO RETAKES AND')

    const overlays9x16 = compileKineticCaptionsToRenderOverlays(cues, 'hormozi_pop', '9:16')
    // Must stay above TikTok/Reels bottom 22% UI danger zone
    expect(overlays9x16[0].position.y).toBe(KINETIC_CAPTION_PRESETS.hormozi_pop.yPercent9x16)
    expect(overlays9x16[0].position.y).toBeLessThanOrEqual(75)

    const srt = exportCaptionCuesToSrt(cues)
    expect(srt).toContain('00:00:00,000 -->')
    const ass = exportCaptionCuesToAss(cues, 'hormozi_pop', '9:16')
    expect(ass).toContain('PlayResX: 1080')
    expect(ass).toContain('PlayResY: 1920')
    expect(ass).toContain('Dialogue: 0,')

    // Cloud Run FFmpeg renderer verifies podcast -16 LUFS, punch-in zoom, 9:16 reframing & sidechain ducking
    const py = readRepoFile('docker/ffmpeg-renderer/ffmpeg_utils.py')
    expect(py).toContain("loudness_target == 'podcast-16lufs'")
    expect(py).toContain('def build_punch_in_filter')
    expect(py).toContain('def resolve_portrait_framing_mode')
    expect(py).toContain("framing_mode == 'crop_fill'")
    expect(py).toContain("framing_mode == 'blur_pillarbox'")
    expect(py).toContain("framing_mode == 'split_screen'")
    expect(py).toContain('sidechaincompress=threshold=0.03')
  })

  it('Pillars 6, 7 & 8: selects smart 9:16 reframe modes, computes Global Autopilot readiness, and persists Brand Kit', () => {
    expect(recommendShortsReframeMode({ isTalkingHead: true, hasScreenRecording: true })).toBe(
      'split_screen'
    )
    expect(recommendShortsReframeMode({ isTalkingHead: true })).toBe('crop_fill')
    expect(recommendShortsReframeMode({ isTalkingHead: false, isWideAction: true })).toBe(
      'blur_pillarbox'
    )

    const matrix = computeGlobalAutopilotMatrix({
      targetLanguages: ['es', 'ja'],
      youtubeByLanguage: {
        es: {
          language: 'es',
          title: 'Sin Retomas',
          description: '0:00 Intro',
          thumbnailUrl: 'https://cdn.example.com/es.jpg',
          privacyStatus: 'private',
          status: 'ready',
        },
      },
      availableStreamLanguages: ['en', 'es'],
      renderedStreamLanguages: ['en', 'es'],
      audioDubLanguages: ['es'],
      lipSyncedLanguages: ['es'],
    })
    expect(matrix).toHaveLength(2)
    expect(matrix[0].language).toBe('es')
    expect(matrix[0].readinessPct).toBe(100)
    expect(matrix[1].language).toBe('ja')
    expect(matrix[1].readinessPct).toBe(0)

    const nextMeta = mergeBrandKitIntoMetadata(
      { existingKey: true },
      {
        ...DEFAULT_CREATOR_BRAND_KIT,
        channelName: 'SceneFlow Labs',
        loudnessTarget: 'podcast-16lufs',
        virtualCameraPlates: {
          wide_desk: 'https://cdn.example.com/cam-a.png',
          tight_closeup: 'https://cdn.example.com/cam-b.png',
          side_45_left: 'https://cdn.example.com/cam-c.png',
        },
      }
    )
    const hydrated = readBrandKitFromMetadata(nextMeta)
    expect(hydrated.channelName).toBe('SceneFlow Labs')
    expect(hydrated.loudnessTarget).toBe('podcast-16lufs')
    expect(hydrated.virtualCameraPlates.side_45_left).toBe('https://cdn.example.com/cam-c.png')
  })

  it('wires all new Creator Suite APIs (auth + story-locale compliant) and Studio UI entry points cleanly', () => {
    const apiFiles = [
      'src/app/api/creator/packaging/generate/route.ts',
      'src/app/api/creator/packaging/audit/route.ts',
      'src/app/api/creator/retention-audit/route.ts',
      'src/app/api/creator/rough-cut/transcribe/route.ts',
      'src/app/api/creator/shorts/hunt/route.ts',
      'src/app/api/creator/global-autopilot/route.ts',
      'src/app/api/creator/show-notes/route.ts',
    ]
    for (const file of apiFiles) {
      const src = readRepoFile(file)
      expect(src).toContain('getServerSession')
      expect(src).toContain('resolveRequestStoryLocale')
    }

    expect(readRepoFile('src/app/api/creator/shorts/render/route.ts')).toContain("aspectRatio: '9:16'")
    expect(readRepoFile('src/components/publishing/PublishingManager.tsx')).toContain('CreatorGrowthSuite')
    expect(readRepoFile('src/components/production/ProductionStreamsManager.tsx')).toContain('Creator Growth Suite')
    expect(readRepoFile('src/components/vision/scene-production/BeatVideoGallery.tsx')).toContain('RetentionDirectorModal')
    expect(readRepoFile('src/components/vision/scene-production/StudioHostPresenterModal.tsx')).toContain('TextBasedRoughCutModal')
    expect(readRepoFile('src/components/vision/scene-production/StudioHostPresenterModal.tsx')).toContain('3-Cam Virtual Studio Pack')
  })

  it('spotlights the 8-Pillar Creator Automation Suite and upgraded Recording & 2K Host Studio on Landing Page, /for/creators, and #key-features', () => {
    const landingSrc = readRepoFile('src/app/LandingPageClient.tsx')
    const heroSrc = readRepoFile('src/components/landing/ImaginePossibilitiesHero.tsx')
    const creatorsSrc = readRepoFile('src/components/marketing/SocialCreatorsSolutionPage.tsx')
    const desktopSpotlightSrc = readRepoFile('src/components/landing/DesktopCameraStudioSpotlightStrip.tsx')
    const creatorSpotlightSrc = readRepoFile('src/components/landing/CreatorAutomationSuiteSpotlight.tsx')
    const catalogSrc = readRepoFile('src/config/landing/platformFeatureCatalog.ts')
    const iconsSrc = readRepoFile('src/components/landing/keyFeatureIcons.ts')
    const shotsSrc = readRepoFile('src/config/landing/keyFeatureScreenshots.ts')
    const enJson = JSON.parse(readRepoFile('messages/en.json')) as Record<string, any>

    expect(landingSrc).toContain('CreatorAutomationSuiteSpotlight')
    expect(landingSrc).toContain('DesktopCameraStudioSpotlightStrip')
    expect(landingSrc).toContain("trAct('howItWorks.quickLinks.recordingStudio'")
    expect(landingSrc).toContain("trAct('howItWorks.quickLinks.creatorAutomation'")
    expect(heroSrc).toContain('hero-primary-cta-row')
    expect(heroSrc).not.toContain('initial={{ opacity: 0')
    expect(heroSrc).toContain('rtl:rotate-180')
    expect(desktopSpotlightSrc).toContain('formatLandingCurrency(9, locale)')
    expect(desktopSpotlightSrc).toContain('rtl:rotate-180')
    expect(creatorSpotlightSrc).toContain('creator-automation-visual-proof')
    expect(creatorSpotlightSrc).toContain("tr('visualProof.badMockMeta'")
    expect(creatorSpotlightSrc).toContain("tr('visualProof.goodPhotoBadge'")
    expect(creatorSpotlightSrc).toContain('formatLandingCurrency(9, locale)')
    expect(creatorSpotlightSrc).toContain('rtl:rotate-180')
    expect(creatorsSrc).toContain('CreatorAutomationSuiteSpotlight')
    expect(catalogSrc).toContain("icon: 'creatorAutomationSuite'")
    expect(iconsSrc).toContain('creatorAutomationSuite:')
    expect(shotsSrc).toContain('creatorAutomationSuite:')
    expect(enJson.creatorAutomationSpotlight?.pillars?.length).toBe(8)
    expect(enJson.creatorAutomationSpotlight?.ctaStart).toContain('{price}')
    expect(enJson.creatorAutomationSpotlight?.visualProof?.badMockMeta).toBeTruthy()
    expect(enJson.creatorAutomationSpotlight?.visualProof?.goodPhotoBadge).toBeTruthy()
    expect(enJson.desktopStudioSpotlight?.cards?.length).toBe(4)
    expect(enJson.desktopStudioSpotlight?.ctaStart).toContain('{price}')
    expect(landingSrc).toContain('HostAvatarContinuitySpotlight')
    expect(creatorsSrc).toContain('HostAvatarContinuitySpotlight')
    const vspSrc = readRepoFile('src/components/marketing/VspSolutionPage.tsx')
    expect(vspSrc).toContain('HostAvatarContinuitySpotlight')
    expect(enJson.hostAvatarSpotlight?.personas?.length).toBe(3)
    expect(enJson.hostAvatarSpotlight?.ctaStart).toContain('{price}')
  })

  it('Podcast Host Cloning Benchmark Rules: enforces dark-key studio presets, bright-wall warning, intentional Multi-Cam alternation, Triple-Stack + Two-Host prompts, and 16:9->9:16 crop policy', () => {
    // T1/T2: Dark-key default presets & bright-wall contrast guardrail
    expect(Object.keys(DARK_KEY_STUDIO_PRESETS)).toHaveLength(4)
    expect(DARK_KEY_STUDIO_PRESETS[DEFAULT_HOST_STUDIO_PRESET_ID].estimatedLuminance).toBeLessThan(0.35)
    expect(evaluateStudioBackdropLuminance(0.24).severity).toBe('optimal')
    const brightCheck = evaluateStudioBackdropLuminance(0.78)
    expect(brightCheck.isTooBrightForHostClone).toBe(true)
    expect(brightCheck.severity).toBe('warning')
    expect(brightCheck.warningMessage).toContain('Dark-wood')

    // T8/T9: Intentional Multi-Cam Alternation guarantees next angle != previous angle
    let prevAngle = selectNextHostCameraAngle(null, 0)
    for (let i = 1; i <= 6; i++) {
      const nextAngle = selectNextHostCameraAngle(prevAngle, i)
      expect(nextAngle).not.toBe(prevAngle)
      prevAngle = nextAngle
    }
    expect(VIRTUAL_CAMERA_ANGLES.side_45_left.eyelineDirective).toContain('off-camera primary lens')

    // Retention engine flags consecutive <=10s non-EXT host beats as requiring intentional angle cuts
    const shortHostSegments = [
      {
        segmentId: 'h1',
        sequenceIndex: 0,
        startTime: 0,
        endTime: 10,
        generationMethod: 'REF',
        dialogueLines: [{ id: 'd1', character: 'Host', line: 'Welcome back to the podcast.', covered: true }],
      },
      {
        segmentId: 'h2',
        sequenceIndex: 1,
        startTime: 10,
        endTime: 20,
        generationMethod: 'REF',
        dialogueLines: [{ id: 'd2', character: 'Host', line: 'Here is our second angle.', covered: true }],
      },
    ] as unknown as SceneSegment[]
    const hostAudit = analyzeSceneRetentionPacing(shortHostSegments)
    expect(hostAudit.actions[1].requiresIntentionalAngleCut).toBe(true)
    expect(hostAudit.actions[1].recommendedCameraAngle).not.toBe(
      hostAudit.actions[0].recommendedCameraAngle
    )

    // T2/T8/T13: Triple-Stack single-host prompt with boom mic clearance & gesture-dialogue sync
    const singleHostPrompt = buildHostPodcastVideoPrompt({
      hostToken: '@Me',
      angle: 'side_45_left',
      spokenDialogue: 'Three rules for authentic creator avatars.',
      hasStudioLocationRef: true,
      hasWardrobeRef: true,
      includeBoomMic: true,
      shortsSafeZone: true,
      gestureCue: 'counting three points naturally on fingers',
    })
    expect(singleHostPrompt).toContain('studio location reference image')
    expect(singleHostPrompt).toContain('wardrobe reference photo')
    expect(singleHostPrompt).toContain(HOST_BOOM_MIC_CLEARANCE_DIRECTIVE)
    expect(singleHostPrompt).toContain('off-camera primary lens')
    expect(singleHostPrompt).toContain('sync the hand gestures and visual beats directly with the spoken dialogue')
    expect(singleHostPrompt).toContain('vertical 9:16 reframing')

    // T12: Two-host banter prompt cleanly separates host + co-host
    const twoHostPrompt = buildHostPodcastVideoPrompt({
      hostToken: '@Me',
      angle: 'wide_desk',
      spokenDialogue: 'Are creators ready to clone themselves?',
      hasStudioLocationRef: true,
      coHost: {
        description: 'female co-host in olive blazer and glasses',
        replyLine: 'Only if the voice stays human!',
        voiceContrastCue: 'distinct bright female voice',
      },
    })
    expect(twoHostPrompt).toContain('two-shot medium framing')
    expect(twoHostPrompt).toContain('distinct bright female voice')
    expect(twoHostPrompt).toContain('Only if the voice stays human!')

    // T4: 16:9 Master -> 9:16 FFmpeg crop_fill default for Avatar Hosts
    expect(recommendShortsReframeMode({ isTalkingHead: false, isAvatarHost: true })).toBe('crop_fill')
    const masterPolicy = shouldRenderHostMasterIn16x9({ isAvatarHost: true })
    expect(masterPolicy.render16x9Master).toBe(true)
    expect(masterPolicy.reframeMode).toBe('crop_fill')
    expect(HOST_SHORTS_SAFE_ZONE_PROMPT_HINT).toContain('9:16')
  })
})

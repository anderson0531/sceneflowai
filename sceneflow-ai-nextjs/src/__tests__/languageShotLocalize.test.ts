import { describe, expect, it } from 'vitest'
import {
  AUTO_SLOW_VIDEO_MIN_RATE,
  HYBRID_DUB_VIDEO_MIN_RATE,
  HYBRID_SLOW_VIDEO_MIN_RATE,
  MAX_DUB_AUDIO_PLAYBACK_RATE,
  clampDubAudioPlaybackRate,
  computeDubAudioSpeedForVideo,
  computeSlowVideoRateForDub,
  mergeLanguageShotConfigs,
  presentSegmentForShotMethod,
  resolveHybridDubTiming,
  resolveLanguageShotMethod,
  resolveShotVideoPlaybackRate,
  videoWallDurationSec,
} from '@/lib/scene/languageShotLocalize'
import {
  isMasterStreamLanguage,
  resolveProjectMasterLanguage,
} from '@/lib/scene/languageClipVersions'
import { listIncludedBeatVideos } from '@/lib/scene/mixerBeatInclude'
import { buildCanonicalSceneRenderSpec } from '@/lib/streams/buildCanonicalSceneRenderSpec'
import { buildSceneDubRenderRequest } from '@/lib/streams/streamLocalize'
import type { SceneSegment } from '@/components/vision/scene-production/types'

describe('resolveLanguageShotMethod', () => {
  it('defaults to double when no language clip exists', () => {
    expect(resolveLanguageShotMethod({})).toBe('double')
  })

  it('defaults to regenerate when a localized language clip exists and no method is explicitly configured', () => {
    expect(resolveLanguageShotMethod({ hasLanguageClip: true })).toBe('regenerate')
    expect(
      resolveLanguageShotMethod({
        config: { method: 'double' },
        hasLanguageClip: true,
      })
    ).toBe('double')
  })

  it('keeps an explicit choice ahead of the legacy scene-wide switch', () => {
    expect(
      resolveLanguageShotMethod({
        config: { method: 'regenerate' },
        klingLipsyncEnabled: true,
        legacyLocalizeLipsync: true,
      })
    ).toBe('regenerate')
  })

  it('coerces legacy scene-wide Kling lipsync switches to double in the 2-way model unless allowLegacyLipsync is set', () => {
    expect(resolveLanguageShotMethod({ klingLipsyncEnabled: true })).toBe('double')
    expect(resolveLanguageShotMethod({ legacyLocalizeLipsync: true })).toBe('double')
    expect(
      resolveLanguageShotMethod({ config: { method: 'lipsync' }, hasLanguageClip: false })
    ).toBe('double')
    expect(
      resolveLanguageShotMethod({ config: { method: 'lipsync' }, hasLanguageClip: true })
    ).toBe('regenerate')
    expect(
      resolveLanguageShotMethod({ klingLipsyncEnabled: true, allowLegacyLipsync: true })
    ).toBe('lipsync')
  })
})

describe('video playback rate', () => {
  it('clamps to the dialogue speed range and treats a missing rate as 1', () => {
    expect(resolveShotVideoPlaybackRate(undefined)).toBe(1)
    expect(resolveShotVideoPlaybackRate({ videoPlaybackRate: 2 })).toBe(1.5)
    expect(resolveShotVideoPlaybackRate({ videoPlaybackRate: 0.1 })).toBe(0.5)
    expect(videoWallDurationSec(8, 1.25)).toBeCloseTo(6.4)
  })

  it('drops invalid methods when merging saved configs and preserves signageText', () => {
    const merged = mergeLanguageShotConfigs({
      beat_a: { method: 'lipsync', videoPlaybackRate: 1.1, signageText: 'Abierto' },
      beat_b: { method: 'nope' as 'double' },
    })
    expect(merged.beat_a).toEqual({
      method: 'lipsync',
      videoPlaybackRate: 1.1,
      signageText: 'Abierto',
    })
    expect(merged.beat_b).toBeUndefined()
  })

  it('computes slowed video rate for longer dubbed audio (e.g. 10s clip -> up to 15s)', () => {
    const fit15 = computeSlowVideoRateForDub(10, 15, AUTO_SLOW_VIDEO_MIN_RATE)
    expect(fit15.videoPlaybackRate).toBe(0.67)
    expect(fit15.stretchedVideoSec).toBeCloseTo(10 / 0.67, 2)

    const fit12 = computeSlowVideoRateForDub(10, 12.5, AUTO_SLOW_VIDEO_MIN_RATE)
    expect(fit12.videoPlaybackRate).toBe(0.8)
    expect(fit12.stretchedVideoSec).toBeCloseTo(12.5, 2)
    expect(fit12.remainingHoldSec).toBe(0)

    const hybrid = computeSlowVideoRateForDub(10, 15, HYBRID_SLOW_VIDEO_MIN_RATE)
    expect(hybrid.videoPlaybackRate).toBe(0.8)
    expect(hybrid.stretchedVideoSec).toBeCloseTo(12.5, 2)
    expect(hybrid.remainingHoldSec).toBeCloseTo(2.5, 2)
  })

  it('hard-caps dubbed audio speed at 1.15x even when a higher max is requested', () => {
    expect(MAX_DUB_AUDIO_PLAYBACK_RATE).toBe(1.15)
    expect(clampDubAudioPlaybackRate(1.25)).toBe(1.15)
    const fit12 = computeDubAudioSpeedForVideo(10, 12, 1.25)
    expect(fit12.audioPlaybackRate).toBe(1.15)
    expect(fit12.compressedAudioSec).toBeCloseTo(12 / 1.15, 2)

    const fit11 = computeDubAudioSpeedForVideo(10, 11, 1.15)
    expect(fit11.audioPlaybackRate).toBe(1.1)
    expect(fit11.compressedAudioSec).toBeCloseTo(10, 2)
  })

  it('resolves the 15s hybrid dub timing ladder: handle expansion -> 0.85x video -> 1.15x audio cap -> push-hold', () => {
    // 1. Fits trimmed window directly
    const fitsTrimmed = resolveHybridDubTiming({
      trimmedPlayableSec: 9,
      rawMasterDurationSec: 15,
      dubAudioSec: 8.5,
    })
    expect(fitsTrimmed.strategy).toBe('fits_trimmed')
    expect(fitsTrimmed.videoPlaybackRate).toBe(1)
    expect(fitsTrimmed.audioPlaybackRate).toBe(1)

    // 2. Expands into unused 15s Master handle at 1.00x video / 1.00x audio!
    const expanded = resolveHybridDubTiming({
      trimmedPlayableSec: 9,
      rawMasterDurationSec: 15,
      dubAudioSec: 12.5,
    })
    expect(expanded.strategy).toBe('expand_master_handle')
    expect(expanded.effectiveTrimOutSec).toBeCloseTo(12.5, 2)
    expect(expanded.videoPlaybackRate).toBe(1)
    expect(expanded.audioPlaybackRate).toBe(1)

    // 3. Gently slows video down to >= 0.85x when dub exceeds full 15s handle
    const slowed = resolveHybridDubTiming({
      trimmedPlayableSec: 12,
      rawMasterDurationSec: 12,
      dubAudioSec: 13.5,
    })
    expect(slowed.strategy).toBe('gentle_slow_video')
    expect(slowed.videoPlaybackRate).toBeGreaterThanOrEqual(HYBRID_DUB_VIDEO_MIN_RATE)
    expect(slowed.audioPlaybackRate).toBe(1)

    // 4. Uses up to 1.15x audio tempo after hitting 0.85x video floor
    const audioFit = resolveHybridDubTiming({
      trimmedPlayableSec: 10,
      rawMasterDurationSec: 10,
      dubAudioSec: 13,
    })
    expect(audioFit.strategy).toBe('audio_tempo_fit')
    expect(audioFit.videoPlaybackRate).toBe(HYBRID_DUB_VIDEO_MIN_RATE)
    expect(audioFit.audioPlaybackRate).toBeLessThanOrEqual(MAX_DUB_AUDIO_PLAYBACK_RATE)
    expect(audioFit.audioPlaybackRate).toBeGreaterThan(1)

    // 5. Caps audio at 1.15x and flags condensation / push-hold for extreme overflow
    const overflow = resolveHybridDubTiming({
      trimmedPlayableSec: 8,
      rawMasterDurationSec: 8,
      dubAudioSec: 15,
    })
    expect(overflow.strategy).toBe('push_hold_or_condense')
    expect(overflow.videoPlaybackRate).toBe(HYBRID_DUB_VIDEO_MIN_RATE)
    expect(overflow.audioPlaybackRate).toBe(MAX_DUB_AUDIO_PLAYBACK_RATE)
    expect(overflow.needsCondensation).toBe(true)
  })
})

describe('presentSegmentForShotMethod', () => {
  const segment = {
    segmentId: 'seg-1',
    activeAssetUrl: 'https://example.com/master.mp4',
    assetType: 'video',
    status: 'COMPLETE',
    currentTakeId: 'take-master',
    takes: [
      {
        id: 'take-master',
        createdAt: '2026-01-01T00:00:00.000Z',
        assetUrl: 'https://example.com/master.mp4',
        status: 'COMPLETE',
      },
    ],
    stemSeparation: {
      status: 'complete',
      sourceAudioUrl: 'https://example.com/master.mp4',
      backgroundStemUrl: 'https://example.com/master-bg.mp3',
    },
    languageVersions: {
      es: {
        takes: [
          {
            id: 'take-es',
            createdAt: '2026-01-01T00:00:00.000Z',
            assetUrl: 'https://example.com/es.mp4',
            status: 'COMPLETE',
          },
        ],
        currentTakeId: 'take-es',
      },
    },
  } as unknown as SceneSegment

  it('plays the language clip for regenerate and preserves it through listIncludedBeatVideos', () => {
    expect(presentSegmentForShotMethod(segment, 'es', 'double').activeAssetUrl).toBe(
      'https://example.com/master.mp4'
    )
    expect(presentSegmentForShotMethod(segment, 'es', 'lipsync').activeAssetUrl).toBe(
      'https://example.com/master.mp4'
    )
    const presentedRegen = presentSegmentForShotMethod(segment, 'es', 'regenerate')
    expect(presentedRegen.activeAssetUrl).toBe('https://example.com/es.mp4')
    expect(presentedRegen.currentTakeId).toBe('take-es')
    expect(presentedRegen.stemSeparation).toBeUndefined()

    const mixerVideoSegments = listIncludedBeatVideos([presentedRegen], undefined)
    expect(mixerVideoSegments).toHaveLength(1)
    expect(mixerVideoSegments[0].activeAssetUrl).toBe('https://example.com/es.mp4')
    expect(mixerVideoSegments[0].currentTakeId).toBe('take-es')
  })

  it('builds dub render request retaining unselected master shots, using regenerated shots, and preserving dialogue-free stems', () => {
    const sceneProduction = {
      isSegmented: true,
      targetSegmentDuration: 8,
      mixerSettingsByLanguage: {
        es: {
          preserveBackgroundStem: true,
          includeSpeechStem: false,
          languageShotConfigs: {
            'seg-1': { method: 'regenerate' as const, videoPlaybackRate: 0.8 },
            'seg-2': { method: 'double' as const, videoPlaybackRate: 0.67 },
          },
          segmentAudioConfigs: {
            'seg-1': { includeAudio: true, volume: 1.0, holdStyle: 'push' as const },
            'seg-2': {
              includeAudio: true,
              volume: 0.9,
              holdStyle: 'freeze' as const,
              audioLeadInSec: 0.3,
            },
          },
        },
      },
      segments: [
        {
          segmentId: 'seg-1',
          sequenceIndex: 0,
          startTime: 0,
          endTime: 4,
          status: 'COMPLETE' as const,
          assetType: 'video' as const,
          activeAssetUrl: 'https://example.com/master-1.mp4',
          references: { characterIds: [], sceneRefIds: [], objectRefIds: [] },
          takes: [],
          languageVersions: {
            es: {
              takes: [
                {
                  id: 'es-take-1',
                  createdAt: '2026-01-01T00:00:00.000Z',
                  assetUrl: 'https://example.com/es-regen-1.mp4',
                  status: 'COMPLETE' as const,
                },
              ],
              currentTakeId: 'es-take-1',
            },
          },
        },
        {
          segmentId: 'seg-2',
          sequenceIndex: 1,
          startTime: 4,
          endTime: 14,
          status: 'COMPLETE' as const,
          assetType: 'video' as const,
          activeAssetUrl: 'https://example.com/master-2.mp4',
          references: { characterIds: [], sceneRefIds: [], objectRefIds: [] },
          takes: [],
          stemSeparation: {
            status: 'complete' as const,
            backgroundStemUrl: 'https://example.com/master-2-bg-stem.mp3',
          },
        },
      ],
    }

    const scriptScene = {
      id: 'scene-1',
      dialogueAudio: {
        es: [{ audioUrl: 'https://example.com/es-line1.mp3', duration: 6, character: 'ELARA' }],
      },
      sfx: [{ audioUrl: 'https://example.com/thunder.mp3', startTime: 1, duration: 3 }],
    }

    const req = buildSceneDubRenderRequest({
      projectId: 'proj-1',
      sceneId: 'scene-1',
      sceneNumber: 1,
      scriptScene,
      sceneProduction,
      language: 'es',
      speed: 1,
      stemMode: 'keep-background',
    })

    expect(req).not.toBeNull()
    expect(req!.segments[0].videoUrl).toBe('https://example.com/es-regen-1.mp4')
    expect(req!.segments[0].audioSource).toBe('original')
    expect(req!.segments[0].holdStyle).toBe('push')
    expect(req!.segments[1].videoUrl).toBe('https://example.com/master-2.mp4')
    expect(req!.segments[1].playbackRate).toBe(0.67)
    expect(req!.segments[1].audioLeadInSec).toBe(0.3)
    expect(req!.audioTracks.sfx?.map((s) => s.url)).toEqual([
      'https://example.com/thunder.mp3',
      'https://example.com/master-2-bg-stem.mp3',
    ])
  })

  it('suppresses TTS dialogue echo on regenerated shots, preserves video trims, and includes localized narration', () => {
    const sceneProduction = {
      isSegmented: true,
      targetSegmentDuration: 15,
      mixerSettingsByLanguage: {
        es: {
          preserveBackgroundStem: true,
          includeSpeechStem: false,
          languageShotConfigs: {
            'seg-regen': { method: 'regenerate' as const },
            'seg-dub': { method: 'double' as const },
          },
        },
      },
      segments: [
        {
          segmentId: 'seg-regen',
          sequenceIndex: 0,
          startTime: 0,
          endTime: 10,
          videoTrimInSec: 0.5,
          videoTrimOutSec: 9.5,
          status: 'COMPLETE' as const,
          assetType: 'video' as const,
          activeAssetUrl: 'https://example.com/master-regen.mp4',
          dialogueLineIds: ['line-1'],
          references: { characterIds: [], sceneRefIds: [], objectRefIds: [] },
          takes: [],
          stemSeparation: {
            status: 'complete' as const,
            backgroundStemUrl: 'https://example.com/regen-bg-stem-should-be-suppressed.mp3',
          },
          languageVersions: {
            es: {
              takes: [
                {
                  id: 'es-1',
                  createdAt: '2026-01-01T00:00:00.000Z',
                  assetUrl: 'https://example.com/es-regen.mp4',
                  status: 'COMPLETE' as const,
                },
              ],
              currentTakeId: 'es-1',
            },
          },
        },
        {
          segmentId: 'seg-dub',
          sequenceIndex: 1,
          startTime: 10,
          endTime: 22,
          videoTrimInSec: 0,
          videoTrimOutSec: 12,
          status: 'COMPLETE' as const,
          assetType: 'video' as const,
          activeAssetUrl: 'https://example.com/master-dub.mp4',
          dialogueLineIds: ['line-2'],
          references: { characterIds: [], sceneRefIds: [], objectRefIds: [] },
          takes: [],
          stemSeparation: {
            status: 'complete' as const,
            backgroundStemUrl: 'https://example.com/dub-bg-stem.mp3',
          },
        },
      ],
    }

    const scriptScene = {
      id: 'scene-echo-test',
      narrationAudio: {
        es: { url: 'https://example.com/es-narration.mp3', duration: 4.5 },
      },
      dialogueAudio: {
        es: [
          {
            lineId: 'line-1',
            audioUrl: 'https://example.com/es-line-1-should-be-muted.mp3',
            duration: 5,
            character: 'ELARA',
          },
          {
            lineId: 'line-2',
            audioUrl: 'https://example.com/es-line-2-dub.mp3',
            duration: 6,
            character: 'MARCUS',
          },
        ],
      },
    }

    const spec = buildCanonicalSceneRenderSpec({
      projectId: 'proj-1',
      sceneId: 'scene-echo-test',
      sceneNumber: 1,
      scriptScene,
      sceneProduction,
      language: 'es',
      dubSpeed: 1.5, // Should be clamped to 1.15x!
    })

    expect(spec).not.toBeNull()
    // Regenerated shot keeps original embedded audio & trim bounds; TTS & Demucs suppressed!
    expect(spec!.segments[0].audioSource).toBe('original')
    expect(spec!.segments[0].videoTrimInSec).toBe(0.5)
    expect(spec!.segments[0].videoTrimOutSec).toBe(9.5)
    // Only line-2 (for seg-dub) should appear in dialogue tracks — line-1 suppressed to prevent echo!
    expect(spec!.audioTracks.dialogue?.map((d) => d.url)).toEqual([
      'https://example.com/es-line-2-dub.mp3',
    ])
    expect(spec!.audioTracks.dialogue?.[0].playbackRate).toBeLessThanOrEqual(1.15)
    // Demucs background stem kept ONLY for seg-dub, suppressed for seg-regen!
    expect(spec!.audioTracks.sfx?.map((s) => s.url)).toEqual([
      'https://example.com/dub-bg-stem.mp3',
    ])
    // Localized narration cue included!
    expect(spec!.audioTracks.narration?.map((n) => n.url)).toEqual([
      'https://example.com/es-narration.mp3',
    ])
  })

  it('supports any of the 14 UI languages as Master stream (e.g. Spanish or zh-CN Master -> English target)', () => {
    expect(resolveProjectMasterLanguage({ i18n: { sourceLocale: 'es' } })).toBe('es')
    expect(resolveProjectMasterLanguage({ i18n: { sourceLocale: 'zh-CN' } })).toBe('zh')
    expect(resolveProjectMasterLanguage({ visionPhase: { masterLanguage: 'ja' } })).toBe('ja')
    expect(isMasterStreamLanguage('es', 'es')).toBe(true)
    expect(isMasterStreamLanguage('en', 'es')).toBe(false)
    expect(isMasterStreamLanguage('zh-CN', 'zh')).toBe(true)
  })
})

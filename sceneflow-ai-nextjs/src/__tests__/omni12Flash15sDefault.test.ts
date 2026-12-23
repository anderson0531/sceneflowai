import { describe, expect, it, vi, beforeEach } from 'vitest'

vi.mock('@/lib/vertexai/gemini', () => ({
  generateWithVision: vi.fn(),
  generateText: vi.fn(),
}))

import { generateWithVision } from '@/lib/vertexai/gemini'
import {
  AVG_BEAT_SECONDS,
  MAX_BEATS_PER_SCENE,
  TARGET_BEATS_PER_SCENE,
  planSceneDecomposition,
} from '@/lib/script/sceneDecomposition'
import {
  formatNavigationClock,
  NAVIGATION_SECONDS_PER_BEAT,
} from '@/lib/script/sceneNavigationTiming'
import { MAX_MUSIC_CUES } from '@/lib/script/sceneMusicCues'
import { quoteGenerationCredits } from '@/lib/credits/quoteGenerationCredits'
import {
  clampOmniDurationForMethod,
  MAX_OMNI_FTV_EXT_SECONDS,
  MAX_OMNI_VIDEO_CLIP_SECONDS,
} from '@/lib/config/modelConfig'
import { resolveShotClipRoute } from '@/lib/video/resolveShotClipRoute'
import { normalizeOmniInteractionBuildOptions } from '@/lib/gemini/omniVideoInteractions'
import { planProfitableOmniTimeoutFailover } from '@/lib/video/omniTimeoutFailover'
import { buildConsolidatedTakeConfig } from '@/lib/vision/segmentConfigBuilder'
import {
  compileBeatVideoPromptFromDirection,
  computeShotTemporalEnvelope,
} from '@/lib/scene/beatVideoPromptCompiler'
import {
  composeLanguageClipPrompt,
  recomputeLocalizedSpeechWindow,
} from '@/lib/scene/languageClipPrompt'
import { computeTargetSyllableWindow } from '@/lib/translation/timedDialogueMetrics'
import { lintShotPromptConsistency } from '@/lib/vision/lintShotPromptConsistency'
import { parseFfmpegSilenceDetectOutput } from '@/lib/video/serverVideoDuration'
import { computeNarrativeClipTrim } from '@/lib/scene/longformEditorialStitcher'
import {
  mergeLanguageShotConfigs,
  resolveDubTimingStrategy,
} from '@/lib/scene/languageShotLocalize'
import { buildSceneDubRenderRequest } from '@/lib/streams/streamLocalize'
import {
  deriveSegmentsFromBeats,
  mergeDerivedSegmentsWithExisting,
} from '@/lib/scene/deriveSegmentsFromBeats'
import {
  computeCriticSampleTimestamps,
  evaluatePostVideoClipGate,
} from '@/lib/intelligence/autonomousCriticAgent'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import type { SceneSegment } from '@/components/vision/scene-production/types'

describe('Omni 1.2 Flash 15s Default Architecture — All 4 Approved Decisions & Safeguards', () => {
  describe('Decision 1: Published Omni 1.2 reduced per-second rates (~312 cr / 15s 1080p)', () => {
    it('quotes 15s 1080p at exactly 312 credits ($1.56 provider COGS) and reduces 1-hour video COGS by >31%', () => {
      const q360 = quoteGenerationCredits({
        kind: 'clip',
        provider: 'google_vertex',
        resolution: '360p',
        durationSeconds: 15,
      })
      const q720 = quoteGenerationCredits({
        kind: 'clip',
        provider: 'google_vertex',
        resolution: '720p',
        durationSeconds: 15,
      })
      const q1080 = quoteGenerationCredits({
        kind: 'clip',
        provider: 'google_vertex',
        resolution: '1080p',
        durationSeconds: 15,
      })
      const q4k = quoteGenerationCredits({
        kind: 'clip',
        provider: 'google_vertex',
        resolution: '4k',
        durationSeconds: 15,
      })

      expect(q360.credits).toBe(70)
      expect(q720.credits).toBe(210)
      expect(q1080.credits).toBe(312)
      expect(q1080.providerUsd).toBeCloseTo(1.56, 2)
      expect(q4k.credits).toBe(627)

      // 240 clips * 15s = 3,600s -> $374.40 vs legacy 360 * 10s * $0.152 = $547.20 (-31.6%)
      const oneHourVideoCogsUsd = 240 * q1080.providerUsd
      expect(oneHourVideoCogsUsd).toBeCloseTo(374.4, 1)
      expect(oneHourVideoCogsUsd).toBeLessThan(547.2 * 0.7)
    })
  })

  describe('Decision 2: Script Generation lock-in (240 beats/shots per 60-min production, TARGET_BEATS_PER_SCENE = 10)', () => {
    it('locks a 60-minute Blueprint to exactly 240 beats across ~24 scenes and aligns navigator clock to 60:00', () => {
      expect(AVG_BEAT_SECONDS).toBe(15)
      expect(TARGET_BEATS_PER_SCENE).toBe(10)
      expect(MAX_BEATS_PER_SCENE).toBe(18)
      expect(MAX_MUSIC_CUES).toBe(18)
      expect(NAVIGATION_SECONDS_PER_BEAT).toBe(15)

      const episodeBeats = Array.from({ length: 12 }, (_, idx) => ({
        title: `Act Beat ${idx + 1}`,
        minutes: 5,
      }))
      const plan = planSceneDecomposition(episodeBeats)
      expect(plan.totalTargetBeats).toBe(240)
      expect(plan.totalTargetScenes).toBe(24)
      expect(formatNavigationClock(plan.totalTargetBeats * NAVIGATION_SECONDS_PER_BEAT)).toBe('60:00')

      // Short film (5 beats * 3 min = 15 min) still decomposes into multi-scene beats
      const shortPlan = planSceneDecomposition(
        Array.from({ length: 5 }, (_, idx) => ({ title: `Beat ${idx + 1}`, minutes: 3 }))
      )
      expect(shortPlan.totalTargetBeats).toBe(60)
      expect(shortPlan.totalTargetScenes).toBe(10)
    })
  })

  describe('Decision 3 & 4: Blanket 15s Omni default, hard 10s FTV/EXT cap, and Dialogue Close-Up I2V 15s', () => {
    it('defaults all eligible Omni REF/I2V/T2V shots to 15s while hard-capping FTV/EXT at 10s and preserving Veo hero_action', () => {
      expect(MAX_OMNI_VIDEO_CLIP_SECONDS).toBe(15)
      expect(MAX_OMNI_FTV_EXT_SECONDS).toBe(10)

      // Fresh staging REF -> 15s
      const refRoute = resolveShotClipRoute({
        requestedSourceMethod: 'auto',
        mode: 'standard',
        quality: 'final',
        shotType: 'Medium Shot',
        actionText: 'Elena checks the ledger beside the lamp.',
        hasStartFrame: false,
        hasEndFrame: false,
        refCount: 2,
      })
      expect(refRoute.method).toBe('REF')
      expect(refRoute.preferOmni).toBe(true)
      expect(refRoute.duration).toBe(15)

      // Establishing Hero Still start-only I2V -> 15s
      const estI2vRoute = resolveShotClipRoute({
        requestedSourceMethod: 'auto',
        mode: 'standard',
        quality: 'final',
        shotType: 'Wide Establishing Shot',
        actionText: 'Rain falls across the stone harbor at dusk.',
        isEstablishingShot: true,
        castCount: 0,
        hasStartFrame: true,
        hasEndFrame: false,
        refCount: 1,
      })
      expect(estI2vRoute.method).toBe('I2V')
      expect(estI2vRoute.duration).toBe(15)

      // Establishing Bookend FTV (start + end) -> hard-capped at 10s
      const estFtvRoute = resolveShotClipRoute({
        requestedSourceMethod: 'auto',
        mode: 'standard',
        quality: 'final',
        shotType: 'Wide Establishing Shot',
        actionText: 'Fog drifts silently across the empty stone bridge at dusk.',
        isEstablishingShot: true,
        castCount: 0,
        hasStartFrame: true,
        hasEndFrame: true,
        refCount: 0,
      })
      expect(estFtvRoute.method).toBe('FTV')
      expect(estFtvRoute.duration).toBe(10)

      // Continuation EXT -> hard-capped at 10s
      const extRoute = resolveShotClipRoute({
        requestedSourceMethod: 'auto',
        mode: 'standard',
        quality: 'final',
        isContinuation: true,
        hasPreviousOmniRef: true,
        hasStartFrame: false,
        hasEndFrame: false,
        refCount: 1,
      })
      expect(extRoute.method).toBe('EXT')
      expect(extRoute.duration).toBe(10)

      // Fallback T2V -> 15s
      const t2vRoute = resolveShotClipRoute({
        requestedSourceMethod: 'auto',
        mode: 'standard',
        quality: 'draft',
        actionText: 'Candlelight flickers on oak planks.',
        hasStartFrame: false,
        hasEndFrame: false,
        refCount: 0,
      })
      expect(t2vRoute.method).toBe('T2V')
      expect(t2vRoute.duration).toBe(15)

      // High-kinetic hero_action Bookend FTV uses Omni 1.2 Flash (8s default, consistent look & audio)
      const actionRoute = resolveShotClipRoute({
        requestedSourceMethod: 'auto',
        mode: 'standard',
        quality: 'final',
        actionText: 'Marcus sprints down the collapsing stairwell and leaps over debris.',
        hasStartFrame: true,
        hasEndFrame: true,
        refCount: 2,
      })
      expect(actionRoute.preferOmni).toBe(true)
      expect(actionRoute.method).toBe('FTV')
      expect(actionRoute.duration).toBe(8)
    })

    it('honors explicit End Frame via Bookend FTV (10s) on dialogue close-ups and uses 15s Start-Frame-Only I2V when no End Frame is present', () => {
      // With explicit Start + End frame pair: preserves Bookend FTV on Omni 1.2 Flash (10s max)
      const bookendRoute = resolveShotClipRoute({
        requestedSourceMethod: 'auto',
        mode: 'standard',
        quality: 'final',
        shotType: 'Close-Up',
        beatKind: 'dialogue',
        dialogueText: 'You promised me nobody else knew the frequency.',
        hasStartFrame: true,
        hasEndFrame: true,
        refCount: 2,
      })
      expect(bookendRoute.archetype).toBe('dialogue_closeup_f2v')
      expect(bookendRoute.method).toBe('FTV')
      expect(bookendRoute.preferOmni).toBe(true)
      expect(bookendRoute.duration).toBe(10)

      // Start-Frame-Only dialogue close-up (no End Frame): unlocks 15s I2V
      const startOnlyRoute = resolveShotClipRoute({
        requestedSourceMethod: 'auto',
        mode: 'standard',
        quality: 'final',
        shotType: 'Close-Up',
        beatKind: 'dialogue',
        dialogueText: 'You promised me nobody else knew the frequency.',
        hasStartFrame: true,
        hasEndFrame: false,
        refCount: 2,
      })
      expect(startOnlyRoute.archetype).toBe('dialogue_closeup_f2v')
      expect(startOnlyRoute.method).toBe('I2V')
      expect(startOnlyRoute.preferOmni).toBe(true)
      expect(startOnlyRoute.duration).toBe(15)

      // Verify buildConsolidatedTakeConfig preserves both startFrameUrl and endFrameUrl for Bookend FTV
      const segment = {
        segmentId: 'seg-cu',
        sequenceIndex: 0,
        startTime: 0,
        endTime: 10,
        status: 'DRAFT',
        assetType: null,
        takes: [],
        segmentDirection: null,
        transitionType: 'CUT',
        beatId: 'bt-cu',
        shotType: 'Close-Up',
        dialogueLines: [{ id: 'dl-1', character: 'Elena', line: 'You promised me nobody else knew the frequency.' }],
        startFrameUrl: 'https://example.com/start-cu.jpg',
        endFrameUrl: 'https://example.com/end-cu.jpg',
        references: {
          startFrameUrl: 'https://example.com/start-cu.jpg',
          endFrameUrl: 'https://example.com/end-cu.jpg',
          characterIds: [],
          sceneRefIds: [],
          objectRefIds: [],
        },
      } as unknown as SceneSegment

      const beat: SceneBeat = {
        beatId: 'bt-cu',
        sequenceIndex: 0,
        kind: 'dialogue',
        character: 'Elena',
        line: 'You promised me nobody else knew the frequency.',
        storyboardStartImageUrl: 'https://example.com/start-cu.jpg',
        storyboardEndImageUrl: 'https://example.com/end-cu.jpg',
        beatDirection: {
          shotType: 'Close-Up',
          castInFrame: ['Elena'],
          startFrame: 'Elena sits screen-left looking off-camera right with guarded focus.',
          clipAction: 'Elena leans slightly closer while holding steady eye contact.',
          endFrame: 'Elena settles back with mouth closed in tense silence.',
        },
      }

      const bookendConfig = buildConsolidatedTakeConfig({
        segment,
        allSegments: [segment],
        guideContext: {
          scene: { heading: 'INT. BUNKER - NIGHT', dialogue: [] } as never,
          fullScene: { heading: 'INT. BUNKER - NIGHT', beats: [beat] },
        },
        quality: 'final',
        generationMode: 'standard',
        sourceMethod: 'auto',
      })

      expect(bookendConfig.mode).toBe('FTV')
      expect(bookendConfig.duration).toBe(10)
      expect(bookendConfig.startFrameUrl).toBe('https://example.com/start-cu.jpg')
      expect(bookendConfig.endFrameUrl).toBe('https://example.com/end-cu.jpg')
      expect(bookendConfig.prompt).toContain('Arrive naturally at the end frame:')

      // Start-only dialogue close-up (no End Frame) still builds 15s I2V with closing-state settle
      const startOnlyBeat: SceneBeat = { ...beat, storyboardEndImageUrl: undefined }
      const startOnlySegment = {
        ...segment,
        endFrameUrl: undefined,
        references: { ...segment.references, endFrameUrl: undefined },
      } as unknown as SceneSegment
      const startOnlyConfig = buildConsolidatedTakeConfig({
        segment: startOnlySegment,
        allSegments: [startOnlySegment],
        guideContext: {
          scene: { heading: 'INT. BUNKER - NIGHT', dialogue: [] } as never,
          fullScene: { heading: 'INT. BUNKER - NIGHT', beats: [startOnlyBeat] },
        },
        quality: 'final',
        generationMode: 'standard',
        sourceMethod: 'auto',
      })

      expect(startOnlyConfig.mode).toBe('I2V')
      expect(startOnlyConfig.duration).toBe(15)
      expect(startOnlyConfig.startFrameUrl).toBe('https://example.com/start-cu.jpg')
      expect(startOnlyConfig.endFrameUrl).toBeNull()
      expect(startOnlyConfig.prompt).toContain('Settle naturally into the closing state:')
      expect(startOnlyConfig.prompt).toContain('Single continuous unbroken shot from 0s to 15s')
    })

    it('enforces method-safe clamping in normalizeOmniInteractionBuildOptions and blocks 15s dialogue timeout truncation', () => {
      const ftvNormalized = normalizeOmniInteractionBuildOptions(
        {
          durationSeconds: 15,
          startFrame: 'https://example.com/start.jpg',
          lastFrame: 'https://example.com/end.jpg',
        },
        { isFTV: true }
      )
      expect(ftvNormalized.durationSeconds).toBe(10)

      const extNormalized = normalizeOmniInteractionBuildOptions(
        {
          durationSeconds: 15,
          previousInteractionId: 'v1_prev',
        },
        { isEXT: true, hasValidPreviousInteraction: true }
      )
      expect(extNormalized.durationSeconds).toBe(10)

      const i2vNormalized = normalizeOmniInteractionBuildOptions(
        {
          durationSeconds: 15,
          startFrame: 'https://example.com/start.jpg',
        },
        {}
      )
      expect(i2vNormalized.durationSeconds).toBe(15)

      expect(clampOmniDurationForMethod(15, 'FTV')).toBe(10)
      expect(clampOmniDurationForMethod(15, 'I2V')).toBe(15)

      const blockedFailover = planProfitableOmniTimeoutFailover({
        method: 'I2V',
        hasStartFrame: true,
        effectiveDuration: 15,
        effectiveResolution: '1080p',
        hasDialogue: true,
      })
      expect(blockedFailover.allowed).toBe(false)
      if (!blockedFailover.allowed) {
        expect(blockedFailover.reason).toBe('dialogue_duration_truncation')
      }
    })
  })

  describe('Zero-Vacuum Choreography, Anti-Hallucination Linter & Post-Localization Phase Recomputation', () => {
    it('compiles 15s dialogue REF prompts with speech-anchored envelope, post-speech mouth closure, and single-shot lock', () => {
      const beat: SceneBeat = {
        beatId: 'bt-dlg-15',
        sequenceIndex: 0,
        kind: 'dialogue',
        character: 'Elena',
        line: 'We checked every vault ledger from the last ten years and the transfer code was already erased.',
        beatDirection: {
          shotType: 'Medium Shot',
          cameraMovement: 'Slow push-in',
          castInFrame: ['Elena'],
          startFrame: 'Elena rests both palms flat on the oak desk under the amber lamp.',
          clipAction: 'Elena taps the stamped margin once and holds her gaze steady.',
          endFrame: 'Elena lowers her chin slightly with hands resting still beside the closed ledger.',
        },
      }

      const env = computeShotTemporalEnvelope(15, { hasDialogue: true, spokenLine: beat.line })
      expect(env.totalSec).toBe(15)
      expect(env.speechAnchored).toBe(true)
      expect(env.actionEndSec).toBeGreaterThanOrEqual(8)
      expect(env.actionEndSec).toBeLessThanOrEqual(12)

      const compiled = compileBeatVideoPromptFromDirection(beat, null, {
        durationSeconds: 15,
        omniMultiShot: false,
      })
      expect(compiled.prompt).toContain(`2s–${env.actionEndSec}s (Dialogue & Action):`)
      expect(compiled.prompt).toContain(`${env.actionEndSec}s–15s (End frame):`)
      expect(compiled.prompt).toContain("speaker's mouth closes completely and stays silent")
      expect(compiled.prompt).toContain('Single continuous unbroken shot from 0s to 15s')

      // Multi-shot explicitly omits the single-shot anti-cut lock
      const multiShot = compileBeatVideoPromptFromDirection(beat, null, {
        durationSeconds: 15,
        omniMultiShot: true,
      })
      expect(multiShot.prompt).not.toContain('Single continuous unbroken shot from 0s to 15s')
    })

    it('recomputes speech phase windows after translating to a longer language and raises syllable ceiling to 14s', () => {
      const window14 = computeTargetSyllableWindow(
        'We checked every vault ledger from the last ten years and the transfer code was already erased.',
        14.0,
        'es'
      )
      expect(window14.targetDurationSeconds).toBe(14)

      const sourcePrompt =
        '0s–2s (Start frame): Elena rests by the oak desk. 2s–7s (Dialogue & Action): Elena speaks naturally: "We need to leave now before dawn." 7s–15s (End frame): End on: Elena holds still. The only spoken line is: "We need to leave now before dawn."'
      const longerSpanish =
        'Necesitamos salir de este edificio inmediatamente antes de que cierren todas las puertas del subterraneo al amanecer.'
      const recomputed = recomputeLocalizedSpeechWindow(sourcePrompt, longerSpanish, 'es', 15)
      expect(recomputed).not.toContain('2s–7s (Dialogue & Action):')
      expect(recomputed).toMatch(/2s–(?:1[0-3])s \(Dialogue & Action\):/)
      expect(recomputed).toMatch(/(?:1[0-3])s–15s \(End frame\):/)

      const composed = composeLanguageClipPrompt({
        sourcePrompt,
        kind: 'dialogue',
        character: 'Elena',
        englishLine: 'We need to leave now before dawn.',
        translatedLine: longerSpanish,
        targetLanguage: 'es',
        durationSeconds: 15,
      })
      expect(composed.prompt).toContain(longerSpanish)
      expect(composed.prompt).toMatch(/2s–(?:1[0-3])s \(Dialogue & Action\):/)
    })

    it('flags open-ended improv verbs & temporal vacuum risk and auto-fixes missing anti-cut lock, post-speech closure, and unbounded camera motion', () => {
      const linted = lintShotPromptConsistency({
        prompt:
          'Elena looks around nervously. Elena speaks naturally: "Stay right there." Camera: dolly in.',
        assetKind: 'clip',
        durationSec: 15,
        omniMultiShot: false,
        hasDialogue: true,
      })

      const codes = linted.issues.map((i) => i.code)
      expect(codes).toContain('open_ended_action_verb')
      expect(codes).toContain('temporal_vacuum_risk')
      expect(codes).toContain('missing_single_shot_lock')
      expect(codes).toContain('missing_post_speech_closure')
      expect(codes).toContain('unbounded_camera_motion')
      expect(linted.sanitizedPrompt).toContain('Single continuous unbroken shot from 0s to 15s')
      expect(linted.sanitizedPrompt).toContain("speaker's mouth closes completely")
      expect(linted.sanitizedPrompt).toContain('decelerating smoothly into the closing framing')
    })
  })

  describe('FFmpeg VAD Speech Probe, Editorial Auto-Trim, Variable-Trim Handles & 4-Frame Critic', () => {
    beforeEach(() => {
      vi.clearAllMocks()
    })

    it('parses FFmpeg silencedetect output and trims around real speech boundaries without cutting delayed speech', () => {
      const ffmpegStderr = `
Duration: 00:00:15.00, start: 0.000000, bitrate: 4200 kb/s
[silencedetect @ 0x1] silence_start: 0
[silencedetect @ 0x1] silence_end: 2.10 | silence_duration: 2.10
[silencedetect @ 0x1] silence_start: 10.40
[silencedetect @ 0x1] silence_end: 15.00 | silence_duration: 4.60
`
      const vad = parseFfmpegSilenceDetectOutput(ffmpegStderr, 15)
      expect(vad).toEqual({
        detectedSpeechStartSec: 2.1,
        detectedSpeechEndSec: 10.4,
        totalDurationSec: 15,
      })

      // English editorial cut preserves delayed speech [2.1..10.4] with lead-in (0.25) & trail-out (0.65)
      const enTrim = computeNarrativeClipTrim({
        rawDurationSec: 15,
        spokenDurationSec: 8.3,
        detectedSpeechStartSec: vad!.detectedSpeechStartSec,
        detectedSpeechEndSec: vad!.detectedSpeechEndSec,
      })
      expect(enTrim.trimReason).toBe('vad_speech_paced')
      expect(enTrim.trimInSec).toBeCloseTo(1.85, 2)
      expect(enTrim.trimOutSec).toBeCloseTo(11.05, 2)
      expect(enTrim.effectiveDurationSec).toBeCloseTo(9.2, 2)

      // Variable-Trim Master Handle: Spanish dub (11.8s) expands trimOutSec on the SAME 15s clip at 1.0x!
      const dubPlan = resolveDubTimingStrategy({
        trimmedPlayableSec: enTrim.effectiveDurationSec,
        rawMasterDurationSec: 15,
        trimInSec: enTrim.trimInSec,
        dubAudioSec: 11.8,
      })
      expect(dubPlan.strategy).toBe('expand_master_handle')
      expect(dubPlan.videoPlaybackRate).toBe(1)
      expect(dubPlan.effectiveTrimOutSec).toBeCloseTo(13.65, 2)
      expect(dubPlan.remainingHoldSec).toBe(0)

      // Only slows video when dub exceeds the full raw 15s master window
      const veryLongDub = resolveDubTimingStrategy({
        trimmedPlayableSec: enTrim.effectiveDurationSec,
        rawMasterDurationSec: 15,
        trimInSec: 0,
        dubAudioSec: 18,
      })
      expect(veryLongDub.strategy).toBe('slow_video')
      expect(veryLongDub.videoPlaybackRate).toBeLessThan(1)
      expect(veryLongDub.playableVideoSec).toBe(15)
    })

    it('samples 4 proportional frames across 15s clips (10%/37%/67%/93%) in Stage 2 Post-Video Critic', async () => {
      const ts15 = computeCriticSampleTimestamps(15, true)
      expect(ts15).toEqual([1.5, 5.6, 10.1, 14])

      vi.mocked(generateWithVision).mockResolvedValueOnce({
        text: JSON.stringify({
          temporalScore: 91,
          motionStability: 'stable',
          issues: [],
        }),
      })

      const res = await evaluatePostVideoClipGate({
        segmentId: 'seg-15s',
        videoPrompt: 'Elena turns slowly toward the lamp.',
        durationSeconds: 15,
        sampledFrames: {
          startFrame: { base64: 'F1' },
          midFrame: { base64: 'F2' },
          lateMidFrame: { base64: 'F3' },
          endFrame: { base64: 'F4' },
        },
      })

      expect(res.passed).toBe(true)
      const callParts = vi.mocked(generateWithVision).mock.calls[0]?.[0] as Array<{ text?: string }>
      const allLabels = callParts.map((p) => p.text || '').join('\n')
      expect(allLabels).toContain('FRAME 1 (t=1.5s')
      expect(allLabels).toContain('FRAME 2 (t=5.6s')
      expect(allLabels).toContain('FRAME 3 (t=10.1s')
      expect(allLabels).toContain('FRAME 4 (t=14.0s')
      expect(allLabels).toContain('15-second generated video clip')
    })

    it('preserves VAD speech boundaries on segment re-derive and honors Variable-Trim Master Handles in dub render', () => {
      const scene = {
        storyboardStatus: 'approved' as const,
        beats: [
          {
            beatId: 'bt-1',
            sequenceIndex: 0,
            kind: 'action' as const,
            actionDescription: 'Elena opens the vault ledger slowly.',
            storyboardImageUrl: 'https://example.com/frame.jpg',
          },
        ],
      }
      const derived = deriveSegmentsFromBeats(scene).segments
      expect(derived).toHaveLength(1)
      expect(derived[0].endTime - derived[0].startTime).toBe(15)

      const merged = mergeDerivedSegmentsWithExisting(derived, [
        {
          ...derived[0],
          detectedSpeechStartSec: 1.9,
          detectedSpeechEndSec: 10.2,
          videoTrimInSec: 1.5,
          videoTrimOutSec: 10.8,
        },
      ])
      expect(merged[0].detectedSpeechStartSec).toBe(1.9)
      expect(merged[0].detectedSpeechEndSec).toBe(10.2)

      // Language shot config preserves non-destructive videoTrimOutSec and expands dub render duration at 1.0x
      const mergedLangCfg = mergeLanguageShotConfigs({
        'seg-1': { method: 'double', videoPlaybackRate: 1, videoTrimOutSec: 14.2 },
      })
      expect(mergedLangCfg['seg-1']?.videoTrimOutSec).toBe(14.2)

      const dubReq = buildSceneDubRenderRequest({
        projectId: 'proj-1',
        sceneId: 'scene-1',
        sceneNumber: 1,
        scriptScene: { dialogue: [] },
        sceneProduction: {
          isSegmented: true,
          targetSegmentDuration: 15,
          segments: [
            {
              ...merged[0],
              segmentId: 'seg-1',
              status: 'COMPLETE',
              assetType: 'video',
              activeAssetUrl: 'https://example.com/master-15s.mp4',
              actualVideoDuration: 15,
              startTime: 0,
              endTime: 10.8,
              videoTrimInSec: 1.5,
              videoTrimOutSec: 10.8,
            },
          ],
          mixerSettingsByLanguage: {
            es: {
              languageShotConfigs: mergedLangCfg,
            },
          },
        } as never,
        language: 'es',
        speed: 1,
        stemMode: 'keep-background',
      })

      expect(dubReq).not.toBeNull()
      // 14.2s expanded trimOut - 1.5s trimIn = 12.7s at 1.0x natural playback speed!
      expect(dubReq!.segments[0].playbackRate).toBe(1)
      expect(dubReq!.segments[0].endTime - dubReq!.segments[0].startTime).toBeCloseTo(12.7, 2)
    })
  })
})

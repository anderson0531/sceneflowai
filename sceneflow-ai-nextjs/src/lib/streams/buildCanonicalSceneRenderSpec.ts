/**
 * Canonical Scene Render Specification Builder
 *
 * Single source of truth for building Cloud Run FFmpeg render requests
 * (`/api/scene/[sceneId]/render`) for both Master and localized hybrid streams.
 *
 * Key invariants enforced:
 *  1. Master-language agnostic (any of the 14 UI languages via `masterLanguage`).
 *  2. Zero dual-voice echo: regenerated localized clips (`method === 'regenerate'`
 *     with an existing localized take) keep their native embedded target-language
 *     audio (`audioSource: 'original'`) and explicitly suppress both overlaid TTS
 *     dialogue lines AND Demucs background stem injection for that shot.
 *  3. 15s-native hybrid dubbing timing ladder: expands into unused 15s Master
 *     handles (`videoTrimOutSec`) at 1.00x before gently slowing video (≥0.85x),
 *     and hard-caps dubbed audio tempo at `MAX_DUB_AUDIO_PLAYBACK_RATE` (1.15x).
 *  4. Full parity with Mixer audio/visual features: preserves `videoTrimInSec`,
 *     `videoTrimOutSec`, localized narration cues, per-clip `dialogueClipConfigs`,
 *     Demucs stems, music with auto-ducking, SFX, and broadcast loudness (`-14 LUFS`).
 */

import {
  buildAudioTracksWithBaselineTiming,
  clipMatchesDialogueLineId,
} from '@/components/vision/scene-production/audioTrackBuilder'
import type {
  SceneProductionData,
  SceneSegment,
} from '@/components/vision/scene-production/types'
import { isLiveStudioSegment } from '@/lib/production/productionStrategy'
import {
  isMasterStreamLanguage,
  MASTER_STREAM_LANGUAGE,
  normalizeStreamLanguage,
  resolveLanguageClipPlayback,
} from '@/lib/scene/languageClipVersions'
import {
  clampDubAudioPlaybackRate,
  HYBRID_DUB_VIDEO_MIN_RATE,
  languageShotVideoUrl,
  MAX_DUB_AUDIO_PLAYBACK_RATE,
  resolveHybridDubTiming,
  resolveLanguageShotMethod,
  resolveShotVideoPlaybackRate,
  videoWallDurationSec,
} from '@/lib/scene/languageShotLocalize'
import { getMixerSettingsForLanguage } from '@/lib/scene/mixerSettings'
import { resolveSegmentEmbedAudioForRender } from '@/lib/scene/segmentAudioPreview'
import { getSceneNarrationCues } from '@/lib/script/sceneNarrationCues'
import type { StreamStemMode } from '@/lib/streams/projectStreams'
import type {
  CreateSceneRenderJobRequest,
  DeliveryAspectRatio,
  SceneEncodeQuality,
} from '@/lib/video/renderTypes'

const SEGMENT_PLAYBACK_OFFSET_SEC = 1.0
const INTER_DIALOGUE_GAP_SEC = 0.25

export interface BuildCanonicalSceneRenderSpecArgs {
  projectId: string
  sceneId: string
  sceneNumber: number
  scriptScene: Record<string, unknown>
  sceneProduction: SceneProductionData
  language: string
  /** Project authored Master Stream language (defaults to `'en'`). */
  masterLanguage?: string
  /** Optional global dubbed dialogue speed override (clamped to 0.85x–1.15x). */
  speed?: number
  stemMode?: StreamStemMode
  resolution?: '720p' | '1080p' | '4K'
  aspectRatio?: DeliveryAspectRatio
  languageLabel?: string
  encodeQuality?: SceneEncodeQuality
  /**
   * When true (default), automatically runs `resolveHybridDubTiming` for dubbed shots
   * that do not have explicit manual video rate/trim overrides, expanding 15s Master
   * handles at 1.00x before gently slowing video (≥0.85x) and capping audio ≤1.15x.
   */
  autoResolveHybridTiming?: boolean
  /** Legacy compatibility only — ignored under clean 2-way Hybrid unless explicitly populated. */
  lipsyncedVideoBySegment?: Record<string, string>
  legacyLocalizeLipsync?: boolean
}

function renderableVideoSegments(sceneProduction: SceneProductionData): SceneSegment[] {
  return (sceneProduction.segments || []).filter(
    (seg) =>
      seg.status === 'COMPLETE' &&
      !!seg.activeAssetUrl &&
      (seg.assetType === 'video' || !seg.assetType) &&
      seg.mixerBeatIncluded !== false
  )
}

function baseSegmentDurationSec(seg: SceneSegment): number {
  const span = Math.max(0, (seg.endTime ?? 0) - (seg.startTime ?? 0))
  if (span > 0) return span
  return Math.max(3, seg.actualVideoDuration ?? 8)
}

function rawMasterDurationForSegment(seg: SceneSegment): number {
  const currentTakeDur = seg.takes?.find((t) => t.id === seg.currentTakeId)?.durationSec
  const maxTakeDur = (seg.takes || []).reduce(
    (max, t) => (typeof t.durationSec === 'number' && t.durationSec > max ? t.durationSec : max),
    0
  )
  return Math.max(
    baseSegmentDurationSec(seg),
    typeof seg.actualVideoDuration === 'number' && seg.actualVideoDuration > 0
      ? seg.actualVideoDuration
      : 0,
    typeof currentTakeDur === 'number' && currentTakeDur > 0 ? currentTakeDur : 0,
    maxTakeDur
  )
}

function resolveSegmentForDialogueClip(
  clip: { id: string; lineId?: string; dialogueIndex?: number; startTime: number },
  segments: SceneSegment[],
  scriptScene: Record<string, unknown>
): SceneSegment | undefined {
  // 1. Authoritative match by lineId / dialogueLineIds / dialogueLines
  for (const seg of segments) {
    const lineIds = [
      ...(seg.dialogueLineIds || []),
      ...((seg.dialogueLines || [])
        .map((line) => line?.id)
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)),
      ...(seg.dialoguePortion?.lineId ? [seg.dialoguePortion.lineId] : []),
    ]
    if (
      lineIds.some((lineId) =>
        clipMatchesDialogueLineId(clip, lineId, 0, scriptScene)
      )
    ) {
      return seg
    }
  }

  // 2. Timeline containment fallback (for legacy scenes without segment.dialogueLineIds)
  return segments.find((seg) => {
    const segStart = seg.startTime ?? 0
    const segEnd = seg.endTime ?? segStart + baseSegmentDurationSec(seg)
    return clip.startTime >= segStart && clip.startTime < segEnd
  })
}

export function buildCanonicalSceneRenderSpec({
  projectId,
  sceneId,
  sceneNumber,
  scriptScene,
  sceneProduction,
  language,
  masterLanguage = MASTER_STREAM_LANGUAGE,
  speed = 1,
  stemMode = 'keep-background',
  resolution,
  aspectRatio,
  languageLabel,
  encodeQuality,
  autoResolveHybridTiming = true,
  lipsyncedVideoBySegment = {},
}: BuildCanonicalSceneRenderSpecArgs): CreateSceneRenderJobRequest | null {
  const segments = renderableVideoSegments(sceneProduction)
  if (segments.length === 0) return null

  const normLang = normalizeStreamLanguage(language)
  const normMaster = normalizeStreamLanguage(masterLanguage)
  const isMaster = isMasterStreamLanguage(normLang, normMaster)
  const mixerSettings = getMixerSettingsForLanguage(sceneProduction, normLang)
  const resolvedResolution = resolution ?? mixerSettings?.resolution ?? '1080p'
  const globalAudioSpeed = clampDubAudioPlaybackRate(speed)
  const useStemDubbingPolicy = stemMode === 'keep-background' && !isMaster
  const includeSpeechStem = mixerSettings?.includeSpeechStem ?? false
  const masterSegmentVolume = mixerSettings?.masterSegmentVolume ?? 0.8

  const audioTracksV2 = buildAudioTracksWithBaselineTiming(
    scriptScene,
    normLang,
    normMaster,
    {
      packDialogueToSegmentTimeline: true,
      segmentPlaybackOffsetSeconds: SEGMENT_PLAYBACK_OFFSET_SEC,
    }
  )

  // Map each dialogue clip to its owning segment once so we can:
  //  - suppress TTS on regenerated clips (zero dual-voice echo),
  //  - compute exact dub audio durations per dubbed segment for 15s handle expansion.
  const dialogueClipsBySegmentId = new Map<
    string,
    Array<(typeof audioTracksV2.dialogue)[number]>
  >()
  const unmappedDialogueClips: Array<(typeof audioTracksV2.dialogue)[number]> = []

  for (const clip of audioTracksV2.dialogue) {
    if (!clip.url) continue
    const owner = resolveSegmentForDialogueClip(clip, segments, scriptScene)
    if (owner) {
      const list = dialogueClipsBySegmentId.get(owner.segmentId) ?? []
      list.push(clip)
      dialogueClipsBySegmentId.set(owner.segmentId, list)
    } else {
      unmappedDialogueClips.push(clip)
    }
  }

  let cursor = 0
  const suppressedDialogueSegmentIds = new Set<string>()
  const computedAudioRateBySegmentId = new Map<string, number>()
  const renderedSegmentBounds = new Map<
    string,
    { startTime: number; endTime: number; trimInSec: number; videoRate: number; playableSec: number; isLocalizedRegen: boolean }
  >()

  const segmentData: CreateSceneRenderJobRequest['segments'] = segments.map((seg) => {
    const playback = resolveLanguageClipPlayback(seg, normLang, normMaster)
    const hasLanguageClip = !playback.usingMaster && !!playback.url
    const langShotCfg = mixerSettings?.languageShotConfigs?.[seg.segmentId]
    const method = isMaster
      ? 'double'
      : resolveLanguageShotMethod({
          config: langShotCfg,
          hasLanguageClip,
        })
    const isLocalizedRegenClip = !isMaster && method === 'regenerate' && hasLanguageClip
    const segAudioCfg = mixerSettings?.segmentAudioConfigs?.[seg.segmentId]

    const embedAudio = resolveSegmentEmbedAudioForRender(
      {
        includeAudio: segAudioCfg?.includeAudio ?? true,
        volume: segAudioCfg?.volume ?? 1,
      },
      masterSegmentVolume,
      {
        useStemDubbingPolicy: useStemDubbingPolicy && !isLocalizedRegenClip,
        includeSpeechStem,
        hasBackgroundStem: !!seg.stemSeparation?.backgroundStemUrl,
      }
    )

    // Suppress separate TTS overlay on:
    //  - regenerated localized clips with native spoken target-language audio,
    //  - Live Studio / user-uploaded segments with active recorded microphone audio.
    const embedActive = (segAudioCfg?.includeAudio ?? true) && masterSegmentVolume > 0
    if (isLocalizedRegenClip && embedActive) {
      suppressedDialogueSegmentIds.add(seg.segmentId)
    } else if ((isLiveStudioSegment(seg) || Boolean(seg.isUserUpload)) && embedActive) {
      suppressedDialogueSegmentIds.add(seg.segmentId)
    }

    const trimIn = Math.max(0, seg.videoTrimInSec ?? 0)
    const rawMasterDur = rawMasterDurationForSegment(seg)
    const masterTrimOut =
      typeof seg.videoTrimOutSec === 'number' &&
      Number.isFinite(seg.videoTrimOutSec) &&
      seg.videoTrimOutSec > trimIn
        ? seg.videoTrimOutSec
        : undefined
    const langTrimOut =
      typeof langShotCfg?.videoTrimOutSec === 'number' &&
      Number.isFinite(langShotCfg.videoTrimOutSec) &&
      langShotCfg.videoTrimOutSec > trimIn
        ? langShotCfg.videoTrimOutSec
        : undefined

    const baseTrimmedPlayable =
      masterTrimOut != null
        ? Math.max(0.5, masterTrimOut - trimIn)
        : baseSegmentDurationSec(seg)

    let effectiveTrimOut = langTrimOut ?? masterTrimOut
    let playableSec =
      effectiveTrimOut != null
        ? Math.max(0.5, effectiveTrimOut - trimIn)
        : baseTrimmedPlayable
    let videoRate = resolveShotVideoPlaybackRate(langShotCfg)
    let holdStyle: 'freeze' | 'push' | 'pingpong' = segAudioCfg?.holdStyle || 'freeze'
    let pauseDuration = Math.max(0, segAudioCfg?.postSegmentPause ?? 0)

    // Automatic 15s-native hybrid dubbing ladder when no manual rate/trim override exists
    const segDialogueClips = dialogueClipsBySegmentId.get(seg.segmentId) ?? []
    const naturalDubSec = segDialogueClips.reduce(
      (sum, c, idx) =>
        sum +
        (typeof c.actualDuration === 'number' && c.actualDuration > 0
          ? c.actualDuration
          : c.duration || 0) +
        (idx > 0 ? INTER_DIALOGUE_GAP_SEC : 0),
      0
    )

    const hasExplicitVideoRate =
      typeof langShotCfg?.videoPlaybackRate === 'number' &&
      Number.isFinite(langShotCfg.videoPlaybackRate)
    const hasExplicitLangTrimOut = langTrimOut != null

    if (
      autoResolveHybridTiming &&
      !isMaster &&
      !isLocalizedRegenClip &&
      !suppressedDialogueSegmentIds.has(seg.segmentId) &&
      naturalDubSec > 0 &&
      !hasExplicitVideoRate &&
      !hasExplicitLangTrimOut
    ) {
      const hybridPlan = resolveHybridDubTiming({
        trimmedPlayableSec: baseTrimmedPlayable,
        rawMasterDurationSec: rawMasterDur,
        trimInSec: trimIn,
        dubAudioSec: naturalDubSec,
        minVideoRate: HYBRID_DUB_VIDEO_MIN_RATE,
        maxAudioRate: MAX_DUB_AUDIO_PLAYBACK_RATE,
      })
      playableSec = hybridPlan.playableVideoSec
      videoRate = hybridPlan.videoPlaybackRate
      if (
        hybridPlan.strategy === 'expand_master_handle' ||
        hybridPlan.strategy === 'gentle_slow_video' ||
        hybridPlan.strategy === 'audio_tempo_fit' ||
        hybridPlan.strategy === 'push_hold_or_condense'
      ) {
        effectiveTrimOut = hybridPlan.effectiveTrimOutSec
      }
      if (hybridPlan.audioPlaybackRate > 1.001) {
        computedAudioRateBySegmentId.set(seg.segmentId, hybridPlan.audioPlaybackRate)
      }
      if (hybridPlan.remainingHoldSec > 0.05) {
        pauseDuration = Math.max(pauseDuration, hybridPlan.remainingHoldSec)
        holdStyle = hybridPlan.holdStyle
      }
    }

    const wallDur = videoWallDurationSec(playableSec, videoRate)
    const startTime = cursor
    const endTime = startTime + wallDur + pauseDuration
    cursor = endTime

    renderedSegmentBounds.set(seg.segmentId, {
      startTime,
      endTime,
      trimInSec: trimIn,
      videoRate,
      playableSec,
      isLocalizedRegen: isLocalizedRegenClip,
    })

    const isTrimmedOut =
      effectiveTrimOut != null && effectiveTrimOut < rawMasterDur - 0.05

    return {
      segmentId: seg.segmentId,
      sequenceIndex: seg.sequenceIndex,
      videoUrl:
        (isMaster
          ? seg.activeAssetUrl!
          : languageShotVideoUrl(seg, normLang, method, lipsyncedVideoBySegment, normMaster)) ||
        seg.activeAssetUrl!,
      startTime,
      endTime,
      playbackRate: videoRate,
      audioSource: embedAudio.audioSource,
      audioVolume: embedAudio.audioVolume,
      pauseDuration,
      holdStyle,
      audioLeadInSec: segAudioCfg?.audioLeadInSec,
      audioTailOutSec: segAudioCfg?.audioTailOutSec,
      ...(trimIn > 0.001 ? { videoTrimInSec: trimIn } : {}),
      ...(isTrimmedOut ? { videoTrimOutSec: effectiveTrimOut } : {}),
      ...(seg.watermarkCropPercent ? { watermarkCropPercent: seg.watermarkCropPercent } : {}),
    }
  })

  const totalDuration = segmentData.reduce(
    (sum, s) => sum + Math.max(0, s.endTime - s.startTime),
    0
  )

  const audioTracksPayload: CreateSceneRenderJobRequest['audioTracks'] = {}

  // 1. Dubbed dialogue tracks (STRICTLY excluding suppressed regenerated/live segments)
  const dialogueEntries: NonNullable<CreateSceneRenderJobRequest['audioTracks']['dialogue']> = []
  const dialogueClipConfigs = mixerSettings?.dialogueClipConfigs ?? {}

  for (const seg of segments) {
    if (suppressedDialogueSegmentIds.has(seg.segmentId)) continue
    const clips = dialogueClipsBySegmentId.get(seg.segmentId) ?? []
    if (clips.length === 0) continue

    const bounds = renderedSegmentBounds.get(seg.segmentId)
    let segDialogueCursor = bounds?.startTime ?? seg.startTime ?? 0
    const autoAudioRate = computedAudioRateBySegmentId.get(seg.segmentId)

    for (const clip of clips) {
      if (!clip.url) continue
      const cfgKey = clip.id || clip.lineId || ''
      const clipCfg = cfgKey ? dialogueClipConfigs[cfgKey] : undefined
      if (clipCfg?.enabled === false) continue

      const effectiveRate = clampDubAudioPlaybackRate(
        clipCfg?.playbackRate ?? autoAudioRate ?? globalAudioSpeed
      )
      const clipDur =
        typeof clip.actualDuration === 'number' && clip.actualDuration > 0
          ? clip.actualDuration
          : clip.duration || 3
      const wallDur = clipDur / effectiveRate

      dialogueEntries.push({
        url: clip.url,
        startTime: segDialogueCursor,
        duration: clipDur,
        volume: (clipCfg?.volume ?? 1) * (mixerSettings?.audioTracks?.dialogue?.volume ?? 0.9),
        character: clip.characterName,
        playbackRate: effectiveRate,
      })
      segDialogueCursor += wallDur + INTER_DIALOGUE_GAP_SEC
    }
  }

  for (const clip of unmappedDialogueClips) {
    if (!clip.url) continue
    const cfgKey = clip.id || clip.lineId || ''
    const clipCfg = cfgKey ? dialogueClipConfigs[cfgKey] : undefined
    if (clipCfg?.enabled === false) continue
    dialogueEntries.push({
      url: clip.url,
      startTime: clip.startTime,
      duration: clip.duration,
      volume: (clipCfg?.volume ?? 1) * (mixerSettings?.audioTracks?.dialogue?.volume ?? 0.9),
      character: clip.characterName,
      playbackRate: clampDubAudioPlaybackRate(clipCfg?.playbackRate ?? globalAudioSpeed),
    })
  }

  if (dialogueEntries.length > 0) {
    audioTracksPayload.dialogue = dialogueEntries
  }

  // 2. Localized narration cues (shot-aligned cues or legacy scene narrationAudio)
  const narrationEntries: NonNullable<CreateSceneRenderJobRequest['audioTracks']['narration']> = []
  const cues = getSceneNarrationCues(scriptScene)
  for (const cue of cues) {
    const langEntry = cue.byLanguage?.[normLang]
    if (!langEntry?.audioUrl?.trim()) continue
    const anchorSeg =
      segments.find((s) => s.beatId && cue.anchorBeatIds?.includes(s.beatId)) ??
      segments[0]
    const bounds = anchorSeg ? renderedSegmentBounds.get(anchorSeg.segmentId) : undefined
    const cueCfg = mixerSettings?.narrationCueConfigs?.[cue.cueId]
    if (cueCfg?.enabled === false) continue
    const startOffset = cueCfg?.startOffsetSec ?? 0
    narrationEntries.push({
      url: langEntry.audioUrl.trim(),
      startTime: Math.max(0, (bounds?.startTime ?? 0) + startOffset),
      duration: langEntry.durationSec && langEntry.durationSec > 0 ? langEntry.durationSec : undefined,
      volume: (cueCfg?.volume ?? 1) * (mixerSettings?.audioTracks?.narration?.volume ?? 0.9),
      warmBroadcastEq: mixerSettings?.audioTracks?.narration?.warmBroadcastEq !== false,
    })
  }

  if (narrationEntries.length === 0) {
    const narrationAudioMap = scriptScene.narrationAudio as
      | Record<string, { url?: string; duration?: number }>
      | undefined
    const legacyUrl =
      narrationAudioMap?.[normLang]?.url?.trim() ||
      (isMaster && typeof scriptScene.narrationAudioUrl === 'string'
        ? scriptScene.narrationAudioUrl.trim()
        : '')
    if (legacyUrl) {
      narrationEntries.push({
        url: legacyUrl,
        startTime: mixerSettings?.audioTracks?.narration?.startOffset ?? 0,
        duration: narrationAudioMap?.[normLang]?.duration || totalDuration,
        volume: mixerSettings?.audioTracks?.narration?.volume ?? 0.9,
        warmBroadcastEq: mixerSettings?.audioTracks?.narration?.warmBroadcastEq !== false,
      })
    }
  }

  if (narrationEntries.length > 0) {
    audioTracksPayload.narration = narrationEntries
  }

  // 3. SFX tracks
  if (audioTracksV2.sfx.length > 0) {
    audioTracksPayload.sfx = audioTracksV2.sfx
      .filter((s) => s.url)
      .map((s) => ({
        url: s.url!,
        startTime: s.startTime,
        duration: s.duration,
        volume: s.volume ?? 0.6,
      }))
  }

  // 4. Music bed
  if (audioTracksV2.music?.url) {
    audioTracksPayload.music = [
      {
        url: audioTracksV2.music.url,
        startTime: audioTracksV2.music.startTime,
        duration: audioTracksV2.music.duration || totalDuration,
        volume: mixerSettings?.audioTracks?.music?.volume ?? 0.25,
        loop: true,
      },
    ]
  }

  // 5. Demucs background stems ONLY for dubbed non-regenerated shots
  if (useStemDubbingPolicy) {
    const stemClips = segments
      .filter((seg) => {
        const bounds = renderedSegmentBounds.get(seg.segmentId)
        const segAudioCfg = mixerSettings?.segmentAudioConfigs?.[seg.segmentId]
        return (
          !bounds?.isLocalizedRegen &&
          (segAudioCfg?.includeAudio ?? true) &&
          !!seg.stemSeparation?.backgroundStemUrl
        )
      })
      .map((seg) => {
        const bounds = renderedSegmentBounds.get(seg.segmentId)
        const segAudioCfg = mixerSettings?.segmentAudioConfigs?.[seg.segmentId]
        return {
          url: seg.stemSeparation!.backgroundStemUrl!,
          startTime: bounds?.startTime ?? seg.startTime ?? 0,
          duration: bounds
            ? Math.max(0.5, bounds.endTime - bounds.startTime)
            : baseSegmentDurationSec(seg),
          ...(bounds && bounds.trimInSec > 0.001 ? { trimStart: bounds.trimInSec } : {}),
          ...(bounds && Math.abs(bounds.videoRate - 1) > 0.001
            ? { playbackRate: bounds.videoRate }
            : {}),
          volume: Math.min(1, Math.max(0, (segAudioCfg?.volume ?? 1) * masterSegmentVolume)),
        }
      })

    if (stemClips.length > 0) {
      audioTracksPayload.sfx = [...(audioTracksPayload.sfx || []), ...stemClips]
    }
  }

  const hasNarration = (audioTracksPayload.narration?.length ?? 0) > 0
  const hasDialogue = (audioTracksPayload.dialogue?.length ?? 0) > 0
  const hasSfx = (audioTracksPayload.sfx?.length ?? 0) > 0
  const hasMusic = (audioTracksPayload.music?.length ?? 0) > 0

  return {
    projectId,
    sceneId,
    sceneNumber,
    resolution: resolvedResolution,
    ...(aspectRatio ? { aspectRatio } : {}),
    ...(languageLabel ? { languageLabel } : {}),
    ...(encodeQuality ? { encodeQuality } : {}),
    loudnessTarget: mixerSettings?.loudnessTarget ?? 'web-14lufs',
    sidechainDuckMusic: mixerSettings?.audioTracks?.music?.autoDuck !== false,
    audioConfig: {
      includeNarration: hasNarration,
      includeDialogue: hasDialogue,
      includeMusic: hasMusic,
      includeSfx: hasSfx,
      includeSegmentAudio:
        segmentData.some((s) => s.audioSource === 'original' && (s.audioVolume ?? 0) > 0) ||
        (useStemDubbingPolicy
          ? segments.some((s) => {
              const b = renderedSegmentBounds.get(s.segmentId)
              return !b?.isLocalizedRegen && !!s.stemSeparation?.backgroundStemUrl
            })
          : false),
      language: normLang,
      narrationVolume: mixerSettings?.audioTracks?.narration?.volume ?? 0.9,
      dialogueVolume: mixerSettings?.audioTracks?.dialogue?.volume ?? 0.9,
      musicVolume: mixerSettings?.audioTracks?.music?.volume ?? 0.25,
      sfxVolume: mixerSettings?.audioTracks?.sfx?.volume ?? 0.6,
      segmentAudioVolume: masterSegmentVolume,
      autoDuckMusic: mixerSettings?.audioTracks?.music?.autoDuck !== false,
      autoDuckSfx: mixerSettings?.audioTracks?.sfx?.autoDuck === true,
      loudnessTarget: mixerSettings?.loudnessTarget ?? 'web-14lufs',
    },
    segments: segmentData,
    audioTracks: audioTracksPayload,
  }
}

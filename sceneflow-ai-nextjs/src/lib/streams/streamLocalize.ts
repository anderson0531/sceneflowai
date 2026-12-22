/**
 * Build scene dub render payloads for stream localization (per-language).
 * Mirrors SceneProductionMixer server-render semantics.
 */

import { buildAudioTracksWithBaselineTiming } from '@/components/vision/scene-production/audioTrackBuilder'
import type {
  ProductionStream,
  SceneProductionData,
  SceneSegment,
} from '@/components/vision/scene-production/types'
import { getNextProductionStreamVersion } from '@/components/vision/scene-production/defaults'
import { resolveSegmentEmbedAudioForRender } from '@/lib/scene/segmentAudioPreview'
import { resolveLanguageClipPlayback } from '@/lib/scene/languageClipVersions'
import {
  languageShotVideoUrl,
  resolveLanguageShotMethod,
  resolveShotVideoPlaybackRate,
  videoWallDurationSec,
} from '@/lib/scene/languageShotLocalize'
import { getMixerSettingsForLanguage } from '@/lib/scene/mixerSettings'
import type { CreateSceneRenderJobRequest } from '@/lib/video/renderTypes'
import type { StreamStemMode } from '@/lib/streams/projectStreams'

const SEGMENT_PLAYBACK_OFFSET_SEC = 1.0

export function clampStreamLocalizeSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1
  return Math.min(1.5, Math.max(0.5, speed))
}

export interface BuildSceneDubRenderRequestArgs {
  projectId: string
  sceneId: string
  sceneNumber: number
  scriptScene: Record<string, unknown>
  sceneProduction: SceneProductionData
  language: string
  speed: number
  stemMode: StreamStemMode
  lipsyncedVideoBySegment?: Record<string, string>
  resolution?: '720p' | '1080p' | '4K'
  /** Saved localize tier. Lip-sync applies only to shots that have no per-shot choice yet. */
  legacyLocalizeLipsync?: boolean
}

function videoSegmentsForRender(sceneProduction: SceneProductionData): SceneSegment[] {
  return (sceneProduction.segments || []).filter(
    (seg) =>
      seg.status === 'COMPLETE' &&
      !!seg.activeAssetUrl &&
      (seg.assetType === 'video' || !seg.assetType) &&
      seg.mixerBeatIncluded !== false
  )
}

function segmentDurationSec(seg: SceneSegment): number {
  const span = Math.max(0, (seg.endTime ?? 0) - (seg.startTime ?? 0))
  if (span > 0) return span
  return Math.max(3, seg.actualVideoDuration ?? 8)
}

function dialogueClipConfigKey(clip: { id?: string; lineId?: string }, idx: number): string {
  return clip.id || clip.lineId || `dialogue-${idx}`
}

/**
 * Build POST body for `/api/scene/[sceneId]/render` for a dubbed language stream.
 */
export function buildSceneDubRenderRequest({
  projectId,
  sceneId,
  sceneNumber,
  scriptScene,
  sceneProduction,
  language,
  speed,
  stemMode,
  lipsyncedVideoBySegment = {},
  resolution = '1080p',
  legacyLocalizeLipsync = false,
}: BuildSceneDubRenderRequestArgs): CreateSceneRenderJobRequest | null {
  const segments = videoSegmentsForRender(sceneProduction)
  if (segments.length === 0) return null
  const mixerSettings = getMixerSettingsForLanguage(sceneProduction, language)

  const playbackRate = clampStreamLocalizeSpeed(speed)
  const useStemDubbingPolicy = stemMode === 'keep-background' && language !== 'en'
  const includeSpeechStem = false
  const masterSegmentVolume = 0.8

  const audioTracksV2 = buildAudioTracksWithBaselineTiming(
    scriptScene,
    language,
    'en',
    {
      packDialogueToSegmentTimeline: true,
      segmentPlaybackOffsetSeconds: SEGMENT_PLAYBACK_OFFSET_SEC,
    }
  )

  let cursor = 0
  const segmentData = segments.map((seg) => {
    const hasLanguageClip = !resolveLanguageClipPlayback(seg, language).usingMaster
    const method = resolveLanguageShotMethod({
      config: mixerSettings?.languageShotConfigs?.[seg.segmentId],
      klingLipsyncEnabled: mixerSettings?.klingLipsyncEnabled,
      legacyLocalizeLipsync,
      hasLanguageClip,
    })
    const isLocalizedRegenClip = method === 'regenerate' && hasLanguageClip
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
    const baseDur = segmentDurationSec(seg)
    const langShotCfg = mixerSettings?.languageShotConfigs?.[seg.segmentId]
    const trimIn = Math.max(0, seg.videoTrimInSec ?? 0)
    const langTrimOut =
      typeof langShotCfg?.videoTrimOutSec === 'number' &&
      Number.isFinite(langShotCfg.videoTrimOutSec) &&
      langShotCfg.videoTrimOutSec > trimIn
        ? langShotCfg.videoTrimOutSec
        : undefined
    const dur = langTrimOut != null ? Math.max(0.5, langTrimOut - trimIn) : baseDur
    const videoRate = resolveShotVideoPlaybackRate(langShotCfg)
    const wallDur = videoWallDurationSec(dur, videoRate)
    const pauseDuration = Math.max(0, segAudioCfg?.postSegmentPause ?? 0)
    const startTime = cursor
    const endTime = startTime + wallDur + pauseDuration
    cursor = endTime
    return {
      segmentId: seg.segmentId,
      sequenceIndex: seg.sequenceIndex,
      videoUrl:
        languageShotVideoUrl(seg, language, method, lipsyncedVideoBySegment) || seg.activeAssetUrl!,
      startTime,
      endTime,
      playbackRate: videoRate,
      audioSource: embedAudio.audioSource,
      audioVolume: embedAudio.audioVolume,
      pauseDuration,
      holdStyle: segAudioCfg?.holdStyle || 'freeze',
      audioLeadInSec: segAudioCfg?.audioLeadInSec,
      audioTailOutSec: segAudioCfg?.audioTailOutSec,
    }
  })

  const totalDuration = segmentData.reduce(
    (sum, s) => sum + Math.max(0, s.endTime - s.startTime),
    0
  )

  const audioTracksPayload: CreateSceneRenderJobRequest['audioTracks'] = {}

  if (audioTracksV2.dialogue.length > 0) {
    audioTracksPayload.dialogue = audioTracksV2.dialogue
      .filter((d) => d.url)
      .map((d) => ({
        url: d.url!,
        startTime: d.startTime,
        duration: d.duration,
        character: d.characterName,
        playbackRate,
      }))
  }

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

  if (audioTracksV2.music?.url) {
    audioTracksPayload.music = [
      {
        url: audioTracksV2.music.url,
        startTime: audioTracksV2.music.startTime,
        duration: audioTracksV2.music.duration || totalDuration,
        loop: true,
      },
    ]
  }

  if (useStemDubbingPolicy) {
    const stemClips = segments
      .filter((seg) => {
        const hasLanguageClip = !resolveLanguageClipPlayback(seg, language).usingMaster
        const method = resolveLanguageShotMethod({
          config: mixerSettings?.languageShotConfigs?.[seg.segmentId],
          klingLipsyncEnabled: mixerSettings?.klingLipsyncEnabled,
          legacyLocalizeLipsync,
          hasLanguageClip,
        })
        const isLocalizedRegenClip = method === 'regenerate' && hasLanguageClip
        const segAudioCfg = mixerSettings?.segmentAudioConfigs?.[seg.segmentId]
        return (
          !isLocalizedRegenClip &&
          (segAudioCfg?.includeAudio ?? true) &&
          !!seg.stemSeparation?.backgroundStemUrl
        )
      })
      .map((seg) => {
        const renderedSeg = segmentData.find((s) => s.segmentId === seg.segmentId)
        const segAudioCfg = mixerSettings?.segmentAudioConfigs?.[seg.segmentId]
        return {
          url: seg.stemSeparation!.backgroundStemUrl!,
          startTime: renderedSeg?.startTime ?? seg.startTime ?? 0,
          duration: renderedSeg
            ? Math.max(0, renderedSeg.endTime - renderedSeg.startTime)
            : segmentDurationSec(seg),
          volume: Math.min(1, Math.max(0, (segAudioCfg?.volume ?? 1) * masterSegmentVolume)),
        }
      })
    if (stemClips.length > 0) {
      audioTracksPayload.sfx = [...(audioTracksPayload.sfx || []), ...stemClips]
    }
  }

  const hasDialogue = (audioTracksPayload.dialogue?.length ?? 0) > 0
  const hasSfx = (audioTracksPayload.sfx?.length ?? 0) > 0
  const hasMusic = (audioTracksPayload.music?.length ?? 0) > 0

  return {
    projectId,
    sceneId,
    sceneNumber,
    resolution,
    audioConfig: {
      includeNarration: false,
      includeDialogue: hasDialogue,
      includeMusic: hasMusic,
      includeSfx: hasSfx,
      includeSegmentAudio:
        segmentData.some((s) => s.audioSource === 'original' && (s.audioVolume ?? 0) > 0) ||
        (useStemDubbingPolicy
          ? segments.some((s) => !!s.stemSeparation?.backgroundStemUrl)
          : false),
      language,
      narrationVolume: 0,
      dialogueVolume: 0.9,
      musicVolume: 0.4,
      sfxVolume: 0.6,
      segmentAudioVolume: masterSegmentVolume,
    },
    segments: segmentData,
    audioTracks: audioTracksPayload,
  }
}

export function appendLocalizedProductionStream(
  existing: ProductionStream[],
  language: string,
  mp4Url: string,
  durationSeconds?: number
): ProductionStream[] {
  const v = getNextProductionStreamVersion(existing, language, 'video')
  const id = `stream-video-${language}-v${v}-${Date.now()}`
  return [
    ...existing,
    {
      id,
      language,
      languageLabel: language,
      status: 'complete' as const,
      streamType: 'video' as const,
      streamVersion: v,
      mp4Url,
      completedAt: new Date().toISOString(),
      duration:
        typeof durationSeconds === 'number' && durationSeconds > 0
          ? durationSeconds
          : undefined,
    },
  ]
}

export interface ScriptSceneRef {
  sceneId: string
  sceneNumber: number
  scene: Record<string, unknown>
}

export function readScriptScenesFromProject(script: unknown): ScriptSceneRef[] {
  const candidates: unknown[] = [
    (script as { script?: { scenes?: unknown } } | null)?.script?.scenes,
    (script as { scenes?: unknown } | null)?.scenes,
  ]
  let scenes: unknown[] = []
  for (const c of candidates) {
    if (Array.isArray(c) && c.length > 0) {
      scenes = c
      break
    }
  }
  return scenes.map((raw, index) => {
    const scene = raw as Record<string, unknown>
    const sceneId =
      (typeof scene.id === 'string' && scene.id) ||
      (typeof scene.sceneId === 'string' && scene.sceneId) ||
      `scene-${index}`
    const sceneNumber =
      typeof scene.sceneNumber === 'number' ? scene.sceneNumber : index + 1
    return { sceneId, sceneNumber, scene }
  })
}

/** Map dialogue clip URL to the segment whose timeline contains the clip start. */
export function mapDialogueUrlToSegment(
  segments: SceneSegment[],
  dialogueClips: Array<{ url?: string | null; startTime: number }>
): Map<string, string> {
  const out = new Map<string, string>()
  for (const seg of segments) {
    const segStart = seg.startTime ?? 0
    const segEnd = seg.endTime ?? segStart + segmentDurationSec(seg)
    const clip = dialogueClips.find(
      (c) => c.url && c.startTime >= segStart && c.startTime < segEnd
    )
    if (clip?.url) {
      out.set(seg.segmentId, clip.url)
    }
  }
  return out
}

export function collectLipsyncSegmentInputs(
  scriptScene: Record<string, unknown>,
  sceneProduction: SceneProductionData,
  language: string,
  options?: { legacyLocalizeLipsync?: boolean }
): Array<{ segmentId: string; videoUrl: string; dialogueAudioUrl?: string; audioDurationSeconds?: number }> {
  const segments = videoSegmentsForRender(sceneProduction)
  const mixerSettings = getMixerSettingsForLanguage(sceneProduction, language)
  const tracks = buildAudioTracksWithBaselineTiming(scriptScene, language, 'en', {
    packDialogueToSegmentTimeline: true,
    segmentPlaybackOffsetSeconds: SEGMENT_PLAYBACK_OFFSET_SEC,
  })
  const dialogueBySegment = mapDialogueUrlToSegment(segments, tracks.dialogue)

  return segments
    .filter((seg) => dialogueBySegment.has(seg.segmentId))
    .filter(
      (seg) =>
        resolveLanguageShotMethod({
          config: mixerSettings?.languageShotConfigs?.[seg.segmentId],
          klingLipsyncEnabled: mixerSettings?.klingLipsyncEnabled,
          legacyLocalizeLipsync: options?.legacyLocalizeLipsync,
          hasLanguageClip: !resolveLanguageClipPlayback(seg, language).usingMaster,
        }) === 'lipsync'
    )
    .map((seg) => {
      const dialogueUrl = dialogueBySegment.get(seg.segmentId)!
      const clip = tracks.dialogue.find((d) => d.url === dialogueUrl)
      const rawDur = clip?.actualDuration ?? clip?.duration ?? segmentDurationSec(seg)
      const audioDurationSeconds = rawDur
      return {
        segmentId: seg.segmentId,
        videoUrl: seg.activeAssetUrl!,
        dialogueAudioUrl: dialogueUrl,
        audioDurationSeconds,
      }
    })
}

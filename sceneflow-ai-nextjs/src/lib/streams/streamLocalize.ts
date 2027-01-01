/**
 * Build scene dub render payloads for stream localization (per-language).
 * Delegates directly to `buildCanonicalSceneRenderSpec` so automated stream
 * localization and Scene Production Mixer share one bug-free render spec.
 */

import { buildAudioTracksWithBaselineTiming } from '@/components/vision/scene-production/audioTrackBuilder'
import type {
  ProductionStream,
  SceneProductionData,
  SceneSegment,
} from '@/components/vision/scene-production/types'
import { getNextProductionStreamVersion } from '@/components/vision/scene-production/defaults'
import {
  MASTER_STREAM_LANGUAGE,
  resolveLanguageClipPlayback,
} from '@/lib/scene/languageClipVersions'
import {
  clampDubAudioPlaybackRate,
  resolveLanguageShotMethod,
} from '@/lib/scene/languageShotLocalize'
import { getMixerSettingsForLanguage } from '@/lib/scene/mixerSettings'
import { buildCanonicalSceneRenderSpec } from '@/lib/streams/buildCanonicalSceneRenderSpec'
import type { CreateSceneRenderJobRequest } from '@/lib/video/renderTypes'
import type { StreamStemMode } from '@/lib/streams/projectStreams'

const SEGMENT_PLAYBACK_OFFSET_SEC = 1.0

/** Clamp dubbed dialogue playback speed strictly within 0.85x–1.15x (never >1.15x). */
export function clampStreamLocalizeSpeed(speed: number): number {
  return clampDubAudioPlaybackRate(speed)
}

export interface BuildSceneDubRenderRequestArgs {
  projectId: string
  sceneId: string
  sceneNumber: number
  scriptScene: Record<string, unknown>
  sceneProduction: SceneProductionData
  language: string
  masterLanguage?: string
  speed: number
  stemMode: StreamStemMode
  lipsyncedVideoBySegment?: Record<string, string>
  resolution?: '720p' | '1080p' | '4K'
  /** Legacy compatibility field — ignored under clean 2-way Hybrid (Regenerate vs Dub). */
  legacyLocalizeLipsync?: boolean
  autoResolveHybridTiming?: boolean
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

/**
 * Build POST body for `/api/scene/[sceneId]/render` for a localized language stream.
 */
export function buildSceneDubRenderRequest(
  args: BuildSceneDubRenderRequestArgs
): CreateSceneRenderJobRequest | null {
  return buildCanonicalSceneRenderSpec({
    projectId: args.projectId,
    sceneId: args.sceneId,
    sceneNumber: args.sceneNumber,
    scriptScene: args.scriptScene,
    sceneProduction: args.sceneProduction,
    language: args.language,
    masterLanguage: args.masterLanguage ?? MASTER_STREAM_LANGUAGE,
    speed: clampStreamLocalizeSpeed(args.speed),
    stemMode: args.stemMode,
    resolution: args.resolution ?? '1080p',
    lipsyncedVideoBySegment: args.lipsyncedVideoBySegment,
    legacyLocalizeLipsync: args.legacyLocalizeLipsync,
    autoResolveHybridTiming: args.autoResolveHybridTiming ?? true,
  })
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

/**
 * Legacy helper retained only for backwards compatibility — returns an empty list
 * under the clean 2-way Hybrid model unless `allowLegacyLipsync` is explicitly enabled.
 */
export function collectLipsyncSegmentInputs(
  scriptScene: Record<string, unknown>,
  sceneProduction: SceneProductionData,
  language: string,
  options?: { legacyLocalizeLipsync?: boolean; allowLegacyLipsync?: boolean; masterLanguage?: string }
): Array<{ segmentId: string; videoUrl: string; dialogueAudioUrl?: string; audioDurationSeconds?: number }> {
  if (!options?.allowLegacyLipsync) return []
  const segments = videoSegmentsForRender(sceneProduction)
  const mixerSettings = getMixerSettingsForLanguage(sceneProduction, language)
  const masterLanguage = options?.masterLanguage ?? MASTER_STREAM_LANGUAGE
  const tracks = buildAudioTracksWithBaselineTiming(scriptScene, language, masterLanguage, {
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
          hasLanguageClip: !resolveLanguageClipPlayback(seg, language, masterLanguage).usingMaster,
          allowLegacyLipsync: true,
        }) === 'lipsync'
    )
    .map((seg) => {
      const dialogueUrl = dialogueBySegment.get(seg.segmentId)!
      const clip = tracks.dialogue.find((d) => d.url === dialogueUrl)
      const rawDur = clip?.actualDuration ?? clip?.duration ?? segmentDurationSec(seg)
      return {
        segmentId: seg.segmentId,
        videoUrl: seg.activeAssetUrl!,
        dialogueAudioUrl: dialogueUrl,
        audioDurationSeconds: rawDur,
      }
    })
}

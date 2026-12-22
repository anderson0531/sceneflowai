import type {
  LanguageShotMethod,
  MixerLanguageShotConfig,
  SceneSegment,
} from '@/components/vision/scene-production/types'
import {
  presentSegmentForStream,
  resolveLanguageClipPlayback,
} from '@/lib/scene/languageClipVersions'

export const VIDEO_PLAYBACK_RATE_MIN = 0.5
export const VIDEO_PLAYBACK_RATE_MAX = 1.5
/** Default floor for auto-slowing a video clip to match longer dubbed dialogue (0.67x = 1.5x duration, e.g. 10s -> 15s). */
export const AUTO_SLOW_VIDEO_MIN_RATE = 0.67
/** Gentle slow-down floor for hybrid alignment (0.80x = 1.25x duration, e.g. 10s -> 12.5s + optical hold). */
export const HYBRID_SLOW_VIDEO_MIN_RATE = 0.8

const METHODS: LanguageShotMethod[] = ['double', 'lipsync', 'regenerate']

export function clampVideoPlaybackRate(rate: number | undefined): number {
  if (rate == null || !Number.isFinite(rate) || rate <= 0) return 1
  return Math.min(VIDEO_PLAYBACK_RATE_MAX, Math.max(VIDEO_PLAYBACK_RATE_MIN, rate))
}

export function isLanguageShotMethod(value: unknown): value is LanguageShotMethod {
  return METHODS.includes(value as LanguageShotMethod)
}

/**
 * Explicit per-shot choice wins. When no explicit choice is set, a shot that
 * already has a generated localized clip defaults to 'regenerate'; otherwise a
 * saved scene-wide Kling switch or legacy lip-sync tier applies before 'double'.
 */
export function resolveLanguageShotMethod(args: {
  config?: MixerLanguageShotConfig | null
  klingLipsyncEnabled?: boolean
  legacyLocalizeLipsync?: boolean
  hasLanguageClip?: boolean
}): LanguageShotMethod {
  if (isLanguageShotMethod(args.config?.method)) return args.config.method
  if (args.hasLanguageClip) return 'regenerate'
  if (args.klingLipsyncEnabled || args.legacyLocalizeLipsync) return 'lipsync'
  return 'double'
}

export function resolveShotVideoPlaybackRate(
  config?: MixerLanguageShotConfig | null
): number {
  return clampVideoPlaybackRate(config?.videoPlaybackRate)
}

/** Wall-clock length of a source window played at `rate`. */
export function videoWallDurationSec(playableSec: number, rate: number | undefined): number {
  const playable = Number.isFinite(playableSec) && playableSec > 0 ? playableSec : 0
  return playable / clampVideoPlaybackRate(rate)
}

/**
 * Compute the optimal slowed video playback rate so a video clip (e.g. 10s) stretches
 * up to 1.5x duration (e.g. 15s at 0.67x) to cover longer dubbed dialogue.
 */
export function computeSlowVideoRateForDub(
  playableVideoSec: number,
  dubAudioSec: number,
  minRate: number = AUTO_SLOW_VIDEO_MIN_RATE
): {
  videoPlaybackRate: number
  stretchedVideoSec: number
  remainingHoldSec: number
} {
  const playable = Number.isFinite(playableVideoSec) && playableVideoSec > 0 ? playableVideoSec : 0
  const target = Number.isFinite(dubAudioSec) && dubAudioSec > 0 ? dubAudioSec : 0
  if (playable <= 0 || target <= playable) {
    return {
      videoPlaybackRate: 1,
      stretchedVideoSec: playable,
      remainingHoldSec: 0,
    }
  }
  const safeMin = clampVideoPlaybackRate(minRate)
  const rawRate = playable / target
  const clampedRate = Math.min(1, Math.max(safeMin, Math.round(rawRate * 100) / 100))
  const stretchedVideoSec = videoWallDurationSec(playable, clampedRate)
  const remainingHoldSec = Math.max(0, Math.round((target - stretchedVideoSec) * 10) / 10)
  return {
    videoPlaybackRate: clampedRate,
    stretchedVideoSec,
    remainingHoldSec,
  }
}

/**
 * Compute the dubbed dialogue playback rate needed to fit a longer translated line
 * inside the shot's natural 1.0x video duration (up to `maxAudioRate`, default 1.25x).
 */
export function computeDubAudioSpeedForVideo(
  playableVideoSec: number,
  dubAudioSec: number,
  maxAudioRate = 1.25
): {
  audioPlaybackRate: number
  compressedAudioSec: number
  remainingHoldSec: number
} {
  const playable = Number.isFinite(playableVideoSec) && playableVideoSec > 0 ? playableVideoSec : 0
  const target = Number.isFinite(dubAudioSec) && dubAudioSec > 0 ? dubAudioSec : 0
  if (playable <= 0 || target <= playable) {
    return {
      audioPlaybackRate: 1,
      compressedAudioSec: target,
      remainingHoldSec: 0,
    }
  }
  const safeMax = Math.min(1.5, Math.max(1, maxAudioRate))
  const rawRate = target / playable
  const audioPlaybackRate = Math.min(safeMax, Math.max(1, Math.round(rawRate * 100) / 100))
  const compressedAudioSec = target / audioPlaybackRate
  const remainingHoldSec = Math.max(0, Math.round((compressedAudioSec - playable) * 10) / 10)
  return {
    audioPlaybackRate,
    compressedAudioSec,
    remainingHoldSec,
  }
}

/**
 * Variable-Trim Master Handle alignment for 15s Omni clips:
 * When English trimmed a 15s master clip down to e.g. 10.5s, a longer Spanish/German/Arabic dub
 * (e.g. 13.5s) first expands `trimOutSec` into the unused 15s master tail at natural `1.0x` playback
 * speed — avoiding artificial `0.67x` slow-motion altogether whenever the dub fits inside the master!
 * Only falls back to `computeSlowVideoRateForDub` when the dub exceeds the full master duration.
 */
export function resolveDubTimingStrategy(args: {
  trimmedPlayableSec: number
  rawMasterDurationSec: number
  dubAudioSec: number
  trimInSec?: number
  minRate?: number
}): {
  strategy: 'fits_trimmed' | 'expand_master_handle' | 'slow_video'
  effectiveTrimOutSec: number
  playableVideoSec: number
  videoPlaybackRate: number
  stretchedVideoSec: number
  remainingHoldSec: number
} {
  const trimIn = Math.max(0, Number.isFinite(args.trimInSec) ? (args.trimInSec as number) : 0)
  const rawMaster = Math.max(0, Number.isFinite(args.rawMasterDurationSec) ? args.rawMasterDurationSec : 0)
  const availableFromTrimIn = Math.max(0, rawMaster - trimIn)
  const trimmedPlayable = Math.max(
    0,
    Math.min(
      availableFromTrimIn || args.trimmedPlayableSec,
      Number.isFinite(args.trimmedPlayableSec) ? args.trimmedPlayableSec : 0
    )
  )
  const dubSec = Math.max(0, Number.isFinite(args.dubAudioSec) ? args.dubAudioSec : 0)

  if (dubSec <= trimmedPlayable || trimmedPlayable <= 0) {
    return {
      strategy: 'fits_trimmed',
      effectiveTrimOutSec: Math.round((trimIn + trimmedPlayable) * 1000) / 1000,
      playableVideoSec: trimmedPlayable,
      videoPlaybackRate: 1,
      stretchedVideoSec: trimmedPlayable,
      remainingHoldSec: 0,
    }
  }

  // Expand into unused 15s master handles at natural 1.0x speed before ever slowing down video!
  if (availableFromTrimIn >= dubSec) {
    const expandedOut = Math.min(rawMaster, trimIn + dubSec)
    const playable = expandedOut - trimIn
    return {
      strategy: 'expand_master_handle',
      effectiveTrimOutSec: Math.round(expandedOut * 1000) / 1000,
      playableVideoSec: Math.round(playable * 1000) / 1000,
      videoPlaybackRate: 1,
      stretchedVideoSec: Math.round(playable * 1000) / 1000,
      remainingHoldSec: 0,
    }
  }

  // Dub exceeds even the full raw master duration: expand fully, then apply gentle slow-down
  const maxPlayable = Math.max(trimmedPlayable, availableFromTrimIn)
  const slow = computeSlowVideoRateForDub(
    maxPlayable,
    dubSec,
    args.minRate ?? AUTO_SLOW_VIDEO_MIN_RATE
  )
  return {
    strategy: 'slow_video',
    effectiveTrimOutSec: Math.round((trimIn + maxPlayable) * 1000) / 1000,
    playableVideoSec: Math.round(maxPlayable * 1000) / 1000,
    videoPlaybackRate: slow.videoPlaybackRate,
    stretchedVideoSec: slow.stretchedVideoSec,
    remainingHoldSec: slow.remainingHoldSec,
  }
}

export function mergeLanguageShotConfigs(
  saved?: Record<string, MixerLanguageShotConfig> | null
): Record<string, MixerLanguageShotConfig> {
  if (!saved) return {}
  const out: Record<string, MixerLanguageShotConfig> = {}
  for (const [segmentId, partial] of Object.entries(saved)) {
    if (!segmentId || !partial) continue
    const next: MixerLanguageShotConfig = {}
    if (isLanguageShotMethod(partial.method)) next.method = partial.method
    if (partial.videoPlaybackRate !== undefined) {
      next.videoPlaybackRate = clampVideoPlaybackRate(partial.videoPlaybackRate)
    }
    if (
      typeof partial.videoTrimOutSec === 'number' &&
      Number.isFinite(partial.videoTrimOutSec) &&
      partial.videoTrimOutSec > 0
    ) {
      next.videoTrimOutSec = Math.round(partial.videoTrimOutSec * 1000) / 1000
    }
    if (typeof partial.signageText === 'string' && partial.signageText.trim()) {
      next.signageText = partial.signageText.trim()
    }
    if (
      next.method ||
      next.videoPlaybackRate !== undefined ||
      next.videoTrimOutSec !== undefined ||
      next.signageText
    ) {
      out[segmentId] = next
    }
  }
  return out
}

/**
 * Regenerated shots play their language clip. Double and lip-sync keep the
 * master picture; lip-sync replaces it only at render time.
 */
export function presentSegmentForShotMethod<
  T extends Pick<
    SceneSegment,
    'activeAssetUrl' | 'assetType' | 'status' | 'takes' | 'currentTakeId' | 'languageVersions'
  >,
>(segment: T, language: string | null | undefined, method: LanguageShotMethod): T {
  if (method !== 'regenerate') return segment
  return presentSegmentForStream(segment, language)
}

export function languageShotVideoUrl(
  segment: Pick<
    SceneSegment,
    'segmentId' | 'activeAssetUrl' | 'takes' | 'currentTakeId' | 'languageVersions'
  >,
  language: string,
  method: LanguageShotMethod,
  lipsyncedVideoBySegment?: Record<string, string>
): string | undefined {
  if (method === 'lipsync') {
    const synced = lipsyncedVideoBySegment?.[segment.segmentId]
    if (synced) return synced
  }
  if (method === 'regenerate') {
    const playback = resolveLanguageClipPlayback(segment, language)
    if (!playback.usingMaster && playback.url) return playback.url
  }
  return segment.activeAssetUrl || undefined
}

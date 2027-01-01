import type {
  LanguageShotMethod,
  MixerLanguageShotConfig,
  SceneSegment,
} from '@/components/vision/scene-production/types'
import {
  MASTER_STREAM_LANGUAGE,
  presentSegmentForStream,
  resolveLanguageClipPlayback,
} from '@/lib/scene/languageClipVersions'

export const VIDEO_PLAYBACK_RATE_MIN = 0.5
export const VIDEO_PLAYBACK_RATE_MAX = 1.5
/** Legacy floor for aggressive slow-down (kept for backward compatibility). */
export const AUTO_SLOW_VIDEO_MIN_RATE = 0.67
/** Legacy hybrid floor (kept for backward compatibility). */
export const HYBRID_SLOW_VIDEO_MIN_RATE = 0.8
/** Locked gentle slow-down floor for 15s-native hybrid dubbing (0.85x = +17.6% visual headroom). */
export const HYBRID_DUB_VIDEO_MIN_RATE = 0.85
/** Locked hard ceiling for dubbed dialogue audio playback speed (never exceed 1.15x). */
export const MAX_DUB_AUDIO_PLAYBACK_RATE = 1.15
/** Minimum allowed dubbed audio playback speed. */
export const MIN_DUB_AUDIO_PLAYBACK_RATE = 0.85
/** Max optical push-hold tail before flagging a line for semantic condensation. */
export const MAX_HYBRID_PUSH_HOLD_SEC = 2.5

export type ActiveLanguageShotMethod = 'double' | 'regenerate'

const METHODS: LanguageShotMethod[] = ['double', 'lipsync', 'regenerate']

export function clampVideoPlaybackRate(rate: number | undefined): number {
  if (rate == null || !Number.isFinite(rate) || rate <= 0) return 1
  return Math.min(VIDEO_PLAYBACK_RATE_MAX, Math.max(VIDEO_PLAYBACK_RATE_MIN, rate))
}

export function clampDubAudioPlaybackRate(rate: number | undefined): number {
  if (rate == null || !Number.isFinite(rate) || rate <= 0) return 1
  return Math.min(MAX_DUB_AUDIO_PLAYBACK_RATE, Math.max(MIN_DUB_AUDIO_PLAYBACK_RATE, rate))
}

export function isLanguageShotMethod(value: unknown): value is LanguageShotMethod {
  return METHODS.includes(value as LanguageShotMethod)
}

/** Coerce legacy saved `'lipsync'` entries into the clean 2-way `'double' | 'regenerate'` model. */
export function normalizeActiveLanguageShotMethod(
  method: LanguageShotMethod | undefined | null
): ActiveLanguageShotMethod {
  return method === 'regenerate' ? 'regenerate' : 'double'
}

/**
 * Resolve per-shot localization treatment under the clean 2-way Hybrid model:
 *   - `'regenerate'`: native target-language video + audio clip
 *   - `'double'`: retain Master picture + overlay dubbed audio / cached background stem
 *
 * Legacy saved `'lipsync'` entries gracefully fall back to `'double'` so older projects
 * never invoke Kling Lip-Sync or break during rendering.
 */
export function resolveLanguageShotMethod(args: {
  config?: MixerLanguageShotConfig | null
  klingLipsyncEnabled?: boolean
  legacyLocalizeLipsync?: boolean
  hasLanguageClip?: boolean
  allowLegacyLipsync?: boolean
}): LanguageShotMethod {
  if (isLanguageShotMethod(args.config?.method)) {
    if (args.config.method === 'lipsync' && !args.allowLegacyLipsync) {
      return args.hasLanguageClip ? 'regenerate' : 'double'
    }
    return args.config.method
  }
  if (args.hasLanguageClip) return 'regenerate'
  if (args.allowLegacyLipsync && (args.klingLipsyncEnabled || args.legacyLocalizeLipsync)) {
    return 'lipsync'
  }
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
 * inside the shot's natural 1.0x video duration, strictly hard-capped at `MAX_DUB_AUDIO_PLAYBACK_RATE` (1.15x).
 */
export function computeDubAudioSpeedForVideo(
  playableVideoSec: number,
  dubAudioSec: number,
  maxAudioRate = MAX_DUB_AUDIO_PLAYBACK_RATE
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
  const safeMax = Math.min(MAX_DUB_AUDIO_PLAYBACK_RATE, Math.max(1, maxAudioRate))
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

export type HybridDubTimingStrategy =
  | 'fits_trimmed'
  | 'expand_master_handle'
  | 'gentle_slow_video'
  | 'audio_tempo_fit'
  | 'push_hold_or_condense'

export interface HybridDubTimingPlan {
  strategy: HybridDubTimingStrategy
  effectiveTrimOutSec: number
  playableVideoSec: number
  videoPlaybackRate: number
  stretchedVideoSec: number
  audioPlaybackRate: number
  effectiveAudioSec: number
  remainingHoldSec: number
  holdStyle: 'freeze' | 'push'
  /** True when the dubbed line still exceeds the 15s handle + 0.85x video + 1.15x audio + 2.5s push-hold budget. */
  needsCondensation: boolean
  /** Maximum natural spoken duration (seconds) that fits cleanly without condensation. */
  maxNaturalBudgetSec: number
}

/**
 * Locked 15s-native hybrid dubbing timing ladder:
 *   1. `fits_trimmed`          — 1.00x video, 1.00x audio
 *   2. `expand_master_handle`  — expand `videoTrimOutSec` into unused 15s Master tail at 1.00x / 1.00x
 *   3. `gentle_slow_video`     — slow video gently down to 0.85x floor while keeping audio at 1.00x
 *   4. `audio_tempo_fit`       — apply pitch-preserving `atempo` strictly hard-capped at 1.15x
 *   5. `push_hold_or_condense` — apply up to 2.5s optical push hold, or flag for targeted condensation
 */
export function resolveHybridDubTiming(args: {
  trimmedPlayableSec: number
  rawMasterDurationSec: number
  dubAudioSec: number
  trimInSec?: number
  minVideoRate?: number
  maxAudioRate?: number
  maxPushHoldSec?: number
}): HybridDubTimingPlan {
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
  const minVideoRate = Math.min(1, Math.max(HYBRID_DUB_VIDEO_MIN_RATE, args.minVideoRate ?? HYBRID_DUB_VIDEO_MIN_RATE))
  const maxAudioRate = Math.min(MAX_DUB_AUDIO_PLAYBACK_RATE, Math.max(1, args.maxAudioRate ?? MAX_DUB_AUDIO_PLAYBACK_RATE))
  const maxPushHoldSec = Math.max(0, args.maxPushHoldSec ?? MAX_HYBRID_PUSH_HOLD_SEC)

  const maxPlayable = Math.max(trimmedPlayable, availableFromTrimIn)
  const maxStretchedSec = videoWallDurationSec(maxPlayable, minVideoRate)
  const maxNaturalBudgetSec = Math.round(maxStretchedSec * maxAudioRate * 10) / 10

  // Step 1: Fits inside the current trimmed Master window at 1.00x video & 1.00x audio
  if (dubSec <= trimmedPlayable || trimmedPlayable <= 0) {
    return {
      strategy: 'fits_trimmed',
      effectiveTrimOutSec: Math.round((trimIn + trimmedPlayable) * 1000) / 1000,
      playableVideoSec: Math.round(trimmedPlayable * 1000) / 1000,
      videoPlaybackRate: 1,
      stretchedVideoSec: Math.round(trimmedPlayable * 1000) / 1000,
      audioPlaybackRate: 1,
      effectiveAudioSec: Math.round(dubSec * 1000) / 1000,
      remainingHoldSec: 0,
      holdStyle: 'freeze',
      needsCondensation: false,
      maxNaturalBudgetSec,
    }
  }

  // Step 2: Expand into the unused 15s Master handle at 1.00x video & 1.00x audio
  if (availableFromTrimIn >= dubSec) {
    const expandedOut = Math.min(rawMaster, trimIn + dubSec)
    const playable = expandedOut - trimIn
    return {
      strategy: 'expand_master_handle',
      effectiveTrimOutSec: Math.round(expandedOut * 1000) / 1000,
      playableVideoSec: Math.round(playable * 1000) / 1000,
      videoPlaybackRate: 1,
      stretchedVideoSec: Math.round(playable * 1000) / 1000,
      audioPlaybackRate: 1,
      effectiveAudioSec: Math.round(dubSec * 1000) / 1000,
      remainingHoldSec: 0,
      holdStyle: 'freeze',
      needsCondensation: false,
      maxNaturalBudgetSec,
    }
  }

  // Step 3: Gentle video slow-down down to 0.85x floor while keeping audio at natural 1.00x
  const fullTrimOut = Math.round((trimIn + maxPlayable) * 1000) / 1000
  if (maxStretchedSec >= dubSec) {
    const slow = computeSlowVideoRateForDub(maxPlayable, dubSec, minVideoRate)
    return {
      strategy: 'gentle_slow_video',
      effectiveTrimOutSec: fullTrimOut,
      playableVideoSec: Math.round(maxPlayable * 1000) / 1000,
      videoPlaybackRate: slow.videoPlaybackRate,
      stretchedVideoSec: Math.round(slow.stretchedVideoSec * 1000) / 1000,
      audioPlaybackRate: 1,
      effectiveAudioSec: Math.round(dubSec * 1000) / 1000,
      remainingHoldSec: 0,
      holdStyle: 'freeze',
      needsCondensation: false,
      maxNaturalBudgetSec,
    }
  }

  // Step 4: Keep video at 0.85x floor and apply subtle pitch-preserving audio tempo up to 1.15x hard cap
  const audioFit = computeDubAudioSpeedForVideo(maxStretchedSec, dubSec, maxAudioRate)
  if (audioFit.remainingHoldSec <= 0.05) {
    return {
      strategy: 'audio_tempo_fit',
      effectiveTrimOutSec: fullTrimOut,
      playableVideoSec: Math.round(maxPlayable * 1000) / 1000,
      videoPlaybackRate: minVideoRate,
      stretchedVideoSec: Math.round(maxStretchedSec * 1000) / 1000,
      audioPlaybackRate: audioFit.audioPlaybackRate,
      effectiveAudioSec: Math.round(audioFit.compressedAudioSec * 1000) / 1000,
      remainingHoldSec: 0,
      holdStyle: 'freeze',
      needsCondensation: false,
      maxNaturalBudgetSec,
    }
  }

  // Step 5: Graceful optical push-hold up to 2.5s, or flag for targeted semantic condensation
  return {
    strategy: 'push_hold_or_condense',
    effectiveTrimOutSec: fullTrimOut,
    playableVideoSec: Math.round(maxPlayable * 1000) / 1000,
    videoPlaybackRate: minVideoRate,
    stretchedVideoSec: Math.round(maxStretchedSec * 1000) / 1000,
    audioPlaybackRate: audioFit.audioPlaybackRate,
    effectiveAudioSec: Math.round(audioFit.compressedAudioSec * 1000) / 1000,
    remainingHoldSec: audioFit.remainingHoldSec,
    holdStyle: 'push',
    needsCondensation: audioFit.remainingHoldSec > maxPushHoldSec,
    maxNaturalBudgetSec,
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
 * Regenerated shots play their language clip. Dubbed shots retain the Master picture.
 */
export function presentSegmentForShotMethod<
  T extends Pick<
    SceneSegment,
    'activeAssetUrl' | 'assetType' | 'status' | 'takes' | 'currentTakeId' | 'languageVersions'
  >,
>(
  segment: T,
  language: string | null | undefined,
  method: LanguageShotMethod,
  masterLanguage: string = MASTER_STREAM_LANGUAGE
): T {
  if (method !== 'regenerate') return segment
  return presentSegmentForStream(segment, language, masterLanguage)
}

export function languageShotVideoUrl(
  segment: Pick<
    SceneSegment,
    'segmentId' | 'activeAssetUrl' | 'takes' | 'currentTakeId' | 'languageVersions'
  >,
  language: string,
  method: LanguageShotMethod,
  lipsyncedVideoBySegment?: Record<string, string>,
  masterLanguage: string = MASTER_STREAM_LANGUAGE
): string | undefined {
  if (method === 'lipsync') {
    const synced = lipsyncedVideoBySegment?.[segment.segmentId]
    if (synced) return synced
  }
  if (method === 'regenerate') {
    const playback = resolveLanguageClipPlayback(segment, language, masterLanguage)
    if (!playback.usingMaster && playback.url) return playback.url
  }
  return segment.activeAssetUrl || undefined
}

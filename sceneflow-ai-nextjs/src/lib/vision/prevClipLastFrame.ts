import type { SceneSegment, SceneSegmentTake } from '@/components/vision/scene-production/types'
import { isBeatExcluded } from '@/lib/script/beatMigration'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import {
  isLanguageClipTarget,
  normalizeStreamLanguage,
} from '@/lib/scene/languageClipVersions'
import {
  resolveLiveTake,
  segmentHasPlayableVideo,
} from '@/lib/storyboard/mediaVersions'

/**
 * Resolved previous-shot video clip source for pulling the actual last frame
 * of the previous shot's rendered clip as the current shot's Start Frame.
 */
export interface PreviousShotClipEndSource {
  /** 1-based canonical shot number of the previous active shot. */
  prevBeatNumber: number
  /** Beat ID of the previous active shot. */
  prevBeatId: string
  /** Segment ID holding the end of the previous shot's rendered clip. */
  segmentId: string
  /** Live take ID (when matched in `segment.takes`) for caching extracted URLs. */
  takeId?: string
  /** Language stream key when the resolved clip came from a non-English language version. */
  languageKey?: string
  /**
   * Already-extracted last frame URL from the active rendered video take.
   * Only populated when aligned with the active video take — never falls back
   * to a pre-vis still `endFrameUrl`.
   */
  cachedLastFrameUrl?: string
  /** Active playable video URL for on-demand client-side last-frame extraction. */
  videoUrl?: string
  /** True when the previous shot has a rendered clip we can pull the final frame from. */
  hasRenderedClip: boolean
}

function nonEmptyUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

/**
 * Find the immediately preceding non-excluded beat before `currentBeatId`.
 */
export function findPreviousActiveBeat(
  beats: SceneBeat[] | undefined,
  currentBeatId: string | null | undefined
): { prevBeat: SceneBeat; prevBeatNumber: number; prevRawIndex: number } | undefined {
  if (!Array.isArray(beats) || beats.length === 0 || !currentBeatId) return undefined
  const currentIdx = beats.findIndex((beat) => beat.beatId === currentBeatId)
  if (currentIdx <= 0) return undefined

  for (let idx = currentIdx - 1; idx >= 0; idx -= 1) {
    const candidate = beats[idx]
    if (!candidate || isBeatExcluded(candidate)) continue
    const prevBeatNumber =
      (typeof candidate.sequenceIndex === 'number' ? candidate.sequenceIndex : idx) + 1
    return {
      prevBeat: candidate,
      prevBeatNumber,
      prevRawIndex: idx,
    }
  }
  return undefined
}

function findMatchingTakeRecord(
  takes: SceneSegmentTake[] | undefined,
  liveTakeId: string | undefined,
  videoUrl: string | undefined
): SceneSegmentTake | undefined {
  if (!Array.isArray(takes) || takes.length === 0) return undefined
  if (liveTakeId) {
    const byId = takes.find((take) => take.id === liveTakeId)
    if (byId) return byId
  }
  if (videoUrl) {
    for (let i = takes.length - 1; i >= 0; i -= 1) {
      const take = takes[i]
      if (nonEmptyUrl(take.videoUrl) === videoUrl || nonEmptyUrl(take.assetUrl) === videoUrl) {
        return take
      }
    }
  }
  return undefined
}

/**
 * Resolve the active rendered video URL and (if already extracted for that exact take)
 * the cached `lastFrameUrl` from a single production segment.
 *
 * Intentionally NEVER falls back to `segment.references?.endFrameUrl`, because that
 * is a pre-vis still frame rather than the rendered video clip's actual final frame.
 */
export function resolveSegmentClipEndSource(
  segment: SceneSegment | null | undefined,
  options?: { streamLanguage?: string | null }
): Omit<PreviousShotClipEndSource, 'prevBeatNumber' | 'prevBeatId'> | undefined {
  if (!segment) return undefined

  const langKey = isLanguageClipTarget(options?.streamLanguage)
    ? normalizeStreamLanguage(options?.streamLanguage)
    : ''

  if (langKey && segment.languageVersions?.[langKey]) {
    const langSet = segment.languageVersions[langKey]
    const langLiveTake = resolveLiveTake(langSet.takes, langSet.currentTakeId, undefined)
    if (langLiveTake) {
      const matchedLangTake = findMatchingTakeRecord(
        langSet.takes,
        langLiveTake.id,
        langLiveTake.url
      )
      const videoUrl =
        nonEmptyUrl(langLiveTake.url) ||
        nonEmptyUrl(matchedLangTake?.videoUrl) ||
        nonEmptyUrl(matchedLangTake?.assetUrl)
      const cachedLastFrameUrl = nonEmptyUrl(matchedLangTake?.lastFrameUrl)
      if (cachedLastFrameUrl || videoUrl) {
        return {
          segmentId: segment.segmentId,
          takeId: matchedLangTake?.id,
          languageKey: langKey,
          cachedLastFrameUrl,
          videoUrl,
          hasRenderedClip: true,
        }
      }
    }
  }

  if (!segmentHasPlayableVideo(segment)) return undefined

  const liveTake = resolveLiveTake(
    segment.takes,
    segment.currentTakeId,
    segment.assetType === 'video' ? segment.activeAssetUrl : undefined
  )
  const fallbackActiveVideoUrl =
    segment.assetType === 'video' ? nonEmptyUrl(segment.activeAssetUrl) : undefined
  const videoUrl = nonEmptyUrl(liveTake?.url) || fallbackActiveVideoUrl
  const matchedTake = findMatchingTakeRecord(
    segment.takes,
    liveTake && !liveTake.backfill ? liveTake.id : undefined,
    videoUrl
  )
  const cachedLastFrameUrl = nonEmptyUrl(matchedTake?.lastFrameUrl)

  if (!cachedLastFrameUrl && !videoUrl) return undefined

  return {
    segmentId: segment.segmentId,
    takeId: matchedTake?.id,
    cachedLastFrameUrl,
    videoUrl,
    hasRenderedClip: true,
  }
}

/**
 * Resolve the previous active shot's rendered video clip end-frame source.
 *
 * When the previous beat was split across multiple continuation segments
 * (e.g. Part 1 + Part 2), prefers the LAST playable segment for that beat so
 * continuity picks up from the true end of the previous shot.
 */
export function resolvePreviousShotClipEndSource(params: {
  beats: SceneBeat[] | undefined
  currentBeatId: string | null | undefined
  segments: SceneSegment[] | undefined
  streamLanguage?: string | null
}): PreviousShotClipEndSource | undefined {
  const { beats, currentBeatId, segments, streamLanguage } = params
  if (!Array.isArray(segments) || segments.length === 0) return undefined

  const prev = findPreviousActiveBeat(beats, currentBeatId)
  if (!prev) return undefined

  const matchingSegments = segments.filter((seg) => seg.beatId === prev.prevBeat.beatId)
  if (matchingSegments.length === 0) return undefined

  // Sort ascending by continuation partIndex (then sequenceIndex) and walk from the end
  // so multi-part beats pull from the final rendered part of the previous shot.
  const ordered = [...matchingSegments].sort((a, b) => {
    const partA = a.dialoguePortion?.partIndex ?? 0
    const partB = b.dialoguePortion?.partIndex ?? 0
    if (partA !== partB) return partA - partB
    return (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0)
  })

  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const resolved = resolveSegmentClipEndSource(ordered[i], { streamLanguage })
    if (resolved?.hasRenderedClip) {
      return {
        prevBeatNumber: prev.prevBeatNumber,
        prevBeatId: prev.prevBeat.beatId,
        ...resolved,
      }
    }
  }

  return undefined
}

/**
 * Resolve the actual last frame image URL for a previous clip source:
 * returns the cached `lastFrameUrl` immediately when available, or extracts
 * and uploads it on demand from the clip's `videoUrl`.
 */
export async function resolveOrExtractClipLastFrameUrl(
  source: PreviousShotClipEndSource,
  extractAndUpload: (videoUrl: string, segmentId: string) => Promise<string>
): Promise<{ url: string; extractedNow: boolean }> {
  const cached = nonEmptyUrl(source.cachedLastFrameUrl)
  if (cached) {
    return { url: cached, extractedNow: false }
  }

  const videoUrl = nonEmptyUrl(source.videoUrl)
  if (!videoUrl) {
    throw new Error('Previous shot does not have a rendered clip to extract a frame from')
  }

  const uploadedUrl = nonEmptyUrl(await extractAndUpload(videoUrl, source.segmentId))
  if (!uploadedUrl) {
    throw new Error('Failed to extract end frame from previous shot clip')
  }

  return { url: uploadedUrl, extractedNow: true }
}

/**
 * Cache an on-demand extracted `lastFrameUrl` back onto the matching take of
 * the previous segment so subsequent clicks reuse it instantaneously.
 */
export function cacheLastFrameUrlOnSegments(
  segments: SceneSegment[],
  target: {
    segmentId: string
    lastFrameUrl: string
    takeId?: string
    videoUrl?: string
    languageKey?: string
  }
): SceneSegment[] {
  const normalizedUrl = nonEmptyUrl(target.lastFrameUrl)
  if (!normalizedUrl) return segments

  return segments.map((segment) => {
    if (segment.segmentId !== target.segmentId) return segment

    const updateTakes = (takes: SceneSegmentTake[] | undefined): SceneSegmentTake[] | undefined => {
      if (!Array.isArray(takes) || takes.length === 0) return takes
      let matched = false
      const next = takes.map((take) => {
        const matchesId = target.takeId && take.id === target.takeId
        const matchesVideo =
          !target.takeId &&
          target.videoUrl &&
          (nonEmptyUrl(take.videoUrl) === target.videoUrl ||
            nonEmptyUrl(take.assetUrl) === target.videoUrl)
        if (matchesId || matchesVideo) {
          matched = true
          return {
            ...take,
            lastFrameUrl: normalizedUrl,
            thumbnailUrl: take.thumbnailUrl || normalizedUrl,
          }
        }
        return take
      })
      return matched ? next : takes
    }

    if (target.languageKey && segment.languageVersions?.[target.languageKey]) {
      const langSet = segment.languageVersions[target.languageKey]
      const nextLangTakes = updateTakes(langSet.takes)
      if (nextLangTakes && nextLangTakes !== langSet.takes) {
        return {
          ...segment,
          languageVersions: {
            ...segment.languageVersions,
            [target.languageKey]: {
              ...langSet,
              takes: nextLangTakes,
            },
          },
        }
      }
      return segment
    }

    const nextTakes = updateTakes(segment.takes)
    if (nextTakes && nextTakes !== segment.takes) {
      return {
        ...segment,
        takes: nextTakes,
      }
    }
    return segment
  })
}

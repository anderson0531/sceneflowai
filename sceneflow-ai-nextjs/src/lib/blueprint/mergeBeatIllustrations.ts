/**
 * Pure helper for merging newly generated storyboard illustration URLs onto
 * Blueprint story beats without EVER overwriting beat text, beat `minutes`,
 * or Blueprint runtime fields (`estimatedDurationMinutes`,
 * `total_duration_seconds`, `format_length`).
 */

export type BeatIllustrationPatch = {
  imageUrl: string
  storyboardStillUrl: string
  illustratedAt: string
}

/**
 * Applies a map of `{ [beatIndex]: BeatIllustrationPatch }` onto `targetBeats`,
 * preserving every existing field on every beat (especially `minutes`, `title`,
 * `synopsis`, `intent`, `characters`, `eraOrAge`).
 */
export function mergeBeatIllustrationsIntoBeats<T extends Record<string, any>>(
  targetBeats: T[],
  illustratedByIndex: Record<number, BeatIllustrationPatch>
): T[] {
  if (!Array.isArray(targetBeats)) return []
  return targetBeats.map((beat, idx) => {
    const patch = illustratedByIndex[idx]
    if (!patch || !patch.imageUrl) return beat
    return {
      ...beat,
      imageUrl: patch.imageUrl,
      storyboardStillUrl: patch.storyboardStillUrl || patch.imageUrl,
      illustratedAt: patch.illustratedAt,
    }
  })
}

/**
 * Extracts a `{ [beatIndex]: BeatIllustrationPatch }` map from a full `beats`
 * array returned by `/api/blueprint/beats/illustrate` (backwards-compatible
 * fallback if `illustratedByIndex` is absent).
 */
export function extractBeatIllustrationsMap(
  beats: unknown
): Record<number, BeatIllustrationPatch> {
  const out: Record<number, BeatIllustrationPatch> = {}
  if (!Array.isArray(beats)) return out
  beats.forEach((b, idx) => {
    if (!b || typeof b !== 'object') return
    const rec = b as Record<string, unknown>
    const url =
      (typeof rec.imageUrl === 'string' && rec.imageUrl.trim()) ||
      (typeof rec.storyboardStillUrl === 'string' && rec.storyboardStillUrl.trim()) ||
      ''
    if (!url) return
    out[idx] = {
      imageUrl: url,
      storyboardStillUrl:
        (typeof rec.storyboardStillUrl === 'string' && rec.storyboardStillUrl.trim()) || url,
      illustratedAt:
        typeof rec.illustratedAt === 'string' && rec.illustratedAt.trim()
          ? rec.illustratedAt
          : new Date().toISOString(),
    }
  })
  return out
}

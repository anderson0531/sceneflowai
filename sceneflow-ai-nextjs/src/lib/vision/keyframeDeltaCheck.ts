/**
 * Lightweight visual-delta detector for Start Frame (t=0s) vs End Frame (t=T).
 *
 * Detects when an image model (notably Nano Banana 3 in edit mode) returns a
 * near-pixel-identical clone of the Start Frame instead of executing the shot's
 * character blocking, emotional expression, and camera movement progression.
 */

export const KEYFRAME_CLONE_MEAN_DIFF_THRESHOLD = 8.0
export const KEYFRAME_CLONE_CHANGED_PIXEL_PCT_THRESHOLD = 5.0
const PER_PIXEL_CHANNEL_DELTA_THRESHOLD = 12
const COMPARE_WIDTH = 160
const COMPARE_HEIGHT = 90

export interface KeyframeVisualDeltaResult {
  /** Mean absolute RGB channel difference across all pixels (0..255). */
  meanAbsDiff: number
  /** Percentage of pixels whose mean RGB difference exceeds 12/255 (0..100). */
  pctPixelsChanged: number
  /** True when the End Frame is visually indistinguishable from the Start Frame. */
  isNearClone: boolean
}

/**
 * Downscale two image buffers to 160×90 RGB and measure pixel-level visual delta.
 * Runs in ~10–20ms with sharp and safely fails open (returns null) if decoding fails.
 */
export async function measureKeyframeVisualDelta(
  startBuffer: Buffer,
  endBuffer: Buffer
): Promise<KeyframeVisualDeltaResult | null> {
  if (!startBuffer?.length || !endBuffer?.length) return null
  try {
    const { default: sharp } = await import('sharp')
    const [rawA, rawB] = await Promise.all([
      sharp(startBuffer, { limitInputPixels: 64_000_000 })
        .rotate()
        .resize(COMPARE_WIDTH, COMPARE_HEIGHT, { fit: 'fill' })
        .removeAlpha()
        .raw()
        .toBuffer(),
      sharp(endBuffer, { limitInputPixels: 64_000_000 })
        .rotate()
        .resize(COMPARE_WIDTH, COMPARE_HEIGHT, { fit: 'fill' })
        .removeAlpha()
        .raw()
        .toBuffer(),
    ])

    const len = Math.min(rawA.length, rawB.length)
    const pixelCount = Math.floor(len / 3)
    if (pixelCount <= 0) return null

    let sumDiff = 0
    let changedPixels = 0
    for (let i = 0; i + 2 < len; i += 3) {
      const diff =
        (Math.abs(rawA[i] - rawB[i]) +
          Math.abs(rawA[i + 1] - rawB[i + 1]) +
          Math.abs(rawA[i + 2] - rawB[i + 2])) /
        3
      sumDiff += diff
      if (diff > PER_PIXEL_CHANNEL_DELTA_THRESHOLD) {
        changedPixels += 1
      }
    }

    const meanAbsDiff = Number((sumDiff / pixelCount).toFixed(2))
    const pctPixelsChanged = Number(((changedPixels / pixelCount) * 100).toFixed(2))
    const isNearClone =
      meanAbsDiff < KEYFRAME_CLONE_MEAN_DIFF_THRESHOLD ||
      pctPixelsChanged < KEYFRAME_CLONE_CHANGED_PIXEL_PCT_THRESHOLD

    return { meanAbsDiff, pctPixelsChanged, isNearClone }
  } catch (err) {
    console.warn(
      '[keyframeDeltaCheck] Could not compare start/end frame pixels:',
      err instanceof Error ? err.message : String(err)
    )
    return null
  }
}

/**
 * Resolve a data URL, HTTP(S) image URL, or raw base64 string into a Buffer.
 */
export async function resolveImageSourceToBuffer(
  source: string,
  timeoutMs = 8_000
): Promise<Buffer | null> {
  const trimmed = (source || '').trim()
  if (!trimmed) return null
  if (trimmed.startsWith('data:')) {
    const match = trimmed.match(/^data:[^;]+;base64,(.+)$/)
    return match ? Buffer.from(match[1], 'base64') : null
  }
  if (/^https?:\/\//i.test(trimmed)) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetch(trimmed, { signal: controller.signal })
      if (!res.ok) return null
      return Buffer.from(await res.arrayBuffer())
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  }
  try {
    return Buffer.from(trimmed, 'base64')
  } catch {
    return null
  }
}

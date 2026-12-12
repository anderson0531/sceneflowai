/**
 * 8K Master Plate Zoom & Crop Continuity Utilities
 *
 * Allows SceneFlow to generate ONE locked master establishing plate (optionally
 * upscaled to 4K or 8K via Nano Banana 3) and extract pixel-exact cropped detail
 * references (props, faces, signage, architectural corners) with 100% visual
 * continuity and zero generative drift.
 */

import sharp from 'sharp'

export interface NormalizedCropRegion {
  /** Left edge in [0, 1] */
  x: number
  /** Top edge in [0, 1] */
  y: number
  /** Width fraction in (0, 1] */
  width: number
  /** Height fraction in (0, 1] */
  height: number
}

export interface PixelCropRect {
  left: number
  top: number
  width: number
  height: number
}

const MIN_CROP_PX = 16

/**
 * Clamp and convert normalized `[0, 1]` crop coordinates into safe integer pixel bounds
 * for `sharp.extract`.
 */
export function computePixelCropRect(
  imageWidth: number,
  imageHeight: number,
  region: NormalizedCropRegion
): PixelCropRect {
  const safeImgW = Math.max(1, Math.floor(imageWidth))
  const safeImgH = Math.max(1, Math.floor(imageHeight))

  const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
  const nx = clamp01(region.x)
  const ny = clamp01(region.y)
  const nw = clamp01(region.width)
  const nh = clamp01(region.height)

  const minW = Math.min(MIN_CROP_PX, safeImgW)
  const minH = Math.min(MIN_CROP_PX, safeImgH)

  let left = Math.round(nx * safeImgW)
  let top = Math.round(ny * safeImgH)
  let width = Math.max(minW, Math.round(nw * safeImgW))
  let height = Math.max(minH, Math.round(nh * safeImgH))

  if (left >= safeImgW - minW) left = Math.max(0, safeImgW - minW)
  if (top >= safeImgH - minH) top = Math.max(0, safeImgH - minH)
  if (left + width > safeImgW) width = safeImgW - left
  if (top + height > safeImgH) height = safeImgH - top

  return {
    left,
    top,
    width: Math.max(1, width),
    height: Math.max(1, height),
  }
}

export interface CropMasterPlateResult {
  buffer: Buffer
  mimeType: 'image/png'
  masterDimensions: { width: number; height: number }
  cropDimensions: { width: number; height: number }
  pixelRect: PixelCropRect
}

/**
 * Extract a crisp, lossless PNG reference plate from a master image buffer.
 * Preserves native master resolution (e.g. cropping a 25% region from an 8K 8192×4608
 * plate yields a sharp ~2048×1152 reference with 100% pixel continuity).
 */
export async function cropMasterPlateBuffer(
  sourceBuffer: Buffer,
  region: NormalizedCropRegion
): Promise<CropMasterPlateResult> {
  const metadata = await sharp(sourceBuffer).metadata()
  const masterWidth = metadata.width ?? 0
  const masterHeight = metadata.height ?? 0
  if (masterWidth <= 0 || masterHeight <= 0) {
    throw new Error('Could not determine source image dimensions for crop')
  }

  const pixelRect = computePixelCropRect(masterWidth, masterHeight, region)
  const croppedBuffer = await sharp(sourceBuffer)
    .extract(pixelRect)
    .png({ compressionLevel: 6 })
    .toBuffer()

  return {
    buffer: croppedBuffer,
    mimeType: 'image/png',
    masterDimensions: { width: masterWidth, height: masterHeight },
    cropDimensions: { width: pixelRect.width, height: pixelRect.height },
    pixelRect,
  }
}

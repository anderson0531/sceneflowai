/**
 * Send-time architectural scale overlay for location plates.
 *
 * Stored location stills stay measure-free (library, versions, pin). Beat
 * generation composites a right-margin scale strip onto a copy so Pro sees
 * a 6ft figure / door / ceiling lock in the same 560-token slot.
 *
 * Isolated from `vertexImageClient` — this file imports `sharp`.
 */

import sharp from 'sharp'
import { fetchReferenceImageAsBase64 } from '@/lib/storage/fetchReferenceImage'
import {
  extractLocationCanonicalScale,
  isExteriorLocation,
  type LocationCanonicalScale,
} from '@/lib/imagen/locationScaleClause'

export interface OverlayableLocationReference {
  name?: string
  imageUrl?: string
  base64Image?: string
  mimeType?: string
  role?: string
  locationName?: string
  locationDescription?: string
  locationIntExt?: string
  canonicalScale?: Partial<LocationCanonicalScale>
}

export function isLocationReferencePartName(name?: string, role?: string, locationName?: string): boolean {
  if (role === 'location' || Boolean(locationName?.trim())) return true
  if (!name) return false
  const lower = name.toLowerCase()
  if (/\bwardrobe\b/.test(lower) || /\bidentity\b/.test(lower) || /\bprop\b/.test(lower)) {
    return false
  }
  return /\blocation\b/.test(lower)
}

export function isCharacterReferencePartName(
  name?: string,
  role?: string,
  locationName?: string
): boolean {
  if (isLocationReferencePartName(name, role, locationName)) return false
  if (role === 'character' || role === 'identity' || role === 'wardrobe') return true
  if (!name) return false
  return /\b(identity|wardrobe|character|person)\b/i.test(name)
}

function yForFeet(height: number, feet: number, ceilingHeightFt: number): number {
  const usableTop = Math.round(height * 0.06)
  const usableBottom = Math.round(height * 0.94)
  const span = Math.max(1, usableBottom - usableTop)
  const t = Math.min(1, Math.max(0, feet / Math.max(ceilingHeightFt, 1)))
  return Math.round(usableBottom - t * span)
}

/**
 * Build right-margin architectural height tick marks (0, 6ft, 7ft, 10ft).
 * Never draw stick figures / human silhouettes or object nouns ("door") inside
 * the overlay strip: multimodal image models read text/shapes on reference
 * plates and hallucinate physical doors or figures into doorless rooms.
 */
export function buildLocationScaleOverlaySvg(
  width: number,
  height: number,
  scale: LocationCanonicalScale,
  options?: { includeDoorLabel?: boolean }
): string {
  const stripW = Math.max(48, Math.round(width * 0.08))
  const x0 = width - stripW
  const doorSuffix = options?.includeDoorLabel ? ' door' : ''
  const ticks = [
    { ft: 0, label: '0' },
    { ft: scale.figureHeightFt, label: `${scale.figureHeightFt}ft` },
    { ft: scale.doorHeightFt, label: `${scale.doorHeightFt}ft${doorSuffix}` },
    { ft: scale.ceilingHeightFt, label: `${scale.ceilingHeightFt}ft` },
  ]
  const uniqueTicks = ticks.filter(
    (tick, index, all) => all.findIndex((other) => other.ft === tick.ft) === index
  )
  const tickLines = uniqueTicks
    .map((tick) => {
      const y = yForFeet(height, tick.ft, scale.ceilingHeightFt)
      return (
        `<line x1="${x0 + 4}" y1="${y}" x2="${width - 6}" y2="${y}" stroke="#f4f1ea" stroke-width="2"/>` +
        `<text x="${width - 8}" y="${y - 4}" fill="#f4f1ea" font-size="${Math.max(10, Math.round(stripW * 0.22))}" ` +
        `font-family="sans-serif" text-anchor="end">${escapeXml(tick.label)}</text>`
      )
    })
    .join('')

  return (
    `<svg xmlns="http://www.w3.org/www.w3.org/2000/svg" width="${width}" height="${height}">`
      .replace('http://www.w3.org/www.w3.org/2000/svg', 'http://www.w3.org/2000/svg') +
    `<rect x="${x0}" y="0" width="${stripW}" height="${height}" fill="rgb(12,14,18)" fill-opacity="0.92"/>` +
    tickLines +
    `</svg>`
  )
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export async function overlayLocationScaleOnBuffer(
  buffer: Buffer,
  scale: LocationCanonicalScale
): Promise<Buffer> {
  const image = sharp(buffer)
  const meta = await image.metadata()
  const width = meta.width || 0
  const height = meta.height || 0
  if (width < 32 || height < 32) return buffer
  const svg = Buffer.from(buildLocationScaleOverlaySvg(width, height, scale))
  return sharp(buffer)
    .composite([{ input: svg, top: 0, left: 0 }])
    .jpeg({ quality: 90 })
    .toBuffer()
}

const MAX_LOCATION_SCALE_OVERLAY_CACHE = 60
const locationScaleOverlayCache = new Map<string, string>()

async function overlayLocationScaleOnOneReference<T extends OverlayableLocationReference>(
  ref: T
): Promise<T> {
  if (!isLocationReferencePartName(ref.name, ref.role, ref.locationName)) return ref
  if (isExteriorLocation(ref.locationDescription, ref.locationName || ref.name, ref.locationIntExt)) {
    return ref
  }
  try {
    const scale = extractLocationCanonicalScale(
      ref.locationDescription,
      ref.locationName || ref.name,
      ref.canonicalScale
    )
    const cacheKey =
      !ref.base64Image && ref.imageUrl
        ? `${ref.imageUrl.trim()}::${scale.doorHeightFt}:${scale.ceilingHeightFt}`
        : ''
    if (cacheKey) {
      const cachedBase64 = locationScaleOverlayCache.get(cacheKey)
      if (cachedBase64) {
        return {
          ...ref,
          base64Image: cachedBase64,
          mimeType: 'image/jpeg',
        }
      }
    }
    let base64Data = ref.base64Image
    if (!base64Data && ref.imageUrl) {
      const downloaded = await fetchReferenceImageAsBase64(ref.imageUrl, { label: ref.name })
      base64Data = downloaded.base64
    }
    if (!base64Data) return ref
    if (base64Data.includes(',')) base64Data = base64Data.split(',')[1] || base64Data
    const overlaid = await overlayLocationScaleOnBuffer(Buffer.from(base64Data, 'base64'), scale)
    const overlaidBase64 = overlaid.toString('base64')
    if (cacheKey) {
      if (locationScaleOverlayCache.size >= MAX_LOCATION_SCALE_OVERLAY_CACHE) {
        const oldest = locationScaleOverlayCache.keys().next().value
        if (oldest) locationScaleOverlayCache.delete(oldest)
      }
      locationScaleOverlayCache.set(cacheKey, overlaidBase64)
    }
    console.log(
      `[Location scale] Overlayed margin ticks on ${ref.name || ref.locationName || 'location'} ` +
        `(door=${scale.doorHeightFt}ft ceiling=${scale.ceilingHeightFt}ft)`
    )
    return {
      ...ref,
      base64Image: overlaidBase64,
      mimeType: 'image/jpeg',
    }
  } catch (error) {
    console.warn(
      `[Location scale] Overlay failed for ${ref.name || ref.locationName || 'location'}:`,
      error
    )
    return ref
  }
}

/**
 * Legacy send-time SVG margin overlay for location plates.
 *
 * Disabled by default: flat 2D border rulers contradict 3D perspective depth in
 * wide shots, crop 8% of the right edge, and risk leaking tick artifacts into
 * generated stills. Live generations now pass 100% clean location plates paired
 * with relative architectural ratios (`proportionalScaleLock.ts`).
 *
 * Pass `options.enabled = true` (or set `ENABLE_LOCATION_SCALE_SVG_OVERLAY=true`)
 * only when explicitly requesting the legacy overlay.
 */
export async function overlayLocationScaleOnReferenceImages<T extends OverlayableLocationReference>(
  refs: T[],
  options?: { hasCharacters?: boolean; enabled?: boolean }
): Promise<T[]> {
  const enabled =
    options?.enabled ?? process.env.ENABLE_LOCATION_SCALE_SVG_OVERLAY === 'true'
  if (!enabled) {
    return refs
  }
  const hasCharacters =
    options?.hasCharacters ??
    refs.some((ref) => isCharacterReferencePartName(ref.name, ref.role, ref.locationName))
  if (!hasCharacters) {
    return refs
  }
  return Promise.all(refs.map((ref) => overlayLocationScaleOnOneReference(ref)))
}

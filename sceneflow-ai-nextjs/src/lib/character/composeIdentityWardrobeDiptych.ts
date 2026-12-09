/**
 * Runtime identity + wardrobe helpers for beat-frame generation.
 *
 * Dual refs (portrait + full-body) are the beat-frame attachment path.
 * Stored PiP cards (full-body canvas + circular face badge) leak a framed
 * inset into stills and are no longer attached. Leftover LEFT|RIGHT sheets
 * are split into two slots rather than recomposed as a badge.
 *
 * Isolated from client-safe still-prompt modules: this file imports `sharp`
 * and fetches Blob URLs, which must not enter the browser bundle.
 * `vertexImageClient` must not import this module — sharp native binaries
 * push video functions such as generate-continuous over Vercel's 250mb limit.
 */

import sharp from 'sharp'
import { fetchReferenceImageAsBase64 } from '@/lib/storage/fetchReferenceImage'
import { isIdentityReferencePartName } from '@/lib/vertexai/identityReferencePartName'

/**
 * Face-Primary PiP canvas (1:1 square so Gemini 3 Pro Image spends ~85% of its
 * 560 visual tokens directly on the character's identity face portrait, with
 * the full-body wardrobe tucked cleanly into the bottom-right corner inset).
 */
export const COMBINED_CHARACTER_REF_WIDTH = 1024
export const COMBINED_CHARACTER_REF_HEIGHT = 1024
/** @deprecated Use COMBINED_CHARACTER_REF_WIDTH. */
export const IDENTITY_WARDROBE_DIPTYCH_WIDTH = COMBINED_CHARACTER_REF_WIDTH
/** @deprecated Use COMBINED_CHARACTER_REF_HEIGHT. */
export const IDENTITY_WARDROBE_DIPTYCH_HEIGHT = COMBINED_CHARACTER_REF_HEIGHT

/** Legacy 16:9 wardrobe-primary PiP dimensions, kept for extracting face badges from old cards. */
const LEGACY_WARDROBE_PIP_WIDTH = 1920
const LEGACY_WARDROBE_PIP_HEIGHT = 1080

const LETTERBOX = { r: 20, g: 20, b: 20, alpha: 1 }

/** Legacy ~17% circular face badge geometry (1920×1080 wardrobe-primary PiP). */
const LEGACY_CANVAS_AREA = LEGACY_WARDROBE_PIP_WIDTH * LEGACY_WARDROBE_PIP_HEIGHT
export const FACE_BADGE_AREA_RATIO = 0.17
export const FACE_BADGE_DIAMETER = Math.round(
  2 * Math.sqrt((LEGACY_CANVAS_AREA * FACE_BADGE_AREA_RATIO) / Math.PI)
)
export const FACE_BADGE_RING_PX = 10
export const FACE_BADGE_PADDING_PX = 36

/** Face-Primary PiP bottom-right wardrobe inset dimensions (~13% of 1024×1024). */
export const WARDROBE_INSET_WIDTH = 300
export const WARDROBE_INSET_HEIGHT = 450
export const WARDROBE_INSET_LANDSCAPE_WIDTH = 420
export const WARDROBE_INSET_LANDSCAPE_HEIGHT = 252
export const WARDROBE_INSET_BORDER_PX = 6
export const WARDROBE_INSET_PADDING_PX = 24
export const WARDROBE_INSET_CORNER_RADIUS_PX = 16

export function wardrobeInsetRegion(
  wardrobeWidth?: number,
  wardrobeHeight?: number
): {
  left: number
  top: number
  width: number
  height: number
  outerLeft: number
  outerTop: number
  outerWidth: number
  outerHeight: number
  border: number
} {
  const isLandscape =
    typeof wardrobeWidth === 'number' &&
    typeof wardrobeHeight === 'number' &&
    wardrobeWidth > wardrobeHeight
  const width = isLandscape ? WARDROBE_INSET_LANDSCAPE_WIDTH : WARDROBE_INSET_WIDTH
  const height = isLandscape ? WARDROBE_INSET_LANDSCAPE_HEIGHT : WARDROBE_INSET_HEIGHT
  const border = WARDROBE_INSET_BORDER_PX
  const outerWidth = width + border * 2
  const outerHeight = height + border * 2
  const outerLeft = COMBINED_CHARACTER_REF_WIDTH - WARDROBE_INSET_PADDING_PX - outerWidth
  const outerTop = COMBINED_CHARACTER_REF_HEIGHT - WARDROBE_INSET_PADDING_PX - outerHeight
  return {
    left: outerLeft + border,
    top: outerTop + border,
    width,
    height,
    outerLeft,
    outerTop,
    outerWidth,
    outerHeight,
    border,
  }
}

const DUAL_WARDROBE_TEXT =
  ', wearing the outfit shown in their wardrobe reference image'

const DIPTYCH_WARDROBE_TEXT =
  ', copy outfit from the RIGHT panel of their wardrobe diptych reference only — do not describe clothing in text'

const COMBINED_WARDROBE_TEXT =
  ', wearing the outfit shown in their character reference'

export interface IdentityWardrobeDiptych {
  base64: string
  mimeType: 'image/jpeg'
  dataUrl: string
  width: number
  height: number
}

export interface DualRefForDiptychConsolidation {
  name?: string
  hasDualReferences?: boolean
  hasWardrobeDiptych?: boolean
  identityImageUrl?: string
  wardrobeImageUrl?: string
  wardrobeDiptychImageUrl?: string
  identityReferenceId?: number
  wardrobeReferenceId?: number
  diptychReferenceId?: number
  referenceId?: number
  imageUrl?: string
  description?: string
  hasCostumeReference?: boolean
  defaultWardrobe?: string
  wardrobeAccessories?: string
  wardrobeDescription?: string
  /** Stored PiP Blob URL — skip per-beat compose. */
  isStoredPip?: boolean
  characterId?: string
  wardrobeId?: string
}

export function isSixteenByNine(width: number, height: number): boolean {
  if (width < 8 || height < 8) return false
  const ratio = width / height
  return ratio > 1.6 && ratio < 1.95
}

/** Edge length of the 1:1 identity CU Pro receives, so 560 visual tokens land on the face. */
export const IDENTITY_PRO_CU_SIZE = 1024

const PIP_RING_CREAM = { r: 244, g: 241, b: 234 }

export function identityPlateNeedsFaceCrop(width: number, height: number): boolean {
  if (width < 16 || height < 16) return false
  if (width / height > 1.15) return true
  // Taller than 3:4. 9:16 identity plates were sent whole and the face lost
  // the 560-token slot to shoulders and background.
  return height / width > 1.5
}

export function pipBadgeExtractRegion(
  width: number,
  height: number
): { left: number; top: number; width: number; height: number } | null {
  if (!isSixteenByNine(width, height)) return null
  const scale = Math.min(width / LEGACY_WARDROBE_PIP_WIDTH, height / LEGACY_WARDROBE_PIP_HEIGHT)
  const diameter = Math.round(FACE_BADGE_DIAMETER * scale)
  const ring = Math.round(FACE_BADGE_RING_PX * scale)
  const padding = Math.round(FACE_BADGE_PADDING_PX * scale)
  const outer = diameter + ring * 2
  const left = width - padding - outer + ring
  const top = padding + ring
  if (left < 0 || top < 0 || left + diameter > width || top + diameter > height) return null
  if (diameter < 16) return null
  return { left, top, width: diameter, height: diameter }
}

function isNearCream(r: number, g: number, b: number): boolean {
  return (
    Math.abs(r - PIP_RING_CREAM.r) < 40 &&
    Math.abs(g - PIP_RING_CREAM.g) < 40 &&
    Math.abs(b - PIP_RING_CREAM.b) < 40
  )
}

/**
 * True when the plate is our legacy 16:9 full-body canvas with a cream-ringed face badge
 * in the top-right — leftover PiP cards that waste Pro's 560-token tile on wardrobe.
 */
export async function looksLikeComposedPipCard(buffer: Buffer): Promise<boolean> {
  const meta = await sharp(buffer).metadata()
  const width = meta.width ?? 0
  const height = meta.height ?? 0
  if (width !== LEGACY_WARDROBE_PIP_WIDTH || height !== LEGACY_WARDROBE_PIP_HEIGHT) {
    return false
  }
  const diameter = FACE_BADGE_DIAMETER
  const ring = FACE_BADGE_RING_PX
  const outer = diameter + ring * 2
  const left = LEGACY_WARDROBE_PIP_WIDTH - FACE_BADGE_PADDING_PX - outer
  const top = FACE_BADGE_PADDING_PX
  const cx = left + Math.floor(outer / 2)
  const samples: Array<[number, number]> = [
    [left + 2, top + Math.floor(outer / 2)],
    [cx, top + 2],
    [left + outer - 3, top + Math.floor(outer / 2)],
  ]
  const { data, info } = await sharp(buffer)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  let cream = 0
  for (const [x, y] of samples) {
    const i = (y * info.width + x) * info.channels
    if (isNearCream(data[i], data[i + 1], data[i + 2])) cream += 1
  }
  return cream >= 2
}

export type IdentityProCropReason = 'pip-badge' | 'wide-portrait' | 'tall-portrait'

/**
 * Spend Pro's 560 visual tokens on a face CU.
 *
 * Square and 3:4 headshots already fill the tile — pass through.
 * A 9:16 portrait does not: the face is a fraction of the tile, so it gets a
 * north-weighted 1:1. Leftover PiP badges are extracted from the cream-ringed
 * corner. Other wide plates get a centre 1:1 cover crop.
 */
export async function cropIdentityPlateForPro(buffer: Buffer): Promise<{
  buffer: Buffer
  cropped: boolean
  reason?: IdentityProCropReason
  width: number
  height: number
}> {
  const meta = await sharp(buffer).metadata()
  const width = meta.width ?? 0
  const height = meta.height ?? 0
  if (!identityPlateNeedsFaceCrop(width, height)) {
    return { buffer, cropped: false, width, height }
  }

  const pipRegion = pipBadgeExtractRegion(width, height)
  if (pipRegion && (await looksLikeComposedPipCard(buffer))) {
    const cropped = await sharp(buffer)
      .extract(pipRegion)
      .resize(IDENTITY_PRO_CU_SIZE, IDENTITY_PRO_CU_SIZE, {
        fit: 'cover',
        position: 'centre',
      })
      .jpeg({ quality: 92 })
      .toBuffer()
    return {
      buffer: cropped,
      cropped: true,
      reason: 'pip-badge',
      width: IDENTITY_PRO_CU_SIZE,
      height: IDENTITY_PRO_CU_SIZE,
    }
  }

  const tallPortrait = height / width > 1.5
  const cropped = await sharp(buffer)
    .resize(IDENTITY_PRO_CU_SIZE, IDENTITY_PRO_CU_SIZE, {
      fit: 'cover',
      position: tallPortrait ? 'north' : 'centre',
    })
    .jpeg({ quality: 92 })
    .toBuffer()
  return {
    buffer: cropped,
    cropped: true,
    reason: tallPortrait ? 'tall-portrait' : 'wide-portrait',
    width: IDENTITY_PRO_CU_SIZE,
    height: IDENTITY_PRO_CU_SIZE,
  }
}

export type CroppableIdentityReference = {
  name?: string
  imageUrl?: string
  base64Image?: string
  mimeType?: string
  /** Stamped for Vertex so the 560/ref warn only fires on uncropped identity plates. */
  proIdentityCrop?: 'cropped' | 'already-tight' | 'skipped'
}

const MAX_IDENTITY_PRO_CROP_CACHE = 80
const identityProCropCache = new Map<
  string,
  { base64Image: string; mimeType: string; proIdentityCrop: 'cropped' | 'already-tight' }
>()

/**
 * Crop IDENTITY-named plates to a face CU before Pro attach.
 * Wardrobe / prop / location slots pass through. Call from stills routes
 * that already import this module — never from vertexImageClient.
 */
async function cropOneIdentityReferenceForPro<T extends CroppableIdentityReference>(
  ref: T
): Promise<T> {
  if (!isIdentityReferencePartName(ref.name)) return ref
  const cacheKey = !ref.base64Image && ref.imageUrl ? ref.imageUrl.trim() : ''
  if (cacheKey) {
    const cached = identityProCropCache.get(cacheKey)
    if (cached) {
      return {
        ...ref,
        base64Image: cached.base64Image,
        mimeType: cached.mimeType,
        proIdentityCrop: cached.proIdentityCrop,
      }
    }
  }
  try {
    let base64Data = ref.base64Image
    let mimeType = ref.mimeType || 'image/jpeg'
    if (!base64Data && ref.imageUrl) {
      const downloaded = await fetchReferenceImageAsBase64(ref.imageUrl, { label: ref.name })
      base64Data = downloaded.base64
      mimeType = downloaded.mimeType
    }
    if (!base64Data) return ref
    if (base64Data.includes(',')) base64Data = base64Data.split(',')[1] || base64Data
    const cropped = await cropIdentityPlateForPro(Buffer.from(base64Data, 'base64'))
    if (cropped.cropped) {
      console.log(
        `[Identity CU] Cropped identity plate to 1:1 CU (reason=${cropped.reason}, name=${ref.name})`
      )
      const croppedBase64 = cropped.buffer.toString('base64')
      if (cacheKey) {
        if (identityProCropCache.size >= MAX_IDENTITY_PRO_CROP_CACHE) {
          const oldest = identityProCropCache.keys().next().value
          if (oldest) identityProCropCache.delete(oldest)
        }
        identityProCropCache.set(cacheKey, {
          base64Image: croppedBase64,
          mimeType: 'image/jpeg',
          proIdentityCrop: 'cropped',
        })
      }
      return {
        ...ref,
        base64Image: croppedBase64,
        mimeType: 'image/jpeg',
        proIdentityCrop: 'cropped',
      }
    }
    console.log(
      `[Identity CU] Identity plate already tight (${cropped.width}x${cropped.height}, reason=already-tight, name=${ref.name})`
    )
    if (cacheKey) {
      if (identityProCropCache.size >= MAX_IDENTITY_PRO_CROP_CACHE) {
        const oldest = identityProCropCache.keys().next().value
        if (oldest) identityProCropCache.delete(oldest)
      }
      identityProCropCache.set(cacheKey, {
        base64Image: base64Data,
        mimeType,
        proIdentityCrop: 'already-tight',
      })
    }
    return {
      ...(ref.base64Image ? ref : { ...ref, base64Image: base64Data, mimeType }),
      proIdentityCrop: 'already-tight',
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    console.warn(`[Identity CU] Identity CU crop skipped: ${reason}`)
    return { ...ref, proIdentityCrop: 'skipped' }
  }
}

export async function cropIdentityReferenceImagesForPro<T extends CroppableIdentityReference>(
  refs: T[]
): Promise<T[]> {
  // Downloads overlap. Sharp crops a handful of plates at once; order is preserved.
  return Promise.all(refs.map((ref) => cropOneIdentityReferenceForPro(ref)))
}

function columnMean(
  data: Buffer,
  info: { width: number; height: number; channels: number },
  x: number
): [number, number, number] {
  let r = 0
  let g = 0
  let b = 0
  const channels = info.channels
  for (let y = 0; y < info.height; y += 1) {
    const i = (y * info.width + x) * channels
    r += data[i]
    g += data[i + 1]
    b += data[i + 2]
  }
  const n = info.height
  return [r / n, g / n, b / n]
}

function rgbDist(a: [number, number, number], b: [number, number, number]): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])
}

/**
 * Conservative vertical-seam detector for character sheets only.
 * Location establishing shots must never go through this.
 */
export async function hasVerticalCenterSeam(buffer: Buffer): Promise<boolean> {
  const { data, info } = await sharp(buffer)
    .resize(64, 36, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const mid = Math.floor(info.width / 2)
  let neighborSum = 0
  let neighborCount = 0
  for (let x = 1; x < info.width; x += 1) {
    if (x === mid) continue
    neighborSum += rgbDist(
      columnMean(data, info, x - 1),
      columnMean(data, info, x)
    )
    neighborCount += 1
  }
  if (neighborCount === 0) return false
  const avg = neighborSum / neighborCount
  const center = rgbDist(columnMean(data, info, mid - 1), columnMean(data, info, mid))
  return center > avg * 3 && center > 40
}

export async function looksLikeHorizontalDiptych(buffer: Buffer): Promise<boolean> {
  const meta = await sharp(buffer).metadata()
  const width = meta.width ?? 0
  const height = meta.height ?? 0
  if (!isSixteenByNine(width, height)) return false
  return hasVerticalCenterSeam(buffer)
}

export async function splitHorizontalDiptychBuffer(
  buffer: Buffer
): Promise<{ identity: Buffer; wardrobe: Buffer }> {
  const meta = await sharp(buffer).metadata()
  const width = meta.width ?? COMBINED_CHARACTER_REF_WIDTH
  const height = meta.height ?? COMBINED_CHARACTER_REF_HEIGHT
  const mid = Math.floor(width / 2)
  const identity = await sharp(buffer)
    .extract({ left: 0, top: 0, width: mid, height })
    .toBuffer()
  const wardrobe = await sharp(buffer)
    .extract({ left: mid, top: 0, width: width - mid, height })
    .toBuffer()
  return { identity, wardrobe }
}

async function jpegDataUrl(buffer: Buffer): Promise<string> {
  const jpeg = await sharp(buffer).jpeg({ quality: 90 }).toBuffer()
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`
}

/** Split a leftover LEFT|RIGHT sheet into two JPEG data URLs. */
export async function splitLeftoverDiptychUrl(args: {
  diptychUrl: string
  label?: string
}): Promise<{ identityDataUrl: string; wardrobeDataUrl: string } | null> {
  const tag = args.label ? ` for ${args.label}` : ''
  try {
    const fetched = await fetchReferenceImageAsBase64(args.diptychUrl, {
      label: `${args.label || 'character'} leftover wardrobe sheet`,
    })
    const source = Buffer.from(fetched.base64, 'base64')
    const { identity, wardrobe } = await splitHorizontalDiptychBuffer(source)
    return {
      identityDataUrl: await jpegDataUrl(identity),
      wardrobeDataUrl: await jpegDataUrl(wardrobe),
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    console.warn(`[Scene Image] Failed to split leftover wardrobe sheet${tag}: ${reason}`)
    return null
  }
}

async function roundedWardrobeInset(
  wardrobeBuffer: Buffer,
  width: number,
  height: number
): Promise<Buffer> {
  const resized = await sharp(wardrobeBuffer)
    .resize(width, height, {
      fit: 'contain',
      background: LETTERBOX,
    })
    .ensureAlpha()
    .toBuffer()

  const radius = WARDROBE_INSET_CORNER_RADIUS_PX
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<rect x="0" y="0" width="${width}" height="${height}" rx="${radius}" ry="${radius}" fill="white"/></svg>`
  )

  return sharp(resized)
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer()
}

function wardrobeInsetFrameSvg(
  outerWidth: number,
  outerHeight: number,
  border: number
): Buffer {
  const outerR = WARDROBE_INSET_CORNER_RADIUS_PX + border
  const innerR = WARDROBE_INSET_CORNER_RADIUS_PX + 2
  const innerInset = Math.max(2, border - 2)
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${outerWidth}" height="${outerHeight}">` +
      `<rect x="0" y="0" width="${outerWidth}" height="${outerHeight}" rx="${outerR}" ry="${outerR}" fill="#f4f1ea"/>` +
      `<rect x="${innerInset}" y="${innerInset}" width="${outerWidth - innerInset * 2}" height="${outerHeight - innerInset * 2}" rx="${innerR}" ry="${innerR}" fill="#1a1a1a"/>` +
      `</svg>`
  )
}

/**
 * Face-Primary PiP: high-res north-weighted identity portrait fills the 1024×1024
 * 1:1 canvas (~85% of Gemini Pro's 560 visual tokens) while the full-body wardrobe
 * sits as a compact rounded overlay in the bottom-right corner (leaving the head,
 * eyes, hair, and jawline 100% unobstructed). `contain` on the wardrobe inset keeps
 * full-body outfits and multi-pose turnarounds uncropped from head to toe.
 */
export async function composeIdentityWardrobePipBuffers(
  identityBuffer: Buffer,
  wardrobeBuffer: Buffer
): Promise<Buffer> {
  const croppedFace = await cropIdentityPlateForPro(identityBuffer)
  const base = await sharp(croppedFace.buffer)
    .resize(COMBINED_CHARACTER_REF_WIDTH, COMBINED_CHARACTER_REF_HEIGHT, {
      fit: 'cover',
      position: 'north',
    })
    .toBuffer()

  const wardrobeMeta = await sharp(wardrobeBuffer).metadata()
  const region = wardrobeInsetRegion(wardrobeMeta.width, wardrobeMeta.height)
  const inset = await roundedWardrobeInset(wardrobeBuffer, region.width, region.height)

  return sharp(base)
    .composite([
      {
        input: wardrobeInsetFrameSvg(region.outerWidth, region.outerHeight, region.border),
        left: region.outerLeft,
        top: region.outerTop,
      },
      {
        input: inset,
        left: region.left,
        top: region.top,
      },
    ])
    .jpeg({ quality: 92 })
    .toBuffer()
}

/** @deprecated PiP replaced the two-panel stitch; kept as an alias. */
export const stitchIdentityWardrobeBuffers = composeIdentityWardrobePipBuffers

export async function composePipFromDiptychBuffer(diptychBuffer: Buffer): Promise<Buffer> {
  const { identity, wardrobe } = await splitHorizontalDiptychBuffer(diptychBuffer)
  return composeIdentityWardrobePipBuffers(identity, wardrobe)
}

function toCompositeResult(composed: Buffer): IdentityWardrobeDiptych {
  const base64 = composed.toString('base64')
  return {
    base64,
    mimeType: 'image/jpeg',
    dataUrl: `data:image/jpeg;base64,${base64}`,
    width: COMBINED_CHARACTER_REF_WIDTH,
    height: COMBINED_CHARACTER_REF_HEIGHT,
  }
}

export async function composeIdentityWardrobeDiptych(args: {
  identityUrl: string
  wardrobeUrl: string
  label?: string
}): Promise<IdentityWardrobeDiptych | null> {
  const tag = args.label ? ` for ${args.label}` : ''
  try {
    const identity = await fetchReferenceImageAsBase64(args.identityUrl, {
      label: `${args.label || 'character'} identity`,
    })
    const wardrobe = await fetchReferenceImageAsBase64(args.wardrobeUrl, {
      label: `${args.label || 'character'} wardrobe`,
    })

    const composed = await composeIdentityWardrobePipBuffers(
      Buffer.from(identity.base64, 'base64'),
      Buffer.from(wardrobe.base64, 'base64')
    )
    return toCompositeResult(composed)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    console.warn(
      `[Scene Image] Failed to compose identity+wardrobe character reference${tag}: ${reason}`
    )
    return null
  }
}

export async function composeIdentityWardrobePipFromDiptychUrl(args: {
  diptychUrl: string
  label?: string
}): Promise<IdentityWardrobeDiptych | null> {
  const tag = args.label ? ` for ${args.label}` : ''
  try {
    const fetched = await fetchReferenceImageAsBase64(args.diptychUrl, {
      label: `${args.label || 'character'} combined reference`,
    })
    const source = Buffer.from(fetched.base64, 'base64')
    // Tagged wardrobe sheets are LEFT|RIGHT by contract. Always split, then
    // reassemble as a corner badge so the still model never sees two panels.
    const composed = await composePipFromDiptychBuffer(source)
    return toCompositeResult(composed)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    console.warn(
      `[Scene Image] Failed to convert combined character sheet to PiP${tag}: ${reason}`
    )
    return null
  }
}

function applyCombinedSlot<T extends DualRefForDiptychConsolidation>(
  ref: T,
  composite: IdentityWardrobeDiptych,
  persistedUrl?: string
): T {
  const keepIdentity = Boolean(ref.identityImageUrl)
  const diptychReferenceId = keepIdentity
    ? ref.wardrobeReferenceId ?? ref.diptychReferenceId ?? ref.referenceId
    : ref.identityReferenceId ?? ref.wardrobeReferenceId ?? ref.diptychReferenceId ?? ref.referenceId

  let description = ref.description
  if (typeof description === 'string') {
    description = description
      .replace(DIPTYCH_WARDROBE_TEXT, COMBINED_WARDROBE_TEXT)
      .replace(DUAL_WARDROBE_TEXT, COMBINED_WARDROBE_TEXT)
  }

  const imageUrl = persistedUrl || composite.dataUrl

  return {
    ...ref,
    hasWardrobeDiptych: true,
    hasDualReferences: false,
    hasCostumeReference: true,
    isStoredPip: !!persistedUrl || ref.isStoredPip,
    wardrobeDiptychImageUrl: imageUrl,
    diptychReferenceId,
    identityReferenceId: keepIdentity ? ref.identityReferenceId : undefined,
    wardrobeReferenceId: undefined,
    identityImageUrl: keepIdentity ? ref.identityImageUrl : undefined,
    wardrobeImageUrl: undefined,
    imageUrl,
    description,
  }
}

export interface ConsolidatePipDeps {
  composePair?: typeof composeIdentityWardrobeDiptych
  composeDiptych?: typeof composeIdentityWardrobePipFromDiptychUrl
  /**
   * Upload the composed card and persist `combinedCharacterRefUrl` on the wardrobe.
   * Return the Blob URL so later beats skip compose. Tests may omit this.
   */
  persistCombined?: (args: {
    ref: DualRefForDiptychConsolidation
    composite: IdentityWardrobeDiptych
  }) => Promise<string | null>
}

/**
 * @deprecated Beat frames no longer compose PiP badges. Dual refs stay dual;
 * leftover two-panel sheets go through `expandLeftoverDiptychSheetsIntoDualSlots`.
 */
export async function consolidateBeatCharacterRefsIntoPipBadges<
  T extends DualRefForDiptychConsolidation,
>(
  refs: T[],
  depsOrCompose: ConsolidatePipDeps | typeof composeIdentityWardrobeDiptych = {}
): Promise<T[]> {
  const deps: ConsolidatePipDeps =
    typeof depsOrCompose === 'function' ? { composePair: depsOrCompose } : depsOrCompose
  const composePair = deps.composePair ?? composeIdentityWardrobeDiptych
  const composeDiptych = deps.composeDiptych ?? composeIdentityWardrobePipFromDiptychUrl
  const persistCombined = deps.persistCombined

  const persistSlot = async (ref: T, composite: IdentityWardrobeDiptych): Promise<T> => {
    const persistedUrl = persistCombined
      ? await persistCombined({ ref, composite })
      : null
    return applyCombinedSlot(ref, composite, persistedUrl ?? undefined)
  }

  return Promise.all(
    refs.map(async (ref) => {
      const diptychUrl = ref.wardrobeDiptychImageUrl
      if (
        ref.isStoredPip &&
        diptychUrl &&
        !diptychUrl.startsWith('data:')
      ) {
        return ref
      }

      if (
        ref.hasDualReferences &&
        !ref.hasWardrobeDiptych &&
        ref.identityImageUrl &&
        ref.wardrobeImageUrl
      ) {
        const composite = await composePair({
          identityUrl: ref.identityImageUrl,
          wardrobeUrl: ref.wardrobeImageUrl,
          label: ref.name,
        })
        if (!composite) {
          console.warn(
            `[Scene Image] Combined character compose failed for ${ref.name || 'character'}; keeping dual references`
          )
          return ref
        }
        console.log(
          `[Scene Image] ✓ Consolidated dual references for ${ref.name || 'character'} into a character reference`
        )
        return persistSlot(ref, composite)
      }

      if (ref.hasWardrobeDiptych && diptychUrl && !diptychUrl.startsWith('data:')) {
        const composite = await composeDiptych({
          diptychUrl,
          label: ref.name,
        })
        if (!composite) {
          console.warn(
            `[Scene Image] Combined-sheet conversion failed for ${ref.name || 'character'}; keeping original sheet`
          )
          return ref
        }
        console.log(
          `[Scene Image] ✓ Converted combined character sheet for ${ref.name || 'character'} into a corner-badge reference`
        )
        return persistSlot(ref, composite)
      }

      return ref
    })
  )
}

function applyDualSlotsFromLeftoverSheet<T extends DualRefForDiptychConsolidation>(
  ref: T,
  identityUrl: string,
  wardrobeUrl: string
): T {
  const identityReferenceId =
    ref.identityReferenceId ?? ref.diptychReferenceId ?? ref.referenceId
  const wardrobeReferenceId =
    ref.wardrobeReferenceId ??
    ref.diptychReferenceId ??
    (identityReferenceId != null ? identityReferenceId + 1 : undefined)

  let description = ref.description
  if (typeof description === 'string') {
    description = description.replace(DIPTYCH_WARDROBE_TEXT, DUAL_WARDROBE_TEXT)
  }

  return {
    ...ref,
    hasWardrobeDiptych: false,
    hasDualReferences: true,
    hasCostumeReference: true,
    isStoredPip: false,
    wardrobeDiptychImageUrl: undefined,
    diptychReferenceId: undefined,
    identityReferenceId,
    wardrobeReferenceId,
    identityImageUrl: identityUrl,
    wardrobeImageUrl: wardrobeUrl,
    imageUrl: identityUrl,
    description,
  }
}

function dropLeftoverSheet<T extends DualRefForDiptychConsolidation>(ref: T): T {
  const fallbackSlotId = ref.diptychReferenceId ?? ref.referenceId
  const identityReferenceId =
    ref.identityReferenceId ??
    (ref.identityImageUrl && fallbackSlotId != null ? fallbackSlotId : undefined)
  const wardrobeReferenceId =
    ref.wardrobeReferenceId ??
    (ref.wardrobeImageUrl && fallbackSlotId != null
      ? identityReferenceId != null
        ? identityReferenceId + 1
        : fallbackSlotId
      : undefined)
  const referenceId = identityReferenceId ?? wardrobeReferenceId ?? ref.referenceId
  const hasDualReferences = Boolean(ref.identityImageUrl && ref.wardrobeImageUrl)
  const hasCostumeReference = Boolean(ref.wardrobeImageUrl)

  return {
    ...ref,
    hasWardrobeDiptych: false,
    isStoredPip: false,
    wardrobeDiptychImageUrl: undefined,
    diptychReferenceId: undefined,
    ...(identityReferenceId !== undefined ? { identityReferenceId } : {}),
    ...(wardrobeReferenceId !== undefined ? { wardrobeReferenceId } : {}),
    ...(referenceId !== undefined ? { referenceId } : {}),
    ...(ref.hasDualReferences !== undefined ? { hasDualReferences } : {}),
    ...(ref.hasCostumeReference !== undefined ? { hasCostumeReference } : {}),
    imageUrl: ref.identityImageUrl ?? ref.wardrobeImageUrl ?? ref.imageUrl,
  }
}

export interface ExpandLeftoverDiptychDeps {
  splitDiptych?: typeof splitLeftoverDiptychUrl
}

/**
 * Leftover LEFT|RIGHT sheets cannot go out as one image (split-screen leak)
 * and must not be recomposed as a circular PiP badge (inset leak). Split them
 * into identity + wardrobe slots. Prefer the original portrait for identity;
 * use the RIGHT panel for wardrobe. Stored PiP URLs are dropped.
 */
export async function expandLeftoverDiptychSheetsIntoDualSlots<
  T extends DualRefForDiptychConsolidation,
>(
  refs: T[],
  deps: ExpandLeftoverDiptychDeps = {}
): Promise<T[]> {
  const splitDiptych = deps.splitDiptych ?? splitLeftoverDiptychUrl

  const expanded = await Promise.all(
    refs.map(async (ref) => {
      if (ref.hasDualReferences && ref.identityImageUrl && ref.wardrobeImageUrl) {
        if (!ref.hasWardrobeDiptych && !ref.isStoredPip) return ref
        return dropLeftoverSheet(ref)
      }

      if (ref.isStoredPip) {
        console.warn(
          `[Scene Image] Ignoring stored PiP character card for ${ref.name || 'character'}; using discrete identity/wardrobe slots`
        )
        return dropLeftoverSheet(ref)
      }

      const diptychUrl = ref.wardrobeDiptychImageUrl
      if (!ref.hasWardrobeDiptych || !diptychUrl) return ref

      const split = await splitDiptych({
        diptychUrl,
        label: ref.name,
      })
      if (!split) {
        console.warn(
          `[Scene Image] Leftover sheet split failed for ${ref.name || 'character'}; keeping identity only`
        )
        return dropLeftoverSheet(ref)
      }

      const identityUrl = ref.identityImageUrl || split.identityDataUrl
      console.log(
        `[Scene Image] ✓ Split leftover wardrobe sheet for ${ref.name || 'character'} into identity + wardrobe slots`
      )
      return applyDualSlotsFromLeftoverSheet(ref, identityUrl, split.wardrobeDataUrl)
    })
  )

  // Ensure expanded 2-slot entries never collide with subsequent characters' referenceIds
  let maxAssignedId = 0
  return expanded.map((ref) => {
    const ids = [ref.identityReferenceId, ref.wardrobeReferenceId, ref.diptychReferenceId].filter(
      (id): id is number => typeof id === 'number'
    )
    if (ids.length === 0) return ref
    const minId = Math.min(...ids)
    if (minId > maxAssignedId) {
      maxAssignedId = Math.max(...ids)
      return ref
    }
    const shift = maxAssignedId - minId + 1
    const nextIdentityId =
      typeof ref.identityReferenceId === 'number' ? ref.identityReferenceId + shift : undefined
    const nextWardrobeId =
      typeof ref.wardrobeReferenceId === 'number' ? ref.wardrobeReferenceId + shift : undefined
    const nextDiptychId =
      typeof ref.diptychReferenceId === 'number' ? ref.diptychReferenceId + shift : undefined
    const nextReferenceId =
      typeof ref.referenceId === 'number'
        ? nextIdentityId ?? nextWardrobeId ?? nextDiptychId ?? ref.referenceId + shift
        : ref.referenceId
    maxAssignedId = Math.max(
      maxAssignedId,
      ...[nextIdentityId, nextWardrobeId, nextDiptychId].filter(
        (id): id is number => typeof id === 'number'
      )
    )
    return {
      ...ref,
      ...(nextIdentityId !== undefined ? { identityReferenceId: nextIdentityId } : {}),
      ...(nextWardrobeId !== undefined ? { wardrobeReferenceId: nextWardrobeId } : {}),
      ...(nextDiptychId !== undefined ? { diptychReferenceId: nextDiptychId } : {}),
      ...(nextReferenceId !== undefined ? { referenceId: nextReferenceId } : {}),
    }
  })
}

/** @deprecated Use consolidateBeatCharacterRefsIntoPipBadges. */
export const consolidateBeatDualRefsIntoDiptychs = consolidateBeatCharacterRefsIntoPipBadges

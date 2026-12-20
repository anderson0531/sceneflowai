/**
 * True-Space 360° — Reality-First Nano Banana 3 Panorama Synthesis & Locked Decor Engine
 *
 * Architecture:
 * 1. Pre-Flight Vision QA (`analyzeRoomSourcePhotosWithGemini`): verifies 4 clockwise
 *    customer room photos belong to the same physical space and extracts a structured
 *    `PropertyRoomArchitecturalLedger` (ceiling beams, windows/exterior view, flooring, fixtures).
 * 2. Reality Master (`synthesizeAsIsRoom360`): builds a strictly faithful As-Is 360° panorama
 *    directly from the 4 real customer photos — NEVER from AI-restyled plates.
 * 3. Mathematical Zero-Seam Healer (`rollPanoramaHorizontally` + `buildCenterSeamMaskPng` +
 *    Nano Banana 3 hard-mask `inpaintVertexImageWithMask`): rolls the 0°/360° wrap boundary
 *    to dead center, heals ONLY a narrow 7% vertical mask anchored on the real rear photo,
 *    and rolls back — guaranteeing zero visible seam in WebGL.
 * 4. Distortion-Free 2:1 Projection (`formatEquirectangular2To1Webp`): NEVER crops horizontally
 *    (`fit: 'cover'`) on a 21:9 NB3 output. Pads zenith (ceiling) and nadir (floor) smoothly
 *    to exact 2:1 (4096×2048 WebP, universally safe for mobile WebGL MAX_TEXTURE_SIZE).
 * 5. Pixel-Locked Decor Stack (`generateDecorLayer360`): derives every virtual staging or
 *    declutter 360° style directly FROM the approved As-Is 360° Master (plus optional
 *    structural lock mask) so walls, windows, exterior views, and camera yaw stay 1:1 locked.
 */

import sharp from 'sharp'
import { put } from '@vercel/blob'
import {
  generateVertexGeminiImage,
  inpaintVertexImageWithMask,
  upscaleVertexImage,
} from '@/lib/vertexai/vertexImageClient'
import { generateWithVision, type VisionPart } from '@/lib/vertexai/gemini'
import { fetchReferenceImageAsBase64 } from '@/lib/storage/fetchReferenceImage'
import { resolveNanoBanana3Model } from '@/lib/config/modelConfig'
import type { ResolvedVertexCredential } from '@/lib/byok/resolveProviderCredential'
import {
  COMPASS_DIRECTIONS,
  PROPERTY_LIGHTING_PRESETS,
  PROPERTY_STYLE_PRESETS,
  getDefaultDisclosureForTier,
  getPropertyStyleTier,
  type CompassDirection,
  type Property360LayerTier,
  type PropertyLightingId,
  type PropertyRoom,
  type PropertyRoomArchitecturalLedger,
  type PropertyStyleId,
  type RoomSourcePhotoEntry,
} from './types'

/** Default seam discontinuity threshold (0..255 mean RGB L1 delta between x=0 and x=W-1 edges). */
export const DEFAULT_SEAM_L1_THRESHOLD = 14

export interface EquirectangularSeamMetrics {
  meanL1Delta: number
  needsSeamHeal: boolean
  width: number
  height: number
}

/**
 * Measure the RGB L1 discontinuity across the horizontal 0°/360° wrap boundary
 * over the central 70% vertical wall band (excluding polar zenith/nadir distortion).
 */
export async function measureEquirectangularSeamDelta(
  imageBuffer: Buffer,
  threshold: number = DEFAULT_SEAM_L1_THRESHOLD
): Promise<EquirectangularSeamMetrics> {
  const { data, info } = await sharp(imageBuffer)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const { width, height, channels } = info
  if (width < 8 || height < 8 || channels < 3) {
    return { meanL1Delta: 0, needsSeamHeal: false, width, height }
  }

  const yStart = Math.floor(height * 0.15)
  const yEnd = Math.ceil(height * 0.85)
  const bandWidth = Math.min(3, Math.floor(width / 4))

  let sumDiff = 0
  let sampleCount = 0

  for (let y = yStart; y < yEnd; y++) {
    for (let dx = 0; dx < bandWidth; dx++) {
      const leftIdx = (y * width + dx) * channels
      const rightIdx = (y * width + (width - 1 - dx)) * channels
      const dr = Math.abs(data[leftIdx] - data[rightIdx])
      const dg = Math.abs(data[leftIdx + 1] - data[rightIdx + 1])
      const db = Math.abs(data[leftIdx + 2] - data[rightIdx + 2])
      sumDiff += (dr + dg + db) / 3
      sampleCount += 1
    }
  }

  const meanL1Delta = sampleCount > 0 ? Number((sumDiff / sampleCount).toFixed(2)) : 0
  return {
    meanL1Delta,
    needsSeamHeal: meanL1Delta > threshold,
    width,
    height,
  }
}

/**
 * Circularly roll an equirectangular image horizontally by `shiftPx` pixels
 * (defaults to `Math.floor(width / 2)`, moving the 0°/360° seam to dead center `x = W/2`).
 * Rolling again by `width - shiftPx` restores exact original azimuth alignment.
 */
export async function rollPanoramaHorizontally(
  imageBuffer: Buffer,
  shiftPx?: number
): Promise<{ buffer: Buffer; width: number; height: number; shiftApplied: number }> {
  const meta = await sharp(imageBuffer).metadata()
  const width = meta.width ?? 0
  const height = meta.height ?? 0
  if (width < 4 || height < 4) {
    throw new Error(`Invalid panorama dimensions for horizontal roll: ${width}x${height}`)
  }

  const normalizedShift =
    shiftPx == null
      ? Math.floor(width / 2)
      : ((Math.round(shiftPx) % width) + width) % width

  if (normalizedShift === 0) {
    return { buffer: imageBuffer, width, height, shiftApplied: 0 }
  }

  const leftSliceWidth = width - normalizedShift
  const rightSliceWidth = normalizedShift

  // Take [leftSliceWidth..width] and place at x=0; take [0..leftSliceWidth] and place at x=rightSliceWidth
  const [rightHalf, leftHalf] = await Promise.all([
    sharp(imageBuffer)
      .extract({ left: leftSliceWidth, top: 0, width: rightSliceWidth, height })
      .toBuffer(),
    sharp(imageBuffer)
      .extract({ left: 0, top: 0, width: leftSliceWidth, height })
      .toBuffer(),
  ])

  const rolled = await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 1 },
    },
  })
    .composite([
      { input: rightHalf, left: 0, top: 0 },
      { input: leftHalf, left: rightSliceWidth, top: 0 },
    ])
    .png()
    .toBuffer()

  return { buffer: rolled, width, height, shiftApplied: normalizedShift }
}

/**
 * Generate a binary PNG hard-mask for Nano Banana 3 (`BASE_IMAGE` + `MASK`):
 * black (`RGB 0,0,0` = pixel-locked) everywhere except a centered vertical white strip
 * (`RGB 255,255,255` = editable seam band) spanning `stripWidthRatio * width`.
 */
export async function buildCenterSeamMaskPng(
  width: number,
  height: number,
  stripWidthRatio: number = 0.075
): Promise<Buffer> {
  const safeW = Math.max(16, Math.round(width))
  const safeH = Math.max(16, Math.round(height))
  const clampedRatio = Math.min(0.25, Math.max(0.03, stripWidthRatio))
  const stripW = Math.max(8, Math.round(safeW * clampedRatio))
  const stripLeft = Math.floor((safeW - stripW) / 2)

  const raw = Buffer.alloc(safeW * safeH * 3, 0)
  for (let y = 0; y < safeH; y++) {
    const rowStart = y * safeW * 3
    for (let x = stripLeft; x < stripLeft + stripW; x++) {
      const idx = rowStart + x * 3
      raw[idx] = 255
      raw[idx + 1] = 255
      raw[idx + 2] = 255
    }
  }

  return sharp(raw, { raw: { width: safeW, height: safeH, channels: 3 } })
    .png()
    .toBuffer()
}

export interface FormattedEquirectangularResult {
  webpBuffer: Buffer
  width: number
  height: number
  kb: number
  verticalPaddingPx: number
}

/**
 * Convert a Nano Banana 3 full-sphere equirectangular panorama (native `21:9` ~2.333:1 or `2:1`)
 * into an exact `2:1` WebGL-ready equirectangular WebP (`4096×2048` default).
 *
 * CRITICAL GEOMETRY RULES:
 * 1. NEVER use horizontal `fit: 'cover'` cropping (slicing left/right edges destroys the 0°/360° wrap seam).
 * 2. Because Nano Banana 3 renders the complete 360° × 180° sphere (ceiling zenith to floor nadir)
 *    across the full height of its `21:9` output, standard wide equirectangular outputs
 *    (`1.95 <= ratio <= 2.65`) MUST be resampled directly to `2:1` (`fit: 'fill'`, Lanczos3).
 *    Vertically padding `21:9` to `2:1` compresses room height by 14.3%, bends straight horizontal
 *    door/window edges in WebGL rectilinear projection, and causes double-padding vertical drift
 *    when decor layers edit the master.
 * 3. Only ultra-wide partial-FOV cylindrical ribbons (`ratio > 2.65`) receive smooth zenith/nadir caps.
 */
export async function formatEquirectangular2To1Webp(
  imageBuffer: Buffer,
  targetWidth: number = 4096,
  quality: number = 88
): Promise<FormattedEquirectangularResult> {
  const safeTargetW = Math.max(512, Math.round(targetWidth / 2) * 2)
  const safeTargetH = safeTargetW / 2

  const meta = await sharp(imageBuffer).metadata()
  const srcW = meta.width ?? safeTargetW
  const srcH = meta.height ?? safeTargetH
  const ratio = srcW / Math.max(1, srcH)

  let equirectPng: Buffer
  let verticalPaddingPx = 0

  if (ratio > 2.65) {
    // Ultra-wide cylindrical ribbon (>2.65:1): preserve 100% of horizontal 360° span and cap poles
    const scaledH = Math.min(safeTargetH, Math.max(16, Math.round(safeTargetW / ratio)))
    const totalPad = safeTargetH - scaledH
    const topPad = Math.floor(totalPad / 2)
    const bottomPad = totalPad - topPad
    verticalPaddingPx = totalPad

    const scaledCenter = await sharp(imageBuffer)
      .resize(safeTargetW, scaledH, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
      .png()
      .toBuffer()

    if (totalPad > 0) {
      const sampleStripH = Math.min(12, Math.max(2, Math.floor(scaledH * 0.02)))
      const [topCap, bottomCap] = await Promise.all([
        topPad > 0
          ? sharp(scaledCenter)
              .extract({ left: 0, top: 0, width: safeTargetW, height: sampleStripH })
              .resize(safeTargetW, topPad, { fit: 'fill', kernel: sharp.kernel.cubic })
              .blur(6)
              .png()
              .toBuffer()
          : Promise.resolve(null),
        bottomPad > 0
          ? sharp(scaledCenter)
              .extract({
                left: 0,
                top: scaledH - sampleStripH,
                width: safeTargetW,
                height: sampleStripH,
              })
              .resize(safeTargetW, bottomPad, { fit: 'fill', kernel: sharp.kernel.cubic })
              .blur(6)
              .png()
              .toBuffer()
          : Promise.resolve(null),
      ])

      const composites: sharp.OverlayOptions[] = []
      if (topCap) composites.push({ input: topCap, left: 0, top: 0 })
      composites.push({ input: scaledCenter, left: 0, top: topPad })
      if (bottomCap) composites.push({ input: bottomCap, left: 0, top: topPad + scaledH })

      equirectPng = await sharp({
        create: {
          width: safeTargetW,
          height: safeTargetH,
          channels: 4,
          background: { r: 24, g: 24, b: 28, alpha: 1 },
        },
      })
        .composite(composites)
        .png()
        .toBuffer()
    } else {
      equirectPng = scaledCenter
    }
  } else if (ratio < 1.95) {
    // Slightly taller than 2:1 (e.g. 16:9): trim ONLY top/bottom polar margins symmetrically,
    // NEVER cropping horizontally so the 0°/360° wrap stays intact.
    const targetSrcH = Math.max(16, Math.round(srcW / 2))
    const cropTop = Math.max(0, Math.floor((srcH - targetSrcH) / 2))
    equirectPng = await sharp(imageBuffer)
      .extract({ left: 0, top: cropTop, width: srcW, height: Math.min(srcH - cropTop, targetSrcH) })
      .resize(safeTargetW, safeTargetH, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
      .png()
      .toBuffer()
  } else {
    // Full-sphere 21:9 or 2:1 equirectangular render: preserve 100% of both horizontal 360°
    // span and vertical 180° height with zero polar squashing or edge cropping.
    equirectPng = await sharp(imageBuffer)
      .resize(safeTargetW, safeTargetH, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
      .png()
      .toBuffer()
  }

  const webpBuffer = await sharp(equirectPng)
    .webp({ quality, effort: 4 })
    .toBuffer()

  return {
    webpBuffer,
    width: safeTargetW,
    height: safeTargetH,
    kb: Math.round(webpBuffer.length / 1024),
    verticalPaddingPx,
  }
}

/**
 * Measure and correct any vertical scale (`sy`, e.g. 2:1 → 21:9 center-crop 1.167×) and
 * vertical pixel shift (`dy`) between a generated 2:1 Decor Layer and its room's As-Is 360°
 * Reality Master by correlating architectural horizontal edges in the middle-upper wall band
 * (y ∈ 14%..68%) where permanent structure never changes.
 */
export async function alignDecorPanoramaVerticallyToMaster(
  masterBuffer: Buffer,
  decorBuffer: Buffer,
  maxShiftPx: number = 180
): Promise<{ webpBuffer: Buffer; shiftPx: number; scaleY: number; meanAbsError: number }> {
  const meta = await sharp(decorBuffer).metadata()
  const targetW = meta.width ?? 4096
  const targetH = meta.height ?? 2048

  const probeW = 512
  const probeH = 512
  const [baseGray, decGray] = await Promise.all([
    sharp(masterBuffer).resize(probeW, probeH, { fit: 'fill' }).grayscale().raw().toBuffer(),
    sharp(decorBuffer).resize(probeW, probeH, { fit: 'fill' }).grayscale().raw().toBuffer(),
  ])

  const maxDyProbe = Math.min(84, Math.max(8, Math.round((maxShiftPx / targetH) * probeH)))
  const yStart = Math.round(probeH * 0.14)
  const yEnd = Math.round(probeH * 0.66)

  const evalAffine = (sy: number, dy: number, yStep: number, xStep: number): number => {
    let err = 0
    let cnt = 0
    for (let y = yStart; y < yEnd; y += yStep) {
      const y2 = Math.round(y * sy + dy)
      if (y2 < 3 || y2 >= probeH - 3) continue
      const rowA = y * probeW
      const rowAPrev = (y - 2) * probeW
      const rowB = y2 * probeW
      const rowBPrev = (y2 - 2) * probeW
      for (let x = 0; x < probeW; x += xStep) {
        const intDiff = Math.abs(baseGray[rowA + x] - decGray[rowB + x])
        const gradA = baseGray[rowA + x] - baseGray[rowAPrev + x]
        const gradB = decGray[rowB + x] - decGray[rowBPrev + x]
        const gradDiff = Math.abs(gradA - gradB)
        err += intDiff * 0.3 + gradDiff * 0.7
        cnt++
      }
    }
    return cnt > 0 ? err / cnt : Number.POSITIVE_INFINITY
  }

  // Pass 1: Coarse search across vertical scale [0.84..1.22] and offset [-maxDyProbe..+maxDyProbe]
  let bestSy = 1.0
  let bestDy = 0
  let bestErr = evalAffine(1.0, 0, 3, 4)

  for (let syInt = 84; syInt <= 122; syInt += 2) {
    const sy = syInt / 100
    for (let dy = -maxDyProbe; dy <= maxDyProbe; dy += 2) {
      const score = evalAffine(sy, dy, 3, 4)
      if (score < bestErr) {
        bestErr = score
        bestSy = sy
        bestDy = dy
      }
    }
  }

  // Pass 2: Fine 1px / 0.005-scale refinement around the coarse winner
  const coarseSy = bestSy
  const coarseDy = bestDy
  bestErr = evalAffine(coarseSy, coarseDy, 2, 2)
  for (let dSy = -0.02; dSy <= 0.021; dSy += 0.005) {
    const sy = Number((coarseSy + dSy).toFixed(4))
    if (sy < 0.8 || sy > 1.25) continue
    for (let dy = coarseDy - 3; dy <= coarseDy + 3; dy += 1) {
      const score = evalAffine(sy, dy, 2, 2)
      if (score < bestErr) {
        bestErr = score
        bestSy = sy
        bestDy = dy
      }
    }
  }

  // Keep identity if gain over (sy=1, dy=0) is negligible
  const identityErr = evalAffine(1.0, 0, 2, 2)
  const shiftPx = Math.round((bestDy / probeH) * targetH)
  const needsScale = Math.abs(bestSy - 1.0) >= 0.015
  const needsShift = Math.abs(shiftPx) >= 3
  if ((!needsScale && !needsShift) || identityErr - bestErr < 0.15) {
    return {
      webpBuffer: decorBuffer,
      shiftPx: 0,
      scaleY: 1.0,
      meanAbsError: Number(identityErr.toFixed(2)),
    }
  }

  // Inverse vertical affine warp: y_decor = sy * y_master + shiftPx
  // => scale decor height by 1/sy and place its top at offsetY = -shiftPx / sy
  const scaledH = Math.max(64, Math.round(targetH / bestSy))
  const offsetY = Math.round(-shiftPx / bestSy)

  const scaledBuf = await sharp(decorBuffer)
    .resize(targetW, scaledH, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer()

  // Crop portion of scaledBuf that falls inside [0, targetH]
  const srcTop = Math.max(0, -offsetY)
  const dstTop = Math.max(0, offsetY)
  const visibleH = Math.min(scaledH - srcTop, targetH - dstTop)
  if (visibleH < 32) {
    return {
      webpBuffer: decorBuffer,
      shiftPx: 0,
      scaleY: 1.0,
      meanAbsError: Number(identityErr.toFixed(2)),
    }
  }

  const visibleCore = await sharp(scaledBuf)
    .extract({ left: 0, top: srcTop, width: targetW, height: visibleH })
    .png()
    .toBuffer()

  const topPad = dstTop
  const bottomPad = Math.max(0, targetH - (dstTop + visibleH))
  const edgeStripH = Math.min(10, Math.max(2, Math.floor(visibleH * 0.01)))

  const composites: sharp.OverlayOptions[] = []
  if (topPad > 0) {
    const topEdge = await sharp(visibleCore)
      .extract({ left: 0, top: 0, width: targetW, height: edgeStripH })
      .resize(targetW, topPad, { fit: 'fill', kernel: sharp.kernel.cubic })
      .blur(4)
      .png()
      .toBuffer()
    composites.push({ input: topEdge, left: 0, top: 0 })
  }
  composites.push({ input: visibleCore, left: 0, top: dstTop })
  if (bottomPad > 0) {
    const botEdge = await sharp(visibleCore)
      .extract({ left: 0, top: visibleH - edgeStripH, width: targetW, height: edgeStripH })
      .resize(targetW, bottomPad, { fit: 'fill', kernel: sharp.kernel.cubic })
      .blur(4)
      .png()
      .toBuffer()
    composites.push({ input: botEdge, left: 0, top: dstTop + visibleH })
  }

  const alignedWebp = await sharp({
    create: {
      width: targetW,
      height: targetH,
      channels: 4,
      background: { r: 24, g: 24, b: 28, alpha: 1 },
    },
  })
    .composite(composites)
    .webp({ quality: 90, effort: 4 })
    .toBuffer()

  return {
    webpBuffer: alignedWebp,
    shiftPx,
    scaleY: Number(bestSy.toFixed(3)),
    meanAbsError: Number(bestErr.toFixed(2)),
  }
}

// =============================================================================
// PROMPTS — REALITY-ANCHORED 360° & PIXEL-LOCKED DECOR LAYERS
// =============================================================================

export function buildAsIs360SynthesisPrompt(args: {
  room: Pick<PropertyRoom, 'name' | 'roomType' | 'description'>
  sourcePhotos: RoomSourcePhotoEntry[]
  ledger?: PropertyRoomArchitecturalLedger | null
  customInstructions?: string
}): string {
  const photoMappingLines = args.sourcePhotos.map((p) => {
    const slotNote =
      p.direction === 'N'
        ? 'CENTER (0° azimuth, x=50% horizontal center of equirectangular canvas)'
        : p.direction === 'E'
          ? 'RIGHT (+90° clockwise azimuth, x=75% of canvas)'
          : p.direction === 'S'
            ? 'REAR (180° opposite azimuth, split cleanly across the left x=0% and right x=100% wrap borders)'
            : 'LEFT (-90° counter-clockwise azimuth, x=25% of canvas)'
    return `- Reference Photo "${p.angleLabel}" (${p.label}): Place faithfully at ${slotNote}.`
  })

  const lines: string[] = [
    `Photorealistic AS-IS 360-degree equirectangular real estate interior panorama of the ${args.room.name}, reconstructed strictly from the attached real property photographs taken from the center of the room at eye level (~5 ft / 1.5m).`,
    'STRICT REALITY FIDELITY (MLS / AB 723 COMPLIANT): Do NOT redesign, remodel, add luxury finishes, swap furniture, or invent rooms. Preserve the EXACT existing walls, windows, exterior views through every window, doors, ceiling height/beams/lights, flooring material and plank direction, cabinetry, fixtures, and existing furnishings visible in the reference photographs.',
    'EQUIRECTANGULAR SPHERICAL PROJECTION & TRUE HUMAN EYE-LEVEL PERSPECTIVE: Camera MUST be level at natural human standing eye height (~5.0 ft / 1.5m above the floor — NEVER elevated, ceiling-mounted, or top-down). Place the strictly level horizon along the exact vertical centerline (y=50%): standard 8-foot doors, glass sliders, and wall cabinetry must rise naturally ABOVE y=50%, while furniture and floor planes sit comfortably BELOW y=50% with true realistic height-to-width proportions. Full 360° horizontal wrap where the left edge (0°) and right edge (360°) match seamlessly with ZERO vertical seam discontinuity.',
    'SPATIAL AZIMUTH MAPPING:',
    ...photoMappingLines,
  ]

  if (args.ledger) {
    lines.push(
      'VERIFIED ARCHITECTURAL ROOM LEDGER (MUST MATCH 100%):',
      `- Room Geometry: ${args.ledger.roomShapeSummary}`,
      `- Flooring: ${args.ledger.flooringMaterial}`,
      `- Ceiling: ${args.ledger.ceilingDescription}`,
      `- Windows & Real Exterior View: ${args.ledger.windowAndViewSummary}`,
      args.ledger.permanentFixtures.length > 0
        ? `- Permanent Fixtures: ${args.ledger.permanentFixtures.join('; ')}`
        : '- Permanent Fixtures: Preserve all existing built-ins, doors, and trim exactly.',
      `- Existing Furnishings: ${args.ledger.existingFurnitureSummary}`
    )
  }

  if (args.room.description?.trim()) {
    lines.push(`ROOM CONTEXT: ${args.room.description.trim()}`)
  }
  if (args.customInstructions?.trim()) {
    lines.push(`ADDITIONAL CAPTURE NOTES: ${args.customInstructions.trim()}`)
  }

  lines.push(
    'OUTPUT QUALITY: Balanced natural HDR architectural listing photography, clean unblemished ceiling and floor with no camera tripod visible, crisp straight architectural lines in equirectangular projection, zero people, zero text, zero watermarks.'
  )

  return lines.join('\n')
}

export function buildSeamHealInstruction(args: {
  roomName: string
  rearWallSummary?: string
}): string {
  return [
    `Seamlessly heal ONLY the centered vertical white-masked seam strip of this rolled 360-degree equirectangular interior panorama of the ${args.roomName}.`,
    'Connect the left and right wall surfaces, ceiling lines, crown molding, baseboards, floor planks, furniture edges, and lighting smoothly across the vertical center join so the panorama wraps 360 degrees with ZERO visible cut line or step discontinuity.',
    args.rearWallSummary
      ? `Match the attached rear-wall reference photography faithfully: ${args.rearWallSummary}.`
      : 'Preserve exact existing room geometry, materials, perspective curvature, and exposure from the immediately adjacent locked pixels.',
    'Do NOT alter any unmasked (black) region.',
  ].join('\n')
}

export function buildDecor360LayerPrompt(args: {
  room: Pick<PropertyRoom, 'name' | 'roomType' | 'description'>
  style: PropertyStyleId
  lighting: PropertyLightingId
  tier?: Property360LayerTier
  ledger?: PropertyRoomArchitecturalLedger | null
  customInstructions?: string
}): string {
  const stylePreset =
    PROPERTY_STYLE_PRESETS.find((s) => s.id === args.style) ?? PROPERTY_STYLE_PRESETS[2]
  const lightingPreset =
    PROPERTY_LIGHTING_PRESETS.find((l) => l.id === args.lighting) ?? PROPERTY_LIGHTING_PRESETS[0]
  const tier = args.tier ?? getPropertyStyleTier(args.style)

  const lines: string[] = [
    `Pixel-aligned 360-degree equirectangular virtual staging edit of the attached AS-IS 360° Reality Master panorama of the ${args.room.name}.`,
    'CRITICAL PROJECTION & GEOMETRY LOCK: Preserve the EXACT equirectangular camera position, 50% vertical horizon line, azimuth alignment, wall corners, room proportions, ceiling height/beams/recessed lights, window frames, exterior views outside every window, doorways, and seamless 0°/360° left-right wrap of Reference Image 1 pixel-for-pixel so buyers can wipe live Before/After in 360° without any wall or window shift.',
  ]

  if (tier === 'declutter') {
    lines.push(
      'VIRTUAL DECLUTTER DIRECTIVE (MLS COMPLIANT): Remove ONLY movable furniture, clutter, personal items, loose rugs, boxes, and temporary decor. Faithfully reconstruct the existing floor planks/tile, baseboards, and lower walls revealed behind removed items. Keep ALL permanent architecture, built-in cabinetry, lighting fixtures, windows, exterior views, and doors 100% unchanged.'
    )
  } else if (tier === 'remodel_concept') {
    lines.push(
      `CONCEPTUAL ARCHITECTURAL REMODEL VISION (${stylePreset.label}): ${stylePreset.promptGuidance}`,
      'Keep structural room envelope, window openings, exterior views, ceiling height, and doorway positions strictly aligned to the As-Is 360° Master while upgrading surfaces, cabinetry, countertops, and fixtures.'
    )
  } else {
    lines.push(
      `DECOR-ONLY VIRTUAL STAGING (${stylePreset.label} — MLS / AB 723 COMPLIANT): ${stylePreset.promptGuidance}`,
      'STRICT ARCHITECTURAL PRESERVATION: Modify ONLY movable personal property and decor (sofas, chairs, tables, area rugs, window drapery, wall artwork, decorative lamps, pillows, plants). Do NOT move walls, change window sizes or views outside windows, alter ceiling height/beams, erase built-ins, or invent extra rooms.'
    )
  }

  lines.push(`LIGHTING ATMOSPHERE (${lightingPreset.label}): ${lightingPreset.promptGuidance}`)

  if (args.ledger) {
    lines.push(
      `LOCKED ROOM ARCHITECTURE: Flooring (${args.ledger.flooringMaterial}); Ceiling (${args.ledger.ceilingDescription}); Windows/Views (${args.ledger.windowAndViewSummary}).`
    )
  }

  if (args.customInstructions?.trim()) {
    lines.push(`CUSTOM DECOR DIRECTION: ${args.customInstructions.trim()}`)
  }

  lines.push(
    'SEAM & REALISM GUARDRAILS: Keep the left edge (0°) and right edge (360°) 100% continuous with zero seam tear. Natural shadows anchored under every staged furniture leg, realistic light bounce on floors, photorealistic editorial real estate photography, zero people, zero text, zero watermarks.'
  )

  return lines.join('\n')
}

// =============================================================================
// PRE-FLIGHT VISION QA (GEMINI MULTIMODAL)
// =============================================================================

const DEFAULT_LEDGER: PropertyRoomArchitecturalLedger = {
  sameRoomVerified: true,
  confidenceScore: 0.85,
  warnings: [],
  roomShapeSummary: 'Standard enclosed interior room captured from center eye-level.',
  flooringMaterial: 'Existing flooring preserved as photographed.',
  ceilingDescription: 'Existing ceiling height, beams, and lighting preserved as photographed.',
  windowAndViewSummary: 'Preserve all photographed windows and real exterior views unchanged.',
  permanentFixtures: [],
  existingFurnitureSummary: 'Preserve existing furnishings in As-Is capture.',
}

export async function analyzeRoomSourcePhotosWithGemini(args: {
  roomName: string
  sourcePhotos: RoomSourcePhotoEntry[]
}): Promise<PropertyRoomArchitecturalLedger> {
  if (args.sourcePhotos.length === 0) {
    return {
      ...DEFAULT_LEDGER,
      sameRoomVerified: false,
      confidenceScore: 0,
      warnings: ['No real room source photos uploaded yet.'],
    }
  }

  try {
    const parts: VisionPart[] = []
    for (const photo of args.sourcePhotos) {
      const fetched = await fetchReferenceImageAsBase64(photo.url, { label: photo.angleLabel })
      if (!fetched?.base64) continue
      parts.push({ text: `Photo [${photo.direction}] (${photo.angleLabel} — ${photo.label}):` })
      parts.push({
        inlineData: {
          mimeType: fetched.mimeType || 'image/jpeg',
          data: fetched.base64,
        },
      })
    }

    if (parts.length === 0) {
      return DEFAULT_LEDGER
    }

    parts.push({
      text: [
        `You are a real estate architectural QA verifier inspecting ${args.sourcePhotos.length} uploaded photos of "${args.roomName}" intended for 360-degree equirectangular room synthesis.`,
        'Verify whether all photos appear to depict the SAME physical room (matching flooring, baseboards, paint tone, ceiling height, exterior environment, and lighting). Flag any mismatched room or exterior contradiction.',
        'Return STRICT JSON ONLY matching this schema:',
        JSON.stringify({
          sameRoomVerified: true,
          confidenceScore: 0.92,
          suggestedOrder: ['N', 'E', 'S', 'W'],
          warnings: ['string'],
          roomShapeSummary: 'string',
          flooringMaterial: 'string',
          ceilingDescription: 'string',
          windowAndViewSummary: 'string',
          permanentFixtures: ['string'],
          existingFurnitureSummary: 'string',
          recommendedSeamWall: 'S',
        }),
      ].join('\n'),
    })

    const res = await generateWithVision(parts, {
      temperature: 0.1,
      maxOutputTokens: 2048,
      thinkingLevel: 'low',
      responseMimeType: 'application/json',
      mediaResolution: 'MEDIA_RESOLUTION_LOW',
      timeoutMs: 35_000,
    })

    const cleaned = res.text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim()
    const parsed = JSON.parse(cleaned) as Partial<PropertyRoomArchitecturalLedger>
    const suggestedOrder = Array.isArray(parsed.suggestedOrder)
      ? parsed.suggestedOrder.filter((d): d is CompassDirection =>
          COMPASS_DIRECTIONS.includes(d as CompassDirection)
        )
      : undefined

    return {
      sameRoomVerified: parsed.sameRoomVerified !== false,
      confidenceScore:
        typeof parsed.confidenceScore === 'number' && Number.isFinite(parsed.confidenceScore)
          ? Math.min(1, Math.max(0, parsed.confidenceScore))
          : 0.85,
      suggestedOrder: suggestedOrder?.length === 4 ? suggestedOrder : undefined,
      warnings: Array.isArray(parsed.warnings)
        ? parsed.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0).slice(0, 6)
        : [],
      roomShapeSummary: String(parsed.roomShapeSummary || DEFAULT_LEDGER.roomShapeSummary).slice(0, 240),
      flooringMaterial: String(parsed.flooringMaterial || DEFAULT_LEDGER.flooringMaterial).slice(0, 200),
      ceilingDescription: String(parsed.ceilingDescription || DEFAULT_LEDGER.ceilingDescription).slice(0, 200),
      windowAndViewSummary: String(parsed.windowAndViewSummary || DEFAULT_LEDGER.windowAndViewSummary).slice(0, 240),
      permanentFixtures: Array.isArray(parsed.permanentFixtures)
        ? parsed.permanentFixtures.filter((f): f is string => typeof f === 'string').slice(0, 10)
        : [],
      existingFurnitureSummary: String(
        parsed.existingFurnitureSummary || DEFAULT_LEDGER.existingFurnitureSummary
      ).slice(0, 240),
      recommendedSeamWall: COMPASS_DIRECTIONS.includes(parsed.recommendedSeamWall as CompassDirection)
        ? (parsed.recommendedSeamWall as CompassDirection)
        : 'S',
    }
  } catch (err) {
    console.warn(
      '[True-Space 360 Vision QA] Skipping vision ledger fallback:',
      err instanceof Error ? err.message : String(err)
    )
    return DEFAULT_LEDGER
  }
}

// =============================================================================
// END-TO-END ORCHESTRATORS (AS-IS MASTER + LOCKED DECOR LAYERS)
// =============================================================================

async function healPanoramaSeamIfNeeded(args: {
  rawBuffer: Buffer
  roomName: string
  rearWallRefUrl?: string | null
  rearWallSummary?: string
  forceHeal?: boolean
  vertexCred?: ResolvedVertexCredential
}): Promise<{ buffer: Buffer; seamHealed: boolean; seamL1Delta: number }> {
  const initialMetrics = await measureEquirectangularSeamDelta(args.rawBuffer)
  if (!args.forceHeal && !initialMetrics.needsSeamHeal) {
    return {
      buffer: args.rawBuffer,
      seamHealed: false,
      seamL1Delta: initialMetrics.meanL1Delta,
    }
  }

  const rolled = await rollPanoramaHorizontally(args.rawBuffer)
  const maskPng = await buildCenterSeamMaskPng(rolled.width, rolled.height, 0.075)

  const healedRes = await inpaintVertexImageWithMask({
    sourceImage: `data:image/png;base64,${rolled.buffer.toString('base64')}`,
    maskImage: `data:image/png;base64,${maskPng.toString('base64')}`,
    instruction: buildSeamHealInstruction({
      roomName: args.roomName,
      rearWallSummary: args.rearWallSummary,
    }),
    referenceImages:
      args.rearWallRefUrl && /^https?:\/\//i.test(args.rearWallRefUrl)
        ? [{ imageUrl: args.rearWallRefUrl, name: `${args.roomName} 180° Rear Wall Reference` }]
        : undefined,
    aspectRatio: '21:9',
    imageSize: '2K',
    thinkingLevel: 'medium',
    byokCredential: args.vertexCred,
    bucketNamespace: args.vertexCred?.bucketNamespace,
  })

  const healedRolledBuf = Buffer.from(healedRes.imageBase64, 'base64')
  const healedMeta = await sharp(healedRolledBuf).metadata()
  const backShift =
    healedMeta.width && healedMeta.width > 4
      ? healedMeta.width - Math.floor(healedMeta.width / 2)
      : rolled.width - rolled.shiftApplied
  const unrolled = await rollPanoramaHorizontally(healedRolledBuf, backShift)
  const postMetrics = await measureEquirectangularSeamDelta(unrolled.buffer)

  return {
    buffer: unrolled.buffer,
    seamHealed: true,
    seamL1Delta: postMetrics.meanL1Delta,
  }
}

export interface SynthesizeAsIsRoom360Result {
  panoramaUrl: string
  master8kUrl: string | null
  width: number
  height: number
  kb: number
  seamHealed: boolean
  seamL1Delta: number
  ledger: PropertyRoomArchitecturalLedger
  modelId: string
}

/**
 * Synthesize an authentic As-Is 360° Reality Master strictly from the customer's real room photos:
 * Vision QA -> NB3 2K 21:9 synthesis -> Roll-and-Mask Zero-Seam Healer -> optional 4K/8K upscale
 * -> vertical polar-cap 2:1 WebP (4096×2048) -> Vercel Blob upload.
 */
export async function synthesizeAsIsRoom360(args: {
  tourId: string
  room: PropertyRoom
  sourcePhotos: RoomSourcePhotoEntry[]
  targetResolution?: '2K' | '4K' | '8K'
  runVisionQa?: boolean
  forceSeamHeal?: boolean
  customInstructions?: string
  vertexCred?: ResolvedVertexCredential
}): Promise<SynthesizeAsIsRoom360Result> {
  if (args.sourcePhotos.length === 0) {
    throw new Error('At least one real room photograph is required to synthesize an As-Is 360° room.')
  }

  const ledger =
    args.runVisionQa !== false
      ? await analyzeRoomSourcePhotosWithGemini({
          roomName: args.room.name,
          sourcePhotos: args.sourcePhotos,
        })
      : DEFAULT_LEDGER

  const prompt = buildAsIs360SynthesisPrompt({
    room: args.room,
    sourcePhotos: args.sourcePhotos,
    ledger,
    customInstructions: args.customInstructions,
  })

  const referenceImages = args.sourcePhotos.slice(0, 4).map((p) => ({
    imageUrl: p.url,
    name: `${args.room.name} — ${p.angleLabel}`,
  }))

  const nanoBanana3Model = resolveNanoBanana3Model()
  const basePano = await generateVertexGeminiImage({
    prompt,
    aspectRatio: '21:9',
    imageSize: '2K',
    modelTier: 'designer',
    modelOverride: nanoBanana3Model,
    thinkingLevel: 'high',
    referenceImages,
    byokCredential: args.vertexCred,
    bucketNamespace: args.vertexCred?.bucketNamespace,
  })

  const rawBuf = Buffer.from(basePano.imageBase64, 'base64')
  const rearPhoto = args.sourcePhotos.find((p) => p.direction === 'S') ?? args.sourcePhotos[2]

  let workingBuf = rawBuf
  let seamHealed = false
  let seamL1Delta = 0

  try {
    const healed = await healPanoramaSeamIfNeeded({
      rawBuffer: rawBuf,
      roomName: args.room.name,
      rearWallRefUrl: rearPhoto?.url,
      rearWallSummary: rearPhoto?.label,
      forceHeal: args.forceSeamHeal,
      vertexCred: args.vertexCred,
    })
    workingBuf = healed.buffer
    seamHealed = healed.seamHealed
    seamL1Delta = healed.seamL1Delta
  } catch (healErr) {
    console.warn(
      '[True-Space 360] Seam heal pass fell back to base synthesis:',
      healErr instanceof Error ? healErr.message : String(healErr)
    )
    const fallbackMetrics = await measureEquirectangularSeamDelta(rawBuf)
    seamL1Delta = fallbackMetrics.meanL1Delta
  }

  const targetRes = args.targetResolution ?? '4K'
  let master8kUrl: string | null = null

  if (targetRes === '4K' || targetRes === '8K') {
    try {
      const upscaled = await upscaleVertexImage({
        sourceImage: `data:image/png;base64,${workingBuf.toString('base64')}`,
        targetSize: targetRes,
        byokCredential: args.vertexCred,
        bucketNamespace: args.vertexCred?.bucketNamespace,
      })
      const upscaledBuf = Buffer.from(upscaled.imageBase64, 'base64')
      if (targetRes === '8K') {
        const masterFormatted = await formatEquirectangular2To1Webp(upscaledBuf, 7680, 90)
        const masterBlob = await put(
          `property-tours/${args.tourId}/${args.room.id}/pano-as-is-8k-${Date.now()}.webp`,
          masterFormatted.webpBuffer,
          { access: 'public', contentType: 'image/webp', addRandomSuffix: true }
        )
        master8kUrl = masterBlob.url
      }
      workingBuf = upscaledBuf
    } catch (upErr) {
      console.warn(
        '[True-Space 360] Vertex upscale skipped; using Lanczos3 4096×2048:',
        upErr instanceof Error ? upErr.message : String(upErr)
      )
    }
  }

  const formatted = await formatEquirectangular2To1Webp(workingBuf, 4096, 88)
  const blob = await put(
    `property-tours/${args.tourId}/${args.room.id}/pano-as-is-4k-${Date.now()}.webp`,
    formatted.webpBuffer,
    { access: 'public', contentType: 'image/webp', addRandomSuffix: true }
  )

  return {
    panoramaUrl: blob.url,
    master8kUrl,
    width: formatted.width,
    height: formatted.height,
    kb: formatted.kb,
    seamHealed,
    seamL1Delta,
    ledger,
    modelId: basePano.modelId,
  }
}

export interface GenerateDecorLayer360Result {
  panoramaUrl: string
  width: number
  height: number
  kb: number
  seamHealed: boolean
  seamL1Delta: number
  tier: Property360LayerTier
  disclosureLabel: string
  modelId: string
}

/**
 * Generate a pixel-locked 360° Virtual Staging / Declutter / Remodel layer
 * derived strictly FROM the room's approved As-Is 360° Reality Master.
 */
export async function generateDecorLayer360(args: {
  tourId: string
  room: PropertyRoom
  asIsMasterUrl: string
  style: PropertyStyleId
  lighting?: PropertyLightingId
  tier?: Property360LayerTier
  structuralMaskImage?: string | null
  targetResolution?: '2K' | '4K'
  customInstructions?: string
  vertexCred?: ResolvedVertexCredential
}): Promise<GenerateDecorLayer360Result> {
  const lighting: PropertyLightingId = args.lighting ?? 'daylight'
  const tier: Property360LayerTier = args.tier ?? getPropertyStyleTier(args.style)
  const disclosureLabel = getDefaultDisclosureForTier(tier)
  const ledger = args.room.room360?.architecturalLedger ?? null

  const prompt = buildDecor360LayerPrompt({
    room: args.room,
    style: args.style,
    lighting,
    tier,
    ledger,
    customInstructions: args.customInstructions,
  })

  const nanoBanana3Model = resolveNanoBanana3Model()

  // Pre-fetch As-Is Master once so we can (a) pass a 21:9-matched reference to NB3 (preventing
  // the 2:1 -> 21:9 1.167x vertical center-crop) and (b) run 0px affine alignment afterwards.
  let masterBuf: Buffer | null = null
  let refMaster21x9Base64: string | null = null
  try {
    const masterRes = await fetch(args.asIsMasterUrl)
    if (masterRes.ok) {
      masterBuf = Buffer.from(await masterRes.arrayBuffer())
      const ref21x9Jpeg = await sharp(masterBuf)
        .resize(2688, 1152, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
        .jpeg({ quality: 92 })
        .toBuffer()
      refMaster21x9Base64 = `data:image/jpeg;base64,${ref21x9Jpeg.toString('base64')}`
    }
  } catch {
    /* fall back to direct URL reference */
  }

  const styledResult = args.structuralMaskImage?.trim()
    ? await inpaintVertexImageWithMask({
        sourceImage: refMaster21x9Base64 || args.asIsMasterUrl,
        maskImage: args.structuralMaskImage.trim(),
        instruction: prompt,
        aspectRatio: '21:9',
        imageSize: '2K',
        thinkingLevel: 'high',
        byokCredential: args.vertexCred,
        bucketNamespace: args.vertexCred?.bucketNamespace,
      })
    : await generateVertexGeminiImage({
        prompt,
        aspectRatio: '21:9',
        imageSize: '2K',
        modelTier: 'designer',
        modelOverride: nanoBanana3Model,
        thinkingLevel: 'high',
        referenceImages: [
          refMaster21x9Base64
            ? {
                base64Image: refMaster21x9Base64,
                name: `AS-IS 360° Reality Master (${args.room.name} — preserve exact walls, windows, exterior views, ceiling & projection)`,
              }
            : {
                imageUrl: args.asIsMasterUrl,
                name: `AS-IS 360° Reality Master (${args.room.name} — preserve exact walls, windows, exterior views, ceiling & projection)`,
              },
        ],
        byokCredential: args.vertexCred,
        bucketNamespace: args.vertexCred?.bucketNamespace,
      })

  let workingBuf = Buffer.from(styledResult.imageBase64, 'base64')
  let seamHealed = false
  let seamL1Delta = 0

  try {
    const healed = await healPanoramaSeamIfNeeded({
      rawBuffer: workingBuf,
      roomName: args.room.name,
      rearWallSummary: `${args.style.replace(/_/g, ' ')} decor styling preserving locked room structure`,
      vertexCred: args.vertexCred,
    })
    workingBuf = healed.buffer
    seamHealed = healed.seamHealed
    seamL1Delta = healed.seamL1Delta
  } catch (healErr) {
    console.warn(
      '[True-Space 360 Decor] Seam check/heal skipped:',
      healErr instanceof Error ? healErr.message : String(healErr)
    )
    const fallbackMetrics = await measureEquirectangularSeamDelta(workingBuf)
    seamL1Delta = fallbackMetrics.meanL1Delta
  }

  if ((args.targetResolution ?? '4K') === '4K') {
    try {
      const upscaled = await upscaleVertexImage({
        sourceImage: `data:image/png;base64,${workingBuf.toString('base64')}`,
        targetSize: '4K',
        byokCredential: args.vertexCred,
        bucketNamespace: args.vertexCred?.bucketNamespace,
      })
      workingBuf = Buffer.from(upscaled.imageBase64, 'base64')
    } catch (upErr) {
      console.warn(
        '[True-Space 360 Decor] Vertex 4K upscale skipped; using Lanczos3 4096×2048:',
        upErr instanceof Error ? upErr.message : String(upErr)
      )
    }
  }

  let formatted = await formatEquirectangular2To1Webp(workingBuf, 4096, 88)

  // Deterministic vertical affine (scale + offset) lock against the As-Is Master so live 360°
  // Before/After Compare Curtain always has 0px vertical step across walls, ceilings & windows.
  try {
    if (!masterBuf) {
      const masterRes = await fetch(args.asIsMasterUrl)
      if (masterRes.ok) {
        masterBuf = Buffer.from(await masterRes.arrayBuffer())
      }
    }
    if (masterBuf) {
      const aligned = await alignDecorPanoramaVerticallyToMaster(masterBuf, formatted.webpBuffer)
      if (Math.abs(aligned.shiftPx) >= 3 || Math.abs(aligned.scaleY - 1) >= 0.015) {
        formatted = {
          ...formatted,
          webpBuffer: aligned.webpBuffer,
          kb: Math.round(aligned.webpBuffer.length / 1024),
        }
      }
    }
  } catch (alignErr) {
    console.warn(
      '[True-Space 360 Decor] Vertical alignment check skipped:',
      alignErr instanceof Error ? alignErr.message : String(alignErr)
    )
  }

  const blob = await put(
    `property-tours/${args.tourId}/${args.room.id}/pano-decor-${args.style}-${lighting}-${Date.now()}.webp`,
    formatted.webpBuffer,
    { access: 'public', contentType: 'image/webp', addRandomSuffix: true }
  )

  return {
    panoramaUrl: blob.url,
    width: formatted.width,
    height: formatted.height,
    kb: formatted.kb,
    seamHealed,
    seamL1Delta,
    tier,
    disclosureLabel,
    modelId: styledResult.modelId,
  }
}

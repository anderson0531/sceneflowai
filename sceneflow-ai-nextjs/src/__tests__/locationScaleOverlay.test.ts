import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import {
  buildLocationScaleOverlaySvg,
  isLocationReferencePartName,
  overlayLocationScaleOnBuffer,
  overlayLocationScaleOnReferenceImages,
} from '@/lib/vision/locationScaleOverlay'
import { DEFAULT_LOCATION_CANONICAL_SCALE } from '@/lib/imagen/locationScaleClause'

async function solidJpeg(width: number, height: number, color: { r: number; g: number; b: number }) {
  return sharp({
    create: { width, height, channels: 3, background: color },
  })
    .jpeg()
    .toBuffer()
}

function pixelAt(
  data: Buffer,
  info: { width: number; channels: number },
  x: number,
  y: number
): [number, number, number] {
  const i = (y * info.width + x) * info.channels
  return [data[i], data[i + 1], data[i + 2]]
}

describe('locationScaleOverlay', () => {
  it('treats location plates as overlay targets and leaves identity/prop alone', () => {
    expect(isLocationReferencePartName('Location reference 1: VAULT', 'location')).toBe(true)
    expect(isLocationReferencePartName('IDENTITY of person [1] (Piper)')).toBe(false)
    expect(isLocationReferencePartName('PROP prop [1] (Lantern)')).toBe(false)
    expect(isLocationReferencePartName('Wardrobe of Piper')).toBe(false)
  })

  it('draws the scale strip on the right margin without changing canvas size', async () => {
    const original = await solidJpeg(1600, 900, { r: 200, g: 30, b: 30 })
    const overlaid = await overlayLocationScaleOnBuffer(original, DEFAULT_LOCATION_CANONICAL_SCALE)
    const { data, info } = await sharp(overlaid).raw().toBuffer({ resolveWithObject: true })
    expect(info.width).toBe(1600)
    expect(info.height).toBe(900)
    const left = pixelAt(data, info, 80, 450)
    expect(left[0]).toBeGreaterThan(150)
    const right = pixelAt(data, info, 1580, 450)
    expect(right[0]).toBeLessThan(80)
    expect(right[1]).toBeLessThan(40)
  })

  it('passes through clean unmodified pixels by default and supports opt-in legacy overlay', async () => {
    const original = await solidJpeg(800, 450, { r: 20, g: 180, b: 40 })
    const refs = [
      { name: 'IDENTITY of Piper', base64Image: original.toString('base64') },
      {
        name: 'Location reference 1: VAULT',
        role: 'location',
        locationName: 'VAULT',
        base64Image: original.toString('base64'),
      },
    ]
    const cleanResult = await overlayLocationScaleOnReferenceImages(refs)
    expect(cleanResult[0]?.base64Image).toBe(original.toString('base64'))
    expect(cleanResult[1]?.base64Image).toBe(original.toString('base64'))

    const optInResult = await overlayLocationScaleOnReferenceImages(refs, { enabled: true })
    expect(optInResult[0]?.base64Image).toBe(original.toString('base64'))
    expect(optInResult[1]?.base64Image).not.toBe(original.toString('base64'))
    const svg = buildLocationScaleOverlaySvg(100, 100, DEFAULT_LOCATION_CANONICAL_SCALE)
    expect(svg).toContain('6ft')
    expect(svg).toContain('7ft')
    expect(svg).not.toContain('7ft door')
    expect(svg).not.toContain('<circle')
  })

  it('skips location scale overlay on exterior locations even when character references are attached', async () => {
    const original = await solidJpeg(800, 450, { r: 20, g: 180, b: 40 })
    const result = await overlayLocationScaleOnReferenceImages([
      { name: 'IDENTITY of Piper', base64Image: original.toString('base64') },
      {
        name: 'Location reference 1: EXT. CHICAGO COASTLINE',
        role: 'location',
        locationName: 'EXT. CHICAGO COASTLINE',
        locationDescription: 'Rocky shoreline along the lakefront at night.',
        base64Image: original.toString('base64'),
      },
    ])
    expect(result[1]?.base64Image).toBe(original.toString('base64'))
  })

  it('skips location scale overlay when locationIntExt is EXT even if caption lacks EXT.', async () => {
    const original = await solidJpeg(800, 450, { r: 20, g: 180, b: 40 })
    const result = await overlayLocationScaleOnReferenceImages([
      {
        name: 'The next image is the identity of person [1].',
        role: 'identity',
        base64Image: original.toString('base64'),
      },
      {
        name: 'The next image is location [1]. Environment reference: Built-in set architecture',
        role: 'location',
        locationName: 'WHITE CITY SUBSTATION - 345KV STEP-DOWN GANTRY',
        locationDescription: 'High-voltage steel lattice yard under winter overcast',
        locationIntExt: 'EXT',
        base64Image: original.toString('base64'),
      },
    ])
    expect(result[1]?.base64Image).toBe(original.toString('base64'))
  })

  it('skips location scale overlay when no character references are attached (empty-cast shots)', async () => {
    const original = await solidJpeg(800, 450, { r: 20, g: 180, b: 40 })
    const result = await overlayLocationScaleOnReferenceImages([
      {
        name: 'Location reference 1: VAULT',
        role: 'location',
        locationName: 'VAULT',
        base64Image: original.toString('base64'),
      },
    ])
    expect(result[0]?.base64Image).toBe(original.toString('base64'))
  })
})

import { describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import {
  COMBINED_CHARACTER_REF_HEIGHT,
  COMBINED_CHARACTER_REF_WIDTH,
  FACE_BADGE_DIAMETER,
  FACE_BADGE_PADDING_PX,
  FACE_BADGE_RING_PX,
  wardrobeInsetRegion,
  composeIdentityWardrobeDiptych,
  composeIdentityWardrobePipBuffers,
  composePipFromDiptychBuffer,
  consolidateBeatCharacterRefsIntoPipBadges,
  cropIdentityPlateForPro,
  cropIdentityReferenceImagesForPro,
  hasVerticalCenterSeam,
  identityPlateNeedsFaceCrop,
  IDENTITY_PRO_CU_SIZE,
  looksLikeHorizontalDiptych,
  splitHorizontalDiptychBuffer,
  stitchIdentityWardrobeBuffers,
  expandLeftoverDiptychSheetsIntoDualSlots,
} from '@/lib/character/composeIdentityWardrobeDiptych'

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

function wardrobeInsetCenter(wardrobeWidth?: number, wardrobeHeight?: number): { x: number; y: number } {
  const region = wardrobeInsetRegion(wardrobeWidth, wardrobeHeight)
  return {
    x: region.left + Math.floor(region.width / 2),
    y: region.top + Math.floor(region.height / 2),
  }
}

describe('composeIdentityWardrobePipBuffers', () => {
  it('emits a 1:1 Face-Primary PiP canvas with the identity portrait dominating and wardrobe in the bottom-right corner', async () => {
    const identity = await solidJpeg(400, 400, { r: 180, g: 40, b: 40 })
    const wardrobe = await solidJpeg(400, 600, { r: 40, g: 80, b: 180 })

    const composed = await composeIdentityWardrobePipBuffers(identity, wardrobe)
    const meta = await sharp(composed).metadata()
    expect(meta.width).toBe(COMBINED_CHARACTER_REF_WIDTH)
    expect(meta.height).toBe(COMBINED_CHARACTER_REF_HEIGHT)
    expect(meta.width).toBe(1024)
    expect(meta.height).toBe(1024)
    expect(meta.format).toBe('jpeg')

    const { data, info } = await sharp(composed).raw().toBuffer({ resolveWithObject: true })
    // Upper-center / primary face area (~85% of canvas) is the identity portrait (red)
    const [fr, fg, fb] = pixelAt(data, info, 512, 320)
    expect(fr).toBeGreaterThan(120)
    expect(fb).toBeLessThan(80)

    // Bottom-right wardrobe inset holds the wardrobe plate (blue)
    const { x: wx, y: wy } = wardrobeInsetCenter(400, 600)
    const [wr, wg, wb] = pixelAt(data, info, wx, wy)
    expect(wb).toBeGreaterThan(120)
    expect(wr).toBeLessThan(80)

    const seam = await hasVerticalCenterSeam(composed)
    expect(seam).toBe(false)
  })

  it('letterboxes a wide landscape wardrobe turnaround inside the bottom-right inset without cropping it', async () => {
    const identity = await solidJpeg(400, 400, { r: 180, g: 40, b: 40 })
    const wardrobe = await solidJpeg(1200, 200, { r: 0, g: 255, b: 0 })

    const composed = await composeIdentityWardrobePipBuffers(identity, wardrobe)
    const { data, info } = await sharp(composed).raw().toBuffer({ resolveWithObject: true })

    // Primary canvas center-top remains the identity portrait (red)
    const [fr, fg] = pixelAt(data, info, 512, 320)
    expect(fr).toBeGreaterThan(120)
    expect(fg).toBeLessThan(80)

    // Inside the landscape inset, top letterbox bar is dark and middle stripe is green
    const region = wardrobeInsetRegion(1200, 200)
    const [lr, lg, lb] = pixelAt(data, info, region.left + 40, region.top + 8)
    expect(lr).toBeLessThan(40)
    expect(lg).toBeLessThan(40)
    expect(lb).toBeLessThan(40)

    const [, midG] = pixelAt(
      data,
      info,
      region.left + Math.floor(region.width / 2),
      region.top + Math.floor(region.height / 2)
    )
    expect(midG).toBeGreaterThan(200)
  })

  it('keeps stitchIdentityWardrobeBuffers as a PiP alias', async () => {
    expect(stitchIdentityWardrobeBuffers).toBe(composeIdentityWardrobePipBuffers)
  })

  it('north-crops a tall 9:16 portrait so the primary Face-Primary PiP canvas captures the upper face instead of the chest', async () => {
    const topHead = await solidJpeg(600, 600, { r: 220, g: 30, b: 30 })
    const lowerTorso = await solidJpeg(600, 600, { r: 20, g: 200, b: 40 })
    const tallPortrait = await sharp({
      create: { width: 600, height: 1200, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .composite([
        { input: topHead, left: 0, top: 0 },
        { input: lowerTorso, left: 0, top: 600 },
      ])
      .jpeg()
      .toBuffer()
    const wardrobe = await solidJpeg(800, 1200, { r: 30, g: 60, b: 180 })

    const composed = await composeIdentityWardrobePipBuffers(tallPortrait, wardrobe)
    const { data, info } = await sharp(composed).raw().toBuffer({ resolveWithObject: true })
    // Primary canvas shows the upper face (red), not the lower torso (green)
    const [fr, fg] = pixelAt(data, info, 512, 320)
    expect(fr).toBeGreaterThan(150)
    expect(fg).toBeLessThan(80)
  })
})

describe('diptych split then PiP', () => {
  it('splits a 50/50 sheet and rebuilds it as a Face-Primary PiP reference', async () => {
    const left = await solidJpeg(960, 1080, { r: 200, g: 30, b: 30 })
    const right = await solidJpeg(960, 1080, { r: 30, g: 180, b: 40 })
    const diptych = await sharp({
      create: {
        width: 1920,
        height: 1080,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .composite([
        { input: left, left: 0, top: 0 },
        { input: right, left: 960, top: 0 },
      ])
      .jpeg()
      .toBuffer()

    expect(await looksLikeHorizontalDiptych(diptych)).toBe(true)

    const { identity, wardrobe } = await splitHorizontalDiptychBuffer(diptych)
    const identityMeta = await sharp(identity).metadata()
    expect(identityMeta.width).toBe(960)

    const pip = await composePipFromDiptychBuffer(diptych)
    const { data, info } = await sharp(pip).raw().toBuffer({ resolveWithObject: true })
    // Left panel (identity, red) fills the main canvas
    const [fr] = pixelAt(data, info, 512, 320)
    expect(fr).toBeGreaterThan(120)

    // Right panel (wardrobe, green) fills the bottom-right corner inset
    const { x: wx, y: wy } = wardrobeInsetCenter(960, 1080)
    const [, wg] = pixelAt(data, info, wx, wy)
    expect(wg).toBeGreaterThan(120)
    expect(await hasVerticalCenterSeam(pip)).toBe(false)
  })
})

describe('consolidateBeatCharacterRefsIntoPipBadges', () => {
  it('replaces a dual-ref pair with one combined character slot', async () => {
    const refs = await consolidateBeatCharacterRefsIntoPipBadges(
      [
        {
          name: 'Gideon Croft',
          hasDualReferences: true,
          identityImageUrl: 'https://example.com/gideon-face.jpg',
          wardrobeImageUrl: 'https://example.com/gideon-wardrobe.jpg',
          identityReferenceId: 1,
          wardrobeReferenceId: 2,
          referenceId: 1,
          description: 'Gideon Croft, wearing the outfit shown in their wardrobe reference image',
        },
      ],
      async () => ({
        base64: 'aaa',
        mimeType: 'image/jpeg',
        dataUrl: 'data:image/jpeg;base64,aaa',
        width: COMBINED_CHARACTER_REF_WIDTH,
        height: COMBINED_CHARACTER_REF_HEIGHT,
      })
    )

    expect(refs).toHaveLength(1)
    expect(refs[0].hasWardrobeDiptych).toBe(true)
    expect(refs[0].hasDualReferences).toBe(false)
    expect(refs[0].identityImageUrl).toBe('https://example.com/gideon-face.jpg')
    expect(refs[0].identityReferenceId).toBe(1)
    expect(refs[0].wardrobeImageUrl).toBeUndefined()
    expect(refs[0].wardrobeDiptychImageUrl).toBe('data:image/jpeg;base64,aaa')
    expect(refs[0].diptychReferenceId).toBe(2)
    expect(refs[0].description).not.toMatch(/RIGHT panel/i)
    expect(refs[0].description).toContain('character reference')
  })

  it('leaves a stored PiP Blob URL alone', async () => {
    const refs = await consolidateBeatCharacterRefsIntoPipBadges(
      [
        {
          name: 'Gideon Croft',
          hasWardrobeDiptych: true,
          isStoredPip: true,
          wardrobeDiptychImageUrl: 'https://example.com/gideon-pip.jpg',
          imageUrl: 'https://example.com/gideon-pip.jpg',
        },
      ],
      {
        composePair: async () => {
          throw new Error('composePair should not run for a stored PiP')
        },
        composeDiptych: async () => {
          throw new Error('composeDiptych should not run for a stored PiP')
        },
      }
    )

    expect(refs[0].wardrobeDiptychImageUrl).toBe('https://example.com/gideon-pip.jpg')
    expect(refs[0].isStoredPip).toBe(true)
  })

  it('keeps a stored PiP identity headshot URL for likeness scoring', async () => {
    const refs = await consolidateBeatCharacterRefsIntoPipBadges(
      [
        {
          name: 'Piper Hayes',
          hasWardrobeDiptych: true,
          isStoredPip: true,
          identityImageUrl: 'https://example.com/piper-face.jpg',
          identityReferenceId: 1,
          diptychReferenceId: 2,
          wardrobeDiptychImageUrl: 'https://example.com/piper-pip.jpg',
        },
      ],
      {
        composePair: async () => {
          throw new Error('composePair should not run for a stored PiP')
        },
        composeDiptych: async () => {
          throw new Error('composeDiptych should not run for a stored PiP')
        },
      }
    )

    expect(refs[0].identityImageUrl).toBe('https://example.com/piper-face.jpg')
    expect(refs[0].identityReferenceId).toBe(1)
    expect(refs[0].wardrobeDiptychImageUrl).toBe('https://example.com/piper-pip.jpg')
    expect(refs[0].diptychReferenceId).toBe(2)
  })

  it('attaches a persisted Blob URL instead of a data URL', async () => {
    const persistCombined = vi.fn(async () => 'https://blob.example/gideon-pip.jpg')
    const refs = await consolidateBeatCharacterRefsIntoPipBadges(
      [
        {
          name: 'Gideon Croft',
          hasDualReferences: true,
          identityImageUrl: 'https://example.com/gideon-face.jpg',
          wardrobeImageUrl: 'https://example.com/gideon-wardrobe.jpg',
          characterId: 'c1',
          wardrobeId: 'w1',
        },
      ],
      {
        composePair: async () => ({
          base64: 'aaa',
          mimeType: 'image/jpeg',
          dataUrl: 'data:image/jpeg;base64,aaa',
          width: COMBINED_CHARACTER_REF_WIDTH,
          height: COMBINED_CHARACTER_REF_HEIGHT,
        }),
        persistCombined,
      }
    )

    expect(persistCombined).toHaveBeenCalledOnce()
    expect(refs[0].wardrobeDiptychImageUrl).toBe('https://blob.example/gideon-pip.jpg')
    expect(refs[0].isStoredPip).toBe(true)
    expect(refs[0].hasDualReferences).toBe(false)
  })

  it('keeps dual refs when stitching fails', async () => {
    const original = {
      name: 'Piper Hayes',
      hasDualReferences: true,
      identityImageUrl: 'https://example.com/piper-face.jpg',
      wardrobeImageUrl: 'https://example.com/piper-wardrobe.jpg',
      identityReferenceId: 3,
      wardrobeReferenceId: 4,
    }

    const refs = await consolidateBeatCharacterRefsIntoPipBadges([original], async () => null)

    expect(refs[0]).toEqual(original)
  })

  it('converts a stored two-panel sheet through composeDiptych', async () => {
    const refs = await consolidateBeatCharacterRefsIntoPipBadges(
      [
        {
          name: 'Julian Ward',
          hasWardrobeDiptych: true,
          wardrobeDiptychImageUrl: 'https://example.com/julian-diptych.jpg',
        },
      ],
      {
        composePair: async () => {
          throw new Error('composePair should not run')
        },
        composeDiptych: async () => ({
          base64: 'bbb',
          mimeType: 'image/jpeg',
          dataUrl: 'data:image/jpeg;base64,bbb',
          width: COMBINED_CHARACTER_REF_WIDTH,
          height: COMBINED_CHARACTER_REF_HEIGHT,
        }),
      }
    )

    expect(refs[0].wardrobeDiptychImageUrl).toBe('data:image/jpeg;base64,bbb')
    expect(refs[0].hasWardrobeDiptych).toBe(true)
  })

  it('leaves a combined data-URL slot alone', async () => {
    const refs = await consolidateBeatCharacterRefsIntoPipBadges(
      [
        {
          name: 'Julian Ward',
          hasWardrobeDiptych: true,
          wardrobeDiptychImageUrl: 'data:image/jpeg;base64,already',
        },
      ],
      {
        composeDiptych: async () => {
          throw new Error('composeDiptych should not run for data URLs')
        },
      }
    )

    expect(refs[0].wardrobeDiptychImageUrl).toBe('data:image/jpeg;base64,already')
  })
})

describe('expandLeftoverDiptychSheetsIntoDualSlots', () => {
  it('leaves dual identity + wardrobe refs alone', async () => {
    const original = {
      name: 'Gideon Croft',
      hasDualReferences: true,
      identityImageUrl: 'https://example.com/gideon-face.jpg',
      wardrobeImageUrl: 'https://example.com/gideon-wardrobe.jpg',
      identityReferenceId: 1,
      wardrobeReferenceId: 2,
    }

    const refs = await expandLeftoverDiptychSheetsIntoDualSlots([original], {
      splitDiptych: async () => {
        throw new Error('splitDiptych should not run for dual refs')
      },
    })

    expect(refs[0]).toEqual(original)
  })

  it('splits a leftover two-panel sheet into original identity + RIGHT wardrobe', async () => {
    const refs = await expandLeftoverDiptychSheetsIntoDualSlots(
      [
        {
          name: 'Julian Ward',
          hasWardrobeDiptych: true,
          identityImageUrl: 'https://example.com/julian-face.jpg',
          wardrobeDiptychImageUrl: 'https://example.com/julian-diptych.jpg',
          identityReferenceId: 1,
          diptychReferenceId: 2,
          description:
            'Julian Ward, copy outfit from the RIGHT panel of their wardrobe diptych reference only — do not describe clothing in text',
        },
      ],
      {
        splitDiptych: async () => ({
          identityDataUrl: 'data:image/jpeg;base64,left',
          wardrobeDataUrl: 'data:image/jpeg;base64,right',
        }),
      }
    )

    expect(refs[0].hasDualReferences).toBe(true)
    expect(refs[0].hasWardrobeDiptych).toBe(false)
    expect(refs[0].identityImageUrl).toBe('https://example.com/julian-face.jpg')
    expect(refs[0].wardrobeImageUrl).toBe('data:image/jpeg;base64,right')
    expect(refs[0].wardrobeDiptychImageUrl).toBeUndefined()
    expect(refs[0].identityReferenceId).toBe(1)
    expect(refs[0].wardrobeReferenceId).toBe(2)
    expect(refs[0].description).toContain('wardrobe reference image')
    expect(refs[0].description).not.toMatch(/RIGHT panel/i)
  })

  it('drops a stored PiP card instead of attaching it', async () => {
    const refs = await expandLeftoverDiptychSheetsIntoDualSlots(
      [
        {
          name: 'Gideon Croft',
          hasWardrobeDiptych: true,
          isStoredPip: true,
          identityImageUrl: 'https://example.com/gideon-face.jpg',
          wardrobeImageUrl: 'https://example.com/gideon-wardrobe.jpg',
          wardrobeDiptychImageUrl: 'https://example.com/gideon-pip.jpg',
        },
      ],
      {
        splitDiptych: async () => {
          throw new Error('must not split a stored PiP card')
        },
      }
    )

    expect(refs[0].hasWardrobeDiptych).toBe(false)
    expect(refs[0].isStoredPip).toBe(false)
    expect(refs[0].wardrobeDiptychImageUrl).toBeUndefined()
    expect(refs[0].identityImageUrl).toBe('https://example.com/gideon-face.jpg')
    expect(refs[0].wardrobeImageUrl).toBe('https://example.com/gideon-wardrobe.jpg')
  })

  it('restores discrete identity + wardrobe slot IDs when dropping a stored PiP card on close-ups without colliding with subsequent cast', async () => {
    const refs = await expandLeftoverDiptychSheetsIntoDualSlots(
      [
        {
          name: 'Brian Eric Anderson Sr. (Age 58)',
          hasWardrobeDiptych: true,
          isStoredPip: true,
          diptychReferenceId: 1,
          identityReferenceId: undefined,
          wardrobeReferenceId: undefined,
          identityImageUrl: 'https://example.com/brian58-face.jpg',
          wardrobeImageUrl: 'https://example.com/brian58-linen.jpg',
          wardrobeDiptychImageUrl: 'https://example.com/brian58-pip.jpg',
        },
        {
          name: 'Max Gould',
          hasDualReferences: false,
          identityReferenceId: 2,
          identityImageUrl: 'https://example.com/max-face.jpg',
        },
      ],
      {
        splitDiptych: async () => {
          throw new Error('must not split a stored PiP card')
        },
      }
    )

    expect(refs[0].diptychReferenceId).toBeUndefined()
    expect(refs[0].identityReferenceId).toBe(1)
    expect(refs[0].wardrobeReferenceId).toBe(2)
    expect(refs[0].identityImageUrl).toBe('https://example.com/brian58-face.jpg')
    expect(refs[0].wardrobeImageUrl).toBe('https://example.com/brian58-linen.jpg')
    // Second character shifts cleanly from slot 2 -> slot 3 so IDs never collide
    expect(refs[1].identityReferenceId).toBe(3)
  })

  it('keeps identity only when leftover split fails', async () => {
    const refs = await expandLeftoverDiptychSheetsIntoDualSlots(
      [
        {
          name: 'Piper Hayes',
          hasWardrobeDiptych: true,
          identityImageUrl: 'https://example.com/piper-face.jpg',
          wardrobeDiptychImageUrl: 'https://example.com/piper-diptych.jpg',
        },
      ],
      {
        splitDiptych: async () => null,
      }
    )

    expect(refs[0].hasWardrobeDiptych).toBe(false)
    expect(refs[0].wardrobeDiptychImageUrl).toBeUndefined()
    expect(refs[0].identityImageUrl).toBe('https://example.com/piper-face.jpg')
    expect(refs[0].wardrobeImageUrl).toBeUndefined()
  })
})

describe('composeIdentityWardrobeDiptych', () => {
  it('returns null when a source URL cannot be fetched', async () => {
    const result = await composeIdentityWardrobeDiptych({
      identityUrl: 'https://127.0.0.1:1/missing-identity.jpg',
      wardrobeUrl: 'https://127.0.0.1:1/missing-wardrobe.jpg',
      label: 'Nobody',
    })
    expect(result).toBeNull()
  })
})

describe('cropIdentityPlateForPro', () => {
  it('passes through a square or 3:4 headshot and crops a 9:16 portrait', async () => {
    expect(identityPlateNeedsFaceCrop(1024, 1024)).toBe(false)
    expect(identityPlateNeedsFaceCrop(768, 1024)).toBe(false)
    expect(identityPlateNeedsFaceCrop(720, 1280)).toBe(true)
    expect(identityPlateNeedsFaceCrop(1536, 2752)).toBe(true)
    const square = await solidJpeg(400, 400, { r: 180, g: 40, b: 40 })
    const result = await cropIdentityPlateForPro(square)
    expect(result.cropped).toBe(false)
    expect(result.buffer).toBe(square)
  })

  it('north-crops a tall identity plate so the face keeps the tile', async () => {
    const top = await solidJpeg(80, 80, { r: 210, g: 30, b: 30 })
    const bottom = await solidJpeg(80, 80, { r: 20, g: 20, b: 210 })
    const tall = await sharp({
      create: { width: 80, height: 160, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .composite([
        { input: top, top: 0, left: 0 },
        { input: bottom, top: 80, left: 0 },
      ])
      .jpeg()
      .toBuffer()

    const result = await cropIdentityPlateForPro(tall)
    expect(result.cropped).toBe(true)
    expect(result.reason).toBe('tall-portrait')
    const { data, info } = await sharp(result.buffer).raw().toBuffer({ resolveWithObject: true })
    const [r, , b] = pixelAt(data, info, Math.floor(info.width / 2), Math.floor(info.height / 2))
    expect(r).toBeGreaterThan(150)
    expect(b).toBeLessThan(80)
  })

  it('centre-crops a wide cinematic portrait to a 1:1 CU', async () => {
    const wide = await solidJpeg(1920, 800, { r: 40, g: 80, b: 180 })
    const result = await cropIdentityPlateForPro(wide)
    expect(result.cropped).toBe(true)
    expect(result.reason).toBe('wide-portrait')
    const meta = await sharp(result.buffer).metadata()
    expect(meta.width).toBe(IDENTITY_PRO_CU_SIZE)
    expect(meta.height).toBe(IDENTITY_PRO_CU_SIZE)
  })

  it('extracts the legacy 1920x1080 PiP face badge instead of the full-body canvas', async () => {
    const outer = FACE_BADGE_DIAMETER + FACE_BADGE_RING_PX * 2
    const left = 1920 - FACE_BADGE_PADDING_PX - outer
    const top = FACE_BADGE_PADDING_PX
    const ringSvg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${outer}" height="${outer}">` +
        `<circle cx="${outer / 2}" cy="${outer / 2}" r="${outer / 2}" fill="#f4f1ea"/>` +
        `<circle cx="${outer / 2}" cy="${outer / 2}" r="${FACE_BADGE_DIAMETER / 2}" fill="#b42828"/>` +
        `</svg>`
    )
    const legacyPip = await sharp({
      create: { width: 1920, height: 1080, channels: 3, background: { r: 40, g: 80, b: 180 } },
    })
      .composite([{ input: ringSvg, left, top }])
      .jpeg()
      .toBuffer()

    const result = await cropIdentityPlateForPro(legacyPip)
    expect(result.cropped).toBe(true)
    expect(result.reason).toBe('pip-badge')

    const { data, info } = await sharp(result.buffer).raw().toBuffer({ resolveWithObject: true })
    const i = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * info.channels
    expect(data[i]).toBeGreaterThan(120)
    expect(data[i + 1]).toBeLessThan(80)
  })
})

describe('cropIdentityReferenceImagesForPro', () => {
  it('crops IDENTITY plates and leaves wardrobe/prop/location alone', async () => {
    const wide = await solidJpeg(1920, 800, { r: 40, g: 80, b: 180 })
    const square = await solidJpeg(400, 400, { r: 10, g: 200, b: 10 })
    const refs = await cropIdentityReferenceImagesForPro([
      {
        name: 'Reference image 1 — IDENTITY of person [1] (Piper Hayes)',
        base64Image: wide.toString('base64'),
        mimeType: 'image/jpeg',
      },
      {
        name: 'Reference image 2 — WARDROBE of person [1] (Piper Hayes) — full-body outfit',
        base64Image: square.toString('base64'),
        mimeType: 'image/jpeg',
      },
      {
        name: 'Reference image 3 — PROP prop [3] (Zinc workbench)',
        imageUrl: 'https://example.com/workbench.jpg',
      },
    ])

    expect(refs[0]?.base64Image).toBeTruthy()
    expect(refs[0]?.base64Image).not.toBe(wide.toString('base64'))
    const croppedMeta = await sharp(Buffer.from(refs[0]!.base64Image!, 'base64')).metadata()
    expect(croppedMeta.width).toBe(IDENTITY_PRO_CU_SIZE)
    expect(croppedMeta.height).toBe(IDENTITY_PRO_CU_SIZE)
    expect(refs[1]?.base64Image).toBe(square.toString('base64'))
    expect(refs[2]?.imageUrl).toBe('https://example.com/workbench.jpg')
    expect(refs[2]?.base64Image).toBeUndefined()
    expect(refs[0]?.proIdentityCrop).toBe('cropped')
    expect(refs[1]?.proIdentityCrop).toBeUndefined()
  })

  it('logs pass-through dimensions when the identity plate is already tight', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const square = await solidJpeg(400, 400, { r: 180, g: 40, b: 40 })
    const refs = await cropIdentityReferenceImagesForPro([
      {
        name: '[REFERENCE: IDENTITY - person [1]] Facial reference for Gideon Croft',
        base64Image: square.toString('base64'),
        mimeType: 'image/jpeg',
      },
    ])
    expect(refs[0]?.proIdentityCrop).toBe('already-tight')
    expect(refs[0]?.base64Image).toBe(square.toString('base64'))
    expect(
      log.mock.calls.some((call) =>
        String(call[0]).includes('Identity plate already tight (400x400, reason=already-tight')
      )
    ).toBe(true)
    log.mockRestore()
  })
})

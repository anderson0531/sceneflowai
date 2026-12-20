import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { InteractivePropertyPlayer } from '@/components/property-tours/InteractivePropertyPlayer'
import { TourPricingCalculator } from '@/components/property-tours/TourPricingCalculator'
import {
  TOUR_PRICING_PRESETS,
  TOUR_PRICING_UNIT_CREDITS,
  buildInitialRoomsForCount,
  calculatePropertyTourQuote,
  matchTourPricingPreset,
  normalizeTourPricingConfig,
} from '@/lib/propertyTours/tourPricingCalculator'
import {
  SAMPLE_MLS_LISTINGS,
  buildTourRoomBlueprintsFromIntake,
  parseMlsListingDeterministic,
} from '@/lib/propertyTours/tourIntakeExtractor'
import {
  DEFAULT_360_FOV_DEG,
  computeEffectiveVerticalFovDeg,
  evaluate360Keyframes,
  project360WorldToScreen,
  unproject360ScreenToWorld,
  worldDegToShaderAngles,
} from '@/lib/propertyTours/camera360Math'
import {
  alignDecorPanoramaVerticallyToMaster,
  buildAsIs360SynthesisPrompt,
  buildCenterSeamMaskPng,
  buildDecor360LayerPrompt,
  formatEquirectangular2To1Webp,
  measureEquirectangularSeamDelta,
  rollPanoramaHorizontally,
} from '@/lib/propertyTours/panorama360Pipeline'
import {
  GLOBAL_PORTAL_COMPATIBILITY_MATRIX,
  buildPropertyTourUrls,
  buildPublicDemoPropertyTourDTO,
  isCondoTourSlug,
  isFlagshipTourSlug,
  isPublicDemoTourSlug,
} from '@/lib/propertyTours/hostingPolicy'
import { resolveViewNarration } from '@/lib/propertyTours/tourNarration'
import {
  DEFAULT_UNIT_BY_LANGUAGE,
  formatLocalizedArea,
  formatLocalizedListingPrice,
  getPlayerGlobalExtras,
  getPlayerStrings,
  localize360DecorLayerLabel,
  localize360DisclosureLabel,
  localize360HotspotLabel,
  localize360LivingExperienceLabel,
  localizeTenureLabel,
} from '@/lib/propertyTours/playerI18n'
import {
  ALL_PROPERTY_LANGUAGE_CODES,
  isRtlPropertyLanguage,
} from '@/lib/propertyTours/globalPlayerLanguages'
import {
  CONDO_NEIGHBORHOOD_PROFILE,
  CONDO_SHOWCASE_FLOOR_PLAN,
  FLAGSHIP_NEIGHBORHOOD_PROFILE,
  FLAGSHIP_SHOWCASE_FLOOR_PLAN,
  buildDeterministicFloorPlan,
} from '@/lib/propertyTours/floorPlanEngine'
import { buildSocialReelStoryboard } from '@/lib/propertyTours/socialReelGenerator'
import { CHIRP3_VOICE_BY_LANG } from '@/lib/tts/googleChirp3Tts'
import {
  compileSceneFlowProjectToPropertyTour,
  mergeCompiledProjectIntoExistingTour,
} from '@/lib/propertyTours/compileProjectToTour'
import {
  createDefaultRoom,
  getDefaultDisclosureForTier,
  getPropertyStyleTier,
  getRoomSourcePhotos,
  resolveRoom360ActiveLayer,
  type PropertyRoom,
  type PropertyTourDTO,
} from '@/lib/propertyTours/types'

const ROOT = process.cwd()
const readRepo = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

async function makeSplitColorPng(width: number, height: number): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3
      const isLeft = x < width / 2
      raw[idx] = isLeft ? 220 : 20 // R
      raw[idx + 1] = 40 // G
      raw[idx + 2] = isLeft ? 20 : 220 // B
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer()
}

describe('True-Space 360° — Deterministic Image Geometry & Zero-Seam Pipeline', () => {
  it('measures seam discontinuity accurately across 0°/360° wrap edges', async () => {
    const seamless = await sharp({
      create: { width: 120, height: 60, channels: 3, background: { r: 120, g: 130, b: 140 } },
    })
      .png()
      .toBuffer()
    const seamlessMetrics = await measureEquirectangularSeamDelta(seamless)
    expect(seamlessMetrics.meanL1Delta).toBe(0)
    expect(seamlessMetrics.needsSeamHeal).toBe(false)

    const splitSeam = await makeSplitColorPng(120, 60)
    const splitMetrics = await measureEquirectangularSeamDelta(splitSeam)
    expect(splitMetrics.meanL1Delta).toBeGreaterThan(100)
    expect(splitMetrics.needsSeamHeal).toBe(true)
  })

  it('rolls panorama horizontally by W/2 and unrolls back with pixel-exact restoration', async () => {
    const src = await makeSplitColorPng(100, 40)
    const rolled = await rollPanoramaHorizontally(src)
    expect(rolled.shiftApplied).toBe(50)

    // After rolling W/2, original right half (blue) is now on the left (x=5)
    const { data: rolledRaw } = await sharp(rolled.buffer)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const leftPixelIdx = (20 * 100 + 5) * 3
    expect(rolledRaw[leftPixelIdx + 2]).toBeGreaterThan(200) // Blue
    expect(rolledRaw[leftPixelIdx]).toBeLessThan(40)

    // Roll back restores original red-left, blue-right layout
    const unrolled = await rollPanoramaHorizontally(rolled.buffer, rolled.width - rolled.shiftApplied)
    const { data: restoredRaw } = await sharp(unrolled.buffer)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    expect(restoredRaw[leftPixelIdx]).toBeGreaterThan(200) // Red back on left
    expect(restoredRaw[leftPixelIdx + 2]).toBeLessThan(40)
  })

  it('builds a strict binary center seam mask (black outer lock, white center seam band)', async () => {
    const maskPng = await buildCenterSeamMaskPng(200, 100, 0.1)
    const { data, info } = await sharp(maskPng)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    expect(info.width).toBe(200)
    expect(info.height).toBe(100)

    const outerIdx = (50 * 200 + 10) * 3
    const centerIdx = (50 * 200 + 100) * 3
    expect(data[outerIdx]).toBe(0)
    expect(data[centerIdx]).toBe(255)
  })

  it('formats 21:9 NB3 full-sphere panoramas directly to true 2:1 WebP without polar squashing or horizontal cropping, and pads only >2.65:1 ribbons', async () => {
    // Paint bright green vertical bars at far-left (x=0..9) and far-right (x=620..629) of a 21:9 image
    const w = 630
    const h = 270
    const raw = Buffer.alloc(w * h * 3, 80)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < 10; x++) {
        const lIdx = (y * w + x) * 3
        const rIdx = (y * w + (w - 1 - x)) * 3
        raw[lIdx] = 0
        raw[lIdx + 1] = 240
        raw[lIdx + 2] = 0
        raw[rIdx] = 0
        raw[rIdx + 1] = 240
        raw[rIdx + 2] = 0
      }
    }
    const pano21x9 = await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer()
    const formatted = await formatEquirectangular2To1Webp(pano21x9, 1024, 90)

    expect(formatted.width).toBe(1024)
    expect(formatted.height).toBe(512)
    // 21:9 full-sphere renders must resample directly to 2:1 (0px polar padding) to avoid 14% vertical squashing
    expect(formatted.verticalPaddingPx).toBe(0)

    // Verify far-left and far-right green markers survived intact (zero horizontal crop!)
    const { data } = await sharp(formatted.webpBuffer)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const midY = 256
    const leftEdgeIdx = (midY * 1024 + 2) * 3
    const rightEdgeIdx = (midY * 1024 + 1021) * 3
    expect(data[leftEdgeIdx + 1]).toBeGreaterThan(180)
    expect(data[rightEdgeIdx + 1]).toBeGreaterThan(180)

    // Ultra-wide cylindrical ribbon (>2.65:1) still receives safe polar caps
    const ribbon = await sharp({
      create: { width: 900, height: 240, channels: 3, background: { r: 60, g: 120, b: 180 } },
    })
      .png()
      .toBuffer()
    const formattedRibbon = await formatEquirectangular2To1Webp(ribbon, 1024, 90)
    expect(formattedRibbon.verticalPaddingPx).toBeGreaterThan(0)
  })

  it('auto-aligns vertically shifted decor panoramas back to 0px step against the As-Is Master', async () => {
    const w = 512
    const h = 256
    const buildRoomPattern = (shiftDownPx: number) => {
      const buf = Buffer.alloc(w * h * 3, 210)
      for (let y = 0; y < h; y++) {
        const sy = y - shiftDownPx
        // Architectural horizontal ceiling molding & window lintel bands
        const isBeam = sy >= 50 && sy <= 62
        const isLintel = sy >= 100 && sy <= 116
        const isFloor = sy >= 175
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 3
          if (isBeam) {
            buf[i] = 40
            buf[i + 1] = 35
            buf[i + 2] = 30
          } else if (isLintel) {
            buf[i] = 25
            buf[i + 1] = 25
            buf[i + 2] = 30
          } else if (isFloor) {
            buf[i] = 140
            buf[i + 1] = 110
            buf[i + 2] = 80
          }
        }
      }
      return sharp(buf, { raw: { width: w, height: h, channels: 3 } }).webp({ quality: 95 }).toBuffer()
    }

    const master = await buildRoomPattern(0)
    const shiftedDecor = await buildRoomPattern(16)
    const aligned = await alignDecorPanoramaVerticallyToMaster(master, shiftedDecor, 48)
    expect(aligned.shiftPx).toBeGreaterThanOrEqual(14)
    expect(aligned.shiftPx).toBeLessThanOrEqual(18)

    // Re-running alignment on the corrected decor yields ~0px residual shift & ~1.0 scale
    const verified = await alignDecorPanoramaVerticallyToMaster(master, aligned.webpBuffer, 48)
    expect(Math.abs(verified.shiftPx)).toBeLessThanOrEqual(2)
    expect(Math.abs(verified.scaleY - 1)).toBeLessThanOrEqual(0.02)

    // Also verifies 2:1 -> 21:9 (1.167x vertical center-crop) affine scale+offset recovery
    const croppedHeight = Math.round(h / 1.167)
    const cropTop = Math.floor((h - croppedHeight) / 2)
    const zoomedDecor = await sharp(master)
      .extract({ left: 0, top: cropTop, width: w, height: croppedHeight })
      .resize(w, h, { fit: 'fill' })
      .webp({ quality: 95 })
      .toBuffer()
    const affineAligned = await alignDecorPanoramaVerticallyToMaster(master, zoomedDecor, 64)
    expect(affineAligned.scaleY).toBeGreaterThanOrEqual(1.12)
    expect(affineAligned.scaleY).toBeLessThanOrEqual(1.22)
    const affineVerified = await alignDecorPanoramaVerticallyToMaster(
      master,
      affineAligned.webpBuffer,
      64
    )
    expect(Math.abs(affineVerified.scaleY - 1)).toBeLessThanOrEqual(0.025)
  })
})

describe('True-Space 360° — Camera Projection, Keyframes & Prompt Compliance Contracts', () => {
  it('round-trips 3D equirectangular world angles and screen UV accurately across yaw/pitch/FOV', () => {
    const cam = worldDegToShaderAngles(35, -12)
    const proj = project360WorldToScreen({
      yawDeg: 52,
      pitchDeg: 6,
      shaderYawRad: cam.yawRad,
      shaderPitchRad: cam.pitchRad,
      fovDeg: 78,
      aspect: 16 / 9,
    })
    expect(proj.visible).toBe(true)

    const ndcX = (proj.leftPct / 100) * 2 - 1
    const ndcY = 1 - (proj.topPct / 100) * 2
    const unproj = unproject360ScreenToWorld({
      ndcX,
      ndcY,
      shaderYawRad: cam.yawRad,
      shaderPitchRad: cam.pitchRad,
      fovDeg: 78,
      aspect: 16 / 9,
    })
    expect(Math.abs(unproj.yawDeg - 52)).toBeLessThan(0.05)
    expect(Math.abs(unproj.pitchDeg - 6)).toBeLessThan(0.05)

    // Hotspot directly behind the camera is hidden
    const behind = project360WorldToScreen({
      yawDeg: -145,
      pitchDeg: 0,
      shaderYawRad: cam.yawRad,
      shaderPitchRad: cam.pitchRad,
      fovDeg: 78,
      aspect: 16 / 9,
    })
    expect(behind.visible).toBe(false)

    // Aspect-adaptive FOV prevents horizontal fisheye distortion on ultra-wide desktop stages
    const ultraWideAspect = 2.5
    const effVFov = computeEffectiveVerticalFovDeg(DEFAULT_360_FOV_DEG, ultraWideAspect)
    const resultingHFovDeg =
      (2 * Math.atan(Math.tan(((effVFov * Math.PI) / 180) * 0.5) * ultraWideAspect) * 180) /
      Math.PI
    expect(resultingHFovDeg).toBeLessThanOrEqual(99)
    expect(resultingHFovDeg).toBeGreaterThanOrEqual(85)

    // Projection / unprojection stay bit-exact under aspect-adaptive ultra-wide lens
    const ultraProj = project360WorldToScreen({
      yawDeg: 52,
      pitchDeg: 6,
      shaderYawRad: cam.yawRad,
      shaderPitchRad: cam.pitchRad,
      fovDeg: DEFAULT_360_FOV_DEG,
      aspect: ultraWideAspect,
    })
    expect(ultraProj.visible).toBe(true)
    const ultraUnproj = unproject360ScreenToWorld({
      ndcX: (ultraProj.leftPct / 100) * 2 - 1,
      ndcY: 1 - (ultraProj.topPct / 100) * 2,
      shaderYawRad: cam.yawRad,
      shaderPitchRad: cam.pitchRad,
      fovDeg: DEFAULT_360_FOV_DEG,
      aspect: ultraWideAspect,
    })
    expect(Math.abs(ultraUnproj.yawDeg - 52)).toBeLessThan(0.05)
    expect(Math.abs(ultraUnproj.pitchDeg - 6)).toBeLessThan(0.05)
  })

  it('interpolates 360° walkthrough keyframes cleanly across the ±180° meridian', () => {
    const mid = evaluate360Keyframes(
      [
        { timeSec: 0, yawDeg: 170, pitchDeg: 0, fov: 78 },
        { timeSec: 10, yawDeg: -170, pitchDeg: 10, fov: 68 },
      ],
      5
    )
    expect(mid).not.toBeNull()
    expect(Math.abs(mid!.yawDeg)).toBeCloseTo(180, 1)
    expect(mid!.pitchDeg).toBeCloseTo(5, 1)
    expect(mid!.fov).toBeCloseTo(73, 1)
  })

  it('builds strictly reality-grounded As-Is and MLS-compliant Decor-Only 360° prompts', () => {
    const room = createDefaultRoom({
      id: 'room-living',
      name: 'Living Room',
      roomType: 'living',
      orderIndex: 0,
    })
    room.perspectives.N.originalImageUrl = 'https://cdn.example.com/n.jpg'
    room.perspectives.E.originalImageUrl = 'https://cdn.example.com/e.jpg'
    room.perspectives.S.originalImageUrl = 'https://cdn.example.com/s.jpg'
    room.perspectives.W.originalImageUrl = 'https://cdn.example.com/w.jpg'

    const sources = getRoomSourcePhotos(room)
    expect(sources).toHaveLength(4)

    const asIsPrompt = buildAsIs360SynthesisPrompt({
      room,
      sourcePhotos: sources,
      ledger: {
        sameRoomVerified: true,
        confidenceScore: 0.96,
        warnings: [],
        roomShapeSummary: 'Rectangular 20x16 living room',
        flooringMaterial: 'Wide-plank white oak',
        ceilingDescription: 'Flat white drywall with 4 recessed cans',
        windowAndViewSummary: 'Two bay windows overlooking residential garden',
        permanentFixtures: ['Brick hearth on East wall'],
        existingFurnitureSummary: 'Vacant room',
      },
    })
    expect(asIsPrompt).toContain('STRICT REALITY FIDELITY (MLS / AB 723 COMPLIANT)')
    expect(asIsPrompt).toContain('CENTER (0° azimuth')
    expect(asIsPrompt).toContain('REAR (180° opposite azimuth')
    expect(asIsPrompt).toContain('Two bay windows overlooking residential garden')

    const decorPrompt = buildDecor360LayerPrompt({
      room,
      style: 'japandi_zen',
      lighting: 'daylight',
    })
    expect(decorPrompt).toContain('DECOR-ONLY VIRTUAL STAGING')
    expect(decorPrompt).toContain('Do NOT move walls')

    const declutterPrompt = buildDecor360LayerPrompt({
      room,
      style: 'vacant_declutter',
      lighting: 'daylight',
    })
    expect(declutterPrompt).toContain('VIRTUAL DECLUTTER DIRECTIVE')
    expect(getPropertyStyleTier('vacant_declutter')).toBe('declutter')
    expect(getPropertyStyleTier('chefs_remodel')).toBe('remodel_concept')
  })
})

describe('True-Space 360° — Reality-First Player, Campaign Fix & Route Guardrails', () => {
  it('opens True-Space 360° rooms directly in Reality-First As-Is 360° mode with inline Decor Strip and AB 723 Source Photos button', () => {
    const room: PropertyRoom = {
      ...createDefaultRoom({
        id: 'room-true-living',
        name: 'Sunlit Living Room',
        roomType: 'living',
        orderIndex: 0,
      }),
      panorama360Url: 'https://cdn.example.com/living-as-is-360.webp',
      room360: {
        captureMode: 'four_photo_nb3',
        asIsMasterUrl: 'https://cdn.example.com/living-as-is-360.webp',
        asIsApprovedAt: '2026-12-19T00:00:00.000Z',
        seamHealed: true,
        seamL1Delta: 3.1,
        decorLayers: [
          {
            id: 'layer-as-is',
            style: 'as_is',
            lighting: 'daylight',
            tier: 'as_is',
            label: 'Real Room (As-Is)',
            panoramaUrl: 'https://cdn.example.com/living-as-is-360.webp',
            seamHealed: true,
            isVirtuallyModified: false,
            disclosureLabel: getDefaultDisclosureForTier('as_is'),
            generatedAt: '2026-12-19T00:00:00.000Z',
          },
          {
            id: 'layer-declutter',
            style: 'vacant_declutter',
            lighting: 'daylight',
            tier: 'declutter',
            label: 'Virtual Declutter (Empty)',
            panoramaUrl: 'https://cdn.example.com/living-declutter-360.webp',
            seamHealed: true,
            isVirtuallyModified: true,
            disclosureLabel: getDefaultDisclosureForTier('declutter'),
            generatedAt: '2026-12-19T00:00:00.000Z',
          },
          {
            id: 'layer-japandi',
            style: 'japandi_zen',
            lighting: 'daylight',
            tier: 'virtual_staging',
            label: 'Organic Japandi',
            panoramaUrl: 'https://cdn.example.com/living-japandi-360.webp',
            seamHealed: true,
            isVirtuallyModified: true,
            disclosureLabel: getDefaultDisclosureForTier('virtual_staging'),
            generatedAt: '2026-12-19T00:00:00.000Z',
          },
        ],
        hotspots: [
          {
            id: 'portal-kitchen',
            type: 'portal',
            yawDeg: 90,
            pitchDeg: -5,
            label: 'Enter Kitchen',
            targetRoomId: 'room-kitchen',
          },
        ],
      },
    }
    room.perspectives.N.originalImageUrl = 'https://cdn.example.com/orig-n.jpg'
    room.perspectives.E.originalImageUrl = 'https://cdn.example.com/orig-e.jpg'
    room.perspectives.S.originalImageUrl = 'https://cdn.example.com/orig-s.jpg'
    room.perspectives.W.originalImageUrl = 'https://cdn.example.com/orig-w.jpg'

    const resolvedAsIs = resolveRoom360ActiveLayer(room, { style: 'as_is' })
    expect(resolvedAsIs.isOriginal).toBe(true)
    expect(resolvedAsIs.panoramaUrl).toBe('https://cdn.example.com/living-as-is-360.webp')

    const resolvedJapandi = resolveRoom360ActiveLayer(room, { style: 'japandi_zen' })
    expect(resolvedJapandi.isOriginal).toBe(false)
    expect(resolvedJapandi.panoramaUrl).toBe('https://cdn.example.com/living-japandi-360.webp')
    expect(resolvedJapandi.asIsPanoramaUrl).toBe('https://cdn.example.com/living-as-is-360.webp')

    const tour: PropertyTourDTO = {
      id: 'tour-true-space-1',
      userId: 'user-1',
      producerProfileId: null,
      slug: 'oak-ridge-residence',
      title: '124 Oak Ridge Residence',
      propertyAddress: '124 Oak Ridge Dr, Austin, TX',
      propertySpecs: {
        priceUsd: 985000,
        beds: 4,
        baths: 3,
        sqft: 2850,
        complianceMode: 'mls_strict',
      },
      status: 'published',
      hostingTier: 'standard',
      monthlyHostingCredits: 150,
      publishedAt: '2026-12-19T00:00:00.000Z',
      hostingRenewedAt: null,
      branding: {
        agencyName: 'Oak & Stone White-Label Media',
        primaryColor: '#06b6d4',
        hideSceneFlowBranding: true,
      },
      defaultRoomId: room.id,
      availableStyles: ['as_is', 'vacant_declutter', 'japandi_zen'],
      availableLighting: ['daylight'],
      availableLifestyles: ['architectural'],
      rooms: [room],
      viewCount: 0,
      leadCount: 0,
      totalGenerationCredits: 180,
      createdAt: '2026-12-19T00:00:00.000Z',
      updatedAt: '2026-12-19T00:00:00.000Z',
    }

    const html = renderToStaticMarkup(
      React.createElement(InteractivePropertyPlayer, { tour, embeddedInPage: true })
    )

    expect(html).toContain('data-testid="stage-360-orbiter"')
    expect(html).toContain('Verified Real Capture · 360° As-Is')
    expect(html).toContain('data-testid="inspect-source-photos-btn"')
    expect(html).toContain('4 Source Photos')
    expect(html).toContain('data-testid="decor-360-strip"')
    expect(html).toContain('data-testid="decor-360-pill-as_is"')
    expect(html).toContain('data-testid="decor-360-pill-vacant_declutter"')
    expect(html).toContain('data-testid="decor-360-pill-japandi_zen"')
    expect(html).toContain('data-testid="hotspot-360-portal-kitchen"')
  })

  it('wires the Flagship True-Space 360° showcase on /for/real-estate with valid Room360Viewer props and enforces route-level maxDuration on True-Space 360° APIs', () => {
    const verticalSrc = readRepo('src/components/marketing/RealEstateVerticalPage.tsx')
    expect(verticalSrc).toContain('FLAGSHIP_SHOWCASE_MANIFEST')
    expect(verticalSrc).toContain('href="/tour/flagship"')
    expect(verticalSrc).toContain('panoramaUrl={activePanoramaUrl}')
    expect(verticalSrc).toContain('comparePanoramaUrl={isShowingModified ? activeAsIsUrl : null}')
    expect(verticalSrc).toContain('compareMode={effectiveCompareActive}')
    expect(verticalSrc).toContain('compareLeftLabel=')
    expect(verticalSrc).toContain('compareRightLabel=')
    expect(verticalSrc).toContain('roomName={')
    expect(verticalSrc).toContain('data-testid="real-estate-flagship-decor-bar"')
    expect(verticalSrc).toContain('data-testid="real-estate-flagship-compare-btn"')
    expect(verticalSrc).not.toContain('compareActive={')
    expect(verticalSrc).not.toContain('imageUrl={')
    expect(verticalSrc).not.toContain('heightClass=')

    const studioSrc = readRepo('src/app/dashboard/property-tours/[tourId]/page.tsx')
    expect(studioSrc).toContain('TrueSpace360RoomPanel')
    expect(studioSrc).toContain('brand-compliance-mode')

    const routes = [
      'src/app/api/property-tours/[tourId]/rooms/[roomId]/synthesize-360/route.ts',
      'src/app/api/property-tours/[tourId]/rooms/[roomId]/generate-decor-360/route.ts',
      'src/app/api/property-tours/[tourId]/rooms/[roomId]/generate-narration/route.ts',
      'src/app/api/property-tours/[tourId]/compliance-pack/route.ts',
      'src/app/api/property-tours/[tourId]/upload-photo/route.ts',
      'src/app/api/property-tours/intake/extract/route.ts',
    ]
    for (const rel of routes) {
      const src = readRepo(rel)
      expect(src, `${rel} must export route-level maxDuration`).toMatch(
        /export\s+const\s+maxDuration\s*=\s*\d+/
      )
    }
  })
})

describe('Flagship Real-Location True-Space 360° Showcase (/tour/flagship)', () => {
  it('routes /tour/flagship & /tour/willow-creek-flagship without breaking /tour/demo and serves 4 complete MLS-compliant True-Space 360° rooms', () => {
    expect(isFlagshipTourSlug('flagship')).toBe(true)
    expect(isFlagshipTourSlug('willow-creek-flagship')).toBe(true)
    expect(isFlagshipTourSlug('demo')).toBe(false)
    expect(isPublicDemoTourSlug('flagship')).toBe(true)
    expect(isPublicDemoTourSlug('demo')).toBe(true)

    // Existing Malibu PoC remains 100% untouched
    const malibuDemo = buildPublicDemoPropertyTourDTO('demo')
    expect(malibuDemo.id).toBe('public-demo-malibu-742')

    const flagship = buildPublicDemoPropertyTourDTO('flagship')
    expect(flagship.id).toBe('public-flagship-willow-creek-2840')
    expect(flagship.status).toBe('published')
    expect(flagship.propertySpecs?.complianceMode).toBe('mls_strict')
    expect(flagship.rooms.map((r) => r.id)).toEqual([
      'flagship-living',
      'flagship-kitchen',
      'flagship-primary-suite',
      'flagship-courtyard',
    ])

    const roomIds = new Set(flagship.rooms.map((r) => r.id))
    for (const room of flagship.rooms) {
      // Every room has 4 unedited AB 723 source photos + verified As-Is 360° Master on Vercel Blob
      expect(getRoomSourcePhotos(room)).toHaveLength(4)
      expect(room.room360?.asIsMasterUrl).toMatch(/^https:\/\/.*blob\.vercel-storage\.com\//)
      expect(room.room360?.decorLayers.length).toBeGreaterThanOrEqual(3)

      for (const layer of room.room360?.decorLayers ?? []) {
        expect(layer.panoramaUrl).toMatch(/^https:\/\/.*blob\.vercel-storage\.com\//)
      }

      // Every doorway portal targets a valid room in the Flagship tour
      const portals = (room.room360?.hotspots ?? []).filter((h) => h.type === 'portal')
      expect(portals.length).toBeGreaterThanOrEqual(1)
      for (const portal of portals) {
        expect(portal.targetRoomId && roomIds.has(portal.targetRoomId)).toBe(true)
      }

      // All 4 studio Chirp 3 HD multilingual narration tracks are wired & preserved across As-Is and decor toggles
      for (const lang of ['en', 'es', 'ja', 'th'] as const) {
        const audioUrl = room.narrationByLanguage?.[lang]?.audioUrl
        expect(audioUrl, `Missing ${lang} audio for ${room.id}`).toMatch(
          /^https:\/\/.*blob\.vercel-storage\.com\//
        )

        const asIsNarration = resolveViewNarration({
          room,
          direction: 'N',
          style: 'as_is',
          lighting: 'daylight',
          event: 'none',
          addition: 'none',
          quickViewOriginal: false,
          guideMode: 'narration',
          language: lang,
          captionsEnabled: true,
        })
        expect(asIsNarration?.audioUrl).toBe(audioUrl)

        const stagedLayer = room.room360?.decorLayers.find((l) => l.style !== 'as_is')
        if (stagedLayer) {
          const stagedNarration = resolveViewNarration({
            room,
            direction: 'N',
            style: stagedLayer.style,
            lighting: stagedLayer.lighting,
            event: 'none',
            addition: 'none',
            quickViewOriginal: false,
            styleExplicitlySelected: true,
            guideMode: 'narration',
            language: lang,
            captionsEnabled: true,
          })
          expect(stagedNarration?.audioUrl).toBe(audioUrl)
        }
      }
    }

    // SSR smoke check: opens directly in Reality-First True-Space 360° mode
    const html = renderToStaticMarkup(
      React.createElement(InteractivePropertyPlayer, { tour: flagship, embeddedInPage: true })
    )
    expect(html).toContain('2840 Willow Creek Terrace')
    expect(html).toContain('data-testid="stage-360-orbiter"')
    expect(html).toContain('data-testid="decor-360-strip"')
    expect(html).toContain('data-testid="inspect-source-photos-btn"')
    expect(html).toContain('Verified Real Capture · 360° As-Is')
  })
})

describe('Composable True-Space 360° Tour Pricing Engine & Interactive Calculator ($150K Condo → $10M Estate)', () => {
  it('computes exact SceneCredit & USD compute across all 4 market presets from $150K condo to $10M estate', () => {
    const byId = Object.fromEntries(TOUR_PRICING_PRESETS.map((p) => [p.id, p]))

    // 1. $150K–$350K 4-room Condo: 4*60 + 4*2*30 + 0 + 4*1*10 = 520 cr ($5.20)
    const condo = calculatePropertyTourQuote(byId.condo_starter.config)
    expect(condo.totalCredits).toBe(520)
    expect(condo.computeUsd).toBe(5.2)
    expect(condo.featuredAgentVideoRooms).toBe(0)
    expect(condo.savingsVsTraditionalPct).toBeGreaterThanOrEqual(95)
    expect(matchTourPricingPreset(condo.config)).toBe('condo_starter')

    // 2. $400K–$1.5M Single-Family Home: 6*60 + 6*2*30 + 4*30 + 6*2*10 + 120 = 1,080 cr ($10.80)
    const family = calculatePropertyTourQuote(byId.family_home.config)
    expect(family.totalCredits).toBe(1080)
    expect(family.computeUsd).toBe(10.8)
    expect(family.totalCredits).toBeGreaterThan(condo.totalCredits)

    // 3. $1.5M–$4M Architectural Residence: 6*60 + 6*3*30 + 6*30 + 6*4*10 + 120 + 2*150 = 1,740 cr ($17.40)
    const arch = calculatePropertyTourQuote(byId.architectural_residence.config)
    expect(arch.totalCredits).toBe(1740)
    expect(arch.computeUsd).toBe(17.4)

    // 4. $4M–$10M+ Luxury Estate: 10*60 + 10*3*30 + 10*30 + 10*4*10 + (120 + 4*150) + 4*150 = 3,520 cr ($35.20)
    const estate = calculatePropertyTourQuote(byId.luxury_estate.config)
    expect(estate.featuredAgentVideoRooms).toBe(4)
    expect(estate.totalCredits).toBe(3520)
    expect(estate.computeUsd).toBe(35.2)
    expect(estate.lineItems.reduce((sum, l) => sum + l.credits, 0)).toBe(estate.totalCredits)
  })

  it('scales monotonically across every dimension, clamps invalid bounds, and scaffolds matching rooms', () => {
    const clampedLow = normalizeTourPricingConfig({
      roomCount: -5,
      decorLayersPerRoom: -2,
      deepDiveCount: -1,
      languageCount: 0,
      motionClipCount: -3,
    })
    expect(clampedLow.roomCount).toBe(1)
    expect(clampedLow.decorLayersPerRoom).toBe(0)
    expect(clampedLow.deepDiveCount).toBe(0)
    expect(clampedLow.languageCount).toBe(1)
    expect(clampedLow.motionClipCount).toBe(0)

    const base = calculatePropertyTourQuote({
      roomCount: 4,
      decorLayersPerRoom: 1,
      deepDiveCount: 0,
      languageCount: 1,
      agentWalkthrough: 'none',
      motionClipCount: 0,
    })
    const plusDeepDive = calculatePropertyTourQuote({ ...base.config, deepDiveCount: 2 })
    const plusLang = calculatePropertyTourQuote({ ...base.config, languageCount: 3 })
    const plusVoice = calculatePropertyTourQuote({ ...base.config, agentWalkthrough: 'voice_clone' })
    const plusVideoPip = calculatePropertyTourQuote({ ...base.config, agentWalkthrough: 'video_pip' })

    expect(plusDeepDive.totalCredits - base.totalCredits).toBe(
      2 * TOUR_PRICING_UNIT_CREDITS.deepDiveHighlight
    )
    expect(plusLang.totalCredits - base.totalCredits).toBe(
      4 * 2 * TOUR_PRICING_UNIT_CREDITS.narrationPerRoomPerLanguage
    )
    expect(plusVoice.totalCredits - base.totalCredits).toBe(
      TOUR_PRICING_UNIT_CREDITS.agentVoiceCloneFlat
    )
    expect(plusVideoPip.totalCredits).toBeGreaterThan(plusVoice.totalCredits)

    // Auto-scaffolding 4-room condo yields core condo spaces
    const condoRooms = buildInitialRoomsForCount(4, 'condo')
    expect(condoRooms).toHaveLength(4)
    expect(condoRooms.map((r) => r.roomType)).toEqual([
      'living',
      'kitchen',
      'primary_suite',
      'backyard_pool',
    ])
    expect(buildInitialRoomsForCount(10, 'estate')).toHaveLength(10)
  })

  it('renders marketing & compact TourPricingCalculator cleanly and wires calculator across /for/real-estate, /property-tours, and Studio create flow', () => {
    const marketingHtml = renderToStaticMarkup(
      React.createElement(TourPricingCalculator, { variant: 'marketing' })
    )
    expect(marketingHtml).toContain('data-testid="tour-pricing-calculator"')
    expect(marketingHtml).toContain('$5.20')
    expect(marketingHtml).toContain('520 SceneCredits')
    expect(marketingHtml).toContain('$150K Condo')
    expect(marketingHtml).toContain('$10M Estate')

    const compactHtml = renderToStaticMarkup(
      React.createElement(TourPricingCalculator, { variant: 'compact' })
    )
    expect(compactHtml).toContain('data-testid="tour-pricing-calculator-compact"')
    expect(compactHtml).toContain('4 rooms auto-scaffolded')

    expect(readRepo('src/components/marketing/RealEstateVerticalPage.tsx')).toContain(
      '<TourPricingCalculator'
    )
    expect(readRepo('src/app/property-tours/page.tsx')).toContain('<TourPricingCalculator')
    expect(readRepo('src/app/dashboard/property-tours/page.tsx')).toContain(
      'initialScope: newTourScope'
    )
    expect(readRepo('src/app/api/property-tours/route.ts')).toContain('buildInitialRoomsForCount')
  })
})

describe('Automated 360° Tour Intake Wizard — MLS Extraction, Blueprint Builder & Wiring', () => {
  it('deterministically parses $185K Condo, $725K Family Home, and $4.5M Estate MLS copy into right-sized rooms & presets', () => {
    const condo = parseMlsListingDeterministic(SAMPLE_MLS_LISTINGS[0].text)
    expect(condo.propertySpecs.priceUsd).toBe(185000)
    expect(condo.propertySpecs.beds).toBe(2)
    expect(condo.propertySpecs.baths).toBe(2)
    expect(condo.propertySpecs.sqft).toBe(1040)
    expect(condo.propertySpecs.propertyType).toBe('Condominium')
    expect(condo.propertyAddress).toContain('412 Maple Grove Ave')
    expect(condo.recommendedPresetId).toBe('condo_starter')
    expect(condo.rooms.length).toBeGreaterThanOrEqual(4)
    expect(condo.rooms.some((r) => r.name === 'Private Balcony')).toBe(true)

    const family = parseMlsListingDeterministic(SAMPLE_MLS_LISTINGS[1].text)
    expect(family.propertySpecs.priceUsd).toBe(725000)
    expect(family.propertySpecs.beds).toBe(4)
    expect(family.recommendedPresetId).toBe('family_home')
    expect(family.rooms.length).toBeGreaterThanOrEqual(5)
    expect(family.deepDiveHighlights.length).toBeGreaterThanOrEqual(2)

    const estate = parseMlsListingDeterministic(SAMPLE_MLS_LISTINGS[2].text)
    expect(estate.propertySpecs.priceUsd).toBe(4500000)
    expect(estate.propertySpecs.beds).toBe(5)
    expect(estate.propertySpecs.baths).toBe(5.5)
    expect(estate.recommendedPresetId).toBe('luxury_estate')
    expect(estate.rooms.length).toBeGreaterThanOrEqual(6)
  })

  it('builds eye-level PropertyRoom blueprints with sequential 3D doorway portals, deep-dives & EN narration drafts', () => {
    const condo = parseMlsListingDeterministic(SAMPLE_MLS_LISTINGS[0].text)
    const blueprints = buildTourRoomBlueprintsFromIntake({
      rooms: condo.rooms,
      deepDiveHighlights: condo.deepDiveHighlights.map((d) => ({ ...d, enabled: true })),
      idPrefix: 'condo',
    })

    expect(blueprints).toHaveLength(condo.rooms.length)
    expect(blueprints[0].room360?.tourKeyframes?.[0]?.fov).toBe(60)
    expect(blueprints[0].room360?.tourKeyframes?.[0]?.pitchDeg).toBe(-3)
    expect(blueprints[0].narrationByLanguage?.en?.script).toContain(condo.rooms[0].name)

    // Adjacent rooms are auto-linked via 3D doorway portals
    const firstPortals = (blueprints[0].room360?.hotspots ?? []).filter((h) => h.type === 'portal')
    expect(firstPortals.some((p) => p.targetRoomId === blueprints[1].id)).toBe(true)
    const secondPortals = (blueprints[1].room360?.hotspots ?? []).filter((h) => h.type === 'portal')
    expect(secondPortals.some((p) => p.targetRoomId === blueprints[0].id)).toBe(true)

    // Verify full Intake page + Studio dashboard + API wiring
    expect(readRepo('src/app/dashboard/property-tours/intake/page.tsx')).toContain(
      '<AutomatedTourIntakeWizard'
    )
    expect(readRepo('src/app/dashboard/property-tours/page.tsx')).toContain(
      'href="/dashboard/property-tours/intake"'
    )
    expect(readRepo('src/components/property-tours/AutomatedTourIntakeWizard.tsx')).toContain(
      '/api/property-tours/intake/extract'
    )
    expect(readRepo('src/components/property-tours/AutomatedTourIntakeWizard.tsx')).toContain(
      '/generate-narration'
    )
    expect(readRepo('src/app/api/property-tours/route.ts')).toContain(
      'buildTourRoomBlueprintsFromIntake'
    )

    // Client-bundle safety guardrail: browser-imported tour modules must NEVER pull Node/Vertex SDKs
    const clientSafeModules = [
      'src/lib/propertyTours/tourIntakeExtractor.ts',
      'src/lib/propertyTours/tourPricingCalculator.ts',
      'src/lib/propertyTours/condoShowcase.ts',
      'src/lib/propertyTours/flagshipShowcase.ts',
      'src/components/property-tours/AutomatedTourIntakeWizard.tsx',
      'src/components/property-tours/TourPricingCalculator.tsx',
    ]
    for (const rel of clientSafeModules) {
      const src = readRepo(rel)
      expect(src, `${rel} must not import server-only Vertex/Google/Node SDKs`).not.toMatch(
        /@\/lib\/vertexai|@google-cloud\/|google-auth-library|from ['"]sharp['"]|from ['"]@vercel\/blob['"]|node:fs|child_process/
      )
    }
  })
})

describe('$185K 4-Room Urban Condo True-Space 360° Showcase (/tour/condo)', () => {
  it('routes /tour/condo & /tour/maple-grove-condo cleanly and serves all 4 MLS-compliant rooms with 520-credit compute profile', () => {
    expect(isCondoTourSlug('condo')).toBe(true)
    expect(isCondoTourSlug('maple-grove-condo')).toBe(true)
    expect(isCondoTourSlug('flagship')).toBe(false)
    expect(isPublicDemoTourSlug('condo')).toBe(true)

    const condo = buildPublicDemoPropertyTourDTO('condo')
    expect(condo.id).toBe('public-condo-maple-grove-304')
    expect(condo.status).toBe('published')
    expect(condo.propertySpecs?.priceUsd).toBe(185000)
    expect(condo.propertySpecs?.complianceMode).toBe('mls_strict')
    expect(condo.totalGenerationCredits).toBe(520)
    expect(condo.rooms.map((r) => r.id)).toEqual([
      'condo-living',
      'condo-kitchen',
      'condo-primary',
      'condo-balcony',
    ])

    const roomIds = new Set(condo.rooms.map((r) => r.id))
    for (const room of condo.rooms) {
      expect(getRoomSourcePhotos(room)).toHaveLength(4)
      expect(room.room360?.asIsMasterUrl).toMatch(/^https:\/\/.*blob\.vercel-storage\.com\//)
      expect(room.room360?.decorLayers.length).toBeGreaterThanOrEqual(3)

      for (const layer of room.room360?.decorLayers ?? []) {
        expect(layer.panoramaUrl).toMatch(/^https:\/\/.*blob\.vercel-storage\.com\//)
      }

      const portals = (room.room360?.hotspots ?? []).filter((h) => h.type === 'portal')
      expect(portals.length).toBeGreaterThanOrEqual(1)
      for (const portal of portals) {
        expect(portal.targetRoomId && roomIds.has(portal.targetRoomId)).toBe(true)
      }

      for (const lang of ['en', 'es', 'ja', 'th'] as const) {
        const audioUrl = room.narrationByLanguage?.[lang]?.audioUrl
        expect(audioUrl, `Missing ${lang} audio for ${room.id}`).toMatch(
          /^https:\/\/.*blob\.vercel-storage\.com\//
        )
      }
    }

    const html = renderToStaticMarkup(
      React.createElement(InteractivePropertyPlayer, { tour: condo, embeddedInPage: true })
    )
    expect(html).toContain('412 Maple Grove Ave #304')
    expect(html).toContain('data-testid="stage-360-orbiter"')
    expect(html).toContain('data-testid="decor-360-strip"')
    expect(html).toContain('data-testid="inspect-source-photos-btn"')
    expect(html).toContain('Verified Real Capture · 360° As-Is')
  })

  it('localizes all True-Space 360° UI chrome, room names, perspectives, decor pills, tenure & doorway portals across ES / JA / TH with zero English leaks', () => {
    const condo = buildPublicDemoPropertyTourDTO('condo')
    const flagship = buildPublicDemoPropertyTourDTO('flagship')

    for (const lang of ['es', 'ja', 'th'] as const) {
      const strings = getPlayerStrings(lang)
      expect(strings.stage.verified360AsIs).not.toContain('Verified Real Capture')
      expect(strings.stage.sourcePhotosFull).not.toContain('Source Photos')
      expect(strings.stage.decor360Prefix).not.toContain('360° Decor')
      expect(strings.stage.mode360Live).not.toContain('360° Live')
      expect(strings.stage.compare360BeforeAfter).not.toContain('Before/After')
      expect(localizeTenureLabel('Condominium', lang)).not.toBe('Condominium')
      expect(localizeTenureLabel('Fee Simple', lang)).not.toBe('Fee Simple')

      for (const tour of [condo, flagship]) {
        for (const room of tour.rooms) {
          expect(strings.demoRoomNames[room.id], `Missing ${lang} room name for ${room.id}`).toBeTruthy()
          expect(strings.demoRoomNames[room.id]).not.toBe(room.name)
          for (const dir of ['N', 'E', 'S', 'W'] as const) {
            expect(
              strings.demoPerspectiveLabels[room.id]?.[dir],
              `Missing ${lang} ${dir} perspective label for ${room.id}`
            ).toBeTruthy()
          }
          for (const layer of room.room360?.decorLayers ?? []) {
            const locLabel = localize360DecorLayerLabel(layer, lang)
            expect(locLabel).toBeTruthy()
            expect(locLabel).not.toMatch(/Real Room|Virtual Declutter|Bright Modern Condo|Scandinavian Clean|Cozy Café Balcony/i)
            const locDisc = localize360DisclosureLabel(layer, lang)
            expect(locDisc).toBeTruthy()
            expect(locDisc).not.toMatch(/Virtually Staged|Verified Real Capture/i)
          }
          for (const hs of room.room360?.hotspots ?? []) {
            const locHs = localize360HotspotLabel(hs, lang)
            expect(locHs).toBeTruthy()
            expect(locHs).not.toBe(hs.label)
          }
        }
      }

      const condoHtml = renderToStaticMarkup(
        React.createElement(InteractivePropertyPlayer, {
          tour: condo,
          embeddedInPage: true,
          initialLanguage: lang,
        })
      )
      expect(condoHtml).not.toContain('Verified Real Capture · 360° As-Is')
      expect(condoHtml).not.toContain('Source Photos')
      expect(condoHtml).not.toContain('360° Decor:')
      expect(condoHtml).not.toContain('Real Room (As-Is)')
      expect(condoHtml).not.toContain('Virtual Declutter (Empty)')
      expect(condoHtml).not.toContain('Bright Modern Condo')
      expect(condoHtml).not.toContain('360° Live')
      expect(condoHtml).not.toContain('Step Out: Private Covered Balcony')
      expect(condoHtml).toContain(strings.stage.verified360AsIs)
      expect(condoHtml).toContain(strings.stage.decor360Prefix)
      expect(condoHtml).toContain(strings.demoRoomNames['condo-living'])

      const guideTrack = resolveViewNarration({
        room: condo.rooms[0],
        direction: 'N',
        style: 'as_is',
        event: 'none',
        addition: 'none',
        quickViewOriginal: false,
        guideMode: 'narration',
        language: lang,
        captionsEnabled: true,
      })
      expect(guideTrack?.viewContextLabel).toContain(strings.demoRoomNames['condo-living'])
      expect(guideTrack?.viewContextLabel).not.toContain('Open Living Room')
    }
  })

  it('unifies True-Space 360° + Living Experience Veo motion clips + Community deep-dives across both /tour/condo and /tour/flagship, and consolidates /tour/demo cleanly', () => {
    const condo = buildPublicDemoPropertyTourDTO('condo')
    const flagship = buildPublicDemoPropertyTourDTO('flagship')

    const condoLivingClips = condo.rooms.flatMap((r) => r.room360?.livingExperiences ?? [])
    const flagshipLivingClips = flagship.rooms.flatMap((r) => r.room360?.livingExperiences ?? [])
    expect(condoLivingClips.length).toBeGreaterThanOrEqual(2)
    expect(flagshipLivingClips.length).toBeGreaterThanOrEqual(4)

    for (const clip of [...condoLivingClips, ...flagshipLivingClips]) {
      expect(clip.videoUrl).toMatch(/^https:\/\/.*blob\.vercel-storage\.com\/.*\.mp4/)
      for (const lang of ['en', 'es', 'ja', 'th'] as const) {
        expect(localize360LivingExperienceLabel(clip, lang)).toBeTruthy()
      }
    }

    // Both consolidated showcases include Community / Neighborhood deep-dive chapters
    expect(condo.rooms.some((r) => (r.highlights ?? []).some((h) => h.category === 'neighborhood'))).toBe(true)
    expect(flagship.rooms.some((r) => (r.highlights ?? []).some((h) => h.category === 'neighborhood'))).toBe(true)

    // Player renders localized Living Motion pills inline in ES/JA/TH with zero English leaks
    for (const lang of ['es', 'ja', 'th'] as const) {
      const strings = getPlayerStrings(lang)
      const html = renderToStaticMarkup(
        React.createElement(InteractivePropertyPlayer, {
          tour: flagship,
          embeddedInPage: true,
          initialLanguage: lang,
        })
      )
      expect(html).toContain(strings.stage.livingMotionPrefix)
      expect(html).toContain('data-testid="living-360-pill-flagship-living-family-gathering"')
      expect(html).not.toContain('Living Motion:')
      expect(html).not.toContain('Family Gathering')
    }

    // Legacy /tour/demo redirects cleanly onto /tour/flagship
    const tourPageSrc = readRepo('src/app/tour/[slug]/page.tsx')
    expect(tourPageSrc).toContain("redirect(`/tour/flagship${suffix}`)")

    // Living Experience video overlay uses valid Tailwind z-[18] (> stage-360-orbiter z-10) and swaps top-left disclosure pill
    const playerSrc = readRepo('src/components/property-tours/InteractivePropertyPlayer.tsx')
    expect(playerSrc).toContain('data-testid="living-360-video-overlay"')
    expect(playerSrc).toContain('className="absolute inset-0 z-[18] bg-slate-950"')
    expect(playerSrc).not.toContain('z-15')
    expect(playerSrc).toContain('data-testid="living-360-top-disclosure-pill"')
  })

  it('non-destructively merges Blueprint/Production Stage Living Experience videos & Community spaces back into an existing True-Space 360° tour', () => {
    const existingCondo = buildPublicDemoPropertyTourDTO('condo')
    const compiledFromStudio = compileSceneFlowProjectToPropertyTour({
      projectId: 'proj-re-15min',
      title: '412 Maple Grove Ave #304 — 15-Min Video',
      script: {
        scenes: [
          {
            heading: 'INT. OPEN LIVING ROOM & DINING ALCOVE - TWILIGHT [ROOM: Open Living Room & Dining Alcove] [WALL: N] [EVENT: cocktail_party]',
            description: 'Evening friends cocktail gathering inside the sunlit condo living room.',
            imageUrl: 'https://example.com/party-frame.jpg',
            videoUrl: 'https://example.com/party-clip.mp4',
          },
          {
            heading: 'EXT. WALKABLE NEIGHBORHOOD PARK - DAY [ROOM: Walkable Community & Parks] [WALL: N]',
            description: 'Local neighborhood cafés and parks.',
            imageUrl: 'https://example.com/park-frame.jpg',
            videoUrl: 'https://example.com/park-clip.mp4',
          },
        ],
      },
      deliveryMode: 'full_motion_video',
    })

    const merged = mergeCompiledProjectIntoExistingTour(existingCondo, compiledFromStudio.tour, {
      linkedBlueprintProjectId: 'proj-re-15min',
      masterSocialVideoUrl: 'https://example.com/condo-15min-youtube-master.mp4',
    })

    // Existing 360° panoramas, decor layers & portals remain 100% intact
    expect(merged.tour.rooms[0].room360?.asIsMasterUrl).toBe(existingCondo.rooms[0].room360?.asIsMasterUrl)
    expect(merged.tour.rooms[0].room360?.decorLayers).toHaveLength(
      existingCondo.rooms[0].room360!.decorLayers.length
    )
    expect(merged.tour.rooms[0].room360?.hotspots).toHaveLength(
      existingCondo.rooms[0].room360!.hotspots.length
    )
    // Newly rendered cocktail party Living Experience video clip is attached cleanly!
    expect(merged.attachedLivingClips).toBeGreaterThanOrEqual(1)
    expect(
      merged.tour.rooms[0].room360?.livingExperiences?.some(
        (e) => e.videoUrl === 'https://example.com/party-clip.mp4'
      )
    ).toBe(true)
    expect(merged.tour.propertySpecs?.linkedBlueprintProjectId).toBe('proj-re-15min')
    expect(merged.tour.propertySpecs?.masterSocialVideoUrl).toBe(
      'https://example.com/condo-15min-youtube-master.mp4'
    )

    // Launch Blueprint API & Studio UI buttons exist
    expect(fs.existsSync(path.join(ROOT, 'src/app/api/property-tours/[tourId]/launch-blueprint/route.ts'))).toBe(true)
    expect(readRepo('src/app/dashboard/property-tours/[tourId]/page.tsx')).toContain(
      'launch-blueprint-production-btn'
    )
    expect(readRepo('src/components/property-tours/AutomatedTourIntakeWizard.tsx')).toContain(
      'intake-launch-blueprint-btn'
    )
  })

  it('surfaces White-Label VSPs & Real Estate 360° + Living Tours directly on the main landing page', () => {
    const landingClient = readRepo('src/app/LandingPageClient.tsx')
    const header = readRepo('src/app/components/Header.tsx')
    const identityStrip = readRepo('src/components/landing/PerspectiveIdentityStrip.tsx')
    const footer = readRepo('src/app/components/Footer.tsx')

    expect(landingClient).toContain("useState<MonetizeTrackFilter>('whitelabel')")
    expect(header).toContain("'/for/real-estate'")
    expect(identityStrip).toContain('href="/for/real-estate"')
    expect(footer).toContain("href: '/for/real-estate'")
    expect(footer).toContain("href: '/tour/condo'")
  })
})

describe('Tier 1 & Tier 2 Global Real Estate Revenue Engine (10 Features · 11 Languages · MLS Unbranded)', () => {
  it('outputs dual Branded + Unbranded MLS URLs and maintains the Global Portal Compatibility Matrix', () => {
    const urls = buildPropertyTourUrls('flagship', 'https://www.sceneflowai.studio')
    expect(urls.shareUrl).toBe('https://www.sceneflowai.studio/tour/flagship')
    expect(urls.unbrandedUrl).toBe('https://www.sceneflowai.studio/tour/flagship?unbranded=1')
    expect(urls.embedUrl).toBe('https://www.sceneflowai.studio/tour/flagship?embed=1')
    expect(urls.unbrandedEmbedUrl).toBe(
      'https://www.sceneflowai.studio/tour/flagship?embed=1&unbranded=1'
    )
    expect(urls.unbrandedIframeCode).toContain('?embed=1&unbranded=1')

    expect(GLOBAL_PORTAL_COMPATIBILITY_MATRIX.length).toBeGreaterThanOrEqual(7)
    const zillow = GLOBAL_PORTAL_COMPATIBILITY_MATRIX.find((p) => p.platform.includes('Zillow'))
    expect(zillow?.recommendedLinkMode).toBe('unbranded')
    const rightmove = GLOBAL_PORTAL_COMPATIBILITY_MATRIX.find((p) =>
      p.platform.includes('Rightmove')
    )
    expect(rightmove?.tour360Support).toBe('yes_direct')
  })

  it('strips agency/agent/contact/lead-capture/concierge/SceneFlow branding in MLS ?unbranded=1 mode while keeping 360°, Floor Plan & Neighborhood tools active', () => {
    const condo = buildPublicDemoPropertyTourDTO('condo')

    const brandedHtml = renderToStaticMarkup(
      React.createElement(InteractivePropertyPlayer, {
        tour: condo,
        embeddedInPage: true,
        unbrandedMode: false,
      })
    )
    expect(brandedHtml).toContain(condo.branding.agencyName)
    expect(brandedHtml).toContain('data-testid="open-concierge-btn"')
    expect(brandedHtml).toContain('data-testid="open-design-room-btn"')
    expect(brandedHtml).toContain('data-testid="open-floorplan-btn"')
    expect(brandedHtml).toContain('data-testid="open-neighborhood-btn"')

    const unbrandedHtml = renderToStaticMarkup(
      React.createElement(InteractivePropertyPlayer, {
        tour: condo,
        embeddedInPage: true,
        unbrandedMode: true,
      })
    )
    expect(unbrandedHtml).toContain('data-testid="unbranded-mls-badge"')
    expect(unbrandedHtml).toContain('data-testid="open-floorplan-btn"')
    expect(unbrandedHtml).toContain('data-testid="open-neighborhood-btn"')
    expect(unbrandedHtml).not.toContain(condo.branding.agencyName)
    if (condo.branding.agentName) {
      expect(unbrandedHtml).not.toContain(condo.branding.agentName)
    }
    expect(unbrandedHtml).not.toContain('data-testid="open-concierge-btn"')
    expect(unbrandedHtml).not.toContain('data-testid="open-design-room-btn"')
    expect(unbrandedHtml).not.toContain('SceneFlow Immersive Tour™')
  })

  it('supports all 11 global buyer languages (EN/ES/JA/TH/ZH/AR/FR/DE/KO/PT/RU), Arabic RTL direction, native currencies/area units & Chirp 3 HD TTS voices', () => {
    expect(ALL_PROPERTY_LANGUAGE_CODES).toEqual([
      'en',
      'es',
      'ja',
      'th',
      'zh',
      'ar',
      'fr',
      'de',
      'ko',
      'pt',
      'ru',
    ])
    expect(isRtlPropertyLanguage('ar')).toBe(true)
    expect(isRtlPropertyLanguage('en')).toBe(false)

    const flagship = buildPublicDemoPropertyTourDTO('flagship')
    expect(flagship.availableLanguages).toEqual(ALL_PROPERTY_LANGUAGE_CODES)

    for (const lang of ALL_PROPERTY_LANGUAGE_CODES) {
      const strings = getPlayerStrings(lang)
      const extras = getPlayerGlobalExtras(lang)
      const unit = DEFAULT_UNIT_BY_LANGUAGE[lang]
      const price = formatLocalizedListingPrice(flagship.propertySpecs, unit)
      const area = formatLocalizedArea(flagship.propertySpecs, unit)
      const voice = CHIRP3_VOICE_BY_LANG[lang]

      expect(strings.dock.tourMenu).toBeTruthy()
      expect(extras.floorPlanBtn).toBeTruthy()
      expect(extras.conciergeBtn).toBeTruthy()
      expect(extras.designMyRoomBtn).toBeTruthy()
      expect(extras.neighborhoodBtn).toBeTruthy()
      expect(price).toBeTruthy()
      expect(area?.value).toBeTruthy()
      expect(voice.name).toContain('Chirp3-HD')
    }

    // Verify Arabic RTL & Mandarin Chinese render cleanly in InteractivePropertyPlayer
    const arHtml = renderToStaticMarkup(
      React.createElement(InteractivePropertyPlayer, {
        tour: flagship,
        embeddedInPage: true,
        initialLanguage: 'ar',
      })
    )
    expect(arHtml).toContain('dir="rtl"')
    expect(arHtml).toContain('AED')
    expect(arHtml).toContain('مخطط الطابق')

    const zhHtml = renderToStaticMarkup(
      React.createElement(InteractivePropertyPlayer, {
        tour: flagship,
        embeddedInPage: true,
        initialLanguage: 'zh',
      })
    )
    expect(zhHtml).toContain('dir="ltr"')
    expect(zhHtml).toContain('¥')
    expect(zhHtml).toContain('平面户型图')
  })

  it('builds deterministic 2D floor plans, pre-populated showcase floor plans & neighborhood profiles, and 9:16 social reels with valid SRT subtitles', () => {
    const condo = buildPublicDemoPropertyTourDTO('condo')
    const flagship = buildPublicDemoPropertyTourDTO('flagship')

    expect(CONDO_SHOWCASE_FLOOR_PLAN.rooms.length).toBeGreaterThanOrEqual(4)
    expect(FLAGSHIP_SHOWCASE_FLOOR_PLAN.rooms.length).toBeGreaterThanOrEqual(4)
    expect(CONDO_NEIGHBORHOOD_PROFILE.places.length).toBeGreaterThanOrEqual(4)
    expect(FLAGSHIP_NEIGHBORHOOD_PROFILE.places.length).toBeGreaterThanOrEqual(4)
    expect(condo.propertySpecs?.floorPlan?.rooms.length).toBeGreaterThanOrEqual(4)
    expect(flagship.propertySpecs?.neighborhoodProfile?.walkScore).toBeGreaterThan(50)

    const generated = buildDeterministicFloorPlan(flagship)
    expect(generated.rooms).toHaveLength(flagship.rooms.length)
    expect(generated.connections.length).toBeGreaterThanOrEqual(1)
    expect(generated.disclosureLabel.toLowerCase()).toContain('illustrative')

    const reelEn = buildSocialReelStoryboard(flagship, {
      language: 'en',
      shareUrl: 'https://sceneflowai.studio/tour/flagship',
    })
    expect(reelEn.aspectRatio).toBe('9:16')
    expect(reelEn.shots.length).toBeGreaterThanOrEqual(4)
    expect(reelEn.totalDurationSec).toBeGreaterThanOrEqual(12)
    expect(reelEn.srtSubtitles).toContain(' --> ')
    expect(reelEn.captionCopy).toContain('https://sceneflowai.studio/tour/flagship')
    expect(reelEn.hashtags.length).toBeGreaterThanOrEqual(3)

    const reelAr = buildSocialReelStoryboard(condo, { language: 'ar' })
    expect(reelAr.language).toBe('ar')
    expect(reelAr.captionCopy).toContain('360°')
  })

  it('ships all 9 new Tier 1 & Tier 2 API routes with route-level maxDuration + Compliance Pack v2 + Marketing Hub 10-feature showcase', () => {
    const newRoutes = [
      'src/app/api/property-tours/[tourId]/rooms/[roomId]/auto-prep-photos/route.ts',
      'src/app/api/property-tours/[tourId]/rooms/[roomId]/generate-living-clip/route.ts',
      'src/app/api/property-tours/[tourId]/generate-floorplan/route.ts',
      'src/app/api/property-tours/[tourId]/enrich-neighborhood/route.ts',
      'src/app/api/property-tours/[tourId]/social-reel/route.ts',
      'src/app/api/property-tours/[tourId]/analytics/route.ts',
      'src/app/api/tour/[slug]/track/route.ts',
      'src/app/api/tour/[slug]/concierge/route.ts',
      'src/app/api/tour/[slug]/design-my-room/route.ts',
    ]
    for (const rel of newRoutes) {
      const fullPath = path.join(ROOT, rel)
      expect(fs.existsSync(fullPath), `${rel} must exist`).toBe(true)
      const src = readRepo(rel)
      expect(src, `${rel} must export route-level maxDuration`).toMatch(
        /export\s+const\s+maxDuration\s*=\s*\d+/
      )
    }

    const compliancePackSrc = readRepo(
      'src/app/api/property-tours/[tourId]/compliance-pack/route.ts'
    )
    expect(compliancePackSrc).toContain('03_AUTO_PREPPED_2D_MLS_PHOTOS')
    expect(compliancePackSrc).toContain('unbrandedUrl')

    const marketingSrc = readRepo('src/components/marketing/RealEstateVerticalPage.tsx')
    expect(marketingSrc).toContain('data-testid="real-estate-10-feature-suite"')
    expect(marketingSrc).toContain('data-testid="global-portal-compatibility-matrix"')
    expect(marketingSrc).toContain('GLOBAL_PORTAL_COMPATIBILITY_MATRIX')
  })
})

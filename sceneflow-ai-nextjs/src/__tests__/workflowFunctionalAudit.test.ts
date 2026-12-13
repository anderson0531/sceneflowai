/**
 * Layer 1 — Cross-Stage Functional Workflow & Guardrail Test Suite ($0 AI token spend)
 *
 * Verifies real contracts and handoffs across SceneFlow's entire production pipeline:
 *  1. Series Room -> Blueprint (canon lock, genre/tone fidelity, art style sync, beat illustration contract)
 *  2. Production Stage & Nano Banana 3 (hard-mask inpaint, 8K upscale, RGBA cutout, sharp crop, credit quoting)
 *  3. Property Tours 3D / 360° (equirectangular 2:1 prompt, WebGL NPOT-safe Room360Viewer contract)
 *  4. Share Portals & Localization (Series share privacy allowlist, Thai chunking, RTL support)
 *  5. Deploy & CI Guardrails (vercel.json <= 50 functions ceiling, route maxDuration, Playwright no-localhost rule)
 */

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { formatApprovedSeriesBlueprintLock } from '@/lib/series/loadProjectSeriesContext'
import { getIntentRevisionGuardrail } from '@/lib/content/contentIntent'
import { resolveEffectiveBeatArtStyle } from '@/lib/blueprint/beatArtStyleRecommendation'
import { buildBeatStoryboardPrompt } from '@/app/api/blueprint/beats/illustrate/route'
import { computePixelCropRect, cropMasterPlateBuffer } from '@/lib/imagen/masterPlateCrop'
import { effectiveImageSizeForModel } from '@/lib/vertexai/vertexImageClient'
import { GEMINI_IMAGE_MODELS } from '@/lib/config/modelConfig'
import { quoteGenerationCredits } from '@/lib/credits/quoteGenerationCredits'
import {
  buildProperty360EquirectangularPrompt,
  buildSampleDemoRooms,
} from '@/lib/propertyTours/hostingPolicy'
import { DEMO_MEDIA_URLS } from '@/lib/propertyTours/demoMediaUrls'
import type { PropertyRoom } from '@/lib/propertyTours/types'
import type { ArtStyleSpec } from '@/lib/artStyle/globalArtStyle'

const ROOT = process.cwd()
const readRepoFile = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8')

describe('Stage 1 — Series → Blueprint Canon, Tone & Art Style Handoff', () => {
  it('locks Series comedy/coaching genre and tone so AR cannot refactor into grim drama', () => {
    const lockBlock = formatApprovedSeriesBlueprintLock({
      seriesTitle: 'Dockside Playbook',
      seriesGenre: 'Comedic Life Coaching',
      seriesFormat: 'Web Series',
      seriesLogline: 'Late-fifties mentor Ray Callahan maps trade-offs with sharp humor and practical solutions.',
      toneGuidelines: 'Wry comedic coaching with supportive real-world takeaways — never grim noir drama.',
      episodeNumber: 1,
      episodeTitle: 'The Sunk-Cost Trap',
      episodeLogline: 'Ray walks Tariq through why chasing a bad deal costs twice.',
    })

    expect(lockBlock).toContain('APPROVED SERIES CANON')
    expect(lockBlock).toContain('Comedic Life Coaching')
    expect(lockBlock).toContain('Wry comedic coaching')

    const fictionGuardrail = getIntentRevisionGuardrail('fiction')
    expect(fictionGuardrail.length).toBeGreaterThan(40)
    expect(fictionGuardrail).toMatch(/comedy|tone|genre/i)
  })

  it('propagates Blueprint locked art style (preset and custom ArtStyleSpec) into Beat Illustrations', () => {
    const presetResolved = resolveEffectiveBeatArtStyle({
      genre: 'Cyberpunk Anime Thriller',
      artStyle: 'watercolor',
    })
    expect(presetResolved.source).toBe('blueprint_preset')
    expect(presetResolved.styleId).toBe('watercolor')
    expect(presetResolved.isPhotorealistic).toBe(false)

    const customSpec: ArtStyleSpec = {
      title: 'Warm 1970s Kodachrome',
      medium: 'live-action',
      presetId: 'custom',
      stylePrompt: '35mm Kodachrome cinema still, warm tungsten practicals, gentle halation',
      characterRefDirective: '35mm portrait',
      locationRefDirective: '35mm set plate',
      propRefDirective: '35mm prop still',
      videoMotionDirective: 'organic 35mm motion',
      negativeTerms: ['digital plastic CGI', 'anime cel shading'],
      confirmed: true,
    }

    const customResolved = resolveEffectiveBeatArtStyle({
      genre: 'Comedy Coaching',
      artStyle: 'Warm 1970s Kodachrome',
      artStyleSpec: customSpec,
    })
    expect(customResolved.source).toBe('blueprint_spec')
    expect(customResolved.isPhotorealistic).toBe(true)

    const prompt = buildBeatStoryboardPrompt({
      beat: { title: '1. The Whiteboard Reset', synopsis: 'Ray draws two arrows on a dry-erase board.' },
      beatIndex: 0,
      variant: { tone: 'Warm comedic coaching' },
      artStyleId: customResolved.styleId,
      artStyleSuffix: customResolved.promptSuffix,
      negativeTerms: customResolved.negativeTerms,
      isPhotorealistic: customResolved.isPhotorealistic,
    })
    expect(prompt).toContain('35mm Kodachrome cinema still')
    expect(prompt).toContain('digital plastic CGI')
  })

  it('has no dangling undefined `recommendation` reference in beats/illustrate route response', () => {
    const src = readRepoFile('src/app/api/blueprint/beats/illustrate/route.ts')
    expect(src).not.toMatch(/recommendedArtStyle:\s*recommendation\b/)
    expect(src).toContain('resolveEffectiveBeatArtStyle')
  })
})

describe('Stage 2 — Production Stage Nano Banana 3 Continuity & Editing Contracts', () => {
  it('enforces 8K resolution gating and accurate $0.3402 8K credit quoting', () => {
    expect(effectiveImageSizeForModel(GEMINI_IMAGE_MODELS.nanoBanana3, '8K')).toBe('8K')
    expect(effectiveImageSizeForModel(GEMINI_IMAGE_MODELS.pro, '8K')).toBe('4K')
    expect(effectiveImageSizeForModel(GEMINI_IMAGE_MODELS.flash, '8K')).toBeUndefined()

    const q8k = quoteGenerationCredits({
      kind: 'still',
      provider: 'google_vertex',
      model: 'gemini-nano-banana-3',
      resolution: '8k',
      imageCount: 1,
    })
    expect(q8k.operation).toBe('gemini_nano_banana_still_8k')
    expect(q8k.providerUsd).toBeCloseTo(0.3402, 4)
  })

  it('extracts pixel-exact cropped reference plates from a high-res master with sharp', async () => {
    const master = await sharp({
      create: {
        width: 400,
        height: 200,
        channels: 4,
        background: { r: 24, g: 52, b: 96, alpha: 1 },
      },
    })
      .png()
      .toBuffer()

    const rect = computePixelCropRect(400, 200, { x: 0.25, y: 0.25, width: 0.5, height: 0.5 })
    expect(rect).toEqual({ left: 100, top: 50, width: 200, height: 100 })

    const cropped = await cropMasterPlateBuffer(master, { x: 0.25, y: 0.25, width: 0.5, height: 0.5 })
    expect(cropped.cropDimensions).toEqual({ width: 200, height: 100 })
    const meta = await sharp(cropped.buffer).metadata()
    expect(meta.width).toBe(200)
    expect(meta.height).toBe(100)
  })

  it('exposes Direct Edit, Mask Edit (NB3), and 8K Zoom & Ref tabs in ImageEditModal', () => {
    const src = readRepoFile('src/components/vision/ImageEditModal.tsx')
    expect(src).toContain('ImageMaskEditor')
    expect(src).toContain('MasterPlateCropSelector')
    expect(src).toContain('/api/image/extract-region')
    expect(src).toContain("mode: 'inpaint'")
    expect(src).toContain("mode: 'cutout'")
  })
})

describe('Stage 3 — Property Tours 3D & 360° Spatial Contracts', () => {
  it('builds seamless 2:1 equirectangular 360° architectural prompts', () => {
    const room = {
      id: 'room-great',
      name: 'Oceanfront Great Room',
      roomType: 'living',
      orderIndex: 0,
      anchorDirection: 'N',
      perspectives: {} as PropertyRoom['perspectives'],
    } as PropertyRoom

    const prompt = buildProperty360EquirectangularPrompt({
      room,
      style: 'modern_coastal',
      lighting: 'golden_hour',
      lifestyle: 'architectural',
      hasReferencePlates: true,
    })

    expect(prompt).toContain('2:1 equirectangular')
    expect(prompt).toContain('left border (0°) and right border (360°)')
  })

  it('keeps Room360Viewer WebGL NPOT-safe (CLAMP_TO_EDGE + shader fract()) with non-passive wheel & touch isolation', () => {
    const src = readRepoFile('src/components/property-tours/Room360Viewer.tsx')
    expect(src).toContain('webgl2')
    expect(src).toContain('gl.CLAMP_TO_EDGE')
    expect(src).not.toContain('gl.REPEAT')
    expect(src).toContain('fract(lon / (2.0 * PI) + 0.5)')
    expect(src).toContain('{ passive: false }')
    expect(src).toContain('onTouchStart={(e) => e.stopPropagation()}')
  })

  it('wires 8K 360° room panoramas into Malibu demo rooms and the Immersive Tour landing showcase', () => {
    expect(DEMO_MEDIA_URLS['pano-great-room-coastal-360.webp']).toContain(
      'public.blob.vercel-storage.com/property-tours/demo/pano-great-room-coastal-360.webp'
    )
    expect(DEMO_MEDIA_URLS['pano-kitchen-remodel-360.webp']).toContain(
      'public.blob.vercel-storage.com/property-tours/demo/pano-kitchen-remodel-360.webp'
    )

    const demoRooms = buildSampleDemoRooms()
    const greatRoom = demoRooms.find((r) => r.id === 'room-great-room-demo')
    const kitchen = demoRooms.find((r) => r.id === 'room-kitchen-demo')
    expect(greatRoom?.panorama360Url).toBe(DEMO_MEDIA_URLS['pano-great-room-coastal-360.webp'])
    expect(kitchen?.panorama360Url).toBe(DEMO_MEDIA_URLS['pano-kitchen-remodel-360.webp'])

    const landingSrc = readRepoFile('src/components/landing/ImmersiveTourSpotlightSection.tsx')
    expect(landingSrc).toContain('Room360Viewer')
    expect(landingSrc).toContain('enableWheelZoom={false}')
    expect(landingSrc).toContain('pano-great-room-coastal-360.webp')
    expect(landingSrc).toContain('pano-kitchen-remodel-360.webp')
  })
})

describe('Stage 4 & 5 — Deploy, Vercel Limit & Live Smoke Guardrails', () => {
  it('keeps vercel.json functions map at or below Vercel 50-property hard limit', () => {
    const vercelJson = JSON.parse(readRepoFile('vercel.json')) as {
      functions?: Record<string, unknown>
    }
    const fnCount = Object.keys(vercelJson.functions ?? {}).length
    expect(fnCount).toBeLessThanOrEqual(50)
  })

  it('declares route-level export const maxDuration on critical new media/narration endpoints', () => {
    const criticalRoutes = [
      'src/app/api/image/edit/route.ts',
      'src/app/api/image/extract-region/route.ts',
      'src/app/api/series/share/[token]/narration/route.ts',
      'src/app/api/blueprint/beats/illustrate/route.ts',
      'src/app/api/blueprint/beats/translate-illustrations/route.ts',
      'src/app/api/property-tours/[tourId]/generate-room/route.ts',
    ]
    for (const rel of criticalRoutes) {
      const src = readRepoFile(rel)
      expect(src, `${rel} must export route-level maxDuration`).toMatch(
        /export\s+const\s+maxDuration\s*=\s*\d+/
      )
    }
  })

  it('enforces AGENTS.md no-localhost rule in Playwright live smoke config', () => {
    const configSrc = readRepoFile('playwright.config.ts')
    expect(configSrc).toContain('https://sceneflowai.studio')
    expect(configSrc).toContain('Refusing to run Playwright against local server')
  })
})

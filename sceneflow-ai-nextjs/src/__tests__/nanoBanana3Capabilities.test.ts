import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { GEMINI_IMAGE_MODELS } from '@/lib/config/modelConfig'
import {
  effectiveImageSizeForModel,
  generateVertexImageCutout,
  generateVertexImageDepthMap,
  inpaintVertexImageWithMask,
  upscaleVertexImage,
} from '@/lib/vertexai/vertexImageClient'
import { resetVertexDispatchBucketForTests } from '@/lib/vertexai/vertexDispatchBucket'
import { quoteGenerationCredits } from '@/lib/credits/quoteGenerationCredits'
import {
  computePixelCropRect,
  cropMasterPlateBuffer,
} from '@/lib/imagen/masterPlateCrop'
import { buildProperty360EquirectangularPrompt } from '@/lib/propertyTours/hostingPolicy'
import { inpaintImage } from '@/lib/imagen/editClient'
import type { PropertyRoom } from '@/lib/propertyTours/types'

vi.mock('@/lib/vertexai/client', () => ({
  getVertexAIAuthToken: vi.fn().mockResolvedValue('test-vertex-token'),
}))

function okImageResponse(base64 = 'aW1hZ2U=') {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ inlineData: { mimeType: 'image/png', data: base64 } }],
          },
        },
      ],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  )
}

function getPostedRequest(fetchMock: ReturnType<typeof vi.fn>) {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  return {
    url: String(url),
    body: JSON.parse(String(init.body)),
  }
}

describe('Nano Banana 3 Vertex AI capabilities', () => {
  beforeEach(() => {
    process.env.VERTEX_PROJECT_ID = 'sceneflowai-test'
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    resetVertexDispatchBucketForTests()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('sends BASE_IMAGE and MASK imageMetadata parts to gemini-nano-banana-3 for hard-mask inpainting', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okImageResponse())
    vi.stubGlobal('fetch', fetchMock)

    const result = await inpaintVertexImageWithMask({
      sourceImage: 'data:image/jpeg;base64,QkFTRQ==',
      maskImage: 'data:image/png;base64,TUFTSw==',
      instruction: 'Replace the red mug with a stainless steel thermos',
      aspectRatio: '16:9',
      imageSize: '2K',
    })

    const { url, body } = getPostedRequest(fetchMock)
    expect(url).toContain(
      `/locations/global/publishers/google/models/${GEMINI_IMAGE_MODELS.nanoBanana3}:generateContent`
    )
    expect(result.modelId).toBe(GEMINI_IMAGE_MODELS.nanoBanana3)

    const parts = body.contents[0].parts
    expect(parts[0]).toEqual({
      inlineData: { mimeType: 'image/jpeg', data: 'QkFTRQ==' },
      imageMetadata: { referenceType: 'BASE_IMAGE' },
    })
    expect(parts[1]).toEqual({
      inlineData: { mimeType: 'image/png', data: 'TUFTSw==' },
      imageMetadata: { referenceType: 'MASK' },
    })
    expect(parts[2].text).toContain('Replace the red mug with a stainless steel thermos')
    expect(body.generationConfig.responseModalities).toEqual(['IMAGE'])
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'MEDIUM' })
    expect(body.generationConfig.imageConfig).toEqual({
      aspectRatio: '16:9',
      imageSize: '2K',
    })
  })

  it('sends image-only UPSCALE task at 8K to gemini-nano-banana-3', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okImageResponse())
    vi.stubGlobal('fetch', fetchMock)

    const result = await upscaleVertexImage({
      sourceImage: 'data:image/png;base64,TUFTVEVS',
      targetSize: '8K',
    })

    const { url, body } = getPostedRequest(fetchMock)
    expect(url).toContain(
      `/locations/global/publishers/google/models/${GEMINI_IMAGE_MODELS.nanoBanana3}:generateContent`
    )
    expect(result.modelId).toBe(GEMINI_IMAGE_MODELS.nanoBanana3)
    // Vertex AI REST spec: UPSCALE sends image-only input (no text prompt)
    expect(body.contents[0].parts).toEqual([
      { inlineData: { mimeType: 'image/png', data: 'TUFTVEVS' } },
    ])
    expect(body.generationConfig.responseModalities).toEqual(['IMAGE'])
    expect(body.generationConfig.imageConfig).toEqual({
      imageSize: '8K',
      task: 'UPSCALE',
    })
  })

  it('sends TRANSPARENT background config for RGBA cutouts', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okImageResponse())
    vi.stubGlobal('fetch', fetchMock)

    await generateVertexImageCutout({
      sourceImage: 'data:image/png;base64,RlJBTUU=',
      subjectDescription: 'the brass compass on the workbench',
    })

    const { url, body } = getPostedRequest(fetchMock)
    expect(url).toContain(GEMINI_IMAGE_MODELS.nanoBanana3)
    expect(body.generationConfig.imageConfig).toEqual({
      imageSize: '2K',
      background: 'TRANSPARENT',
    })
    expect(body.contents[0].parts.at(-1).text).toContain('the brass compass on the workbench')
  })

  it('generates pixel-aligned metric depth maps and surface normals on Nano Banana 3', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okImageResponse())
    vi.stubGlobal('fetch', fetchMock)

    await generateVertexImageDepthMap({
      sourceImage: 'data:image/jpeg;base64,Uk9PTQ==',
      mapType: 'depth',
      aspectRatio: '16:9',
    })

    const { url, body } = getPostedRequest(fetchMock)
    expect(url).toContain(GEMINI_IMAGE_MODELS.nanoBanana3)
    expect(body.contents[0].parts.at(-1).text).toContain('metric depth map')
    expect(body.generationConfig.imageConfig).toEqual({
      aspectRatio: '16:9',
      imageSize: '2K',
    })
  })

  it('enables inpaintImage in editClient.ts via Nano Banana 3 instead of returning unsupported', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okImageResponse('RURJVEVE'))
    vi.stubGlobal('fetch', fetchMock)

    const res = await inpaintImage({
      sourceImage: 'data:image/jpeg;base64,QkFTRQ==',
      maskImage: 'data:image/png;base64,TUFTSw==',
      prompt: 'Swap the sofa to green velvet',
    })

    expect(res.success).toBe(true)
    expect(res.unsupported).toBeUndefined()
    expect(res.mode).toBe('inpaint')
    expect(res.imageDataUrl).toBe('data:image/png;base64,RURJVEVE')
  })

  it('allows 8K only on Nano Banana 3 and clamps older Pro models to 4K', () => {
    expect(effectiveImageSizeForModel(GEMINI_IMAGE_MODELS.nanoBanana3, '8K')).toBe('8K')
    expect(effectiveImageSizeForModel(GEMINI_IMAGE_MODELS.pro, '8K')).toBe('4K')
    expect(effectiveImageSizeForModel(GEMINI_IMAGE_MODELS.flash, '8K')).toBeUndefined()
  })

  it('quotes gemini_nano_banana_still_8k at $0.3402 provider cost', () => {
    const quote = quoteGenerationCredits({
      kind: 'still',
      provider: 'google_vertex',
      model: 'gemini-nano-banana-3',
      resolution: '8k',
      imageCount: 1,
    })
    expect(quote.operation).toBe('gemini_nano_banana_still_8k')
    expect(quote.providerUsd).toBeCloseTo(0.3402, 4)
  })
})

describe('8K Master Plate Zoom & Crop continuity utilities', () => {
  it('clamps normalized regions safely to integer pixel bounds', () => {
    expect(
      computePixelCropRect(8192, 4608, { x: 0.25, y: 0.25, width: 0.25, height: 0.25 })
    ).toEqual({
      left: 2048,
      top: 1152,
      width: 2048,
      height: 1152,
    })

    // Out-of-bounds clamp
    const clamped = computePixelCropRect(1000, 500, { x: 0.95, y: 0.95, width: 0.5, height: 0.5 })
    expect(clamped.left + clamped.width).toBeLessThanOrEqual(1000)
    expect(clamped.top + clamped.height).toBeLessThanOrEqual(500)
    expect(clamped.width).toBeGreaterThanOrEqual(16)
    expect(clamped.height).toBeGreaterThanOrEqual(16)
  })

  it('crops an actual master PNG buffer with sharp at exact pixel dimensions', async () => {
    const syntheticMaster = await sharp({
      create: {
        width: 200,
        height: 100,
        channels: 4,
        background: { r: 30, g: 80, b: 140, alpha: 1 },
      },
    })
      .png()
      .toBuffer()

    const cropped = await cropMasterPlateBuffer(syntheticMaster, {
      x: 0.1,
      y: 0.2,
      width: 0.5,
      height: 0.5,
    })

    expect(cropped.masterDimensions).toEqual({ width: 200, height: 100 })
    expect(cropped.cropDimensions).toEqual({ width: 100, height: 50 })
    const outMeta = await sharp(cropped.buffer).metadata()
    expect(outMeta.width).toBe(100)
    expect(outMeta.height).toBe(50)
    expect(outMeta.format).toBe('png')
  })
})

describe('Property Tours 360° equirectangular prompt builder', () => {
  it('enforces seamless 2:1 equirectangular wrap-around and architectural grounding', () => {
    const room = {
      id: 'room-kitchen',
      name: 'Chef Kitchen',
      roomType: 'kitchen',
      orderIndex: 1,
      anchorDirection: 'N',
      description: 'Open-concept coastal kitchen with white oak island',
      perspectives: {} as PropertyRoom['perspectives'],
    } as PropertyRoom

    const prompt = buildProperty360EquirectangularPrompt({
      room,
      style: 'modern_coastal',
      lighting: 'golden_hour',
      lifestyle: 'entertaining',
      hasReferencePlates: true,
    })

    expect(prompt).toContain('360-degree × 180-degree seamless equirectangular')
    expect(prompt).toContain('2:1 equirectangular spherical projection')
    expect(prompt).toContain('left border (0°) and right border (360°)')
    expect(prompt).toContain('ARCHITECTURAL GROUNDING')
    expect(prompt).toContain('Chef Kitchen')
  })
})

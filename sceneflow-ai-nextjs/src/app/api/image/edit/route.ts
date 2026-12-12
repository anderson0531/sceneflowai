/**
 * Image Edit API Route
 *
 * Supports:
 * - `mode: 'instruction'` — Natural-language editing via Vertex Gemini (or Nano Banana 3)
 * - `mode: 'inpaint'` — Nano Banana 3 hard mask-based regional editing (`BASE_IMAGE` + `MASK`)
 * - `mode: 'cutout'` — Nano Banana 3 native RGBA transparent cutout (`background: 'TRANSPARENT'`)
 * - `mode: 'upscale'` — Nano Banana 3 direct upscaling to 2K / 4K / 8K (`task: 'UPSCALE'`)
 */

import { NextRequest, NextResponse } from 'next/server'
import { editImageWithGeminiStudio } from '@/lib/gemini/geminiStudioImageClient'
import {
  generateVertexImageCutout,
  inpaintVertexImageWithMask,
  upscaleVertexImage,
} from '@/lib/vertexai/vertexImageClient'
import { resolveNanoBanana3Model } from '@/lib/config/modelConfig'
import { uploadImageToBlob } from '@/lib/storage/blob'
import {
  CHARACTER_IDENTITY_REFERENCE_INSTRUCTION,
  DUAL_REFERENCE_GLOBAL_PRIORITY_BLOCK,
  WARDROBE_ONLY_REFERENCE_INSTRUCTION,
} from '@/lib/character/characterReferenceAssembly'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import {
  ContentPolicyExhaustedError,
  isVertexContentPolicyError,
} from '@/lib/generation/contentPolicy'
import { EDIT_POLICY_USER_MESSAGE } from '@/lib/generation/editImageWithVertexPolicyRetry'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

interface EditReferenceImage {
  imageUrl: string
  name?: string
}

type ImageEditRouteMode = 'instruction' | 'inpaint' | 'cutout' | 'upscale'

interface EditRequestBody {
  mode: ImageEditRouteMode
  sourceImage: string
  instruction?: string
  /** Binary PNG mask for `mode: 'inpaint'` (white = edit, black = pixel-lock) */
  maskImage?: string
  /** Target resolution for `mode: 'upscale'` */
  targetSize?: '2K' | '4K' | '8K'
  /** Force Nano Banana 3 for standard instruction edits too */
  useNanoBanana3?: boolean
  subjectReference?: {
    imageUrl: string
    description: string
  }
  referenceImages?: EditReferenceImage[]
  aspectRatio?: '1:1' | '2:3' | '3:2' | '3:4' | '4:3' | '4:5' | '5:4' | '9:16' | '16:9' | '21:9'
  imageSize?: '1K' | '2K' | '4K'
  modelTier?: 'eco' | 'designer' | 'director'
  saveToBlob?: boolean
  blobPrefix?: string
  projectId?: string
}

function buildDualReferenceInstruction(referenceImages: EditReferenceImage[]): string | undefined {
  const names = referenceImages.map((r) => r.name?.toLowerCase() ?? '')
  const hasIdentity = names.some((n) => n.includes('identity') || n.includes('diptych'))
  const hasWardrobe = names.some((n) => n.includes('wardrobe') || n.includes('diptych'))
  if (!hasIdentity || !hasWardrobe) return undefined
  return [
    DUAL_REFERENCE_GLOBAL_PRIORITY_BLOCK,
    CHARACTER_IDENTITY_REFERENCE_INSTRUCTION,
    WARDROBE_ONLY_REFERENCE_INSTRUCTION,
  ].join('\n\n')
}

export async function POST(request: NextRequest) {
  try {
    const body: EditRequestBody = await request.json()

    const {
      mode,
      sourceImage,
      instruction,
      maskImage,
      targetSize = '4K',
      useNanoBanana3 = false,
      subjectReference,
      referenceImages: bodyReferenceImages,
      aspectRatio = '16:9',
      imageSize = '1K',
      modelTier: requestedTier = 'eco',
      saveToBlob = true,
      blobPrefix = 'edited',
    } = body

    const validModes: readonly ImageEditRouteMode[] = ['instruction', 'inpaint', 'cutout', 'upscale']
    if (!mode || !validModes.includes(mode)) {
      return NextResponse.json(
        { error: 'Invalid mode. Supported modes: "instruction", "inpaint", "cutout", "upscale".' },
        { status: 400 }
      )
    }

    if (!sourceImage) {
      return NextResponse.json({ error: 'Missing required field: sourceImage' }, { status: 400 })
    }

    // -------------------------------------------------------------------------
    // MODE: UPSCALE (Nano Banana 3 direct 2K / 4K / 8K upsampling)
    // Always persists to Vercel Blob so 15–40 MB 8K PNGs never hit Vercel's 4.5 MB JSON cap.
    // -------------------------------------------------------------------------
    if (mode === 'upscale') {
      const safeTargetSize: '2K' | '4K' | '8K' =
        targetSize === '8K' || targetSize === '4K' || targetSize === '2K' ? targetSize : '4K'
      console.log(`[Image Edit API] Nano Banana 3 direct upscale -> ${safeTargetSize}`)
      const result = await upscaleVertexImage({
        sourceImage,
        targetSize: safeTargetSize,
      })

      const filename = `${blobPrefix}-upscale-${safeTargetSize.toLowerCase()}-${Date.now()}.png`
      const permanentUrl = await uploadImageToBlob(result.imageBase64, filename)
      console.log(`[Image Edit API] Saved ${safeTargetSize} upscale to blob: ${permanentUrl}`)

      return NextResponse.json({
        success: true,
        mode: 'upscale',
        targetSize: safeTargetSize,
        imageUrl: permanentUrl,
        originalImageUrl: sourceImage,
        model: result.modelId,
        provider: 'vertex-gemini',
      })
    }

    // Resolve multilingual user direction -> English for image model
    const { storyLocale, properNouns } = await resolveRequestStoryLocale(request, {
      projectId: body.projectId,
    })

    // -------------------------------------------------------------------------
    // MODE: CUTOUT (Nano Banana 3 native RGBA transparent PNG isolation)
    // -------------------------------------------------------------------------
    if (mode === 'cutout') {
      const rawSubject = instruction?.trim() || 'the primary foreground subject'
      const subjectDescription = await englishForModel(rawSubject, storyLocale, properNouns)
      console.log(`[Image Edit API] Nano Banana 3 RGBA cutout: "${subjectDescription.slice(0, 60)}"`)

      const result = await generateVertexImageCutout({
        sourceImage,
        subjectDescription,
        imageSize: imageSize === '4K' ? '4K' : '2K',
      })

      const imageDataUrl = `data:${result.mimeType};base64,${result.imageBase64}`
      let permanentUrl = imageDataUrl
      if (saveToBlob) {
        try {
          const filename = `${blobPrefix}-cutout-${Date.now()}.png`
          permanentUrl = await uploadImageToBlob(result.imageBase64, filename)
        } catch (blobError: unknown) {
          const message = blobError instanceof Error ? blobError.message : String(blobError)
          console.warn('[Image Edit API] Failed to save cutout to blob, returning data URL:', message)
        }
      }

      return NextResponse.json({
        success: true,
        mode: 'cutout',
        imageUrl: permanentUrl,
        originalImageUrl: sourceImage,
        model: result.modelId,
        provider: 'vertex-gemini',
      })
    }

    if (!instruction?.trim()) {
      return NextResponse.json({ error: 'Missing required field: instruction' }, { status: 400 })
    }

    const referenceImages: EditReferenceImage[] = [...(bodyReferenceImages ?? [])]
    if (
      subjectReference?.imageUrl &&
      !referenceImages.some((r) => r.imageUrl === subjectReference.imageUrl)
    ) {
      referenceImages.push({
        imageUrl: subjectReference.imageUrl,
        name: subjectReference.description || 'Identity reference',
      })
    }

    const extraRefs = referenceImages.filter((r) => r.imageUrl && r.imageUrl !== sourceImage)
    const modelInstruction = await englishForModel(instruction.trim(), storyLocale, properNouns)
    const dualRefInstruction = buildDualReferenceInstruction(extraRefs)
    const fullInstruction = dualRefInstruction
      ? `${dualRefInstruction}\n\n${modelInstruction}`
      : modelInstruction

    // -------------------------------------------------------------------------
    // MODE: INPAINT (Nano Banana 3 hard mask BASE_IMAGE + MASK pixel-locked edit)
    // -------------------------------------------------------------------------
    if (mode === 'inpaint') {
      if (!maskImage?.trim()) {
        return NextResponse.json(
          { error: 'Missing required field: maskImage for inpaint mode' },
          { status: 400 }
        )
      }

      console.log(
        `[Image Edit API] Nano Banana 3 hard-mask inpaint: "${instruction.substring(0, 50)}..."`
      )

      const result = await inpaintVertexImageWithMask({
        sourceImage,
        maskImage,
        instruction: fullInstruction,
        referenceImages: extraRefs.map((r) => ({ imageUrl: r.imageUrl, name: r.name })),
        aspectRatio,
        imageSize: imageSize === '4K' ? '4K' : imageSize === '2K' ? '2K' : '2K',
      })

      const imageDataUrl = `data:${result.mimeType};base64,${result.imageBase64}`
      let permanentUrl = imageDataUrl
      if (saveToBlob) {
        try {
          const filename = `${blobPrefix}-inpaint-${Date.now()}.png`
          permanentUrl = await uploadImageToBlob(result.imageBase64, filename)
          console.log(`[Image Edit API] Saved mask inpaint to blob: ${permanentUrl}`)
        } catch (blobError: unknown) {
          const message = blobError instanceof Error ? blobError.message : String(blobError)
          console.warn('[Image Edit API] Failed to save inpaint to blob, returning data URL:', message)
        }
      }

      return NextResponse.json({
        success: true,
        mode: 'inpaint',
        imageUrl: permanentUrl,
        originalImageUrl: sourceImage,
        model: result.modelId,
        provider: 'vertex-gemini',
      })
    }

    // -------------------------------------------------------------------------
    // MODE: INSTRUCTION (existing natural-language edit, with optional NB3 model)
    // -------------------------------------------------------------------------
    const totalRefs = 1 + referenceImages.length
    const modelTier = useNanoBanana3 ? 'designer' : totalRefs > 3 ? 'designer' : requestedTier
    const modelOverride = useNanoBanana3 ? resolveNanoBanana3Model() : undefined

    console.log(
      `[Image Edit API] Vertex Gemini edit (${modelOverride || modelTier}): "${instruction.substring(0, 50)}..."`
    )

    const result = await editImageWithGeminiStudio({
      sourceImage,
      instruction: fullInstruction,
      referenceImages: extraRefs.map((r) => ({ imageUrl: r.imageUrl, name: r.name })),
      aspectRatio,
      imageSize,
      modelTier,
      modelOverride,
      editIntent: 'preVisEdit',
    })

    const imageDataUrl = `data:${result.mimeType};base64,${result.imageBase64}`

    let permanentUrl = imageDataUrl
    if (saveToBlob) {
      try {
        const filename = `${blobPrefix}-${Date.now()}.png`
        permanentUrl = await uploadImageToBlob(result.imageBase64, filename)
        console.log(`[Image Edit API] Saved to blob: ${permanentUrl}`)
      } catch (blobError: unknown) {
        const message = blobError instanceof Error ? blobError.message : String(blobError)
        console.warn('[Image Edit API] Failed to save to blob, returning data URL:', message)
      }
    }

    return NextResponse.json({
      success: true,
      mode: 'instruction',
      imageUrl: permanentUrl,
      originalImageUrl: sourceImage,
      model: modelOverride || 'vertex-gemini',
      provider: 'vertex-gemini',
    })
  } catch (error: unknown) {
    console.error('[Image Edit API] Unexpected error:', error)
    if (error instanceof ContentPolicyExhaustedError) {
      return NextResponse.json({ error: EDIT_POLICY_USER_MESSAGE }, { status: 422 })
    }
    const message = error instanceof Error ? error.message : 'Internal server error'
    if (isVertexContentPolicyError(message)) {
      return NextResponse.json({ error: EDIT_POLICY_USER_MESSAGE }, { status: 422 })
    }
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function GET() {
  return NextResponse.json({
    service: 'Image Edit API',
    version: '6.0.0',
    description:
      'AI-powered image editing via Vertex Gemini & Nano Banana 3 (instruction, hard-mask inpaint, RGBA cutout, 2K/4K/8K upscale)',
    provider: 'vertex-gemini',
    modes: [
      {
        mode: 'instruction',
        description: 'Edit image using natural language instruction',
        requiredFields: ['sourceImage', 'instruction'],
        optionalFields: [
          'useNanoBanana3',
          'subjectReference',
          'referenceImages',
          'aspectRatio',
          'imageSize',
          'modelTier',
          'saveToBlob',
          'blobPrefix',
        ],
      },
      {
        mode: 'inpaint',
        description: 'Nano Banana 3 hard-mask regional editing (white=edit, black=pixel-lock)',
        requiredFields: ['sourceImage', 'maskImage', 'instruction'],
        optionalFields: ['referenceImages', 'aspectRatio', 'imageSize', 'saveToBlob', 'blobPrefix'],
      },
      {
        mode: 'cutout',
        description: 'Nano Banana 3 native RGBA transparent PNG isolation',
        requiredFields: ['sourceImage'],
        optionalFields: ['instruction', 'imageSize', 'saveToBlob', 'blobPrefix'],
      },
      {
        mode: 'upscale',
        description: 'Nano Banana 3 direct upscaling to 2K, 4K, or 8K (uploaded straight to Blob)',
        requiredFields: ['sourceImage'],
        optionalFields: ['targetSize', 'blobPrefix'],
      },
    ],
  })
}

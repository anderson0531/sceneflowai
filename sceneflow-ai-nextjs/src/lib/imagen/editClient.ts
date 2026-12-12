/**
 * Image Editing Client for SceneFlow Studio
 *
 * Editing runs on Vertex AI Gemini Image (including Nano Banana 3 `gemini-nano-banana-3`):
 * 1. Instruction-Based Editing - natural language edit, source sent as a reference image
 * 2. Outpainting - target aspect ratio passed through Gemini's imageConfig
 * 3. Mask-Based Editing (Inpainting) - Nano Banana 3 hard mask (`BASE_IMAGE` + `MASK` parts)
 *
 * SERVER-SIDE ONLY - Do not import this file in client components
 *
 * @see /SCENEFLOW_AI_DESIGN_DOCUMENT.md for architecture decisions
 */

import { EditMode, AspectRatioPreset } from '@/types/imageEdit'
import {
  editVertexImage,
  inpaintVertexImageWithMask,
} from '@/lib/vertexai/vertexImageClient'

// Re-export types for API route usage
export type { EditMode, AspectRatioPreset }

/** Thrown when an edit mode has no Gemini Image equivalent. */
export class ImageEditUnsupportedError extends Error {
  readonly mode: EditMode

  constructor(mode: EditMode, reason: string) {
    super(reason)
    this.name = 'ImageEditUnsupportedError'
    this.mode = mode
  }
}

export interface InstructionEditOptions {
  /** The source image to edit (base64 or URL) */
  sourceImage: string
  /** Natural language instruction for the edit (e.g., "Change the suit to a tuxedo") */
  instruction: string
  /** Optional: Subject reference image for identity consistency */
  subjectReference?: {
    imageUrl: string
    description: string
  }
}

export interface MaskEditOptions {
  /** The source image to edit (base64 or URL) */
  sourceImage: string
  /** Binary mask image (black = keep, white = edit) - base64 or URL */
  maskImage: string
  /** Prompt describing what to generate in the masked area */
  prompt: string
  /** Optional negative prompt */
  negativePrompt?: string
}

export interface OutpaintOptions {
  /** The source image to expand (base64 or URL) */
  sourceImage: string
  /** Target aspect ratio for the expanded image */
  targetAspectRatio: AspectRatioPreset
  /** Prompt describing the expanded areas */
  prompt: string
  /** Optional negative prompt */
  negativePrompt?: string
}

export interface EditResult {
  /** The edited image as a data URL */
  imageDataUrl: string
  /** Original image for comparison */
  originalImageUrl: string
  /** Edit mode used */
  mode: EditMode
  /** Success status */
  success: boolean
  /** Error message if failed */
  error?: string
  /** True when the mode is not supported by the current provider */
  unsupported?: boolean
}

// ============================================================================
// Instruction-Based Editing (Gemini Image)
// ============================================================================

/**
 * Edit image using a natural language instruction.
 *
 * @example
 * await editImageWithInstruction({
 *   sourceImage: 'https://example.com/man-in-suit.jpg',
 *   instruction: 'Remove the glasses'
 * })
 */
export async function editImageWithInstruction(
  options: InstructionEditOptions
): Promise<EditResult> {
  const { sourceImage, instruction, subjectReference } = options

  console.log('[Image Edit] Starting instruction-based edit with Gemini Image...')
  console.log('[Image Edit] Instruction:', instruction.substring(0, 100))

  try {
    const result = await editVertexImage({
      sourceImage,
      instruction,
      ...(subjectReference?.imageUrl
        ? {
            referenceImages: [
              {
                imageUrl: subjectReference.imageUrl,
                name: subjectReference.description || 'identity reference',
              },
            ],
          }
        : {}),
    })

    console.log(`[Image Edit] Instruction edit completed via ${result.modelId}`)

    return {
      imageDataUrl: `data:${result.mimeType};base64,${result.imageBase64}`,
      originalImageUrl: sourceImage,
      mode: 'instruction',
      success: true,
    }
  } catch (error: any) {
    console.error('[Image Edit] Instruction edit failed:', error.message)
    return {
      imageDataUrl: '',
      originalImageUrl: sourceImage,
      mode: 'instruction',
      success: false,
      error: error.message,
    }
  }
}

// ============================================================================
// Mask-Based Editing (Nano Banana 3 Hard Mask: BASE_IMAGE + MASK)
// ============================================================================

/**
 * Hard mask-based inpainting via Nano Banana 3 (`gemini-nano-banana-3`).
 * White pixels in `maskImage` denote regions to regenerate; black pixels are strictly locked.
 */
export async function inpaintImage(options: MaskEditOptions): Promise<EditResult> {
  const { sourceImage, maskImage, prompt, negativePrompt } = options

  console.log('[Image Edit] Starting Nano Banana 3 hard-mask inpainting...')

  try {
    const result = await inpaintVertexImageWithMask({
      sourceImage,
      maskImage,
      instruction: prompt,
      ...(negativePrompt ? { negativePrompt } : {}),
    })

    console.log(`[Image Edit] Mask inpainting completed via ${result.modelId}`)

    return {
      imageDataUrl: `data:${result.mimeType};base64,${result.imageBase64}`,
      originalImageUrl: sourceImage,
      mode: 'inpaint',
      success: true,
    }
  } catch (error: any) {
    console.error('[Image Edit] Mask inpainting failed:', error.message)
    return {
      imageDataUrl: '',
      originalImageUrl: sourceImage,
      mode: 'inpaint',
      success: false,
      error: error.message,
    }
  }
}

// ============================================================================
// Outpainting (Gemini Image aspect-ratio expansion)
// ============================================================================

/**
 * Expand image to a new aspect ratio. Gemini Image receives the source as a
 * reference and the target ratio via imageConfig, filling new areas from the prompt.
 *
 * @example
 * await outpaintImage({
 *   sourceImage: 'https://example.com/portrait.jpg', // 1:1
 *   targetAspectRatio: '16:9',
 *   prompt: 'A modern office interior with large windows'
 * })
 */
export async function outpaintImage(options: OutpaintOptions): Promise<EditResult> {
  const { sourceImage, targetAspectRatio, prompt, negativePrompt } = options

  console.log('[Image Edit] Starting outpainting with Gemini Image...')
  console.log('[Image Edit] Target aspect ratio:', targetAspectRatio)

  try {
    const result = await editVertexImage({
      sourceImage,
      instruction:
        `${prompt}. Seamlessly expand the existing image to fill a ${targetAspectRatio} frame. ` +
        'Keep the original content unchanged and only generate the newly revealed areas.',
      aspectRatio: targetAspectRatio,
      ...(negativePrompt ? { negativePrompt } : {}),
    })

    console.log(`[Image Edit] Outpainting completed via ${result.modelId}`)

    return {
      imageDataUrl: `data:${result.mimeType};base64,${result.imageBase64}`,
      originalImageUrl: sourceImage,
      mode: 'outpaint',
      success: true,
    }
  } catch (error: any) {
    console.error('[Image Edit] Outpainting failed:', error.message)
    return {
      imageDataUrl: '',
      originalImageUrl: sourceImage,
      mode: 'outpaint',
      success: false,
      error: error.message,
    }
  }
}

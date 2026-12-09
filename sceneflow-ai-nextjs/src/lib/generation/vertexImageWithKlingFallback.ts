/**
 * Vertex image policy ladder — sanitize and retry on Vertex only.
 *
 * Production logs (2026-08-07): designer pro returned IMAGE_SAFETY, word sanitize
 * ran once, then a module-level 429 cooldown forced the flash image model which
 * rate-limited and still hit IMAGE_SAFETY. This ladder escalates the prompt on
 * each policy failure; the image client keeps identity-ref jobs on pro.
 */

import { isDesignerGeminiImageModel } from '@/lib/config/modelConfig'
import {
  generateVertexImage,
  type GenerateVertexImageOptions,
  type VertexImageResult,
} from '@/lib/vertexai/vertexImageClient'
import {
  isVertexContentPolicyError,
  getVeoPolicyMaxAttempts,
  ContentPolicyExhaustedError,
} from '@/lib/generation/contentPolicy'
import { escalateImagePromptForRetry } from '@/lib/generation/imagePolicyEscalation'

export type ImageGenerationProvider = 'vertex'

export interface VertexKlingImageResult extends VertexImageResult {
  generationProvider: ImageGenerationProvider
  wasPolicyFallback: boolean
  vertexAttempts: number
}

// The escalation itself moved to `imagePolicyEscalation` so the image client can
// soften a refused prompt before spending its one pro attempt. Re-exported here
// because this module is where callers expect to find it.
export {
  BEAT_POLICY_SECOND_PASS,
  IMAGE_SAFETY_ESCALATION,
  PRODUCTION_STILL_FRAMING,
  escalateImagePromptForRetry,
} from '@/lib/generation/imagePolicyEscalation'

export async function generateImageWithVertexKlingFallback(
  options: GenerateVertexImageOptions
): Promise<VertexKlingImageResult> {
  const maxAttempts = options.policyMaxAttempts ?? getVeoPolicyMaxAttempts()
  const basePrompt = options.policyBasePrompt ?? options.prompt
  const escalationOffset = options.policyEscalationOffset ?? 0
  let prompt = options.prompt
  let lastError = ''
  let currentOptions: GenerateVertexImageOptions = { ...options }

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await generateVertexImage({ ...currentOptions, prompt })
      return {
        ...result,
        generationProvider: 'vertex',
        // Creative Kling is the only still-policy fallback. Vertex rewrites
        // stay on Google and must not look like a provider switch.
        wasPolicyFallback: false,
        vertexAttempts: attempt,
      }
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e)
      if (!isVertexContentPolicyError(lastError)) throw e
      console.warn(
        `[VertexImagePolicy] Attempt ${attempt}/${maxAttempts} blocked: ${lastError.slice(0, 180)}`
      )
      // When an eco/flash identity-ref frame already escalated internally to
      // designer (`escalateEcoRefusalToPro`) and that rewritten designer
      // attempt also failed, two Vertex calls have already been spent for this
      // still. Do not fire a 3rd redundant designer call.
      const errorModelMatch = lastError.match(/\bmodel=([^\s,)]+)/)
      if (
        currentOptions.modelTier === 'eco' &&
        (lastError.includes('model=gemini-3-pro-image') ||
          (errorModelMatch?.[1] ? isDesignerGeminiImageModel(errorModelMatch[1]) : false))
      ) {
        break
      }
      if (attempt < maxAttempts) {
        const nextEscalationLevel = escalationOffset + attempt
        prompt = escalateImagePromptForRetry(basePrompt, nextEscalationLevel, {
          skipProductionStillFraming: options.skipProductionStillFraming,
          shotType: options.shotType,
          allowTypography: options.allowTypography,
        })
        currentOptions = {
          ...currentOptions,
          prompt,
          modelTier: 'designer',
        }
      }
    }
  }

  throw new ContentPolicyExhaustedError(
    lastError ||
      'Image generation was blocked by content policy. Try adjusting the prompt.',
    maxAttempts,
    lastError
  )
}

/**
 * Vertex Veo policy ladder: original → sanitize → method downgrade → Kling.
 */

import {
  generateProductionVideo,
  waitForProductionVideoCompletion,
  downloadProductionVideo,
  type ProductionVideoResult,
} from '@/lib/gemini/productionVideoClient'
import type { VideoGenerationOptions } from '@/lib/gemini/videoClient'
import {
  isVertexContentPolicyError,
  isProminentPeoplePolicyError,
  getKlingFallbackProvider,
  getVeoPolicyMaxAttempts,
  isVeoPolicyFastFallbackEnabled,
  ContentPolicyExhaustedError,
} from '@/lib/generation/contentPolicy'
import {
  deidentifyPromptForProminentPersonPolicy,
  deidentifyReferenceImageLabel,
  softenVideoSafetyTriggerClusters,
} from '@/lib/generation/prominentPersonSafePrompt'
import { autoSanitizePrompt } from '@/utils/promptModerator'
import { runKlingVideo } from '@/lib/kling/klingDirectClient'
import { KLING_FALLBACK_MODEL_FAMILY } from '@/lib/kling/config'
import type { VideoGenerationMethod } from '@/lib/vision/intelligentMethodSelection'
import { neutralizeReferenceConflictPrompt } from '@/lib/gemini/neutralizeReferenceConflictPrompt'
import { isOmniInteractionOperation } from '@/lib/gemini/omniVideoInteractions'
import { OMNI_STATUS_POLL_INTERVAL_SECONDS } from '@/lib/gemini/vertexRateLimit'

export type GenerationProvider = 'vertex' | 'kling'

export type KlingFallbackModelFamily = typeof KLING_FALLBACK_MODEL_FAMILY

export interface VeoKlingVideoResult {
  status: 'COMPLETED' | 'FAILED'
  videoBuffer?: Buffer
  operationName?: string
  videoUrl?: string
  veoVideoRef?: string
  veoVideoRefExpiry?: string
  error?: string
  generationProvider: GenerationProvider
  fallbackModelFamily?: KlingFallbackModelFamily
  wasPolicyFallback: boolean
  vertexAttempts: number
  finalMethod?: VideoGenerationMethod
}

export interface VeoKlingVideoInput {
  prompt: string
  negativePrompt?: string
  method: VideoGenerationMethod
  videoOptions: VideoGenerationOptions & { forceProvider?: 'vertex' | 'gemini' }
  guidePrompt?: string
  /** Plain T2V prompt without reference preamble — used when REF is downgraded after policy blocks */
  referenceFallbackPrompt?: string
  /** Opt-in backup engine after Vertex policy exhaustion. Default false. */
  allowPolicyFallback?: boolean
}

function downgradeMethod(method: VideoGenerationMethod): VideoGenerationMethod {
  if (method === 'FTV') return 'I2V'
  if (method === 'REF') return 'T2V'
  if (method === 'EXT') return 'I2V'
  return method
}

function stripExtForKling(opts: VideoGenerationOptions): VideoGenerationOptions {
  const { sourceVideo, sourceVideoUrl, ...rest } = opts
  return rest
}

function sanitizeReferenceImageLabels(
  options: VideoGenerationOptions,
  opts: { stripOutfitDescriptors?: boolean; deidentifyNames?: boolean } = {}
): VideoGenerationOptions {
  if (!options.referenceImages?.length) return options
  return {
    ...options,
    referenceImages: options.referenceImages.map(
      (ref: { label?: string; [key: string]: unknown }, idx: number) => {
        const label = ref.label
        if (!label?.trim()) return ref
      const sanitized = autoSanitizePrompt(label, { logChanges: true })
      let nextLabel = neutralizeReferenceConflictPrompt(
        sanitized.wasModified ? sanitized.sanitizedPrompt : label
      )
      if (opts.stripOutfitDescriptors) {
        nextLabel = nextLabel
          .replace(
            /(\bExtract exact facial identity from the face close-up and outfit)\s*\([^)]*\)/gi,
            '$1'
          )
          .replace(/\s+Outfit:\s*[^.]+\./gi, '')
          .replace(/\s{2,}/g, ' ')
          .trim()
      }
      if (opts.deidentifyNames) {
        nextLabel = deidentifyReferenceImageLabel(nextLabel, idx + 1)
      }
      return { ...ref, label: nextLabel }
    }),
  }
}

function softenChoreographyForPolicyRetry(prompt: string): string {
  if (!prompt?.trim()) return prompt
  return prompt
    .replace(
      /\bhaul(?:s|ing|ed)?\s+(person\s*\[\d+\]|[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+forward\s+by\s+(?:her|his|their|the|the subject's)\s+(?:upper\s+)?arm\b/gi,
      'steadying $1 forward by the arm'
    )
    .replace(/\bhaul(?:s|ing|ed)?\s+(person\s*\[\d+\])\b/gi, 'guiding $1')
    .replace(/\bsags?\s+against\b/gi, 'leans beside')
    .replace(/\btorn\s+(canvas|coat|jacket|parka|shirt|cloth|garment)/gi, 'weathered $1')
    .replace(/\bsoiled\b/gi, 'work-worn')
    .replace(/\bhypotherm(?:ic|ia)\b/gi, 'wind-chilled')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function preparePolicyRetry(
  attempt: number,
  maxAttempts: number,
  ctx: {
    method: VideoGenerationMethod
    prompt: string
    guidePrompt?: string
    options: VideoGenerationOptions
    referenceFallbackPrompt?: string
    lastError?: string
  }
): {
  method: VideoGenerationMethod
  prompt: string
  guidePrompt?: string
  options: VideoGenerationOptions
} {
  let { method, prompt, guidePrompt, options } = ctx
  const prominentPeopleBlocked = isProminentPeoplePolicyError(ctx.lastError)
  const softenPhotorealistic = prominentPeopleBlocked || attempt >= 2

  // Omni often masks specific RAI categories behind `[content_blocked] ... unspecified policy reason`,
  // so scrub personal names and semantic medical/supremacy/multi-location clusters on every policy retry.
  prompt = softenVideoSafetyTriggerClusters(
    deidentifyPromptForProminentPersonPolicy(prompt, { softenPhotorealistic }).prompt
  ).prompt
  if (guidePrompt?.trim()) {
    guidePrompt = softenVideoSafetyTriggerClusters(
      deidentifyPromptForProminentPersonPolicy(guidePrompt, { softenPhotorealistic }).prompt
    ).prompt
    const sg = autoSanitizePrompt(guidePrompt, { logChanges: true })
    if (sg.wasModified) guidePrompt = sg.sanitizedPrompt
  }

  if (attempt === 1) {
    const sp = autoSanitizePrompt(prompt, { logChanges: true })
    if (sp.wasModified) prompt = sp.sanitizedPrompt
    options = sanitizeReferenceImageLabels(options, {
      stripOutfitDescriptors: true,
      deidentifyNames: true,
    })
    if (method === 'FTV' && options.lastFrame) {
      method = 'I2V'
      options = { ...options, lastFrame: undefined }
    }
    return { method, prompt, guidePrompt, options }
  }

  if (attempt >= 2 && method === 'REF' && options.referenceImages?.length) {
    options = sanitizeReferenceImageLabels(options, {
      stripOutfitDescriptors: true,
      deidentifyNames: true,
    })
    const sp = autoSanitizePrompt(prompt, { logChanges: true })
    if (sp.wasModified) prompt = sp.sanitizedPrompt
    prompt = softenChoreographyForPolicyRetry(prompt)
    return { method, prompt, guidePrompt, options }
  }

  const sp = autoSanitizePrompt(prompt, { logChanges: true })
  if (sp.wasModified) prompt = sp.sanitizedPrompt
  prompt = softenChoreographyForPolicyRetry(prompt)
  const next = downgradeMethod(method)
  if (next !== method && method !== 'REF') {
    method = next
    if (method === 'I2V' || method === 'T2V') {
      options = stripExtForKling(options)
    }
  } else if (
    attempt >= maxAttempts - 1 &&
    method === 'I2V' &&
    options.startFrame &&
    !options.referenceImages?.length
  ) {
    // Final Vertex retry: if a dark chiaroscuro continuity startFrame tripped the image
    // safety classifier on both prior attempts, detach startFrame and try clean text-only.
    method = 'T2V'
    options = { ...options, startFrame: undefined, lastFrame: undefined }
  }

  return { method, prompt, guidePrompt, options }
}

async function runVertexAttempt(
  prompt: string,
  guidePrompt: string | undefined,
  options: VideoGenerationOptions
): Promise<ProductionVideoResult> {
  let enhanced = prompt
  if (guidePrompt?.trim()) {
    enhanced = enhanced.trim() ? `${enhanced.trim()}\n\n${guidePrompt.trim()}` : guidePrompt.trim()
  }

  const start = await generateProductionVideo(enhanced, {
    ...options,
    forceProvider: 'vertex',
  })

  if (start.status !== 'QUEUED' && start.status !== 'PROCESSING') {
    return start
  }

  if (!start.operationName) {
    return { ...start, status: 'FAILED', error: 'Missing operation name' }
  }

  const isOmniOp = isOmniInteractionOperation(start.operationName)
  const isExtendedOmni = isOmniOp && (options.durationSeconds ?? 10) > 10
  const pollIntervalSeconds = isOmniOp ? OMNI_STATUS_POLL_INTERVAL_SECONDS : 10
  if (isExtendedOmni) {
    return waitForProductionVideoCompletion(
      start.operationName,
      'vertex',
      360,
      pollIntervalSeconds,
      { initialDelaySeconds: 25 }
    )
  }
  return waitForProductionVideoCompletion(
    start.operationName,
    'vertex',
    240,
    pollIntervalSeconds
  )
}

async function runKlingVideoFallback(
  prompt: string,
  method: VideoGenerationMethod,
  options: VideoGenerationOptions
): Promise<Buffer> {
  const klingOpts = stripExtForKling(options)
  const duration = klingOpts.durationSeconds === 8 ? 8 : 5
  const aspect = klingOpts.aspectRatio || '16:9'
  const needsStart = method === 'I2V' || method === 'FTV' || method === 'EXT'

  if (needsStart && !klingOpts.startFrame) {
    throw new Error('Direct Kling image-to-video requires startFrame URL or base64')
  }

  return runKlingVideo({
    prompt,
    negative_prompt: klingOpts.negativePrompt,
    duration,
    aspect_ratio: aspect,
    startFrame: needsStart ? klingOpts.startFrame : undefined,
    lastFrame: method === 'FTV' ? klingOpts.lastFrame : undefined,
  })
}

/**
 * Up to VEO_POLICY_MAX_ATTEMPTS Vertex tries, then optional Kling on policy exhaustion.
 */
export async function generateVideoWithVeoKlingFallback(
  input: VeoKlingVideoInput
): Promise<VeoKlingVideoResult> {
  const maxAttempts = getVeoPolicyMaxAttempts()
  const fastFallback = isVeoPolicyFastFallbackEnabled()
  let method = input.method
  let prompt = input.prompt
  let guidePrompt = input.guidePrompt
  let options = { ...input.videoOptions }
  let lastError = ''
  let vertexAttempts = 0
  let policyBlocked = false

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    vertexAttempts = attempt
    try {
      const result = await runVertexAttempt(prompt, guidePrompt, options)
      if (result.status === 'COMPLETED' && result.videoUrl) {
        let buffer: Buffer | null = null
        if (result.videoUrl.startsWith('data:video')) {
          const b64 = result.videoUrl.split(',')[1]
          buffer = Buffer.from(b64, 'base64')
        } else if (result.videoUrl.startsWith('file:')) {
          buffer = await downloadProductionVideo(result.videoUrl.slice(5), 'vertex')
        } else {
          buffer = await downloadProductionVideo(result.videoUrl, 'vertex')
        }
        if (!buffer) throw new Error('Failed to download Vertex video')
        return {
          status: 'COMPLETED',
          videoBuffer: buffer,
          operationName: result.operationName,
          videoUrl: result.videoUrl,
          veoVideoRef: result.veoVideoRef,
          generationProvider: 'vertex',
          wasPolicyFallback: false,
          vertexAttempts,
          finalMethod: method,
        }
      }

      const policyError =
        result.status === 'FAILED' &&
        typeof result.error === 'string' &&
        result.error.length > 0 &&
        isVertexContentPolicyError(result.error)

      // Only a confirmed RAI block starts another Omni job. Timeouts, 400s,
      // quota errors, and a completed interaction with no file stop here.
      if (policyError && result.error) {
        lastError = result.error
        policyBlocked = true
        if (fastFallback) break

        if (attempt < maxAttempts) {
          const next = preparePolicyRetry(attempt, maxAttempts, {
            method,
            prompt,
            guidePrompt,
            options,
            referenceFallbackPrompt: input.referenceFallbackPrompt,
            lastError,
          })
          method = next.method
          prompt = next.prompt
          guidePrompt = next.guidePrompt
          options = next.options
          continue
        }
      } else {
        const error =
          result.error ||
          (result.status === 'COMPLETED'
            ? 'Vertex video completed without a downloadable file'
            : `Vertex video generation ended with status ${result.status}`)
        return {
          status: 'FAILED',
          error,
          generationProvider: 'vertex',
          wasPolicyFallback: false,
          vertexAttempts,
        }
      }
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e)
      if (!isVertexContentPolicyError(lastError)) {
        return {
          status: 'FAILED',
          error: lastError,
          generationProvider: 'vertex',
          wasPolicyFallback: false,
          vertexAttempts,
        }
      }
      policyBlocked = true
      if (fastFallback) break
      if (attempt < maxAttempts) {
        const next = preparePolicyRetry(attempt, maxAttempts, {
          method,
          prompt,
          guidePrompt,
          options,
          referenceFallbackPrompt: input.referenceFallbackPrompt,
          lastError,
        })
        method = next.method
        prompt = next.prompt
        guidePrompt = next.guidePrompt
        options = next.options
      }
    }
  }

  if (!policyBlocked) {
    throw new ContentPolicyExhaustedError(
      lastError || 'Vertex video generation failed',
      vertexAttempts,
      lastError
    )
  }

  if (!input.allowPolicyFallback) {
    throw new ContentPolicyExhaustedError(
      `${lastError || 'Vertex content policy blocked all attempts'}. Try again later, or open Advanced and choose a different video engine.`,
      vertexAttempts,
      lastError
    )
  }

  const klingProvider = getKlingFallbackProvider()
  if (!klingProvider) {
    throw new ContentPolicyExhaustedError(
      lastError || 'Vertex content policy blocked all attempts',
      vertexAttempts,
      lastError
    )
  }

  try {
    const buffer = await runKlingVideoFallback(prompt, method, options)
    return {
      status: 'COMPLETED',
      videoBuffer: buffer,
      generationProvider: 'kling',
      fallbackModelFamily: KLING_FALLBACK_MODEL_FAMILY,
      wasPolicyFallback: true,
      vertexAttempts,
      finalMethod: method,
    }
  } catch (klingErr) {
    const msg = klingErr instanceof Error ? klingErr.message : String(klingErr)
    throw new ContentPolicyExhaustedError(
      `Vertex policy exhausted (${vertexAttempts} attempts); Direct Kling failed: ${msg}`,
      vertexAttempts,
      lastError
    )
  }
}

/**
 * 3-Tier Role-Based LLM Router
 *
 * Decouples creative brilliance, high-volume drafting, and mechanical extraction:
 * - `tier1_showrunner`: Blueprint creative pitching, Showrunner critique, climax turns,
 *   and cross-model eval judging. Uses Vercel AI Gateway Tier 1 model if configured
 *   (or canary override), cleanly falling back to Vertex Gemini Pro/Flash.
 * - `tier2_scene_writer`: High-volume script drafting & Blueprint JSON compilation.
 *   Uses Vertex Gemini workhorse (`gemini-3.8-flash`) with adaptive thinkingLevel.
 * - `tier3_ledger_extractor`: Continuity ledger updates, JSON extraction, classification.
 *   Uses Vertex Gemini Flash-Lite (`gemini-3.5-flash-lite`) at minimal thinking.
 */

import {
  GEMINI_PRODUCT_MODELS,
  getGeminiProductModel,
  type GeminiThinkingLevel,
} from '@/lib/config/modelConfig'
import {
  generateText,
  type TextGenerationOptions,
  type TextGenerationResult,
} from '@/lib/vertexai/gemini'
import {
  generateTextViaAiGateway,
  isAiGatewayConfigured,
} from './aiGatewayClient'
import {
  resolveCanaryModelForRequest,
  resolveCanaryModelForRequestAsync,
  type CanarySurface,
} from '@/lib/models/canaryOverrideStore'

export type ModelTier =
  | 'tier1_showrunner'
  | 'tier2_scene_writer'
  | 'tier3_ledger_extractor'

export interface TierGenerationOptions extends Omit<TextGenerationOptions, 'model'> {
  tier: ModelTier
  surface: CanarySurface
  /** Explicit model override (e.g. during Admin Bake-Off evals) */
  explicitModelId?: string
  /** Optional provider override ('vertex' | 'ai_gateway' | 'auto') */
  provider?: 'vertex' | 'ai_gateway' | 'auto'
  isAdmin?: boolean
  bucketKey?: string
}

export interface TierRouteDecision {
  tier: ModelTier
  surface: CanarySurface
  provider: 'vertex' | 'ai_gateway'
  modelId: string
  thinkingLevel: GeminiThinkingLevel
  isCanary: boolean
}

const DEFAULT_TIER1_GATEWAY_MODEL =
  process.env.SCENEFLOW_TIER1_GATEWAY_MODEL?.trim() || 'anthropic/claude-sonnet-4.6'

export interface TierRouteOptions {
  tier: ModelTier
  surface: CanarySurface
  explicitModelId?: string
  provider?: 'vertex' | 'ai_gateway' | 'auto'
  thinkingLevel?: GeminiThinkingLevel
  isAdmin?: boolean
  bucketKey?: string
}

function resolveOverrideRoute(
  options: TierRouteOptions,
  overrideModelId: string,
  overrideProvider: 'vertex' | 'ai_gateway' | 'auto' | undefined,
  isCanary: boolean
): TierRouteDecision {
  const gatewayReady = isAiGatewayConfigured()
  const id = overrideModelId.trim()
  const isNonGoogle = id.includes('/') && !id.toLowerCase().startsWith('google/')
  const useGateway =
    overrideProvider === 'ai_gateway' ||
    (overrideProvider !== 'vertex' && isNonGoogle && gatewayReady)
  return {
    tier: options.tier,
    surface: options.surface,
    provider: useGateway ? 'ai_gateway' : 'vertex',
    modelId: id,
    thinkingLevel: options.thinkingLevel || defaultThinkingForTier(options.tier),
    isCanary,
  }
}

function resolveDefaultTierRoute(options: TierRouteOptions): TierRouteDecision {
  const gatewayReady = isAiGatewayConfigured()
  if (options.tier === 'tier1_showrunner') {
    if (options.provider !== 'vertex' && gatewayReady && process.env.ENABLE_AI_GATEWAY_TIER1 === 'true') {
      return {
        tier: options.tier,
        surface: options.surface,
        provider: 'ai_gateway',
        modelId: DEFAULT_TIER1_GATEWAY_MODEL,
        thinkingLevel: options.thinkingLevel || 'high',
        isCanary: false,
      }
    }
    return {
      tier: options.tier,
      surface: options.surface,
      provider: 'vertex',
      modelId: getGeminiProductModel('blueprint'),
      thinkingLevel: options.thinkingLevel || 'high',
      isCanary: false,
    }
  }

  if (options.tier === 'tier3_ledger_extractor') {
    return {
      tier: options.tier,
      surface: options.surface,
      provider: 'vertex',
      modelId: GEMINI_PRODUCT_MODELS.lite,
      thinkingLevel: options.thinkingLevel || 'minimal',
      isCanary: false,
    }
  }

  // Default: tier2_scene_writer
  return {
    tier: options.tier,
    surface: options.surface,
    provider: 'vertex',
    modelId: getGeminiProductModel('script'),
    thinkingLevel: options.thinkingLevel || 'medium',
    isCanary: false,
  }
}

export function resolveTierRoute(options: TierRouteOptions): TierRouteDecision {
  if (options.explicitModelId) {
    return resolveOverrideRoute(options, options.explicitModelId, options.provider, false)
  }

  const canary = resolveCanaryModelForRequest({
    surface: options.surface,
    isAdmin: options.isAdmin,
    bucketKey: options.bucketKey,
  })
  if (canary.active && canary.modelId) {
    return resolveOverrideRoute(options, canary.modelId, canary.provider, true)
  }

  return resolveDefaultTierRoute(options)
}

export async function resolveTierRouteAsync(options: TierRouteOptions): Promise<TierRouteDecision> {
  if (options.explicitModelId) {
    return resolveOverrideRoute(options, options.explicitModelId, options.provider, false)
  }

  const canary = await resolveCanaryModelForRequestAsync({
    surface: options.surface,
    isAdmin: options.isAdmin,
    bucketKey: options.bucketKey,
  })
  if (canary.active && canary.modelId) {
    return resolveOverrideRoute(options, canary.modelId, canary.provider, true)
  }

  return resolveDefaultTierRoute(options)
}

function defaultThinkingForTier(tier: ModelTier): GeminiThinkingLevel {
  if (tier === 'tier1_showrunner') return 'high'
  if (tier === 'tier3_ledger_extractor') return 'minimal'
  return 'medium'
}

/**
 * Execute a tiered LLM generation with automatic AI Gateway -> Vertex fallback.
 */
export async function generateWithTier(
  prompt: string,
  options: TierGenerationOptions
): Promise<TextGenerationResult & { routeDecision: TierRouteDecision }> {
  const decision = await resolveTierRouteAsync(options)

  if (decision.provider === 'ai_gateway') {
    try {
      const gwResult = await generateTextViaAiGateway(prompt, {
        model: decision.modelId,
        systemInstruction: options.systemInstruction,
        temperature: options.temperature,
        topP: options.topP,
        maxOutputTokens: options.maxOutputTokens,
        responseMimeType: options.responseMimeType,
        timeoutMs: options.timeoutMs,
        surface: options.surface,
        projectId: options.projectId,
        userId: options.userId,
      })
      return { ...gwResult, routeDecision: decision }
    } catch (err) {
      if (options.disableModelFallback) throw err
      console.warn(
        `[TierRouter] AI Gateway failed for ${decision.modelId}, falling back to Vertex Gemini:`,
        err instanceof Error ? err.message : err
      )
      const fallbackModel =
        options.tier === 'tier3_ledger_extractor'
          ? GEMINI_PRODUCT_MODELS.lite
          : getGeminiProductModel('blueprint')
      const fallbackResult = await generateText(prompt, {
        ...options,
        model: fallbackModel,
        thinkingLevel: decision.thinkingLevel,
        surface: options.surface,
      })
      return {
        ...fallbackResult,
        downgraded: true,
        requestedModelId: decision.modelId,
        routeDecision: { ...decision, provider: 'vertex', modelId: fallbackModel },
      }
    }
  }

  const vertexResult = await generateText(prompt, {
    ...options,
    model: decision.modelId,
    thinkingLevel: decision.thinkingLevel,
    surface: options.surface,
  })
  return { ...vertexResult, routeDecision: decision }
}

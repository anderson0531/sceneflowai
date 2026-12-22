import {
  GEMINI_PRODUCT_MODELS,
  GEMINI_TEXT_MODELS_PREVIOUS,
  type GeminiThinkingLevel,
} from '@/lib/config/modelConfig'
import { isRetryableError } from '@/lib/utils/retry'

/**
 * Maximum model-downgrade hops allowed specifically on TIMEOUT errors so a
 * slow/overloaded prompt never cascades through 5+ models (4+ minutes) and
 * drops all the way to legacy 3.5/2.5 Flash.
 */
export const MAX_TIMEOUT_FALLBACK_HOPS = 2

/**
 * Minimum remaining wall-clock budget (ms) worth starting another timeout
 * failover hop. Below this threshold we fail cleanly instead of risking a
 * hard Vercel maxDuration SIGKILL.
 */
export const MIN_TIMEOUT_FAILOVER_BUDGET_MS = 15_000

/**
 * Compute the per-attempt timeout (ms) for a timeout-triggered fallback hop.
 *
 * Steps down cleanly across hops (e.g. 95–110s → 75s → 60s) instead of
 * repeating a 110s timeout three times (330s > 300s Vercel maxDuration), and
 * clamps to any remaining wall-clock `remainingBudgetMs`.
 */
export function computeTimeoutFailoverMs(params: {
  baseTimeoutMs: number
  timeoutHopsUsed: number
  remainingBudgetMs?: number
}): number {
  const { baseTimeoutMs, timeoutHopsUsed, remainingBudgetMs } = params
  const hopCapMs =
    timeoutHopsUsed === 0
      ? baseTimeoutMs > 90_000
        ? 75_000
        : 60_000
      : 60_000
  const steppedMs = Math.min(baseTimeoutMs, hopCapMs)
  if (typeof remainingBudgetMs === 'number' && Number.isFinite(remainingBudgetMs)) {
    return Math.max(0, Math.min(steppedMs, Math.floor(remainingBudgetMs)))
  }
  return steppedMs
}

/**
 * Step down thinking depth when failing over after a timeout so the fallback
 * model finishes quickly instead of repeating the same thinking bottleneck.
 */
export function stepDownThinkingLevel(
  level?: GeminiThinkingLevel
): GeminiThinkingLevel {
  switch (level) {
    case 'xhigh':
      return 'high'
    case 'high':
      return 'medium'
    case 'medium':
    case 'low':
    case 'minimal':
    default:
      return 'low'
  }
}

/**
 * Ordered quota / 404 fallback:
 * Gemini 4 Neon → Gemini 4 Hydrogen → Gemini 3.8 Flash → 3.6 Flash → 3.5 Flash → lite → 2.5 Flash.
 */
export const GEMINI_QUOTA_FALLBACK_CHAIN = [
  GEMINI_PRODUCT_MODELS.flagship,
  GEMINI_PRODUCT_MODELS.gen4Fast,
  GEMINI_PRODUCT_MODELS.workhorse,
  GEMINI_PRODUCT_MODELS.prior,
  GEMINI_TEXT_MODELS_PREVIOUS['3.5-flash'],
  GEMINI_PRODUCT_MODELS.lite,
  GEMINI_TEXT_MODELS_PREVIOUS['2.5-flash'],
] as const

export function isGeminiQuotaError(error: unknown): boolean {
  const status = (error as { status?: number })?.status
  if (status === 429) return true
  const message = error instanceof Error ? error.message : String(error)
  if (!isRetryableError(error, status)) return false
  const lower = message.toLowerCase()
  return (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  )
}

export function isGeminiTimeoutError(error: unknown): boolean {
  const code = (error as { code?: string })?.code
  if (code === 'TIMEOUT' || code === 'ETIMEDOUT') return true
  const message = error instanceof Error ? error.message : String(error)
  const lower = message.toLowerCase()
  return (
    lower.includes('timed out') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('timeout')
  )
}

/**
 * True when a Gemini request failed due to quota exhaustion, timeout, or transient
 * backend unavailability (502/503/504) and should step down the model fallback chain.
 */
export function isGeminiFailoverError(error: unknown): boolean {
  if (isGeminiQuotaError(error) || isGeminiTimeoutError(error)) return true
  const status = (error as { status?: number })?.status
  if (status === 502 || status === 503 || status === 504) return true
  const message = error instanceof Error ? error.message : String(error)
  const lower = message.toLowerCase()
  return (
    lower.includes('502') ||
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('service unavailable') ||
    lower.includes('temporarily unavailable') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded')
  )
}

/**
 * Legacy or non-chain Gemini models that should step onto the main fallback chain
 * instead of dead-ending when throttled, unavailable, or timed out.
 */
const LEGACY_FALLBACK_ENTRY: Record<string, string> = {
  'gemini-3.1-pro-preview': GEMINI_PRODUCT_MODELS.gen4Fast,
  'gemini-3.1-pro': GEMINI_PRODUCT_MODELS.gen4Fast,
  'gemini-4-argon': GEMINI_PRODUCT_MODELS.flagship,
  'gemini-4-carbon': GEMINI_PRODUCT_MODELS.flagship,
  'gemini-4-neon-fast': GEMINI_PRODUCT_MODELS.flagship,
}

/** Next model in the quota/timeout fallback chain, or null when exhausted. */
export function getNextGeminiFallbackModel(currentModel: string): string | null {
  const model = currentModel.trim()
  if (LEGACY_FALLBACK_ENTRY[model]) {
    return LEGACY_FALLBACK_ENTRY[model]
  }
  const idx = GEMINI_QUOTA_FALLBACK_CHAIN.indexOf(
    model as (typeof GEMINI_QUOTA_FALLBACK_CHAIN)[number]
  )
  if (idx === -1) return null
  if (idx >= GEMINI_QUOTA_FALLBACK_CHAIN.length - 1) return null
  return GEMINI_QUOTA_FALLBACK_CHAIN[idx + 1]
}

export const VERTEX_QUOTA_EXHAUSTED_USER_MESSAGE =
  'Vertex quota exhausted — try again in a minute or run one scene at a time.'

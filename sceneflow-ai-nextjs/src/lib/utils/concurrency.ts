import {
  AdaptiveConcurrencyController,
  extractRetryAfterMs,
  isRateLimitError,
  type ConcurrencyStepDownControl,
  type ConcurrencyStepDownEvent,
} from './adaptive-concurrency'

export type { ConcurrencyStepDownControl, ConcurrencyStepDownEvent }

export interface ConcurrencyLimitOptions<R = unknown> {
  /** Enable automatic concurrency step-down when 429 / rate-limit errors occur (default: true). */
  adaptive429?: boolean
  /** Minimum concurrency floor when stepping down (default: 1 = sequential). */
  minConcurrency?: number
  /** Number of 429 hits before dropping straight to sequential (default: 2). */
  sequentialThreshold?: number
  /** Brief pacing cooldown (ms) after a 429 before admitting the next task. */
  cooldownMs?: number
  /** Optional detector for callers that return rate-limited results instead of throwing. */
  isRateLimitedResult?: (result: R) => boolean
  /** Callback fired whenever 429 step-down reduces concurrency. */
  onStepDown?: (event: ConcurrencyStepDownEvent) => void
  /** Optional AbortSignal to stop admitting new items. */
  signal?: AbortSignal
  /** Optional label for diagnostic logs. */
  label?: string
}

/**
 * Run async work over `items` with at most `limit` in flight. Results keep input order.
 * Automatically steps down concurrency (halving on 1st 429, sequential on 2nd 429)
 * whenever HTTP 429 / rate-limit errors are thrown or reported via `control.reportRateLimit()`.
 */
export async function runWithConcurrencyLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number, control: ConcurrencyStepDownControl) => Promise<R>,
  options?: ConcurrencyLimitOptions<R>
): Promise<R[]> {
  if (items.length === 0) return []
  const opts = options ?? {}
  const cap = Math.max(1, Math.floor(limit) || 1)
  const adaptive429 = opts.adaptive429 !== false
  const controller = new AdaptiveConcurrencyController({
    initialConcurrency: cap,
    minConcurrency: opts.minConcurrency ?? 1,
    sequentialThreshold: opts.sequentialThreshold ?? 2,
    cooldownMs: opts.cooldownMs,
    onStepDown: opts.onStepDown,
    label: opts.label,
  })
  const control = controller.getControl()
  const results: R[] = new Array(items.length)
  let next = 0
  let failed = false

  async function worker(): Promise<void> {
    for (;;) {
      if (failed || next >= items.length || opts.signal?.aborted) return

      if (adaptive429) {
        await controller.acquire(opts.signal)
      }

      if (failed || next >= items.length || opts.signal?.aborted) {
        if (adaptive429) controller.release()
        return
      }

      const i = next++
      try {
        const result = await fn(items[i], i, control)
        results[i] = result
        if (adaptive429 && opts.isRateLimitedResult?.(result)) {
          controller.reportRateLimit()
        }
      } catch (err) {
        if (adaptive429 && isRateLimitError(err)) {
          controller.reportRateLimit({ retryAfterMs: extractRetryAfterMs(err) })
        }
        failed = true
        throw err
      } finally {
        if (adaptive429) controller.release()
      }
    }
  }

  const n = Math.min(cap, items.length)
  await Promise.all(Array.from({ length: n }, () => worker()))
  return results
}

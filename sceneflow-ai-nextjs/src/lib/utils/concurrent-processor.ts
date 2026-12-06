/**
 * Concurrent Processor Utility
 * 
 * Processes an array of async tasks with controlled concurrency using a semaphore pattern.
 * Designed for batch operations like storyboard image generation where we want parallelism
 * without overwhelming API rate limits.
 */

import {
  computeSteppedDownConcurrency,
  extractRetryAfterMs,
  isRateLimitError,
  type ConcurrencyStepDownControl,
  type ConcurrencyStepDownEvent,
} from './adaptive-concurrency'

export interface ConcurrentTask<T> {
  id: string | number
  execute: (control: ConcurrencyStepDownControl) => Promise<T>
}

export interface ConcurrentResult<T> {
  id: string | number
  status: 'fulfilled' | 'rejected'
  value?: T
  error?: Error
}

export interface ConcurrentProgressEvent<T> {
  type: 'start' | 'complete' | 'error' | 'batch-complete'
  taskId: string | number
  result?: T
  error?: Error
  completed: number
  total: number
  inProgress: number
  pending: number
  /** Current active concurrency cap (may be stepped down after 429s). */
  concurrencyLimit?: number
}

export type ProgressCallback<T> = (event: ConcurrentProgressEvent<T>) => void

export interface ProcessWithConcurrencyOptions<T = unknown> {
  /** Automatically step down concurrency when 429 / rate-limit errors occur (default: true). */
  adaptive429?: boolean
  /** Minimum concurrency floor when stepping down (default: 1 = sequential). */
  minConcurrency?: number
  /** Rate-limit hit count that drops concurrency straight to sequential (default: 2). */
  sequentialThreshold?: number
  /** Brief pacing cooldown (ms) applied after a 429 before admitting the next task. */
  cooldownMs?: number
  /** Upper bound (ms) when honoring a server Retry-After hint (default: 15000ms). */
  maxCooldownMs?: number
  /** Optional detector for tasks that return a rate-limited value rather than throwing. */
  isRateLimitedResult?: (value: T) => boolean
  /** Callback fired whenever 429 step-down reduces concurrency. */
  onStepDown?: (event: ConcurrencyStepDownEvent) => void
  /** Optional label for diagnostic logs. */
  label?: string
}

/**
 * Process an array of async tasks with controlled concurrency and automatic
 * 429 concurrency step-down (halves on 1st 429, drops to sequential on 2nd 429).
 * 
 * @param tasks - Array of tasks with id and execute function
 * @param concurrencyLimit - Maximum number of concurrent tasks (default: 3)
 * @param onProgress - Optional callback for progress updates
 * @param retryFailures - Whether to retry failed tasks once at the end (default: true)
 * @param options - Optional adaptive 429 step-down configuration
 * @returns Array of results with status, value, and error for each task
 */
export async function processWithConcurrency<T>(
  tasks: ConcurrentTask<T>[],
  concurrencyLimit: number = 3,
  onProgress?: ProgressCallback<T>,
  retryFailures: boolean = true,
  options?: ProcessWithConcurrencyOptions<T>
): Promise<ConcurrentResult<T>[]> {
  const opts = options ?? {}
  const results: Map<string | number, ConcurrentResult<T>> = new Map()
  const pendingTasks = [...tasks]
  const inProgressIds = new Set<string | number>()
  let completedCount = 0

  const adaptive429 = opts.adaptive429 !== false
  const minConcurrency = Math.max(1, Math.floor(opts.minConcurrency ?? 1))
  const sequentialThreshold = Math.max(1, Math.floor(opts.sequentialThreshold ?? 2))
  const isTestEnv = typeof process !== 'undefined' && Boolean(process.env?.VITEST)
  const baseCooldownMs =
    opts.cooldownMs !== undefined
      ? Math.max(0, Math.floor(opts.cooldownMs))
      : isTestEnv
        ? 0
        : 1_500
  const maxCooldownMs = Math.max(
    baseCooldownMs,
    Math.floor(opts.maxCooldownMs ?? 15_000)
  )

  let effectiveLimit = Math.max(minConcurrency, Math.floor(concurrencyLimit) || 1)
  let rateLimitHits = 0
  let cooldownUntil = 0

  const reportRateLimit = (rateOpts?: { retryAfterMs?: number; count?: number }) => {
    if (!adaptive429) return
    const count = Math.max(1, Math.floor(rateOpts?.count ?? 1))
    rateLimitHits += count
    const previousLimit = effectiveLimit
    const nextLimit = computeSteppedDownConcurrency({
      currentConcurrency: effectiveLimit,
      rateLimitHits,
      minConcurrency,
      sequentialThreshold,
    })
    effectiveLimit = Math.min(effectiveLimit, nextLimit)

    const retryAfterHint =
      typeof rateOpts?.retryAfterMs === 'number' &&
      Number.isFinite(rateOpts.retryAfterMs) &&
      rateOpts.retryAfterMs > 0
        ? Math.min(maxCooldownMs, Math.round(rateOpts.retryAfterMs))
        : 0
    const appliedCooldownMs =
      baseCooldownMs > 0 || retryAfterHint > 0
        ? Math.min(maxCooldownMs, Math.max(baseCooldownMs, retryAfterHint))
        : 0
    if (appliedCooldownMs > 0) {
      cooldownUntil = Math.max(cooldownUntil, Date.now() + appliedCooldownMs)
    }

    if (effectiveLimit < previousLimit) {
      const tag = opts.label ? `:${opts.label}` : ''
      console.warn(
        `[ConcurrentProcessor${tag}] 429 step-down: ${previousLimit} -> ${effectiveLimit} (hits=${rateLimitHits}, cooldown=${appliedCooldownMs}ms)`
      )
    }
    opts.onStepDown?.({
      previousLimit,
      nextLimit: effectiveLimit,
      rateLimitHits,
      cooldownMs: appliedCooldownMs,
    })
  }

  const control: ConcurrencyStepDownControl = {
    reportRateLimit,
    getConcurrency: () => effectiveLimit,
    getRateLimitHits: () => rateLimitHits,
  }

  const emitProgress = (
    type: ConcurrentProgressEvent<T>['type'],
    taskId: string | number,
    result?: T,
    error?: Error
  ) => {
    if (onProgress) {
      onProgress({
        type,
        taskId,
        result,
        error,
        completed: completedCount,
        total: tasks.length,
        inProgress: inProgressIds.size,
        pending: pendingTasks.length,
        concurrencyLimit: effectiveLimit,
      })
    }
  }

  const executeTask = async (task: ConcurrentTask<T>): Promise<void> => {
    inProgressIds.add(task.id)
    emitProgress('start', task.id)

    try {
      const result = await task.execute(control)
      completedCount++
      results.set(task.id, { id: task.id, status: 'fulfilled', value: result })
      if (adaptive429 && opts.isRateLimitedResult?.(result)) {
        reportRateLimit()
      }
      emitProgress('complete', task.id, result)
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err))
      if (adaptive429 && isRateLimitError(err)) {
        reportRateLimit({ retryAfterMs: extractRetryAfterMs(err, maxCooldownMs) })
      }
      results.set(task.id, { id: task.id, status: 'rejected', error })
      emitProgress('error', task.id, undefined, error)
    } finally {
      inProgressIds.delete(task.id)
    }
  }

  // Process tasks with controlled concurrency (dynamically honoring 429 step-downs)
  const processNextBatch = async (): Promise<void> => {
    const activeTasks: Promise<void>[] = []

    while (pendingTasks.length > 0 || activeTasks.length > 0) {
      // Start new tasks up to current effective concurrency limit
      while (pendingTasks.length > 0 && inProgressIds.size < effectiveLimit) {
        if (cooldownUntil > Date.now()) {
          break
        }
        const task = pendingTasks.shift()!
        const taskPromise = executeTask(task).then(() => {
          // Remove from active tasks when done
          const index = activeTasks.indexOf(taskPromise)
          if (index > -1) activeTasks.splice(index, 1)
        })
        activeTasks.push(taskPromise)
      }

      if (pendingTasks.length > 0 && inProgressIds.size < effectiveLimit && cooldownUntil > Date.now()) {
        const waitMs = Math.max(0, cooldownUntil - Date.now())
        if (activeTasks.length > 0) {
          await Promise.race([delay(waitMs), ...activeTasks])
        } else {
          await delay(waitMs)
        }
        continue
      }

      // Wait for at least one task to complete before continuing
      if (activeTasks.length > 0) {
        await Promise.race(activeTasks)
      }
    }
  }

  await processNextBatch()

  // Retry failed tasks once if enabled — sequentially when rate limits occurred
  if (retryFailures) {
    const failedTasks = tasks.filter(t => results.get(t.id)?.status === 'rejected')
    
    if (failedTasks.length > 0) {
      if (adaptive429 && rateLimitHits > 0 && effectiveLimit > minConcurrency) {
        const previousLimit = effectiveLimit
        effectiveLimit = minConcurrency
        console.warn(
          `[ConcurrentProcessor] Stepping down retry pass to concurrency=${effectiveLimit} after ${rateLimitHits} rate-limit hit(s)`
        )
        opts.onStepDown?.({
          previousLimit,
          nextLimit: effectiveLimit,
          rateLimitHits,
          cooldownMs: 0,
        })
      }
      console.log(
        `[ConcurrentProcessor] Retrying ${failedTasks.length} failed tasks (concurrency=${effectiveLimit})...`
      )
      
      // Reset for retry - don't count retries in completedCount
      pendingTasks.push(...failedTasks)
      
      await processNextBatch()
    }
  }

  // Return results in original task order
  return tasks.map(t => results.get(t.id)!)
}

/**
 * Chunk an array into smaller arrays of specified size.
 * Useful for batch processing with size limits.
 */
export function chunkArray<T>(array: T[], chunkSize: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < array.length; i += chunkSize) {
    chunks.push(array.slice(i, i + chunkSize))
  }
  return chunks
}

/**
 * Create a delay promise for rate limiting between batches.
 */
export function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Default concurrency limits based on operation type.
 * Can be extended based on subscription tier later.
 */
export const CONCURRENCY_DEFAULTS = {
  IMAGE_GENERATION: 6,
  AUDIO_GENERATION: 6,
  VIDEO_GENERATION: 4,
  API_CALLS: 6
} as const

/** Vertex image quotas — override via env for staging/prod tuning. */
export const VERTEX_IMAGE_CONCURRENCY = {
  geminiFlashImage: Number(process.env.VERTEX_GEMINI_FLASH_IMAGE_CONCURRENCY ?? 6),
  imagen: Number(process.env.VERTEX_IMAGEN_CONCURRENCY ?? 6),
} as const

export const SCENE_EXPRESS_BEAT_CONCURRENCY = VERTEX_IMAGE_CONCURRENCY.geminiFlashImage

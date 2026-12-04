/**
 * Paced Background Queue for Blueprint Beat Illustrations
 *
 * Runs beat storyboard generation with a controlled concurrency ceiling
 * (default: 2 concurrent runs, matching the Production Agent) instead of
 * firing a monolithic single-request burst across 12–15+ beats.
 *
 * Key guarantees:
 * - Respects max concurrency (default 2) with initial worker stagger and brief
 *   inter-beat pacing to avoid Vertex AI 429 bursts.
 * - Adapts automatically on HTTP 429 / RESOURCE_EXHAUSTED: enters a shared
 *   cooldown window, drops active concurrency from 2 -> 1 (sequential mode),
 *   and retries rate-limited beats up to `maxRetries` times.
 * - Stops immediately on fatal non-retryable errors (e.g., 402 Insufficient
 *   credits, 401 Unauthorized) without firing remaining beats.
 * - Supports live per-beat completion callbacks and clean AbortSignal cancel
 *   so already-illustrated beats remain persisted.
 */

export const BEAT_ILLUSTRATION_CONCURRENCY = 2
export const BEAT_ILLUSTRATION_STAGGER_MS = 750
export const BEAT_ILLUSTRATION_INTER_BEAT_DELAY_MS = 350
export const BEAT_ILLUSTRATION_RATE_LIMIT_COOLDOWN_MS = 5000
export const BEAT_ILLUSTRATION_MAX_COOLDOWN_MS = 25000
export const BEAT_ILLUSTRATION_MAX_RETRIES = 2

export interface BeatIllustrationStepOutcome<T = unknown> {
  ok: boolean
  status?: number
  error?: string
  retryable?: boolean
  retryAfterMs?: number
  data?: T
}

export interface BeatIllustrationProgress {
  completed: number
  failed: number
  total: number
  inFlight: number
  activeIndices: number[]
  throttledToSequential: boolean
}

export interface BeatIllustrationFailure {
  beatIndex: number
  status?: number
  error: string
}

export interface BeatIllustrationQueueResult<T = unknown> {
  completedIndices: number[]
  resultsByIndex: Record<number, T>
  failedItems: BeatIllustrationFailure[]
  total: number
  aborted: boolean
  fatalError?: { status?: number; message: string }
  throttledToSequential: boolean
  retriesAttempted: number
}

export interface RunBeatIllustrationQueueOptions<T = unknown> {
  indices: number[]
  concurrency?: number
  staggerMs?: number
  interBeatDelayMs?: number
  rateLimitCooldownMs?: number
  maxRetries?: number
  signal?: AbortSignal
  /** Injectable sleep for deterministic unit tests. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
  runBeat: (beatIndex: number, attempt: number, signal?: AbortSignal) => Promise<BeatIllustrationStepOutcome<T>>
  onBeatComplete?: (beatIndex: number, data: T) => void | Promise<void>
  onProgress?: (progress: BeatIllustrationProgress) => void
  onRateLimitThrottle?: (info: { beatIndex: number; attempt: number; cooldownMs: number }) => void
}

const RATE_LIMIT_PATTERNS = [
  '429',
  'resource_exhausted',
  'resource exhausted',
  'rate limit',
  'rate-limit',
  'too many requests',
  'quota',
  'vertexdispatchdeferred',
  'temporarily overloaded',
]

/**
 * Returns true when a beat illustration error represents a Vertex/API rate limit
 * that should trigger adaptive sequential throttling and cooldown retry.
 */
export function isBeatIllustrationRateLimitError(status?: number, message?: string): boolean {
  if (status === 429) return true
  if (!message) return false
  const lower = message.toLowerCase()
  return RATE_LIMIT_PATTERNS.some((pattern) => lower.includes(pattern))
}

/**
 * Returns true when an error should halt the entire queue immediately rather
 * than continuing to attempt subsequent beats (e.g., out of credits or auth).
 */
export function isBeatIllustrationFatalError(status?: number, message?: string): boolean {
  if (status === 401 || status === 402 || status === 403 || status === 404) {
    return true
  }
  if (!message) return false
  const lower = message.toLowerCase()
  return (
    lower.includes('insufficient credits') ||
    lower.includes('unauthorized') ||
    lower.includes('no blueprint variant')
  )
}

/**
 * Collect the ordered list of beat indices to illustrate.
 * Unlike the legacy 12-beat batch cap, this includes ALL unillustrated beats
 * (e.g. 15+ beats) because each beat executes as an isolated paced job.
 */
export function collectBeatIndicesToIllustrate(
  beats: Array<Record<string, unknown>> | undefined | null,
  options?: { beatIndex?: number; force?: boolean }
): number[] {
  if (!Array.isArray(beats) || beats.length === 0) return []
  if (typeof options?.beatIndex === 'number') {
    const idx = options.beatIndex
    return idx >= 0 && idx < beats.length ? [idx] : []
  }
  const force = Boolean(options?.force)
  const indices: number[] = []
  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i] || {}
    const hasImg = Boolean(beat.imageUrl || beat.storyboardStillUrl || beat.stillUrl)
    if (force || !hasImg) {
      indices.push(i)
    }
  }
  return indices
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Execute beat illustrations with bounded concurrency (default 2), initial
 * stagger, adaptive 429 cooldown + drop to sequential mode (concurrency = 1),
 * live progress updates, and AbortSignal cancellation.
 */
export async function runBeatIllustrationQueue<T = unknown>(
  options: RunBeatIllustrationQueueOptions<T>
): Promise<BeatIllustrationQueueResult<T>> {
  const {
    indices,
    concurrency = BEAT_ILLUSTRATION_CONCURRENCY,
    staggerMs = BEAT_ILLUSTRATION_STAGGER_MS,
    interBeatDelayMs = BEAT_ILLUSTRATION_INTER_BEAT_DELAY_MS,
    rateLimitCooldownMs = BEAT_ILLUSTRATION_RATE_LIMIT_COOLDOWN_MS,
    maxRetries = BEAT_ILLUSTRATION_MAX_RETRIES,
    signal,
    sleep = defaultSleep,
    runBeat,
    onBeatComplete,
    onProgress,
    onRateLimitThrottle,
  } = options

  const total = indices.length
  const completedIndices: number[] = []
  const resultsByIndex: Record<number, T> = {}
  const failedItems: BeatIllustrationFailure[] = []

  if (total === 0) {
    return {
      completedIndices,
      resultsByIndex,
      failedItems,
      total: 0,
      aborted: Boolean(signal?.aborted),
      throttledToSequential: false,
      retriesAttempted: 0,
    }
  }

  const pending: Array<{ beatIndex: number; attempt: number }> = indices.map((beatIndex) => ({
    beatIndex,
    attempt: 0,
  }))
  const activeSet = new Set<number>()

  const initialWorkers = Math.max(1, Math.min(Math.floor(concurrency) || 1, total))
  let effectiveConcurrency = initialWorkers
  let runningWorkers = initialWorkers
  let throttledToSequential = false
  let cooldownUntilMs = 0
  let retriesAttempted = 0
  let fatalError: { status?: number; message: string } | undefined

  const emitProgress = () => {
    onProgress?.({
      completed: completedIndices.length,
      failed: failedItems.length,
      total,
      inFlight: activeSet.size,
      activeIndices: Array.from(activeSet).sort((a, b) => a - b),
      throttledToSequential,
    })
  }

  emitProgress()

  const worker = async (workerIndex: number): Promise<void> => {
    let retired = false
    const retire = () => {
      if (!retired) {
        retired = true
        runningWorkers -= 1
      }
    }

    try {
      if (workerIndex > 0 && staggerMs > 0) {
        await sleep(workerIndex * staggerMs, signal)
      }

      let completedOnThisWorker = 0

      while (true) {
        if (signal?.aborted || fatalError) {
          break
        }

        // If 429 throttling reduced concurrency to 1, retire surplus workers
        // while keeping at least 1 active worker alive to drain the queue.
        if (runningWorkers > effectiveConcurrency) {
          retire()
          break
        }

        const now = Date.now()
        if (cooldownUntilMs > now) {
          const targetCooldown = cooldownUntilMs
          await sleep(targetCooldown - now, signal)
          if (cooldownUntilMs <= targetCooldown) {
            cooldownUntilMs = 0
          }
          continue
        }

        const item = pending.shift()
        if (!item) {
          break
        }

        if (completedOnThisWorker > 0 && interBeatDelayMs > 0) {
          await sleep(interBeatDelayMs, signal)
          if (signal?.aborted || fatalError) {
            pending.unshift(item)
            break
          }
          if (runningWorkers > effectiveConcurrency) {
            pending.unshift(item)
            retire()
            break
          }
        }

        const { beatIndex, attempt } = item
        activeSet.add(beatIndex)
        emitProgress()

        let outcome: BeatIllustrationStepOutcome<T>
        try {
          outcome = await runBeat(beatIndex, attempt, signal)
        } catch (err) {
          const isAbort =
            signal?.aborted ||
            (err instanceof Error && err.name === 'AbortError')
          if (isAbort) {
            activeSet.delete(beatIndex)
            emitProgress()
            break
          }
          outcome = {
            ok: false,
            error: err instanceof Error ? err.message : 'Beat illustration failed',
          }
        }

        activeSet.delete(beatIndex)

        if (signal?.aborted) {
          emitProgress()
          break
        }

        if (outcome.ok) {
          completedIndices.push(beatIndex)
          if (outcome.data !== undefined) {
            resultsByIndex[beatIndex] = outcome.data
            await onBeatComplete?.(beatIndex, outcome.data)
          }
          completedOnThisWorker += 1
          emitProgress()
          continue
        }

        const errMessage = outcome.error || 'Beat illustration failed'
        if (isBeatIllustrationFatalError(outcome.status, errMessage)) {
          fatalError = { status: outcome.status, message: errMessage }
          emitProgress()
          break
        }

        const isRateLimit =
          outcome.retryable === true ||
          isBeatIllustrationRateLimitError(outcome.status, errMessage)

        if (isRateLimit) {
          if (effectiveConcurrency > 1) {
            effectiveConcurrency = 1
            throttledToSequential = true
          }

          if (attempt < maxRetries) {
            const nextAttempt = attempt + 1
            retriesAttempted += 1
            const baseWait = Math.max(
              rateLimitCooldownMs * nextAttempt,
              outcome.retryAfterMs ?? 0
            )
            const cooldownMs = Math.min(BEAT_ILLUSTRATION_MAX_COOLDOWN_MS, baseWait)
            cooldownUntilMs = Math.max(cooldownUntilMs, Date.now() + cooldownMs)
            onRateLimitThrottle?.({ beatIndex, attempt: nextAttempt, cooldownMs })
            pending.push({ beatIndex, attempt: nextAttempt })
            emitProgress()
            continue
          }
        }

        failedItems.push({
          beatIndex,
          status: outcome.status,
          error: errMessage,
        })
        emitProgress()
      }
    } finally {
      retire()
    }
  }

  await Promise.all(
    Array.from({ length: initialWorkers }, (_, idx) => worker(idx))
  )

  return {
    completedIndices: completedIndices.sort((a, b) => a - b),
    resultsByIndex,
    failedItems: failedItems.sort((a, b) => a.beatIndex - b.beatIndex),
    total,
    aborted: Boolean(signal?.aborted),
    ...(fatalError ? { fatalError } : {}),
    throttledToSequential,
    retriesAttempted,
  }
}

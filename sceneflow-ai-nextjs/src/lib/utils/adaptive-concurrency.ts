/**
 * Adaptive 429 Concurrency Step-Down Controller
 *
 * Shared primitive for all SceneFlow Agent runners and batch utilities.
 * Starts at the requested concurrency, immediately halves concurrency on the
 * first HTTP 429 / rate-limit error, and drops straight to sequential (1) on
 * repeated 429s so runs finish cleanly instead of burning longer in retry
 * backoffs than a sequential run would take.
 */

export interface ConcurrencyStepDownEvent {
  previousLimit: number
  nextLimit: number
  rateLimitHits: number
  cooldownMs: number
}

export interface ConcurrencyStepDownControl {
  /** Report a 429 / rate-limit signal so the pool immediately steps down concurrency. */
  reportRateLimit: (options?: { retryAfterMs?: number; count?: number }) => void
  /** Current active concurrency cap after any step-downs. */
  getConcurrency: () => number
  /** Total 429 / rate-limit signals observed in this run. */
  getRateLimitHits: () => number
}

export interface AdaptiveConcurrencyOptions {
  /** Starting concurrency cap (clamped >= 1). */
  initialConcurrency: number
  /** Minimum concurrency floor after step-down (default: 1 = sequential). */
  minConcurrency?: number
  /**
   * Number of rate-limit signals at which concurrency drops directly to
   * `minConcurrency` (default: 2).
   * - Hit 1: halves concurrency (e.g. 8 -> 4, 6 -> 3, 4 -> 2, 3 -> 1, 2 -> 1)
   * - Hit 2+: drops to sequential (`1`) and stays pinned for the rest of the run
   */
  sequentialThreshold?: number
  /**
   * Brief pacing cooldown (ms) applied after a 429 before admitting the next
   * item. Defaults to 1500ms in production (0ms under Vitest unless explicitly set).
   */
  cooldownMs?: number
  /** Upper bound (ms) when honoring a server Retry-After hint (default: 15000ms). */
  maxCooldownMs?: number
  /** Called whenever a 429 triggers step-down or rate-limit pacing. */
  onStepDown?: (event: ConcurrencyStepDownEvent) => void
  /** Optional label for diagnostic logs. */
  label?: string
}

const DEFAULT_STEP_DOWN_COOLDOWN_MS = 1_500
const DEFAULT_MAX_STEP_DOWN_COOLDOWN_MS = 15_000

function createAbortError(): Error {
  const err = new Error('The operation was aborted')
  err.name = 'AbortError'
  return err
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  if (signal?.aborted) return Promise.reject(createAbortError())
  return new Promise<void>((resolve, reject) => {
    let settled = false
    const onAbort = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(createAbortError())
    }
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Detect HTTP 429 / Vertex / TTS / provider rate-limit errors across agents.
 */
export function isRateLimitError(error: unknown, status?: number): boolean {
  if (status === 429) return true
  if (!error) return false

  if (typeof error === 'object') {
    const e = error as {
      name?: unknown
      code?: unknown
      status?: unknown
      isByokRateLimit?: unknown
      response?: { status?: unknown }
    }
    if (e.name === 'AbortError' || e.code === 'ABORT_ERR') {
      return false
    }
    if (
      e.status === 429 ||
      e.response?.status === 429 ||
      e.isByokRateLimit === true ||
      e.name === 'ByokRateLimitError' ||
      e.name === 'GoogleTtsRateLimitedError'
    ) {
      return true
    }
  }

  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : String(error)
  const lower = message.toLowerCase()

  return (
    /\b429\b/.test(lower) ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('rate-limit') ||
    lower.includes('rate_limit') ||
    lower.includes('rate limited') ||
    lower.includes('too many requests') ||
    lower.includes('too_many_requests') ||
    lower.includes('quota exceeded') ||
    lower.includes('quota limit') ||
    lower.includes('throughput limit')
  )
}

/**
 * Extract a bounded Retry-After delay (ms) from an error or HTTP Response.
 */
export function extractRetryAfterMs(
  error: unknown,
  maxCapMs: number = DEFAULT_MAX_STEP_DOWN_COOLDOWN_MS
): number | undefined {
  const cap = Math.max(0, maxCapMs)
  if (error && typeof error === 'object') {
    const e = error as {
      retryAfterMs?: unknown
      retryAfterSec?: unknown
      response?: { headers?: { get?: (name: string) => string | null } }
    }
    if (typeof e.retryAfterMs === 'number' && Number.isFinite(e.retryAfterMs) && e.retryAfterMs > 0) {
      return Math.min(cap, Math.round(e.retryAfterMs))
    }
    if (typeof e.retryAfterSec === 'number' && Number.isFinite(e.retryAfterSec) && e.retryAfterSec > 0) {
      return Math.min(cap, Math.round(e.retryAfterSec * 1000))
    }
    const header = e.response?.headers?.get?.('retry-after')
    if (header) {
      const parsedHeader = parseRetryAfterHeaderMs(header)
      if (parsedHeader !== undefined) {
        return Math.min(cap, parsedHeader)
      }
    }
  }

  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : String(error ?? '')
  const match = message.match(/retry\s+after\s+(\d+)\s*(?:seconds?|secs?|\bs\b)/i)
  if (match) {
    const seconds = parseInt(match[1], 10)
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(cap, seconds * 1000)
    }
  }
  return undefined
}

export function parseRetryAfterHeaderMs(header: string | null | undefined): number | undefined {
  if (!header || typeof header !== 'string') return undefined
  const trimmed = header.trim()
  if (!trimmed) return undefined
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const sec = Number(trimmed)
    return Number.isFinite(sec) && sec >= 0 ? Math.round(sec * 1000) : undefined
  }
  const parsedDate = Date.parse(trimmed)
  if (Number.isFinite(parsedDate)) {
    return Math.max(0, parsedDate - Date.now())
  }
  return undefined
}

/**
 * Pure helper to compute the next stepped-down concurrency cap given the
 * current concurrency and cumulative 429 hit count.
 */
export function computeSteppedDownConcurrency(args: {
  currentConcurrency: number
  rateLimitHits: number
  minConcurrency?: number
  sequentialThreshold?: number
}): number {
  const min = Math.max(1, Math.floor(args.minConcurrency ?? 1))
  const current = Math.max(min, Math.floor(args.currentConcurrency))
  const threshold = Math.max(1, Math.floor(args.sequentialThreshold ?? 2))

  if (args.rateLimitHits >= threshold) {
    return min
  }
  return Math.max(min, Math.floor(current / 2))
}

export class AdaptiveConcurrencyController {
  private readonly minLimit: number
  private readonly sequentialThreshold: number
  private readonly baseCooldownMs: number
  private readonly maxCooldownMs: number
  private readonly onStepDown?: (event: ConcurrencyStepDownEvent) => void
  private readonly label?: string

  private currentLimit: number
  private inFlight = 0
  private rateLimitHits = 0
  private cooldownUntil = 0
  private readonly waiters: Array<() => void> = []

  constructor(options: AdaptiveConcurrencyOptions) {
    this.minLimit = Math.max(1, Math.floor(options.minConcurrency ?? 1))
    this.currentLimit = Math.max(this.minLimit, Math.floor(options.initialConcurrency) || 1)
    this.sequentialThreshold = Math.max(1, Math.floor(options.sequentialThreshold ?? 2))
    const isTestEnv = typeof process !== 'undefined' && Boolean(process.env?.VITEST)
    this.baseCooldownMs =
      options.cooldownMs !== undefined
        ? Math.max(0, Math.floor(options.cooldownMs))
        : isTestEnv
          ? 0
          : DEFAULT_STEP_DOWN_COOLDOWN_MS
    this.maxCooldownMs = Math.max(
      this.baseCooldownMs,
      Math.floor(options.maxCooldownMs ?? DEFAULT_MAX_STEP_DOWN_COOLDOWN_MS)
    )
    this.onStepDown = options.onStepDown
    this.label = options.label
  }

  getConcurrency(): number {
    return this.currentLimit
  }

  getInFlight(): number {
    return this.inFlight
  }

  getRateLimitHits(): number {
    return this.rateLimitHits
  }

  getControl(): ConcurrencyStepDownControl {
    return {
      reportRateLimit: (opts) => this.reportRateLimit(opts),
      getConcurrency: () => this.currentLimit,
      getRateLimitHits: () => this.rateLimitHits,
    }
  }

  reportRateLimit(options?: { retryAfterMs?: number; count?: number }): void {
    const count = Math.max(1, Math.floor(options?.count ?? 1))
    this.rateLimitHits += count

    const previousLimit = this.currentLimit
    const nextLimit = computeSteppedDownConcurrency({
      currentConcurrency: this.currentLimit,
      rateLimitHits: this.rateLimitHits,
      minConcurrency: this.minLimit,
      sequentialThreshold: this.sequentialThreshold,
    })
    this.currentLimit = Math.min(this.currentLimit, nextLimit)

    const retryAfterHint =
      typeof options?.retryAfterMs === 'number' && Number.isFinite(options.retryAfterMs) && options.retryAfterMs > 0
        ? Math.min(this.maxCooldownMs, Math.round(options.retryAfterMs))
        : 0
    const appliedCooldownMs =
      this.baseCooldownMs > 0 || retryAfterHint > 0
        ? Math.min(this.maxCooldownMs, Math.max(this.baseCooldownMs, retryAfterHint))
        : 0

    if (appliedCooldownMs > 0) {
      this.cooldownUntil = Math.max(this.cooldownUntil, Date.now() + appliedCooldownMs)
    }

    if (this.currentLimit < previousLimit) {
      const tag = this.label ? `:${this.label}` : ''
      console.warn(
        `[AdaptiveConcurrency${tag}] 429 step-down: ${previousLimit} -> ${this.currentLimit} (hits=${this.rateLimitHits}, cooldown=${appliedCooldownMs}ms)`
      )
    }

    this.onStepDown?.({
      previousLimit,
      nextLimit: this.currentLimit,
      rateLimitHits: this.rateLimitHits,
      cooldownMs: appliedCooldownMs,
    })
  }

  async acquire(signal?: AbortSignal): Promise<void> {
    while (true) {
      if (signal?.aborted) {
        throw createAbortError()
      }

      const now = Date.now()
      if (this.cooldownUntil > now) {
        await sleepWithAbort(this.cooldownUntil - now, signal)
        continue
      }

      if (this.inFlight < this.currentLimit) {
        this.inFlight += 1
        return
      }

      await new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
          reject(createAbortError())
          return
        }
        let settled = false
        const onAbort = () => {
          if (settled) return
          settled = true
          const idx = this.waiters.indexOf(onWake)
          if (idx >= 0) this.waiters.splice(idx, 1)
          reject(createAbortError())
        }
        const onWake = () => {
          if (settled) return
          settled = true
          signal?.removeEventListener('abort', onAbort)
          resolve()
        }
        signal?.addEventListener('abort', onAbort, { once: true })
        this.waiters.push(onWake)
      })
    }
  }

  release(): void {
    this.inFlight = Math.max(0, this.inFlight - 1)
    if (this.inFlight < this.currentLimit) {
      const next = this.waiters.shift()
      if (next) next()
    }
  }

  async run<T>(fn: (control: ConcurrencyStepDownControl) => Promise<T>, signal?: AbortSignal): Promise<T> {
    await this.acquire(signal)
    try {
      return await fn(this.getControl())
    } finally {
      this.release()
    }
  }
}

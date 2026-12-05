/**
 * Sequential Pacing & Adaptive 429 Backoff for Blueprint Audio (Studio + Share)
 *
 * Cloud Text-to-Speech Gemini-TTS (`gemini-2.5-flash-tts`) enforces tight burst
 * rate limits. Firing 3 concurrent client look-ahead requests x 6 concurrent
 * server chunks (up to 18 simultaneous calls) or 25 back-to-back share clips
 * with 0ms spacing reliably triggers HTTP 429 RESOURCE_EXHAUSTED errors.
 *
 * This module enforces strictly sequential execution (concurrency = 1) with
 * gentle inter-call pacing and automatic cooldown escalation when any 429 is
 * encountered.
 */

export const BLUEPRINT_TTS_CHUNK_CONCURRENCY = 1
export const BLUEPRINT_TTS_INTER_CHUNK_DELAY_MS = 450
export const BLUEPRINT_TTS_RATE_LIMIT_COOLDOWN_MS = 5000

export const SHARE_AUDIO_INTER_ITEM_DELAY_MS = 250
export const SHARE_AUDIO_RATE_LIMIT_PACE_MS = 2500
export const SHARE_AUDIO_RATE_LIMIT_COOLDOWN_MS = 6000
export const SHARE_AUDIO_MAX_COOLDOWN_MS = 20_000
/** Soft budget under Vercel's 300s maxDuration so partial progress saves cleanly with headroom. */
export const SHARE_AUDIO_TIME_BUDGET_MS = 210_000

const RATE_LIMIT_PATTERNS = [
  '429',
  'resource_exhausted',
  'resource exhausted',
  'rate limit',
  'rate-limit',
  'too many requests',
  'quota exceeded',
]

export function isTtsRateLimitError(errorOrStatus?: unknown, message?: string): boolean {
  if (typeof errorOrStatus === 'number') {
    if (errorOrStatus === 429) return true
  } else if (errorOrStatus && typeof errorOrStatus === 'object') {
    const status = (errorOrStatus as { status?: unknown }).status
    if (status === 429) return true
    const errMsg = (errorOrStatus as { message?: unknown }).message
    if (typeof errMsg === 'string') {
      const lower = errMsg.toLowerCase()
      if (RATE_LIMIT_PATTERNS.some((p) => lower.includes(p))) return true
    }
  } else if (typeof errorOrStatus === 'string') {
    const lower = errorOrStatus.toLowerCase()
    if (RATE_LIMIT_PATTERNS.some((p) => lower.includes(p))) return true
  }

  if (message) {
    const lower = message.toLowerCase()
    if (RATE_LIMIT_PATTERNS.some((p) => lower.includes(p))) return true
  }

  return false
}

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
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

export interface SequentialAudioPacerOptions {
  baseDelayMs?: number
  throttledDelayMs?: number
  rateLimitCooldownMs?: number
  maxCooldownMs?: number
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
}

export interface SequentialAudioPacer {
  /** Wait the required inter-call pace + any active 429 cooldown before issuing the next TTS call. */
  waitBeforeNext: (signal?: AbortSignal) => Promise<void>
  /** Record a 429 / rate-limit event, escalate to throttled pacing, and schedule a cooldown. */
  noteRateLimit: (retryAfterMs?: number) => number
  /** True once a 429 has occurred during this run. */
  isThrottled: () => boolean
  /** Number of TTS calls started through this pacer. */
  getCallCount: () => number
}

export function createSequentialAudioPacer(
  options: SequentialAudioPacerOptions = {}
): SequentialAudioPacer {
  const {
    baseDelayMs = SHARE_AUDIO_INTER_ITEM_DELAY_MS,
    throttledDelayMs = SHARE_AUDIO_RATE_LIMIT_PACE_MS,
    rateLimitCooldownMs = SHARE_AUDIO_RATE_LIMIT_COOLDOWN_MS,
    maxCooldownMs = SHARE_AUDIO_MAX_COOLDOWN_MS,
    sleep = abortableSleep,
  } = options

  let callsStarted = 0
  let rateLimitHits = 0
  let pendingCooldownMs = 0

  return {
    async waitBeforeNext(signal?: AbortSignal): Promise<void> {
      if (signal?.aborted) return

      const currentDelay =
        pendingCooldownMs > 0
          ? pendingCooldownMs
          : callsStarted > 0
            ? rateLimitHits > 0
              ? throttledDelayMs
              : baseDelayMs
            : 0

      pendingCooldownMs = 0
      if (currentDelay > 0) {
        await sleep(currentDelay, signal)
      }
      if (!signal?.aborted) {
        callsStarted += 1
      }
    },

    noteRateLimit(retryAfterMs?: number): number {
      rateLimitHits += 1
      const computed = Math.max(
        rateLimitCooldownMs * Math.min(rateLimitHits, 3),
        retryAfterMs ?? 0
      )
      const cooldown = Math.min(maxCooldownMs, computed)
      pendingCooldownMs = Math.max(pendingCooldownMs, cooldown)
      return cooldown
    },

    isThrottled(): boolean {
      return rateLimitHits > 0
    },

    getCallCount(): number {
      return callsStarted
    },
  }
}

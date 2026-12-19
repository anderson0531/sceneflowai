/**
 * Distributed Leaky-Bucket Dispatch Pacer for Google Cloud / Gemini Flash TTS.
 *
 * Mirrors `vertexDispatchBucket.ts` so concurrent White-Label Intake Blueprint
 * builds and Production Agent audio runs across Vercel serverless isolates space
 * their TTS requests cleanly instead of bursting into Cloud TTS 429s.
 *
 * - Uses Upstash Redis (`KV_REST_API_URL` / `UPSTASH_REDIS_REST_URL`) when configured.
 * - Falls back seamlessly to an in-process metronome when Redis is unavailable.
 * - Set `TTS_DISPATCH_INTERVAL_MS=0` to disable pacing completely.
 */

export const DEFAULT_TTS_DISPATCH_INTERVAL_MS = 250
export const DEFAULT_TTS_DISPATCH_MAX_WAIT_MS = 20_000
const REDIS_EVAL_TIMEOUT_MS = 2_000
const REDIS_KEY_TTL_MS = 120_000

export const TTS_DISPATCH_EVAL_SCRIPT = `
local now = tonumber(ARGV[1])
local interval = tonumber(ARGV[2])
local maxWait = tonumber(ARGV[3])
local nextAt = tonumber(redis.call('GET', KEYS[1]) or '0')
local start = math.max(now, nextAt)
local wait = start - now
if wait > maxWait then
  return {wait, nextAt, 0}
end
local updated = start + interval
redis.call('SET', KEYS[1], tostring(updated), 'PX', '${REDIS_KEY_TTL_MS}')
return {wait, updated, 1}
`.trim()

export class TtsDispatchDeferredError extends Error {
  readonly retryAfterMs: number

  constructor(retryAfterMs: number) {
    super(`TTS dispatch deferred: rate limit window busy (retry after ${retryAfterMs}ms)`)
    this.name = 'TtsDispatchDeferredError'
    this.retryAfterMs = retryAfterMs
  }
}

export interface AcquireTtsDispatchOptions {
  namespace?: string
  intervalMs?: number
  maxWaitMs?: number
  signal?: AbortSignal
  now?: number
  /** Force running even inside VITEST (unit tests targeting this bucket directly). */
  forceInTest?: boolean
}

export interface TtsDispatchSlotResult {
  waitedMs: number
  nextAt: number
  backend: 'redis' | 'memory' | 'disabled'
}

const memoryNextAt = new Map<string, number>()
let redisWarnLogged = false

function parseNonNegativeMs(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) return fallback
  return Math.floor(n)
}

export function getTtsDispatchIntervalMs(): number {
  return parseNonNegativeMs(process.env.TTS_DISPATCH_INTERVAL_MS, DEFAULT_TTS_DISPATCH_INTERVAL_MS)
}

export function getTtsDispatchMaxWaitMs(): number {
  return parseNonNegativeMs(process.env.TTS_DISPATCH_MAX_WAIT_MS, DEFAULT_TTS_DISPATCH_MAX_WAIT_MS)
}

export function ttsDispatchKey(namespace = 'platform'): string {
  const ns = namespace.trim() || 'platform'
  return `${ns}:tts:dispatch:gemini-flash`
}

function redisConfig(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return null
  return { url: url.replace(/\/$/, ''), token }
}

function sleepMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      const aborted = new Error('TTS dispatch wait aborted')
      aborted.name = 'AbortError'
      reject(aborted)
    }
    if (signal?.aborted) {
      onAbort()
      return
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export function reserveTtsSlotInMemory(
  key: string,
  now: number,
  intervalMs: number,
  maxWaitMs: number
): { waitMs: number; nextAt: number; reserved: boolean } {
  const existing = memoryNextAt.get(key) ?? 0
  const start = Math.max(now, existing)
  const waitMs = start - now
  if (waitMs > maxWaitMs) {
    return { waitMs, nextAt: existing, reserved: false }
  }
  const updated = start + intervalMs
  memoryNextAt.set(key, updated)
  return { waitMs, nextAt: updated, reserved: true }
}

export function resetTtsDispatchBucketForTests(): void {
  memoryNextAt.clear()
  redisWarnLogged = false
}

/**
 * Claim the next available global TTS dispatch slot and wait until it opens.
 */
export async function acquireTtsDispatchSlot(
  options: AcquireTtsDispatchOptions = {}
): Promise<TtsDispatchSlotResult> {
  if ((process.env.VITEST || process.env.NODE_ENV === 'test') && !options.forceInTest) {
    return { waitedMs: 0, nextAt: Date.now(), backend: 'disabled' }
  }

  const intervalMs = options.intervalMs ?? getTtsDispatchIntervalMs()
  if (intervalMs <= 0) {
    return { waitedMs: 0, nextAt: options.now ?? Date.now(), backend: 'disabled' }
  }

  const maxWaitMs = options.maxWaitMs ?? getTtsDispatchMaxWaitMs()
  const now = options.now ?? Date.now()
  const key = ttsDispatchKey(options.namespace)
  const redis = redisConfig()

  let waitMs = 0
  let nextAt = now + intervalMs
  let reserved = true
  let backend: 'redis' | 'memory' = 'memory'

  if (redis) {
    try {
      const response = await fetch(`${redis.url}/eval`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          script: TTS_DISPATCH_EVAL_SCRIPT,
          keys: [key],
          arguments: [String(now), String(intervalMs), String(maxWaitMs)],
        }),
        signal: AbortSignal.timeout(REDIS_EVAL_TIMEOUT_MS),
      })
      if (!response.ok) {
        throw new Error(`TTS dispatch Redis eval failed: HTTP ${response.status}`)
      }
      const payload = (await response.json()) as { result?: unknown }
      if (!Array.isArray(payload.result) || payload.result.length < 3) {
        throw new Error('TTS dispatch Redis eval returned unexpected payload')
      }
      waitMs = Number(payload.result[0])
      nextAt = Number(payload.result[1])
      reserved = Number(payload.result[2]) === 1
      backend = 'redis'
      if (reserved) {
        memoryNextAt.set(key, Math.max(memoryNextAt.get(key) ?? 0, nextAt))
      }
    } catch (err) {
      if (!redisWarnLogged) {
        redisWarnLogged = true
        console.warn('[TTS Dispatch] Redis unavailable; falling back to in-process TTS pacing', err)
      }
      const local = reserveTtsSlotInMemory(key, now, intervalMs, maxWaitMs)
      waitMs = local.waitMs
      nextAt = local.nextAt
      reserved = local.reserved
      backend = 'memory'
    }
  } else {
    const local = reserveTtsSlotInMemory(key, now, intervalMs, maxWaitMs)
    waitMs = local.waitMs
    nextAt = local.nextAt
    reserved = local.reserved
    backend = 'memory'
  }

  if (!reserved) {
    throw new TtsDispatchDeferredError(waitMs)
  }

  if (waitMs > 0) {
    await sleepMs(waitMs, options.signal)
  }

  return { waitedMs: waitMs, nextAt, backend }
}

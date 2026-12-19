/**
 * Process-wide cap on concurrent video generations.
 *
 * Video Agent and Take each open their own HTTP request. Without a shared
 * admission lock, one Fluid instance will run every request that arrives.
 * The cap matches CONCURRENCY_DEFAULTS.VIDEO_GENERATION (two). It is not
 * distributed across serverless instances.
 */

import { CONCURRENCY_DEFAULTS } from '@/lib/utils/concurrent-processor'

/**
 * Returns the active per-isolate concurrent video generation limit.
 * Configurable via `VERTEX_VIDEO_MAX_CONCURRENCY` (clamped 1..16) so raising
 * Vertex / Kling concurrent run quotas unlocks parallel clip throughput with
 * zero code changes. Defaults to `CONCURRENCY_DEFAULTS.VIDEO_GENERATION` (2).
 */
export function getVideoGenerationGateMax(): number {
  const raw = process.env.VERTEX_VIDEO_MAX_CONCURRENCY?.trim()
  if (!raw) return CONCURRENCY_DEFAULTS.VIDEO_GENERATION
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed < 1) return CONCURRENCY_DEFAULTS.VIDEO_GENERATION
  return Math.min(16, Math.max(1, Math.floor(parsed)))
}

let inFlight = 0
const waiters: Array<() => void> = []

export async function runInVideoGenerationGate<T>(fn: () => Promise<T>): Promise<T> {
  while (inFlight >= getVideoGenerationGateMax()) {
    await new Promise<void>((resolve) => {
      waiters.push(resolve)
    })
  }
  inFlight += 1
  try {
    return await fn()
  } finally {
    inFlight = Math.max(0, inFlight - 1)
    waiters.shift()?.()
  }
}

/** Test-only. */
export function resetVideoGenerationGateForTests(): void {
  inFlight = 0
  waiters.length = 0
}

export function getVideoGenerationGateInFlight(): number {
  return inFlight
}

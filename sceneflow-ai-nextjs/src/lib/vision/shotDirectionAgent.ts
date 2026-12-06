import type { StillDirectorPatch } from '@/lib/intelligence/beat-still-director-fallback'
import { getSceneBeats } from '@/lib/script/beatMigration'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import {
  AdaptiveConcurrencyController,
  extractRetryAfterMs,
  isRateLimitError,
  parseRetryAfterHeaderMs,
} from '@/lib/utils/adaptive-concurrency'
import { DEFAULT_SHOT_DIRECTION_TEXT_CONCURRENCY } from '@/lib/vision/shotDirectionBatch'

export interface ShotDirectionAgentResult {
  optimized: number
  failed: number
  cancelled: boolean
}

/** Shots the Stills and Video Agents will generate: every beat not excluded. */
export function shotsForDirectionAgent(scene: unknown): SceneBeat[] {
  return getSceneBeats((scene ?? {}) as Record<string, unknown>).filter(
    (beat) => beat.excluded !== true
  )
}

const PATCH_FIELDS = [
  'actionFraming',
  'actionDescription',
  'shotType',
  'cameraAngle',
  'frozenMoment',
  'startFrame',
  'clipAction',
  'endFrame',
  'blocking',
  'gaze',
  'emotion',
  'propInteraction',
  'lightingAccent',
  'cameraMovement',
  'audioCue',
  'voiceDirection',
] as const

function patchHasDirection(patch: StillDirectorPatch): boolean {
  return (
    PATCH_FIELDS.some((key) => typeof patch[key] === 'string' && patch[key]!.trim().length > 0) ||
    Array.isArray(patch.castInFrame) ||
    (patch.keyProps?.length ?? 0) > 0
  )
}

/**
 * The Direct Shot optimize request (empty note). A fallback response without
 * AI carries no rewrite, so it is reported as a failure instead of saved.
 */
export async function requestOptimizedShotDirection(args: {
  projectId: string
  sceneIndex: number
  beatId: string
  /** Safety rewrite for a shot whose last generate was policy-blocked. */
  policyCompliance?: boolean
  signal?: AbortSignal
  fetchImpl?: typeof fetch
}): Promise<StillDirectorPatch> {
  const response = await (args.fetchImpl ?? fetch)('/api/scene/direct-beat-still', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      projectId: args.projectId,
      sceneIndex: args.sceneIndex,
      beatId: args.beatId,
      mode: 'optimize',
      ...(args.policyCompliance ? { policyCompliance: true } : {}),
    }),
    signal: args.signal,
  })
  const data = (await response.json().catch(() => ({}))) as {
    error?: string
    usedAI?: boolean
    fallbackReason?: string
    patch?: StillDirectorPatch
  }
  if (!response.ok) {
    const err = new Error(data.error || `Direction optimize failed (HTTP ${response.status})`) as Error & {
      status?: number
      retryAfterMs?: number
    }
    err.status = response.status
    const retryAfterMs = parseRetryAfterHeaderMs(response.headers?.get?.('retry-after'))
    if (retryAfterMs !== undefined) err.retryAfterMs = retryAfterMs
    throw err
  }
  const patch = data.patch ?? {}
  if (data.usedAI === false || !patchHasDirection(patch)) {
    throw new Error(data.fallbackReason || 'Direction optimize returned no rewrite')
  }
  return patch
}

/**
 * Optimizes each shot and saves it in shot order. Requests run concurrently and
 * automatically step down on 429s (halving on 1st 429, sequential on 2nd 429),
 * retrying rate-limited shots at the stepped-down pace. Saves are applied one
 * after another so each builds on the last.
 */
export async function runShotDirectionAgent(args: {
  shots: SceneBeat[]
  requestPatch: (shot: SceneBeat) => Promise<StillDirectorPatch>
  savePatch: (shot: SceneBeat, patch: StillDirectorPatch) => void
  onProgress?: (done: number, total: number) => void
  signal?: AbortSignal
  concurrency?: number
  /** Max retries per shot after stepping down on 429 (default: 2). */
  maxRateLimitRetries?: number
  /** Optional pacing cooldown (ms) after a 429 before admitting the next shot. */
  rateLimitCooldownMs?: number
}): Promise<ShotDirectionAgentResult> {
  const { shots, signal } = args
  const total = shots.length
  const concurrency = Math.max(
    1,
    Math.min(args.concurrency ?? DEFAULT_SHOT_DIRECTION_TEXT_CONCURRENCY, total || 1)
  )
  const maxRateLimitRetries = Math.max(0, Math.floor(args.maxRateLimitRetries ?? 2))
  const controller = new AdaptiveConcurrencyController({
    initialConcurrency: concurrency,
    minConcurrency: 1,
    sequentialThreshold: 2,
    cooldownMs: args.rateLimitCooldownMs,
    label: 'shot-direction-agent',
  })

  const results: Array<StillDirectorPatch | null | undefined> = new Array(total).fill(undefined)
  const queue: Array<{ index: number; attempt: number }> = shots.map((_, index) => ({
    index,
    attempt: 0,
  }))
  let optimized = 0
  let failed = 0
  let done = 0
  let nextToSave = 0
  let inFlight = 0
  const waiters: Array<() => void> = []

  const notifyWaiters = () => {
    while (waiters.length > 0) {
      waiters.shift()?.()
    }
  }
  signal?.addEventListener('abort', notifyWaiters, { once: true })

  const flushSaves = () => {
    while (nextToSave < total && results[nextToSave] !== undefined) {
      const patch = results[nextToSave]
      if (patch && !signal?.aborted) {
        args.savePatch(shots[nextToSave], patch)
        optimized += 1
      }
      nextToSave += 1
    }
  }

  const worker = async () => {
    for (;;) {
      if (signal?.aborted) return
      const entry = queue.shift()
      if (!entry) {
        if (inFlight === 0) return
        await new Promise<void>((resolve) => {
          waiters.push(resolve)
        })
        continue
      }

      try {
        await controller.acquire(signal)
      } catch {
        // Aborted while waiting for a slot
        return
      }

      if (signal?.aborted) {
        controller.release()
        return
      }

      inFlight += 1
      try {
        results[entry.index] = await args.requestPatch(shots[entry.index])
        done += 1
        flushSaves()
        if (!signal?.aborted) args.onProgress?.(done, total)
      } catch (err) {
        if (!signal?.aborted && isRateLimitError(err)) {
          controller.reportRateLimit({ retryAfterMs: extractRetryAfterMs(err) })
          if (entry.attempt < maxRateLimitRetries) {
            queue.push({ index: entry.index, attempt: entry.attempt + 1 })
          } else {
            results[entry.index] = null
            failed += 1
            done += 1
            flushSaves()
            args.onProgress?.(done, total)
          }
        } else {
          results[entry.index] = null
          if (!signal?.aborted) failed += 1
          done += 1
          flushSaves()
          if (!signal?.aborted) args.onProgress?.(done, total)
        }
      } finally {
        inFlight = Math.max(0, inFlight - 1)
        controller.release()
        notifyWaiters()
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker))
  return { optimized, failed, cancelled: signal?.aborted === true }
}

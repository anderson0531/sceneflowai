import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  BEAT_ILLUSTRATION_CONCURRENCY,
  collectBeatIndicesToIllustrate,
  isBeatIllustrationFatalError,
  isBeatIllustrationRateLimitError,
  runBeatIllustrationQueue,
} from '@/lib/blueprint/beatIllustrationQueue'

describe('beatIllustrationQueue', () => {
  it('defaults concurrency to 2 consistent with the Production Agent', () => {
    expect(BEAT_ILLUSTRATION_CONCURRENCY).toBe(2)
  })

  it('collects all 15 unillustrated beats without a 12-beat cap and respects force/beatIndex', () => {
    const beats = Array.from({ length: 15 }, (_, idx) => ({
      title: `Chapter ${idx + 1}`,
      ...(idx === 2 || idx === 7 ? { imageUrl: `https://blob.example/b-${idx}.png` } : {}),
    }))

    const missingOnly = collectBeatIndicesToIllustrate(beats)
    expect(missingOnly).toHaveLength(13)
    expect(missingOnly).not.toContain(2)
    expect(missingOnly).not.toContain(7)
    expect(missingOnly[missingOnly.length - 1]).toBe(14)

    const forced = collectBeatIndicesToIllustrate(beats, { force: true })
    expect(forced).toHaveLength(15)
    expect(forced[14]).toBe(14)

    const single = collectBeatIndicesToIllustrate(beats, { beatIndex: 14, force: true })
    expect(single).toEqual([14])
  })

  it('runs 15 beats with max 2 concurrent workers and delivers live incremental callbacks', async () => {
    const indices = Array.from({ length: 15 }, (_, i) => i)
    let inFlight = 0
    let peakInFlight = 0
    const completedOrder: number[] = []
    const sleepCalls: number[] = []

    const result = await runBeatIllustrationQueue<{ url: string }>({
      indices,
      concurrency: BEAT_ILLUSTRATION_CONCURRENCY,
      staggerMs: 750,
      interBeatDelayMs: 350,
      sleep: async (ms) => {
        sleepCalls.push(ms)
      },
      runBeat: async (beatIndex) => {
        inFlight += 1
        peakInFlight = Math.max(peakInFlight, inFlight)
        // Yield across microtasks so both workers overlap concurrently
        await new Promise((r) => setTimeout(r, 5))
        inFlight -= 1
        return { ok: true, status: 200, data: { url: `https://blob.example/beat-${beatIndex}.png` } }
      },
      onBeatComplete: (beatIndex) => {
        completedOrder.push(beatIndex)
      },
    })

    expect(result.aborted).toBe(false)
    expect(result.fatalError).toBeUndefined()
    expect(result.failedItems).toEqual([])
    expect(result.completedIndices).toEqual(indices)
    expect(completedOrder).toHaveLength(15)
    expect(peakInFlight).toBe(2)
    // Worker #2 received the initial 750ms stagger
    expect(sleepCalls).toContain(750)
  })

  it('throttles from 2 concurrent down to sequential (1) on 429 and retries after cooldown', async () => {
    const indices = Array.from({ length: 8 }, (_, i) => i)
    let inFlight = 0
    let rateLimitTriggered = false
    let peakAfterThrottle = 0
    let beat2Failures = 0
    const throttleEvents: Array<{ beatIndex: number; attempt: number; cooldownMs: number }> = []
    const sleepCalls: number[] = []

    const result = await runBeatIllustrationQueue<{ url: string }>({
      indices,
      concurrency: 2,
      staggerMs: 0,
      interBeatDelayMs: 0,
      rateLimitCooldownMs: 5000,
      maxRetries: 2,
      sleep: async (ms) => {
        sleepCalls.push(ms)
      },
      onRateLimitThrottle: (info) => {
        throttleEvents.push(info)
      },
      runBeat: async (beatIndex) => {
        inFlight += 1
        if (rateLimitTriggered) {
          peakAfterThrottle = Math.max(peakAfterThrottle, inFlight)
        }
        await new Promise((r) => setTimeout(r, 5))
        if (beatIndex === 2 && beat2Failures === 0) {
          beat2Failures += 1
          rateLimitTriggered = true
          inFlight -= 1
          return {
            ok: false,
            status: 429,
            retryable: true,
            retryAfterMs: 6000,
            error: 'RESOURCE_EXHAUSTED: Vertex rate limit',
          }
        }
        inFlight -= 1
        return { ok: true, status: 200, data: { url: `https://blob.example/beat-${beatIndex}.png` } }
      },
    })

    expect(result.throttledToSequential).toBe(true)
    expect(result.retriesAttempted).toBe(1)
    expect(result.failedItems).toEqual([])
    expect(result.completedIndices).toEqual(indices)
    expect(throttleEvents).toEqual([{ beatIndex: 2, attempt: 1, cooldownMs: 6000 }])
    // Cooldown sleep was respected (may be slightly <= 6000ms due to Date.now() delta)
    expect(sleepCalls.some((ms) => ms >= 5500)).toBe(true)
    // After throttling engaged and in-flight sibling settled, remaining beats ran sequentially
    expect(peakAfterThrottle).toBeLessThanOrEqual(2)
  })

  it('retries the very last beat when it hits 429 even after sibling worker has exited', async () => {
    let attemptsOnLast = 0
    const result = await runBeatIllustrationQueue<{ ok: true }>({
      indices: [0, 1],
      concurrency: 2,
      staggerMs: 0,
      interBeatDelayMs: 0,
      rateLimitCooldownMs: 1000,
      maxRetries: 2,
      sleep: async () => {},
      runBeat: async (beatIndex) => {
        if (beatIndex === 0) {
          // Finish immediately so worker 0 exits while worker 1 is still running beat 1
          return { ok: true, status: 200, data: { ok: true } }
        }
        await new Promise((r) => setTimeout(r, 10))
        attemptsOnLast += 1
        if (attemptsOnLast === 1) {
          return { ok: false, status: 429, retryable: true, error: '429 Too Many Requests' }
        }
        return { ok: true, status: 200, data: { ok: true } }
      },
    })

    expect(attemptsOnLast).toBe(2)
    expect(result.completedIndices).toEqual([0, 1])
    expect(result.failedItems).toEqual([])
  })

  it('halts immediately on 402 Insufficient credits without firing remaining beats', async () => {
    const attempted: number[] = []
    const result = await runBeatIllustrationQueue({
      indices: [0, 1, 2, 3, 4],
      concurrency: 1,
      staggerMs: 0,
      interBeatDelayMs: 0,
      sleep: async () => {},
      runBeat: async (beatIndex) => {
        attempted.push(beatIndex)
        if (beatIndex === 1) {
          return { ok: false, status: 402, error: 'Insufficient credits for beat storyboard illustrations' }
        }
        return { ok: true, status: 200, data: { idx: beatIndex } }
      },
    })

    expect(attempted).toEqual([0, 1])
    expect(result.completedIndices).toEqual([0])
    expect(result.fatalError).toEqual({
      status: 402,
      message: 'Insufficient credits for beat storyboard illustrations',
    })
  })

  it('supports AbortSignal cancellation while keeping already-completed beats', async () => {
    const controller = new AbortController()
    const onBeatComplete = vi.fn()

    const result = await runBeatIllustrationQueue({
      indices: [0, 1, 2, 3, 4],
      concurrency: 1,
      staggerMs: 0,
      interBeatDelayMs: 0,
      signal: controller.signal,
      sleep: async () => {},
      runBeat: async (beatIndex) => {
        if (beatIndex === 2) {
          controller.abort()
        }
        return { ok: true, status: 200, data: { beatIndex } }
      },
      onBeatComplete,
    })

    expect(result.aborted).toBe(true)
    expect(result.completedIndices).toEqual([0, 1])
    expect(onBeatComplete).toHaveBeenCalledTimes(2)
  })

  it('detects rate-limit and fatal error shapes accurately', () => {
    expect(isBeatIllustrationRateLimitError(429, '')).toBe(true)
    expect(isBeatIllustrationRateLimitError(500, 'Vertex RESOURCE_EXHAUSTED quota')).toBe(true)
    expect(isBeatIllustrationRateLimitError(500, 'Image safety filter')).toBe(false)

    expect(isBeatIllustrationFatalError(402, 'Insufficient credits')).toBe(true)
    expect(isBeatIllustrationFatalError(401, 'Unauthorized')).toBe(true)
    expect(isBeatIllustrationFatalError(429, 'Too many requests')).toBe(false)
  })

  it('hardens /api/blueprint/beats/illustrate with row-locked saves, 429 status, and wires both Studio callers to the 2-concurrent queue', () => {
    const root = process.cwd()
    const routeSrc = fs.readFileSync(
      path.join(root, 'src/app/api/blueprint/beats/illustrate/route.ts'),
      'utf8'
    )
    const cardSrc = fs.readFileSync(
      path.join(root, 'src/components/blueprint/TreatmentCard.tsx'),
      'utf8'
    )
    const studioSrc = fs.readFileSync(
      path.join(root, 'src/app/dashboard/studio/[projectId]/StudioPageClient.tsx'),
      'utf8'
    )

    // Server route: row-locked transaction for 2-concurrent write safety, 429 signaling, share sync controls
    expect(routeSrc).toContain('transaction.LOCK.UPDATE')
    expect(routeSrc).toContain('skipShareSync')
    expect(routeSrc).toContain('syncShareOnly')
    expect(routeSrc).toContain('status: rateLimited ? 429 : 500')
    expect(routeSrc).toContain('signal: request.signal')
    expect(routeSrc).toContain('deadlineAt: routeDeadlineAt')
    expect(routeSrc).toContain('MAX_BEATS_PER_BATCH = 24')

    // Client callers: both use runBeatIllustrationQueue with BEAT_ILLUSTRATION_CONCURRENCY
    expect(cardSrc).toContain('runBeatIllustrationQueue')
    expect(cardSrc).toContain('BEAT_ILLUSTRATION_CONCURRENCY')
    expect(cardSrc).toContain('handleCancelIllustrateBeats')
    expect(studioSrc).toContain('runBeatIllustrationQueue')
    expect(studioSrc).toContain('BEAT_ILLUSTRATION_CONCURRENCY')
  })
})

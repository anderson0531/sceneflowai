import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  AdaptiveConcurrencyController,
  computeSteppedDownConcurrency,
  extractRetryAfterMs,
  isRateLimitError,
} from '@/lib/utils/adaptive-concurrency'
import { runWithConcurrencyLimit } from '@/lib/utils/concurrency'
import { processWithConcurrency } from '@/lib/utils/concurrent-processor'
import { runShotDirectionAgent } from '@/lib/vision/shotDirectionAgent'
import { runPreVisScenePreparation, collectInitialSelectedRecKeys } from '@/lib/vision/prepareScenesForPreVis'
import { runAdaptiveBeatPool } from '@/lib/sceneGeneration/adaptiveBeatScheduler'
import { ExpressTrafficCop } from '@/lib/sceneGeneration/expressTrafficCop'
import { runProductionAgent, type ProductionAgentDeps, type ProductionBuilderOptions } from '@/lib/production/runProductionAgent'
import type { SceneBeat } from '@/lib/script/segmentTypes'

describe('Adaptive 429 Concurrency Step-Down', () => {
  describe('computeSteppedDownConcurrency & error detection', () => {
    it('halves concurrency on 1st 429 and drops straight to sequential (1) on 2nd 429', () => {
      expect(computeSteppedDownConcurrency({ currentConcurrency: 8, rateLimitHits: 1 })).toBe(4)
      expect(computeSteppedDownConcurrency({ currentConcurrency: 4, rateLimitHits: 2 })).toBe(1)

      expect(computeSteppedDownConcurrency({ currentConcurrency: 6, rateLimitHits: 1 })).toBe(3)
      expect(computeSteppedDownConcurrency({ currentConcurrency: 3, rateLimitHits: 2 })).toBe(1)

      expect(computeSteppedDownConcurrency({ currentConcurrency: 4, rateLimitHits: 1 })).toBe(2)
      expect(computeSteppedDownConcurrency({ currentConcurrency: 2, rateLimitHits: 2 })).toBe(1)

      expect(computeSteppedDownConcurrency({ currentConcurrency: 3, rateLimitHits: 1 })).toBe(1)
      expect(computeSteppedDownConcurrency({ currentConcurrency: 2, rateLimitHits: 1 })).toBe(1)
    })

    it('detects 429 / rate-limit errors accurately without matching abort or unrelated numbers', () => {
      expect(isRateLimitError(Object.assign(new Error('failed'), { status: 429 }))).toBe(true)
      expect(isRateLimitError(new Error('Vertex AI error 429: RESOURCE_EXHAUSTED'))).toBe(true)
      expect(isRateLimitError(new Error('Too Many Requests'))).toBe(true)
      expect(isRateLimitError(new Error('Quota exceeded for project'))).toBe(true)
      expect(isRateLimitError(new Error('box size 4294967296 overflow'))).toBe(false)
      expect(isRateLimitError(Object.assign(new Error('Aborted'), { name: 'AbortError' }))).toBe(false)
    })

    it('extracts bounded Retry-After delays from errors and messages', () => {
      expect(extractRetryAfterMs({ retryAfterMs: 4000 }, 15_000)).toBe(4000)
      expect(extractRetryAfterMs({ retryAfterSec: 45 }, 15_000)).toBe(15_000)
      expect(extractRetryAfterMs(new Error('Rate limited — retry after 8 seconds'), 15_000)).toBe(8000)
    })
  })

  describe('AdaptiveConcurrencyController', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('applies bounded pacing cooldown and steps down concurrency on 429', async () => {
      const events: Array<{ prev: number; next: number; hits: number }> = []
      const controller = new AdaptiveConcurrencyController({
        initialConcurrency: 6,
        cooldownMs: 1_500,
        onStepDown: (e) => events.push({ prev: e.previousLimit, next: e.nextLimit, hits: e.rateLimitHits }),
      })

      controller.reportRateLimit()
      expect(controller.getConcurrency()).toBe(3)
      expect(events[0]).toEqual({ prev: 6, next: 3, hits: 1 })

      let acquired = false
      const pending = controller.acquire().then(() => {
        acquired = true
        controller.release()
      })

      await vi.advanceTimersByTimeAsync(1_499)
      expect(acquired).toBe(false)

      await vi.advanceTimersByTimeAsync(1)
      await pending
      expect(acquired).toBe(true)

      controller.reportRateLimit()
      expect(controller.getConcurrency()).toBe(1)
      expect(events[1]).toEqual({ prev: 3, next: 1, hits: 2 })
    })
  })

  describe('runWithConcurrencyLimit adaptive step-down', () => {
    it('steps down active concurrency when tasks report 429 via control', async () => {
      const items = Array.from({ length: 10 }, (_, i) => i)
      let inFlight = 0
      let peakBefore429 = 0
      let peakAfterTwo429s = 0
      let rateLimitsReported = 0
      const stepDowns: number[] = []

      const results = await runWithConcurrencyLimit(
        items,
        6,
        async (item, _idx, control) => {
          inFlight += 1
          if (rateLimitsReported === 0) {
            peakBefore429 = Math.max(peakBefore429, inFlight)
          } else if (rateLimitsReported >= 2 && item >= 6) {
            peakAfterTwo429s = Math.max(peakAfterTwo429s, inFlight)
          }
          await new Promise((r) => setTimeout(r, 10))
          if (item === 0 || item === 1) {
            rateLimitsReported += 1
            control.reportRateLimit()
          }
          inFlight -= 1
          return item * 2
        },
        {
          cooldownMs: 0,
          onStepDown: (ev) => stepDowns.push(ev.nextLimit),
        }
      )

      expect(results).toEqual(items.map((i) => i * 2))
      expect(peakBefore429).toBeGreaterThan(1)
      expect(stepDowns).toEqual([3, 1])
      expect(peakAfterTwo429s).toBe(1)
    })
  })

  describe('processWithConcurrency adaptive step-down', () => {
    it('steps down concurrency mid-batch on 429 and runs retry pass sequentially', async () => {
      const stepDowns: number[] = []
      const attempts = new Map<number, number>()
      let retryInFlight = 0
      let peakRetryInFlight = 0
      let inRetryPhase = false

      const tasks = Array.from({ length: 6 }, (_, i) => ({
        id: i,
        execute: async () => {
          const n = (attempts.get(i) ?? 0) + 1
          attempts.set(i, n)
          if (n > 1) {
            inRetryPhase = true
            retryInFlight += 1
            peakRetryInFlight = Math.max(peakRetryInFlight, retryInFlight)
          }
          await new Promise((r) => setTimeout(r, 10))
          if (n > 1) {
            retryInFlight -= 1
          }
          if (n === 1 && (i === 0 || i === 1 || i === 2)) {
            throw Object.assign(new Error('HTTP 429: RESOURCE_EXHAUSTED'), { status: 429 })
          }
          return `ok-${i}`
        },
      }))

      const results = await processWithConcurrency(tasks, 6, undefined, true, {
        cooldownMs: 0,
        onStepDown: (ev) => stepDowns.push(ev.nextLimit),
      })

      expect(results.every((r) => r.status === 'fulfilled')).toBe(true)
      expect(stepDowns[0]).toBe(3)
      expect(stepDowns).toContain(1)
      expect(inRetryPhase).toBe(true)
      expect(peakRetryInFlight).toBe(1)
    })
  })

  describe('runShotDirectionAgent adaptive step-down & 429 recovery', () => {
    it('steps down on 429, retries rate-limited shots, and flushes saves in shot order', async () => {
      const shots: SceneBeat[] = Array.from({ length: 8 }, (_, idx) => ({
        beatId: `beat-${idx}`,
        sequenceIndex: idx,
        kind: 'action',
        actionDescription: `Shot ${idx + 1}`,
      }))

      const attempts = new Map<string, number>()
      const savedOrder: string[] = []
      let inFlight = 0
      let peakAfterStepDown = 0
      let hits = 0

      const result = await runShotDirectionAgent({
        shots,
        concurrency: 6,
        rateLimitCooldownMs: 0,
        requestPatch: async (shot) => {
          const count = (attempts.get(shot.beatId!) ?? 0) + 1
          attempts.set(shot.beatId!, count)
          inFlight += 1
          if (hits >= 2 && shot.sequenceIndex! >= 6) {
            peakAfterStepDown = Math.max(peakAfterStepDown, inFlight)
          }
          await new Promise((r) => setTimeout(r, 8))
          inFlight -= 1

          if (count === 1 && (shot.beatId === 'beat-0' || shot.beatId === 'beat-1')) {
            hits += 1
            throw Object.assign(new Error('HTTP 429 RESOURCE_EXHAUSTED'), { status: 429 })
          }
          return { frozenMoment: `Directed ${shot.beatId}` }
        },
        savePatch: (shot) => {
          savedOrder.push(shot.beatId!)
        },
      })

      expect(result).toEqual({ optimized: 8, failed: 0, cancelled: false })
      expect(savedOrder).toEqual(shots.map((s) => s.beatId))
      expect(peakAfterStepDown).toBe(1)
    })
  })

  describe('Scene Director Agent (runPreVisScenePreparation) 429 step-down', () => {
    it('steps down concurrency to sequential after a 429 response', async () => {
      const sceneAnalysis = Array.from({ length: 6 }, (_, idx) => ({
        sceneNumber: idx + 1,
        sceneHeading: `INT. LAB ${idx + 1} - NIGHT`,
        score: 70,
        recommendations: [{ text: `Tighten beat ${idx + 1}`, priority: 'high' as const }],
      }))
      const scriptScenes = Array.from({ length: 6 }, (_, idx) => ({
        heading: `INT. LAB ${idx + 1} - NIGHT`,
        action: `Action ${idx + 1}`,
      }))
      const selectedKeys = collectInitialSelectedRecKeys(sceneAnalysis, scriptScenes)

      let inFlight = 0
      let peakInTailAfter429 = 0
      let saw429 = false
      let scene0Attempts = 0

      const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}'))
        inFlight += 1
        if (saw429 && body.sceneIndex >= 3) {
          peakInTailAfter429 = Math.max(peakInTailAfter429, inFlight)
        }
        await new Promise((r) => setTimeout(r, 12))
        inFlight -= 1

        if (body.sceneIndex === 0 && scene0Attempts === 0) {
          scene0Attempts += 1
          saw429 = true
          return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), { status: 429 })
        }

        return new Response(
          JSON.stringify({
            success: true,
            revisedScene: { ...scriptScenes[body.sceneIndex], action: `Revised ${body.sceneIndex}` },
          }),
          { status: 200 }
        )
      }) as unknown as typeof fetch

      const result = await runPreVisScenePreparation({
        projectId: 'proj-stepdown',
        sceneAnalysis,
        selectedKeys,
        scriptScenes,
        revisionConcurrency: 3,
        retryBaseDelayMs: 5,
        onPersistRevisedScenes: async () => ({ sceneCount: 6 }),
        fetchImpl: fetchMock,
      })

      expect(result.revisedSceneCount).toBe(6)
      expect(result.failedRevisions).toEqual([])
      expect(peakInTailAfter429).toBe(1)
    })
  })

  describe('Frame Agent & ExpressTrafficCop no-oscillation step-down', () => {
    it('runAdaptiveBeatPool ratchets ceiling on 429 so success streaks do not re-trigger 429s', async () => {
      const changes: Array<{ next: number; reason: string }> = []
      const result = await runAdaptiveBeatPool(
        [0, 1, 2, 3, 4, 5, 6, 7],
        async (beatIndex) => {
          if (beatIndex === 0 || beatIndex === 1) {
            throw new Error('HTTP 429: RESOURCE_EXHAUSTED')
          }
        },
        {
          initialConcurrency: 6,
          maxConcurrency: 6,
          minConcurrency: 1,
          maxAttempts: 1,
          successesToIncrease: 2,
          isRetryable: () => false,
          isCanaryAbort: () => false,
          onConcurrencyChange: (next, reason) => changes.push({ next, reason }),
        }
      )

      expect(result.failed.size).toBe(2)
      expect(result.succeeded.size).toBe(6)
      expect(changes).toEqual([
        { next: 3, reason: 'decrease' },
        { next: 1, reason: 'decrease' },
      ])
    })

    it('ExpressTrafficCop steps 8 -> 4 -> 1 on repeated 429s and does not re-inflate rate-limited lane', () => {
      vi.useFakeTimers()
      try {
        const cop = new ExpressTrafficCop({
          laneMax: { audio: 8, text: 6, image: 6 },
          cooldownMs: 1_000,
          rateLimitThreshold: 2,
        })

        cop.reportRateLimit('audio')
        expect(cop.getSnapshot().audio.max).toBe(4)

        cop.reportRateLimit('audio')
        expect(cop.getSnapshot().audio.max).toBe(1)
        expect(cop.isRegulated()).toBe(true)

        // Advance past regulated cooldown — audio stays pinned at 1 while untouched text recovers
        vi.advanceTimersByTime(25_000)
        // Trigger tryRecoverRegulator via acquire/release
        void cop.runInLane('text', async () => 'ok')
        expect(cop.getSnapshot().audio.max).toBe(1)
        expect(cop.getSnapshot().text.max).toBe(3)
      } finally {
        vi.useRealTimers()
      }
    })
  })

  describe('Production Agent progressive step-down', () => {
    it('steps down concurrency to 2 on first 429 and to sequential (1) on second 429', async () => {
      const seenOverrides: Array<number | undefined> = []
      const options: ProductionBuilderOptions = {
        scopeMode: 'custom',
        selectedSceneIndices: [0, 1, 2],
        stages: ['previs'],
        quality: 'draft',
        language: 'en',
        missingOnly: false,
        optimizeShotDirection: false,
        autoRerunFailedShots: false,
        creativeClipPolicyFallback: false,
        checkpointMode: 'autonomous',
        notificationFrequency: 'completion_only',
        mintScreeningLink: false,
        previsIncludeAudio: false,
        maxRateLimitRecoveryPasses: 0,
      }
      const deps: ProductionAgentDeps = {
        projectId: 'proj-pa',
        projectTitle: 'Step Down Film',
        ensureSceneDirection: async () => {},
        ensureSceneReferences: async () => {},
        runSceneAudio: async () => ({ count: 0 }),
        runSceneStills: async (sceneIndex, opts) => {
          seenOverrides.push(opts.concurrencyOverride)
          if (sceneIndex === 0 || sceneIndex === 1) {
            return {
              count: 1,
              rateLimitedItems: [{ kind: 'still', sceneIndex, key: `b-${sceneIndex}`, message: '429' }],
            }
          }
          return { count: 1 }
        },
        ensureSceneSegments: async () => [],
        optimizeShotDirection: async () => {},
        generateSegmentClip: async () => {},
        renderSceneMp4: async () => undefined,
        assembleMasterStream: async () => undefined,
        mintScreeningLink: async () => undefined,
        runPromoStage: async () => undefined,
        onNotify: async () => {},
        onProgress: () => {},
      }

      const telemetry = await runProductionAgent(options, deps)
      expect(seenOverrides).toEqual([undefined, 2, 1])
      expect(telemetry.downgradedToSequential).toBe(true)
    })
  })
})

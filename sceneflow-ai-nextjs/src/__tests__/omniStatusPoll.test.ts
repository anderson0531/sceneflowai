import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('google-auth-library', () => {
  class JWT {
    getAccessToken = vi.fn(async () => ({ token: 'test-token' }))
  }
  class GoogleAuth {
    getClient = vi.fn(async () => ({
      getAccessToken: vi.fn(async () => ({ token: 'test-token' })),
    }))
  }
  return { JWT, GoogleAuth }
})

import { waitForVideoCompletion } from '@/lib/gemini/videoClient'
import { isOmniTimeoutOrDeadlineError } from '@/lib/gemini/omniVideoInteractions'
import {
  buildOmniTimeoutActionableDetails,
  planProfitableOmniTimeoutFailover,
  WORST_CASE_NET_USD_PER_CREDIT,
} from '@/lib/video/omniTimeoutFailover'

const completedBody = {
  id: 'abc',
  status: 'completed',
  steps: [
    {
      type: 'model_output',
      content: [{ type: 'video', uri: 'https://example.com/clip.mp4', mime_type: 'video/mp4' }],
    },
  ],
}

describe('waitForVideoCompletion Omni status 429', () => {
  beforeEach(() => {
    process.env.VERTEX_PROJECT_ID = 'omni-poll-test'
    process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON = JSON.stringify({
      client_email: 'sa@example.com',
      private_key: 'test-key',
      project_id: 'omni-poll-test',
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    delete process.env.VERTEX_PROJECT_ID
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON
  })

  it('waits retryAfter after a status 429 and then accepts the completed interaction', async () => {
    vi.useFakeTimers()
    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls += 1
        if (calls === 1) {
          return new Response(
            JSON.stringify({
              error: {
                message: 'Resource has been exhausted (e.g. check quota).',
                code: 'too_many_requests',
                retryAfter: 60,
              },
            }),
            { status: 429, headers: { 'retry-after': '60' } }
          )
        }
        return new Response(JSON.stringify(completedBody), { status: 200 })
      })
    )

    const pending = waitForVideoCompletion('interaction:abc', 240, 20)
    await vi.waitFor(() => expect(calls).toBe(1))
    await vi.advanceTimersByTimeAsync(59_000)
    expect(calls).toBe(1)
    // Retry-After is the floor (60s). Full jitter then adds up to one poll interval (20s).
    await vi.advanceTimersByTimeAsync(21_000)
    const result = await pending

    expect(calls).toBe(2)
    expect(result.status).toBe('COMPLETED')
    expect(result.videoUrl).toBe('https://example.com/clip.mp4')
  })

  it('still fails immediately when the status check is not a 429', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('not found', { status: 404 }))
    )

    const result = await waitForVideoCompletion('interaction:abc', 240, 20)

    expect(result.status).toBe('FAILED')
    expect(result.error).toContain('404')
  })

  it('keeps Veo fetchPredictOperation polling alive on HTTP 429 instead of failing the clip', async () => {
    vi.useFakeTimers()
    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls += 1
        if (calls === 1) {
          return new Response(
            JSON.stringify({
              error: {
                message: 'Resource exhausted (429).',
                retryAfter: 30,
              },
            }),
            { status: 429, headers: { 'retry-after': '30' } }
          )
        }
        return new Response(
          JSON.stringify({
            done: true,
            response: {
              generatedVideos: [{ video: { uri: 'https://example.com/veo-clip.mp4' } }],
            },
          }),
          { status: 200 }
        )
      })
    )

    const opName =
      'projects/omni-poll-test/locations/us-central1/publishers/google/models/veo-3.1-fast-generate-001/operations/op-123'
    const pending = waitForVideoCompletion(opName, 240, 20)
    await vi.waitFor(() => expect(calls).toBe(1))
    await vi.advanceTimersByTimeAsync(55_000)
    const result = await pending

    expect(calls).toBe(2)
    expect(result.status).toBe('COMPLETED')
    expect(result.videoUrl).toBe('https://example.com/veo-clip.mp4')
  })

  it('polls normal in_progress Omni interactions within pollIntervalSeconds (<=20s) and honors initialDelaySeconds', async () => {
    vi.useFakeTimers()
    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls += 1
        if (calls === 1) {
          return new Response(JSON.stringify({ id: 'abc', status: 'in_progress' }), { status: 200 })
        }
        return new Response(JSON.stringify(completedBody), { status: 200 })
      })
    )

    const pending = waitForVideoCompletion('interaction:abc', 240, 20, {
      initialDelaySeconds: 15,
    })

    // Initial delay defers the wasted t=0s poll right after submission
    await vi.advanceTimersByTimeAsync(14_000)
    expect(calls).toBe(0)
    await vi.advanceTimersByTimeAsync(1_100)
    await vi.waitFor(() => expect(calls).toBe(1))

    // Normal in_progress poll must fire within <= 20s (not 20–40s!)
    await vi.advanceTimersByTimeAsync(20_100)
    const result = await pending

    expect(calls).toBe(2)
    expect(result.status).toBe('COMPLETED')
    expect(result.videoUrl).toBe('https://example.com/clip.mp4')
  })
})

describe('Omni timeout / deadline_exceeded failover to GA Veo 3.1', () => {
  it('detects Omni timeout and Google deadline_exceeded errors while excluding policy blocks and 429s', () => {
    expect(isOmniTimeoutOrDeadlineError('Video generation timed out after 240 seconds')).toBe(true)
    expect(
      isOmniTimeoutOrDeadlineError('[deadline_exceeded] Internal error encountered.')
    ).toBe(true)
    expect(
      isOmniTimeoutOrDeadlineError(
        '[content_blocked] Request blocked for an unspecified policy reason.'
      )
    ).toBe(false)
    expect(
      isOmniTimeoutOrDeadlineError(
        'Vertex AI Interactions error 429: {"error":{"code":"too_many_requests"}}'
      )
    ).toBe(false)
  })

  it('configures generate-asset maxDuration=600 and wires GA Veo 3.1 failover on Omni timeout', () => {
    const routeSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/segments/[segmentId]/generate-asset/route.ts'),
      'utf8'
    )
    expect(routeSrc).toContain('export const maxDuration = 600')
    expect(routeSrc).toContain('wasOmniTimeoutFailover')

    // Route-level `export const maxDuration = 600` configures Vercel directly; keep vercel.json <= 50 functions
    const vercelJson = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8')
    ) as { functions?: Record<string, unknown> }
    expect(Object.keys(vercelJson.functions ?? {}).length).toBeLessThanOrEqual(50)

    const genSegSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/video/generateSegmentVideo.ts'),
      'utf8'
    )
    expect(genSegSrc).toContain('isOmniTimeoutOrDeadlineError(genResult.error)')
    expect(genSegSrc).toContain('planProfitableOmniTimeoutFailover')
    expect(genSegSrc).toContain('SegmentVideoOmniTimeoutError')
    expect(genSegSrc).toContain('preferOmni: false')
    expect(genSegSrc).not.toContain("failoverMethod === 'REF' ? 'premium'")
    expect(routeSrc).toContain('SegmentVideoOmniTimeoutError')
  })

  it('blocks negative-margin Omni failovers (REF, 360p, and 720p 3s→4s clamp) so COGS never exceeds net revenue', () => {
    // REF requires veo-3.1-generate-001 ($0.40/s) — always blocked for automatic failover
    for (const res of ['360p', '720p', '1080p', '4k'] as const) {
      const refPlan = planProfitableOmniTimeoutFailover({
        method: 'REF',
        hasStartFrame: true,
        effectiveDuration: 8,
        effectiveResolution: res,
      })
      expect(refPlan.allowed).toBe(false)
      if (!refPlan.allowed) {
        expect(refPlan.reason).toBe('ref_requires_premium_veo')
      }
    }

    // 360p Omni hold ($0.068/s rev) cannot profitably cover Veo Fast ($0.15/s)
    const plan360 = planProfitableOmniTimeoutFailover({
      method: 'FTV',
      hasStartFrame: true,
      effectiveDuration: 8,
      effectiveResolution: '360p',
    })
    expect(plan360.allowed).toBe(false)
    if (!plan360.allowed) {
      expect(plan360.reason).toBe('negative_margin_failover')
    }

    // 720p 3s clamps up to 4s Veo Fast ($0.60 COGS > 61 cr * $0.0085 = $0.5185 worst-case net)
    const plan720Short = planProfitableOmniTimeoutFailover({
      method: 'I2V',
      hasStartFrame: true,
      effectiveDuration: 3,
      effectiveResolution: '720p',
    })
    expect(plan720Short.allowed).toBe(false)
    if (!plan720Short.allowed) {
      expect(plan720Short.reason).toBe('negative_margin_failover')
    }

    // EXT without startFrame cannot fail over
    const planExt = planProfitableOmniTimeoutFailover({
      method: 'EXT',
      hasStartFrame: false,
      effectiveDuration: 8,
      effectiveResolution: '1080p',
    })
    expect(planExt.allowed).toBe(false)
    if (!planExt.allowed) {
      expect(planExt.reason).toBe('ext_requires_start_frame')
    }

    // 15s dialogue clip must NOT silently truncate down to 8s Veo Fast
    const planDialogue15 = planProfitableOmniTimeoutFailover({
      method: 'I2V',
      hasStartFrame: true,
      effectiveDuration: 15,
      effectiveResolution: '1080p',
      hasDialogue: true,
    })
    expect(planDialogue15.allowed).toBe(false)
    if (!planDialogue15.allowed) {
      expect(planDialogue15.reason).toBe('dialogue_duration_truncation')
    }

    // Actionable user guidance confirms zero credits charged & surfaces retry/upgrade options
    const refDetails = buildOmniTimeoutActionableDetails({
      reason: 'ref_requires_premium_veo',
      method: 'REF',
      resolution: '720p',
    })
    expect(refDetails.message).toContain('no credits were charged')
    expect(refDetails.suggestedActions).toContain('retry_omni')
    expect(refDetails.suggestedActions).toContain('switch_to_veo_premium')
  })

  it('allows profitable frame/text Omni failovers strictly onto veo-3.1-fast-generate-001', () => {
    // At Omni 1.2 reduced rates ($0.070/s 720p, $0.104/s 1080p), 15s 720p (210 cr -> $1.785 net)
    // and 8s-15s 1080p/4K profitably cover 8s Veo Fast ($1.20 COGS); short 6s-8s 720p correctly blocks.
    const short720Blocked = planProfitableOmniTimeoutFailover({
      method: 'FTV',
      hasStartFrame: true,
      effectiveDuration: 8,
      effectiveResolution: '720p',
    })
    expect(short720Blocked.allowed).toBe(false)

    const profitableCases = [
      { method: 'I2V' as const, duration: 15, resolution: '720p', expectedRes: '720p' },
      { method: 'T2V' as const, duration: 15, resolution: '720p', expectedRes: '720p' },
      { method: 'FTV' as const, duration: 8, resolution: '1080p', expectedRes: '1080p' },
      { method: 'I2V' as const, duration: 15, resolution: '1080p', expectedRes: '1080p' },
      { method: 'EXT' as const, duration: 8, resolution: '1080p', expectedRes: '1080p' },
      { method: 'I2V' as const, duration: 8, resolution: '4k', expectedRes: '1080p' },
    ]

    for (const tc of profitableCases) {
      const plan = planProfitableOmniTimeoutFailover({
        method: tc.method,
        hasStartFrame: true,
        effectiveDuration: tc.duration,
        effectiveResolution: tc.resolution,
      })
      expect(plan.allowed, `${tc.method} ${tc.resolution} ${tc.duration}s should allow fast failover`).toBe(true)
      if (plan.allowed) {
        expect(plan.failoverQuality).toBe('fast')
        expect(plan.failoverModel).toBe('veo-3.1-fast-generate-001')
        expect(plan.failoverResolution).toBe(tc.expectedRes)
        expect(plan.estimatedFailoverCogsUsd).toBeLessThanOrEqual(
          plan.cappedCredits * WORST_CASE_NET_USD_PER_CREDIT
        )
      }
    }
  })
})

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
    expect(genSegSrc).toContain('preferOmni: false')
  })
})

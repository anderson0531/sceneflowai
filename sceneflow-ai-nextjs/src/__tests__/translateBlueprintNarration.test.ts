import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockTranslateRawTexts = vi.fn()
const mockResolveTranslateApiKey = vi.fn()

vi.mock('@/lib/i18n/contentTranslator', () => ({
  translateRawTexts: (...args: unknown[]) => mockTranslateRawTexts(...args),
}))

vi.mock('@/lib/i18n/translateApiKey', () => ({
  resolveTranslateApiKey: () => mockResolveTranslateApiKey(),
}))

import {
  isTranslateRateLimitResponse,
  translateBlueprintNarrationBatch,
} from '@/lib/blueprint/translateBlueprintNarration'

describe('translateBlueprintNarrationBatch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockResolveTranslateApiKey.mockReturnValue('test-translate-key')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('uses cached Vertex translateRawTexts first and avoids v2 REST calls when Vertex succeeds', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    mockTranslateRawTexts.mockResolvedValue(['Capítulo 1', 'Capítulo 2', 'Capítulo 3'])

    const result = await translateBlueprintNarrationBatch(
      ['Chapter 1', 'Chapter 2', 'Chapter 3'],
      'es'
    )

    expect(result).toEqual(['Capítulo 1', 'Capítulo 2', 'Capítulo 3'])
    expect(mockTranslateRawTexts).toHaveBeenCalledTimes(1)
    expect(mockTranslateRawTexts).toHaveBeenCalledWith(
      ['Chapter 1', 'Chapter 2', 'Chapter 3'],
      'es',
      'en'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('batches all 15 beats into a single v2 REST request and retries cleanly on 403 User Rate Limit Exceeded', async () => {
    mockTranslateRawTexts.mockRejectedValue(new Error('Vertex translator unavailable'))

    const beats = Array.from({ length: 15 }, (_, idx) => `Chapter ${idx + 1} text`)
    let calls = 0
    const sleepDelays: number[] = []
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      calls += 1
      const body = JSON.parse(String(init?.body || '{}'))
      expect(body.q).toHaveLength(15)
      if (calls === 1) {
        return new Response(
          JSON.stringify({
            error: {
              code: 403,
              message: 'User Rate Limit Exceeded',
              errors: [{ reason: 'userRateLimitExceeded' }],
            },
          }),
          { status: 403 }
        )
      }
      return new Response(
        JSON.stringify({
          data: {
            translations: beats.map((_, idx) => ({ translatedText: `Capítulo ${idx + 1}` })),
          },
        }),
        { status: 200 }
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await translateBlueprintNarrationBatch(beats, 'es', 'en', {
      sleep: async (ms) => {
        sleepDelays.push(ms)
      },
    })

    expect(calls).toBe(2)
    expect(sleepDelays).toEqual([1500])
    expect(result).toHaveLength(15)
    expect(result[0]).toBe('Capítulo 1')
    expect(result[14]).toBe('Capítulo 15')
  })

  it('recognizes HTTP 403 userRateLimitExceeded and HTTP 429 as retryable rate limits', () => {
    expect(
      isTranslateRateLimitResponse(403, '{"error":{"message":"User Rate Limit Exceeded"}}')
    ).toBe(true)
    expect(isTranslateRateLimitResponse(403, 'reason: userRateLimitExceeded')).toBe(true)
    expect(isTranslateRateLimitResponse(403, 'API key not valid')).toBe(false)
    expect(isTranslateRateLimitResponse(429, 'Too many requests')).toBe(true)
  })

  it('batches translations upfront in generateShareSectionAudio for both sections and beats', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/blueprint/generateShareSectionAudio.ts'),
      'utf8'
    )
    expect(src).toContain('translateBlueprintNarrationBatch')
    const matches = src.match(/await translateBlueprintNarrationBatch\(/g) || []
    expect(matches.length).toBeGreaterThanOrEqual(2)
  })
})

import { readFileSync } from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import {
  GEMINI_QUOTA_FALLBACK_CHAIN,
  MAX_TIMEOUT_FALLBACK_HOPS,
  MIN_TIMEOUT_FAILOVER_BUDGET_MS,
  computeTimeoutFailoverMs,
  getNextGeminiFallbackModel,
  isGeminiFailoverError,
  isGeminiQuotaError,
  isGeminiTimeoutError,
  stepDownThinkingLevel,
} from '@/lib/vertexai/geminiTextFallback'

describe('geminiTextFallback', () => {
  it('chains gemini-4-neon → gemini-4-hydrogen → workhorse → prior → 3.5-flash → lite → 2.5-flash', () => {
    const [flagship, gen4Fast, workhorse, prior, flash35, lite, flash25] =
      GEMINI_QUOTA_FALLBACK_CHAIN
    expect(flagship).toBe('gemini-4-neon')
    expect(gen4Fast).toBe('gemini-4-hydrogen')
    expect(workhorse).toBe('gemini-3.8-flash')
    expect(prior).toBe('gemini-3.6-flash')
    expect(flash35).toBe('gemini-3.5-flash')
    expect(lite).toBe('gemini-3.5-flash-lite')
    expect(flash25).toBe('gemini-2.5-flash')
    expect(getNextGeminiFallbackModel(flagship)).toBe(gen4Fast)
    expect(getNextGeminiFallbackModel(gen4Fast)).toBe(workhorse)
    expect(getNextGeminiFallbackModel(workhorse)).toBe(prior)
    expect(getNextGeminiFallbackModel(prior)).toBe(flash35)
    expect(getNextGeminiFallbackModel(flash35)).toBe(lite)
    expect(getNextGeminiFallbackModel(lite)).toBe(flash25)
    expect(getNextGeminiFallbackModel(flash25)).toBeNull()
  })

  it('steps legacy gemini-3.1-pro-preview onto the Gen-4/Flash chain instead of returning null', () => {
    expect(getNextGeminiFallbackModel('gemini-3.1-pro-preview')).toBe('gemini-4-hydrogen')
    expect(getNextGeminiFallbackModel('gemini-4-argon')).toBe('gemini-4-neon')
  })

  it('detects 429 and RESOURCE_EXHAUSTED as quota errors', () => {
    expect(isGeminiQuotaError(new Error('HTTP 429: RESOURCE_EXHAUSTED'))).toBe(true)
    expect(isGeminiQuotaError(Object.assign(new Error('quota exceeded'), { status: 429 }))).toBe(
      true
    )
    expect(isGeminiQuotaError(new Error('HTTP 404: not found'))).toBe(false)
    expect(isGeminiQuotaError(new Error('invalid JSON'))).toBe(false)
  })

  it('detects timeout and 503/504 errors as failover-eligible so stalled models step down immediately', () => {
    expect(isGeminiTimeoutError(Object.assign(new Error('timed out'), { code: 'TIMEOUT' }))).toBe(
      true
    )
    expect(isGeminiFailoverError(Object.assign(new Error('timed out'), { code: 'TIMEOUT' }))).toBe(
      true
    )
    expect(isGeminiFailoverError(new Error('HTTP 503: Service Unavailable'))).toBe(true)
    expect(isGeminiFailoverError(new Error('DEADLINE_EXCEEDED'))).toBe(true)
    expect(isGeminiFailoverError(new Error('Invalid JSON syntax'))).toBe(false)
  })

  it('returns null for unknown models', () => {
    expect(getNextGeminiFallbackModel('gemini-unknown')).toBeNull()
  })

  it('steps down thinkingLevel on timeout and caps timeout fallback hops so requests cannot cascade to 3.5-flash', () => {
    expect(MAX_TIMEOUT_FALLBACK_HOPS).toBe(2)
    expect(stepDownThinkingLevel('xhigh')).toBe('high')
    expect(stepDownThinkingLevel('high')).toBe('medium')
    expect(stepDownThinkingLevel('medium')).toBe('low')
    expect(stepDownThinkingLevel('low')).toBe('low')
    expect(stepDownThinkingLevel(undefined)).toBe('low')

    const geminiSrc = readFileSync(
      path.join(process.cwd(), 'src/lib/vertexai/gemini.ts'),
      'utf8'
    )
    expect(geminiSrc).toContain('MAX_TIMEOUT_FALLBACK_HOPS')
    expect(geminiSrc).toContain('stepDownThinkingLevel(options.thinkingLevel)')
  })

  it('never builds broken global-aiplatform.googleapis.com URLs in cacheManager', () => {
    const cacheSrc = readFileSync(
      path.join(process.cwd(), 'src/lib/vertexai/cacheManager.ts'),
      'utf8'
    )
    expect(cacheSrc).not.toContain('${location}-aiplatform.googleapis.com')
    expect(cacheSrc).not.toContain('${cacheEntry.location}-aiplatform.googleapis.com')
    expect(cacheSrc).toContain('getVertexHostname(location)')
    expect(cacheSrc).toContain('getVertexHostname(cacheEntry.location)')
    expect(cacheSrc).toContain('isGeminiTimeoutError(err) ? false')
  })

  it('shrinks timeout failover windows cleanly so a 3-model cascade never exceeds Vercel 300s maxDuration', () => {
    // Primary 95s -> Hop 1 (75s) -> Hop 2 (60s) = 230s total << 300s
    const hop1 = computeTimeoutFailoverMs({ baseTimeoutMs: 95_000, timeoutHopsUsed: 0 })
    const hop2 = computeTimeoutFailoverMs({ baseTimeoutMs: hop1, timeoutHopsUsed: 1 })
    expect(hop1).toBe(75_000)
    expect(hop2).toBe(60_000)
    expect(95_000 + hop1 + hop2).toBeLessThan(255_000)

    // Even a legacy 110s primary steps down (110 + 75 + 60 = 245s < 300s) instead of 330s
    const legacyHop1 = computeTimeoutFailoverMs({ baseTimeoutMs: 110_000, timeoutHopsUsed: 0 })
    const legacyHop2 = computeTimeoutFailoverMs({ baseTimeoutMs: legacyHop1, timeoutHopsUsed: 1 })
    expect(110_000 + legacyHop1 + legacyHop2).toBeLessThan(260_000)

    // Respects remaining totalTimeoutMs budget
    expect(
      computeTimeoutFailoverMs({
        baseTimeoutMs: 95_000,
        timeoutHopsUsed: 0,
        remainingBudgetMs: 42_500,
      })
    ).toBe(42_500)
    expect(MIN_TIMEOUT_FAILOVER_BUDGET_MS).toBe(15_000)

    const geminiSrc = readFileSync(
      path.join(process.cwd(), 'src/lib/vertexai/gemini.ts'),
      'utf8'
    )
    expect(geminiSrc).toContain('totalTimeoutMs?: number')
    expect(geminiSrc).toContain('computeTimeoutFailoverMs')
    expect(geminiSrc).toContain('MIN_TIMEOUT_FAILOVER_BUDGET_MS')
  })
})

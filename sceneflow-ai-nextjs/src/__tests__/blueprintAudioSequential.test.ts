import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  BLUEPRINT_TTS_CHUNK_CONCURRENCY,
  createSequentialAudioPacer,
  isTtsRateLimitError,
  SHARE_AUDIO_INTER_ITEM_DELAY_MS,
  SHARE_AUDIO_RATE_LIMIT_COOLDOWN_MS,
  SHARE_AUDIO_RATE_LIMIT_PACE_MS,
} from '@/lib/blueprint/blueprintAudioPacer'

const root = process.cwd()
const readSource = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8')

describe('Blueprint sequential audio pacer', () => {
  it('enforces strictly sequential chunk concurrency (1)', () => {
    expect(BLUEPRINT_TTS_CHUNK_CONCURRENCY).toBe(1)
  })

  it('starts the first call with 0ms delay and paces subsequent calls sequentially', async () => {
    const delays: number[] = []
    const pacer = createSequentialAudioPacer({
      baseDelayMs: SHARE_AUDIO_INTER_ITEM_DELAY_MS,
      throttledDelayMs: SHARE_AUDIO_RATE_LIMIT_PACE_MS,
      rateLimitCooldownMs: SHARE_AUDIO_RATE_LIMIT_COOLDOWN_MS,
      sleep: async (ms) => {
        delays.push(ms)
      },
    })

    await pacer.waitBeforeNext()
    await pacer.waitBeforeNext()
    await pacer.waitBeforeNext()

    expect(pacer.getCallCount()).toBe(3)
    expect(pacer.isThrottled()).toBe(false)
    expect(delays).toEqual([SHARE_AUDIO_INTER_ITEM_DELAY_MS, SHARE_AUDIO_INTER_ITEM_DELAY_MS])
  })

  it('applies immediate cooldown on 429 and escalates subsequent pacing automatically', async () => {
    const delays: number[] = []
    const pacer = createSequentialAudioPacer({
      baseDelayMs: 750,
      throttledDelayMs: 2500,
      rateLimitCooldownMs: 6000,
      sleep: async (ms) => {
        delays.push(ms)
      },
    })

    await pacer.waitBeforeNext()
    const cooldown = pacer.noteRateLimit()
    expect(cooldown).toBe(6000)
    expect(pacer.isThrottled()).toBe(true)

    // Retry waits full cooldown; subsequent calls stay at the elevated 2500ms pace
    await pacer.waitBeforeNext()
    await pacer.waitBeforeNext()

    expect(delays).toEqual([6000, 2500])
  })

  it('detects 429 and RESOURCE_EXHAUSTED error shapes reliably', () => {
    expect(isTtsRateLimitError(429)).toBe(true)
    expect(isTtsRateLimitError({ status: 429, message: 'Too many requests' })).toBe(true)
    expect(isTtsRateLimitError(new Error('Gemini TTS failed: HTTP 429 RESOURCE_EXHAUSTED'))).toBe(
      true
    )
    expect(isTtsRateLimitError(500, 'Quota exceeded for TTS')).toBe(true)
    expect(isTtsRateLimitError(500, 'Invalid voice parameter')).toBe(false)
  })

  it('wires Studio Blueprint TTS and Blueprint Share audio for sequential background execution', () => {
    const studioHook = readSource('src/hooks/useBlueprintTts.ts')
    const ttsRoute = readSource('src/app/api/tts/blueprint/route.ts')
    const shareAudioGen = readSource('src/lib/blueprint/generateShareSectionAudio.ts')
    const shareAudioRoute = readSource('src/app/api/blueprint/share/[token]/audio/generate/route.ts')
    const shareViewer = readSource('src/components/blueprint/BlueprintShareViewer.tsx')
    const shareHelper = readSource('src/lib/blueprint/createBlueprintShare.ts')
    const flashTts = readSource('src/lib/tts/geminiFlashTts.ts')

    // Studio player serializes look-ahead through sequentialChain and retries 429s
    expect(studioHook).toContain('sequentialChain')
    expect(studioHook).toContain('isTtsRateLimitError')
    expect(studioHook).toContain('BLUEPRINT_TTS_INTER_CHUNK_DELAY_MS')

    // Studio TTS API route runs sequentially, forwards abort signal, returns HTTP 429
    expect(ttsRoute).toContain('createSequentialAudioPacer')
    expect(ttsRoute).toContain('signal: request.signal')
    expect(ttsRoute).toContain('status: 429')

    // Gemini Flash TTS supports caller AbortSignal and preserves HTTP status
    expect(flashTts).toContain('signal: params.signal')
    expect(flashTts).toContain('httpErr.status = response.status')

    // Blueprint Share generator paces calls, reuses shared cache, saves beats incrementally, supports phased scopes
    expect(shareAudioGen).toContain('createSequentialAudioPacer')
    expect(shareAudioGen).toContain('lookupSharedNarrationCache')
    expect(shareAudioGen).toContain('onBeatSaved')
    expect(shareAudioGen).toContain('SHARE_AUDIO_TIME_BUDGET_MS')
    expect(shareAudioGen).toContain("scope === 'beats'")

    // Blueprint Share API deduplicates owner runs too and supports scope
    expect(shareAudioRoute).toContain('ownerPayload')
    expect(shareAudioRoute).toContain("rawScope === 'sections' || rawScope === 'beats' || rawScope === 'all'")

    // Creator Studio share helper runs sections first, then beats sequentially in background;
    // public BlueprintShareViewer has no generation trigger.
    expect(shareHelper).toContain("scope: 'sections'")
    expect(shareHelper).toContain("scope: 'beats'")
    expect(shareViewer).not.toContain('/audio/generate')
  })
})

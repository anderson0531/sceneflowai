import { describe, expect, it } from 'vitest'
import {
  STUDIO_CASH_PER_CREDIT_USD,
  creditsForProviderUsd,
  klingQuotesFromParsed,
  omniQuotesFromParsed,
  parseKlingOmniRatesFromMarkdown,
  parseOmniRatesFromText,
  quoteGenerationCredits,
} from '@/lib/credits/quoteGenerationCredits'

const KLING_FIXTURE = `
| Kling 3.0 Omni | Per second | No Video Input x No Native Audio | 0.6 Units ($0.084) /s | 0.8 Units ($0.112) /s | 3.0 Units ($0.42) /s |
| Kling 3.0 Omni | Per second | No Video Input x With Native Audio | 0.8 Units ($0.112) /s | 1.0 Unit ($0.14) /s | 3.0 Units ($0.42) /s |
| Kling 3.0 Omni | Per second | With Video Input x No Native Audio | 0.9 Units ($0.126) /s | 1.2 Units ($0.168) /s | 3.0 Units ($0.42) /s |
`

const OMNI_FIXTURE = `
Video output $17.50 per 1M tokens
| 360p | 1,931 tokens per second | ~$0.034 |
| 720p | 5,792 tokens per second | ~$0.101 |
| 1080p | 8,688 tokens per second | ~$0.152 |
| 4K | 17,376 tokens per second | ~$0.304 |
`

describe('quoteGenerationCredits', () => {
  it('prices Omni 1.2 Flash 15s 1080p at 312 credits ($0.104/s) above provider cost at the Studio cash rate', () => {
    const quote15 = quoteGenerationCredits({
      kind: 'clip',
      provider: 'google_vertex',
      resolution: '1080p',
      durationSeconds: 15,
    })
    expect(quote15.operation).toBe('omni_1080p')
    expect(quote15.providerUsd).toBeCloseTo(1.56, 2)
    expect(quote15.credits).toBe(312)
    expect(quote15.credits * 0.008).toBeGreaterThan(quote15.providerUsd)

    const quote720 = quoteGenerationCredits({
      kind: 'clip',
      provider: 'google_vertex',
      resolution: '720p',
      durationSeconds: 15,
    })
    expect(quote720.providerUsd).toBeCloseTo(1.05, 2)
    expect(quote720.credits).toBe(210)
  })

  it('prices Kling 4K above list cost and 1080p audio at the 2.0x markup', () => {
    const hd = quoteGenerationCredits({
      kind: 'clip',
      provider: 'kling',
      resolution: '1080p',
      audio: true,
      durationSeconds: 10,
    })
    const uhd = quoteGenerationCredits({
      kind: 'clip',
      provider: 'kling',
      resolution: '4k',
      durationSeconds: 10,
    })
    expect(hd.credits).toBe(280)
    expect(uhd.credits).toBe(840)
    expect(uhd.credits * 0.008).toBeGreaterThan(uhd.providerUsd)
  })

  it('routes Veo 3.1 Fast and Veo 3.1 Premium to their respective per-second COGS', () => {
    const veoFast = quoteGenerationCredits({
      kind: 'clip',
      provider: 'google_vertex',
      model: 'veo-3.1-fast-generate-001',
      resolution: '1080p',
      durationSeconds: 8,
    })
    const veoPremium = quoteGenerationCredits({
      kind: 'clip',
      provider: 'google_vertex',
      model: 'veo-3.1-generate-001',
      resolution: '1080p',
      durationSeconds: 8,
    })
    expect(veoFast.operation).toBe('veo_fast')
    expect(veoFast.providerUsd).toBeCloseTo(1.2, 2)
    expect(veoFast.credits).toBe(240)
    expect(veoPremium.operation).toBe('veo_premium')
    expect(veoPremium.providerUsd).toBeCloseTo(3.2, 2)
    expect(veoPremium.credits).toBe(640)
    expect(veoPremium.credits * 0.008).toBeGreaterThan(veoPremium.providerUsd)
  })

  it('tiers image stills between Flash 1K, Flash 2K, Pro 2K, and Pro 4K', () => {
    const flash = quoteGenerationCredits({
      kind: 'still',
      model: 'gemini-3.1-flash-image',
      imageCount: 1,
      floorCredits: 10,
    })
    const flash2k = quoteGenerationCredits({
      kind: 'still',
      model: 'gemini-3.1-flash-image',
      resolution: '2K',
      imageCount: 1,
      floorCredits: 10,
    })
    const pro2k = quoteGenerationCredits({
      kind: 'still',
      model: 'gemini-3-pro-image-preview',
      resolution: '1080p',
      imageCount: 1,
      floorCredits: 30,
    })
    const pro4k = quoteGenerationCredits({
      kind: 'still',
      model: 'gemini-3-pro-image-preview',
      resolution: '4k',
      imageCount: 1,
      floorCredits: 50,
    })
    const nanoBanana3_2k = quoteGenerationCredits({
      kind: 'still',
      model: 'gemini-nano-banana-3',
      resolution: '1080p',
      imageCount: 1,
      floorCredits: 30,
    })
    const nanoBanana3_4k = quoteGenerationCredits({
      kind: 'still',
      model: 'gemini-nano-banana-3',
      resolution: '4k',
      imageCount: 1,
      floorCredits: 50,
    })
    expect(flash.operation).toBe('gemini_still')
    expect(flash.providerUsd).toBeCloseTo(0.067, 3)
    expect(flash.credits).toBe(14)
    expect(flash2k.operation).toBe('gemini_flash_still_2k')
    expect(flash2k.providerUsd).toBeCloseTo(0.101, 3)
    expect(flash2k.credits).toBe(21)
    expect(pro2k.operation).toBe('gemini_pro_still_2k')
    expect(pro2k.providerUsd).toBeCloseTo(0.134, 3)
    expect(pro2k.credits).toBe(30)
    expect(pro4k.operation).toBe('gemini_pro_still_4k')
    expect(pro4k.providerUsd).toBeCloseTo(0.24, 3)
    expect(pro4k.credits).toBe(50)
    expect(nanoBanana3_2k.operation).toBe('gemini_nano_banana_still_2k')
    expect(nanoBanana3_2k.providerUsd).toBeCloseTo(0.0504, 4)
    expect(nanoBanana3_4k.operation).toBe('gemini_nano_banana_still_4k')
    expect(nanoBanana3_4k.providerUsd).toBeCloseTo(0.1134, 4)
  })

  it('adds a flat ingredient surcharge and applies BYOK only for media kinds', () => {
    const hosted = quoteGenerationCredits({
      kind: 'clip',
      resolution: '720p',
      durationSeconds: 10,
      referenceImageCount: 2,
    })
    const byok = quoteGenerationCredits({
      kind: 'clip',
      resolution: '720p',
      durationSeconds: 10,
      referenceImageCount: 2,
      userKeyUsed: true,
    })
    expect(hosted.credits).toBe(byok.standardCredits)
    expect(byok.byok).toBe(true)
    expect(byok.cogsUsd).toBe(0)
    expect(byok.credits).toBe(Math.max(1, Math.ceil(hosted.credits * 0.2)))

    const script = quoteGenerationCredits({
      kind: 'other',
      userKeyUsed: true,
      floorCredits: 20,
    })
    expect(script.byok).toBe(false)
    expect(script.credits).toBeGreaterThanOrEqual(20)
  })

  it('keeps a still at the catalog floor when the formula is lower', () => {
    const quote = quoteGenerationCredits({
      kind: 'still',
      imageCount: 1,
      floorCredits: 20,
    })
    expect(quote.credits).toBe(20)
    expect(quote.cogsUsd).toBeCloseTo(0.067, 5)
  })

  it('supports live RateCardMap overrides, Veo 4K, and Kling 1080p Voice Control', () => {
    const veo4k = quoteGenerationCredits({
      kind: 'clip',
      provider: 'google_vertex',
      model: 'veo-3.1-generate-001',
      resolution: '4k',
      durationSeconds: 8,
    })
    expect(veo4k.operation).toBe('veo_premium_4k')
    expect(veo4k.providerUsd).toBeCloseTo(4.8, 2)
    expect(veo4k.credits).toBe(960)

    const klingVoice = quoteGenerationCredits({
      kind: 'clip',
      provider: 'kling',
      resolution: '1080p',
      audio: true,
      voiceControl: true,
      durationSeconds: 10,
    })
    expect(klingVoice.operation).toBe('kling_omni_1080p_voice')
    expect(klingVoice.credits).toBe(448)

    const overridden = quoteGenerationCredits({
      kind: 'clip',
      provider: 'kling',
      resolution: '1080p',
      audio: true,
      durationSeconds: 10,
      rateCard: {
        kling_omni_1080p_audio: {
          usdPerUnit: 0.2,
          markup: 2.0,
          source: 'published',
        },
      },
    })
    expect(overridden.source).toBe('rate_card')
    expect(overridden.credits).toBe(400)
  })

  it('enforces the Studio floor when an override would underbill', () => {
    const credits = creditsForProviderUsd(1.52, 1.8, 1, 10)
    expect(credits).toBe(Math.ceil(Number((1.52 / STUDIO_CASH_PER_CREDIT_USD).toFixed(6))))
  })
})

describe('public price parsers', () => {
  it('reads Omni per-second rates from a pricing excerpt', () => {
    const parsed = parseOmniRatesFromText(OMNI_FIXTURE)
    expect(parsed['720p']).toBeCloseTo(0.101, 3)
    expect(parsed['1080p']).toBeCloseTo(0.152, 3)
    expect(omniQuotesFromParsed(parsed).map((row) => row.operation)).toEqual([
      'omni_360p',
      'omni_720p',
      'omni_1080p',
      'omni_4k',
    ])
  })

  it('derives Omni rates from token counts when dollar-per-second cells are missing', () => {
    const text = `
      Video output $17.50 per 1M tokens
      720p 5,792 tokens per second
    `
    const parsed = parseOmniRatesFromText(text)
    expect(parsed['720p']).toBeCloseTo(0.101, 3)
  })

  it('reads Kling 3.0 Omni list rates and ignores video-input rows', () => {
    const parsed = parseKlingOmniRatesFromMarkdown(KLING_FIXTURE)
    expect(parsed.p720Silent).toBeCloseTo(0.084, 3)
    expect(parsed.p1080Audio).toBeCloseTo(0.14, 3)
    expect(parsed.p4k).toBeCloseTo(0.42, 3)
    expect(klingQuotesFromParsed(parsed)).toHaveLength(5)
  })
})

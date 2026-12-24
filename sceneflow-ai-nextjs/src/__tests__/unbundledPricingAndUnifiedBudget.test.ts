import { describe, expect, it, afterEach } from 'vitest'
import {
  ADDON_PACK_CATALOG,
  CHECKOUT_TIER_NAMES,
  TIER_CATALOG,
  getTierByokFeePercent,
  getTierComputeMarkup,
  normalizeTierName,
} from '@/lib/billing/tierCatalog'
import {
  GEMINI_IMAGE_MODELS,
  getImagenModel,
  resolveDesignerGeminiImageModel,
  resolveDraftGeminiImageModel,
} from '@/lib/config/modelConfig'
import {
  GEMINI_NANO_BANANA_STILL_MODEL_ID,
  STUDIO_CASH_PER_CREDIT_USD,
  WORST_CASE_NET_CASH_PER_CREDIT_USD,
  quoteAudienceResonanceCredits,
  quoteCloudRunRenderCredits,
  quoteGenerationCredits,
  quoteScriptGenerationCredits,
} from '@/lib/credits/quoteGenerationCredits'
import {
  estimateUnifiedProductionBudget,
  quoteUnifiedFrameUnit,
} from '@/lib/credits/unifiedBudgetEngine'
import { IMAGE_CREDITS, SUBSCRIPTION_PLANS, SUBSCRIPTION_TIERS } from '@/lib/credits/creditCosts'
import { PROJECT_LIMITS, STORAGE_LIMITS } from '@/lib/credits/guardrails'
import { WORLD_CLASS_LANDING_COPY } from '@/config/landing/worldClassLandingCopy'
import { EXPRESS_SHOWCASE_OFFERS } from '@/config/showcase/expressCinemaCatalog'
import { SERVICE_IN_A_BOX_PLAYBOOKS } from '@/config/producer/serviceInABoxPlaybooks'
import { compareStrategies, DEFAULT_PROJECT_PARAMS } from '@/lib/credits/projectCalculator'

describe('Unbundled SaaS + Wholesale Compute Lineup & P0 Pricing Fixes', () => {
  const savedDraftEnv = process.env.VERTEX_GEMINI_IMAGE_DRAFT_MODEL

  afterEach(() => {
    if (savedDraftEnv === undefined) delete process.env.VERTEX_GEMINI_IMAGE_DRAFT_MODEL
    else process.env.VERTEX_GEMINI_IMAGE_DRAFT_MODEL = savedDraftEnv
  })

  it('publishes the exact unbundled tier lineup with wholesale compute multipliers and 4K Express unlocked on creator plans', () => {
    expect(CHECKOUT_TIER_NAMES).toEqual([
      'explorer',
      'hobbyist',
      'express',
      'starter',
      'pro',
      'studio',
    ])

    // Explorer & PAYG (Retail 1.8x-2.0x)
    expect(TIER_CATALOG.explorer.priceUsd).toBe(9)
    expect(TIER_CATALOG.explorer.credits).toBe(750)
    expect(TIER_CATALOG.explorer.computeMarkup).toBe(2.0)

    expect(TIER_CATALOG.hobbyist.priceUsd).toBe(29)
    expect(TIER_CATALOG.hobbyist.credits).toBe(2000)
    expect(TIER_CATALOG.hobbyist.isOneTime).toBe(true)
    expect(TIER_CATALOG.hobbyist.computeMarkup).toBe(1.8)
    expect(TIER_CATALOG.hobbyist.maxExpressResolution).toBe('4K')

    // Creator Express ($29/mo · 1,000 cr · 1.40x)
    expect(TIER_CATALOG.express.priceUsd).toBe(29)
    expect(TIER_CATALOG.express.credits).toBe(1000)
    expect(TIER_CATALOG.express.isOneTime).toBe(false)
    expect(TIER_CATALOG.express.computeMarkup).toBe(1.4)
    expect(TIER_CATALOG.express.maxExpressResolution).toBe('4K')

    // Creator Studio ($49/mo · 1,500 cr · 1.35x)
    expect(TIER_CATALOG.starter.priceUsd).toBe(49)
    expect(TIER_CATALOG.starter.credits).toBe(1500)
    expect(TIER_CATALOG.starter.computeMarkup).toBe(1.35)
    expect(TIER_CATALOG.starter.maxResolution).toBe('4K')
    expect(TIER_CATALOG.starter.maxExpressResolution).toBe('4K')

    // Operator Pro VSP ($149/mo · 3,500 cr · 1.35x · 20% BYOK)
    expect(TIER_CATALOG.pro.priceUsd).toBe(149)
    expect(TIER_CATALOG.pro.credits).toBe(3500)
    expect(TIER_CATALOG.pro.computeMarkup).toBe(1.35)
    expect(getTierByokFeePercent('pro')).toBe(0.2)

    // Agency Scale VSP ($499/mo · 12,000 cr · 1.30x · 15% BYOK)
    expect(TIER_CATALOG.studio.priceUsd).toBe(499)
    expect(TIER_CATALOG.studio.credits).toBe(12000)
    expect(TIER_CATALOG.studio.computeMarkup).toBe(1.3)
    expect(getTierByokFeePercent('studio')).toBe(0.15)

    // Wholesale Top-Up packs are undiscounted $0.01/cr face value
    expect(ADDON_PACK_CATALOG.addon_25.credits).toBe(2500)
    expect(ADDON_PACK_CATALOG.addon_100.credits).toBe(10000)
    expect(ADDON_PACK_CATALOG.addon_250.credits).toBe(25000)

    // Guardrails & creditCosts stay strictly synced to TIER_CATALOG (no $59 Starter or 1GB storage drift)
    expect(SUBSCRIPTION_PLANS.starter.price).toBe(49)
    expect(SUBSCRIPTION_TIERS.starter.price).toBe(49)
    expect(SUBSCRIPTION_PLANS.studio.price).toBe(499)
    expect(STORAGE_LIMITS.TIER_STORAGE.starter).toBe(100 * 1024 * 1024 * 1024)
    expect(PROJECT_LIMITS.MAX_PROJECTS.pro).toBe(50)
    expect(normalizeTierName('creator_express')).toBe('express')
    expect(getTierComputeMarkup('express')).toBe(1.4)
  })

  it('routes Draft/Eco stills to Nano Banana 3 1K ($0.0336) and eliminates legacy 30/50 cr Pro overcharge floors', () => {
    delete process.env.VERTEX_GEMINI_IMAGE_DRAFT_MODEL
    expect(resolveDraftGeminiImageModel()).toBe(GEMINI_IMAGE_MODELS.nanoBanana3)
    expect(resolveDesignerGeminiImageModel()).toBe(GEMINI_IMAGE_MODELS.nanoBanana3)
    expect(getImagenModel('fast')).toBe(GEMINI_IMAGE_MODELS.nanoBanana3)

    // Instant env rollback to Flash works cleanly
    process.env.VERTEX_GEMINI_IMAGE_DRAFT_MODEL = GEMINI_IMAGE_MODELS.flash
    expect(resolveDraftGeminiImageModel()).toBe(GEMINI_IMAGE_MODELS.flash)
    delete process.env.VERTEX_GEMINI_IMAGE_DRAFT_MODEL

    // Image credit constants no longer carry legacy 30 / 50 cr Gemini 3 Pro floors
    expect(IMAGE_CREDITS.FRAME_GENERATION).toBe(7)
    expect(IMAGE_CREDITS.FINAL_FRAME_GENERATION).toBe(11)
    expect(IMAGE_CREDITS.PRO_IMAGE_4K).toBe(23)

    // Retail (2.0x) vs Subscriber Wholesale (1.35x) Nano Banana 3 still quotes
    const retail2k = quoteUnifiedFrameUnit({ quality: 'final', tierName: 'explorer' })
    const studio2k = quoteUnifiedFrameUnit({ quality: 'final', tierName: 'starter' })
    const studio4k = quoteUnifiedFrameUnit({ quality: '4k', tierName: 'starter' })
    const studio1k = quoteUnifiedFrameUnit({ quality: 'draft', tierName: 'starter' })

    expect(retail2k.credits).toBe(11) // ceil(0.0504 * 2 / 0.01)
    expect(studio2k.credits).toBe(7) // ceil(0.0504 * 1.35 / 0.01)
    expect(studio4k.credits).toBe(16) // ceil(0.1134 * 1.35 / 0.01)
    expect(studio1k.credits).toBe(5) // ceil(0.0336 * 1.35 / 0.01)

    // Worst-case cash-per-credit floor protects $0.01/cr wholesale top-ups after 5.4% Intl Whop fees
    expect(STUDIO_CASH_PER_CREDIT_USD).toBe(WORST_CASE_NET_CASH_PER_CREDIT_USD)
    expect(STUDIO_CASH_PER_CREDIT_USD).toBeCloseTo(0.00945, 5)
  })

  it('meters Cloud Run 4K renders, Gemini 4 Neon scripts, and Audience Resonance above COGS', () => {
    const render50m4k = quoteCloudRunRenderCredits({
      durationSeconds: 3000,
      resolution: '4K',
      tierName: 'starter',
    })
    expect(render50m4k.credits).toBeGreaterThanOrEqual(250)
    expect(render50m4k.credits * WORST_CASE_NET_CASH_PER_CREDIT_USD).toBeGreaterThan(render50m4k.cogsUsd)

    const script25Scenes = quoteScriptGenerationCredits({ sceneCount: 25, tierName: 'starter' })
    // 25 scenes * $0.095 = $2.375 COGS → must net above COGS after international fees
    expect(script25Scenes.cogsUsd).toBeCloseTo(2.375, 2)
    expect(script25Scenes.credits * WORST_CASE_NET_CASH_PER_CREDIT_USD).toBeGreaterThan(script25Scenes.cogsUsd)

    const ar25Scenes = quoteAudienceResonanceCredits({ sceneCount: 25, tierName: 'starter' })
    expect(ar25Scenes.credits).toBeGreaterThan(25)
    expect(ar25Scenes.credits * WORST_CASE_NET_CASH_PER_CREDIT_USD).toBeGreaterThan(ar25Scenes.cogsUsd)

    // NB3 ref token adder tracks reference image input tokens
    const withRefs = quoteGenerationCredits({
      kind: 'still',
      model: GEMINI_NANO_BANANA_STILL_MODEL_ID,
      resolution: '2k',
      imageCount: 1,
      referenceImageCount: 2,
      tierName: 'starter',
    })
    expect(withRefs.providerUsd).toBeCloseTo(0.0504 + 2 * 0.00168, 5)
  })

  it('delivers accurate unified budget economics for 15-min YouTube & 50-min Smart 4K Express documentaries', () => {
    const ep15 = estimateUnifiedProductionBudget({
      durationMinutes: 15,
      pipeline: 'smart_4k_express',
      pacingPreset: 'standard_doc',
      tierName: 'express',
    })
    // 15-min Smart 4K Express on Creator Express (1.40x) lands around ~$21-$24 compute with positive post-Intl-Whop margin
    expect(ep15.totalUsd).toBeGreaterThanOrEqual(18)
    expect(ep15.totalUsd).toBeLessThanOrEqual(28)
    expect(ep15.netMarginPercent).toBeGreaterThanOrEqual(15)

    const doc50 = estimateUnifiedProductionBudget({
      durationMinutes: 50,
      pipeline: 'smart_4k_express',
      pacingPreset: 'standard_doc',
      tierName: 'starter',
    })
    // 50-min Smart 4K Express on Creator Studio (1.35x) lands around ~$62-$75 compute (down from $226 buggy code!)
    expect(doc50.totalUsd).toBeGreaterThanOrEqual(55)
    expect(doc50.totalUsd).toBeLessThanOrEqual(80)
    expect(doc50.netMarginPercent).toBeGreaterThanOrEqual(15)

    // Strategy comparison includes Creator Express and shows wholesale savings vs PAYG
    const cmp = compareStrategies(DEFAULT_PROJECT_PARAMS)
    expect(cmp.subscriptions.map((s) => s.tier)).toEqual([
      'explorer',
      'hobbyist',
      'express',
      'starter',
      'pro',
      'studio',
    ])
  })

  it('reconciles $149 Express 4K storefront & landing copy to 10-15 min (~$17 compute) and 30-60 min Features to $299-$399 ($32-$51 compute)', () => {
    const memoirVertical = WORLD_CLASS_LANDING_COPY.videoServices.verticals.find((v) => v.id === 'memoir')!
    expect(memoirVertical.priceTiersUsd[0]).toBe(149)
    expect(memoirVertical.computeTiersUsd[0]).toBe(17)
    expect(memoirVertical.tierScopeLabels[0]).toContain('10–15 min')
    expect(memoirVertical.tierScopeLabels[1]).toContain('30–60 min')
    expect(memoirVertical.tierScopeLabels[1]).toContain('$299–$399')
    expect(memoirVertical.computeTiersUsd[1]).toBeGreaterThanOrEqual(32)
    expect(memoirVertical.computeTiersUsd[1]).toBeLessThanOrEqual(51)

    const familyOffer = EXPRESS_SHOWCASE_OFFERS.find((o) => o.id === 'family_legacy')!
    expect(familyOffer.totalPriceUsd).toBe(149)
    expect(familyOffer.runtimeLabel).toContain('10–15 min')
    expect(familyOffer.runtimeLabel).toContain('$299–$399')

    const memoirPlaybook = SERVICE_IN_A_BOX_PLAYBOOKS.video_memoir
    expect(memoirPlaybook.rateCardTiers[0].suggestedPriceUsd).toBe(149)
    expect(memoirPlaybook.rateCardTiers[0].estCredits).toBe(1700)
    expect(memoirPlaybook.rateCardTiers[1].suggestedPriceUsd).toBe(349)
    expect(memoirPlaybook.rateCardTiers[1].estCredits).toBe(4200)
  })
})

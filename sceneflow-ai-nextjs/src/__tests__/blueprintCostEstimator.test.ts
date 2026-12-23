import { describe, it, expect } from 'vitest'
import {
  DEFAULT_BLUEPRINT_ENGINE,
  DEFAULT_BLUEPRINT_QUALITY_TIER,
  deriveHybridVideoShareFromBeats,
  estimateBlueprintMarginSummary,
  estimateBlueprintProjectCost,
  parseBlueprintEstimatorOptionsFromSavedParams,
} from '@/lib/credits/blueprintCostEstimator'

describe('Blueprint Room Cost & Margin Estimator (1 Beat = 1 Production Chapter)', () => {
  const sampleTreatment = {
    title: 'Harbor Books: 50 Years',
    synopsis: 'Arthur and Clara founded Harbor Books in Seattle in 1974.',
    estimatedDurationMinutes: 3,
    character_descriptions: [
      { name: 'Arthur Vance (Age 28)', role: 'Co-founder' },
      { name: 'Clara Vance (Age 26)', role: 'Co-founder' },
    ],
    scene_descriptions: [{ name: 'Harbor Books Storefront', description: 'Brick shop' }],
    prop_descriptions: [{ name: 'Brass Cash Register', description: '1974 register' }],
    beats: [
      {
        title: 'Opening Morning (1974)',
        minutes: 1,
        synopsis: 'Unlocking the doors on a rainy Seattle morning.',
        deliveryFormat: 'archival_photo',
      },
      {
        title: 'Surviving the Storm (1989)',
        minutes: 1,
        synopsis: 'Neighbors rally to save the shop after a winter flood.',
        deliveryFormat: 'ai_reenactment',
      },
      {
        title: 'Passing the Keys (2024)',
        minutes: 1,
        synopsis: 'Elena steps behind the counter for the 50th anniversary.',
        deliveryFormat: 'ai_reenactment',
        imageUrl: 'https://blob.vercel-storage.com/beat-3.png',
      },
    ],
  }

  it('maps 1 Blueprint Beat to 1 Production Chapter with 15s shot decomposition', () => {
    const estimate = estimateBlueprintProjectCost({
      treatment: sampleTreatment,
      options: {
        productionMode: 'full_ai_video',
        retakeMultiplier: 1.0,
      },
    })

    expect(estimate.summary.chapterCount).toBe(3)
    expect(estimate.chapters).toHaveLength(3)
    expect(estimate.summary.totalMinutes).toBe(3)
    // 180s / 15s AVG_BEAT_SECONDS = 12 shots (3 chapters * round(60/15)=4 => 12 shots)
    expect(estimate.summary.totalShots).toBe(12)
    expect(estimate.summary.ungeneratedReferences).toEqual({
      cast: 2,
      locations: 1,
      props: 1,
      total: 4,
    })
    // Beat 3 already has imageUrl, so only 2 unillustrated chapters remain
    expect(estimate.chapters.filter((c) => !c.hasStoryboardStill)).toHaveLength(2)
  })

  it('excludes already-generated Continuity references when visionPhase has portraits', () => {
    const withoutRefs = estimateBlueprintProjectCost({
      treatment: sampleTreatment,
      options: { retakeMultiplier: 1.0 },
    })

    const withRefs = estimateBlueprintProjectCost({
      treatment: sampleTreatment,
      visionPhase: {
        characters: [
          { name: 'Arthur Vance (Age 28)', referenceImage: 'https://example.com/arthur.png' },
          { name: 'Clara Vance (Age 26)', referenceImage: 'https://example.com/clara.png' },
        ],
        references: {
          locationReferences: [
            { name: 'Harbor Books Storefront', imageUrl: 'https://example.com/shop.png' },
          ],
          objectReferences: [
            { name: 'Brass Cash Register', imageUrl: 'https://example.com/register.png' },
          ],
        },
      },
      options: { retakeMultiplier: 1.0 },
    })

    expect(withRefs.summary.ungeneratedReferences).toEqual({
      cast: 0,
      locations: 0,
      props: 0,
      total: 0,
    })
    expect(withRefs.categories.continuityReferenceCredits).toBe(0)
    expect(withRefs.totalEstimatedCredits).toBeLessThan(withoutRefs.totalEstimatedCredits)
  })

  it('derives hybridVideoShare from beat deliveryFormat tags and lowers cost vs full AI video', () => {
    const derived = deriveHybridVideoShareFromBeats(sampleTreatment)
    // 2 of 3 beats are ai_reenactment, 1 is archival_photo -> 0.67
    expect(derived.hasArchivalBeats).toBe(true)
    expect(derived.share).toBeCloseTo(0.67, 2)

    const fullAi = estimateBlueprintProjectCost({
      treatment: sampleTreatment,
      options: { productionMode: 'full_ai_video', retakeMultiplier: 1.0 },
    })
    const hybrid = estimateBlueprintProjectCost({
      treatment: sampleTreatment,
      options: { productionMode: 'hybrid', retakeMultiplier: 1.0 },
    })
    const animatic = estimateBlueprintProjectCost({
      treatment: sampleTreatment,
      options: { productionMode: 'animatic_only', retakeMultiplier: 1.0 },
    })

    expect(animatic.categories.videoGenerationCredits).toBe(0)
    expect(hybrid.categories.videoGenerationCredits).toBeGreaterThan(0)
    expect(hybrid.categories.videoGenerationCredits).toBeLessThan(
      fullAi.categories.videoGenerationCredits
    )
    expect(animatic.totalEstimatedCredits).toBeLessThan(hybrid.totalEstimatedCredits)
    expect(hybrid.totalEstimatedCredits).toBeLessThan(fullAi.totalEstimatedCredits)
  })

  it('applies 20% BYOK platform fee to media categories and tracks Creator target budget variance', () => {
    const probeStandard = estimateBlueprintProjectCost({
      treatment: sampleTreatment,
      options: { productionMode: 'full_ai_video', byokExcludeMedia: false },
    })
    const probeByok = estimateBlueprintProjectCost({
      treatment: sampleTreatment,
      options: { productionMode: 'full_ai_video', byokExcludeMedia: true },
    })
    const midpointTarget = Math.round(
      (probeStandard.totalEstimatedCredits + probeByok.totalEstimatedCredits) / 2
    )

    const standard = estimateBlueprintProjectCost({
      treatment: sampleTreatment,
      options: {
        productionMode: 'full_ai_video',
        byokExcludeMedia: false,
        targetBudgetCredits: midpointTarget,
      },
    })
    const byok = estimateBlueprintProjectCost({
      treatment: sampleTreatment,
      options: {
        productionMode: 'full_ai_video',
        byokExcludeMedia: true,
        targetBudgetCredits: midpointTarget,
      },
    })

    expect(byok.totalEstimatedCredits).toBeLessThan(standard.totalEstimatedCredits)
    expect(standard.budgetVariance?.withinBudget).toBe(false)
    expect(standard.budgetVariance?.deltaCredits).toBeLessThan(0)
    expect(byok.budgetVariance?.withinBudget).toBe(true)
    expect(byok.budgetVariance?.deltaCredits).toBeGreaterThan(0)
  })

  it('calculates Service Provider COGS, revision buffer, and gross margin against client quote', () => {
    const estimate = estimateBlueprintProjectCost({
      treatment: sampleTreatment,
      sunkCreditsUsed: 15,
      options: { productionMode: 'hybrid', retakeMultiplier: 1.2 },
    })

    expect(estimate.categories.sunkBlueprintCredits).toBe(15)

    const margin = estimateBlueprintMarginSummary({
      estimate,
      clientPriceUsd: 350,
      includedRevisionRounds: 2,
    })

    expect(margin.recommendedCreditCeiling).toBeGreaterThan(estimate.totalEstimatedCredits)
    expect(margin.sceneFlowCogsUsd).toBeCloseTo(margin.recommendedCreditCeiling / 100, 2)
    expect(margin.providerGrossProfitUsd).toBeGreaterThan(200)
    expect(margin.providerGrossMarginPercent).toBeGreaterThanOrEqual(55)
    expect(margin.healthyMargin).toBe(true)
  })

  it('defaults to Gemini Omni 1.2 Flash 720p Draft (15s shots) and models Draft Fast + 1x Upscale accurately', () => {
    const featureBeats = Array.from({ length: 12 }, (_, idx) => ({
      title: `Chapter ${idx + 1}`,
      minutes: 10,
      deliveryFormat: 'ai_reenactment',
    }))
    const featureTreatment = {
      title: 'Two-Hour Feature',
      estimatedDurationMinutes: 120,
      character_descriptions: [{ name: 'Lead' }],
      beats: featureBeats,
    }

    const defaultEst = estimateBlueprintProjectCost({ treatment: featureTreatment })
    expect(defaultEst.options.engine).toBe(DEFAULT_BLUEPRINT_ENGINE)
    expect(defaultEst.options.qualityTier).toBe(DEFAULT_BLUEPRINT_QUALITY_TIER)
    expect(defaultEst.summary.shotDurationSeconds).toBe(15)
    expect(defaultEst.summary.totalShots).toBe(480)
    expect(defaultEst.summary.totalScenes).toBe(48)
    // Omni 720p Draft (210 + 10 refs = 220 cr) instead of legacy Kling 1080p (430 cr)
    expect(defaultEst.summary.clipCreditsEach).toBe(220)

    const legacyKling = estimateBlueprintProjectCost({
      treatment: featureTreatment,
      options: { engine: 'sceneflow', qualityTier: 'cinematic', includeSfx: true },
    })
    expect(defaultEst.totalEstimatedCredits).toBeLessThan(legacyKling.totalEstimatedCredits * 0.6)

    // 360p Draft Fast + 1x Upscale to 1080p: retakes apply only to 360p draft, upscale runs 1x
    const draftFastOnly = estimateBlueprintProjectCost({
      treatment: featureTreatment,
      options: {
        engine: 'vertex_omni',
        qualityTier: 'preview',
        retakeMultiplier: 1.5,
      },
    })
    const draftFastUpscale1080 = estimateBlueprintProjectCost({
      treatment: featureTreatment,
      options: {
        engine: 'vertex_omni',
        qualityTier: 'preview',
        upscaleTo: '1080p',
        retakeMultiplier: 1.5,
      },
    })
    const direct1080 = estimateBlueprintProjectCost({
      treatment: featureTreatment,
      options: {
        engine: 'vertex_omni',
        qualityTier: 'cinematic',
        retakeMultiplier: 1.5,
      },
    })

    expect(draftFastOnly.summary.clipCreditsEach).toBe(80) // 70 cr 360p + 10 cr refs
    expect(draftFastUpscale1080.summary.upscaleCreditsEach).toBe(209) // omni_upscale_360p_to_1080p 15s
    // Upscale is 1x (480 * 209 = 100,320), NOT 1.5x
    expect(draftFastUpscale1080.summary.upscaleCredits).toBe(480 * 209)
    expect(
      draftFastUpscale1080.categories.videoGenerationCredits -
        draftFastOnly.categories.videoGenerationCredits
    ).toBe(480 * 209)
    // Drafting at 360p with 1.5x retakes + 1x 1080p upscale is significantly cheaper than direct 1080p at 1.5x
    expect(draftFastUpscale1080.totalEstimatedCredits).toBeLessThan(
      direct1080.totalEstimatedCredits
    )
  })

  it('parses string beat minutes and distributes treatment runtime when beat minutes are omitted', () => {
    const stringMinutesTreatment = {
      title: '90-Second Tour',
      total_duration_seconds: 90,
      beats: [
        { title: 'Exterior', minutes: '0.25' },
        { title: 'Kitchen', minutes: '0.5' },
        { title: 'Living', minutes: '0.5' },
        { title: 'Backyard', minutes: '0.25' },
      ],
    }
    const stringEst = estimateBlueprintProjectCost({ treatment: stringMinutesTreatment })
    expect(stringEst.summary.totalMinutes).toBe(1.5)
    expect(stringEst.summary.totalShots).toBe(6)

    const missingMinutesTreatment = {
      title: '3-Minute Short',
      estimatedDurationMinutes: 3,
      beats: [
        { title: 'Hook' },
        { title: 'Turn' },
        { title: 'Climax' },
        { title: 'Resolution' },
        { title: 'Tag' },
        { title: 'Outro' },
      ],
    }
    const missingEst = estimateBlueprintProjectCost({ treatment: missingMinutesTreatment })
    // 6 beats across 3 min -> 0.5 min each (NOT inflated to 6 * 2 = 12 min!)
    expect(missingEst.summary.totalMinutes).toBe(3)
    expect(missingEst.summary.totalShots).toBe(12)

    const emptyBeatsTreatment = {
      title: 'Pitch Outline',
      estimatedDurationMinutes: 5,
      beats: [],
    }
    const emptyEst = estimateBlueprintProjectCost({ treatment: emptyBeatsTreatment })
    expect(emptyEst.summary.totalMinutes).toBe(5)
    expect(emptyEst.summary.totalShots).toBe(20)
    expect(emptyEst.totalEstimatedCredits).toBeGreaterThan(0)
  })

  it('generates 100% of storyboard stills in animatic_only mode for narrative beats and avoids Veo Lite SFX', () => {
    const narrativeTreatment = {
      title: 'Short Film',
      beats: [
        { title: 'Act 1', minutes: 1, deliveryFormat: 'ai_reenactment' },
        { title: 'Act 2', minutes: 1, deliveryFormat: 'ai_reenactment' },
      ],
    }
    const animatic = estimateBlueprintProjectCost({
      treatment: narrativeTreatment,
      options: { productionMode: 'animatic_only', retakeMultiplier: 1.0 },
    })
    // 8 shots * 14 cr/frame (NOT halved to 4 shots!)
    expect(animatic.summary.totalShots).toBe(8)
    expect(animatic.categories.keyframeStillCredits).toBe(8 * animatic.summary.frameUnitCredits)
    expect(animatic.categories.videoGenerationCredits).toBe(0)
    // Animatic render is 5 cr/min (2 * 5 + 10 export) + TTS (20) + Lyria (2 * 25) = 90 cr
    expect(animatic.categories.audioAndRenderCredits).toBe(90)
  })

  it('normalizes ProductionBudgetManager v2/v3 params and clientOrder tourDeliveryMode without inflating to Kling', () => {
    const fromAnimaticV3 = parseBlueprintEstimatorOptionsFromSavedParams({
      version: 3,
      method: 'animatic_first',
      frameQuality: 'draft',
      videoQuality: 'none',
      videoIterations: 0,
      engine: 'sceneflow',
      segmentDuration: 10,
    })
    expect(fromAnimaticV3.productionMode).toBe('animatic_only')
    expect(fromAnimaticV3.engine).toBe('vertex_omni')

    const fromDraftV3 = parseBlueprintEstimatorOptionsFromSavedParams({
      version: 3,
      method: 'draft_production',
      videoQuality: 'draft',
      videoIterations: 1.11,
      engine: 'sceneflow',
      qualityTier: 'standard',
    })
    expect(fromDraftV3.engine).toBe('vertex_omni')
    expect(fromDraftV3.qualityTier).toBe('standard')
    expect(fromDraftV3.retakeMultiplier).toBe(1.11)

    const fromStillsTour = parseBlueprintEstimatorOptionsFromSavedParams(undefined, {
      isClientProject: true,
      tourDeliveryMode: 'stills_audio',
    })
    expect(fromStillsTour.productionMode).toBe('animatic_only')
  })

  it('deducts already-completed visionPhase frames and videos so sunk spend is not double-counted', () => {
    const treatment = {
      title: 'In-Progress Short',
      beats: [{ title: 'Chapter 1', minutes: 1, deliveryFormat: 'ai_reenactment' }],
    }
    const fresh = estimateBlueprintProjectCost({
      treatment,
      options: { productionMode: 'full_ai_video', retakeMultiplier: 1.0 },
    })
    const halfDone = estimateBlueprintProjectCost({
      treatment,
      sunkCreditsUsed: 500,
      visionPhase: {
        script: {
          scenes: [
            {
              id: 's1',
              beats: [
                { beatId: 'b1', sequenceIndex: 0, kind: 'action', storyboardImageUrl: 'https://img/1.png' },
                { beatId: 'b2', sequenceIndex: 1, kind: 'action', storyboardImageUrl: 'https://img/2.png' },
                { beatId: 'b3', sequenceIndex: 2, kind: 'action' },
                { beatId: 'b4', sequenceIndex: 3, kind: 'action' },
              ],
            },
          ],
        },
        production: {
          scenes: {
            s1: {
              segments: [
                { beatId: 'b1', activeAssetUrl: 'https://vid/1.mp4', assetType: 'video' },
                { beatId: 'b2', activeAssetUrl: 'https://vid/2.mp4', assetType: 'video' },
              ],
            },
          },
        },
      },
      options: { productionMode: 'full_ai_video', retakeMultiplier: 1.0 },
    })

    expect(halfDone.summary.completedFrames).toBe(2)
    expect(halfDone.summary.completedVideos).toBe(2)
    expect(halfDone.categories.keyframeStillCredits).toBe(fresh.categories.keyframeStillCredits / 2)
    expect(halfDone.categories.videoGenerationCredits).toBe(
      fresh.categories.videoGenerationCredits / 2
    )
    expect(halfDone.totalEstimatedCredits).toBe(
      500 + halfDone.remainingEstimatedCredits
    )
  })
})

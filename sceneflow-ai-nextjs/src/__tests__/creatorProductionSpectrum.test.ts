import { readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import {
  CREATOR_MIX_PRESETS,
  estimateCreatorHybridEpisode,
  normalizeMixPercentages,
} from '@/lib/marketing/creatorHybridCalculator'
import {
  AUDIENCE_SOLUTIONS_COPY,
  PRODUCTION_EXAMPLES_EXTRAS_COPY,
  SOLUTION_PAGES_COPY,
} from '@/config/landing/landingSectionsI18nCopy'

const ROOT = path.resolve(__dirname, '../..')

function readSource(relativePath: string): string {
  return readFileSync(path.join(ROOT, relativePath), 'utf8')
}

describe('Creator Production Mix Dial & Hybrid Economics', () => {
  it('keeps every preset summing to 100%', () => {
    for (const preset of CREATOR_MIX_PRESETS) {
      expect(preset.livePct + preset.expressPct + preset.motionPct).toBe(100)
    }
  })

  it('normalizes arbitrary percentages cleanly to 100%', () => {
    expect(normalizeMixPercentages(50, 35, 15)).toEqual({
      livePct: 50,
      expressPct: 35,
      motionPct: 15,
    })
    const clamped = normalizeMixPercentages(70, 50, 50)
    expect(clamped.livePct + clamped.expressPct + clamped.motionPct).toBe(100)
    expect(clamped.livePct).toBe(70)
    expect(clamped.motionPct).toBe(30)
    expect(clamped.expressPct).toBe(0)
  })

  it('matches SceneFlow 1.35x wholesale math for all 5 60-minute & 15-minute creator mixes', () => {
    const growing = estimateCreatorHybridEpisode({
      durationMinutes: 60,
      livePct: 50,
      expressPct: 45,
      motionPct: 5,
    })
    expect(growing.sceneFlowCostUsd).toBe(61)
    expect(growing.costPerFinishedMinUsd).toBeCloseTo(1.02, 2)
    expect(growing.breakEvenViews).toBeLessThanOrEqual(13000)
    expect(growing.recommendedTier).toBe('express')

    const allDigital = estimateCreatorHybridEpisode({
      durationMinutes: 60,
      livePct: 0,
      expressPct: 100,
      motionPct: 0,
    })
    expect(allDigital.sceneFlowCostUsd).toBe(76)
    expect(allDigital.recommendedTier).toBe('express')

    const showrunner = estimateCreatorHybridEpisode({
      durationMinutes: 60,
      livePct: 50,
      expressPct: 35,
      motionPct: 15,
    })
    expect(showrunner.sceneFlowCostUsd).toBe(102)
    expect(showrunner.costPerFinishedMinUsd).toBeCloseTo(1.7, 2)
    expect(showrunner.liveMinutes).toBe(30)
    expect(showrunner.expressMinutes).toBe(21)
    expect(showrunner.motionMinutes).toBe(9)
    expect(showrunner.recommendedTier).toBe('studio')

    const flagship = estimateCreatorHybridEpisode({
      durationMinutes: 60,
      livePct: 50,
      expressPct: 25,
      motionPct: 25,
    })
    expect(flagship.sceneFlowCostUsd).toBe(143)
    expect(flagship.recommendedTier).toBe('studio')

    const fullMotion15 = estimateCreatorHybridEpisode({
      durationMinutes: 15,
      livePct: 0,
      expressPct: 0,
      motionPct: 100,
    })
    expect(fullMotion15.sceneFlowCostUsd).toBe(122)
    expect(fullMotion15.recommendedTier).toBe('studio')
  })

  it('wires the interactive mix dial, timeline anatomy, editorial trust shield, and homepage badges', () => {
    const creatorsPage = readSource('src/components/marketing/SocialCreatorsSolutionPage.tsx')
    expect(creatorsPage).toContain('<CreatorProductionSpectrumSection />')
    expect(creatorsPage).toContain('getCreatorPodcastTrailerSources')
    expect(creatorsPage).toContain('creator-hero-podcast-video')
    expect(creatorsPage).toContain('<TrailerPlayer')

    const pathways = readSource('src/components/landing/AudiencePathwaysSection.tsx')
    expect(pathways).toContain('creators-spectrum-bar')
    expect(AUDIENCE_SOLUTIONS_COPY.cards.creators.proofMetric).toContain('$61–$102')

    const styleCard = readSource('src/components/landing/ProductionStyleCard.tsx')
    expect(styleCard).toContain('production-recipe-pill-')
    expect(Object.keys(PRODUCTION_EXAMPLES_EXTRAS_COPY.recipePills)).toEqual([
      'drama',
      'animation',
      'documentary',
      'training',
      'podcast',
      'memoir',
    ])

    expect(SOLUTION_PAGES_COPY.creators.productionStudio.timeline.blocks.length).toBe(7)
    expect(SOLUTION_PAGES_COPY.creators.productionStudio.trust.cards.length).toBe(2)
    expect(SOLUTION_PAGES_COPY.creators.productionStudio.comparison.rows.length).toBe(4)
  })
})

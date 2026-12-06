import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ALL_PRODUCTION_DIMENSION_WEIGHTS,
  PRODUCTION_ANALYSIS_PROFILES,
  resolveProductionAnalysisProfile,
} from '@/lib/script/audienceResonance/contentProfiles'
import { buildAnalysisContext } from '@/lib/script/audienceResonance/runner'
import {
  computeDiminishingSceneScore,
  DIMENSION_WEIGHTS,
  resolveOverallScore,
} from '@/lib/script/audienceResonance/scoring'
import { buildBatchDigest } from '@/lib/script/audienceResonance/synthesisPass'
import { applyShowVsTellAutoCap } from '@/lib/script/narrationPolicy'
import {
  getAudienceResonanceModel,
  getAudienceResonanceSynthesisModel,
} from '@/lib/config/modelConfig'

const readSource = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8')

describe('Production AR Content Profile Resolution', () => {
  it('ensures every profile has 6 categories whose weights sum to 100 and are registered in DIMENSION_WEIGHTS', () => {
    const profiles = Object.values(PRODUCTION_ANALYSIS_PROFILES)
    expect(profiles).toHaveLength(8)

    for (const profile of profiles) {
      expect(profile.categories).toHaveLength(6)
      const totalWeight = profile.categories.reduce((sum, c) => sum + c.weight, 0)
      expect(totalWeight, `${profile.id} category weights must sum to 100`).toBe(100)
      for (const cat of profile.categories) {
        expect(ALL_PRODUCTION_DIMENSION_WEIGHTS[cat.name]).toBe(cat.weight)
        expect(DIMENSION_WEIGHTS[cat.name]).toBe(cat.weight)
      }
    }
  })

  it('classifies Cinematic Drama, Training, Video Memoir, Documentary, Animated Comedy, Podcast, Commercial, and Real Estate accurately', () => {
    expect(
      resolveProductionAnalysisProfile({
        format: 'short-film',
        genre: 'Sci-Fi Drama',
        script: { title: 'The White City Current', logline: 'A dissident engineer fights a blackout.' },
      }).id
    ).toBe('cinematic_drama')

    expect(
      resolveProductionAnalysisProfile({
        format: 'training',
        script: {
          title: 'Workplace Safety Module 1',
          logline: 'Step-by-step onboarding lesson for warehouse teams.',
          characters: [{ name: 'Maya Lin', role: 'Lead Safety Instructor' }],
        },
      }).id
    ).toBe('training_education')

    expect(
      resolveProductionAnalysisProfile({
        genre: 'Video Memoir',
        script: {
          title: 'Grandfather\'s Boatshop: A Family Legacy',
          logline: 'Celebrating 60 years of craftsmanship and family memories.',
        },
      }).id
    ).toBe('video_memoir')

    expect(
      resolveProductionAnalysisProfile({
        format: 'documentary',
        script: { title: 'Rivers of Silt', logline: 'An investigative non-fiction portrait of coastal erosion.' },
      }).id
    ).toBe('documentary')

    expect(
      resolveProductionAnalysisProfile({
        genre: 'Animated Comedy Series',
        script: { title: 'Cat & Sprocket', logline: 'Two clumsy roommates run an intergalactic laundromat.' },
      }).id
    ).toBe('animated_comedy')

    expect(
      resolveProductionAnalysisProfile({
        format: 'podcast',
        script: { title: 'Founders Unfiltered Episode 4', logline: 'A video podcast roundtable on AI.' },
      }).id
    ).toBe('creator_podcast')

    expect(
      resolveProductionAnalysisProfile({
        format: 'product_demo',
        script: { title: 'CloudSync 2.0 Launch Explainer', logline: 'Product demo showing 10x faster sync.' },
      }).id
    ).toBe('commercial_demo')

    expect(
      resolveProductionAnalysisProfile({
        script: {
          title: '880 Pacific Bluff Luxury Estate Tour',
          scenes: [{ heading: '[ROOM: Oceanfront Great Room]' }],
        },
      }).id
    ).toBe('real_estate_tour')
  })

  it('exempts Training and Video Memoir from the fiction Show-vs-Tell auto-cap', () => {
    const trainingCtx = buildAnalysisContext({
      format: 'training',
      script: {
        title: 'Onboarding Training Module 1',
        scenes: [
          {
            heading: 'MODULE 1: LOCKOUT TAGOUT',
            action: 'Instructor points to safety breaker panel.',
            narration: 'Always verify zero energy before touching the main breaker panel. Step one is isolating the primary circuit.',
            dialogue: [],
          },
        ],
      },
    })
    expect(trainingCtx.analysisProfile?.id).toBe('training_education')
    expect(trainingCtx.analysisProfile?.exemptFromShowVsTellCap).toBe(true)
    expect(
      applyShowVsTellAutoCap(85, trainingCtx.narrationPolicy, {
        exemptFromCap: trainingCtx.analysisProfile?.exemptFromShowVsTellCap,
      }).autoScoreCap
    ).toBe(100)

    const memoirCtx = buildAnalysisContext({
      genre: 'Video Memoir',
      script: {
        title: 'Harbor Books — A Family Memoir',
        scenes: [
          {
            heading: '1972 BOATSHOP',
            action: 'Sepia archival photograph of grandfather sanding cedar planks.',
            narration: 'Every Saturday morning smelled of cedar shavings and salt air while Grandpa taught us patience.',
            dialogue: [],
          },
        ],
      },
    })
    expect(memoirCtx.analysisProfile?.id).toBe('video_memoir')
    expect(memoirCtx.analysisProfile?.exemptFromShowVsTellCap).toBe(true)
    expect(
      applyShowVsTellAutoCap(90, memoirCtx.narrationPolicy, {
        exemptFromCap: memoirCtx.analysisProfile?.exemptFromShowVsTellCap,
      }).autoScoreCap
    ).toBe(100)

    // Visual-first fiction still enforces the Show-vs-Tell cap when narration dominates
    const dramaCtx = buildAnalysisContext({
      format: 'short-film',
      genre: 'Drama',
      script: {
        title: 'Quiet Harbor',
        scenes: [
          {
            heading: 'INT. HARBOR - NIGHT',
            action: 'Rain falls.',
            narration: 'He felt terribly sad and told the audience everything he was thinking for a very long time.',
            dialogue: [],
          },
        ],
      },
    })
    expect(dramaCtx.analysisProfile?.id).toBe('cinematic_drama')
    expect(dramaCtx.analysisProfile?.exemptFromShowVsTellCap).toBe(false)
    expect(
      applyShowVsTellAutoCap(55, dramaCtx.narrationPolicy, {
        exemptFromCap: dramaCtx.analysisProfile?.exemptFromShowVsTellCap,
      }).autoScoreCap
    ).toBe(82)
  })
})

describe('Calibrated Diminishing Scene Scoring & Blended Overall Resolution', () => {
  it('uses diminishing weights so 6 minor polish notes never crater a strong scene', () => {
    const polishOnly = computeDiminishingSceneScore([
      { text: 'Tighten line 2', priority: 'low', pointsDeducted: 3 },
      { text: 'Add visual beat', priority: 'low', pointsDeducted: 3 },
      { text: 'Clarify prop detail', priority: 'low', pointsDeducted: 3 },
      { text: 'Trim transition', priority: 'low', pointsDeducted: 3 },
      { text: 'Refine gesture', priority: 'low', pointsDeducted: 3 },
      { text: 'Polish closing word', priority: 'low', pointsDeducted: 3 },
    ])
    // Raw linear deduction would be 100 - 18 = 82; diminishing keeps it ~92
    expect(polishOnly).toBeGreaterThanOrEqual(90)

    const severe = computeDiminishingSceneScore([
      { text: 'Broken motivation', priority: 'high', pointsDeducted: 15 },
      { text: 'Flat exposition dump', priority: 'high', pointsDeducted: 12 },
      { text: 'Unclear geography', priority: 'medium', pointsDeducted: 8 },
    ])
    expect(severe).toBeLessThan(76)
    expect(polishOnly).toBeGreaterThan(severe + 15)
  })

  it('blends scene quality (65%) with dimensional synthesis (35%) and exposes score breakdown', () => {
    const res = resolveOverallScore({
      sceneAnalysis: [
        {
          sceneNumber: 1,
          sceneHeading: 'MODULE 1',
          score: 86,
          storyWeight: 60,
          pacing: 'moderate',
          tension: 'medium',
          characterDevelopment: 'moderate',
          visualPotential: 'high',
          notes: 'Clear lesson',
        },
      ],
      categories: [
        { name: 'Instructional Clarity & Structure', score: 70, weight: 25 },
        { name: 'Practical Examples & Application', score: 70, weight: 20 },
        { name: 'Visual & Demonstration Alignment', score: 70, weight: 20 },
        { name: 'Learner Engagement & Pacing', score: 70, weight: 15 },
        { name: 'Instructor Credibility & Tone', score: 70, weight: 10 },
        { name: 'Retention & Actionable Takeaway', score: 70, weight: 10 },
      ],
      autoScoreCap: 100,
    })
    expect(res.basis).toBe('blended')
    expect(res.sceneScore).toBe(86)
    expect(res.dimensionalScore).toBe(70)
    // 86 * 0.65 + 70 * 0.35 = 55.9 + 24.5 = 80.4 -> 80
    expect(res.score).toBe(80)
  })
})

describe('Hybrid Model Tiering, Rich Context & Legacy Route Parity', () => {
  it('uses Gemini 4 Hydrogen for per-scene chunks and Gemini 4 Neon for whole-script synthesis (with GEMINI_MODEL rollback)', () => {
    const prevGlobal = process.env.GEMINI_MODEL
    try {
      delete process.env.GEMINI_MODEL
      expect(getAudienceResonanceModel()).toBe('gemini-4-hydrogen')
      expect(getAudienceResonanceSynthesisModel()).toBe('gemini-4-neon')

      process.env.GEMINI_MODEL = 'gemini-3.8-flash'
      expect(getAudienceResonanceModel()).toBe('gemini-3.8-flash')
      expect(getAudienceResonanceSynthesisModel()).toBe('gemini-3.8-flash')
    } finally {
      if (prevGlobal === undefined) delete process.env.GEMINI_MODEL
      else process.env.GEMINI_MODEL = prevGlobal
    }
  })

  it('includes scene durations in synthesis digest and wires profile awareness across scenePass, synthesisPass, persistReview, and analyze-scenes', () => {
    const digest = buildBatchDigest(
      [
        {
          sceneNumber: 1,
          sceneHeading: 'MODULE 1 INTRO',
          score: 84,
          storyWeight: 70,
          pacing: 'moderate',
          tension: 'medium',
          characterDevelopment: 'strong',
          visualPotential: 'high',
          notes: 'Strong hook',
        },
      ],
      undefined,
      [{ duration: 45 }]
    )
    expect(digest).toContain('45s')

    const scenePassSrc = readSource('src/lib/script/audienceResonance/scenePass.ts')
    expect(scenePassSrc).toContain('buildNeighborContext')
    expect(scenePassSrc).toContain('buildRosterAndTreatmentContext')
    expect(scenePassSrc).toContain('buildPriorSceneContext')
    expect(scenePassSrc).toContain('computeDiminishingSceneScore')

    const synthPassSrc = readSource('src/lib/script/audienceResonance/synthesisPass.ts')
    expect(synthPassSrc).toContain('getAudienceResonanceSynthesisModel()')
    expect(synthPassSrc).toContain('getAudienceResonanceModel()')
    expect(synthPassSrc).toContain('buildRuntimeAndCastSummary')

    const analyzeScenesSrc = readSource('src/app/api/vision/analyze-scenes/route.ts')
    expect(analyzeScenesSrc).toContain('resolveProductionAnalysisProfile')
    expect(analyzeScenesSrc).toContain('computeDiminishingSceneScore')
  })
})

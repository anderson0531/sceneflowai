import { readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it, vi } from 'vitest'
import {
  detectRealEstateTreatment,
  getIntentPromptBlocks,
  getIntentScoringRubric,
  isRealEstateGenreOrText,
  resolveContentIntent,
  resolveContentIntentFromMetadata,
  resolveProductionFormat,
} from '@/lib/content/contentIntent'
import { BLUEPRINT_AR_CATEGORY_WEIGHTS } from '@/lib/types/audienceResonance'
import { AUDIENCE_PRESETS } from '@/lib/constants/audience-presets'
import {
  buildClarifyIntakeVisionPrompt,
  buildIntakeBlueprintSynthesisPrompt,
  getRealEstateOutlineTemplate,
  INTAKE_COVERAGE_TOPICS,
  REAL_ESTATE_OUTLINE_TEMPLATE_EN,
} from '@/lib/intake/intakePlaybooks'
import {
  classifyRealEstateLocationCategory,
  extractContinuitySlotsFromProject,
  isRealEstateProject,
} from '@/lib/continuity/continuityPortalService'
import {
  applyShowVsTellAutoCap,
  resolveNarrationPolicy,
} from '@/lib/script/narrationPolicy'
import {
  buildAnalysisContext,
  detectRealEstateScript,
} from '@/lib/script/audienceResonance/runner'
import {
  DIMENSION_WEIGHTS,
  REAL_ESTATE_DEFAULT_CATEGORIES,
} from '@/lib/script/audienceResonance/scoring'
import { autoBuildPreVisScenesFromApprovedContinuity } from '@/lib/export/expressCinemaPipeline'
import { compileSceneFlowProjectToPropertyTour } from '@/lib/propertyTours/compileProjectToTour'
import {
  buildPublicDemoPropertyTourDTO,
  estimatePropertyTourCredits,
} from '@/lib/propertyTours/hostingPolicy'
import { PROPERTY_TOUR_DELIVERY_MODES } from '@/lib/propertyTours/types'
import { TIER_CATALOG, getLandingPlans } from '@/lib/billing/tierCatalog'
import { SHOWCASE_CONVERSION_COPY } from '@/config/showcase/showcaseConversionCopy'
import { HERO_COPY } from '@/config/landing/valuePropCopy'

function readWorkspaceFile(relPath: string): string {
  return readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

describe('1. Hero, Top Nav, Two-Track Credit Tiers & $29/$149/$599 VSP Margin Block', () => {
  it('states automated long-form AI video production with usage credits for creators & white-label studios upfront and wires nav sections', () => {
    expect(HERO_COPY.headline).toMatch(/Automated Long-Form AI Video Production/i)
    expect(HERO_COPY.subheadline).toMatch(/usage credits/i)
    expect(HERO_COPY.subheadline).toMatch(/white-label video studios/i)

    const heroSrc = readWorkspaceFile('src/components/landing/ImaginePossibilitiesHero.tsx')
    expect(heroSrc).toContain('automated long-form AI video production engine')
    expect(heroSrc).toContain('credit-pricing')
    expect(heroSrc).toContain('white-label-studios')

    const headerSrc = readWorkspaceFile('src/app/components/Header.tsx')
    expect(headerSrc).toContain('white-label-studios')
    expect(headerSrc).toContain('immersive-tour')
    expect(headerSrc).toContain('Immersive Tour™')
    expect(headerSrc).toContain('credit-pricing')
    expect(headerSrc).toContain('White-Label Studios')
    expect(headerSrc).toContain('Credit Pricing')

    const footerSrc = readWorkspaceFile('src/app/components/Footer.tsx')
    expect(footerSrc).toContain('SceneFlow Immersive Tour™')
    expect(footerSrc).toContain('#immersive-tour')

    const immersiveSpotlightSrc = readWorkspaceFile(
      'src/components/landing/ImmersiveTourSpotlightSection.tsx'
    )
    expect(immersiveSpotlightSrc).toContain('Optional Real Estate Add-On · SceneFlow Immersive Tour™')
    expect(immersiveSpotlightSrc).toContain('data-testid="landing-immersive-tour-stack"')
  })

  it('publishes the exact unbundled two-track credit table ($9 / $29 PAYG / $29 Express / $49 / $149 / $499) and VSP margin comparison block', () => {
    expect(TIER_CATALOG.explorer.priceUsd).toBe(9)
    expect(TIER_CATALOG.hobbyist.priceUsd).toBe(29)
    expect(TIER_CATALOG.hobbyist.isOneTime).toBe(true)
    expect(TIER_CATALOG.hobbyist.displayName).toContain('PAYG')
    expect(TIER_CATALOG.express.priceUsd).toBe(29)
    expect(TIER_CATALOG.express.displayName).toBe('Creator Express')
    expect(TIER_CATALOG.starter.priceUsd).toBe(49)
    expect(TIER_CATALOG.starter.displayName).toBe('Creator Studio')
    expect(TIER_CATALOG.pro.priceUsd).toBe(149)
    expect(TIER_CATALOG.studio.priceUsd).toBe(499)

    const { subscriptions } = getLandingPlans()
    const payg = subscriptions.find((s) => s.id === 'hobbyist')
    expect(payg?.isOneTime).toBe(true)
    expect(payg?.annualPrice).toBeUndefined()
    expect(payg?.track).toBe('creator')
    expect(subscriptions.find((s) => s.id === 'express')?.track).toBe('creator')
    expect(subscriptions.find((s) => s.id === 'pro')?.track).toBe('vsp')
    expect(subscriptions.find((s) => s.id === 'studio')?.track).toBe('vsp')

    const pricingSrc = readWorkspaceFile('src/components/landing/PricingCredits.tsx')
    expect(pricingSrc).toContain('data-testid="two-track-credit-table"')
    expect(pricingSrc).toContain('$9 Explorer')
    expect(pricingSrc).toContain('750 cr (2.0× retail')
    expect(pricingSrc).toContain('$250 Bulk Pack ($0.0100/cr)')
    expect(pricingSrc).toContain('$29 Creator Starter PAYG')
    expect(pricingSrc).toContain('$29/mo Creator Express')
    expect(pricingSrc).toContain('$49/mo Creator Studio')
    expect(pricingSrc).toContain('$149/mo Operator Pro')
    expect(pricingSrc).toContain('$499/mo Agency Scale')
    expect(pricingSrc).toContain('Preview a Sample White-Label Client Storefront')
    expect(pricingSrc).toContain('scroll-mt-24 md:scroll-mt-28')
    expect(pricingSrc).not.toContain('-top-20')

    const vspSrc = readWorkspaceFile('src/components/landing/VideoServicesSpotlightSection.tsx')
    expect(vspSrc).toContain('id="white-label-studios"')
    expect(vspSrc).toContain('data-testid="vsp-margin-comparison"')
    expect(vspSrc).toContain('data-testid="vsp-tier-credit-fee-math"')
    expect(vspSrc).toContain('Automated Blueprint + Photo-Likeness Pass')
    expect(vspSrc).toContain('Express 4K Milestone Tribute (10–15 min)')
    expect(vspSrc).toContain('Hybrid Full-Motion 4K Documentary (30–50 min)')
    expect(vspSrc).toContain('Preview a Sample White-Label Client Storefront')
    expect(vspSrc).toContain('scroll-mt-24 md:scroll-mt-28')
    expect(vspSrc).not.toContain('-top-20')
    expect(SHOWCASE_CONVERSION_COPY.en.operatorBar.badge).toContain(
      'Sample White-Label Client Storefront ($149 Express Demo)'
    )

    // Mobile sticky header sub-nav & bottom FloatingCTA spacing guards
    const headerSrc = readWorkspaceFile('src/app/components/Header.tsx')
    expect(headerSrc).toContain('hidden md:flex items-center gap-1.5 overflow-x-auto')
    const floatingCtaSrc = readWorkspaceFile('src/components/landing/FloatingCTA.tsx')
    expect(floatingCtaSrc).toContain('px-4 sm:px-5')
    expect(floatingCtaSrc).toContain('h-9 w-9 shrink-0')
  })
})

describe('2. Audience Resonance (AR) Real Estate Tour Recognition', () => {
  it('resolves Real Estate content intent, format, rubric, presets & weights without falling back to fiction', () => {
    expect(isRealEstateGenreOrText('Luxury Real Estate & Lifestyle Tour')).toBe(true)
    expect(resolveContentIntent('Luxury Real Estate & Lifestyle Tour')).toBe('real_estate')
    expect(resolveProductionFormat('Luxury Real Estate & Lifestyle Tour')).toBe('real_estate_tour')
    expect(resolveContentIntentFromMetadata({ format: 'real_estate_tour' })).toBe('real_estate')

    expect(
      detectRealEstateTreatment({
        title: 'Oceanfront Villa',
        beats: [{ title: "[ROOM: Chef's Kitchen] — Quartzite Island" }],
      })
    ).toBe(true)

    const rubric = getIntentScoringRubric('real_estate')
    expect(rubric.guardrail).toContain('REAL ESTATE PROPERTY WALKTHROUGH TOUR')
    expect(rubric.guardrail).toContain('NOT a fictional screenplay')
    expect(rubric.categories.reduce((acc, c) => acc + c.weight, 0)).toBe(100)
    for (const cat of rubric.categories) {
      expect(BLUEPRINT_AR_CATEGORY_WEIGHTS[cat.name]).toBe(cat.weight)
    }

    const blocks = getIntentPromptBlocks('real_estate', 'real_estate_tour')
    expect(blocks.optimizationBlock).toContain('Virtual Redesign')
    expect(blocks.optimizationBlock).toContain('NEVER invent square footage')

    expect(AUDIENCE_PRESETS.some((p) => p.id === 'real-estate-luxury-buyers')).toBe(true)
    expect(AUDIENCE_PRESETS.some((p) => p.id === 'real-estate-relocating-families')).toBe(true)
    expect(AUDIENCE_PRESETS.some((p) => p.id === 'real-estate-investors')).toBe(true)
  })

  it('recognizes Real Estate Tours in Script AR and never auto-caps walkthrough narration', () => {
    const scriptInput = {
      script: {
        title: '742 Oceanfront Terrace Real Estate Tour',
        logline: 'Guided luxury architectural property walkthrough',
        characters: [{ name: 'Elena Vance', role: 'Listing Advisor' }],
        scenes: [
          {
            heading: '[ROOM: Oceanfront Great Room] — Daylight',
            action: 'Wide architectural view of 14-foot glass sliders.',
            narration:
              'Welcome into the oceanfront great room where floor-to-ceiling pocket doors frame the Pacific horizon and bleached oak floors flow seamlessly into the dining pavilion.',
            dialogue: [],
          },
        ],
      },
    }

    expect(detectRealEstateScript(scriptInput)).toBe(true)
    const ctx = buildAnalysisContext(scriptInput)
    expect(ctx.isRealEstateTour).toBe(true)
    expect(ctx.contentIntent).toBe('real_estate')
    expect(ctx.narrationPolicy.mode).toBe('narrative-driven')
    expect(ctx.narrationPolicy.allowPerSceneNarration).toBe(true)

    const cap = applyShowVsTellAutoCap(85, ctx.narrationPolicy)
    expect(cap.autoScoreCap).toBe(100)

    const rePolicy = resolveNarrationPolicy({
      format: 'real_estate_tour',
      contentIntent: 'real_estate',
    })
    expect(rePolicy.mode).toBe('narrative-driven')

    expect(REAL_ESTATE_DEFAULT_CATEGORIES.reduce((s, c) => s + c.weight, 0)).toBe(100)
    for (const c of REAL_ESTATE_DEFAULT_CATEGORIES) {
      expect(DIMENSION_WEIGHTS[c.name]).toBe(c.weight)
    }
  })
})

describe('3. Real Estate Intake Outline, Blueprint Optimization, Continuity N/E/S/W & Auto 4K Pre-Vis', () => {
  it('provides a room-by-room & key-feature outline template and optimizes selling descriptions + filters in Blueprint synthesis', () => {
    const template = getRealEstateOutlineTemplate('en')
    expect(template).toBe(REAL_ESTATE_OUTLINE_TEMPLATE_EN)
    expect(template).toContain('ROOM-BY-ROOM WALKTHROUGH OUTLINE')
    expect(template).toContain('KEY HOME FEATURES')
    expect(template).toContain('NEIGHBORHOOD FEATURES')
    expect(INTAKE_COVERAGE_TOPICS.property_showcase.length).toBeGreaterThanOrEqual(8)

    const clarifyPrompt = buildClarifyIntakeVisionPrompt({
      vertical: 'real_estate_tour',
      locale: 'en',
      brandName: 'Coastal Studio',
      visionTurns: [
        {
          role: 'customer',
          content: 'Foyer, Great Room with ocean view, Chef Kitchen with quartz island, Primary Suite.',
          createdAt: new Date().toISOString(),
        },
      ],
      revisionNumber: 1,
      maxRevisions: 3,
    })
    expect(clarifyPrompt).toContain('REAL ESTATE WALKTHROUGH OUTLINE CLARIFICATION')
    expect(clarifyPrompt).toContain('property_showcase')

    const synthPrompt = buildIntakeBlueprintSynthesisPrompt({
      vertical: 'real_estate_tour',
      locale: 'en',
      customerName: 'Elena Vance',
      turns: [
        {
          role: 'customer',
          content: 'Listing for 742 Oceanfront Terrace with Great Room, Kitchen, Pool, and Beach Trail.',
          createdAt: new Date().toISOString(),
        },
      ],
    })
    expect(synthPrompt).toContain('REAL ESTATE WALKTHROUGH BLUEPRINT & CONTINUITY OPTIMIZATION')
    expect(synthPrompt).toContain('recommendedFilter')
    expect(synthPrompt).toContain('requiresCardinalAngles')
    expect(synthPrompt).toContain('AI Photo-Matched Voice')
  })

  it('categorizes Real Estate Continuity slots (Agents, Exterior, N/E/S/W Rooms, Neighborhood, Home Features)', () => {
    const fakeProject = {
      genre: 'Luxury Real Estate & Lifestyle Tour',
      title: '742 Oceanfront Terrace',
      metadata: {
        contentIntent: 'real_estate',
        clientOrder: {
          vertical: 'real_estate_tour',
          isRealEstateTour: true,
        },
        visionPhase: {
          characters: [
            { id: 'char-1', name: 'Elena Vance', role: 'Listing Advisor', description: 'Lead agent' },
          ],
          references: {
            sceneReferences: [
              { id: 'loc-1', name: 'Front Exterior & Arrival Court', description: 'Curb appeal' },
              { id: 'loc-2', name: "Chef's Kitchen", description: 'Waterfall quartz island' },
              { id: 'loc-3', name: 'Walkable Beachfront & Cafes', description: 'Neighborhood lifestyle' },
            ],
            objectReferences: [
              { id: 'prop-1', name: 'Wolf 48-Inch Dual-Fuel Range', description: 'Signature kitchen upgrade' },
            ],
          },
        },
      },
    }

    expect(isRealEstateProject(fakeProject)).toBe(true)
    expect(classifyRealEstateLocationCategory('Front Exterior & Curb Appeal', '')).toBe('exterior')
    expect(classifyRealEstateLocationCategory("Chef's Kitchen", 'Quartz island')).toBe('room')
    expect(classifyRealEstateLocationCategory('Walkable Village & Beach', 'Neighborhood cafes')).toBe(
      'neighborhood'
    )

    const slots = extractContinuitySlotsFromProject(fakeProject)
    const agentSlot = slots.find((s) => s.slotId === 'char-1')
    const extSlot = slots.find((s) => s.slotId === 'loc-1')
    const roomSlot = slots.find((s) => s.slotId === 'loc-2')
    const hoodSlot = slots.find((s) => s.slotId === 'loc-3')
    const propSlot = slots.find((s) => s.slotId === 'prop-1')

    expect(agentSlot?.propertyCategory).toBe('agent_homeowner')
    expect(extSlot?.propertyCategory).toBe('exterior')
    expect(extSlot?.compassDirections).toBeUndefined()
    expect(roomSlot?.propertyCategory).toBe('room')
    expect(roomSlot?.compassDirections).toEqual(['N', 'E', 'S', 'W'])
    expect(hoodSlot?.propertyCategory).toBe('neighborhood')
    expect(propSlot?.propertyCategory).toBe('home_feature')
  })

  it('auto-builds 4K Pre-Vis storyboard scenes from approved Continuity photos and Blueprint beats', async () => {
    const updateMock = vi.fn().mockResolvedValue(undefined)
    const fakeProject: any = {
      id: 'proj-re-1',
      title: '742 Oceanfront Terrace',
      metadata: {
        contentIntent: 'real_estate',
        filmTreatmentVariant: {
          title: '742 Oceanfront Terrace',
          beats: [
            {
              title: '[ROOM: Great Room] — Oceanfront Living',
              settingHint: 'Great Room',
              synopsis: 'Sunlit 14-foot sliders opening onto the terrace.',
              recommendedFilter: 'redesign',
              minutes: 0.4,
            },
            {
              title: "[ROOM: Chef's Kitchen] — Culinary Island",
              settingHint: "Chef's Kitchen",
              synopsis: 'Bookmatched quartzite island and custom oak millwork.',
              recommendedFilter: 'as_is',
              minutes: 0.35,
            },
          ],
        },
        visionPhase: {
          characters: [{ id: 'char-1', name: 'Elena Vance', role: 'Listing Advisor' }],
          references: {
            sceneReferences: [
              { id: 'loc-1', name: 'Great Room', description: 'Living room' },
              { id: 'loc-2', name: "Chef's Kitchen", description: 'Kitchen' },
            ],
          },
        },
      },
      update: updateMock,
    }

    const built = await autoBuildPreVisScenesFromApprovedContinuity(fakeProject, [
      {
        slot_id: 'loc-1',
        slot_type: 'location',
        slot_name: 'Great Room (N Wall)',
        blob_url: 'https://blob.example/great-room-n.jpg',
        metadata: { compassDirection: 'N' },
      },
      {
        slot_id: 'loc-2',
        slot_type: 'location',
        slot_name: "Chef's Kitchen (E Wall)",
        blob_url: 'https://blob.example/kitchen-e.jpg',
        metadata: { compassDirection: 'E' },
      },
    ])

    expect(built.scenesBuilt).toBe(2)
    expect(built.promotedPhotosCount).toBe(2)
    expect(built.scenes[0].imageUrl).toBe('https://blob.example/great-room-n.jpg')
    expect(built.scenes[0].preVisResolution).toBe('4K')
    expect(built.scenes[1].imageUrl).toBe('https://blob.example/kitchen-e.jpg')
    expect(updateMock).toHaveBeenCalledTimes(1)
  })
})

describe('4. SceneFlow Immersive Tour Delivery Modes (Stills+Audio Only vs Full Motion Video)', () => {
  it('supports Stills + Audio Only (lower cost, faster delivery, 0 video clips) vs Full Motion Video', () => {
    expect(PROPERTY_TOUR_DELIVERY_MODES.map((m) => m.id)).toEqual([
      'stills_audio',
      'full_motion_video',
    ])

    const stillsEst = estimatePropertyTourCredits(5, 'stills_audio')
    const motionEst = estimatePropertyTourCredits(5, 'full_motion_video')
    expect(stillsEst.estimatedCredits).toBeLessThan(motionEst.estimatedCredits)

    const stillsDemo = buildPublicDemoPropertyTourDTO('demo', 'stills_audio')
    const motionDemo = buildPublicDemoPropertyTourDTO('demo', 'full_motion_video')
    expect(stillsDemo.deliveryMode).toBe('stills_audio')
    expect(stillsDemo.hostingTier).toBe('standard')
    expect(motionDemo.deliveryMode).toBe('full_motion_video')
    expect(motionDemo.hostingTier).toBe('cinema')

    // Stills+Audio mode strips motion MP4 clips while retaining all 4K stills & narration audio
    const hasAnyMotionInStills = stillsDemo.rooms.some((r) =>
      Object.values(r.perspectives).some(
        (p) => Boolean(p.transitionToNextVideoUrl) || p.variants.some((v) => Boolean(v.motionVideoUrl))
      )
    )
    expect(hasAnyMotionInStills).toBe(false)
    expect(stillsDemo.rooms[0].narrationByLanguage?.en?.audioUrl).toBeTruthy()

    const compiledStills = compileSceneFlowProjectToPropertyTour({
      projectId: 'proj-re-stills',
      title: 'Coastal Villa',
      deliveryMode: 'stills_audio',
      script: {
        scenes: [
          {
            id: 's1',
            heading: '[ROOM: Great Room] [WALL: N]',
            visualDescription: 'Sunlit oceanfront living space',
            narration: 'Step inside the panoramic great room.',
            imageUrl: 'https://blob.example/great-room-n.jpg',
            videoUrl: 'https://blob.example/great-room-motion.mp4',
          },
        ],
      },
    })
    expect(compiledStills.tour.deliveryMode).toBe('stills_audio')
    expect(compiledStills.stats.deliveryMode).toBe('stills_audio')
    expect(compiledStills.stats.totalVideoClips).toBe(0)
    expect(compiledStills.stats.totalVisualPlates).toBe(1)

    const compiledMotion = compileSceneFlowProjectToPropertyTour({
      projectId: 'proj-re-motion',
      title: 'Coastal Villa',
      deliveryMode: 'full_motion_video',
      script: {
        scenes: [
          {
            id: 's1',
            heading: '[ROOM: Great Room] [WALL: N]',
            visualDescription: 'Sunlit oceanfront living space',
            narration: 'Step inside the panoramic great room.',
            imageUrl: 'https://blob.example/great-room-n.jpg',
            videoUrl: 'https://blob.example/great-room-motion.mp4',
          },
        ],
      },
    })
    expect(compiledMotion.tour.deliveryMode).toBe('full_motion_video')
    expect(compiledMotion.stats.totalVideoClips).toBe(1)
  })
})

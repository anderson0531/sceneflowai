import { readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import {
  CONTINUITY_TERMINOLOGY,
  STUDIO_AGENTS,
  STUDIO_DIRECTORS,
  STUDIO_DISPLAY_NAMES,
  STUDIO_HANDOFF_LABELS,
  STUDIO_QA,
} from '@/constants/studioTerminology'

const ROOT = path.resolve(__dirname, '../..')

function readSource(relativePath: string): string {
  return readFileSync(path.join(ROOT, relativePath), 'utf8')
}

describe('Cross-Room Studio UI/UX & Terminology Standardization', () => {
  it('defines canonical terminology constants for rooms, continuity split, directors, agents, and QA', () => {
    expect(STUDIO_DISPLAY_NAMES.series).toBe('Series Room')
    expect(STUDIO_DISPLAY_NAMES.blueprint).toBe('Blueprint Room')
    expect(STUDIO_DISPLAY_NAMES.production).toBe('Production Stage')

    expect(CONTINUITY_TERMINOLOGY.storyConsistency).toBe('Story Consistency')
    expect(CONTINUITY_TERMINOLOGY.visualContinuity).toBe('Visual Continuity')
    expect(CONTINUITY_TERMINOLOGY.propsLabel).toBe('Props')

    expect(STUDIO_DIRECTORS.series).toBe('Series Director')
    expect(STUDIO_DIRECTORS.blueprint).toBe('Blueprint Director')
    expect(STUDIO_DIRECTORS.scene).toBe('Scene Director')
    expect(STUDIO_DIRECTORS.shot).toBe('Shot Director')
    expect(STUDIO_DIRECTORS.voice).toBe('Voice Director')
    expect(STUDIO_DIRECTORS.score).toBe('Score Director')
    expect(STUDIO_DIRECTORS.reference).toBe('Reference Director')

    expect(STUDIO_AGENTS.production).toBe('Production Agent')
    expect(STUDIO_AGENTS.languages).toBe('Multi-Language Agent')
    expect(STUDIO_AGENTS.sceneDirectorAgent).toBe('Scene Director Agent')
    expect(STUDIO_AGENTS.clips).toBe('Clips Agent')

    expect(STUDIO_QA.audienceResonance).toBe('Audience Resonance')
    expect(STUDIO_QA.flowDirector).toBe('FlowDirector')
    expect(STUDIO_QA.readyThreshold).toBe(80)
    expect(STUDIO_HANDOFF_LABELS.goToProductionStage).toBe('Go to Production Stage')
  })

  it('clearly separates Story Consistency and Visual Continuity in Series Room', () => {
    const seriesCatalog = JSON.parse(readSource('messages/app/en/series.json')) as {
      detail: { referenceLibrary: string }
      continuity: { title: string; reviewUpdates: string }
    }
    expect(seriesCatalog.continuity.title).toBe('Story Consistency')
    expect(seriesCatalog.detail.referenceLibrary).toBe('Visual Continuity')
    expect(seriesCatalog.continuity.reviewUpdates).toBe('Episode Sync')

    const healthStrip = readSource('src/components/series/SeriesHeroHealthStrip.tsx')
    expect(healthStrip).toContain("label: 'Story Consistency'")
    expect(healthStrip).toContain("label: 'Visual Continuity'")

    const continuityPanel = readSource('src/components/series/SeriesContinuityPanel.tsx')
    expect(continuityPanel).toContain('Story Consistency')
    expect(continuityPanel).toContain('Visual Continuity')

    const refLibraryPanel = readSource('src/components/series/SeriesReferenceLibraryPanel.tsx')
    expect(refLibraryPanel).toContain('Visual Continuity')
    expect(refLibraryPanel).toContain('>Props<')
    expect(refLibraryPanel).not.toContain('>Objects<')

    const seriesCard = readSource('src/components/series/SeriesCard.tsx')
    expect(seriesCard).toContain('Open Series Room')
    expect(seriesCard).not.toContain('Open Studio')

    const resonancePanel = readSource('src/components/series/SeriesResonancePanel.tsx')
    expect(resonancePanel).toContain('provider="google"')
    expect(resonancePanel).not.toContain('provider="elevenlabs"')
    expect(resonancePanel).toContain('Analyze Resonance')
  })

  it('standardizes Blueprint Room director naming, TTS dialog isolation, and tab accents', () => {
    const blueprintCatalog = JSON.parse(readSource('messages/app/en/blueprint.json')) as {
      empty: { noBeats: string }
      reimagine: { reimagineTitle: string }
      tour: { welcome: { tip: string } }
    }
    expect(blueprintCatalog.empty.noBeats).not.toContain('pencil')
    expect(blueprintCatalog.reimagine.reimagineTitle).toBe('Regenerate Blueprint')
    expect(blueprintCatalog.tour.welcome.tip).not.toContain('co-pilot')

    const arPanel = readSource('src/components/blueprint/AudienceResonancePanelV3.tsx')
    expect(arPanel).toContain('Blueprint Director')

    const sidePanel = readSource('src/components/blueprint/SidePanelTabs.tsx')
    expect(sidePanel).toContain("assistant: 'Blueprint Director'")

    const treatmentCard = readSource('src/components/blueprint/TreatmentCard.tsx')
    expect(treatmentCard).toContain('accent="blueprint"')
    expect(treatmentCard).toContain('onOpenRegenerate')

    const ttsControls = readSource('src/components/blueprint/BlueprintTtsControls.tsx')
    expect(ttsControls).toContain('useState(false)')
    expect(ttsControls).not.toContain('tts.audioMenuOpen')
  })

  it('standardizes Production Stage agent/director labels, threshold, and header deduplication', () => {
    const productionCatalog = JSON.parse(readSource('messages/app/en/production.json')) as {
      studio: { topImpactTooltip: string }
      videoAgent: { modeTooltip: string; qualityTooltip: string }
      direction: {
        stillDirector: { title: string }
        beatDirector: { title: string; open: string }
        musicDirector: { title: string; open: string }
        referenceDirector: { title: string }
      }
    }
    expect(productionCatalog.studio.topImpactTooltip).toContain('80')
    expect(productionCatalog.videoAgent.modeTooltip).toContain('Clips Agent')
    expect(productionCatalog.videoAgent.qualityTooltip).toContain('Clips Agent')
    expect(productionCatalog.direction.stillDirector.title).toContain('Shot Director')
    expect(productionCatalog.direction.beatDirector.title).toContain('Voice Director')
    expect(productionCatalog.direction.beatDirector.open).toBe('Voice Director')
    expect(productionCatalog.direction.musicDirector.title).toContain('Score Director')
    expect(productionCatalog.direction.musicDirector.open).toBe('Score Director')
    expect(productionCatalog.direction.referenceDirector.title).toContain('Reference Director')

    const visionPage = readSource('src/app/dashboard/workflow/vision/[projectId]/page.tsx')
    expect(visionPage).toContain('Multi-Language Agent')

    const videoDock = readSource('src/components/vision/VideoAgentRunDock.tsx')
    expect(videoDock).toContain('title="Clips Agent"')

    const topImpact = readSource('src/components/vision/WritersRoomTopImpactPanel.tsx')
    expect(topImpact).toContain('maxScoreExclusive: 80')

    const scriptPanel = readSource('src/components/vision/ScriptPanel.tsx')
    expect(scriptPanel).not.toContain('Autonomous Production Agent:')

    const recsDialog = readSource('src/components/vision/SceneRecommendationsDialog.tsx')
    expect(recsDialog).toContain('Scene Director Agent →')
    expect(recsDialog).toContain('Run Continuity Audit')
  })

  it('registers semantic dark tokens, Button variants, and room-aware Tabs accents', () => {
    const tailwind = readSource('tailwind.config.js')
    expect(tailwind).toContain('sf-surface-dark')
    expect(tailwind).toContain('sf-success')
    expect(tailwind).toContain("require('tailwindcss-animate')")
    expect(tailwind).toContain('destructive:')

    const button = readSource('src/components/ui/Button.tsx')
    expect(button).toContain('director:')
    expect(button).toContain('agent:')
    expect(button).toContain('ready:')
    expect(button).toContain('sm: "h-8')

    const tabs = readSource('src/components/ui/tabs.tsx')
    expect(tabs).toContain('TabsAccent')
    expect(tabs).toContain('series:')
    expect(tabs).toContain('blueprint:')
    expect(tabs).toContain('production:')
  })
})

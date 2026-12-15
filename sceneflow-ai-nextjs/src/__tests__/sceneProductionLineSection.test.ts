import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import enMessages from '../../messages/en.json'
import {
  SCENE_PIPELINE_STAGES,
  SCENE_PRODUCTION_STATIONS,
} from '@/config/landing/sceneProductionLine'
import { SCENE_MACRO_STAGES } from '@/lib/vision/sceneWorkflowStages'
import {
  SceneProductionLineSection,
  SCENE_PRODUCTION_LINE_SECTION_ID,
} from '@/components/landing/SceneProductionLineSection'
import { SceneProductionLineVisual } from '@/components/landing/SceneProductionLineVisuals'

describe('SceneProductionLineSection (5-Stage Scene Production Pipeline)', () => {
  it('aligns the 5 macro stages 1:1 with in-app SCENE_MACRO_STAGES and maps all 10 interactive tools in exact order', () => {
    expect(SCENE_PIPELINE_STAGES).toHaveLength(5)
    expect(SCENE_PIPELINE_STAGES.map((s) => `${s.stepNumber}. ${s.label}`)).toEqual([
      '1. Prep',
      '2. Sound',
      '3. Visuals',
      '4. Review',
      '5. Deliver',
    ])
    expect(SCENE_PIPELINE_STAGES.map((s) => s.id)).toEqual(SCENE_MACRO_STAGES.map((s) => s.id))

    expect(SCENE_PRODUCTION_STATIONS).toHaveLength(10)
    expect(SCENE_PRODUCTION_STATIONS.map((s) => `${s.stageId}:${s.label}`)).toEqual([
      'prep:Direction',
      'prep:Continuity',
      'sound:Dialogue & SFX',
      'sound:Narration',
      'sound:Music',
      'visuals:Stills',
      'visuals:Clips',
      'review:FlowDirector',
      'deliver:Mixer',
      'deliver:Streams',
    ])

    for (const station of SCENE_PRODUCTION_STATIONS) {
      expect(station.baselineSummary.length).toBeGreaterThan(20)
      expect(station.directorCommand.length).toBeGreaterThan(20)
      expect(station.directedOutcome.length).toBeGreaterThan(20)
      expect(station.deliverable.length).toBeGreaterThan(10)
    }
  })

  it('mounts in LandingPageClient inside Act 02 (How It Works) after StudioGuidedTourSection and before KeyFeaturesSection', () => {
    const landingSrc = readFileSync(
      join(process.cwd(), 'src/app/LandingPageClient.tsx'),
      'utf8'
    )
    const tourIdx = landingSrc.indexOf('<StudioGuidedTourSection />')
    const lineIdx = landingSrc.indexOf('<SceneProductionLineSection')
    const featuresIdx = landingSrc.indexOf('<KeyFeaturesSection />')

    expect(tourIdx).toBeGreaterThan(-1)
    expect(lineIdx).toBeGreaterThan(tourIdx)
    expect(featuresIdx).toBeGreaterThan(lineIdx)
  })

  it('renders the 5-stage pipeline rail and all 10 bespoke tool visuals cleanly in both baseline and directed modes', () => {
    const sectionHtml = renderToStaticMarkup(
      React.createElement(
        NextIntlClientProvider,
        { locale: 'en', messages: enMessages },
        React.createElement(SceneProductionLineSection)
      )
    )
    expect(sectionHtml).toContain(`id="${SCENE_PRODUCTION_LINE_SECTION_ID}"`)
    expect(sectionHtml).toContain('5-Stage Scene Pipeline')
    expect(sectionHtml).not.toContain('10-Station')
    expect(sectionHtml).toContain('Start With an Expert Baseline.')
    expect(sectionHtml).toContain('Direct Every Detail in Plain Language.')
    expect(sectionHtml).toContain('1. Expert Baseline')
    expect(sectionHtml).toContain('2. Speak or Type to Direct')

    for (const stage of SCENE_PIPELINE_STAGES) {
      expect(sectionHtml).toContain(`${stage.stepNumber}. ${stage.label}`)
    }

    const decodedHtml = sectionHtml.replace(/&amp;/g, '&')
    for (const station of SCENE_PRODUCTION_STATIONS) {
      expect(decodedHtml).toContain(station.label)
      const baselineSvg = renderToStaticMarkup(
        React.createElement(SceneProductionLineVisual, {
          stationId: station.id,
          mode: 'baseline',
        })
      )
      const directedSvg = renderToStaticMarkup(
        React.createElement(SceneProductionLineVisual, {
          stationId: station.id,
          mode: 'directed',
        })
      )
      expect(baselineSvg.length).toBeGreaterThan(100)
      expect(directedSvg.length).toBeGreaterThan(100)
      expect(directedSvg).not.toEqual(baselineSvg)
    }
  })
})

import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import enMessages from '../../messages/en.json'
import {
  SCENE_PRODUCTION_STATIONS,
} from '@/config/landing/sceneProductionLine'
import {
  SceneProductionLineSection,
  SCENE_PRODUCTION_LINE_SECTION_ID,
} from '@/components/landing/SceneProductionLineSection'
import { SceneProductionLineVisual } from '@/components/landing/SceneProductionLineVisuals'

describe('SceneProductionLineSection (10-Station Scene Production Line)', () => {
  it('defines all 10 stations in exact production order with baseline + natural-language direction copy', () => {
    expect(SCENE_PRODUCTION_STATIONS).toHaveLength(10)
    expect(SCENE_PRODUCTION_STATIONS.map((s) => `${s.step}:${s.label}`)).toEqual([
      '01:Direction',
      '02:Audio',
      '03:Narration',
      '04:Music',
      '05:Continuity',
      '06:Stills',
      '07:Clips',
      '08:FlowDirector',
      '09:Mixer',
      '10:Streams',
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
    const lineIdx = landingSrc.indexOf('<SceneProductionLineSection />')
    const featuresIdx = landingSrc.indexOf('<KeyFeaturesSection />')

    expect(tourIdx).toBeGreaterThan(-1)
    expect(lineIdx).toBeGreaterThan(tourIdx)
    expect(featuresIdx).toBeGreaterThan(lineIdx)
  })

  it('renders the section and all 10 bespoke station visuals cleanly in both baseline and directed modes', () => {
    const sectionHtml = renderToStaticMarkup(
      React.createElement(
        NextIntlClientProvider,
        { locale: 'en', messages: enMessages },
        React.createElement(SceneProductionLineSection)
      )
    )
    expect(sectionHtml).toContain(`id="${SCENE_PRODUCTION_LINE_SECTION_ID}"`)
    expect(sectionHtml).toContain('Start With an Expert Baseline.')
    expect(sectionHtml).toContain('Direct Every Detail in Plain Language.')
    expect(sectionHtml).toContain('1. Expert Baseline')
    expect(sectionHtml).toContain('2. Speak or Type to Direct')

    for (const station of SCENE_PRODUCTION_STATIONS) {
      expect(sectionHtml).toContain(station.label)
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

/**
 * @vitest-environment jsdom
 */

import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import enMessages from '../../messages/en.json'
import { LANDING_TRANSLATE_LANGUAGES } from '@/config/landingTranslateLanguages'
import { mergeMessages } from '@/i18n/mergeMessages'
import { PricingTierGrid } from '@/components/landing/PricingTierGrid'
import { HowItWorksThreeStepSection } from '@/components/landing/HowItWorksThreeStepSection'
import { SceneProductionLineSection } from '@/components/landing/SceneProductionLineSection'
import { DualTrackGatewayStrip } from '@/components/landing/DualTrackGatewayStrip'
import KeyFeaturesSection from '@/components/landing/KeyFeaturesSection'
import { FEATURE_ICONS } from '@/components/landing/keyFeatureIcons'
import {
  EN_FEATURE_FRESHNESS_OVERRIDES,
  PRODUCTION_STAGE_EXTRA_FEATURES,
} from '@/config/landing/platformFeatureCatalog'
import { getKeyFeatureScreenshot } from '@/config/landing/keyFeatureScreenshots'

const ROOT = process.cwd()
const readSource = (relPath: string) => readFileSync(join(ROOT, relPath), 'utf8')

function loadMergedMessages(locale: string): Record<string, unknown> {
  if (locale === 'en') return enMessages as unknown as Record<string, unknown>
  const loc = JSON.parse(
    readFileSync(join(ROOT, 'messages', `${locale}.json`), 'utf8')
  ) as Record<string, unknown>
  return mergeMessages(enMessages as unknown as Record<string, unknown>, loc)
}

let container: HTMLDivElement | null = null
let reactRoot: Root | null = null

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  reactRoot = createRoot(container)
})

afterEach(() => {
  if (reactRoot) {
    act(() => {
      reactRoot?.unmount()
    })
    reactRoot = null
  }
  if (container) {
    container.remove()
    container = null
  }
  document.body.innerHTML = ''
})

function renderElement(element: React.ReactElement) {
  act(() => {
    reactRoot?.render(element)
  })
}

describe('Landing Page Polish, Responsive UI & 5-Stage Pipeline', () => {
  it('formats the Explorer tier card with balanced 12-col layout, split heading/tagline, framed CTA dock, and 4-col feature grid', () => {
    const onSelectTier = vi.fn()
    renderElement(
      React.createElement(
        NextIntlClientProvider,
        { locale: 'en', messages: enMessages },
        React.createElement(PricingTierGrid, { onSelectTier })
      )
    )

    const explorerCard = container?.querySelector('[data-testid="explorer-tier-card"]')
    expect(explorerCard).toBeTruthy()
    expect(explorerCard?.textContent).toContain('Explorer')
    expect(explorerCard?.textContent).toContain('Start Your First Film')
    expect(explorerCard?.textContent).toContain(
      'Turn your idea into a structured Blueprint, cast your characters, and preview your first voiced scene'
    )

    // Verify heading is cleanly split into <h3>Explorer</h3> + tagline pill instead of one cramped wall
    const h3 = explorerCard?.querySelector('h3')
    expect(h3?.textContent?.trim()).toBe('Explorer')

    // Verify Explorer card does not wrap in the old cramped max-w-2xl container
    const src = readSource('src/components/landing/PricingTierGrid.tsx')
    expect(src).not.toContain('max-w-2xl mx-auto')
    expect(src).toContain('lg:grid-cols-12')
    expect(src).toContain('lg:col-span-7')
    expect(src).toContain('lg:col-span-5')
    expect(src).toContain('grid-cols-1 sm:grid-cols-2 lg:grid-cols-4')
    expect(src).not.toContain('truncate')

    // Verify Explorer card renders cleanly across all 14 locales
    for (const { code } of LANDING_TRANSLATE_LANGUAGES) {
      renderElement(
        React.createElement(
          NextIntlClientProvider,
          { locale: code, messages: loadMergedMessages(code) },
          React.createElement(PricingTierGrid, { onSelectTier })
        )
      )
      const locCard = container?.querySelector('[data-testid="explorer-tier-card"]')
      expect(locCard, `${code} Explorer card`).toBeTruthy()
      expect((locCard?.querySelector('h3')?.textContent ?? '').trim().length).toBeGreaterThan(1)
    }
  })

  it('illustrates the 5-Stage Pipeline (1. Prep -> 2. Sound -> 3. Visuals -> 4. Review -> 5. Deliver) directly in Act 02 and wires stage click handoff', () => {
    const onToggleDeepDive = vi.fn()
    const onSelectPipelineStage = vi.fn()

    renderElement(
      React.createElement(
        NextIntlClientProvider,
        { locale: 'en', messages: enMessages },
        React.createElement(HowItWorksThreeStepSection, {
          showDeepDive: false,
          onToggleDeepDive,
          onSelectPipelineStage,
        })
      )
    )

    const overview = container?.querySelector('[data-testid="five-stage-pipeline-overview"]')
    expect(overview).toBeTruthy()
    const text = overview?.textContent ?? ''
    expect(text).toContain('1. Prep')
    expect(text).toContain('2. Sound')
    expect(text).toContain('3. Visuals')
    expect(text).toContain('4. Review')
    expect(text).toContain('5. Deliver')
    expect(text).toContain('Direction')
    expect(text).toContain('Continuity')
    expect(text).toContain('Dialogue & SFX')
    expect(text).toContain('Narration')
    expect(text).toContain('Music')
    expect(text).toContain('Stills')
    expect(text).toContain('Clips')
    expect(text).toContain('FlowDirector')
    expect(text).toContain('Mixer')
    expect(text).toContain('Streams')
    expect(container?.textContent).not.toContain('10-station')
    expect(container?.textContent).not.toContain('10-Station')

    // Clicking stage 3 (Visuals) triggers onSelectPipelineStage('visuals')
    const visualsBtn = overview?.querySelector('button[data-pipeline-stage="visuals"]')
    expect(visualsBtn).toBeTruthy()
    act(() => {
      visualsBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(onSelectPipelineStage).toHaveBeenCalledWith('visuals')
  })

  it('switches interactively across the 5 stages and contextual sub-tools in SceneProductionLineSection', () => {
    renderElement(
      React.createElement(
        NextIntlClientProvider,
        { locale: 'en', messages: enMessages },
        React.createElement(SceneProductionLineSection)
      )
    )

    const rail = container?.querySelector('[data-testid="five-stage-pipeline-rail"]')
    const stageTabs = rail?.querySelectorAll('[role="tab"]')
    expect(stageTabs?.length).toBe(5)

    // Stage 1 (Prep) should expose Direction & Continuity sub-tools
    expect(container?.querySelector('button[data-station-id="direction"]')).toBeTruthy()
    expect(container?.querySelector('button[data-station-id="continuity"]')).toBeTruthy()

    // Click Stage 2 (Sound) -> shows Dialogue & SFX, Narration, Music sub-tools
    const soundTab = rail?.querySelector('button[data-stage-id="sound"]')
    expect(soundTab).toBeTruthy()
    act(() => {
      soundTab?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(container?.querySelector('button[data-station-id="audio"]')).toBeTruthy()
    expect(container?.querySelector('button[data-station-id="narration"]')).toBeTruthy()
    expect(container?.querySelector('button[data-station-id="music"]')).toBeTruthy()

    // Click Stage 4 (Review) -> activates FlowDirector
    const reviewTab = rail?.querySelector('button[data-stage-id="review"]')
    act(() => {
      reviewTab?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(container?.textContent).toContain('4. Review · FlowDirector')
  })

  it('removes legacy 10-Station copy and MLA jargon across active landing source files', () => {
    const filesToCheck = [
      'src/app/LandingPageClient.tsx',
      'src/app/components/Header.tsx',
      'src/app/product-description/page.tsx',
      'src/components/landing/HowItWorksThreeStepSection.tsx',
      'src/components/landing/SceneProductionLineSection.tsx',
      'src/config/landing/sceneProductionLine.ts',
      'src/config/landing/landingSectionsI18nCopy.ts',
    ]

    for (const relPath of filesToCheck) {
      const src = readSource(relPath)
      expect(src, `${relPath} should not mention 10-Station`).not.toMatch(/10-station|10 stations/i)
    }

    const dualTrackSrc = readSource('src/components/landing/DualTrackGatewayStrip.tsx')
    expect(dualTrackSrc).not.toMatch(/\bMLA\b/)
    const indieSrc = readSource('src/components/landing/IndieCreatorMonetizationSection.tsx')
    expect(indieSrc).not.toMatch(/\bMLA\b/)
  })

  it('isolates landing typography cleanly via .landing-surface and has zero invalid Tailwind v3 utility classes', () => {
    const landingClient = readSource('src/app/LandingPageClient.tsx')
    expect(landingClient).toContain('className="landing-surface ')

    const globalsCss = readSource('src/app/globals.css')
    expect(globalsCss).toContain('.landing-surface *')

    const validOpacities = new Set([
      '0', '5', '10', '15', '20', '25', '30', '35', '40', '45', '50',
      '55', '60', '65', '70', '75', '80', '85', '90', '95', '100',
    ])
    const dirs = ['src/components/landing', 'src/app/components']
    const badClasses: string[] = []
    for (const dir of dirs) {
      for (const file of readdirSync(join(ROOT, dir))) {
        if (!file.endsWith('.tsx')) continue
        const src = readSource(join(dir, file))
        const opMatches =
          src.match(/(?:bg|from|via|to|border|text|ring|shadow|divide)-[a-z0-9-]+\/(\d{1,3})\b/g) ?? []
        for (const m of opMatches) {
          const num = m.split('/').pop() ?? ''
          if (!validOpacities.has(num)) badClasses.push(`${dir}/${file}: ${m}`)
        }
        const spMatches =
          src.match(
            /\b(?:[a-z0-9-]+:)?(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|w|h|top|bottom|left|right)-(4\.5|5\.5|6\.5|7\.5|13|15|17|18|19|21|22|23|25|26|27|29|30|31)\b/g
          ) ?? []
        for (const m of spMatches) badClasses.push(`${dir}/${file}: ${m}`)
      }
    }
    expect(badClasses).toEqual([])
  })

  it('synchronizes DualTrackGatewayStrip mobile tabs with active monetization track', () => {
    const onSelectTrack = vi.fn()
    renderElement(
      React.createElement(
        NextIntlClientProvider,
        { locale: 'en', messages: enMessages },
        React.createElement(DualTrackGatewayStrip, {
          activeTrack: 'social',
          onSelectTrack,
        })
      )
    )

    const mobileTabs = container?.querySelectorAll('[role="tab"]')
    expect(mobileTabs?.length).toBe(2)
    act(() => {
      mobileTabs?.[1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(onSelectTrack).toHaveBeenCalledWith('whitelabel')
  })

  it('wires the updated FlowDirector Audience Bar screenshot and feature copy in Key Features & Studio Atlas', () => {
    const fdAsset = getKeyFeatureScreenshot('scriptSupervisor')
    expect(fdAsset?.imageUrl).toBe('/landing/key-features/screenshots/script-supervisor.webp')
    const diskPath = join(ROOT, 'public/landing/key-features/screenshots/script-supervisor.webp')
    expect(existsSync(diskPath)).toBe(true)
    expect(statSync(diskPath).size).toBeGreaterThan(50_000)

    const fdCopy = EN_FEATURE_FRESHNESS_OVERRIDES.scriptSupervisor
    expect(fdCopy?.title).toContain('Audience Bar')
    expect(fdCopy?.description).toContain('Social, Creator, or Cinema')
    expect(fdCopy?.description).toContain('5-Stage Pipeline')

    const atlasProdSrc = readSource('src/config/walkthrough/screensProduction.ts')
    expect(atlasProdSrc).toContain('Stage 4 · Review (FlowDirector)')
    expect(atlasProdSrc).toContain('Audience Quality Bar')
  })

  it('features all 6 newly shipped Studio capabilities across Key Features, 5-Stage Pipeline & Studio Atlas without internal model labels', () => {
    expect(PRODUCTION_STAGE_EXTRA_FEATURES.map((f) => f.icon)).toEqual([
      'clipDirector',
      'draftFastUpscale',
      'zeroCreditMixerEdits',
      'extended15sShots',
      'trueSpace360Tours',
      'blueprintStudioSync',
    ])
    for (const feature of PRODUCTION_STAGE_EXTRA_FEATURES) {
      expect(FEATURE_ICONS[feature.icon]).toBeDefined()
      const asset = getKeyFeatureScreenshot(feature.icon)
      expect(asset).not.toBeNull()
      const imgUrl = asset?.imageUrl ?? ''
      expect(imgUrl.length).toBeGreaterThan(0)
      const diskPath = join(ROOT, 'public', imgUrl.replace(/^\//, '').split('?')[0])
      expect(existsSync(diskPath), `Missing screenshot on disk for ${feature.icon}: ${diskPath}`).toBe(
        true
      )
      expect(feature.learnMore?.items.length).toBeGreaterThanOrEqual(4)
      expect(JSON.stringify(feature)).not.toMatch(/omni\s*1\.2|gen-?4\s*hydrogen/i)
    }

    expect(EN_FEATURE_FRESHNESS_OVERRIDES.clipsWorkbench?.title).toContain('Clip Director')
    expect(EN_FEATURE_FRESHNESS_OVERRIDES.clipsWorkbench?.description).toContain('15 seconds')
    expect(EN_FEATURE_FRESHNESS_OVERRIDES.clipsWorkbench?.description).toContain('4K')
    expect(EN_FEATURE_FRESHNESS_OVERRIDES.scriptSupervisor?.title).toContain('0-Credit Mixer Fixes')
    expect(EN_FEATURE_FRESHNESS_OVERRIDES.productionAgent?.description).toContain('Agent Dock')
    expect(EN_FEATURE_FRESHNESS_OVERRIDES.treatment?.title).toContain('Cinematic MP3 Scores')

    const atlasProdSrc = readSource('src/config/walkthrough/screensProduction.ts')
    expect(atlasProdSrc).toContain('Clip Director')
    expect(atlasProdSrc).toContain('Draft Fast (360p / 720p)')
    expect(atlasProdSrc).toContain('15s Extended Shots')
    expect(atlasProdSrc).toContain('0-Credit Mixer Auto-Edits')
    expect(atlasProdSrc).toContain('Cinematic MP3 Mood Selector')
    expect(atlasProdSrc).toContain('SynthID')
    expect(atlasProdSrc).not.toMatch(/omni\s*1\.2|gen-?4\s*hydrogen/i)

    const pipelineSrc = readSource('src/config/landing/sceneProductionLine.ts')
    expect(pipelineSrc).toContain('Clip Director')
    expect(pipelineSrc).toContain('Draft Fast → 4K Upscale')
    expect(pipelineSrc).toContain('0-Credit Mixer Fixes')
    expect(pipelineSrc).toContain('Up to 15s · Frame Chain')
    expect(pipelineSrc).not.toMatch(/omni\s*1\.2|gen-?4\s*hydrogen/i)

    // Interactive KeyFeaturesSection: renders all 6 spotlight cards and opens their full details on click
    const prevIO = globalThis.IntersectionObserver
    globalThis.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver
    try {
      renderElement(
        React.createElement(
          NextIntlClientProvider,
          { locale: 'en', messages: enMessages },
          React.createElement(KeyFeaturesSection)
        )
      )
      const spotlightIds = [
        'clipDirector',
        'draftFastUpscale',
        'zeroCreditMixerEdits',
        'extended15sShots',
        'trueSpace360Tours',
        'blueprintStudioSync',
      ]
      for (const id of spotlightIds) {
        expect(
          container?.querySelector(`[data-feature-spotlight="${id}"]`),
          `spotlight ${id}`
        ).toBeTruthy()
      }

      // Click Clip Director spotlight
      act(() => {
        container
          ?.querySelector('[data-feature-spotlight="clipDirector"]')
          ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })
      expect(container?.textContent).toContain('Clip Director — Targeted In-Place Video Revisions')
      expect(container?.textContent).toContain('Linked Take & Source Clip Non-Destructive Revisions')

      // Re-mount cleanly and click Draft Fast & Upscale to 4K spotlight
      renderElement(
        React.createElement(
          NextIntlClientProvider,
          { locale: 'en', messages: enMessages },
          React.createElement(KeyFeaturesSection, { key: 'upscale-check' })
        )
      )
      act(() => {
        container
          ?.querySelector('[data-feature-spotlight="draftFastUpscale"]')
          ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })
      expect(container?.textContent).toContain('Draft Fast & Upscale to 4K')
      expect(container?.textContent).toContain('1-Click Hero Take Upscale to 1080p & 4K')

      // Re-mount cleanly and click 0-Credit FlowDirector Mixer Auto-Edits spotlight
      renderElement(
        React.createElement(
          NextIntlClientProvider,
          { locale: 'en', messages: enMessages },
          React.createElement(KeyFeaturesSection, { key: 'zero-credit-mixer-check' })
        )
      )
      act(() => {
        container
          ?.querySelector('[data-feature-spotlight="zeroCreditMixerEdits"]')
          ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })
      expect(container?.textContent).toContain('0-Credit FlowDirector Mixer Auto-Edits & Undo')
      expect(container?.textContent).toContain('Non-Destructive Snapshots with 1-Click Undo')

      // Re-mount cleanly and click True-Space 360° Property Tours spotlight
      renderElement(
        React.createElement(
          NextIntlClientProvider,
          { locale: 'en', messages: enMessages },
          React.createElement(KeyFeaturesSection, { key: 'truespace-360-check' })
        )
      )
      act(() => {
        container
          ?.querySelector('[data-feature-spotlight="trueSpace360Tours"]')
          ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })
      expect(container?.textContent).toContain(
        'True-Space 360° Interactive Property Tours & Global AI Real Estate'
      )
      expect(container?.textContent).toContain(
        '11-Language Global Player + RTL & MLS Unbranded Mode'
      )
    } finally {
      globalThis.IntersectionObserver = prevIO
    }
  })
})

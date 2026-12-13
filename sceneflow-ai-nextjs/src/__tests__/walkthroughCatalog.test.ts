import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildFlatWalkthroughSequence,
  buildHotspotNarrationScript,
  buildWalkthroughHref,
  getWalkthroughHotspot,
  getWalkthroughScreen,
  getWalkthroughStats,
  getWalkthroughSubScreen,
  isWalkthroughScreenId,
  resolveWalkthroughScreenshot,
  searchWalkthroughCatalog,
  stepWalkthroughCursor,
  WALKTHROUGH_SCREEN_IDS,
  WALKTHROUGH_SCREENS,
} from '@/config/walkthrough/catalog'
import { isPublicRoute } from '@/constants/publicRoutes'
import { generateMetadata } from '@/app/walkthrough/[[...slug]]/page'
import { WalkthroughAtlasLauncherStrip } from '@/components/walkthrough/WalkthroughAtlasLauncherStrip'
import { WalkthroughAtlasClient } from '@/components/walkthrough/WalkthroughAtlasClient'
import { InteractiveScreenCanvas } from '@/components/walkthrough/InteractiveScreenCanvas'
import { HotspotInspectorPanel } from '@/components/walkthrough/HotspotInspectorPanel'
import { GlobalControlSearchModal } from '@/components/walkthrough/GlobalControlSearchModal'
import {
  getWalkthroughChapterAudio,
  WALKTHROUGH_AUDIO_LOCALES,
  WALKTHROUGH_AUDIO_MANIFEST,
} from '@/config/walkthrough/walkthroughAudioManifest'

describe('Walkthrough Studio Atlas catalog integrity', () => {
  it('covers exactly the 7 approved core screens and excludes Studio Academy', () => {
    expect(WALKTHROUGH_SCREEN_IDS).toEqual([
      'dashboard',
      'projects',
      'series-room',
      'producer-team',
      'blueprint-room',
      'production-stage',
      'screening-room',
    ])
    expect(isWalkthroughScreenId('studio-academy')).toBe(false)
    expect(isWalkthroughScreenId('production-stage')).toBe(true)
  })

  it('has 40 sub-screens with valid, unique IDs, 1-based numbering, and in-bounds coordinates', () => {
    const stats = getWalkthroughStats()
    expect(stats.screenCount).toBe(7)
    expect(stats.subScreenCount).toBe(40)
    expect(stats.hotspotCount).toBeGreaterThanOrEqual(130)
    expect(stats.liveCaptureCount).toBe(40)

    const publicDir = path.resolve(__dirname, '../../public')
    const seenSubIds = new Set<string>()
    const seenHotspotIds = new Set<string>()

    for (const screen of WALKTHROUGH_SCREENS) {
      expect(screen.subScreens.length).toBeGreaterThan(0)
      for (const sub of screen.subScreens) {
        const subKey = `${screen.id}/${sub.id}`
        expect(seenSubIds.has(subKey)).toBe(false)
        seenSubIds.add(subKey)
        expect(sub.isLiveCapture).toBe(true)

        const media = resolveWalkthroughScreenshot(sub, 'en')
        expect(media.src).toBeTruthy()
        expect(media.src.startsWith('/')).toBe(true)
        const cleanDiskPath = path.join(publicDir, media.src.split('?')[0])
        expect(existsSync(cleanDiskPath)).toBe(true)

        expect(sub.hotspots.length).toBeGreaterThan(0)
        sub.hotspots.forEach((pin, index) => {
          expect(pin.number).toBe(index + 1)
          expect(seenHotspotIds.has(pin.id)).toBe(false)
          seenHotspotIds.add(pin.id)

          expect(pin.xPct).toBeGreaterThanOrEqual(0)
          expect(pin.xPct).toBeLessThanOrEqual(100)
          expect(pin.yPct).toBeGreaterThanOrEqual(0)
          expect(pin.yPct).toBeLessThanOrEqual(100)

          expect(pin.spotlight.leftPct).toBeGreaterThanOrEqual(0)
          expect(pin.spotlight.topPct).toBeGreaterThanOrEqual(0)
          expect(pin.spotlight.leftPct + pin.spotlight.widthPct).toBeLessThanOrEqual(100)
          expect(pin.spotlight.topPct + pin.spotlight.heightPct).toBeLessThanOrEqual(100)
        })
      }
    }
  })

  it('resolves localized 5K WebP screenshots automatically when available', () => {
    const series = getWalkthroughScreen('series-room')
    const bible = getWalkthroughSubScreen(series, 'series-bible')
    const enMedia = resolveWalkthroughScreenshot(bible, 'en')
    const esMedia = resolveWalkthroughScreenshot(bible, 'es')

    expect(enMedia.src).toBe('/landing/key-features/screenshots/series-review.webp')
    expect(esMedia.src).toBe('/landing/key-features/screenshots/locales/es/series-review.webp')
    expect(esMedia.isLocalized).toBe(true)
  })

  it('steps continuously forward and backward across sub-screens and wraps cleanly', () => {
    const seq = buildFlatWalkthroughSequence()
    expect(seq.length).toBe(getWalkthroughStats().hotspotCount)

    const first = seq[0]
    const last = seq[seq.length - 1]

    const wrappedBack = stepWalkthroughCursor(
      first.screen.id,
      first.subScreen.id,
      first.hotspot.id,
      -1
    )
    expect(wrappedBack.hotspot.id).toBe(last.hotspot.id)

    const wrappedForward = stepWalkthroughCursor(
      last.screen.id,
      last.subScreen.id,
      last.hotspot.id,
      1
    )
    expect(wrappedForward.hotspot.id).toBe(first.hotspot.id)
  })

  it('supports instant multi-term control search across all 7 screens', () => {
    const byokHits = searchWalkthroughCatalog('BYOK')
    expect(byokHits.some((h) => h.screenId === 'dashboard')).toBe(true)

    const kanbanHits = searchWalkthroughCatalog('Kanban SLA')
    expect(kanbanHits.some((h) => h.screenId === 'projects')).toBe(true)

    const qrHits = searchWalkthroughCatalog('QR keepsake')
    expect(qrHits.some((h) => h.screenId === 'screening-room')).toBe(true)

    const quarantineHits = searchWalkthroughCatalog('EXIF quarantine')
    expect(quarantineHits.some((h) => h.screenId === 'producer-team')).toBe(true)
  })

  it('builds deep-link URLs and resolves fallback pins safely', () => {
    expect(
      buildWalkthroughHref('production-stage', 'stage-flow-director', {
        pin: 'stage-qa-oneclick-pickup',
        mode: 'tour',
      })
    ).toBe(
      '/walkthrough/production-stage/stage-flow-director?pin=stage-qa-oneclick-pickup&mode=tour'
    )

    const screen = getWalkthroughScreen('blueprint-room')
    const sub = getWalkthroughSubScreen(screen, 'blueprint-beats')
    expect(getWalkthroughHotspot(sub, '3').number).toBe(3)
    expect(getWalkthroughHotspot(sub, 'nonexistent').number).toBe(1)
  })

  it('treats /walkthrough and nested screen routes as public marketing routes', () => {
    expect(isPublicRoute('/walkthrough')).toBe(true)
    expect(isPublicRoute('/walkthrough/production-stage')).toBe(true)
    expect(isPublicRoute('/walkthrough/series-room/continuity-engine')).toBe(true)
  })

  it('exports all interactive components and generates dynamic route metadata', async () => {
    expect(typeof WalkthroughAtlasLauncherStrip).toBe('function')
    expect(typeof WalkthroughAtlasClient).toBe('function')
    expect(typeof InteractiveScreenCanvas).toBe('function')
    expect(typeof HotspotInspectorPanel).toBe('function')
    expect(typeof GlobalControlSearchModal).toBe('function')

    const rootMeta = await generateMetadata({ params: Promise.resolve({}) })
    expect(String(rootMeta.title)).toContain('7-Screen')

    const screenMeta = await generateMetadata({
      params: Promise.resolve({ slug: ['production-stage', 'stage-flow-director'] }),
    })
    expect(String(screenMeta.title)).toContain('Production Stage')
    expect(String(screenMeta.title)).toContain('FlowDirector QA')
  })

  it('generates clean spoken-first narration scripts for every hotspot and keeps left rail text uncropped', () => {
    for (const cursor of buildFlatWalkthroughSequence()) {
      const spoken = buildHotspotNarrationScript(
        cursor.screen,
        cursor.subScreen,
        cursor.hotspot
      )
      expect(spoken.length).toBeGreaterThan(30)
      expect(spoken).not.toContain('→')
      expect(spoken).not.toContain('↔')
      expect(spoken).not.toContain('|')
    }

    const clientSrc = readFileSync(
      path.resolve(__dirname, '../components/walkthrough/WalkthroughAtlasClient.tsx'),
      'utf8'
    )
    expect(clientSrc).toContain('lg:grid-cols-[268px_minmax(0,1fr)]')
    expect(clientSrc).toContain('xl:grid-cols-[276px_minmax(0,1fr)_364px]')
    expect(clientSrc).toContain('useWalkthroughNarration')
  })

  it('ships pre-rendered 7-language CDN studio audio for all 40 sub-screens with zero robotic TTS fallback', () => {
    expect(WALKTHROUGH_AUDIO_LOCALES.map((l) => l.id)).toEqual([
      'en',
      'es',
      'pt',
      'hi',
      'zh',
      'ar',
      'th',
    ])

    let totalChapters = 0
    for (const loc of WALKTHROUGH_AUDIO_LOCALES) {
      for (const screen of WALKTHROUGH_SCREENS) {
        for (const sub of screen.subScreens) {
          const entry = getWalkthroughChapterAudio(sub.id, loc.id)
          expect(entry).toBeTruthy()
          expect(entry!.url.startsWith('https://')).toBe(true)
          expect(entry!.durationSec).toBeGreaterThan(1)
          for (const pin of sub.hotspots) {
            const cue = entry!.cues[pin.id]
            expect(cue).toBeTruthy()
            expect(cue.endSec).toBeGreaterThan(cue.startSec)
          }
          totalChapters += 1
        }
      }
    }
    expect(totalChapters).toBe(280)
    expect(Object.keys(WALKTHROUGH_AUDIO_MANIFEST)).toHaveLength(7)

    const hookSrc = readFileSync(
      path.resolve(__dirname, '../components/walkthrough/useWalkthroughNarration.ts'),
      'utf8'
    )
    expect(hookSrc).not.toContain('speechSynthesis')
    expect(hookSrc).not.toContain('/api/tts/edge')
  })

  it('embeds Interactive Studio Atlas as an inline show/hide section in KeyFeaturesSection without redundant pillar clutter', () => {
    const keyFeaturesSrc = readFileSync(
      path.resolve(__dirname, '../components/landing/KeyFeaturesSection.tsx'),
      'utf8'
    )
    expect(keyFeaturesSrc).toContain("useState<'atlas' | 'live-demos' | 'use-case'>('atlas')")
    expect(keyFeaturesSrc).toContain('useState<boolean>(false)')
    expect(keyFeaturesSrc).toContain('Show Interactive Studio Atlas')
    expect(keyFeaturesSrc).toContain('onCollapse={() => setAtlasExpanded(false)}')
    expect(keyFeaturesSrc).not.toContain('PLATFORM_SUITE_PILLARS')
    expect(keyFeaturesSrc).not.toContain('<WalkthroughAtlasLauncherStrip')
  })
})

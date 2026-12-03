import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { splitTextForChirp3 } from '@/lib/tts/googleChirp3Tts'
import { InteractivePropertyPlayer } from '@/components/property-tours/InteractivePropertyPlayer'
import { TourStructuredMenu } from '@/components/property-tours/TourStructuredMenu'
import { RealEstateWorkflowPresentation } from '@/components/property-tours/RealEstateWorkflowPresentation'
import {
  CURRENCY_LOCALIZED_SLIDE_STEPS,
  WORKFLOW_DECK_UI_STRINGS,
  WORKFLOW_PRESENTATION_SLIDES,
  getWorkflowSlideAudioFilename,
  getWorkflowSlideImageUrl,
} from '@/lib/propertyTours/workflowPresentationData'
import {
  COMPASS_DIRECTIONS,
  createDefaultRoom,
  getNextClockwiseDirection,
  getPrevClockwiseDirection,
  PROPERTY_ADDITION_PRESETS,
  PROPERTY_LANGUAGE_PRESETS,
  PROPERTY_LIGHTING_PRESETS,
  resolvePerspectiveAsset,
} from '@/lib/propertyTours/types'
import {
  buildPropertyPerspectivePrompt,
  buildPropertyTourUrls,
  buildPublicDemoPropertyTourDTO,
  buildSampleDemoRooms,
  EXTRA_ACTIVE_LISTING_MONTHLY_CREDITS,
  getIncludedActiveListingSlots,
  isPublicDemoTourSlug,
  slugifyPropertyTitle,
} from '@/lib/propertyTours/hostingPolicy'
import { isPublicRoute } from '@/constants/publicRoutes'
import { buildPropertyShowcaseBlueprintPrompt } from '@/lib/propertyTours/blueprintTemplate'
import { compileSceneFlowProjectToPropertyTour } from '@/lib/propertyTours/compileProjectToTour'
import {
  getLocalizedBuyerLifestyleMatches,
  resolveDemoAudioScript,
  resolveViewNarration,
} from '@/lib/propertyTours/tourNarration'
import {
  formatLocalizedArea,
  formatLocalizedCostRange,
  formatLocalizedListingPrice,
  getPlayerStrings,
} from '@/lib/propertyTours/playerI18n'
import { getOptionalDemoMediaUrl } from '@/lib/propertyTours/demoMediaUrls'
import {
  OVERVIEW_DEFAULT_DURATION_SEC,
  OVERVIEW_MAX_CLIPS_PER_SPACE,
  OVERVIEW_MAX_DURATION_SEC,
  OVERVIEW_MIN_CLIP_DURATION_SEC,
  OVERVIEW_MIN_CLIPS_PER_SPACE,
  OVERVIEW_MIN_DURATION_SEC,
  STAGE_VIDEO_MIN_PLAYBACK_RATE,
  computeOverviewClipState,
  computeOverviewPanState,
  computeStageVideoPlaybackRate,
  findBestVariantLocation,
  getNextOverviewSpace,
  getRoomOverviewClips,
  getRoomOverviewDirections,
} from '@/lib/propertyTours/overviewChoreography'

describe('Interactive Property Explorer — Schema, Compass & Asset Resolution', () => {
  it('cycles N -> E -> S -> W cleanly in both directions', () => {
    expect(getNextClockwiseDirection('N')).toBe('E')
    expect(getNextClockwiseDirection('E')).toBe('S')
    expect(getNextClockwiseDirection('S')).toBe('W')
    expect(getNextClockwiseDirection('W')).toBe('N')
    expect(getPrevClockwiseDirection('N')).toBe('W')
    expect(getPrevClockwiseDirection('W')).toBe('S')
  })

  it('resolves exact style+lighting+lifestyle match, respects showOriginal, and falls back gracefully', () => {
    const rooms = buildSampleDemoRooms()
    const greatRoom = rooms.find((r) => r.id === 'room-great-room-demo')!
    const greatRoomNorth = greatRoom.perspectives.N

    const exact = resolvePerspectiveAsset(greatRoomNorth, {
      style: 'modern_coastal',
      lighting: 'twilight',
      lifestyle: 'entertaining',
    })
    expect(exact.isOriginal).toBe(false)
    expect(exact.isVirtuallyModified).toBe(true)
    expect(exact.variant?.id).toBe('var-gr-n-coastal-twilight')

    const original = resolvePerspectiveAsset(greatRoomNorth, {
      style: 'modern_coastal',
      lighting: 'twilight',
      lifestyle: 'entertaining',
      showOriginal: true,
    })
    expect(original.isOriginal).toBe(true)
    expect(original.isVirtuallyModified).toBe(false)
    expect(original.imageUrl).toBe(greatRoomNorth.originalImageUrl)

    // Fallback when requested lifestyle does not exist for a style
    const fallback = resolvePerspectiveAsset(greatRoomNorth, {
      style: 'modern_coastal',
      lighting: 'golden_hour',
      lifestyle: 'family_gathering',
    })
    expect(fallback.variant?.style).toBe('modern_coastal')
  })

  it('locks rotated 360° cross-angle prompts to the Base Anchor with camera-relative 90° instructions for both existing-property and pre-construction visualization workflows', () => {
    const room = createDefaultRoom({
      id: 'room-1',
      name: 'Remote Executive Office',
      roomType: 'office',
      orderIndex: 0,
    })

    const anchorPrompt = buildPropertyPerspectivePrompt({
      room,
      direction: 'N',
      style: 'modern_coastal',
      lighting: 'golden_hour',
      lifestyle: 'architectural',
      isAnchor: true,
      hasOriginalPhoto: true,
      hasAnchorReference: false,
    })
    expect(anchorPrompt).toContain('ARCHITECTURAL GROUNDING')
    expect(anchorPrompt).toContain('Base Anchor Perspective (0° straight ahead')
    expect(anchorPrompt).not.toContain('CROSS-ANGLE CONTINUITY LOCK')

    // Existing property (4 uploaded agent photos): Ref 1 = original wall photo, Ref 2 = Base Anchor
    const rightExistingPrompt = buildPropertyPerspectivePrompt({
      room,
      direction: 'E',
      style: 'modern_coastal',
      lighting: 'golden_hour',
      lifestyle: 'architectural',
      isAnchor: false,
      hasOriginalPhoto: true,
      hasAnchorReference: true,
    })
    expect(rightExistingPrompt).toContain('ARCHITECTURAL GROUNDING')
    expect(rightExistingPrompt).toContain('CROSS-ANGLE CONTINUITY LOCK')
    expect(rightExistingPrompt).toContain('90 degrees to the right')
    expect(rightExistingPrompt).toContain('Reference Image 2')

    // Pre-construction / AI visualization (no original wall photo): Ref 1 = Base Anchor only
    const oppositePreconPrompt = buildPropertyPerspectivePrompt({
      room,
      direction: 'S',
      style: 'modern_coastal',
      lighting: 'golden_hour',
      lifestyle: 'architectural',
      isAnchor: false,
      hasOriginalPhoto: false,
      hasAnchorReference: true,
    })
    expect(oppositePreconPrompt).toContain('CROSS-ANGLE CONTINUITY LOCK (Reference Image 1')
    expect(oppositePreconPrompt).toContain('180 degrees directly opposite')
    expect(oppositePreconPrompt).not.toContain('Reference Image 2')

    const leftPreconPrompt = buildPropertyPerspectivePrompt({
      room,
      direction: 'W',
      style: 'modern_coastal',
      lighting: 'golden_hour',
      lifestyle: 'architectural',
      isAnchor: false,
      hasOriginalPhoto: false,
      hasAnchorReference: true,
    })
    expect(leftPreconPrompt).toContain('90 degrees to the left')
    expect(leftPreconPrompt).toContain('left edge of the Base Anchor view continues seamlessly onto the right edge')
  })
})

describe('Property Tour Hosting Policy, Embed URLs & Standalone Routing', () => {
  it('enforces tiered included active listing quotas and $1.50/mo extra listing rate', () => {
    expect(getIncludedActiveListingSlots('explorer')).toBe(1)
    expect(getIncludedActiveListingSlots('hobbyist')).toBe(2)
    expect(getIncludedActiveListingSlots('starter')).toBe(5)
    expect(getIncludedActiveListingSlots('pro')).toBe(15)
    expect(getIncludedActiveListingSlots('studio')).toBe(60)
    expect(EXTRA_ACTIVE_LISTING_MONTHLY_CREDITS).toBe(150)
  })

  it('builds clean shareable /tour/[slug] URLs and responsive iframe embed code', () => {
    const slug = slugifyPropertyTitle('418 Ocean Crest Drive — Coastal Villa!', 'a1b2c3')
    expect(slug).toBe('418-ocean-crest-drive-coastal-villa-a1b2c3')

    const urls = buildPropertyTourUrls(slug, 'https://sceneflowai.studio')
    expect(urls.shareUrl).toBe(`https://sceneflowai.studio/tour/${slug}`)
    expect(urls.embedUrl).toBe(`https://sceneflowai.studio/tour/${slug}?embed=1`)
    expect(urls.iframeCode).toContain('<iframe')
    expect(urls.iframeCode).toContain('?embed=1')
  })

  it('treats /property-tours and /tour/[slug] as public routes (not behind login) and serves bundled demo assets', () => {
    expect(isPublicRoute('/property-tours')).toBe(true)
    expect(isPublicRoute('/tour/demo')).toBe(true)
    expect(isPublicRoute('/tour/418-ocean-crest')).toBe(true)
    expect(isPublicRoute('/dashboard/property-tours')).toBe(false)
    expect(isPublicDemoTourSlug('demo')).toBe(true)

    const demoTour = buildPublicDemoPropertyTourDTO('demo')
    expect(demoTour.status).toBe('published')
    expect(demoTour.rooms.length).toBeGreaterThanOrEqual(5)

    const greatRoom = demoTour.rooms.find((r) => r.id === 'room-great-room-demo')!
    const terraceRoom = demoTour.rooms.find((r) => r.id === 'room-terrace-demo')!
    const aerialRoom = demoTour.rooms.find((r) => r.id === 'room-aerial-demo')!
    const primarySuiteRoom = demoTour.rooms.find((r) => r.id === 'room-primary-suite-demo')!
    expect(aerialRoom.perspectives.N.variants[0]?.imageUrl).toBe(
      '/images/property-tours/demo/aerial-coastal-approach.jpg'
    )
    expect(primarySuiteRoom.perspectives.N.variants[0]?.imageUrl).toBe(
      '/images/property-tours/demo/primary-suite-ocean.jpg'
    )

    // Verify Events (Cocktail Party, Family Gathering) & Additions (Wine Bar, Guest Casita) resolve accurately
    const partyAsset = resolvePerspectiveAsset(greatRoom.perspectives.N, {
      style: 'modern_coastal',
      lighting: 'daylight',
      lifestyle: 'architectural',
      event: 'cocktail_party',
    })
    expect(partyAsset.imageUrl).toBe('/images/property-tours/demo/great-room-event-party.jpg')

    const familyAsset = resolvePerspectiveAsset(greatRoom.perspectives.N, {
      style: 'modern_coastal',
      lighting: 'daylight',
      lifestyle: 'architectural',
      event: 'family_gathering',
    })
    expect(familyAsset.imageUrl).toBe('/images/property-tours/demo/great-room-event-family.jpg')

    const wineBarAsset = resolvePerspectiveAsset(greatRoom.perspectives.N, {
      style: 'modern_coastal',
      lighting: 'daylight',
      lifestyle: 'architectural',
      addition: 'wine_cellar_bar',
    })
    expect(wineBarAsset.imageUrl).toBe('/images/property-tours/demo/addition-wine-bar.jpg')

    const aduAsset = resolvePerspectiveAsset(terraceRoom.perspectives.N, {
      style: 'modern_coastal',
      lighting: 'daylight',
      lifestyle: 'architectural',
      addition: 'adu_casita',
    })
    expect(aduAsset.imageUrl).toBe('/images/property-tours/demo/addition-adu-cabana.jpg')

    // Verify EN / ES / JA / TH Narration & In-Scene Agent Sync scripts exist on every room
    expect(demoTour.availableLanguages).toEqual(['en', 'es', 'ja', 'th'])
    for (const room of demoTour.rooms) {
      for (const lang of ['en', 'es', 'ja', 'th'] as const) {
        expect(room.narrationByLanguage?.[lang]?.script?.length).toBeGreaterThan(20)
        expect(room.agentSyncByLanguage?.[lang]?.script?.length).toBeGreaterThan(20)
      }
    }

    const publicDir = path.resolve(__dirname, '../../public')
    for (const track of demoTour.musicTracks || []) {
      if (track.audioUrl?.startsWith('/')) {
        expect(fs.existsSync(path.join(publicDir, track.audioUrl))).toBe(true)
      }
    }
    for (const room of demoTour.rooms) {
      for (const dir of ['N', 'E', 'S', 'W'] as const) {
        const p = room.perspectives[dir]
        if (p.originalImageUrl?.startsWith('/')) {
          expect(fs.existsSync(path.join(publicDir, p.originalImageUrl))).toBe(true)
        }
        for (const v of p.variants) {
          if (v.imageUrl.startsWith('/')) {
            expect(fs.existsSync(path.join(publicDir, v.imageUrl))).toBe(true)
          }
        }
      }
    }

    const nextConfigSrc = fs.readFileSync(
      path.resolve(__dirname, '../../next.config.mjs'),
      'utf8'
    )
    expect(nextConfigSrc).toContain('source: "/tour/:path*"')
    expect(nextConfigSrc).toContain('frame-ancestors *;')
  })

  it('builds a 30+ minute Property Showcase Blueprint template with N/E/S/W, Event, Redesign, Addition & EN/ES/JA/TH directives', () => {
    const prompt = buildPropertyShowcaseBlueprintPrompt({
      propertyTitle: '910 Pacific Bluff Villa',
      agentName: 'Marcus Sterling',
      spaces: ['Great Room', 'Kitchen', 'Pool Terrace', 'Primary Suite', 'Wine Cellar', 'Rooftop'],
    })
    expect(prompt).toContain('30+ MINUTES')
    expect(prompt).toContain('910 Pacific Bluff Villa')
    expect(prompt).toContain('Marcus Sterling')
    expect(prompt).toContain('[ROOM:')
    expect(prompt).toContain('[WALL: N]')
    expect(prompt).toContain('[EVENT: cocktail_party]')
    expect(prompt).toContain('[ADDITION: adu_casita]')
    expect(prompt).toContain('English (EN), Spanish (ES), Japanese (JA), and Thai (TH)')
  })

  it('compiles a SceneFlow Production project (scenes, clips, multilingual narration) into a playable PropertyTourDTO', () => {
    const compiled = compileSceneFlowProjectToPropertyTour({
      projectId: 'proj-malibu-001',
      title: 'Malibu Bluff Showcase',
      script: {
        scenes: [
          {
            id: 'sc-1',
            heading: 'INT. GREAT ROOM - DAY [ROOM: Oceanfront Great Room] [WALL: N] [REDESIGN: modern_coastal]',
            narration: 'Welcome to the sunlit Great Room with 14-foot ocean sliders.',
            imageUrl: 'https://cdn.example.com/gr-n-coastal.jpg',
            narrationAudio: {
              en: 'https://cdn.example.com/gr-en.mp3',
              es: 'https://cdn.example.com/gr-es.mp3',
              ja: 'https://cdn.example.com/gr-ja.mp3',
              th: 'https://cdn.example.com/gr-th.mp3',
            },
          },
          {
            id: 'sc-2',
            heading: 'INT. GREAT ROOM - TWILIGHT [ROOM: Oceanfront Great Room] [WALL: N] [EVENT: cocktail_party]',
            narration: 'Picture hosting an unforgettable sunset cocktail party here.',
            imageUrl: 'https://cdn.example.com/gr-n-party.jpg',
          },
          {
            id: 'sc-3',
            heading: 'EXT. INFINITY POOL - GOLDEN HOUR [ROOM: Pool Terrace] [WALL: N] [ADDITION: adu_casita]',
            narration: 'Add a detached glass Guest Casita overlooking the Pacific.',
            imageUrl: 'https://cdn.example.com/pool-adu.jpg',
          },
        ],
      },
      metadata: {
        visionPhase: {
          translations: {
            es: { scenes: [{ narration: 'Bienvenidos al Gran Salón frente al mar.' }] },
            ja: { scenes: [{ narration: 'オーシャンフロントのグレートルームへようこそ。' }] },
            th: { scenes: [{ narration: 'ยินดีต้อนรับสู่โถงรับแขกวิวมหาสมุทร' }] },
          },
        },
      },
      sceneProductionState: {
        'sc-1': {
          segments: [
            {
              startFrameUrl: 'https://cdn.example.com/gr-n-coastal.jpg',
              activeAssetType: 'video',
              activeAssetUrl: 'https://cdn.example.com/gr-n-pan.mp4',
              duration: 10,
            },
          ],
        },
      },
    })

    expect(compiled.stats.totalRooms).toBe(2)
    expect(compiled.stats.totalVideoClips).toBe(1)
    expect(compiled.stats.languagesDetected).toEqual(expect.arrayContaining(['en', 'es', 'ja', 'th']))

    const greatRoom = compiled.tour.rooms[0]
    expect(greatRoom.name).toBe('Oceanfront Great Room')
    expect(greatRoom.narrationByLanguage?.es?.script).toContain('Gran Salón')
    expect(greatRoom.narrationByLanguage?.ja?.audioUrl).toBe('https://cdn.example.com/gr-ja.mp3')
    expect(greatRoom.narrationByLanguage?.th?.script).toContain('โถงรับแขก')
    expect(greatRoom.narrationByLanguage?.th?.audioUrl).toBe('https://cdn.example.com/gr-th.mp3')

    const partyPlate = resolvePerspectiveAsset(greatRoom.perspectives.N, {
      style: 'modern_coastal',
      lighting: 'twilight',
      lifestyle: 'entertaining',
      event: 'cocktail_party',
    })
    expect(partyPlate.imageUrl).toBe('https://cdn.example.com/gr-n-party.jpg')

    const aduPlate = resolvePerspectiveAsset(compiled.tour.rooms[1].perspectives.N, {
      style: 'modern_coastal',
      lighting: 'golden_hour',
      lifestyle: 'architectural',
      addition: 'adu_casita',
    })
    expect(aduPlate.imageUrl).toBe('https://cdn.example.com/pool-adu.jpg')
  })

  it('frames all structural addition presets with illustrative cost ranges rather than fixed quotes', () => {
    const paidAdditions = PROPERTY_ADDITION_PRESETS.filter((p) => p.id !== 'none')
    expect(paidAdditions.length).toBeGreaterThanOrEqual(4)
    for (const preset of paidAdditions) {
      expect(preset.estimatedCostRange).toBeTruthy()
      expect(preset.estimatedCostRange).toMatch(/Est\.\s*\$\d+K–\$\d+K/)
    }
  })

  it('wires all stitched Veo 3 motion clips, N->E->S->W pans, Agent Sync videos, studio narrations, and 3 ambient music tracks from Vercel Blob CDN', () => {
    const demoTour = buildPublicDemoPropertyTourDTO('demo')
    const greatRoom = demoTour.rooms.find((r) => r.id === 'room-great-room-demo')!
    const aerialRoom = demoTour.rooms.find((r) => r.id === 'room-aerial-demo')!
    const kitchenRoom = demoTour.rooms.find((r) => r.id === 'room-kitchen-demo')!
    const primaryRoom = demoTour.rooms.find((r) => r.id === 'room-primary-suite-demo')!
    const terraceRoom = demoTour.rooms.find((r) => r.id === 'room-terrace-demo')!

    // Stitched In-Scene Agent Sync videos (EN, ES, JA on Great Room + EN on Aerial/Kitchen/Terrace)
    expect(aerialRoom.agentSyncByLanguage?.en?.videoUrl).toContain('agent-sync-aerial-en.mp4')
    expect(greatRoom.agentSyncByLanguage?.en?.videoUrl).toContain('agent-sync-great-room-en.mp4')
    expect(greatRoom.agentSyncByLanguage?.es?.videoUrl).toContain('agent-sync-great-room-es.mp4')
    expect(greatRoom.agentSyncByLanguage?.ja?.videoUrl).toContain('agent-sync-great-room-ja.mp4')
    expect(kitchenRoom.agentSyncByLanguage?.en?.videoUrl).toContain('agent-sync-kitchen-en.mp4')
    expect(terraceRoom.agentSyncByLanguage?.en?.videoUrl).toContain('agent-sync-terrace-en.mp4')

    // 4 Cardinal 90° Pan Clips on Great Room
    expect(greatRoom.perspectives.N.transitionToNextVideoUrl).toContain('clip-great-room-n-to-e.mp4')
    expect(greatRoom.perspectives.E.transitionToNextVideoUrl).toContain('clip-great-room-e-to-s.mp4')
    expect(greatRoom.perspectives.S.transitionToNextVideoUrl).toContain('clip-great-room-s-to-w.mp4')
    expect(greatRoom.perspectives.W.transitionToNextVideoUrl).toContain('clip-great-room-w-to-n.mp4')

    // Studio MP3 narrations & 3 ambient music tracks
    expect(primaryRoom.narrationByLanguage?.ja?.audioUrl).toContain('narration-primary-suite-ja.mp3')
    expect(demoTour.musicTracks?.length).toBe(3)
    expect(demoTour.musicTracks?.some((m) => m.audioUrl?.includes('music-morning-zen.mp3'))).toBe(true)
  })
})

describe('Multilingual Thai (TH) Localization & 100% View Narration Coverage', () => {
  it('includes Thai (ภาษาไทย) preset, THB/ตร.ม. currency & area formatting, and complete Thai player UI copy', () => {
    const thaiPreset = PROPERTY_LANGUAGE_PRESETS.find((l) => l.code === 'th')
    expect(thaiPreset).toBeDefined()
    expect(thaiPreset?.nativeLabel).toBe('ภาษาไทย')
    expect(thaiPreset?.speechLang).toBe('th-TH')
    expect(thaiPreset?.edgeVoice).toBe('th-TH-PremwadeeNeural')

    expect(formatLocalizedListingPrice(8450000, 'thb_sqm')).toMatch(/^~฿[\d,]+$/)
    const thaiArea = formatLocalizedArea(6240, 'thb_sqm')
    expect(thaiArea?.label).toBe('ตร.ม.')
    expect(thaiArea?.value).toBe('580')

    const thStrings = getPlayerStrings('th')
    expect(thStrings.dock.tourMenu).toBe('เมนูทัวร์')
    expect(thStrings.compassFull.N).toBe('ทิศเหนือ')
    expect(thStrings.sceneModes.redesign.label).toContain('AI')
    expect(thStrings.lead.sendRequest.length).toBeGreaterThan(4)
  })

  it('guarantees non-empty localized narration + audio for EVERY demo room × EVERY cardinal wall (N/E/S/W) × ALL 4 languages (EN/ES/JA/TH)', () => {
    const demoTour = buildPublicDemoPropertyTourDTO('demo')
    const languages = ['en', 'es', 'ja', 'th'] as const

    for (const room of demoTour.rooms) {
      for (const dir of COMPASS_DIRECTIONS) {
        for (const lang of languages) {
          const track = resolveViewNarration({
            room,
            direction: dir,
            style: 'modern_coastal',
            lighting: 'daylight',
            event: 'none',
            addition: 'none',
            quickViewOriginal: false,
            guideMode: 'narration',
            language: lang,
            captionsEnabled: true,
          })
          expect(track, `Missing narration for ${room.id} ${dir} ${lang}`).not.toBeNull()
          expect(track!.script.trim().length).toBeGreaterThan(20)
          expect(track!.audioUrl).toBeTruthy()
          if (dir !== room.anchorDirection) {
            expect(track!.isViewSpecific).toBe(true)
          }
        }
      }
    }
  })

  it('provides localized narration for Original, Redesign styles, Live Events, Additions, and all 5 Lifestyle Matches across EN/ES/JA/TH', () => {
    const demoTour = buildPublicDemoPropertyTourDTO('demo')
    const greatRoom = demoTour.rooms.find((r) => r.id === 'room-great-room-demo')!
    const languages = ['en', 'es', 'ja', 'th'] as const

    for (const lang of languages) {
      // Original (As-Is)
      const orig = resolveViewNarration({
        room: greatRoom,
        direction: 'N',
        style: 'as_is',
        lighting: 'daylight',
        event: 'none',
        addition: 'none',
        quickViewOriginal: true,
        guideMode: 'narration',
        language: lang,
        captionsEnabled: true,
      })
      expect(orig?.script.length).toBeGreaterThan(20)
      if (lang === 'en') {
        expect(orig?.audioUrl).toContain('view-original-en.mp3')
      } else {
        expect(orig?.audioUrl).toMatch(/view-original-|view=original/)
      }

      // Redesign style
      const japandi = resolveViewNarration({
        room: greatRoom,
        direction: 'N',
        style: 'japandi_zen',
        lighting: 'daylight',
        event: 'none',
        addition: 'none',
        quickViewOriginal: false,
        styleExplicitlySelected: true,
        guideMode: 'narration',
        language: lang,
        captionsEnabled: true,
      })
      expect(japandi?.script.length).toBeGreaterThan(20)
      expect(japandi?.audioUrl).toMatch(/view-style-japandi_zen-|view=style%3Ajapandi_zen/)

      // Live Event
      const cocktail = resolveViewNarration({
        room: greatRoom,
        direction: 'N',
        style: 'modern_coastal',
        lighting: 'twilight',
        event: 'cocktail_party',
        addition: 'none',
        quickViewOriginal: false,
        guideMode: 'narration',
        language: lang,
        captionsEnabled: true,
      })
      expect(cocktail?.script.length).toBeGreaterThan(20)
      if (lang === 'en') {
        expect(cocktail?.audioUrl).toContain('view-event-cocktail_party-en.mp3')
      } else {
        expect(cocktail?.audioUrl).toMatch(/view-event-cocktail_party-|view=event%3Acocktail_party/)
      }

      // Architectural Addition
      const wineBar = resolveViewNarration({
        room: greatRoom,
        direction: 'N',
        style: 'modern_coastal',
        lighting: 'daylight',
        event: 'none',
        addition: 'wine_cellar_bar',
        quickViewOriginal: false,
        guideMode: 'narration',
        language: lang,
        captionsEnabled: true,
      })
      expect(wineBar?.script.length).toBeGreaterThan(20)
      if (lang === 'en') {
        expect(wineBar?.audioUrl).toContain('view-addition-wine_cellar_bar-en.mp3')
      } else {
        expect(wineBar?.audioUrl).toMatch(/view-addition-wine_cellar_bar-|view=addition%3Awine_cellar_bar/)
      }

      // All 5 Buyer Lifestyle Matches
      const matches = getLocalizedBuyerLifestyleMatches(lang)
      expect(matches).toHaveLength(5)
      for (const m of matches) {
        expect(m.label.length).toBeGreaterThan(2)
        expect(m.script.length).toBeGreaterThan(20)
        expect(m.audioUrl).toBeTruthy()
      }
    }
  })

  it('resolves server /api/property-tours/demo-audio scripts for Thai rooms, E/S/W walls, experience modes, and lifestyle matches', () => {
    const demoTour = buildPublicDemoPropertyTourDTO('demo')
    const cases: Array<{ roomKey: string; lang: 'en' | 'es' | 'ja' | 'th'; mode: 'narration' | 'agent'; view?: string }> = [
      { roomKey: 'aerial', lang: 'th', mode: 'narration' },
      { roomKey: 'great-room', lang: 'th', mode: 'agent' },
      { roomKey: 'primary-suite', lang: 'th', mode: 'narration' },
      { roomKey: 'kitchen', lang: 'en', mode: 'narration', view: 'E' },
      { roomKey: 'terrace', lang: 'th', mode: 'narration', view: 'W' },
      { roomKey: 'great-room', lang: 'ja', mode: 'narration', view: 'original' },
      { roomKey: 'great-room', lang: 'th', mode: 'narration', view: 'style:japandi_zen' },
      { roomKey: 'great-room', lang: 'es', mode: 'narration', view: 'event:cocktail_party' },
      { roomKey: 'terrace', lang: 'th', mode: 'narration', view: 'addition:adu_casita' },
      { roomKey: 'great-room', lang: 'th', mode: 'narration', view: 'lifestyle:investor' },
    ]
    for (const c of cases) {
      const resolved = resolveDemoAudioScript({ ...c, demoRooms: demoTour.rooms })
      expect(resolved, `Failed to resolve demo audio for ${JSON.stringify(c)}`).not.toBeNull()
      expect(resolved!.script.length).toBeGreaterThan(20)
      expect(resolved!.cacheSlug.length).toBeGreaterThan(5)
    }
  })

  it('synthesizes localized fallback narration for custom non-demo rooms with no pre-written scripts', () => {
    const customRoom = createDefaultRoom({
      id: 'custom-penthouse-01',
      name: 'Skyline Penthouse Salon',
      roomType: 'living',
      orderIndex: 0,
    })

    for (const lang of ['en', 'es', 'ja', 'th'] as const) {
      for (const dir of COMPASS_DIRECTIONS) {
        const track = resolveViewNarration({
          room: customRoom,
          direction: dir,
          style: 'modern_coastal',
          lighting: 'daylight',
          event: 'none',
          addition: 'none',
          quickViewOriginal: false,
          guideMode: 'narration',
          language: lang,
          captionsEnabled: true,
        })
        expect(track).not.toBeNull()
        expect(track!.script).toContain('Skyline Penthouse Salon')
      }
    }
  })

  it('renders InteractivePropertyPlayer & TourStructuredMenu cleanly with structured menu hierarchy and Thai localization', () => {
    const demoTour = buildPublicDemoPropertyTourDTO('demo')
    const playerHtml = renderToStaticMarkup(
      React.createElement(InteractivePropertyPlayer, { tour: demoTour, embeddedInPage: true })
    )
    expect(playerHtml).toContain('Tour Menu')
    expect(playerHtml).toContain('Oceanfront Great Room')
    expect(playerHtml).toContain('Compare')
    // Intuitive Left / Right arrow 360° room perspective navigation replaces abstract N/E/S/W compass buttons
    expect(playerHtml).toContain('360-degree room perspective navigation')
    expect(playerHtml).toContain('data-testid="room-perspective-nav"')
    expect(playerHtml).toContain('data-testid="perspective-turn-left"')
    expect(playerHtml).toContain('data-testid="perspective-turn-right"')
    expect(playerHtml).toContain('360° · 1/4')

    const noop = () => {}
    const thStrings = getPlayerStrings('th')
    const thaiMenuDesktopHtml = renderToStaticMarkup(
      React.createElement(TourStructuredMenu, {
        open: true,
        activeSection: 'audio',
        onSelectSection: noop,
        onClose: noop,
        onResetView: noop,
        isDesktopViewport: true,
        brandColor: '#06b6d4',
        strings: thStrings,
        rooms: demoTour.rooms,
        activeRoom: demoTour.rooms[1],
        direction: 'N',
        getLocalizedRoomName: (r) => thStrings.demoRoomNames[r.id] || r.name,
        getLocalizedPerspectiveLabel: (r, d) =>
          (r && thStrings.demoPerspectiveLabels[r.id]?.[d]) || thStrings.compassFull[d],
        onSelectRoom: noop,
        onSelectDirection: noop,
        sceneMode: 'additions',
        onSelectSceneMode: noop,
        availableStylePresets: [],
        availableEventPresets: [],
        availableAdditionPresets: [...PROPERTY_ADDITION_PRESETS],
        availableLightingPresets: [],
        selectedStyle: 'modern_coastal',
        selectedEvent: 'none',
        selectedAddition: 'wine_cellar_bar',
        selectedLighting: 'daylight',
        quickViewOriginal: false,
        onSelectStyle: noop,
        onSelectEvent: noop,
        onSelectAddition: noop,
        onSelectLighting: noop,
        canCompare: true,
        compareMode: false,
        onToggleCompare: noop,
        hasMotionVideo: true,
        preferMotion: true,
        onToggleMotion: noop,
        autoTourActive: false,
        onToggleAutoTour: noop,
        lifestyleMatches: getLocalizedBuyerLifestyleMatches('th'),
        buyerProfile: 'explorer',
        isLifestyleAudioPlaying: false,
        onApplyLifestyle: noop,
        onToggleLifestyleAudio: noop,
        onStartSmartIntro: noop,
        availableLanguages: [...PROPERTY_LANGUAGE_PRESETS],
        guideLanguage: 'th',
        onChangeLanguage: noop,
        displayUnit: 'thb_sqm',
        onChangeDisplayUnit: noop,
        guideMode: 'narration',
        onChangeGuideMode: noop,
        captionsEnabled: true,
        onToggleCaptions: noop,
        musicTracks: demoTour.musicTracks || [],
        activeMusicTrackId: 'off',
        onSelectMusicTrack: noop,
        activeSceneSummary: thStrings.styles.modern_coastal.shortLabel,
      })
    )
    expect(thaiMenuDesktopHtml).toContain('ภาษาไทย')
    expect(thaiMenuDesktopHtml).toContain('THB · ตร.ม.')
    expect(thaiMenuDesktopHtml).toContain('เสียงนำชมและภาษา')

    // Mobile bottom-sheet mode renders 4-column category grid and non-duplicated addition cost range
    const mobileScenesMenuHtml = renderToStaticMarkup(
      React.createElement(TourStructuredMenu, {
        open: true,
        activeSection: 'scenes',
        onSelectSection: noop,
        onClose: noop,
        onResetView: noop,
        isDesktopViewport: false,
        brandColor: '#06b6d4',
        strings: getPlayerStrings('en'),
        rooms: demoTour.rooms,
        activeRoom: demoTour.rooms[1],
        direction: 'N',
        getLocalizedRoomName: (r) => r.name,
        getLocalizedPerspectiveLabel: (r, d) => r?.perspectives?.[d]?.label || d,
        onSelectRoom: noop,
        onSelectDirection: noop,
        sceneMode: 'additions',
        onSelectSceneMode: noop,
        availableStylePresets: [],
        availableEventPresets: [],
        availableAdditionPresets: [...PROPERTY_ADDITION_PRESETS],
        availableLightingPresets: [],
        selectedStyle: 'modern_coastal',
        selectedEvent: 'none',
        selectedAddition: 'wine_cellar_bar',
        selectedLighting: 'daylight',
        quickViewOriginal: false,
        onSelectStyle: noop,
        onSelectEvent: noop,
        onSelectAddition: noop,
        onSelectLighting: noop,
        canCompare: true,
        compareMode: false,
        onToggleCompare: noop,
        hasMotionVideo: true,
        preferMotion: true,
        onToggleMotion: noop,
        autoTourActive: false,
        onToggleAutoTour: noop,
        lifestyleMatches: getLocalizedBuyerLifestyleMatches('en'),
        buyerProfile: 'explorer',
        isLifestyleAudioPlaying: false,
        onApplyLifestyle: noop,
        onToggleLifestyleAudio: noop,
        onStartSmartIntro: noop,
        availableLanguages: [...PROPERTY_LANGUAGE_PRESETS],
        guideLanguage: 'en',
        onChangeLanguage: noop,
        displayUnit: 'usd_sqft',
        onChangeDisplayUnit: noop,
        guideMode: 'narration',
        onChangeGuideMode: noop,
        captionsEnabled: true,
        onToggleCaptions: noop,
        musicTracks: demoTour.musicTracks || [],
        activeMusicTrackId: 'off',
        onSelectMusicTrack: noop,
        activeSceneSummary: '+ Wine Bar',
      })
    )
    expect(mobileScenesMenuHtml).toContain('grid-cols-4')
    expect(mobileScenesMenuHtml).toContain('+ Glass Wine Wall &amp; Bar')
    // Ensure illustrative cost range appears once per option (not duplicated)
    const wineCostMatches = mobileScenesMenuHtml.match(/Est\. \$40K–\$60K/g) || []
    expect(wineCostMatches.length).toBe(1)
  })

  it('supports global non-MLS property listings (native THB/m², Floor Level, Tenure, Ref #, LINE & WhatsApp) and optional CDN media slots', () => {
    const thaiCondoSpecs = {
      currency: 'THB' as const,
      priceAmount: 18_500_000,
      areaSqm: 120,
      beds: 2,
      baths: 2,
      listingRef: 'BKK-THL-2026-88',
      floorLevel: 'Floor 28 / ชั้น 28',
      tenure: 'Foreign Quota Freehold',
    }

    // Native THB renders exact ฿ amount without "~" prefix, and converts cleanly with "~" to USD
    expect(formatLocalizedListingPrice(thaiCondoSpecs, 'thb_sqm')).toBe('฿18,500,000')
    expect(formatLocalizedListingPrice(thaiCondoSpecs, 'usd_sqft')).toMatch(/^~\$[\d,]+$/)
    expect(formatLocalizedArea(thaiCondoSpecs, 'thb_sqm')).toEqual({ value: '120', label: 'ตร.ม.' })
    expect(formatLocalizedArea(thaiCondoSpecs, 'eur_sqm')).toEqual({ value: '120', label: 'm²' })

    // Localized structural addition cost ranges across global currencies
    expect(formatLocalizedCostRange(40_000, 60_000, 'thb_sqm')).toBe('ประมาณ ฿1.4M–฿2.1M')
    expect(formatLocalizedCostRange(40_000, 60_000, 'eur_sqm')).toBe('Est. €37K–€55K')
    expect(formatLocalizedCostRange(40_000, 60_000, 'jpy_sqm')).toBe('目安 ¥6M–¥9M')
    expect(formatLocalizedCostRange(40_000, 60_000, 'usd_sqft')).toBe('Est. $40K–$60K')

    // Optional CDN lookup resolves registered Agent Sync videos (including all 8 Thai lip-synced clips) vs. ungenerated slots
    expect(getOptionalDemoMediaUrl('agent-sync-great-room-en.mp4')).toContain('agent-sync-great-room-en.mp4')
    expect(getOptionalDemoMediaUrl('agent-sync-great-room-th.mp4')).toContain('agent-sync-great-room-th.mp4')
    expect(getOptionalDemoMediaUrl('agent-sync-schools-th.mp4')).toContain('agent-sync-schools-th.mp4')
    expect(getOptionalDemoMediaUrl('plate-features-n.jpg')).toContain('plate-features-n.jpg')
    expect(getOptionalDemoMediaUrl('agent-sync-primary-suite-en.mp4')).toBeNull()

    // SSR of a Bangkok Thai condo tour defaults to native THB/ตร.ม., displays Ref # (not MLS #), Floor, Tenure, LINE & WhatsApp
    const baseDemo = buildPublicDemoPropertyTourDTO('demo')
    const bangkokTour = {
      ...baseDemo,
      title: 'The River Residences — Thonglor Penthouse',
      propertyAddress: 'Sukhumvit 55, Watthana, Bangkok',
      propertySpecs: thaiCondoSpecs,
      branding: {
        ...baseDemo.branding,
        agentName: 'Nattaya Srisuk',
        agentTitle: 'Senior Condo Advisor · Bangkok Luxury Estates',
        agentLineId: '@nattayacondo',
        agentWhatsapp: '+66 81 555 0198',
      },
    }
    const bkkHtml = renderToStaticMarkup(
      React.createElement(InteractivePropertyPlayer, { tour: bangkokTour, embeddedInPage: true })
    )
    expect(bkkHtml).toContain('฿18,500,000')
    expect(bkkHtml).toContain('120')
    expect(bkkHtml).toContain('ตร.ม.')
    expect(bkkHtml).toContain('Ref #BKK-THL-2026-88')
    expect(bkkHtml).not.toContain('MLS #')
    expect(bkkHtml).toContain('Floor 28 / ชั้น 28')
    expect(bkkHtml).toContain('Foreign Quota Freehold')

    // Demo tour ships with global contact channels (LINE & WhatsApp) and non-US-only advisor title
    expect(baseDemo.branding.agentLineId).toBeTruthy()
    expect(baseDemo.branding.agentWhatsapp).toBeTruthy()
    expect(baseDemo.branding.agentTitle).not.toContain('DRE #')
    expect(baseDemo.propertySpecs.listingRef).toBeTruthy()

    // Structured Menu renders Thai Baht addition cost range when displayUnit is thb_sqm
    const noop = () => {}
    const thStrings = getPlayerStrings('th')
    const thaiAdditionsHtml = renderToStaticMarkup(
      React.createElement(TourStructuredMenu, {
        open: true,
        activeSection: 'scenes',
        onSelectSection: noop,
        onClose: noop,
        onResetView: noop,
        isDesktopViewport: true,
        brandColor: '#06b6d4',
        strings: thStrings,
        rooms: baseDemo.rooms,
        activeRoom: baseDemo.rooms[1],
        direction: 'N',
        getLocalizedRoomName: (r) => thStrings.demoRoomNames[r.id] || r.name,
        getLocalizedPerspectiveLabel: (r, d) =>
          (r && thStrings.demoPerspectiveLabels[r.id]?.[d]) || thStrings.compassFull[d],
        onSelectRoom: noop,
        onSelectDirection: noop,
        sceneMode: 'additions',
        onSelectSceneMode: noop,
        availableStylePresets: [],
        availableEventPresets: [],
        availableAdditionPresets: [...PROPERTY_ADDITION_PRESETS],
        availableLightingPresets: [],
        selectedStyle: 'modern_coastal',
        selectedEvent: 'none',
        selectedAddition: 'wine_cellar_bar',
        selectedLighting: 'daylight',
        quickViewOriginal: false,
        onSelectStyle: noop,
        onSelectEvent: noop,
        onSelectAddition: noop,
        onSelectLighting: noop,
        canCompare: true,
        compareMode: false,
        onToggleCompare: noop,
        hasMotionVideo: true,
        preferMotion: true,
        onToggleMotion: noop,
        autoTourActive: false,
        onToggleAutoTour: noop,
        lifestyleMatches: getLocalizedBuyerLifestyleMatches('th'),
        buyerProfile: 'explorer',
        isLifestyleAudioPlaying: false,
        onApplyLifestyle: noop,
        onToggleLifestyleAudio: noop,
        onStartSmartIntro: noop,
        availableLanguages: [...PROPERTY_LANGUAGE_PRESETS],
        guideLanguage: 'th',
        onChangeLanguage: noop,
        displayUnit: 'thb_sqm',
        onChangeDisplayUnit: noop,
        guideMode: 'narration',
        onChangeGuideMode: noop,
        captionsEnabled: true,
        onToggleCaptions: noop,
        musicTracks: baseDemo.musicTracks || [],
        activeMusicTrackId: 'off',
        onSelectMusicTrack: noop,
        activeSceneSummary: '+ ห้องไวน์',
      })
    )
    expect(thaiAdditionsHtml).toContain('ประมาณ ฿1.4M–฿2.1M')
  })

  it('gives the language selector dropdown an opaque background color, aligns N/E/S/W panning to the 20s overview video, and auto-advances across all spaces', () => {
    const playerSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/property-tours/InteractivePropertyPlayer.tsx'),
      'utf8'
    )

    // 1. Opaque colored language selection dropdown (never invalid Tailwind v3 bg-slate-950/98)
    expect(playerSrc).not.toContain('bg-slate-950/98')
    expect(playerSrc).toContain('data-testid="tour-language-dropdown"')
    expect(playerSrc).toContain("style={{ backgroundColor: '#0f172a' }}")
    expect(playerSrc).toContain('bg-slate-900 p-1.5')

    // 2. Panning synchronized to 20s overview video (5s per cardinal direction N -> E -> S -> W)
    const demoTour = buildPublicDemoPropertyTourDTO('demo')
    const aerial = demoTour.rooms[0]
    const dirs = getRoomOverviewDirections(aerial)
    expect(dirs).toEqual(['N', 'E', 'S', 'W'])

    const t0 = computeOverviewPanState({ elapsedSec: 0, durationSec: 20, directions: dirs })
    expect(t0.direction).toBe('N')
    expect(t0.segmentDurationSec).toBe(5)
    expect(t0.shouldAdvanceSpace).toBe(false)

    const t6 = computeOverviewPanState({ elapsedSec: 6, durationSec: 20, directions: dirs })
    expect(t6.direction).toBe('E')
    expect(t6.stepIndex).toBe(1)

    const t12 = computeOverviewPanState({ elapsedSec: 12, durationSec: 20, directions: dirs })
    expect(t12.direction).toBe('S')
    expect(t12.stepIndex).toBe(2)

    const t17 = computeOverviewPanState({ elapsedSec: 17, durationSec: 20, directions: dirs })
    expect(t17.direction).toBe('W')
    expect(t17.stepIndex).toBe(3)
    expect(t17.shouldAdvanceSpace).toBe(false)

    const t20 = computeOverviewPanState({
      elapsedSec: OVERVIEW_DEFAULT_DURATION_SEC,
      durationSec: 20,
      directions: dirs,
    })
    expect(t20.shouldAdvanceSpace).toBe(true)
    expect(t20.progress).toBe(1)

    // Dynamically scales to live video duration (e.g. 24s -> 6s/wall)
    const scaled = computeOverviewPanState({ elapsedSec: 12.5, durationSec: 24, directions: dirs })
    expect(scaled.segmentDurationSec).toBe(6)
    expect(scaled.direction).toBe('S')

    // Locking to room overview keeps the continuous ~20s Agent Sync video/trackKey uninterrupted across N->E->S->W
    const lockedN = resolveViewNarration({
      room: aerial,
      direction: 'N',
      style: 'modern_coastal',
      lighting: 'golden_hour',
      event: 'none',
      addition: 'none',
      quickViewOriginal: false,
      lockToRoomOverview: true,
      guideMode: 'agent_sync',
      language: 'en',
      captionsEnabled: true,
    })
    const lockedE = resolveViewNarration({
      room: aerial,
      direction: 'E',
      style: 'modern_coastal',
      lighting: 'golden_hour',
      event: 'none',
      addition: 'none',
      quickViewOriginal: false,
      lockToRoomOverview: true,
      guideMode: 'agent_sync',
      language: 'en',
      captionsEnabled: true,
    })
    expect(lockedN?.trackKey).toBe(lockedE?.trackKey)
    expect(lockedE?.videoUrl).toBeTruthy()

    // 3. Auto-advance cycles cleanly across all 9 spaces (including Remote Executive Office) and wraps to the start
    let cursorId = demoTour.rooms[0].id
    const visitedIds: string[] = [cursorId]
    for (let i = 0; i < demoTour.rooms.length; i++) {
      const next = getNextOverviewSpace(demoTour.rooms, cursorId)!
      visitedIds.push(next.id)
      cursorId = next.id
    }
    expect(visitedIds).toEqual([
      'room-aerial-demo',
      'room-great-room-demo',
      'room-kitchen-demo',
      'room-primary-suite-demo',
      'room-office-demo',
      'room-terrace-demo',
      'room-features-demo',
      'room-neighborhood-demo',
      'room-schools-demo',
      'room-aerial-demo',
    ])

    // Player hooks auto-advance on media end, overview progress bar, and Next Space button
    expect(playerSrc).toContain('scheduleAutoAdvanceOnMediaEnd()')
    expect(playerSrc).toContain('advanceToNextOverviewSpace')
    expect(playerSrc).toContain('data-testid="overview-auto-tour-badge"')
    expect(playerSrc).toContain('lockToRoomOverview: autoTourActive')
  })

  it('includes Remote Executive Office (9 spaces, 27 deep-dives), 30s-60s multi-clip (3-10 clips) room overviews, strict single-channel audio arbitration, and studio Thai/overview-clip script support', () => {
    const demoTour = buildPublicDemoPropertyTourDTO('demo')

    // 9 spaces including the Remote Executive Office, Home Features, Neighborhood & Schools
    expect(demoTour.rooms).toHaveLength(9)
    const roomIds = demoTour.rooms.map((r) => r.id)
    expect(roomIds).toContain('room-office-demo')
    expect(roomIds).toContain('room-features-demo')
    expect(roomIds).toContain('room-neighborhood-demo')
    expect(roomIds).toContain('room-schools-demo')

    // Executive lifestyle profile jumps directly to the Remote Executive Office
    const execMatch = getLocalizedBuyerLifestyleMatches('en').find((m) => m.id === 'executive')
    expect(execMatch).toBeDefined()
    const officeRoom = demoTour.rooms.find((r) => r.id === 'room-office-demo')!
    expect(execMatch!.targetRoomMatch.test(officeRoom.name)).toBe(true)

    // 30s-60s target overview window & 3-10 room-panning clips per space + detailed multi-sentence narrations
    expect(OVERVIEW_DEFAULT_DURATION_SEC).toBeGreaterThanOrEqual(OVERVIEW_MIN_DURATION_SEC)
    expect(OVERVIEW_DEFAULT_DURATION_SEC).toBeLessThanOrEqual(OVERVIEW_MAX_DURATION_SEC)
    for (const room of demoTour.rooms) {
      const targetDur = room.overviewTargetDurationSec ?? OVERVIEW_DEFAULT_DURATION_SEC
      expect(targetDur).toBeGreaterThanOrEqual(OVERVIEW_MIN_DURATION_SEC)
      expect(targetDur).toBeLessThanOrEqual(OVERVIEW_MAX_DURATION_SEC)

      const clips = getRoomOverviewClips(room)
      expect(clips.length).toBeGreaterThanOrEqual(OVERVIEW_MIN_CLIPS_PER_SPACE)
      expect(clips.length).toBeLessThanOrEqual(OVERVIEW_MAX_CLIPS_PER_SPACE)

      // Rich detailed EN overview narration (>320 chars ≈ 35s-55s spoken walkthrough)
      expect((room.narrationByLanguage?.en?.script || '').length).toBeGreaterThan(320)
    }

    // Multi-clip choreography steps smoothly across clips over a 48s overview and advances at end
    const greatRoom = demoTour.rooms.find((r) => r.id === 'room-great-room-demo')!
    const grClips = getRoomOverviewClips(greatRoom)
    expect(grClips.length).toBeGreaterThanOrEqual(6)

    // Bespoke 6-clip CDN overview sequences & plates are auto-wired for office, features, neighborhood & schools (including 06-w)
    for (const spaceId of [
      'room-office-demo',
      'room-features-demo',
      'room-neighborhood-demo',
      'room-schools-demo',
    ]) {
      const r = demoTour.rooms.find((rm) => rm.id === spaceId)!
      const seq = getRoomOverviewClips(r)
      expect(seq).toHaveLength(6)
      for (const clip of seq) {
        expect(clip.videoUrl).toContain('public.blob.vercel-storage.com/property-tours/demo/clip-')
      }
    }
    expect(officeRoom.perspectives.N.variants[0]?.imageUrl).toContain('plate-office-n.jpg')
    expect(officeRoom.perspectives.E.variants[0]?.imageUrl).toContain('plate-office-e.jpg')
    expect(officeRoom.perspectives.S.variants[0]?.imageUrl).toContain('plate-office-s.jpg')
    expect(officeRoom.perspectives.W.variants[0]?.imageUrl).toContain('plate-office-w.jpg')
    expect(officeRoom.agentSyncByLanguage?.en?.videoUrl).toContain('agent-sync-office-en.mp4')
    expect(officeRoom.narrationByLanguage?.en?.audioUrl).toContain('narration-office-en.mp3')
    expect(officeRoom.narrationByLanguage?.th?.audioUrl).toContain('narration-office-th.mp3')

    // Short Agent Sync tracks (16s–20s) cap totalClips so each visual holds >= OVERVIEW_MIN_CLIP_DURATION_SEC (5s) instead of strobing
    expect(OVERVIEW_MIN_CLIP_DURATION_SEC).toBe(5)
    const shortAgentClip = computeOverviewClipState({
      elapsedSec: 6,
      durationSec: 20,
      clips: grClips,
    })
    expect(shortAgentClip.totalClips).toBeLessThanOrEqual(4)
    expect(shortAgentClip.clipIndex).toBe(1)

    // Great Room overview playlist skips redundant static stills & off-script events/styles (100% deduplicated motion clips)
    expect(grClips.every((c) => Boolean(c.videoUrl))).toBe(true)
    const grVideoUrls = grClips.map((c) => c.videoUrl)
    expect(new Set(grVideoUrls).size).toBe(grVideoUrls.length)

    // Aerial overview playlist deduplicates shared clip URLs across primaryMotionVideoUrls & transitionToNextVideoUrl
    const aerialRoomForClips = demoTour.rooms.find((r) => r.id === 'room-aerial-demo')!
    const aerialClips = getRoomOverviewClips(aerialRoomForClips)
    const aerialVideoUrls = aerialClips.map((c) => c.videoUrl).filter(Boolean)
    expect(new Set(aerialVideoUrls).size).toBe(aerialVideoUrls.length)

    const startClip = computeOverviewClipState({ elapsedSec: 1, durationSec: 48, clips: grClips })
    expect(startClip.clipIndex).toBe(0)
    expect(startClip.shouldAdvanceSpace).toBe(false)
    const midClip = computeOverviewClipState({ elapsedSec: 25, durationSec: 48, clips: grClips })
    expect(midClip.clipIndex).toBeGreaterThan(0)
    expect(midClip.clipIndex).toBeLessThan(grClips.length)
    const endClip = computeOverviewClipState({ elapsedSec: 48, durationSec: 48, clips: grClips })
    expect(endClip.shouldAdvanceSpace).toBe(true)

    // 27 deep-dive chapters (3 per space) fully localized across EN, ES, JA, TH
    let totalHighlights = 0
    for (const room of demoTour.rooms) {
      expect(room.highlights?.length).toBe(3)
      for (const hl of room.highlights || []) {
        totalHighlights++
        expect(hl.badge.trim().length).toBeGreaterThan(2)
        for (const lang of ['en', 'es', 'ja', 'th'] as const) {
          expect(hl.titleByLanguage[lang].trim().length).toBeGreaterThan(3)
          expect(hl.summaryByLanguage[lang].trim().length).toBeGreaterThan(15)
          expect(hl.narrationByLanguage[lang].script.trim().length).toBeGreaterThan(30)
          expect(hl.narrationByLanguage[lang].audioUrl).toBeTruthy()
        }
      }
    }
    expect(totalHighlights).toBe(27)

    // Deep-dive & Office highlight audio resolution works for EN & TH via `/api/property-tours/demo-audio`
    const officeHighlightTh = resolveDemoAudioScript({
      roomKey: 'office',
      lang: 'th',
      mode: 'narration',
      view: 'highlight:office-acoustic-fiber',
      demoRooms: demoTour.rooms,
    })
    expect(officeHighlightTh?.cacheSlug).toBe('highlight-office-acoustic-fiber-th')
    expect(officeHighlightTh?.script).toMatch(/[\u0E00-\u0E7F]/)

    const thSchoolHighlight = resolveDemoAudioScript({
      roomKey: 'schools',
      lang: 'th',
      mode: 'narration',
      view: 'highlight:schools-k12-public',
      demoRooms: demoTour.rooms,
    })
    expect(thSchoolHighlight?.cacheSlug).toBe('highlight-schools-k12-public-th')
    expect(thSchoolHighlight?.script).toMatch(/[\u0E00-\u0E7F]/)

    const enFeatureHighlight = resolveDemoAudioScript({
      roomKey: 'features',
      lang: 'en',
      mode: 'narration',
      view: 'highlight:feat-solar-smart-home',
      demoRooms: demoTour.rooms,
    })
    expect(enFeatureHighlight?.cacheSlug).toBe('highlight-feat-solar-smart-home-en')
    expect(enFeatureHighlight?.script).toContain('Lutron')

    // New space names (including Remote Executive Office) & deep-dive labels localized across all 4 languages
    for (const lang of ['en', 'es', 'ja', 'th'] as const) {
      const strings = getPlayerStrings(lang)
      expect(strings.dock.deepDiveLabel.trim().length).toBeGreaterThan(2)
      expect(strings.demoRoomNames['room-office-demo']).toBeTruthy()
      expect(strings.demoRoomNames['room-features-demo']).toBeTruthy()
      expect(strings.demoRoomNames['room-neighborhood-demo']).toBeTruthy()
      expect(strings.demoRoomNames['room-schools-demo']).toBeTruthy()
    }

    // Strict Single-Channel Audio Arbitration prevents tour overview, room audio, agent video, and deep-dive audio from EVER playing over each other
    const playerSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/property-tours/InteractivePropertyPlayer.tsx'),
      'utf8'
    )
    expect(playerSrc).toContain('silenceAllVoiceChannels')
    expect(playerSrc).toContain('playbackTokenRef')
    expect(playerSrc).toContain('if (isOverlayAudioActive)')
    expect(playerSrc).toContain("silenceAllVoiceChannels('agentVideo')")
    expect(playerSrc).toContain("silenceAllVoiceChannels('guideAudio')")
    expect(playerSrc).toContain("silenceAllVoiceChannels('lifestyleAudio')")
    expect(playerSrc).toContain("if (errName === 'AbortError') return")
    // Verify <video ref={agentVideoRef}> never uses unguarded HTML autoPlay that overlaps room/overlay audio
    const agentVideoBlocks =
      playerSrc.match(/<video\s+ref=\{agentVideoRef\}[\s\S]*?\/>/g) || []
    expect(agentVideoBlocks.length).toBe(2)
    expect(playerSrc).toContain("silenceAllVoiceChannels('agentVideo')")
    for (const block of agentVideoBlocks) {
      expect(block).not.toMatch(/\bautoPlay\b/)
      expect(block).toContain('handleAgentVideoPlay')
    }

    // 1. Slow-motion alignment clamped at 70% minimum speed (0.7x) with zero looping (freezes final frame)
    expect(STAGE_VIDEO_MIN_PLAYBACK_RATE).toBe(0.7)
    expect(computeStageVideoPlaybackRate({ videoDurationSec: 8, targetDurationSec: 8 })).toBe(1)
    expect(computeStageVideoPlaybackRate({ videoDurationSec: 8, targetDurationSec: 10 })).toBe(0.8)
    // Required speed < 70% (e.g. 8s clip over 45s audio = 0.178x) clamps cleanly to 0.7x so video freezes on final frame instead of choppy playback or looping
    expect(computeStageVideoPlaybackRate({ videoDurationSec: 8, targetDurationSec: 45 })).toBe(0.7)

    // Stage motion <video> uses non-nulling bindStageVideoRef, NEVER uses raw autoPlay or loop, waits for audio onPlaying, and pauses in sync
    const stageVideoBlock =
      playerSrc.match(/<video\s+ref=\{bindStageVideoRef\(activeStageVideoKey\)\}[\s\S]*?\/>/)?.[0] || ''
    expect(stageVideoBlock).toContain('ref={bindStageVideoRef(activeStageVideoKey)}')
    expect(stageVideoBlock).toContain('data-stage-key={activeStageVideoKey}')
    expect(stageVideoBlock).not.toMatch(/\bloop\b/)
    expect(stageVideoBlock).not.toMatch(/\bautoPlay\b/)
    expect(playerSrc).toContain('computeStageVideoPlaybackRate')
    expect(playerSrc).toContain('isVoiceLoading')
    expect(playerSrc).toContain('shouldPlayStageMotion')
    expect(playerSrc).toContain('stageVideoRef.current?.pause()')
    expect(playerSrc).toContain('isDefaultOverviewVisual')
    expect(playerSrc).toContain('renderedVariantSets')
    expect(playerSrc).toContain('findBestVariantLocation')
    expect(playerSrc).toContain('key={activeStageVideoKey}')
    expect(playerSrc).toContain('data-track-key={activeGuideTrack.trackKey}')
    expect(playerSrc).toContain('upcomingOverviewClipUrls')
    expect(playerSrc).toContain('effectiveOverviewClipCount')

    // BUG-01: Compare slider strictly requires originalImageUrl !== resolved.imageUrl (no identical-photo or cross-room compare)
    expect(playerSrc).toContain('activePerspective.originalImageUrl !== resolved.imageUrl')
    const primarySuiteRoomCheck = demoTour.rooms.find((r) => r.id === 'room-primary-suite-demo')!
    const terraceRoomCheck = demoTour.rooms.find((r) => r.id === 'room-terrace-demo')!
    expect(primarySuiteRoomCheck.perspectives.N.originalImageUrl).not.toContain('great-room-n-original')
    expect(terraceRoomCheck.perspectives.N.originalImageUrl).not.toContain('great-room-n-original')

    // BUG-03: Feature Deep-Dives target exact visual Additions & Before/After Compare presets
    const greatRoomCheck = demoTour.rooms.find((r) => r.id === 'room-great-room-demo')!
    const kitchenRoomCheck = demoTour.rooms.find((r) => r.id === 'room-kitchen-demo')!
    expect(greatRoomCheck.highlights?.find((h) => h.id === 'gr-wine-addition')?.targetAddition).toBe('wine_cellar_bar')
    expect(kitchenRoomCheck.highlights?.find((h) => h.id === 'kitchen-remodel-roi')?.openCompare).toBe(true)
    expect(terraceRoomCheck.highlights?.find((h) => h.id === 'terrace-adu-concept')?.targetAddition).toBe('adu_casita')
    expect(terraceRoomCheck.highlights?.find((h) => h.id === 'terrace-outdoor-kitchen')?.targetAddition).toBe('outdoor_kitchen')

    // BUG-04 & BUG-07 & BUG-08: OG generateMetadata, Share button, deep-links, localized dock strings & mobile Features button
    const tourSlugPageSrc = fs.readFileSync(
      path.resolve(__dirname, '../app/tour/[slug]/page.tsx'),
      'utf8'
    )
    expect(tourSlugPageSrc).toContain('export async function generateMetadata')
    expect(tourSlugPageSrc).toContain('openGraph')
    expect(playerSrc).toContain('data-testid="tour-share-btn"')
    expect(playerSrc).toContain('strings.dock.loadingAudio')
    expect(playerSrc).toContain('strings.dock.autoLabel')
    expect(playerSrc).toContain('strings.dock.clipPrefix')
    for (const lang of ['en', 'es', 'ja', 'th'] as const) {
      const s = getPlayerStrings(lang)
      expect(s.dock.autoLabel.trim().length).toBeGreaterThan(0)
      expect(s.dock.loadingAudio.trim().length).toBeGreaterThan(3)
      expect(s.dock.shareLabel.trim().length).toBeGreaterThan(1)
    }

    // Everyday Property Accessibility (2-Bedroom Condo ~10-15 min -> Estate 60 min) across Landing, Storefront & /property-tours
    const landingImmersiveSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/landing/ImmersiveTourSpotlightSection.tsx'),
      'utf8'
    )
    const propertyToursPageSrc = fs.readFileSync(
      path.resolve(__dirname, '../app/property-tours/page.tsx'),
      'utf8'
    )
    expect(landingImmersiveSrc).toContain('2-Bedroom Condo')
    expect(landingImmersiveSrc).toContain('data-testid="landing-immersive-tour-proportional-tiers"')
    expect(propertyToursPageSrc).toContain('2-Bedroom Condo')

    // Local publisher stitches multi-part Agent Sync videos in a single-pass 24fps / 48kHz filter_complex concat (zero A/V priming drift)
    // and auto-optimizes oversized (>8 MB) MP4s for fast mobile streaming
    const publishSrc = fs.readFileSync(
      path.resolve(__dirname, '../../scripts/publish-tour-local-media.ts'),
      'utf8'
    )
    expect(publishSrc).toContain('aresample=48000:async=1:first_pts=0')
    expect(publishSrc).toContain('concat=n=${partFiles.length}:v=1:a=1[vout][aout]')
    expect(publishSrc).toContain("'-r',\n      '24'")
    expect(publishSrc).toContain('optimizeMp4ForWeb')
    expect(publishSrc).toContain('HEAVY_MP4_THRESHOLD_BYTES')

    // Cross-room visual/menu sync: selecting Live Events, Additions, or Styles from ANY room
    // resolves to the exact room + angle with a real matching visual/video!
    const cocktailFromOffice = findBestVariantLocation({
      rooms: demoTour.rooms,
      currentRoomId: 'room-office-demo',
      currentDirection: 'E',
      predicate: (v) => v.event === 'cocktail_party',
    })
    expect(cocktailFromOffice?.room.id).toBe('room-great-room-demo')
    expect(cocktailFromOffice?.direction).toBe('N')

    const dinnerFromSchools = findBestVariantLocation({
      rooms: demoTour.rooms,
      currentRoomId: 'room-schools-demo',
      currentDirection: 'N',
      predicate: (v) => v.event === 'private_dinner',
    })
    expect(dinnerFromSchools).not.toBeNull()
    const dinnerPersp = dinnerFromSchools!.room.perspectives[dinnerFromSchools!.direction]
    expect(dinnerPersp.variants.some((v) => v.event === 'private_dinner' && v.motionVideoUrl)).toBe(
      true
    )

    const outdoorKitchenFromOffice = findBestVariantLocation({
      rooms: demoTour.rooms,
      currentRoomId: 'room-office-demo',
      currentDirection: 'N',
      predicate: (v) => v.addition === 'outdoor_kitchen',
    })
    expect(outdoorKitchenFromOffice?.room.id).toBe('room-terrace-demo')
    expect(outdoorKitchenFromOffice?.direction).toBe('N')

    // Clean Single-Row Cinema Dock: replaces sprawling horizontal Spaces & Deep-Dive rails with Tour Menu + Space Stepper + single synchronized Play/Pause
    const html = renderToStaticMarkup(
      React.createElement(InteractivePropertyPlayer, {
        tour: demoTour,
        isEmbed: false,
        isPreview: false,
        embeddedInPage: true,
      })
    )
    expect(html).toContain('data-testid="tour-menu-trigger"')
    expect(html).toContain('data-testid="tour-space-stepper"')
    expect(html).toContain('data-testid="tour-features-trigger"')
    expect(html).toContain('data-testid="tour-auto-advance-btn"')
    expect(html).toContain('data-testid="tour-play-pause-btn"')
    expect(html).not.toContain('data-testid="room-deep-dive-rail"')

    // Perspective & scene mode narrations prefer studio CDN MP3s (`persp-*`, `view-*`) before on-demand TTS fallback
    const narrationSrc = fs.readFileSync(
      path.resolve(__dirname, '../lib/propertyTours/tourNarration.ts'),
      'utf8'
    )
    expect(narrationSrc).toContain('getOptionalDemoMediaUrl(`persp-${demoKey}-${direction.toLowerCase()}-${language}.mp3`)')
    expect(narrationSrc).toContain('getOptionalDemoMediaUrl(`view-original-${language}.mp3`)')
    expect(
      fs.existsSync(path.resolve(__dirname, '../../docs/IMMERSIVE_TOUR_STUDIO_AUDIO_SCRIPTS.md'))
    ).toBe(true)

    // Runtime TTS uses GCP-first stack (v6 cache: Gemini 2.5 Pro/Flash TTS -> Google Cloud Chirp3-HD BEFORE Edge TTS fallback, no ElevenLabs)
    const audioRouteSrc = fs.readFileSync(
      path.resolve(__dirname, '../app/api/property-tours/demo-audio/route.ts'),
      'utf8'
    )
    expect(audioRouteSrc).toContain('property-tours/media/demo/v6/')
    expect(audioRouteSrc).not.toContain('api.elevenlabs.io')
    expect(audioRouteSrc).toContain('gemini-2.5-pro-tts')
    expect(audioRouteSrc).toContain('synthesizeWithGoogleChirp3Hd')
    expect(audioRouteSrc).toContain('X-SceneFlow-TTS-Provider')
    const thStudioIdx = audioRouteSrc.indexOf("if (!mp3Buffer && lang === 'th')")
    const thGeminiIdx = audioRouteSrc.indexOf('synthesizeWithGeminiStudioTts', thStudioIdx)
    const edgeFallbackIdx = audioRouteSrc.lastIndexOf('synthesizeWithEdgeTts')
    expect(thStudioIdx).toBeGreaterThan(0)
    expect(thGeminiIdx).toBeGreaterThan(thStudioIdx)
    expect(edgeFallbackIdx).toBeGreaterThan(thGeminiIdx)

    // Unified content + GCP audio/video + Direct Kling (zero Fal / zero ElevenLabs) + reference-locked 360° plates script
    const scriptPath = path.resolve(__dirname, '../../scripts/generate-immersive-tour-content.ts')
    expect(fs.existsSync(scriptPath)).toBe(true)
    const scriptSrc = fs.readFileSync(scriptPath, 'utf8')
    expect(scriptSrc).toContain("'office'")
    expect(scriptSrc).toContain("'overview-clips'")
    expect(scriptSrc).toContain("'thai-audition'")
    expect(scriptSrc).toContain("'agent-sync'")
    expect(scriptSrc).not.toContain('@fal-ai/client')
    expect(scriptSrc).not.toContain('api.elevenlabs.io')
    expect(scriptSrc).toContain('runKlingLipSync')
    expect(scriptSrc).toContain('runKlingVideo')
    expect(scriptSrc).toContain("anchorMode: 'room-360'")
    expect(scriptSrc).toContain('rotate the camera 90 degrees to the right')
    expect(scriptSrc).toContain('generateVideoWithVeo')
    expect(scriptSrc).toContain('generateVertexImage')

    // Production script documents both existing-property (4 photos) and pre-construction (1 Base Anchor + 90° camera-relative rotations)
    const prodDocPath = path.resolve(__dirname, '../../docs/IMMERSIVE_TOUR_PRODUCTION_SCRIPT.md')
    expect(fs.existsSync(prodDocPath)).toBe(true)
    const prodDocSrc = fs.readFileSync(prodDocPath, 'utf8')
    expect(prodDocSrc).toContain('Workflow A — Existing Property')
    expect(prodDocSrc).toContain('Workflow B — Under Construction / AI Visualization')
    expect(prodDocSrc).toContain('Reference Image 1 = `plate-office-n.jpg`')
    expect(prodDocSrc).toContain('rotate the camera 90 degrees to the right')
    expect(prodDocSrc).toContain('rotate the camera 180 degrees directly opposite')
    expect(prodDocSrc).toContain('rotate the camera 90 degrees to the left')

    // TourStructuredMenu displays intuitive camera-relative angle badges (0°, 90° R, 180°, 90° L) in Spaces section
    const noop = () => {}
    const enStrings = getPlayerStrings('en')
    const spacesMenuHtml = renderToStaticMarkup(
      React.createElement(TourStructuredMenu, {
        open: true,
        activeSection: 'spaces',
        onSelectSection: noop,
        onClose: noop,
        onResetView: noop,
        isDesktopViewport: true,
        brandColor: '#06b6d4',
        strings: enStrings,
        rooms: demoTour.rooms,
        activeRoom: officeRoom,
        direction: 'N',
        getLocalizedRoomName: (r) => enStrings.demoRoomNames[r.id] || r.name,
        getLocalizedPerspectiveLabel: (r, d) =>
          (r && enStrings.demoPerspectiveLabels[r.id]?.[d]) || enStrings.compassFull[d],
        onSelectRoom: noop,
        onSelectDirection: noop,
        activeHighlightId: null,
        onSelectHighlight: noop,
        sceneMode: 'redesign',
        onSelectSceneMode: noop,
        availableStylePresets: [],
        availableEventPresets: [],
        availableAdditionPresets: [...PROPERTY_ADDITION_PRESETS],
        availableLightingPresets: [],
        selectedStyle: 'modern_coastal',
        selectedEvent: 'none',
        selectedAddition: 'none',
        selectedLighting: 'daylight',
        quickViewOriginal: false,
        onSelectStyle: noop,
        onSelectEvent: noop,
        onSelectAddition: noop,
        onSelectLighting: noop,
        canCompare: false,
        compareMode: false,
        onToggleCompare: noop,
        hasMotionVideo: false,
        preferMotion: true,
        onToggleMotion: noop,
        autoTourActive: false,
        onToggleAutoTour: noop,
        lifestyleMatches: getLocalizedBuyerLifestyleMatches('en'),
        buyerProfile: 'explorer',
        isLifestyleAudioPlaying: false,
        onApplyLifestyle: noop,
        onToggleLifestyleAudio: noop,
        onStartSmartIntro: noop,
        availableLanguages: [...PROPERTY_LANGUAGE_PRESETS],
        guideLanguage: 'en',
        onChangeLanguage: noop,
        displayUnit: 'usd_sqft',
        onChangeDisplayUnit: noop,
        guideMode: 'narration',
        onChangeGuideMode: noop,
        captionsEnabled: true,
        onToggleCaptions: noop,
        musicTracks: demoTour.musicTracks || [],
        selectedMusicId: 'none',
        onSelectMusicId: noop,
        musicPlaying: false,
        onToggleMusicPlaying: noop,
        musicVolume: 0.25,
        onChangeMusicVolume: noop,
        hasShareControls: false,
        onShare: noop,
        onOpenLead: noop,
      })
    )
    expect(spacesMenuHtml).toContain('360° · 1/4')
    expect(spacesMenuHtml).toContain('0°')
    expect(spacesMenuHtml).toContain('90° R')
    expect(spacesMenuHtml).toContain('180°')
    expect(spacesMenuHtml).toContain('90° L')
    expect(spacesMenuHtml).toContain('Remote Executive Office')
    expect(spacesMenuHtml).toContain('data-testid="tour-menu-deep-dives"')
    expect(spacesMenuHtml).toContain('Feature Deep-Dives')
  })
})

describe('4K Real Estate Production Workflow Presentation & Control Group Kit', () => {
  it('exposes /property-tours/workflow as a public route with complete 8-slide EN/ES/JA/TH localization and 4K assets on disk', () => {
    expect(isPublicRoute('/property-tours/workflow')).toBe(true)
    expect(WORKFLOW_PRESENTATION_SLIDES).toHaveLength(8)

    const publicDir = path.resolve(__dirname, '../../public')
    const langs = ['en', 'es', 'ja', 'th'] as const

    for (const lang of langs) {
      expect(WORKFLOW_DECK_UI_STRINGS[lang].pageTitle.length).toBeGreaterThan(10)
      expect(WORKFLOW_DECK_UI_STRINGS[lang].downloadPdf.length).toBeGreaterThan(5)
    }

    for (let i = 0; i < WORKFLOW_PRESENTATION_SLIDES.length; i++) {
      const slide = WORKFLOW_PRESENTATION_SLIDES[i]
      expect(slide.stepNumber).toBe(i + 1)
      expect(slide.image4kUrl).toBe(`/images/property-tours/workflow/slide-0${i + 1}-4k.webp`)
      expect(fs.existsSync(path.join(publicDir, slide.image4kUrl))).toBe(true)

      for (const lang of langs) {
        const loc = slide.locales[lang]
        expect(loc.stageTag.length).toBeGreaterThan(3)
        expect(loc.title.length).toBeGreaterThan(8)
        expect(loc.bullets).toHaveLength(3)
        expect(loc.script.length).toBeGreaterThan(80)
        expect(getWorkflowSlideAudioFilename(slide.stepNumber, lang)).toBe(
          `workflow-slide-0${i + 1}-${lang}.mp3`
        )
        const slideImgUrl = getWorkflowSlideImageUrl(slide, lang)
        expect(fs.existsSync(path.join(publicDir, slideImgUrl))).toBe(true)
        if (lang !== 'en') {
          // Ensure non-English locales never leak USD $29/$149/$8M strings
          expect(loc.title).not.toMatch(/\$29|\$149|\$8M/)
          expect(loc.subtitle).not.toMatch(/\$29|\$149|\$8M/)
          expect(loc.stageTag).not.toMatch(/\$29|\$149|\$8M/)
          for (const b of loc.bullets) {
            expect(b).not.toMatch(/\$29|\$149|\$8M/)
          }
        }
      }
    }
    expect(CURRENCY_LOCALIZED_SLIDE_STEPS).toEqual([1, 5])
  })

  it('renders RealEstateWorkflowPresentation cleanly with language-matched currencies across EN (USD), ES (MXN), JA (JPY), and TH (THB)', () => {
    const htmlEn = renderToStaticMarkup(
      React.createElement(RealEstateWorkflowPresentation, { initialLanguage: 'en' })
    )
    expect(htmlEn).toContain('data-testid="realestate-workflow-presentation"')
    expect(htmlEn).toContain('data-testid="workflow-slide-ken-burns"')
    expect(htmlEn).toContain('Studio Presenter Audio Active')
    expect(htmlEn).toContain('data-testid="workflow-lang-en"')
    expect(htmlEn).toContain('data-testid="workflow-lang-es"')
    expect(htmlEn).toContain('data-testid="workflow-lang-ja"')
    expect(htmlEn).toContain('data-testid="workflow-lang-th"')
    expect(htmlEn).toContain('USD ($)')
    expect(htmlEn).toContain('$29')
    expect(htmlEn).toContain('/images/property-tours/workflow/slide-01-4k.webp')
    expect(htmlEn).toContain('/docs/SceneFlow-Immersive-Tour-Real-Estate-Guide-EN-TH.pdf')
    expect(htmlEn).toContain('data-testid="workflow-control-group-feedback"')

    const htmlEs = renderToStaticMarkup(
      React.createElement(RealEstateWorkflowPresentation, { initialLanguage: 'es' })
    )
    expect(htmlEs).toContain('MXN (MX$)')
    expect(htmlEs).toContain('MX$547')
    expect(htmlEs).toContain('/images/property-tours/workflow/slide-01-4k-es.webp')
    expect(htmlEs).toContain('/tour/demo?lang=es')

    const htmlJa = renderToStaticMarkup(
      React.createElement(RealEstateWorkflowPresentation, { initialLanguage: 'ja' })
    )
    expect(htmlJa).toContain('JPY (¥)')
    expect(htmlJa).toContain('¥4,495')
    expect(htmlJa).toContain('/images/property-tours/workflow/slide-01-4k-ja.webp')
    expect(htmlJa).toContain('/tour/demo?lang=ja')

    const htmlTh = renderToStaticMarkup(
      React.createElement(RealEstateWorkflowPresentation, { initialLanguage: 'th' })
    )
    expect(htmlTh).toContain('data-testid="realestate-workflow-presentation"')
    expect(htmlTh).toContain('THB (฿)')
    expect(htmlTh).toContain('฿986')
    expect(htmlTh).toContain('คอนโด 2 ห้องนอน')
    expect(htmlTh).toContain('/images/property-tours/workflow/slide-01-4k-th.webp')
    expect(htmlTh).toContain('/tour/demo?lang=th')
  })

  it('keeps the exported 32 studio presenter scripts and both bilingual EN/TH PDFs synced on disk', () => {
    const repoRoot = path.resolve(__dirname, '../..')
    const scriptsPath = path.join(repoRoot, 'docs/REAL_ESTATE_WORKFLOW_PRESENTATION_SCRIPTS.md')
    const docsPdfPath = path.join(repoRoot, 'docs/SceneFlow-Immersive-Tour-Real-Estate-Guide-EN-TH.pdf')
    const publicPdfPath = path.join(
      repoRoot,
      'public/docs/SceneFlow-Immersive-Tour-Real-Estate-Guide-EN-TH.pdf'
    )

    expect(fs.existsSync(scriptsPath)).toBe(true)
    expect(fs.existsSync(docsPdfPath)).toBe(true)
    expect(fs.existsSync(publicPdfPath)).toBe(true)

    const scriptsSrc = fs.readFileSync(scriptsPath, 'utf8')
    expect(scriptsSrc).toContain('workflow-slide-01-en.mp3')
    expect(scriptsSrc).toContain('workflow-slide-08-th.mp3')
    expect(scriptsSrc).toContain('npm run tour:publish-local')

    // Ensure both PDF copies are identical and non-trivial (> 50 KB)
    const docsPdfStat = fs.statSync(docsPdfPath)
    const publicPdfStat = fs.statSync(publicPdfPath)
    expect(docsPdfStat.size).toBeGreaterThan(50_000)
    expect(docsPdfStat.size).toBe(publicPdfStat.size)

    // Verify all 32 4K workflow studio presenter MP3s + fixed Great Room E/W perspectives + ES/JA room narrations are published on CDN
    for (const s of WORKFLOW_PRESENTATION_SLIDES) {
      for (const l of ['en', 'es', 'ja', 'th'] as const) {
        expect(getOptionalDemoMediaUrl(getWorkflowSlideAudioFilename(s.stepNumber, l))).toMatch(
          /^https:\/\//
        )
      }
    }
    expect(getOptionalDemoMediaUrl('persp-great-room-e-en.mp3')).toMatch(/^https:\/\//)
    expect(getOptionalDemoMediaUrl('persp-great-room-w-en.mp3')).toMatch(/^https:\/\//)
    expect(getOptionalDemoMediaUrl('narration-features-es.mp3')).toMatch(/^https:\/\//)
    expect(getOptionalDemoMediaUrl('narration-schools-ja.mp3')).toMatch(/^https:\/\//)
    expect(getOptionalDemoMediaUrl('view-original-en.mp3')).toMatch(/^https:\/\//)
    expect(getOptionalDemoMediaUrl('highlight-gr-pocket-sliders-en.mp3')).toMatch(/^https:\/\//)
  })

  it('prevents Agent Sync audio mismatches, duplicate menu clutter, and unguarded media race conditions', () => {
    const rooms = buildSampleDemoRooms()
    expect(rooms).toHaveLength(9)
    for (const room of rooms) {
      for (const lang of ['en', 'es', 'ja', 'th'] as const) {
        const audioUrl = room.agentSyncByLanguage?.[lang]?.audioUrl || ''
        expect(audioUrl.length).toBeGreaterThan(0)
        // Must NEVER speak static narrator overview audio in Agent Sync fallback mode
        expect(audioUrl).not.toContain(`narration-${room.id}`)
        expect(audioUrl).not.toMatch(/\/narration-.*\.mp3$/)
        if (!audioUrl.includes(`agent-`)) {
          expect(audioUrl).toContain('mode=agent')
        }
      }
    }

    const noop = () => {}
    const enStrings = getPlayerStrings('en')
    const baseRoom = rooms[0]
    const baseMenuProps = {
      open: true,
      onSelectSection: noop,
      onClose: noop,
      onResetView: noop,
      isDesktopViewport: true,
      brandColor: '#06b6d4',
      strings: enStrings,
      rooms,
      activeRoom: baseRoom,
      direction: 'N' as const,
      getLocalizedRoomName: (r: (typeof rooms)[number]) => enStrings.demoRoomNames[r.id] || r.name,
      getLocalizedPerspectiveLabel: (r: (typeof rooms)[number] | null, d: 'N' | 'E' | 'S' | 'W') =>
        (r && enStrings.demoPerspectiveLabels[r.id]?.[d]) || enStrings.compassFull[d],
      onSelectRoom: noop,
      onSelectDirection: noop,
      activeHighlightId: null,
      onSelectHighlight: noop,
      sceneMode: 'redesign' as const,
      onSelectSceneMode: noop,
      availableStylePresets: [],
      availableEventPresets: [],
      availableAdditionPresets: [...PROPERTY_ADDITION_PRESETS],
      availableLightingPresets: [...PROPERTY_LIGHTING_PRESETS],
      selectedStyle: 'modern_coastal' as const,
      selectedEvent: 'none' as const,
      selectedAddition: 'none' as const,
      selectedLighting: 'daylight' as const,
      quickViewOriginal: false,
      onSelectStyle: noop,
      onSelectEvent: noop,
      onSelectAddition: noop,
      onSelectLighting: noop,
      canCompare: true,
      compareMode: false,
      onToggleCompare: noop,
      hasMotionVideo: true,
      preferMotion: true,
      onToggleMotion: noop,
      autoTourActive: false,
      onToggleAutoTour: noop,
      lifestyleMatches: getLocalizedBuyerLifestyleMatches('en'),
      buyerProfile: 'explorer' as const,
      isLifestyleAudioPlaying: false,
      onApplyLifestyle: noop,
      onToggleLifestyleAudio: noop,
      onStartSmartIntro: noop,
      availableLanguages: [...PROPERTY_LANGUAGE_PRESETS],
      guideLanguage: 'en' as const,
      onChangeLanguage: noop,
      displayUnit: 'usd_sqft' as const,
      onChangeDisplayUnit: noop,
      guideMode: 'agent_sync' as const,
      onChangeGuideMode: noop,
      captionsEnabled: true,
      onToggleCaptions: noop,
      musicTracks: [],
      selectedMusicId: 'none',
      onSelectMusicId: noop,
      musicPlaying: false,
      onToggleMusicPlaying: noop,
      musicVolume: 0.25,
      onChangeMusicVolume: noop,
      hasShareControls: false,
      onShare: noop,
      onOpenLead: noop,
    }

    // Spaces tab omits the duplicate Auto-Tour banner already present in bottom Cinema Dock
    const spacesHtml = renderToStaticMarkup(
      React.createElement(TourStructuredMenu, { ...baseMenuProps, activeSection: 'spaces' })
    )
    expect(spacesHtml).not.toContain(enStrings.menuGroups.guidedAutoTour)

    // Scenes tab keeps Motion toggle while omitting duplicate Compare / Auto-Tour buttons
    const scenesHtml = renderToStaticMarkup(
      React.createElement(TourStructuredMenu, { ...baseMenuProps, activeSection: 'scenes' })
    )
    expect(scenesHtml).toContain(enStrings.stage.motion)
    expect(scenesHtml).not.toContain(enStrings.menuGroups.guidedAutoTour)

    // InteractivePropertyPlayer synchronizes stage motion on canPlay, guards track identity, and preloads multiple clips
    const playerSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/property-tours/InteractivePropertyPlayer.tsx'),
      'utf8'
    )
    expect(playerSrc).toContain('isCurrentGuideMediaTarget')
    expect(playerSrc).toContain('syncOverviewClockOnMediaStart')
    expect(playerSrc).toContain('upcomingOverviewClipUrls')
    expect(playerSrc).toContain('onCanPlay={(e) => {')
    expect(playerSrc).toContain('vid.readyState >= 3')

    const scriptSrc = fs.readFileSync(
      path.resolve(__dirname, '../../scripts/generate-immersive-tour-content.ts'),
      'utf8'
    )
    expect(scriptSrc).toContain("'bespoke-upgrades'")
    expect(scriptSrc).toContain('plate-primary-suite-s.jpg')
    expect(scriptSrc).toContain('clip-terrace-addition-outdoor_kitchen.mp4')

    const longThaiSample =
      'ยินดีต้อนรับสู่โถงรับแขกวิวมหาสมุทร หัวใจหลักของคฤหาสน์หลังนี้ เริ่มจากทิศเหนือ ประตูกระจกบานเลื่อนฟลีตวูดระบบไฟฟ้าสูงกว่าสี่เมตรสามารถเลื่อนเก็บซ่อนเข้าผนังได้ทั้งหมด เปิดพื้นที่รับแขกเชื่อมต่อระเบียงสระอินฟินิตี้และเส้นขอบฟ้ามหาสมุทรแบบไร้รอยต่อ แพนสู่ทิศตะวันออกพบเตาผิงหินไลม์สโตนฝรั่งเศสสูงจรดเพดาน'
    const chunks = splitTextForChirp3(longThaiSample, 180)
    expect(chunks.length).toBeGreaterThanOrEqual(2)
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(180)
    }
  })
})

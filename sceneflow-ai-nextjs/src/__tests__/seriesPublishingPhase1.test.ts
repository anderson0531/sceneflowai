import { describe, expect, it } from 'vitest'
import {
  buildDefaultPlaylistsForTaxonomy,
  buildPublicSeriesJoinResolution,
  buildSeriesEpisodeNavigationContext,
  buildSeriesJoinUrl,
  createDefaultSeriesPublishingConfig,
  generateSeriesJoinCode,
  getSeriesPublishingConfig,
  mergeSeriesPublishingConfig,
  normalizeSeriesJoinCode,
  resolveEpisodeChaptersFromProjectMetadata,
} from '@/lib/series/seriesPublishing'
import {
  assembleSeriesDescriptionBlock,
  buildFallbackMetadata,
  formatYouTubeChapters,
  refreshSeriesDescriptionBlock,
  stripSeriesManagedBlock,
} from '@/lib/publish/youtubeMetadataGenerator'
import type { SeriesEpisodeBlueprint } from '@/models/Series'

describe('Phase 1 — Series Publishing, Multi-Playlist & Join Code Helpers', () => {
  it('normalizes and generates human-friendly Series Join Codes', () => {
    expect(normalizeSeriesJoinCode('  anderson 4821! ')).toBe('ANDERSON-4821')
    expect(normalizeSeriesJoinCode('--smith__99--')).toBe('SMITH-99')
    expect(normalizeSeriesJoinCode('')).toBe('')

    const generated = generateSeriesJoinCode('The Anderson Family Stories')
    expect(generated).toMatch(/^ANDERSON-[A-Z2-9]{4}$/)

    const fallback = generateSeriesJoinCode('The Family')
    expect(fallback).toMatch(/^[A-Z0-9]+-[A-Z2-9]{4}$/)
  })

  it('builds structured multi-playlist presets for family_branch and time_period taxonomies', () => {
    const branchLists = buildDefaultPlaylistsForTaxonomy(
      'The Anderson Family',
      'family_branch',
      'unlisted'
    )
    expect(branchLists.map((p) => p.key)).toEqual([
      'all_chapters',
      'grandparents',
      'parents',
      'aunts_uncles',
      'siblings_cousins',
      'celebrations_tributes',
    ])
    expect(branchLists[0].category).toBe('master')
    expect(branchLists.every((p) => p.privacyStatus === 'unlisted')).toBe(true)

    const eraLists = buildDefaultPlaylistsForTaxonomy(
      'The Anderson Family',
      'time_period',
      'unlisted'
    )
    expect(eraLists.map((p) => p.key)).toEqual([
      'all_chapters',
      'era_1930s_1950s',
      'era_1960s_1970s',
      'era_1980s_1990s',
      'era_2000s_present',
    ])
  })

  it('preserves already-provisioned YouTube playlist IDs when switching taxonomy presets', () => {
    const initial = createDefaultSeriesPublishingConfig('Anderson Legacy', 'family_legacy')
    initial.youtube.playlists[0].youtubePlaylistId = 'PL_MASTER_123'
    initial.youtube.playlists[0].youtubePlaylistUrl =
      'https://www.youtube.com/playlist?list=PL_MASTER_123'

    const switched = mergeSeriesPublishingConfig(initial, {
      applyTaxonomyPreset: 'time_period',
      seriesTitle: 'Anderson Legacy',
    })

    expect(switched.youtube.taxonomy).toBe('time_period')
    const master = switched.youtube.playlists.find((p) => p.key === 'all_chapters')
    expect(master?.youtubePlaylistId).toBe('PL_MASTER_123')
    expect(master?.youtubePlaylistUrl).toBe('https://www.youtube.com/playlist?list=PL_MASTER_123')
  })

  it('formats YouTube chapter timestamps strictly according to YouTube rules', () => {
    // Fewer than 3 chapters -> omitted
    expect(
      formatYouTubeChapters([
        { startSec: 0, label: 'Intro' },
        { startSec: 45, label: 'Ending' },
      ])
    ).toEqual([])

    // Spacing < 10s filtered out, first chapter normalized to 00:00, > 1hr formatted H:MM:SS
    const formatted = formatYouTubeChapters([
      { startSec: 3, label: 'Opening <Harbor>' },
      { startSec: 8, label: 'Too Close To First' },
      { startSec: 95, label: 'First Home on Maple Street' },
      { startSec: 3665, label: 'Letters to Grandchildren' },
    ])
    expect(formatted).toEqual([
      '00:00 Opening ‹Harbor›',
      '01:35 First Home on Maple Street',
      '1:01:05 Letters to Grandchildren',
    ])
  })

  it('extracts deterministic episode chapters from project metadata scenes and segment durations', () => {
    const projectMetadata = {
      visionPhase: {
        script: {
          scenes: [
            { id: 'sc-1', heading: 'INT. GRANDMA KITCHEN - DAY' },
            { id: 'sc-2', heading: 'EXT. HARBOR PIER - DUSK' },
            { id: 'sc-3', title: 'Closing Dedication' },
          ],
        },
        sceneProductionState: {
          'sc-1': { segments: [{ actualDuration: 24 }, { actualDuration: 16 }] },
          'sc-2': { segments: [{ duration: 50 }] },
          'sc-3': { segments: [{ startTime: 0, endTime: 35 }] },
        },
      },
    }

    const chapters = resolveEpisodeChaptersFromProjectMetadata(projectMetadata)
    expect(chapters).toEqual([
      { startSec: 0, label: 'GRANDMA KITCHEN' },
      { startSec: 40, label: 'HARBOR PIER' },
      { startSec: 90, label: 'Closing Dedication' },
    ])
    expect(formatYouTubeChapters(chapters)).toEqual([
      '00:00 GRANDMA KITCHEN',
      '00:40 HARBOR PIER',
      '01:30 Closing Dedication',
    ])
  })

  it('builds family_legacy metadata with chapters, multi-playlists, Join Code, and warm non-clickbait tone', () => {
    const episodes: SeriesEpisodeBlueprint[] = [
      {
        id: 'ep-1',
        episodeNumber: 1,
        title: "Grandad's Air Force Years",
        logline: 'Ray remembers flying C-130s in 1968.',
        synopsis: 'Ray shares his favorite memories from his service years.',
        beats: [],
        characters: [],
        status: 'completed',
      },
      {
        id: 'ep-2',
        episodeNumber: 2,
        title: "Aunt Linda's First Bakery",
        logline: 'Linda opens the corner bakery in 1979.',
        synopsis: 'Linda recounts opening the family bakery.',
        beats: [],
        characters: [],
        status: 'completed',
      },
    ]

    const publishing = createDefaultSeriesPublishingConfig(
      'The Anderson Family Stories',
      'family_legacy'
    )
    publishing.dedicationFooter = 'Dedicated with love to our grandchildren.'
    publishing.branding = { studioName: 'LifeFocus Stories' }
    publishing.joinCode = {
      code: 'ANDERSON-4821',
      enabled: true,
      studioIntakeToken: 'lifefocus-family',
    }
    publishing.youtube.playlists[0].youtubePlaylistId = 'PL_ALL'
    publishing.youtube.playlists[0].youtubePlaylistUrl =
      'https://www.youtube.com/playlist?list=PL_ALL'
    publishing.youtube.playlists[1].youtubePlaylistId = 'PL_GP'
    publishing.youtube.playlists[1].youtubePlaylistUrl =
      'https://www.youtube.com/playlist?list=PL_GP'
    publishing.episodes['ep-1'] = {
      episodeId: 'ep-1',
      episodeNumber: 1,
      publishedToPremierePage: true,
      assignedPlaylistKeys: ['all_chapters', 'grandparents'],
      youtube: {
        videoId: 'yt-ep-1',
        videoUrl: 'https://www.youtube.com/watch?v=yt-ep-1',
        privacyStatus: 'unlisted',
        publishedBy: 'steward_handoff',
        publishedAt: '2026-12-01T00:00:00Z',
      },
    }
    publishing.episodes['ep-2'] = {
      episodeId: 'ep-2',
      episodeNumber: 2,
      publishedToPremierePage: true,
      youtube: {
        videoId: 'yt-ep-2',
        videoUrl: 'https://www.youtube.com/watch?v=yt-ep-2',
        privacyStatus: 'unlisted',
        publishedBy: 'steward_handoff',
        publishedAt: '2026-12-02T00:00:00Z',
      },
    }

    const ctx = buildSeriesEpisodeNavigationContext({
      seriesTitle: 'The Anderson Family Stories',
      metadata: { shareToken: 'tok-abc', publishing },
      episodeBlueprints: episodes,
      episodeId: 'ep-1',
      chapters: [
        { startSec: 0, label: 'Growing Up in Ohio' },
        { startSec: 65, label: 'Joining the Air Force' },
        { startSec: 180, label: 'Coming Home to Grandma' },
      ],
      appOrigin: 'https://stories.lifefocus.com',
    })

    expect(ctx).not.toBeNull()
    expect(ctx?.nextEpisode?.url).toBe('https://www.youtube.com/watch?v=yt-ep-2')
    expect(ctx?.joinUrl).toBe(
      'https://stories.lifefocus.com/intake/lifefocus-family?seriesCode=ANDERSON-4821'
    )
    expect(ctx?.playlists?.length).toBe(2)

    const meta = buildFallbackMetadata({
      projectTitle: "Grandad's Air Force Years",
      synopsis: 'Ray shares his favorite memories from his service years.',
      locale: 'en',
      seriesContext: ctx!,
    })

    expect(meta.description).toContain('00:00 Growing Up in Ohio')
    expect(meta.description).toContain('01:05 Joining the Air Force')
    expect(meta.description).toContain('Next Episode (Ep. 2 — Aunt Linda\'s First Bakery): https://www.youtube.com/watch?v=yt-ep-2')
    expect(meta.description).toContain('Series Code: ANDERSON-4821')
    expect(meta.description).toContain('Dedicated with love to our grandchildren.')
    // family_legacy suppresses promotional SceneFlow CTA footer
    expect(meta.description).not.toContain('Created with SceneFlow Studio')
    expect(meta.socialPostCopy).toContain('ANDERSON-4821')
    expect(meta.tiktokCaption).toContain('#LegacyFilm')

    // Backfilling refreshes the managed Series block cleanly without duplicating dividers
    const refreshed = refreshSeriesDescriptionBlock(meta.description, {
      ...ctx!,
      nextEpisode: {
        episodeNumber: 2,
        title: "Aunt Linda's First Bakery (Updated)",
        url: 'https://www.youtube.com/watch?v=yt-ep-2-v2',
      },
    })
    expect(refreshed).toContain('https://www.youtube.com/watch?v=yt-ep-2-v2')
    expect(refreshed).not.toContain('https://www.youtube.com/watch?v=yt-ep-2\n')
    expect(stripSeriesManagedBlock(refreshed)).toBe(
      'Ray shares his favorite memories from his service years.'
    )
    expect(assembleSeriesDescriptionBlock(ctx!).includes('Playlist (')).toBe(true)
  })

  it('resolves public Series Join Codes safely without leaking private fields', () => {
    const publishing = createDefaultSeriesPublishingConfig('The Anderson Family', 'family_legacy')
    publishing.branding = { studioName: 'LifeFocus Stories', accentColor: '#0ea5e9' }
    publishing.joinCode = {
      code: 'ANDERSON-4821',
      enabled: true,
      studioIntakeToken: 'lifefocus-token',
    }

    const dto = buildPublicSeriesJoinResolution({
      seriesTitle: 'The Anderson Family',
      metadata: { shareToken: 'share-123', publishing },
      appOrigin: 'https://stories.lifefocus.com',
    })

    expect(dto).toEqual({
      code: 'ANDERSON-4821',
      seriesTitle: 'The Anderson Family',
      mode: 'family_legacy',
      studioName: 'LifeFocus Stories',
      logoUrl: undefined,
      accentColor: '#0ea5e9',
      customCtaText: undefined,
      studioIntakeToken: 'lifefocus-token',
      intakeUrl: 'https://stories.lifefocus.com/intake/lifefocus-token?seriesCode=ANDERSON-4821',
      premiereHubUrl: 'https://stories.lifefocus.com/s/series/share-123',
      playlists: publishing.youtube.playlists.map((p) => ({
        key: p.key,
        label: p.label,
        category: p.category,
      })),
    })

    // Disabled join code resolves to null
    publishing.joinCode.enabled = false
    expect(
      buildPublicSeriesJoinResolution({
        seriesTitle: 'The Anderson Family',
        metadata: { publishing },
      })
    ).toBeNull()

    // Fallback join URL when no studioIntakeToken is set
    expect(buildSeriesJoinUrl('anderson 4821', { appOrigin: 'https://sceneflowai.studio' })).toBe(
      'https://sceneflowai.studio/join/ANDERSON-4821'
    )

    // Safe default config extraction on legacy Series rows without publishing metadata
    const legacyCfg = getSeriesPublishingConfig({}, 'Legacy Show')
    expect(legacyCfg.mode).toBe('creator_public')
    expect(legacyCfg.youtube.playlists[0].key).toBe('all_chapters')
  })
})

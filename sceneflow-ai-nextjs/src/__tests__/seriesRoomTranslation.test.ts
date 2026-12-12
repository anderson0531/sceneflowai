import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import { classifyField } from '@/i18n/content/fieldRegistry'
import {
  applySeriesTranslations,
  buildSeriesDisplayFields,
} from '@/i18n/content/buildSeriesDisplayFields'
import type { FieldTranslation } from '@/i18n/content/useContentTranslation'
import type { SeriesResponse } from '@/types/series'

const ROOT = path.resolve(__dirname, '../..')

const sampleSeries: SeriesResponse = {
  id: 'series-1',
  userId: 'user-1',
  title: 'The Callahan Matrix',
  logline: 'An engineer uncovers a hidden resonance grid.',
  genre: 'Sci-Fi Thriller',
  status: 'active',
  maxEpisodes: 10,
  episodeCount: 2,
  startedCount: 1,
  completedCount: 0,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
  productionBible: {
    logline: 'An engineer uncovers a hidden resonance grid.',
    synopsis: 'When power stations blink in sequence, Maya traces the signal.',
    setting: 'A rain-slicked Pacific port city',
    timeframe: 'Near future, 2034',
    protagonist: {
      name: 'Maya Chen',
      goal: 'Expose the syndicate before the city blacks out',
      flaw: 'Refuses to ask for help',
    },
    antagonistConflict: {
      type: 'organization',
      description: 'The Helix Board controls the municipal power ledger.',
    },
    toneGuidelines: 'Tense, grounded techno-thriller',
    visualGuidelines: 'Wet asphalt reflections and cyan sodium light',
    audioGuidelines: 'Sub-bass hum beneath sparse acoustic piano',
    consistencyRules: ['Never reveal the ledger key before Episode 4'],
    worldBuildingNotes: ['Power credits double as transit passes'],
    characters: [
      {
        id: 'char-1',
        name: 'Maya Chen',
        role: 'protagonist',
        description: 'Grid telemetry architect',
        appearance: 'Short black hair, utility jacket',
        backstory: 'Former municipal inspector',
        personality: 'Methodical and relentless',
        lockedPromptTokens: ['short black hair', 'navy utility jacket'],
      },
    ],
    locations: [
      {
        id: 'loc-1',
        name: 'Substation 9',
        description: 'Cavernous turbine hall beneath the docks',
        visualDescription: 'Industrial concrete hall with overhead gantry',
      },
    ],
    props: [
      {
        id: 'prop-1',
        name: 'Brass Keycard',
        description: 'An etched override key from 1998',
      },
    ],
    keyEvents: [
      {
        id: 'ev-1',
        episodeNumber: 1,
        description: 'The eastern sector drops offline for 14 seconds.',
      },
    ],
    storyThreads: [
      {
        id: 'th-1',
        name: 'The Ghost Load',
        description: 'Unaccounted megawatts siphoned every midnight.',
        status: 'active',
        introducedInEpisode: 1,
      },
    ],
  },
  episodeBlueprints: [
    {
      id: 'ep-1',
      episodeNumber: 1,
      title: 'First Blink',
      logline: 'Maya spots an impossible load spike.',
      synopsis: 'During a storm shift, telemetry logs reveal a ghost substation.',
      episodeHook: 'The override door opens from the inside.',
      previousEpisodeRecap: undefined,
      status: 'in_progress',
      beats: [
        {
          beatNumber: 1,
          title: 'Midnight Alarm',
          description: 'Breakers trip across Pier 4.',
          act: 1,
        },
      ],
      plotDevelopments: ['Maya copies the raw telemetry dump'],
    },
    {
      id: 'ep-2',
      episodeNumber: 2,
      title: 'Cold Ledger',
      logline: 'The audit trail leads to the harbor.',
      synopsis: 'Maya infiltrates the archive vault.',
      episodeHook: 'Her own badge is listed as revoked.',
      previousEpisodeRecap: 'Maya saw the override door open from inside.',
      status: 'blueprint',
      beats: [
        {
          beatNumber: 1,
          title: 'Vault Entry',
          description: 'Rain masks the sensor sweep.',
          act: 1,
        },
      ],
    },
  ],
}

describe('Series Room translation helpers', () => {
  it('classifies every extracted Series display field as display in fieldRegistry', () => {
    const fields = buildSeriesDisplayFields(sampleSeries, 'ep-2')
    const paths = Object.keys(fields)
    expect(paths.length).toBeGreaterThan(20)

    for (const fieldPath of paths) {
      expect(classifyField(fieldPath), `path "${fieldPath}" must be display`).toBe('display')
    }

    // Active episode gets detailed beats/synopsis; non-active keeps title/logline
    expect(fields['episode_blueprints.0.title']).toBe('First Blink')
    expect(fields['episode_blueprints.0.synopsis']).toBeUndefined()
    expect(fields['episode_blueprints.1.title']).toBe('Cold Ledger')
    expect(fields['episode_blueprints.1.synopsis']).toBe('Maya infiltrates the archive vault.')
    expect(fields['episode_blueprints.1.previousEpisodeRecap']).toBe(
      'Maya saw the override door open from inside.'
    )
    expect(fields['episode_blueprints.1.beats.0.title']).toBe('Vault Entry')
  })

  it('applies translations without mutating proper names, IDs, or machine prompt fields', () => {
    const fields = buildSeriesDisplayFields(sampleSeries, 'ep-1')
    const resolve = (fieldPath: string): FieldTranslation => {
      const src = fields[fieldPath] ?? ''
      return {
        text: src ? `[th] ${src}` : '',
        state: src ? 'machine' : 'source',
        kind: classifyField(fieldPath),
        isLoading: false,
      }
    }

    const localized = applySeriesTranslations(sampleSeries, resolve)
    expect(localized.title).toBe('[th] The Callahan Matrix')
    expect(localized.genre).toBe('[th] Sci-Fi Thriller')
    expect(localized.productionBible?.synopsis).toBe(
      '[th] When power stations blink in sequence, Maya traces the signal.'
    )
    expect(localized.productionBible?.timeframe).toBe('[th] Near future, 2034')
    expect(localized.productionBible?.protagonist?.name).toBe('Maya Chen')
    expect(localized.productionBible?.protagonist?.goal).toBe(
      '[th] Expose the syndicate before the city blacks out'
    )
    expect(localized.productionBible?.characters?.[0]?.name).toBe('Maya Chen')
    expect(localized.productionBible?.characters?.[0]?.lockedPromptTokens).toEqual([
      'short black hair',
      'navy utility jacket',
    ])
    expect(localized.productionBible?.characters?.[0]?.description).toBe(
      '[th] Grid telemetry architect'
    )
    expect(localized.productionBible?.locations?.[0]?.visualDescription).toBe(
      'Industrial concrete hall with overhead gantry'
    )
    expect(localized.episodeBlueprints[0]?.title).toBe('[th] First Blink')
    expect(localized.episodeBlueprints[0]?.beats[0]?.title).toBe('[th] Midnight Alarm')
  })

  it('wires useContentTranslation and useTranslations before early returns in SeriesStudioPage', () => {
    const src = readFileSync(
      path.join(ROOT, 'src/app/dashboard/series/[seriesId]/page.tsx'),
      'utf8'
    )
    const contentHookIdx = src.indexOf('useContentTranslation(')
    const loadingReturnIdx = src.indexOf('if (isLoading)')
    expect(contentHookIdx).toBeGreaterThan(-1)
    expect(loadingReturnIdx).toBeGreaterThan(contentHookIdx)
    expect(src).toContain("useTranslations('series.studio')")
    expect(src).toContain("useTranslations('series.detail')")
    expect(src).toContain("useTranslations('series.fields')")
    expect(src).toContain('applySeriesTranslations')
  })
})

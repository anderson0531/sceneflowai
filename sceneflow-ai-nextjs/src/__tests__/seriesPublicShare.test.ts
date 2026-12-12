import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import {
  buildPublicSeriesShare,
  buildSeriesShareVoiceDirection,
  seriesShareNarrationText,
} from '@/lib/series/publicShare'
import {
  applySeriesShareTranslations,
  collectSeriesShareTranslatableStrings,
  normalizeSeriesShareLanguage,
} from '@/lib/series/useShareSeriesTranslation'
import { chunkNarrationText, narrationByteLength } from '@/lib/blueprint/narrationChunks'

const ROOT = path.resolve(__dirname, '../..')

describe('public series share', () => {
  const share = buildPublicSeriesShare({
    title: 'The White City',
    logline: 'A current under the city.',
    genre: 'Drama',
    bible: {
      synopsis: 'The city keeps its own time.',
      setting: 'A coastal capital',
      protagonist: { name: 'Mara', goal: 'Keep the current from rising', characterId: 'secret' },
      characters: [
        { name: 'Mara', role: 'protagonist', description: 'Harbor engineer', voiceId: 'hidden' },
      ],
    },
    episodes: [
      {
        id: 'ep-1',
        episodeNumber: 2,
        title: 'Second tide',
        logline: 'The lock fails.',
        synopsis: 'Water reaches the square.',
        episodeHook: 'The gate stays open.',
        projectId: 'project-secret',
        beats: [{ beatNumber: 1, title: 'Dawn', description: 'The harbor is quiet.', act: 1 }],
      },
      { episodeNumber: 1, title: 'First light', logline: 'She finds the map.' },
    ],
  })

  it('keeps episodes in order and drops private fields', () => {
    expect(share.episodes.map((episode) => episode.episodeNumber)).toEqual([1, 2])
    expect(share.episodes[1]?.hook).toBe('The gate stays open.')
    expect(JSON.stringify(share)).not.toContain('project-secret')
    expect(JSON.stringify(share)).not.toContain('hidden')
    expect(JSON.stringify(share)).not.toContain('characterId')
  })

  it('speaks the overview and one episode from the share, not caller text', () => {
    expect(seriesShareNarrationText(share, 'overview')).toContain('The city keeps its own time.')
    expect(seriesShareNarrationText(share, 'overview')).toContain('Mara')
    expect(seriesShareNarrationText(share, 'episode', 2)).toContain('Second tide')
    expect(seriesShareNarrationText(share, 'episode', 2)).toContain('The gate stays open.')
    expect(seriesShareNarrationText(share, 'episode', 9)).toBe('')
    expect(seriesShareNarrationText(share, 'cast')).toContain('Mara')
    expect(seriesShareNarrationText(share, 'cast')).toContain('Harbor engineer')
  })

  it('builds multilingual narration on the server from the series record', () => {
    const route = readFileSync(
      path.join(ROOT, 'src/app/api/series/share/[token]/narration/route.ts'),
      'utf8'
    )
    expect(route).toContain('seriesShareNarrationText')
    expect(route).toContain('translateBlueprintNarration')
    expect(route).toContain('resolveGeminiTtsLanguageCode(requestedLanguage)')
    expect(route).toContain('buildBlueprintNarrationPromptParts')
    expect(route).toContain('buildSeriesShareVoiceDirection')
    expect(route).not.toContain('body.text')
    expect(route).toContain('findCachedNarrationAudio')

    expect(buildSeriesShareVoiceDirection(share, 'overview')).toContain('Drama')
    expect(buildSeriesShareVoiceDirection(share, 'episode')).toContain('storyteller')
    expect(buildSeriesShareVoiceDirection(share, 'cast')).toContain('ensemble')
  })

  it('normalizes languages and translates visible text without mutating URLs or numbers', () => {
    expect(normalizeSeriesShareLanguage('en-US')).toBe('en')
    expect(normalizeSeriesShareLanguage('cmn-CN')).toBe('zh')
    expect(normalizeSeriesShareLanguage('ar-EG')).toBe('ar')
    expect(normalizeSeriesShareLanguage('es-MX')).toBe('es')

    const strings = collectSeriesShareTranslatableStrings(share)
    expect(strings).toContain('The White City')
    expect(strings).toContain('Second tide')
    expect(strings).toContain('Harbor engineer')
    expect(strings).toContain('The gate stays open.')

    const translated = applySeriesShareTranslations(share, (raw) => `[es] ${raw}`)
    expect(translated.title).toBe('[es] The White City')
    expect(translated.episodes[1]?.title).toBe('[es] Second tide')
    expect(translated.episodes[1]?.episodeNumber).toBe(2)
    expect(translated.episodes[1]?.beats[0]?.beatNumber).toBe(1)
    expect(translated.episodes[1]?.beats[0]?.act).toBe(1)
    expect(translated.characters[0]?.description).toBe('[es] Harbor engineer')
  })

  it('wires multilingual text and audio controls into SeriesShareView', () => {
    const view = readFileSync(
      path.join(ROOT, 'src/components/series/SeriesShareView.tsx'),
      'utf8'
    )
    expect(view).toContain('BlueprintShareLanguageControls')
    expect(view).toContain('useShareSeriesTranslation')
    expect(view).toContain('JSON.stringify({ section, episodeNumber, language })')
    expect(view).toContain('dir={dir}')
  })

  it('chunks long Thai narration cleanly within 1400 UTF-8 bytes and configures 180s timeout', () => {
    const thaiClause = 'ความลับใต้เมืองใหญ่กำลังจะถูกเปิดเผยในคืนนี้ '
    const longThai = thaiClause.repeat(60)
    expect(narrationByteLength(longThai)).toBeGreaterThan(5000)

    const chunks = chunkNarrationText(longThai, 1400)
    expect(chunks.length).toBeGreaterThan(3)
    for (const chunk of chunks) {
      expect(narrationByteLength(chunk)).toBeLessThanOrEqual(1400)
      expect(chunk.length).toBeGreaterThan(0)
    }

    const route = readFileSync(
      path.join(ROOT, 'src/app/api/series/share/[token]/narration/route.ts'),
      'utf8'
    )
    expect(route).toContain('export const maxDuration = 180')
    expect(route).toContain('SERIES_SHARE_CHUNK_BYTES = 1400')
    expect(route).toContain('Promise.all')

    const vercelConfig = JSON.parse(readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')) as {
      functions?: Record<string, { maxDuration?: number }>
    }
    expect(
      vercelConfig.functions?.['src/app/api/series/share/[token]/narration/route.ts']?.maxDuration
    ).toBe(180)
  })
})

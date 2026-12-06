/**
 * Episode brief sent as the Blueprint generation input.
 * Continuity, rules, and the reference library travel in the continuity
 * block, so this brief stays focused on the episode story and its place in the season arc.
 */

import type {
  SeriesEpisodeBlueprint,
  SeriesSeason,
  SeriesStorylineMode,
} from '@/types/series'
import { getSeasonEpisodeNeighbors, resolveSeriesStorylineMode } from '@/lib/series/seasons'

export function resolveSeriesTone(bible: {
  toneGuidelines?: string
  aesthetic?: { mood?: string }
} | null | undefined): string | undefined {
  const tone = bible?.toneGuidelines?.trim()
  if (tone) return tone
  const mood = bible?.aesthetic?.mood?.trim()
  return mood || undefined
}

export interface EpisodeBlueprintBriefOptions {
  allEpisodes?: SeriesEpisodeBlueprint[]
  season?: SeriesSeason
  storylineMode?: SeriesStorylineMode
}

export function buildEpisodeBlueprintBrief(
  episode: {
    episodeNumber?: number
    seasonNumber?: number
    episodeInSeason?: number
    seasonArcRole?: string
    previousEpisodeRecap?: string
    title?: string
    logline?: string
    synopsis?: string
    episodeHook?: string
    beats?: Array<{
      act?: number
      beatNumber?: number
      title?: string
      description?: string
    }>
  },
  bible: {
    synopsis?: string
    logline?: string
    storylineMode?: SeriesStorylineMode
    seasons?: SeriesSeason[]
  } | null | undefined,
  series: { title?: string; logline?: string } | null | undefined,
  options?: EpisodeBlueprintBriefOptions
): string {
  const lines: string[] = []
  lines.push(`Series: ${series?.title || 'Untitled series'}`)
  const seriesLogline = series?.logline?.trim() || bible?.logline?.trim()
  if (seriesLogline) lines.push(`Series logline: ${seriesLogline}`)

  const seasons = bible?.seasons || (options?.season ? [options.season] : [])
  const neighbors =
    options?.allEpisodes && typeof episode.episodeNumber === 'number'
      ? getSeasonEpisodeNeighbors(options.allEpisodes, seasons, episode.episodeNumber)
      : undefined
  const activeSeason = options?.season ?? neighbors?.season
  const storylineMode =
    options?.storylineMode ??
    resolveSeriesStorylineMode(bible as any, undefined, activeSeason)
  const seasonNumber = activeSeason?.number ?? episode.seasonNumber ?? neighbors?.seasonNumber
  const episodeInSeason = episode.episodeInSeason ?? neighbors?.episodeInSeason
  const totalInSeason =
    activeSeason?.plannedEpisodeCount ??
    activeSeason?.episodeNumbers.length ??
    neighbors?.totalInSeason

  if (activeSeason || (seasonNumber && (storylineMode === 'serialized' || seasonNumber > 1))) {
    const label = activeSeason?.title || `Season ${seasonNumber ?? 1}`
    const code =
      seasonNumber && episodeInSeason
        ? ` (S${seasonNumber}E${String(episodeInSeason).padStart(2, '0')}${totalInSeason ? `, Part ${episodeInSeason} of ${totalInSeason}` : ''})`
        : ''
    lines.push(`Season: ${label}${code}`)
  }

  if (storylineMode === 'serialized') {
    lines.push(
      `Storyline mode: Serialized season-long storyline${totalInSeason ? ` (${totalInSeason}-part continuous arc)` : ''}. Treat this episode as one chapter of the season narrative, not a standalone story.`
    )
    if (activeSeason?.seasonArc?.trim()) {
      lines.push(`Season arc: ${activeSeason.seasonArc.trim()}`)
    }
  }

  const seriesSynopsis = bible?.synopsis?.trim()
  if (seriesSynopsis) {
    lines.push('')
    lines.push(`Series synopsis: ${seriesSynopsis}`)
  }

  lines.push('')
  lines.push(`Episode ${episode.episodeNumber ?? ''}: ${episode.title || 'Untitled'}`.trim())
  if (episode.seasonArcRole?.trim()) {
    lines.push(`Season arc role: ${episode.seasonArcRole.trim()}`)
  }
  if (episode.logline?.trim()) {
    lines.push(`Logline: ${episode.logline.trim()}`)
  }

  const pickupText =
    episode.previousEpisodeRecap?.trim() ||
    (storylineMode === 'serialized' && neighbors?.previousEpisode?.episodeHook?.trim()
      ? `Continues directly from Ep ${neighbors.previousEpisode.episodeNumber} ("${neighbors.previousEpisode.title}"): ${neighbors.previousEpisode.episodeHook.trim()}`
      : '')
  if (pickupText) {
    lines.push('')
    lines.push(`Continues from previous episode: ${pickupText}`)
  }

  if (episode.synopsis?.trim()) {
    lines.push('')
    lines.push(`Synopsis: ${episode.synopsis.trim()}`)
  }
  if (episode.episodeHook?.trim()) {
    lines.push('')
    lines.push(`Episode hook: ${episode.episodeHook.trim()}`)
  }

  if (storylineMode === 'serialized' && neighbors?.nextEpisode) {
    lines.push(
      `Next episode handoff: Do not resolve the overarching season conflict here — set up Ep ${neighbors.nextEpisode.episodeNumber} ("${neighbors.nextEpisode.title}").`
    )
  }

  if (episode.beats?.length) {
    lines.push('')
    lines.push('Story beats:')
    for (const beat of episode.beats) {
      const act = beat.act ? `Act ${beat.act}, ` : ''
      const number = beat.beatNumber ? `Beat ${beat.beatNumber}: ` : ''
      lines.push(`${act}${number}${beat.title || 'Beat'}`)
      if (beat.description?.trim()) lines.push(`  ${beat.description.trim()}`)
    }
  }
  return lines.join('\n').trim()
}

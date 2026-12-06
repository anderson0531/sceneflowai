import type {
  EpisodeBlueprintResponse,
  SeriesProductionBible,
  SeriesSeason,
  SeriesSeasonArcBeat,
  SeriesStorylineMode,
} from '@/types/series'

export type { SeriesSeason, SeriesSeasonArcBeat, SeriesStorylineMode }

export function normalizeStorylineMode(
  value: unknown,
  fallback: SeriesStorylineMode = 'episodic'
): SeriesStorylineMode {
  if (value === 'serialized' || value === 'episodic') return value
  return fallback
}

/**
 * Resolve the effective storyline mode for a season or series.
 * Priority: explicit season mode -> bible mode -> metadata mode -> 'episodic' (legacy default).
 */
export function resolveSeriesStorylineMode(
  bible: SeriesProductionBible | null | undefined,
  metadata?: Record<string, unknown> | null,
  season?: SeriesSeason | null
): SeriesStorylineMode {
  if (season?.storylineMode === 'serialized' || season?.storylineMode === 'episodic') {
    return season.storylineMode
  }
  if (bible?.storylineMode === 'serialized' || bible?.storylineMode === 'episodic') {
    return bible.storylineMode
  }
  if (metadata?.storylineMode === 'serialized' || metadata?.storylineMode === 'episodic') {
    return metadata.storylineMode
  }
  return 'episodic'
}

/**
 * Ensure bible has a clean seasons[] array; migrate flat episode lists into Season 1 when missing,
 * and reconcile any unmapped episode numbers so added episodes are never orphaned.
 */
export function ensureSeasons(
  bible: SeriesProductionBible | null | undefined,
  episodes: EpisodeBlueprintResponse[],
  metadata?: Record<string, unknown> | null
): SeriesSeason[] {
  const defaultMode = resolveSeriesStorylineMode(bible, metadata)
  const existing = (bible as (SeriesProductionBible & { seasons?: SeriesSeason[] }) | null | undefined)
    ?.seasons

  if (existing?.length) {
    const normalized: SeriesSeason[] = existing
      .map((s) => ({
        ...s,
        storylineMode: s.storylineMode ?? defaultMode,
        episodeNumbers: Array.from(new Set(s.episodeNumbers || [])).sort((a, b) => a - b),
      }))
      .sort((a, b) => a.number - b.number)

    // Reconcile any episode present in blueprints but missing from all seasons
    const assigned = new Set<number>()
    for (const season of normalized) {
      for (const n of season.episodeNumbers) assigned.add(n)
    }

    const sortedEpisodes = [...episodes].sort((a, b) => a.episodeNumber - b.episodeNumber)
    for (const ep of sortedEpisodes) {
      if (assigned.has(ep.episodeNumber)) continue
      const targetByTag =
        typeof ep.seasonNumber === 'number'
          ? normalized.find((s) => s.number === ep.seasonNumber)
          : undefined
      const target = targetByTag ?? normalized[normalized.length - 1]
      if (target) {
        target.episodeNumbers.push(ep.episodeNumber)
        target.episodeNumbers.sort((a, b) => a - b)
        assigned.add(ep.episodeNumber)
      }
    }

    return normalized.map((s) => ({
      ...s,
      plannedEpisodeCount: Math.max(s.plannedEpisodeCount ?? 0, s.episodeNumbers.length),
    }))
  }

  const sortedEpisodes = [...episodes].sort((a, b) => a.episodeNumber - b.episodeNumber)
  if (sortedEpisodes.length === 0) return []

  // Respect explicit seasonNumber tags if present on legacy blueprints
  const taggedSeasonNumbers = Array.from(
    new Set(
      sortedEpisodes
        .map((ep) => ep.seasonNumber)
        .filter((n): n is number => typeof n === 'number' && n >= 1)
    )
  ).sort((a, b) => a - b)

  if (taggedSeasonNumbers.length > 1) {
    return taggedSeasonNumbers.map((seasonNum) => {
      const epNums = sortedEpisodes
        .filter((ep) => (ep.seasonNumber ?? 1) === seasonNum)
        .map((ep) => ep.episodeNumber)
      return {
        id: `season-${seasonNum}`,
        number: seasonNum,
        title: `Season ${seasonNum}`,
        episodeNumbers: epNums,
        storylineMode: defaultMode,
        plannedEpisodeCount: epNums.length,
      }
    })
  }

  const numbers = sortedEpisodes.map((e) => e.episodeNumber)
  return [
    {
      id: 'season-1',
      number: 1,
      title: 'Season 1',
      episodeNumbers: numbers,
      storylineMode: defaultMode,
      plannedEpisodeCount: numbers.length,
    },
  ]
}

export function getSeasonForEpisode(
  seasons: SeriesSeason[],
  episodeNumber: number
): SeriesSeason | undefined {
  return seasons.find((s) => s.episodeNumbers.includes(episodeNumber))
}

export function getEpisodePositionInSeason(
  episode: Pick<EpisodeBlueprintResponse, 'episodeNumber' | 'seasonNumber' | 'episodeInSeason'>,
  seasons: SeriesSeason[]
): {
  season: SeriesSeason | undefined
  seasonNumber: number
  episodeInSeason: number
  totalInSeason: number
} {
  const season =
    getSeasonForEpisode(seasons, episode.episodeNumber) ??
    (typeof episode.seasonNumber === 'number'
      ? seasons.find((s) => s.number === episode.seasonNumber)
      : undefined)

  if (season) {
    const sortedNums = [...season.episodeNumbers].sort((a, b) => a - b)
    const idx = sortedNums.indexOf(episode.episodeNumber)
    const episodeInSeason =
      idx >= 0 ? idx + 1 : (episode.episodeInSeason ?? episode.episodeNumber)
    const totalInSeason = Math.max(season.plannedEpisodeCount ?? 0, sortedNums.length, episodeInSeason)
    return {
      season,
      seasonNumber: season.number,
      episodeInSeason,
      totalInSeason,
    }
  }

  return {
    season: undefined,
    seasonNumber: episode.seasonNumber ?? 1,
    episodeInSeason: episode.episodeInSeason ?? episode.episodeNumber,
    totalInSeason: episode.episodeInSeason ?? episode.episodeNumber,
  }
}

export function formatSeasonEpisodeCode(
  episode: Pick<EpisodeBlueprintResponse, 'episodeNumber' | 'seasonNumber' | 'episodeInSeason'>,
  seasons: SeriesSeason[]
): string {
  const { seasonNumber, episodeInSeason } = getEpisodePositionInSeason(episode, seasons)
  return `S${seasonNumber}E${String(episodeInSeason).padStart(2, '0')}`
}

export function groupEpisodesBySeason(
  episodes: EpisodeBlueprintResponse[],
  seasons: SeriesSeason[]
): Array<{ season: SeriesSeason; episodes: EpisodeBlueprintResponse[] }> {
  return seasons.map((season) => ({
    season,
    episodes: episodes
      .filter((ep) => season.episodeNumbers.includes(ep.episodeNumber))
      .sort((a, b) => a.episodeNumber - b.episodeNumber),
  }))
}

/**
 * Dramaturgical arc phase for a given episode position within a serialized season.
 */
export function computeSerializedArcPhase(
  episodeInSeason: number,
  totalInSeason: number
): string {
  const total = Math.max(1, totalInSeason)
  const pos = Math.max(1, Math.min(total, episodeInSeason))

  if (total === 1) return 'Complete Story Arc'
  if (pos === 1) return 'Season Premiere & Catalyst'
  if (pos === total) return 'Season Finale: Climax & Resolution'
  if (total >= 4 && pos === total - 1) return 'Penultimate Crisis / All Is Lost'

  const ratio = pos / total
  if (ratio <= 0.35) return 'Rising Complications & Stakes'
  if (ratio <= 0.55) return 'Mid-Season Turning Point & Reversal'
  if (ratio <= 0.78) return 'Escalation, Fallout & Shifting Alliances'
  return 'Converging Threads & Final Approach'
}

/**
 * Normalize an LLM-returned season arc roadmap so every episode 1..plannedCount has a valid phase & milestone.
 */
export function normalizeSeasonArcRoadmap(
  rawRoadmap: unknown,
  plannedEpisodeCount: number
): SeriesSeasonArcBeat[] {
  const count = Math.max(1, Math.floor(plannedEpisodeCount))
  const byNumber = new Map<number, SeriesSeasonArcBeat>()

  if (Array.isArray(rawRoadmap)) {
    rawRoadmap.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object') return
      const item = entry as Record<string, unknown>
      const epNum = Math.floor(
        Number(item.seasonEpisodeNumber ?? item.episodeNumber ?? item.episode ?? index + 1)
      )
      if (!Number.isFinite(epNum) || epNum < 1 || epNum > count) return
      const arcPhase =
        typeof item.arcPhase === 'string' && item.arcPhase.trim()
          ? item.arcPhase.trim()
          : computeSerializedArcPhase(epNum, count)
      const milestone =
        typeof item.milestone === 'string' && item.milestone.trim()
          ? item.milestone.trim()
          : typeof item.summary === 'string' && item.summary.trim()
            ? item.summary.trim()
            : ''
      if (milestone) {
        byNumber.set(epNum, { seasonEpisodeNumber: epNum, arcPhase, milestone })
      }
    })
  }

  const normalized: SeriesSeasonArcBeat[] = []
  for (let i = 1; i <= count; i++) {
    const existing = byNumber.get(i)
    if (existing) {
      normalized.push(existing)
    } else if (byNumber.size > 0) {
      normalized.push({
        seasonEpisodeNumber: i,
        arcPhase: computeSerializedArcPhase(i, count),
        milestone: `Advance the overarching season arc through ${computeSerializedArcPhase(i, count).toLowerCase()}.`,
      })
    }
  }
  return normalized
}

export interface SeasonEpisodeNeighbors {
  season: SeriesSeason | undefined
  seasonNumber: number
  episodeInSeason: number
  totalInSeason: number
  /** Previous episode inside the same season (undefined for Season Premiere) */
  previousEpisode: EpisodeBlueprintResponse | undefined
  /** Next episode inside the same season (undefined for Season Finale) */
  nextEpisode: EpisodeBlueprintResponse | undefined
  /** Immediately preceding episode across the whole series (useful for Season 2+ Premieres) */
  previousSeriesEpisode: EpisodeBlueprintResponse | undefined
}

export function getSeasonEpisodeNeighbors(
  episodes: EpisodeBlueprintResponse[],
  seasons: SeriesSeason[],
  episodeNumber: number
): SeasonEpisodeNeighbors {
  const sorted = [...episodes].sort((a, b) => a.episodeNumber - b.episodeNumber)
  const current = sorted.find((ep) => ep.episodeNumber === episodeNumber)
  const position = getEpisodePositionInSeason(
    current ?? { episodeNumber },
    seasons
  )

  const currentGlobalIndex = sorted.findIndex((ep) => ep.episodeNumber === episodeNumber)
  const previousSeriesEpisode = currentGlobalIndex > 0 ? sorted[currentGlobalIndex - 1] : undefined

  if (!position.season) {
    return {
      ...position,
      previousEpisode: previousSeriesEpisode,
      nextEpisode: currentGlobalIndex >= 0 ? sorted[currentGlobalIndex + 1] : undefined,
      previousSeriesEpisode,
    }
  }

  const seasonEpisodes = sorted.filter((ep) =>
    position.season!.episodeNumbers.includes(ep.episodeNumber)
  )
  const idx = seasonEpisodes.findIndex((ep) => ep.episodeNumber === episodeNumber)

  return {
    ...position,
    previousEpisode: idx > 0 ? seasonEpisodes[idx - 1] : undefined,
    nextEpisode: idx >= 0 && idx < seasonEpisodes.length - 1 ? seasonEpisodes[idx + 1] : undefined,
    previousSeriesEpisode,
  }
}

export interface AssignEpisodesToSeasonOptions {
  newEpisodeNumbers: number[]
  newSeason?: boolean
  targetSeasonNumber?: number
  seasonTitle?: string
  seasonArc?: string
  storylineMode?: SeriesStorylineMode
  arcRoadmap?: SeriesSeasonArcBeat[]
  seasonCliffhanger?: string
  plannedEpisodeCount?: number
}

/**
 * Pure helper that updates `production_bible.seasons` when appending episodes to an existing season
 * or launching a brand-new season.
 */
export function assignEpisodesToSeason(
  existingSeasons: SeriesSeason[],
  options: AssignEpisodesToSeasonOptions
): { seasons: SeriesSeason[]; targetSeason: SeriesSeason } {
  const sortedExisting = [...existingSeasons]
    .map((s) => ({
      ...s,
      episodeNumbers: Array.from(new Set(s.episodeNumbers)).sort((a, b) => a - b),
    }))
    .sort((a, b) => a.number - b.number)

  const addedNums = Array.from(new Set(options.newEpisodeNumbers)).sort((a, b) => a - b)

  if (options.newSeason || sortedExisting.length === 0) {
    const nextNumber =
      sortedExisting.length > 0
        ? Math.max(...sortedExisting.map((s) => s.number)) + 1
        : 1
    const title =
      options.seasonTitle && options.seasonTitle.trim()
        ? options.seasonTitle.trim()
        : `Season ${nextNumber}`
    const created: SeriesSeason = {
      id: `season-${nextNumber}`,
      number: nextNumber,
      title,
      episodeNumbers: addedNums,
      storylineMode: options.storylineMode ?? sortedExisting[sortedExisting.length - 1]?.storylineMode ?? 'episodic',
      ...(options.seasonArc?.trim() ? { seasonArc: options.seasonArc.trim() } : {}),
      plannedEpisodeCount: Math.max(options.plannedEpisodeCount ?? 0, addedNums.length),
      ...(options.arcRoadmap && options.arcRoadmap.length > 0 ? { arcRoadmap: options.arcRoadmap } : {}),
      ...(options.seasonCliffhanger?.trim() ? { seasonCliffhanger: options.seasonCliffhanger.trim() } : {}),
      createdAt: new Date().toISOString(),
    }
    return {
      seasons: [...sortedExisting, created],
      targetSeason: created,
    }
  }

  const targetIndex =
    typeof options.targetSeasonNumber === 'number'
      ? sortedExisting.findIndex((s) => s.number === options.targetSeasonNumber)
      : sortedExisting.length - 1

  const resolvedIndex = targetIndex >= 0 ? targetIndex : sortedExisting.length - 1
  const current = sortedExisting[resolvedIndex]
  const mergedEpisodeNumbers = Array.from(new Set([...current.episodeNumbers, ...addedNums])).sort(
    (a, b) => a - b
  )

  // Merge roadmap entries if new ones were planned for extended episodes
  let mergedRoadmap = current.arcRoadmap ? [...current.arcRoadmap] : undefined
  if (options.arcRoadmap && options.arcRoadmap.length > 0) {
    const map = new Map<number, SeriesSeasonArcBeat>()
    for (const item of mergedRoadmap || []) map.set(item.seasonEpisodeNumber, item)
    for (const item of options.arcRoadmap) map.set(item.seasonEpisodeNumber, item)
    mergedRoadmap = Array.from(map.values()).sort(
      (a, b) => a.seasonEpisodeNumber - b.seasonEpisodeNumber
    )
  }

  const updated: SeriesSeason = {
    ...current,
    episodeNumbers: mergedEpisodeNumbers,
    plannedEpisodeCount: Math.max(
      current.plannedEpisodeCount ?? 0,
      options.plannedEpisodeCount ?? 0,
      mergedEpisodeNumbers.length
    ),
    ...(options.seasonArc?.trim() ? { seasonArc: options.seasonArc.trim() } : {}),
    ...(options.storylineMode ? { storylineMode: options.storylineMode } : {}),
    ...(mergedRoadmap ? { arcRoadmap: mergedRoadmap } : {}),
    ...(options.seasonCliffhanger?.trim() ? { seasonCliffhanger: options.seasonCliffhanger.trim() } : {}),
  }

  const nextSeasons = sortedExisting.map((s, idx) => (idx === resolvedIndex ? updated : s))
  return { seasons: nextSeasons, targetSeason: updated }
}

/**
 * Add More Episodes / Create New Season API
 *
 * Dedicated endpoint for batch expansion of episode blueprints within an existing season
 * or creating and generating a brand-new season (e.g., a 10-episode serialized Season 2).
 */

import { NextRequest, NextResponse } from 'next/server'
import { v4 as uuidv4 } from 'uuid'
import '@/models'
import { Series } from '@/models/Series'
import { sequelize } from '@/config/database'
import { callLLM } from '@/services/llmGateway'
import type {
  SeriesEpisodeBlueprint,
  SeriesSeason,
  SeriesSeasonArcBeat,
  SeriesStorylineMode,
} from '@/types/series'
import {
  buildEpisodeBatchPrompt,
  buildSeasonRoadmapPrompt,
  resolveSeriesContentIntent,
} from '@/lib/series/episodeBatchPrompt'
import {
  assignEpisodesToSeason,
  computeSerializedArcPhase,
  ensureSeasons,
  normalizeSeasonArcRoadmap,
  normalizeStorylineMode,
  resolveSeriesStorylineMode,
} from '@/lib/series/seasons'
import { resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { getGeminiProductModel } from '@/lib/config/modelConfig'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Maximum episodes to generate in a single batch (3 for serialized detail, 5 for episodic)
const EPISODIC_BATCH_SIZE = 5
const SERIALIZED_BATCH_SIZE = 3

interface RouteParams {
  params: Promise<{ seriesId: string }>
}

/**
 * Safely parse JSON from LLM responses
 * Handles markdown code blocks, trailing text, and malformed JSON
 */
function safeParseJSON(text: string): any {
  let cleaned = text.trim()

  if (cleaned.startsWith('```json')) cleaned = cleaned.slice(7)
  else if (cleaned.startsWith('```')) cleaned = cleaned.slice(3)
  if (cleaned.endsWith('```')) cleaned = cleaned.slice(0, -3)
  cleaned = cleaned.trim()

  try {
    return JSON.parse(cleaned)
  } catch {
    console.log('[safeParseJSON] Direct parse failed, attempting repair...')

    const firstBracket = cleaned.indexOf('[')
    const firstBrace = cleaned.indexOf('{')
    const isArray = firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)

    const startIndex = isArray ? firstBracket : firstBrace
    const endIndex = isArray ? cleaned.lastIndexOf(']') : cleaned.lastIndexOf('}')

    if (startIndex !== -1 && endIndex > startIndex) {
      let json = cleaned.slice(startIndex, endIndex + 1)

      // Fix 1: Remove trailing commas before ] or }
      json = json.replace(/,(\s*[\]\}])/g, '$1')

      // Fix 2: Try to balance brackets if truncated
      const openBrackets = (json.match(/\[/g) || []).length
      const closeBrackets = (json.match(/\]/g) || []).length
      const openBraces = (json.match(/\{/g) || []).length
      const closeBraces = (json.match(/\}/g) || []).length

      if (openBrackets > closeBrackets || openBraces > closeBraces) {
        console.log(
          `[safeParseJSON] Unbalanced: arrays [${openBrackets}/${closeBrackets}], braces {${openBraces}/${closeBraces}}`
        )
        const lastCompleteStatus = json.lastIndexOf('"status"')
        if (lastCompleteStatus !== -1) {
          const closeAfterStatus = json.indexOf('}', lastCompleteStatus)
          if (closeAfterStatus !== -1) {
            json = json.slice(0, closeAfterStatus + 1)
            if (isArray && openBrackets > closeBrackets) {
              json += ']'
            }
            console.log('[safeParseJSON] Truncated to last complete episode')
          }
        }
      }

      // Fix 3: Remove any incomplete object at the end
      json = json.replace(/,\s*\{[^}]*$/g, '')

      try {
        return JSON.parse(json)
      } catch (e2) {
        console.error('[safeParseJSON] Failed after repairs:', (e2 as Error).message)
        console.error('[safeParseJSON] Text length:', text.length, 'JSON length:', json.length)
        console.error('[safeParseJSON] Last 200 chars:', json.slice(-200))
        throw new Error(`Invalid JSON from LLM: ${(e2 as Error).message}`)
      }
    }
    throw new Error('No valid JSON found in LLM response')
  }
}

function collectActiveThreads(episodes: SeriesEpisodeBlueprint[]) {
  const activeThreads: Array<{
    id: string
    name: string
    type: string
    status: string
    description?: string
  }> = []
  for (const ep of episodes) {
    const threads = (ep as any).storyThreads || []
    for (const thread of threads) {
      const existing = activeThreads.find((t) => t.id === thread.id || t.name === thread.name)
      if (existing) {
        existing.status = thread.status
      } else if (thread.status !== 'resolved') {
        activeThreads.push({ ...thread })
      }
    }
  }
  return activeThreads
}

interface SeasonBatchContext {
  seasonNumber: number
  seasonTitle: string
  seasonArc?: string
  storylineMode: SeriesStorylineMode
  seasonEpisodeStart: number
  seasonPlannedEpisodes: number
  seasonArcRoadmap: SeriesSeasonArcBeat[]
  totalPlannedSeriesEpisodes: number
}

/**
 * Generate a batch of new episodes with full season-level & serialized continuity tracking.
 */
async function generateEpisodeBatch(
  series: Series,
  accumulatedEpisodes: SeriesEpisodeBlueprint[],
  startEpisodeNumber: number,
  count: number,
  seasonCtx: SeasonBatchContext,
  storyLocale?: string
): Promise<SeriesEpisodeBlueprint[]> {
  const bible = series.production_bible || ({} as any)

  const recentEpisodes = accumulatedEpisodes.slice(-5)
  const episodeSummaries = recentEpisodes
    .map((ep) => {
      const sNum = ep.seasonNumber ?? 1
      const eInS = ep.episodeInSeason ?? ep.episodeNumber
      const code = `S${sNum}E${String(eInS).padStart(2, '0')}`
      const hook = ep.episodeHook ? ` [Ending Hook: ${ep.episodeHook}]` : ''
      return `${code} (Ep ${ep.episodeNumber}): "${ep.title}" - ${ep.logline}${hook}`
    })
    .join('\n')

  const lastEpisode = accumulatedEpisodes[accumulatedEpisodes.length - 1]
  const lastBeats = Array.isArray(lastEpisode?.beats) ? lastEpisode.beats : []
  const finalBeatObj = lastBeats[lastBeats.length - 1]
  const previousEpisodeDetail = lastEpisode
    ? {
        episodeNumber: lastEpisode.episodeNumber,
        episodeInSeason: lastEpisode.episodeInSeason ?? lastEpisode.episodeNumber,
        title: lastEpisode.title || `Episode ${lastEpisode.episodeNumber}`,
        synopsis: lastEpisode.synopsis,
        finalBeat: finalBeatObj
          ? `${finalBeatObj.title || 'Final Beat'}: ${finalBeatObj.description || ''}`.trim()
          : undefined,
        episodeHook: lastEpisode.episodeHook,
        plotDevelopments: lastEpisode.plotDevelopments,
      }
    : undefined

  const activeThreads = collectActiveThreads(accumulatedEpisodes)

  const format = (series as any).metadata?.format || 'narrative'
  const contentIntent = resolveSeriesContentIntent(format, series.genre)
  const { resolveSeriesArtStyleSpec, serializeArtStyleValue } = await import(
    '@/lib/artStyle/globalArtStyle'
  )
  const seriesStyleSpec = resolveSeriesArtStyleSpec({
    seriesId: series.id,
    seriesTitle: series.title,
    metadata: (series as any).metadata,
    productionBible: bible,
  })

  const prompt = buildEpisodeBatchPrompt({
    seriesTitle: series.title,
    logline: series.logline || bible.logline,
    synopsis: bible.synopsis,
    genre: series.genre,
    tone: bible.toneGuidelines,
    format,
    contentIntent,
    storylineMode: seasonCtx.storylineMode,
    seasonNumber: seasonCtx.seasonNumber,
    seasonTitle: seasonCtx.seasonTitle,
    seasonArc: seasonCtx.seasonArc,
    seasonEpisodeStart: seasonCtx.seasonEpisodeStart,
    seasonPlannedEpisodes: seasonCtx.seasonPlannedEpisodes,
    seasonArcRoadmap: seasonCtx.seasonArcRoadmap,
    previousEpisodeDetail,
    artStyle: serializeArtStyleValue(seriesStyleSpec),
    artStyleSpec: seriesStyleSpec,
    characters: bible.characters,
    protagonist: bible.protagonist,
    antagonistConflict: bible.antagonistConflict,
    episodeSummaries: episodeSummaries || 'None yet',
    activeThreads,
    totalPlannedEpisodes: seasonCtx.totalPlannedSeriesEpisodes,
    startEpisodeNumber,
    count,
    storyLocale,
    locations: (bible as any).locations,
    props: (bible as any).props,
  })

  const response = await callLLM(
    {
      provider: 'gemini',
      model: getGeminiProductModel('series'),
      thinkingLevel: 'low',
      maxOutputTokens: 16384,
      timeoutMs: 90000,
    },
    prompt
  )

  const parsed = safeParseJSON(response)
  const episodes = Array.isArray(parsed) ? parsed : parsed.episodes || parsed.episodeBlueprints || []
  const roadmapByEp = new Map(
    seasonCtx.seasonArcRoadmap.map((beat) => [beat.seasonEpisodeNumber, beat])
  )

  return episodes.map((ep: any, i: number) => {
    const globalEp = startEpisodeNumber + i
    const epInSeason = seasonCtx.seasonEpisodeStart + i
    return {
      ...ep,
      id: `ep_${globalEp}_${uuidv4().slice(0, 8)}`,
      episodeNumber: globalEp,
      seasonNumber: seasonCtx.seasonNumber,
      episodeInSeason: epInSeason,
      seasonArcRole:
        (typeof ep.seasonArcRole === 'string' && ep.seasonArcRole.trim()) ||
        roadmapByEp.get(epInSeason)?.arcPhase ||
        (seasonCtx.storylineMode === 'serialized'
          ? computeSerializedArcPhase(epInSeason, seasonCtx.seasonPlannedEpisodes)
          : undefined),
      previousEpisodeRecap:
        typeof ep.previousEpisodeRecap === 'string' && ep.previousEpisodeRecap.trim()
          ? ep.previousEpisodeRecap.trim()
          : undefined,
      status: 'blueprint',
      beats: ep.beats || [],
      characters: ep.characters || [],
      storyThreads: ep.storyThreads || [],
      plotDevelopments: ep.plotDevelopments || [],
      episodeHook: ep.episodeHook || '',
    }
  })
}

/**
 * POST /api/series/[seriesId]/episodes/add
 *
 * Add more episodes to an existing season OR launch a brand-new season (Season N+1).
 *
 * Body:
 * - count: Number of episodes to add (default: 5)
 * - seasonNumber?: Existing season number to append to (defaults to latest season)
 * - newSeason?: When true, creates a new season (Season N+1)
 * - seasonTitle?: Optional title for the new season
 * - seasonArc?: Optional overarching arc direction for the new season
 * - storylineMode?: 'serialized' | 'episodic'
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const timestamp = new Date().toISOString()
  const { seriesId } = await params

  try {
    await sequelize.authenticate()

    const series = await Series.findByPk(seriesId)
    if (!series) {
      return NextResponse.json({ success: false, error: 'Series not found' }, { status: 404 })
    }

    const body = await request.json()
    const requestedCount = Math.max(1, Math.min(20, Math.floor(Number(body.count) || EPISODIC_BATCH_SIZE)))
    const createNewSeason = body.newSeason === true
    const requestedSeasonNumber =
      typeof body.seasonNumber === 'number' && Number.isFinite(body.seasonNumber)
        ? Math.floor(body.seasonNumber)
        : undefined
    const requestedSeasonTitle =
      typeof body.seasonTitle === 'string' && body.seasonTitle.trim()
        ? body.seasonTitle.trim()
        : undefined
    const requestedSeasonArc =
      typeof body.seasonArc === 'string' && body.seasonArc.trim()
        ? body.seasonArc.trim()
        : undefined

    const bible = series.production_bible || ({} as any)
    const currentEpisodes = series.episode_blueprints || []
    const existingSeasons = ensureSeasons(bible, currentEpisodes, (series as any).metadata)

    const startEpisodeNumber =
      currentEpisodes.length > 0
        ? Math.max(...currentEpisodes.map((ep) => ep.episodeNumber)) + 1
        : 1

    const seriesDefaultMode = resolveSeriesStorylineMode(bible, (series as any).metadata)
    const { storyLocale } = await resolveRequestStoryLocale(request, {
      seriesId,
      includeProperNouns: false,
    })

    let targetSeasonNumber: number
    let targetSeasonTitle: string
    let targetSeasonArc: string | undefined
    let targetSeasonCliffhanger: string | undefined
    let targetStorylineMode: SeriesStorylineMode
    let seasonEpisodeStart: number
    let seasonPlannedEpisodes: number
    let seasonArcRoadmap: SeriesSeasonArcBeat[] = []

    if (createNewSeason || existingSeasons.length === 0) {
      const priorSeason: SeriesSeason | undefined = existingSeasons[existingSeasons.length - 1]
      targetSeasonNumber = priorSeason ? priorSeason.number + 1 : 1
      targetSeasonTitle = requestedSeasonTitle || `Season ${targetSeasonNumber}`
      targetStorylineMode = body.storylineMode
        ? normalizeStorylineMode(body.storylineMode, seriesDefaultMode)
        : seriesDefaultMode
      seasonEpisodeStart = 1
      seasonPlannedEpisodes = requestedCount
      targetSeasonArc = requestedSeasonArc

      // For a new serialized season (or when season arc direction is supplied), plan the full Season Master Arc & Roadmap first
      if (targetStorylineMode === 'serialized' || requestedSeasonArc) {
        const lastEp = currentEpisodes[currentEpisodes.length - 1]
        const priorSummary = priorSeason
          ? `${priorSeason.title} (${priorSeason.episodeNumbers.length} episodes)${priorSeason.seasonArc ? `: ${priorSeason.seasonArc}` : ''}`
          : undefined
        const roadmapPrompt = buildSeasonRoadmapPrompt({
          seriesTitle: series.title,
          logline: series.logline || bible.logline,
          synopsis: bible.synopsis,
          genre: series.genre,
          tone: bible.toneGuidelines,
          format: (series as any).metadata?.format || 'narrative',
          seasonNumber: targetSeasonNumber,
          seasonTitle: targetSeasonTitle,
          seasonArcDirection: requestedSeasonArc,
          episodeCount: requestedCount,
          storylineMode: targetStorylineMode,
          previousSeasonSummary: priorSummary,
          previousFinaleHook: priorSeason?.seasonCliffhanger || lastEp?.episodeHook,
          activeThreads: collectActiveThreads(currentEpisodes),
          characters: bible.characters,
          storyLocale,
        })

        try {
          const roadmapRaw = await callLLM(
            {
              provider: 'gemini',
              model: getGeminiProductModel('series'),
              thinkingLevel: 'low',
              maxOutputTokens: 4096,
              timeoutMs: 60000,
            },
            roadmapPrompt
          )
          const roadmapParsed = safeParseJSON(roadmapRaw)
          if (typeof roadmapParsed?.seasonTitle === 'string' && roadmapParsed.seasonTitle.trim() && !requestedSeasonTitle) {
            targetSeasonTitle = roadmapParsed.seasonTitle.trim()
          }
          if (typeof roadmapParsed?.seasonArc === 'string' && roadmapParsed.seasonArc.trim()) {
            targetSeasonArc = roadmapParsed.seasonArc.trim()
          }
          if (typeof roadmapParsed?.seasonCliffhanger === 'string' && roadmapParsed.seasonCliffhanger.trim()) {
            targetSeasonCliffhanger = roadmapParsed.seasonCliffhanger.trim()
          }
          seasonArcRoadmap = normalizeSeasonArcRoadmap(roadmapParsed?.arcRoadmap, requestedCount)
        } catch (roadmapErr) {
          console.warn(
            `[${timestamp}] [POST /api/series/${seriesId}/episodes/add] Season roadmap planning fell back to phase defaults:`,
            roadmapErr
          )
        }
      }
    } else {
      const matchedSeason =
        (requestedSeasonNumber
          ? existingSeasons.find((s) => s.number === requestedSeasonNumber)
          : undefined) ?? existingSeasons[existingSeasons.length - 1]
      targetSeasonNumber = matchedSeason.number
      targetSeasonTitle = requestedSeasonTitle || matchedSeason.title
      targetSeasonArc = requestedSeasonArc || matchedSeason.seasonArc
      targetSeasonCliffhanger = matchedSeason.seasonCliffhanger
      targetStorylineMode = body.storylineMode
        ? normalizeStorylineMode(body.storylineMode, matchedSeason.storylineMode ?? seriesDefaultMode)
        : resolveSeriesStorylineMode(bible, (series as any).metadata, matchedSeason)
      seasonEpisodeStart = matchedSeason.episodeNumbers.length + 1
      seasonPlannedEpisodes = Math.max(
        matchedSeason.plannedEpisodeCount ?? 0,
        matchedSeason.episodeNumbers.length + requestedCount
      )
      seasonArcRoadmap = matchedSeason.arcRoadmap ? [...matchedSeason.arcRoadmap] : []
    }

    const totalPlannedSeriesEpisodes = Math.max(
      series.max_episodes || 0,
      currentEpisodes.length + requestedCount
    )

    console.log(
      `[${timestamp}] [POST /api/series/${seriesId}/episodes/add] Adding ${requestedCount} episodes to Season ${targetSeasonNumber} (${targetStorylineMode}) starting at Ep ${startEpisodeNumber} (S${targetSeasonNumber}E${String(seasonEpisodeStart).padStart(2, '0')})`
    )

    const batchLimit =
      targetStorylineMode === 'serialized' ? SERIALIZED_BATCH_SIZE : EPISODIC_BATCH_SIZE

    const newEpisodes: SeriesEpisodeBlueprint[] = []
    let remaining = requestedCount
    let nextGlobalEpisodeNum = startEpisodeNumber
    let nextSeasonEpisodeNum = seasonEpisodeStart

    while (remaining > 0) {
      const batchSize = Math.min(remaining, batchLimit)
      console.log(
        `[${timestamp}] Generating batch of ${batchSize} episodes starting at S${targetSeasonNumber}E${String(nextSeasonEpisodeNum).padStart(2, '0')} (Ep ${nextGlobalEpisodeNum})`
      )

      const accumulatedEpisodes = [...currentEpisodes, ...newEpisodes]
      const batch = await generateEpisodeBatch(
        series,
        accumulatedEpisodes,
        nextGlobalEpisodeNum,
        batchSize,
        {
          seasonNumber: targetSeasonNumber,
          seasonTitle: targetSeasonTitle,
          seasonArc: targetSeasonArc,
          storylineMode: targetStorylineMode,
          seasonEpisodeStart: nextSeasonEpisodeNum,
          seasonPlannedEpisodes,
          seasonArcRoadmap,
          totalPlannedSeriesEpisodes,
        },
        storyLocale
      )
      newEpisodes.push(...batch)

      remaining -= batchSize
      nextGlobalEpisodeNum += batchSize
      nextSeasonEpisodeNum += batchSize
    }

    const updatedEpisodes = [...currentEpisodes, ...newEpisodes]
    const { seasons: nextSeasons, targetSeason } = assignEpisodesToSeason(existingSeasons, {
      newEpisodeNumbers: newEpisodes.map((ep) => ep.episodeNumber),
      newSeason: createNewSeason || existingSeasons.length === 0,
      targetSeasonNumber,
      seasonTitle: targetSeasonTitle,
      seasonArc: targetSeasonArc,
      storylineMode: targetStorylineMode,
      arcRoadmap: seasonArcRoadmap,
      seasonCliffhanger: targetSeasonCliffhanger,
      plannedEpisodeCount: seasonPlannedEpisodes,
    })

    const nextBible = {
      ...bible,
      seasons: nextSeasons,
      lastUpdated: new Date().toISOString(),
    }

    await series.update({
      episode_blueprints: updatedEpisodes,
      production_bible: nextBible,
      max_episodes: Math.max(series.max_episodes || 0, updatedEpisodes.length),
      metadata: {
        ...series.metadata,
        lastEpisodeAddition: {
          timestamp: new Date().toISOString(),
          added: newEpisodes.length,
          seasonNumber: targetSeason.number,
          newSeason: createNewSeason,
          storylineMode: targetStorylineMode,
          totalEpisodes: updatedEpisodes.length,
        },
      },
    })

    await series.reload()

    console.log(
      `[${timestamp}] [POST /api/series/${seriesId}/episodes/add] Added ${newEpisodes.length} episodes to Season ${targetSeason.number}. Total: ${updatedEpisodes.length}`
    )

    return NextResponse.json({
      success: true,
      added: newEpisodes.length,
      totalEpisodes: updatedEpisodes.length,
      maxEpisodes: Math.max(series.max_episodes || 0, updatedEpisodes.length),
      newEpisodes,
      season: targetSeason,
      seasons: nextSeasons,
      canAddMore: true,
    })
  } catch (error) {
    console.error(`[${timestamp}] [POST /api/series/${seriesId}/episodes/add] Error:`, error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to add episodes',
      },
      { status: 500 }
    )
  }
}

/**
 * GET /api/series/[seriesId]/episodes/add
 *
 * Get info about adding more episodes
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const { seriesId } = await params

  try {
    await sequelize.authenticate()

    const series = await Series.findByPk(seriesId)
    if (!series) {
      return NextResponse.json({ success: false, error: 'Series not found' }, { status: 404 })
    }

    const currentCount = series.episode_blueprints?.length || 0
    const seasons = ensureSeasons(
      series.production_bible,
      series.episode_blueprints || [],
      (series as any).metadata
    )

    return NextResponse.json({
      success: true,
      currentEpisodes: currentCount,
      seasonCount: seasons.length,
      seasons,
      maxEpisodes: null,
      canAdd: null,
      recommendedBatchSize: EPISODIC_BATCH_SIZE,
    })
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get episode info',
      },
      { status: 500 }
    )
  }
}

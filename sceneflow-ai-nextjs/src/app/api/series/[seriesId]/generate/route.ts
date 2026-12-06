import { NextRequest, NextResponse } from 'next/server'
import '@/models'
import { Series, DEFAULT_MAX_EPISODES, SeriesEpisodeBlueprint, SeriesCharacter } from '@/models/Series'
import { sequelize } from '@/config/database'
import { resolveUser } from '@/lib/userHelper'
import { callLLM } from '@/services/llmGateway'
import { v4 as uuidv4 } from 'uuid'
import { StoryThread, type SeriesSeason, type SeriesStorylineMode } from '@/types/series'
import {
  computeSerializedArcPhase,
  ensureSeasons,
  normalizeSeasonArcRoadmap,
  normalizeStorylineMode,
  resolveSeriesStorylineMode,
} from '@/lib/series/seasons'
import { SERIES_CHARACTER_NAMING_BLOCK } from '@/lib/character/characterNamingPrompt'
import { enforceEnsembleFamilyConsistency } from '@/lib/character/characterFamily'
import {
  buildCharacterLocalizationPromptBlock,
  composeStandingAppearanceFromAttributes,
  inferLocaleDefaultEthnicityHint,
  isMinimalAppearanceDescription,
  type CharacterLocalizationContext,
} from '@/lib/character/characterIntelligence'
import { resolveStoryLocale } from '@/i18n/server/storyLocale'
import { buildProperNounGlossary, localeDirective } from '@/lib/prompts/localeDirective'
import { getGeminiProductModel } from '@/lib/config/modelConfig'
import { buildArtStylePromptBlock, getArtStylePresetName } from '@/lib/treatment/blueprintFoundation'
import { resolveSeriesArtStyle } from '@/lib/series/seriesIdeation'
import {
  isArtStyleSpecLike,
  resolveSeriesArtStyleSpec,
  serializeArtStyleValue,
} from '@/lib/artStyle/globalArtStyle'
import {
  buildEpisodeBatchPrompt,
  getSeriesFormatMapping,
  seriesBibleSchemaBlock,
  seriesBibleTaskBlock,
} from '@/lib/series/episodeBatchPrompt'
import { CreditService } from '@/services/CreditService'
import { BLUEPRINT_CREDITS, TEXT_CREDITS } from '@/lib/credits/creditCosts'

export const dynamic = 'force-dynamic'
export const maxDuration = 600 // Allow 10 minutes for full series generation

// Generation configuration
const EPISODE_BATCH_SIZE = 2 // Reduced from 5 to 2 to prevent Vercel out-of-memory errors
const MAX_OUTPUT_TOKENS = 16384 // Token limit for series generation
const GENERATION_TIMEOUT_MS = 90000 // 90 second timeout per batch
/** Full storyline generation is memory-heavy; batches stay small inside the request. */

/**
 * Safely parse JSON from LLM responses
 * Handles markdown code blocks, trailing text, truncated JSON, and malformed responses
 */
function safeParseJSON(text: string): any {
  let cleaned = text.trim()
  
  // Remove markdown code blocks
  if (cleaned.startsWith('```json')) cleaned = cleaned.slice(7)
  else if (cleaned.startsWith('```')) cleaned = cleaned.slice(3)
  if (cleaned.endsWith('```')) cleaned = cleaned.slice(0, -3)
  cleaned = cleaned.trim()
  
  try {
    return JSON.parse(cleaned)
  } catch (e) {
    console.log('[safeParseJSON] Direct parse failed, attempting repair...')
    
    // Find JSON boundaries - prefer arrays for episode lists
    const firstBracket = cleaned.indexOf('[')
    const firstBrace = cleaned.indexOf('{')
    const isArray = firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)
    
    const startIndex = isArray ? firstBracket : firstBrace
    const endIndex = isArray ? cleaned.lastIndexOf(']') : cleaned.lastIndexOf('}')
    
    if (startIndex !== -1 && endIndex > startIndex) {
      let json = cleaned.slice(startIndex, endIndex + 1)
      
      // Fix 1: Remove trailing commas before ] or }
      json = json.replace(/,(\s*[\]\}])/g, '$1')
      
      // Fix 2: Check for unbalanced brackets (truncated response)
      const openBrackets = (json.match(/\[/g) || []).length
      const closeBrackets = (json.match(/\]/g) || []).length
      const openBraces = (json.match(/\{/g) || []).length
      const closeBraces = (json.match(/\}/g) || []).length
      
      // If significantly unbalanced, response was truncated
      if (openBrackets > closeBrackets || openBraces > closeBraces) {
        console.log(`[safeParseJSON] Unbalanced: arrays [${openBrackets}/${closeBrackets}], braces {${openBraces}/${closeBraces}}`)
        
        // Find the last complete episode in episodeBlueprints array
        const lastCompleteStatus = json.lastIndexOf('"status"')
        if (lastCompleteStatus !== -1) {
          // Find the closing brace of this episode object by tracking brace depth
          let braceCount = 0
          let foundStart = false
          let episodeEnd = lastCompleteStatus
          
          for (let i = lastCompleteStatus; i < json.length; i++) {
            if (json[i] === '{') {
              braceCount++
              foundStart = true
            } else if (json[i] === '}') {
              braceCount--
              if (foundStart && braceCount === 0) {
                episodeEnd = i
                break
              }
            }
          }
          
          // Truncate to this episode
          json = json.slice(0, episodeEnd + 1)
          
          // Close the episodeBlueprints array and root object
          if (!json.endsWith(']}')) {
            if (json.includes('"episodeBlueprints"')) {
              json += ']}'
            } else if (isArray) {
              json += ']'
            } else {
              json += '}'
            }
          }
          
          console.log('[safeParseJSON] Truncated to last complete episode, adding closing brackets')
        }
      }
      
      // Fix 3: Remove any incomplete object at the end
      json = json.replace(/,\s*\{[^}]*$/g, '')
      
      // Fix 4: Ensure episodeBlueprints array is properly closed
      const epBlueprintStart = json.indexOf('"episodeBlueprints"')
      if (epBlueprintStart !== -1) {
        const arrayStart = json.indexOf('[', epBlueprintStart)
        if (arrayStart !== -1) {
          let bracketCount = 0
          for (let i = arrayStart; i < json.length; i++) {
            if (json[i] === '[') bracketCount++
            else if (json[i] === ']') bracketCount--
          }
          
          // Add missing closing brackets
          while (bracketCount > 0) {
            const lastObjClose = json.lastIndexOf('}')
            if (lastObjClose > 0 && json[lastObjClose + 1] !== ']') {
              json = json.slice(0, lastObjClose + 1) + ']}'
            }
            bracketCount--
          }
        }
      }
      
      try {
        return JSON.parse(json)
      } catch (e2) {
        console.error('[safeParseJSON] Failed after repairs:', (e2 as Error).message)
        console.error('[safeParseJSON] Text length:', text.length, 'JSON length:', json.length)
        console.error('[safeParseJSON] Last 300 chars:', json.slice(-300))
        throw new Error(`Invalid JSON from LLM: ${(e2 as Error).message}`)
      }
    }
    throw new Error('No valid JSON object found in LLM response')
  }
}

interface RouteParams {
  params: Promise<{ seriesId: string }>
}

/**
 * POST /api/series/[seriesId]/generate
 * 
 * Generate or regenerate series storyline using AI
 * 
 * Body:
 * - topic: Required. The topic/concept for the series
 * - episodeCount: Optional. Number of episodes to generate (default: series.max_episodes)
 * - regenerateField: Optional. Specific field to regenerate ('title', 'logline', 'synopsis', 'protagonist', 'antagonist', 'setting', 'episodes', 'characters')
 * - preserveExisting: Optional. Whether to preserve existing data when regenerating (default: false)
 * - genre: Optional. Genre hint for generation
 * - tone: Optional. Tone hint (e.g., 'dramatic', 'comedic', 'dark')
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
    const {
      topic,
      episodeCount,
      regenerateField,
      preserveExisting = false,
      genre,
      tone,
      format = 'narrative',
      artStyle,
      storylineMode: requestedStorylineMode,
      seasonTitle: requestedSeasonTitle,
      seasonArc: requestedSeasonArc,
    } = body
    
    if (!topic && !regenerateField) {
      return NextResponse.json({
        success: false,
        error: 'Either topic or regenerateField is required'
      }, { status: 400 })
    }
    
    const rawRequestedEpisodes = Math.max(
      1,
      Number(episodeCount ?? series.max_episodes ?? DEFAULT_MAX_EPISODES) || 1
    )
  const targetEpisodeCount = rawRequestedEpisodes
  
  // Clean up global references to hint V8 GC before heavy generation
  if (global.gc) {
    global.gc()
  }

    console.log(
      `[${timestamp}] [POST /api/series/${seriesId}/generate] Generating storyline for topic: "${topic}", episodes: ${targetEpisodeCount}`
    )
    
    const { storyLocale } = await resolveStoryLocale({
      explicit: (body as any)?.storyLocale,
      seriesId,
      userIdOrEmail: (series as any).user_id,
      includeProperNouns: false,
    })
    if (storyLocale !== 'en') {
      console.log(`[POST /api/series/${seriesId}/generate] authoring in ${storyLocale}`)
    }

    // Build the generation prompt based on what needs to be generated
    let generatedData: any
    
    const existingMetaForStyle =
      series.metadata && typeof series.metadata === 'object' && !Array.isArray(series.metadata)
        ? (series.metadata as Record<string, unknown>)
        : {}
    const storylineMode: SeriesStorylineMode = requestedStorylineMode
      ? normalizeStorylineMode(requestedStorylineMode)
      : resolveSeriesStorylineMode(series.production_bible, existingMetaForStyle)
    const seasonTitle =
      typeof requestedSeasonTitle === 'string' && requestedSeasonTitle.trim()
        ? requestedSeasonTitle.trim()
        : 'Season 1'
    const seasonArcDirection =
      typeof requestedSeasonArc === 'string' && requestedSeasonArc.trim()
        ? requestedSeasonArc.trim()
        : undefined
    const requestedArtStyle = typeof artStyle === 'string' ? artStyle.trim() : ''
    const requestedArtStyleSpec = isArtStyleSpecLike((body as any)?.artStyleSpec)
      ? (body as any).artStyleSpec
      : undefined
    const resolvedSeriesStyleSpec = resolveSeriesArtStyleSpec({
      seriesId,
      seriesTitle: series.title,
      artStyle: requestedArtStyle || undefined,
      artStyleSpec: requestedArtStyleSpec,
      metadata: existingMetaForStyle,
      productionBible: series.production_bible,
    })
    const lockedSeriesStyleSpec = {
      ...resolvedSeriesStyleSpec,
      confirmed: true,
      source: 'series' as const,
      lockedBySeriesId: seriesId,
      lockedBySeriesTitle: series.title,
    }
    const lockedArtStyleId = serializeArtStyleValue(lockedSeriesStyleSpec)

    const seriesLocalization: CharacterLocalizationContext = {
      setting: series.production_bible?.setting || (typeof topic === 'string' ? topic : undefined),
      timeframe: series.production_bible?.timeframe,
      storyLocale,
      targetAudience: (series as any).target_audience || undefined,
      audienceDefinition: (existingMetaForStyle.audienceDefinition as any) || undefined,
      locations: (series.production_bible?.locations || []).map((loc: any) => ({
        name: loc.name,
        description: loc.description || loc.visualDescription,
      })),
      props: (series.production_bible?.props || []).map((p: any) => ({
        name: p.name,
        category: p.category,
        description: p.description,
      })),
    }

    if (regenerateField) {
      // Regenerate specific field
      generatedData = await regenerateSpecificField(
        series,
        regenerateField,
        topic || series.production_bible?.synopsis || series.title,
        {
          genre,
          tone,
          targetEpisodeCount,
          format,
          storyLocale,
          artStyle: lockedArtStyleId,
          localization: seriesLocalization,
        }
      )
    } else {
      // Generate full series storyline
      generatedData = await generateFullSeriesStoryline(
        topic,
        targetEpisodeCount,
        {
          genre,
          tone,
          format,
          storylineMode,
          seasonTitle,
          seasonArcDirection,
          storyLocale,
          artStyle: lockedArtStyleId,
          localization: seriesLocalization,
        }
      )
    }
    
    // Merge generated data with existing series
    const currentBible = series.production_bible || {}
    const updatedBible = preserveExisting
      ? { ...currentBible, ...generatedData.productionBible }
      : { ...generatedData.productionBible }

    if (Array.isArray(updatedBible.characters) && updatedBible.characters.length > 0) {
      updatedBible.characters = normalizeSeriesBibleCharacters(updatedBible.characters, {
        ...seriesLocalization,
        setting: updatedBible.setting || seriesLocalization.setting,
        timeframe: updatedBible.timeframe || seriesLocalization.timeframe,
        locations: (updatedBible.locations || seriesLocalization.locations || []).map((loc: any) => ({
          name: loc.name,
          description: loc.description || loc.visualDescription,
        })),
        props: (updatedBible.props || seriesLocalization.props || []).map((p: any) => ({
          name: p.name,
          category: p.category,
          description: p.description,
        })),
      })
    }
    
    updatedBible.version = incrementVersion(currentBible.version || '1.0.0')
    updatedBible.lastUpdated = new Date().toISOString()
    updatedBible.storylineMode = storylineMode
    if (!updatedBible.seasons?.length) {
      const nextBlueprints = generatedData.episodeBlueprints
        ? preserveExisting
          ? mergeEpisodeBlueprints(series.episode_blueprints || [], generatedData.episodeBlueprints)
          : generatedData.episodeBlueprints
        : series.episode_blueprints || []
      updatedBible.seasons = ensureSeasons(updatedBible, nextBlueprints, {
        ...existingMetaForStyle,
        storylineMode,
      })
    }
    if (lockedArtStyleId) {
      const resolvedArtStyle = resolveSeriesArtStyle({
        artStyle: lockedArtStyleId,
        artStyleSpec: lockedSeriesStyleSpec,
      })
      const finalSpec = {
        ...lockedSeriesStyleSpec,
        lockedBySeriesTitle: generatedData.title && !preserveExisting ? generatedData.title : series.title,
      }
      updatedBible.aesthetic = {
        ...(updatedBible.aesthetic && typeof updatedBible.aesthetic === 'object'
          ? updatedBible.aesthetic
          : {}),
        artStyle: resolvedArtStyle,
        artStyleSpec: finalSpec,
        artStyleLocked: true,
        visualStyle:
          finalSpec.presetId && finalSpec.presetId !== 'custom'
            ? getArtStylePresetName(resolvedArtStyle)
            : finalSpec.stylePrompt || finalSpec.title,
      }
    }
    
    const existingMeta =
      series.metadata && typeof series.metadata === 'object' && !Array.isArray(series.metadata)
        ? { ...(series.metadata as Record<string, unknown>) }
        : {}

    const preservedIdeaTopic =
      typeof existingMeta.ideaTopic === 'string' && existingMeta.ideaTopic.trim()
        ? existingMeta.ideaTopic
        : typeof topic === 'string' && topic.trim()
          ? topic
          : existingMeta.ideaTopic

    // Update series with generated data (preserve Market Insights seed in metadata)
    const updates: any = {
      production_bible: updatedBible,
      metadata: {
        ...existingMeta,
        format,
        storylineMode,
        ...(lockedArtStyleId
          ? {
              artStyle: resolveSeriesArtStyle({
                artStyle: lockedArtStyleId,
                artStyleSpec: lockedSeriesStyleSpec,
              }),
              artStyleSpec: updatedBible.aesthetic?.artStyleSpec ?? lockedSeriesStyleSpec,
            }
          : {}),
        ...(preservedIdeaTopic !== undefined && preservedIdeaTopic !== null
          ? { ideaTopic: preservedIdeaTopic }
          : {}),
        lastGeneration: {
          timestamp: new Date().toISOString(),
          topic,
          regenerateField,
          episodeCount: targetEpisodeCount,
          requestedEpisodeCount: rawRequestedEpisodes
        }
      }
    }
    
    if (generatedData.title && !preserveExisting) {
      updates.title = generatedData.title
    }
    if (generatedData.logline && !preserveExisting) {
      updates.logline = generatedData.logline
    }
    if (generatedData.genre && !series.genre) {
      updates.genre = generatedData.genre
    }
    if (generatedData.episodeBlueprints) {
      updates.episode_blueprints = preserveExisting
        ? mergeEpisodeBlueprints(series.episode_blueprints || [], generatedData.episodeBlueprints)
        : generatedData.episodeBlueprints
    }
    
    await series.update(updates)
    await series.reload()

    if ((series as any).user_id) {
      try {
        const seriesCredits = regenerateField
          ? BLUEPRINT_CREDITS.BLUEPRINT_REFINE
          : TEXT_CREDITS.STORY_GENERATION + Math.max(0, Math.ceil((targetEpisodeCount - 4) / 2)) * 5
        await CreditService.charge(
          String((series as any).user_id),
          seriesCredits,
          'ai_usage',
          null,
          {
            operation: 'series_generate',
            seriesId,
            regenerateField: regenerateField || 'full',
            episodeCount: targetEpisodeCount,
          }
        )
      } catch (chargeErr) {
        console.warn(`[POST /api/series/${seriesId}/generate] Non-blocking credit charge failed:`, chargeErr)
      }
    }
    
    console.log(`[${timestamp}] [POST /api/series/${seriesId}/generate] Generation complete`)
    
    return NextResponse.json({
      success: true,
      series: formatSeriesResponse(series),
      generated: {
        fields: Object.keys(generatedData),
        episodeCount: generatedData.episodeBlueprints?.length || 0,
        model: getGeminiProductModel('series'),
        batchSize: EPISODE_BATCH_SIZE,
        requestedEpisodeCount: rawRequestedEpisodes,
        wasCapped: false
      }
    })
    
  } catch (error) {
    console.error(`[${timestamp}] [POST /api/series/${seriesId}/generate] Error:`, error)
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}

function normalizeSeriesBibleCharacters(
  rawCharacters: any[],
  localization?: CharacterLocalizationContext
): SeriesCharacter[] {
  const now = new Date().toISOString()
  const seeded = rawCharacters.map((char: any, i: number) => ({
    ...char,
    id: char.id || `char_${i}_${uuidv4().slice(0, 8)}`,
    createdAt: char.createdAt || now,
    updatedAt: now,
  }))
  const familyConsistent = enforceEnsembleFamilyConsistency(seeded, {
    defaultLocaleEthnicity: inferLocaleDefaultEthnicityHint(localization),
  })
  return familyConsistent.map((char: any) => {
    const existingLook =
      (typeof char.appearanceDescription === 'string' && char.appearanceDescription.trim()) ||
      (typeof char.appearance === 'string' && char.appearance.trim()) ||
      ''
    const composedLook = isMinimalAppearanceDescription(existingLook)
      ? composeStandingAppearanceFromAttributes(char, familyConsistent) || existingLook
      : existingLook
    return {
      ...char,
      appearance: composedLook,
      appearanceDescription: composedLook || undefined,
    } as SeriesCharacter
  })
}

/**
 * Generate full series storyline from topic
 * Uses the Series Flash workhorse with low thinking for narrative coherence at Vercel-safe latency.
 * Generates episodes in batches for reliable JSON parsing and continuity.
 */
async function generateFullSeriesStoryline(
  topic: string,
  episodeCount: number,
  options: {
    genre?: string
    tone?: string
    format?: string
    storylineMode?: SeriesStorylineMode
    seasonTitle?: string
    seasonArcDirection?: string
    storyLocale?: string
    artStyle?: string
    localization?: CharacterLocalizationContext
  }
): Promise<any> {
  const storylineMode: SeriesStorylineMode = options.storylineMode ?? 'episodic'
  const seasonTitle = options.seasonTitle?.trim() || 'Season 1'
  console.log(
    `[generateFullSeriesStoryline] Generating ${episodeCount} episodes (${storylineMode}) with Flash workhorse`
  )
  
  const format = options.format || 'narrative'
  const artStyleBlock = options.artStyle ? buildArtStylePromptBlock(options.artStyle).trim() : ''
  const mapping = getSeriesFormatMapping(format)
  const localizationBlock = mapping.nonFiction
    ? ''
    : buildCharacterLocalizationPromptBlock({
        ...options.localization,
        setting: options.localization?.setting || topic,
        storyLocale: options.storyLocale,
      })

  // The bible is authored first and then every episode batch inherits its
  // names, so the language directive has to be present from the bible onward or
  // the series ends up half-translated.
  const languageBlock = localeDirective(options.storyLocale, {
    keepEnglishFields: ['act', 'status', 'type', 'role'],
  })
  
  // Phase 1: Generate series bible ONLY (0 episodes) to prevent memory limits
  const biblePrompt = `${mapping.personaInstruction}

TOPIC: ${topic}
PRODUCTION TYPE: ${format}
STORYLINE STRUCTURE: ${storylineMode === 'serialized' ? `SERIALIZED SEASON-LONG STORYLINE (Season 1 spans ${episodeCount} continuous chapters)` : `EPISODIC (${episodeCount} standalone episodes in a shared world)`}
${options.seasonArcDirection ? `SEASON 1 ARC DIRECTION: ${options.seasonArcDirection}` : ''}
${options.genre ? `GENRE: ${options.genre}` : ''}
${options.tone ? `TONE: ${options.tone}` : ''}
TOTAL PLANNED EPISODES/INSTALLMENTS IN SEASON 1: ${episodeCount}
TO GENERATE NOW: 0

${seriesBibleTaskBlock(format, episodeCount, storylineMode, 1)}

${SERIES_CHARACTER_NAMING_BLOCK}
${localizationBlock ? `\n${localizationBlock}\n` : ''}
${mapping.mappingInstruction}
${artStyleBlock ? `${artStyleBlock}\nvisualGuidelines must describe how this locked art style appears on screen. Do not switch to a different medium.\n` : ''}${languageBlock}
Return ONLY valid JSON:
${seriesBibleSchemaBlock(format, storylineMode, episodeCount)}`

  const bibleResponse = await callLLM(
    { 
      provider: 'gemini', 
      model: getGeminiProductModel('series'),  // Flash workhorse — Pro is too slow for Vercel batch gen
      thinkingLevel: 'low',
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      timeoutMs: GENERATION_TIMEOUT_MS
    },
    biblePrompt
  )
  
  const parsed = safeParseJSON(bibleResponse)
  
  // Ensure IDs, family lineage, and standing appearances are properly normalized
  if (parsed.productionBible?.characters) {
    parsed.productionBible.characters = normalizeSeriesBibleCharacters(
      parsed.productionBible.characters,
      {
        ...options.localization,
        setting: parsed.productionBible.setting || options.localization?.setting || topic,
        timeframe: parsed.productionBible.timeframe || options.localization?.timeframe,
      }
    )
  }
  
  if (parsed.productionBible?.locations) {
    parsed.productionBible.locations = parsed.productionBible.locations.map((loc: any, i: number) => ({
      ...loc,
      id: loc.id || `loc_${i}_${uuidv4().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }))
  }

  // Extract Season 1 master arc & episode-by-episode roadmap from Phase 1 bible
  const rawSeasonArc =
    typeof parsed.productionBible?.seasonArc === 'string' && parsed.productionBible.seasonArc.trim()
      ? parsed.productionBible.seasonArc.trim()
      : options.seasonArcDirection || parsed.productionBible?.synopsis || ''
  const rawSeasonCliffhanger =
    typeof parsed.productionBible?.seasonCliffhanger === 'string' &&
    parsed.productionBible.seasonCliffhanger.trim()
      ? parsed.productionBible.seasonCliffhanger.trim()
      : undefined
  const seasonArcRoadmap = normalizeSeasonArcRoadmap(
    parsed.productionBible?.seasonArcRoadmap,
    episodeCount
  )
  const roadmapByEp = new Map(seasonArcRoadmap.map((beat) => [beat.seasonEpisodeNumber, beat]))

  // Keep clean fields on productionBible and initialize Season 1
  if (parsed.productionBible && typeof parsed.productionBible === 'object') {
    delete parsed.productionBible.seasonArc
    delete parsed.productionBible.seasonCliffhanger
    delete parsed.productionBible.seasonArcRoadmap
    parsed.productionBible.storylineMode = storylineMode
  }

  if (parsed.episodeBlueprints) {
    parsed.episodeBlueprints = parsed.episodeBlueprints.map((ep: any, i: number) => {
      const epNum = ep.episodeNumber || i + 1
      return {
        ...ep,
        id: ep.id || `ep_${epNum}_${uuidv4().slice(0, 8)}`,
        episodeNumber: epNum,
        seasonNumber: 1,
        episodeInSeason: epNum,
        seasonArcRole:
          ep.seasonArcRole ||
          roadmapByEp.get(epNum)?.arcPhase ||
          (storylineMode === 'serialized' ? computeSerializedArcPhase(epNum, episodeCount) : undefined),
        previousEpisodeRecap: ep.previousEpisodeRecap || undefined,
        status: 'blueprint',
        storyThreads: ep.storyThreads || [],
        plotDevelopments: ep.plotDevelopments || [],
        episodeHook: ep.episodeHook || ''
      }
    })
  }
  
  // Phase 2: Generate remaining episodes in batches if needed
  let generatedCount = parsed.episodeBlueprints?.length || 0
  
  while (generatedCount < episodeCount) {
    const remainingCount = episodeCount - generatedCount
    const batchSize = Math.min(remainingCount, EPISODE_BATCH_SIZE)
    const startEpisodeNum = generatedCount + 1
    
    console.log(`[generateFullSeriesStoryline] Generating batch: S1E${String(startEpisodeNum).padStart(2, '0')}-S1E${String(startEpisodeNum + batchSize - 1).padStart(2, '0')} (${storylineMode})`)
    
    // Build continuity context from existing episodes
    const existingEpisodes = parsed.episodeBlueprints || []
    const recentEpisodes = existingEpisodes.slice(-5)
    const episodeSummaries = recentEpisodes
      .map((ep: any) => `S1E${String(ep.episodeInSeason || ep.episodeNumber).padStart(2, '0')} (Ep ${ep.episodeNumber}): "${ep.title}" - ${ep.logline}${ep.episodeHook ? ` [Ending Hook: ${ep.episodeHook}]` : ''}`)
      .join('\n')

    const lastEpisode = existingEpisodes[existingEpisodes.length - 1]
    const lastBeats = Array.isArray(lastEpisode?.beats) ? lastEpisode.beats : []
    const finalBeatObj = lastBeats[lastBeats.length - 1]
    const previousEpisodeDetail = lastEpisode
      ? {
          episodeNumber: lastEpisode.episodeNumber,
          episodeInSeason: lastEpisode.episodeInSeason || lastEpisode.episodeNumber,
          title: lastEpisode.title || `Episode ${lastEpisode.episodeNumber}`,
          synopsis: lastEpisode.synopsis,
          finalBeat: finalBeatObj
            ? `${finalBeatObj.title || 'Final Beat'}: ${finalBeatObj.description || ''}`.trim()
            : undefined,
          episodeHook: lastEpisode.episodeHook,
          plotDevelopments: lastEpisode.plotDevelopments,
        }
      : undefined
    
    // Gather active story threads
    const activeThreads: StoryThread[] = []
    for (const ep of existingEpisodes) {
      if (ep.storyThreads) {
        for (const thread of ep.storyThreads) {
          const existing = activeThreads.find(t => t.id === thread.id || t.name === thread.name)
          if (existing) {
            existing.status = thread.status
          } else if (thread.status !== 'resolved') {
            activeThreads.push(thread)
          }
        }
      }
    }

    const batchPrompt = buildEpisodeBatchPrompt({
      seriesTitle: parsed.title,
      logline: parsed.logline,
      synopsis: parsed.productionBible?.synopsis || '',
      genre: parsed.genre || options.genre,
      tone: parsed.productionBible?.toneGuidelines || options.tone,
      format,
      storylineMode,
      seasonNumber: 1,
      seasonTitle,
      seasonArc: rawSeasonArc || undefined,
      seasonEpisodeStart: startEpisodeNum,
      seasonPlannedEpisodes: episodeCount,
      seasonArcRoadmap,
      previousEpisodeDetail,
      artStyle: options.artStyle,
      characters: parsed.productionBible?.characters,
      locations: parsed.productionBible?.locations,
      props: parsed.productionBible?.props,
      protagonist: parsed.productionBible?.protagonist,
      antagonistConflict: parsed.productionBible?.antagonistConflict,
      episodeSummaries,
      activeThreads,
      totalPlannedEpisodes: episodeCount,
      startEpisodeNumber: startEpisodeNum,
      count: batchSize,
      storyLocale: options.storyLocale,
    })

    const batchResponse = await callLLM(
      { 
        provider: 'gemini', 
        model: getGeminiProductModel('series'),  // Flash workhorse for batch speed
        thinkingLevel: 'low',
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        timeoutMs: GENERATION_TIMEOUT_MS
      },
      batchPrompt
    )
    
    const batchParsed = safeParseJSON(batchResponse)
    const newEpisodes = Array.isArray(batchParsed) ? batchParsed : (batchParsed.episodes || batchParsed.episodeBlueprints || [])
    
    // Add IDs and normalize season metadata
    const normalizedEpisodes = newEpisodes.map((ep: any, i: number) => {
      const epNum = startEpisodeNum + i
      return {
        ...ep,
        id: `ep_${epNum}_${uuidv4().slice(0, 8)}`,
        episodeNumber: epNum,
        seasonNumber: 1,
        episodeInSeason: epNum,
        seasonArcRole:
          (typeof ep.seasonArcRole === 'string' && ep.seasonArcRole.trim()) ||
          roadmapByEp.get(epNum)?.arcPhase ||
          (storylineMode === 'serialized' ? computeSerializedArcPhase(epNum, episodeCount) : undefined),
        previousEpisodeRecap:
          typeof ep.previousEpisodeRecap === 'string' && ep.previousEpisodeRecap.trim()
            ? ep.previousEpisodeRecap.trim()
            : undefined,
        status: 'blueprint',
        storyThreads: ep.storyThreads || [],
        plotDevelopments: ep.plotDevelopments || [],
        episodeHook: ep.episodeHook || ''
      }
    })
    
    parsed.episodeBlueprints = [...(parsed.episodeBlueprints || []), ...normalizedEpisodes]
    generatedCount = parsed.episodeBlueprints.length
    
    console.log(`[generateFullSeriesStoryline] Generated ${normalizedEpisodes.length} episodes, total: ${generatedCount}`)
  }

  // Persist Season 1 structure in productionBible.seasons
  const season1EpisodeNumbers = (parsed.episodeBlueprints || [])
    .map((ep: any) => ep.episodeNumber)
    .filter((n: unknown): n is number => typeof n === 'number')
    .sort((a: number, b: number) => a - b)

  const season1: SeriesSeason = {
    id: 'season-1',
    number: 1,
    title: seasonTitle,
    episodeNumbers: season1EpisodeNumbers,
    storylineMode,
    ...(rawSeasonArc ? { seasonArc: rawSeasonArc } : {}),
    plannedEpisodeCount: Math.max(episodeCount, season1EpisodeNumbers.length),
    ...(seasonArcRoadmap.length > 0 ? { arcRoadmap: seasonArcRoadmap } : {}),
    ...(rawSeasonCliffhanger ? { seasonCliffhanger: rawSeasonCliffhanger } : {}),
    createdAt: new Date().toISOString(),
  }
  parsed.productionBible = {
    ...(parsed.productionBible || {}),
    storylineMode,
    seasons: [season1],
  }
  
  return parsed
}

/**
 * Regenerate a specific field of the series
 */
async function regenerateSpecificField(
  series: Series,
  field: string,
  context: string,
  options: {
    genre?: string
    tone?: string
    targetEpisodeCount: number
    format?: string
    storyLocale?: string
    artStyle?: string
    localization?: CharacterLocalizationContext
  }
): Promise<any> {
  const currentBible = series.production_bible || {}
  const format = options.format || 'narrative'
  const mapping = getSeriesFormatMapping(format)
  const persona = mapping.personaInstruction
  const nonFictionGuard = mapping.nonFiction
    ? 'Do NOT invent a fictional plot, cast, antagonist, or fatal flaw. Stay with the stated subject.'
    : ''
  const languageBlock = localeDirective(options.storyLocale, {
    keepEnglishFields: ['act', 'status', 'type', 'role'],
  })
  const localizationBlock =
    !mapping.nonFiction && (field === 'characters' || field === 'protagonist')
      ? buildCharacterLocalizationPromptBlock({
          ...options.localization,
          setting: currentBible.setting || options.localization?.setting || context,
          timeframe: currentBible.timeframe || options.localization?.timeframe,
          storyLocale: options.storyLocale,
        })
      : ''

  // Limit episode generation to batches of 5 to avoid token limits
  const episodeBatchSize = Math.min(options.targetEpisodeCount, 5)
  
  const characterSchemaSnippet = `{
  "productionBible": {
    "characters": [
      {
        "id": "char_1",
        "name": "Culturally authentic full name",
        "role": "protagonist | antagonist | supporting | recurring",
        "age": "Concrete age or narrow band in English (e.g. '42' or 'early 40s')",
        "gender": "male | female | non-binary",
        "ethnicity": "Specific heritage in English (or 'Mixed [Parent A] and [Parent B] heritage' for mixed-parentage children)",
        "build": "Physical build in English",
        "hairStyle": "Hair length/texture/cut in English",
        "hairColor": "Hair color in English",
        "eyeColor": "Eye color in English",
        "keyFeature": "Distinguishing natural facial detail in English",
        "expression": "Resting demeanor in English",
        "appearance": "2-3 vivid English sentences of standing physical appearance (no clothing)",
        "defaultWardrobe": "Signature outfit grounded in setting/occupation in English",
        "description": "3-4 rich sentences: dramatic role, playable contradiction, goals, relationships",
        "personality": "Core temperament & speech style",
        "voiceDescription": "Vocal timbre, register & cadence",
        "familyRelationships": [
          {
            "relatedCharacterName": "Exact Name in cast",
            "relation": "parent_of | child_of | sibling_of | grandparent_of | grandchild_of | spouse_of",
            "biological": true
          }
        ]
      }
    ]
  }
}`

  const fieldPrompts: Record<string, string> = {
    title: `Generate a new series title for: ${context}\nCurrent title: ${series.title}\nReturn JSON: {"title": "New Title"}`,
    logline: `Generate a new logline for: ${context}\nReturn JSON: {"logline": "New logline"}`,
    synopsis: `Generate a new synopsis for: ${context}\n${nonFictionGuard}\nReturn JSON: {"productionBible": {"synopsis": "New synopsis"}}`,
    protagonist: mapping.nonFiction
      ? `Generate a narrator or host who presents the stated subject for: ${context}\nDo NOT invent a fictional protagonist or fatal flaw.\nReturn JSON matching the protagonist schema, with flaw set to a real obstacle or left factual.`
      : `Generate a new protagonist for: ${context}\nReturn JSON matching the protagonist schema`,
    antagonist: mapping.nonFiction
      ? `Generate the real issue, question, or challenge for: ${context}\nDo NOT invent a fictional antagonist.\nReturn JSON matching the antagonistConflict schema.`
      : `Generate a new antagonist/conflict for: ${context}\nReturn JSON matching the antagonistConflict schema`,
    setting: `Generate a new setting for: ${context}\nReturn JSON: {"productionBible": {"setting": "New setting", "timeframe": "Timeframe"}}`,
    episodes: `Generate ${episodeBatchSize} episode blueprints (simple: title, logline, synopsis, 3 beats each) for: ${context}\nSynopsis: ${currentBible.synopsis}\n${nonFictionGuard}\nReturn JSON: {"episodeBlueprints": [...]}`,
    characters: mapping.nonFiction
      ? `Generate narrators, hosts, or real subjects for: ${context}\nDo NOT invent a fictional cast.\nExisting: ${JSON.stringify(currentBible.characters || [])}\nReturn JSON matching:\n${characterSchemaSnippet}`
      : `Generate a deeply realized, story-aligned ensemble cast (preserving main anchors if cohesive, or upgrading thin stubs with rich physicality, localization, and family genetics) for: ${context}\nSynopsis: ${currentBible.synopsis || ''}\nSetting: ${currentBible.setting || ''}\nExisting cast context: ${JSON.stringify(currentBible.characters || [])}\nReturn JSON matching:\n${characterSchemaSnippet}`
  }
  
  const prompt = fieldPrompts[field]
  if (!prompt) {
    throw new Error(`Unknown field to regenerate: ${field}`)
  }
  
  const fullPrompt = `${persona} ${prompt}
${options.genre ? `Genre: ${options.genre}` : ''}
${options.tone ? `Tone: ${options.tone}` : ''}
Production type: ${format}
${mapping.mappingInstruction}
${options.artStyle ? buildArtStylePromptBlock(options.artStyle) : ''}
${field === 'characters' || field === 'protagonist' ? SERIES_CHARACTER_NAMING_BLOCK : ''}
${localizationBlock}
${languageBlock}
Return ONLY valid JSON.`

  const response = await callLLM(
    { provider: 'gemini', model: getGeminiProductModel('series'), thinkingLevel: 'low' },
    fullPrompt
  )
  
  return safeParseJSON(response)
}

/**
 * Merge new episode blueprints with existing ones
 */
function mergeEpisodeBlueprints(
  existing: SeriesEpisodeBlueprint[],
  generated: SeriesEpisodeBlueprint[]
): SeriesEpisodeBlueprint[] {
  const merged = [...existing]
  
  for (const newEp of generated) {
    const existingIndex = merged.findIndex(ep => ep.episodeNumber === newEp.episodeNumber)
    if (existingIndex >= 0) {
      // Don't overwrite started/completed episodes
      if (merged[existingIndex].status === 'blueprint') {
        merged[existingIndex] = { ...merged[existingIndex], ...newEp, id: merged[existingIndex].id }
      }
    } else {
      merged.push(newEp)
    }
  }
  
  return merged.sort((a, b) => a.episodeNumber - b.episodeNumber)
}

/**
 * Increment semantic version
 */
function incrementVersion(version: string): string {
  const parts = version.split('.')
  const patch = parseInt(parts[2] || '0', 10) + 1
  return `${parts[0] || '1'}.${parts[1] || '0'}.${patch}`
}

/**
 * Format series for API response
 */
function formatSeriesResponse(series: Series) {
  return {
    id: series.id,
    userId: series.user_id,
    title: series.title,
    logline: series.logline,
    genre: series.genre,
    targetAudience: series.target_audience,
    status: series.status,
    maxEpisodes: series.max_episodes,
    episodeCount: series.episode_blueprints?.length || 0,
    startedCount: series.episode_blueprints?.filter(ep => ep.projectId).length || 0,
    completedCount: series.episode_blueprints?.filter(ep => ep.status === 'completed').length || 0,
    productionBible: series.production_bible,
    episodeBlueprints: series.episode_blueprints,
    metadata: series.metadata,
    createdAt: series.created_at,
    updatedAt: series.updated_at
  }
}

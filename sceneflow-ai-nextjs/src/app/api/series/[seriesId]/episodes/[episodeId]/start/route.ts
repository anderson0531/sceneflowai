import { NextRequest, NextResponse } from 'next/server'
import '@/models'
import { Series } from '@/models/Series'
import { Project } from '@/models/Project'
import { sequelize } from '@/config/database'
import { resolveUser } from '@/lib/userHelper'
import { resolveContentIntentFromMetadata } from '@/lib/content/contentIntent'
import { createAudienceDefinition } from '@/lib/types/audienceResonance'
import { resolveSeriesArtStyle } from '@/lib/series/seriesIdeation'
import {
  buildEpisodeBlueprintBrief,
  resolveSeriesTone,
} from '@/lib/series/episodeBlueprintBrief'
import {
  ensureSeasons,
  getEpisodePositionInSeason,
  resolveSeriesStorylineMode,
} from '@/lib/series/seasons'
import { getArtStylePresetName } from '@/lib/treatment/blueprintFoundation'
import { resolveSeriesArtStyleSpec, serializeArtStyleValue } from '@/lib/artStyle/globalArtStyle'
import { v4 as uuidv4 } from 'uuid'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: Promise<{ seriesId: string; episodeId: string }>
}

/**
 * POST /api/series/[seriesId]/episodes/[episodeId]/start
 * 
 * Start a project from an episode blueprint
 * Creates a new project linked to the series with pre-populated treatment
 * 
 * Body:
 * - userId: Required. User UUID or email
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const timestamp = new Date().toISOString()
  const { seriesId, episodeId } = await params
  
  try {
    await sequelize.authenticate()
    
    const series = await Series.findByPk(seriesId)
    if (!series) {
      return NextResponse.json({ success: false, error: 'Series not found' }, { status: 404 })
    }
    
    const body = await request.json()
    const { userId } = body
    
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Missing userId' }, { status: 401 })
    }
    
    let resolvedUserId: string
    try {
      const resolvedUser = await resolveUser(userId)
      resolvedUserId = resolvedUser.id
    } catch (err) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }
    
    // Find the episode blueprint
    const episodeIndex = series.episode_blueprints?.findIndex(ep => ep.id === episodeId) ?? -1
    if (episodeIndex < 0) {
      return NextResponse.json({ success: false, error: 'Episode not found' }, { status: 404 })
    }
    
    const episode = series.episode_blueprints[episodeIndex]
    
    // Check if episode already has a project
    if (episode.projectId) {
      const existingProject = await Project.findByPk(episode.projectId)
      if (existingProject) {
        return NextResponse.json({
          success: false,
          error: 'Episode already has a project',
          projectId: episode.projectId
        }, { status: 409 })
      }
    }
    
    const bible = series.production_bible || {}
    
    // Build the project metadata with series-inherited data
    const treatmentFromEpisode = buildTreatmentFromEpisode(episode, bible, series)
    const visionPhaseCharacters = buildVisionPhaseCharacters(episode, bible)
    const { locationReferences, objectReferences } = buildVisionPhaseReferences(bible)
    
    const seriesMeta = (series.metadata || {}) as Record<string, any>
    const seasons = ensureSeasons(bible, series.episode_blueprints || [], seriesMeta)
    const epPosition = getEpisodePositionInSeason(episode, seasons)
    const storylineMode = resolveSeriesStorylineMode(bible, seriesMeta, epPosition.season)

    // Build Blueprint prime input from series data for auto-generation
    const blueprintPrimeInput = buildEpisodeBlueprintBrief(episode, bible, series, {
      allEpisodes: series.episode_blueprints || [],
      season: epPosition.season,
      storylineMode,
    })
    const seriesTone = resolveSeriesTone(bible)
    console.log(`[${timestamp}] [DEBUG_START_PROJECT] Built prime input (len: ${blueprintPrimeInput.length}):`, blueprintPrimeInput.substring(0, 100).replace(/\n/g, ' '));

    // Inherit the shared audience definition & locked Global Art Style from the series
    // so every episode blueprint and production matches the Shared Continuity Library.
    const seriesArtStyleSpec = {
      ...resolveSeriesArtStyleSpec({
        seriesId,
        seriesTitle: series.title,
        metadata: seriesMeta,
        productionBible: bible,
      }),
      confirmed: true,
      source: 'series' as const,
      lockedBySeriesId: seriesId,
      lockedBySeriesTitle: series.title,
    }
    const seriesArtStyle = serializeArtStyleValue(seriesArtStyleSpec)
    const seriesArtStyleName =
      seriesArtStyleSpec.presetId && seriesArtStyleSpec.presetId !== 'custom'
        ? getArtStylePresetName(seriesArtStyle)
        : seriesArtStyleSpec.stylePrompt || seriesArtStyleSpec.title
    const seriesDef = seriesMeta.audienceDefinition as
      | { description?: string }
      | undefined
    const inheritedAudienceDefinition =
      seriesDef?.description || series.target_audience
        ? createAudienceDefinition({
            ...(seriesDef || {}),
            description: seriesDef?.description || series.target_audience || '',
            source: 'series',
          })
        : undefined

    // Create the project
    const project = await Project.create({
      user_id: resolvedUserId,
      series_id: seriesId,
      episode_number: episode.episodeNumber,
      title: `${series.title} - Ep ${episode.episodeNumber}: ${episode.title}`,
      description: episode.synopsis || episode.logline,
      genre: series.genre,
      target_audience: inheritedAudienceDefinition?.description || undefined,
      status: 'draft',
      current_step: 'ideation',
      step_progress: {},
      metadata: {
        // Series context
        seriesId,
        seriesTitle: series.title,
        audienceDefinition: inheritedAudienceDefinition || undefined,
        targetAudience: inheritedAudienceDefinition?.description || undefined,
        episodeId,
        episodeNumber: episode.episodeNumber,
        seasonNumber: epPosition.seasonNumber,
        episodeInSeason: epPosition.episodeInSeason,
        storylineMode,
        format: series.metadata?.format || 'narrative',
        genre: series.genre || undefined,
        tone: seriesTone,
        artStyle: seriesArtStyle,
        artStyleSpec: seriesArtStyleSpec,
        aspectRatio: bible.aesthetic?.aspectRatio || '16:9',
        ...(seriesMeta.productionStrategy
          ? { productionStrategy: seriesMeta.productionStrategy }
          : {}),
        contentIntent: resolveContentIntentFromMetadata({
          format: series.metadata?.format,
          genre: series.genre,
        }),
        // Blueprint prime input for auto-generation in Studio
        blueprintPrimeInput,
        
        // Episode seed from series bible (do not store under approvedTreatment
        // so Studio does not mistake the ungenerated episode outline for a
        // completed Blueprint and skip first-pass generation)
        episodeSeed: {
          ...treatmentFromEpisode,
          artStyle: seriesArtStyle,
          artStyleSpec: seriesArtStyleSpec,
          visual_style: seriesArtStyleName,
        },
        
        // Vision phase with inherited characters & locked Series Art Style
        visionPhase: {
          artStyle: seriesArtStyle,
          artStyleSpec: seriesArtStyleSpec,
          characters: visionPhaseCharacters,
          scenes: [],
          references: {
            locationReferences,
            objectReferences,
            sceneReferences: [],
          },
          generationSettings: {
            imageStyle: seriesArtStyleName,
            aspectRatio: bible.aesthetic?.aspectRatio || '16:9'
          }
        },
        
        // Series reference library reference (enforces Series Art Style Lock across Production)
        seriesBibleRef: {
          version: bible.version,
          seriesTitle: series.title,
          aesthetic: {
            ...(bible.aesthetic || {}),
            artStyle: seriesArtStyle,
            artStyleSpec: seriesArtStyleSpec,
            artStyleLocked: true,
            visualStyle: seriesArtStyleName,
          },
          syncedAt: new Date().toISOString()
        }
      }
    })
    
    // Update episode blueprint with project link
    const updatedBlueprints = [...series.episode_blueprints]
    updatedBlueprints[episodeIndex] = {
      ...episode,
      projectId: project.id,
      status: 'in_progress'
    }
    
    await series.update({
      episode_blueprints: updatedBlueprints,
      status: series.status === 'draft' ? 'active' : series.status
    })
    
    console.log(`[${timestamp}] [POST /api/series/${seriesId}/episodes/${episodeId}/start] Created project ${project.id}`)
    
    return NextResponse.json({
      success: true,
      project: {
        id: project.id,
        title: project.title,
        seriesId,
        episodeNumber: episode.episodeNumber,
        status: project.status,
        currentStep: project.current_step
      },
      episode: {
        id: episode.id,
        episodeNumber: episode.episodeNumber,
        title: episode.title,
        status: 'in_progress'
      }
    })
    
  } catch (error) {
    console.error(`[${timestamp}] [POST /api/series/${seriesId}/episodes/${episodeId}/start] Error:`, error)
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}

/**
 * Build a treatment object from episode blueprint and series bible
 */
function buildTreatmentFromEpisode(episode: any, bible: any, series: any) {
  // Map episode beats to treatment beat format
  const beats = (episode.beats || []).map((beat: any, index: number) => ({
    id: `beat_${index + 1}`,
    act: beat.act || 1,
    number: beat.beatNumber || index + 1,
    beat_title: beat.title,
    beat_description: beat.description,
    scene_elements: {
      visual: '',
      audio: '',
      narrative_point: beat.description
    }
  }))
  
  // Get character names for the treatment
  const characterNames = (episode.characters || [])
    .map((ec: any) => {
      const char = bible.characters?.find((c: any) => c.id === ec.characterId)
      return char?.name || ec.characterId
    })
    .filter(Boolean)
  
  return {
    title: episode.title,
    logline: episode.logline || `Episode ${episode.episodeNumber} of ${series.title}`,
    synopsis: episode.synopsis || '',
    genre: series.genre || '',
    tone_style: bible.toneGuidelines || '',
    visual_language: bible.visualGuidelines || '',
    characters: characterNames,
    beats,
    // Series context for continuity
    seriesContext: {
      seriesTitle: series.title,
      seriesLogline: series.logline,
      setting: bible.setting,
      protagonist: bible.protagonist,
      antagonistConflict: bible.antagonistConflict,
      // Storyline continuity data
      storyThreads: (bible.storyThreads || []).filter((t: any) => t.status !== 'resolved'),
      keyEvents: bible.keyEvents || [],
      episodeSummaries: bible.episodeSummaries || [],
      consistencyRules: bible.consistencyRules || [],
      worldBuildingNotes: bible.worldBuildingNotes || [],
      unresolvedHooks: bible.unresolvedHooks || [],
      toneGuidelines: bible.toneGuidelines,
      visualGuidelines: bible.visualGuidelines,
    }
  }
}

/**
 * Build vision phase characters from series bible
 */
function buildVisionPhaseReferences(bible: any) {
  const now = new Date().toISOString()
  const locationReferences = (bible.locations || []).map((loc: any) => ({
    id: loc.id,
    location: loc.name,
    locationDisplay: loc.name,
    imageUrl: loc.referenceImageUrl || '',
    sourceSceneIndex: 0,
    sourceSceneHeading: loc.name,
    pinnedAt: now,
    description: loc.description || loc.visualDescription,
    autoExtracted: false,
  }))

  const objectReferences = (bible.props || []).map((prop: any) => ({
    id: prop.id,
    type: 'object' as const,
    name: prop.name,
    description: prop.description,
    imageUrl: prop.referenceImageUrl,
    category: 'prop',
    createdAt: prop.createdAt || now,
  }))

  return { locationReferences, objectReferences }
}

function buildVisionPhaseCharacters(episode: any, bible: any) {
  const episodeCharacterIds = (episode.characters || []).map((ec: any) => ec.characterId)
  const sourceChars = Array.isArray(bible.characters) ? bible.characters : []
  const filtered =
    episodeCharacterIds.length > 0
      ? sourceChars.filter((char: any) => episodeCharacterIds.includes(char.id))
      : sourceChars
  const chosen = filtered.length > 0 ? filtered : sourceChars

  return chosen.map((char: any) => {
    const episodeChar = episode.characters?.find((ec: any) => ec.characterId === char.id)
    const standingAppearance = char.appearanceDescription || char.appearance || ''
    const refUrl = char.referenceImageUrl || char.referenceImage || char.referenceUrl || null
    return {
      id: char.id,
      name: char.name,
      role: episodeChar?.role || char.role,
      description: char.description,
      appearance: standingAppearance,
      appearanceDescription: standingAppearance,
      age: char.age,
      ageRange: char.age ? String(char.age) : undefined,
      gender: char.gender,
      ethnicity: char.ethnicity,
      build: char.build,
      hairStyle: char.hairStyle,
      hairColor: char.hairColor,
      eyeColor: char.eyeColor,
      keyFeature: char.keyFeature,
      expression: char.expression,
      defaultWardrobe: char.defaultWardrobe,
      wardrobeAccessories: char.wardrobeAccessories,
      voiceDescription: char.voiceDescription,
      familyRelationships: char.familyRelationships,
      personality: char.personality,
      backstory: char.backstory,
      wardrobes: char.wardrobes,
      referenceUrl: refUrl,
      referenceImage: refUrl,
      voiceId: char.voiceId,
      // Inherited from series for visual consistency
      lockedPromptTokens: char.lockedPromptTokens,
      // Episode-specific arc
      episodeArc: episodeChar?.episodeArc,
    }
  })
}


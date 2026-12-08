import { NextRequest, NextResponse } from 'next/server'
import '@/models' // Import all models to register associations
import { Op } from 'sequelize'
import { Series, DEFAULT_MAX_EPISODES } from '@/models/Series'
import { Project } from '@/models/Project'
import SeriesAssignment from '@/models/SeriesAssignment'
import WorkspaceMember from '@/models/WorkspaceMember'
import { isDatabaseCircuitOpen, sequelize } from '@/config/database'
import { resolveUser, resolveUserId } from '@/lib/userHelper'
import { getAuthenticatedUserId } from '@/lib/projectAccess'
import { resolveContentIntentFromMetadata } from '@/lib/content/contentIntent'
import { buildAccessibleSeriesWhere } from '@/lib/producer/workspaceProjectsQuery'
import {
  getAllUiSandboxSeries,
  getUiSandboxSeries,
  isDemoSeriesId,
} from '@/lib/demo/uiSandboxSeries'

// Disable caching for this route
export const dynamic = 'force-dynamic'
export const revalidate = 0

/**
 * GET /api/series
 * 
 * Query params:
 * - userId: Required. User UUID or email to resolve
 * - id: Optional. Fetch single series by ID
 * - page: Optional. Pagination page (default: 1)
 * - pageSize: Optional. Items per page (default: 20, max: 50)
 * - status: Optional. Filter by status ('draft', 'active', 'completed', 'archived')
 * - includeEpisodes: Optional. Include linked project data for episodes (default: false)
 */
export async function GET(request: NextRequest) {
  const timestamp = new Date().toISOString()
  
  try {
    console.log(`[${timestamp}] [GET /api/series] Request received`)
    
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    let userIdParam = searchParams.get('userId') || request.headers.get('x-user-id') || undefined
    
    // Fetch single series by ID
    if (id) {
      console.log(`[${timestamp}] [GET /api/series] Fetching single series by id:`, id)
      if (isDemoSeriesId(id)) {
        const response = NextResponse.json({
          success: true,
          series: getUiSandboxSeries(id),
          demoMode: true,
        })
        response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        return response
      }
      
      const series = await Series.findByPk(id)
      if (!series) {
        return NextResponse.json({ success: false, error: 'Series not found' }, { status: 404 })
      }
      
      // Optionally include episode project data
      const includeEpisodes = searchParams.get('includeEpisodes') === 'true'
      let episodeProjects: any[] = []
      
      if (includeEpisodes) {
        const projectIds = series.episode_blueprints
          ?.filter(ep => ep.projectId)
          .map(ep => ep.projectId) || []
        
        if (projectIds.length > 0) {
          episodeProjects = await Project.findAll({
            where: { id: projectIds },
            attributes: ['id', 'title', 'status', 'current_step', 'step_progress', 'updated_at']
          })
        }
      }
      
      const response = NextResponse.json({
        success: true,
        series: formatSeriesResponse(series, episodeProjects)
      })
      response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
      return response
    }
    
    // List series for user (prefer canonical authenticated session user first)
    const sessionUserId = await getAuthenticatedUserId(request)
    let resolvedUserId: string | null = sessionUserId

    if (!resolvedUserId) {
      if (!userIdParam) {
        return NextResponse.json({ success: false, error: 'Missing userId' }, { status: 401 })
      }
      if (isDatabaseCircuitOpen()) {
        return NextResponse.json(
          { success: false, error: 'Unable to resolve user account' },
          { status: 503 }
        )
      }
      try {
        resolvedUserId = await resolveUserId(userIdParam)
      } catch (err) {
        console.error(`[${timestamp}] [GET /api/series] Failed to resolve user:`, err)
        if (process.env.ALLOW_DEMO_FALLBACK === 'true' && process.env.NODE_ENV !== 'production') {
          const demoSeries = getAllUiSandboxSeries()
          return NextResponse.json({
            success: true,
            series: demoSeries,
            page: 1,
            pageSize: 20,
            total: demoSeries.length,
            demoFallback: true,
          })
        }
        return NextResponse.json(
          { success: false, error: 'Unable to resolve user account' },
          { status: 503 }
        )
      }
    }
    
    const page = Math.max(1, Number(searchParams.get('page') || '1'))
    const pageSize = Math.min(100, Math.max(1, Number(searchParams.get('pageSize') || '20')))
    const offset = (page - 1) * pageSize
    const status = searchParams.get('status')
    const workspaceOwnerId = searchParams.get('workspaceOwnerId') || undefined
    const isSummary =
      searchParams.get('summary') === '1' || searchParams.get('summary') === 'true'

    const baseAccessWhere = await buildAccessibleSeriesWhere(resolvedUserId, {
      activeWorkspaceOwnerId: workspaceOwnerId,
    })
    const where: any =
      status && ['draft', 'active', 'completed', 'archived'].includes(status)
        ? { [Op.and]: [baseAccessWhere, { status }] }
        : baseAccessWhere
    
    const { rows, count } = await Series.findAndCountAll({
      where,
      ...(isSummary
        ? {
            attributes: [
              'id',
              'user_id',
              'title',
              'logline',
              'genre',
              'status',
              'max_episodes',
              'created_at',
              'updated_at',
              [
                sequelize.literal(
                  `CASE WHEN jsonb_typeof(episode_blueprints) = 'array' THEN jsonb_array_length(episode_blueprints) ELSE 0 END`
                ),
                'episodeCount',
              ],
              [
                sequelize.literal(
                  `COALESCE((SELECT COUNT(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(episode_blueprints) = 'array' THEN episode_blueprints ELSE '[]'::jsonb END) el WHERE COALESCE(el->>'projectId', '') <> ''), 0)`
                ),
                'startedCount',
              ],
              [
                sequelize.literal(
                  `COALESCE((SELECT COUNT(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(episode_blueprints) = 'array' THEN episode_blueprints ELSE '[]'::jsonb END) el WHERE el->>'status' = 'completed'), 0)`
                ),
                'completedCount',
              ],
              [
                sequelize.literal(
                  `jsonb_strip_nulls(jsonb_build_object('thumbnailUrl', metadata->'thumbnailUrl', 'posterUrl', metadata->'posterUrl', 'contentIntent', metadata->'contentIntent'))`
                ),
                'metadata',
              ],
            ],
          }
        : {}),
      order: [['updated_at', 'DESC']],
      limit: pageSize,
      offset
    })

    // Batch-hydrate assigned PMs for returned series (skip for lightweight dashboard summary cards)
    const assignedMembersBySeries = new Map<
      string,
      Array<{ memberUserId: string; memberEmail: string; role: string }>
    >()
    const seriesIds = rows.map((s) => s.id)
    if (!isSummary && seriesIds.length > 0) {
      try {
        const pageAssignments = await SeriesAssignment.findAll({
          where: { series_id: { [Op.in]: seriesIds } },
          attributes: ['series_id', 'member_user_id', 'owner_user_id'],
        })
        if (pageAssignments.length > 0) {
          const memberUserIds = Array.from(new Set(pageAssignments.map((a) => a.member_user_id)))
          const ownerIds = Array.from(new Set(pageAssignments.map((a) => a.owner_user_id)))
          const memberRows = await WorkspaceMember.findAll({
            where: {
              owner_user_id: { [Op.in]: ownerIds },
              member_user_id: { [Op.in]: memberUserIds },
              status: 'active',
            },
            attributes: ['owner_user_id', 'member_user_id', 'member_email', 'role'],
          })
          const infoMap = new Map<string, { memberEmail: string; role: string }>()
          for (const mr of memberRows) {
            if (mr.member_user_id) {
              infoMap.set(`${mr.owner_user_id}:${mr.member_user_id}`, {
                memberEmail: mr.member_email,
                role: mr.role,
              })
            }
          }
          for (const sa of pageAssignments) {
            const info = infoMap.get(`${sa.owner_user_id}:${sa.member_user_id}`)
            if (!info) continue
            const list = assignedMembersBySeries.get(sa.series_id) || []
            list.push({
              memberUserId: sa.member_user_id,
              memberEmail: info.memberEmail,
              role: info.role,
            })
            assignedMembersBySeries.set(sa.series_id, list)
          }
        }
      } catch (hydrateErr) {
        console.warn(`[${timestamp}] [GET /api/series] PM hydration skipped:`, hydrateErr)
      }
    }
    
    const seriesList = rows.map((s) =>
      isSummary
        ? {
            id: s.id,
            userId: s.user_id,
            title: s.title,
            logline: s.logline,
            genre: s.genre,
            status: s.status,
            maxEpisodes: s.max_episodes,
            episodeCount: Number((s as any).getDataValue?.('episodeCount') ?? 0),
            startedCount: Number((s as any).getDataValue?.('startedCount') ?? 0),
            completedCount: Number((s as any).getDataValue?.('completedCount') ?? 0),
            metadata: s.metadata || {},
            createdAt: s.created_at,
            updatedAt: s.updated_at,
            assignedMembers: [],
          }
        : {
            ...formatSeriesResponse(s),
            assignedMembers: assignedMembersBySeries.get(s.id) || [],
          }
    )
    const includeSandbox = searchParams.get('includeSandbox') === '1'
    const mergedSeries =
      includeSandbox && page === 1 && !seriesList.some((s) => isDemoSeriesId(s.id))
        ? [...getAllUiSandboxSeries(), ...seriesList]
        : seriesList
    
    const response = NextResponse.json({
      success: true,
      series: mergedSeries,
      page,
      pageSize,
      total: count + (mergedSeries.length - seriesList.length)
    })
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
    return response
    
  } catch (error) {
    console.error(`[${timestamp}] [GET /api/series] Error:`, error)
    const { searchParams } = new URL(request.url)
    const requestedId = searchParams.get('id')
    if (requestedId && isDemoSeriesId(requestedId)) {
      return NextResponse.json({
        success: true,
        series: getUiSandboxSeries(requestedId),
        demoMode: true,
      })
    }
    if (!requestedId) {
      const demoSeries = getAllUiSandboxSeries()
      return NextResponse.json({
        success: true,
        series: demoSeries,
        page: 1,
        pageSize: 20,
        total: demoSeries.length,
        demoFallback: true,
      })
    }
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}

/**
 * POST /api/series
 * 
 * Create a new series
 * 
 * Body:
 * - userId: Required. User UUID or email
 * - title: Required. Series title
 * - logline: Optional. Series logline
 * - genre: Optional. Series genre
 * - targetAudience: Optional. Target audience
 * - maxEpisodes: Optional. Max episodes (default: 20, max: 30)
 * - productionBible: Optional. Initial reference library data
 * - episodeBlueprints: Optional. Initial episode blueprints
 */
export async function POST(request: NextRequest) {
  const timestamp = new Date().toISOString()
  
  try {
    console.log(`[${timestamp}] [POST /api/series] Request received`)
    
    await sequelize.authenticate()
    
    const body = await request.json()
    const {
      userId,
      title,
      logline,
      genre,
      targetAudience,
      maxEpisodes,
      productionBible,
      episodeBlueprints,
      metadata
    } = body || {}
    
    if (!title || typeof title !== 'string') {
      return NextResponse.json({ success: false, error: 'title is required' }, { status: 400 })
    }
    
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Missing userId' }, { status: 401 })
    }
    
    let resolvedUserId: string
    try {
      const resolvedUser = await resolveUser(userId)
      resolvedUserId = resolvedUser.id
    } catch (err) {
      console.error(`[${timestamp}] [POST /api/series] Failed to resolve user:`, err)
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }
    
    let validatedMaxEpisodes = DEFAULT_MAX_EPISODES
    if (maxEpisodes !== undefined) {
      const requestedMax = Number(maxEpisodes)
      if (!Number.isFinite(requestedMax) || requestedMax < 1) {
        return NextResponse.json({
          success: false,
          error: 'Episode count must be at least 1',
        }, { status: 400 })
      }
      validatedMaxEpisodes = Math.floor(requestedMax)
    }
    
    // Validate episode blueprints count
    if (episodeBlueprints?.length > validatedMaxEpisodes) {
      return NextResponse.json({
        success: false,
        error: `Episode blueprints (${episodeBlueprints.length}) exceed max episodes (${validatedMaxEpisodes})`
      }, { status: 400 })
    }
    
    // Build initial reference library
    const initialBible = {
      version: '1.0.0',
      lastUpdated: new Date().toISOString(),
      logline: logline || '',
      synopsis: productionBible?.synopsis || '',
      setting: productionBible?.setting || '',
      protagonist: productionBible?.protagonist || { characterId: '', name: '', goal: '' },
      antagonistConflict: productionBible?.antagonistConflict || { type: 'character', description: '' },
      aesthetic: productionBible?.aesthetic || {},
      characters: productionBible?.characters || [],
      locations: productionBible?.locations || [],
      ...productionBible
    }
    
    const enrichedMetadata = {
      ...(metadata || {}),
      ...(metadata?.format && {
        contentIntent: resolveContentIntentFromMetadata({
          format: metadata.format,
          genre: genre || metadata.genre,
        }),
      }),
    }

    const series = await Series.create({
      user_id: resolvedUserId,
      title,
      logline,
      genre,
      target_audience: targetAudience,
      status: 'draft',
      max_episodes: validatedMaxEpisodes,
      production_bible: initialBible,
      episode_blueprints: episodeBlueprints || [],
      metadata: enrichedMetadata
    })
    
    console.log(`[${timestamp}] [POST /api/series] Created series:`, series.id)
    
    return NextResponse.json({
      success: true,
      series: formatSeriesResponse(series)
    })
    
  } catch (error) {
    console.error(`[${timestamp}] [POST /api/series] Error:`, error)
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}

/**
 * Format series for API response
 */
function formatSeriesResponse(series: Series, episodeProjects?: any[]) {
  const episodeCount = series.episode_blueprints?.length || 0
  const startedCount = series.episode_blueprints?.filter(ep => ep.projectId).length || 0
  const completedCount = series.episode_blueprints?.filter(ep => ep.status === 'completed').length || 0
  
  // Merge episode project data if available
  let blueprintsWithProjectData = series.episode_blueprints || []
  if (episodeProjects?.length) {
    const projectMap = new Map(episodeProjects.map(p => [p.id, p]))
    blueprintsWithProjectData = blueprintsWithProjectData.map(ep => ({
      ...ep,
      project: ep.projectId ? projectMap.get(ep.projectId) : undefined
    }))
  }
  
  return {
    id: series.id,
    userId: series.user_id,
    title: series.title,
    logline: series.logline,
    genre: series.genre,
    targetAudience: series.target_audience,
    status: series.status,
    maxEpisodes: series.max_episodes,
    episodeCount,
    startedCount,
    completedCount,
    productionBible: series.production_bible,
    episodeBlueprints: blueprintsWithProjectData,
    metadata: series.metadata,
    createdAt: series.created_at,
    updatedAt: series.updated_at
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { Project } from '@/models/Project'
import { authorizeSeriesPublishingRequest } from '@/lib/series/seriesPublishingServer'
import { cloneSceneFromSourceEpisode } from '@/lib/series/seriesSceneImport'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: Promise<{ seriesId: string; episodeId: string }>
}

/**
 * POST /api/series/[seriesId]/episodes/[episodeId]/import-scene
 *
 * Scoped one-way "Import Existing Scene" callback (e.g., "Previously on…" or shared
 * family milestone flashback). Copies a single scene from another episode inside the
 * same Series into the target episode's Project without mutating the source episode.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { seriesId, episodeId } = await params
    const auth = await authorizeSeriesPublishingRequest(request, seriesId, 'write')
    if (!auth.ok) return auth.response

    const body = (await request.json().catch(() => ({}))) as {
      sourceEpisodeId?: string
      sourceSceneId?: string
      sourceSceneIndex?: number
      insertAtIndex?: number
      includeProductionMedia?: boolean
    }

    if (!body.sourceEpisodeId) {
      return NextResponse.json(
        { success: false, error: 'sourceEpisodeId is required' },
        { status: 400 }
      )
    }

    const blueprints = auth.data.series.episode_blueprints || []
    const targetEp = blueprints.find((ep) => ep.id === episodeId)
    const sourceEp = blueprints.find((ep) => ep.id === body.sourceEpisodeId)

    if (!targetEp || !sourceEp) {
      return NextResponse.json(
        { success: false, error: 'Both source and target episodes must belong to this series' },
        { status: 404 }
      )
    }
    if (!targetEp.projectId || !sourceEp.projectId) {
      return NextResponse.json(
        {
          success: false,
          error: 'Both source and target episodes must have started projects before importing a scene',
        },
        { status: 400 }
      )
    }

    const [sourceProject, targetProject] = await Promise.all([
      Project.findByPk(sourceEp.projectId),
      Project.findByPk(targetEp.projectId),
    ])

    if (!sourceProject || !targetProject) {
      return NextResponse.json(
        { success: false, error: 'Source or target episode project not found' },
        { status: 404 }
      )
    }

    const cloned = cloneSceneFromSourceEpisode({
      sourceMetadata: (sourceProject.metadata || {}) as Record<string, unknown>,
      targetMetadata: (targetProject.metadata || {}) as Record<string, unknown>,
      sourceEpisodeNumber: sourceEp.episodeNumber,
      sourceSceneId: body.sourceSceneId,
      sourceSceneIndex: body.sourceSceneIndex,
      insertAtIndex: body.insertAtIndex,
      includeProductionMedia: body.includeProductionMedia !== false,
    })

    await targetProject.update({ metadata: cloned.updatedTargetMetadata })

    return NextResponse.json({
      success: true,
      newSceneId: cloned.newSceneId,
      insertedAtIndex: cloned.insertedAtIndex,
      sourceEpisodeNumber: sourceEp.episodeNumber,
      targetEpisodeNumber: targetEp.episodeNumber,
    })
  } catch (error) {
    console.error('[Series Episode Import Scene POST]', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Scene import failed' },
      { status: 500 }
    )
  }
}

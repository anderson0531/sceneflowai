import { NextRequest, NextResponse } from 'next/server'
import Project from '@/models/Project'
import { sequelize } from '@/config/database'
import { loadProjectProduction } from '@/lib/projects/loadProjectRead'
import { getSceneBeats, isBeatExcluded } from '@/lib/script/beatMigration'
import { findSceneById, getVisionScriptScenes } from '@/lib/script/resolveSceneById'
import { appendSceneRender } from '@/lib/projects/appendSceneRender'
import { savePreVisMaster } from '@/lib/projects/savePreVisMaster'
import {
  mergePublishingMetadataPatch,
  type PublishingMetadataPatch,
} from '@/lib/projects/deltaProjectSave'
import { mergeSceneProductionData } from '@/lib/storyboard/mergeProductionMedia'
import { tryFastProductionScenePatch } from '@/lib/projects/fastProductionScenePatch'
import { isDatabaseUnavailableError } from '@/lib/database/connectionDiagnostics'
import type { ProductionStream } from '@/components/vision/scene-production/types'
import type { PreVisMasterAsset } from '@/types/publishingAssets'
import { getUiSandboxProject, isDemoProjectId } from '@/lib/demo/uiSandboxProject'

// Allow enough budget for lock wait + targeted single-scene merge under load
export const maxDuration = 60

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * GET production takes/streams without the rest of project metadata.
 * Project GET omits this blob so the Function response stays under 4.5MB.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    if (!id || !UUID_REGEX.test(id)) {
      return NextResponse.json({ error: 'Invalid project ID format' }, { status: 400 })
    }

    if (isDemoProjectId(id)) {
      let dbProduction: Record<string, unknown> | null = null
      try {
        dbProduction = await loadProjectProduction(id)
      } catch {
        dbProduction = null
      }
      const hasDbScenes =
        dbProduction &&
        typeof dbProduction === 'object' &&
        dbProduction.scenes &&
        typeof dbProduction.scenes === 'object' &&
        Object.keys(dbProduction.scenes as Record<string, unknown>).length > 0
      const production = hasDbScenes
        ? dbProduction
        : getUiSandboxProject(id).metadata?.visionPhase?.production || { scenes: {} }
      const response = NextResponse.json({
        success: true,
        projectId: id,
        production,
        demoMode: !hasDbScenes,
      })
      response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0, private')
      return response
    }

    const production = await loadProjectProduction(id)
    if (!production) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }
    const response = NextResponse.json({
      success: true,
      projectId: id,
      production,
    })
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0, private')
    return response
  } catch (error: any) {
    console.error('[Projects GET Production] Error:', {
      message: error?.message,
      stack: error?.stack?.substring(0, 500),
    })
    return NextResponse.json(
      { error: error?.message || 'Failed to load production data' },
      { status: 500 }
    )
  }
}

/**
 * PATCH endpoint for updating only scene production data
 * This is a lightweight endpoint that only updates the production.scenes portion
 * of the project metadata, avoiding the 413 payload size error from sending
 * the entire project metadata.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json()
    
    const { sceneId, productionData, appendStream, previsMaster, publishingPatch } = body

    if (publishingPatch && typeof publishingPatch === 'object') {
      if (isDemoProjectId(id)) {
        return NextResponse.json({
          success: true,
          projectId: id,
          updatedAt: new Date().toISOString(),
          demoMode: true,
        })
      }
      await sequelize.authenticate()
      const txResult = await sequelize.transaction(async (transaction) => {
        await sequelize.query("SET LOCAL lock_timeout = '15000ms'", { transaction })
        const project = await Project.findByPk(id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        })
        if (!project) {
          return { notFound: true as const }
        }
        const updatedMetadata = mergePublishingMetadataPatch(
          project.metadata || {},
          publishingPatch as PublishingMetadataPatch
        )
        await project.update({ metadata: updatedMetadata }, { transaction })
        return { notFound: false as const }
      })
      if (txResult.notFound) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 })
      }
      return NextResponse.json({
        success: true,
        projectId: id,
        updatedAt: new Date().toISOString(),
      })
    }

    if (previsMaster && typeof previsMaster === 'object') {
      const asset = previsMaster as PreVisMasterAsset
      const mp4Url = typeof asset.mp4Url === 'string' ? asset.mp4Url.trim() : ''
      const language = typeof asset.language === 'string' && asset.language.trim() ? asset.language.trim() : 'en'
      if (!mp4Url) {
        return NextResponse.json(
          { error: 'previsMaster requires mp4Url' },
          { status: 400 }
        )
      }
      if (isDemoProjectId(id)) {
        return NextResponse.json({
          success: true,
          projectId: id,
          language,
          updatedAt: new Date().toISOString(),
          demoMode: true,
        })
      }
      await sequelize.authenticate()
      const saved = await savePreVisMaster({
        projectId: id,
        asset: { ...asset, mp4Url, language },
      })
      if (!saved) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 })
      }
      return NextResponse.json({
        success: true,
        projectId: id,
        language,
        mp4Url,
        updatedAt: new Date().toISOString(),
      })
    }

    if (!sceneId) {
      return NextResponse.json(
        { error: 'Missing required field: sceneId' },
        { status: 400 }
      )
    }

    if (isDemoProjectId(id)) {
      return NextResponse.json({
        success: true,
        projectId: id,
        sceneId,
        streamId: appendStream?.id,
        updatedAt: new Date().toISOString(),
        demoMode: true,
      })
    }

    if (appendStream) {
      const stream = appendStream as ProductionStream
      const downloadUrl = typeof stream?.mp4Url === 'string' ? stream.mp4Url.trim() : ''
      const streamType = stream?.streamType === 'animatic' ? 'animatic' : stream?.streamType
      if (!stream?.id || !downloadUrl || (streamType !== 'video' && streamType !== 'animatic')) {
        return NextResponse.json(
          { error: 'appendStream requires id, streamType, and mp4Url' },
          { status: 400 }
        )
      }

      console.log('[Projects PATCH Production] Append render:', {
        projectId: id,
        sceneId,
        streamId: stream.id,
        timestamp: new Date().toISOString(),
      })

      await sequelize.authenticate()
      const saved = await appendSceneRender({
        projectId: id,
        sceneId,
        stream: { ...stream, streamType, mp4Url: downloadUrl, status: 'complete' },
        previousUrl: typeof body.previousUrl === 'string' ? body.previousUrl : undefined,
      })
      if (!saved) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 })
      }

      return NextResponse.json({
        success: true,
        projectId: id,
        sceneId,
        streamId: stream.id,
        updatedAt: new Date().toISOString(),
      })
    }

    if (!productionData) {
      return NextResponse.json(
        { error: 'Missing required fields: sceneId and productionData' },
        { status: 400 }
      )
    }

    console.log('[Projects PATCH Production] Request:', {
      projectId: id,
      sceneId,
      segmentsCount: productionData.segments?.length || 0,
      timestamp: new Date().toISOString()
    })

    const fastResult = await tryFastProductionScenePatch({
      projectId: id,
      sceneId,
      productionData,
      lockTimeoutMs: 15_000,
    })

    if (fastResult.kind === 'not_found') {
      console.error('[Projects PATCH Production] Project not found:', id)
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    if (fastResult.kind === 'handled') {
      console.log('[Projects PATCH Production] Targeted jsonb_set updated successfully:', {
        projectId: id,
        sceneId,
        timestamp: fastResult.updatedAt,
      })
      return NextResponse.json({
        success: true,
        projectId: id,
        sceneId,
        updatedAt: fastResult.updatedAt,
      })
    }

    await sequelize.authenticate()

    const txResult = await sequelize.transaction(async (transaction) => {
      await sequelize.query("SET LOCAL lock_timeout = '15000ms'", { transaction })
      const project = await Project.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      })
      if (!project) {
        return { notFound: true as const, totalProductionScenes: 0 }
      }

      // Get existing metadata under row lock so concurrent script PUTs are never clobbered
      const existingMetadata = project.metadata || {}
      const existingVisionPhase = existingMetadata.visionPhase || {}
      const existingProduction = existingVisionPhase.production || {}
      const existingProductionScenes = existingProduction.scenes || {}
      const existingSceneData = existingProductionScenes[sceneId]
      const scriptScene = findSceneById(
        getVisionScriptScenes(existingVisionPhase as Record<string, unknown>),
        sceneId
      ).scene
      const preserveBeatIds = scriptScene
        ? getSceneBeats(scriptScene)
            .filter((beat) => isBeatExcluded(beat))
            .map((beat) => beat.beatId)
        : []
      const mergedProductionData = mergeSceneProductionData(existingSceneData, productionData, {
        preserveBeatIds,
      })

      // Update only the specific scene's production data
      const updatedProductionScenes = {
        ...existingProductionScenes,
        [sceneId]: mergedProductionData,
      }

      // Build minimal update - only touch production.scenes
      const updatedMetadata = {
        ...existingMetadata,
        visionPhase: {
          ...existingVisionPhase,
          production: {
            ...existingProduction,
            lastUpdated: new Date().toISOString(),
            scenes: updatedProductionScenes,
          },
        },
      }

      await project.update({ metadata: updatedMetadata }, { transaction })
      return {
        notFound: false as const,
        totalProductionScenes: Object.keys(updatedProductionScenes).length,
      }
    })

    if (txResult.notFound) {
      console.error('[Projects PATCH Production] Project not found:', id)
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    console.log('[Projects PATCH Production] Updated successfully:', {
      projectId: id,
      sceneId,
      totalProductionScenes: txResult.totalProductionScenes,
      timestamp: new Date().toISOString(),
    })

    return NextResponse.json({
      success: true,
      projectId: id,
      sceneId,
      updatedAt: new Date().toISOString()
    })

  } catch (error: any) {
    const pgCode = error?.parent?.code || error?.original?.code || error?.code
    const errMsg = String(error?.message || '')
    console.error('[Projects PATCH Production] Error:', {
      pgCode,
      message: errMsg,
      stack: error?.stack?.substring(0, 500)
    })

    if (pgCode === '55P03' || /lock timeout/i.test(errMsg)) {
      return NextResponse.json(
        {
          error: 'Project is currently busy saving. Please retry in a moment.',
          code: 'PROJECT_BUSY',
          retryable: true,
        },
        { status: 503, headers: { 'Retry-After': '2' } }
      )
    }

    if (isDatabaseUnavailableError(error)) {
      return NextResponse.json(
        {
          error: 'Database temporarily unavailable. Please retry in a moment.',
          code: 'DATABASE_UNAVAILABLE',
          retryable: true,
        },
        { status: 503, headers: { 'Retry-After': '3' } }
      )
    }

    return NextResponse.json(
      { error: error?.message || 'Failed to update production data' },
      { status: 500 }
    )
  }
}

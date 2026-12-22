import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import Project from '../../../../models/Project'
import { sequelize } from '../../../../config/database'
import { directBeatStills } from '@/lib/intelligence/beat-still-director'
import type { ProjectLookbook } from '@/lib/intelligence/project-lookbook-fallback'
import {
  readScenesFromVisionMetadata,
  writeScenesIntoVisionMetadata,
} from '@/lib/sceneGeneration/attachSceneDirectionsToScript'
import { resolveProjectArtStyle } from '@/lib/vision/artStyle'
import { readFilmingStyleFromMetadata } from '@/lib/script/filmingStyle'
import { generateSceneContentHash } from '@/lib/utils/contentHash'
import {
  applyOptimizedShotPatches,
  getShotDirectionTextConcurrency,
  runShotDirectionChunks,
  shotDirectionCatalogFromPhase,
} from '@/lib/vision/shotDirectionBatch'
import { syncSceneDirectionToContinuityCatalog } from '@/lib/vision/saveBeatDirection'
import { mergeScenePreservingMedia } from '@/lib/storyboard/mergeSceneMedia'
import type { LocationReference, VisualReference } from '@/types/visionReferences'
import {
  directSandboxBeatStillsFallback,
  getUiSandboxProject,
  isDemoProjectId,
} from '@/lib/demo/uiSandboxProject'

export const runtime = 'nodejs'
export const maxDuration = 300

/** Leave a 60s cushion for DB row lock + persistence before Vercel's 300s SIGKILL. */
const DIRECT_SHOTS_SOFT_DEADLINE_MS = 240_000
const DIRECT_SHOTS_CHUNK_TIMEOUT_MS = 45_000
const DIRECT_SHOTS_CHUNK_TOTAL_TIMEOUT_MS = 75_000

/**
 * One scene of sequential 2-shot continuity optimization.
 *
 * Still Director runs in sequential 2-beat chunks (`SHOT_DIRECTION_BEAT_CHUNK = 2`)
 * under a route-level soft deadline so completed patches are always persisted to
 * Postgres before Vercel's 300s runtime ceiling.
 */
export async function POST(req: NextRequest) {
  const requestStartedAt = Date.now()
  try {
    const body = (await req.json()) as Record<string, unknown>
    const projectId = typeof body.projectId === 'string' ? body.projectId : ''
    const sceneIndex = typeof body.sceneIndex === 'number' ? body.sceneIndex : -1
    const force = body.force === true
    const allowUnboundReferences = body.allowUnboundReferences === true
    const beatIds = Array.isArray(body.beatIds)
      ? body.beatIds.map((id) => String(id).trim()).filter(Boolean)
      : undefined
    if (!projectId || sceneIndex < 0) {
      return NextResponse.json(
        { error: 'projectId and sceneIndex are required' },
        { status: 400 }
      )
    }

    const demoMode = isDemoProjectId(projectId)
    if (!demoMode) {
      const session = await getServerSession(authOptions)
      if (!session?.user?.id) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
      try {
        await sequelize.authenticate()
      } catch {
        // Project lookup still attempted; some environments lazy-connect.
      }
    }

    const project = demoMode
      ? (getUiSandboxProject() as unknown as { metadata?: Record<string, any> })
      : await Project.findByPk(projectId)
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    const visionPhase = project.metadata?.visionPhase || {}
    const scenes = readScenesFromVisionMetadata(project.metadata)
    const scene = scenes[sceneIndex]
    if (!scene) {
      return NextResponse.json({ error: 'Scene not found' }, { status: 404 })
    }

    const initialCharacters = Array.isArray(visionPhase.characters) ? visionPhase.characters : []
    const initialLocationReferences = Array.isArray(visionPhase.references?.locationReferences)
      ? visionPhase.references.locationReferences
      : []
    const initialObjectReferences = Array.isArray(visionPhase.references?.objectReferences)
      ? visionPhase.references.objectReferences
      : []

    const filmingStyle = readFilmingStyleFromMetadata(
      project.metadata as Record<string, unknown> | undefined
    )

    const deadlineAtMs = requestStartedAt + DIRECT_SHOTS_SOFT_DEADLINE_MS

    const directed = await runShotDirectionChunks({
      scene: scene as Record<string, unknown>,
      sceneIdx: sceneIndex,
      catalog: shotDirectionCatalogFromPhase(visionPhase),
      characters: initialCharacters,
      locationReferences: initialLocationReferences,
      objectReferences: initialObjectReferences,
      allowUnboundReferences,
      filmingStyle,
      concurrency: getShotDirectionTextConcurrency(),
      force,
      ...(beatIds && beatIds.length > 0 ? { beatIds } : {}),
      deadlineAtMs,
      signal: req.signal,
      direct: async (request, context) => {
        const remainingMs =
          typeof context?.remainingBudgetMs === 'number'
            ? Math.max(10_000, Math.floor(context.remainingBudgetMs))
            : DIRECT_SHOTS_CHUNK_TOTAL_TIMEOUT_MS
        const chunkTotalTimeoutMs = Math.min(DIRECT_SHOTS_CHUNK_TOTAL_TIMEOUT_MS, remainingMs)
        const chunkTimeoutMs = Math.min(DIRECT_SHOTS_CHUNK_TIMEOUT_MS, chunkTotalTimeoutMs)
        try {
          return await directBeatStills(request, {
            signal: context?.signal ?? req.signal,
            timeoutMs: chunkTimeoutMs,
            totalTimeoutMs: chunkTotalTimeoutMs,
          })
        } catch (err) {
          if (demoMode) {
            return directSandboxBeatStillsFallback(request as any)
          }
          throw err
        }
      },
    })

    const applyAndPersist = async (
      fresh: {
        metadata?: Record<string, any>
        update?: (values: Record<string, unknown>, options?: { transaction?: any }) => Promise<unknown>
      },
      transaction?: any
    ) => {
      const freshPhase = fresh.metadata?.visionPhase || {}
      const freshScenes = readScenesFromVisionMetadata(fresh.metadata)
      if (!freshScenes[sceneIndex]) {
        return { kind: 'scene_not_found' as const }
      }

      const characters = Array.isArray(freshPhase.characters)
        ? freshPhase.characters
            .filter((character: unknown) => Boolean(character && typeof character === 'object'))
            .map(
              (
                character: {
                  id?: string
                  name?: string
                  referenceImage?: string
                  type?: string
                  [key: string]: unknown
                }
              ) => ({
                ...character,
                id: character?.id,
                name: String(character?.name ?? ''),
                referenceImage: character?.referenceImage,
                type: character?.type,
              })
            )
        : []
      const rawObjectReferences: VisualReference[] = Array.isArray(
        freshPhase.references?.objectReferences
      )
        ? freshPhase.references.objectReferences
            .filter(
              (object: { id?: string }) =>
                Boolean(object && typeof object === 'object' && String(object?.id ?? ''))
            )
            .map((object: Record<string, unknown>) => ({
              ...(object as unknown as VisualReference),
              id: String(object?.id ?? ''),
              name: String(object?.name ?? ''),
            }))
        : []
      const rawLocationReferences: LocationReference[] = Array.isArray(
        freshPhase.references?.locationReferences
      )
        ? freshPhase.references.locationReferences
            .filter(
              (location: { id?: string }) =>
                Boolean(location && typeof location === 'object' && String(location?.id ?? ''))
            )
            .map((location: Record<string, unknown>) => ({
              ...(location as unknown as LocationReference),
              id: String(location?.id ?? ''),
            }))
        : []

      let workingScenes = freshScenes
      let workingCharacters = characters
      let workingLocationReferences = rawLocationReferences
      let workingObjectReferences = rawObjectReferences
      let charactersChanged = false
      let locationsChanged = false
      let objectsChanged = false

      if (allowUnboundReferences) {
        const preSyncedCatalog = syncSceneDirectionToContinuityCatalog({
          scenes: workingScenes,
          sceneIdx: sceneIndex,
          characters: workingCharacters,
          locationReferences: workingLocationReferences,
          objectReferences: workingObjectReferences,
        })
        workingScenes = preSyncedCatalog.scenes
        workingCharacters = preSyncedCatalog.characters as typeof characters
        workingLocationReferences = preSyncedCatalog.locationReferences
        workingObjectReferences = preSyncedCatalog.objectReferences
        charactersChanged = preSyncedCatalog.charactersChanged
        locationsChanged = preSyncedCatalog.locationsChanged
        objectsChanged = preSyncedCatalog.objectsChanged
      }

      const applied = applyOptimizedShotPatches({
        scenes: workingScenes,
        sceneIdx: sceneIndex,
        patches: directed.patches,
        characters: workingCharacters,
        locationReferences: workingLocationReferences,
        objectReferences: workingObjectReferences,
        promptComposition: {
          artStyleAnchor: resolveProjectArtStyle(fresh.metadata),
          lookbook: freshPhase.lookbook as ProjectLookbook | undefined,
        },
        force,
        allowUnboundReferences,
      })

      if (allowUnboundReferences) {
        const syncedCatalog = syncSceneDirectionToContinuityCatalog({
          scenes: applied.scenes,
          sceneIdx: sceneIndex,
          characters: workingCharacters,
          locationReferences: workingLocationReferences,
          objectReferences: workingObjectReferences,
        })
        applied.scenes = syncedCatalog.scenes
        workingCharacters = syncedCatalog.characters as typeof characters
        workingLocationReferences = syncedCatalog.locationReferences
        workingObjectReferences = syncedCatalog.objectReferences
        charactersChanged = charactersChanged || syncedCatalog.charactersChanged
        locationsChanged = locationsChanged || syncedCatalog.locationsChanged
        objectsChanged = objectsChanged || syncedCatalog.objectsChanged
      }

      let hashRepaired = false
      if (applied.scenes[sceneIndex] && typeof applied.scenes[sceneIndex] === 'object') {
        const targetScene = mergeScenePreservingMedia(
          freshScenes[sceneIndex] as Record<string, unknown>,
          applied.scenes[sceneIndex] as Record<string, unknown>
        ) as Record<string, unknown>
        targetScene.shotDirectionNeedsRefresh = directed.deferred > 0
        if (targetScene.sceneDirection && typeof targetScene.sceneDirection === 'object') {
          const nextHash = generateSceneContentHash(targetScene)
          const priorHash = (targetScene.sceneDirection as Record<string, unknown>).basedOnContentHash
          if (priorHash !== nextHash) {
            hashRepaired = true
            ;(targetScene.sceneDirection as Record<string, unknown>).basedOnContentHash = nextHash
          }
        }
        applied.scenes[sceneIndex] = targetScene
      }

      const shouldPersist =
        !demoMode &&
        (applied.optimized > 0 ||
          charactersChanged ||
          locationsChanged ||
          objectsChanged ||
          hashRepaired) &&
        typeof fresh.update === 'function'
      if (shouldPersist) {
        let nextMetadata = writeScenesIntoVisionMetadata(fresh.metadata, applied.scenes)
        if (charactersChanged || locationsChanged || objectsChanged) {
          const nextVisionPhase = { ...(nextMetadata.visionPhase || {}) }
          if (charactersChanged) {
            nextVisionPhase.characters = workingCharacters
          }
          if (locationsChanged || objectsChanged) {
            const nextReferences = { ...(nextVisionPhase.references || {}) }
            if (locationsChanged) {
              nextReferences.locationReferences = workingLocationReferences
            }
            if (objectsChanged) {
              nextReferences.objectReferences = workingObjectReferences
            }
            nextVisionPhase.references = nextReferences
          }
          nextMetadata = { ...nextMetadata, visionPhase: nextVisionPhase }
        }
        await fresh.update(
          {
            metadata: nextMetadata,
          },
          transaction ? { transaction } : undefined
        )
      }

      return { kind: 'ok' as const, applied }
    }

    const persistOutcome = demoMode
      ? await applyAndPersist(
          getUiSandboxProject() as unknown as {
            metadata?: Record<string, any>
            update?: (values: Record<string, unknown>) => Promise<unknown>
          }
        )
      : typeof (sequelize as { transaction?: unknown })?.transaction === 'function'
        ? await sequelize.transaction(async (transaction) => {
            const fresh = await Project.findByPk(projectId, {
              transaction,
              lock: transaction.LOCK?.UPDATE,
            })
            if (!fresh) return { kind: 'project_not_found' as const }
            return applyAndPersist(fresh as any, transaction)
          })
        : await (async () => {
            const fresh = await Project.findByPk(projectId)
            if (!fresh) return { kind: 'project_not_found' as const }
            return applyAndPersist(fresh as any)
          })()

    if (persistOutcome.kind === 'project_not_found') {
      return NextResponse.json({ error: 'Project not found after shot direction' }, { status: 404 })
    }
    if (persistOutcome.kind === 'scene_not_found') {
      return NextResponse.json({ error: 'Scene not found after shot direction' }, { status: 404 })
    }

    const { applied } = persistOutcome

    if (directed.deferred > 0) {
      console.warn(
        `[direct-scene-shots] Soft deadline reached for scene ${sceneIndex + 1}; persisted ${applied.optimized} shot(s), deferred ${directed.deferred} shot(s)`
      )
    }

    return NextResponse.json({
      success: true,
      optimized: applied.optimized,
      failed: directed.failed,
      deferred: directed.deferred,
      ...(directed.deferredBeatIds.length > 0
        ? { deferredBeatIds: directed.deferredBeatIds }
        : {}),
      skipped: applied.skipped,
      requested: directed.requested,
      scene: applied.scenes[sceneIndex],
    })
  } catch (error: unknown) {
    console.error('[direct-scene-shots] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}

import { NextRequest, NextResponse } from 'next/server'
import Project from '../../../../models/Project'
import { sequelize } from '../../../../config/database'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { runExpress } from '@/lib/sceneGeneration/expressOrchestrator'
import type { ExpressEvent, ExpressOptions } from '@/lib/sceneGeneration/types'
import { auditStoryboardSceneMedia } from '@/lib/storyboard/mergeSceneMedia'
import { mergeExpressOrchestratedScenes } from '@/lib/audio/cleanupAudio'
import { resolveStoryboardScenes } from '@/lib/storyboard/resolveStoryboardScenes'
import { syncPromoSharedBeatsToSourceScenes } from '@/lib/publish/buildPromoScene'
import {
  formatReferenceReadinessMessage,
  resolveProjectSceneReferenceReadiness,
} from '@/lib/vision/referenceReadiness'
import { resolveProjectArtStyle } from '@/lib/vision/artStyle'
import { mergeTranslationsByLanguage } from '@/lib/storyboard/playerTranslations'
import { fastJsonFingerprint } from '@/lib/projects/deltaProjectSave'

export const runtime = 'nodejs'
export const maxDuration = 600

/**
 * Track active Express SSE runs per projectId on this instance so starting a
 * new run after cancelling immediately aborts any lingering orchestrator for
 * the same project.
 */
const activeProjectExpressControllers = new Map<string, AbortController>()

interface ExpressRequest {
  projectId: string
  language?: string
  artStyle?: string
  includeMusic?: boolean
  includeEndFrames?: boolean
  missingFramesOnly?: boolean
  includeSFX?: boolean
  regenerate?: boolean
  imageQuality?: string
  storyboardQuality?: 'draft' | 'final'
  stillGenerationMode?: 'standard' | 'creative'
  finalizeOnly?: boolean
  mode?: 'batch' | 'scene'
  sceneIndices?: number[]
  dialogueOnly?: boolean
  framesOnly?: boolean
  selectedFrameKeys?: string[]
  /** Optional bounded concurrency override (clamped 1..6; 1 = strictly sequential). */
  concurrencyOverride?: number
  /** Optional override for Vertex 429 fail-fast behavior (false during sequential recovery). */
  failFastOnRateLimit?: boolean
}

function injectResolvedScenesIntoProject(project: any, resolvedScenes: any[]): void {
  if (!resolvedScenes.length) return
  const metadata = project.metadata || {}
  const visionPhase = metadata.visionPhase || {}
  const nested = !!visionPhase?.script?.script?.scenes?.length

  if (!metadata.visionPhase) metadata.visionPhase = visionPhase
  if (!metadata.visionPhase.script) metadata.visionPhase.script = visionPhase.script || {}

  if (nested) {
    if (!metadata.visionPhase.script.script) metadata.visionPhase.script.script = {}
    metadata.visionPhase.script.script.scenes = resolvedScenes
  } else {
    metadata.visionPhase.script.scenes = resolvedScenes
  }

  project.metadata = metadata
}

function getOrchestratedScenes(project: any): any[] {
  const visionPhase = project.metadata?.visionPhase || {}
  return (
    visionPhase?.script?.script?.scenes ||
    visionPhase?.script?.scenes ||
    []
  )
}

function getFreshDbScenes(freshVisionPhase: any): any[] {
  return (
    freshVisionPhase?.script?.script?.scenes ||
    freshVisionPhase?.script?.scenes ||
    []
  )
}

/**
 * Cheap fingerprint of the Express-mutable project slices so consecutive
 * `onSceneCheckpoint` -> `onSceneComplete` -> final save hooks skip redundant
 * full-project `SELECT ... FOR UPDATE` + JSONB `UPDATE` roundtrips when nothing
 * changed since the last committed persist.
 */
function fingerprintExpressPersistState(
  orchestratedProject: any,
  sceneIndices?: number[]
): string {
  const visionPhase = orchestratedProject?.metadata?.visionPhase || {}
  const allScenes = getOrchestratedScenes(orchestratedProject)
  const scopedScenes =
    Array.isArray(sceneIndices) && sceneIndices.length > 0
      ? allScenes.filter(
          (scene, idx) =>
            sceneIndices.includes(idx) ||
            scene?.cinematicType === 'promo' ||
            scene?.isPromo === true
        )
      : allScenes
  return fastJsonFingerprint({
    scenes: scopedScenes,
    lookbook: visionPhase.lookbook,
    translations: visionPhase.translations,
    playerLabels: visionPhase.playerLabels,
  })
}

async function persistExpressScenes(
  projectId: string,
  orchestratedProject: any,
  options: ExpressOptions,
  auditLabel?: string
): Promise<void> {
  await sequelize.transaction(async (transaction) => {
    const freshProject = await Project.findByPk(projectId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!freshProject) return

    const freshMetadata = freshProject.metadata || {}
    const freshVisionPhase = freshMetadata.visionPhase || {}
    const orchestratedVisionPhase = orchestratedProject?.metadata?.visionPhase || {}
    const nested = !!freshVisionPhase?.script?.script?.scenes?.length

    const freshDbScenes = getFreshDbScenes(freshVisionPhase)
    const orchestratedScenes = syncPromoSharedBeatsToSourceScenes(
      getOrchestratedScenes(orchestratedProject)
    )

    if (auditLabel) {
      console.log(`[Express] Storyboard audit ${auditLabel}:`, {
        freshDb: auditStoryboardSceneMedia(freshDbScenes),
        orchestrated: auditStoryboardSceneMedia(orchestratedScenes),
      })
    }

    const mergedScenes = syncPromoSharedBeatsToSourceScenes(
      mergeExpressOrchestratedScenes(orchestratedScenes, freshDbScenes)
    )

    if (auditLabel) {
      console.log(`[Express] Storyboard audit after merge ${auditLabel}:`, {
        merged: auditStoryboardSceneMedia(mergedScenes),
      })
    }

    await freshProject.update(
      {
        metadata: {
          ...freshMetadata,
          visionPhase: {
            ...freshVisionPhase,
            ...(orchestratedVisionPhase.translations
              ? {
                  translations: mergeTranslationsByLanguage(
                    freshVisionPhase.translations as Record<string, Record<string, any>> | undefined,
                    orchestratedVisionPhase.translations as Record<string, Record<string, any>>
                  ),
                }
              : {}),
            ...(orchestratedVisionPhase.playerLabels
              ? {
                  playerLabels: {
                    ...((freshVisionPhase.playerLabels as Record<string, unknown>) || {}),
                    ...(orchestratedVisionPhase.playerLabels as Record<string, unknown>),
                  },
                }
              : {}),
            ...(orchestratedVisionPhase.lookbook
              ? { lookbook: orchestratedVisionPhase.lookbook }
              : {}),
            artStyle:
              options.artStyle ||
              resolveProjectArtStyle(freshMetadata) ||
              freshVisionPhase.artStyle ||
              'photorealistic',
            scenes: mergedScenes,
            scriptUpdatedAt: new Date().toISOString(),
            script: nested
              ? {
                  ...freshVisionPhase.script,
                  script: {
                    ...freshVisionPhase.script?.script,
                    scenes: mergedScenes,
                  },
                }
              : {
                  ...freshVisionPhase.script,
                  scenes: mergedScenes,
                },
          },
        },
      },
      { transaction }
    )
  })
}

export async function POST(req: NextRequest) {
  let body: ExpressRequest
  try {
    body = await req.json()
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body' },
      { status: 400 }
    )
  }

  const {
    projectId,
    language = 'en',
    artStyle = 'photorealistic',
    includeMusic = false,
    includeSFX = false,
    includeEndFrames = false,
    missingFramesOnly = false,
    regenerate = false,
    imageQuality,
    storyboardQuality,
    stillGenerationMode,
    finalizeOnly = false,
    mode = 'batch',
    sceneIndices,
    dialogueOnly = false,
    framesOnly = false,
    selectedFrameKeys,
    concurrencyOverride: rawConcurrencyOverride,
    failFastOnRateLimit: rawFailFastOnRateLimit,
  } = body || {}

  const concurrencyOverride =
    typeof rawConcurrencyOverride === 'number' && Number.isFinite(rawConcurrencyOverride)
      ? Math.max(1, Math.min(6, Math.floor(rawConcurrencyOverride)))
      : undefined
  const failFastOnRateLimit =
    typeof rawFailFastOnRateLimit === 'boolean'
      ? rawFailFastOnRateLimit
      : concurrencyOverride === 1
        ? false
        : undefined

  if (!projectId) {
    return NextResponse.json({ error: 'projectId is required' }, { status: 400 })
  }

  // Auth check (supports user session OR authenticated internal worker calls)
  const internalSecret = process.env.INTERNAL_JOB_SECRET || 'sceneflow-internal'
  const isInternalJob = req.headers.get('x-internal-job') === internalSecret
  const internalUserId = isInternalJob ? req.headers.get('x-user-id')?.trim() : undefined
  const session = internalUserId ? null : await getServerSession(authOptions)
  const userId = internalUserId || session?.user?.id || session?.user?.email
  if (!userId) {
    return NextResponse.json(
      { error: 'Authentication required' },
      { status: 401 }
    )
  }

  await sequelize.authenticate()
  const project = await Project.findByPk(projectId)
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  // Merge fragmented storyboard storage before orchestrator reads scenes
  const visionPhase = project.metadata?.visionPhase || {}
  const resolvedScenes = syncPromoSharedBeatsToSourceScenes(
    resolveStoryboardScenes({
      script: visionPhase.script,
      visionPhaseScenes: visionPhase.scenes,
    })
  )
  if (resolvedScenes.length > 0) {
    injectResolvedScenesIntoProject(project, resolvedScenes)
  }

  // Fail before the SSE stream opens, so the client gets one clear error
  // instead of a per-scene preflight failure for every scene in the run.
  //
  // Scoped to the scenes the run covers, so the client's own scene-scoped
  // check and this one reach the same verdict.
  if (!dialogueOnly) {
    const scopedIndices = Array.isArray(sceneIndices) ? sceneIndices : null
    const readiness = resolveProjectSceneReferenceReadiness(project, scopedIndices)
    if (!readiness.ready) {
      return NextResponse.json(
        {
          error: formatReferenceReadinessMessage(
            readiness,
            scopedIndices?.length ? 'scene' : 'project'
          ),
          code: 'MISSING_REFERENCE_IMAGES',
          missingCast: readiness.missingCast,
          missingWardrobe: readiness.missingWardrobe,
          missingLocations: readiness.missingLocations,
          missingObjects: readiness.missingObjects,
        },
        { status: 422 }
      )
    }
  }

  const protocol = req.headers.get('x-forwarded-proto') || 'http'
  const host = req.headers.get('host') || 'localhost:3000'
  const baseUrl = `${protocol}://${host}`
  const authCookie = req.headers.get('cookie') || ''

  const projectGlobalArtStyle = resolveProjectArtStyle(project.metadata)
  const hasSeriesArtLock = Boolean(
    project.metadata?.seriesId &&
      projectGlobalArtStyle &&
      projectGlobalArtStyle !== 'photorealistic'
  )
  const effectiveArtStyle = hasSeriesArtLock
    ? projectGlobalArtStyle
    : body.artStyle && body.artStyle !== 'photorealistic'
      ? body.artStyle
      : projectGlobalArtStyle || artStyle || 'photorealistic'

  const options: ExpressOptions & {
    concurrencyOverride?: number
    failFastOnRateLimit?: boolean
  } = {
    projectId,
    language,
    artStyle: effectiveArtStyle,
    includeMusic,
    includeSFX,
    includeEndFrames: !!includeEndFrames,
    missingFramesOnly: !!missingFramesOnly,
    regenerate,
    imageQuality,
    storyboardQuality,
    stillGenerationMode,
    finalizeOnly: !!finalizeOnly,
    dialogueOnly: !!dialogueOnly,
    framesOnly: !!framesOnly,
    ...(Array.isArray(selectedFrameKeys) && selectedFrameKeys.length > 0
      ? { selectedFrameKeys }
      : {}),
    mode: mode === 'scene' ? 'scene' : 'batch',
    ...(Array.isArray(sceneIndices) && sceneIndices.length > 0
      ? { sceneIndices }
      : {}),
    ...(concurrencyOverride !== undefined ? { concurrencyOverride } : {}),
    ...(typeof failFastOnRateLimit === 'boolean' ? { failFastOnRateLimit } : {}),
  }

  const encoder = new TextEncoder()

  const previousController = activeProjectExpressControllers.get(projectId)
  if (previousController && !previousController.signal.aborted) {
    console.warn(`[Express] Aborting previous in-flight run for project ${projectId}`)
    previousController.abort()
  }
  const streamAbortController = new AbortController()
  activeProjectExpressControllers.set(projectId, streamAbortController)

  const abortStream = () => {
    if (!streamAbortController.signal.aborted) {
      streamAbortController.abort()
    }
  }
  if (req.signal.aborted) {
    abortStream()
  } else {
    req.signal.addEventListener('abort', abortStream, { once: true })
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: ExpressEvent) => {
        if (streamAbortController.signal.aborted) return
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
          )
        } catch (err) {
          console.warn('[Express] SSE stream closed by client; aborting orchestrator:', err)
          abortStream()
        }
      }

      // Periodic SSE comment heartbeat keeps the HTTP stream alive across proxies/CDNs
      // during long LLM planning, image generation, or 429 cooldown windows.
      const heartbeatInterval = setInterval(() => {
        if (streamAbortController.signal.aborted) return
        try {
          controller.enqueue(encoder.encode(': keep-alive\n\n'))
        } catch {
          abortStream()
        }
      }, 15_000)

      let persistChain: Promise<void> = Promise.resolve()
      let lastPersistedFingerprint: string | null = null
      const enqueueCheckpointPersist = (auditLabel?: string): Promise<void> => {
        const next = persistChain.then(async () => {
          if (streamAbortController.signal.aborted) return
          const nextFingerprint = fingerprintExpressPersistState(project, options.sceneIndices)
          if (lastPersistedFingerprint && nextFingerprint === lastPersistedFingerprint) {
            return
          }
          await persistExpressScenes(projectId, project, options, auditLabel)
          lastPersistedFingerprint = nextFingerprint
        })
        persistChain = next.catch(() => {})
        return next
      }

      try {
        const result = await runExpress({
          project,
          options,
          baseUrl,
          authCookie,
          emit: send,
          // Combines client disconnect (signal: req.signal) with stream cancel / project supersede
          signal: streamAbortController.signal,
          onSceneCheckpoint: async (sceneIndex) => {
            if (streamAbortController.signal.aborted) return
            try {
              await enqueueCheckpointPersist()
            } catch (checkpointErr: any) {
              console.warn(
                `[Express] Mid-scene checkpoint persist failed for scene ${sceneIndex + 1}:`,
                checkpointErr?.message || checkpointErr
              )
            }
          },
          onSceneComplete: async (sceneIndex, _summary) => {
            if (streamAbortController.signal.aborted) return
            try {
              await enqueueCheckpointPersist()
              send({
                type: 'scene-persisted',
                sceneIndex,
                sceneNumber: sceneIndex + 1,
              })
            } catch (persistErr: any) {
              console.error(
                `[Express] Checkpoint persist failed for scene ${sceneIndex + 1}:`,
                persistErr?.message || persistErr
              )
            }
          },
        })

        if (!streamAbortController.signal.aborted) {
          // Final atomic DB write — orchestrated scenes are canonical
          await enqueueCheckpointPersist('before final save')

          console.log(
            `[Express] Atomic DB update complete (mode=${options.mode}, success=${result.successScenes}, failed=${result.failedScenes}, telemetry=${JSON.stringify(result.telemetry ?? {})})`
          )
        } else {
          console.log(
            `[Express] Run cancelled by client (mode=${options.mode}); skipping final DB overwrite`
          )
        }
      } catch (error: any) {
        if (!streamAbortController.signal.aborted) {
          console.error('[Express] Orchestrator error:', error)
          send({ type: 'error', error: error?.message || String(error) })
        }
      } finally {
        clearInterval(heartbeatInterval)
        if (activeProjectExpressControllers.get(projectId) === streamAbortController) {
          activeProjectExpressControllers.delete(projectId)
        }
        try {
          controller.close()
        } catch {
          // Stream already closed or cancelled
        }
      }
    },
    cancel() {
      console.log(`[Express] Client cancelled SSE stream for project ${projectId}`)
      abortStream()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
}

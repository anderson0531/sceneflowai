import { after, NextRequest, NextResponse } from 'next/server'
import Project from '@/models/Project'
import { Series } from '@/models/Series'
import CollabBlueprintFeedback from '@/models/CollabBlueprintFeedback'
import CollabChatMessage from '@/models/CollabChatMessage'
import CollabComment from '@/models/CollabComment'
import CollabParticipant from '@/models/CollabParticipant'
import CollabRecommendation from '@/models/CollabRecommendation'
import CollabScore from '@/models/CollabScore'
import CollabSession from '@/models/CollabSession'
import { sequelize } from '@/config/database'
import {
  isCloudSqlInstanceSuspendedError,
  isDatabaseUnavailableError,
} from '@/lib/database/connectionDiagnostics'
import {
  deleteProjectWithDependents,
  type CollabCleanupStep,
  type DeleteProjectGraphDeps,
} from '@/lib/projects/deleteProjectGraph'
import { loadProjectForRead } from '@/lib/projects/loadProjectRead'
import { calculateBase64Size } from '@/lib/storage/mediaStorage'
import {
  compactProjectPutAck,
  fitProjectResponseMetadata,
  slimProjectResponseMetadata,
} from '@/lib/projects/slimProjectPutPayload'
import { syncProjectSummaryMetadata } from '@/lib/projects/projectSummaryMetadata'
import { tryFastPartialScenePut } from '@/lib/projects/fastPartialScenePut'
import { isValidStoryboardMediaUrl, mergeSceneArraysForPersistence } from '@/lib/storyboard/mergeSceneMedia'
import { describeStaleScriptWrite } from '@/lib/storyboard/staleWriteDiff'
import { salvageStaleWriteMedia } from '@/lib/storyboard/staleWriteSalvage'
import { upsertBeatSfxCueOnScene } from '@/lib/script/deriveSfxFromSceneContent'
import { persistSceneAudioAtomic } from '@/lib/audio/persistSceneAudioAtomic'
import { persistSceneSfxAudioAtomic } from '@/lib/sfx/persistSceneSfxAudio'
import { mergeVisionPhaseReferences } from '@/lib/projects/mergeVisionPhaseReferences'
import {
  isUnconfirmedScriptShrink,
  scenesAfterUnconfirmedShrinkGuard,
} from '@/lib/script/scriptShrinkGuard'
import { getUiSandboxProject, isDemoProjectId } from '@/lib/demo/uiSandboxProject'
import { assertProjectAccess, getAuthenticatedUserId } from '@/lib/projectAccess'
import { canRoleDeleteProject } from '@/lib/producer/teamGovernance'
import ProjectAssignment from '@/models/ProjectAssignment'

// Increase timeout for large project updates (partial scene saves use the <500ms jsonb_set fast path)
export const maxDuration = 120

// UUID v4 regex pattern for validation
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** Prefer a real media URL; never let lite-mode 'deferred' overwrite existing images. */
function pickPersistedMediaUrl(incoming: unknown, existing: unknown): string | undefined {
  const inc = isValidStoryboardMediaUrl(incoming) ? String(incoming).trim() : undefined
  const ex = isValidStoryboardMediaUrl(existing) ? String(existing).trim() : undefined
  return inc ?? ex
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    
    // lite=true is the historical first-paint flag. Responses always strip
    // inline images, omit production unless ?include=production, drop still-
    // version prompts, and fit under the 4.5MB Function cap.
    const searchParams = request.nextUrl.searchParams
    const liteMode = searchParams.get('lite') === 'true'
    const includeProduction = searchParams.get('include') === 'production'
    
    // Validate UUID format - reject placeholder IDs like 'new-project'
    if (!id || !UUID_REGEX.test(id)) {
      console.warn(`[Projects GET by ID] Invalid project ID format: ${id}`)
      return NextResponse.json(
        { error: 'Invalid project ID format' },
        { status: 400 }
      )
    }

    let project: Awaited<ReturnType<typeof loadProjectForRead>> = null
    if (isDemoProjectId(id)) {
      // Materialized sandbox/showcase projects (e.g. 00000000-0000-4000-8000-000000000003)
      // can be edited & saved in Postgres by authenticated users. Prefer the live DB
      // row when it exists so edits (like a 40-min Blueprint) survive page reloads;
      // fall back cleanly to the static offline sandbox when absent or DB is offline.
      try {
        project = await loadProjectForRead(id, { includeProduction })
      } catch (demoReadErr) {
        console.warn('[Projects GET by ID] Demo DB read fallback to static sandbox:', demoReadErr)
      }
      if (!project) {
        const demoProject = getUiSandboxProject(id)
        const response = NextResponse.json({
          success: true,
          project: demoProject,
          demoMode: true,
        })
        response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0, private')
        response.headers.set('Pragma', 'no-cache')
        response.headers.set('Expires', '0')
        response.headers.set('X-Content-Type-Options', 'nosniff')
        return response
      }
    } else {
      project = await loadProjectForRead(id, { includeProduction })
      if (!project) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 })
      }
    }

    const rawMetadata = project.metadata || {}
    const base64Size = calculateBase64Size(rawMetadata)
    if (base64Size > 0) {
      console.log(`[Projects GET] Stripping ${Math.round(base64Size / 1024)}KB of base64 data`)
    }
    const slimmed = slimProjectResponseMetadata(rawMetadata, {
      includeProduction,
      skipBase64Strip: base64Size === 0,
      inPlace: true,
    })
    const fitted = fitProjectResponseMetadata(slimmed, { inPlace: true })
    const metadata = fitted.metadata
    const truncated = fitted.omitted.length > 0

    const payload = {
      success: true,
      project: {
        id: project.id,
        title: project.title,
        description: project.description || '',
        currentStep: project.current_step || 'ideation',
        progress: project.step_progress?.overall || 0,
        status: project.status || 'draft',
        createdAt: project.created_at,
        updatedAt: project.updated_at,
        completedSteps: Object.entries(project.step_progress || {})
          .filter(([_, v]) => v === 100)
          .map(([k]) => k),
        metadata,
      },
      ...(truncated ? { truncated: true, omitted: fitted.omitted } : {}),
      ...(liteMode && { base64Size, liteMode: true }),
    }
    console.log('[Projects GET] metadataBytes', fitted.bytes, {
      omitted: fitted.omitted,
      liteMode,
      includeProduction,
    })

    const response = NextResponse.json(payload)
    
    // Add cache control headers to prevent any caching
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0, private')
    response.headers.set('Pragma', 'no-cache')
    response.headers.set('Expires', '0')
    response.headers.set('X-Content-Type-Options', 'nosniff')

    return response
  } catch (error: any) {
    console.error('[Projects GET by ID] Error:', {
      message: error?.message,
      name: error?.name,
      code: error?.code,
      stack: error?.stack?.substring(0, 500)
    })
    
    // Provide more specific error messages
    let errorMessage = 'Failed to load project'
    let errorCode: string | undefined
    let statusCode = 500
    
    if (isCloudSqlInstanceSuspendedError(error)) {
      errorMessage =
        'Database unavailable: Cloud SQL instance (sceneflow-db) is suspended or not in a runnable state (HTTP 409). Please check Google Cloud Billing for project sceneflowai-2d3e6.'
      errorCode = 'CLOUD_SQL_SUSPENDED'
      statusCode = 503
    } else if (error?.name === 'SequelizeConnectionError' || error?.code === 'ECONNREFUSED') {
      errorMessage = 'Database connection failed'
      errorCode = 'DATABASE_UNAVAILABLE'
      statusCode = 503
    } else if (error?.name === 'SequelizeAuthenticationError') {
      errorMessage = 'Database authentication failed'
      errorCode = 'DATABASE_AUTH_FAILED'
      statusCode = 503
    } else if (error?.name === 'SequelizeConnectionRefusedError') {
      errorMessage = 'Database connection refused'
      errorCode = 'DATABASE_UNAVAILABLE'
      statusCode = 503
    } else if (error?.message?.includes('SSL')) {
      errorMessage = 'Database SSL configuration error'
      errorCode = 'DATABASE_SSL_ERROR'
      statusCode = 503
    } else if (error?.message?.includes('MaxClientsInSessionMode') || error?.message?.includes('max clients reached')) {
      errorMessage = 'Database temporarily overloaded. Please try again.'
      errorCode = 'DATABASE_OVERLOADED'
      statusCode = 503 // Service Unavailable - indicates temporary issue
    } else if (isDatabaseUnavailableError(error)) {
      errorMessage = 'Database temporarily unavailable. Please try again shortly.'
      errorCode = 'DATABASE_UNAVAILABLE'
      statusCode = 503
    }
    
    return NextResponse.json({ 
      error: errorMessage,
      code: errorCode,
      details: statusCode === 503 || process.env.NODE_ENV === 'development' ? error?.message : undefined
    }, { status: statusCode })
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json()
    
    console.log('[Projects PUT] Request received:', {
      projectId: id,
      hasMetadata: !!body.metadata,
      hasVisionPhase: !!body.metadata?.visionPhase,
      hasCharacters: !!body.metadata?.visionPhase?.characters,
      charactersCount: body.metadata?.visionPhase?.characters?.length || 0
    })
    
    // Log character reference images if present
    if (body.metadata?.visionPhase?.characters) {
      body.metadata.visionPhase.characters.forEach((char: any, idx: number) => {
        console.log(`[Projects PUT] Character ${idx + 1}: ${char.name}, hasReferenceImage: ${!!char.referenceImage}`)
      })
    }

    const isDemo = isDemoProjectId(id)
    if (isDemo) {
      // Allow authenticated users to persist edits to materialized showcase/sandbox
      // projects in Postgres instead of silently discarding them; keep unauthenticated
      // or offline sandbox sessions read-only.
      const sessionUserId = await getAuthenticatedUserId(request).catch(() => null)
      if (!sessionUserId) {
        return NextResponse.json(
          compactProjectPutAck({
            staleScriptWriteBlocked: false,
            scriptUpdatedAt:
              body?.metadata?.visionPhase?.scriptUpdatedAt || new Date().toISOString(),
          })
        )
      }
      try {
        const access = await assertProjectAccess(id, sessionUserId)
        if (!access.ok) {
          return NextResponse.json(
            compactProjectPutAck({
              staleScriptWriteBlocked: false,
              scriptUpdatedAt:
                body?.metadata?.visionPhase?.scriptUpdatedAt || new Date().toISOString(),
            })
          )
        }
      } catch (demoMatErr) {
        console.warn('[Projects PUT] Demo project materialization fallback:', demoMatErr)
        return NextResponse.json(
          compactProjectPutAck({
            staleScriptWriteBlocked: false,
            scriptUpdatedAt:
              body?.metadata?.visionPhase?.scriptUpdatedAt || new Date().toISOString(),
          })
        )
      }
    }

    // Fast path for partialSceneBatch script edits (e.g. Scene Director Apply Changes,
    // Direct Shot saves, prompt refreshes): updates only the matching scene indices via
    // Postgres jsonb_set without downloading/uploading 20-40 MB of full project metadata.
    const fastStart = Date.now()
    const fastOutcome = await tryFastPartialScenePut({ projectId: id, body }).catch((fastErr: any) => {
      const code = fastErr?.original?.code || fastErr?.parent?.code || fastErr?.code
      if (code === '55P03' || /lock timeout/i.test(String(fastErr?.message || ''))) {
        throw fastErr
      }
      console.warn('[Projects PUT] Fast partial scene path failed; falling back to full merge:', fastErr?.message || fastErr)
      return { kind: 'fallback' as const, reason: 'fast_path_error' }
    })

    if (fastOutcome.kind === 'not_found') {
      console.error('[Projects PUT] Project not found (fast path):', id)
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }
    if (fastOutcome.kind === 'handled') {
      console.log('[Projects PUT] Fast partial scene save completed:', {
        projectId: id,
        updatedScenes: fastOutcome.updatedCount,
        ms: Date.now() - fastStart,
      })
      return NextResponse.json(
        compactProjectPutAck({
          staleScriptWriteBlocked: false,
          scriptUpdatedAt: fastOutcome.scriptUpdatedAt,
        })
      )
    }

    let project!: Project
    let mergedMetadata: Record<string, unknown> = {}
    let staleScriptWriteBlocked = false

    await sequelize.transaction(async (transaction) => {
      if (typeof (sequelize as { query?: unknown })?.query === 'function') {
        await sequelize.query(`SET LOCAL lock_timeout = '20000ms'`, { transaction }).catch(() => {})
      }
      const lockedProject = await Project.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      })
      if (!lockedProject) {
        throw new Error('PROJECT_NOT_FOUND')
      }
      project = lockedProject

      if (typeof body.title === 'string' && body.title.trim()) {
        project.set('title', body.title.trim())
      }
      if (typeof body.description === 'string') {
        project.set('description', body.description)
      }

    // Update project fields - deep merge metadata to preserve existing nested data
    const existingMetadata = project.metadata || {}
    mergedMetadata = body.metadata ? { ...existingMetadata } : existingMetadata
    
    if (body.metadata) {
      // Shallow merge all top-level properties
      mergedMetadata = { ...existingMetadata, ...body.metadata }

      // Vision PUTs must not clobber fields owned by dedicated endpoints
      if (body.metadata.visionPhase) {
        if (existingMetadata.finalCut !== undefined) {
          mergedMetadata.finalCut = existingMetadata.finalCut
        }
        if (existingMetadata.storyboardShareLink !== undefined) {
          mergedMetadata.storyboardShareLink = existingMetadata.storyboardShareLink
        }
        if (existingMetadata.screeningRoomShareLink !== undefined) {
          mergedMetadata.screeningRoomShareLink = existingMetadata.screeningRoomShareLink
        }
        if (existingMetadata.storyboardRevision !== undefined) {
          mergedMetadata.storyboardRevision = existingMetadata.storyboardRevision
        }
      }
      
      // Deep merge visionPhase if it exists in both
      if (body.metadata.visionPhase && existingMetadata.visionPhase) {
        mergedMetadata.visionPhase = {
          ...existingMetadata.visionPhase,
          ...body.metadata.visionPhase
        }
        
        // CRITICAL SAFEGUARD: Prevent accidental script deletion AND stale overwrites
        // If existing has script with scenes but incoming has fewer/no scenes, preserve existing
        const existingScript = existingMetadata.visionPhase?.script
        const incomingScript = body.metadata.visionPhase?.script
        const existingSceneCount = existingScript?.script?.scenes?.length || 0
        const incomingSceneCount = incomingScript?.script?.scenes?.length || 0
        
        // [REVERSION-DEBUG] Log lightweight script comparison (avoid JSON.stringify
        // of multi-MB scene arrays inside the FOR UPDATE row lock transaction).
        console.log('[REVERSION-DEBUG][API PUT] Script comparison:', {
          existingScenes: existingSceneCount,
          incomingScenes: incomingSceneCount,
          hasTimestampGuard: !!(body.metadata.visionPhase?.scriptUpdatedAt),
          partialSceneBatch: body.partialSceneBatch === true,
        })
        
        // Track whether safeguard triggered to skip deep-merge
        let scriptSafeguardTriggered = false
        
        // RACE CONDITION GUARD: Timestamp-based stale write prevention
        // If the DB has a newer scriptUpdatedAt than the incoming payload,
        // the incoming script data is stale (e.g. from a concurrent onRegenerate call)
        // and should be ignored to prevent reverting a freshly-saved optimization.
        const existingScriptTimestamp = existingMetadata.visionPhase?.scriptUpdatedAt
        const incomingScriptTimestamp = body.metadata.visionPhase?.scriptUpdatedAt
        if (existingScriptTimestamp && incomingScriptTimestamp && incomingScript) {
          const existingTime = new Date(existingScriptTimestamp).getTime()
          const incomingTime = new Date(incomingScriptTimestamp).getTime()
          if (incomingTime < existingTime) {
            // A character count says a write was dropped, not what was in it.
            // Name the scenes and beats so the next occurrence is diagnosable
            // without reproducing it.
            const droppedChanges = describeStaleScriptWrite(
              existingScript?.script?.scenes,
              incomingScript?.script?.scenes
            )
            // The newer script stays authoritative, but a frame or clip the
            // rejected payload rendered is paid-for work with no other copy.
            // Adopt those into the slots the newer script left empty.
            const salvage = salvageStaleWriteMedia(
              existingScript?.script?.scenes,
              incomingScript?.script?.scenes
            )
            console.warn('[Projects PUT] STALE SCRIPT WRITE BLOCKED:', {
              existingTimestamp: existingScriptTimestamp,
              incomingTimestamp: incomingScriptTimestamp,
              deltaMs: existingTime - incomingTime,
              preservingNewerScript: true,
              scenesChanged: droppedChanges.scenesChanged,
              beatsChanged: droppedChanges.beatsChanged,
              promptsChanged: droppedChanges.promptsChanged,
              droppedChanges: droppedChanges.scenes,
              ...(droppedChanges.scenesOmitted
                ? { scenesOmitted: droppedChanges.scenesOmitted }
                : {}),
              mediaSalvaged: salvage.salvaged,
              ...(salvage.salvaged > 0 ? { salvagedFields: salvage.fields } : {})
            })
            // Preserve existing script but allow other visionPhase fields (like reviews) to merge
            mergedMetadata.visionPhase.script =
              salvage.salvaged > 0
                ? {
                    ...existingScript,
                    script: { ...existingScript.script, scenes: salvage.scenes },
                  }
                : existingScript
            mergedMetadata.visionPhase.scriptUpdatedAt = existingScriptTimestamp
            scriptSafeguardTriggered = true
            staleScriptWriteBlocked = true
          }
        }
        // Also preserve scriptUpdatedAt from incoming if it's newer
        if (incomingScriptTimestamp && !scriptSafeguardTriggered) {
          mergedMetadata.visionPhase.scriptUpdatedAt = incomingScriptTimestamp
        }
        
        const confirmScriptReplace = body.confirmScriptReplace === true

        // Case 1: Incoming explicitly sets script to null — intentional clear for regeneration.
        // A long script is kept unless the caller confirms the replace.
        if (body.metadata.visionPhase.script === null) {
          if (isUnconfirmedScriptShrink(existingSceneCount, 0, { confirmScriptReplace })) {
            console.warn('[Projects PUT] PREVENTED SCRIPT SHRINK (null clear):', {
              existingSceneCount,
              preservingExistingScript: true,
            })
            mergedMetadata.visionPhase.script = existingScript
          } else {
            console.log('[Projects PUT] Script explicitly set to null (intentional clear for regeneration)')
            mergedMetadata.visionPhase.script = null
          }
          scriptSafeguardTriggered = true
        }
        // Case 2: Incoming has no script at all - preserve existing
        // (Delta PUTs intentionally omit `script` when updating other visionPhase slices.)
        else if (existingSceneCount > 0 && !incomingScript) {
          if ('script' in body.metadata.visionPhase) {
            console.warn('[Projects PUT] PREVENTED SCRIPT DELETION (no incoming script):', {
              existingSceneCount,
              preservingExistingScript: true
            })
          }
          mergedMetadata.visionPhase.script = existingScript
          scriptSafeguardTriggered = true
        }
        // Case 3: Incoming has script but with 0 scenes when existing has scenes
        // This could be a stale client state - preserve existing
        else if (existingSceneCount > 0 && incomingSceneCount === 0) {
          console.warn('[Projects PUT] PREVENTED SCRIPT DELETION (incoming has 0 scenes):', {
            existingSceneCount,
            incomingSceneCount,
            preservingExistingScript: true
          })
          mergedMetadata.visionPhase.script = existingScript
          scriptSafeguardTriggered = true
        }
        
        // Deep merge script if it exists in both — but ONLY if safeguard didn't trigger
        if (!scriptSafeguardTriggered && body.metadata.visionPhase.script && existingMetadata.visionPhase.script) {
          const incomingScript = body.metadata.visionPhase.script
          const existingScript = existingMetadata.visionPhase.script
          
          mergedMetadata.visionPhase.script = {
            ...existingScript,
            ...incomingScript
          }
          
          // Deep merge script.script if it exists in both
          if (incomingScript.script && existingScript.script) {
            mergedMetadata.visionPhase.script.script = {
              ...existingScript.script,
              ...incomingScript.script
            }
            
            // Deep merge scenes array - preserve storyboard media and sceneDirection
            if (incomingScript.script.scenes && existingScript.script.scenes) {
              const existingScenes = existingScript.script.scenes
              const incomingScenes = incomingScript.script.scenes
              const deletedSceneIds = body.deletedSceneIds || []
              const partialSceneBatch = body.partialSceneBatch === true
              const sceneOrderIds = Array.isArray(body.sceneOrderIds)
                ? body.sceneOrderIds
                : undefined

              const shrinkGuard = scenesAfterUnconfirmedShrinkGuard(
                existingScenes,
                incomingScenes,
                { deletedSceneIds, confirmScriptReplace, partialSceneBatch, sceneOrderIds }
              )
              const mergedScenes = shrinkGuard.scenes
              if (shrinkGuard.rejectedShrink) {
                console.warn('[Projects PUT] PREVENTED SCRIPT SHRINK:', {
                  existingSceneCount: existingScenes.length,
                  incomingSceneCount: incomingScenes.length,
                  preservingExistingScript: true,
                })
                mergedMetadata.visionPhase.script = existingScript
                scriptSafeguardTriggered = true
              }

              if (!scriptSafeguardTriggered) {
              mergedMetadata.visionPhase.script.script.scenes = mergedScenes

              const preservedScenesCount = Math.max(
                0,
                mergedScenes.length - incomingScenes.length
              )

              console.log('[Projects PUT] Deep merged scenes:', {
                existingScenesCount: existingScenes.length,
                incomingScenesCount: incomingScenes.length,
                preservedScenesCount,
                mergedScenesCount: mergedScenes.length,
                cinematicScenes: mergedScenes.filter((s: any) => s.cinematicType).length,
                mergedScenesWithDirection: mergedScenes.filter((s: any) => !!s.sceneDirection).length,
              })

              // Keep legacy mirror in sync with canonical script scenes
              mergedMetadata.visionPhase.scenes = mergedScenes
              }
            }
          }
        }

        // Sync or deep-merge visionPhase.scenes legacy mirror (never shallow-replace)
        const canonicalScriptScenes = mergedMetadata.visionPhase?.script?.script?.scenes
        const incomingLegacyScenes = body.metadata.visionPhase?.scenes
        const existingLegacyScenes = existingMetadata.visionPhase?.scenes

        if (Array.isArray(canonicalScriptScenes) && canonicalScriptScenes.length > 0) {
          mergedMetadata.visionPhase.scenes = canonicalScriptScenes
        } else if (
          Array.isArray(incomingLegacyScenes) &&
          incomingLegacyScenes.length > 0 &&
          Array.isArray(existingLegacyScenes) &&
          existingLegacyScenes.length > 0
        ) {
          const mergedLegacyScenes = mergeSceneArraysForPersistence(
            existingLegacyScenes,
            incomingLegacyScenes,
            { deletedSceneIds: body.deletedSceneIds || [] }
          )
          mergedMetadata.visionPhase.scenes = mergedLegacyScenes
          console.log('[Projects PUT] Deep merged visionPhase.scenes (legacy mirror):', {
            existingCount: existingLegacyScenes.length,
            incomingCount: incomingLegacyScenes.length,
            mergedCount: mergedLegacyScenes.length,
          })
        }
        
        // CRITICAL: Deep merge characters to preserve referenceImage, voiceConfig, and wardrobe stills
        if (body.metadata.visionPhase.characters && existingMetadata.visionPhase.characters) {
          const { mergeVisionPhaseCharactersForPut } = await import(
            '@/lib/vision/updateCharacterReference'
          )
          const existingCharacters = existingMetadata.visionPhase.characters || []
          const incomingCharacters = body.metadata.visionPhase.characters || []

          mergedMetadata.visionPhase.characters = mergeVisionPhaseCharactersForPut(
            existingCharacters,
            incomingCharacters,
            pickPersistedMediaUrl
          )

          console.log('[Projects PUT] Deep merged characters:', {
            existingCount: existingCharacters.length,
            incomingCount: incomingCharacters.length,
            mergedCount: mergedMetadata.visionPhase.characters.length,
            withReferenceImage: mergedMetadata.visionPhase.characters.filter(
              (c: any) => !!c.referenceImage
            ).length,
          })
        }
        
        // CRITICAL: Deep merge references (sceneReferences/backdrops, objectReferences/props, locationReferences)
        // This prevents accidental overwrite when other parts of the app save with stale reference data
        const existingReferences = existingMetadata.visionPhase?.references || {}
        const incomingReferences = body.metadata.visionPhase?.references
        
        if (incomingReferences || existingReferences.sceneReferences || existingReferences.objectReferences || existingReferences.locationReferences) {
          const existingSceneRefs = existingReferences.sceneReferences || []
          const existingObjectRefs = existingReferences.objectReferences || []
          const existingLocationRefs = existingReferences.locationReferences || []
          const incomingSceneRefs = incomingReferences?.sceneReferences || []
          const incomingObjectRefs = incomingReferences?.objectReferences || []
          const incomingLocationRefs = incomingReferences?.locationReferences || []

          const mergedReferences = mergeVisionPhaseReferences(
            existingReferences,
            incomingReferences,
            pickPersistedMediaUrl
          )
          mergedMetadata.visionPhase.references = mergedReferences

          console.log('[Projects PUT] Deep merged references:', {
            existingSceneRefs: existingSceneRefs.length,
            incomingSceneRefs: incomingSceneRefs.length,
            mergedSceneRefs: mergedReferences.sceneReferences?.length || 0,
            existingObjectRefs: existingObjectRefs.length,
            incomingObjectRefs: incomingObjectRefs.length,
            mergedObjectRefs: mergedReferences.objectReferences?.length || 0,
            existingObjectTombstones: Array.isArray(existingReferences.droppedObjectReferenceIds)
              ? existingReferences.droppedObjectReferenceIds.length
              : 0,
            incomingObjectTombstones: Array.isArray(incomingReferences?.droppedObjectReferenceIds)
              ? incomingReferences.droppedObjectReferenceIds.length
              : 0,
            replaceObjectReferences: Boolean(incomingReferences?.replaceObjectReferences),
            mergedObjectTombstones: Array.isArray(mergedReferences.droppedObjectReferenceIds)
              ? mergedReferences.droppedObjectReferenceIds.length
              : 0,
            existingLocationRefs: existingLocationRefs.length,
            incomingLocationRefs: incomingLocationRefs.length,
            mergedLocationRefs: mergedReferences.locationReferences?.length || 0
          })
        }
      }
    }
    
    // Explicitly mark metadata as changed to ensure JSONB update is detected
    // Sequelize sometimes doesn't detect nested changes in JSONB fields
    project.set('metadata', mergedMetadata)
    project.changed('metadata', true)

    await project.save({ transaction })
    })
    
    // Log scene direction status after update
    const scenesAfterUpdate = mergedMetadata?.visionPhase?.script?.script?.scenes || []
    const scenesWithDirectionAfter = scenesAfterUpdate.filter((s: any) => !!s.sceneDirection)
    
    // DEBUG: Log character referenceImages after save
    const charactersAfterSave = (project.metadata as any)?.visionPhase?.characters || []
    console.log('[Projects PUT] Characters after save:', charactersAfterSave.map((c: any) => ({
      name: c.name,
      hasReferenceImage: !!c.referenceImage,
      referenceImageUrl: c.referenceImage ? c.referenceImage.substring(0, 60) + '...' : 'none'
    })))
    
    console.log('[Projects PUT] Project updated successfully:', {
      projectId: id,
      charactersInDb: mergedMetadata?.visionPhase?.characters?.length || 0,
      scenesWithDirection: scenesWithDirectionAfter.length,
      totalScenes: scenesAfterUpdate.length,
      timestamp: new Date().toISOString()
    })
    
    if (body.partialSceneBatch !== true) {
      try {
        after(async () => {
          await syncProjectSummaryMetadata(id, (project.metadata as Record<string, any>) || mergedMetadata)
        })
      } catch {
        /* ignore outside Next.js request scope */
      }
    }

    return NextResponse.json(
      compactProjectPutAck({
        staleScriptWriteBlocked,
        scriptUpdatedAt: (project.metadata as any)?.visionPhase?.scriptUpdatedAt,
        script: staleScriptWriteBlocked
          ? (project.metadata as any)?.visionPhase?.script
          : undefined,
      })
    )
  } catch (error: any) {
    if (error?.message === 'PROJECT_NOT_FOUND') {
      console.error('[Projects PUT] Project not found:', id)
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }
    console.error('[Projects PUT] Error:', error)
    
    // Check for lock contention timeout (55P03) so clients retry cleanly instead of waiting for 504
    const pgCode = error?.original?.code || error?.parent?.code || error?.code
    if (pgCode === '55P03' || /canceling statement due to lock timeout/i.test(String(error?.message || ''))) {
      return NextResponse.json({
        error: 'Project is currently being saved by another request. Please try again.',
        retryable: true,
      }, { status: 503 })
    }

    // Check for pool exhaustion error
    if (error?.message?.includes('MaxClientsInSessionMode') || error?.message?.includes('max clients reached')) {
      return NextResponse.json({ 
        error: 'Database temporarily overloaded. Please try again.',
        retryable: true
      }, { status: 503 })
    }
    
    return NextResponse.json({ error: 'Failed to update project' }, { status: 500 })
  }
}

// PATCH handler for atomic audio updates
// This prevents stale client state from overwriting server-saved audio
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json()
    
    // Validate UUID format
    if (!id || !UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: 'Invalid project ID format' },
        { status: 400 }
      )
    }

    if (isDemoProjectId(id)) {
      return NextResponse.json({
        success: true,
        message: 'Audio updated atomically (UI Sandbox)',
        sceneIndex: body?.atomicAudioUpdate?.sceneIndex,
        audioType: body?.atomicAudioUpdate?.audioType,
        sfxIndex: body?.atomicAudioUpdate?.sfxIndex,
      })
    }
    
    const project = await Project.findByPk(id)
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }
    
    // Handle atomic audio update
    if (body.atomicAudioUpdate) {
      const {
        sceneIndex,
        audioType,
        audioUrl,
        sfxIndex: rawSfxIndex,
        sfxAttribution,
        beatId,
        beatDescription,
        musicDuration,
        musicFileDuration,
        musicCueId,
        language,
        dialogueIndex,
        characterName,
        lineId,
        duration,
        provider,
        sourceFingerprint,
        lineKind,
        characterId,
      } = body.atomicAudioUpdate

      let sfxIndex = rawSfxIndex
      
      console.log('[Projects PATCH] Atomic audio update:', {
        projectId: id,
        sceneIndex,
        audioType,
        audioUrl: audioUrl?.substring(0, 60) + '...',
        sfxIndex,
        beatId,
      })
      
      // Get fresh metadata from database
      const metadata = project.metadata || {}
      
      // Find scenes - check both possible locations
      let scenes = metadata?.visionPhase?.script?.script?.scenes
      let scenePath = 'nested' // script.script.scenes
      
      if (!scenes || !Array.isArray(scenes)) {
        scenes = metadata?.visionPhase?.script?.scenes
        scenePath = 'flat' // script.scenes
      }
      
      if (!scenes || !Array.isArray(scenes) || sceneIndex >= scenes.length) {
        return NextResponse.json({ 
          error: 'Invalid scene index or scenes not found' 
        }, { status: 400 })
      }
      
      // Update the specific audio field atomically
      const scene = scenes[sceneIndex]

      if (audioType === 'sfx' && typeof beatId === 'string' && beatId.trim()) {
        const slot = upsertBeatSfxCueOnScene(scene, {
          beatId: beatId.trim(),
          actionDescription: String(beatDescription ?? '').trim(),
          kind: 'action',
        })
        sfxIndex = slot.sfxIndex
      }
      
      if (audioType === 'music') {
        await persistSceneAudioAtomic({
          projectId: id,
          sceneIndex,
          audioType: 'music',
          audioUrl,
          musicDuration,
          musicFileDuration,
          ...(typeof musicCueId === 'string' && musicCueId.trim()
            ? { musicCueId: musicCueId.trim() }
            : {}),
        })
        console.log(
          `[Projects PATCH] Updated ${musicCueId ? `music cue ${musicCueId}` : 'musicAudio'} for scene ${sceneIndex}`
        )
      } else if (audioType === 'sfx' && sfxIndex !== undefined) {
        await persistSceneSfxAudioAtomic({
          projectId: id,
          sceneIndex,
          audioUrl,
          sfxIndex,
          sfxAttribution,
          beatId: typeof beatId === 'string' ? beatId : undefined,
          beatDescription: typeof beatDescription === 'string' ? beatDescription : undefined,
        })
        console.log(`[Projects PATCH] Updated sfxAudio[${sfxIndex}] for scene ${sceneIndex}`)
      } else if (audioType === 'dialogue') {
        if (typeof audioUrl !== 'string' || !audioUrl.trim()) {
          return NextResponse.json({ error: 'Dialogue audio update requires audioUrl' }, { status: 400 })
        }
        if (typeof dialogueIndex !== 'number' || !Number.isFinite(dialogueIndex)) {
          return NextResponse.json(
            { error: 'Dialogue audio update requires dialogueIndex' },
            { status: 400 }
          )
        }
        const resolvedCharacterName =
          typeof characterName === 'string' && characterName.trim()
            ? characterName.trim()
            : typeof scene?.dialogue?.[dialogueIndex]?.character === 'string' &&
                scene.dialogue[dialogueIndex].character.trim()
              ? scene.dialogue[dialogueIndex].character.trim()
              : lineKind === 'narration'
                ? 'Narrator'
                : ''
        await persistSceneAudioAtomic({
          projectId: id,
          sceneIndex,
          audioType: 'dialogue',
          audioUrl,
          language: typeof language === 'string' && language.trim() ? language : 'en',
          dialogueIndex,
          characterName: resolvedCharacterName,
          duration: typeof duration === 'number' ? duration : undefined,
          provider: typeof provider === 'string' && provider.trim() ? provider : 'veo',
          sourceFingerprint:
            typeof sourceFingerprint === 'string' ? sourceFingerprint : undefined,
          lineMeta: {
            lineId: typeof lineId === 'string' ? lineId : undefined,
            lineKind: lineKind === 'narration' ? 'narration' : 'dialogue',
            characterId: typeof characterId === 'string' ? characterId : undefined,
          },
          updateScriptUpdatedAt: false,
        })
        console.log(`[Projects PATCH] Updated dialogueAudio for scene ${sceneIndex} line ${dialogueIndex}`)
      }
      
      return NextResponse.json({ 
        success: true, 
        message: 'Audio updated atomically',
        sceneIndex,
        audioType,
        sfxIndex
      })
    }
    
    return NextResponse.json({ 
      error: 'No valid operation specified. Use atomicAudioUpdate.' 
    }, { status: 400 })
    
  } catch (error: any) {
    console.error('[Projects PATCH] Error:', error)
    return NextResponse.json({ 
      error: 'Failed to update project',
      details: process.env.NODE_ENV === 'development' ? error?.message : undefined
    }, { status: 500 })
  }
}

const COLLAB_CLEANUP_MODELS: Record<
  CollabCleanupStep,
  { destroy: (options: { where: Record<string, string[]>; transaction: unknown }) => Promise<unknown> }
> = {
  blueprintFeedback: CollabBlueprintFeedback,
  scores: CollabScore,
  comments: CollabComment,
  recommendations: CollabRecommendation,
  chatMessages: CollabChatMessage,
  participants: CollabParticipant,
  sessions: CollabSession,
}

function projectDeleteDeps(): DeleteProjectGraphDeps {
  return {
    transaction: (work) => sequelize.transaction(work),
    findCollabSessionIds: async (projectId, transaction) => {
      const rows = await CollabSession.findAll({
        where: { project_id: projectId },
        attributes: ['id'],
        transaction,
      })
      return rows.map((row) => row.id)
    },
    destroyCollabStep: (step, where, transaction) =>
      COLLAB_CLEANUP_MODELS[step].destroy({ where, transaction }),
    findProject: (projectId, transaction) =>
      Project.findByPk(projectId, { attributes: ['id', 'series_id'], transaction }),
    findSeries: async (seriesId, transaction) => Series.findByPk(seriesId, { transaction }),
    destroyProject: (projectId, transaction) => Project.destroy({ where: { id: projectId }, transaction }),
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const timestamp = new Date().toISOString()
  
  try {
    console.log(`[${timestamp}] [DELETE /api/projects/[id]] Request received`)
    
    // Await params in Next.js 15
    const { id } = await params
    console.log(`[${timestamp}] [DELETE /api/projects/[id]] Params:`, { id })
    
    if (!id) {
      console.log(`[${timestamp}] [DELETE /api/projects/[id]] Missing project ID`)
      return NextResponse.json({ 
        success: false, 
        error: 'Project ID is required' 
      }, { status: 400 })
    }
    
    console.log(`[${timestamp}] [DELETE /api/projects/[id]] Attempting to delete project:`, id)

    // Enforce RBAC guardrail: Project Managers & QA Reviewers cannot permanently delete projects
    const actorUserId = await getAuthenticatedUserId(request)
    if (actorUserId) {
      const access = await assertProjectAccess(id, actorUserId)
      if (!access.ok) {
        return NextResponse.json(
          { success: false, error: access.error },
          { status: access.status }
        )
      }
      if (!canRoleDeleteProject(access.accessRole)) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Only the Workspace Owner or a Workspace Admin can permanently delete projects. Use Archive instead.',
          },
          { status: 403 }
        )
      }
    }

    await ProjectAssignment.destroy({ where: { project_id: id } }).catch(() => null)

    const deleted = await deleteProjectWithDependents(id, projectDeleteDeps())
    console.log(`[${timestamp}] [DELETE /api/projects/[id]] Deleted count:`, deleted)
    
    if (deleted === 0) {
      console.log(`[${timestamp}] [DELETE /api/projects/[id]] Project not found:`, id)
      return NextResponse.json({ 
        success: false, 
        error: 'Project not found' 
      }, { status: 404 })
    }
    
    console.log(`[${timestamp}] [DELETE /api/projects/[id]] Project deleted successfully:`, id)
    console.log(`[${timestamp}] [DELETE /api/projects/[id]] Sending success response`)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error(`[${timestamp}] [DELETE /api/projects/[id]] Error:`, error)
    return NextResponse.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Delete failed' 
    }, { status: 500 })
  }
}


import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import Project from '../../../../models/Project'
import { sequelize } from '../../../../config/database'
import { composeBeatActionFraming } from '@/lib/intelligence/beat-sequence-planner-fallback'
import {
  buildPreviousBeatContinuity,
  buildStillDirectorSceneContext,
  mergeDirectOverlaysIntoPatch,
  parseStillDirectorPatch,
  previewActionFramingFromPatch,
  applyPolicyComplianceToPatch,
  applyPhysicalRealismToPatch,
  type StillDirectorMode,
  type StillDirectorOverlay,
} from '@/lib/intelligence/beat-still-director-fallback'
import { readFilmingStyleFromMetadata } from '@/lib/script/filmingStyle'
import { directBeatStills } from '@/lib/intelligence/beat-still-director'
import { scoreBeatDirectionFidelity } from '@/lib/intelligence/beatDirectionFidelity'
import { getSceneBeats } from '@/lib/script/beatMigration'
import {
  buildBeatBoundContinuity,
  scopeShotDirectionCatalogForContinuity,
  shotDirectionCatalogFromPhase,
} from '@/lib/vision/shotDirectionBatch'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { getUiSandboxProject, isDemoProjectId } from '@/lib/demo/uiSandboxProject'

export const runtime = 'nodejs'
export const maxDuration = 120

function overlayFromBody(body: Record<string, unknown>): StillDirectorOverlay | undefined {
  const visualSetup =
    body.visualSetup && typeof body.visualSetup === 'object'
      ? (body.visualSetup as Record<string, unknown>)
      : undefined
  const talentDirection =
    body.talentDirection && typeof body.talentDirection === 'object'
      ? (body.talentDirection as Record<string, unknown>)
      : undefined
  const overlay: StillDirectorOverlay = {
    shotType: typeof visualSetup?.shotType === 'string' ? visualSetup.shotType : undefined,
    cameraAngle: typeof visualSetup?.cameraAngle === 'string' ? visualSetup.cameraAngle : undefined,
    lighting: typeof visualSetup?.lighting === 'string' ? visualSetup.lighting : undefined,
    talentBlocking:
      typeof talentDirection?.talentBlocking === 'string'
        ? talentDirection.talentBlocking
        : undefined,
    emotionalBeat:
      typeof talentDirection?.emotionalBeat === 'string' ? talentDirection.emotionalBeat : undefined,
    keyProps: typeof talentDirection?.keyProps === 'string' ? talentDirection.keyProps : undefined,
  }
  return Object.values(overlay).some((value) => typeof value === 'string' && value.trim())
    ? overlay
    : undefined
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>
    const projectId = typeof body.projectId === 'string' ? body.projectId : ''
    const sceneIndex = typeof body.sceneIndex === 'number' ? body.sceneIndex : -1
    const beatId = typeof body.beatId === 'string' ? body.beatId.trim() : ''
    const mode = body.mode as StillDirectorMode
    const enteredUserDirection =
      typeof body.userDirection === 'string' ? body.userDirection : undefined

    if (!projectId || sceneIndex < 0 || !beatId) {
      return NextResponse.json(
        { error: 'projectId, sceneIndex, and beatId are required' },
        { status: 400 }
      )
    }
    if (mode !== 'optimize' && mode !== 'suggest' && mode !== 'rewrite') {
      return NextResponse.json({ error: 'mode must be optimize, suggest, or rewrite' }, { status: 400 })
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

    const scenes =
      project.metadata?.visionPhase?.script?.script?.scenes ||
      project.metadata?.visionPhase?.script?.scenes ||
      []
    const scene = scenes[sceneIndex]
    if (!scene) {
      return NextResponse.json({ error: 'Scene not found' }, { status: 404 })
    }

    const beats = getSceneBeats(scene as Record<string, unknown>)
    const beatIndex = beats.findIndex((beat) => beat.beatId === beatId)
    const beat = beatIndex >= 0 ? beats[beatIndex] : undefined
    if (!beat) {
      return NextResponse.json({ error: 'Beat not found' }, { status: 404 })
    }

    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, { projectId })
    const userDirection = enteredUserDirection
      ? await englishForModel(enteredUserDirection, storyLocale, properNouns)
      : undefined

    const overlay = overlayFromBody(body)
    const policyCompliance = body.policyCompliance === true
    const physicalRealism = body.physicalRealism === true
    const allowUnboundReferences = body.allowUnboundReferences === true
    const previous = beats[beatIndex - 1]
    const next = beats[beatIndex + 1]
    const visionPhase = project.metadata?.visionPhase || {}
    const characters = Array.isArray(visionPhase.characters) ? visionPhase.characters : []
    const objectReferences = Array.isArray(visionPhase.references?.objectReferences)
      ? visionPhase.references.objectReferences
      : []
    const locationReferences = Array.isArray(visionPhase.references?.locationReferences)
      ? visionPhase.references.locationReferences
      : []
    const catalog = shotDirectionCatalogFromPhase(visionPhase)

    const clientReferenceSelection =
      body.referenceSelection &&
      typeof body.referenceSelection === 'object' &&
      Array.isArray((body.referenceSelection as Record<string, unknown>).characterIds)
        ? (body.referenceSelection as typeof beat.referenceSelection)
        : undefined
    const effectiveBeat = clientReferenceSelection
      ? {
          ...beat,
          referenceSelection: {
            ...clientReferenceSelection,
            source: clientReferenceSelection.source ?? 'user',
            resolvedAt: clientReferenceSelection.resolvedAt ?? new Date().toISOString(),
          },
        }
      : beat

    const boundContinuity = buildBeatBoundContinuity({
      scene: scene as Record<string, unknown>,
      beat: effectiveBeat,
      sceneIdx: sceneIndex,
      characters,
      locationReferences,
      objectReferences,
    })
    const scopedCatalog = scopeShotDirectionCatalogForContinuity({
      catalog,
      scene,
      boundCastNames: boundContinuity?.castNames ?? [],
      allowUnboundReferences,
    })

    const sceneContext = buildStillDirectorSceneContext(
      scene as Record<string, unknown>,
      beats
    )
    const filmingStyle = readFilmingStyleFromMetadata(
      project.metadata as Record<string, unknown> | undefined
    )
    const previousBeatContinuity =
      beatIndex > 0 ? buildPreviousBeatContinuity(previous, beatIndex - 1) : undefined
    let result
    try {
      result = await directBeatStills(
        {
          mode,
          beats: [
            {
              beatIndex,
              beat: effectiveBeat,
              ...(boundContinuity ? { boundContinuity } : {}),
              ...(previousBeatContinuity ? { previousBeatContinuity } : {}),
              previousMoment: previous ? composeBeatActionFraming(previous) : undefined,
              nextMoment: next ? composeBeatActionFraming(next) : undefined,
            },
          ],
          catalog: scopedCatalog,
          userDirection,
          overlay,
          policyCompliance,
          physicalRealism,
          allowUnboundReferences,
          ...(filmingStyle ? { filmingStyle } : {}),
          ...(sceneContext ? { sceneContext } : {}),
        },
        {
          signal: req.signal,
          timeoutMs: 55_000,
          totalTimeoutMs: 95_000,
        }
      )
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      console.warn(`[direct-beat-still] Gemini failed: ${message}`)
      const overlayPatch = mergeDirectOverlaysIntoPatch({}, overlay)
      let fallbackPatch = parseStillDirectorPatch(overlayPatch) ?? overlayPatch
      if (policyCompliance) {
        fallbackPatch = applyPolicyComplianceToPatch(fallbackPatch)
      }
      if (physicalRealism) {
        fallbackPatch = applyPhysicalRealismToPatch(fallbackPatch)
      }
      const actionFraming = previewActionFramingFromPatch(beat, fallbackPatch)
      return NextResponse.json({
        success: true,
        usedAI: false,
        fallbackReason: message,
        patch: fallbackPatch,
        actionFraming,
        suggestedNotes: userDirection?.trim() || undefined,
        directionStrength: scoreBeatDirectionFidelity({
          beat,
          rewrittenFraming: actionFraming,
          patch: fallbackPatch,
        }),
      })
    }

    const directed = result.patches[0]
    let patch = directed?.patch ?? mergeDirectOverlaysIntoPatch({}, overlay)
    if (policyCompliance) {
      patch = applyPolicyComplianceToPatch(patch)
    }
    if (physicalRealism) {
      patch = applyPhysicalRealismToPatch(patch)
    }
    const actionFraming = previewActionFramingFromPatch(beat, patch)
    return NextResponse.json({
      success: true,
      usedAI: result.usedAI,
      fallbackReason: result.fallbackReason,
      patch,
      actionFraming,
      suggestedNotes: patch.suggestedNotes || userDirection?.trim() || undefined,
      directionStrength: scoreBeatDirectionFidelity({
        beat,
        rewrittenFraming: actionFraming,
        patch,
      }),
    })
  } catch (error: unknown) {
    console.error('[direct-beat-still] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}

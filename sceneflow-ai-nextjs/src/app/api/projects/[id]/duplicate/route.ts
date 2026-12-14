import { after, NextRequest, NextResponse } from 'next/server'
import '@/models'
import Project from '@/models/Project'
import { syncProjectSummaryMetadata } from '@/lib/projects/projectSummaryMetadata'
import { assertProjectAccess, getAuthenticatedUserId } from '@/lib/projectAccess'
import { SubscriptionService } from '@/services/SubscriptionService'
import { normalizeWorkflowStep } from '@/constants/workflowSteps'
import { isDemoProjectId } from '@/lib/demo/demoProjectIds'
import { getUiSandboxProject } from '@/lib/demo/uiSandboxProject'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function sanitizeClonedMetadata(raw: unknown, clonedFromSandbox: boolean): Record<string, any> {
  if (!raw || typeof raw !== 'object') return {}
  let cloned: Record<string, any>
  try {
    cloned = JSON.parse(JSON.stringify(raw))
  } catch {
    cloned = { ...(raw as Record<string, any>) }
  }

  // Strip share links & client-order bindings so the duplicate starts clean
  delete cloned.storyboardShareLink
  delete cloned.screeningRoomShareLink
  delete cloned.blueprintShareToken
  delete cloned.clientOrder
  delete cloned.seriesId
  delete cloned.seriesTitle
  delete cloned.episodeNumber

  if (clonedFromSandbox) {
    cloned.clonedFromSandbox = true
  }

  return cloned
}

/**
 * POST /api/projects/[id]/duplicate
 *
 * Full server-side project duplication (and "Clone Sandbox to My Projects").
 * Reads the complete project row from Postgres (not the stripped `summary=1`
 * card payload) so scripts, scenes, characters, references, and production data
 * are preserved intact under a brand-new normal UUID.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    if (!id) {
      return NextResponse.json({ success: false, error: 'Project ID is required' }, { status: 400 })
    }

    const actorUserId = await getAuthenticatedUserId(request)
    if (!actorUserId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    // Check subscription project limits (fail open if transient DB error)
    try {
      const limits = await SubscriptionService.checkProjectLimits(actorUserId)
      if (!limits.canCreateProject) {
        return NextResponse.json(
          {
            success: false,
            error: 'Project limit reached',
            message: `Your plan allows max ${limits.maxProjects} active projects. Upgrade to create more.`,
            currentProjects: limits.currentProjects,
            maxProjects: limits.maxProjects,
          },
          { status: 403 }
        )
      }
    } catch (limitErr) {
      console.warn('[POST /api/projects/[id]/duplicate] Project limit check skipped:', limitErr)
    }

    const isDemo = isDemoProjectId(id)
    let sourceTitle = 'Untitled Project'
    let sourceDescription = ''
    let sourceGenre: string | undefined
    let sourceDuration: number | undefined
    let sourceTargetAudience: string | undefined
    let sourceStyle: string | undefined
    let sourceConcept: string | undefined
    let sourceKeyMessage: string | undefined
    let sourceTone: string | undefined
    let sourceCurrentStep = 'blueprint'
    let sourceStepProgress: Record<string, number> = {}
    let sourceMetadata: Record<string, any> = {}

    if (isDemo) {
      // Prefer materialized Postgres row if present so any edits the user made
      // to a sandbox project are preserved when cloning into My Projects.
      const dbRow = await Project.findByPk(id).catch(() => null)
      if (dbRow) {
        sourceTitle = dbRow.title
        sourceDescription = dbRow.description || ''
        sourceGenre = dbRow.genre || undefined
        sourceDuration = dbRow.duration || undefined
        sourceTargetAudience = dbRow.target_audience || undefined
        sourceStyle = dbRow.style || undefined
        sourceConcept = dbRow.concept || undefined
        sourceKeyMessage = dbRow.key_message || undefined
        sourceTone = dbRow.tone || undefined
        sourceCurrentStep = normalizeWorkflowStep(dbRow.current_step)
        sourceStepProgress = (dbRow.step_progress as Record<string, number>) || {}
        sourceMetadata = (dbRow.metadata as Record<string, any>) || {}
      } else {
        const sandbox = getUiSandboxProject(id)
        sourceTitle = sandbox.title || 'Sandbox Project'
        sourceDescription = sandbox.description || ''
        sourceGenre = (sandbox.genre || sandbox.metadata?.genre) as string | undefined
        sourceCurrentStep = normalizeWorkflowStep(sandbox.currentStep || 'vision')
        sourceStepProgress =
          typeof sandbox.progress === 'number' ? { overall: sandbox.progress } : {}
        sourceMetadata = (sandbox.metadata as Record<string, any>) || {}
      }
    } else {
      const access = await assertProjectAccess(id, actorUserId)
      if (!access.ok) {
        return NextResponse.json(
          { success: false, error: access.error },
          { status: access.status }
        )
      }
      const dbRow = access.project
      sourceTitle = dbRow.title
      sourceDescription = dbRow.description || ''
      sourceGenre = dbRow.genre || undefined
      sourceDuration = dbRow.duration || undefined
      sourceTargetAudience = dbRow.target_audience || undefined
      sourceStyle = dbRow.style || undefined
      sourceConcept = dbRow.concept || undefined
      sourceKeyMessage = dbRow.key_message || undefined
      sourceTone = dbRow.tone || undefined
      sourceCurrentStep = normalizeWorkflowStep(dbRow.current_step)
      sourceStepProgress = (dbRow.step_progress as Record<string, number>) || {}
      sourceMetadata = (dbRow.metadata as Record<string, any>) || {}
    }

    const body = await request.json().catch(() => ({}))
    const customTitle =
      typeof body?.title === 'string' && body.title.trim().length > 0
        ? body.title.trim().slice(0, 255)
        : isDemo
          ? `${sourceTitle} (My Copy)`.slice(0, 255)
          : `${sourceTitle} (Copy)`.slice(0, 255)

    const clonedMetadata = sanitizeClonedMetadata(sourceMetadata, isDemo)

    const created = await Project.create({
      user_id: actorUserId,
      title: customTitle,
      description: sourceDescription,
      genre: sourceGenre,
      duration: sourceDuration,
      target_audience: sourceTargetAudience,
      style: sourceStyle,
      concept: sourceConcept,
      key_message: sourceKeyMessage,
      tone: sourceTone,
      status: 'in_progress',
      current_step: sourceCurrentStep,
      step_progress: sourceStepProgress,
      metadata: clonedMetadata,
    } as any)

    try {
      after(async () => {
        await syncProjectSummaryMetadata(created.id, clonedMetadata)
      })
    } catch {
      /* ignore outside Next.js request scope */
    }

    return NextResponse.json({
      success: true,
      clonedFromSandbox: isDemo,
      project: {
        id: created.id,
        title: created.title,
        description: created.description || '',
        currentStep: normalizeWorkflowStep(created.current_step),
        status: created.status,
        createdAt: created.created_at,
        updatedAt: created.updated_at,
      },
    })
  } catch (error) {
    console.error('[POST /api/projects/[id]/duplicate] Error:', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to duplicate project',
      },
      { status: 500 }
    )
  }
}

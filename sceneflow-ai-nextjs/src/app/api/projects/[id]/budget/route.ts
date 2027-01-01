import { NextRequest, NextResponse } from 'next/server'
import { getAuthenticatedUserId, assertProjectAccess } from '@/lib/projectAccess'
import Project from '@/models/Project'
import {
  getProjectCreditsBudget,
  getProjectCreditsUsed,
  readSceneSpendMap,
  readSceneSubBudgets,
  updateProjectBudgetFields,
} from '@/lib/credits/projectBudget'

export const dynamic = 'force-dynamic'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const ownerUserId = await getAuthenticatedUserId(request)

    if (!ownerUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const access = await assertProjectAccess(projectId, ownerUserId)
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status })
    }

    const project = await Project.findByPk(projectId, { attributes: ['id', 'metadata'] })
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    const metadata = (project.metadata || {}) as Record<string, unknown>
    return NextResponse.json({
      success: true,
      projectId,
      creditsUsed: getProjectCreditsUsed(metadata),
      creditsBudget: getProjectCreditsBudget(metadata),
      creditsBudgetParams: metadata.creditsBudgetParams ?? null,
      sceneSpendBySceneId: readSceneSpendMap(metadata),
      sceneSubBudgets: readSceneSubBudgets(metadata),
      creditsUpdatedAt:
        typeof metadata.creditsUpdatedAt === 'string' ? metadata.creditsUpdatedAt : null,
    })
  } catch (error: any) {
    console.error('[Projects Budget GET] Error:', error)
    return NextResponse.json(
      { error: error?.message || 'Failed to read project budget' },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const ownerUserId = await getAuthenticatedUserId(request)

    if (!ownerUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const access = await assertProjectAccess(projectId, ownerUserId)
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status })
    }

    const body = await request.json()
    const { creditsUsed, creditsBudget, creditsBudgetParams, clientOrderPatch } = body ?? {}

    if (
      creditsUsed === undefined &&
      creditsBudget === undefined &&
      creditsBudgetParams === undefined &&
      clientOrderPatch === undefined
    ) {
      return NextResponse.json(
        { error: 'Provide creditsUsed, creditsBudget, creditsBudgetParams, and/or clientOrderPatch' },
        { status: 400 }
      )
    }

    const result = await updateProjectBudgetFields(projectId, {
      creditsUsed,
      creditsBudget,
      creditsBudgetParams,
      clientOrderPatch,
    })

    return NextResponse.json({
      success: true,
      projectId,
      ...result,
    })
  } catch (error: any) {
    console.error('[Projects Budget PATCH] Error:', error)
    const message = error?.message || 'Failed to update project budget'
    const status = message === 'Project not found' ? 404 : message.includes('must be') ? 400 : 500
    return NextResponse.json({ error: message }, { status })
  }
}

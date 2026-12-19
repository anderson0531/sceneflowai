import { NextRequest, NextResponse } from 'next/server'
import { Op } from 'sequelize'
import '@/models'
import GenerationJob from '@/models/GenerationJob'
import Project from '@/models/Project'
import WorkspaceMember from '@/models/WorkspaceMember'
import ProjectAssignment from '@/models/ProjectAssignment'
import { getAuthenticatedUserId } from '@/lib/projectAccess'
import { ensureProducerPlatformSchema } from '@/lib/database/migrateProducerPlatform'
import { getProjectCreditsUsed } from '@/lib/credits/projectBudgetShared'
import {
  PRODUCTION_AGENT_JOB_TYPE,
  type ProductionAgentWorkerState,
} from '@/lib/jobs/productionAgentWorker'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId(req)
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    await ensureProducerPlatformSchema().catch(() => undefined)
    const workspaceOwnerFilter = req.nextUrl.searchParams.get('workspaceOwnerId')?.trim()

    // Collect accessible project IDs (own projects + workspace admin/all-projects + assigned PM projects)
    const ownerIds = new Set<string>([userId])
    const assignedProjectIds = new Set<string>()

    const memberships = await WorkspaceMember.findAll({
      where: {
        member_user_id: userId,
        status: 'active',
      },
    }).catch(() => [])

    for (const mem of memberships) {
      if (mem.role === 'admin' || mem.access_all_projects) {
        ownerIds.add(mem.owner_user_id)
      }
    }

    const assignments = await ProjectAssignment.findAll({
      where: { member_user_id: userId },
      attributes: ['project_id'],
    }).catch(() => [])
    for (const a of assignments) {
      assignedProjectIds.add(a.project_id)
    }

    const whereProject: any =
      workspaceOwnerFilter && workspaceOwnerFilter !== 'all'
        ? { user_id: workspaceOwnerFilter }
        : {
            [Op.or]: [
              { user_id: { [Op.in]: Array.from(ownerIds) } },
              ...(assignedProjectIds.size > 0
                ? [{ id: { [Op.in]: Array.from(assignedProjectIds) } }]
                : []),
            ],
          }

    const projects = await Project.findAll({
      where: whereProject,
      attributes: ['id', 'title', 'user_id', 'metadata'],
      limit: 250,
    })

    const projectMap = new Map<string, Project>()
    for (const p of projects) {
      projectMap.set(p.id, p)
    }

    if (projectMap.size === 0) {
      return NextResponse.json({
        success: true,
        summary: { activeCount: 0, awaitingCheckpointCount: 0, qaExceptionsTotal: 0 },
        items: [],
      })
    }

    const jobs = await GenerationJob.findAll({
      where: {
        job_type: PRODUCTION_AGENT_JOB_TYPE as any,
        project_id: { [Op.in]: Array.from(projectMap.keys()) },
      },
      order: [['updated_at', 'DESC']],
      limit: 50,
    })

    const items = jobs.map((job) => {
      const proj = projectMap.get(job.project_id)
      const md = ((proj?.metadata || {}) as Record<string, any>)
      const co = ((md.clientOrder || {}) as Record<string, any>)
      const payload = ((job.payload || {}) as Record<string, any>)
      const worker = (payload._worker || null) as ProductionAgentWorkerState | null
      const telemetry = (job.result as any)?.telemetry ?? worker?.telemetry ?? null

      const creditsUsed = getProjectCreditsUsed(md)
      const creditBudgetCap = Number(co.creditBudgetCap ?? 0) || null
      const budgetUtilizationPct =
        creditBudgetCap && creditBudgetCap > 0
          ? Math.round((creditsUsed / creditBudgetCap) * 100)
          : null

      const isActive = job.status === 'queued' || job.status === 'processing'
      const awaitingCheckpoint = isActive ? worker?.awaitingCheckpoint ?? null : null
      const qaFlaggedCount = Array.isArray(telemetry?.qaFlaggedShots)
        ? telemetry.qaFlaggedShots.length
        : 0

      return {
        jobId: job.id,
        projectId: job.project_id,
        projectTitle: proj?.title || 'Untitled Project',
        customerName: co.customerName || co.customerLabel || null,
        status: job.status,
        progress: job.progress,
        stage: worker?.stage || null,
        lastSubtitle: worker?.lastSubtitle || job.error || null,
        awaitingCheckpoint,
        qaFlaggedCount,
        creditsUsed,
        creditBudgetCap,
        budgetUtilizationPct,
        telemetry,
        createdAt: job.created_at,
        updatedAt: job.updated_at,
        completedAt: job.completed_at,
      }
    })

    // Prioritize awaiting checkpoints, then active runs, then recent completed/failed
    items.sort((a, b) => {
      const score = (x: (typeof items)[number]) =>
        x.awaitingCheckpoint ? 3 : x.status === 'processing' || x.status === 'queued' ? 2 : 1
      const diff = score(b) - score(a)
      if (diff !== 0) return diff
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    })

    const activeCount = items.filter(
      (i) => i.status === 'queued' || i.status === 'processing'
    ).length
    const awaitingCheckpointCount = items.filter((i) => Boolean(i.awaitingCheckpoint)).length
    const qaExceptionsTotal = items.reduce((sum, i) => sum + i.qaFlaggedCount, 0)

    return NextResponse.json({
      success: true,
      summary: {
        activeCount,
        awaitingCheckpointCount,
        qaExceptionsTotal,
      },
      items,
    })
  } catch (err: unknown) {
    console.error('[producer/production-queue] GET error:', err)
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to load Production Queue',
      },
      { status: 500 }
    )
  }
}

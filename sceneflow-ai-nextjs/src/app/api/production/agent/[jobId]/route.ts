import { NextRequest, NextResponse } from 'next/server'
import '@/models'
import GenerationJob from '@/models/GenerationJob'
import { getSessionUserId } from '@/lib/auth/sessionUser'
import { assertProjectAccess } from '@/lib/projectAccess'
import { cancelGenerationJob } from '@/lib/jobs/jobService'
import {
  PRODUCTION_AGENT_JOB_TYPE,
  type ProductionAgentWorkerState,
} from '@/lib/jobs/productionAgentWorker'

export const dynamic = 'force-dynamic'

async function loadAuthorizedAgentJob(jobId: string, actorUserId: string) {
  const job = await GenerationJob.findByPk(jobId)
  if (!job || (job.job_type as string) !== PRODUCTION_AGENT_JOB_TYPE) {
    return { ok: false as const, status: 404, error: 'Production Agent job not found' }
  }
  if (job.user_id !== actorUserId) {
    const access = await assertProjectAccess(job.project_id, actorUserId)
    if (!access.ok) {
      return { ok: false as const, status: access.status, error: access.error }
    }
  }
  return { ok: true as const, job }
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  try {
    const userId = await getSessionUserId()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { jobId } = await context.params
    if (!jobId) {
      return NextResponse.json({ error: 'jobId is required' }, { status: 400 })
    }

    const resolved = await loadAuthorizedAgentJob(jobId, userId)
    if (!resolved.ok) {
      return NextResponse.json({ error: resolved.error }, { status: resolved.status })
    }
    const { job } = resolved

    const payload = (job.payload ?? {}) as Record<string, unknown>
    const worker = (payload._worker ?? null) as ProductionAgentWorkerState | null
    const result = (job.result ?? null) as Record<string, unknown> | null
    const telemetry = result?.telemetry ?? worker?.telemetry ?? null

    return NextResponse.json({
      job: {
        id: job.id,
        projectId: job.project_id,
        jobType: job.job_type,
        status: job.status,
        progress: job.progress,
        error: job.error,
        result: job.result,
        createdAt: job.created_at,
        updatedAt: job.updated_at,
        completedAt: job.completed_at,
      },
      worker: worker
        ? {
            stage: worker.stage,
            orderedStages: worker.orderedStages,
            sceneCursor: worker.sceneCursor,
            inRecovery: worker.inRecovery,
            recoveryPass: worker.recoveryPass,
            rateLimitedQueueCount: worker.rateLimitedQueue.length,
            isSequentialMode: worker.isSequentialMode,
            credentialSource: worker.credentialSource,
            nextAttemptAt: worker.nextAttemptAt,
            lastSubtitle: worker.lastSubtitle,
            awaitingCheckpoint: worker.awaitingCheckpoint ?? null,
          }
        : null,
      telemetry,
    })
  } catch (err: any) {
    console.error('[production/agent/[jobId]] GET error:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch Production Agent job' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  try {
    const userId = await getSessionUserId()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { jobId } = await context.params
    if (!jobId) {
      return NextResponse.json({ error: 'jobId is required' }, { status: 400 })
    }

    const resolved = await loadAuthorizedAgentJob(jobId, userId)
    if (!resolved.ok) {
      return NextResponse.json({ error: resolved.error }, { status: resolved.status })
    }
    const { job } = resolved

    const cancelled = await cancelGenerationJob(jobId, job.user_id)
    const updated = await GenerationJob.findByPk(jobId)

    return NextResponse.json({
      cancelled,
      job: updated
        ? {
            id: updated.id,
            status: updated.status,
            progress: updated.progress,
            error: updated.error,
            completedAt: updated.completed_at,
          }
        : null,
    })
  } catch (err: any) {
    console.error('[production/agent/[jobId]] DELETE error:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to cancel Production Agent job' },
      { status: 500 }
    )
  }
}

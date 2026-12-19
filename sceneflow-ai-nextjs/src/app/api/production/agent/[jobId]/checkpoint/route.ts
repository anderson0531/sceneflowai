import { NextRequest, NextResponse } from 'next/server'
import '@/models'
import GenerationJob from '@/models/GenerationJob'
import { getSessionUserId } from '@/lib/auth/sessionUser'
import { assertProjectAccess } from '@/lib/projectAccess'
import {
  PRODUCTION_AGENT_JOB_TYPE,
  resolveProductionAgentCheckpoint,
} from '@/lib/jobs/productionAgentWorker'
import { isInngestDispatchConfigured } from '@/lib/jobs/inngestDispatch'
import { inngest } from '@/inngest/client'

export const dynamic = 'force-dynamic'

export async function POST(
  req: NextRequest,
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

    const job = await GenerationJob.findByPk(jobId)
    if (!job || (job.job_type as string) !== PRODUCTION_AGENT_JOB_TYPE) {
      return NextResponse.json({ error: 'Production Agent job not found' }, { status: 404 })
    }

    const access = await assertProjectAccess(job.project_id, userId)
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status })
    }

    const body = (await req.json().catch(() => ({}))) as {
      decision?: 'approve' | 'stop'
      bumpCreditCapTo?: number
    }
    const decision = body.decision === 'stop' ? 'stop' : 'approve'

    // Only workspace owners or admins may raise the project's hard credit cap mid-run
    let bumpCreditCapTo: number | undefined
    if (typeof body.bumpCreditCapTo === 'number' && Number.isFinite(body.bumpCreditCapTo)) {
      if (access.accessRole && access.accessRole !== 'owner' && access.accessRole !== 'admin') {
        return NextResponse.json(
          { error: 'Only workspace owners or admins can increase a project credit budget cap.' },
          { status: 403 }
        )
      }
      bumpCreditCapTo = body.bumpCreditCapTo
    }

    const resolved = await resolveProductionAgentCheckpoint({
      jobId,
      decision,
      actorUserId: userId,
      bumpCreditCapTo,
    })
    if (!resolved.ok) {
      return NextResponse.json({ error: resolved.error }, { status: resolved.status })
    }

    // Wake up suspended Inngest `step.waitForEvent` immediately
    if (isInngestDispatchConfigured()) {
      await inngest
        .send({
          name: 'production/checkpoint.resolved',
          data: {
            jobId,
            decision,
            actorUserId: userId,
          },
        })
        .catch((err) => {
          console.warn('[production/agent/checkpoint] Inngest wake signal warning:', err)
        })
    }

    return NextResponse.json({
      success: true,
      jobId,
      decision,
      status: resolved.status,
    })
  } catch (err: any) {
    console.error('[production/agent/[jobId]/checkpoint] Error:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to resolve checkpoint' },
      { status: 500 }
    )
  }
}

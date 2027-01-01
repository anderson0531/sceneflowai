/**
 * GET /api/streams/localize/status?jobId=... | ?projectId=...
 *
 * Returns live status, stage, progress, telemetry, and completed localized stream URLs
 * for a durable Hybrid Multilanguage Stream build job.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import GenerationJob from '@/models/GenerationJob'
import type { MultilanguageStreamWorkerState } from '@/lib/jobs/multilanguageStreamWorker'
import type { MultilanguagePlan } from '@/lib/streams/hybridShotClassifier'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id && !session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const jobId = searchParams.get('jobId')?.trim()
    const projectId = searchParams.get('projectId')?.trim()

    if (!jobId && !projectId) {
      return NextResponse.json(
        { error: 'jobId or projectId query parameter is required' },
        { status: 400 }
      )
    }

    const job = jobId
      ? await GenerationJob.findByPk(jobId)
      : await GenerationJob.findOne({
          where: {
            project_id: projectId!,
            job_type: 'multilanguage_stream',
          },
          order: [['created_at', 'DESC']],
        })

    if (!job) {
      return NextResponse.json({ success: true, job: null })
    }

    const payload = (job.payload || {}) as Record<string, unknown>
    const worker = payload._worker as MultilanguageStreamWorkerState | undefined
    const plan = payload.plan as MultilanguagePlan | undefined

    return NextResponse.json({
      success: true,
      job: {
        id: job.id,
        projectId: job.project_id,
        status: job.status,
        progress: job.progress,
        error: job.error,
        createdAt: job.created_at,
        updatedAt: job.updated_at,
        completedAt: job.completed_at,
        stage: worker?.stage ?? (job.status === 'completed' ? 'done' : 'translate'),
        subtitle: worker?.lastSubtitle ?? '',
        telemetry: worker?.telemetry ?? null,
        targetLanguages: plan?.targetLanguages ?? [],
        masterLanguage: plan?.masterLanguage ?? 'en',
        totals: plan?.totals ?? null,
        result: job.result ?? null,
      },
    })
  } catch (error) {
    console.error('[StreamsLocalizeStatus] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch multilanguage status' },
      { status: 500 }
    )
  }
}

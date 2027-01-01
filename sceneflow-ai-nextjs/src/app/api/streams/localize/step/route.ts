/**
 * POST /api/streams/localize/step
 *
 * Advances a durable `multilanguage_stream` job by one bounded step.
 * Invoked by internal HTTP fallback dispatch OR client fallback tick when Inngest isn't active.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import {
  runMultilanguageStreamStep,
  scheduleMultilanguageStreamStep,
} from '@/lib/jobs/multilanguageStreamWorker'
import { isInngestDispatchConfigured } from '@/lib/jobs/inngestDispatch'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: NextRequest) {
  try {
    const internalSecret = process.env.INTERNAL_JOB_SECRET || 'sceneflow-internal'
    const isInternal = req.headers.get('x-internal-job') === internalSecret
    if (!isInternal) {
      const session = await getServerSession(authOptions)
      if (!session?.user?.id && !session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
    }

    const body = (await req.json()) as { jobId?: string }
    if (!body.jobId) {
      return NextResponse.json({ error: 'jobId is required' }, { status: 400 })
    }

    const outcome = await runMultilanguageStreamStep(body.jobId)

    // Self-chain next HTTP step automatically when Inngest isn't driving the loop
    if (!outcome.done && !isInngestDispatchConfigured() && (!outcome.retryInMs || outcome.retryInMs <= 2000)) {
      scheduleMultilanguageStreamStep(body.jobId)
    }

    return NextResponse.json({ success: true, ...outcome })
  } catch (error) {
    console.error('[StreamsLocalizeStep] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Multilanguage step failed' },
      { status: 500 }
    )
  }
}

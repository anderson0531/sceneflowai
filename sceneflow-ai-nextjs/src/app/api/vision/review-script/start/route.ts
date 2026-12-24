import { NextRequest, NextResponse } from 'next/server'
import '@/models'
import {
  cancelActiveJobsForProject,
  createGenerationJob,
} from '@/lib/jobs/jobService'
import { scheduleScriptAnalysisStep } from '@/lib/jobs/dispatchScriptAnalysisStep'
import { getSessionUserId } from '@/lib/auth/sessionUser'
import { CreditService } from '@/services/CreditService'
import { quoteAudienceResonanceCredits } from '@/lib/credits/quoteGenerationCredits'
import { resolveActiveUserTier } from '@/lib/credits/resolveUserTier'
import { loadScriptForAnalysis } from '@/lib/script/audienceResonance/persistReview'
import { planAnalysisChunks } from '@/lib/script/audienceResonance/chunkPlan'
import { normalizeFilmingStyle } from '@/lib/script/filmingStyle'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Rough wall-clock estimate so the UI can tell the user what to expect. */
function estimateSeconds(chunkCount: number): number {
  const PER_CHUNK_SECONDS = 40
  const SYNTHESIS_SECONDS = 45
  return chunkCount * PER_CHUNK_SECONDS + SYNTHESIS_SECONDS
}

/**
 * Queues a full-script Audience Resonance analysis and returns immediately.
 *
 * Analysis of every scene exceeds a single function's budget on long scripts,
 * so the work runs as a durable Inngest job when configured. Without Inngest,
 * an HTTP step worker runs one chunk (or synthesis/persist) per invocation.
 * The client is handed a jobId to poll and receives a notification on completion.
 *
 * Starting AR always means "run a new analysis": any prior active job for this
 * project is cancelled first so the user is never blocked on a stuck queue.
 */
export async function POST(req: NextRequest) {
  try {
    const userId = await getSessionUserId()
    if (!userId) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }

    const body = await req.json().catch(() => ({}))
    const { projectId, targetDemographic, chunkSize, filmingStyle: rawFilmingStyle } = body as {
      projectId?: string
      targetDemographic?: string
      chunkSize?: number
      filmingStyle?: unknown
    }
    const filmingStyleOverride = normalizeFilmingStyle(rawFilmingStyle)

    if (!projectId) {
      return NextResponse.json({ error: 'projectId required' }, { status: 400 })
    }

    const [context, userTier] = await Promise.all([
      loadScriptForAnalysis(projectId),
      resolveActiveUserTier(userId),
    ])

    if (!context) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }
    const sceneCount = context.script.scenes?.length || 0
    if (!sceneCount) {
      return NextResponse.json({ error: 'Script has no scenes to analyze' }, { status: 400 })
    }

    const chunks = planAnalysisChunks(context.script.scenes, { maxScenesPerChunk: chunkSize })
    const arQuote = quoteAudienceResonanceCredits({
      sceneCount,
      chunkCount: chunks.length,
      tierName: userTier,
    })
    const arCreditCost = arQuote.credits

    const hasCredits = await CreditService.ensureCredits(userId, arCreditCost)
    if (!hasCredits) {
      return NextResponse.json(
        {
          error: 'Insufficient credits for Audience Resonance analysis',
          required: arCreditCost,
          operation: 'audience_resonance_analysis',
        },
        { status: 402 }
      )
    }

    // User intent is a new run — replace any queued/processing analysis first.
    const { cancelledIds } = await cancelActiveJobsForProject({
      userId,
      projectId,
      jobType: 'script_analysis',
    })
    const replacedPreviousCount = cancelledIds.length

    const { job, dispatched } = await createGenerationJob({
      userId,
      projectId,
      jobType: 'script_analysis',
      payload: {
        targetDemographic: targetDemographic ?? context.targetDemographic,
        // Recorded at enqueue time so a late-finishing job can tell whether the
        // script moved underneath it.
        baseScriptUpdatedAt: context.scriptUpdatedAt,
        sceneCount,
        chunkCount: chunks.length,
        ...(filmingStyleOverride ?? context.filmingStyle
          ? { filmingStyle: filmingStyleOverride ?? context.filmingStyle }
          : {}),
        ...(chunkSize ? { chunkSize } : {}),
      },
    })

    if (!dispatched) {
      console.warn(
        '[Script Review Start] INNGEST_EVENT_KEY not set or send failed — dispatching step worker (one HTTP invocation per chunk)'
      )
      scheduleScriptAnalysisStep(job.id)
    }

    // Charged once work is accepted by Inngest or scheduled on the HTTP worker.
    await CreditService.charge(userId, arCreditCost, 'ai_usage', null, {
      operation: 'audience_resonance_analysis',
      projectId,
      jobId: job.id,
      sceneCount,
      chunkCount: chunks.length,
      providerUsd: arQuote.providerUsd,
    })

    return NextResponse.json(
      {
        jobId: job.id,
        status: 'queued',
        sceneCount,
        chunkCount: chunks.length,
        estimatedSeconds: estimateSeconds(chunks.length),
        creditsUsed: arCreditCost,
        replacedPreviousCount,
        dispatch: dispatched ? 'inngest' : 'step_worker',
      },
      { status: 202 }
    )
  } catch (err: any) {
    console.error('[Script Review Start] Error:', err)
    return NextResponse.json({ error: err?.message || 'Failed to queue analysis' }, { status: 500 })
  }
}

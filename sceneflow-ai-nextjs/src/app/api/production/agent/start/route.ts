import { NextRequest, NextResponse } from 'next/server'
import '@/models'
import { getSessionUserId } from '@/lib/auth/sessionUser'
import { assertProjectAccess } from '@/lib/projectAccess'
import { resolveAndGuardProjectCreditSpend } from '@/lib/producer/workspaceAccess'
import {
  createGenerationJob,
  findActiveJob,
} from '@/lib/jobs/jobService'
import { isInngestDispatchConfigured } from '@/lib/jobs/inngestDispatch'
import { inngest } from '@/inngest/client'
import {
  resolveVertexCredentialForUser,
  resolveKlingCredentialForUser,
} from '@/lib/byok/resolveProviderCredential'
import {
  normalizeProductionStages,
  type ProductionBuilderOptions,
  type ProductionStageId,
} from '@/lib/production/runProductionAgent'
import {
  PRODUCTION_AGENT_JOB_TYPE,
  type ProductionAgentWorkerState,
} from '@/lib/jobs/productionAgentWorker'
import type { GenerationJobType } from '@/models/GenerationJob'

export const dynamic = 'force-dynamic'

/**
 * GET /api/production/agent/start?projectId=...
 * Returns any active server-side Production Agent job for this project so Studio
 * automatically reconnects on page reload or across devices/tabs.
 */
export async function GET(req: NextRequest) {
  try {
    const userId = await getSessionUserId()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }
    const projectId = req.nextUrl.searchParams.get('projectId')?.trim()
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 })
    }

    const access = await assertProjectAccess(projectId, userId)
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status })
    }
    const billingOwnerUserId = access.billingOwnerUserId || access.project.user_id || userId

    const existing = await findActiveJob({
      userId: billingOwnerUserId,
      projectId,
      jobType: PRODUCTION_AGENT_JOB_TYPE as GenerationJobType,
    })
    if (!existing) {
      return NextResponse.json({ activeJob: null })
    }

    const payload = (existing.payload ?? {}) as Record<string, unknown>
    const worker = (payload._worker ?? null) as ProductionAgentWorkerState | null

    return NextResponse.json({
      activeJob: {
        jobId: existing.id,
        status: existing.status,
        progress: existing.progress,
        stage: worker?.stage ?? null,
        lastSubtitle: worker?.lastSubtitle ?? null,
        awaitingCheckpoint: worker?.awaitingCheckpoint ?? null,
        telemetry: worker?.telemetry ?? null,
      },
    })
  } catch (err: any) {
    console.error('[production/agent/start] GET Error:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to check active Production Agent job' },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await getSessionUserId()
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    let body: {
      projectId?: string
      options?: Partial<ProductionBuilderOptions>
      preferByok?: boolean
      estimatedCredits?: number
    }
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const projectId = body?.projectId?.trim()
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 })
    }

    // Multi-PM RBAC: allows workspace Owner, Admin, and assigned Project Managers
    const access = await assertProjectAccess(projectId, userId)
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status })
    }

    // Pre-flight credit guardrail: blocks `qa_reviewer` (403) and over-cap projects (402)
    const guard = await resolveAndGuardProjectCreditSpend({
      project: access.project,
      actorUserId: userId,
      requestedCredits:
        typeof body.estimatedCredits === 'number' && Number.isFinite(body.estimatedCredits)
          ? Math.max(0, Math.round(body.estimatedCredits))
          : 1,
      recordMemberSpend: false,
    })
    if (!guard.ok) {
      return NextResponse.json(
        { error: guard.error, code: guard.code },
        { status: guard.status }
      )
    }

    const billingOwnerUserId = guard.billingOwnerUserId || access.project.user_id || userId

    const existing = await findActiveJob({
      userId: billingOwnerUserId,
      projectId,
      jobType: PRODUCTION_AGENT_JOB_TYPE as GenerationJobType,
    })
    if (existing) {
      return NextResponse.json(
        {
          jobId: existing.id,
          status: existing.status,
          alreadyRunning: true,
          dispatched: true,
        },
        { status: 200 }
      )
    }

    // Detect active BYOK credentials on billing owner wallet and lock sequential profile for BYOK
    const [vertexCred, klingCred] = await Promise.all([
      resolveVertexCredentialForUser(billingOwnerUserId, { preferByok: body.preferByok }),
      resolveKlingCredentialForUser(billingOwnerUserId, { preferByok: body.preferByok }),
    ])
    const hasByok = vertexCred.source === 'byok' || klingCred.source === 'byok'
    const credentialSource = hasByok ? 'byok' : 'platform'

    const rawOpts = body.options ?? {}
    const orderedStages = normalizeProductionStages(
      Array.isArray(rawOpts.stages) && rawOpts.stages.length > 0
        ? (rawOpts.stages as ProductionStageId[])
        : ['previs']
    )
    const selectedSceneIndices = Array.isArray(rawOpts.selectedSceneIndices)
      ? rawOpts.selectedSceneIndices
          .filter((n): n is number => Number.isInteger(n) && n >= 0)
          .sort((a, b) => a - b)
      : []

    if (selectedSceneIndices.length === 0) {
      return NextResponse.json(
        { error: 'At least one scene index must be selected' },
        { status: 400 }
      )
    }

    const executionProfile: 'adaptive' | 'sequential' = hasByok
      ? 'sequential'
      : rawOpts.executionProfile === 'sequential'
        ? 'sequential'
        : 'adaptive'

    const normalizedOptions: ProductionBuilderOptions = {
      scopeMode: rawOpts.scopeMode ?? 'custom',
      chapterId: rawOpts.chapterId,
      selectedSceneIndices,
      stages: orderedStages,
      quality: rawOpts.quality ?? 'draft',
      language: rawOpts.language ?? 'en',
      missingOnly: rawOpts.missingOnly !== false,
      optimizeShotDirection: rawOpts.optimizeShotDirection !== false,
      autoRerunFailedShots: rawOpts.autoRerunFailedShots !== false,
      creativeClipPolicyFallback: rawOpts.creativeClipPolicyFallback !== false,
      checkpointMode: rawOpts.checkpointMode ?? 'autonomous',
      notificationFrequency: rawOpts.notificationFrequency ?? 'phase_milestones',
      mintScreeningLink: rawOpts.mintScreeningLink !== false,
      previsIncludeAudio: rawOpts.previsIncludeAudio !== false,
      previsIncludeStills: rawOpts.previsIncludeStills !== false,
      executionProfile,
      concurrency: hasByok
        ? 1
        : typeof rawOpts.concurrency === 'number' && Number.isFinite(rawOpts.concurrency)
          ? Math.max(1, Math.min(8, Math.floor(rawOpts.concurrency)))
          : 2,
      maxRateLimitRecoveryPasses:
        typeof rawOpts.maxRateLimitRecoveryPasses === 'number' &&
        Number.isFinite(rawOpts.maxRateLimitRecoveryPasses)
          ? Math.max(0, Math.min(5, Math.floor(rawOpts.maxRateLimitRecoveryPasses)))
          : 3,
      coordinatePrevisLanes: rawOpts.coordinatePrevisLanes !== false,
      ...(typeof rawOpts.budgetSoftPausePct === 'number' &&
      Number.isFinite(rawOpts.budgetSoftPausePct)
        ? {
            budgetSoftPausePct: Math.max(10, Math.min(100, Math.round(rawOpts.budgetSoftPausePct))),
          }
        : {}),
      budgetHardStopPct:
        typeof rawOpts.budgetHardStopPct === 'number' && Number.isFinite(rawOpts.budgetHardStopPct)
          ? Math.max(10, Math.min(150, Math.round(rawOpts.budgetHardStopPct)))
          : 100,
      ...(typeof rawOpts.maxCreativeFallbackSharePct === 'number' &&
      Number.isFinite(rawOpts.maxCreativeFallbackSharePct)
        ? {
            maxCreativeFallbackSharePct: Math.max(
              0,
              Math.min(100, Math.round(rawOpts.maxCreativeFallbackSharePct))
            ),
          }
        : {}),
      preVideoQaGate: rawOpts.preVideoQaGate === true,
      respectArchivalDeliveryFormat: rawOpts.respectArchivalDeliveryFormat !== false,
      ...(Array.isArray(rawOpts.targetLanguages)
        ? {
            targetLanguages: rawOpts.targetLanguages
              .map((l) => String(l || '').trim().toLowerCase())
              .filter(Boolean)
              .slice(0, 10),
          }
        : {}),
      ...(rawOpts.workflowTemplateId ? { workflowTemplateId: rawOpts.workflowTemplateId } : {}),
    }

    const { job } = await createGenerationJob({
      userId: billingOwnerUserId,
      projectId,
      jobType: PRODUCTION_AGENT_JOB_TYPE as GenerationJobType,
      payload: {
        options: normalizedOptions,
        actorUserId: userId,
        credentialSource,
        vertexBucketNamespace: vertexCred.bucketNamespace,
        klingBucketNamespace: klingCred.bucketNamespace,
      },
      dispatch: false,
    })

    let dispatched = false
    if (isInngestDispatchConfigured()) {
      try {
        await inngest.send({
          name: 'production/agent.requested',
          data: {
            jobId: job.id,
            userId: billingOwnerUserId,
            projectId,
          },
        })
        dispatched = true
      } catch (err) {
        console.warn('[production/agent/start] Inngest dispatch failed; job left queued:', err)
      }
    } else {
      console.warn('[production/agent/start] INNGEST_EVENT_KEY not configured; job left queued')
    }

    return NextResponse.json({
      jobId: job.id,
      status: job.status,
      dispatched,
      executionProfile,
      credentialSource,
    })
  } catch (err: any) {
    console.error('[production/agent/start] Error:', err)
    return NextResponse.json(
      { error: err?.message || 'Failed to start Production Agent' },
      { status: 500 }
    )
  }
}

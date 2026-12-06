import { NonRetriableError } from 'inngest'
import { inngest } from '@/inngest/client'
import { withRetry, isRetryableError } from '@/lib/utils/retry'
import { shouldReplayInternalGenerateAsset } from '@/lib/gemini/vertexRateLimit'
import {
  notifyUser,
  updateGenerationJob,
} from '@/lib/jobs/jobService'
import { planKlingLongTake } from '@/lib/kling/longTakePlanner'
import {
  enqueueLongTakeStitch,
  finalizeLongTakeMaster,
  submitLongTakeBase,
  submitLongTakeExtend,
  submitLongTakeLipSync,
  type KlingLongTakeJobPayload,
} from '@/lib/kling/longTakeOrchestrator'
import { getKlingLongTakeCredits } from '@/lib/credits/creditCosts'
import { settleAsyncJobBilling } from '@/lib/credits/meteredGateway'
import type { KlingQuality } from '@/lib/kling/types'
import { runAudienceResonance, type RunChunk } from '@/lib/script/audienceResonance/runner'
import { localeDirective } from '@/lib/prompts/localeDirective'
import {
  loadScriptForAnalysis,
  persistAudienceReview,
} from '@/lib/script/audienceResonance/persistReview'
import {
  finalizeGuidedRevise,
  GuidedReviseTruncatedError,
  payloadFromJobRecord,
  runConsolidatedRewrite,
  runPlannerStep,
  runSectionRewriteStep,
} from '@/lib/treatment/runGuidedRevise'
import type { BlueprintFixSection } from '@/lib/types/audienceResonance'
import { runReferenceExpressStep } from '@/lib/jobs/referenceExpressWorker'
import { getReferenceExpressMaxAttempts } from '@/lib/jobs/referenceExpressWorkerState'
import { runScenePolishStep } from '@/lib/jobs/scenePolishWorker'
import { runProductionAgentWindowStep } from '@/lib/jobs/productionAgentWorker'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : 'http://localhost:3000'

async function callInternalApi(path: string, body: Record<string, unknown>) {
  return withRetry(
    async () => {
      const res = await fetch(`${APP_URL}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-job': process.env.INTERNAL_JOB_SECRET || 'sceneflow-internal',
        },
        body: JSON.stringify(body),
      })
      if (res.status === 429) {
        const data = await res.json().catch(() => ({}))
        const message = data.error || 'Rate limited'
        if (!shouldReplayInternalGenerateAsset(path, res.status)) {
          throw new NonRetriableError(message)
        }
        const err = new Error(message) as Error & { status: number }
        err.status = 429
        throw err
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || `API ${path} failed: ${res.status}`)
      }
      return res.json()
    },
    {
      maxRetries: 5,
      initialDelayMs: 2000,
      maxDelayMs: 60000,
      operationName: `internal ${path}`,
      isRetryable: (error, status) => {
        if (error instanceof NonRetriableError || error?.name === 'NonRetriableError') return false
        if (typeof status === 'number' && !shouldReplayInternalGenerateAsset(path, status)) {
          return false
        }
        return isRetryableError(error, status)
      },
    }
  )
}

export const processGenerationJob = inngest.createFunction(
  { id: 'process-generation-job', retries: 5, triggers: [{ event: 'generation/job.queued' }] },
  async ({ event, step }) => {
    const { jobId, userId, projectId, jobType, payload } = event.data as {
      jobId: string
      userId: string
      projectId: string
      jobType: string
      payload: Record<string, unknown>
    }

    if (jobType === 'kling_long_take') {
      return { ok: true, delegated: 'process-kling-long-take' }
    }
    if (jobType === 'script_analysis') {
      return { ok: true, delegated: 'process-script-analysis' }
    }
    if (jobType === 'blueprint_guided_revise') {
      return { ok: true, delegated: 'process-blueprint-guided-revise' }
    }
    if (jobType === 'reference_express') {
      return { ok: true, delegated: 'process-reference-express' }
    }
    if (jobType === 'scene_polish') {
      return { ok: true, delegated: 'process-scene-polish' }
    }
    if (jobType === 'scene_render') {
      // Cloud Run encodes the video. This job only tracks it.
      return { ok: true, delegated: 'cloud-run' }
    }
    if (jobType === 'script_generation') {
      return { ok: true, delegated: 'generate-script-v2' }
    }
    if (jobType === 'production_agent') {
      return { ok: true, delegated: 'process-production-agent' }
    }

    await step.run('mark-processing', async () => {
      await updateGenerationJob(jobId, { status: 'processing', progress: 5 })
    })

    try {
      const result = await step.run('execute-job', async () => {
        switch (jobType) {
          case 'scene_audio':
            return callInternalApi('/api/vision/generate-scene-audio', payload)
          case 'segment_frames':
            return callInternalApi('/api/production/generate-segment-frames', payload)
          case 'segment_video':
            return callInternalApi('/api/segments/' + payload.segmentId + '/generate-asset', payload)
          case 'reference_library':
            return callInternalApi('/api/scene/generate-image', payload)
          default:
            throw new Error(`Unsupported job type: ${jobType}`)
        }
      })

      await step.run('complete', async () => {
        await updateGenerationJob(jobId, {
          status: 'completed',
          progress: 100,
          result: result as Record<string, unknown>,
        })
        await notifyUser({
          userId,
          projectId,
          jobId,
          type: 'job_completed',
          title: 'Background job complete',
          message: `${jobType.replace(/_/g, ' ')} finished successfully.`,
        })
      })

      return { ok: true }
    } catch (err: any) {
      await step.run('fail', async () => {
        await updateGenerationJob(jobId, {
          status: 'failed',
          error: err?.message || 'Job failed',
        })
        await notifyUser({
          userId,
          projectId,
          jobId,
          type: 'job_failed',
          title: 'Background job failed',
          message: err?.message || 'An error occurred during background processing.',
        })
      })
      throw err
    }
  }
)

export const processBatchGenerationJob = inngest.createFunction(
  { id: 'process-batch-generation-job', retries: 3, triggers: [{ event: 'generation/batch.queued' }] },
  async ({ event, step }) => {
    const { jobId, userId, projectId, jobType } = event.data as {
      jobId: string
      userId: string
      projectId: string
      jobType: string
      items: Record<string, unknown>[]
    }

    // Prefer the event, but fall back to the payload so a replayed or
    // late-delivered event still knows what to do.
    const items = await step.run('load-items', async () => {
      const fromEvent = (event.data as { items?: Record<string, unknown>[] }).items
      if (Array.isArray(fromEvent) && fromEvent.length) return fromEvent
      const { default: GenerationJob } = await import('@/models/GenerationJob')
      const job = await GenerationJob.findByPk(jobId)
      const stored = (job?.payload as { items?: Record<string, unknown>[] })?.items
      return Array.isArray(stored) ? stored : []
    })

    if (!items.length) {
      await updateGenerationJob(jobId, {
        status: 'failed',
        error: 'Batch job has no items',
      })
      return { ok: false, error: 'Batch job has no items' }
    }

    await updateGenerationJob(jobId, { status: 'processing', progress: 0 })

    try {
      let completed = 0
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        await step.run(`batch-item-${i}`, async () => {
          const path =
            jobType === 'scene_audio'
              ? '/api/vision/generate-scene-audio'
              : jobType === 'segment_frames'
                ? '/api/production/generate-segment-frames'
              : jobType === 'reference_library'
                ? '/api/scene/generate-image'
                : '/api/vision/generate-characters'
          await callInternalApi(path, item)
          completed += 1
          const progress = Math.round((completed / items.length) * 100)
          await updateGenerationJob(jobId, { progress })
        })
        await step.sleep(`rate-limit-gap-${i}`, '1500ms')
      }

      await updateGenerationJob(jobId, { status: 'completed', progress: 100 })
      await notifyUser({
        userId,
        projectId,
        jobId,
        type: 'job_completed',
        title: 'Batch generation complete',
        message: `Finished ${items.length} ${jobType.replace(/_/g, ' ')} tasks.`,
      })

      return { ok: true }
    } catch (err: unknown) {
      // Without this the row sits in `processing` until the stale sweeper
      // expires it, and the client polls a job that will never move.
      const message = err instanceof Error ? err.message : 'Batch generation failed'
      await step.run('fail', async () => {
        await updateGenerationJob(jobId, { status: 'failed', error: message })
        await notifyUser({
          userId,
          projectId,
          jobId,
          type: 'job_failed',
          title: 'Batch generation failed',
          message,
        })
      })
      throw err
    }
  }
)

export const processKlingLongTake = inngest.createFunction(
  {
    id: 'process-kling-long-take',
    retries: 2,
    triggers: [{ event: 'generation/job.queued', if: 'event.data.jobType == "kling_long_take"' }],
  },
  async ({ event, step }) => {
    const {
      jobId,
      userId,
      projectId,
      payload,
      holdId: eventHoldId,
      runId: eventRunId,
      credentialSource: eventCredentialSource,
    } = event.data as {
      jobId: string
      userId: string
      projectId: string
      payload: KlingLongTakeJobPayload & {
        holdId?: string | null
        runId?: string | null
        credentialSource?: 'platform' | 'byok'
      }
      holdId?: string | null
      runId?: string | null
      credentialSource?: 'platform' | 'byok'
    }

    const holdId = eventHoldId ?? payload.holdId ?? null
    const runId = eventRunId ?? payload.runId ?? null
    const credentialSource = eventCredentialSource ?? payload.credentialSource ?? 'platform'
    let billingSettled = false

    const longTakePayload: KlingLongTakeJobPayload = {
      ...payload,
      generationJobId: jobId,
      userId,
      projectId,
    }

    const plan = planKlingLongTake({
      targetSeconds: longTakePayload.targetSeconds,
      model: longTakePayload.model,
    })

    const longTakeCredits = getKlingLongTakeCredits({
      model: longTakePayload.model,
      quality: (longTakePayload.quality as KlingQuality) || 'pro',
      plan,
      masterSeconds: plan.totalSeconds,
    })

    await step.run('mark-processing', async () => {
      await updateGenerationJob(jobId, { status: 'processing', progress: 5 })
    })

    try {
      const base = await step.run('submit-base', async () =>
        submitLongTakeBase(longTakePayload)
      )

      const baseEvent = await step.waitForEvent('wait-kling-base', {
        event: 'kling/task.completed',
        timeout: '30m',
        if: `event.data.taskId == "${base.taskId}"`,
      })

      const baseData = baseEvent?.data as {
        videoUrl?: string
        videoId?: string
        status?: string
        error?: string
      }
      if (!baseData?.videoUrl || baseData.status === 'failed') {
        throw new Error(baseData?.error || 'Kling base clip failed')
      }

      let clipUrls = [baseData.videoUrl]
      let currentVideoId = baseData.videoId
      await updateGenerationJob(jobId, { progress: 20 })

      for (let i = 0; i < plan.extensions; i++) {
        if (!currentVideoId) {
          throw new Error('Kling extend chain missing video_id from previous step')
        }

        const ext = await step.run(`submit-extend-${i}`, async () =>
          submitLongTakeExtend({
            payload: longTakePayload,
            videoId: currentVideoId!,
            stepIndex: i + 1,
            totalExtendSteps: plan.extensions,
            clipUrls,
          })
        )

        const extEvent = await step.waitForEvent(`wait-kling-extend-${i}`, {
          event: 'kling/task.completed',
          timeout: '30m',
          if: `event.data.taskId == "${ext.taskId}"`,
        })

        const extData = extEvent?.data as {
          videoUrl?: string
          videoId?: string
          status?: string
          error?: string
        }
        if (!extData?.videoUrl || extData.status === 'failed') {
          throw new Error(extData?.error || `Kling extend step ${i + 1} failed`)
        }

        clipUrls = [...clipUrls, extData.videoUrl]
        currentVideoId = extData.videoId || currentVideoId
        await updateGenerationJob(jobId, {
          progress: 20 + Math.round(((i + 1) / Math.max(1, plan.extensions)) * 35),
        })
      }

      const stitch = await step.run('enqueue-stitch', async () =>
        enqueueLongTakeStitch({
          payload: longTakePayload,
          clipUrls,
        })
      )

      const stitchEvent = await step.waitForEvent('wait-stitch', {
        event: 'render/stitch.completed',
        timeout: '30m',
        if: `event.data.jobId == "${stitch.stitchJobId}"`,
      })

      const stitchData = stitchEvent?.data as {
        outputUrl?: string
        status?: string
        error?: string
      }
      if (!stitchData?.outputUrl || stitchData.status === 'FAILED') {
        throw new Error(stitchData?.error || 'FFmpeg stitch failed')
      }

      await updateGenerationJob(jobId, { progress: 70 })

      const lipsync = await step.run('submit-lipsync', async () =>
        submitLongTakeLipSync({
          payload: longTakePayload,
          masterVideoUrl: stitchData.outputUrl!,
        })
      )

      const lipEvent = await step.waitForEvent('wait-lipsync', {
        event: 'kling/task.completed',
        timeout: '30m',
        if: `event.data.taskId == "${lipsync.taskId}"`,
      })

      const lipData = lipEvent?.data as {
        videoUrl?: string
        status?: string
        error?: string
      }
      if (!lipData?.videoUrl || lipData.status === 'failed') {
        throw new Error(lipData?.error || 'Kling lip-sync failed')
      }

      // Settle/capture credits BEFORE persisting completed assetUrl onto Project.metadata
      // so a billing failure or insufficient balance never delivers an unbilled asset.
      await step.run('settle-credits', async () => {
        await settleAsyncJobBilling({
          userId,
          holdId,
          runId,
          idempotencyKey: `kling_long_take:${jobId}`,
          credits: longTakeCredits,
          provider: 'kling',
          model: String(longTakePayload.model),
          operation: 'kling_long_take',
          estimatedCogsUsd: Number((longTakeCredits * 0.005).toFixed(4)),
          projectId,
          segmentId: longTakePayload.segmentId,
          credentialSource,
          succeeded: true,
          providerRequestId: lipsync.taskId,
          meta: {
            beatId: longTakePayload.beatId,
            totalSeconds: plan.totalSeconds,
            jobId,
          },
        })
      })
      billingSettled = true

      const finalized = await step.run('finalize-master', async () =>
        finalizeLongTakeMaster({
          payload: longTakePayload,
          videoUrl: lipData.videoUrl!,
          provenance: {
            plan,
            clipCount: clipUrls.length,
            stitchJobId: stitch.stitchJobId,
          },
        })
      )

      await step.run('complete', async () => {
        await updateGenerationJob(jobId, {
          status: 'completed',
          progress: 100,
          result: {
            assetUrl: finalized.assetUrl,
            segmentId: longTakePayload.segmentId,
            beatId: longTakePayload.beatId,
            totalSeconds: plan.totalSeconds,
            warnings: plan.warnings,
          },
        })
        await notifyUser({
          userId,
          projectId,
          jobId,
          type: 'job_completed',
          title: 'Long-form dialogue video ready',
          message: `Kling long-take (${plan.totalSeconds}s) finished for beat ${longTakePayload.beatId}.`,
        })
      })

      return { ok: true, assetUrl: finalized.assetUrl }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Long-take job failed'
      await step.run('fail', async () => {
        if (!billingSettled && (holdId || runId)) {
          await settleAsyncJobBilling({
            userId,
            holdId,
            runId,
            idempotencyKey: `kling_long_take:${jobId}:release`,
            credits: 0,
            provider: 'kling',
            model: String(longTakePayload.model),
            operation: 'kling_long_take',
            estimatedCogsUsd: 0,
            projectId,
            segmentId: longTakePayload.segmentId,
            credentialSource,
            succeeded: false,
            errorCode: 'KLING_LONG_TAKE_FAILED',
            meta: { jobId, error: message.slice(0, 200) },
          }).catch((releaseErr) =>
            console.error('[processKlingLongTake] Failed to release billing hold on error:', releaseErr)
          )
        }
        await updateGenerationJob(jobId, { status: 'failed', error: message })
        await notifyUser({
          userId,
          projectId,
          jobId,
          type: 'job_failed',
          title: 'Long-form dialogue failed',
          message,
        })
      })
      throw err
    }
  }
)

/**
 * Full-script Audience Resonance analysis.
 *
 * Each scene chunk runs as its own durable step, so a long script is no longer
 * bounded by one function timeout or one response token budget. That is what
 * lets every scene be analyzed instead of sampling roughly every 15th.
 */
export const processScriptAnalysis = inngest.createFunction(
  {
    id: 'process-script-analysis',
    retries: 2,
    triggers: [{ event: 'generation/job.queued', if: 'event.data.jobType == "script_analysis"' }],
  },
  async ({ event, step }) => {
    const { jobId, userId, projectId, payload } = event.data as {
      jobId: string
      userId: string
      projectId: string
      payload: Record<string, unknown>
    }

    try {
      const context = await step.run('load-script', async () => {
        await updateGenerationJob(jobId, { status: 'processing', progress: 2 })
        const loaded = await loadScriptForAnalysis(projectId)
        if (!loaded) throw new Error('Project not found')
        if (!loaded.script.scenes?.length) throw new Error('Script has no scenes to analyze')
        return loaded
      })

      // No request here, so resolution goes through the project/series/account
      // chain rather than the interface cookie.
      const { storyLocale, properNouns } = await step.run('resolve-story-locale', async () => {
        const { resolveStoryLocale } = await import('@/i18n/server/storyLocale')
        return resolveStoryLocale({ projectId, userIdOrEmail: userId })
      })

      const review = await runAudienceResonance({
        script: context.script,
        targetDemographic:
          (payload.targetDemographic as string | undefined) ?? context.targetDemographic,
        format: context.format,
        contentIntent: context.contentIntent,
        treatment: context.treatment,
        previousScores: context.previousScores,
        filmingStyle: (payload.filmingStyle as any) ?? context.filmingStyle,
        languageBlock: localeDirective(storyLocale, {
          properNouns,
          note: 'The JSON keys and the "priority" values stay exactly as specified; "name" and "category" values are labels shown to the reader and should be localized.',
        }),
        baseScriptUpdatedAt:
          (payload.baseScriptUpdatedAt as string | null | undefined) ?? context.scriptUpdatedAt,
        chunkSize: (payload.chunkSize as number | undefined) ?? undefined,
        // Durable per-chunk execution: a retry resumes at the failed chunk
        // rather than restarting the whole analysis. step.run reports its
        // result as Jsonify<T>, which is structurally identical here because
        // every pass returns plain JSON data.
        runChunk: ((name: string, fn: () => Promise<unknown>) =>
          step.run(name, fn as () => Promise<Record<string, unknown>>)) as RunChunk,
        onProgress: async (progress) => {
          await updateGenerationJob(jobId, { progress: progress.progress })
        },
      })

      const { stale } = await step.run('persist-review', async () =>
        persistAudienceReview({ projectId, review })
      )

      await step.run('complete', async () => {
        await updateGenerationJob(jobId, {
          status: 'completed',
          progress: 100,
          result: {
            overallScore: review.overallScore,
            analyzedScenes: review.coverage?.analyzedScenes ?? review.sceneAnalysis.length,
            totalScenes: review.coverage?.totalScenes ?? review.sceneAnalysis.length,
            recommendationCount: review.sceneAnalysis.reduce(
              (sum, scene) => sum + (scene.recommendations?.length || 0),
              review.recommendations.length
            ),
            modelId: review.modelId,
            requestedModelId: review.requestedModelId,
            stale,
          },
        })
        await notifyUser({
          userId,
          projectId,
          jobId,
          type: 'job_completed',
          title: 'Script analysis ready',
          message: stale
            ? `Audience Resonance scored ${review.overallScore}. Your script changed while this ran, so results may be out of date.`
            : `Audience Resonance scored ${review.overallScore} across ${review.coverage?.analyzedScenes ?? 0} scenes.`,
          metadata: { overallScore: review.overallScore, stale, kind: 'script_analysis' },
        })
      })

      return { ok: true, overallScore: review.overallScore, stale }
    } catch (err: any) {
      const message = err?.message || 'Script analysis failed'
      await step.run('fail', async () => {
        await updateGenerationJob(jobId, { status: 'failed', error: message })
        await notifyUser({
          userId,
          projectId,
          jobId,
          type: 'job_failed',
          title: 'Script analysis failed',
          message,
          metadata: { kind: 'script_analysis' },
        })
      })
      throw err
    }
  }
)

export const processBlueprintGuidedRevise = inngest.createFunction(
  {
    id: 'process-blueprint-guided-revise',
    retries: 2,
    triggers: [
      {
        event: 'generation/job.queued',
        if: 'event.data.jobType == "blueprint_guided_revise"',
      },
    ],
  },
  async ({ event, step }) => {
    const { jobId, userId, projectId, payload: storedPayload } = event.data as {
      jobId: string
      userId: string
      projectId: string
      payload: Record<string, unknown>
    }

    try {
      const revisePayload = await step.run('load-payload', async () => {
        await updateGenerationJob(jobId, { status: 'processing', progress: 5 })
        return payloadFromJobRecord(storedPayload)
      })

      const plan = await step.run('plan', async () => {
        await updateGenerationJob(jobId, { progress: 15 })
        return runPlannerStep(revisePayload)
      })

      const sections = [...new Set(plan.sectionsToUpdate)]
      let mergedPatch: Record<string, unknown> = {}

      // One pass for the whole plan. Truncation comes back as a value rather
      // than a throw so Inngest does not burn its retries re-running a prompt
      // that will be cut off again, and so the fallback below stays reachable.
      const consolidated = await step.run('rewrite-all', async () => {
        await updateGenerationJob(jobId, { progress: 50 })
        try {
          return {
            truncated: false as const,
            patch: await runConsolidatedRewrite(revisePayload, plan),
          }
        } catch (err) {
          if (err instanceof GuidedReviseTruncatedError && sections.length > 1) {
            return { truncated: true as const, patch: {} }
          }
          throw err
        }
      })

      if (!consolidated.truncated) {
        mergedPatch = consolidated.patch
      } else {
        for (let i = 0; i < sections.length; i++) {
          const section = sections[i] as BlueprintFixSection
          const isLast = i === sections.length - 1
          const sectionPatch = await step.run(`rewrite:${section}`, async () => {
            const progress = 15 + Math.round(((i + 1) / sections.length) * 70)
            await updateGenerationJob(jobId, { progress })
            return runSectionRewriteStep(
              revisePayload,
              plan,
              section,
              mergedPatch,
              isLast
            )
          })
          const { narrative_reasoning: nr, ...fieldPatch } = sectionPatch
          mergedPatch = { ...mergedPatch, ...fieldPatch }
          if (nr && typeof nr === 'object') {
            mergedPatch.narrative_reasoning = nr
          }
        }
      }

      const result = await step.run('finalize', async () => {
        await updateGenerationJob(jobId, { progress: 92 })
        const finalized = finalizeGuidedRevise(revisePayload, plan, mergedPatch)
        return {
          patch: finalized.patch,
          diff: finalized.diff,
          changePlan: finalized.changePlan,
          narrativeReasoning: finalized.narrativeReasoning,
          incompleteBalance: finalized.incompleteBalance,
        }
      })

      await step.run('complete', async () => {
        await updateGenerationJob(jobId, {
          status: 'completed',
          progress: 100,
          result,
        })
        await notifyUser({
          userId,
          projectId,
          jobId,
          type: 'job_completed',
          title: 'Blueprint revision ready',
          message: 'Your balanced blueprint edit is ready to review.',
          metadata: { kind: 'blueprint_guided_revise' },
        })
      })

      return { ok: true }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Blueprint revision failed'
      await step.run('fail', async () => {
        await updateGenerationJob(jobId, { status: 'failed', error: message })
        await notifyUser({
          userId,
          projectId,
          jobId,
          type: 'job_failed',
          title: 'Blueprint revision failed',
          message,
          metadata: { kind: 'blueprint_guided_revise' },
        })
      })
      throw err
    }
  }
)

/**
 * Reference Express: cast, location and prop images for one project.
 *
 * One image per durable step, sequentially. Concurrency here would only buy
 * wall-clock time, which stopped mattering when this moved off a blocking
 * overlay — and the shared Vertex image lane answers bursts with 429s, so a
 * parallel batch trades its speedup for failures the user then has to retry by
 * hand. A rate-limited item is slept off and re-run rather than abandoned.
 */
export const processReferenceExpress = inngest.createFunction(
  {
    id: 'process-reference-express',
    retries: 2,
    triggers: [
      { event: 'generation/job.queued', if: 'event.data.jobType == "reference_express"' },
    ],
  },
  async ({ event, step }) => {
    const { jobId, projectId, payload } = event.data as {
      jobId: string
      userId: string
      projectId: string
      payload: Record<string, unknown>
    }

    const items = Array.isArray(payload.items) ? payload.items : []
    // Each step resolves at most one item, plus one for init and a margin for
    // deferred retries, so the loop always has room to reach the last image.
    const maxSteps = (items.length + 1) * (getReferenceExpressMaxAttempts() + 1)

    for (let i = 0; i < maxSteps; i++) {
      const outcome = await step.run(`reference-item-${i}`, async () =>
        runReferenceExpressStep(jobId)
      )

      if (outcome.done) {
        return { ok: !outcome.error, projectId, ...outcome }
      }

      if (outcome.retryInMs && outcome.retryInMs > 0) {
        await step.sleep(`reference-backoff-${i}`, `${outcome.retryInMs}ms`)
        continue
      }

      // Keeps the shared image lane from being hammered back into a 429.
      await step.sleep(`reference-gap-${i}`, '1500ms')
    }

    return { ok: false, error: 'Library Agent exceeded its step budget' }
  }
)

/**
 * Scene Polish: one Gemini continuity pass, persisted onto that scene only.
 */
export const processScenePolish = inngest.createFunction(
  {
    id: 'process-scene-polish',
    retries: 2,
    triggers: [{ event: 'generation/job.queued', if: 'event.data.jobType == "scene_polish"' }],
  },
  async ({ event, step }) => {
    const { jobId, projectId } = event.data as {
      jobId: string
      userId: string
      projectId: string
      payload: Record<string, unknown>
    }

    const outcome = await step.run('polish-scene', async () => runScenePolishStep(jobId))
    return { ok: !outcome.error, projectId, ...outcome }
  }
)

/**
 * Durable Server-Side Production Agent.
 *
 * Advances a `production_agent` job one bounded window step at a time,
 * persisting cursor + telemetry in Postgres (`GenerationJob.payload._worker`)
 * and suspending via `step.sleep` on HTTP 429 cooldowns with zero Vercel compute cost.
 */
export const processProductionAgent = inngest.createFunction(
  {
    id: 'process-production-agent',
    retries: 2,
    triggers: [{ event: 'production/agent.requested' }],
  },
  async ({ event, step }) => {
    const { jobId, projectId } = event.data as {
      jobId: string
      userId: string
      projectId: string
    }

    const maxSteps = 500
    for (let i = 0; i < maxSteps; i++) {
      const outcome = await step.run(`agent-step-${i}`, async () =>
        runProductionAgentWindowStep(jobId)
      )

      if (outcome.done) {
        return { ok: !outcome.error, projectId, ...outcome }
      }

      if (outcome.retryInMs && outcome.retryInMs > 0) {
        await step.sleep(`rate-limit-cooldown-${i}`, `${outcome.retryInMs}ms`)
        continue
      }

      await step.sleep(`agent-gap-${i}`, '1000ms')
    }

    return { ok: false, projectId, error: 'Production Agent exceeded its step budget' }
  }
)

export const inngestFunctions = [
  processGenerationJob,
  processBatchGenerationJob,
  processKlingLongTake,
  processScriptAnalysis,
  processBlueprintGuidedRevise,
  processReferenceExpress,
  processScenePolish,
  processProductionAgent,
]

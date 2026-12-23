import '@/models'
import GenerationJob from '@/models/GenerationJob'
import {
  notifyUser,
  patchGenerationJobPayload,
  updateGenerationJob,
} from '@/lib/jobs/jobService'
import {
  isStepLeaseHeld,
  readWorkerState,
  type BlueprintGuidedReviseWorkerState,
} from '@/lib/jobs/blueprintGuidedReviseWorkerState'
import {
  finalizeGuidedRevise,
  GuidedReviseTruncatedError,
  payloadFromJobRecord,
  runConsolidatedRewrite,
  runPlannerStep,
  runSectionRewriteStep,
} from '@/lib/treatment/runGuidedRevise'
import {
  computeGuidedReviseProgressPct,
  describeGuidedReviseActivity,
  estimateGuidedReviseOutputChars,
  inspectGuidedReviseJsonStream,
  orderBlueprintSections,
  type GuidedReviseProgressTelemetry,
} from '@/lib/treatment/guidedReviseProgress'
import type { TextStreamProgress } from '@/lib/vertexai/gemini'
import type { BlueprintFixSection } from '@/lib/types/audienceResonance'

export type BlueprintGuidedReviseStepOutcome = {
  done: boolean
  error?: string
  phase?: string
  /** Another invocation currently holds the lease on this phase. */
  inFlight?: boolean
  progress?: number
  telemetry?: GuidedReviseProgressTelemetry
}

const STREAM_FLUSH_INTERVAL_MS = 2_000
const THINKING_HEARTBEAT_INTERVAL_MS = 12_000

async function saveWorkerState(
  jobId: string,
  worker: BlueprintGuidedReviseWorkerState
): Promise<void> {
  await patchGenerationJobPayload(jobId, { _worker: worker })
}

async function isJobCancelled(jobId: string): Promise<boolean> {
  const current = await GenerationJob.findByPk(jobId)
  return current?.status === 'cancelled'
}

async function runProcessingPhase(
  jobId: string,
  userId: string,
  projectId: string,
  payload: Record<string, unknown>,
  worker: BlueprintGuidedReviseWorkerState,
  currentProgress: number
): Promise<BlueprintGuidedReviseStepOutcome> {
  if (isStepLeaseHeld(worker)) {
    return {
      done: false,
      phase: worker.phase,
      inFlight: true,
      progress: currentProgress,
      telemetry: worker.telemetry,
    }
  }

  const nowIso = new Date().toISOString()
  const startedAt = worker.startedAt || worker.telemetry?.startedAt || nowIso
  const orderedSections = orderBlueprintSections(worker.sections)
  let latestProgress = Math.max(0, currentProgress)
  let liveWorker: BlueprintGuidedReviseWorkerState = {
    ...worker,
    startedAt,
    inFlightAt: nowIso,
    heartbeatAt: nowIso,
  }
  await saveWorkerState(jobId, liveWorker)

  try {
    const revisePayload = payloadFromJobRecord(payload)
    const { estimatedTotalChars, targetBeats } = estimateGuidedReviseOutputChars(
      revisePayload.variant,
      orderedSections
    )

    if (worker.phase === 'rewrite-all') {
      const stageStartedAt = new Date().toISOString()
      let draftingStartedAt: string | null = null
      let lastFlushMs = 0
      let lastSectionSig = ''
      let lastBeatsCount = 0

      const pushTelemetry = async (
        nextTelemetry: GuidedReviseProgressTelemetry,
        force = false
      ) => {
        const now = Date.now()
        const sectionSig = `${nextTelemetry.stage}:${nextTelemetry.activeSection ?? ''}:${nextTelemetry.completedSections.join(',')}:${nextTelemetry.failoverActive ? '1' : '0'}`
        const beatsCount = nextTelemetry.beatsDrafted ?? 0
        if (
          !force &&
          now - lastFlushMs < STREAM_FLUSH_INTERVAL_MS &&
          sectionSig === lastSectionSig &&
          beatsCount === lastBeatsCount
        ) {
          return
        }
        lastFlushMs = now
        lastSectionSig = sectionSig
        lastBeatsCount = beatsCount
        const nextPct = computeGuidedReviseProgressPct(nextTelemetry, latestProgress, now)
        latestProgress = nextPct
        liveWorker = {
          ...liveWorker,
          heartbeatAt: new Date(now).toISOString(),
          telemetry: nextTelemetry,
        }
        await Promise.all([
          saveWorkerState(jobId, liveWorker),
          updateGenerationJob(jobId, { progress: nextPct }),
        ]).catch(() => {})
      }

      const initialTelemetry: GuidedReviseProgressTelemetry = {
        stage: 'reasoning',
        detail: '',
        plannedSections: orderedSections,
        completedSections: [],
        activeSection: null,
        beatsDrafted: 0,
        targetBeats,
        charsStreamed: 0,
        estimatedTotalChars,
        fallbackMode: false,
        passIndex: 1,
        totalPasses: 1,
        failoverActive: false,
        startedAt,
        stageStartedAt,
        updatedAt: stageStartedAt,
        thinkingActive: true,
      }
      initialTelemetry.detail = describeGuidedReviseActivity(initialTelemetry)
      await pushTelemetry(initialTelemetry, true)

      let latestTelemetry = initialTelemetry
      let heartbeatBusy = false
      const heartbeatTimer = setInterval(() => {
        if (heartbeatBusy) return
        heartbeatBusy = true
        const beatIso = new Date().toISOString()
        const refreshed: GuidedReviseProgressTelemetry = {
          ...latestTelemetry,
          updatedAt: beatIso,
        }
        refreshed.detail = describeGuidedReviseActivity(refreshed)
        latestTelemetry = refreshed
        void pushTelemetry(refreshed, true).finally(() => {
          heartbeatBusy = false
        })
      }, THINKING_HEARTBEAT_INTERVAL_MS)

      const handleStreamProgress = async (stream: TextStreamProgress) => {
        const updateIso = new Date().toISOString()
        if (stream.phase === 'failover') {
          const failoverTelemetry: GuidedReviseProgressTelemetry = {
            ...latestTelemetry,
            stage: 'reasoning',
            activeSection: null,
            completedSections: [],
            charsStreamed: 0,
            beatsDrafted: 0,
            failoverActive: true,
            stageStartedAt: updateIso,
            updatedAt: updateIso,
            thinkingActive: true,
          }
          failoverTelemetry.detail = describeGuidedReviseActivity(failoverTelemetry)
          latestTelemetry = failoverTelemetry
          await pushTelemetry(failoverTelemetry, true)
          return
        }

        if (stream.phase === 'streaming' && stream.charsReceived > 0) {
          const isFirstDraftChunk = !draftingStartedAt
          if (isFirstDraftChunk) draftingStartedAt = updateIso
          const inspected = inspectGuidedReviseJsonStream(stream.textSoFar, orderedSections)
          const sectionCompleted =
            inspected.completedSections.length > latestTelemetry.completedSections.length
          const draftingTelemetry: GuidedReviseProgressTelemetry = {
            ...latestTelemetry,
            stage: 'drafting',
            completedSections: inspected.completedSections,
            activeSection: inspected.activeSection,
            beatsDrafted: inspected.beatsDrafted,
            charsStreamed: stream.charsReceived,
            stageStartedAt: draftingStartedAt,
            updatedAt: updateIso,
            thinkingActive: false,
          }
          draftingTelemetry.detail = describeGuidedReviseActivity(draftingTelemetry)
          latestTelemetry = draftingTelemetry
          await pushTelemetry(draftingTelemetry, isFirstDraftChunk || sectionCompleted)
          return
        }

        const thinkingTelemetry: GuidedReviseProgressTelemetry = {
          ...latestTelemetry,
          stage: 'reasoning',
          updatedAt: updateIso,
          thinkingActive: true,
        }
        thinkingTelemetry.detail = describeGuidedReviseActivity(thinkingTelemetry)
        latestTelemetry = thinkingTelemetry
        await pushTelemetry(thinkingTelemetry, false)
      }

      try {
        const mergedPatch = await runConsolidatedRewrite(
          revisePayload,
          worker.plan,
          undefined,
          handleStreamProgress
        )
        const finalizeReadyIso = new Date().toISOString()
        const readyTelemetry: GuidedReviseProgressTelemetry = {
          ...latestTelemetry,
          stage: 'finalizing',
          completedSections: orderedSections,
          activeSection: null,
          updatedAt: finalizeReadyIso,
          stageStartedAt: finalizeReadyIso,
          thinkingActive: false,
        }
        readyTelemetry.detail = describeGuidedReviseActivity(readyTelemetry)
        const nextPct = computeGuidedReviseProgressPct(readyTelemetry, latestProgress)
        latestProgress = nextPct
        await saveWorkerState(jobId, {
          ...liveWorker,
          phase: 'finalize',
          mergedPatch,
          inFlightAt: null,
          heartbeatAt: null,
          telemetry: readyTelemetry,
        })
        await updateGenerationJob(jobId, { progress: nextPct })
        return {
          done: false,
          phase: 'finalize',
          progress: nextPct,
          telemetry: readyTelemetry,
        }
      } catch (err) {
        // A cut-off response is recoverable by revising one section per pass.
        // Each fallback pass gets its own invocation rather than running the
        // whole chain inside this one, which would blow the function limit.
        if (!(err instanceof GuidedReviseTruncatedError) || worker.sections.length <= 1) {
          throw err
        }
        console.warn(
          `[BlueprintGuidedRevise] Job ${jobId} consolidated pass cut off (${err.finishReason}); retrying as ${worker.sections.length} per-section passes`
        )
        const fallbackIso = new Date().toISOString()
        const fallbackTelemetry: GuidedReviseProgressTelemetry = {
          stage: 'fallback_section',
          detail: '',
          plannedSections: orderedSections,
          completedSections: [],
          activeSection: orderedSections[0] ?? worker.sections[0] ?? null,
          beatsDrafted: 0,
          targetBeats,
          charsStreamed: 0,
          estimatedTotalChars,
          fallbackMode: true,
          passIndex: 1,
          totalPasses: orderedSections.length,
          failoverActive: false,
          startedAt,
          stageStartedAt: fallbackIso,
          updatedAt: fallbackIso,
          thinkingActive: true,
        }
        fallbackTelemetry.detail = describeGuidedReviseActivity(fallbackTelemetry)
        const nextPct = computeGuidedReviseProgressPct(fallbackTelemetry, latestProgress)
        await saveWorkerState(jobId, {
          ...liveWorker,
          phase: 'rewrite',
          sections: orderedSections,
          sectionIndex: 0,
          mergedPatch: {},
          inFlightAt: null,
          heartbeatAt: null,
          telemetry: fallbackTelemetry,
        })
        await updateGenerationJob(jobId, { progress: nextPct })
        return {
          done: false,
          phase: 'rewrite',
          progress: nextPct,
          telemetry: fallbackTelemetry,
        }
      } finally {
        clearInterval(heartbeatTimer)
      }
    }

    if (worker.phase === 'rewrite') {
      const sections = worker.sections
      const index = worker.sectionIndex ?? 0
      const section = sections[index]
      if (!section) {
        throw new Error(`Invalid section index ${index}`)
      }

      const isLast = index === sections.length - 1
      const stageStartedAt = new Date().toISOString()
      const completedBefore = sections.slice(0, index)
      let lastFlushMs = 0

      let sectionTelemetry: GuidedReviseProgressTelemetry = {
        stage: 'fallback_section',
        detail: '',
        plannedSections: orderBlueprintSections(sections),
        completedSections: completedBefore,
        activeSection: section,
        beatsDrafted: 0,
        targetBeats,
        charsStreamed: 0,
        estimatedTotalChars,
        fallbackMode: true,
        passIndex: index + 1,
        totalPasses: sections.length,
        failoverActive: false,
        startedAt,
        stageStartedAt,
        updatedAt: stageStartedAt,
        thinkingActive: true,
      }
      sectionTelemetry.detail = describeGuidedReviseActivity(sectionTelemetry)

      const flushSectionTelemetry = async (
        next: GuidedReviseProgressTelemetry,
        force = false
      ) => {
        const now = Date.now()
        if (!force && now - lastFlushMs < STREAM_FLUSH_INTERVAL_MS) return
        lastFlushMs = now
        const nextPct = computeGuidedReviseProgressPct(next, latestProgress, now)
        latestProgress = nextPct
        liveWorker = {
          ...liveWorker,
          heartbeatAt: new Date(now).toISOString(),
          telemetry: next,
        }
        await Promise.all([
          saveWorkerState(jobId, liveWorker),
          updateGenerationJob(jobId, { progress: nextPct }),
        ]).catch(() => {})
      }

      await flushSectionTelemetry(sectionTelemetry, true)

      let heartbeatBusy = false
      const heartbeatTimer = setInterval(() => {
        if (heartbeatBusy) return
        heartbeatBusy = true
        sectionTelemetry = { ...sectionTelemetry, updatedAt: new Date().toISOString() }
        void flushSectionTelemetry(sectionTelemetry, true).finally(() => {
          heartbeatBusy = false
        })
      }, THINKING_HEARTBEAT_INTERVAL_MS)

      try {
        const sectionPatch = await runSectionRewriteStep(
          revisePayload,
          worker.plan,
          section,
          worker.mergedPatch ?? {},
          isLast,
          undefined,
          async (stream) => {
            const updateIso = new Date().toISOString()
            const inspected =
              stream.phase === 'streaming' && section === 'beats'
                ? inspectGuidedReviseJsonStream(stream.textSoFar, [section])
                : null
            sectionTelemetry = {
              ...sectionTelemetry,
              charsStreamed: stream.charsReceived,
              beatsDrafted: inspected?.beatsDrafted ?? sectionTelemetry.beatsDrafted,
              failoverActive: stream.phase === 'failover' ? true : sectionTelemetry.failoverActive,
              thinkingActive: stream.phase !== 'streaming',
              updatedAt: updateIso,
            }
            sectionTelemetry.detail = describeGuidedReviseActivity(sectionTelemetry)
            await flushSectionTelemetry(sectionTelemetry, stream.phase === 'failover')
          }
        )

        const { narrative_reasoning: nr, ...fieldPatch } = sectionPatch
        const mergedPatch: Record<string, unknown> = {
          ...(worker.mergedPatch ?? {}),
          ...fieldPatch,
        }
        if (nr && typeof nr === 'object') {
          mergedPatch.narrative_reasoning = nr
        }

        const hasMoreSections = index + 1 < sections.length
        const nextDoneIso = new Date().toISOString()
        const completedAfter = sections.slice(0, index + 1)
        const nextTelemetry: GuidedReviseProgressTelemetry = {
          ...sectionTelemetry,
          stage: hasMoreSections ? 'fallback_section' : 'finalizing',
          completedSections: completedAfter,
          activeSection: hasMoreSections ? sections[index + 1] : null,
          passIndex: hasMoreSections ? index + 2 : sections.length,
          charsStreamed: 0,
          stageStartedAt: nextDoneIso,
          updatedAt: nextDoneIso,
          thinkingActive: hasMoreSections,
        }
        nextTelemetry.detail = describeGuidedReviseActivity(nextTelemetry)
        const nextPct = computeGuidedReviseProgressPct(nextTelemetry, latestProgress)

        await saveWorkerState(jobId, {
          ...liveWorker,
          phase: hasMoreSections ? 'rewrite' : 'finalize',
          sectionIndex: hasMoreSections ? index + 1 : index,
          mergedPatch,
          inFlightAt: null,
          heartbeatAt: null,
          telemetry: nextTelemetry,
        })
        await updateGenerationJob(jobId, { progress: nextPct })
        return {
          done: false,
          phase: hasMoreSections ? 'rewrite' : 'finalize',
          progress: nextPct,
          telemetry: nextTelemetry,
        }
      } finally {
        clearInterval(heartbeatTimer)
      }
    }

    if (worker.phase === 'finalize') {
      const finalizeIso = new Date().toISOString()
      const finalizingTelemetry: GuidedReviseProgressTelemetry = {
        ...(worker.telemetry ?? {
          stage: 'finalizing',
          detail: '',
          plannedSections: orderedSections,
          completedSections: orderedSections,
          startedAt,
          stageStartedAt: finalizeIso,
          updatedAt: finalizeIso,
        }),
        stage: 'finalizing',
        completedSections: orderedSections,
        activeSection: null,
        stageStartedAt: finalizeIso,
        updatedAt: finalizeIso,
        thinkingActive: false,
      }
      finalizingTelemetry.detail = describeGuidedReviseActivity(finalizingTelemetry)
      const finalizingPct = computeGuidedReviseProgressPct(finalizingTelemetry, latestProgress)
      await updateGenerationJob(jobId, { progress: finalizingPct })

      const finalized = finalizeGuidedRevise(
        revisePayload,
        worker.plan,
        worker.mergedPatch ?? {}
      )
      if (await isJobCancelled(jobId)) {
        return { done: true, phase: 'cancelled' }
      }

      const doneIso = new Date().toISOString()
      const completedTelemetry: GuidedReviseProgressTelemetry = {
        ...finalizingTelemetry,
        stage: 'completed',
        updatedAt: doneIso,
        changedFieldCount: finalized.diff.length,
      }
      completedTelemetry.detail = describeGuidedReviseActivity(completedTelemetry)
      await saveWorkerState(jobId, {
        ...liveWorker,
        inFlightAt: null,
        heartbeatAt: null,
        telemetry: completedTelemetry,
      })

      const result = {
        patch: finalized.patch,
        diff: finalized.diff,
        changePlan: finalized.changePlan,
        narrativeReasoning: finalized.narrativeReasoning,
        incompleteBalance: finalized.incompleteBalance,
      }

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
        message: completedTelemetry.detail,
        metadata: { kind: 'blueprint_guided_revise', dispatch: 'step_worker' },
      })
      return { done: true, phase: 'completed', progress: 100, telemetry: completedTelemetry }
    }

    return { done: true, error: `Unknown worker phase: ${String(worker.phase)}` }
  } catch (err) {
    await saveWorkerState(jobId, { ...liveWorker, inFlightAt: null, heartbeatAt: null }).catch(
      () => {}
    )
    throw err
  }
}

/**
 * Run exactly one planner / rewrite / finalize phase for a blueprint_guided_revise job.
 * Safe to call repeatedly and concurrently: a DB lease guards each phase.
 */
export async function runBlueprintGuidedReviseStep(
  jobId: string
): Promise<BlueprintGuidedReviseStepOutcome> {
  const job = await GenerationJob.findByPk(jobId)
  if (!job || job.job_type !== 'blueprint_guided_revise') {
    return { done: true, error: 'Job not found' }
  }

  if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
    return { done: true, phase: job.status, progress: job.progress }
  }

  const userId = job.user_id
  const projectId = job.project_id
  const payload = (job.payload ?? {}) as Record<string, unknown>
  const worker = readWorkerState(payload)

  try {
    if (job.status === 'processing') {
      if (!worker) {
        return {
          done: true,
          error: 'Revision worker state missing — cancel and start a new revision',
        }
      }
      return await runProcessingPhase(
        jobId,
        userId,
        projectId,
        payload,
        worker,
        job.progress ?? 0
      )
    }

    if (job.status !== 'queued') {
      return { done: true, error: `Unexpected job status: ${job.status}` }
    }

    // Planner runs only while queued. The conditional update is the claim, so
    // concurrent callers cannot plan the same job twice.
    const [claimed] = await GenerationJob.update(
      { status: 'processing', progress: 8 },
      { where: { id: jobId, status: 'queued' } }
    )

    if (claimed === 0) {
      const retry = await GenerationJob.findByPk(jobId)
      const retryWorker = retry
        ? readWorkerState((retry.payload ?? {}) as Record<string, unknown>)
        : null
      if (retry?.status === 'processing' && retryWorker) {
        return await runProcessingPhase(
          jobId,
          userId,
          projectId,
          (retry.payload ?? {}) as Record<string, unknown>,
          retryWorker,
          retry.progress ?? 0
        )
      }
      return { done: false, phase: 'claim_pending', inFlight: true }
    }

    const startedAt = new Date().toISOString()
    const revisePayload = payloadFromJobRecord(payload)
    const plan = await runPlannerStep(revisePayload)
    const sections = orderBlueprintSections(
      [...new Set(plan.sectionsToUpdate)] as BlueprintFixSection[]
    )
    const { estimatedTotalChars, targetBeats } = estimateGuidedReviseOutputChars(
      revisePayload.variant,
      sections
    )
    const plannedIso = new Date().toISOString()
    const telemetry: GuidedReviseProgressTelemetry = {
      stage: 'planning',
      detail: '',
      plannedSections: sections,
      completedSections: [],
      activeSection: null,
      beatsDrafted: 0,
      targetBeats,
      charsStreamed: 0,
      estimatedTotalChars,
      fallbackMode: false,
      passIndex: 1,
      totalPasses: 1,
      failoverActive: false,
      startedAt,
      stageStartedAt: plannedIso,
      updatedAt: plannedIso,
      thinkingActive: false,
    }
    telemetry.detail = describeGuidedReviseActivity(telemetry)

    // Every plan starts as one consolidated pass; `rewrite-all` degrades to the
    // per-section `rewrite` phase only if that response is cut off.
    const nextWorker: BlueprintGuidedReviseWorkerState = {
      phase: 'rewrite-all',
      plan,
      sections,
      sectionIndex: 0,
      mergedPatch: {},
      inFlightAt: null,
      heartbeatAt: null,
      startedAt,
      telemetry,
    }

    await saveWorkerState(jobId, nextWorker)
    await updateGenerationJob(jobId, { progress: 10 })
    return { done: false, phase: nextWorker.phase, progress: 10, telemetry }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Blueprint revision failed'
    await updateGenerationJob(jobId, { status: 'failed', error: message })
    await notifyUser({
      userId,
      projectId,
      jobId,
      type: 'job_failed',
      title: 'Blueprint revision failed',
      message,
      metadata: { kind: 'blueprint_guided_revise', dispatch: 'step_worker' },
    })
    return { done: true, error: message }
  }
}

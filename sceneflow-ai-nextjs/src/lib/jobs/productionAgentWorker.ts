/**
 * Durable Server-Side Production Agent Step Worker
 *
 * Modeled on `src/lib/jobs/referenceExpressWorker.ts`, backed by Postgres
 * `GenerationJob` (`job_type: 'production_agent'`).
 *
 * Each call to `runProductionAgentWindowStep(jobId)` executes ONE bounded unit
 * of work:
 *  - Stage 1 (Pre-Vis): Scene direction/shot-direction -> Stills -> Audio
 *  - Stage 2 (Clips): Auto-derive missing segments -> Archival beat preservation ->
 *      Pre-Video Keyframe QA Gate -> Shot-Dependency DAG parallel clip wave (1..8) ->
 *      Phase 2 Per-Shot Auto-Router -> Shot Direction policy rewrite -> Kling Creative
 *      margin-capped fallback
 *  - Stage 3 (Scenes): Parallel Cloud Run per-scene MP4 render dispatch
 *  - Stage 4 (Master): Master animatic/stream assembly + Screening Room (/s/) link
 *  - Stage 4b (Localize): Multi-language translated scene audio tracks
 *  - Stage 5 (Promo): Autonomous promotional trailer cut plan
 *
 * Persists cursor, processed segment IDs, checkpoints, and telemetry atomically to
 * `GenerationJob.payload._worker` so Inngest can suspend via `step.sleep` (on 429s)
 * or `step.waitForEvent` (on Director / Budget checkpoints) with zero Vercel compute cost.
 */

import '@/models'
import GenerationJob from '@/models/GenerationJob'
import Project from '@/models/Project'
import {
  notifyUser,
  patchGenerationJobPayload,
  updateGenerationJob,
} from '@/lib/jobs/jobService'
import {
  isPolicyViolationError,
  isRateLimitProductionError,
  normalizeProductionStages,
  type ProductionAgentTelemetry,
  type ProductionBuilderOptions,
  type ProductionCheckpointGate,
  type ProductionStageId,
  type RateLimitedProductionItem,
} from '@/lib/production/runProductionAgent'
import { planShotWaves } from '@/lib/production/shotWaveScheduler'
import { isLiveStudioSegment } from '@/lib/production/productionStrategy'
import { evaluateShotPreVideoQa } from '@/lib/production/productionQaGate'
import { resolveShotClipRoute } from '@/lib/video/resolveShotClipRoute'
import { resolveVideoGeneration } from '@/lib/video/videoGenerationPolicy'
import { getProjectCreditsUsed } from '@/lib/credits/projectBudgetShared'
import { resolveStoryboardScenes } from '@/lib/storyboard/resolveStoryboardScenes'
import { getSceneBeats } from '@/lib/script/beatMigration'
import { beatFrameSlotKey } from '@/lib/storyboard/types'
import { getAppBaseUrl } from '@/lib/email/resendClient'

export const PRODUCTION_AGENT_JOB_TYPE = 'production_agent'
const LEASE_TTL_MS = 5 * 60 * 1000 // 5 minutes
const DEFAULT_MAX_RECOVERY_PASSES = 3

export interface ProductionAgentStepOutcome {
  done: boolean
  retryInMs?: number
  reason?: string
  error?: string
  inFlight?: boolean
  /** True when the worker is durably paused awaiting a Director / Budget checkpoint approval. */
  awaitingCheckpoint?: boolean
  checkpointGate?: ProductionCheckpointGate | null
}

export interface ProductionAgentWorkerState {
  orderedStages: ProductionStageId[]
  stageIndex: number
  stage: ProductionStageId | 'done'
  sceneCursor: number
  /** Sub-phase within Pre-Vis per scene: 'direction' -> 'stills' -> 'audio'. */
  previsSubPhase: 'direction' | 'stills' | 'audio'
  /** Legacy numeric counter kept for status readouts; clip scheduling uses `processedClipIds`. */
  clipCursor: number
  /** Per-scene processed segment IDs so shrinking `missingOnly` lists never skip odd clips. */
  processedClipIds?: Record<string, string[]>
  /** Index into `options.targetLanguages` during Stage 4b (`localize`). */
  localizeLangCursor?: number
  inRecovery: boolean
  recoveryPass: number
  recoveryCursor: number
  rateLimitedQueue: RateLimitedProductionItem[]
  nextPassRateLimitedQueue: RateLimitedProductionItem[]
  telemetry: ProductionAgentTelemetry
  isSequentialMode: boolean
  rollingRateLimitCount: number
  credentialSource: 'platform' | 'byok'
  /** Set when job is paused at a durable checkpoint awaiting `production/checkpoint.resolved`. */
  awaitingCheckpoint?: ProductionCheckpointGate | null
  softBudgetCheckpointApproved?: boolean
  totalClipsAttempted?: number
  inFlightAt: string | null
  nextAttemptAt: string | null
  lastSubtitle?: string
}

function resolveWorkerBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (process.env.VERCEL_URL?.trim() ? `https://${process.env.VERCEL_URL.trim()}` : '')
  if (configured) return configured.replace(/\/$/, '')
  return getAppBaseUrl().replace(/\/$/, '')
}

function internalHeaders(userId: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'x-internal-job': process.env.INTERNAL_JOB_SECRET || 'sceneflow-internal',
    'x-user-id': userId,
  }
}

function isLeaseHeld(worker: ProductionAgentWorkerState, now = Date.now()): boolean {
  if (!worker.inFlightAt) return false
  const startedAt = Date.parse(worker.inFlightAt)
  if (!Number.isFinite(startedAt)) return false
  return now - startedAt < LEASE_TTL_MS
}

function millisUntilNextAttempt(worker: ProductionAgentWorkerState, now = Date.now()): number {
  if (!worker.nextAttemptAt) return 0
  const target = Date.parse(worker.nextAttemptAt)
  if (!Number.isFinite(target)) return 0
  return Math.max(0, target - now)
}

function readWorkerState(payload: Record<string, unknown>): ProductionAgentWorkerState | null {
  const raw = payload._worker
  if (!raw || typeof raw !== 'object') return null
  return raw as ProductionAgentWorkerState
}

function readOptions(payload: Record<string, unknown>): ProductionBuilderOptions {
  const raw = (payload.options ?? {}) as Partial<ProductionBuilderOptions>
  const selectedSceneIndices = Array.isArray(raw.selectedSceneIndices)
    ? [...raw.selectedSceneIndices]
        .filter((n): n is number => Number.isInteger(n) && n >= 0)
        .sort((a, b) => a - b)
    : []
  const stages = Array.isArray(raw.stages)
    ? normalizeProductionStages(raw.stages as ProductionStageId[])
    : (['previs'] as ProductionStageId[])

  return {
    scopeMode: raw.scopeMode ?? 'all',
    chapterId: raw.chapterId,
    selectedSceneIndices,
    stages,
    quality: raw.quality ?? 'draft',
    language: raw.language ?? 'en',
    missingOnly: raw.missingOnly !== false,
    optimizeShotDirection: raw.optimizeShotDirection !== false,
    autoRerunFailedShots: raw.autoRerunFailedShots !== false,
    creativeClipPolicyFallback: raw.creativeClipPolicyFallback !== false,
    checkpointMode: raw.checkpointMode ?? 'autonomous',
    notificationFrequency: raw.notificationFrequency ?? 'phase_milestones',
    mintScreeningLink: raw.mintScreeningLink !== false,
    previsIncludeAudio: raw.previsIncludeAudio !== false,
    previsIncludeStills: raw.previsIncludeStills !== false,
    executionProfile: raw.executionProfile ?? 'adaptive',
    concurrency:
      typeof raw.concurrency === 'number' && Number.isFinite(raw.concurrency)
        ? Math.max(1, Math.min(8, Math.floor(raw.concurrency)))
        : undefined,
    maxRateLimitRecoveryPasses:
      typeof raw.maxRateLimitRecoveryPasses === 'number' &&
      Number.isFinite(raw.maxRateLimitRecoveryPasses)
        ? Math.max(0, Math.floor(raw.maxRateLimitRecoveryPasses))
        : DEFAULT_MAX_RECOVERY_PASSES,
    coordinatePrevisLanes: raw.coordinatePrevisLanes !== false,
    budgetSoftPausePct:
      typeof raw.budgetSoftPausePct === 'number' && Number.isFinite(raw.budgetSoftPausePct)
        ? Math.max(10, Math.min(100, Math.round(raw.budgetSoftPausePct)))
        : undefined,
    budgetHardStopPct:
      typeof raw.budgetHardStopPct === 'number' && Number.isFinite(raw.budgetHardStopPct)
        ? Math.max(10, Math.min(150, Math.round(raw.budgetHardStopPct)))
        : 100,
    maxCreativeFallbackSharePct:
      typeof raw.maxCreativeFallbackSharePct === 'number' &&
      Number.isFinite(raw.maxCreativeFallbackSharePct)
        ? Math.max(0, Math.min(100, Math.round(raw.maxCreativeFallbackSharePct)))
        : undefined,
    preVideoQaGate: raw.preVideoQaGate === true,
    respectArchivalDeliveryFormat: raw.respectArchivalDeliveryFormat !== false,
    targetLanguages: Array.isArray(raw.targetLanguages)
      ? raw.targetLanguages.map((l) => String(l || '').trim().toLowerCase()).filter(Boolean)
      : undefined,
    workflowTemplateId: raw.workflowTemplateId,
  }
}

async function saveWorkerState(
  jobId: string,
  worker: ProductionAgentWorkerState
): Promise<void> {
  await patchGenerationJobPayload(jobId, { _worker: worker })
}

function computeJobProgress(
  worker: ProductionAgentWorkerState,
  options: ProductionBuilderOptions
): number {
  const totalStages = Math.max(1, worker.orderedStages.length)
  const sceneCount = Math.max(1, options.selectedSceneIndices.length)
  const stageBase = (worker.stageIndex / totalStages) * 95
  const stageSpan = 95 / totalStages
  let withinStage = 0
  if (worker.inRecovery) {
    const totalQueue = Math.max(1, worker.rateLimitedQueue.length)
    withinStage = 0.75 + 0.25 * (worker.recoveryCursor / totalQueue)
  } else if (
    worker.stage === 'previs' ||
    worker.stage === 'clips' ||
    worker.stage === 'scenes'
  ) {
    withinStage = (worker.sceneCursor / sceneCount) * 0.75
  } else if (worker.stage === 'localize') {
    const langCount = Math.max(1, (options.targetLanguages || []).length)
    withinStage = ((worker.localizeLangCursor ?? 0) / langCount) * 0.8
  }
  return Math.min(99, Math.max(2, Math.round(stageBase + stageSpan * withinStage)))
}

function noteWorkerRateLimit(worker: ProductionAgentWorkerState, count = 1): void {
  if (count <= 0) return
  worker.rollingRateLimitCount += count
  worker.telemetry.rateLimitedEvents = (worker.telemetry.rateLimitedEvents ?? 0) + count
  if (!worker.isSequentialMode && worker.rollingRateLimitCount >= 2) {
    worker.isSequentialMode = true
    worker.telemetry.downgradedToSequential = true
  }
}

function parseRetryAfterSecFromMessage(msg: string | undefined): number | undefined {
  if (!msg) return undefined
  const m = msg.match(/(\d+)\s*(?:seconds?|secs?)/i)
  if (!m) return undefined
  const sec = parseInt(m[1], 10)
  return Number.isFinite(sec) && sec > 0 ? sec : undefined
}

async function checkProjectBudgetCircuitBreaker(args: {
  project: Project | null
  worker: ProductionAgentWorkerState
  options: ProductionBuilderOptions
  jobId: string
  userId: string
  projectId: string
}): Promise<
  | { status: 'ok' }
  | { status: 'hard_stop'; outcome: ProductionAgentStepOutcome }
  | { status: 'soft_pause'; outcome: ProductionAgentStepOutcome }
> {
  const { project, worker, options, jobId, userId, projectId } = args
  if (!project) return { status: 'ok' }

  const md = (project.metadata || {}) as Record<string, unknown>
  const clientOrder = (md.clientOrder || {}) as {
    creditBudgetCap?: number | null
    enforceHardCap?: boolean
  }
  const cap = Number(clientOrder.creditBudgetCap ?? 0)
  if (!Number.isFinite(cap) || cap <= 0) return { status: 'ok' }

  const used = getProjectCreditsUsed(md)
  worker.telemetry.budgetCreditsUsed = used
  worker.telemetry.budgetCapCredits = cap
  const pct = Math.round((used / cap) * 100)
  const hardStopPct = options.budgetHardStopPct ?? 100
  const softPausePct = options.budgetSoftPausePct

  if (clientOrder.enforceHardCap !== false && pct >= hardStopPct) {
    worker.telemetry.budgetPausedAtPct = pct
    const msg = `Hard project credit cap reached (${used.toLocaleString()}/${cap.toLocaleString()} credits, ${pct}%). Run stopped automatically to protect project margin.`
    worker.telemetry.errors.push(msg)
    worker.inFlightAt = null
    worker.lastSubtitle = msg
    await saveWorkerState(jobId, worker)
    await updateGenerationJob(jobId, {
      status: 'completed',
      progress: computeJobProgress(worker, options),
      result: {
        telemetry: worker.telemetry,
        stoppedReason: 'budget_hard_cap',
        credentialSource: worker.credentialSource,
      },
    })
    await notifyUser({
      userId,
      projectId,
      jobId,
      type: 'job_completed',
      title: `Production Agent Stopped at Budget Cap (${pct}%)`,
      message: msg,
      sendEmail: true,
      metadata: { kind: PRODUCTION_AGENT_JOB_TYPE, stoppedReason: 'budget_hard_cap' },
    })
    return { status: 'hard_stop', outcome: { done: true, reason: 'budget_hard_cap' } }
  }

  if (
    typeof softPausePct === 'number' &&
    softPausePct > 0 &&
    pct >= softPausePct &&
    !worker.softBudgetCheckpointApproved
  ) {
    worker.telemetry.budgetPausedAtPct = pct
    const gate: ProductionCheckpointGate = {
      type: 'budget',
      title: `Budget Soft Pause (${pct}% of Cap Used)`,
      description: `This project has used ${used.toLocaleString()} of ${cap.toLocaleString()} budgeted credits (${pct}%). Approve to continue or increase the credit ceiling.`,
      budgetCreditsUsed: used,
      budgetCapCredits: cap,
      budgetUtilizationPct: pct,
    }
    worker.awaitingCheckpoint = gate
    worker.inFlightAt = null
    worker.lastSubtitle = gate.title
    await saveWorkerState(jobId, worker)
    await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
    await notifyUser({
      userId,
      projectId,
      jobId,
      type: 'job_completed',
      title: `Production Agent Paused — Budget Checkpoint (${pct}%)`,
      message: gate.description,
      sendEmail: true,
      metadata: { kind: PRODUCTION_AGENT_JOB_TYPE, checkpointType: 'budget' },
    })
    return {
      status: 'soft_pause',
      outcome: {
        done: false,
        awaitingCheckpoint: true,
        checkpointGate: gate,
        reason: 'awaiting_checkpoint',
      },
    }
  }

  return { status: 'ok' }
}

async function callEnsureSceneDirectionStep(args: {
  baseUrl: string
  userId: string
  projectId: string
  sceneIndex: number
  missingOnly: boolean
}): Promise<void> {
  // Best-effort: ensure scene direction & per-beat shot direction exist before stills
  await fetch(`${args.baseUrl}/api/vision/attach-scene-directions`, {
    method: 'POST',
    headers: internalHeaders(args.userId),
    body: JSON.stringify({
      projectId: args.projectId,
      sceneIndices: [args.sceneIndex],
      missingOnly: args.missingOnly,
    }),
  }).catch(() => undefined)

  await fetch(`${args.baseUrl}/api/vision/direct-scene-shots`, {
    method: 'POST',
    headers: internalHeaders(args.userId),
    body: JSON.stringify({
      projectId: args.projectId,
      sceneIndex: args.sceneIndex,
      force: !args.missingOnly,
    }),
  }).catch(() => undefined)
}

async function callOptimizeShotDirectionStep(args: {
  baseUrl: string
  userId: string
  projectId: string
  sceneIndex: number
  beatId: string
  policyCompliance: boolean
}): Promise<boolean> {
  try {
    const res = await fetch(`${args.baseUrl}/api/vision/direct-scene-shots`, {
      method: 'POST',
      headers: internalHeaders(args.userId),
      body: JSON.stringify({
        projectId: args.projectId,
        sceneIndex: args.sceneIndex,
        beatIds: [args.beatId],
        policyCompliance: args.policyCompliance,
        force: true,
      }),
    })
    return res.ok
  } catch {
    return false
  }
}

async function callExpressStillsStep(args: {
  baseUrl: string
  userId: string
  projectId: string
  sceneIndex: number
  options: ProductionBuilderOptions
  concurrencyOverride?: number
  failFastOnRateLimit?: boolean
  selectedFrameKeys?: string[]
  includeEndFrames: boolean
}): Promise<{
  count: number
  rateLimitedItems: RateLimitedProductionItem[]
  failedItems: Array<{ key: string; message: string }>
}> {
  const res = await fetch(`${args.baseUrl}/api/vision/express`, {
    method: 'POST',
    headers: internalHeaders(args.userId),
    body: JSON.stringify({
      projectId: args.projectId,
      mode: 'scene',
      sceneIndices: [args.sceneIndex],
      language: args.options.language,
      includeMusic: false,
      includeSFX: false,
      includeEndFrames: args.includeEndFrames,
      missingFramesOnly: args.options.missingOnly && !args.selectedFrameKeys?.length,
      regenerate: Boolean(args.selectedFrameKeys?.length),
      framesOnly: true,
      ...(args.selectedFrameKeys?.length ? { selectedFrameKeys: args.selectedFrameKeys } : {}),
      storyboardQuality: args.options.quality === 'final' ? 'final' : 'draft',
      ...(args.concurrencyOverride !== undefined
        ? { concurrencyOverride: args.concurrencyOverride }
        : {}),
      ...(typeof args.failFastOnRateLimit === 'boolean'
        ? { failFastOnRateLimit: args.failFastOnRateLimit }
        : {}),
    }),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    if (res.status === 429 || isRateLimitProductionError(errText)) {
      return {
        count: 0,
        rateLimitedItems: [
          {
            kind: 'still',
            sceneIndex: args.sceneIndex,
            key: args.selectedFrameKeys?.[0] ?? 'scene-all',
            retryAfterSec: parseRetryAfterSecFromMessage(errText),
            message: errText.slice(0, 200) || `Express HTTP ${res.status}`,
          },
        ],
        failedItems: [],
      }
    }
    return {
      count: 0,
      rateLimitedItems: [],
      failedItems: [
        {
          key: args.selectedFrameKeys?.[0] ?? 'scene-all',
          message: errText.slice(0, 200) || `Express HTTP ${res.status}`,
        },
      ],
    }
  }

  const sseText = await res.text()
  let succeededCount = 0
  const rateLimitedItems: RateLimitedProductionItem[] = []
  const failedItems: Array<{ key: string; message: string }> = []

  for (const rawLine of sseText.split('\n')) {
    if (!rawLine.startsWith('data: ')) continue
    try {
      const ev = JSON.parse(rawLine.slice(6)) as Record<string, any>
      if (ev.type === 'phase-done' && ev.phase === 'image') {
        if (ev.ok && ev.imageUrl) {
          succeededCount += 1
        } else if (!ev.ok && !ev.rateLimited && !ev.skipped) {
          failedItems.push({
            key:
              typeof ev.beatIndex === 'number'
                ? `beat-${ev.beatIndex}:${ev.frameRole ?? 'start'}`
                : 'scene-all',
            message: String(ev.error || 'Still generation failed'),
          })
        }
      } else if (ev.type === 'complete' && Array.isArray(ev.rateLimitedFailures)) {
        for (const f of ev.rateLimitedFailures) {
          rateLimitedItems.push({
            kind: 'still',
            sceneIndex: typeof f.sceneIndex === 'number' ? f.sceneIndex : args.sceneIndex,
            key:
              typeof f.frameKey === 'string' && f.frameKey
                ? f.frameKey
                : typeof f.beatIndex === 'number'
                  ? `beat-${f.beatIndex}:${f.frameRole ?? 'start'}`
                  : 'scene-all',
            retryAfterSec: typeof f.retryAfterSec === 'number' ? f.retryAfterSec : undefined,
            message: String(f.message || f.error || 'Rate limited (429)'),
          })
        }
      }
    } catch {
      // Ignore malformed SSE lines
    }
  }

  return { count: succeededCount, rateLimitedItems, failedItems }
}

async function callSceneAudioStep(args: {
  baseUrl: string
  userId: string
  projectId: string
  sceneIndex: number
  options: ProductionBuilderOptions
  languageOverride?: string
  onlyKey?: string
}): Promise<{
  count: number
  rateLimitedItems: RateLimitedProductionItem[]
  failedItems: Array<{ key: string; message: string }>
}> {
  const res = await fetch(`${args.baseUrl}/api/vision/generate-scene-audio`, {
    method: 'POST',
    headers: internalHeaders(args.userId),
    body: JSON.stringify({
      projectId: args.projectId,
      sceneIndex: args.sceneIndex,
      language: args.languageOverride || args.options.language,
      missingOnly: args.options.missingOnly && !args.onlyKey,
      ...(args.onlyKey && args.onlyKey !== 'scene-all' ? { onlyKeys: [args.onlyKey] } : {}),
    }),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    if (res.status === 429 || isRateLimitProductionError(errText)) {
      return {
        count: 0,
        rateLimitedItems: [
          {
            kind: 'audio',
            sceneIndex: args.sceneIndex,
            key: args.onlyKey ?? 'scene-all',
            retryAfterSec: parseRetryAfterSecFromMessage(errText),
            message: errText.slice(0, 200) || `Audio HTTP ${res.status}`,
          },
        ],
        failedItems: [],
      }
    }
    return {
      count: 0,
      rateLimitedItems: [],
      failedItems: [
        {
          key: args.onlyKey ?? 'scene-all',
          message: errText.slice(0, 200) || `Audio HTTP ${res.status}`,
        },
      ],
    }
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, any>
  const count =
    typeof data.generatedCount === 'number'
      ? data.generatedCount
      : typeof data.count === 'number'
        ? data.count
        : 1
  return { count, rateLimitedItems: [], failedItems: [] }
}

async function callSegmentClipStep(args: {
  baseUrl: string
  userId: string
  projectId: string
  sceneId: string
  sceneIndex: number
  segment: Record<string, any>
  beat?: Record<string, any>
  mode: 'standard' | 'creative'
  options: ProductionBuilderOptions
}): Promise<{
  ok: boolean
  rateLimited?: boolean
  policyBlocked?: boolean
  budgetBlocked?: boolean
  error?: string
  retryAfterSec?: number
}> {
  const segmentId = String(args.segment.segmentId || args.segment.id || '')
  if (!segmentId) {
    return { ok: false, error: 'Missing segmentId' }
  }

  const startFrameUrl =
    args.segment.startFrameUrl ||
    args.segment.references?.startFrameUrl ||
    args.beat?.storyboardImageUrl
  const endFrameUrl =
    args.segment.endFrameUrl ||
    args.segment.references?.endFrameUrl ||
    args.beat?.storyboardEndImageUrl

  // Use Phase 2 Per-Shot Clip Auto-Router for Standard mode (Veo 3.1 Bookend F2V for kinetic action,
  // Omni F2V for dialogue close-ups/establishing stills, Omni REF for fresh staging).
  const route = resolveShotClipRoute({
    requestedSourceMethod: args.mode === 'creative' ? 'frame' : 'auto',
    mode: args.mode,
    quality: args.options.quality,
    shotType: args.segment.shotType || args.beat?.beatDirection?.shotType,
    actionText: args.segment.generatedPrompt || args.segment.label || args.beat?.actionDescription,
    dialogueText: args.beat?.dialogueText,
    cameraMovement: args.beat?.beatDirection?.cameraMovement,
    isContinuation: Boolean(args.segment.isContinuation),
    isEstablishingShot: Boolean(args.segment.isEstablishingShot),
    hasStartFrame: Boolean(startFrameUrl),
    hasEndFrame: Boolean(endFrameUrl),
    refCount: Array.isArray(args.segment.references?.referenceImages)
      ? args.segment.references.referenceImages.length
      : 1,
    requestedDuration: args.segment.duration || args.beat?.durationSeconds || 6,
  })
  const policy = resolveVideoGeneration({
    quality: args.options.quality,
    mode: args.mode,
    sourceMethod: route.resolvedSourceMethod,
  })

  const res = await fetch(
    `${args.baseUrl}/api/segments/${encodeURIComponent(segmentId)}/generate-asset`,
    {
      method: 'POST',
      headers: internalHeaders(args.userId),
      body: JSON.stringify({
        projectId: args.projectId,
        sceneId: args.sceneId,
        sceneIndex: args.sceneIndex,
        segmentId,
        beatId: args.segment.beatId,
        generationMode: args.mode,
        generationMethod: route.method,
        preferOmni: args.mode === 'standard' ? route.preferOmni : false,
        videoProvider: policy.videoProvider,
        klingModel: policy.klingModel,
        klingQuality: policy.klingQuality,
        qualityTier: route.qualityTierOverride ?? policy.qualityTier,
        resolution: policy.resolution,
        quality: args.options.quality,
        startFrameUrl,
        endFrameUrl,
        duration: route.duration || args.segment.duration || 6,
        ...(route.method === 'I2V' && route.archetype === 'dialogue_closeup_f2v'
          ? { i2vPromptMode: 'presenter_lock' as const }
          : {}),
        allowPolicyFallback: args.mode === 'creative',
      }),
    }
  )

  if (res.ok) {
    return { ok: true }
  }

  const errText = await res.text().catch(() => '')
  if (res.status === 402 || errText.includes('PROJECT_CREDIT_CAP_REACHED')) {
    return {
      ok: false,
      budgetBlocked: true,
      error: errText.slice(0, 200) || 'Project credit cap reached',
    }
  }
  if (res.status === 429 || isRateLimitProductionError(errText)) {
    return {
      ok: false,
      rateLimited: true,
      retryAfterSec: parseRetryAfterSecFromMessage(errText),
      error: errText.slice(0, 200) || 'HTTP 429',
    }
  }

  const policyBlocked = res.status === 422 || isPolicyViolationError(errText)
  return {
    ok: false,
    policyBlocked,
    error: errText.slice(0, 200) || `Clip generation HTTP ${res.status}`,
  }
}

async function callSceneRenderStep(args: {
  baseUrl: string
  userId: string
  projectId: string
  sceneId: string
  sceneIndex: number
  segments: any[]
  options: ProductionBuilderOptions
}): Promise<{ ok: boolean; renderedUrl?: string; error?: string }> {
  let cursor = 0
  const readySegments = args.segments
    .filter((s: any) => Boolean(s?.activeAssetUrl || s?.videoUrl || (s?.assetType === 'image' && s?.startFrameUrl)))
    .map((s: any, idx: number) => {
      const rawUrl = s.activeAssetUrl || s.videoUrl || s.startFrameUrl
      const isImage = s.assetType === 'image'
      const rawDuration =
        (typeof s.actualVideoDuration === 'number' && s.actualVideoDuration > 0
          ? s.actualVideoDuration
          : undefined) ??
        (typeof s.endTime === 'number' && typeof s.startTime === 'number' && s.endTime > s.startTime
          ? s.endTime - s.startTime
          : undefined) ??
        (typeof s.duration === 'number' && s.duration > 0 ? s.duration : 8)
      const trimIn =
        typeof s.videoTrimInSec === 'number' && s.videoTrimInSec >= 0 ? s.videoTrimInSec : undefined
      const trimOut =
        typeof s.videoTrimOutSec === 'number' && s.videoTrimOutSec > (trimIn ?? 0)
          ? s.videoTrimOutSec
          : undefined
      const effectiveDuration =
        trimOut !== undefined ? Math.max(0.5, trimOut - (trimIn ?? 0)) : Math.max(0.5, rawDuration)
      const startTime = cursor
      const endTime = cursor + effectiveDuration
      cursor = endTime
      const isLiveOrUpload = Boolean(s.isUserUpload) || isLiveStudioSegment(s)
      return {
        segmentId: s.segmentId || s.id || `seg-${idx + 1}`,
        sequenceIndex: typeof s.sequenceIndex === 'number' ? s.sequenceIndex : idx,
        assetType: isImage ? ('image' as const) : ('video' as const),
        ...(isImage ? { imageUrl: rawUrl } : { videoUrl: rawUrl }),
        startTime,
        endTime,
        duration: effectiveDuration,
        ...(trimIn !== undefined ? { videoTrimInSec: trimIn } : {}),
        ...(trimOut !== undefined ? { videoTrimOutSec: trimOut } : {}),
        ...(typeof s.watermarkCropPercent === 'number'
          ? { watermarkCropPercent: s.watermarkCropPercent }
          : {}),
        ...(isLiveOrUpload ? { audioSource: 'original' as const } : {}),
      }
    })

  if (readySegments.length === 0) {
    return { ok: true }
  }

  const res = await fetch(`${args.baseUrl}/api/scene/${encodeURIComponent(args.sceneId)}/render`, {
    method: 'POST',
    headers: internalHeaders(args.userId),
    body: JSON.stringify({
      projectId: args.projectId,
      sceneId: args.sceneId,
      sceneNumber: args.sceneIndex + 1,
      resolution: args.options.quality === 'final' ? '1080p' : '720p',
      audioConfig: {
        includeNarration: true,
        includeDialogue: true,
        includeMusic: true,
        includeSfx: true,
        includeSegmentAudio: true,
        language: args.options.language || 'en',
      },
      audioTracks: {},
      segments: readySegments,
    }),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    return { ok: false, error: errText.slice(0, 200) || `Scene render HTTP ${res.status}` }
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, any>
  return {
    ok: true,
    renderedUrl: data.downloadUrl || data.outputUrl || undefined,
  }
}

async function callMintScreeningRoomStep(args: {
  baseUrl: string
  userId: string
  projectId: string
  stage: 'previs' | 'master' | 'promo'
  language: string
}): Promise<string | undefined> {
  try {
    const res = await fetch(`${args.baseUrl}/api/vision/create-share-link`, {
      method: 'POST',
      headers: internalHeaders(args.userId),
      body: JSON.stringify({
        projectId: args.projectId,
        linkType: 'screening-room',
        language: args.language,
        playbackMode: args.stage === 'promo' ? 'promo' : 'stream',
        viewOnly: false,
      }),
    })
    if (!res.ok) return undefined
    const data = (await res.json().catch(() => null)) as { shareUrl?: string } | null
    return data?.shareUrl || undefined
  } catch {
    return undefined
  }
}

async function callPromoPlanStep(args: {
  baseUrl: string
  userId: string
  projectId: string
  language: string
}): Promise<{ ok: boolean; promoUrl?: string; error?: string }> {
  try {
    const res = await fetch(`${args.baseUrl}/api/publish/promo/scene`, {
      method: 'POST',
      headers: internalHeaders(args.userId),
      body: JSON.stringify({
        projectId: args.projectId,
        action: 'plan',
        targetDurationSec: 60,
        language: args.language,
        aspect: '16:9',
      }),
    })
    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      return { ok: false, error: errText.slice(0, 200) || `Promo HTTP ${res.status}` }
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, any>
    return { ok: true, promoUrl: data.promoStreamUrl || data.videoUrl || undefined }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Promo plan failed' }
  }
}

/**
 * Resolve a durable Production Agent checkpoint (`previs`, `scene`, or `budget`).
 * Called by `POST /api/production/agent/[jobId]/checkpoint`.
 */
export async function resolveProductionAgentCheckpoint(input: {
  jobId: string
  decision: 'approve' | 'stop'
  actorUserId: string
  bumpCreditCapTo?: number
}): Promise<
  | { ok: true; status: string; checkpointCleared: boolean }
  | { ok: false; status: number; error: string }
> {
  const job = await GenerationJob.findByPk(input.jobId)
  if (!job || (job.job_type as string) !== PRODUCTION_AGENT_JOB_TYPE) {
    return { ok: false, status: 404, error: 'Production Agent job not found' }
  }

  const payload = (job.payload ?? {}) as Record<string, unknown>
  const worker = readWorkerState(payload)
  if (!worker) {
    return { ok: false, status: 400, error: 'Production Agent worker state not initialized' }
  }

  if (input.decision === 'stop') {
    worker.awaitingCheckpoint = null
    worker.inFlightAt = null
    worker.lastSubtitle = 'Stopped at checkpoint by operator'
    await saveWorkerState(input.jobId, worker)
    await updateGenerationJob(input.jobId, {
      status: 'completed',
      result: {
        telemetry: worker.telemetry,
        stoppedAtCheckpoint: true,
        stoppedBy: input.actorUserId,
      },
    })
    return { ok: true, status: 'completed', checkpointCleared: true }
  }

  // Optional credit cap increase when approving a budget soft pause
  if (
    typeof input.bumpCreditCapTo === 'number' &&
    Number.isFinite(input.bumpCreditCapTo) &&
    input.bumpCreditCapTo > 0
  ) {
    const project = await Project.findByPk(job.project_id).catch(() => null)
    if (project) {
      const md = (project.metadata || {}) as Record<string, unknown>
      const co = (md.clientOrder || {}) as Record<string, unknown>
      await project.update({
        metadata: {
          ...md,
          clientOrder: {
            ...co,
            creditBudgetCap: Math.round(input.bumpCreditCapTo),
          },
        },
      })
    }
  }

  if (worker.awaitingCheckpoint?.type === 'budget') {
    worker.softBudgetCheckpointApproved = true
  }
  worker.awaitingCheckpoint = null
  worker.inFlightAt = null
  worker.lastSubtitle = 'Checkpoint approved — resuming production'
  await saveWorkerState(input.jobId, worker)

  return { ok: true, status: job.status, checkpointCleared: true }
}

async function completeWorkerJob(
  jobId: string,
  userId: string,
  projectId: string,
  worker: ProductionAgentWorkerState
): Promise<ProductionAgentStepOutcome> {
  worker.stage = 'done'
  worker.awaitingCheckpoint = null
  worker.inFlightAt = null
  worker.nextAttemptAt = null
  await saveWorkerState(jobId, worker)
  await updateGenerationJob(jobId, {
    status: 'completed',
    progress: 100,
    result: {
      telemetry: worker.telemetry,
      credentialSource: worker.credentialSource,
      isSequentialMode: worker.isSequentialMode,
    },
  })

  const t = worker.telemetry
  const qaCount = t.qaFlaggedShots?.length ?? 0
  const message =
    t.errors.length > 0 || qaCount > 0
      ? `Production Agent completed (${t.stillsGenerated} stills, ${t.audioTracksGenerated} audio, ${t.clipsGenerated} clips, ${t.scenesRendered} scene MP4s, ${qaCount} QA flagged) with ${t.errors.length} note(s).`
      : `Production Agent completed (${t.stillsGenerated} stills, ${t.audioTracksGenerated} audio, ${t.clipsGenerated} clips, ${t.scenesRendered} scene MP4s${t.screeningUrl ? ', Screening Room ready' : ''}).`

  await notifyUser({
    userId,
    projectId,
    jobId,
    type: 'job_completed',
    title: 'Production Agent Complete',
    message,
    sendEmail: true,
    metadata: {
      kind: PRODUCTION_AGENT_JOB_TYPE,
      telemetry: t,
      ...(t.screeningUrl ? { screeningUrl: t.screeningUrl } : {}),
    },
  })

  return { done: true, reason: 'completed' }
}

async function failWorkerJob(
  jobId: string,
  userId: string,
  projectId: string,
  message: string
): Promise<ProductionAgentStepOutcome> {
  await updateGenerationJob(jobId, { status: 'failed', error: message })
  await notifyUser({
    userId,
    projectId,
    jobId,
    type: 'job_failed',
    title: 'Production Agent Failed',
    message,
    sendEmail: true,
    metadata: { kind: PRODUCTION_AGENT_JOB_TYPE },
  })
  return { done: true, error: message, reason: 'failed' }
}

function advanceToNextStage(worker: ProductionAgentWorkerState): ProductionStageId | 'done' {
  worker.stageIndex += 1
  worker.sceneCursor = 0
  worker.previsSubPhase = 'direction'
  worker.clipCursor = 0
  worker.localizeLangCursor = 0
  worker.inRecovery = false
  worker.recoveryPass = 0
  worker.recoveryCursor = 0
  worker.rateLimitedQueue = []
  worker.nextPassRateLimitedQueue = []
  const nextStage: ProductionStageId | 'done' =
    worker.stageIndex < worker.orderedStages.length
      ? worker.orderedStages[worker.stageIndex]
      : 'done'
  worker.stage = nextStage
  return nextStage
}

/**
 * Execute ONE bounded durable step of a `production_agent` job.
 * Safe to invoke repeatedly from Inngest or a fallback step driver.
 */
export async function runProductionAgentWindowStep(
  jobId: string
): Promise<ProductionAgentStepOutcome> {
  const job = await GenerationJob.findByPk(jobId)
  if (!job || (job.job_type as string) !== PRODUCTION_AGENT_JOB_TYPE) {
    return { done: true, error: 'Production Agent job not found', reason: 'not_found' }
  }

  if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
    return { done: true, reason: job.status }
  }

  const userId = job.user_id
  const projectId = job.project_id
  const payload = (job.payload ?? {}) as Record<string, unknown>
  const options = readOptions(payload)

  try {
    // 1. Atomic claim on initial queued state
    if (job.status === 'queued') {
      const [claimed] = await GenerationJob.update(
        { status: 'processing', progress: 2 },
        { where: { id: jobId, status: 'queued' } }
      )
      if (claimed === 0) {
        return { done: false, inFlight: true, reason: 'claim_race' }
      }

      const credentialSource = payload.credentialSource === 'byok' ? 'byok' : 'platform'
      const orderedStages = normalizeProductionStages(options.stages)
      if (orderedStages.length === 0) {
        return failWorkerJob(jobId, userId, projectId, 'No production stages selected')
      }

      const initialWorker: ProductionAgentWorkerState = {
        orderedStages,
        stageIndex: 0,
        stage: orderedStages[0],
        sceneCursor: 0,
        previsSubPhase: options.previsIncludeStills !== false ? 'direction' : 'audio',
        clipCursor: 0,
        processedClipIds: {},
        localizeLangCursor: 0,
        inRecovery: false,
        recoveryPass: 0,
        recoveryCursor: 0,
        rateLimitedQueue: [],
        nextPassRateLimitedQueue: [],
        telemetry: {
          scenesCompleted: 0,
          totalScenes: options.selectedSceneIndices.length,
          stillsGenerated: 0,
          audioTracksGenerated: 0,
          clipsGenerated: 0,
          shotsOptimized: 0,
          failedShotsRerun: 0,
          creativeFallbacksUsed: 0,
          scenesRendered: 0,
          rateLimitedEvents: 0,
          sequentialRecoveryPasses: 0,
          recoveredAfterRateLimit: 0,
          downgradedToSequential: false,
          archivalBeatsPreserved: 0,
          qaFlaggedShots: [],
          qaAutoRetried: 0,
          localizedLanguages: [],
          errors: [],
        },
        isSequentialMode:
          options.executionProfile === 'sequential' ||
          options.concurrency === 1 ||
          credentialSource === 'byok',
        rollingRateLimitCount: 0,
        credentialSource,
        awaitingCheckpoint: null,
        softBudgetCheckpointApproved: false,
        totalClipsAttempted: 0,
        inFlightAt: null,
        nextAttemptAt: null,
        lastSubtitle: 'Initialized Production Agent',
      }

      await saveWorkerState(jobId, initialWorker)
      return { done: false, reason: 'initialized' }
    }

    const worker = readWorkerState(payload)
    if (!worker) {
      return failWorkerJob(
        jobId,
        userId,
        projectId,
        'Production Agent worker state missing — cancel and start a new run'
      )
    }

    if (worker.stage === 'done') {
      return completeWorkerJob(jobId, userId, projectId, worker)
    }

    if (worker.awaitingCheckpoint) {
      return {
        done: false,
        awaitingCheckpoint: true,
        checkpointGate: worker.awaitingCheckpoint,
        reason: 'awaiting_checkpoint',
      }
    }

    if (isLeaseHeld(worker)) {
      return { done: false, inFlight: true, reason: 'lease_held' }
    }

    const waitMs = millisUntilNextAttempt(worker)
    if (waitMs > 0) {
      return { done: false, retryInMs: waitMs, reason: 'rate_limit_cooldown' }
    }

    // Acquire lease
    worker.inFlightAt = new Date().toISOString()
    worker.nextAttemptAt = null
    worker.processedClipIds = worker.processedClipIds || {}
    await saveWorkerState(jobId, worker)

    const baseUrl = resolveWorkerBaseUrl()
    const maxRecoveryPasses = options.maxRateLimitRecoveryPasses ?? DEFAULT_MAX_RECOVERY_PASSES
    const includeEndFrames =
      worker.orderedStages.includes('clips') || options.creativeClipPolicyFallback

    // Mid-run Project Budget Circuit Breaker before spending credits in this step
    const projectForBudget = await Project.findByPk(projectId).catch(() => null)
    const budgetCheck = await checkProjectBudgetCircuitBreaker({
      project: projectForBudget,
      worker,
      options,
      jobId,
      userId,
      projectId,
    })
    if (budgetCheck.status !== 'ok') {
      return budgetCheck.outcome
    }

    // =========================================================================
    // PHASE 2 SEQUENTIAL 429 RECOVERY MODE (1 item per bounded step)
    // =========================================================================
    if (worker.inRecovery) {
      if (worker.recoveryCursor >= worker.rateLimitedQueue.length) {
        if (
          worker.nextPassRateLimitedQueue.length > 0 &&
          worker.recoveryPass < maxRecoveryPasses
        ) {
          worker.recoveryPass += 1
          worker.rateLimitedQueue = [...worker.nextPassRateLimitedQueue]
          worker.nextPassRateLimitedQueue = []
          worker.recoveryCursor = 0
          worker.telemetry.sequentialRecoveryPasses =
            (worker.telemetry.sequentialRecoveryPasses ?? 0) + 1
          const maxRetryAfterSec = Math.max(
            0,
            ...worker.rateLimitedQueue.map((item) => item.retryAfterSec ?? 0)
          )
          const cooldownMs = Math.min(
            180_000,
            Math.max(30_000, maxRetryAfterSec * 1000) * worker.recoveryPass
          )
          worker.inFlightAt = null
          worker.nextAttemptAt = new Date(Date.now() + cooldownMs).toISOString()
          worker.lastSubtitle = `Cooling down ${Math.ceil(cooldownMs / 1000)}s before sequential recovery pass ${worker.recoveryPass}/${maxRecoveryPasses}`
          await saveWorkerState(jobId, worker)
          await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
          return { done: false, retryInMs: cooldownMs, reason: 'rate_limit_cooldown' }
        }

        for (const unrecovered of worker.nextPassRateLimitedQueue) {
          worker.telemetry.errors.push(
            `Scene ${unrecovered.sceneIndex + 1} ${unrecovered.kind} (${unrecovered.key}): Rate limited after ${maxRecoveryPasses} sequential recovery pass(es)`
          )
        }
        const nextStage = advanceToNextStage(worker)
        worker.inFlightAt = null
        await saveWorkerState(jobId, worker)
        if (nextStage === 'done') {
          return completeWorkerJob(jobId, userId, projectId, worker)
        }
        await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
        return { done: false, reason: 'stage_advanced' }
      }

      const item = worker.rateLimitedQueue[worker.recoveryCursor]
      worker.recoveryCursor += 1
      let interItemGapMs = 3_000

      if (item.kind === 'still') {
        const res = await callExpressStillsStep({
          baseUrl,
          userId,
          projectId,
          sceneIndex: item.sceneIndex,
          options,
          concurrencyOverride: 1,
          failFastOnRateLimit: false,
          selectedFrameKeys: item.key && item.key !== 'scene-all' ? [item.key] : undefined,
          includeEndFrames,
        })
        if (res.rateLimitedItems.length > 0) {
          noteWorkerRateLimit(worker, res.rateLimitedItems.length)
          worker.nextPassRateLimitedQueue.push(...res.rateLimitedItems)
        } else if (res.failedItems.length > 0) {
          for (const f of res.failedItems) {
            worker.telemetry.errors.push(
              `Scene ${item.sceneIndex + 1} Still (${f.key}): ${f.message}`
            )
          }
        } else {
          worker.telemetry.stillsGenerated += Math.max(1, res.count)
          worker.telemetry.recoveredAfterRateLimit =
            (worker.telemetry.recoveredAfterRateLimit ?? 0) + 1
        }
      } else if (item.kind === 'audio') {
        const res = await callSceneAudioStep({
          baseUrl,
          userId,
          projectId,
          sceneIndex: item.sceneIndex,
          options,
          onlyKey: item.key,
        })
        if (res.rateLimitedItems.length > 0) {
          noteWorkerRateLimit(worker, res.rateLimitedItems.length)
          worker.nextPassRateLimitedQueue.push(...res.rateLimitedItems)
        } else if (res.failedItems.length > 0) {
          for (const f of res.failedItems) {
            worker.telemetry.errors.push(
              `Scene ${item.sceneIndex + 1} Audio (${f.key}): ${f.message}`
            )
          }
        } else {
          worker.telemetry.audioTracksGenerated += Math.max(1, res.count)
          worker.telemetry.recoveredAfterRateLimit =
            (worker.telemetry.recoveredAfterRateLimit ?? 0) + 1
        }
      } else if (item.kind === 'clip') {
        interItemGapMs = 15_000
        const project = projectForBudget ?? (await Project.findByPk(projectId))
        const vp = (project?.metadata as Record<string, any>)?.visionPhase || {}
        const scenes = resolveStoryboardScenes({
          script: vp.script,
          visionPhaseScenes: vp.scenes,
        })
        const scene = scenes[item.sceneIndex]
        const sceneId = String(scene?.id || scene?.sceneId || `scene-${item.sceneIndex}`)
        const segments: any[] =
          vp?.production?.scenes?.[sceneId]?.segments ?? scene?.productionData?.segments ?? []
        const seg = segments.find((s) => (s?.segmentId || s?.id) === item.key)
        if (seg) {
          worker.telemetry.failedShotsRerun += 1
          const res = await callSegmentClipStep({
            baseUrl,
            userId,
            projectId,
            sceneId,
            sceneIndex: item.sceneIndex,
            segment: seg,
            mode: 'standard',
            options,
          })
          if (res.ok) {
            worker.telemetry.clipsGenerated += 1
            worker.telemetry.recoveredAfterRateLimit =
              (worker.telemetry.recoveredAfterRateLimit ?? 0) + 1
          } else if (res.rateLimited) {
            noteWorkerRateLimit(worker, 1)
            worker.nextPassRateLimitedQueue.push({
              ...item,
              retryAfterSec: res.retryAfterSec ?? item.retryAfterSec,
              message: res.error,
            })
          } else if (res.policyBlocked && options.creativeClipPolicyFallback) {
            const creativeRes = await callSegmentClipStep({
              baseUrl,
              userId,
              projectId,
              sceneId,
              sceneIndex: item.sceneIndex,
              segment: seg,
              mode: 'creative',
              options,
            })
            if (creativeRes.ok) {
              worker.telemetry.clipsGenerated += 1
              worker.telemetry.creativeFallbacksUsed += 1
              worker.telemetry.recoveredAfterRateLimit =
                (worker.telemetry.recoveredAfterRateLimit ?? 0) + 1
            } else {
              worker.telemetry.errors.push(
                `Scene ${item.sceneIndex + 1} Clip (${item.key}): ${creativeRes.error || 'Creative fallback failed'}`
              )
            }
          } else {
            worker.telemetry.errors.push(
              `Scene ${item.sceneIndex + 1} Clip (${item.key}): ${res.error || 'Clip recovery failed'}`
            )
          }
        }
      }

      worker.inFlightAt = null
      worker.lastSubtitle = `Recovered item ${worker.recoveryCursor}/${worker.rateLimitedQueue.length} (pass ${worker.recoveryPass})`
      await saveWorkerState(jobId, worker)
      await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
      return {
        done: false,
        retryInMs: worker.recoveryCursor < worker.rateLimitedQueue.length ? interItemGapMs : undefined,
        reason: 'recovery_step',
      }
    }

    // =========================================================================
    // STAGE 1: PRE-VIS (Direction -> Stills -> Audio per scene)
    // =========================================================================
    if (worker.stage === 'previs') {
      if (worker.sceneCursor >= options.selectedSceneIndices.length) {
        if (worker.rateLimitedQueue.length > 0 && maxRecoveryPasses > 0) {
          worker.inRecovery = true
          worker.recoveryPass = 1
          worker.recoveryCursor = 0
          worker.nextPassRateLimitedQueue = []
          worker.telemetry.sequentialRecoveryPasses =
            (worker.telemetry.sequentialRecoveryPasses ?? 0) + 1
          const maxRetryAfterSec = Math.max(
            0,
            ...worker.rateLimitedQueue.map((item) => item.retryAfterSec ?? 0)
          )
          const cooldownMs = Math.min(180_000, Math.max(30_000, maxRetryAfterSec * 1000))
          worker.inFlightAt = null
          worker.nextAttemptAt = new Date(Date.now() + cooldownMs).toISOString()
          worker.lastSubtitle = `Pre-Vis Phase 2: cooling down ${Math.ceil(cooldownMs / 1000)}s before sequential 429 recovery`
          await saveWorkerState(jobId, worker)
          await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
          return { done: false, retryInMs: cooldownMs, reason: 'rate_limit_cooldown' }
        }
        for (const item of worker.rateLimitedQueue) {
          worker.telemetry.errors.push(
            `Scene ${item.sceneIndex + 1} ${item.kind} (${item.key}): Rate limited`
          )
        }

        // Durable Pre-Vis Checkpoint before advancing to expensive motion clip generation
        const nextStage = advanceToNextStage(worker)
        if (options.checkpointMode === 'previs_checkpoint' && nextStage !== 'done') {
          let screeningUrl = worker.telemetry.screeningUrl
          if (options.mintScreeningLink && !screeningUrl) {
            screeningUrl = await callMintScreeningRoomStep({
              baseUrl,
              userId,
              projectId,
              stage: 'previs',
              language: options.language,
            })
            if (screeningUrl) worker.telemetry.screeningUrl = screeningUrl
          }
          const gate: ProductionCheckpointGate = {
            type: 'previs',
            title: 'Pre-Vis Complete — Approve Before Motion Clips',
            description: `Generated ${worker.telemetry.stillsGenerated} stills and ${worker.telemetry.audioTracksGenerated} audio tracks across ${options.selectedSceneIndices.length} scene(s). Approve to proceed to ${nextStage}.`,
            screeningUrl,
          }
          worker.awaitingCheckpoint = gate
          worker.inFlightAt = null
          worker.lastSubtitle = gate.title
          await saveWorkerState(jobId, worker)
          await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
          await notifyUser({
            userId,
            projectId,
            jobId,
            type: 'job_completed',
            title: 'Production Agent Checkpoint — Pre-Vis Ready',
            message: gate.description,
            sendEmail: true,
            metadata: { kind: PRODUCTION_AGENT_JOB_TYPE, checkpointType: 'previs', screeningUrl },
          })
          return {
            done: false,
            awaitingCheckpoint: true,
            checkpointGate: gate,
            reason: 'awaiting_checkpoint',
          }
        }

        worker.inFlightAt = null
        await saveWorkerState(jobId, worker)
        if (nextStage === 'done') {
          return completeWorkerJob(jobId, userId, projectId, worker)
        }
        await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
        return { done: false, reason: 'stage_advanced' }
      }

      const sceneIndex = options.selectedSceneIndices[worker.sceneCursor]
      const wantStills = options.previsIncludeStills !== false
      const wantAudio = options.previsIncludeAudio !== false

      if (worker.previsSubPhase === 'direction' && wantStills) {
        await callEnsureSceneDirectionStep({
          baseUrl,
          userId,
          projectId,
          sceneIndex,
          missingOnly: options.missingOnly,
        })
        worker.previsSubPhase = 'stills'
        worker.lastSubtitle = `Scene ${sceneIndex + 1} shot direction ready`
      } else if (worker.previsSubPhase === 'stills' && wantStills) {
        const res = await callExpressStillsStep({
          baseUrl,
          userId,
          projectId,
          sceneIndex,
          options,
          concurrencyOverride: worker.isSequentialMode
            ? 1
            : worker.rollingRateLimitCount >= 1
              ? 2
              : options.concurrency,
          failFastOnRateLimit: worker.isSequentialMode ? false : undefined,
          includeEndFrames,
        })
        worker.telemetry.stillsGenerated += res.count
        if (res.rateLimitedItems.length > 0) {
          noteWorkerRateLimit(worker, res.rateLimitedItems.length)
          worker.rateLimitedQueue.push(...res.rateLimitedItems)
        }
        for (const f of res.failedItems) {
          worker.telemetry.errors.push(`Scene ${sceneIndex + 1} Still (${f.key}): ${f.message}`)
        }
        if (wantAudio) {
          worker.previsSubPhase = 'audio'
        } else {
          worker.sceneCursor += 1
          worker.previsSubPhase = 'direction'
        }
        worker.lastSubtitle = `Scene ${sceneIndex + 1} Pre-Vis stills processed`
      } else if (wantAudio) {
        const res = await callSceneAudioStep({
          baseUrl,
          userId,
          projectId,
          sceneIndex,
          options,
        })
        worker.telemetry.audioTracksGenerated += res.count
        if (res.rateLimitedItems.length > 0) {
          noteWorkerRateLimit(worker, res.rateLimitedItems.length)
          worker.rateLimitedQueue.push(...res.rateLimitedItems)
        }
        for (const f of res.failedItems) {
          worker.telemetry.errors.push(`Scene ${sceneIndex + 1} Audio (${f.key}): ${f.message}`)
        }
        worker.sceneCursor += 1
        worker.previsSubPhase = wantStills ? 'direction' : 'audio'
        worker.lastSubtitle = `Scene ${sceneIndex + 1} Pre-Vis audio processed`
      } else {
        worker.sceneCursor += 1
      }

      worker.inFlightAt = null
      await saveWorkerState(jobId, worker)
      await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
      return { done: false, reason: 'previs_step' }
    }

    // =========================================================================
    // STAGE 2: CLIPS (Shot-Dependency DAG parallel wave per step — ZERO clip skipping!)
    // =========================================================================
    if (worker.stage === 'clips') {
      if (worker.sceneCursor >= options.selectedSceneIndices.length) {
        if (worker.rateLimitedQueue.length > 0 && maxRecoveryPasses > 0) {
          worker.inRecovery = true
          worker.recoveryPass = 1
          worker.recoveryCursor = 0
          worker.nextPassRateLimitedQueue = []
          worker.telemetry.sequentialRecoveryPasses =
            (worker.telemetry.sequentialRecoveryPasses ?? 0) + 1
          const maxRetryAfterSec = Math.max(
            0,
            ...worker.rateLimitedQueue.map((item) => item.retryAfterSec ?? 0)
          )
          const cooldownMs = Math.min(180_000, Math.max(30_000, maxRetryAfterSec * 1000))
          worker.inFlightAt = null
          worker.nextAttemptAt = new Date(Date.now() + cooldownMs).toISOString()
          worker.lastSubtitle = `Clips Phase 2: cooling down ${Math.ceil(cooldownMs / 1000)}s before sequential 429 recovery`
          await saveWorkerState(jobId, worker)
          await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
          return { done: false, retryInMs: cooldownMs, reason: 'rate_limit_cooldown' }
        }
        for (const item of worker.rateLimitedQueue) {
          worker.telemetry.errors.push(
            `Scene ${item.sceneIndex + 1} Clip (${item.key}): Rate limited`
          )
        }
        const nextStage = advanceToNextStage(worker)
        worker.inFlightAt = null
        await saveWorkerState(jobId, worker)
        if (nextStage === 'done') {
          return completeWorkerJob(jobId, userId, projectId, worker)
        }
        await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
        return { done: false, reason: 'stage_advanced' }
      }

      const sceneIndex = options.selectedSceneIndices[worker.sceneCursor]
      const project = projectForBudget ?? (await Project.findByPk(projectId))
      const md = (project?.metadata || {}) as Record<string, any>
      const vp = md.visionPhase || {}
      const scenes = resolveStoryboardScenes({
        script: vp.script,
        visionPhaseScenes: vp.scenes,
      })
      const scene = scenes[sceneIndex]
      const sceneId = String(scene?.id || scene?.sceneId || `scene-${sceneIndex}`)
      const sceneBeats = scene ? getSceneBeats(scene) : []
      let allSegments: any[] =
        vp?.production?.scenes?.[sceneId]?.segments ?? scene?.productionData?.segments ?? []

      // Auto-derive minimal segments from beats when a scene enters Stage 2 with 0 segments
      if (allSegments.length === 0 && sceneBeats.length > 0 && project) {
        allSegments = sceneBeats
          .filter((b: any) => !b?.excluded)
          .map((b: any, idx: number) => ({
            segmentId: `${sceneId}-seg-${idx + 1}`,
            beatId: b.beatId || `beat-${idx + 1}`,
            sequenceIndex: idx,
            label: b.actionDescription || b.title || `Shot ${idx + 1}`,
            duration: b.durationSeconds || 6,
            startFrameUrl: b.storyboardImageUrl || b.startFrameUrl || scene?.imageUrl,
            endFrameUrl: b.storyboardEndImageUrl,
            deliveryFormatHint: b.deliveryFormatHint,
            captureMode: b.captureMode,
            ...(b.liveDirection ? { liveDirection: b.liveDirection } : {}),
          }))
        const nextProd = {
          ...(vp.production || {}),
          scenes: {
            ...(vp.production?.scenes || {}),
            [sceneId]: {
              ...(vp.production?.scenes?.[sceneId] || {}),
              segments: allSegments,
            },
          },
        }
        await project
          .update({
            metadata: {
              ...md,
              visionPhase: { ...vp, production: nextProd },
            },
          })
          .catch(() => undefined)
      }

      const processedSet = new Set<string>(worker.processedClipIds[sceneId] || [])
      const beatById = new Map<string, any>()
      for (const b of sceneBeats) {
        if (b?.beatId) beatById.set(String(b.beatId), b)
      }

      const schedulable = allSegments.map((seg, idx) => {
        const segId = String(seg.segmentId || seg.id || `clip-${idx + 1}`)
        const beat = seg.beatId ? beatById.get(String(seg.beatId)) : sceneBeats[idx]
        const hasClip = Boolean(
          seg?.activeAssetUrl ||
            seg?.videoUrl ||
            (Array.isArray(seg?.takes) && seg.takes.some((t: any) => t?.assetUrl || t?.videoUrl))
        )
        return {
          segmentId: segId,
          beatId: seg.beatId || beat?.beatId,
          sequenceIndex: typeof seg.sequenceIndex === 'number' ? seg.sequenceIndex : idx,
          label: seg.label || beat?.actionDescription || `Shot ${idx + 1}`,
          hasClip,
          policyBlocked: Boolean(seg?.lastContentPolicyFailure),
          isContinuation: Boolean(seg?.isContinuation),
          dependsOnSegmentId: seg?.dependsOnSegmentId,
          deliveryFormatHint: seg?.deliveryFormatHint || beat?.deliveryFormatHint,
          captureMode: seg?.captureMode || beat?.captureMode,
          isUserUpload: Boolean(seg?.isUserUpload),
          seg,
          beat,
        }
      })

      const waveConcurrency = worker.isSequentialMode
        ? 1
        : Math.max(1, Math.min(8, options.concurrency ?? 2))

      const wavePlan = planShotWaves(schedulable, {
        concurrency: waveConcurrency,
        missingOnly: options.missingOnly,
        respectArchivalDeliveryFormat: options.respectArchivalDeliveryFormat !== false,
        processedSegmentIds: processedSet,
      })

      // Mark archival beats preserved once per scene so they are counted accurately and not re-counted
      if (wavePlan.preservedArchivalShots.length > 0) {
        let newlyPreserved = 0
        for (const arch of wavePlan.preservedArchivalShots) {
          if (!processedSet.has(arch.segmentId)) {
            processedSet.add(arch.segmentId)
            newlyPreserved += 1
          }
        }
        worker.telemetry.archivalBeatsPreserved =
          (worker.telemetry.archivalBeatsPreserved ?? 0) + newlyPreserved
        worker.processedClipIds[sceneId] = Array.from(processedSet)
      }

      // Mark Live Studio / user-uploaded shots preserved so they are never overwritten by AI clips
      if (wavePlan.preservedLiveShots.length > 0) {
        let newlyPreservedLive = 0
        for (const liveShot of wavePlan.preservedLiveShots) {
          if (!processedSet.has(liveShot.segmentId)) {
            processedSet.add(liveShot.segmentId)
            newlyPreservedLive += 1
          }
        }
        worker.telemetry.liveStudioShotsPreserved =
          (worker.telemetry.liveStudioShotsPreserved ?? 0) + newlyPreservedLive
        worker.processedClipIds[sceneId] = Array.from(processedSet)
      }

      if (wavePlan.waves.length === 0) {
        const finishedSceneIndex = sceneIndex
        worker.sceneCursor += 1
        worker.clipCursor = 0
        worker.telemetry.scenesCompleted = Math.max(
          worker.telemetry.scenesCompleted,
          worker.sceneCursor
        )

        // Optional Scene-by-Scene durable checkpoint
        if (
          options.checkpointMode === 'scene_checkpoint' &&
          worker.sceneCursor < options.selectedSceneIndices.length
        ) {
          const gate: ProductionCheckpointGate = {
            type: 'scene',
            title: `Scene ${finishedSceneIndex + 1} Clips Ready for Review`,
            description: `Scene ${finishedSceneIndex + 1} finished clip generation. Approve to continue to Scene ${options.selectedSceneIndices[worker.sceneCursor] + 1}.`,
            sceneIndex: finishedSceneIndex,
            sceneNumber: finishedSceneIndex + 1,
          }
          worker.awaitingCheckpoint = gate
          worker.inFlightAt = null
          worker.lastSubtitle = gate.title
          await saveWorkerState(jobId, worker)
          await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
          return {
            done: false,
            awaitingCheckpoint: true,
            checkpointGate: gate,
            reason: 'awaiting_checkpoint',
          }
        }

        worker.inFlightAt = null
        await saveWorkerState(jobId, worker)
        await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
        return { done: false, reason: 'scene_clips_complete' }
      }

      // Execute ONE wave of independent shots in parallel (or 1 shot in sequential mode)
      const currentWave = wavePlan.waves[0]!
      let hitBudgetCap = false

      const runOneShotInWave = async (item: (typeof schedulable)[number]) => {
        processedSet.add(item.segmentId)

        // Pre-Video QA Gate check before burning video credits
        if (options.preVideoQaGate) {
          const qa = await evaluateShotPreVideoQa({
            sceneIndex,
            segmentId: item.segmentId,
            beatId: item.beatId,
            label: item.label,
            startFrameUrl:
              item.seg.startFrameUrl ||
              item.seg.references?.startFrameUrl ||
              item.beat?.storyboardImageUrl,
            storyboardImageReferenceStatus: item.beat?.storyboardImageReferenceStatus ?? null,
            storyboardImageReferenceNote: item.beat?.storyboardImageReferenceNote ?? null,
            requiresStartFrame: Boolean(item.isContinuation),
          })
          if (!qa.passed && qa.flaggedShot) {
            worker.telemetry.qaFlaggedShots = [
              ...(worker.telemetry.qaFlaggedShots ?? []),
              qa.flaggedShot,
            ]
            return
          }
        }

        worker.totalClipsAttempted = (worker.totalClipsAttempted ?? 0) + 1
        const res = await callSegmentClipStep({
          baseUrl,
          userId,
          projectId,
          sceneId,
          sceneIndex,
          segment: item.seg,
          beat: item.beat,
          mode: 'standard',
          options,
        })

        if (res.ok) {
          worker.telemetry.clipsGenerated += 1
          return
        }
        if (res.budgetBlocked) {
          hitBudgetCap = true
          worker.telemetry.errors.push(
            `Scene ${sceneIndex + 1} Clip (${item.segmentId}): ${res.error || 'Project credit cap reached'}`
          )
          return
        }
        if (res.rateLimited) {
          // NEVER escalate 429 to Kling Creative — queue for Phase 2 sequential recovery!
          noteWorkerRateLimit(worker, 1)
          worker.rateLimitedQueue.push({
            kind: 'clip',
            sceneIndex,
            key: item.segmentId,
            retryAfterSec: res.retryAfterSec,
            message: res.error,
          })
          return
        }

        if (res.policyBlocked) {
          // Attempt 2: Rewrite shot direction for safety compliance BEFORE escalating to Kling Creative!
          let retryRes = res
          if (options.optimizeShotDirection && item.beatId) {
            const optimized = await callOptimizeShotDirectionStep({
              baseUrl,
              userId,
              projectId,
              sceneIndex,
              beatId: item.beatId,
              policyCompliance: true,
            })
            if (optimized) {
              worker.telemetry.shotsOptimized += 1
              worker.telemetry.failedShotsRerun += 1
              retryRes = await callSegmentClipStep({
                baseUrl,
                userId,
                projectId,
                sceneId,
                sceneIndex,
                segment: item.seg,
                beat: item.beat,
                mode: 'standard',
                options,
              })
              if (retryRes.ok) {
                worker.telemetry.clipsGenerated += 1
                return
              }
              if (retryRes.rateLimited) {
                noteWorkerRateLimit(worker, 1)
                worker.rateLimitedQueue.push({
                  kind: 'clip',
                  sceneIndex,
                  key: item.segmentId,
                  retryAfterSec: retryRes.retryAfterSec,
                  message: retryRes.error,
                })
                return
              }
            }
          }

          // Attempt 3: Escalate to Kling Creative ONLY if allowed by provider's margin fallback cap
          const fallbackCapPct = options.maxCreativeFallbackSharePct
          const projectedShare = Math.round(
            ((worker.telemetry.creativeFallbacksUsed + 1) /
              Math.max(worker.totalClipsAttempted ?? 1, 3)) *
              100
          )
          const allowedByCap =
            fallbackCapPct === undefined || fallbackCapPct >= 100 || projectedShare <= fallbackCapPct

          if (options.creativeClipPolicyFallback && retryRes.policyBlocked && allowedByCap) {
            const creativeRes = await callSegmentClipStep({
              baseUrl,
              userId,
              projectId,
              sceneId,
              sceneIndex,
              segment: item.seg,
              beat: item.beat,
              mode: 'creative',
              options,
            })
            if (creativeRes.ok) {
              worker.telemetry.clipsGenerated += 1
              worker.telemetry.creativeFallbacksUsed += 1
            } else {
              worker.telemetry.errors.push(
                `Scene ${sceneIndex + 1} Clip (${item.segmentId}): ${creativeRes.error || 'Creative clip failed'}`
              )
            }
          } else {
            worker.telemetry.errors.push(
              `Scene ${sceneIndex + 1} Clip (${item.segmentId}): ${retryRes.error || 'Policy blocked'}${
                !allowedByCap ? ` (Creative fallback cap ${fallbackCapPct}% reached)` : ''
              }`
            )
          }
          return
        }

        worker.telemetry.errors.push(
          `Scene ${sceneIndex + 1} Clip (${item.segmentId}): ${res.error || 'Clip generation failed'}`
        )
      }

      if (currentWave.length > 1) {
        await Promise.all(currentWave.map((item) => runOneShotInWave(item)))
      } else {
        await runOneShotInWave(currentWave[0]!)
      }

      worker.processedClipIds[sceneId] = Array.from(processedSet)
      worker.clipCursor = processedSet.size
      worker.inFlightAt = null
      worker.lastSubtitle = `Scene ${sceneIndex + 1} processed ${processedSet.size}/${allSegments.length} clip(s) (wave of ${currentWave.length})`
      await saveWorkerState(jobId, worker)
      await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })

      if (hitBudgetCap) {
        return completeWorkerJob(jobId, userId, projectId, worker)
      }

      return {
        done: false,
        retryInMs: worker.isSequentialMode ? 15_000 : undefined,
        reason: 'clip_step',
      }
    }

    // =========================================================================
    // STAGE 3: SCENES (Parallel Cloud Run per-scene MP4 renders)
    // =========================================================================
    if (worker.stage === 'scenes') {
      if (worker.sceneCursor >= options.selectedSceneIndices.length) {
        worker.telemetry.scenesCompleted = options.selectedSceneIndices.length
        const nextStage = advanceToNextStage(worker)
        worker.inFlightAt = null
        await saveWorkerState(jobId, worker)
        if (nextStage === 'done') {
          return completeWorkerJob(jobId, userId, projectId, worker)
        }
        await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
        return { done: false, reason: 'stage_advanced' }
      }

      const waveSize = worker.isSequentialMode
        ? 1
        : Math.max(1, Math.min(4, options.concurrency ?? 2))
      const batchIndices = options.selectedSceneIndices.slice(
        worker.sceneCursor,
        worker.sceneCursor + waveSize
      )
      const project = projectForBudget ?? (await Project.findByPk(projectId))
      const vp = (project?.metadata as Record<string, any>)?.visionPhase || {}
      const scenes = resolveStoryboardScenes({
        script: vp.script,
        visionPhaseScenes: vp.scenes,
      })

      await Promise.all(
        batchIndices.map(async (sceneIndex) => {
          const scene = scenes[sceneIndex]
          const sceneId = String(scene?.id || scene?.sceneId || `scene-${sceneIndex}`)
          const prod = vp?.production?.scenes?.[sceneId] ?? scene?.productionData ?? {}
          if (options.missingOnly && prod?.renderedSceneUrl) {
            return
          }
          const segments: any[] = Array.isArray(prod?.segments) ? prod.segments : []
          const res = await callSceneRenderStep({
            baseUrl,
            userId,
            projectId,
            sceneId,
            sceneIndex,
            segments,
            options,
          })
          if (res.ok) {
            worker.telemetry.scenesRendered += 1
          } else if (res.error) {
            worker.telemetry.errors.push(`Scene ${sceneIndex + 1} Render: ${res.error}`)
          }
        })
      )

      worker.sceneCursor += batchIndices.length
      worker.telemetry.scenesCompleted = Math.max(
        worker.telemetry.scenesCompleted,
        worker.sceneCursor
      )
      worker.inFlightAt = null
      worker.lastSubtitle = `Rendered ${worker.sceneCursor}/${options.selectedSceneIndices.length} scene MP4(s)`
      await saveWorkerState(jobId, worker)
      await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
      return { done: false, reason: 'scenes_step' }
    }

    // =========================================================================
    // STAGE 4: MASTER (Final Cut / Animatic Master Assembly + Screening Room /s/ Link)
    // =========================================================================
    if (worker.stage === 'master') {
      const project = projectForBudget ?? (await Project.findByPk(projectId))
      if (project) {
        const md = (project.metadata || {}) as Record<string, any>
        const streams: any[] = Array.isArray(md.productionStreams) ? md.productionStreams : []
        const existingMaster = streams.find(
          (s) => s?.language === options.language && (s?.mp4Url || s?.downloadUrl)
        )
        if (existingMaster?.mp4Url || existingMaster?.downloadUrl) {
          worker.telemetry.masterStreamUrl = existingMaster.mp4Url || existingMaster.downloadUrl
        } else if (!worker.orderedStages.includes('clips')) {
          // Animatic / Express Cinema assembly via Cloud Run
          try {
            const { enqueueProjectCinemaRender } = await import(
              '@/lib/export/expressCinemaPipeline'
            )
            const vpMaster = (md.visionPhase || {}) as Record<string, any>
            const masterScenes = resolveStoryboardScenes({
              script: vpMaster.script,
              visionPhaseScenes: vpMaster.scenes,
            }) as Record<string, unknown>[]
            if (masterScenes.length > 0) {
              const queued = await enqueueProjectCinemaRender({
                projectId,
                userId,
                projectTitle: project.title,
                language: options.language,
                resolution: options.quality === 'final' ? '4K' : '1080p',
                scenes: masterScenes,
              })
              if (queued.ok && 'downloadUrl' in queued && typeof queued.downloadUrl === 'string') {
                worker.telemetry.masterStreamUrl = queued.downloadUrl
              }
            }
          } catch (masterErr) {
            console.warn('[productionAgentWorker] Master animatic enqueue warning:', masterErr)
          }
        }
      }

      if (options.mintScreeningLink !== false) {
        const screeningUrl = await callMintScreeningRoomStep({
          baseUrl,
          userId,
          projectId,
          stage: 'master',
          language: options.language,
        })
        if (screeningUrl) {
          worker.telemetry.screeningUrl = screeningUrl
        }
      }

      const nextStage = advanceToNextStage(worker)
      worker.inFlightAt = null
      worker.lastSubtitle = worker.telemetry.screeningUrl
        ? 'Master assembled & Screening Room link ready'
        : 'Master stage complete'
      await saveWorkerState(jobId, worker)
      if (nextStage === 'done') {
        return completeWorkerJob(jobId, userId, projectId, worker)
      }
      await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
      return { done: false, reason: 'master_step' }
    }

    // =========================================================================
    // STAGE 4b: LOCALIZE (Hybrid Multilanguage Stream Build or Audio-Only)
    // =========================================================================
    if (worker.stage === 'localize') {
      const project = projectForBudget ?? (await Project.findByPk(projectId))
      const md = ((project?.metadata || {}) as Record<string, any>)
      const { resolveProjectMasterLanguage, isMasterStreamLanguage } = await import(
        '@/lib/scene/languageClipVersions'
      )
      const masterLang = options.language || resolveProjectMasterLanguage(md)
      const extraLangs = (options.targetLanguages || []).filter(
        (l) => l && !isMasterStreamLanguage(l, masterLang)
      )
      const langCursor = worker.localizeLangCursor ?? 0

      if (langCursor >= extraLangs.length) {
        const nextStage = advanceToNextStage(worker)
        worker.inFlightAt = null
        await saveWorkerState(jobId, worker)
        if (nextStage === 'done') {
          return completeWorkerJob(jobId, userId, projectId, worker)
        }
        await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
        return { done: false, reason: 'stage_advanced' }
      }

      // If Full Motion clips are present, dispatch the durable 15s Hybrid Multilanguage Stream Worker
      // across ALL target languages concurrently (Regenerate on-camera dialogue + Dub V.O./action)!
      const vpLoc = (md.visionPhase || {}) as Record<string, any>
      const prodScenes = (vpLoc.production?.scenes || {}) as Record<string, any>
      const hasFullMotionClips = Object.values(prodScenes).some(
        (p: any) => Array.isArray(p?.segments) && p.segments.some((s: any) => Boolean(s?.activeAssetUrl))
      )

      if (hasFullMotionClips && langCursor === 0) {
        try {
          const { buildMultilanguagePlan } = await import('@/lib/streams/hybridShotClassifier')
          const { startMultilanguageStreamJob } = await import(
            '@/lib/jobs/multilanguageStreamWorker'
          )
          const locScenes = resolveStoryboardScenes({
            script: vpLoc.script,
            visionPhaseScenes: vpLoc.scenes,
          }) as Array<Record<string, unknown>>
          const hybridPlan = buildMultilanguagePlan({
            projectMetadata: md,
            scenes: locScenes,
            sceneProductions: prodScenes,
            targetLanguages: extraLangs,
            preset: 'hybrid_cinema',
            includeSignageRegen: false,
            resolutionPolicy: 'match_master',
            missingOnly: options.missingOnly !== false,
            concurrency: options.concurrency ?? 4,
            sceneIndices: options.selectedSceneIndices,
          })
          if (hybridPlan.targetLanguages.length > 0) {
            await startMultilanguageStreamJob({
              userId,
              projectId,
              plan: hybridPlan,
            })
            worker.telemetry.localizedLanguages = Array.from(
              new Set([...(worker.telemetry.localizedLanguages || []), ...hybridPlan.targetLanguages])
            )
            worker.localizeLangCursor = extraLangs.length
            worker.inFlightAt = null
            worker.lastSubtitle = `Dispatched 15s Hybrid Multilanguage Stream build for ${hybridPlan.targetLanguages.map((l) => l.toUpperCase()).join(', ')}`
            await saveWorkerState(jobId, worker)
            await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
            return { done: false, reason: 'hybrid_localize_dispatched' }
          }
        } catch (hybridErr) {
          console.warn(
            '[productionAgentWorker] Hybrid multilanguage dispatch fell back to audio-only:',
            hybridErr instanceof Error ? hybridErr.message : hybridErr
          )
        }
      }

      const targetLang = extraLangs[langCursor]!
      for (const sceneIndex of options.selectedSceneIndices) {
        const res = await callSceneAudioStep({
          baseUrl,
          userId,
          projectId,
          sceneIndex,
          options,
          languageOverride: targetLang,
        })
        worker.telemetry.audioTracksGenerated += res.count
        for (const f of res.failedItems) {
          worker.telemetry.errors.push(
            `Scene ${sceneIndex + 1} Localize (${targetLang}): ${f.message}`
          )
        }
      }
      worker.telemetry.localizedLanguages = Array.from(
        new Set([...(worker.telemetry.localizedLanguages || []), targetLang])
      )
      worker.localizeLangCursor = langCursor + 1
      worker.inFlightAt = null
      worker.lastSubtitle = `Localized audio tracks for ${targetLang.toUpperCase()}`
      await saveWorkerState(jobId, worker)
      await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
      return { done: false, reason: 'localize_step' }
    }

    // =========================================================================
    // STAGE 5: PROMO (Autonomous Promotional Trailer Cut Plan)
    // =========================================================================
    if (worker.stage === 'promo') {
      const promoRes = await callPromoPlanStep({
        baseUrl,
        userId,
        projectId,
        language: options.language,
      })
      if (promoRes.promoUrl) {
        worker.telemetry.promoStreamUrl = promoRes.promoUrl
      } else if (!promoRes.ok && promoRes.error) {
        worker.telemetry.errors.push(`Promo Trailer: ${promoRes.error}`)
      }

      const nextStage = advanceToNextStage(worker)
      worker.inFlightAt = null
      worker.lastSubtitle = 'Promotional trailer stage complete'
      await saveWorkerState(jobId, worker)
      if (nextStage === 'done') {
        return completeWorkerJob(jobId, userId, projectId, worker)
      }
      await updateGenerationJob(jobId, { progress: computeJobProgress(worker, options) })
      return { done: false, reason: 'promo_step' }
    }

    return completeWorkerJob(jobId, userId, projectId, worker)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Production Agent step failed'
    return failWorkerJob(jobId, userId, projectId, message)
  }
}

export { getSceneBeats, beatFrameSlotKey }

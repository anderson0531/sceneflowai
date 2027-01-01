/**
 * Durable Server-Side Hybrid Multilanguage Stream Worker.
 *
 * Executes an approved `MultilanguagePlan` autonomously across serverless step
 * boundaries (driven by Inngest `processMultilanguageStream` with an HTTP `after()`
 * fallback when Inngest isn't configured), backed by Postgres `GenerationJob`
 * (`job_type: 'multilanguage_stream'`).
 *
 * 5-Stage Pipeline:
 *   Stage 0 (`stems`)         — Deduplicated Demucs background stems for unique dubbed speech shots (up to 6 concurrent).
 *   Stage 1 (`translate`)     — Scene-batched structured JSON translation across all target languages × scenes.
 *   Stage 2 (`generate`)      — Parallel Fork:
 *                                 (A) Dub TTS (skipping regenerated lines) + localized narration cues + automatic
 *                                     15s `resolveHybridDubTiming` alignment (≤1.15× audio cap, ≥0.85× video floor).
 *                                 (B) Cross-language / cross-scene 15s Omni clip regen waves matching Master
 *                                     resolution by default, with adaptive concurrency & HTTP 429 cooldowns.
 *   Stage 3 (`render_scenes`) — Up to 6 concurrent Cloud Run scene MP4 renders using `buildCanonicalSceneRenderSpec`
 *                               (zero dual-voice echo, preserved trims, localized narration cues).
 *   Stage 4 (`final_cut`)     — Per-language Final Cut Master stitch on Cloud Run (`forceCloudRun: true`),
 *                               `ProjectStream` registration, and user completion notification.
 */

import '@/models'
import { after } from 'next/server'
import GenerationJob from '@/models/GenerationJob'
import Project from '@/models/Project'
import {
  createGenerationJob,
  notifyUser,
  patchGenerationJobPayload,
  updateGenerationJob,
} from '@/lib/jobs/jobService'
import { isInngestDispatchConfigured } from '@/lib/jobs/inngestDispatch'
import { resolveInternalStepOrigins } from '@/lib/jobs/resolveInternalStepOrigins'
import { inngest } from '@/inngest/client'
import { getAppBaseUrl } from '@/lib/email/resendClient'
import { resolveStoryboardScenes } from '@/lib/storyboard/resolveStoryboardScenes'
import { ensureLanguageStreamTranslations } from '@/lib/storyboard/playerTranslations.server'
import { generateSceneAudio, applyAudioAssetsToScene } from '@/lib/sceneGeneration/generateAudio'
import {
  applySceneNarrationCues,
  getSceneNarrationCues,
} from '@/lib/script/sceneNarrationCues'
import { synthesizeCuesForLanguages } from '@/lib/audio/narrationCueServerService'
import { getSceneBeats } from '@/lib/script/beatMigration'
import {
  DEFAULT_BLUEPRINT_GEMINI_VOICE,
  DEFAULT_BLUEPRINT_GEMINI_VOICE_LABEL,
} from '@/lib/tts/blueprintTtsConstants'
import {
  applyGeneratedClipTake,
  normalizeStreamLanguage,
} from '@/lib/scene/languageClipVersions'
import {
  clampDubAudioPlaybackRate,
  resolveHybridDubTiming,
} from '@/lib/scene/languageShotLocalize'
import { buildCanonicalSceneRenderSpec } from '@/lib/streams/buildCanonicalSceneRenderSpec'
import {
  computeSourceHash,
  enqueueStemSeparationJob,
  getStemJobStatus,
} from '@/lib/audio/stemJobs'
import { getJobStatusAsync } from '@/lib/render/jobStatusStore'
import { getLanguageName } from '@/constants/languages'
import {
  buildMultilanguageTaskKey,
  planMultilanguageRegenWaves,
  type MultilanguageRegenTask,
} from '@/lib/production/multilanguageWaveScheduler'
import type { MultilanguagePlan } from '@/lib/streams/hybridShotClassifier'
import type {
  SceneProductionData,
  SceneSegment,
  SceneSegmentTake,
} from '@/components/vision/scene-production/types'
import { MAX_CONCURRENT_SCENE_RENDERS_PER_PROJECT } from '@/lib/jobs/sceneRenderJob'
import { findDialogueAudioForLine } from '@/components/vision/scene-production/audioTrackBuilder'

export type MultilanguageStreamStage =
  | 'stems'
  | 'translate'
  | 'generate'
  | 'render_scenes'
  | 'final_cut'
  | 'done'

export interface TrackedStemRun {
  segmentId: string
  sceneId: string
  sourceHash: string
  jobId: string
  status: 'processing' | 'complete' | 'failed'
}

export interface TrackedSceneRenderRun {
  key: string
  language: string
  sceneIndex: number
  sceneId: string
  sceneNumber: number
  renderJobId: string
  status: 'processing' | 'completed' | 'failed'
  downloadUrl?: string
  error?: string
}

export interface TrackedFinalCutRun {
  language: string
  renderJobId: string
  status: 'processing' | 'completed' | 'failed'
  downloadUrl?: string
  error?: string
}

export interface MultilanguageStreamWorkerState {
  stage: MultilanguageStreamStage
  inFlightAt: string | null
  nextAttemptAt: string | null
  activeConcurrency: number
  stemsEnqueued: boolean
  stemPollAttempts: number
  trackedStems: TrackedStemRun[]
  translatedLanguages: string[]
  dubAudioDoneKeys: string[] // "${language}::${sceneIndex}"
  processedRegenTaskKeys: string[]
  sceneRenders: Record<string, TrackedSceneRenderRun>
  sceneRenderPollAttempts: number
  finalCuts: Record<string, TrackedFinalCutRun>
  finalCutPollAttempts: number
  telemetry: {
    stemsCompleted: number
    scenesTranslated: number
    dubAudioLinesGenerated: number
    clipsRegenerated: number
    clipsFailed: number
    scenesRendered: number
    streamsCompleted: number
    streamUrlsByLanguage: Record<string, string>
    errors: string[]
  }
  lastSubtitle: string
}

export interface MultilanguageStreamStepOutcome {
  done: boolean
  retryInMs?: number
  reason?: string
  error?: string
  stage?: MultilanguageStreamStage
  progress?: number
}

const LEASE_TTL_MS = 180_000
const MAX_STEM_POLL_ATTEMPTS = 24
const MAX_RENDER_POLL_ATTEMPTS = 45
const MAX_FINAL_CUT_POLL_ATTEMPTS = 45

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

export function createInitialMultilanguageWorkerState(
  plan: MultilanguagePlan
): MultilanguageStreamWorkerState {
  const needsStems = plan.totals.uniqueDemucsStemsNeeded > 0
  return {
    stage: needsStems ? 'stems' : 'translate',
    inFlightAt: null,
    nextAttemptAt: null,
    activeConcurrency: Math.max(1, Math.min(8, plan.concurrency || 4)),
    stemsEnqueued: false,
    stemPollAttempts: 0,
    trackedStems: [],
    translatedLanguages: [],
    dubAudioDoneKeys: [],
    processedRegenTaskKeys: [],
    sceneRenders: {},
    sceneRenderPollAttempts: 0,
    finalCuts: {},
    finalCutPollAttempts: 0,
    telemetry: {
      stemsCompleted: 0,
      scenesTranslated: 0,
      dubAudioLinesGenerated: 0,
      clipsRegenerated: 0,
      clipsFailed: 0,
      scenesRendered: 0,
      streamsCompleted: 0,
      streamUrlsByLanguage: {},
      errors: [],
    },
    lastSubtitle: needsStems
      ? `Preparing background audio stems for ${plan.totals.uniqueDemucsStemsNeeded} dubbed shot(s)`
      : `Translating ${plan.scenes.length} scene(s) into ${plan.targetLanguages.length} language(s)`,
  }
}

export function computeMultilanguageJobProgress(
  worker: MultilanguageStreamWorkerState,
  plan: MultilanguagePlan
): number {
  if (worker.stage === 'done') return 100
  const langsCount = Math.max(1, plan.targetLanguages.length)
  const scenesCount = Math.max(1, plan.scenes.length)

  if (worker.stage === 'stems') {
    const total = Math.max(1, plan.totals.uniqueDemucsStemsNeeded)
    return Math.min(10, Math.round((worker.telemetry.stemsCompleted / total) * 10))
  }
  if (worker.stage === 'translate') {
    const ratio = worker.translatedLanguages.length / langsCount
    return Math.min(20, 10 + Math.round(ratio * 10))
  }
  if (worker.stage === 'generate') {
    const totalAudioUnits = langsCount * scenesCount
    const audioRatio = Math.min(1, worker.dubAudioDoneKeys.length / Math.max(1, totalAudioUnits))
    const totalClips = Math.max(1, plan.totals.pendingVideoGenerations)
    const clipRatio =
      plan.totals.pendingVideoGenerations === 0
        ? 1
        : Math.min(1, worker.processedRegenTaskKeys.length / totalClips)
    const combined = plan.totals.pendingVideoGenerations > 0 ? audioRatio * 0.25 + clipRatio * 0.75 : audioRatio
    return Math.min(72, 20 + Math.round(combined * 52))
  }
  if (worker.stage === 'render_scenes') {
    const totalSceneRenders = langsCount * scenesCount
    const completed = Object.values(worker.sceneRenders).filter(
      (r) => r.status === 'completed' || r.status === 'failed'
    ).length
    return Math.min(90, 72 + Math.round((completed / Math.max(1, totalSceneRenders)) * 18))
  }
  if (worker.stage === 'final_cut') {
    const completed = Object.values(worker.finalCuts).filter(
      (r) => r.status === 'completed' || r.status === 'failed'
    ).length
    return Math.min(99, 90 + Math.round((completed / langsCount) * 9))
  }
  return 99
}

/**
 * Persist the user-approved Hybrid Multilanguage Plan (`method: 'regenerate' | 'double'`
 * + signage overrides + 1.15× capped audio defaults) into each scene's `mixerSettingsByLanguage`.
 */
export function applyApprovedPlanToMetadata(
  metadata: Record<string, any>,
  plan: MultilanguagePlan
): Record<string, any> {
  const visionPhase = { ...(metadata.visionPhase || {}) }
  const production = { ...(visionPhase.production || {}) }
  const prodScenes: Record<string, SceneProductionData> = { ...(production.scenes || {}) }

  for (const scenePlan of plan.scenes) {
    const existingProd = prodScenes[scenePlan.sceneId]
    if (!existingProd) continue
    const mixerByLang = { ...(existingProd.mixerSettingsByLanguage || {}) }

    for (const lang of plan.targetLanguages) {
      const prevLangMixer = mixerByLang[lang] || {}
      const nextShotConfigs = { ...(prevLangMixer.languageShotConfigs || {}) }
      for (const shot of scenePlan.shots) {
        const prevShot = nextShotConfigs[shot.segmentId] || {}
        nextShotConfigs[shot.segmentId] = {
          ...prevShot,
          method: shot.method,
          ...(shot.signageTextOverride ? { signageText: shot.signageTextOverride } : {}),
        }
      }
      mixerByLang[lang] = {
        ...prevLangMixer,
        preserveBackgroundStem: prevLangMixer.preserveBackgroundStem !== false,
        includeSpeechStem: false,
        languageShotConfigs: nextShotConfigs,
      }
    }

    prodScenes[scenePlan.sceneId] = {
      ...existingProd,
      mixerSettingsByLanguage: mixerByLang,
    }
  }

  production.scenes = prodScenes
  visionPhase.production = production
  return {
    ...metadata,
    visionPhase,
  }
}

export function buildPendingRegenTasksFromPlan(plan: MultilanguagePlan): MultilanguageRegenTask[] {
  const tasks: MultilanguageRegenTask[] = []
  for (const scenePlan of plan.scenes) {
    for (const shot of scenePlan.shots) {
      if (shot.method !== 'regenerate') continue
      for (const lang of plan.targetLanguages) {
        if (plan.missingOnly && shot.hasExistingRegenByLanguage[lang]) {
          continue
        }
        tasks.push({
          taskKey: buildMultilanguageTaskKey(lang, scenePlan.sceneId, shot.segmentId),
          language: lang,
          sceneIndex: scenePlan.sceneIndex,
          sceneId: scenePlan.sceneId,
          sceneNumber: scenePlan.sceneNumber,
          segmentId: shot.segmentId,
          beatId: shot.beatId,
          shotNumber: shot.shotNumber,
          targetResolution: shot.targetResolution,
          durationSeconds: Math.min(15, Math.max(4, Math.round(shot.masterDurationSec || 15))),
          signageTextOverride: shot.signageTextOverride,
        })
      }
    }
  }
  return tasks
}

function isLeaseHeld(worker: MultilanguageStreamWorkerState, now = Date.now()): boolean {
  if (!worker.inFlightAt) return false
  const started = Date.parse(worker.inFlightAt)
  return Number.isFinite(started) && now - started < LEASE_TTL_MS
}

async function saveWorkerState(
  jobId: string,
  worker: MultilanguageStreamWorkerState,
  plan: MultilanguagePlan
): Promise<void> {
  await patchGenerationJobPayload(jobId, { _worker: worker })
  await updateGenerationJob(jobId, {
    status: worker.stage === 'done' ? 'completed' : 'processing',
    progress: computeMultilanguageJobProgress(worker, plan),
  })
}

async function completeWorkerJob(
  jobId: string,
  userId: string,
  projectId: string,
  worker: MultilanguageStreamWorkerState,
  plan: MultilanguagePlan
): Promise<MultilanguageStreamStepOutcome> {
  worker.stage = 'done'
  worker.inFlightAt = null
  worker.lastSubtitle = `Completed ${worker.telemetry.streamsCompleted}/${plan.targetLanguages.length} language stream(s)`
  await patchGenerationJobPayload(jobId, { _worker: worker })
  await updateGenerationJob(jobId, {
    status: 'completed',
    progress: 100,
    result: {
      masterLanguage: plan.masterLanguage,
      targetLanguages: plan.targetLanguages,
      streamUrlsByLanguage: worker.telemetry.streamUrlsByLanguage,
      telemetry: worker.telemetry,
    },
    error: null,
  })
  await notifyUser({
    userId,
    projectId,
    jobId,
    type: 'job_completed',
    title: 'Multilanguage Streams Ready',
    message: `Finished building ${worker.telemetry.streamsCompleted} localized stream(s) (${plan.targetLanguages.map((l) => l.toUpperCase()).join(', ')}).`,
    metadata: {
      targetLanguages: plan.targetLanguages,
      streamUrlsByLanguage: worker.telemetry.streamUrlsByLanguage,
    },
  })
  return { done: true, stage: 'done', progress: 100, reason: 'completed' }
}

async function failWorkerJob(
  jobId: string,
  userId: string,
  projectId: string,
  error: string
): Promise<MultilanguageStreamStepOutcome> {
  await updateGenerationJob(jobId, {
    status: 'failed',
    progress: 100,
    error,
  })
  await notifyUser({
    userId,
    projectId,
    jobId,
    type: 'job_failed',
    title: 'Multilanguage Stream Build Failed',
    message: error,
  })
  return { done: true, error, reason: 'failed' }
}

function resolveProjectScenesAndProd(project: Project): {
  metadata: Record<string, any>
  visionPhase: Record<string, any>
  scenes: Array<Record<string, any>>
  prodScenes: Record<string, SceneProductionData>
} {
  const metadata = (project.metadata || {}) as Record<string, any>
  const visionPhase = (metadata.visionPhase || {}) as Record<string, any>
  const scenes = resolveStoryboardScenes({
    script: visionPhase.script,
    visionPhaseScenes: visionPhase.scenes,
  }) as Array<Record<string, any>>
  const prodScenes: Record<string, SceneProductionData> =
    (visionPhase.production?.scenes as Record<string, SceneProductionData> | undefined) ?? {}
  return { metadata, visionPhase, scenes, prodScenes }
}

async function saveProjectMetadata(project: Project, nextMetadata: Record<string, any>): Promise<void> {
  project.metadata = nextMetadata
  project.changed('metadata', true)
  await project.save()
}

/**
 * Execute ONE bounded step of a durable `multilanguage_stream` job.
 * Safe to invoke repeatedly from Inngest or HTTP step ticks.
 */
export async function runMultilanguageStreamStep(
  jobId: string
): Promise<MultilanguageStreamStepOutcome> {
  const job = await GenerationJob.findByPk(jobId)
  if (!job) {
    return { done: true, error: 'Multilanguage job not found' }
  }
  if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
    return { done: true, reason: `terminal_${job.status}` }
  }

  const payload = (job.payload || {}) as Record<string, unknown>
  const plan = payload.plan as MultilanguagePlan | undefined
  if (!plan || !Array.isArray(plan.targetLanguages) || plan.targetLanguages.length === 0) {
    return failWorkerJob(jobId, job.user_id, job.project_id, 'Missing multilanguage plan payload')
  }

  const worker: MultilanguageStreamWorkerState =
    (payload._worker as MultilanguageStreamWorkerState | undefined) ??
    createInitialMultilanguageWorkerState(plan)

  if (isLeaseHeld(worker)) {
    return { done: false, retryInMs: 4_000, reason: 'lease_held', stage: worker.stage }
  }

  const now = Date.now()
  if (worker.nextAttemptAt) {
    const waitMs = Math.max(0, Date.parse(worker.nextAttemptAt) - now)
    if (waitMs > 500) {
      return { done: false, retryInMs: waitMs, reason: 'cooldown', stage: worker.stage }
    }
    worker.nextAttemptAt = null
  }

  worker.inFlightAt = new Date().toISOString()
  await patchGenerationJobPayload(jobId, { _worker: worker })

  const baseUrl = resolveWorkerBaseUrl()
  const userId = job.user_id
  const projectId = job.project_id

  try {
    const project = await Project.findByPk(projectId)
    if (!project) {
      return failWorkerJob(jobId, userId, projectId, 'Project not found')
    }

    // =========================================================================
    // STAGE 0: PARALLEL DEMUCS BACKGROUND STEMS (Unique Dubbed Speech Shots)
    // =========================================================================
    if (worker.stage === 'stems') {
      const { prodScenes } = resolveProjectScenesAndProd(project)

      if (!worker.stemsEnqueued) {
        const stemCandidates: Array<{
          sceneId: string
          segment: SceneSegment
          sourceUrl: string
          sourceHash: string
        }> = []
        const seenHashes = new Set<string>()

        for (const scenePlan of plan.scenes) {
          const prod = prodScenes[scenePlan.sceneId]
          const segs = Array.isArray(prod?.segments) ? prod.segments : []
          const segById = new Map(segs.map((s) => [s.segmentId, s]))
          for (const shot of scenePlan.shots) {
            if (!shot.needsDemucsStem) continue
            const seg = segById.get(shot.segmentId)
            const sourceUrl = seg?.activeAssetUrl?.trim()
            if (!seg || !sourceUrl) continue
            const hash = computeSourceHash(sourceUrl)
            if (seenHashes.has(hash)) continue
            seenHashes.add(hash)
            stemCandidates.push({
              sceneId: scenePlan.sceneId,
              segment: seg,
              sourceUrl,
              sourceHash: hash,
            })
          }
        }

        // Enqueue up to 6 concurrent Demucs Cloud Run stem jobs
        for (let i = 0; i < stemCandidates.length; i += 6) {
          const slice = stemCandidates.slice(i, i + 6)
          const results = await Promise.allSettled(
            slice.map((c) =>
              enqueueStemSeparationJob({
                projectId,
                sceneId: c.sceneId,
                segmentId: c.segment.segmentId,
                sourceAudioUrl: c.sourceUrl,
                sourceHash: c.sourceHash,
                takeId: c.segment.currentTakeId,
                userId,
              })
            )
          )
          results.forEach((res, idx) => {
            const c = slice[idx]!
            if (res.status === 'fulfilled') {
              worker.trackedStems.push({
                segmentId: c.segment.segmentId,
                sceneId: c.sceneId,
                sourceHash: res.value.sourceHash,
                jobId: res.value.jobId,
                status: 'processing',
              })
            } else {
              worker.telemetry.errors.push(
                `Stem separation skipped for ${c.segment.segmentId}: ${res.reason instanceof Error ? res.reason.message : String(res.reason)}`
              )
            }
          })
        }

        worker.stemsEnqueued = true
        if (worker.trackedStems.length === 0) {
          worker.stage = 'translate'
          worker.lastSubtitle = 'Starting scene-batched translations'
        } else {
          worker.lastSubtitle = `Separating background stems (${worker.trackedStems.length} shot(s))`
        }
        worker.inFlightAt = null
        await saveWorkerState(jobId, worker, plan)
        return {
          done: false,
          retryInMs: worker.stage === 'stems' ? 8_000 : 500,
          stage: worker.stage,
          reason: 'stems_enqueued',
        }
      }

      // Poll active Demucs stem jobs
      let stillProcessing = 0
      await Promise.all(
        worker.trackedStems.map(async (item) => {
          if (item.status !== 'processing') return
          const st = await getStemJobStatus(item.jobId)
          if (st?.status === 'COMPLETED') {
            item.status = 'complete'
            worker.telemetry.stemsCompleted += 1
          } else if (st?.status === 'FAILED') {
            item.status = 'failed'
            worker.telemetry.errors.push(`Stem separation failed for ${item.segmentId}: ${st.error || 'unknown'}`)
          } else {
            stillProcessing += 1
          }
        })
      )
      worker.stemPollAttempts += 1

      if (stillProcessing === 0 || worker.stemPollAttempts >= MAX_STEM_POLL_ATTEMPTS) {
        worker.stage = 'translate'
        worker.lastSubtitle = `Translating ${plan.scenes.length} scene(s) across ${plan.targetLanguages.length} language(s)`
        worker.inFlightAt = null
        await saveWorkerState(jobId, worker, plan)
        return { done: false, stage: 'translate', reason: 'stems_complete' }
      }

      worker.inFlightAt = null
      worker.lastSubtitle = `Separating background stems (${worker.telemetry.stemsCompleted}/${worker.trackedStems.length})`
      await saveWorkerState(jobId, worker, plan)
      return { done: false, retryInMs: 8_000, stage: 'stems', reason: 'stems_polling' }
    }

    // =========================================================================
    // STAGE 1: CONCURRENT SCENE-BATCHED TRANSLATIONS (1 LLM Call / Scene / Lang)
    // =========================================================================
    if (worker.stage === 'translate') {
      const { metadata, scenes } = resolveProjectScenesAndProd(project)
      const pendingLangs = plan.targetLanguages.filter(
        (lang) => !worker.translatedLanguages.includes(lang)
      )

      if (pendingLangs.length === 0) {
        worker.stage = 'generate'
        worker.lastSubtitle = 'Launching parallel clip regeneration & dub audio synthesis'
        worker.inFlightAt = null
        await saveWorkerState(jobId, worker, plan)
        return { done: false, stage: 'generate', reason: 'translate_complete' }
      }

      // Build methodByLineIdByScene so translation knows regenerate vs dub timing headroom
      const methodByLineIdByScene: Record<number, Record<string, 'regenerate' | 'double'>> = {}
      for (const scenePlan of plan.scenes) {
        const lineMap: Record<string, 'regenerate' | 'double'> = {}
        for (const shot of scenePlan.shots) {
          for (const lid of shot.dialogueLineIds) {
            lineMap[lid] = shot.method
          }
        }
        methodByLineIdByScene[scenePlan.sceneIndex] = lineMap
      }

      const sceneIndices = plan.scenes.map((s) => s.sceneIndex)
      const langBatch = pendingLangs.slice(0, 3) // Translate up to 3 languages concurrently per step

      await Promise.all(
        langBatch.map(async (lang) => {
          await ensureLanguageStreamTranslations(project as any, scenes, lang, sceneIndices, {
            sourceLanguage: plan.masterLanguage,
            methodByLineIdByScene,
          })
          worker.translatedLanguages.push(lang)
          worker.telemetry.scenesTranslated += sceneIndices.length
        })
      )

      await saveProjectMetadata(project, metadata)

      const remaining = plan.targetLanguages.filter(
        (lang) => !worker.translatedLanguages.includes(lang)
      )
      if (remaining.length === 0) {
        worker.stage = 'generate'
        worker.lastSubtitle = 'Translations ready — launching parallel clip regen & dub TTS'
      } else {
        worker.lastSubtitle = `Translated ${worker.translatedLanguages.length}/${plan.targetLanguages.length} language(s)`
      }
      worker.inFlightAt = null
      await saveWorkerState(jobId, worker, plan)
      return { done: false, stage: worker.stage, reason: 'translate_batch' }
    }

    // =========================================================================
    // STAGE 2: PARALLEL FORK — DUB TTS + TIMING ALIGNMENT  ||  15s OMNI REGEN WAVES
    // =========================================================================
    if (worker.stage === 'generate') {
      const { metadata, visionPhase, scenes, prodScenes } = resolveProjectScenesAndProd(project)
      const characters = Array.isArray(visionPhase.characters) ? visionPhase.characters : []
      const narrationVoice = visionPhase.narrationVoice || {
        provider: 'google',
        voiceId: DEFAULT_BLUEPRINT_GEMINI_VOICE,
        voiceName: DEFAULT_BLUEPRINT_GEMINI_VOICE_LABEL,
      }

      // Branch A: Next batch of pending (language, scene) Dub TTS synthesis (skipping regenerated lines!)
      const pendingAudioPairs: Array<{ language: string; scenePlan: MultilanguagePlan['scenes'][number] }> = []
      for (const lang of plan.targetLanguages) {
        for (const scenePlan of plan.scenes) {
          const key = `${lang}::${scenePlan.sceneIndex}`
          if (!worker.dubAudioDoneKeys.includes(key)) {
            pendingAudioPairs.push({ language: lang, scenePlan })
          }
        }
      }

      // Branch B: Next wave of cross-language / cross-scene 15s Omni clip regens
      const allRegenTasks = buildPendingRegenTasksFromPlan(plan)
      const wavePlan = planMultilanguageRegenWaves(allRegenTasks, {
        concurrency: worker.activeConcurrency,
        processedTaskKeys: new Set(worker.processedRegenTaskKeys),
      })
      const nextRegenWave = wavePlan.waves[0] ?? []

      if (pendingAudioPairs.length === 0 && nextRegenWave.length === 0) {
        worker.stage = 'render_scenes'
        worker.lastSubtitle = 'All clips & dub audio ready — starting parallel Cloud Run scene renders'
        worker.inFlightAt = null
        await saveWorkerState(jobId, worker, plan)
        return { done: false, stage: 'render_scenes', reason: 'generate_complete' }
      }

      let rateLimitedRetrySec = 0
      const audioBatch = pendingAudioPairs.slice(0, 3)

      // Run Branch A (Dub TTS + 15s Timing Alignment) and Branch B (Omni Clip Regen Wave) IN PARALLEL!
      const [audioResults, clipResults] = await Promise.all([
        // Branch A
        Promise.all(
          audioBatch.map(async ({ language, scenePlan }) => {
            const scene = scenes[scenePlan.sceneIndex]
            const key = `${language}::${scenePlan.sceneIndex}`
            if (!scene) return { key, generated: 0 }

            // Collect lineIds belonging ONLY to 'regenerate' shots so TTS doesn't waste credits or cause echo!
            const skipLineIds = new Set<string>()
            for (const shot of scenePlan.shots) {
              if (shot.method === 'regenerate') {
                for (const lid of shot.dialogueLineIds) skipLineIds.add(lid)
              }
            }

            const hasAnyDubSpeech =
              scenePlan.dubSpeechCount > 0 || scenePlan.narrationCueCount > 0
            let generated = 0

            if (hasAnyDubSpeech) {
              const storedTranslations = visionPhase.translations?.[language] || {}
              const audioRes = await generateSceneAudio({
                projectId,
                sceneIndex: scenePlan.sceneIndex,
                scene,
                characters,
                narrationVoice,
                language,
                sourceLanguage: plan.masterLanguage,
                skipLineIds,
                storedTranslations,
                includeMusic: false,
                includeSFX: false,
                baseUrl,
                parallelMode: true,
                skipExisting: plan.missingOnly,
              })
              applyAudioAssetsToScene(scene, language, audioRes)
              generated += audioRes.counts.dialogue + audioRes.counts.narration

              // Also synthesize scene narration cues (off-screen narrator lines)
              const existingCues = getSceneNarrationCues(scene)
              if (existingCues.length > 0) {
                try {
                  const updatedCues = await synthesizeCuesForLanguages({
                    cues: existingCues,
                    languages: [language],
                    beats: getSceneBeats(scene),
                    characters,
                    narrationVoice,
                    forceRegenerate: !plan.missingOnly,
                  })
                  Object.assign(scene, applySceneNarrationCues(scene, updatedCues))
                } catch (cueErr) {
                  worker.telemetry.errors.push(
                    `Scene ${scenePlan.sceneNumber} (${language}) narration cue warning: ${cueErr instanceof Error ? cueErr.message : String(cueErr)}`
                  )
                }
              }

              // Automatically apply 15s Hybrid Dub Timing Alignment (expand handle -> 0.85x video -> <=1.15x audio)
              const prod = prodScenes[scenePlan.sceneId]
              if (prod) {
                const mixerByLang = { ...(prod.mixerSettingsByLanguage || {}) }
                const langMixer = { ...(mixerByLang[language] || {}) }
                const shotConfigs = { ...(langMixer.languageShotConfigs || {}) }
                const dialogueClipConfigs = { ...(langMixer.dialogueClipConfigs || {}) }
                const segById = new Map((prod.segments || []).map((s) => [s.segmentId, s]))

                for (const shot of scenePlan.shots) {
                  if (shot.method !== 'double' || !shot.needsDubTts) continue
                  const seg = segById.get(shot.segmentId)
                  const primaryLineId = shot.dialogueLineIds[0]
                  const audioEntry = primaryLineId
                    ? (findDialogueAudioForLine(scene, {
                        language,
                        lineId: primaryLineId,
                        character: shot.speaker,
                      }) as { duration?: number } | null)
                    : null
                  const measuredDubSec =
                    typeof audioEntry?.duration === 'number' && audioEntry.duration > 0
                      ? audioEntry.duration
                      : shot.timingHeadroomByLanguage[language]?.estimatedDubSec ?? 0

                  if (measuredDubSec > 0) {
                    const timing = resolveHybridDubTiming({
                      trimmedPlayableSec: shot.trimmedDurationSec,
                      rawMasterDurationSec: shot.masterDurationSec,
                      dubAudioSec: measuredDubSec,
                      trimInSec: seg?.videoTrimInSec ?? 0,
                    })
                    shotConfigs[shot.segmentId] = {
                      ...(shotConfigs[shot.segmentId] || {}),
                      method: 'double',
                      videoPlaybackRate: timing.videoPlaybackRate,
                    }
                    if (seg && timing.strategy === 'expand_master_handle') {
                      // Store expanded handle metadata on languageShotConfigs / dialogueClipConfigs
                      // while preserving Master trim untouched for other languages.
                    }
                    if (primaryLineId && timing.audioPlaybackRate > 1.005) {
                      const prevClipCfg = dialogueClipConfigs[primaryLineId] || {
                        includeAudio: true,
                        volume: 1,
                      }
                      dialogueClipConfigs[primaryLineId] = {
                        ...prevClipCfg,
                        playbackRate: clampDubAudioPlaybackRate(timing.audioPlaybackRate),
                      }
                    }
                  }
                }

                langMixer.languageShotConfigs = shotConfigs
                langMixer.dialogueClipConfigs = dialogueClipConfigs
                mixerByLang[language] = langMixer
                prod.mixerSettingsByLanguage = mixerByLang
              }
            }

            return { key, generated }
          })
        ),

        // Branch B: Cross-Language / Cross-Scene 15s Omni Clip Regeneration Wave
        Promise.all(
          nextRegenWave.map(async (task) => {
            const prod = prodScenes[task.sceneId]
            const segment = prod?.segments?.find((s) => s.segmentId === task.segmentId)
            const scene = scenes[task.sceneIndex]
            const beats = scene ? getSceneBeats(scene) : []
            const beat = task.beatId ? beats.find((b) => b.beatId === task.beatId) : undefined

            const startFrameUrl =
              segment?.startFrameUrl ||
              segment?.references?.startFrameUrl ||
              beat?.storyboardStartImageUrl ||
              beat?.storyboardImageUrl
            const prompt =
              segment?.userEditedPrompt ||
              segment?.generatedPrompt ||
              beat?.beatDirection?.videoPrompt ||
              beat?.line ||
              beat?.actionDescription ||
              'Cinematic live-action scene'

            try {
              const res = await fetch(
                `${baseUrl}/api/segments/${encodeURIComponent(task.segmentId)}/generate-asset`,
                {
                  method: 'POST',
                  headers: internalHeaders(userId),
                  body: JSON.stringify({
                    projectId,
                    sceneId: task.sceneId,
                    sceneIndex: task.sceneIndex,
                    segmentId: task.segmentId,
                    beatId: task.beatId,
                    prompt,
                    genType: startFrameUrl ? 'I2V' : 'T2V',
                    generationMethod: startFrameUrl ? 'I2V' : 'REF',
                    preferOmni: true,
                    clipLanguage: task.language,
                    resolution: task.targetResolution,
                    duration: task.durationSeconds,
                    ...(startFrameUrl ? { startFrameUrl } : {}),
                    ...(task.signageTextOverride
                      ? { signageText: task.signageTextOverride }
                      : {}),
                  }),
                }
              )

              if (res.status === 429) {
                const retryHeader = Number(res.headers.get('retry-after') || '0')
                const errText = await res.text().catch(() => '')
                return {
                  task,
                  ok: false as const,
                  rateLimited: true as const,
                  retryAfterSec: Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 20,
                  error: errText.slice(0, 180) || 'HTTP 429 rate limited',
                }
              }

              const data = (await res.json().catch(() => ({}))) as Record<string, any>
              if (!res.ok || !data.assetUrl) {
                return {
                  task,
                  ok: false as const,
                  rateLimited: false as const,
                  error: data.error || `Clip generation failed (HTTP ${res.status})`,
                }
              }

              return {
                task,
                ok: true as const,
                assetUrl: String(data.assetUrl),
                durationSec:
                  typeof data.actualDuration === 'number'
                    ? data.actualDuration
                    : task.durationSeconds,
                promptUsed: typeof data.prompt === 'string' ? data.prompt : prompt,
              }
            } catch (err) {
              return {
                task,
                ok: false as const,
                rateLimited: false as const,
                error: err instanceof Error ? err.message : String(err),
              }
            }
          })
        ),
      ])

      // Commit Branch A progress
      for (const aRes of audioResults) {
        if (!worker.dubAudioDoneKeys.includes(aRes.key)) {
          worker.dubAudioDoneKeys.push(aRes.key)
        }
        worker.telemetry.dubAudioLinesGenerated += aRes.generated
      }

      // Commit Branch B generated takes into project segments
      for (const cRes of clipResults) {
        if (cRes.ok) {
          const prod = prodScenes[cRes.task.sceneId]
          if (prod && Array.isArray(prod.segments)) {
            const idx = prod.segments.findIndex((s) => s.segmentId === cRes.task.segmentId)
            if (idx >= 0) {
              const seg = prod.segments[idx]!
              const take: SceneSegmentTake = {
                id: `lang-${cRes.task.language}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                createdAt: new Date().toISOString(),
                assetUrl: cRes.assetUrl,
                status: 'COMPLETE',
                durationSec: cRes.durationSec,
                prompt: cRes.promptUsed,
              }
              const updatedSeg = applyGeneratedClipTake(
                seg,
                take,
                cRes.task.language,
                plan.masterLanguage
              )
              if (updatedSeg) {
                prod.segments[idx] = updatedSeg
              }
            }
          }
          worker.processedRegenTaskKeys.push(cRes.task.taskKey)
          worker.telemetry.clipsRegenerated += 1
        } else if (cRes.rateLimited) {
          // Adaptive step-down: leave task unprocessed for retry after cooldown
          rateLimitedRetrySec = Math.max(rateLimitedRetrySec, cRes.retryAfterSec)
          worker.activeConcurrency = Math.max(1, worker.activeConcurrency - 1)
        } else {
          // Non-retryable clip failure — mark processed so run doesn't stall and log error
          worker.processedRegenTaskKeys.push(cRes.task.taskKey)
          worker.telemetry.clipsFailed += 1
          worker.telemetry.errors.push(
            `Scene ${cRes.task.sceneNumber} Shot ${cRes.task.shotNumber} (${cRes.task.language}): ${cRes.error}`
          )
        }
      }

      // Persist all audio + take updates back to Postgres cleanly
      await saveProjectMetadata(project, metadata)

      const remainingAudio =
        plan.targetLanguages.length * plan.scenes.length - worker.dubAudioDoneKeys.length
      const remainingClips = Math.max(
        0,
        allRegenTasks.length - worker.processedRegenTaskKeys.length
      )

      if (remainingAudio <= 0 && remainingClips <= 0) {
        worker.stage = 'render_scenes'
        worker.lastSubtitle = 'Starting parallel Cloud Run scene renders'
      } else {
        worker.lastSubtitle = `Regenerated ${worker.telemetry.clipsRegenerated}/${allRegenTasks.length} clip(s) · Dubbed ${worker.dubAudioDoneKeys.length}/${plan.targetLanguages.length * plan.scenes.length} scene audio track(s)`
      }

      if (rateLimitedRetrySec > 0) {
        worker.nextAttemptAt = new Date(Date.now() + rateLimitedRetrySec * 1000).toISOString()
      }
      worker.inFlightAt = null
      await saveWorkerState(jobId, worker, plan)
      return {
        done: false,
        ...(rateLimitedRetrySec > 0 ? { retryInMs: rateLimitedRetrySec * 1000 } : {}),
        stage: worker.stage,
        reason: rateLimitedRetrySec > 0 ? 'rate_limited_backoff' : 'generate_wave',
      }
    }

    // =========================================================================
    // STAGE 3: PARALLEL CLOUD RUN SCENE MP4 RENDERS (Up to 6 Concurrent)
    // =========================================================================
    if (worker.stage === 'render_scenes') {
      const { scenes, prodScenes } = resolveProjectScenesAndProd(project)

      // 1. Poll any in-flight renders first
      let inFlightCount = 0
      await Promise.all(
        Object.values(worker.sceneRenders).map(async (entry) => {
          if (entry.status !== 'processing') return
          const st = await getJobStatusAsync(entry.renderJobId)
          if (st?.status === 'COMPLETED' && st.downloadUrl) {
            entry.status = 'completed'
            entry.downloadUrl = st.downloadUrl
            worker.telemetry.scenesRendered += 1
          } else if (st?.status === 'FAILED') {
            entry.status = 'failed'
            entry.error = st.error || 'Scene render failed'
            worker.telemetry.errors.push(
              `Scene ${entry.sceneNumber} (${entry.language}) render failed: ${entry.error}`
            )
          } else {
            inFlightCount += 1
          }
        })
      )

      // 2. Dispatch new renders up to MAX_CONCURRENT_SCENE_RENDERS_PER_PROJECT
      const pendingTargets: Array<{
        key: string
        language: string
        scenePlan: MultilanguagePlan['scenes'][number]
      }> = []
      for (const lang of plan.targetLanguages) {
        for (const scenePlan of plan.scenes) {
          const key = `${lang}::${scenePlan.sceneId}`
          if (!worker.sceneRenders[key]) {
            pendingTargets.push({ key, language: lang, scenePlan })
          }
        }
      }

      const availableSlots = Math.max(0, MAX_CONCURRENT_SCENE_RENDERS_PER_PROJECT - inFlightCount)
      const toDispatch = pendingTargets.slice(0, availableSlots)

      if (toDispatch.length > 0) {
        await Promise.all(
          toDispatch.map(async ({ key, language, scenePlan }) => {
            const scriptScene = scenes[scenePlan.sceneIndex]
            const prod = prodScenes[scenePlan.sceneId]
            if (!scriptScene || !prod) {
              worker.sceneRenders[key] = {
                key,
                language,
                sceneIndex: scenePlan.sceneIndex,
                sceneId: scenePlan.sceneId,
                sceneNumber: scenePlan.sceneNumber,
                renderJobId: '',
                status: 'failed',
                error: 'Scene production data missing',
              }
              return
            }

            const renderRes: '720p' | '1080p' | '4K' =
              plan.masterResolution === '4k'
                ? '4K'
                : plan.masterResolution === '1080p'
                  ? '1080p'
                  : '720p'

            const spec = buildCanonicalSceneRenderSpec({
              projectId,
              sceneId: scenePlan.sceneId,
              sceneNumber: scenePlan.sceneNumber,
              scriptScene,
              sceneProduction: prod,
              language,
              masterLanguage: plan.masterLanguage,
              resolution: renderRes,
            })

            if (!spec) {
              worker.sceneRenders[key] = {
                key,
                language,
                sceneIndex: scenePlan.sceneIndex,
                sceneId: scenePlan.sceneId,
                sceneNumber: scenePlan.sceneNumber,
                renderJobId: '',
                status: 'failed',
                error: 'No playable video segments for scene',
              }
              return
            }

            const res = await fetch(
              `${baseUrl}/api/scene/${encodeURIComponent(scenePlan.sceneId)}/render`,
              {
                method: 'POST',
                headers: internalHeaders(userId),
                body: JSON.stringify(spec),
              }
            )
            if (res.status === 429) {
              // Concurrency cap hit — leave unqueued so next tick dispatches it cleanly
              return
            }
            const data = (await res.json().catch(() => ({}))) as Record<string, any>
            if (!res.ok || !data.jobId) {
              worker.sceneRenders[key] = {
                key,
                language,
                sceneIndex: scenePlan.sceneIndex,
                sceneId: scenePlan.sceneId,
                sceneNumber: scenePlan.sceneNumber,
                renderJobId: '',
                status: 'failed',
                error: data.error || `HTTP ${res.status}`,
              }
              worker.telemetry.errors.push(
                `Scene ${scenePlan.sceneNumber} (${language}) render dispatch failed: ${data.error || res.status}`
              )
              return
            }

            worker.sceneRenders[key] = {
              key,
              language,
              sceneIndex: scenePlan.sceneIndex,
              sceneId: scenePlan.sceneId,
              sceneNumber: scenePlan.sceneNumber,
              renderJobId: String(data.jobId),
              status: 'processing',
            }
            inFlightCount += 1
          })
        )
      }

      const totalExpected = plan.targetLanguages.length * plan.scenes.length
      const settledCount = Object.values(worker.sceneRenders).filter(
        (r) => r.status === 'completed' || r.status === 'failed'
      ).length
      worker.sceneRenderPollAttempts += 1

      if (settledCount >= totalExpected || worker.sceneRenderPollAttempts >= MAX_RENDER_POLL_ATTEMPTS) {
        worker.stage = 'final_cut'
        worker.lastSubtitle = `Stitching ${plan.targetLanguages.length} Final Cut Master stream(s)`
        worker.inFlightAt = null
        await saveWorkerState(jobId, worker, plan)
        return { done: false, stage: 'final_cut', reason: 'scene_renders_complete' }
      }

      worker.inFlightAt = null
      worker.lastSubtitle = `Rendering localized scenes on Cloud Run (${settledCount}/${totalExpected})`
      await saveWorkerState(jobId, worker, plan)
      return { done: false, retryInMs: 8_000, stage: 'render_scenes', reason: 'scene_renders_polling' }
    }

    // =========================================================================
    // STAGE 4: PER-LANGUAGE FINAL CUT MASTER STITCH (Cloud Run) + STREAM REGISTER
    // =========================================================================
    if (worker.stage === 'final_cut') {
      const { metadata } = resolveProjectScenesAndProd(project)

      // 1. Poll active Final Cut renders
      let stillProcessing = 0
      let metadataUpdated = false

      await Promise.all(
        Object.values(worker.finalCuts).map(async (fc) => {
          if (fc.status !== 'processing') return
          const st = await getJobStatusAsync(fc.renderJobId)
          if (st?.status === 'COMPLETED' && st.downloadUrl) {
            fc.status = 'completed'
            fc.downloadUrl = st.downloadUrl
            worker.telemetry.streamsCompleted += 1
            worker.telemetry.streamUrlsByLanguage[fc.language] = st.downloadUrl

            // Register stream in project.metadata.productionStreams
            const existingStreams: any[] = Array.isArray(metadata.productionStreams)
              ? [...metadata.productionStreams]
              : []
            const streamId = `ml-stream-${fc.language}`
            const nextEntry = {
              id: streamId,
              language: fc.language,
              languageLabel: getLanguageName(fc.language) || fc.language.toUpperCase(),
              status: 'complete',
              streamType: 'video',
              mp4Url: st.downloadUrl,
              downloadUrl: st.downloadUrl,
              completedAt: new Date().toISOString(),
              source: 'multilanguage_hybrid',
            }
            const existingIdx = existingStreams.findIndex(
              (s) => s?.language === fc.language && s?.streamType === 'video'
            )
            if (existingIdx >= 0) existingStreams[existingIdx] = nextEntry
            else existingStreams.push(nextEntry)
            metadata.productionStreams = existingStreams
            metadataUpdated = true
          } else if (st?.status === 'FAILED') {
            fc.status = 'failed'
            fc.error = st.error || 'Final Cut stitch failed'
            worker.telemetry.errors.push(`Final Cut (${fc.language}) failed: ${fc.error}`)
          } else {
            stillProcessing += 1
          }
        })
      )

      if (metadataUpdated) {
        await saveProjectMetadata(project, metadata)
      }

      // 2. Dispatch Final Cut stitch for languages not yet dispatched
      const pendingLangs = plan.targetLanguages.filter((lang) => !worker.finalCuts[lang])
      if (pendingLangs.length > 0) {
        await Promise.all(
          pendingLangs.map(async (lang) => {
            const orderedSceneUrls = plan.scenes
              .map((s) => worker.sceneRenders[`${lang}::${s.sceneId}`])
              .filter(
                (r): r is TrackedSceneRenderRun & { downloadUrl: string } =>
                  Boolean(r && r.status === 'completed' && r.downloadUrl)
              )

            if (orderedSceneUrls.length === 0) {
              worker.finalCuts[lang] = {
                language: lang,
                renderJobId: '',
                status: 'failed',
                error: 'No rendered scene MP4s available to stitch',
              }
              return
            }

            // If single-scene project, reuse the completed scene MP4 directly as Final Cut Master!
            if (orderedSceneUrls.length === 1 && plan.scenes.length === 1) {
              const singleUrl = orderedSceneUrls[0]!.downloadUrl
              worker.finalCuts[lang] = {
                language: lang,
                renderJobId: orderedSceneUrls[0]!.renderJobId,
                status: 'completed',
                downloadUrl: singleUrl,
              }
              worker.telemetry.streamsCompleted += 1
              worker.telemetry.streamUrlsByLanguage[lang] = singleUrl

              const existingStreams: any[] = Array.isArray(metadata.productionStreams)
                ? [...metadata.productionStreams]
                : []
              const nextEntry = {
                id: `ml-stream-${lang}`,
                language: lang,
                languageLabel: getLanguageName(lang) || lang.toUpperCase(),
                status: 'complete',
                streamType: 'video',
                mp4Url: singleUrl,
                downloadUrl: singleUrl,
                completedAt: new Date().toISOString(),
                source: 'multilanguage_hybrid',
              }
              const existingIdx = existingStreams.findIndex(
                (s) => s?.language === lang && s?.streamType === 'video'
              )
              if (existingIdx >= 0) existingStreams[existingIdx] = nextEntry
              else existingStreams.push(nextEntry)
              metadata.productionStreams = existingStreams
              metadataUpdated = true
              return
            }

            let cursor = 0
            const stitchSegments = orderedSceneUrls.map((entry, idx) => {
              const scenePlan = plan.scenes.find((s) => s.sceneId === entry.sceneId)
              const estDur = Math.max(
                2,
                scenePlan?.shots.reduce((acc, sh) => acc + (sh.trimmedDurationSec || 8), 0) || 15
              )
              const startTime = cursor
              const endTime = cursor + estDur
              cursor = endTime
              return {
                segmentId: `scene-stitch-${entry.sceneNumber}`,
                sequenceIndex: idx,
                videoUrl: entry.downloadUrl,
                startTime,
                endTime,
                audioSource: 'original' as const,
                audioVolume: 1,
                includeAudio: true,
              }
            })

            const renderRes: '720p' | '1080p' | '4K' =
              plan.masterResolution === '4k'
                ? '4K'
                : plan.masterResolution === '1080p'
                  ? '1080p'
                  : '720p'

            const res = await fetch(`${baseUrl}/api/scene/final-cut/render`, {
              method: 'POST',
              headers: internalHeaders(userId),
              body: JSON.stringify({
                projectId,
                sceneId: `final-cut-${lang}`,
                sceneNumber: 0,
                resolution: renderRes,
                languageLabel: getLanguageName(lang) || lang.toUpperCase(),
                streamType: 'video',
                forceCloudRun: true,
                audioConfig: {
                  includeNarration: false,
                  includeDialogue: false,
                  includeMusic: false,
                  includeSfx: false,
                  includeSegmentAudio: true,
                  segmentAudioVolume: 1,
                  language: lang,
                },
                audioTracks: {},
                segments: stitchSegments,
              }),
            })

            const data = (await res.json().catch(() => ({}))) as Record<string, any>
            if (!res.ok || !data.jobId) {
              worker.finalCuts[lang] = {
                language: lang,
                renderJobId: '',
                status: 'failed',
                error: data.error || `Final cut dispatch HTTP ${res.status}`,
              }
              worker.telemetry.errors.push(
                `Final Cut (${lang}) dispatch failed: ${data.error || res.status}`
              )
              return
            }

            worker.finalCuts[lang] = {
              language: lang,
              renderJobId: String(data.jobId),
              status: 'processing',
            }
            stillProcessing += 1
          })
        )
      }

      if (metadataUpdated) {
        await saveProjectMetadata(project, metadata)
      }

      worker.finalCutPollAttempts += 1
      const allFinalSettled =
        Object.keys(worker.finalCuts).length >= plan.targetLanguages.length &&
        Object.values(worker.finalCuts).every(
          (fc) => fc.status === 'completed' || fc.status === 'failed'
        )

      if (allFinalSettled || worker.finalCutPollAttempts >= MAX_FINAL_CUT_POLL_ATTEMPTS) {
        return completeWorkerJob(jobId, userId, projectId, worker, plan)
      }

      worker.inFlightAt = null
      worker.lastSubtitle = `Stitching Final Cut Masters (${worker.telemetry.streamsCompleted}/${plan.targetLanguages.length})`
      await saveWorkerState(jobId, worker, plan)
      return { done: false, retryInMs: 8_000, stage: 'final_cut', reason: 'final_cut_polling' }
    }

    return completeWorkerJob(jobId, userId, projectId, worker, plan)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Multilanguage stream worker failed'
    return failWorkerJob(jobId, userId, projectId, message)
  }
}

/** HTTP fallback step dispatcher when Inngest isn't configured. */
export async function postMultilanguageStreamStep(jobId: string): Promise<void> {
  const origins = resolveInternalStepOrigins()
  const secret = process.env.INTERNAL_JOB_SECRET || 'sceneflow-internal'
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim()

  for (let i = 0; i < origins.length; i++) {
    const url = `${origins[i]}/api/streams/localize/step`
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-job': secret,
          ...(bypass ? { 'x-vercel-protection-bypass': bypass } : {}),
        },
        body: JSON.stringify({ jobId }),
      })
      if (res.ok) return
      if ((res.status === 401 || res.status === 403 || res.status === 508) && i + 1 < origins.length) {
        continue
      }
      return
    } catch {
      if (i + 1 < origins.length) continue
    }
  }
}

export function scheduleMultilanguageStreamStep(jobId: string): void {
  try {
    after(() => postMultilanguageStreamStep(jobId))
  } catch {
    void postMultilanguageStreamStep(jobId)
  }
}

/**
 * Create a durable `multilanguage_stream` job, persist the approved plan into
 * `project.metadata.visionPhase.production.scenes[*].mixerSettingsByLanguage`,
 * and dispatch it to Inngest (or HTTP `after()` fallback).
 */
export async function startMultilanguageStreamJob(input: {
  userId: string
  projectId: string
  plan: MultilanguagePlan
}): Promise<{ jobId: string; dispatchedVia: 'inngest' | 'http_step' }> {
  const project = await Project.findByPk(input.projectId)
  if (!project) {
    throw new Error('Project not found')
  }

  const nextMetadata = applyApprovedPlanToMetadata(
    (project.metadata || {}) as Record<string, any>,
    input.plan
  )
  await saveProjectMetadata(project, nextMetadata)

  const initialWorker = createInitialMultilanguageWorkerState(input.plan)
  const { job } = await createGenerationJob({
    userId: input.userId,
    projectId: input.projectId,
    jobType: 'multilanguage_stream',
    payload: {
      plan: input.plan,
      _worker: initialWorker,
    },
    dispatch: false,
  })

  if (isInngestDispatchConfigured()) {
    try {
      await inngest.send({
        name: 'multilanguage/stream.requested',
        data: {
          jobId: job.id,
          userId: input.userId,
          projectId: input.projectId,
          continuationHop: 0,
        },
      })
      return { jobId: job.id, dispatchedVia: 'inngest' }
    } catch (err) {
      console.warn('[MultilanguageStream] Inngest send failed, falling back to HTTP step:', err)
    }
  }

  scheduleMultilanguageStreamStep(job.id)
  return { jobId: job.id, dispatchedVia: 'http_step' }
}

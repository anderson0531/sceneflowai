import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const projectFindByPkMock = vi.fn()
const jobFindByPkMock = vi.fn()
const jobUpdateMock = vi.fn()
const patchPayloadMock = vi.fn()
const updateJobMock = vi.fn()
const notifyUserMock = vi.fn()
const reserveCreditsMock = vi.fn()
const captureHoldMock = vi.fn()
const releaseHoldMock = vi.fn()
const findMemberMock = vi.fn()
const findAssignmentMock = vi.fn()
const findUserByPkMock = vi.fn()

vi.mock('@/models', () => ({}))

vi.mock('@/models/Project', () => ({
  default: {
    findByPk: (...args: unknown[]) => projectFindByPkMock(...args),
  },
}))

vi.mock('@/models/GenerationJob', () => ({
  default: {
    findByPk: (...args: unknown[]) => jobFindByPkMock(...args),
    update: (...args: unknown[]) => jobUpdateMock(...args),
  },
}))

vi.mock('@/models/WorkspaceMember', () => ({
  default: {
    findOne: (...args: unknown[]) => findMemberMock(...args),
  },
}))

vi.mock('@/models/ProjectAssignment', () => ({
  default: {
    findOne: (...args: unknown[]) => findAssignmentMock(...args),
  },
}))

vi.mock('@/models/User', () => ({
  default: {
    findByPk: (...args: unknown[]) => findUserByPkMock(...args),
  },
}))

vi.mock('@/lib/database/migrateProducerPlatform', () => ({
  ensureProducerPlatformSchema: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/jobs/jobService', () => ({
  patchGenerationJobPayload: (...args: unknown[]) => patchPayloadMock(...args),
  updateGenerationJob: (...args: unknown[]) => updateJobMock(...args),
  notifyUser: (...args: unknown[]) => notifyUserMock(...args),
}))

vi.mock('@/services/CreditService', () => ({
  CreditService: {
    reserveCredits: (...args: unknown[]) => reserveCreditsMock(...args),
    captureHold: (...args: unknown[]) => captureHoldMock(...args),
    releaseHold: (...args: unknown[]) => releaseHoldMock(...args),
    charge: vi.fn(),
  },
}))

vi.mock('@/lib/credits/costTracking', () => ({
  logProviderCost: vi.fn().mockResolvedValue(undefined),
}))

import { planShotWaves, isArchivalDeliveryFormat } from '@/lib/production/shotWaveScheduler'
import { evaluateShotPreVideoQa } from '@/lib/production/productionQaGate'
import {
  PRODUCTION_AGENT_JOB_TYPE,
  resolveProductionAgentCheckpoint,
  runProductionAgentWindowStep,
  type ProductionAgentWorkerState,
} from '@/lib/jobs/productionAgentWorker'
import {
  executeMeteredProviderCall,
  ProjectCreditCapError,
  WorkspaceSpendForbiddenError,
} from '@/lib/credits/meteredGateway'
import { resolveInngestAppUrl } from '@/inngest/functions'
import { getVideoGenerationGateMax } from '@/lib/video/videoGenerationGate'
import { CONCURRENCY_DEFAULTS } from '@/lib/utils/concurrent-processor'
import {
  acquireTtsDispatchSlot,
  resetTtsDispatchBucketForTests,
} from '@/lib/tts/ttsDispatchBucket'

describe('Production Agent High-Quota Scaling, Clip-Skip Fix & Margin Guardrails', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    resetTtsDispatchBucketForTests()
    delete process.env.VERTEX_VIDEO_MAX_CONCURRENCY
    delete process.env.KV_REST_API_URL
    delete process.env.UPSTASH_REDIS_REST_URL
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('partitions independent shots into parallel waves while serializing continuations & preserving archival beats', () => {
    expect(isArchivalDeliveryFormat('archival_photo')).toBe(true)
    expect(isArchivalDeliveryFormat('ken_burns')).toBe(true)
    expect(isArchivalDeliveryFormat('ai_reenactment')).toBe(false)

    const plan = planShotWaves(
      [
        { segmentId: 's1', sequenceIndex: 0, hasClip: false },
        { segmentId: 's2', sequenceIndex: 1, hasClip: false, deliveryFormatHint: 'archival_photo' },
        { segmentId: 's3', sequenceIndex: 2, hasClip: false },
        { segmentId: 's4', sequenceIndex: 3, hasClip: false, isContinuation: true },
        { segmentId: 's5', sequenceIndex: 4, hasClip: false },
        { segmentId: 's6', sequenceIndex: 5, hasClip: true }, // already done
      ],
      {
        concurrency: 4,
        missingOnly: true,
        respectArchivalDeliveryFormat: true,
      }
    )

    expect(plan.preservedArchivalShots.map((s) => s.segmentId)).toEqual(['s2'])
    expect(plan.skippedExistingCount).toBe(1)
    // Wave 1 has independent s1 & s3; s4 is continuation of s3 so it waits for Wave 2 alongside s5!
    expect(plan.waves.map((w) => w.map((s) => s.segmentId))).toEqual([
      ['s1', 's3'],
      ['s4', 's5'],
    ])
  })

  it('fixes the server worker 50% clip-skip bug so ALL 4 clips execute with missingOnly: true', async () => {
    const completedUrls = new Set<string>()
    const generatedSegmentIds: string[] = []

    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      const m = String(url).match(/\/api\/segments\/([^/]+)\/generate-asset/)
      if (m) {
        const segId = decodeURIComponent(m[1])
        generatedSegmentIds.push(segId)
        completedUrls.add(segId)
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as any

    const baseProject = () => ({
      id: 'proj-clips-1',
      user_id: 'owner-1',
      title: 'Test Film',
      metadata: {
        visionPhase: {
          scenes: [{ id: 'scene-1', heading: 'INT. STUDIO - DAY' }],
          production: {
            scenes: {
              'scene-1': {
                segments: ['seg-1', 'seg-2', 'seg-3', 'seg-4'].map((id, idx) => ({
                  segmentId: id,
                  sequenceIndex: idx,
                  duration: 6,
                  // Mutating live state mimics Postgres updating activeAssetUrl after each clip!
                  activeAssetUrl: completedUrls.has(id) ? `https://cdn.test/${id}.mp4` : undefined,
                })),
              },
            },
          },
        },
      },
      update: vi.fn(),
    })

    projectFindByPkMock.mockImplementation(async () => baseProject())

    let liveWorker: ProductionAgentWorkerState = {
      orderedStages: ['clips'],
      stageIndex: 0,
      stage: 'clips',
      sceneCursor: 0,
      previsSubPhase: 'direction',
      clipCursor: 0,
      processedClipIds: {},
      inRecovery: false,
      recoveryPass: 0,
      recoveryCursor: 0,
      rateLimitedQueue: [],
      nextPassRateLimitedQueue: [],
      telemetry: {
        scenesCompleted: 0,
        totalScenes: 1,
        stillsGenerated: 0,
        audioTracksGenerated: 0,
        clipsGenerated: 0,
        shotsOptimized: 0,
        failedShotsRerun: 0,
        creativeFallbacksUsed: 0,
        scenesRendered: 0,
        errors: [],
      },
      isSequentialMode: true,
      rollingRateLimitCount: 0,
      credentialSource: 'platform',
      inFlightAt: null,
      nextAttemptAt: null,
    }

    patchPayloadMock.mockImplementation(async (_id: string, patch: any) => {
      if (patch._worker) liveWorker = JSON.parse(JSON.stringify(patch._worker))
    })

    jobFindByPkMock.mockImplementation(async () => ({
      id: 'job-clips-1',
      user_id: 'owner-1',
      project_id: 'proj-clips-1',
      job_type: PRODUCTION_AGENT_JOB_TYPE,
      status: 'processing',
      progress: 10,
      payload: {
        options: {
          selectedSceneIndices: [0],
          stages: ['clips'],
          missingOnly: true,
          concurrency: 1,
          executionProfile: 'sequential',
          language: 'en',
          quality: 'draft',
        },
        _worker: liveWorker,
      },
    }))

    // Step until complete
    for (let step = 0; step < 10; step++) {
      const outcome = await runProductionAgentWindowStep('job-clips-1')
      if (outcome.done) break
    }

    // Previously `clipCursor` skipped seg-2 and seg-4; now ALL 4 must execute!
    expect(generatedSegmentIds).toEqual(['seg-1', 'seg-2', 'seg-3', 'seg-4'])
    expect(liveWorker.telemetry.clipsGenerated).toBe(4)
  })

  it('executes real Stages 3 (scenes), 4 (master + Screening Room), 4b (localize), and 5 (promo) in the server worker', async () => {
    const calledPaths: string[] = []
    global.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const u = new URL(String(url))
      calledPaths.push(u.pathname)
      if (u.pathname === '/api/vision/create-share-link') {
        return new Response(JSON.stringify({ shareUrl: 'https://sceneflowai.studio/s/demo-123' }), {
          status: 200,
        })
      }
      if (u.pathname === '/api/vision/generate-scene-audio') {
        const parsed = JSON.parse(String(init?.body || '{}'))
        return new Response(
          JSON.stringify({ generatedCount: 2, language: parsed.language }),
          { status: 200 }
        )
      }
      return new Response(
        JSON.stringify({ ok: true, downloadUrl: 'https://cdn.test/scene-1.mp4' }),
        { status: 200 }
      )
    }) as any

    projectFindByPkMock.mockResolvedValue({
      id: 'proj-full-1',
      user_id: 'owner-1',
      title: 'Full Pipeline Film',
      metadata: {
        productionStreams: [{ language: 'en', mp4Url: 'https://cdn.test/master-en.mp4' }],
        visionPhase: {
          scenes: [{ id: 'scene-a', heading: 'EXT. HARBOR - SUNSET' }],
          production: {
            scenes: {
              'scene-a': {
                segments: [
                  { segmentId: 'seg-a1', sequenceIndex: 0, activeAssetUrl: 'https://cdn.test/a1.mp4' },
                ],
              },
            },
          },
        },
      },
      update: vi.fn(),
    })

    let liveWorker: ProductionAgentWorkerState = {
      orderedStages: ['scenes', 'master', 'localize', 'promo'],
      stageIndex: 0,
      stage: 'scenes',
      sceneCursor: 0,
      previsSubPhase: 'direction',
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
        totalScenes: 1,
        stillsGenerated: 0,
        audioTracksGenerated: 0,
        clipsGenerated: 0,
        shotsOptimized: 0,
        failedShotsRerun: 0,
        creativeFallbacksUsed: 0,
        scenesRendered: 0,
        localizedLanguages: [],
        errors: [],
      },
      isSequentialMode: false,
      rollingRateLimitCount: 0,
      credentialSource: 'platform',
      inFlightAt: null,
      nextAttemptAt: null,
    }

    patchPayloadMock.mockImplementation(async (_id: string, patch: any) => {
      if (patch._worker) liveWorker = JSON.parse(JSON.stringify(patch._worker))
    })

    jobFindByPkMock.mockImplementation(async () => ({
      id: 'job-full-1',
      user_id: 'owner-1',
      project_id: 'proj-full-1',
      job_type: PRODUCTION_AGENT_JOB_TYPE,
      status: 'processing',
      progress: 50,
      payload: {
        options: {
          selectedSceneIndices: [0],
          stages: ['scenes', 'master', 'localize', 'promo'],
          language: 'en',
          targetLanguages: ['es'],
          mintScreeningLink: true,
          missingOnly: true,
          quality: 'final',
        },
        _worker: liveWorker,
      },
    }))

    for (let step = 0; step < 12; step++) {
      const outcome = await runProductionAgentWindowStep('job-full-1')
      if (outcome.done) break
    }

    expect(calledPaths).toContain('/api/scene/scene-a/render')
    expect(calledPaths).toContain('/api/vision/create-share-link')
    expect(calledPaths).toContain('/api/vision/generate-scene-audio')
    expect(calledPaths).toContain('/api/publish/promo/scene')
    expect(liveWorker.telemetry.scenesRendered).toBe(1)
    expect(liveWorker.telemetry.masterStreamUrl).toBe('https://cdn.test/master-en.mp4')
    expect(liveWorker.telemetry.screeningUrl).toBe('https://sceneflowai.studio/s/demo-123')
    expect(liveWorker.telemetry.localizedLanguages).toEqual(['es'])
  })

  it('pauses at a durable Budget Soft Pause checkpoint and resumes via resolveProductionAgentCheckpoint', async () => {
    const projectUpdateMock = vi.fn().mockResolvedValue(undefined)
    projectFindByPkMock.mockResolvedValue({
      id: 'proj-budget-1',
      user_id: 'owner-1',
      title: 'Capped Memoir',
      metadata: {
        creditsUsed: 850,
        clientOrder: {
          creditBudgetCap: 1000,
          enforceHardCap: true,
        },
      },
      update: projectUpdateMock,
    })

    let liveWorker: ProductionAgentWorkerState = {
      orderedStages: ['clips'],
      stageIndex: 0,
      stage: 'clips',
      sceneCursor: 0,
      previsSubPhase: 'direction',
      clipCursor: 0,
      inRecovery: false,
      recoveryPass: 0,
      recoveryCursor: 0,
      rateLimitedQueue: [],
      nextPassRateLimitedQueue: [],
      telemetry: {
        scenesCompleted: 0,
        totalScenes: 1,
        stillsGenerated: 0,
        audioTracksGenerated: 0,
        clipsGenerated: 0,
        shotsOptimized: 0,
        failedShotsRerun: 0,
        creativeFallbacksUsed: 0,
        scenesRendered: 0,
        errors: [],
      },
      isSequentialMode: true,
      rollingRateLimitCount: 0,
      credentialSource: 'platform',
      awaitingCheckpoint: null,
      softBudgetCheckpointApproved: false,
      inFlightAt: null,
      nextAttemptAt: null,
    }

    patchPayloadMock.mockImplementation(async (_id: string, patch: any) => {
      if (patch._worker) liveWorker = JSON.parse(JSON.stringify(patch._worker))
    })

    jobFindByPkMock.mockImplementation(async () => ({
      id: 'job-budget-1',
      user_id: 'owner-1',
      project_id: 'proj-budget-1',
      job_type: PRODUCTION_AGENT_JOB_TYPE,
      status: 'processing',
      progress: 40,
      payload: {
        options: {
          selectedSceneIndices: [0],
          stages: ['clips'],
          budgetSoftPausePct: 80,
          budgetHardStopPct: 100,
        },
        _worker: liveWorker,
      },
    }))

    const paused = await runProductionAgentWindowStep('job-budget-1')
    expect(paused.done).toBe(false)
    expect(paused.awaitingCheckpoint).toBe(true)
    expect(paused.checkpointGate?.type).toBe('budget')
    expect(paused.checkpointGate?.budgetUtilizationPct).toBe(85)

    const resolved = await resolveProductionAgentCheckpoint({
      jobId: 'job-budget-1',
      decision: 'approve',
      actorUserId: 'owner-1',
      bumpCreditCapTo: 1250,
    })
    expect(resolved.ok).toBe(true)
    expect(liveWorker.awaitingCheckpoint).toBeNull()
    expect(liveWorker.softBudgetCheckpointApproved).toBe(true)
    expect(projectUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          clientOrder: expect.objectContaining({ creditBudgetCap: 1250 }),
        }),
      })
    )
  })

  it('quarantines defective keyframes via Pre-Video QA Gate before video credit burn', async () => {
    const failed = await evaluateShotPreVideoQa({
      sceneIndex: 1,
      segmentId: 'seg-drift',
      beatId: 'beat-2',
      label: 'Close-up in diner',
      startFrameUrl: 'https://cdn.test/drift.png',
      storyboardImageReferenceStatus: 'drift',
      storyboardImageReferenceNote: 'Character hair color drifted from reference portrait',
    })
    expect(failed.passed).toBe(false)
    expect(failed.quarantined).toBe(true)
    expect(failed.flaggedShot?.defectCategory).toBe('reference_drift')

    const clean = await evaluateShotPreVideoQa({
      sceneIndex: 1,
      segmentId: 'seg-ok',
      label: 'Establishing shot',
      startFrameUrl: 'https://cdn.test/ok.png',
      storyboardImageReferenceStatus: 'verified',
    })
    expect(clean.passed).toBe(true)
    expect(clean.quarantined).toBe(false)
  })

  it('enforces hard creditBudgetCap (402) and qa_reviewer 0-spend (403) inside executeMeteredProviderCall BEFORE escrow hold', async () => {
    const projectUuid = '11111111-1111-4111-8111-111111111111'
    projectFindByPkMock.mockResolvedValueOnce({
      id: projectUuid,
      user_id: 'owner-1',
      metadata: {
        creditsUsed: 960,
        clientOrder: {
          creditBudgetCap: 1000,
          enforceHardCap: true,
        },
      },
    })

    const executeFn = vi.fn()
    await expect(
      executeMeteredProviderCall({
        userId: 'owner-1',
        projectId: projectUuid,
        route: '/api/segments/1/generate-asset',
        provider: 'vertex',
        model: 'veo-3.1-fast',
        operation: 'veo_fast',
        flatCredits: 100, // 960 + 100 > 1000 cap!
        execute: executeFn,
      })
    ).rejects.toBeInstanceOf(ProjectCreditCapError)

    expect(reserveCreditsMock).not.toHaveBeenCalled()
    expect(executeFn).not.toHaveBeenCalled()

    // Now test qa_reviewer 0-spend block (403)
    projectFindByPkMock.mockResolvedValueOnce({
      id: projectUuid,
      user_id: 'owner-1',
      metadata: { creditsUsed: 50 },
    })
    findMemberMock.mockResolvedValueOnce({
      id: 'mem-qa',
      role: 'qa_reviewer',
      status: 'active',
      access_all_projects: true,
    })

    await expect(
      executeMeteredProviderCall({
        userId: 'owner-1',
        actorUserId: 'qa-user-1',
        projectId: projectUuid,
        route: '/api/scene/generate-image',
        provider: 'vertex',
        model: 'gemini-3-pro-image',
        operation: 'still',
        flatCredits: 20,
        execute: executeFn,
      })
    ).rejects.toBeInstanceOf(WorkspaceSpendForbiddenError)

    expect(reserveCreditsMock).not.toHaveBeenCalled()

    // Regression: owner calling with an email NextAuth session ID must resolve to canonical owner UUID
    // instead of throwing 403 WorkspaceSpendForbiddenError / PG 22P02 UUID cast failure
    findMemberMock.mockClear()
    const ownerUuid = 'fd7a2e06-f15b-4734-a9b5-4de1419aac4d'
    projectFindByPkMock.mockResolvedValueOnce({
      id: projectUuid,
      user_id: ownerUuid,
      metadata: { creditsUsed: 50 },
    })
    findUserByPkMock.mockResolvedValueOnce({
      id: ownerUuid,
      email: 'anderson0531@gmail.com',
    })
    reserveCreditsMock.mockResolvedValueOnce({ holdId: 'hold-owner-email' })
    captureHoldMock.mockResolvedValueOnce({ ledgerId: 'ledger-owner-email', charged: 5 })
    executeFn.mockResolvedValueOnce('https://cdn.test/start-frame.png')

    const meteredOk = await executeMeteredProviderCall({
      userId: 'anderson0531@gmail.com',
      projectId: projectUuid,
      route: '/api/scene/generate-image',
      provider: 'vertex',
      model: 'gemini-3-pro-image',
      operation: 'beat_start_frame',
      flatCredits: 5,
      execute: executeFn,
    })

    expect(meteredOk.result).toBe('https://cdn.test/start-frame.png')
    expect(reserveCreditsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: ownerUuid,
        amount: 5,
      })
    )
    expect(findMemberMock).not.toHaveBeenCalled()
  })

  it('fixes Inngest APP_URL precedence, allows VERTEX_VIDEO_MAX_CONCURRENCY override, and paces TTS dispatch slots', async () => {
    // Regression test for operator-precedence bug (`https://undefined`)
    expect(
      resolveInngestAppUrl({
        NEXT_PUBLIC_APP_URL: 'https://sceneflowai.studio/',
        VERCEL_URL: undefined,
      })
    ).toBe('https://sceneflowai.studio')
    expect(
      resolveInngestAppUrl({
        NEXT_PUBLIC_APP_URL: undefined,
        VERCEL_URL: 'preview-123.vercel.app',
      })
    ).toBe('https://preview-123.vercel.app')
    expect(resolveInngestAppUrl({})).toBe('http://localhost:3000')

    // Configurable video gate cap
    expect(getVideoGenerationGateMax()).toBe(CONCURRENCY_DEFAULTS.VIDEO_GENERATION)
    process.env.VERTEX_VIDEO_MAX_CONCURRENCY = '8'
    expect(getVideoGenerationGateMax()).toBe(8)

    // TTS dispatch leaky-bucket pacer
    const slot1 = await acquireTtsDispatchSlot({
      forceInTest: true,
      intervalMs: 10,
      now: 1000,
    })
    const slot2 = await acquireTtsDispatchSlot({
      forceInTest: true,
      intervalMs: 10,
      now: 1000,
    })
    expect(slot1.waitedMs).toBe(0)
    expect(slot2.waitedMs).toBe(10)
    expect(slot2.nextAt).toBe(1020)
  })

  it('keeps client-imported Production Agent & Producer modules free of server-only runtime imports (prevents Turbopack child_process/fs failures)', () => {
    const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8')

    const qaGateSrc = read('src/lib/production/productionQaGate.ts')
    // Must only use `import type` from autonomousCriticAgent (never runtime import Vertex AI / google-auth-library)
    expect(qaGateSrc).not.toMatch(/^import\s+(?!type\b)[\s\S]*?autonomousCriticAgent/m)

    const builderDialogSrc = read('src/components/vision/ProductionBuilderDialog.tsx')
    expect(builderDialogSrc).not.toContain('@/lib/producer/producerProfileService')
    expect(builderDialogSrc).toContain('@/lib/producer/producerProfileShared')

    const sharedSrc = read('src/lib/producer/producerProfileShared.ts')
    expect(sharedSrc).not.toMatch(/^\s*import\s/m)
    expect(sharedSrc).not.toMatch(/\brequire\s*\(/)
  })
})

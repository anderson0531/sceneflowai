import { beforeEach, describe, expect, it, vi } from 'vitest'

const resolveShareMock = vi.fn()
const sessionUpdateMock = vi.fn()
const sessionCreateMock = vi.fn()
const projectFindByPkMock = vi.fn()
const createContinuityLinkMock = vi.fn()
const sendEmailMock = vi.fn()
const notifyUserMock = vi.fn()
const generateImageMock = vi.fn()
const uploadBlobMock = vi.fn()
const ensureCreditsMock = vi.fn()
const chargeCreditsMock = vi.fn()
const autoAssignPmMock = vi.fn()

// Models used by tests are mocked directly below; keep real @/config/database
// lazy Sequelize instance so transitive model definitions initialize cleanly.

vi.mock('@/models/CollabSession', () => ({
  default: {
    update: (...args: unknown[]) => sessionUpdateMock(...args),
    create: (...args: unknown[]) => sessionCreateMock(...args),
    findOne: vi.fn(),
    findByPk: vi.fn(),
  },
}))

vi.mock('@/models/CollabBlueprintFeedback', () => ({
  default: {
    findAll: vi.fn().mockResolvedValue([]),
  },
}))

vi.mock('@/models/ProducerProfile', () => ({
  default: {
    findOne: vi.fn(),
    create: vi.fn(),
  },
}))

vi.mock('@/models/CustomerConsent', () => ({
  default: {
    findOne: vi.fn(),
    create: vi.fn(),
  },
}))

vi.mock('@/models/ClientAssetSubmission', () => ({
  default: {
    findAll: vi.fn().mockResolvedValue([]),
    create: vi.fn(),
    destroy: vi.fn(),
  },
}))

vi.mock('@/models/Project', () => ({
  default: {
    findByPk: (...args: unknown[]) => projectFindByPkMock(...args),
  },
}))

vi.mock('@/models/User', () => ({
  default: {
    increment: vi.fn(),
    findByPk: vi.fn(),
  },
}))

vi.mock('@/services/SubscriptionService', () => ({
  SubscriptionService: {
    checkProjectLimit: vi.fn().mockResolvedValue({ allowed: true, current: 1, limit: 25 }),
  },
}))

vi.mock('@/models/RenderJob', () => ({
  default: {
    create: vi.fn(),
    update: vi.fn(),
    findByPk: vi.fn(),
  },
}))

vi.mock('@/lib/blueprint/shareSession', () => ({
  resolveBlueprintShareByToken: (...args: unknown[]) => resolveShareMock(...args),
}))

vi.mock('@/lib/blueprint/shareAuth', () => ({
  sessionDbId: (s: { id?: string }) => String(s?.id || ''),
}))

vi.mock('@/lib/continuity/continuityPortalService', () => ({
  createOrUpdateContinuityPortalLink: (...args: unknown[]) => createContinuityLinkMock(...args),
}))

vi.mock('@/lib/email/resendClient', () => ({
  getAppBaseUrl: () => 'https://sceneflowai.studio',
  getBrandBadgeUrl: () => 'https://sceneflowai.studio/badge.png',
  sendEmail: (...args: unknown[]) => sendEmailMock(...args),
}))

vi.mock('@/lib/jobs/jobService', () => ({
  notifyUser: (...args: unknown[]) => notifyUserMock(...args),
}))

vi.mock('@/lib/producer/workspaceAccess', () => ({
  autoAssignProjectByLocale: (...args: unknown[]) => autoAssignPmMock(...args),
}))

vi.mock('@/lib/gemini/imageClient', () => ({
  generateImageWithGemini: (...args: unknown[]) => generateImageMock(...args),
}))

vi.mock('@/lib/storage/blob', () => ({
  uploadImageToBlob: (...args: unknown[]) => uploadBlobMock(...args),
}))

vi.mock('@/services/CreditService', () => ({
  CreditService: {
    ensureCredits: (...args: unknown[]) => ensureCreditsMock(...args),
    charge: (...args: unknown[]) => chargeCreditsMock(...args),
  },
}))

vi.mock('@/lib/gcs/renderStorage', () => ({
  uploadJobSpec: vi.fn().mockResolvedValue('gs://bucket/spec.json'),
  getOutputPath: (jobId: string) => `gs://bucket/outputs/${jobId}.mp4`,
}))

vi.mock('@/lib/video/CloudRunJobsService', () => ({
  isCloudRunJobsEnabled: () => true,
  triggerCloudRunJob: vi.fn().mockResolvedValue({ executionId: 'exec-1' }),
}))

import { sequelize } from '@/config/database'
import { POST as approveBlueprintPost } from '@/app/api/blueprint/share/[token]/approve/route'
import {
  normalizeBlueprintDeliveryConfig,
  normalizeWorkflowTemplates,
  toBrandProfileSnapshot,
} from '@/lib/producer/producerProfileService'
import { spawnVisitorIntakeSessionFromPublicLead } from '@/lib/intake/intakeService'
import {
  applyCustomerContinuityPhotosIteration,
  matchContinuityReferencesForBeat,
} from '@/lib/intake/automatedClientBlueprint'
import {
  buildBlueprintStoryboardRenderSpec,
  resolveStoryboardMp4AccessPolicy,
} from '@/lib/blueprint/blueprintStoryboardMp4'
import { resolveKanbanStage } from '@/lib/producer/agencyOps'

describe('White-Label Quote Gate, Provider Delivery Config, Photo Likeness & Storyboard MP4', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(sequelize, 'authenticate').mockResolvedValue(undefined)
    ensureCreditsMock.mockResolvedValue(true)
    chargeCreditsMock.mockResolvedValue({ ledgerId: 'led-1' })
    sendEmailMock.mockResolvedValue({ from: 'studio@example.com' })
    autoAssignPmMock.mockResolvedValue({ assignedMemberUserId: 'pm-1' })
  })

  it('Decision 1: stops at quote_requested by default on Blueprint Approve (does NOT auto-send Continuity Portal)', async () => {
    const projectUpdateMock = vi.fn().mockResolvedValue(undefined)
    projectFindByPkMock.mockResolvedValue({
      id: 'proj-quote-1',
      user_id: 'owner-1',
      metadata: {
        creditsUsed: 45,
        clientOrder: { isClientProject: true, locale: 'en' },
      },
      update: projectUpdateMock,
    })

    resolveShareMock.mockResolvedValue({
      accessRole: 'primary_customer',
      session: { id: 'sess-bp-1', project_id: 'proj-quote-1', owner_user_id: 'owner-1' },
      payload: {
        type: 'blueprint',
        projectId: 'proj-quote-1',
        variantId: 'var-1',
        ownerDisplayName: 'Heritage Films',
        treatment: {
          title: 'Grandpa Joe Memoir',
          beats: [
            { title: 'Chapter 1: Childhood', synopsis: 'Growing up in Boston', minutes: 1 },
            { title: 'Chapter 2: Family', synopsis: 'Building a home', minutes: 1 },
          ],
        },
        shareSettings: {
          clientMode: true,
          customerEmail: 'family@example.com',
          brandProfileSnapshot: {
            brandName: 'Heritage Films',
          },
        },
      },
    })

    const req = new Request('https://sceneflowai.studio/api/blueprint/share/tok-1/approve', {
      method: 'POST',
      body: JSON.stringify({ reviewerName: 'Sarah' }),
    }) as any
    req.nextUrl = new URL('https://sceneflowai.studio/api/blueprint/share/tok-1/approve')

    const res = await approveBlueprintPost(req, { params: Promise.resolve({ token: 'tok-1' }) })
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.success).toBe(true)
    expect(json.stage).toBe('quote_requested')
    expect(json.continuityPortalUrl).toBeUndefined()
    expect(json.estimatedQuoteSummary.totalEstimatedCredits).toBeGreaterThan(0)
    expect(createContinuityLinkMock).not.toHaveBeenCalled()

    // Kanban stage maps quote_requested into blueprint column for immediate producer quoting
    expect(
      resolveKanbanStage({
        id: 'proj-quote-1',
        title: 'Grandpa Joe Memoir',
        status: 'in_progress',
        metadata: { clientOrder: { isClientProject: true, stage: 'quote_requested' } },
      })
    ).toBe('blueprint')
  })

  it('auto-provisions Continuity Portal on Approve ONLY when explicitly enabled or Express 4K tier', async () => {
    const projectUpdateMock = vi.fn().mockResolvedValue(undefined)
    projectFindByPkMock.mockResolvedValue({
      id: 'proj-exp-1',
      user_id: 'owner-1',
      metadata: {
        clientOrder: { isClientProject: true, deliveryTier: 'express_cinema_4k' },
      },
      update: projectUpdateMock,
    })
    createContinuityLinkMock.mockResolvedValue({
      url: 'https://sceneflowai.studio/share/continuity/tok-cont',
    })
    resolveShareMock.mockResolvedValue({
      accessRole: 'primary_customer',
      session: { id: 'sess-exp-1', project_id: 'proj-exp-1', owner_user_id: 'owner-1' },
      payload: {
        type: 'blueprint',
        projectId: 'proj-exp-1',
        variantId: 'var-1',
        ownerDisplayName: 'Express Cinema',
        treatment: { title: 'Express Anniversary Film', beats: [] },
        shareSettings: {
          clientMode: true,
          deliveryTier: 'express_cinema_4k',
          customerEmail: 'express@example.com',
        },
      },
    })

    const req = new Request('https://sceneflowai.studio/api/blueprint/share/tok-exp/approve', {
      method: 'POST',
      body: JSON.stringify({ reviewerName: 'Alex' }),
    }) as any
    req.nextUrl = new URL('https://sceneflowai.studio/api/blueprint/share/tok-exp/approve')

    const res = await approveBlueprintPost(req, { params: Promise.resolve({ token: 'tok-exp' }) })
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.stage).toBe('continuity_upload_ready')
    expect(json.continuityPortalUrl).toBe('https://sceneflowai.studio/share/continuity/tok-cont')
    expect(createContinuityLinkMock).toHaveBeenCalledTimes(1)
  })

  it('Decision 2: normalizes per-provider BlueprintDeliveryConfig & ProductionWorkflowTemplates on ProducerProfile', () => {
    const cfg = normalizeBlueprintDeliveryConfig({
      allowPhotoLikenessIteration: true,
      storyboardMp4Policy: 'paid_addon',
      storyboardMp4AddonPriceUsd: 129,
      autoProvisionContinuityOnApprove: false,
      sampleShowcaseVideos: {
        video_memoir: {
          title: 'Finished Memoir Sample',
          videoUrl: 'https://cdn.agency.com/memoir-demo.mp4',
        },
      },
    })
    expect(cfg.storyboardMp4Policy).toBe('paid_addon')
    expect(cfg.storyboardMp4AddonPriceUsd).toBe(129)
    expect(cfg.autoProvisionContinuityOnApprove).toBe(false)
    expect(cfg.sampleShowcaseVideos.video_memoir?.videoUrl).toBe(
      'https://cdn.agency.com/memoir-demo.mp4'
    )

    const snapshot = toBrandProfileSnapshot({
      brand_name: 'Legacy Films',
      blueprint_delivery_config: cfg as unknown as Record<string, unknown>,
    })
    expect(snapshot.blueprintDeliveryConfig?.storyboardMp4Policy).toBe('paid_addon')
    expect(snapshot.blueprintDeliveryConfig?.storyboardMp4AddonPriceUsd).toBe(129)

    const templates = normalizeWorkflowTemplates([
      {
        id: 'rush_event',
        name: 'Rush Event Storyboard',
        stages: ['previs', 'master'],
        checkpointMode: 'unattended',
        concurrency: 6,
        budgetSoftPausePct: 85,
      },
    ])
    expect(templates).toHaveLength(1)
    expect(templates[0].concurrency).toBe(6)
    expect(templates[0].stages).toEqual(['previs', 'master'])
  })

  it('spawns isolated per-visitor child sessions from reusable public_lead embeds without mutating parent', async () => {
    let createdCount = 0
    sessionCreateMock.mockImplementation(async (row: any) => ({
      id: `child-sess-${++createdCount}`,
      ...row,
    }))

    const parentSession: any = {
      id: 'parent-pub-1',
      owner_user_id: 'owner-1',
      token: 'public-widget-token',
      update: vi.fn(),
    }
    const parentPayload: any = {
      type: 'intake',
      mode: 'public_lead',
      vertical: 'video_memoir',
      locale: 'en',
      maxCustomerTurns: 10,
      customerTurnsUsed: 0,
      maxFeedbackRounds: 3,
      brandProfileSnapshot: { brandName: 'Studio' },
      turns: [],
    }

    const visitorA = await spawnVisitorIntakeSessionFromPublicLead({
      parentSession,
      parentPayload,
      locale: 'en',
    })
    const visitorB = await spawnVisitorIntakeSessionFromPublicLead({
      parentSession,
      parentPayload,
      locale: 'es',
    })

    expect(visitorA.token).not.toBe(visitorB.token)
    expect(visitorA.payload.mode).toBe('single_project')
    expect(visitorA.payload.parentPublicToken).toBe('public-widget-token')
    expect(visitorB.payload.locale).toBe('es')
    expect(parentSession.update).not.toHaveBeenCalled()
  })

  it('matches uploaded continuity photos to beats and runs photo-likeness Blueprint iteration passing referenceImages', async () => {
    const photos = [
      {
        slotId: 'char-1',
        slotType: 'character' as const,
        slotName: 'Maria (Age 70)',
        imageUrl: 'https://blob.test/maria.jpg',
        uploadedAt: '2026-12-19T00:00:00Z',
      },
      {
        slotId: 'loc-1',
        slotType: 'location' as const,
        slotName: 'Lakehouse Porch',
        imageUrl: 'https://blob.test/porch.jpg',
        uploadedAt: '2026-12-19T00:00:00Z',
      },
      {
        slotId: 'prop-1',
        slotType: 'prop' as const,
        slotName: 'Brass Compass',
        imageUrl: 'https://blob.test/compass.jpg',
        uploadedAt: '2026-12-19T00:00:00Z',
      },
    ]

    const matched = matchContinuityReferencesForBeat(
      {
        title: 'Sunset on the Porch',
        synopsis: 'Maria holds the old Brass Compass while looking out from the Lakehouse Porch.',
        characters: ['Maria'],
        settingHint: 'Lakehouse Porch at golden hour',
      },
      photos
    )
    expect(matched).toHaveLength(3)
    expect(matched.map((m) => m.slotType)).toEqual(['character', 'location', 'prop'])

    generateImageMock.mockResolvedValue('data:image/png;base64,iVBORw0KGgo=')
    uploadBlobMock.mockResolvedValue('https://blob.test/reillustrated-beat-1.png')
    projectFindByPkMock.mockResolvedValue({
      id: 'proj-photo-1',
      metadata: { clientOrder: {} },
      update: vi.fn().mockResolvedValue(undefined),
    })
    resolveShareMock.mockResolvedValue({
      accessRole: 'primary_customer',
      session: { id: 'sess-photo-1', project_id: 'proj-photo-1', owner_user_id: 'owner-1' },
      payload: {
        type: 'blueprint',
        projectId: 'proj-photo-1',
        variantId: 'v1',
        treatment: {
          title: 'Family Story',
          beats: [
            {
              title: 'Sunset on the Porch',
              synopsis: 'Maria sits on the Lakehouse Porch with her Brass Compass.',
              characters: ['Maria'],
            },
          ],
        },
        continuityReferencePhotos: photos,
        shareSettings: {
          allowPhotoLikenessIteration: true,
          roundsUsed: 0,
          maxFeedbackRounds: 3,
          customerEmail: 'client@example.com',
          customerName: 'Maria',
          brandProfileSnapshot: { brandName: 'Legacy Films' },
        },
      },
    })

    const res = await applyCustomerContinuityPhotosIteration({
      token: 'tok-photo-1',
      locale: 'en',
      origin: 'https://sceneflowai.studio',
    })

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.roundsUsed).toBe(1)
      expect(res.generatedCount).toBe(1)
    }
    expect(generateImageMock).toHaveBeenCalledWith(
      expect.stringContaining('reference photo'),
      expect.objectContaining({
        skipFaceMesh: false,
        referenceImages: expect.arrayContaining([
          expect.objectContaining({ imageUrl: 'https://blob.test/maria.jpg' }),
          expect.objectContaining({ imageUrl: 'https://blob.test/porch.jpg' }),
        ]),
      })
    )
  })

  it('enforces Storyboard MP4 policy gating and compiles a deterministic 1080p Ken Burns RenderJobSpec', () => {
    expect(
      resolveStoryboardMp4AccessPolicy({ storyboardMp4Policy: 'disabled' }).allowed
    ).toBe(false)

    const lockedAddon = resolveStoryboardMp4AccessPolicy({
      storyboardMp4Policy: 'paid_addon',
      storyboardMp4AddonPriceUsd: 129,
      storyboardMp4Unlocked: false,
    })
    expect(lockedAddon.allowed).toBe(false)
    expect(lockedAddon.addonPriceUsd).toBe(129)

    const unlockedAddon = resolveStoryboardMp4AccessPolicy({
      storyboardMp4Policy: 'paid_addon',
      storyboardMp4AddonPriceUsd: 129,
      storyboardMp4Unlocked: true,
    })
    expect(unlockedAddon.allowed).toBe(true)
    expect(unlockedAddon.watermarked).toBe(false)

    const preview = resolveStoryboardMp4AccessPolicy({
      storyboardMp4Policy: 'watermarked_preview',
    })
    expect(preview.allowed).toBe(true)
    expect(preview.watermarked).toBe(true)

    const built = buildBlueprintStoryboardRenderSpec({
      jobId: 'job-mp4-1',
      projectId: 'proj-mp4-1',
      sessionId: 'sess-mp4-1',
      language: 'en',
      watermarked: false,
      origin: 'https://sceneflowai.studio',
      payload: {
        type: 'blueprint',
        projectId: 'proj-mp4-1',
        variantId: 'v1',
        treatment: {
          title: 'Golden Anniversary Tribute',
          beats: [
            { title: 'Chapter 1', imageUrl: 'https://cdn.test/b1.png' },
            { title: 'Chapter 2', imageUrl: 'https://cdn.test/b2.png' },
          ],
        },
        beatAudioByLanguage: {
          en: {
            '0': { url: 'https://cdn.test/b1.mp3', durationMs: 9500, textHash: 'h1' },
            '1': { url: 'https://cdn.test/b2.mp3', durationMs: 7500, textHash: 'h2' },
          },
        },
        chapterMusicUrl: 'https://cdn.test/score.mp3',
      },
    })

    expect('error' in built).toBe(false)
    if (!('error' in built)) {
      expect(built.segmentCount).toBe(2)
      expect(built.audioClipCount).toBe(3) // 2 beat narrations + 1 background score
      expect(built.jobSpec.resolution).toBe('1080p')
      expect(built.jobSpec.fps).toBe(24)
      expect(built.jobSpec.segments[1].transitionIn).toBe('dissolve')
      expect(built.sourceHash).toHaveLength(16)
    }
  })
})

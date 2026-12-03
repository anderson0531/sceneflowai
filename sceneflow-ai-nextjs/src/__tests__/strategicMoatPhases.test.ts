import { describe, it, expect, afterEach } from 'vitest'
import {
  buildAttemptTelemetryMeta,
  summarizeProviderAttemptEfficiency,
} from '@/lib/models/providerRunTelemetry'
import { buildRemasterPlan } from '@/lib/projects/remasterProject'
import {
  buildCompanionWorldVaultDto,
  isNetworkWatchEnabled,
  slugifyNetworkTitle,
} from '@/lib/network/networkCatalogService'
import {
  buildHlsPackagingJobConfig,
  submitNetworkHlsTranscodeJob,
} from '@/lib/network/transcoderPackaging'
import { qualifyWatchHeartbeat } from '@/lib/network/qualifiedWatch'
import {
  referralBountyForMonth,
  settleMonthlyWatchPool,
} from '@/lib/network/poolSettlement'

describe('Phase 1.2: Provider Run Regeneration & Cost-Per-Usable-Second Telemetry', () => {
  it('builds attempt telemetry metadata and computes effective cost per usable second', () => {
    const m1 = buildAttemptTelemetryMeta({
      attemptNumber: 1,
      audienceResonanceScore: 88,
      usableSeconds: 8,
    })
    const m2 = buildAttemptTelemetryMeta({
      attemptNumber: 2,
      pickupReason: 'character_drift',
      parentRunId: 'run-1',
      usableSeconds: 8,
    })

    expect(m1.isRetry).toBe(false)
    expect(m2.isRetry).toBe(true)
    expect(m2.pickupReason).toBe('character_drift')

    const rollup = summarizeProviderAttemptEfficiency([
      {
        provider: 'vertex',
        model: 'veo-3.1',
        operation: 'segment_video',
        status: 'failed',
        estimatedCogsUsd: 0.4,
        meta: m1,
      },
      {
        provider: 'vertex',
        model: 'veo-3.1',
        operation: 'segment_video',
        status: 'succeeded',
        estimatedCogsUsd: 0.4,
        meta: m2,
      },
      {
        provider: 'kling',
        model: 'kling-v3-omni',
        operation: 'segment_video',
        status: 'succeeded',
        estimatedCogsUsd: 0.5,
        meta: buildAttemptTelemetryMeta({ attemptNumber: 1, usableSeconds: 10 }),
      },
    ])

    const veo = rollup.find((r) => r.provider === 'vertex')!
    const kling = rollup.find((r) => r.provider === 'kling')!

    expect(veo.firstPassRate).toBe(0)
    expect(veo.retryRate).toBe(0.5)
    expect(veo.pickupReasonCounts).toEqual({ character_drift: 1 })
    expect(veo.effectiveCostPerUsableSecond).toBeGreaterThan(kling.effectiveCostPerUsableSecond)
    expect(kling.firstPassRate).toBe(1)
  })
})

describe('Phase 1.4: One-Click Series / Project Remaster Planner', () => {
  it('snapshots prior cut metadata and binds target capability envelope', () => {
    const { remaster, nextMetadata } = buildRemasterPlan({
      projectMetadata: {
        finalCut: { exportedMasterUrl: 'https://cdn.example.com/v1-master.mp4' },
        visionPhase: {
          scenes: [{ id: 's1' }, { id: 's2' }],
          production: {
            scenes: {
              s1: { segments: [{ id: 'seg1' }, { id: 'seg2' }] },
              s2: { segments: [{ id: 'seg3' }] },
            },
          },
          streams: [
            { language: 'en', mp4Url: 'https://cdn.example.com/en.mp4' },
            { language: 'es', mp4Url: 'https://cdn.example.com/es.mp4' },
          ],
        },
      },
      requestedBy: 'user-1',
      targetMode: 'standard',
      targetQuality: 'final',
      targetResolution: '4k',
      enableAudio2FaceLipSync: true,
    })

    expect(remaster.status).toBe('queued')
    expect(remaster.sceneCount).toBe(2)
    expect(remaster.segmentCount).toBe(3)
    expect(remaster.targetLanguages).toEqual(['en', 'es'])
    expect(remaster.sourceSnapshot.exportedMasterUrl).toBe('https://cdn.example.com/v1-master.mp4')
    expect(remaster.capabilityEnvelope.provider).toBe('vertex')
    expect(remaster.enableTensorRtVsr).toBe(true)
    expect(remaster.enableAudio2FaceLipSync).toBe(true)
    expect((nextMetadata.remasterHistory as unknown[]).length).toBe(1)
  })
})

describe('Phase 2–3: SceneFlow Network Feature Gate, HLS Transcoder, Companion Vault & Settlement', () => {
  const prevWatchFlag = process.env.NETWORK_WATCH_ENABLED
  const prevPublicFlag = process.env.NEXT_PUBLIC_NETWORK_WATCH_ENABLED

  afterEach(() => {
    if (prevWatchFlag === undefined) delete process.env.NETWORK_WATCH_ENABLED
    else process.env.NETWORK_WATCH_ENABLED = prevWatchFlag
    if (prevPublicFlag === undefined) delete process.env.NEXT_PUBLIC_NETWORK_WATCH_ENABLED
    else process.env.NEXT_PUBLIC_NETWORK_WATCH_ENABLED = prevPublicFlag
  })

  it('keeps public Watch disabled by default unless explicitly enabled', () => {
    delete process.env.NETWORK_WATCH_ENABLED
    delete process.env.NEXT_PUBLIC_NETWORK_WATCH_ENABLED
    expect(isNetworkWatchEnabled()).toBe(false)

    process.env.NETWORK_WATCH_ENABLED = 'true'
    expect(isNetworkWatchEnabled()).toBe(true)
  })

  it('builds 360p/720p/1080p HLS Transcoder job spec and runs safely in dry-run mode', async () => {
    const config = buildHlsPackagingJobConfig({
      titleId: 'title-white-city',
      inputUri: 'gs://sceneflow-archive/white-city-4k.mp4',
      outputUriPrefix: 'gs://sceneflow-network-hls/titles/white-city',
      locales: ['en', 'es', 'pt'],
    })

    const manifests = (config.config as any).manifests
    expect(manifests[0].type).toBe('HLS')
    expect(manifests[0].muxStreams).toEqual(['hls-360p', 'hls-720p', 'hls-1080p'])

    const res = await submitNetworkHlsTranscodeJob({
      titleId: 'title-white-city',
      inputUri: 'gs://sceneflow-archive/white-city-4k.mp4',
      outputUriPrefix: 'gs://sceneflow-network-hls/titles/white-city',
    })
    expect(res.mode).toBe('dry_run')
    expect(res.hlsManifestUri).toBe('gs://sceneflow-network-hls/titles/white-city/master.m3u8')
  })

  it('builds a clean World Vault companion DTO and enforces Watch heartbeat + pool settlement rules', () => {
    expect(slugifyNetworkTitle('The White City Current: Ep 1')).toBe('the-white-city-current-ep-1')

    const companion = buildCompanionWorldVaultDto({
      titleRecord: {
        id: 't1',
        slug: 'the-white-city-current',
        title: 'The White City Current',
        logline: 'A disgraced reporter breaches a subterranean bunker.',
        locales: ['en', 'es'],
        companionVaultEnabled: true,
      },
      seriesMetadata: {
        synopsis: 'Season 1 synopsis',
        aesthetic: 'Anamorphic Photorealism',
        productionBible: {
          characters: [{ name: 'Gideon Croft', role: 'Lead', description: 'Archivist' }],
        },
      },
    })

    expect(companion.seriesSynopsis).toBe('Season 1 synopsis')
    expect(companion.cast[0]?.name).toBe('Gideon Croft')

    expect(
      qualifyWatchHeartbeat(
        {
          titleId: 't1',
          accountId: 'viewer-1',
          creatorUserId: 'creator-1',
          atMs: Date.now(),
          deltaSeconds: 30,
          isSubscriber: true,
          isTrailer: false,
          isVisible: true,
          titleElapsedSeconds: 60,
        },
        0
      )
    ).toEqual({ ok: true, seconds: 30 })

    expect(
      qualifyWatchHeartbeat(
        {
          titleId: 't1',
          accountId: 'creator-1',
          creatorUserId: 'creator-1',
          atMs: Date.now(),
          deltaSeconds: 30,
          isSubscriber: true,
          isTrailer: false,
          isVisible: true,
          titleElapsedSeconds: 60,
        },
        0
      )
    ).toEqual({ ok: false, reason: 'self_watch' })

    const pool = settleMonthlyWatchPool({
      grossWatchRevenue: 5000,
      paymentGatewayFees: 250,
      hostingAndCdnCost: 300,
      transcodeCost: 50,
      qualifiedMinutesByTitle: { t1: 750, t2: 250 },
    })
    expect(pool.netRevenue).toBe(4400)
    expect(pool.creatorPool).toBe(2200)
    expect(pool.shares).toEqual([
      { titleId: 't1', qualifiedMinutes: 750, poolShare: 1650 },
      { titleId: 't2', qualifiedMinutes: 250, poolShare: 550 },
    ])
    expect(referralBountyForMonth(12)).toBe(12)
  })
})

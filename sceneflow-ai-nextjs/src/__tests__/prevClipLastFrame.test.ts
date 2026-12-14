import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SceneSegment } from '@/components/vision/scene-production/types'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import {
  cacheLastFrameUrlOnSegments,
  findPreviousActiveBeat,
  resolveOrExtractClipLastFrameUrl,
  resolvePreviousShotClipEndSource,
  resolveSegmentClipEndSource,
} from '@/lib/vision/prevClipLastFrame'
import { buildBeatVideoClips } from '@/lib/scene/buildBeatVideoClips'

function makeBeat(overrides: Partial<SceneBeat> & { beatId: string; sequenceIndex: number }): SceneBeat {
  return {
    kind: 'action',
    actionDescription: `Action for ${overrides.beatId}`,
    ...overrides,
  } as SceneBeat
}

function makeSegment(overrides: Partial<SceneSegment> & { segmentId: string; sequenceIndex: number }): SceneSegment {
  return {
    startTime: 0,
    endTime: 6,
    status: 'READY',
    assetType: null,
    activeAssetUrl: null,
    references: {
      characterIds: [],
      sceneRefIds: [],
      objectRefIds: [],
    },
    takes: [],
    ...overrides,
  }
}

function readSource(relPath: string): string {
  return readFileSync(join(process.cwd(), relPath), 'utf8')
}

describe('prevClipLastFrame resolution & caching', () => {
  it('returns undefined for the first shot and when previous shot has only pre-vis stills (no rendered clip)', () => {
    const beats = [
      makeBeat({ beatId: 'bt_1', sequenceIndex: 0, storyboardEndImageUrl: 'https://blob.test/previs-end-1.png' }),
      makeBeat({ beatId: 'bt_2', sequenceIndex: 1 }),
    ]
    const segments = [
      makeSegment({
        segmentId: 'seg_1',
        sequenceIndex: 0,
        beatId: 'bt_1',
        assetType: 'image',
        activeAssetUrl: 'https://blob.test/previs-still-1.png',
        references: {
          startFrameUrl: 'https://blob.test/previs-start-1.png',
          endFrameUrl: 'https://blob.test/previs-end-1.png',
          characterIds: [],
          sceneRefIds: [],
          objectRefIds: [],
        },
      }),
    ]

    expect(
      resolvePreviousShotClipEndSource({ beats, currentBeatId: 'bt_1', segments })
    ).toBeUndefined()

    // Must NEVER confuse pre-vis endFrameUrl with a rendered video clip's last frame
    expect(
      resolvePreviousShotClipEndSource({ beats, currentBeatId: 'bt_2', segments })
    ).toBeUndefined()
  })

  it('resolves cached lastFrameUrl from a previous REF-generated video clip with zero stills', () => {
    const beats = [
      makeBeat({ beatId: 'bt_1', sequenceIndex: 0 }),
      makeBeat({ beatId: 'bt_2', sequenceIndex: 1 }),
    ]
    const segments = [
      makeSegment({
        segmentId: 'seg_1',
        sequenceIndex: 0,
        beatId: 'bt_1',
        status: 'COMPLETE',
        assetType: 'video',
        generationMethod: 'REF',
        activeAssetUrl: 'https://blob.test/shot1-ref.mp4',
        currentTakeId: 'take-1',
        takes: [
          {
            id: 'take-1',
            createdAt: '2026-12-14T10:00:00.000Z',
            assetUrl: 'https://blob.test/shot1-ref.mp4',
            lastFrameUrl: 'https://blob.test/shot1-ref-last-frame.jpg',
            status: 'COMPLETE',
          },
        ],
      }),
    ]

    const resolved = resolvePreviousShotClipEndSource({
      beats,
      currentBeatId: 'bt_2',
      segments,
    })

    expect(resolved).toEqual({
      prevBeatNumber: 1,
      prevBeatId: 'bt_1',
      segmentId: 'seg_1',
      takeId: 'take-1',
      cachedLastFrameUrl: 'https://blob.test/shot1-ref-last-frame.jpg',
      videoUrl: 'https://blob.test/shot1-ref.mp4',
      hasRenderedClip: true,
    })
  })

  it('resolves playable videoUrl for on-demand extraction when cached lastFrameUrl is missing', () => {
    const beats = [
      makeBeat({ beatId: 'bt_1', sequenceIndex: 0 }),
      makeBeat({ beatId: 'bt_2', sequenceIndex: 1 }),
    ]
    const segments = [
      makeSegment({
        segmentId: 'seg_1',
        sequenceIndex: 0,
        beatId: 'bt_1',
        status: 'COMPLETE',
        assetType: 'video',
        activeAssetUrl: 'https://blob.test/shot1-no-cache.mp4',
        takes: [
          {
            id: 'take-1',
            createdAt: '2026-12-14T10:00:00.000Z',
            assetUrl: 'https://blob.test/shot1-no-cache.mp4',
            status: 'COMPLETE',
          },
        ],
      }),
    ]

    const resolved = resolvePreviousShotClipEndSource({
      beats,
      currentBeatId: 'bt_2',
      segments,
    })

    expect(resolved).toEqual({
      prevBeatNumber: 1,
      prevBeatId: 'bt_1',
      segmentId: 'seg_1',
      takeId: 'take-1',
      cachedLastFrameUrl: undefined,
      videoUrl: 'https://blob.test/shot1-no-cache.mp4',
      hasRenderedClip: true,
    })
  })

  it('respects restored take selection and does NOT leak a newer take lastFrameUrl', () => {
    const seg = makeSegment({
      segmentId: 'seg_1',
      sequenceIndex: 0,
      beatId: 'bt_1',
      status: 'COMPLETE',
      assetType: 'video',
      activeAssetUrl: 'https://blob.test/take1.mp4',
      currentTakeId: 'take-1',
      takes: [
        {
          id: 'take-1',
          createdAt: '2026-12-14T10:00:00.000Z',
          assetUrl: 'https://blob.test/take1.mp4',
          status: 'COMPLETE',
        },
        {
          id: 'take-2',
          createdAt: '2026-12-14T10:05:00.000Z',
          assetUrl: 'https://blob.test/take2.mp4',
          lastFrameUrl: 'https://blob.test/take2-last.jpg',
          status: 'COMPLETE',
        },
      ],
    })

    const resolved = resolveSegmentClipEndSource(seg)
    expect(resolved).toEqual({
      segmentId: 'seg_1',
      takeId: 'take-1',
      cachedLastFrameUrl: undefined,
      videoUrl: 'https://blob.test/take1.mp4',
      hasRenderedClip: true,
    })
  })

  it('picks the LAST continuation segment when the previous shot was split across multiple parts', () => {
    const beats = [
      makeBeat({ beatId: 'bt_1', sequenceIndex: 0 }),
      makeBeat({ beatId: 'bt_2', sequenceIndex: 1 }),
    ]
    const segments = [
      makeSegment({
        segmentId: 'seg_1_part1',
        sequenceIndex: 0,
        beatId: 'bt_1',
        status: 'COMPLETE',
        assetType: 'video',
        activeAssetUrl: 'https://blob.test/shot1-part1.mp4',
        dialoguePortion: { lineId: 'l1', partIndex: 0, partCount: 2, excerpt: 'Part one' },
        takes: [
          {
            id: 't-p1',
            createdAt: '2026-12-14T10:00:00.000Z',
            assetUrl: 'https://blob.test/shot1-part1.mp4',
            lastFrameUrl: 'https://blob.test/shot1-part1-end.jpg',
            status: 'COMPLETE',
          },
        ],
      }),
      makeSegment({
        segmentId: 'seg_1_part2',
        sequenceIndex: 1,
        beatId: 'bt_1',
        status: 'COMPLETE',
        assetType: 'video',
        activeAssetUrl: 'https://blob.test/shot1-part2.mp4',
        dialoguePortion: { lineId: 'l1', partIndex: 1, partCount: 2, excerpt: 'Part two' },
        takes: [
          {
            id: 't-p2',
            createdAt: '2026-12-14T10:01:00.000Z',
            assetUrl: 'https://blob.test/shot1-part2.mp4',
            lastFrameUrl: 'https://blob.test/shot1-part2-end.jpg',
            status: 'COMPLETE',
          },
        ],
      }),
    ]

    const resolved = resolvePreviousShotClipEndSource({
      beats,
      currentBeatId: 'bt_2',
      segments,
    })
    expect(resolved?.segmentId).toBe('seg_1_part2')
    expect(resolved?.cachedLastFrameUrl).toBe('https://blob.test/shot1-part2-end.jpg')
  })

  it('skips excluded beats when locating the previous shot', () => {
    const beats = [
      makeBeat({ beatId: 'bt_1', sequenceIndex: 0 }),
      makeBeat({ beatId: 'bt_2', sequenceIndex: 1, excluded: true }),
      makeBeat({ beatId: 'bt_3', sequenceIndex: 2 }),
    ]
    const prev = findPreviousActiveBeat(beats, 'bt_3')
    expect(prev?.prevBeat.beatId).toBe('bt_1')
    expect(prev?.prevBeatNumber).toBe(1)

    const segments = [
      makeSegment({
        segmentId: 'seg_1',
        sequenceIndex: 0,
        beatId: 'bt_1',
        status: 'COMPLETE',
        assetType: 'video',
        activeAssetUrl: 'https://blob.test/shot1.mp4',
      }),
    ]

    const resolved = resolvePreviousShotClipEndSource({
      beats,
      currentBeatId: 'bt_3',
      segments,
    })
    expect(resolved?.prevBeatId).toBe('bt_1')
    expect(resolved?.prevBeatNumber).toBe(1)
    expect(resolved?.videoUrl).toBe('https://blob.test/shot1.mp4')
  })

  it('prefers localized stream clip when viewing a non-English stream', () => {
    const beats = [
      makeBeat({ beatId: 'bt_1', sequenceIndex: 0 }),
      makeBeat({ beatId: 'bt_2', sequenceIndex: 1 }),
    ]
    const segments = [
      makeSegment({
        segmentId: 'seg_1',
        sequenceIndex: 0,
        beatId: 'bt_1',
        status: 'COMPLETE',
        assetType: 'video',
        activeAssetUrl: 'https://blob.test/shot1-en.mp4',
        takes: [
          {
            id: 'en-1',
            createdAt: '2026-12-14T10:00:00.000Z',
            assetUrl: 'https://blob.test/shot1-en.mp4',
            lastFrameUrl: 'https://blob.test/shot1-en-last.jpg',
            status: 'COMPLETE',
          },
        ],
        languageVersions: {
          es: {
            currentTakeId: 'es-1',
            takes: [
              {
                id: 'es-1',
                createdAt: '2026-12-14T11:00:00.000Z',
                assetUrl: 'https://blob.test/shot1-es.mp4',
                lastFrameUrl: 'https://blob.test/shot1-es-last.jpg',
                status: 'COMPLETE',
              },
            ],
          },
        },
      }),
    ]

    const resolvedEs = resolvePreviousShotClipEndSource({
      beats,
      currentBeatId: 'bt_2',
      segments,
      streamLanguage: 'es',
    })
    expect(resolvedEs?.languageKey).toBe('es')
    expect(resolvedEs?.cachedLastFrameUrl).toBe('https://blob.test/shot1-es-last.jpg')

    const resolvedFr = resolvePreviousShotClipEndSource({
      beats,
      currentBeatId: 'bt_2',
      segments,
      streamLanguage: 'fr',
    })
    // Falls back cleanly to English master when French clip hasn't been generated yet
    expect(resolvedFr?.languageKey).toBeUndefined()
    expect(resolvedFr?.cachedLastFrameUrl).toBe('https://blob.test/shot1-en-last.jpg')
  })

  it('resolveOrExtractClipLastFrameUrl uses cached URL immediately and extracts on demand when absent', async () => {
    const extractor = vi.fn(async () => 'https://blob.test/extracted-last.jpg')

    const fast = await resolveOrExtractClipLastFrameUrl(
      {
        prevBeatNumber: 1,
        prevBeatId: 'bt_1',
        segmentId: 'seg_1',
        cachedLastFrameUrl: 'https://blob.test/cached-last.jpg',
        videoUrl: 'https://blob.test/shot1.mp4',
        hasRenderedClip: true,
      },
      extractor
    )
    expect(fast).toEqual({ url: 'https://blob.test/cached-last.jpg', extractedNow: false })
    expect(extractor).not.toHaveBeenCalled()

    const extracted = await resolveOrExtractClipLastFrameUrl(
      {
        prevBeatNumber: 1,
        prevBeatId: 'bt_1',
        segmentId: 'seg_1',
        videoUrl: 'https://blob.test/shot1.mp4',
        hasRenderedClip: true,
      },
      extractor
    )
    expect(extracted).toEqual({ url: 'https://blob.test/extracted-last.jpg', extractedNow: true })
    expect(extractor).toHaveBeenCalledWith('https://blob.test/shot1.mp4', 'seg_1')
  })

  it('cacheLastFrameUrlOnSegments stores extracted URL onto matching take only', () => {
    const segments = [
      makeSegment({
        segmentId: 'seg_1',
        sequenceIndex: 0,
        beatId: 'bt_1',
        status: 'COMPLETE',
        assetType: 'video',
        activeAssetUrl: 'https://blob.test/shot1.mp4',
        takes: [
          {
            id: 'take-1',
            createdAt: '2026-12-14T10:00:00.000Z',
            assetUrl: 'https://blob.test/shot1.mp4',
            status: 'COMPLETE',
          },
          {
            id: 'take-2',
            createdAt: '2026-12-14T10:05:00.000Z',
            assetUrl: 'https://blob.test/shot1-v2.mp4',
            status: 'COMPLETE',
          },
        ],
      }),
    ]

    const updated = cacheLastFrameUrlOnSegments(segments, {
      segmentId: 'seg_1',
      takeId: 'take-1',
      lastFrameUrl: 'https://blob.test/shot1-extracted.jpg',
    })

    expect(updated[0].takes[0].lastFrameUrl).toBe('https://blob.test/shot1-extracted.jpg')
    expect(updated[0].takes[0].thumbnailUrl).toBe('https://blob.test/shot1-extracted.jpg')
    expect(updated[0].takes[1].lastFrameUrl).toBeUndefined()
  })

  it('buildBeatVideoClips attaches previousClipEndSource for REF -> Frames handoff', () => {
    const scene = {
      sceneId: 'scene-0',
      beats: [
        makeBeat({ beatId: 'bt_1', sequenceIndex: 0 }),
        makeBeat({ beatId: 'bt_2', sequenceIndex: 1 }),
      ],
    }
    const segments = [
      makeSegment({
        segmentId: 'seg_1',
        sequenceIndex: 0,
        beatId: 'bt_1',
        status: 'COMPLETE',
        assetType: 'video',
        generationMethod: 'REF',
        activeAssetUrl: 'https://blob.test/shot1-ref.mp4',
      }),
      makeSegment({
        segmentId: 'seg_2',
        sequenceIndex: 1,
        beatId: 'bt_2',
      }),
    ]

    const clips = buildBeatVideoClips({
      scene,
      segments,
      queue: [],
      videoSourceMethod: 'reference',
    })

    expect(clips[0].previousClipEndSource).toBeUndefined()
    expect(clips[1].previousClipEndSource).toEqual({
      prevBeatNumber: 1,
      prevBeatId: 'bt_1',
      segmentId: 'seg_1',
      takeId: undefined,
      cachedLastFrameUrl: undefined,
      videoUrl: 'https://blob.test/shot1-ref.mp4',
      hasRenderedClip: true,
    })
  })
})

describe('/api/segments/upload-frame route', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.restoreAllMocks()
  })

  it('returns 401 when unauthenticated and uploads to Vercel Blob when authenticated', async () => {
    const mockGetServerSession = vi.fn()
    const mockUploadImageToBlob = vi.fn(async () => 'https://abc.public.blob.vercel-storage.com/projects/proj_1/images/frames/seg_1-last_frame.jpg')
    const mockGetPublicBlobToken = vi.fn(() => 'vercel_blob_rw_test_token')

    vi.doMock('next-auth', () => ({
      getServerSession: mockGetServerSession,
    }))
    vi.doMock('@/lib/auth', () => ({
      authOptions: {},
    }))
    vi.doMock('@/lib/storage/blob', () => ({
      uploadImageToBlob: mockUploadImageToBlob,
      getPublicBlobToken: mockGetPublicBlobToken,
    }))
    vi.doMock('@/lib/storage/gcsAssets', () => ({
      uploadBase64ImageToGCS: vi.fn(),
    }))

    const { POST } = await import('@/app/api/segments/upload-frame/route')

    mockGetServerSession.mockResolvedValueOnce(null)
    const unauthRes = await POST(
      new Request('https://sceneflowai.studio/api/segments/upload-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
          filename: 'segments/seg_1/last_frame.jpg',
          projectId: 'proj_1',
        }),
      }) as any
    )
    expect(unauthRes.status).toBe(401)

    mockGetServerSession.mockResolvedValueOnce({ user: { id: 'user_1' } })
    const okRes = await POST(
      new Request('https://sceneflowai.studio/api/segments/upload-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
          filename: 'segments/seg_1/last_frame.jpg',
          projectId: 'proj_1',
        }),
      }) as any
    )
    expect(okRes.status).toBe(200)
    const payload = await okRes.json()
    expect(payload.success).toBe(true)
    expect(payload.url).toContain('public.blob.vercel-storage.com')
    expect(mockUploadImageToBlob).toHaveBeenCalledTimes(1)
    expect(mockUploadImageToBlob.mock.calls[0][1]).toMatch(/^frames\/segments-seg_1-last_frame-\d+\.jpg$/)
    expect(mockUploadImageToBlob.mock.calls[0][2]).toBe('proj_1')
  })

  it('uploadFrameToServer forwards optional projectId to /api/segments/upload-frame', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, url: 'https://blob.test/uploaded.jpg' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )
    const { uploadFrameToServer } = await import('@/lib/video/clientVideoUtils')
    const url = await uploadFrameToServer(
      'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      'segments/seg_1/last_frame.jpg',
      'proj_42'
    )
    expect(url).toBe('https://blob.test/uploaded.jpg')
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [, init] = fetchSpy.mock.calls[0]
    expect(JSON.parse(String(init?.body))).toEqual({
      image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      filename: 'segments/seg_1/last_frame.jpg',
      projectId: 'proj_42',
    })
  })
})

describe('Previous clip end-frame continuity UI & handler wiring', () => {
  it('exposes Use Shot N Clip End as Start in Stills (SceneStoryboardFrameViewer)', () => {
    const src = readSource('src/components/vision/SceneStoryboardFrameViewer.tsx')
    expect(src).toContain('resolvePreviousShotClipEndSource')
    expect(src).toContain('onUsePrevClipEndFrameAsStart')
    expect(src).toContain('Clip End as Start')
  })

  it('exposes Use Shot N Clip End as Start in Clips (BeatVideoGallery) even when in References mode', () => {
    const gallery = readSource('src/components/vision/scene-production/BeatVideoGallery.tsx')
    expect(gallery).toContain('previousClipEndSource?.hasRenderedClip')
    expect(gallery).toContain('onUsePrevClipEndFrameAsStart')
    expect(gallery).toContain('Clip End as Start')

    const consoleSrc = readSource('src/components/vision/scene-production/DirectorConsoleImpl.tsx')
    expect(consoleSrc).toContain('onUsePrevClipEndFrameAsStart')
    expect(consoleSrc).toContain("onVideoSourceMethodChange?.('frame')")
  })

  it('wires handleUsePrevClipEndFrameAsStart through ScriptPanel and Vision page with production sync', () => {
    const scriptPanel = readSource('src/components/vision/ScriptPanel.tsx')
    expect(scriptPanel).toContain('onUsePrevClipEndFrameAsStart')
    expect(scriptPanel).toContain('productionSegments={sceneProductionData?.segments}')

    const pageSrc = readSource('src/app/dashboard/workflow/vision/[projectId]/page.tsx')
    expect(pageSrc).toContain('handleUsePrevClipEndFrameAsStart')
    expect(pageSrc).toContain('cacheLastFrameUrlOnSegments')
    expect(pageSrc).toContain('syncBeatStartFrameToProduction(sceneId, beatId, clipLastFrameUrl)')
    expect(pageSrc).toContain('onUsePrevClipEndFrameAsStart={handleUsePrevClipEndFrameAsStart}')
  })
})

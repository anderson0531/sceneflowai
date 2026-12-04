import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const ROOT = path.resolve(__dirname, '..')

const mockFindActiveShareProject = vi.fn()
const mockSequelizeQuery = vi.fn(async () => [])

vi.mock('@/lib/storyboard/shareProjectLookup', () => ({
  findActiveShareProject: (...args: unknown[]) => mockFindActiveShareProject(...args),
}))

vi.mock('../../models/Project', () => ({
  default: {},
}))

vi.mock('@/lib/producer/producerProfileService', () => ({
  getOrCreateProducerProfile: vi.fn(async () => null),
  toBrandProfileSnapshot: vi.fn(() => ({})),
}))

vi.mock('@/config/database', () => ({
  sequelize: {
    query: (...args: unknown[]) => mockSequelizeQuery(...args),
  },
  withDatabaseSelfHeal: vi.fn(async (op: () => Promise<unknown>) => op()),
}))

describe('Shared Project Screening Room & Property Tour Blob Media Fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('keeps readFinalCutSelection in a server-safe module without "use client"', async () => {
    const serverHelperSrc = fs.readFileSync(
      path.join(ROOT, 'lib/final-cut/finalCutSelection.ts'),
      'utf8'
    )
    expect(serverHelperSrc).not.toContain("'use client'")
    expect(serverHelperSrc).not.toContain('"use client"')

    const routeSrc = fs.readFileSync(
      path.join(ROOT, 'app/api/vision/shared-project/[shareToken]/route.ts'),
      'utf8'
    )
    expect(routeSrc).toContain("@/lib/final-cut/finalCutSelection")
    expect(routeSrc).not.toContain("@/hooks/final-cut/useFinalCutSelection")

    const { readFinalCutSelection } = await import('@/lib/final-cut/finalCutSelection')
    const selection = readFinalCutSelection({
      finalCut: { format: 'full-video', language: 'en', presetId: 'all-video' },
    })
    expect(selection).toEqual({
      format: 'full-video',
      language: 'en',
      presetId: 'all-video',
      perSceneOverrides: {},
    })
  })

  it('serves GET /api/vision/shared-project/TheWhiteCityCurrent with HTTP 200', async () => {
    mockFindActiveShareProject.mockResolvedValueOnce({
      id: 'proj-white-city-1',
      title: 'The White City Current',
      user_id: 'user-1',
      updatedAt: new Date('2026-12-01T00:00:00Z'),
      metadata: {
        screeningRoomShareLink: {
          shareToken: 'tok-white-city',
          slug: 'TheWhiteCityCurrent',
          isActive: true,
          viewCount: 10,
          allowFeedback: false,
          allowedFeatures: { translation: true, download: false, captions: true },
        },
        finalCut: {
          format: 'full-video',
          language: 'en',
          presetId: 'all-video',
        },
        visionPhase: {
          script: {
            script: {
              scenes: [
                {
                  id: 'scene-1',
                  sceneNumber: 1,
                  heading: 'INT. SUBSTATION - NIGHT',
                  narration: 'High-voltage relays hum across the Loop.',
                },
              ],
            },
          },
          scenes: [],
          characters: [],
          production: { scenes: {} },
        },
      },
    })

    const { GET } = await import('@/app/api/vision/shared-project/[shareToken]/route')
    const res = await GET(
      new NextRequest('https://www.sceneflowai.studio/api/vision/shared-project/TheWhiteCityCurrent'),
      { params: Promise.resolve({ shareToken: 'TheWhiteCityCurrent' }) }
    )

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.project.title).toBe('The White City Current')
    expect(json.project.shareToken).toBe('tok-white-city')
    expect(json.project.scenes).toHaveLength(1)
  })

  it('queries a single matching active share project via SQL LIMIT 1 instead of scanning all projects', () => {
    const lookupSrc = fs.readFileSync(
      path.join(ROOT, 'lib/storyboard/shareProjectLookup.ts'),
      'utf8'
    )
    expect(lookupSrc).toContain('LIMIT 1')
    expect(lookupSrc).not.toContain('Project.findAll()')
  })

  it('resolves gitignored property tour video/audio assets via getDemoMediaUrl CDN URLs', async () => {
    const { getDemoMediaUrl } = await import('@/lib/propertyTours/demoMediaUrls')
    expect(getDemoMediaUrl('clip-aerial-approach-golden.mp4')).toMatch(
      /^https:\/\/.*blob\.vercel-storage\.com\/property-tours\/demo\/clip-aerial-approach-golden\.mp4$/
    )
    expect(getDemoMediaUrl('narration-neighborhood-en.mp3')).toMatch(
      /^https:\/\/.*blob\.vercel-storage\.com\/property-tours\/demo\/narration-neighborhood-en\.mp3$/
    )

    for (const rel of [
      'components/landing/ImmersiveTourSpotlightSection.tsx',
      'components/marketing/RealEstateVerticalPage.tsx',
    ]) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8')
      expect(src).toContain("getDemoMediaUrl('clip-aerial-approach-golden.mp4')")
      expect(src).not.toContain("'/media/property-tours/demo/clip-aerial-approach-golden.mp4'")
      expect(src).not.toContain('"/media/property-tours/demo/clip-aerial-approach-golden.mp4"')
    }
  })
})

import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import {
  CHAPTER_MUSIC_VOLUME_SCALE,
  computeDynamicMusicLevels,
} from '@/lib/blueprint/chapterMusicPlayer'
import {
  CURATED_CINEMATIC_SCORE_URLS,
  getChapterMusicProfile,
  resolveChapterMusicMood,
  resolveShareChapterMusicSource,
} from '@/lib/blueprint/chapterBackgroundMusic'
import { analyzeBeatEmotion } from '@/lib/blueprint/blueprintEmotionalDirection'
import { buildBlueprintStoryboardRenderSpec } from '@/lib/blueprint/blueprintStoryboardMp4'

const mockRequireOwner = vi.fn()
const mockResolveShare = vi.fn()
const mockEnqueue = vi.fn()

vi.mock('@/lib/blueprint/shareAuth', () => ({
  requireOwnerForSession: (...args: unknown[]) => mockRequireOwner(...args),
  sessionDbId: (s: { id?: string }) => String(s?.id || ''),
}))

vi.mock('@/lib/blueprint/shareSession', () => ({
  resolveBlueprintShareByToken: (...args: unknown[]) => mockResolveShare(...args),
  getPayload: (session: { payload?: unknown }) => session?.payload ?? null,
}))

vi.mock('@/models/CollabSession', () => ({
  default: {
    findByPk: vi.fn().mockResolvedValue(null),
    update: vi.fn().mockResolvedValue([1]),
  },
}))

vi.mock('@/models/RenderJob', () => ({
  default: {
    findByPk: vi.fn().mockResolvedValue(null),
    create: vi.fn(),
    update: vi.fn(),
  },
}))

vi.mock('@/lib/blueprint/blueprintStoryboardMp4', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/blueprint/blueprintStoryboardMp4')>()
  return {
    ...actual,
    enqueueBlueprintStoryboardMp4Render: (...args: unknown[]) => mockEnqueue(...args),
  }
})

import { sequelize } from '@/config/database'

const ROOT = process.cwd()
const readSource = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

describe('1. Creator-only Storyboard MP4 rendering & share-screen download availability', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(sequelize, 'authenticate').mockResolvedValue(undefined)
  })

  it('removes the Render to MP4 button from BlueprintShareViewer and only shows download when rendered', () => {
    const viewerSrc = readSource('src/components/blueprint/BlueprintShareViewer.tsx')
    const shareGetRouteSrc = readSource('src/app/api/blueprint/share/[token]/route.ts')
    const sidePanelSrc = readSource('src/components/blueprint/SidePanelTabs.tsx')

    // Shared link never shows a Render MP4 trigger button or viewer render handler
    expect(viewerSrc).not.toContain('Render 1080p MP4')
    expect(viewerSrc).not.toContain('handleRequestStoryboardMp4')
    expect(viewerSrc).not.toContain('Unlock Clean MP4')

    // Shared link shows Download 1080p MP4 ONLY when completedMp4Entry has a downloadUrl
    expect(viewerSrc).toContain('completedMp4Entry?.downloadUrl')
    expect(viewerSrc).toContain('data-testid="share-storyboard-mp4-download"')
    expect(viewerSrc).toContain('Download 1080p MP4')

    // GET /api/blueprint/share/[token] includes storyboardMp4ByLanguage so downloads persist across reloads
    expect(shareGetRouteSrc).toContain('storyboardMp4ByLanguage: payload.storyboardMp4ByLanguage || {}')

    // Creator Collaborate side panel provides the creator-only Render & Download option
    expect(sidePanelSrc).toContain('data-testid="creator-storyboard-mp4-panel"')
    expect(sidePanelSrc).toContain('Render 1080p Storyboard MP4')
    expect(sidePanelSrc).toContain('Ready on Share Link')
    expect(sidePanelSrc).toContain('/render-mp4')
  })

  it('blocks non-owner POST requests to /api/blueprint/share/[token]/render-mp4 with 403', async () => {
    mockRequireOwner.mockResolvedValue({ ok: false, status: 401, error: 'Unauthorized' })

    const { POST } = await import('@/app/api/blueprint/share/[token]/render-mp4/route')
    const req = new NextRequest('https://sceneflowai.studio/api/blueprint/share/tok-1/render-mp4', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en' }),
    })

    const res = await POST(req, { params: Promise.resolve({ token: 'tok-1' }) })
    const data = await res.json()

    expect(res.status).toBe(403)
    expect(data.success).toBe(false)
    expect(data.error).toContain('restricted to the Blueprint creator')
    expect(mockEnqueue).not.toHaveBeenCalled()
  })

  it('allows authenticated Blueprint creator to trigger clean 1080p MP4 render with ownerBypass', async () => {
    const payload = {
      type: 'blueprint',
      projectId: 'proj-1',
      variantId: 'var-1',
      treatment: { title: 'Test Film', genre: 'Sci-Fi Thriller', beats: [] },
      sectionAudioLanguage: 'en',
    }
    mockRequireOwner.mockResolvedValue({
      ok: true,
      session: { id: 'sess-1', project_id: 'proj-1', owner_user_id: 'owner-1', payload },
    })
    mockEnqueue.mockResolvedValue({
      ok: true,
      cached: false,
      access: { policy: 'included', allowed: true, watermarked: false, unlocked: true, addonPriceUsd: 0, checkoutUrl: null },
      entry: { jobId: 'job-1', status: 'queued', sourceHash: 'abc123', watermarked: false, language: 'en', requestedAt: '2026-12-23T00:00:00Z' },
    })

    const { POST } = await import('@/app/api/blueprint/share/[token]/render-mp4/route')
    const req = new NextRequest('https://sceneflowai.studio/api/blueprint/share/tok-1/render-mp4', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'es' }),
    })

    const res = await POST(req, { params: Promise.resolve({ token: 'tok-1' }) })
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data.success).toBe(true)
    expect(mockEnqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        language: 'es',
        ownerBypass: true,
      })
    )
  })
})

describe('2. Full-screen Storyboard Player image controls', () => {
  it('provides full-screen image controls in transport bar, image overlay, header, and chapter cards with body portal', () => {
    const playerSrc = readSource('src/components/blueprint/BlueprintStoryboardPlayer.tsx')
    const reviewSectionSrc = readSource('src/components/blueprint/BlueprintReviewSection.tsx')
    const viewerSrc = readSource('src/components/blueprint/BlueprintShareViewer.tsx')

    // Portaled to document.body so full screen covers 100vw x 100dvh unclipped
    expect(playerSrc).toContain('createPortal(playerContent, document.body)')
    expect(playerSrc).toContain('w-screen h-[100dvh]')
    expect(playerSrc).toContain('data-testid="storyboard-image-fullscreen-btn"')
    expect(playerSrc).toContain('data-testid="storyboard-transport-fullscreen-btn"')
    expect(playerSrc).toContain('onDoubleClick={() => void handleToggleFullscreen()}')
    expect(playerSrc).toContain('initialFullscreen')

    // Chapter cards can open the Storyboard Player straight into full screen
    expect(reviewSectionSrc).toContain('onOpenStoryboardPlayer(i, { fullscreen: true })')
    expect(viewerSrc).toContain('initialFullscreen={storyboardStartFullscreen}')
  })

  it('defines static sf-kb-0..5 Ken Burns keyframes in globals.css, uses immediate linear sweeps, provides a toggle, and animates active inline chapters', () => {
    const globalsCss = readSource('src/app/globals.css')
    const playerSrc = readSource('src/components/blueprint/BlueprintStoryboardPlayer.tsx')
    const reviewSectionSrc = readSource('src/components/blueprint/BlueprintReviewSection.tsx')

    for (let i = 0; i < 6; i++) {
      expect(globalsCss).toContain(`@keyframes sf-kb-${i}`)
    }
    expect(globalsCss).toContain('@keyframes sf-kb-fade-in')

    // Player uses immediate linear Ken Burns motion with toggle & capped sweep duration
    expect(playerSrc).toContain("animationTimingFunction: 'linear'")
    expect(playerSrc).toContain('data-testid="storyboard-ken-burns-toggle"')
    expect(playerSrc).toContain('kenBurnsSweepSec')
    expect(playerSrc).toContain('sf-ken-burns-stage')

    // Inline chapter playback on Blueprint Share also animates the active beat image
    expect(reviewSectionSrc).toContain('getKenBurnsMotionForChapter(')
    expect(reviewSectionSrc).toContain("isPlayingThis && 'sf-ken-burns-img'")
  })
})

describe('3. Background music reduced to 30% volume', () => {
  it('attenuates ChapterMusicPlayer dynamic volume to 30% of prior level while preserving dramatic swells', () => {
    expect(CHAPTER_MUSIC_VOLUME_SCALE).toBe(0.3)

    const profile = getChapterMusicProfile('thriller_scifi')
    const intimate = analyzeBeatEmotion(
      { title: 'Quiet Reflection', synopsis: 'A gentle memory at home in morning light.' },
      1,
      10,
      { genre: 'Family Memoir' }
    )
    const climax = analyzeBeatEmotion(
      { title: 'Final Meltdown', synopsis: 'Catastrophic showdown at zero hour.' },
      8,
      10,
      { genre: 'Sci-Fi Thriller' }
    )

    const quietLevels = computeDynamicMusicLevels(profile, intimate.musicDynamics, 0.5)
    const climaxLevels = computeDynamicMusicLevels(profile, climax.musicDynamics, 0.8)

    // 30% of prior ~0.15-0.42 range -> ~0.04-0.13 range
    expect(quietLevels.mp3Volume).toBeGreaterThanOrEqual(0.024)
    expect(quietLevels.mp3Volume).toBeLessThanOrEqual(0.07)
    expect(climaxLevels.mp3Volume).toBeGreaterThan(quietLevels.mp3Volume * 2)
    expect(climaxLevels.mp3Volume).toBeLessThanOrEqual(0.14)
  })

  it('uses reduced 0.06 underscore volume and story-matched score in rendered Storyboard MP4 specs', () => {
    const built = buildBlueprintStoryboardRenderSpec({
      jobId: 'job-vol-1',
      projectId: 'proj-1',
      sessionId: 'sess-1',
      language: 'en',
      watermarked: false,
      payload: {
        type: 'blueprint',
        projectId: 'proj-1',
        variantId: 'v1',
        treatment: {
          title: 'Villa Maris',
          genre: 'Luxury Real Estate Property Tour',
          beats: [{ title: 'Arrival', imageUrl: 'https://cdn.test/villa-1.png' }],
        },
        beatAudioByLanguage: {
          en: { '0': { url: 'https://cdn.test/b0.mp3', durationMs: 8000, textHash: 'h0' } },
        },
      },
    })

    expect('error' in built).toBe(false)
    if (!('error' in built)) {
      const musicClip = built.jobSpec.audioClips.find((c) => c.type === 'music')
      expect(musicClip).toBeDefined()
      expect(musicClip?.volume).toBe(0.06)
      expect(musicClip?.url).toBe(CURATED_CINEMATIC_SCORE_URLS.luxury_ambient)
    }
  })
})

describe('4. Default background music matched accurately to the story', () => {
  it('anchors score selection on primary story genre/synopsis without false-positive keyword hijacking', () => {
    // Family memoir with "uplifting" in tone must NOT get hijacked into acoustic commercial music
    expect(
      resolveChapterMusicMood({
        title: 'Grandma Rosa at 80',
        genre: 'Family Memoir',
        tone: 'Warm, uplifting, heartfelt tribute to a beloved mentor',
        synopsis: 'Three generations gather to celebrate Rosa and her journey from Naples to Boston.',
      })
    ).toBe('intimate_warm')

    // Epic fantasy with "dark" in the logline must NOT get hijacked into sci-fi thriller beats
    expect(
      resolveChapterMusicMood({
        title: 'Crown of Embers',
        genre: 'Epic Fantasy Adventure',
        logline: 'A young explorer journeys across ancient kingdoms to defeat a dark lord.',
      })
    ).toBe('epic_adventure')

    // Sci-Fi thriller mentioning a mentor must stay thriller_scifi
    expect(
      resolveChapterMusicMood({
        title: 'Blackout Grid',
        genre: 'Sci-Fi Thriller',
        logline: 'An engineer races to stop a covert sabotage after her mentor disappears.',
      })
    ).toBe('thriller_scifi')

    // Story cues in synopsis/beats still match even when genre is generic
    expect(
      resolveChapterMusicMood({
        title: 'Villa Maris',
        genre: 'Short Film',
        synopsis: 'A sunlit architectural tour through a cliffside oceanfront estate and private infinity pool.',
      })
    ).toBe('luxury_ambient')

    // Non-English authored Blueprint still resolves story-matched mood
    expect(
      resolveChapterMusicMood({
        title: 'La Última Señal',
        genre: 'Ciencia Ficción / Suspenso',
      })
    ).toBe('thriller_scifi')
  })

  it('prefers story-matched mood over stale persisted chapterMusicMood when no custom track exists, while respecting explicit dropdown override', () => {
    // Even if an older share session saved a mismatched chapterMusicMood, default music matches the story
    const matched = resolveShareChapterMusicSource({
      chapterMusicMood: 'upbeat_modern',
      treatment: {
        title: 'Letters to Sofia',
        genre: 'Family Memoir',
        tone: 'Heartfelt, tender, nostalgic',
      },
    })
    expect(matched.mood).toBe('intimate_warm')
    if (matched.mode === 'url') {
      expect(matched.url).toBe(CURATED_CINEMATIC_SCORE_URLS.intimate_warm)
    }

    // Explicit user override from dropdown always takes precedence
    const overridden = resolveShareChapterMusicSource({
      chapterMusicMood: 'intimate_warm',
      explicitMoodOverride: 'epic_adventure',
      treatment: {
        title: 'Letters to Sofia',
        genre: 'Family Memoir',
      },
    })
    expect(overridden.mood).toBe('epic_adventure')
  })

  it('passes untranslated sourceTreatment into share player & review section and stamps mood on share creation', () => {
    const viewerSrc = readSource('src/components/blueprint/BlueprintShareViewer.tsx')
    const playerSrc = readSource('src/components/blueprint/BlueprintStoryboardPlayer.tsx')
    const createShareSrc = readSource('src/app/api/blueprint/share/create/route.ts')

    expect(viewerSrc).toContain('sourceTreatment={treatment}')
    expect(playerSrc).toContain('explicitMoodOverride: selectedMusicMoodOverride')
    expect(playerSrc).toContain('treatment: sourceTreatment ?? variant ?? { title, genre }')
    expect(createShareSrc).toContain('chapterMusicMood: resolveChapterMusicMood(body.treatment)')
  })
})

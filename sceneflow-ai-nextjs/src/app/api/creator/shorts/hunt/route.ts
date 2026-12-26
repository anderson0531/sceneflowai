import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateText } from '@/lib/vertexai/gemini'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import {
  recommendShortsReframeMode,
  type ShortsReframeMode,
  type ViralShortCandidate,
} from '@/lib/creator/shortsAndAutopilot'
import type { KineticCaptionStyleId } from '@/lib/creator/kineticCaptionsEngine'

export const runtime = 'nodejs'
export const maxDuration = 60

interface HuntShortsBody {
  projectId?: string
  projectTitle?: string
  language?: string
  targetCount?: number
  customFocus?: string
  scenes: Array<{
    sceneId?: string
    sceneIndex: number
    heading?: string
    durationSec: number
    spokenText: string
    hasTalkingHead?: boolean
    hasScreenRecording?: boolean
    hasRenderedVideo?: boolean
  }>
}

/**
 * POST /api/creator/shorts/hunt
 *
 * Pillar 6 (1-Click Long-Form -> Viral Shorts / Reels / TikTok Hunter):
 * Analyzes EVERY scene in an episode with Gemini to surface the top 3–6
 * self-contained 25–60s viral moments with Hook Score, Hook Banner,
 * optimal 9:16 Reframe Mode (smart vertical crop, split-screen, blur-pillar,
 * or native 9:16), Kinetic Caption style, and platform-ready titles & hashtags.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id || session?.user?.email
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json()) as HuntShortsBody
    const {
      projectId,
      projectTitle = 'Untitled Episode',
      language = 'en',
      targetCount = 4,
      customFocus = '',
      scenes = [],
    } = body

    if (!Array.isArray(scenes) || scenes.length === 0) {
      return NextResponse.json({ error: 'scenes array is required' }, { status: 400 })
    }

    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, {
      explicit: language,
      projectId,
      userIdOrEmail: userId,
    })

    const cleanFocus = customFocus.trim()
      ? await englishForModel(customFocus.trim(), storyLocale, properNouns)
      : 'Find punchy, self-contained 25–60s insights, emotional peaks, or contrarian takeaways that hook scrolled viewers within 2 seconds.'

    const safeCount = Math.max(1, Math.min(8, Number(targetCount) || 4))
    const sceneDigest = scenes.slice(0, 30).map((s) => ({
      sceneIndex: s.sceneIndex,
      sceneId: s.sceneId,
      heading: s.heading || `Scene ${s.sceneIndex + 1}`,
      durationSec: Math.round(s.durationSec || 30),
      hasTalkingHead: Boolean(s.hasTalkingHead),
      hasScreenRecording: Boolean(s.hasScreenRecording),
      spokenText: (s.spokenText || '').slice(0, 480),
    }))

    const llm = await generateText(
      [
        'You are a viral short-form producer for YouTube Shorts, Instagram Reels, and TikTok.',
        `Episode: "${projectTitle}"`,
        `Focus: ${cleanFocus}`,
        `Language for titles, hookBanners, and hashtags: "${language || storyLocale || 'en'}".`,
        `Select the top ${safeCount} self-contained short clips (15–60 seconds each) from these episode scenes:`,
        JSON.stringify(sceneDigest),
        'Return STRICT JSON matching this schema:',
        JSON.stringify({
          clips: [
            {
              title: 'Punchy short-form title (<= 55 chars)',
              hookBanner: '3–5 WORD TOP HOOK BANNER',
              hookScore: 91,
              rationale: 'Why this opening 2 seconds stops the scroll and delivers a clean payoff.',
              sceneIndex: 0,
              startSec: 0,
              endSec: 35,
              reframeMode: 'crop_fill',
              captionStyle: 'hormozi_pop',
              spokenExcerpt: 'Opening line of this clip...',
              hashtags: ['#creators', '#filmmaking', '#podcast'],
            },
          ],
        }),
        'Valid reframeMode values: "crop_fill" (talking head/close-up), "split_screen" (screen demo/tutorial + host), "blur_pillarbox" (wide cinema/action shot), "native_9x16".',
        'Valid captionStyle values: "hormozi_pop", "documentary_clean", "podcast_highlight", "minimal_tech", "broadcast_news".',
      ].join('\n\n'),
      {
        temperature: 0.45,
        maxOutputTokens: 2048,
        responseMimeType: 'application/json',
      }
    )

    const cleaned = llm.text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim()
    const parsed = JSON.parse(cleaned) as { clips?: Array<Record<string, unknown>> }
    const rawClips = Array.isArray(parsed.clips) ? parsed.clips : []

    const candidates: ViralShortCandidate[] = rawClips.slice(0, safeCount).map((raw, idx) => {
      const sceneIdx = Math.max(
        0,
        Math.min(scenes.length - 1, Number(raw.sceneIndex) || 0)
      )
      const srcScene = scenes[sceneIdx]
      const maxDur = Math.max(15, Number(srcScene?.durationSec) || 45)
      const startSec = Math.max(0, Math.min(maxDur - 5, Number(raw.startSec) || 0))
      const rawEnd = Number(raw.endSec) || startSec + Math.min(45, maxDur)
      const endSec = Math.max(startSec + 8, Math.min(maxDur, startSec + 60, rawEnd))
      const durationSec = Math.round((endSec - startSec) * 10) / 10

      const rawMode = String(raw.reframeMode || '')
      const reframeMode: ShortsReframeMode =
        rawMode === 'crop_fill' ||
        rawMode === 'split_screen' ||
        rawMode === 'blur_pillarbox' ||
        rawMode === 'native_9x16'
          ? rawMode
          : recommendShortsReframeMode({
              isTalkingHead: Boolean(srcScene?.hasTalkingHead),
              hasScreenRecording: Boolean(srcScene?.hasScreenRecording),
              isWideAction: !srcScene?.hasTalkingHead,
            })

      const rawCap = String(raw.captionStyle || '')
      const captionStyle: KineticCaptionStyleId =
        rawCap === 'hormozi_pop' ||
        rawCap === 'documentary_clean' ||
        rawCap === 'podcast_highlight' ||
        rawCap === 'minimal_tech' ||
        rawCap === 'broadcast_news'
          ? rawCap
          : 'hormozi_pop'

      return {
        id: `short-${Date.now()}-${idx + 1}`,
        title: String(raw.title || `Viral Short #${idx + 1}`).slice(0, 80),
        hookBanner: String(raw.hookBanner || '').slice(0, 48),
        hookScore: Math.max(50, Math.min(99, Math.round(Number(raw.hookScore) || 85))),
        rationale: String(raw.rationale || ''),
        sceneIndex: sceneIdx,
        sceneId: srcScene?.sceneId,
        startSec: Math.round(startSec),
        endSec: Math.round(endSec),
        durationSec,
        reframeMode,
        captionStyle,
        spokenExcerpt: String(raw.spokenExcerpt || srcScene?.spokenText?.slice(0, 140) || ''),
        platforms: ['youtube-shorts', 'instagram-reels', 'tiktok'],
        hashtags: Array.isArray(raw.hashtags)
          ? raw.hashtags.map((h) => String(h)).slice(0, 6)
          : ['#shorts'],
        status: 'draft',
      }
    })

    return NextResponse.json({
      success: true,
      candidates,
    })
  } catch (error) {
    console.error('[Creator Shorts Hunt] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Viral shorts hunt failed' },
      { status: 500 }
    )
  }
}

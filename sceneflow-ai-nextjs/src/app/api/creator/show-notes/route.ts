import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateText } from '@/lib/vertexai/gemini'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'

export const runtime = 'nodejs'
export const maxDuration = 60

interface ShowNotesRequestBody {
  projectId?: string
  projectTitle: string
  channelName?: string
  hostName?: string
  nicheTone?: string
  descriptionFooter?: string
  language?: string
  scenes: Array<{
    sceneIndex: number
    heading?: string
    startSec: number
    durationSec: number
    summaryText: string
  }>
}

/**
 * POST /api/creator/show-notes
 *
 * Pillar 8 (Creator Brand Kit & Show Automation):
 * Turns an episode script + scene timings + Brand Kit tone into a complete
 * release content pack: timestamped YouTube Chapters, SEO Episode Show Notes,
 * LinkedIn thought-leadership post, X/Twitter thread, and Email Newsletter draft.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id || session?.user?.email
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json()) as ShowNotesRequestBody
    const {
      projectId,
      projectTitle = 'Untitled Episode',
      channelName = '',
      hostName = '',
      nicheTone = '',
      descriptionFooter = '',
      language = 'en',
      scenes = [],
    } = body

    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, {
      explicit: language,
      projectId,
      userIdOrEmail: userId,
    })

    const cleanTone = nicheTone.trim()
      ? await englishForModel(nicheTone.trim(), storyLocale, properNouns)
      : 'Authentic, sharp, high-trust creator editorial voice.'

    const formatTime = (sec: number) => {
      const s = Math.max(0, Math.round(sec))
      const m = Math.floor(s / 60)
      const rem = s % 60
      return `${m}:${String(rem).padStart(2, '0')}`
    }

    const timeline = scenes.slice(0, 35).map((s) => ({
      timestamp: formatTime(s.startSec),
      sceneNumber: s.sceneIndex + 1,
      heading: s.heading || `Part ${s.sceneIndex + 1}`,
      summary: (s.summaryText || '').slice(0, 320),
    }))

    const llm = await generateText(
      [
        'You are an executive podcast & YouTube show producer.',
        `Episode Title: "${projectTitle}"`,
        channelName ? `Channel / Show: "${channelName}"` : '',
        hostName ? `Host: "${hostName}"` : '',
        `Brand Voice & Tone: ${cleanTone}`,
        `Output language: "${language || storyLocale || 'en'}".`,
        'Episode Scene Timeline:',
        JSON.stringify(timeline),
        'Return STRICT JSON matching this schema:',
        JSON.stringify({
          chapters: [{ timestamp: '0:00', title: 'Compelling chapter title' }],
          youtubeDescription: 'Full SEO-friendly YouTube description with chapters included',
          showNotesMarkdown: 'Structured podcast show notes with key takeaways & bullets',
          linkedinPost: 'Insightful, non-cringe LinkedIn post summarizing the core thesis',
          xThread: ['Tweet 1 (hook)', 'Tweet 2 (key insight)', 'Tweet 3 (takeaway + CTA)'],
          newsletterDraft: 'Subject line + concise 3-paragraph creator newsletter email',
        }),
      ]
        .filter(Boolean)
        .join('\n\n'),
      {
        temperature: 0.45,
        maxOutputTokens: 2800,
        responseMimeType: 'application/json',
      }
    )

    const cleaned = llm.text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim()
    const parsed = JSON.parse(cleaned) as Record<string, unknown>

    if (descriptionFooter.trim() && typeof parsed.youtubeDescription === 'string') {
      parsed.youtubeDescription = `${parsed.youtubeDescription.trim()}\n\n${descriptionFooter.trim()}`
    }

    return NextResponse.json({
      success: true,
      pack: parsed,
    })
  } catch (error) {
    console.error('[Creator Show Notes] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Show notes generation failed' },
      { status: 500 }
    )
  }
}

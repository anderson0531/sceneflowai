import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateWithVision, type VisionPart } from '@/lib/vertexai/gemini'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'

export const runtime = 'nodejs'
export const maxDuration = 60

interface PackagingAuditBody {
  projectId?: string
  videoTitle: string
  thumbnailHeadline?: string
  openingHookScript?: string
  thumbnailImageDataUrl?: string
  thumbnailImageUrl?: string
  language?: string
}

/**
 * POST /api/creator/packaging/audit
 *
 * Multimodal YouTube Packaging & First-15s Hook Auditor:
 * Inspects the actual rendered thumbnail + Title + Opening Hook script via Gemini Vision
 * to grade Curiosity Gap, Mobile Legibility, Authenticity (Anti-Cartoon/Anti-Slop),
 * Title-Thumbnail Non-Redundancy, and Hook Payoff, plus returns 4 pro title + 2–3 word
 * thumbnail headline pairs.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id || session?.user?.email
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json()) as PackagingAuditBody
    const {
      projectId,
      videoTitle = '',
      thumbnailHeadline = '',
      openingHookScript = '',
      thumbnailImageDataUrl,
      thumbnailImageUrl,
      language = 'en',
    } = body

    if (!videoTitle.trim()) {
      return NextResponse.json({ error: 'videoTitle is required' }, { status: 400 })
    }

    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, {
      explicit: language,
      projectId,
      userIdOrEmail: userId,
    })

    const cleanTitle = await englishForModel(videoTitle.trim(), storyLocale, properNouns)
    const cleanThumbText = thumbnailHeadline.trim()
      ? await englishForModel(thumbnailHeadline.trim(), storyLocale, properNouns)
      : '(no text overlay)'
    const cleanHook = openingHookScript.trim()
      ? await englishForModel(openingHookScript.trim().slice(0, 900), storyLocale, properNouns)
      : '(not provided)'

    const parts: VisionPart[] = []

    // Attach actual thumbnail image if available so Gemini audits real visual quality & legibility!
    if (thumbnailImageDataUrl && thumbnailImageDataUrl.startsWith('data:image/')) {
      const m = thumbnailImageDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/)
      if (m?.[1] && m?.[2]) {
        parts.push({ inlineData: { mimeType: m[1], data: m[2] } })
      }
    } else if (thumbnailImageUrl && /^https?:\/\//i.test(thumbnailImageUrl)) {
      try {
        const imgRes = await fetch(thumbnailImageUrl)
        if (imgRes.ok) {
          const buf = Buffer.from(await imgRes.arrayBuffer())
          const mime = imgRes.headers.get('content-type') || 'image/jpeg'
          if (buf.length < 4 * 1024 * 1024) {
            parts.push({ inlineData: { mimeType: mime, data: buf.toString('base64') } })
          }
        }
      } catch {
        // Proceed with text-only audit if remote fetch fails
      }
    }

    parts.push({
      text: [
        'You are a world-class YouTube Packaging Strategist (trusted by MKBHD, Veritasium, Colin & Samir, and Johnny Harris).',
        'Strictly penalize cartoonish/plastic AI-slop visuals, clickbait shock cliches, cluttered text (>4 words), or repeating the exact title inside the thumbnail.',
        `Video Title: "${cleanTitle}"`,
        `Thumbnail Overlay Headline: "${cleanThumbText}"`,
        `Opening 15s Script Hook: "${cleanHook}"`,
        `Target output language for suggested titles & thumbnail headlines: "${language || storyLocale || 'en'}".`,
        'Return STRICT JSON matching this exact schema:',
        JSON.stringify({
          overallCtrScore: 84,
          scores: {
            curiosityGap: 85,
            mobileLegibility: 88,
            authenticityAntiSlop: 90,
            nonRedundancy: 82,
            hookPayoffMatch: 80,
          },
          verdict: 'One concise sentence summarizing strengths and the #1 fix.',
          improvements: ['Concrete fix #1', 'Concrete fix #2', 'Concrete fix #3'],
          titleVariants: [
            {
              title: 'Crisp high-CTR YouTube title (<= 58 chars)',
              thumbnailText: '2-3 WORD INTRIGUE',
              angle: 'Curiosity / Contrarian / Transformation / Proof',
            },
          ],
          rewrittenFirst15sHook: 'Punchy opening 2-sentence verbal hook that pays off the thumbnail immediately.',
        }),
      ].join('\n\n'),
    })

    const result = await generateWithVision(parts, {
      temperature: 0.4,
      maxOutputTokens: 1600,
      responseMimeType: 'application/json',
    })

    let parsed: Record<string, unknown> = {}
    try {
      const cleaned = result.text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim()
      parsed = JSON.parse(cleaned)
    } catch {
      return NextResponse.json(
        { error: 'Failed to parse packaging audit response' },
        { status: 502 }
      )
    }

    return NextResponse.json({
      success: true,
      audit: parsed,
    })
  } catch (error) {
    console.error('[Creator Packaging Audit] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Packaging audit failed' },
      { status: 500 }
    )
  }
}

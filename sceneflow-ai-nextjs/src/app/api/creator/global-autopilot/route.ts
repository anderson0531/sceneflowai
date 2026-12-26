import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateText } from '@/lib/vertexai/gemini'
import { resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { GLOBAL_AUTOPILOT_LANGUAGES } from '@/lib/creator/shortsAndAutopilot'

export const runtime = 'nodejs'
export const maxDuration = 90

interface GlobalAutopilotBody {
  projectId?: string
  sourceTitle: string
  sourceDescription: string
  sourceThumbnailHeadline?: string
  sourceTags?: string[]
  targetLanguages: string[]
}

export interface LocalizedLaunchBundle {
  language: string
  languageName: string
  title: string
  description: string
  thumbnailHeadline: string
  tags: string[]
  socialPost: string
}

/**
 * POST /api/creator/global-autopilot
 *
 * Pillar 7 (Global Channel Autopilot):
 * Batch-localizes an episode's YouTube Title, Description (preserving timestamps/chapters),
 * Tags, Social Post, AND crisp 2–4 word Vector Thumbnail Headline across multiple target
 * languages in a single structured Gemini pass—ready for native vector thumbnail rendering
 * (zero AI-garbled foreign characters!) and direct YouTube multi-language publishing.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id || session?.user?.email
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json()) as GlobalAutopilotBody
    const {
      projectId,
      sourceTitle = '',
      sourceDescription = '',
      sourceThumbnailHeadline = '',
      sourceTags = [],
      targetLanguages = [],
    } = body

    if (!sourceTitle.trim()) {
      return NextResponse.json({ error: 'sourceTitle is required' }, { status: 400 })
    }

    const cleanLangs = Array.from(
      new Set(
        (Array.isArray(targetLanguages) ? targetLanguages : [])
          .map((l) => String(l || '').trim().toLowerCase())
          .filter((l) => l && l !== 'en')
      )
    ).slice(0, 10)

    if (cleanLangs.length === 0) {
      return NextResponse.json({ error: 'Select at least one target language' }, { status: 400 })
    }

    await resolveRequestStoryLocale(req, {
      projectId,
      userIdOrEmail: userId,
    })

    const langSpecs = cleanLangs.map((code) => {
      const found = GLOBAL_AUTOPILOT_LANGUAGES.find((l) => l.code === code)
      return { code, name: found ? `${found.name} (${found.native})` : code.toUpperCase() }
    })

    const llm = await generateText(
      [
        'You are a Global YouTube Channel Localization Director (MrBeast / Kurzgesagt / Mark Rober quality).',
        'Culturally adapt (transcreate—never stiff literal translation!) this episode launch package into EVERY requested language.',
        'CRITICAL RULES:',
        '- Preserve all numeric chapter timestamps (e.g., 0:00, 1:24) in the description verbatim while translating chapter titles naturally.',
        '- Keep `thumbnailHeadline` ultra-punchy (2–4 words max in the native script) so it fits cleanly at mobile thumbnail sizes.',
        '- Keep `title` under 60 characters for mobile YouTube feeds.',
        `Source Title: "${sourceTitle.trim()}"`,
        `Source Thumbnail Headline: "${sourceThumbnailHeadline.trim() || sourceTitle.trim().split(' ').slice(0, 3).join(' ')}"`,
        `Source Description:\n${sourceDescription.trim().slice(0, 2000)}`,
        `Source Tags: ${JSON.stringify(sourceTags.slice(0, 15))}`,
        `Target Languages: ${JSON.stringify(langSpecs)}`,
        'Return STRICT JSON matching this exact schema:',
        JSON.stringify({
          bundles: [
            {
              language: 'es',
              title: 'Localized high-CTR title',
              thumbnailHeadline: '2-4 NATIVE WORDS',
              description: 'Localized YouTube description with translated chapters',
              tags: ['tag1', 'tag2'],
              socialPost: 'Native short launch caption with 3 hashtags',
            },
          ],
        }),
      ].join('\n\n'),
      {
        temperature: 0.35,
        maxOutputTokens: 4096,
        responseMimeType: 'application/json',
      }
    )

    const cleaned = llm.text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim()
    const parsed = JSON.parse(cleaned) as { bundles?: Array<Record<string, unknown>> }
    const rawBundles = Array.isArray(parsed.bundles) ? parsed.bundles : []

    const bundles: LocalizedLaunchBundle[] = cleanLangs.map((code) => {
      const match = rawBundles.find(
        (b) => String(b.language || '').trim().toLowerCase() === code
      )
      const meta = langSpecs.find((l) => l.code === code)
      return {
        language: code,
        languageName: meta?.name || code.toUpperCase(),
        title: String(match?.title || sourceTitle).slice(0, 100),
        description: String(match?.description || sourceDescription),
        thumbnailHeadline: String(match?.thumbnailHeadline || sourceThumbnailHeadline).slice(0, 40),
        tags: Array.isArray(match?.tags)
          ? match.tags.map((t) => String(t)).slice(0, 15)
          : sourceTags.slice(0, 15),
        socialPost: String(match?.socialPost || ''),
      }
    })

    return NextResponse.json({
      success: true,
      bundles,
    })
  } catch (error) {
    console.error('[Creator Global Autopilot] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Global localization failed' },
      { status: 500 }
    )
  }
}

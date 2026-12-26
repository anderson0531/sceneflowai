import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateWithVision } from '@/lib/vertexai/gemini'
import { normalizeTranscriptTokens } from '@/lib/creator/roughCutEngine'
import { resolveRequestStoryLocale } from '@/i18n/server/requestLocale'

export const runtime = 'nodejs'
export const maxDuration = 90

interface TranscribeRoughCutBody {
  projectId?: string
  audioUrl?: string
  audioBase64?: string
  mimeType?: string
  language?: string
  minSilenceSec?: number
}

const MAX_INLINE_AUDIO_BYTES = 12 * 1024 * 1024 // 12 MB

/**
 * POST /api/creator/rough-cut/transcribe
 *
 * Pillar 4 (Text-Based Rough-Cut Editor):
 * Uses Gemini Flash multimodal audio understanding to transcribe recorded host voice
 * or video audio with phrase/word timestamps, tagging fillers ("um", "uh", "like"),
 * dead silence pauses, and repeated false-start takes for 1-click Broadcast Polish.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id || session?.user?.email
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json()) as TranscribeRoughCutBody
    const {
      projectId,
      audioUrl,
      audioBase64,
      mimeType: rawMime,
      language = 'en',
      minSilenceSec = 0.45,
    } = body

    await resolveRequestStoryLocale(req, {
      explicit: language,
      projectId,
      userIdOrEmail: userId,
    })

    let base64Data = audioBase64?.trim() || ''
    let mimeType = rawMime?.trim() || 'audio/wav'

    if (!base64Data && audioUrl?.trim()) {
      const audioRes = await fetch(audioUrl.trim())
      if (!audioRes.ok) {
        return NextResponse.json(
          { error: `Failed to download audio (${audioRes.status})` },
          { status: 400 }
        )
      }
      const buf = Buffer.from(await audioRes.arrayBuffer())
      if (buf.length > MAX_INLINE_AUDIO_BYTES) {
        return NextResponse.json(
          { error: 'Audio clip exceeds 12 MB limit for inline rough-cut transcription.' },
          { status: 400 }
        )
      }
      base64Data = buf.toString('base64')
      mimeType = audioRes.headers.get('content-type')?.split(';')[0] || mimeType
    }

    if (!base64Data) {
      return NextResponse.json(
        { error: 'Either audioUrl or audioBase64 is required' },
        { status: 400 }
      )
    }

    const result = await generateWithVision(
      [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
        {
          text: [
            'Transcribe this audio VERBATIM including every filler word ("um", "uh", "er", "ah", "like", "you know") and every stumbled/repeated false start.',
            `Primary spoken language hint: ${language}.`,
            'Return STRICT JSON containing ordered tokens with accurate startSec and endSec timestamps (in decimal seconds):',
            JSON.stringify({
              fullTranscript: 'Verbatim transcript text...',
              tokens: [
                { text: 'So', startSec: 0.12, endSec: 0.34, kind: 'speech' },
                { text: 'um', startSec: 0.36, endSec: 0.62, kind: 'filler' },
                { text: 'today we', startSec: 0.65, endSec: 1.15, kind: 'retake' },
                { text: 'today we are', startSec: 1.85, endSec: 2.55, kind: 'speech' },
              ],
            }),
            'Rules:',
            '- Tag verbal hesitations ("um", "uh", "er", "ah", "hmm") as kind="filler".',
            '- Tag aborted/stumbled false starts that the speaker immediately repeats cleanly as kind="retake".',
            '- Group into 1–2 word timed tokens so creators can cleanly delete individual words or pauses.',
          ].join('\n'),
        },
      ],
      {
        temperature: 0.1,
        maxOutputTokens: 4096,
        responseMimeType: 'application/json',
      }
    )

    const cleaned = result.text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim()
    const parsed = JSON.parse(cleaned) as {
      fullTranscript?: string
      tokens?: Array<{ text: string; startSec: number; endSec: number; kind?: string }>
    }

    const normalizedTokens = normalizeTranscriptTokens(parsed.tokens || [], minSilenceSec)

    return NextResponse.json({
      success: true,
      fullTranscript: parsed.fullTranscript || normalizedTokens.map((t) => t.text).join(' '),
      tokens: normalizedTokens,
    })
  } catch (error) {
    console.error('[Creator Rough-Cut Transcribe] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Transcription failed' },
      { status: 500 }
    )
  }
}

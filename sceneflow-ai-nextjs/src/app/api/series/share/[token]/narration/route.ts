import { NextRequest, NextResponse } from 'next/server'
import {
  findCachedNarrationAudio,
  hashNarrationAudio,
  narrationAudioPathname,
  storeNarrationAudio,
} from '@/lib/blueprint/narrationAudioCache'
import { chunkNarrationText } from '@/lib/blueprint/narrationChunks'
import { buildBlueprintNarrationPromptParts } from '@/lib/blueprint/blueprintEmotionalDirection'
import { translateBlueprintNarration } from '@/lib/blueprint/translateBlueprintNarration'
import {
  buildPublicSeriesShare,
  buildSeriesShareVoiceDirection,
  seriesShareNarrationText,
} from '@/lib/series/publicShare'
import {
  DEFAULT_BLUEPRINT_GEMINI_VOICE,
  DEFAULT_GEMINI_TTS_MODEL,
} from '@/lib/tts/blueprintTtsConstants'
import { synthesizeGeminiFlashMp3 } from '@/lib/tts/geminiFlashTts'
import { resolveGeminiTtsLanguageCode } from '@/lib/tts/googleTtsLocale'
import { findSeriesByShareToken } from '@/lib/series/findSeriesByShareToken'

export const dynamic = 'force-dynamic'
export const maxDuration = 180

/**
 * Smaller UTF-8 chunk budget (~450 Thai/CJK/Arabic chars or ~220 English words)
 * keeps each Gemini Flash TTS call around 6-14s instead of 40-60s, avoiding
 * gateway timeouts on long multi-byte language sections.
 */
const SERIES_SHARE_CHUNK_BYTES = 1400
const SERIES_SHARE_CHUNK_CONCURRENCY = 3
const SERIES_SHARE_CHUNK_TIMEOUT_MS = 45_000

const VALID_LANGUAGE_RE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/

function normalizeRequestedLanguage(raw: unknown): string {
  if (typeof raw !== 'string') return 'en'
  const trimmed = raw.trim()
  if (!trimmed || !VALID_LANGUAGE_RE.test(trimmed)) return 'en'
  const lower = trimmed.toLowerCase()
  if (lower === 'en' || lower.startsWith('en-')) return 'en'
  if (lower === 'zh' || lower.startsWith('zh-') || lower.startsWith('cmn-')) return 'zh'
  return lower.split('-')[0] || 'en'
}

/**
 * POST /api/series/share/[token]/narration
 * Speaks a section of the shared Series Bible in the requested language.
 * The text is built from the series record (and translated server-side when
 * a non-English language is selected). Callers cannot submit their own script.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params
    const series = await findSeriesByShareToken(token)
    if (!series) {
      return NextResponse.json({ success: false, error: 'Share link not found' }, { status: 404 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      section?: string
      episodeNumber?: number
      language?: string
    }
    const section =
      body.section === 'episode'
        ? 'episode'
        : body.section === 'overview'
          ? 'overview'
          : body.section === 'cast'
            ? 'cast'
            : null
    if (!section) {
      return NextResponse.json({ success: false, error: 'section is required' }, { status: 400 })
    }

    const requestedLanguage = normalizeRequestedLanguage(body.language)

    const share = buildPublicSeriesShare({
      title: series.title,
      logline: series.logline,
      genre: series.genre,
      bible: (series.production_bible || {}) as Record<string, unknown>,
      episodes: series.episode_blueprints || [],
    })
    const sourceSpoken = seriesShareNarrationText(share, section, body.episodeNumber)
    if (!sourceSpoken.trim()) {
      return NextResponse.json({ success: false, error: 'Nothing to read in this section' }, { status: 400 })
    }

    const spoken =
      requestedLanguage === 'en'
        ? sourceSpoken
        : await translateBlueprintNarration(sourceSpoken, requestedLanguage, 'en')

    const voiceId = DEFAULT_BLUEPRINT_GEMINI_VOICE
    const languageCode = resolveGeminiTtsLanguageCode(requestedLanguage)
    const model = process.env.GEMINI_TTS_MODEL?.trim() || DEFAULT_GEMINI_TTS_MODEL

    // Analyze dramatic tone from the English source script so emotional pacing and
    // showrunner storytelling direction steer Gemini-TTS consistently in every language.
    const { directorNotes, sceneDirection, deliveryCues } = buildBlueprintNarrationPromptParts({
      text: sourceSpoken,
      section: section === 'episode' ? 'beats' : section,
      genre: share.genre,
      treatment: {
        title: share.title,
        logline: share.logline,
        genre: share.genre,
        setting: share.setting,
      },
      userDirectorNotes: buildSeriesShareVoiceDirection(share, section),
    })

    const pathname = narrationAudioPathname(
      hashNarrationAudio({
        text: spoken,
        voiceId,
        directorNotes,
        sceneDirection,
        languageCode,
        model,
      })
    )
    const cached = await findCachedNarrationAudio(pathname)
    if (cached) {
      return NextResponse.json({
        success: true,
        audioUrl: cached,
        cached: true,
        language: requestedLanguage,
        languageCode,
      })
    }

    const chunks = chunkNarrationText(spoken, SERIES_SHARE_CHUNK_BYTES)
    const buffers: Buffer[] = new Array(chunks.length)
    for (let start = 0; start < chunks.length; start += SERIES_SHARE_CHUNK_CONCURRENCY) {
      const batch = chunks.slice(start, start + SERIES_SHARE_CHUNK_CONCURRENCY)
      const batchBuffers = await Promise.all(
        batch.map((chunk) =>
          synthesizeGeminiFlashMp3({
            text: chunk,
            voiceId,
            languageCode,
            audioType: 'narration',
            directorNotes,
            sceneDirection,
            deliveryCues,
            timeoutMs: SERIES_SHARE_CHUNK_TIMEOUT_MS,
            maxRetries: 2,
          })
        )
      )
      batchBuffers.forEach((buf, offset) => {
        buffers[start + offset] = buf
      })
    }
    const audio = buffers.length === 1 ? buffers[0]! : Buffer.concat(buffers)
    if (!audio.length) {
      return NextResponse.json({ success: false, error: 'Narration came back empty' }, { status: 502 })
    }

    const stored = await storeNarrationAudio(pathname, audio)
    if (stored) {
      return NextResponse.json({
        success: true,
        audioUrl: stored,
        cached: false,
        language: requestedLanguage,
        languageCode,
      })
    }

    return new Response(audio, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Narration failed'
    console.error('[Series share narration]', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

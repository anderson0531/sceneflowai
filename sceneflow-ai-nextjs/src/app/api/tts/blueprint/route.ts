import { NextRequest, NextResponse } from 'next/server'
import { chunkNarrationText } from '@/lib/blueprint/sectionNarrationText'
import {
  isGeminiTtsConfigured,
  normalizeBlueprintGeminiVoiceId,
  synthesizeGeminiFlashMp3,
} from '@/lib/tts/geminiFlashTts'
import { resolveGeminiTtsLanguageCode } from '@/lib/tts/googleTtsLocale'
import {
  DEFAULT_GEMINI_TTS_MODEL,
  NARRATION_CHUNK_BYTES,
} from '@/lib/tts/blueprintTtsConstants'
import {
  findCachedNarrationAudio,
  hashNarrationAudio,
  narrationAudioPathname,
  storeNarrationAudio,
} from '@/lib/blueprint/narrationAudioCache'
import {
  BLUEPRINT_TTS_CHUNK_CONCURRENCY,
  BLUEPRINT_TTS_INTER_CHUNK_DELAY_MS,
  BLUEPRINT_TTS_RATE_LIMIT_COOLDOWN_MS,
  createSequentialAudioPacer,
  isTtsRateLimitError,
} from '@/lib/blueprint/blueprintAudioPacer'
import {
  buildBlueprintNarrationPromptParts,
  type BlueprintBeatEmotionInput,
} from '@/lib/blueprint/blueprintEmotionalDirection'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

/**
 * Blueprint narration TTS (Gemini 3.1 Flash). Studio preview and share UI should use this route.
 *
 * Returns `{ url }` when the clip could be stored, so a replay costs a cache
 * lookup instead of a synthesis; falls back to streaming the audio bytes when
 * Blob storage is not configured.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isGeminiTtsConfigured()) {
      return NextResponse.json(
        { error: 'Blueprint TTS not configured (GOOGLE_API_KEY or Vertex service account)' },
        { status: 503 }
      )
    }

    const body = await request.json().catch(() => ({}))
    const text = typeof body?.text === 'string' ? body.text : ''
    if (!text.trim()) {
      return NextResponse.json({ error: 'Missing text parameter' }, { status: 400 })
    }

    let cleanText = text
    let directorNotes =
      typeof body?.prompt === 'string'
        ? body.prompt
        : typeof body?.directorNotes === 'string'
          ? body.directorNotes
          : undefined
    const noteMatch = cleanText.match(/\[DirectorNote:\s*(.*?)\]/)
    if (noteMatch) {
      directorNotes = directorNotes || noteMatch[1]
      cleanText = cleanText.replace(/\[DirectorNote:\s*(.*?)\]\s*/, '').trim()
    }

    const rawBeatContext =
      body?.beatContext && typeof body.beatContext === 'object' && !Array.isArray(body.beatContext)
        ? (body.beatContext as BlueprintBeatEmotionInput & {
            index?: number
            totalBeats?: number
            genre?: string
            tone?: string
          })
        : undefined
    const explicitSceneDirection =
      typeof body?.sceneDirection === 'string' ? body.sceneDirection.trim() : undefined
    const explicitDeliveryCues = Array.isArray(body?.deliveryCues)
      ? body.deliveryCues
          .filter((c: unknown): c is string => typeof c === 'string' && c.trim().length > 0)
          .slice(0, 8)
      : undefined
    const genre = typeof body?.genre === 'string' ? body.genre.trim() : undefined
    const tone = typeof body?.tone === 'string' ? body.tone.trim() : undefined
    const section = typeof body?.section === 'string' ? body.section.trim() : undefined

    const directionParts = buildBlueprintNarrationPromptParts({
      text: cleanText,
      beatContext: rawBeatContext,
      genre,
      tone,
      section,
      userDirectorNotes: directorNotes,
      explicitSceneDirection,
      explicitDeliveryCues,
    })

    const voiceId = normalizeBlueprintGeminiVoiceId(
      typeof body?.voiceId === 'string' ? body.voiceId : undefined
    )

    const languageRaw =
      typeof body?.language === 'string'
        ? body.language
        : typeof body?.languageCode === 'string'
          ? body.languageCode
          : 'en'
    const languageCode = resolveGeminiTtsLanguageCode(languageRaw)
    const model = process.env.GEMINI_TTS_MODEL?.trim() || DEFAULT_GEMINI_TTS_MODEL

    const pathname = narrationAudioPathname(
      hashNarrationAudio({
        text: cleanText,
        voiceId,
        directorNotes: directionParts.directorNotes,
        sceneDirection: directionParts.sceneDirection,
        languageCode,
        model,
      })
    )

    const cachedUrl = await findCachedNarrationAudio(pathname)
    if (cachedUrl) {
      return NextResponse.json({ url: cachedUrl, cached: true })
    }

    // Long narration is split into chunks sized by UTF-8 bytes (Cloud TTS caps
    // `input.text` at 4,000 bytes). Run chunks strictly sequentially
    // (BLUEPRINT_TTS_CHUNK_CONCURRENCY = 1) with polite pacing and adaptive 429
    // cooldown so multi-chunk requests never burst into HTTP 429s.
    const chunks = chunkNarrationText(cleanText, NARRATION_CHUNK_BYTES)
    const pacer = createSequentialAudioPacer({
      baseDelayMs: BLUEPRINT_TTS_INTER_CHUNK_DELAY_MS,
      rateLimitCooldownMs: BLUEPRINT_TTS_RATE_LIMIT_COOLDOWN_MS,
    })
    const buffers: Buffer[] = []

    for (let index = 0; index < chunks.length; index++) {
      if (request.signal?.aborted) {
        return new Response(null, { status: 499 })
      }
      const chunk = chunks[index]!
      let chunkBuf: Buffer | null = null
      let lastErr: unknown = null

      for (let attempt = 0; attempt < 2; attempt++) {
        await pacer.waitBeforeNext(request.signal)
        if (request.signal?.aborted) {
          return new Response(null, { status: 499 })
        }
        try {
          chunkBuf = await synthesizeGeminiFlashMp3({
            text: chunk,
            voiceId,
            audioType: 'narration',
            directorNotes: directionParts.directorNotes,
            sceneDirection: directionParts.sceneDirection,
            deliveryCues: directionParts.deliveryCues,
            languageCode,
            signal: request.signal,
          })
          lastErr = null
          break
        } catch (err) {
          lastErr = err
          if (attempt === 0 && isTtsRateLimitError(err) && !request.signal?.aborted) {
            pacer.noteRateLimit()
            continue
          }
          throw err
        }
      }

      if (!chunkBuf) {
        throw lastErr ?? new Error(`TTS chunk ${index + 1} failed`)
      }
      buffers.push(chunkBuf)
    }

    // Reassemble sequential chunks in order (concurrency = BLUEPRINT_TTS_CHUNK_CONCURRENCY).
    void BLUEPRINT_TTS_CHUNK_CONCURRENCY
    const finalBuffer = buffers.length === 1 ? buffers[0]! : Buffer.concat(buffers)

    const storedUrl = await storeNarrationAudio(pathname, finalBuffer)
    if (storedUrl) {
      return NextResponse.json({ url: storedUrl, cached: false })
    }

    return new Response(new Uint8Array(finalBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-store',
      },
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    console.error('[Blueprint TTS]', message)
    if (isTtsRateLimitError(error, message)) {
      return NextResponse.json(
        {
          error: 'Audio service is busy — retrying automatically',
          details: message,
          retryable: true,
          retryAfterMs: BLUEPRINT_TTS_RATE_LIMIT_COOLDOWN_MS,
        },
        { status: 429 }
      )
    }
    return NextResponse.json({ error: 'TTS failed', details: message }, { status: 500 })
  }
}

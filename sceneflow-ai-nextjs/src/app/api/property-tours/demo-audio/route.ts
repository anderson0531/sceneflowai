import { NextRequest, NextResponse } from 'next/server'
import { list, put } from '@vercel/blob'
import { buildPublicDemoPropertyTourDTO } from '@/lib/propertyTours/hostingPolicy'
import { resolveDemoAudioScript } from '@/lib/propertyTours/tourNarration'
import { isVercelBlobConfigured } from '@/lib/propertyTours/vercelBlobStore'
import {
  PROPERTY_LANGUAGE_PRESETS,
  type PropertyLanguageCode,
} from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const SUPPORTED_LANGUAGES = new Set<PropertyLanguageCode>(['en', 'es', 'ja', 'th'])

const AGENT_EDGE_VOICE_BY_LANG: Record<PropertyLanguageCode, string> = {
  en: 'en-US-JennyNeural',
  es: 'es-MX-DaliaNeural',
  ja: 'ja-JP-NanamiNeural',
  th: 'th-TH-PremwadeeNeural',
}

async function synthesizeWithEdgeTts(
  script: string,
  lang: PropertyLanguageCode,
  mode: 'narration' | 'agent'
): Promise<Buffer | null> {
  try {
    const preset =
      PROPERTY_LANGUAGE_PRESETS.find((l) => l.code === lang) ?? PROPERTY_LANGUAGE_PRESETS[0]
    const voice = mode === 'agent' ? AGENT_EDGE_VOICE_BY_LANG[lang] : preset.edgeVoice
    const { EdgeTTS } = await import('edge-tts-universal')
    const tts = new EdgeTTS(script, voice)
    const result = await Promise.race([
      tts.synthesize(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Edge TTS timeout (${voice})`)), 18_000)
      ),
    ])
    const buf = Buffer.from(await result.audio.arrayBuffer())
    return buf.byteLength > 256 ? buf : null
  } catch (err) {
    console.warn('[demo-audio] Edge TTS fallback warning:', err)
    return null
  }
}

/**
 * On-demand studio neural TTS (EN / ES / JA / TH) for rooms, N/E/S/W views,
 * Redesigns, Live Events, Additions, and Lifestyle Matches — cached permanently in Vercel Blob.
 *
 * Provider priority:
 * 1. ElevenLabs (`eleven_v3` for Thai `th`, `eleven_multilingual_v2` for EN/ES/JA)
 * 2. OpenAI `tts-1-hd`
 * 3. `edge-tts-universal` neural voices (`th-TH-PremwadeeNeural`, etc.)
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const roomKey = (searchParams.get('room') || 'great-room').trim().toLowerCase()
    const mode: 'narration' | 'agent' =
      searchParams.get('mode') === 'agent' ? 'agent' : 'narration'
    const rawLang = (searchParams.get('lang') || 'en').trim().toLowerCase() as PropertyLanguageCode
    const lang: PropertyLanguageCode = SUPPORTED_LANGUAGES.has(rawLang) ? rawLang : 'en'
    const view = searchParams.get('view')?.trim() || null

    // 1. Resolve exact script + canonical cache key
    const demoTour = buildPublicDemoPropertyTourDTO('demo')
    const resolved = resolveDemoAudioScript({
      roomKey,
      lang,
      mode,
      view,
      demoRooms: demoTour.rooms,
    })

    if (!resolved?.script) {
      return NextResponse.json({ error: 'Narration script not found' }, { status: 404 })
    }

    const safeCacheSlug = resolved.cacheSlug.replace(/[^a-z0-9-_]/gi, '-').toLowerCase()
    const blobPath = `property-tours/media/demo/v2/${safeCacheSlug}.mp3`

    // 2. Return permanently cached MP3 from Vercel Blob if already synthesized
    if (isVercelBlobConfigured()) {
      try {
        const existing = await list({ prefix: blobPath, limit: 3 })
        const match = existing.blobs.find((b) => b.pathname === blobPath) || existing.blobs[0]
        if (match?.url) {
          return NextResponse.redirect(match.url, 307)
        }
      } catch (err) {
        console.warn('[demo-audio] Blob cache lookup warning:', err)
      }
    }

    // 3. Synthesize studio MP3 via ElevenLabs -> OpenAI -> Edge Neural TTS
    let mp3Buffer: Buffer | null = null
    const elevenLabsKey = process.env.ELEVENLABS_API_KEY?.trim()
    const openAiKey = process.env.OPENAI_API_KEY?.trim()

    if (elevenLabsKey) {
      const voiceId =
        mode === 'agent'
          ? process.env.ELEVENLABS_AGENT_VOICE_ID?.trim() || 'EXAVITQu4vr4xnSDxMaL'
          : process.env.ELEVENLABS_NARRATOR_VOICE_ID?.trim() || 'EXAVITQu4vr4xnSDxMaL'
      // ElevenLabs v3 supports Thai (`th`) natively; v2 handles EN/ES/JA crisply
      const modelId = lang === 'th' ? 'eleven_v3' : 'eleven_multilingual_v2'
      const bodyPayload: Record<string, unknown> = {
        text: resolved.script,
        model_id: modelId,
      }
      if (modelId !== 'eleven_v3') {
        bodyPayload.voice_settings = { stability: 0.48, similarity_boost: 0.78 }
      }
      try {
        const res = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
          {
            method: 'POST',
            headers: {
              'xi-api-key': elevenLabsKey,
              'Content-Type': 'application/json',
              Accept: 'audio/mpeg',
            },
            body: JSON.stringify(bodyPayload),
            signal: AbortSignal.timeout(25_000),
          }
        )
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer())
          if (buf.byteLength > 256) {
            mp3Buffer = buf
          }
        }
      } catch (err) {
        console.warn('[demo-audio] ElevenLabs TTS fallback warning:', err)
      }
    }

    // Edge Neural TTS produces very natural Thai (`th-TH-PremwadeeNeural`); try before OpenAI for Thai
    if (!mp3Buffer && lang === 'th') {
      mp3Buffer = await synthesizeWithEdgeTts(resolved.script, lang, mode)
    }

    if (!mp3Buffer && openAiKey) {
      try {
        const res = await fetch('https://api.openai.com/v1/audio/speech', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'tts-1-hd',
            voice: mode === 'agent' ? 'shimmer' : 'nova',
            input: resolved.script,
            response_format: 'mp3',
          }),
          signal: AbortSignal.timeout(25_000),
        })
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer())
          if (buf.byteLength > 256) {
            mp3Buffer = buf
          }
        }
      } catch (err) {
        console.warn('[demo-audio] OpenAI TTS fallback warning:', err)
      }
    }

    if (!mp3Buffer) {
      mp3Buffer = await synthesizeWithEdgeTts(resolved.script, lang, mode)
    }

    if (!mp3Buffer) {
      return NextResponse.json(
        { error: 'TTS provider unavailable; client should use browser speech fallback.' },
        { status: 503 }
      )
    }

    // 4. Cache permanently in Vercel Blob for instant future playback
    if (isVercelBlobConfigured()) {
      try {
        await put(blobPath, mp3Buffer, {
          access: 'public',
          contentType: 'audio/mpeg',
          addRandomSuffix: false,
          allowOverwrite: true,
          cacheControlMaxAge: 60 * 60 * 24 * 365,
        })
      } catch (err) {
        console.warn('[demo-audio] Blob cache write warning:', err)
      }
    }

    return new NextResponse(new Uint8Array(mp3Buffer), {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      },
    })
  } catch (error: unknown) {
    console.error('[GET /api/property-tours/demo-audio] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to synthesize audio' },
      { status: 500 }
    )
  }
}

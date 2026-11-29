import { NextRequest, NextResponse } from 'next/server'
import { list, put } from '@vercel/blob'
import { buildPublicDemoPropertyTourDTO } from '@/lib/propertyTours/hostingPolicy'
import { resolveDemoAudioScript } from '@/lib/propertyTours/tourNarration'
import { isVercelBlobConfigured } from '@/lib/propertyTours/vercelBlobStore'
import { synthesizeGeminiFlashMp3 } from '@/lib/tts/geminiFlashTts'
import { getVertexAIAuthToken } from '@/lib/vertexai/client'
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

const GEMINI_LOCALE_BY_LANG: Record<PropertyLanguageCode, string> = {
  en: 'en-US',
  es: 'es-ES',
  ja: 'ja-JP',
  th: 'th-TH',
}

const GEMINI_DIRECTOR_NOTES_BY_LANG: Record<PropertyLanguageCode, string> = {
  en: 'Warm, articulate luxury architectural real estate advisor; calm consultative tone, crisp pacing, welcoming elegance.',
  es: 'Asesora inmobiliaria de lujo cálida y profesional; español natural y elegante, ritmo pausado y cercano.',
  ja: '洗練された高級不動産アドバイザー。落ち着いた丁寧で温かみのある日本語、自然な抑揚と聞き取りやすい間合い。',
  th: 'คุณคือที่ปรึกษาอสังหาริมทรัพย์ระดับลักชัวรีชาวไทย พูดภาษาไทยสำเนียงกรุงเทพฯ ที่เป็นธรรมชาติ นุ่มนวล อบอุ่น มีระดับ ออกเสียงวรรณยุกต์ทั้งห้าเสียงชัดเจน จังหวะการพูดสบายๆ น่าฟัง ไม่เร่งรีบ และไม่มีสำเนียงต่างชาติ',
}

async function synthesizeWithElevenLabs(
  script: string,
  lang: PropertyLanguageCode,
  mode: 'narration' | 'agent'
): Promise<Buffer | null> {
  const elevenLabsKey = process.env.ELEVENLABS_API_KEY?.trim()
  if (!elevenLabsKey) return null

  const voiceId =
    lang === 'th'
      ? process.env.ELEVENLABS_THAI_VOICE_ID?.trim() ||
        process.env.ELEVENLABS_AGENT_VOICE_ID?.trim() ||
        'EXAVITQu4vr4xnSDxMaL'
      : mode === 'agent'
        ? process.env.ELEVENLABS_AGENT_VOICE_ID?.trim() || 'EXAVITQu4vr4xnSDxMaL'
        : process.env.ELEVENLABS_NARRATOR_VOICE_ID?.trim() || 'EXAVITQu4vr4xnSDxMaL'

  const modelId = lang === 'th' ? 'eleven_v3' : 'eleven_multilingual_v2'
  const bodyPayload: Record<string, unknown> = {
    text: script,
    model_id: modelId,
  }
  if (modelId === 'eleven_v3') {
    bodyPayload.language_code = lang
  } else {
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
      if (buf.byteLength > 256) return buf
    } else {
      const errText = await res.text().catch(() => '')
      console.warn(`[demo-audio] ElevenLabs (${modelId}/${lang}) HTTP ${res.status}: ${errText.slice(0, 200)}`)
    }
  } catch (err) {
    console.warn('[demo-audio] ElevenLabs TTS warning:', err)
  }
  return null
}

async function synthesizeWithGeminiStudioTts(
  script: string,
  lang: PropertyLanguageCode,
  mode: 'narration' | 'agent',
  modelOverride?: string
): Promise<Buffer | null> {
  const preferredModel = modelOverride || (lang === 'th' ? 'gemini-2.5-pro-tts' : undefined)
  try {
    const buf = await synthesizeGeminiFlashMp3({
      text: script,
      voiceId: mode === 'agent' ? 'gemini-Aoede' : 'gemini-Kore',
      languageCode: GEMINI_LOCALE_BY_LANG[lang],
      directorNotes: GEMINI_DIRECTOR_NOTES_BY_LANG[lang],
      audioType: mode === 'agent' ? 'dialogue' : 'narration',
      modelName: preferredModel,
      timeoutMs: 25_000,
    })
    if (buf.byteLength > 256) return buf
  } catch (err) {
    console.warn(`[demo-audio] Gemini Studio TTS (${preferredModel || 'default'}) warning:`, err)
    // If Gemini 2.5 Pro TTS failed for Thai, try Gemini 2.5 Flash TTS before falling down the stack
    if (preferredModel === 'gemini-2.5-pro-tts') {
      try {
        const flashBuf = await synthesizeGeminiFlashMp3({
          text: script,
          voiceId: mode === 'agent' ? 'gemini-Aoede' : 'gemini-Kore',
          languageCode: GEMINI_LOCALE_BY_LANG[lang],
          directorNotes: GEMINI_DIRECTOR_NOTES_BY_LANG[lang],
          audioType: mode === 'agent' ? 'dialogue' : 'narration',
          modelName: 'gemini-2.5-flash-tts',
          timeoutMs: 25_000,
        })
        if (flashBuf.byteLength > 256) return flashBuf
      } catch (flashErr) {
        console.warn('[demo-audio] Gemini Flash TTS fallback warning:', flashErr)
      }
    }
  }
  return null
}

async function synthesizeWithGoogleChirp3Hd(
  script: string,
  lang: PropertyLanguageCode
): Promise<Buffer | null> {
  if (lang !== 'th') return null
  try {
    let accessToken: string | null = null
    try {
      accessToken = await getVertexAIAuthToken()
    } catch {
      /* fallback to GOOGLE_API_KEY */
    }
    const apiKey = process.env.GOOGLE_API_KEY?.trim() || null
    if (!accessToken && !apiKey) return null

    const url = accessToken
      ? 'https://texttospeech.googleapis.com/v1beta1/text:synthesize'
      : `https://texttospeech.googleapis.com/v1beta1/text:synthesize?key=${apiKey}`
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        input: { text: script },
        voice: { languageCode: 'th-TH', name: 'th-TH-Chirp3-HD-Aoede' },
        audioConfig: { audioEncoding: 'MP3', speakingRate: 0.96 },
      }),
      signal: AbortSignal.timeout(20_000),
    })
    if (!res.ok) return null
    const data = (await res.json()) as { audioContent?: string }
    if (!data.audioContent) return null
    const buf = Buffer.from(data.audioContent, 'base64')
    return buf.byteLength > 256 ? buf : null
  } catch (err) {
    console.warn('[demo-audio] Google Chirp3-HD Thai fallback warning:', err)
    return null
  }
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
 * On-demand studio neural TTS (EN / ES / JA / TH) for all 8 spaces, 24 deep-dive highlights,
 * N/E/S/W views, Redesigns, Live Events, Additions, and Lifestyle Matches — cached permanently in Vercel Blob.
 *
 * Provider priority for Thai (`th`) — broadcast studio clarity first (v4 cache):
 * 1. ElevenLabs `eleven_v3` (`mp3_44100_128`, `language_code: 'th'`) when `ELEVENLABS_API_KEY` is configured
 * 2. Google Gemini 2.5 Pro TTS (`gemini-2.5-pro-tts`, `th-TH`, native Thai director prompt)
 * 3. Google Cloud Chirp 3 HD (`th-TH-Chirp3-HD-Aoede`)
 * 4. OpenAI `tts-1-hd`
 * 5. Microsoft Edge Neural Thai (`th-TH-PremwadeeNeural`, strictly last resort)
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
    const preferredProvider = (searchParams.get('provider') || '').trim().toLowerCase()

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
    const providerSuffix = preferredProvider ? `-${preferredProvider}` : ''
    const blobPath = `property-tours/media/demo/v4/${safeCacheSlug}${providerSuffix}.mp3`

    // 2. Return permanently cached MP3 from Vercel Blob if already synthesized
    if (isVercelBlobConfigured() && !searchParams.get('nocache')) {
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

    // 3. Synthesize studio MP3 with native-quality provider priority
    let mp3Buffer: Buffer | null = null
    let usedProvider = 'unknown'
    const openAiKey = process.env.OPENAI_API_KEY?.trim()

    if (preferredProvider === 'elevenlabs') {
      mp3Buffer = await synthesizeWithElevenLabs(resolved.script, lang, mode)
      if (mp3Buffer) usedProvider = lang === 'th' ? 'elevenlabs-v3' : 'elevenlabs-multilingual-v2'
    } else if (preferredProvider === 'gemini-pro') {
      mp3Buffer = await synthesizeWithGeminiStudioTts(resolved.script, lang, mode, 'gemini-2.5-pro-tts')
      if (mp3Buffer) usedProvider = 'gemini-2.5-pro-tts'
    } else if (preferredProvider === 'chirp3') {
      mp3Buffer = await synthesizeWithGoogleChirp3Hd(resolved.script, lang)
      if (mp3Buffer) usedProvider = 'google-chirp3-hd'
    } else if (preferredProvider === 'edge') {
      mp3Buffer = await synthesizeWithEdgeTts(resolved.script, lang, mode)
      if (mp3Buffer) usedProvider = 'edge-tts'
    } else if (preferredProvider === 'gemini') {
      mp3Buffer = await synthesizeWithGeminiStudioTts(resolved.script, lang, mode)
      if (mp3Buffer) usedProvider = 'gemini-studio-tts'
    }

    // Studio Thai quality path: ElevenLabs eleven_v3 (44.1kHz) -> Gemini 2.5 Pro TTS -> Google Chirp3-HD
    if (!mp3Buffer && lang === 'th') {
      mp3Buffer = await synthesizeWithElevenLabs(resolved.script, lang, mode)
      if (mp3Buffer) usedProvider = 'elevenlabs-v3'

      if (!mp3Buffer) {
        mp3Buffer = await synthesizeWithGeminiStudioTts(resolved.script, lang, mode, 'gemini-2.5-pro-tts')
        if (mp3Buffer) usedProvider = 'gemini-2.5-pro-tts'
      }
      if (!mp3Buffer) {
        mp3Buffer = await synthesizeWithGoogleChirp3Hd(resolved.script, lang)
        if (mp3Buffer) usedProvider = 'google-chirp3-hd'
      }
    }

    // For EN/ES/JA (matches studio warmth of Gemini TTS / ElevenLabs room tracks)
    if (!mp3Buffer && lang !== 'th') {
      mp3Buffer = await synthesizeWithGeminiStudioTts(resolved.script, lang, mode)
      if (mp3Buffer) usedProvider = 'gemini-studio-tts'

      if (!mp3Buffer) {
        mp3Buffer = await synthesizeWithElevenLabs(resolved.script, lang, mode)
        if (mp3Buffer) usedProvider = 'elevenlabs-multilingual-v2'
      }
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
            usedProvider = 'openai-tts-1-hd'
          }
        }
      } catch (err) {
        console.warn('[demo-audio] OpenAI TTS fallback warning:', err)
      }
    }

    if (!mp3Buffer) {
      mp3Buffer = await synthesizeWithEdgeTts(resolved.script, lang, mode)
      if (mp3Buffer) usedProvider = 'edge-tts'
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
        'X-SceneFlow-TTS-Provider': usedProvider,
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

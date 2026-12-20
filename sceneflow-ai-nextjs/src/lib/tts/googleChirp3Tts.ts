import { getVertexAIAuthToken } from '@/lib/vertexai/client'
import type { PropertyLanguageCode } from '@/lib/propertyTours/types'

export const CHIRP3_VOICE_BY_LANG: Record<
  PropertyLanguageCode,
  { languageCode: string; name: string }
> = {
  en: { languageCode: 'en-US', name: 'en-US-Chirp3-HD-Aoede' },
  es: { languageCode: 'es-US', name: 'es-US-Chirp3-HD-Aoede' },
  ja: { languageCode: 'ja-JP', name: 'ja-JP-Chirp3-HD-Aoede' },
  th: { languageCode: 'th-TH', name: 'th-TH-Chirp3-HD-Aoede' },
  zh: { languageCode: 'cmn-CN', name: 'cmn-CN-Chirp3-HD-Aoede' },
  ar: { languageCode: 'ar-XA', name: 'ar-XA-Chirp3-HD-Aoede' },
  fr: { languageCode: 'fr-FR', name: 'fr-FR-Chirp3-HD-Aoede' },
  de: { languageCode: 'de-DE', name: 'de-DE-Chirp3-HD-Aoede' },
  ko: { languageCode: 'ko-KR', name: 'ko-KR-Chirp3-HD-Aoede' },
  pt: { languageCode: 'pt-BR', name: 'pt-BR-Chirp3-HD-Aoede' },
  ru: { languageCode: 'ru-RU', name: 'ru-RU-Chirp3-HD-Aoede' },
}

/**
 * Splits long scripts (especially Thai paragraphs lacking ASCII periods) into
 * sentence-sized chunks under Cloud Chirp3-HD's per-sentence limit.
 */
export function splitTextForChirp3(text: string, maxChars = 180): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) return []
  if (normalized.length <= maxChars) return [normalized]

  const sentences = normalized
    .split(/(?<=[.!?。！？])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)

  const chunks: string[] = []
  for (const sentence of sentences) {
    if (sentence.length <= maxChars) {
      chunks.push(sentence)
      continue
    }
    let remaining = sentence
    while (remaining.length > maxChars) {
      let cut = remaining.lastIndexOf(' ', maxChars)
      if (cut < Math.floor(maxChars * 0.4)) {
        cut = maxChars
      }
      chunks.push(remaining.slice(0, cut).trim())
      remaining = remaining.slice(cut).trim()
    }
    if (remaining) chunks.push(remaining)
  }
  return chunks.filter(Boolean)
}

/**
 * Synthesizes studio MP3 via Google Cloud Text-to-Speech Chirp 3 HD (`v1beta1`),
 * automatically chunking long sentences cleanly.
 */
export async function synthesizeGoogleChirp3Mp3(
  script: string,
  lang: PropertyLanguageCode,
  options?: { speakingRate?: number; timeoutMs?: number }
): Promise<Buffer> {
  let accessToken: string | null = null
  try {
    accessToken = await getVertexAIAuthToken()
  } catch {
    /* fallback to GOOGLE_API_KEY */
  }
  const apiKey = process.env.GOOGLE_API_KEY?.trim() || null
  if (!accessToken && !apiKey) {
    throw new Error('Google Cloud TTS auth unavailable (need Vertex service account or GOOGLE_API_KEY)')
  }

  const voice = CHIRP3_VOICE_BY_LANG[lang] ?? CHIRP3_VOICE_BY_LANG.en
  const url = accessToken
    ? 'https://texttospeech.googleapis.com/v1beta1/text:synthesize'
    : `https://texttospeech.googleapis.com/v1beta1/text:synthesize?key=${apiKey}`
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`

  const chunks = splitTextForChirp3(script)
  if (chunks.length === 0) {
    throw new Error('Empty script passed to Chirp3-HD')
  }

  const audioParts: Buffer[] = []
  for (const chunk of chunks) {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        input: { text: chunk },
        voice,
        audioConfig: {
          audioEncoding: 'MP3',
          speakingRate: options?.speakingRate ?? 0.96,
        },
      }),
      signal: options?.timeoutMs ? AbortSignal.timeout(options.timeoutMs) : undefined,
    })
    if (!res.ok) {
      throw new Error(
        `Google Chirp3-HD (${lang}) HTTP ${res.status}: ${(await res.text()).slice(0, 240)}`
      )
    }
    const data = (await res.json()) as { audioContent?: string }
    if (!data.audioContent) {
      throw new Error('Google Chirp3-HD returned empty audioContent')
    }
    audioParts.push(Buffer.from(data.audioContent, 'base64'))
  }

  const combined = Buffer.concat(audioParts)
  if (combined.byteLength <= 256) {
    throw new Error('Google Chirp3-HD returned empty audio buffer')
  }
  return combined
}

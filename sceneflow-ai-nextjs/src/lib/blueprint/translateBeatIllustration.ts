import { getPlatformLanguage } from '@/config/landingTranslateLanguages'
import { generateWithVision } from '@/lib/vertexai/gemini'
import { normalizeBeatIllustrationLanguage } from '@/lib/blueprint/mergeBeatIllustrations'

export interface IllustrationTextDetectionResult {
  hasVisibleText: boolean
  detectedTexts: string[]
  reason?: string
}

/** Resolve human-readable target language name for image-edit instructions. */
export function resolveIllustrationLanguageLabel(code: string): string {
  const normalized = normalizeBeatIllustrationLanguage(code)
  const exact =
    getPlatformLanguage(code) ||
    getPlatformLanguage(normalized) ||
    (normalized === 'zh' ? getPlatformLanguage('zh-CN') : undefined)
  if (exact) {
    return `${exact.englishName} (${exact.name})`
  }
  return normalized.toUpperCase()
}

/**
 * Parse Gemini Vision JSON output safely, tolerating fenced JSON blocks or minor wrappers.
 */
export function parseIllustrationTextDetection(raw: string): IllustrationTextDetectionResult {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned

  try {
    const parsed = JSON.parse(slice) as {
      hasVisibleText?: unknown
      detectedTexts?: unknown
      reason?: unknown
    }
    const detectedTexts = Array.isArray(parsed.detectedTexts)
      ? Array.from(
          new Set(
            parsed.detectedTexts
              .map((item) => (typeof item === 'string' ? item.trim() : ''))
              .filter((item) => item.length > 0)
          )
        )
      : []
    const hasVisibleText = Boolean(parsed.hasVisibleText) && detectedTexts.length > 0
    return {
      hasVisibleText,
      detectedTexts: hasVisibleText ? detectedTexts : [],
      reason: typeof parsed.reason === 'string' ? parsed.reason.trim() : undefined,
    }
  } catch {
    return { hasVisibleText: false, detectedTexts: [], reason: 'Unparseable vision response' }
  }
}

/**
 * Build a surgical image-edit instruction that preserves the illustration's
 * composition, subjects, art style, and lighting while translating ONLY visible
 * on-screen text, overlays, captions, and signage into `targetLanguage`.
 */
export function buildIllustrationTranslationInstruction(params: {
  targetLanguage: string
  detectedTexts: string[]
  translatedTexts: string[]
}): string {
  const languageLabel = resolveIllustrationLanguageLabel(params.targetLanguage)
  const pairs = params.detectedTexts
    .map((orig, idx) => {
      const translated = (params.translatedTexts[idx] || orig).trim()
      return `- "${orig}" -> "${translated}"`
    })
    .join('\n')

  return [
    `Translate all visible text, captions, titles, overlays, labels, and signage in this illustration into ${languageLabel}.`,
    'Replace ONLY the text elements listed below using these exact translations:',
    pairs,
    `Rules: Preserve the exact composition, framing, camera angle, characters, art style, colors, lighting, and background elements from the source image without changing anything else. Render the ${languageLabel} text cleanly and legibly with matching typography, perspective, and natural integration into the scene. Leave zero leftover source-language words and do not add any extra text, borders, or watermarks.`,
  ].join('\n\n')
}

async function fetchImageAsBase64(
  imageUrl: string,
  signal?: AbortSignal
): Promise<{ data: string; mimeType: string }> {
  const res = await fetch(imageUrl, { signal, cache: 'no-store' })
  if (!res.ok) {
    throw new Error(`Could not fetch illustration image (HTTP ${res.status})`)
  }
  const contentType = (res.headers.get('content-type') || 'image/png').split(';')[0]!.trim()
  const arrayBuf = await res.arrayBuffer()
  return {
    data: Buffer.from(arrayBuf).toString('base64'),
    mimeType: contentType.startsWith('image/') ? contentType : 'image/png',
  }
}

/**
 * Inspect an existing Blueprint illustration using Gemini Flash Vision to decide
 * whether it contains visible human-readable text/captions/signage that requires
 * localization, or whether the illustration is text-free and can be shared
 * across all languages at zero image-generation cost.
 */
export async function detectIllustrationVisibleText(
  imageUrl: string,
  signal?: AbortSignal
): Promise<IllustrationTextDetectionResult> {
  const { data, mimeType } = await fetchImageAsBase64(imageUrl, signal)
  const prompt = [
    'Inspect this storyboard illustration carefully for ANY visible, human-readable text.',
    'Include: title overlays, captions, chyrons, callout labels, store/street signs, posters, banners, book/newspaper/screen text, plaques, or legible signage.',
    'Exclude: tiny blurry background textures, unreadable scribbles, or purely decorative non-text patterns.',
    'Return ONLY valid JSON with this exact schema:',
    '{"hasVisibleText": boolean, "detectedTexts": string[], "reason": string}',
    'If there is no readable text in the image, return {"hasVisibleText": false, "detectedTexts": [], "reason": "No visible text"}.',
  ].join('\n')

  const result = await generateWithVision(
    [
      { inlineData: { mimeType, data } },
      { text: prompt },
    ],
    {
      temperature: 0.1,
      maxOutputTokens: 512,
      responseMimeType: 'application/json',
      timeoutMs: 30_000,
    }
  )

  return parseIllustrationTextDetection(result.text || '')
}

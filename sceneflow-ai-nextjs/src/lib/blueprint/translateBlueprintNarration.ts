import { toGoogleTranslateCode } from '@/constants/veoLanguages'
import { translateRawTexts } from '@/lib/i18n/contentTranslator'
import { resolveTranslateApiKey } from '@/lib/i18n/translateApiKey'

const GOOGLE_TRANSLATE_V2_URL = 'https://translation.googleapis.com/language/translate/v2'
const V2_BATCH_CHUNK_SIZE = 20
const V2_RETRY_BACKOFF_MS = [1500, 4000, 9000]

export function isTranslateRateLimitResponse(status: number, bodyText: string): boolean {
  if (status === 429 || status === 502 || status === 503 || status === 504) return true
  if (status === 403) {
    const lower = bodyText.toLowerCase()
    return (
      lower.includes('userratelimitexceeded') ||
      lower.includes('ratelimitexceeded') ||
      lower.includes('user rate limit exceeded') ||
      lower.includes('rate limit')
    )
  }
  return false
}

async function translateBatchViaV2Rest(
  texts: string[],
  target: string,
  source: string,
  apiKey: string,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))
): Promise<string[]> {
  const output: string[] = []

  for (let start = 0; start < texts.length; start += V2_BATCH_CHUNK_SIZE) {
    const slice = texts.slice(start, start + V2_BATCH_CHUNK_SIZE)
    let translatedSlice: string[] | null = null
    let lastError: Error | null = null

    for (let attempt = 0; attempt <= V2_RETRY_BACKOFF_MS.length; attempt++) {
      const response = await fetch(`${GOOGLE_TRANSLATE_V2_URL}?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          q: slice,
          target,
          source,
          format: 'text',
        }),
      })

      if (response.ok) {
        const data = (await response.json()) as {
          data?: { translations?: Array<{ translatedText?: string }> }
        }
        const rows = data.data?.translations || []
        translatedSlice = slice.map((orig, i) => {
          const val = rows[i]?.translatedText
          return typeof val === 'string' && val.trim() ? val.trim() : orig
        })
        lastError = null
        break
      }

      const errText = await response.text().catch(() => '')
      lastError = new Error(`Translation failed: ${response.status} ${errText.slice(0, 200)}`)

      if (
        attempt < V2_RETRY_BACKOFF_MS.length &&
        isTranslateRateLimitResponse(response.status, errText)
      ) {
        const delayMs = V2_RETRY_BACKOFF_MS[attempt]!
        console.warn(
          `[translateBlueprintNarration] Rate limited (HTTP ${response.status}) on batch attempt ${attempt + 1}; retrying in ${delayMs}ms`
        )
        await sleep(delayMs)
        continue
      }

      throw lastError
    }

    if (!translatedSlice) {
      throw lastError ?? new Error('Translation batch failed')
    }
    output.push(...translatedSlice)
  }

  return output
}

/**
 * Translate a batch of Blueprint narration strings in one pass:
 * 1. Tries `translateRawTexts` first (shared `content_translations` DB cache +
 *    Vertex service account auth — avoids Google Translate v2 API-key 403 limits).
 * 2. Falls back to batched Google Translate v2 (`q: string[]`) with automatic
 *    backoff retries on HTTP 403 `userRateLimitExceeded` / 429.
 */
export async function translateBlueprintNarrationBatch(
  texts: string[],
  targetLanguage: string,
  sourceLanguage = 'en',
  options?: { sleep?: (ms: number) => Promise<void> }
): Promise<string[]> {
  if (!Array.isArray(texts) || texts.length === 0) return []
  const trimmed = texts.map((t) => (typeof t === 'string' ? t.trim() : ''))

  if (targetLanguage === 'en' || targetLanguage.startsWith('en-')) {
    return trimmed
  }

  const target = toGoogleTranslateCode(targetLanguage)
  const source = toGoogleTranslateCode(sourceLanguage)
  if (target === source) return trimmed

  const nonEmptyIndices: number[] = []
  const nonEmptyTexts: string[] = []
  trimmed.forEach((t, idx) => {
    if (t.length > 0) {
      nonEmptyIndices.push(idx)
      nonEmptyTexts.push(t)
    }
  })

  if (nonEmptyTexts.length === 0) return trimmed

  // 1. Prefer cached Vertex / service-account translator (shared cache, no v2 key 403 bursts)
  try {
    const vertexResults = await translateRawTexts(nonEmptyTexts, target, source)
    const anyTranslated =
      Array.isArray(vertexResults) &&
      vertexResults.length === nonEmptyTexts.length &&
      vertexResults.some((val, idx) => typeof val === 'string' && val.trim() && val !== nonEmptyTexts[idx])
    if (anyTranslated) {
      const merged = [...trimmed]
      nonEmptyIndices.forEach((origIdx, pos) => {
        const val = vertexResults[pos]
        merged[origIdx] = typeof val === 'string' && val.trim() ? val.trim() : trimmed[origIdx]!
      })
      return merged
    }
  } catch (err) {
    console.warn('[translateBlueprintNarration] Cached Vertex translator failed, falling back to v2 batch:', err)
  }

  // 2. Fallback: batched Google Translate v2 with 403 userRateLimitExceeded retry/backoff
  const apiKey = resolveTranslateApiKey() || process.env.GOOGLE_API_KEY
  if (!apiKey) {
    console.warn('[translateBlueprintNarration] Translation API key missing; using English')
    return trimmed
  }

  const v2Results = await translateBatchViaV2Rest(
    nonEmptyTexts,
    target,
    source,
    apiKey,
    options?.sleep
  )
  const merged = [...trimmed]
  nonEmptyIndices.forEach((origIdx, pos) => {
    merged[origIdx] = v2Results[pos] ?? trimmed[origIdx]!
  })
  return merged
}

export async function translateBlueprintNarration(
  text: string,
  targetLanguage: string,
  sourceLanguage = 'en'
): Promise<string> {
  const trimmed = text.trim()
  if (!trimmed) return trimmed
  if (targetLanguage === 'en' || targetLanguage.startsWith('en-')) return trimmed
  const [translated] = await translateBlueprintNarrationBatch(
    [trimmed],
    targetLanguage,
    sourceLanguage
  )
  return translated || trimmed
}

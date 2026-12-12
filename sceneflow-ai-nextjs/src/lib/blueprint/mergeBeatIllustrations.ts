/**
 * Pure helper for merging newly generated (and language-localized) storyboard
 * illustration URLs onto Blueprint story beats without EVER overwriting beat
 * text, beat `minutes`, or Blueprint runtime fields (`estimatedDurationMinutes`,
 * `total_duration_seconds`, `format_length`).
 */

export type BeatIllustrationPatch = {
  imageUrl?: string
  storyboardStillUrl?: string
  illustratedAt?: string
  /** Localized illustration URLs keyed by normalized short language code (e.g. `th`, `es`, `ar`, `zh`). */
  imageUrlsByLanguage?: Record<string, string>
  /** Whether Gemini Vision detected visible text/captions/signage in the base illustration. */
  imageHasText?: boolean
  /** Detected visible text snippets found in the base illustration (when `imageHasText === true`). */
  detectedImageTexts?: string[]
  /** When true (fresh base redraw), clears stale localized URLs and text-detection metadata. */
  clearLocalizedImages?: boolean
}

/**
 * Normalize a language tag to a consistent map key (`en-US` -> `en`, `zh-CN`/`cmn-CN` -> `zh`, `th-TH` -> `th`).
 */
export function normalizeBeatIllustrationLanguage(raw?: string | null): string {
  const clean = (raw || '').trim()
  if (!clean) return 'en'
  const lower = clean.toLowerCase()
  if (lower === 'en' || lower.startsWith('en-')) return 'en'
  if (lower === 'zh' || lower.startsWith('zh-') || lower.startsWith('cmn-')) return 'zh'
  if (lower === 'nb' || lower.startsWith('nb-')) return 'no'
  return lower.split('-')[0] || 'en'
}

/**
 * Resolve the best illustration URL for a beat in the given display language.
 *
 * - If a translated illustration exists for `language` (only created when the base
 *   illustration contained visible text/captions/signage), return it.
 * - Otherwise share the base illustration across languages with zero duplication.
 */
export function resolveBeatIllustrationUrl(
  beat: Record<string, any> | null | undefined,
  language?: string | null
): string {
  if (!beat || typeof beat !== 'object') return ''
  const baseUrl =
    (typeof beat.imageUrl === 'string' && beat.imageUrl.trim()) ||
    (typeof beat.storyboardStillUrl === 'string' && beat.storyboardStillUrl.trim()) ||
    (typeof beat.stillUrl === 'string' && beat.stillUrl.trim()) ||
    ''

  const lang = normalizeBeatIllustrationLanguage(language)
  if (lang !== 'en' && beat.imageUrlsByLanguage && typeof beat.imageUrlsByLanguage === 'object') {
    const map = beat.imageUrlsByLanguage as Record<string, unknown>
    const exact = map[lang]
    if (typeof exact === 'string' && exact.trim()) {
      return exact.trim()
    }
    // Check regional variants stored under e.g. `zh-CN` or `es-ES`
    for (const [k, v] of Object.entries(map)) {
      if (
        typeof v === 'string' &&
        v.trim() &&
        normalizeBeatIllustrationLanguage(k) === lang
      ) {
        return v.trim()
      }
    }
  }

  return baseUrl
}

/** True when the beat has a dedicated localized illustration URL for `language`. */
export function isBeatIllustrationLocalizedForLanguage(
  beat: Record<string, any> | null | undefined,
  language?: string | null
): boolean {
  if (!beat || typeof beat !== 'object') return false
  const lang = normalizeBeatIllustrationLanguage(language)
  if (lang === 'en') return false
  const map = beat.imageUrlsByLanguage
  if (!map || typeof map !== 'object') return false
  for (const [k, v] of Object.entries(map as Record<string, unknown>)) {
    if (typeof v === 'string' && v.trim() && normalizeBeatIllustrationLanguage(k) === lang) {
      return true
    }
  }
  return false
}

/**
 * Applies a map of `{ [beatIndex]: BeatIllustrationPatch }` onto `targetBeats`,
 * preserving every existing field on every beat (especially `minutes`, `title`,
 * `synopsis`, `intent`, `characters`, `eraOrAge`).
 */
export function mergeBeatIllustrationsIntoBeats<T extends Record<string, any>>(
  targetBeats: T[],
  illustratedByIndex: Record<number, BeatIllustrationPatch>
): T[] {
  if (!Array.isArray(targetBeats)) return []
  return targetBeats.map((beat, idx) => {
    const patch = illustratedByIndex[idx]
    if (!patch) return beat
    const hasBaseUpdate = Boolean(patch.imageUrl)
    const hasLangUpdate = Boolean(
      patch.imageUrlsByLanguage && Object.keys(patch.imageUrlsByLanguage).length > 0
    )
    const hasTextMeta =
      typeof patch.imageHasText === 'boolean' || Array.isArray(patch.detectedImageTexts)
    if (!hasBaseUpdate && !hasLangUpdate && !hasTextMeta && !patch.clearLocalizedImages) {
      return beat
    }

    const next: Record<string, any> = { ...beat }

    if (hasBaseUpdate && patch.imageUrl) {
      next.imageUrl = patch.imageUrl
      next.storyboardStillUrl = patch.storyboardStillUrl || patch.imageUrl
      if (patch.illustratedAt) next.illustratedAt = patch.illustratedAt
    }

    if (patch.clearLocalizedImages) {
      delete next.imageUrlsByLanguage
      delete next.imageHasText
      delete next.detectedImageTexts
    }

    if (hasLangUpdate && patch.imageUrlsByLanguage) {
      const existing =
        next.imageUrlsByLanguage && typeof next.imageUrlsByLanguage === 'object'
          ? { ...(next.imageUrlsByLanguage as Record<string, string>) }
          : {}
      for (const [rawLang, rawUrl] of Object.entries(patch.imageUrlsByLanguage)) {
        if (typeof rawUrl === 'string' && rawUrl.trim()) {
          existing[normalizeBeatIllustrationLanguage(rawLang)] = rawUrl.trim()
        }
      }
      if (Object.keys(existing).length > 0) {
        next.imageUrlsByLanguage = existing
      }
    }

    if (typeof patch.imageHasText === 'boolean') {
      next.imageHasText = patch.imageHasText
    }
    if (Array.isArray(patch.detectedImageTexts)) {
      next.detectedImageTexts = patch.detectedImageTexts
    }

    return next as T
  })
}

/**
 * Extracts a `{ [beatIndex]: BeatIllustrationPatch }` map from a full `beats`
 * array returned by `/api/blueprint/beats/illustrate` or
 * `/api/blueprint/beats/translate-illustrations`.
 */
export function extractBeatIllustrationsMap(
  beats: unknown
): Record<number, BeatIllustrationPatch> {
  const out: Record<number, BeatIllustrationPatch> = {}
  if (!Array.isArray(beats)) return out
  beats.forEach((b, idx) => {
    if (!b || typeof b !== 'object') return
    const rec = b as Record<string, unknown>
    const url =
      (typeof rec.imageUrl === 'string' && rec.imageUrl.trim()) ||
      (typeof rec.storyboardStillUrl === 'string' && rec.storyboardStillUrl.trim()) ||
      ''
    const rawLangMap =
      rec.imageUrlsByLanguage && typeof rec.imageUrlsByLanguage === 'object'
        ? (rec.imageUrlsByLanguage as Record<string, unknown>)
        : null
    const cleanLangMap: Record<string, string> = {}
    if (rawLangMap) {
      for (const [k, v] of Object.entries(rawLangMap)) {
        if (typeof v === 'string' && v.trim()) {
          cleanLangMap[normalizeBeatIllustrationLanguage(k)] = v.trim()
        }
      }
    }
    const hasTextMeta = typeof rec.imageHasText === 'boolean'
    const detectedTexts = Array.isArray(rec.detectedImageTexts)
      ? rec.detectedImageTexts.map((t) => String(t || '').trim()).filter(Boolean)
      : undefined

    if (!url && Object.keys(cleanLangMap).length === 0 && !hasTextMeta) return
    out[idx] = {
      ...(url
        ? {
            imageUrl: url,
            storyboardStillUrl:
              (typeof rec.storyboardStillUrl === 'string' && rec.storyboardStillUrl.trim()) || url,
            illustratedAt:
              typeof rec.illustratedAt === 'string' && rec.illustratedAt.trim()
                ? rec.illustratedAt
                : new Date().toISOString(),
          }
        : {}),
      ...(Object.keys(cleanLangMap).length > 0 ? { imageUrlsByLanguage: cleanLangMap } : {}),
      ...(hasTextMeta ? { imageHasText: rec.imageHasText as boolean } : {}),
      ...(detectedTexts ? { detectedImageTexts: detectedTexts } : {}),
    }
  })
  return out
}

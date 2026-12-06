import type {
  BlueprintBeatAudioByLanguage,
  BlueprintBeatAudioMap,
  BlueprintSectionAudioEntry,
  BlueprintSectionAudioMap,
  BlueprintSessionPayload,
} from './shareTypes'
import { BLUEPRINT_SECTION_ORDER } from './sectionNarrationText'

export const DEFAULT_SHARE_AUDIO_LANGUAGE = 'en'

/** Pending without startedAt (create-only phantom) — recover sooner. */
export const PHANTOM_PENDING_MS = 5 * 60 * 1000

const TEXT_HASH_LANG_PREFIX_RE = /^([a-z]{2,3}(?:-[a-z0-9]{2,8})?):/i
const SHARE_BLOB_LANG_PATH_RE =
  /\/audio\/blueprint-share\/[^/?#]+\/[^/?#]+\/([a-z]{2,3}(?:-[a-z0-9]{2,8})?)\/[^/?#]+/i

export function normalizeShareLangBase(code?: string | null): string {
  const clean = (code || '').trim().toLowerCase()
  if (!clean) return ''
  if (clean.startsWith('zh')) return 'zh'
  return clean.split('-')[0] || clean
}

export function isSameShareAudioLanguage(a?: string | null, b?: string | null): boolean {
  const na = normalizeShareLangBase(a)
  const nb = normalizeShareLangBase(b)
  return Boolean(na && nb && na === nb)
}

export function hashForLanguage(textHash: string, language: string): string {
  return `${language}:${textHash}`
}

/**
 * Guard against cross-language audio contamination (for example, a Spanish
 * `.../es/story.mp3` or `textHash: "es:..."` entry accidentally written under
 * the English `en` map). Returns `false` whenever the entry explicitly encodes
 * a different language than `language`.
 */
export function isAudioEntryValidForLanguage(
  entry: BlueprintSectionAudioEntry | undefined | null,
  language: string
): boolean {
  if (!entry?.url || typeof entry.url !== 'string' || !entry.url.trim()) return false
  const expectedBase = normalizeShareLangBase(language)
  if (!expectedBase) return true

  if (typeof entry.textHash === 'string' && entry.textHash.trim()) {
    const hashMatch = entry.textHash.trim().match(TEXT_HASH_LANG_PREFIX_RE)
    if (hashMatch?.[1] && normalizeShareLangBase(hashMatch[1]) !== expectedBase) {
      return false
    }
  }

  const urlMatch = entry.url.match(SHARE_BLOB_LANG_PATH_RE)
  if (urlMatch?.[1] && normalizeShareLangBase(urlMatch[1]) !== expectedBase) {
    return false
  }

  return true
}

export function sanitizeSectionAudioMapForLanguage(
  map: BlueprintSectionAudioMap | undefined | null,
  language: string
): BlueprintSectionAudioMap {
  if (!map) return {}
  const clean: BlueprintSectionAudioMap = {}
  for (const section of BLUEPRINT_SECTION_ORDER) {
    const entry = map[section]
    if (entry && isAudioEntryValidForLanguage(entry, language)) {
      clean[section] = entry
    }
  }
  return clean
}

export function sanitizeBeatAudioMapForLanguage(
  map: BlueprintBeatAudioMap | undefined | null,
  language: string
): BlueprintBeatAudioMap {
  if (!map) return {}
  const clean: BlueprintBeatAudioMap = {}
  for (const [key, entry] of Object.entries(map)) {
    if (entry && isAudioEntryValidForLanguage(entry, language)) {
      clean[key] = entry
    }
  }
  return clean
}

export function sanitizeResonanceAudioEntryForLanguage(
  entry: BlueprintSectionAudioEntry | undefined | null,
  language: string
): BlueprintSectionAudioEntry | undefined {
  if (!entry || !isAudioEntryValidForLanguage(entry, language)) return undefined
  return entry
}

export function normalizeShareAudioPayload(
  payload: BlueprintSessionPayload
): BlueprintSessionPayload {
  const lang = payload.sectionAudioLanguage || DEFAULT_SHARE_AUDIO_LANGUAGE
  const rawByLang = payload.sectionAudioByLanguage
  const hasRawByLang = Boolean(rawByLang && Object.keys(rawByLang).length > 0)

  const sanitizedByLang: Record<string, BlueprintSectionAudioMap> = {}
  if (hasRawByLang && rawByLang) {
    for (const [code, map] of Object.entries(rawByLang)) {
      const clean = sanitizeSectionAudioMapForLanguage(map, code)
      if (Object.keys(clean).length > 0) {
        sanitizedByLang[code] = clean
      }
    }
  } else if (payload.sectionAudio && Object.keys(payload.sectionAudio).length > 0) {
    // Migrate legacy flat sectionAudio into its actual language bucket (defaulting to en).
    const clean = sanitizeSectionAudioMapForLanguage(payload.sectionAudio, lang)
    if (Object.keys(clean).length > 0) {
      sanitizedByLang[lang] = clean
    }
  }

  const sanitizedBeatByLang: BlueprintBeatAudioByLanguage = {}
  if (payload.beatAudioByLanguage) {
    for (const [code, beatMap] of Object.entries(payload.beatAudioByLanguage)) {
      const clean = sanitizeBeatAudioMapForLanguage(beatMap, code)
      if (Object.keys(clean).length > 0) {
        sanitizedBeatByLang[code] = clean
      }
    }
  }

  const sanitizedResonanceByLang: Record<string, BlueprintSectionAudioEntry> = {}
  if (payload.resonanceAudioByLanguage) {
    for (const [code, entry] of Object.entries(payload.resonanceAudioByLanguage)) {
      const clean = sanitizeResonanceAudioEntryForLanguage(entry, code)
      if (clean) {
        sanitizedResonanceByLang[code] = clean
      }
    }
  }

  let status = payload.sectionAudioStatus
  if (status === 'pending' && !payload.sectionAudioStartedAt) {
    status = 'idle'
  }

  return {
    ...payload,
    sectionAudioLanguage: lang,
    sectionAudioByLanguage: sanitizedByLang,
    ...(payload.beatAudioByLanguage ? { beatAudioByLanguage: sanitizedBeatByLang } : {}),
    ...(payload.resonanceAudioByLanguage
      ? { resonanceAudioByLanguage: sanitizedResonanceByLang }
      : {}),
    sectionAudioStatus: status,
  }
}

export function getShareAudioLanguage(payload: BlueprintSessionPayload): string {
  return payload.sectionAudioLanguage || DEFAULT_SHARE_AUDIO_LANGUAGE
}

export function getSectionAudioForLanguage(
  payload: BlueprintSessionPayload,
  language: string
): BlueprintSectionAudioMap {
  const normalized = normalizeShareAudioPayload(payload)
  const byLang = normalized.sectionAudioByLanguage || {}
  if (byLang[language]) {
    return sanitizeSectionAudioMapForLanguage(byLang[language], language)
  }
  const matchingKey = Object.keys(byLang).find((code) => isSameShareAudioLanguage(code, language))
  if (matchingKey && byLang[matchingKey]) {
    return sanitizeSectionAudioMapForLanguage(byLang[matchingKey], language)
  }
  // Only fall back to legacy flat `payload.sectionAudio` when its recorded language
  // actually matches the requested language and every entry passes the language guard.
  const legacyLang = payload.sectionAudioLanguage || DEFAULT_SHARE_AUDIO_LANGUAGE
  if (payload.sectionAudio && isSameShareAudioLanguage(legacyLang, language)) {
    return sanitizeSectionAudioMapForLanguage(payload.sectionAudio, language)
  }
  return {}
}

export function getSectionTranslationsForLanguage(
  payload: BlueprintSessionPayload,
  language: string
) {
  return payload.sectionTranslations?.[language]
}

export function countSectionsWithUrl(map?: BlueprintSectionAudioMap): number {
  if (!map) return 0
  return BLUEPRINT_SECTION_ORDER.filter((s) => Boolean(map[s]?.url)).length
}

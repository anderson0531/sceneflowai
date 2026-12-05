/**
 * Pure helpers for the Blueprint Storyboard Player (shared between Studio & Shared Links).
 */

import { formatChapterNumber, stripLeadingChapterNumber } from './beatFormatting'
import type {
  BlueprintBeatAudioByLanguage,
  BlueprintBeatAudioMap,
  BlueprintSectionAudioByLanguage,
} from './shareTypes'
import { countSectionsWithUrl } from './shareAudioPayload'

export interface StoryboardPlayerBeat {
  index: number
  chapterNumber: string
  title: string
  synopsis: string
  intent: string
  eraOrAge: string
  impact: string
  settingHint: string
  minutes?: number
  imageUrl?: string
  characters: string[]
}

/**
 * Normalize raw Blueprint beats into a consistent chapter list for the Storyboard Player.
 */
export function normalizeStoryboardPlayerBeats(
  rawBeats: Array<Record<string, unknown>> | undefined | null
): StoryboardPlayerBeat[] {
  if (!Array.isArray(rawBeats) || rawBeats.length === 0) return []

  return rawBeats.map((raw, index) => {
    const rawTitle = typeof raw?.title === 'string' ? raw.title.trim() : ''
    const cleanTitle = stripLeadingChapterNumber(rawTitle) || `Chapter ${index + 1}`
    const synopsis =
      typeof raw?.synopsis === 'string' && raw.synopsis.trim()
        ? raw.synopsis.trim()
        : typeof raw?.intent === 'string'
          ? raw.intent.trim()
          : ''
    const intent = typeof raw?.intent === 'string' ? raw.intent.trim() : ''
    const eraOrAge = typeof raw?.eraOrAge === 'string' ? raw.eraOrAge.trim() : ''
    const impact = typeof raw?.impact === 'string' ? raw.impact.trim() : ''
    const settingHint = typeof raw?.settingHint === 'string' ? raw.settingHint.trim() : ''
    const parsedMinutes =
      typeof raw?.minutes === 'number'
        ? raw.minutes
        : Number.parseFloat(String(raw?.minutes ?? ''))
    const minutes = Number.isFinite(parsedMinutes) && parsedMinutes > 0 ? parsedMinutes : undefined
    const imageUrl =
      (typeof raw?.imageUrl === 'string' && raw.imageUrl.trim()) ||
      (typeof raw?.storyboardStillUrl === 'string' && raw.storyboardStillUrl.trim()) ||
      (typeof raw?.stillUrl === 'string' && raw.stillUrl.trim()) ||
      undefined
    const characters = Array.isArray(raw?.characters)
      ? raw.characters.map((c) => String(c || '').trim()).filter(Boolean)
      : []

    return {
      index,
      chapterNumber: formatChapterNumber(index),
      title: cleanTitle,
      synopsis,
      intent,
      eraOrAge,
      impact,
      settingHint,
      minutes,
      imageUrl,
      characters,
    }
  })
}

/**
 * Build natural spoken narration text for a single Storyboard Player chapter
 * (used in Studio preview mode when calling `/api/tts/blueprint`).
 */
export function buildChapterSpokenScript(beat: StoryboardPlayerBeat): string {
  return [
    `Chapter ${beat.index + 1}: ${beat.title}.`,
    beat.eraOrAge ? `${beat.eraOrAge}.` : '',
    beat.synopsis,
    beat.impact ? `Impact: ${beat.impact}` : '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim()
}

/** Format playback seconds as `m:ss`. */
export function formatPlayerClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00'
  const total = Math.floor(seconds)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

/** Return the next chapter index, or null when already at the final chapter. */
export function getNextChapterIndex(currentIndex: number, total: number): number | null {
  if (total <= 0) return null
  const next = currentIndex + 1
  return next < total ? next : null
}

/** Return the previous chapter index, clamped to 0. */
export function getPreviousChapterIndex(currentIndex: number, total: number): number {
  if (total <= 0) return 0
  return Math.max(0, currentIndex - 1)
}

/** Collect every language code that has creator-published section or beat audio on a share link. */
export function resolveAvailableAudioLanguages(
  sectionAudioByLanguage?: BlueprintSectionAudioByLanguage | null,
  beatAudioByLanguage?: BlueprintBeatAudioByLanguage | null
): string[] {
  const langs = new Set<string>()
  if (sectionAudioByLanguage) {
    for (const [langCode, map] of Object.entries(sectionAudioByLanguage)) {
      if (countSectionsWithUrl(map) > 0) langs.add(langCode)
    }
  }
  if (beatAudioByLanguage) {
    for (const [langCode, beatMap] of Object.entries(beatAudioByLanguage)) {
      if (beatMap && Object.values(beatMap).some((entry) => Boolean(entry?.url))) {
        langs.add(langCode)
      }
    }
  }
  return Array.from(langs)
}

function hasAnyBeatAudioUrl(map?: BlueprintBeatAudioMap | null): boolean {
  return Boolean(map && Object.values(map).some((entry) => Boolean(entry?.url)))
}

/**
 * Resolve per-chapter narration audio for a requested language on a Shared Blueprint link.
 * Handles BCP-47 variants (e.g. `en-US` → `en`, `zh-CN` → `zh`) and reports which
 * languages have creator-published chapter audio so the player can guide viewers cleanly.
 */
export function resolveBeatAudioForLanguage(
  beatAudioByLanguage: BlueprintBeatAudioByLanguage | undefined | null,
  preferredLanguage: string,
  portalLocale?: string
): {
  beatAudioMap: BlueprintBeatAudioMap | undefined
  matchedLanguage: string | null
  publishedBeatLanguages: string[]
} {
  if (!beatAudioByLanguage) {
    return { beatAudioMap: undefined, matchedLanguage: null, publishedBeatLanguages: [] }
  }

  const publishedBeatLanguages = Object.entries(beatAudioByLanguage)
    .filter(([, map]) => hasAnyBeatAudioUrl(map))
    .map(([code]) => code)

  const candidates: string[] = []
  const trimmed = (preferredLanguage || '').trim()
  if (trimmed) {
    candidates.push(trimmed)
    const lower = trimmed.toLowerCase()
    if (lower !== trimmed) candidates.push(lower)
    if (lower.startsWith('zh')) {
      candidates.push('zh')
    } else if (lower.includes('-')) {
      candidates.push(lower.split('-')[0]!)
    }
  }
  if (portalLocale && !candidates.includes(portalLocale)) {
    candidates.push(portalLocale)
  }

  for (const cand of candidates) {
    const direct = beatAudioByLanguage[cand]
    if (hasAnyBeatAudioUrl(direct)) {
      return { beatAudioMap: direct, matchedLanguage: cand, publishedBeatLanguages }
    }
    const ciKey = publishedBeatLanguages.find((k) => k.toLowerCase() === cand.toLowerCase())
    if (ciKey && hasAnyBeatAudioUrl(beatAudioByLanguage[ciKey])) {
      return {
        beatAudioMap: beatAudioByLanguage[ciKey],
        matchedLanguage: ciKey,
        publishedBeatLanguages,
      }
    }
  }

  return { beatAudioMap: undefined, matchedLanguage: null, publishedBeatLanguages }
}

/**
 * Normalize audio language keys (e.g. `en-US` → `en`, `zh-CN` → `zh`) into
 * deduplicated catalog codes compatible with `GroupedLanguageSelector`'s `filterCodes`.
 */
export function normalizeAudioLanguageCodes(codes?: readonly string[] | null): string[] {
  if (!codes || codes.length === 0) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of codes) {
    const clean = (raw || '').trim().toLowerCase()
    if (!clean) continue
    const code = clean.startsWith('zh') ? 'zh' : clean.split('-')[0] || clean
    if (!seen.has(code)) {
      seen.add(code)
      result.push(code)
    }
  }
  return result
}

/**
 * Resolve a normalized catalog language code (e.g. `zh` or `en`) back to the exact
 * published language key stored on a Blueprint share payload (e.g. `zh-CN` or `en`).
 */
export function matchPublishedAudioLanguage(
  selectedCode: string,
  availableCodes?: readonly string[] | null
): string {
  const norm = normalizeAudioLanguageCodes([selectedCode])[0] || selectedCode
  if (!availableCodes || availableCodes.length === 0) return selectedCode
  const exact = availableCodes.find((c) => c.toLowerCase() === selectedCode.toLowerCase())
  if (exact) return exact
  const baseMatch = availableCodes.find((c) => normalizeAudioLanguageCodes([c])[0] === norm)
  return baseMatch || selectedCode
}

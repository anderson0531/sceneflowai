'use client'

import { useEffect, useMemo, useState } from 'react'
import { toGoogleTranslateCode } from '@/constants/veoLanguages'
import type { PublicSeriesShare } from './publicShare'

/** Static UI chrome strings rendered on the Series Share page. */
export const SERIES_SHARE_UI_STRINGS = {
  seriesBible: 'Series Bible',
  seriesPremiereHub: 'Series Premiere Hub',
  overview: 'Overview',
  episodes: 'Episodes',
  cast: 'Cast',
  episode: 'Episode',
  episodeSingular: 'episode',
  episodesPlural: 'episodes',
  synopsis: 'Synopsis',
  setting: 'Setting',
  protagonist: 'Protagonist',
  youtubePlaylists: 'YouTube Playlists',
  overviewWriting: 'The series overview is still being written.',
  episodesPending: 'Episode blueprints will appear here.',
  castPending: 'Cast will appear here.',
  watch: 'Watch',
  act: 'Act',
  hook: 'Hook.',
  chapters: 'Chapters',
  listen: 'Listen',
  stop: 'Stop',
  copySharePost: 'Copy WhatsApp / FB Post',
  copiedSharePost: 'Copied Share Post',
  watchOnYouTube: 'Watch on YouTube',
  watchEpisodeStream: 'Watch Episode Stream',
  subscribeHeading: 'Get notified when new episodes premiere',
  subscribeFamilyHeading: 'Follow this family series for new chapters',
  subscribeSubtitle: 'Delivered in your preferred language · Unsubscribe anytime',
  subscribe: 'Subscribe',
  addFamilyChapter: 'Add Another Family Chapter',
  contributeSeries: 'Contribute to This Series',
  startChapter: 'Start a Chapter',
  translating: 'Translating…',
} as const

export type SeriesShareUiKey = keyof typeof SERIES_SHARE_UI_STRINGS

const MAX_BATCH_CHUNK = 40

/** Module-level cache keyed by `${targetLang}\u0000${sourceText}` so toggling languages is instant. */
const seriesShareTranslationCache = new Map<string, string>()

function cacheKey(lang: string, text: string): string {
  return `${lang}\u0000${text}`
}

function collectNonEmpty(target: Set<string>, value: unknown) {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed) target.add(trimmed)
  }
}

/** Normalize a viewer language code (e.g. `en-US` -> `en`, `zh-CN`/`cmn-CN` -> `zh`, `ar-EG` -> `ar`). */
export function normalizeSeriesShareLanguage(raw?: string | null): string {
  const clean = (raw || '').trim()
  if (!clean) return 'en'
  const lower = clean.toLowerCase()
  if (lower === 'en' || lower.startsWith('en-')) return 'en'
  if (lower === 'zh' || lower.startsWith('zh-') || lower.startsWith('cmn-')) return 'zh'
  if (lower === 'nb' || lower.startsWith('nb-')) return 'no'
  const base = lower.split('-')[0] || 'en'
  return base
}

/** Collect every user-visible string across a PublicSeriesShare payload + UI labels. */
export function collectSeriesShareTranslatableStrings(share: PublicSeriesShare): string[] {
  const strings = new Set<string>()

  for (const uiText of Object.values(SERIES_SHARE_UI_STRINGS)) {
    collectNonEmpty(strings, uiText)
  }

  collectNonEmpty(strings, share.title)
  collectNonEmpty(strings, share.logline)
  collectNonEmpty(strings, share.genre)
  collectNonEmpty(strings, share.synopsis)
  collectNonEmpty(strings, share.setting)
  collectNonEmpty(strings, share.protagonist?.name)
  collectNonEmpty(strings, share.protagonist?.goal)

  for (const ch of share.characters || []) {
    collectNonEmpty(strings, ch.name)
    collectNonEmpty(strings, ch.role)
    collectNonEmpty(strings, ch.description)
  }

  for (const ep of share.episodes || []) {
    collectNonEmpty(strings, ep.title)
    collectNonEmpty(strings, ep.logline)
    collectNonEmpty(strings, ep.synopsis)
    collectNonEmpty(strings, ep.hook)
    for (const beat of ep.beats || []) {
      collectNonEmpty(strings, beat.title)
      collectNonEmpty(strings, beat.description)
    }
    for (const chapter of ep.chapters || []) {
      collectNonEmpty(strings, chapter.label)
    }
  }

  if (share.publishing) {
    collectNonEmpty(strings, share.publishing.joinCtaText)
    collectNonEmpty(strings, share.publishing.dedicationFooter)
    for (const pl of share.publishing.playlists || []) {
      collectNonEmpty(strings, pl.label)
    }
  }

  return Array.from(strings)
}

function translateOpt(value: string | undefined, lookup: (raw: string) => string): string | undefined {
  if (!value) return value
  const trimmed = value.trim()
  if (!trimmed) return value
  return lookup(trimmed)
}

/** Apply translated strings back onto a PublicSeriesShare copy without touching URLs, IDs, or codes. */
export function applySeriesShareTranslations(
  share: PublicSeriesShare,
  lookup: (raw: string) => string
): PublicSeriesShare {
  return {
    ...share,
    title: translateOpt(share.title, lookup) || share.title,
    logline: translateOpt(share.logline, lookup),
    genre: translateOpt(share.genre, lookup),
    synopsis: translateOpt(share.synopsis, lookup),
    setting: translateOpt(share.setting, lookup),
    protagonist: share.protagonist
      ? {
          name: translateOpt(share.protagonist.name, lookup) || share.protagonist.name,
          goal: translateOpt(share.protagonist.goal, lookup),
        }
      : undefined,
    characters: (share.characters || []).map((ch) => ({
      ...ch,
      name: translateOpt(ch.name, lookup) || ch.name,
      role: translateOpt(ch.role, lookup) || ch.role,
      description: translateOpt(ch.description, lookup),
    })),
    episodes: (share.episodes || []).map((ep) => ({
      ...ep,
      title: translateOpt(ep.title, lookup) || ep.title,
      logline: translateOpt(ep.logline, lookup),
      synopsis: translateOpt(ep.synopsis, lookup),
      hook: translateOpt(ep.hook, lookup),
      beats: (ep.beats || []).map((beat) => ({
        ...beat,
        title: translateOpt(beat.title, lookup) || beat.title,
        description: translateOpt(beat.description, lookup),
      })),
      chapters: ep.chapters
        ? ep.chapters.map((chapter) => ({
            ...chapter,
            label: translateOpt(chapter.label, lookup) || chapter.label,
          }))
        : undefined,
    })),
    publishing: share.publishing
      ? {
          ...share.publishing,
          joinCtaText: translateOpt(share.publishing.joinCtaText, lookup),
          dedicationFooter: translateOpt(share.publishing.dedicationFooter, lookup),
          playlists: (share.publishing.playlists || []).map((pl) => ({
            ...pl,
            label: translateOpt(pl.label, lookup) || pl.label,
          })),
        }
      : undefined,
  }
}

/**
 * Public-safe batch translator for Shared Series Bible / Premiere Hub pages.
 * Works for anonymous viewers via `/api/translate` (backed by the shared
 * `content_translations` DB cache) plus an in-memory client cache.
 */
export function useShareSeriesTranslation(params: {
  share: PublicSeriesShare
  targetLanguage: string
}) {
  const { share, targetLanguage } = params
  const normalizedLang = useMemo(
    () => normalizeSeriesShareLanguage(targetLanguage),
    [targetLanguage]
  )
  const translateTarget = useMemo(
    () => (normalizedLang === 'en' ? 'en' : toGoogleTranslateCode(normalizedLang)),
    [normalizedLang]
  )

  const allStrings = useMemo(
    () => (translateTarget === 'en' ? [] : collectSeriesShareTranslatableStrings(share)),
    [share, translateTarget]
  )

  const signature = useMemo(
    () => (translateTarget === 'en' ? '' : `${translateTarget}::${allStrings.join('\u0001')}`),
    [translateTarget, allStrings]
  )

  const [version, setVersion] = useState(0)
  const [isTranslating, setIsTranslating] = useState(false)

  useEffect(() => {
    if (translateTarget === 'en' || allStrings.length === 0) {
      setIsTranslating(false)
      return
    }

    const missing = allStrings.filter(
      (s) => !seriesShareTranslationCache.has(cacheKey(translateTarget, s))
    )
    if (missing.length === 0) {
      setIsTranslating(false)
      return
    }

    let cancelled = false
    const controller = new AbortController()
    setIsTranslating(true)

    ;(async () => {
      let updatedAny = false
      try {
        for (let offset = 0; offset < missing.length; offset += MAX_BATCH_CHUNK) {
          if (cancelled) return
          const chunk = missing.slice(offset, offset + MAX_BATCH_CHUNK)
          try {
            const res = await fetch('/api/translate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                texts: chunk,
                targetLanguage: translateTarget,
                sourceLanguage: 'en',
              }),
            })
            if (!res.ok || cancelled) continue
            const data = await res.json().catch(() => ({}))
            const translated = Array.isArray(data?.translatedTexts) ? data.translatedTexts : null
            if (!translated) continue
            chunk.forEach((src, i) => {
              const tr = translated[i]
              if (typeof tr === 'string' && tr.trim()) {
                seriesShareTranslationCache.set(cacheKey(translateTarget, src), tr.trim())
                updatedAny = true
              }
            })
          } catch {
            // Keep source text on transient failure
          }
        }
        if (!cancelled && updatedAny) {
          setVersion((v) => v + 1)
        }
      } finally {
        if (!cancelled) {
          setIsTranslating(false)
        }
      }
    })()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [signature, translateTarget, allStrings])

  const lookup = useMemo(() => {
    void version
    if (translateTarget === 'en') {
      return (raw: string) => raw
    }
    return (raw: string) => seriesShareTranslationCache.get(cacheKey(translateTarget, raw)) || raw
  }, [translateTarget, version])

  const localizedShare = useMemo(
    () => (translateTarget === 'en' ? share : applySeriesShareTranslations(share, lookup)),
    [share, translateTarget, lookup]
  )

  const tUi = useMemo(() => {
    return (key: SeriesShareUiKey) => {
      const base = SERIES_SHARE_UI_STRINGS[key]
      return translateTarget === 'en' ? base : lookup(base)
    }
  }, [translateTarget, lookup])

  return {
    localizedShare,
    tUi,
    isTranslating,
    normalizedLanguage: normalizedLang,
  }
}

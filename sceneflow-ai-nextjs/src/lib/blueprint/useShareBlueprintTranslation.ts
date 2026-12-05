'use client'

import { useEffect, useMemo, useState } from 'react'
import { toGoogleTranslateCode } from '@/constants/veoLanguages'
import type { SharedBlueprintARSnapshot } from './sanitizeShareAR'

type LooseRecord = Record<string, any>

/** Module-level cache keyed by `${targetLang}\u0000${sourceText}` so toggling languages is instant. */
const shareTranslationCache = new Map<string, string>()

function cacheKey(lang: string, text: string): string {
  return `${lang}\u0000${text}`
}

function collectNonEmpty(target: Set<string>, value: unknown) {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed) target.add(trimmed)
  }
}

/** Collect every user-visible string across the Blueprint treatment + Audience Resonance snapshot. */
export function collectShareTranslatableStrings(
  variant: LooseRecord | null | undefined,
  arSnapshot: SharedBlueprintARSnapshot | null | undefined
): string[] {
  const strings = new Set<string>()

  if (variant) {
    for (const key of [
      'title',
      'label',
      'logline',
      'synopsis',
      'content',
      'genre',
      'format_length',
      'target_audience',
      'setting',
      'protagonist',
      'antagonist',
      'tone',
      'tone_description',
      'visual_style',
      'artStyle',
      'scriptCraftNotes',
      'visionStatement',
      'intendedImpact',
    ]) {
      collectNonEmpty(strings, variant[key])
    }

    if (Array.isArray(variant.themes)) {
      for (const t of variant.themes) collectNonEmpty(strings, t)
    } else {
      collectNonEmpty(strings, variant.themes)
    }

    if (Array.isArray(variant.mood_references)) {
      for (const m of variant.mood_references) collectNonEmpty(strings, m)
    }

    if (Array.isArray(variant.character_descriptions)) {
      for (const c of variant.character_descriptions) {
        if (!c || typeof c !== 'object') continue
        for (const k of [
          'name',
          'role',
          'description',
          'impact',
          'externalGoal',
          'internalNeed',
          'fatalFlaw',
          'arcStartingState',
          'arcShift',
          'arcEndingState',
        ]) {
          collectNonEmpty(strings, c[k])
        }
      }
    }

    if (Array.isArray(variant.characters)) {
      for (const c of variant.characters) {
        if (!c || typeof c !== 'object') continue
        for (const k of ['name', 'role', 'description', 'impact']) {
          collectNonEmpty(strings, c[k])
        }
      }
    }

    if (Array.isArray(variant.scene_descriptions)) {
      for (const s of variant.scene_descriptions) {
        if (!s || typeof s !== 'object') continue
        for (const k of ['name', 'type', 'location', 'description', 'atmosphere', 'furniture_props']) {
          collectNonEmpty(strings, s[k])
        }
      }
    }

    if (Array.isArray(variant.prop_descriptions)) {
      for (const p of variant.prop_descriptions) {
        if (!p || typeof p !== 'object') continue
        for (const k of ['name', 'category', 'description', 'significance']) {
          collectNonEmpty(strings, p[k])
        }
      }
    }

    if (Array.isArray(variant.beats)) {
      for (const b of variant.beats) {
        if (!b || typeof b !== 'object') continue
        for (const k of ['title', 'intent', 'synopsis', 'eraOrAge', 'impact', 'settingHint']) {
          collectNonEmpty(strings, b[k])
        }
        if (Array.isArray(b.characters)) {
          for (const ch of b.characters) collectNonEmpty(strings, ch)
        }
      }
    }
  }

  const analysis = arSnapshot?.analysis
  if (analysis) {
    collectNonEmpty(strings, analysis.summary)
    for (const cat of analysis.categories || []) {
      collectNonEmpty(strings, cat?.name)
    }
    for (const s of analysis.strengths || []) {
      collectNonEmpty(strings, s)
    }
    for (const imp of analysis.improvements || []) {
      collectNonEmpty(strings, imp)
    }
  }

  return Array.from(strings)
}

function trValue(
  value: unknown,
  lookup: (raw: string) => string
): unknown {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()
  if (!trimmed) return value
  return lookup(trimmed)
}

/** Apply translated string lookup onto a Blueprint treatment variant without mutating source. */
export function applyShareTranslationsToVariant(
  variant: LooseRecord | null | undefined,
  lookup: (raw: string) => string
): LooseRecord | null {
  if (!variant) return null
  const out: LooseRecord = { ...variant }

  for (const key of [
    'title',
    'label',
    'logline',
    'synopsis',
    'content',
    'genre',
    'format_length',
    'target_audience',
    'setting',
    'protagonist',
    'antagonist',
    'tone',
    'tone_description',
    'visual_style',
    'artStyle',
    'scriptCraftNotes',
    'visionStatement',
    'intendedImpact',
  ]) {
    if (typeof out[key] === 'string') out[key] = trValue(out[key], lookup)
  }

  if (Array.isArray(out.themes)) {
    out.themes = out.themes.map((t: unknown) => trValue(t, lookup))
  } else if (typeof out.themes === 'string') {
    out.themes = trValue(out.themes, lookup)
  }

  if (Array.isArray(out.mood_references)) {
    out.mood_references = out.mood_references.map((m: unknown) => trValue(m, lookup))
  }

  if (Array.isArray(out.character_descriptions)) {
    out.character_descriptions = out.character_descriptions.map((c: LooseRecord) => {
      if (!c || typeof c !== 'object') return c
      const next = { ...c }
      for (const k of [
        'name',
        'role',
        'description',
        'impact',
        'externalGoal',
        'internalNeed',
        'fatalFlaw',
        'arcStartingState',
        'arcShift',
        'arcEndingState',
      ]) {
        if (typeof next[k] === 'string') next[k] = trValue(next[k], lookup)
      }
      return next
    })
  }

  if (Array.isArray(out.characters)) {
    out.characters = out.characters.map((c: LooseRecord) => {
      if (!c || typeof c !== 'object') return c
      const next = { ...c }
      for (const k of ['name', 'role', 'description', 'impact']) {
        if (typeof next[k] === 'string') next[k] = trValue(next[k], lookup)
      }
      return next
    })
  }

  if (Array.isArray(out.scene_descriptions)) {
    out.scene_descriptions = out.scene_descriptions.map((s: LooseRecord) => {
      if (!s || typeof s !== 'object') return s
      const next = { ...s }
      for (const k of ['name', 'type', 'location', 'description', 'atmosphere', 'furniture_props']) {
        if (typeof next[k] === 'string') next[k] = trValue(next[k], lookup)
      }
      return next
    })
  }

  if (Array.isArray(out.prop_descriptions)) {
    out.prop_descriptions = out.prop_descriptions.map((p: LooseRecord) => {
      if (!p || typeof p !== 'object') return p
      const next = { ...p }
      for (const k of ['name', 'category', 'description', 'significance']) {
        if (typeof next[k] === 'string') next[k] = trValue(next[k], lookup)
      }
      return next
    })
  }

  if (Array.isArray(out.beats)) {
    out.beats = out.beats.map((b: LooseRecord) => {
      if (!b || typeof b !== 'object') return b
      const next = { ...b }
      for (const k of ['title', 'intent', 'synopsis', 'eraOrAge', 'impact', 'settingHint']) {
        if (typeof next[k] === 'string') next[k] = trValue(next[k], lookup)
      }
      if (Array.isArray(next.characters)) {
        next.characters = next.characters.map((ch: unknown) => trValue(ch, lookup))
      }
      return next
    })
  }

  return out
}

/** Apply translated string lookup onto a SharedBlueprintARSnapshot without mutating source. */
export function applyShareTranslationsToAR(
  snapshot: SharedBlueprintARSnapshot | null | undefined,
  lookup: (raw: string) => string
): SharedBlueprintARSnapshot | null {
  if (!snapshot) return null
  if (!snapshot.analysis) return snapshot
  return {
    ...snapshot,
    analysis: {
      ...snapshot.analysis,
      summary: snapshot.analysis.summary ? lookup(snapshot.analysis.summary.trim()) : '',
      categories: (snapshot.analysis.categories || []).map((c) => ({
        ...c,
        name: c.name ? lookup(c.name.trim()) : c.name,
      })),
      strengths: (snapshot.analysis.strengths || []).map((s) => (s ? lookup(s.trim()) : s)),
      improvements: (snapshot.analysis.improvements || []).map((imp) =>
        imp ? lookup(imp.trim()) : imp
      ),
    },
  }
}

const MAX_BATCH_CHUNK = 80

/**
 * Public-safe batch translator for Shared Blueprint pages (works for anonymous
 * viewers without Studio auth) covering the full treatment, cast names/roles,
 * chapters, locations/props, and Audience Resonance snapshot.
 */
export function useShareBlueprintTranslation(params: {
  variant: LooseRecord | null | undefined
  arSnapshot: SharedBlueprintARSnapshot | null | undefined
  targetLanguage: string
}) {
  const { variant, arSnapshot, targetLanguage } = params
  const normalizedTarget = useMemo(() => {
    const clean = (targetLanguage || 'en').trim().toLowerCase()
    if (!clean || clean === 'en' || clean.startsWith('en-')) return 'en'
    return toGoogleTranslateCode(targetLanguage)
  }, [targetLanguage])

  const allStrings = useMemo(
    () => (normalizedTarget === 'en' ? [] : collectShareTranslatableStrings(variant, arSnapshot)),
    [variant, arSnapshot, normalizedTarget]
  )

  const signature = useMemo(
    () => (normalizedTarget === 'en' ? '' : `${normalizedTarget}::${allStrings.join('\u0001')}`),
    [normalizedTarget, allStrings]
  )

  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (normalizedTarget === 'en' || allStrings.length === 0) return

    const missing = allStrings.filter((s) => !shareTranslationCache.has(cacheKey(normalizedTarget, s)))
    if (missing.length === 0) return

    let cancelled = false
    const controller = new AbortController()

    ;(async () => {
      let updatedAny = false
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
              targetLanguage: normalizedTarget,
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
              shareTranslationCache.set(cacheKey(normalizedTarget, src), tr.trim())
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
    })()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [signature, normalizedTarget, allStrings])

  const lookup = useMemo(() => {
    void version
    if (normalizedTarget === 'en') {
      return (raw: string) => raw
    }
    return (raw: string) => shareTranslationCache.get(cacheKey(normalizedTarget, raw)) || raw
  }, [normalizedTarget, version])

  const localizedVariant = useMemo(
    () => (normalizedTarget === 'en' ? variant ?? null : applyShareTranslationsToVariant(variant, lookup)),
    [variant, normalizedTarget, lookup]
  )

  const localizedArSnapshot = useMemo(
    () =>
      normalizedTarget === 'en'
        ? arSnapshot ?? null
        : applyShareTranslationsToAR(arSnapshot, lookup),
    [arSnapshot, normalizedTarget, lookup]
  )

  return { localizedVariant, localizedArSnapshot }
}

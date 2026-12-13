import {
  getKeyFeatureScreenshot,
  keyFeatureScreenshotSrc,
  keyFeatureScreenshotSrcForLocale,
} from '@/config/landing/keyFeatureScreenshots'
import { WALKTHROUGH_SCREENS_CORE } from './screensCore'
import { WALKTHROUGH_SCREENS_PRODUCTION } from './screensProduction'
import type {
  WalkthroughHotspot,
  WalkthroughScreen,
  WalkthroughScreenId,
  WalkthroughSearchHit,
  WalkthroughSubScreen,
} from './types'

export * from './types'

/**
 * Single source of truth for the SceneFlow Interactive Studio Atlas (`/walkthrough`).
 * Covers the 7 core studio screens (Studio Academy is intentionally excluded as a
 * walkthrough screen and acts as an in-app consumer instead).
 */
export const WALKTHROUGH_SCREENS: readonly WalkthroughScreen[] = [
  ...WALKTHROUGH_SCREENS_CORE,
  ...WALKTHROUGH_SCREENS_PRODUCTION,
].sort((a, b) => a.order - b.order)

export const WALKTHROUGH_SCREEN_IDS: readonly WalkthroughScreenId[] = WALKTHROUGH_SCREENS.map(
  (s) => s.id
)

export function isWalkthroughScreenId(value: string): value is WalkthroughScreenId {
  return WALKTHROUGH_SCREENS.some((s) => s.id === value)
}

export function getWalkthroughScreen(
  screenId?: string | null
): WalkthroughScreen {
  if (screenId) {
    const found = WALKTHROUGH_SCREENS.find((s) => s.id === screenId)
    if (found) return found
  }
  return WALKTHROUGH_SCREENS[0]
}

export function getWalkthroughSubScreen(
  screen: WalkthroughScreen,
  subScreenId?: string | null
): WalkthroughSubScreen {
  if (subScreenId) {
    const found = screen.subScreens.find((sub) => sub.id === subScreenId)
    if (found) return found
  }
  return screen.subScreens[0]
}

export function getWalkthroughHotspot(
  subScreen: WalkthroughSubScreen,
  pinIdOrNumber?: string | number | null
): WalkthroughHotspot {
  if (pinIdOrNumber !== undefined && pinIdOrNumber !== null && pinIdOrNumber !== '') {
    const asString = String(pinIdOrNumber)
    const byId = subScreen.hotspots.find((h) => h.id === asString)
    if (byId) return byId
    const parsed = Number.parseInt(asString, 10)
    if (Number.isFinite(parsed)) {
      const byNum = subScreen.hotspots.find((h) => h.number === parsed)
      if (byNum) return byNum
    }
  }
  return subScreen.hotspots[0]
}

export interface ResolvedWalkthroughMedia {
  src: string
  isVideoStill: boolean
  isLocalized: boolean
}

/**
 * Resolves the highest-fidelity screenshot asset for a sub-screen, automatically
 * returning localized 5120px WebP captures when available for the active locale.
 */
export function resolveWalkthroughScreenshot(
  subScreen: WalkthroughSubScreen,
  locale?: string | null
): ResolvedWalkthroughMedia {
  if (subScreen.screenshotKey) {
    const entry = getKeyFeatureScreenshot(subScreen.screenshotKey)
    if (entry) {
      const base = keyFeatureScreenshotSrc(entry)
      const localized = keyFeatureScreenshotSrcForLocale(entry, locale)
      const src = localized || base
      return {
        src,
        isVideoStill: src.split('?')[0].toLowerCase().endsWith('.webm'),
        isLocalized: Boolean(localized && localized !== base),
      }
    }
  }
  const fallback = subScreen.screenshotSrc || '/images/help/dashboard-command-screenshot.svg'
  return {
    src: fallback,
    isVideoStill: fallback.split('?')[0].toLowerCase().endsWith('.webm'),
    isLocalized: false,
  }
}

export interface WalkthroughCursor {
  screen: WalkthroughScreen
  subScreen: WalkthroughSubScreen
  hotspot: WalkthroughHotspot
  flatIndex: number
  totalHotspots: number
}

/**
 * Flattens all screens -> sub-screens -> hotspots in presentation order so
 * Prev/Next stepping and Guided Auto-Tour can flow smoothly across sub-screens.
 */
export function buildFlatWalkthroughSequence(): WalkthroughCursor[] {
  const sequence: WalkthroughCursor[] = []
  for (const screen of WALKTHROUGH_SCREENS) {
    for (const subScreen of screen.subScreens) {
      for (const hotspot of subScreen.hotspots) {
        sequence.push({
          screen,
          subScreen,
          hotspot,
          flatIndex: sequence.length,
          totalHotspots: 0,
        })
      }
    }
  }
  const total = sequence.length
  for (const item of sequence) {
    item.totalHotspots = total
  }
  return sequence
}

export function stepWalkthroughCursor(
  screenId: WalkthroughScreenId,
  subScreenId: string,
  hotspotId: string,
  delta: 1 | -1
): WalkthroughCursor {
  const sequence = buildFlatWalkthroughSequence()
  const idx = sequence.findIndex(
    (c) =>
      c.screen.id === screenId &&
      c.subScreen.id === subScreenId &&
      c.hotspot.id === hotspotId
  )
  if (idx === -1) return sequence[0]
  const nextIdx = (idx + delta + sequence.length) % sequence.length
  return sequence[nextIdx]
}

export function getWalkthroughStats(): {
  screenCount: number
  subScreenCount: number
  hotspotCount: number
  liveCaptureCount: number
} {
  let subScreenCount = 0
  let hotspotCount = 0
  let liveCaptureCount = 0
  for (const screen of WALKTHROUGH_SCREENS) {
    subScreenCount += screen.subScreens.length
    for (const sub of screen.subScreens) {
      hotspotCount += sub.hotspots.length
      if (sub.isLiveCapture) liveCaptureCount += 1
    }
  }
  return {
    screenCount: WALKTHROUGH_SCREENS.length,
    subScreenCount,
    hotspotCount,
    liveCaptureCount,
  }
}

/**
 * Instant search across all 7 screens, 40 sub-screens, and all annotated controls.
 */
export function searchWalkthroughCatalog(query: string, limit = 24): WalkthroughSearchHit[] {
  const trimmed = query.trim().toLowerCase()
  if (!trimmed) return []
  const tokens = trimmed.split(/\s+/).filter(Boolean)
  const hits: WalkthroughSearchHit[] = []

  for (const screen of WALKTHROUGH_SCREENS) {
    const screenHaystack = `${screen.title} ${screen.badge} ${screen.tagline}`.toLowerCase()
    for (const sub of screen.subScreens) {
      const subHaystack = `${sub.title} ${sub.subtitle} ${sub.summary}`.toLowerCase()
      for (const hotspot of sub.hotspots) {
        const titleLower = hotspot.title.toLowerCase()
        const tagLower = hotspot.tags.join(' ').toLowerCase()
        const bodyLower =
          `${hotspot.locationTag} ${hotspot.howItWorks} ${hotspot.proTip ?? ''} ${hotspot.creditNote ?? ''}`.toLowerCase()
        const fullHaystack = `${titleLower} ${tagLower} ${bodyLower} ${subHaystack} ${screenHaystack}`

        if (!tokens.every((tok) => fullHaystack.includes(tok))) continue

        let score = 0
        for (const tok of tokens) {
          if (titleLower.includes(tok)) score += 10
          if (tagLower.includes(tok)) score += 8
          if (subHaystack.includes(tok)) score += 4
          if (bodyLower.includes(tok)) score += 3
          if (screenHaystack.includes(tok)) score += 2
        }
        if (titleLower.startsWith(trimmed)) score += 6

        hits.push({
          screenId: screen.id,
          screenTitle: screen.title,
          subScreenId: sub.id,
          subScreenTitle: sub.shortTitle,
          hotspot,
          score,
        })
      }
    }
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, limit)
}

export function buildWalkthroughHref(
  screenId: WalkthroughScreenId,
  subScreenId?: string,
  options?: { pin?: string; mode?: 'explore' | 'tour' }
): string {
  const base = subScreenId ? `/walkthrough/${screenId}/${subScreenId}` : `/walkthrough/${screenId}`
  const params = new URLSearchParams()
  if (options?.pin) params.set('pin', options.pin)
  if (options?.mode === 'tour') params.set('mode', 'tour')
  const qs = params.toString()
  return qs ? `${base}?${qs}` : base
}

/**
 * Produces an engaging, spoken-first studio narration script for any walkthrough control.
 * Cleans visual symbols (arrows, slashes, pipes) so neural TTS delivers natural pacing.
 */
export function buildHotspotNarrationScript(
  screen: WalkthroughScreen,
  subScreen: WalkthroughSubScreen,
  hotspot: WalkthroughHotspot
): string {
  const cleanForSpeech = (raw: string) =>
    raw
      .replace(/→/g, ' to ')
      .replace(/↔/g, ' and ')
      .replace(/\s*\|\s*/g, ', ')
      .replace(/\s*·\s*/g, ', ')
      .replace(/\(e\.g\.\s*/gi, '(for example, ')
      .replace(/\s+/g, ' ')
      .trim()

  if (hotspot.narration && hotspot.narration.trim()) {
    return cleanForSpeech(hotspot.narration)
  }

  const parts: string[] = []
  if (hotspot.number === 1) {
    parts.push(
      `Welcome to ${screen.title}: ${subScreen.shortTitle}. First, take a look at ${hotspot.title}.`
    )
  } else {
    parts.push(`Next up: ${hotspot.title}.`)
  }

  parts.push(hotspot.howItWorks)

  if (hotspot.proTip) {
    parts.push(`Director's tip: ${hotspot.proTip}`)
  } else if (hotspot.creditNote) {
    parts.push(`Good to know: ${hotspot.creditNote}`)
  }

  return cleanForSpeech(parts.join(' '))
}

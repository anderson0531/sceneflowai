export type MarketingVerticalId = 'real-estate' | 'funeral-homes' | 'indie-studios' | 'general'

export type MarketingEventName =
  | 'page_viewed'
  | 'demo_played'
  | 'tour_opened'
  | 'showcase_opened'
  | 'audio_sample_played'
  | 'tier_selected'
  | 'lead_submitted'
  | 'checkout_completed'

export interface MarketingAttribution {
  utm_source?: string
  utm_medium?: string
  utm_campaign?: string
  utm_content?: string
  utm_term?: string
  ref?: string
  vertical?: MarketingVerticalId
  landingPath?: string
  referrer?: string
  firstTouchAt?: string
  lastTouchAt?: string
}

export const ATTRIBUTION_STORAGE_KEY = 'sceneflow-marketing-attribution-v1'
export const ATTRIBUTION_COOKIE_NAME = 'sf_attribution'
export const MARKETING_EVENT_DOM_NAME = 'sceneflow:marketing-event'

const VALID_VERTICALS = new Set<MarketingVerticalId>([
  'real-estate',
  'funeral-homes',
  'indie-studios',
  'general',
])

export function inferVerticalFromPath(pathname?: string | null): MarketingVerticalId | undefined {
  if (!pathname) return undefined
  const lower = pathname.toLowerCase()
  if (lower.startsWith('/for/real-estate') || lower.startsWith('/property-tours') || lower.startsWith('/tour/')) {
    return 'real-estate'
  }
  if (lower.startsWith('/for/funeral-homes') || lower.startsWith('/showcase')) {
    return 'funeral-homes'
  }
  if (lower.startsWith('/for/indie-studios')) {
    return 'indie-studios'
  }
  return undefined
}

export function normalizeVerticalId(value?: string | null): MarketingVerticalId | undefined {
  if (!value) return undefined
  const clean = value.trim().toLowerCase() as MarketingVerticalId
  return VALID_VERTICALS.has(clean) ? clean : undefined
}

function cleanParam(value: string | null): string | undefined {
  const trimmed = (value ?? '').trim().slice(0, 120)
  return trimmed.length > 0 ? trimmed : undefined
}

export function parseAttributionFromSearchParams(
  searchParams: URLSearchParams | string,
  pathname?: string,
  referrer?: string,
  explicitVertical?: MarketingVerticalId
): MarketingAttribution {
  const params =
    typeof searchParams === 'string' ? new URLSearchParams(searchParams) : searchParams

  const parsed: MarketingAttribution = {}
  const utmSource = cleanParam(params.get('utm_source'))
  const utmMedium = cleanParam(params.get('utm_medium'))
  const utmCampaign = cleanParam(params.get('utm_campaign'))
  const utmContent = cleanParam(params.get('utm_content'))
  const utmTerm = cleanParam(params.get('utm_term'))
  const ref = cleanParam(params.get('ref'))
  const paramVertical = normalizeVerticalId(params.get('vertical'))

  if (utmSource) parsed.utm_source = utmSource
  if (utmMedium) parsed.utm_medium = utmMedium
  if (utmCampaign) parsed.utm_campaign = utmCampaign
  if (utmContent) parsed.utm_content = utmContent
  if (utmTerm) parsed.utm_term = utmTerm
  if (ref) parsed.ref = ref

  const resolvedVertical = explicitVertical ?? paramVertical ?? inferVerticalFromPath(pathname)
  if (resolvedVertical) parsed.vertical = resolvedVertical
  if (pathname) parsed.landingPath = pathname.slice(0, 160)
  if (referrer) {
    try {
      const refUrl = new URL(referrer)
      if (!refUrl.hostname.includes('sceneflowai.studio')) {
        parsed.referrer = refUrl.hostname.slice(0, 120)
      }
    } catch {
      // ignore invalid referrer strings
    }
  }

  return parsed
}

export function readMarketingAttribution(): MarketingAttribution | null {
  if (typeof window === 'undefined') return null
  try {
    const raw =
      window.localStorage?.getItem(ATTRIBUTION_STORAGE_KEY) ||
      window.sessionStorage?.getItem(ATTRIBUTION_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as MarketingAttribution
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export function captureMarketingAttribution(
  explicitVertical?: MarketingVerticalId
): MarketingAttribution | null {
  if (typeof window === 'undefined') return null
  const existing = readMarketingAttribution()
  const incoming = parseAttributionFromSearchParams(
    window.location.search,
    window.location.pathname,
    document.referrer,
    explicitVertical
  )

  const nowIso = new Date().toISOString()
  const merged: MarketingAttribution = {
    ...(existing ?? {}),
    ...incoming,
    // Preserve first-touch timestamp and original landing path if already captured
    firstTouchAt: existing?.firstTouchAt ?? nowIso,
    landingPath: existing?.landingPath ?? incoming.landingPath ?? window.location.pathname,
    lastTouchAt: nowIso,
  }

  // Always let an explicit vertical page update the active vertical context
  if (explicitVertical) {
    merged.vertical = explicitVertical
  }

  try {
    const serialized = JSON.stringify(merged)
    window.localStorage?.setItem(ATTRIBUTION_STORAGE_KEY, serialized)
    window.sessionStorage?.setItem(ATTRIBUTION_STORAGE_KEY, serialized)
    document.cookie = `${ATTRIBUTION_COOKIE_NAME}=${encodeURIComponent(serialized)}; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax`
  } catch {
    // ignore storage/cookie write failures in restricted browsing modes
  }

  return merged
}

export function formatAttributionTag(
  attribution?: MarketingAttribution | null,
  fallbackSource?: string
): string {
  const parts: string[] = []
  if (fallbackSource) parts.push(fallbackSource)
  if (attribution?.vertical) parts.push(`vertical=${attribution.vertical}`)
  if (attribution?.utm_source) parts.push(`utm_source=${attribution.utm_source}`)
  if (attribution?.utm_medium) parts.push(`utm_medium=${attribution.utm_medium}`)
  if (attribution?.utm_campaign) parts.push(`utm_campaign=${attribution.utm_campaign}`)
  if (attribution?.utm_content) parts.push(`utm_content=${attribution.utm_content}`)
  if (attribution?.ref) parts.push(`ref=${attribution.ref}`)
  return parts.join(' | ') || 'direct'
}

export interface MarketingEventPayload {
  vertical?: MarketingVerticalId
  tier?: string
  label?: string
  valueUsd?: number
  [key: string]: string | number | boolean | undefined
}

/**
 * Standardized client-side conversion event dispatcher.
 * Safely forwards events to Google Analytics / Google Ads (`gtag`), GTM (`dataLayer`),
 * Meta Pixel (`fbq`), and an internal DOM event for testing & telemetry.
 */
export function trackMarketingEvent(
  eventName: MarketingEventName,
  payload: MarketingEventPayload = {}
): void {
  if (typeof window === 'undefined') return
  const attribution = readMarketingAttribution()
  const enriched: Record<string, string | number | boolean | undefined> = {
    event: `sf_${eventName}`,
    vertical: payload.vertical ?? attribution?.vertical ?? 'general',
    utm_source: attribution?.utm_source,
    utm_medium: attribution?.utm_medium,
    utm_campaign: attribution?.utm_campaign,
    utm_content: attribution?.utm_content,
    ...payload,
  }

  const win = window as unknown as {
    gtag?: (...args: unknown[]) => void
    dataLayer?: Array<Record<string, unknown>>
    fbq?: (...args: unknown[]) => void
  }

  try {
    if (typeof win.gtag === 'function') {
      win.gtag('event', `sf_${eventName}`, enriched)
    }
    if (Array.isArray(win.dataLayer)) {
      win.dataLayer.push(enriched)
    }
    if (typeof win.fbq === 'function') {
      const fbEvent =
        eventName === 'lead_submitted'
          ? 'Lead'
          : eventName === 'checkout_completed'
            ? 'Purchase'
            : 'CustomEvent'
      if (fbEvent === 'CustomEvent') {
        win.fbq('trackCustom', `sf_${eventName}`, enriched)
      } else {
        win.fbq('track', fbEvent, enriched)
      }
    }
    window.dispatchEvent(
      new CustomEvent(MARKETING_EVENT_DOM_NAME, {
        detail: { name: eventName, payload: enriched },
      })
    )
  } catch {
    // never let analytics hooks interfere with user interaction
  }
}

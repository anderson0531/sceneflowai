/**
 * Shared schema, section registry, validation, and client-side dispatch helpers
 * for first-party SceneFlow Landing Page Analytics (section × language + walkthrough proof).
 *
 * Privacy & Zero-GCP guarantees:
 *  - No cookies, no IP addresses, no emails/user IDs stored.
 *  - Uses ephemeral per-tab sessionStorage UUIDs for unique session reach counts.
 *  - Backed exclusively by Neon Postgres (`DATABASE_URL`) — $0 GCP cost.
 */

import { LANDING_LOCALES, normalizeLocale } from '@/i18n/locale'

export type LandingTelemetryEventType =
  | 'page_view'
  | 'section_view'
  | 'section_dwell'
  | 'walkthrough_play'

export type LandingDeviceType = 'desktop' | 'mobile' | 'tablet'

export type LandingActId = 'act-0' | 'act-1' | 'act-2' | 'act-3' | 'act-4'

export interface LandingSectionSpec {
  id: string
  order: number
  act: LandingActId
  actLabel: string
  label: string
  shortLabel: string
  /** True for sections hidden behind a toggle or dual-track switcher unless opened. */
  optional?: boolean
}

/**
 * Ordered canonical landing page funnel sections (matches `LandingPageClient.tsx` DOM IDs).
 */
export const LANDING_SECTIONS: readonly LandingSectionSpec[] = [
  {
    id: 'imagine-possibilities',
    order: 1,
    act: 'act-0',
    actLabel: 'Act 0 · Hero',
    label: 'Hero Showcase (6-Genre Trailer)',
    shortLabel: 'Hero',
  },
  {
    id: 'what-is-sceneflow',
    order: 2,
    act: 'act-1',
    actLabel: 'Act 1 · What It Is',
    label: 'Act 1 · What SceneFlow Is',
    shortLabel: 'What It Is',
  },
  {
    id: 'production-examples',
    order: 3,
    act: 'act-1',
    actLabel: 'Act 1 · What It Is',
    label: '6 Playable Production Formats',
    shortLabel: '6 Formats',
  },
  {
    id: 'host-avatar-continuity',
    order: 4,
    act: 'act-1',
    actLabel: 'Act 1 · What It Is',
    label: 'Founder Avatar Podcast Proof (15m + 50s)',
    shortLabel: 'Avatar Podcast',
  },
  {
    id: 'longform-differentiation',
    order: 5,
    act: 'act-1',
    actLabel: 'Act 1 · What It Is',
    label: 'Longform Continuity Craft',
    shortLabel: 'Continuity Craft',
  },
  {
    id: 'how-it-works',
    order: 6,
    act: 'act-2',
    actLabel: 'Act 2 · How It Works',
    label: 'Act 2 · How SceneFlow Works',
    shortLabel: 'How It Works',
  },
  {
    id: 'full-walkthrough-proof',
    order: 7,
    act: 'act-2',
    actLabel: 'Act 2 · How It Works',
    label: 'Live Proof Walkthrough Suite (4 Tracks)',
    shortLabel: 'Live Proof Suite',
  },
  {
    id: 'how-it-works-steps',
    order: 8,
    act: 'act-2',
    actLabel: 'Act 2 · How It Works',
    label: '3-Step Studio Workflow',
    shortLabel: '3-Step Flow',
  },
  {
    id: 'shared-blueprint-player',
    order: 9,
    act: 'act-2',
    actLabel: 'Act 2 · How It Works',
    label: '30-Min Blueprint Storyboard',
    shortLabel: 'Blueprint Player',
  },
  {
    id: 'studio-tour',
    order: 10,
    act: 'act-2',
    actLabel: 'Act 2 · How It Works',
    label: 'Expanded Studio Tour (4 Rooms)',
    shortLabel: 'Studio Tour',
    optional: true,
  },
  {
    id: 'scene-production-line',
    order: 11,
    act: 'act-2',
    actLabel: 'Act 2 · How It Works',
    label: 'Expanded 5-Stage Pipeline',
    shortLabel: '5-Stage Pipeline',
    optional: true,
  },
  {
    id: 'key-features',
    order: 12,
    act: 'act-2',
    actLabel: 'Act 2 · How It Works',
    label: 'Expanded Studio Feature Atlas',
    shortLabel: 'Feature Atlas',
    optional: true,
  },
  {
    id: 'monetize',
    order: 13,
    act: 'act-3',
    actLabel: 'Act 3 · Monetize',
    label: 'Act 3 · Dual-Track Monetization Gateway',
    shortLabel: 'Monetize Gateway',
  },
  {
    id: 'indie-creator-monetization',
    order: 14,
    act: 'act-3',
    actLabel: 'Act 3 · Monetize',
    label: 'Path 1 · Indie Creators & Smart TV',
    shortLabel: 'Indie Creators',
    optional: true,
  },
  {
    id: 'white-label-studios',
    order: 15,
    act: 'act-3',
    actLabel: 'Act 3 · Monetize',
    label: 'Path 2 · White-Label Video Studios',
    shortLabel: 'White-Label Studios',
    optional: true,
  },
  {
    id: 'pricing',
    order: 16,
    act: 'act-4',
    actLabel: 'Act 4 · Pricing & Action',
    label: 'Credit Pricing & Plans',
    shortLabel: 'Pricing',
  },
  {
    id: 'trust-safety',
    order: 17,
    act: 'act-4',
    actLabel: 'Act 4 · Pricing & Action',
    label: 'Trust, IP & Safeguards',
    shortLabel: 'Trust & Safety',
  },
  {
    id: 'for-filmmakers',
    order: 18,
    act: 'act-4',
    actLabel: 'Act 4 · Pricing & Action',
    label: 'For Filmmakers',
    shortLabel: 'For Filmmakers',
  },
  {
    id: 'team',
    order: 19,
    act: 'act-4',
    actLabel: 'Act 4 · Pricing & Action',
    label: 'Founder & Vision',
    shortLabel: 'Founder',
  },
  {
    id: 'final-cta',
    order: 20,
    act: 'act-4',
    actLabel: 'Act 4 · Pricing & Action',
    label: 'Final Call to Action',
    shortLabel: 'Final CTA',
  },
] as const

export const LANDING_SECTION_ID_SET = new Set<string>(LANDING_SECTIONS.map((s) => s.id))

export const LANDING_SECTION_BY_ID: Record<string, LandingSectionSpec> = Object.fromEntries(
  LANDING_SECTIONS.map((s) => [s.id, s])
)

export const VALID_WALKTHROUGH_TRACK_IDS = new Set<string>([
  'overview',
  'automation',
  'review',
  'director',
  'avatar-podcast-full',
  'avatar-podcast-promo',
])

export const WALKTHROUGH_TELEMETRY_DOM_EVENT = 'sf:walkthrough-telemetry'

export interface WalkthroughTelemetryDetail {
  trackId: string
  chapterId?: string
  audioLocale?: string
  /** 0 = play start / chapter click, 25 / 50 / 75 / 100 = playback watch milestones */
  milestonePct: 0 | 25 | 50 | 75 | 100
}

/**
 * Emits a lightweight DOM event caught by `LandingAnalyticsTracker` so walkthrough
 * plays and watch milestones batch cleanly into `/api/landing/telemetry` without coupling.
 */
export function emitWalkthroughTelemetry(detail: WalkthroughTelemetryDetail): void {
  if (typeof window === 'undefined') return
  try {
    window.dispatchEvent(new CustomEvent<WalkthroughTelemetryDetail>(WALKTHROUGH_TELEMETRY_DOM_EVENT, { detail }))
  } catch {
    // Never interfere with media playback
  }
}

export interface IncomingLandingTelemetryEvent {
  eventType: LandingTelemetryEventType
  sessionId: string
  locale: string
  path?: string
  sectionId?: string | null
  dwellMs?: number | null
  referrerHost?: string | null
  utmSource?: string | null
  utmCampaign?: string | null
  deviceType?: LandingDeviceType | null
  trackId?: string | null
  chapterId?: string | null
  audioLocale?: string | null
  milestonePct?: number | null
}

export interface SanitizedLandingTelemetryEvent {
  eventType: LandingTelemetryEventType
  sessionId: string
  locale: string
  path: string
  sectionId: string | null
  dwellMs: number | null
  referrerHost: string | null
  utmSource: string | null
  utmCampaign: string | null
  deviceType: LandingDeviceType
  trackId: string | null
  chapterId: string | null
  audioLocale: string | null
  milestonePct: number | null
}

const VALID_EVENT_TYPES = new Set<LandingTelemetryEventType>([
  'page_view',
  'section_view',
  'section_dwell',
  'walkthrough_play',
])

const VALID_DEVICE_TYPES = new Set<LandingDeviceType>(['desktop', 'mobile', 'tablet'])

const BOT_UA_PATTERN =
  /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|bingpreview|linkedinbot|twitterbot|whatsapp|telegrambot|slackbot|discordbot|headlesschrome|puppeteer|playwright|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|statuscake|datadog|semrush|ahrefs|mj12bot|dotbot|yandex|baiduspider|duckduckbot|applebot|bytespider|petalbot|gptbot|claudebot|anthropic-ai|oai-searchbot|curl\/|wget\/|python-requests|go-http-client|axios\//i

export function isLikelyBotUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return true
  const trimmed = userAgent.trim()
  if (trimmed.length < 10) return true
  return BOT_UA_PATTERN.test(trimmed)
}

export function detectDeviceTypeFromUserAgent(userAgent: string | null | undefined): LandingDeviceType {
  const ua = (userAgent || '').toLowerCase()
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) return 'tablet'
  if (/mobi|iphone|ipod|android.*mobile|windows phone|blackberry/i.test(ua)) return 'mobile'
  return 'desktop'
}

export function sanitizeLandingLocale(raw: unknown): string {
  if (typeof raw !== 'string') return 'en'
  const cleaned = raw.trim()
  if (!cleaned) return 'en'
  const normalized = normalizeLocale(cleaned)
  if (normalized && LANDING_LOCALES.includes(normalized)) return normalized
  if (LANDING_LOCALES.includes(cleaned)) return cleaned
  return 'en'
}

export function sanitizeReferrerHost(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim().toLowerCase()
  if (!trimmed) return null
  try {
    const host = trimmed.includes('://') ? new URL(trimmed).hostname.toLowerCase() : trimmed
    const stripped = host.replace(/^www\./, '').replace(/[^a-z0-9.-]/g, '').slice(0, 120)
    if (!stripped || stripped === 'sceneflowai.studio' || stripped.endsWith('.sceneflowai.studio')) {
      return null
    }
    return stripped
  } catch {
    return null
  }
}

function sanitizeShortToken(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== 'string') return null
  const cleaned = raw
    .trim()
    .replace(/[^\w.:/@ -]/g, '')
    .slice(0, maxLen)
  return cleaned || null
}

export function sanitizeTelemetryEvent(
  raw: unknown,
  fallbackDeviceType: LandingDeviceType
): SanitizedLandingTelemetryEvent | null {
  if (!raw || typeof raw !== 'object') return null
  const input = raw as Record<string, unknown>

  const eventType = input.eventType as LandingTelemetryEventType
  if (!VALID_EVENT_TYPES.has(eventType)) return null

  const sessionId = sanitizeShortToken(input.sessionId, 64)
  if (!sessionId || sessionId.length < 8) return null

  const locale = sanitizeLandingLocale(input.locale)
  const rawPath = typeof input.path === 'string' ? input.path.trim() : '/'
  const path = (rawPath.startsWith('/') ? rawPath : '/').split('?')[0].slice(0, 120) || '/'

  let sectionId: string | null = null
  if (typeof input.sectionId === 'string' && LANDING_SECTION_ID_SET.has(input.sectionId)) {
    sectionId = input.sectionId
  }

  // `section_view` and `section_dwell` MUST specify a valid known landing section
  if ((eventType === 'section_view' || eventType === 'section_dwell') && !sectionId) {
    return null
  }

  let dwellMs: number | null = null
  if (typeof input.dwellMs === 'number' && Number.isFinite(input.dwellMs) && input.dwellMs >= 0) {
    dwellMs = Math.round(Math.min(input.dwellMs, 1_800_000)) // cap at 30 minutes per section
  }
  if (eventType === 'section_dwell' && (dwellMs === null || dwellMs < 500)) {
    return null
  }

  let trackId: string | null = null
  let chapterId: string | null = null
  let audioLocale: string | null = null
  let milestonePct: number | null = null

  if (eventType === 'walkthrough_play') {
    const candidateTrack = typeof input.trackId === 'string' ? input.trackId.trim() : ''
    if (!VALID_WALKTHROUGH_TRACK_IDS.has(candidateTrack)) return null
    trackId = candidateTrack
    chapterId = sanitizeShortToken(input.chapterId, 64)
    audioLocale = sanitizeShortToken(input.audioLocale, 16)
    const rawMilestone = Number(input.milestonePct ?? 0)
    if (rawMilestone === 0 || rawMilestone === 25 || rawMilestone === 50 || rawMilestone === 75 || rawMilestone === 100) {
      milestonePct = rawMilestone
    } else {
      milestonePct = 0
    }
    sectionId = candidateTrack.startsWith('avatar-podcast')
      ? 'host-avatar-continuity'
      : 'full-walkthrough-proof'
  }

  const deviceCandidate = input.deviceType as LandingDeviceType | undefined
  const deviceType = deviceCandidate && VALID_DEVICE_TYPES.has(deviceCandidate) ? deviceCandidate : fallbackDeviceType

  return {
    eventType,
    sessionId,
    locale,
    path,
    sectionId,
    dwellMs,
    referrerHost: sanitizeReferrerHost(input.referrerHost),
    utmSource: sanitizeShortToken(input.utmSource, 64),
    utmCampaign: sanitizeShortToken(input.utmCampaign, 64),
    deviceType,
    trackId,
    chapterId,
    audioLocale,
    milestonePct,
  }
}

export const MAX_TELEMETRY_BATCH_SIZE = 25

export function sanitizeTelemetryBatch(
  rawEvents: unknown,
  fallbackDeviceType: LandingDeviceType
): SanitizedLandingTelemetryEvent[] {
  const list = Array.isArray(rawEvents) ? rawEvents : [rawEvents]
  const out: SanitizedLandingTelemetryEvent[] = []
  for (const item of list.slice(0, MAX_TELEMETRY_BATCH_SIZE)) {
    const clean = sanitizeTelemetryEvent(item, fallbackDeviceType)
    if (clean) out.push(clean)
  }
  return out
}

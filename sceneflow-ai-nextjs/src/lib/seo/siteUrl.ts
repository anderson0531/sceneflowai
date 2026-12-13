import { LEGAL_WEBSITE } from '@/config/legal/legalCopy'

export const DEFAULT_OG_IMAGE_PATH = '/brand/linkedin-featured-card.png'
export const DEFAULT_OG_IMAGE_WIDTH = 1200
export const DEFAULT_OG_IMAGE_HEIGHT = 627
export const DEFAULT_OG_IMAGE_ALT =
  'SceneFlow Studio — Direct Long-Form 4K Cinema With Locked Continuity'

/**
 * Resolves the canonical public origin for metadata, canonical links,
 * OpenGraph URLs, robots.txt, and sitemap.xml.
 *
 * Always returns the production domain (`https://sceneflowai.studio`) when
 * running in Vercel Production so ephemeral `*.vercel.app` deployment URLs
 * never leak into canonical tags, hreflang alternates, or sitemaps.
 */
export function resolveCanonicalSiteUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (fromEnv && !fromEnv.includes('.vercel.app')) {
    return fromEnv.replace(/\/$/, '')
  }
  if (process.env.VERCEL_ENV === 'production') {
    return LEGAL_WEBSITE
  }
  if (fromEnv) {
    return fromEnv.replace(/\/$/, '')
  }
  const vercel = process.env.VERCEL_URL?.trim()
  if (vercel) {
    return `https://${vercel.replace(/^\/+/, '')}`
  }
  return LEGAL_WEBSITE
}

export function getDefaultOgImage(siteUrl: string = resolveCanonicalSiteUrl()) {
  return {
    url: `${siteUrl}${DEFAULT_OG_IMAGE_PATH}`,
    width: DEFAULT_OG_IMAGE_WIDTH,
    height: DEFAULT_OG_IMAGE_HEIGHT,
    alt: DEFAULT_OG_IMAGE_ALT,
  }
}

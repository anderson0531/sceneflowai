import type { MetadataRoute } from 'next'
import { LEGAL_SITEMAP_PATHS } from '@/config/legal/legalPages'
import { resolveCanonicalSiteUrl } from '@/lib/seo/siteUrl'

const MARKETING_SITEMAP_PATHS = [
  '/about',
  '/for/vsp',
  '/for/creators',
  '/for/filmmakers',
  '/for/real-estate',
  '/for/funeral-homes',
  '/for/indie-studios',
  '/property-tours',
  '/showcase',
  '/walkthrough',
  '/walkthrough/dashboard',
  '/walkthrough/projects',
  '/walkthrough/series-room',
  '/walkthrough/producer-team',
  '/walkthrough/blueprint-room',
  '/walkthrough/production-stage',
  '/walkthrough/screening-room',
] as const

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = resolveCanonicalSiteUrl()
  const lastModified = new Date()
  const allPaths = Array.from(new Set([...LEGAL_SITEMAP_PATHS, ...MARKETING_SITEMAP_PATHS]))

  return allPaths.map((path) => ({
    url: `${siteUrl}${path === '/' ? '' : path}`,
    lastModified,
    changeFrequency: path === '/' || path.startsWith('/for/') ? 'weekly' : 'monthly',
    priority: path === '/' ? 1 : path.startsWith('/for/') ? 0.9 : 0.7,
  }))
}

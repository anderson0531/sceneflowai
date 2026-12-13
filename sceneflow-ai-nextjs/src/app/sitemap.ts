import type { MetadataRoute } from 'next'
import { LEGAL_SITEMAP_PATHS } from '@/config/legal/legalPages'

function resolveSiteUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (fromEnv) return fromEnv.replace(/\/$/, '')
  const vercel = process.env.VERCEL_URL?.trim()
  if (vercel) return `https://${vercel.replace(/^\/+/, '')}`
  return 'https://sceneflowai.studio'
}

const SITE_URL = resolveSiteUrl()

const MARKETING_SITEMAP_PATHS = [
  '/about',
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
  const lastModified = new Date()
  const allPaths = Array.from(new Set([...LEGAL_SITEMAP_PATHS, ...MARKETING_SITEMAP_PATHS]))

  return allPaths.map((path) => ({
    url: `${SITE_URL}${path === '/' ? '' : path}`,
    lastModified,
    changeFrequency: path === '/' || path.startsWith('/for/') ? 'weekly' : 'monthly',
    priority: path === '/' ? 1 : path.startsWith('/for/') ? 0.9 : 0.7,
  }))
}

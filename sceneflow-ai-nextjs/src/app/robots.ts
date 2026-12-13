import type { MetadataRoute } from 'next'
import { resolveCanonicalSiteUrl } from '@/lib/seo/siteUrl'

export default function robots(): MetadataRoute.Robots {
  const siteUrl = resolveCanonicalSiteUrl()
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/api/', '/dashboard', '/setup-database', '/test-neon'],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  }
}

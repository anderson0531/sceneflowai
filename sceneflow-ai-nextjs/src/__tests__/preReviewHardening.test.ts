import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { resolveCanonicalSiteUrl } from '@/lib/seo/siteUrl'
import sitemap from '@/app/sitemap'
import robots from '@/app/robots'

const ROOT = process.cwd()

const LOCKED_ADMIN_API_ROUTES = [
  'src/app/api/admin/migrate-media/route.ts',
  'src/app/api/admin/run-migration/route.ts',
  'src/app/api/admin/test-imagen/route.ts',
  'src/app/api/setup/database/route.ts',
  'src/app/api/setup/db-status/route.ts',
  'src/app/api/setup/migrate-projects/route.ts',
  'src/app/api/setup/migrate-users-subscription/route.ts',
  'src/app/api/setup/migrate-whop-payment/route.ts',
  'src/app/api/setup-database/route.ts',
  'src/app/api/migrate-resonance-column/route.ts',
  'src/app/api/debug-db/route.ts',
  'src/app/api/diagnostic/verify-gcs-access/route.ts',
  'src/app/api/diagnostic/vertexai/route.ts',
  'src/app/api/translate/test/route.ts',
  'src/app/api/test-db/route.ts',
  'src/app/api/test/route.ts',
] as const

const NO_DUPLICATE_SUFFIX_PAGES = [
  'src/app/about/page.tsx',
  'src/app/for/creators/page.tsx',
  'src/app/for/filmmakers/page.tsx',
  'src/app/for/funeral-homes/page.tsx',
  'src/app/for/indie-studios/page.tsx',
  'src/app/for/vsp/page.tsx',
  'src/app/founding-operators/page.tsx',
  'src/app/property-tours/workflow/page.tsx',
  'src/app/showcase/page.tsx',
  'src/app/walkthrough/[[...slug]]/page.tsx',
] as const

const ORIGINAL_ENV = {
  VERCEL_ENV: process.env.VERCEL_ENV,
  VERCEL_URL: process.env.VERCEL_URL,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
}

afterEach(() => {
  for (const [k, v] of Object.entries(ORIGINAL_ENV)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
})

describe('Pre-Review Security & SEO Hardening', () => {
  it('gates all 16 sensitive admin, setup, migration, and diagnostic API routes behind requireAdminSession', () => {
    for (const relPath of LOCKED_ADMIN_API_ROUTES) {
      const src = readFileSync(join(ROOT, relPath), 'utf8')
      expect(src, `${relPath} must import requireAdminSession`).toContain('requireAdminSession')
      expect(src, `${relPath} must return 403 on unauthorized access`).toContain('status: 403')
    }
  })

  it('locks down /test-neon and /setup-database pages with requireAdminSession and notFound()', () => {
    for (const relPath of ['src/app/test-neon/page.tsx', 'src/app/setup-database/page.tsx']) {
      const src = readFileSync(join(ROOT, relPath), 'utf8')
      expect(src, `${relPath} must call requireAdminSession`).toContain('requireAdminSession')
      expect(src, `${relPath} must return notFound()`).toContain('notFound()')
    }
  })

  it('resolves canonical site URL to https://sceneflowai.studio in production even when VERCEL_URL is set', () => {
    process.env.VERCEL_ENV = 'production'
    process.env.VERCEL_URL = 'sceneflow-ai-nextjs-is4r738x4-anderson0531-3626s-projects.vercel.app'
    delete process.env.NEXT_PUBLIC_SITE_URL

    expect(resolveCanonicalSiteUrl()).toBe('https://sceneflowai.studio')

    const entries = sitemap()
    expect(entries.length).toBeGreaterThan(10)
    for (const entry of entries) {
      expect(entry.url.startsWith('https://sceneflowai.studio')).toBe(true)
      expect(entry.url).not.toContain('.vercel.app')
    }

    const robotsConfig = robots()
    expect(robotsConfig.sitemap).toBe('https://sceneflowai.studio/sitemap.xml')
    const rules = Array.isArray(robotsConfig.rules) ? robotsConfig.rules[0] : robotsConfig.rules
    expect(rules.disallow).toEqual(
      expect.arrayContaining(['/admin', '/api/', '/dashboard', '/setup-database', '/test-neon'])
    )
  })

  it('includes explicit OpenGraph and Twitter images in landingMetadata.ts', () => {
    const src = readFileSync(join(ROOT, 'src/i18n/landingMetadata.ts'), 'utf8')
    expect(src).toContain('getDefaultOgImage')
    expect(src).toContain('images: [ogImage]')
    expect(src).toContain("card: 'summary_large_image'")
    expect(src).toContain("'x-default': siteUrl")
    expect(src).not.toContain('sceneflowai.com')
  })

  it('prevents duplicate "| SceneFlow Studio" page titles on marketing routes', () => {
    for (const relPath of NO_DUPLICATE_SUFFIX_PAGES) {
      const src = readFileSync(join(ROOT, relPath), 'utf8')
      const titleLine = src.match(/^\s*title:\s*.*$/gm) ?? []
      // Only top-level metadata title (openGraph.title is intentionally full-qualified)
      const topTitle = titleLine[0] ?? ''
      expect(topTitle, `${relPath} top-level title should omit duplicate suffix`).not.toContain(
        '| SceneFlow Studio'
      )
    }
    const landingMetaSrc = readFileSync(join(ROOT, 'src/i18n/landingMetadata.ts'), 'utf8')
    expect(landingMetaSrc).toContain('title: { absolute: title }')
  })

  it('keeps /product-description aligned with current Google Vertex AI models and credit pricing', () => {
    const src = readFileSync(join(ROOT, 'src/app/product-description/page.tsx'), 'utf8')
    expect(src).not.toContain('Veo 2')
    expect(src).not.toContain('$4.99')
    expect(src).not.toContain('reference librarys')
    expect(src).toContain('Omni 1.2 Flash')
    expect(src).toContain('Gemini 3 Image')
    expect(src).toContain('Gemini 3.1 Pro')
    expect(src).toContain('$9')
    expect(src).toContain('$29')
  })
})

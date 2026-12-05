import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isPooledPostgresUrl } from '@/config/database'
import {
  clearSubscriptionStatusCache,
  fetchSubscriptionStatusCached,
  readVerifiedAccessCache,
  writeVerifiedAccessCache,
} from '@/lib/billing/subscriptionStatusCache'

const ROOT = path.resolve(__dirname, '..', '..')

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

describe('Dashboard performance & Neon connection pooling', () => {
  it('co-locates Vercel Functions in iad1 alongside Neon us-east-1', () => {
    const vercelConfig = JSON.parse(readRepoFile('vercel.json'))
    expect(vercelConfig.regions).toEqual(['iad1'])
  })

  it('detects Neon / PgBouncer pooled Postgres URLs accurately', () => {
    expect(
      isPooledPostgresUrl(
        'postgresql://user:pass@ep-patient-frost-apomdol4-pooler.c-7.us-east-1.aws.neon.tech/neondb?sslmode=require'
      )
    ).toBe(true)
    expect(
      isPooledPostgresUrl(
        'postgresql://user:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres'
      )
    ).toBe(true)
    expect(
      isPooledPostgresUrl(
        'postgresql://user:pass@db.example.com:5432/app?pgbouncer=true'
      )
    ).toBe(true)
    expect(
      isPooledPostgresUrl(
        'postgresql://user:pass@ep-patient-frost-apomdol4.c-7.us-east-1.aws.neon.tech/neondb?sslmode=require'
      )
    ).toBe(false)
    expect(isPooledPostgresUrl(undefined)).toBe(false)
  })

  it('avoids unconditional ALTER TABLE DDL on cold starts in migrateProducerPlatform', () => {
    const src = readRepoFile('src/lib/database/migrateProducerPlatform.ts')
    expect(src).toContain("import { hasColumns, hasTables } from '@/lib/database/schemaProbe'")
    expect(src).toContain("hasColumns('customer_consents'")
    expect(src).toContain("hasColumns('workspace_members'")
    expect(src).toContain("hasColumns('producer_profiles'")
    expect(src).toContain("hasColumns('client_asset_submissions'")
    expect(src).toContain('if (!consentsOk || !membersOk || !profilesOk || !assetsOk)')
  })
})

describe('subscriptionStatusCache deduplication and verified access state', () => {
  afterEach(() => {
    clearSubscriptionStatusCache()
    vi.restoreAllMocks()
  })

  it('deduplicates concurrent in-flight /api/subscription/status calls and caches responses', async () => {
    const payload = {
      success: true,
      subscription: {
        tier: { id: 'pro', name: 'pro', display_name: 'Pro', included_credits_monthly: 5000, max_projects: null },
        status: 'active',
        monthlyCredits: 5000,
      },
      credits: {
        subscription_credits: 5000,
        subscription_expires_at: null,
        addon_credits: 0,
        total_credits: 5000,
      },
      isAdmin: false,
    }

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => payload,
    })
    vi.stubGlobal('fetch', fetchMock)

    const [a, b] = await Promise.all([
      fetchSubscriptionStatusCached({ userKey: 'user-1' }),
      fetchSubscriptionStatusCached({ userKey: 'user-1' }),
    ])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(a?.credits?.total_credits).toBe(5000)
    expect(b?.credits?.total_credits).toBe(5000)

    // Subsequent call within TTL reuses cached payload without hitting fetch
    const c = await fetchSubscriptionStatusCached({ userKey: 'user-1' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(c?.subscription?.status).toBe('active')
  })

  it('only treats access as verified after writeVerifiedAccessCache is called', async () => {
    const unsubscribedPayload = {
      success: true,
      subscription: { tier: null, status: null, monthlyCredits: 0 },
      isAdmin: false,
    }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => unsubscribedPayload,
      })
    )

    await fetchSubscriptionStatusCached({ userKey: 'unsub-user' })
    // Fetching a successful response alone must NOT mark access verified
    expect(readVerifiedAccessCache('unsub-user')).toBe(false)

    writeVerifiedAccessCache('sub-user')
    expect(readVerifiedAccessCache('sub-user')).toBe(true)
    expect(readVerifiedAccessCache('other-user')).toBe(false)

    clearSubscriptionStatusCache()
    expect(readVerifiedAccessCache('sub-user')).toBe(false)
  })
})

describe('SubscriptionAccessGate & API query efficiency contracts', () => {
  it('does not re-block dashboard navigation on pathname changes', () => {
    const src = readRepoFile('src/components/auth/SubscriptionAccessGate.tsx')
    expect(src).toContain('fetchSubscriptionStatusCached')
    expect(src).toContain('readVerifiedAccessCache')
    expect(src).toContain('writeVerifiedAccessCache')
    expect(src).not.toContain('[pathname, router, isExempt')
    expect(src).toContain('[userKey, isExempt, isAdminSession, router]')
  })

  it('loads User + SubscriptionTier once in /api/subscription/status and skips prelaunch probe when active', () => {
    const src = readRepoFile('src/app/api/subscription/status/route.ts')
    expect(src).toContain('async function loadUserWithTier')
    expect(src).toContain('CreditService.getCreditBreakdownForUser(user)')
    expect(src).toContain('if (!alreadyHasAccess || shouldReconcile)')
    expect(src).toContain('max_projects: tier.max_projects')
  })

  it('supports slim SQL summary projection in /api/series?summary=1', () => {
    const src = readRepoFile('src/app/api/series/route.ts')
    expect(src).toContain("searchParams.get('summary') === '1'")
    expect(src).toContain('jsonb_array_length')
    expect(src).toContain("process.env.ALLOW_DEMO_FALLBACK === 'true' && process.env.NODE_ENV !== 'production'")
  })
})

describe('Project ownership & Dashboard/Projects consistency contracts', () => {
  it('prefers canonical session user in GET/POST /api/projects and never silently replaces real projects with demoFallback', () => {
    const src = readRepoFile('src/app/api/projects/route.ts')
    // GET prefers authenticated session over query param
    expect(src).toContain('const sessionUserId = await getAuthenticatedUserId(request)')
    expect(src).toContain('let resolvedUserId: string | null = sessionUserId')
    // No silent demoFallback in production
    expect(src).toContain("process.env.ALLOW_DEMO_FALLBACK === 'true' && process.env.NODE_ENV !== 'production'")
    expect(src).toContain('{ status: 503 }')
    // POST never orphans authenticated users under temp shadow accounts
    expect(src).toContain('let userId: string | null = sessionUserId || (session?.user ? null : bodyUserId || null)')
    expect(src).toContain('if (!session?.user)')
  })

  it('aligns useDashboardData and ProjectsPage on workspace scope, UUID identity, and error handling', () => {
    const hookSrc = readRepoFile('src/hooks/useDashboardData.ts')
    expect(hookSrc).toContain('fetchSubscriptionStatusCached')
    expect(hookSrc).toContain('getActiveWorkspaceOwnerId')
    expect(hookSrc).toContain('subscribeActiveWorkspace')
    expect(hookSrc).toContain("status: 'all'")
    expect(hookSrc).toContain("summary: '1'")

    const pageSrc = readRepoFile('src/app/dashboard/projects/page.tsx')
    expect(pageSrc).toMatch(/if \(session\?\.user\?\.id\)\s*\{\s*return session\.user\.id/)
    expect(pageSrc).toContain('selectedProjectIdRef')
    expect(pageSrc).toContain('ownershipSyncedRef')
    expect(pageSrc).toContain('loadError')
  })

  it('saves Blueprint projects under session.user.id, updates selectedProjectId, and alerts on auto-create failure', () => {
    const studioSrc = readRepoFile('src/app/dashboard/studio/[projectId]/StudioPageClient.tsx')
    expect(studioSrc).toContain('setSelectedProjectId')
    expect(studioSrc).toContain('session?.user?.id ||')
    expect(studioSrc).toContain('toast.error(')

    const treatmentSrc = readRepoFile('src/components/blueprint/TreatmentCard.tsx')
    expect(treatmentSrc).toContain('useGuideStore.getState().updateTitle(newVariant.title)')
  })
})

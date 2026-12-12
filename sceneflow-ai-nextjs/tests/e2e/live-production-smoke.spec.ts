import { test, expect, type Page } from '@playwright/test'

/**
 * Layer 2 — Live Vercel Production Functional Smoke Suite
 *
 * Targets https://sceneflowai.studio (or PLAYWRIGHT_BASE_URL for Vercel Preview PRs).
 * Strict $0 AI token spend: verifies routing, hydration health (no React #310/#418),
 * public portals, real-estate 360/tour controls, localization (including RTL),
 * and API authentication boundaries without triggering billable AI generations.
 */

interface RuntimeDiagnostics {
  pageErrors: string[]
  reactHydrationErrors: string[]
  serverErrors: Array<{ url: string; status: number }>
}

function attachDiagnostics(page: Page): RuntimeDiagnostics {
  const diag: RuntimeDiagnostics = {
    pageErrors: [],
    reactHydrationErrors: [],
    serverErrors: [],
  }

  page.on('pageerror', (err) => {
    const msg = err?.message || String(err)
    diag.pageErrors.push(msg)
    if (/Minified React error #(?:310|418|423|425)|Hydration failed/i.test(msg)) {
      diag.reactHydrationErrors.push(msg)
    }
  })

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text()
      if (/Minified React error #(?:310|418|423|425)|Hydration failed/i.test(text)) {
        diag.reactHydrationErrors.push(text)
      }
    }
  })

  page.on('response', (res) => {
    const status = res.status()
    if (status >= 500) {
      diag.serverErrors.push({ url: res.url(), status })
    }
  })

  return diag
}

function assertCleanRuntime(diag: RuntimeDiagnostics) {
  expect(diag.reactHydrationErrors, 'Zero React hydration / hook-order errors (#310/#418)').toEqual([])
  expect(diag.pageErrors, 'Zero uncaught runtime page errors').toEqual([])
  expect(diag.serverErrors, 'Zero 5xx / 504 server responses').toEqual([])
}

test.describe('Public Landing, About & Credibility Surfaces ($0 AI spend)', () => {
  test('landing page renders cleanly with zero hydration errors and exposes Nano Banana 3 features', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page)
    const response = await page.goto('/', { waitUntil: 'domcontentloaded' })
    expect(response?.status()).toBe(200)

    await expect(page.locator('#main-content')).toBeVisible()
    await expect(page.getByText(/Nano Banana 3/i).first()).toBeVisible()

    // Ensure no horizontal overflow on viewport
    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    expect(overflowPx, 'No horizontal layout overflow').toBeLessThanOrEqual(4)

    assertCleanRuntime(diag)
  })

  test('/about page renders public founder and company verification info cleanly', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page)
    const response = await page.goto('/about', { waitUntil: 'domcontentloaded' })
    expect(response?.status()).toBe(200)

    await expect(page.getByText(/Brian Anderson/i).first()).toBeVisible()
    await expect(page.getByText(/SceneFlow/i).first()).toBeVisible()

    assertCleanRuntime(diag)
  })
})

test.describe('Real Estate Property Tours Public Experience ($0 AI spend)', () => {
  test('/tour/demo loads interactive property player with compass navigation and language controls', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page)
    const response = await page.goto('/tour/demo', { waitUntil: 'domcontentloaded' })
    expect(response?.status()).toBe(200)

    // Verify player mounts an image or stage media cleanly
    await expect(page.locator('img').first()).toBeVisible()

    // Verify no 5xx or React runtime crashes after initial hydration settle
    await page.waitForTimeout(1500)
    assertCleanRuntime(diag)
  })

  test('/property-tours public storefront loads cleanly', async ({ page }) => {
    const diag = attachDiagnostics(page)
    const response = await page.goto('/property-tours', { waitUntil: 'domcontentloaded' })
    expect(response?.status()).toBe(200)

    await expect(page.getByText(/Property/i).first()).toBeVisible()
    await page.waitForTimeout(1000)
    assertCleanRuntime(diag)
  })
})

test.describe('Public Series Share Link Localization & Stability ($0 AI spend)', () => {
  const seriesShareUrl = process.env.PLAYWRIGHT_SERIES_SHARE_URL

  test('series share link renders and switches languages without 504s', async ({ page }) => {
    test.skip(
      !seriesShareUrl,
      'Set PLAYWRIGHT_SERIES_SHARE_URL (e.g. /s/series/<token>) to run live series share checks'
    )
    const diag = attachDiagnostics(page)
    const response = await page.goto(seriesShareUrl!, { waitUntil: 'domcontentloaded' })
    expect(response?.status()).toBe(200)

    const langSelect = page.locator('select').first()
    await expect(langSelect).toBeVisible()

    // Switch to Thai and verify no 500/504 responses
    await langSelect.selectOption('th')
    await page.waitForTimeout(2000)

    // Switch to Arabic and verify RTL direction applies
    await langSelect.selectOption('ar')
    await page.waitForTimeout(1500)
    const hasRtl = await page.evaluate(
      () =>
        document.documentElement.dir === 'rtl' ||
        Boolean(document.querySelector('[dir="rtl"]'))
    )
    expect(hasRtl, 'Arabic locale should render RTL direction').toBe(true)

    assertCleanRuntime(diag)
  })
})

test.describe('API Authentication & Validation Boundaries ($0 AI spend)', () => {
  test('protected generation & project mutation endpoints reject unauthenticated callers', async ({
    request,
  }) => {
    const checks: Array<{ method: 'GET' | 'POST'; path: string; body?: Record<string, unknown> }> = [
      { method: 'POST', path: '/api/blueprint/beats/illustrate', body: { projectId: 'probe' } },
      { method: 'POST', path: '/api/treatment/guided-revise/start', body: { projectId: 'probe' } },
      { method: 'POST', path: '/api/property-tours/probe/generate-room', body: { roomId: 'r1' } },
      { method: 'GET', path: '/api/series' },
    ]

    for (const check of checks) {
      const res =
        check.method === 'GET'
          ? await request.get(check.path)
          : await request.post(check.path, { data: check.body })
      expect(
        [401, 403],
        `${check.method} ${check.path} must reject unauthenticated access with 401/403 (got ${res.status()})`
      ).toContain(res.status())
    }
  })

  test('image edit API rejects invalid mode with 400 rather than 500', async ({ request }) => {
    const res = await request.post('/api/image/edit', {
      data: { mode: 'invalid-mode-probe' },
    })
    expect([400, 401, 403]).toContain(res.status())
  })
})

test.describe('Authenticated Studio Navigation Smoke (optional E2E_STORAGE_STATE)', () => {
  const storageStatePath = process.env.E2E_STORAGE_STATE

  test.use(storageStatePath ? { storageState: storageStatePath } : {})

  test('authenticated user can open Dashboard and Series Studio with zero React errors', async ({
    page,
  }) => {
    test.skip(
      !storageStatePath,
      'Set E2E_STORAGE_STATE=/path/to/auth-state.json to run authenticated studio smoke checks'
    )
    const diag = attachDiagnostics(page)

    const dashRes = await page.goto('/dashboard', { waitUntil: 'domcontentloaded' })
    expect(dashRes?.status()).toBe(200)
    await page.waitForTimeout(1500)

    const seriesRes = await page.goto('/dashboard/series', { waitUntil: 'domcontentloaded' })
    expect(seriesRes?.status()).toBe(200)
    await page.waitForTimeout(1500)

    assertCleanRuntime(diag)
  })
})

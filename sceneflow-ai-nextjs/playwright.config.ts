import { defineConfig, devices } from '@playwright/test'

/**
 * SceneFlow Live Vercel Functional Smoke Configuration
 *
 * Per AGENTS.md, SceneFlow NEVER boots Next.js locally (`localhost` / `127.0.0.1`).
 * All Playwright E2E checks run strictly against live Vercel Production
 * (`https://sceneflowai.studio`) or a Vercel Preview deployment URL via `PLAYWRIGHT_BASE_URL`.
 */
const baseURL = (process.env.PLAYWRIGHT_BASE_URL || 'https://sceneflowai.studio').replace(/\/$/, '')

if (/^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?/i.test(baseURL)) {
  throw new Error(
    `Refusing to run Playwright against local server (${baseURL}). Target https://sceneflowai.studio or a Vercel Preview URL.`
  )
}

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : 3,
  timeout: 45_000,
  expect: {
    timeout: 12_000,
  },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    extraHTTPHeaders: process.env.VERCEL_AUTOMATION_BYPASS_SECRET
      ? {
          'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
        }
      : undefined,
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile-chromium',
      use: { ...devices['Pixel 7'] },
    },
  ],
})

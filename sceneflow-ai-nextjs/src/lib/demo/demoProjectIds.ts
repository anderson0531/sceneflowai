/**
 * Lightweight Sandbox/Demo Project ID Registry & Predicates.
 *
 * Kept separate from the 140KB+ `uiSandboxProject.ts` fixture payload so client
 * components (`ProjectsPage`, `ProjectCard`, `useDashboardData`, etc.) and hot
 * API routes can check or exclude sandbox UUIDs without bundling fixture data.
 */

export const DEMO_PROJECT_ID = '00000000-0000-4000-8000-000000000001'
export const DEMO_MEMOIR_PROJECT_ID = '00000000-0000-4000-8000-000000000002'
export const DEMO_WHITE_CITY_PROJECT_ID = '00000000-0000-4000-8000-000000000003'
export const DEMO_SILT_LINE_PROJECT_ID = '00000000-0000-4000-8000-000000000004'

export const DEMO_SCREENING_SHARE_TOKEN = 'glass-ledger-screening'
export const SANDBOX_CREDITS = 1_000_000

export const ALL_DEMO_PROJECT_IDS = [
  DEMO_PROJECT_ID,
  DEMO_MEMOIR_PROJECT_ID,
  DEMO_WHITE_CITY_PROJECT_ID,
  DEMO_SILT_LINE_PROJECT_ID,
] as const

export function isDemoProjectId(id?: string | null): boolean {
  if (!id) return false
  const normalized = id.trim().toLowerCase()
  return (
    normalized === DEMO_PROJECT_ID ||
    normalized === DEMO_MEMOIR_PROJECT_ID ||
    normalized === DEMO_WHITE_CITY_PROJECT_ID ||
    normalized === DEMO_SILT_LINE_PROJECT_ID ||
    normalized === 'demo' ||
    normalized === 'demo-project' ||
    normalized === 'demo-production-sandbox' ||
    normalized === 'demo-ui-sandbox' ||
    normalized === 'ui-sandbox' ||
    normalized === 'sandbox'
  )
}

export function isDemoShareToken(token?: string | null): boolean {
  if (!token) return false
  const normalized = token.trim().toLowerCase()
  return (
    normalized === DEMO_SCREENING_SHARE_TOKEN ||
    normalized === 'the-glass-ledger-ep1' ||
    normalized === 'demo-screening' ||
    normalized === 'demo'
  )
}

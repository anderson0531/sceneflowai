import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { resolveInternalStepOrigins } from '@/lib/jobs/resolveInternalStepOrigins'
import { postBlueprintGuidedReviseStep } from '@/lib/jobs/dispatchBlueprintGuidedReviseStep'

describe('resolveInternalStepOrigins', () => {
  it('prefers VERCEL_URL over NEXT_PUBLIC_APP_URL to avoid custom-domain ENOTFOUND failures', () => {
    const origins = resolveInternalStepOrigins({
      VERCEL_URL: 'sceneflow-ai-nextjs-abc123.vercel.app',
      VERCEL_PROJECT_PRODUCTION_URL: 'sceneflow-ai-nextjs.vercel.app',
      NEXT_PUBLIC_APP_URL: 'https://sceneflowai.studio/',
    })
    expect(origins).toEqual([
      'https://sceneflow-ai-nextjs-abc123.vercel.app',
      'https://sceneflow-ai-nextjs.vercel.app',
      'https://sceneflowai.studio',
    ])
  })

  it('deduplicates identical origins and defaults to localhost when env is empty', () => {
    expect(
      resolveInternalStepOrigins({
        VERCEL_URL: 'https://sceneflow-ai-nextjs.vercel.app/',
        VERCEL_PROJECT_PRODUCTION_URL: 'sceneflow-ai-nextjs.vercel.app',
        NEXT_PUBLIC_APP_URL: 'https://sceneflow-ai-nextjs.vercel.app',
      })
    ).toEqual(['https://sceneflow-ai-nextjs.vercel.app'])

    expect(resolveInternalStepOrigins({})).toEqual(['http://localhost:3000'])
  })
})

describe('postBlueprintGuidedReviseStep fallback on DNS/network failure', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    process.env.VERCEL_URL = 'deploy-123.vercel.app'
    process.env.NEXT_PUBLIC_APP_URL = 'https://sceneflowai.studio'
    process.env.INTERNAL_JOB_SECRET = 'test-secret'
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    vi.restoreAllMocks()
  })

  it('falls back to the next candidate origin when the first origin fails with ENOTFOUND', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce({
        ok: true,
        status: 202,
        text: async () => '{"accepted":true}',
      })
    vi.stubGlobal('fetch', fetchMock)

    await postBlueprintGuidedReviseStep('job_test_1')

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://deploy-123.vercel.app/api/internal/jobs/blueprint-guided-revise/step'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'https://sceneflowai.studio/api/internal/jobs/blueprint-guided-revise/step'
    )
  })
})

describe('Materialized showcase/demo projects persist to Postgres instead of resetting to 10 min', () => {
  it('checks Postgres first in GET /api/projects/[id] and persists authenticated PUTs', () => {
    const root = process.cwd()
    const idRoute = fs.readFileSync(
      path.join(root, 'src/app/api/projects/[id]/route.ts'),
      'utf8'
    )
    const rootRoute = fs.readFileSync(
      path.join(root, 'src/app/api/projects/route.ts'),
      'utf8'
    )

    // GET checks loadProjectForRead before falling back to getUiSandboxProject
    const getStart = idRoute.indexOf('export async function GET(')
    const putStart = idRoute.indexOf('export async function PUT(')
    const getBody = idRoute.slice(getStart, putStart)
    expect(getBody.indexOf('loadProjectForRead')).toBeLessThan(
      getBody.indexOf('getUiSandboxProject(id)')
    )

    // PUT checks authenticated user and materializes via assertProjectAccess
    const patchStart = idRoute.indexOf('export async function PATCH(')
    const putBody = idRoute.slice(putStart, patchStart)
    expect(putBody).toContain('getAuthenticatedUserId(request)')
    expect(putBody).toContain('assertProjectAccess(id, sessionUserId)')

    // Root route also checks DB for demo GET and authenticates/materializes on PUT
    expect(rootRoute).toContain('Project.findByPk(id)')
    expect(rootRoute).toContain('assertProjectAccess(id, sessionUserId)')
  })
})

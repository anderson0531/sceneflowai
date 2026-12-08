import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ALL_DEMO_PROJECT_IDS,
  DEMO_MEMOIR_PROJECT_ID,
  DEMO_PROJECT_ID,
  DEMO_SILT_LINE_PROJECT_ID,
  DEMO_WHITE_CITY_PROJECT_ID,
  isDemoProjectId,
} from '@/lib/demo/demoProjectIds'
import {
  fitProjectResponseMetadata,
  slimProjectResponseMetadata,
} from '@/lib/projects/slimProjectPutPayload'

const ROOT = path.resolve(__dirname, '..', '..')

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

describe('Phase 1: Sandbox Isolation & Normal Project Panel Controls', () => {
  it('exports lightweight sandbox project ID registry and accurate predicates', () => {
    expect(ALL_DEMO_PROJECT_IDS).toEqual([
      DEMO_PROJECT_ID,
      DEMO_MEMOIR_PROJECT_ID,
      DEMO_WHITE_CITY_PROJECT_ID,
      DEMO_SILT_LINE_PROJECT_ID,
    ])
    for (const id of ALL_DEMO_PROJECT_IDS) {
      expect(isDemoProjectId(id)).toBe(true)
    }
    expect(isDemoProjectId('f47ac10b-58cc-4372-a567-0e02b2c3d479')).toBe(false)
    expect(isDemoProjectId(null)).toBe(false)
  })

  it('imports isDemoProjectId from lightweight demoProjectIds in client UI instead of 143KB uiSandboxProject', () => {
    const clientFiles = [
      'src/app/dashboard/projects/page.tsx',
      'src/app/dashboard/components/ProjectCard.tsx',
      'src/hooks/useDashboardData.ts',
      'src/app/dashboard/ClientDashboard.tsx',
      'src/app/dashboard/studio/[projectId]/StudioPageClient.tsx',
    ]
    for (const rel of clientFiles) {
      const src = readRepoFile(rel)
      expect(src).toContain('@/lib/demo/demoProjectIds')
      expect(src).not.toContain("from '@/lib/demo/uiSandboxProject'")
    }
  })

  it('excludes ALL_DEMO_PROJECT_IDS by default in GET /api/projects and supports sandbox=only tab', () => {
    const routeSrc = readRepoFile('src/app/api/projects/route.ts')
    expect(routeSrc).toContain("const sandboxOnly = sandboxParam === 'only'")
    expect(routeSrc).toContain('Op.notIn]: [...ALL_DEMO_PROJECT_IDS]')
    expect(routeSrc).toContain('sandboxOnly: true')
    // Enriched summary SQL includes card & calculator scalar fields
    expect(routeSrc).toContain("'directorScore'")
    expect(routeSrc).toContain("'sceneCount'")
    expect(routeSrc).toContain("'thumbnailGeneratedAt'")
    expect(routeSrc).toContain("'concept'")
  })

  it('wires dedicated My Projects | Sandbox toggle and server-side duplicate/clone in ProjectsPage & ProjectCard', () => {
    const pageSrc = readRepoFile('src/app/dashboard/projects/page.tsx')
    expect(pageSrc).toContain("useState<'projects' | 'sandbox'>('projects')")
    expect(pageSrc).toContain("sandbox: 'only'")
    expect(pageSrc).toContain("sandbox: 'exclude'")
    expect(pageSrc).toContain('/duplicate')
    expect(pageSrc).toContain('handleCloneSandbox')
    expect(pageSrc).toContain('onCloneSandbox={handleCloneSandbox}')

    const cardSrc = readRepoFile('src/app/dashboard/components/ProjectCard.tsx')
    expect(cardSrc).toContain('onCloneSandbox')
    expect(cardSrc).toContain('Clone to My Projects')
    expect(cardSrc).toContain('Explore Sandbox')
  })

  it('provides full server-side POST /api/projects/[id]/duplicate that strips share links and clientOrder', () => {
    const dupSrc = readRepoFile('src/app/api/projects/[id]/duplicate/route.ts')
    expect(dupSrc).toContain('getAuthenticatedUserId(request)')
    expect(dupSrc).toContain('assertProjectAccess(id, actorUserId)')
    expect(dupSrc).toContain('delete cloned.clientOrder')
    expect(dupSrc).toContain('delete cloned.storyboardShareLink')
    expect(dupSrc).toContain('delete cloned.screeningRoomShareLink')
    expect(dupSrc).toContain('clonedFromSandbox: isDemo')

    const subSvcSrc = readRepoFile('src/services/SubscriptionService.ts')
    expect(subSvcSrc).toContain('isAdminEmail(resolvedUser.email)')
  })

  it('preserves pinned normal projects across Blueprint views and outside top 24 on Dashboard', () => {
    const hookSrc = readRepoFile('src/hooks/useDashboardData.ts')
    expect(hookSrc).toContain('pinnedProjectId?: string | null')
    expect(hookSrc).toContain('pinnedProject')
    expect(hookSrc).toContain('!isDemoProjectId(p.id)')

    const dashSrc = readRepoFile('src/app/dashboard/ClientDashboard.tsx')
    expect(dashSrc).toContain('useDashboardData({ pinnedProjectId: effectiveSelectedId })')
    expect(dashSrc).toContain('pinnedProject ??')

    const studioSrc = readRepoFile('src/app/dashboard/studio/[projectId]/StudioPageClient.tsx')
    expect(studioSrc).toContain(
      'if (!isDemoProjectId(projectId) && (!currentPinned || isDemoProjectId(currentPinned)))'
    )
  })
})

describe('Phase 2: Project Load Performance Optimizations', () => {
  it('supports inPlace & skipBase64Strip fast path in slimProjectResponseMetadata / fitProjectResponseMetadata', () => {
    const meta = {
      genre: 'Sci-Fi',
      visionPhase: {
        production: { scenes: { s1: { takes: [1, 2, 3] } } },
        scenes: [{ id: 's1' }],
        script: {
          script: {
            scenes: [
              {
                id: 's1',
                imageUrl: 'https://blob.example/s1.png',
                imageVersions: [{ id: 'v1', url: 'https://blob.example/s1.png', prompt: 'long prompt' }],
              },
            ],
          },
        },
      },
    }

    const slimmed = slimProjectResponseMetadata(meta, {
      includeProduction: false,
      skipBase64Strip: true,
      inPlace: true,
    })
    expect(slimmed).toBe(meta)
    expect(slimmed.visionPhase.production).toBeUndefined()
    expect(slimmed.visionPhase.scenes).toBeUndefined()
    expect(slimmed.visionPhase.script.script.scenes[0].imageVersions[0].prompt).toBeUndefined()

    const fitted = fitProjectResponseMetadata(slimmed, { inPlace: true })
    expect(fitted.metadata).toBe(slimmed)
    expect(fitted.bytes).toBeGreaterThan(0)
  })

  it('uses inPlace + skipBase64Strip in GET /api/projects/[id] and skips redundant authenticate() in GET /production', () => {
    const idRoute = readRepoFile('src/app/api/projects/[id]/route.ts')
    expect(idRoute).toContain('skipBase64Strip: base64Size === 0')
    expect(idRoute).toContain('inPlace: true')

    const prodRoute = readRepoFile('src/app/api/projects/[id]/production/route.ts')
    const getStart = prodRoute.indexOf('export async function GET(')
    const patchStart = prodRoute.indexOf('export async function PATCH(')
    const getBody = prodRoute.slice(getStart, patchStart)
    expect(getBody).not.toContain('sequelize.authenticate()')
    expect(getBody).toContain('loadProjectProduction(id)')
  })

  it('fetches project lite metadata and production data in parallel in Production Stage', () => {
    const visionSrc = readRepoFile('src/app/dashboard/workflow/vision/[projectId]/page.tsx')
    expect(visionSrc).toContain('const [res, productionRes] = await Promise.all([')
  })

  it('splits scalar and partial-indexed clientOrder facets and ensures projects performance indexes', () => {
    const routeSrc = readRepoFile('src/app/api/projects/route.ts')
    expect(routeSrc).toContain('ensureProjectsPerformanceIndexes')
    expect(routeSrc).toContain('coreFacetRow')
    expect(routeSrc).toContain('clientFacetRow')

    const idxSrc = readRepoFile('src/lib/database/migrateProjectsIndexes.ts')
    expect(idxSrc).toContain('idx_projects_user_updated_at')
    expect(idxSrc).toContain('idx_projects_client_orders_active')
  })
})

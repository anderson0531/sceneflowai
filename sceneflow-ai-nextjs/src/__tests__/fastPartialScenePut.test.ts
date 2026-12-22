import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildFastPartialSceneUpdateSql,
  evaluateFastPartialScenePut,
  SELECT_PARTIAL_SCENES_FOR_UPDATE_SQL,
} from '@/lib/projects/fastPartialScenePut'
import { scopeScriptPutToSceneIds } from '@/lib/projects/refreshQueuedScriptPut'

function readRepoFile(relativePath: string): string {
  return readFileSync(path.join(process.cwd(), relativePath), 'utf8')
}

describe('fastPartialScenePut — targeted jsonb_set save path', () => {
  it('accepts single-scene partialSceneBatch PUTs (with optional scriptUpdatedAt and reviews)', () => {
    const check = evaluateFastPartialScenePut({
      partialSceneBatch: true,
      metadata: {
        visionPhase: {
          script: {
            script: {
              scenes: [{ id: 'scene-3', sceneNumber: 3, heading: 'INT. SUBSTATION - NIGHT' }],
            },
          },
          scriptUpdatedAt: '2026-12-22T09:00:00.000Z',
          reviews: { audience: { overallScore: 88 } },
        },
      },
    })
    expect(check.eligible).toBe(true)
    expect(check.targetIds).toEqual(['scene-3'])
    expect(check.incomingScriptUpdatedAt).toBe('2026-12-22T09:00:00.000Z')
    expect(check.incomingReviews).toEqual({ audience: { overallScore: 88 } })
  })

  it('falls back to full merge when partialSceneBatch is false or non-script fields are present', () => {
    expect(
      evaluateFastPartialScenePut({
        metadata: {
          visionPhase: {
            script: { script: { scenes: [{ id: 'scene-1' }] } },
          },
        },
      }).eligible
    ).toBe(false)

    expect(
      evaluateFastPartialScenePut({
        partialSceneBatch: true,
        deletedSceneIds: ['scene-2'],
        metadata: {
          visionPhase: {
            script: { script: { scenes: [{ id: 'scene-1' }] } },
          },
        },
      }).eligible
    ).toBe(false)

    expect(
      evaluateFastPartialScenePut({
        partialSceneBatch: true,
        metadata: {
          visionPhase: {
            script: { script: { scenes: [{ id: 'scene-1' }] } },
            characters: [{ name: 'Nadia' }],
          },
        },
      }).eligible
    ).toBe(false)

    expect(
      evaluateFastPartialScenePut({
        partialSceneBatch: true,
        title: 'Renamed Film',
        metadata: {
          visionPhase: {
            script: { script: { scenes: [{ id: 'scene-1' }] } },
          },
        },
      }).eligible
    ).toBe(false)
  })

  it('formats SELECT and chained jsonb_set UPDATE SQL cleanly through Sequelize named parameter parser', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { formatNamedParameters } = require('sequelize/lib/sql-string')

    const selectSql = formatNamedParameters(
      SELECT_PARTIAL_SCENES_FOR_UPDATE_SQL,
      {
        projectId: 'dc7893ef-e280-40ea-9655-0ebbedb22489',
        targetIds: ['scene-3', 'scene-4'],
      },
      undefined,
      'postgres'
    )
    expect(selectSql).toContain("IN ('scene-3', 'scene-4')")
    expect(selectSql).toContain('FOR UPDATE')

    const built = buildFastPartialSceneUpdateSql({
      projectId: 'dc7893ef-e280-40ea-9655-0ebbedb22489',
      patches: [
        {
          nestedIdx: 2,
          legacyIdx: 2,
          mergedSceneJson: JSON.stringify({ id: 'scene-3', heading: 'INT. SUBSTATION - NIGHT' }),
        },
      ],
      scriptUpdatedAt: '2026-12-22T09:00:00.000Z',
      reviewsJson: JSON.stringify({ audience: { overallScore: 90 } }),
    })
    const formattedUpdate = formatNamedParameters(built.sql, built.replacements, undefined, 'postgres')
    expect(formattedUpdate).toContain("ARRAY['visionPhase','script','script','scenes','2']")
    expect(formattedUpdate).toContain("ARRAY['visionPhase','scenes','2']")
    expect(formattedUpdate).toContain("'{visionPhase,scriptUpdatedAt}'")
    expect(formattedUpdate).toContain("'{visionPhase,reviews}'")
    expect(formattedUpdate).toContain('AS jsonb)')
  })

  it('scopes fallback scene-N ids when a legacy scene has no explicit id property', () => {
    const body = {
      metadata: {
        visionPhase: {
          scriptUpdatedAt: '2026-12-22T09:00:00.000Z',
          script: {
            script: {
              scenes: [
                { sceneNumber: 1, heading: 'INT. A' },
                { sceneNumber: 2, heading: 'INT. B' },
                { sceneNumber: 3, heading: 'INT. C' },
              ],
            },
          },
        },
      },
    }
    const scoped = scopeScriptPutToSceneIds(body, ['scene-2'])
    expect((scoped as any).partialSceneBatch).toBe(true)
    const scenes = (scoped.metadata.visionPhase.script as any).script.scenes
    expect(scenes).toHaveLength(1)
    expect(scenes[0]).toMatchObject({ id: 'scene-2', sceneId: 'scene-2', sceneNumber: 2 })
  })

  it('wires targeted fast paths, lock timeouts, and non-DDL summary sync into PUT, derive-segments, and Vision page', () => {
    const projectPutRoute = readRepoFile('src/app/api/projects/[id]/route.ts')
    expect(projectPutRoute).toContain('tryFastPartialScenePut')
    expect(projectPutRoute).toContain('export const maxDuration = 120')
    expect(projectPutRoute).toContain("SET LOCAL lock_timeout = '20000ms'")
    expect(projectPutRoute).toContain("pgCode === '55P03'")
    expect(projectPutRoute).toContain('if (body.partialSceneBatch !== true)')

    const summarySrc = readRepoFile('src/lib/projects/projectSummaryMetadata.ts')
    const syncFnStart = summarySrc.indexOf('export async function syncProjectSummaryMetadata')
    const syncFnEnd = summarySrc.indexOf('const MAX_BACKFILL_ROWS_PER_CALL', syncFnStart)
    const syncFnBody = summarySrc.slice(syncFnStart, syncFnEnd)
    expect(syncFnBody).toContain("hasColumns('projects', ['summary_metadata'])")
    expect(syncFnBody).not.toContain('ensureProjectSummaryColumn')

    const deriveRoute = readRepoFile('src/app/api/scenes/[sceneId]/derive-segments/route.ts')
    expect(deriveRoute).toContain('tryTargetedDerive')
    expect(deriveRoute).toContain('jsonb_set(')
    expect(deriveRoute).toContain("SET LOCAL lock_timeout = '15000ms'")

    const visionPage = readRepoFile('src/app/dashboard/workflow/vision/[projectId]/page.tsx')
    expect(visionPage).toContain('targetSceneIds: [singleEditedSceneId]')
    expect(visionPage).toContain('useTargetedSingleSceneSave')
    expect(visionPage).toContain('if (response.status === 503)')
  })
})

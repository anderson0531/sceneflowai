import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildFastPartialSceneUpdateSql,
  evaluateFastPartialScenePut,
  SELECT_PARTIAL_SCENES_FOR_UPDATE_SQL,
} from '@/lib/projects/fastPartialScenePut'
import {
  SELECT_PRODUCTION_SCENE_FOR_UPDATE_SQL,
  UPDATE_PRODUCTION_SCENE_SQL,
} from '@/lib/projects/fastProductionScenePatch'
import { autoSyncCharactersFromScriptScenes } from '@/lib/character/detection'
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

    // Multi-scene bulk batches (3+ scenes, e.g. loadProject-migration or AR batches)
    // must fall back to the full path so Postgres never chains deep nested jsonb_set copies.
    expect(
      evaluateFastPartialScenePut({
        partialSceneBatch: true,
        metadata: {
          visionPhase: {
            script: {
              script: {
                scenes: [{ id: 'scene-1' }, { id: 'scene-2' }, { id: 'scene-3' }],
              },
            },
          },
        },
      }).eligible
    ).toBe(false)

    // 2 scenes remains eligible (e.g. adjacent pair edit)
    expect(
      evaluateFastPartialScenePut({
        partialSceneBatch: true,
        metadata: {
          visionPhase: {
            script: {
              script: {
                scenes: [{ id: 'scene-1' }, { id: 'scene-2' }],
              },
            },
          },
        },
      }).eligible
    ).toBe(true)
  })

  it('formats SELECT and single-outer-jsonb_set UPDATE SQL cleanly through Sequelize named parameter parser', () => {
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
    expect(formattedUpdate).toContain("ARRAY['script','scenes','2']")
    expect(formattedUpdate).toContain("ARRAY['2']")
    expect(formattedUpdate).toContain('jsonb_build_object(')
    expect(formattedUpdate).toContain("'scriptUpdatedAt'")
    expect(formattedUpdate).toContain("'reviews'")
    expect(formattedUpdate).toContain("'{visionPhase}'")
    expect(formattedUpdate).toContain('AS jsonb)')
    // Never nest multiple outer jsonb_set(metadata, ...) copies
    expect(formattedUpdate.match(/jsonb_set\(COALESCE\(metadata/g)).toHaveLength(1)
  })

  it('scopes autoSyncCharactersFromScriptScenes to onlySceneIndices so untouched scenes do not dirty characters', () => {
    const scenes = [
      {
        sceneNumber: 1,
        heading: 'INT. VAULT - NIGHT',
        action: 'Untouched scene introducing NEW PERSON in a torn red cloak.',
        dialogue: [{ character: 'BRAND NEW UNTOUCHED CHARACTER', line: 'Hello.' }],
      },
      {
        sceneNumber: 2,
        heading: 'INT. SUBSTATION - NIGHT',
        action: 'Nadia checks the frequency indicator.',
        dialogue: [{ character: 'Nadia Koury', line: 'Holding steady.' }],
      },
    ]
    const existingCharacters = [
      {
        id: 'char-nadia',
        name: 'Nadia Koury',
        role: 'protagonist',
        wardrobes: [
          {
            id: 'wd-nadia-1',
            name: 'Default Outfit',
            description: 'Navy utility jacket and work trousers',
            sceneNumbers: [2],
          },
        ],
      },
    ]

    const scoped = autoSyncCharactersFromScriptScenes(scenes, existingCharacters, {
      onlySceneIndices: new Set([1]),
    })
    expect(scoped.changed).toBe(false)
    expect(scoped.addedNames).toEqual([])

    const unscoped = autoSyncCharactersFromScriptScenes(scenes, existingCharacters)
    expect(unscoped.changed).toBe(true)
    expect(unscoped.addedNames).toContain('BRAND NEW UNTOUCHED CHARACTER')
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
    expect(visionPage).toContain('const beatMigrationNeedsPersist = beatMigration.migratedSceneCount > 0')
    expect(visionPage).toContain('if (!hasLoadMigration && beatMigration.changed)')
    expect(visionPage).toContain('debouncedSaveSceneAnalysis.cancel()')
    expect(visionPage).toContain('existingAnalysis.analyzedAt === analysis.analyzedAt')
    expect(visionPage).toContain('onlySceneIndices:')
    expect(visionPage).toContain('targetedHeadingChanged')
    expect(visionPage).toContain('const FAST_CHUNK_SIZE = 2')

    const productionPatchRoute = readRepoFile('src/app/api/projects/[id]/production/route.ts')
    expect(productionPatchRoute).toContain('tryFastProductionScenePatch')
    expect(productionPatchRoute).toContain('export const maxDuration = 60')
    expect(productionPatchRoute).toContain("pgCode === '55P03'")
    expect(productionPatchRoute).toContain('isDatabaseUnavailableError')

    const directBeatStillRoute = readRepoFile('src/app/api/scene/direct-beat-still/route.ts')
    expect(directBeatStillRoute).toContain('CAST(:sceneIndex AS integer)')

    const creditsContext = readRepoFile('src/contexts/CreditsContext.tsx')
    expect(creditsContext).toContain('inFlightRefreshRef')
    expect(creditsContext).toContain('consecutive503Ref')
  })

  it('formats targeted production scene PATCH SQL cleanly through Sequelize named parameter parser', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { formatNamedParameters } = require('sequelize/lib/sql-string')

    const selectSql = formatNamedParameters(
      SELECT_PRODUCTION_SCENE_FOR_UPDATE_SQL,
      {
        projectId: 'dc7893ef-e280-40ea-9655-0ebbedb22489',
        sceneId: 'promo-1796895638164',
      },
      undefined,
      'postgres'
    )
    expect(selectSql).toContain("CAST('promo-1796895638164' AS text)")
    expect(selectSql).toContain('FOR UPDATE')

    const updateSql = formatNamedParameters(
      UPDATE_PRODUCTION_SCENE_SQL,
      {
        projectId: 'dc7893ef-e280-40ea-9655-0ebbedb22489',
        sceneId: 'promo-1796895638164',
        lastUpdated: '2026-12-22T14:30:00.000Z',
        mergedProductionJson: JSON.stringify({ segments: [{ segmentId: 'seg_1' }] }),
      },
      undefined,
      'postgres'
    )
    expect(updateSql).toContain("'{visionPhase}'")
    expect(updateSql).toContain("'production'")
    expect(updateSql).toContain("CAST('promo-1796895638164' AS text)")
    expect(updateSql).not.toContain('::jsonb')
    expect(updateSql).not.toContain('::text')
  })
})

import { QueryTypes } from 'sequelize'
import { sequelize } from '@/config/database'
import { isBeatExcluded } from '@/lib/script/beatMigration'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import { mergeSceneProductionData } from '@/lib/storyboard/mergeProductionMedia'
import type { SceneProductionData } from '@/components/vision/scene-production/types'

export const SELECT_PRODUCTION_SCENE_FOR_UPDATE_SQL = `
SELECT
  metadata #> ARRAY['visionPhase','production','scenes', CAST(:sceneId AS text)] AS existing_scene_data,
  (
    SELECT elem->'beats'
    FROM jsonb_array_elements(
      COALESCE(
        metadata->'visionPhase'->'script'->'script'->'scenes',
        metadata->'visionPhase'->'scenes',
        CAST('[]' AS jsonb)
      )
    ) WITH ORDINALITY AS t(elem, ord)
    WHERE
      COALESCE(elem->>'id', '') = CAST(:sceneId AS text)
      OR COALESCE(elem->>'sceneId', '') = CAST(:sceneId AS text)
      OR COALESCE(elem->>'metadataId', '') = CAST(:sceneId AS text)
      OR COALESCE(elem->>'slug', '') = CAST(:sceneId AS text)
      OR ('scene-' || COALESCE(elem->>'sceneNumber', CAST(ord AS text))) = CAST(:sceneId AS text)
      OR ('scene-' || CAST(ord - 1 AS text)) = CAST(:sceneId AS text)
    LIMIT 1
  ) AS script_scene_beats
FROM projects
WHERE id = :projectId
FOR UPDATE
`.trim()

export const UPDATE_PRODUCTION_SCENE_SQL = `
UPDATE projects
SET
  metadata = jsonb_set(
    COALESCE(metadata, CAST('{}' AS jsonb)),
    '{visionPhase}',
    COALESCE(metadata->'visionPhase', CAST('{}' AS jsonb)) || jsonb_build_object(
      'production',
      COALESCE(metadata->'visionPhase'->'production', CAST('{}' AS jsonb)) || jsonb_build_object(
        'lastUpdated', to_jsonb(CAST(:lastUpdated AS text)),
        'scenes',
        COALESCE(metadata->'visionPhase'->'production'->'scenes', CAST('{}' AS jsonb)) || jsonb_build_object(
          CAST(:sceneId AS text),
          CAST(:mergedProductionJson AS jsonb)
        )
      )
    ),
    true
  ),
  updated_at = NOW()
WHERE id = :projectId
`.trim()

interface SelectedProductionSceneRow {
  existing_scene_data: Record<string, any> | string | null
  script_scene_beats: SceneBeat[] | string | null
}

function parseJsonObject(raw: Record<string, any> | string | null | undefined): Record<string, any> | undefined {
  if (!raw) return undefined
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, any>)
        : undefined
    } catch {
      return undefined
    }
  }
  return typeof raw === 'object' && !Array.isArray(raw) ? raw : undefined
}

function parseJsonArray<T>(raw: T[] | string | null | undefined): T[] {
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as T[]) : []
    } catch {
      return []
    }
  }
  return []
}

export type FastProductionScenePatchResult =
  | { kind: 'handled'; updatedAt: string }
  | { kind: 'not_found' }
  | { kind: 'fallback'; reason: string }

/**
 * Targeted single-scene `jsonb_set` fast path for `PATCH /api/projects/[id]/production`.
 *
 * Reads and merges ONLY `visionPhase.production.scenes[sceneId]` (~300 KB) and the
 * matching scene's `beats` array instead of loading and re-uploading the entire
 * multi-megabyte `projects.metadata` JSONB blob through Sequelize.
 */
export async function tryFastProductionScenePatch(params: {
  projectId: string
  sceneId: string
  productionData: Record<string, any>
  lockTimeoutMs?: number
}): Promise<FastProductionScenePatchResult> {
  if (
    typeof (sequelize as { transaction?: unknown })?.transaction !== 'function' ||
    typeof (sequelize as { query?: unknown })?.query !== 'function'
  ) {
    return { kind: 'fallback', reason: 'sequelize_unavailable' }
  }

  const lockTimeoutMs = Math.max(2_000, Math.floor(params.lockTimeoutMs ?? 15_000))
  const updatedAt = new Date().toISOString()

  return sequelize.transaction(async (transaction) => {
    await sequelize.query(`SET LOCAL lock_timeout = '${lockTimeoutMs}ms'`, { transaction })

    const rows = await sequelize.query<SelectedProductionSceneRow>(
      SELECT_PRODUCTION_SCENE_FOR_UPDATE_SQL,
      {
        replacements: {
          projectId: params.projectId,
          sceneId: params.sceneId,
        },
        type: QueryTypes.SELECT,
        transaction,
      }
    )

    const row = rows[0]
    if (!row) {
      return { kind: 'not_found' as const }
    }

    const existingSceneData = parseJsonObject(row.existing_scene_data)
    const beats = parseJsonArray<SceneBeat>(row.script_scene_beats)
    const preserveBeatIds = beats
      .filter((beat) => beat && isBeatExcluded(beat))
      .map((beat) => beat.beatId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)

    const mergedProductionData = mergeSceneProductionData(
      existingSceneData as SceneProductionData | undefined,
      params.productionData as SceneProductionData,
      { preserveBeatIds }
    )

    await sequelize.query(UPDATE_PRODUCTION_SCENE_SQL, {
      replacements: {
        projectId: params.projectId,
        sceneId: params.sceneId,
        lastUpdated: updatedAt,
        mergedProductionJson: JSON.stringify(mergedProductionData),
      },
      type: QueryTypes.UPDATE,
      transaction,
    })

    return {
      kind: 'handled' as const,
      updatedAt,
    }
  })
}

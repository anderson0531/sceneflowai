import { QueryTypes } from 'sequelize'
import { sequelize } from '@/config/database'
import { mergeScenePreservingMedia } from '@/lib/storyboard/mergeSceneMedia'

// Cap targeted jsonb_set fast path to 1–2 scenes (e.g. Scene Director Apply Changes,
// Direct Shot save). Larger multi-scene batches use the full merge path so PostgreSQL
// never chains 10+ nested jsonb_set copies of a multi-MB JSONB blob in one query.
const MAX_FAST_PARTIAL_SCENES = 2
const ALLOWED_VISION_KEYS = new Set(['script', 'scriptUpdatedAt', 'reviews'])
const DISALLOWED_TOP_KEYS = new Set([
  'title',
  'description',
  'deletedSceneIds',
  'sceneOrderIds',
  'confirmScriptReplace',
])

export interface FastPartialSceneEligibility {
  eligible: boolean
  incomingScenes: Record<string, any>[]
  targetIds: string[]
  incomingScriptUpdatedAt?: string
  incomingReviews?: Record<string, unknown>
}

export function resolveFastSceneId(scene: Record<string, any>): string | null {
  const explicit = scene?.id || scene?.sceneId
  if (typeof explicit === 'string' && explicit.trim()) return explicit.trim()
  if (typeof scene?.sceneNumber === 'number' && Number.isFinite(scene.sceneNumber)) {
    return `scene-${scene.sceneNumber}`
  }
  return null
}

/**
 * Determine whether an incoming `PUT /api/projects/[id]` body can take the
 * targeted `jsonb_set` fast path (avoiding detoasting and re-uploading the
 * entire multi-megabyte `projects.metadata` JSONB blob).
 */
export function evaluateFastPartialScenePut(
  body: Record<string, any> | null | undefined
): FastPartialSceneEligibility {
  const ineligible: FastPartialSceneEligibility = {
    eligible: false,
    incomingScenes: [],
    targetIds: [],
  }
  if (!body || typeof body !== 'object') return ineligible
  if (body.partialSceneBatch !== true) return ineligible

  for (const key of DISALLOWED_TOP_KEYS) {
    const val = body[key]
    if (Array.isArray(val) ? val.length > 0 : Boolean(val)) {
      return ineligible
    }
  }

  const metadata = body.metadata
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return ineligible
  }
  const topMetaKeys = Object.keys(metadata)
  if (topMetaKeys.length !== 1 || topMetaKeys[0] !== 'visionPhase') {
    return ineligible
  }

  const vision = metadata.visionPhase
  if (!vision || typeof vision !== 'object' || Array.isArray(vision)) {
    return ineligible
  }
  for (const key of Object.keys(vision)) {
    if (!ALLOWED_VISION_KEYS.has(key)) {
      return ineligible
    }
  }

  const incomingScenes = vision.script?.script?.scenes
  if (
    !Array.isArray(incomingScenes) ||
    incomingScenes.length === 0 ||
    incomingScenes.length > MAX_FAST_PARTIAL_SCENES
  ) {
    return ineligible
  }

  const targetIds: string[] = []
  const seenIds = new Set<string>()
  for (const scene of incomingScenes) {
    if (!scene || typeof scene !== 'object') return ineligible
    const id = resolveFastSceneId(scene)
    if (!id || seenIds.has(id)) return ineligible
    seenIds.add(id)
    targetIds.push(id)
  }

  const incomingScriptUpdatedAt =
    typeof vision.scriptUpdatedAt === 'string' && vision.scriptUpdatedAt.trim()
      ? vision.scriptUpdatedAt
      : undefined
  const incomingReviews =
    vision.reviews && typeof vision.reviews === 'object' && !Array.isArray(vision.reviews)
      ? (vision.reviews as Record<string, unknown>)
      : undefined

  return {
    eligible: true,
    incomingScenes,
    targetIds,
    incomingScriptUpdatedAt,
    incomingReviews,
  }
}

export const SELECT_PARTIAL_SCENES_FOR_UPDATE_SQL = `
SELECT
  metadata->'visionPhase'->>'scriptUpdatedAt' AS existing_script_updated_at,
  jsonb_typeof(metadata->'visionPhase'->'script'->'script'->'scenes') AS nested_scenes_type,
  jsonb_typeof(metadata->'visionPhase'->'scenes') AS legacy_scenes_type,
  COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'idx', ord - 1,
          'id', COALESCE(elem->>'id', elem->>'sceneId', 'scene-' || COALESCE(elem->>'sceneNumber', CAST(ord AS text))),
          'scene', elem
        )
      )
      FROM jsonb_array_elements(
        COALESCE(metadata->'visionPhase'->'script'->'script'->'scenes', CAST('[]' AS jsonb))
      ) WITH ORDINALITY AS t(elem, ord)
      WHERE COALESCE(elem->>'id', elem->>'sceneId', 'scene-' || COALESCE(elem->>'sceneNumber', CAST(ord AS text))) IN (:targetIds)
    ),
    CAST('[]' AS jsonb)
  ) AS matched_scenes,
  COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'idx', ord - 1,
          'id', COALESCE(elem->>'id', elem->>'sceneId', 'scene-' || COALESCE(elem->>'sceneNumber', CAST(ord AS text)))
        )
      )
      FROM jsonb_array_elements(
        COALESCE(metadata->'visionPhase'->'scenes', CAST('[]' AS jsonb))
      ) WITH ORDINALITY AS t(elem, ord)
      WHERE COALESCE(elem->>'id', elem->>'sceneId', 'scene-' || COALESCE(elem->>'sceneNumber', CAST(ord AS text))) IN (:targetIds)
    ),
    CAST('[]' AS jsonb)
  ) AS legacy_indices
FROM projects
WHERE id = :projectId
FOR UPDATE
`.trim()

export interface PartialScenePatchEntry {
  nestedIdx: number
  legacyIdx?: number
  mergedSceneJson: string
}

export function buildFastPartialSceneUpdateSql(params: {
  projectId: string
  patches: PartialScenePatchEntry[]
  scriptUpdatedAt?: string
  reviewsJson?: string
}): { sql: string; replacements: Record<string, unknown> } {
  const replacements: Record<string, unknown> = {
    projectId: params.projectId,
  }

  // Patch ONLY the smaller `script` and (when present) legacy `scenes` subtrees,
  // then merge changed visionPhase keys in one `|| jsonb_build_object(...)` pass and
  // perform a SINGLE outer `jsonb_set(metadata, '{visionPhase}', ...)` so PostgreSQL
  // never copies the entire multi-MB metadata/production tree multiple times.
  let scriptExpr = "metadata->'visionPhase'->'script'"
  let legacyExpr = "metadata->'visionPhase'->'scenes'"
  let hasLegacyPatches = false

  params.patches.forEach((patch, i) => {
    if (!Number.isInteger(patch.nestedIdx) || patch.nestedIdx < 0) {
      throw new Error(`Invalid nested scene index: ${patch.nestedIdx}`)
    }
    const key = `scene_${i}`
    replacements[key] = patch.mergedSceneJson
    scriptExpr = `jsonb_set(${scriptExpr}, ARRAY['script','scenes','${patch.nestedIdx}'], CAST(:${key} AS jsonb), false)`
    if (typeof patch.legacyIdx === 'number' && Number.isInteger(patch.legacyIdx) && patch.legacyIdx >= 0) {
      hasLegacyPatches = true
      legacyExpr = `jsonb_set(${legacyExpr}, ARRAY['${patch.legacyIdx}'], CAST(:${key} AS jsonb), false)`
    }
  })

  const visionPatchArgs: string[] = ["'script'", scriptExpr]
  if (hasLegacyPatches) {
    visionPatchArgs.push("'scenes'", legacyExpr)
  }
  if (params.scriptUpdatedAt) {
    replacements.scriptUpdatedAt = params.scriptUpdatedAt
    visionPatchArgs.push("'scriptUpdatedAt'", 'to_jsonb(CAST(:scriptUpdatedAt AS text))')
  }
  if (params.reviewsJson) {
    replacements.reviewsJson = params.reviewsJson
    visionPatchArgs.push("'reviews'", 'CAST(:reviewsJson AS jsonb)')
  }

  const nextVisionExpr = `(COALESCE(metadata->'visionPhase', CAST('{}' AS jsonb)) || jsonb_build_object(${visionPatchArgs.join(', ')}))`
  const nextMetadataExpr = `jsonb_set(COALESCE(metadata, CAST('{}' AS jsonb)), '{visionPhase}', ${nextVisionExpr}, true)`

  return {
    sql: `UPDATE projects SET metadata = ${nextMetadataExpr}, updated_at = NOW() WHERE id = :projectId`,
    replacements,
  }
}

export type FastPartialScenePutResult =
  | { kind: 'handled'; scriptUpdatedAt?: string; updatedCount: number }
  | { kind: 'not_found' }
  | { kind: 'fallback'; reason: string }

interface SelectedPartialRow {
  existing_script_updated_at: string | null
  nested_scenes_type: string | null
  legacy_scenes_type: string | null
  matched_scenes: Array<{ idx: number; id: string; scene: Record<string, any> }> | string | null
  legacy_indices: Array<{ idx: number; id: string }> | string | null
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

/**
 * Targeted Postgres `jsonb_set` fast path for partial scene PUTs (e.g. Scene Director
 * Apply Changes, Direct Shot save, prompt refresh). Reads and writes ONLY the changed
 * scene element(s) (~150 KB) instead of transferring and re-TOASTing 20–40 MB of full
 * project metadata.
 *
 * Safely returns `{ kind: 'fallback' }` whenever a stale write, scene insertion, or
 * non-standard metadata shape requires the full merge path.
 */
export async function tryFastPartialScenePut(params: {
  projectId: string
  body: Record<string, any>
  lockTimeoutMs?: number
}): Promise<FastPartialScenePutResult> {
  const check = evaluateFastPartialScenePut(params.body)
  if (!check.eligible) {
    return { kind: 'fallback', reason: 'not_eligible' }
  }
  if (
    typeof (sequelize as { transaction?: unknown })?.transaction !== 'function' ||
    typeof (sequelize as { query?: unknown })?.query !== 'function'
  ) {
    return { kind: 'fallback', reason: 'sequelize_unavailable' }
  }

  const lockTimeoutMs = Math.max(2_000, Math.floor(params.lockTimeoutMs ?? 20_000))

  return sequelize.transaction(async (transaction) => {
    await sequelize.query(`SET LOCAL lock_timeout = '${lockTimeoutMs}ms'`, { transaction })

    const rows = await sequelize.query<SelectedPartialRow>(SELECT_PARTIAL_SCENES_FOR_UPDATE_SQL, {
      replacements: {
        projectId: params.projectId,
        targetIds: check.targetIds,
      },
      type: QueryTypes.SELECT,
      transaction,
    })

    const row = rows[0]
    if (!row) {
      return { kind: 'not_found' as const }
    }

    if (row.nested_scenes_type !== 'array') {
      return { kind: 'fallback' as const, reason: 'non_nested_script_shape' }
    }

    const existingTs = row.existing_script_updated_at
    const incomingTs = check.incomingScriptUpdatedAt
    if (existingTs && incomingTs) {
      const existingTime = new Date(existingTs).getTime()
      const incomingTime = new Date(incomingTs).getTime()
      if (Number.isFinite(existingTime) && Number.isFinite(incomingTime) && incomingTime < existingTime) {
        return { kind: 'fallback' as const, reason: 'stale_script_timestamp' }
      }
    }

    const matched = parseJsonArray<{ idx: number; id: string; scene: Record<string, any> }>(
      row.matched_scenes
    )
    const matchedById = new Map<string, { idx: number; scene: Record<string, any> }>()
    for (const entry of matched) {
      if (entry?.id && typeof entry.idx === 'number' && entry.scene && typeof entry.scene === 'object') {
        if (!matchedById.has(entry.id)) {
          matchedById.set(entry.id, { idx: entry.idx, scene: entry.scene })
        }
      }
    }

    // If any incoming scene is new (e.g. split continuation scene), let the full path insert it.
    if (matchedById.size !== check.targetIds.length) {
      return { kind: 'fallback' as const, reason: 'scene_not_in_db_array' }
    }

    const legacyById = new Map<string, number>()
    if (row.legacy_scenes_type === 'array') {
      const legacyEntries = parseJsonArray<{ idx: number; id: string }>(row.legacy_indices)
      for (const entry of legacyEntries) {
        if (entry?.id && typeof entry.idx === 'number' && !legacyById.has(entry.id)) {
          legacyById.set(entry.id, entry.idx)
        }
      }
    }

    const patches: PartialScenePatchEntry[] = []
    for (let i = 0; i < check.incomingScenes.length; i++) {
      const incomingScene = check.incomingScenes[i]
      const targetId = check.targetIds[i]
      const existing = matchedById.get(targetId)
      if (!existing) {
        return { kind: 'fallback' as const, reason: 'missing_matched_scene' }
      }
      const spread = {
        ...existing.scene,
        ...incomingScene,
        sceneDirection: incomingScene.sceneDirection || existing.scene.sceneDirection,
      }
      const mergedScene = mergeScenePreservingMedia(existing.scene, spread)
      patches.push({
        nestedIdx: existing.idx,
        ...(legacyById.has(targetId) ? { legacyIdx: legacyById.get(targetId) } : {}),
        mergedSceneJson: JSON.stringify(mergedScene),
      })
    }

    const nextScriptUpdatedAt = incomingTs || existingTs || undefined
    const { sql, replacements } = buildFastPartialSceneUpdateSql({
      projectId: params.projectId,
      patches,
      scriptUpdatedAt: incomingTs,
      reviewsJson: check.incomingReviews ? JSON.stringify(check.incomingReviews) : undefined,
    })

    await sequelize.query(sql, {
      replacements,
      type: QueryTypes.UPDATE,
      transaction,
    })

    return {
      kind: 'handled' as const,
      scriptUpdatedAt: nextScriptUpdatedAt,
      updatedCount: patches.length,
    }
  })
}

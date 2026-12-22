import { QueryTypes } from 'sequelize'
import { sequelize } from '@/config/database'
import { hasColumns } from '@/lib/database/schemaProbe'

const MAX_CONCEPT_CHARS = 400
const MAX_AUDIENCE_CHARS = 240
const MAX_URL_CHARS = 2048

/**
 * Increment whenever `buildProjectSummaryMetadata` gains new extracted fields so
 * already-backfilled rows automatically re-hydrate once on next visit.
 */
export const SUMMARY_METADATA_VERSION = 2

export function isProjectSummaryStale(summary: Record<string, any> | null | undefined): boolean {
  if (!summary || typeof summary !== 'object') return true
  const v = typeof summary._v === 'number' ? summary._v : 0
  return v < SUMMARY_METADATA_VERSION
}

function cleanShortUrl(val: unknown): string | undefined {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    const obj = val as Record<string, unknown>
    return cleanShortUrl(obj.url ?? obj.imageUrl ?? obj.src)
  }
  if (typeof val !== 'string') return undefined
  const trimmed = val.trim()
  if (!trimmed || trimmed.length > MAX_URL_CHARS) return undefined
  // Never store inline base64 data URIs inside summary_metadata so the column
  // always stays tiny (<2KB inline heap) and is never compressed to pg_toast.
  if (trimmed.startsWith('data:')) return undefined
  return trimmed
}

function cleanShortString(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined
  const trimmed = val.trim()
  if (!trimmed) return undefined
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed
}

function cleanFiniteNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val)
    if (Number.isFinite(n)) return n
  }
  return undefined
}

function extractCompactClientOrder(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const src = raw as Record<string, unknown>
  const out: Record<string, unknown> = {}
  const scalarKeys = [
    'isClientProject',
    'actionState',
    'locale',
    'vertical',
    'customerName',
    'customerLabel',
    'customerEmail',
    'orderCode',
    'targetDeliveryDate',
    'kanbanStage',
    'slaStatus',
    'revisionRound',
    'maxRounds',
    'portalToken',
    'packageName',
  ] as const
  for (const key of scalarKeys) {
    const v = src[key]
    if (v === undefined || v === null) continue
    if (typeof v === 'string') {
      out[key] = v.length > 240 ? v.slice(0, 240) : v
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      out[key] = v
    }
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * Extracts a compact (<2 KB) dashboard & project-card summary object from a full
 * project `metadata` JSONB blob.
 *
 * Stored inline in `projects.summary_metadata` so Dashboard and Projects list
 * queries NEVER touch or decompress multi-megabyte TOASTed `projects.metadata`.
 */
export function buildProjectSummaryMetadata(
  rawMetadata: Record<string, any> | null | undefined
): Record<string, any> {
  if (!rawMetadata || typeof rawMetadata !== 'object') return {}

  const m = rawMetadata
  const visionPhase = m.visionPhase && typeof m.visionPhase === 'object' ? m.visionPhase : null

  const scriptScenes = visionPhase?.script?.script?.scenes
  const vpScenes = visionPhase?.scenes
  const altScriptScenes = visionPhase?.script?.scenes
  const sceneArray = Array.isArray(scriptScenes)
    ? scriptScenes
    : Array.isArray(vpScenes)
      ? vpScenes
      : Array.isArray(altScriptScenes)
        ? altScriptScenes
        : Array.isArray(m.scenes)
          ? m.scenes
          : null

  const sceneCount = sceneArray ? sceneArray.length : cleanFiniteNumber(m.sceneCount)

  let firstSceneImageUrl: string | undefined
  if (sceneArray) {
    for (const s of sceneArray) {
      const candidate =
        cleanShortUrl(s?.imageUrl) ??
        cleanShortUrl(s?.generatedImage?.url) ??
        cleanShortUrl(s?.thumbnailUrl) ??
        cleanShortUrl(s?.keyframeUrl)
      if (candidate) {
        firstSceneImageUrl = candidate
        break
      }
      if (Array.isArray(s?.beats)) {
        for (const b of s.beats) {
          const beatCandidate =
            cleanShortUrl(b?.imageUrl) ??
            cleanShortUrl(b?.storyboardImageUrl) ??
            cleanShortUrl(b?.frameUrl) ??
            cleanShortUrl(b?.generatedImage?.url)
          if (beatCandidate) {
            firstSceneImageUrl = beatCandidate
            break
          }
        }
        if (firstSceneImageUrl) break
      }
    }
  }

  let firstReferenceImageUrl: string | undefined
  if (Array.isArray(visionPhase?.locations)) {
    for (const loc of visionPhase.locations) {
      const candidate = cleanShortUrl(loc?.referenceImage) ?? cleanShortUrl(loc?.imageUrl)
      if (candidate) {
        firstReferenceImageUrl = candidate
        break
      }
    }
  }
  if (!firstReferenceImageUrl && Array.isArray(visionPhase?.characters)) {
    for (const ch of visionPhase.characters) {
      const candidate = cleanShortUrl(ch?.referenceImage) ?? cleanShortUrl(ch?.imageUrl)
      if (candidate) {
        firstReferenceImageUrl = candidate
        break
      }
    }
  }

  const directorScore =
    cleanFiniteNumber(visionPhase?.reviews?.director?.overallScore) ??
    cleanFiniteNumber(m.directorScore)

  const audienceScore =
    cleanFiniteNumber(visionPhase?.reviews?.audience?.overallScore) ??
    cleanFiniteNumber(m.blueprintAudienceResonance?.analysis?.overallScore) ??
    cleanFiniteNumber(m.audienceScore)

  const heroImageUrl =
    cleanShortUrl(m.filmTreatmentVariant?.heroImage) ??
    cleanShortUrl(m.filmTreatment?.heroImage) ??
    cleanShortUrl(m.heroImage) ??
    cleanShortUrl(visionPhase?.heroImage)
  const billboardUrl =
    cleanShortUrl(m.billboardUrl) ??
    cleanShortUrl(m.billboardImageUrl) ??
    cleanShortUrl(visionPhase?.billboardUrl) ??
    cleanShortUrl(visionPhase?.billboardImageUrl) ??
    heroImageUrl
  const posterUrl = cleanShortUrl(m.posterUrl) ?? cleanShortUrl(m.poster)
  const thumbnailUrl =
    cleanShortUrl(m.thumbnailUrl) ??
    cleanShortUrl(visionPhase?.thumbnailUrl) ??
    cleanShortUrl(m.thumbnail) ??
    posterUrl ??
    firstSceneImageUrl ??
    heroImageUrl ??
    firstReferenceImageUrl
  const clientOrder = extractCompactClientOrder(m.clientOrder)

  const summary: Record<string, any> = {
    _v: SUMMARY_METADATA_VERSION,
  }
  const assign = (key: string, value: unknown) => {
    if (value !== undefined && value !== null && value !== '') {
      summary[key] = value
    }
  }

  assign('genre', cleanShortString(m.genre, 120))
  assign('format', cleanShortString(m.format, 80))
  assign('duration', cleanFiniteNumber(m.duration) ?? cleanShortString(m.duration, 40))
  assign('concept', cleanShortString(m.concept, MAX_CONCEPT_CHARS))
  assign('tone', cleanShortString(m.tone, 120))
  assign('style', cleanShortString(m.style, 120))
  assign('targetAudience', cleanShortString(m.targetAudience, MAX_AUDIENCE_CHARS))
  assign('estimatedCost', cleanFiniteNumber(m.estimatedCost))
  assign('Cost', cleanFiniteNumber(m.Cost))
  assign('creditsUsed', cleanFiniteNumber(m.creditsUsed))
  assign('creditsBudget', cleanFiniteNumber(m.creditsBudget))
  assign('estimatedTotalCredits', cleanFiniteNumber(m.estimatedTotalCredits))
  assign('estimatedCreditsToComplete', cleanFiniteNumber(m.estimatedCreditsToComplete))
  assign('directorScore', directorScore)
  assign('audienceScore', audienceScore)
  assign('sceneCount', sceneCount)
  assign('seriesId', cleanShortString(m.seriesId, 64))
  assign('episodeNumber', cleanFiniteNumber(m.episodeNumber))
  assign('billboardUrl', billboardUrl)
  assign('thumbnailUrl', thumbnailUrl)
  assign('thumbnailGeneratedAt', cleanShortString(m.thumbnailGeneratedAt, 64))
  assign('posterUrl', posterUrl)
  if (clientOrder) summary.clientOrder = clientOrder

  return summary
}

/**
 * Fallback summary constructed purely from inline scalar `projects` columns when
 * `summary_metadata` has not yet been backfilled for a legacy row.
 */
export function buildFallbackSummaryFromRow(row: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {}
  if (row.genre) out.genre = row.genre
  if (row.duration != null) out.duration = row.duration
  if (row.style) out.style = row.style
  if (row.tone) out.tone = row.tone
  if (typeof row.concept === 'string' && row.concept.trim()) {
    out.concept = row.concept.trim().slice(0, MAX_CONCEPT_CHARS)
  }
  if (typeof row.target_audience === 'string' && row.target_audience.trim()) {
    out.targetAudience = row.target_audience.trim().slice(0, MAX_AUDIENCE_CHARS)
  }
  if (row.series_id) out.seriesId = row.series_id
  if (row.episode_number != null) out.episodeNumber = row.episode_number
  return out
}

let summaryColumnReady = false
let summaryColumnPromise: Promise<boolean> | null = null

export function isProjectSummaryColumnReady(): boolean {
  return summaryColumnReady
}

export function resetProjectSummaryColumnCacheForTests(): void {
  summaryColumnReady = false
  summaryColumnPromise = null
}

/**
 * Ensures `projects.summary_metadata JSONB` exists (instant metadata-only DDL in
 * PostgreSQL 15 — zero table rewrite). Memoized per warm isolate.
 */
export async function ensureProjectSummaryColumn(): Promise<boolean> {
  if (summaryColumnReady) return true
  if (summaryColumnPromise) return summaryColumnPromise

  summaryColumnPromise = (async () => {
    try {
      if (await hasColumns('projects', ['summary_metadata'])) {
        summaryColumnReady = true
        return true
      }
      await sequelize.query(`
        ALTER TABLE projects
          ADD COLUMN IF NOT EXISTS summary_metadata JSONB;
      `)
      summaryColumnReady = true
      return true
    } catch (err) {
      console.warn(
        '[projectSummaryMetadata] Failed to ensure summary_metadata column:',
        err instanceof Error ? err.message : err
      )
      return false
    } finally {
      summaryColumnPromise = null
    }
  })()

  return summaryColumnPromise
}

export const SYNC_PROJECT_SUMMARY_SQL = `UPDATE projects SET summary_metadata = CAST(:summary AS jsonb) WHERE id = :id`
export const SELECT_STALE_PROJECT_SUMMARY_SQL = `SELECT id, metadata FROM projects WHERE id = :id AND (summary_metadata IS NULL OR COALESCE(CAST(summary_metadata->>'_v' AS integer), 0) < :version) LIMIT 1`
export const BACKFILL_PROJECT_SUMMARY_SQL = `UPDATE projects SET summary_metadata = CAST(:summary AS jsonb) WHERE id = :id AND (summary_metadata IS NULL OR COALESCE(CAST(summary_metadata->>'_v' AS integer), 0) < :version)`

/**
 * Persists the compact `summary_metadata` for a project without bumping `updated_at`.
 * Safe to invoke inside `after()` on write routes; fails soft if column is absent.
 * Never executes `ALTER TABLE` DDL on the hot write path (which acquires an
 * AccessExclusiveLock that can stall concurrent project saves).
 */
export async function syncProjectSummaryMetadata(
  projectId: string,
  rawMetadata: Record<string, any> | null | undefined
): Promise<void> {
  if (!projectId) return
  try {
    let ready = summaryColumnReady
    if (!ready) {
      ready = await hasColumns('projects', ['summary_metadata'])
      if (ready) summaryColumnReady = true
    }
    if (!ready) return
    const summary = buildProjectSummaryMetadata(rawMetadata)
    await sequelize.query(SYNC_PROJECT_SUMMARY_SQL, {
      replacements: { id: projectId, summary: JSON.stringify(summary) },
      type: QueryTypes.UPDATE,
    })
  } catch (err) {
    console.warn(
      '[projectSummaryMetadata] Failed to sync summary_metadata:',
      err instanceof Error ? err.message : err
    )
  }
}

const MAX_BACKFILL_ROWS_PER_CALL = 12
const BACKFILL_TIME_BUDGET_MS = 8_000

/**
 * Lazily backfills `summary_metadata` for legacy rows ONE ROW AT A TIME (single
 * TOAST detoast per row in JS instead of 35x SQL `metadata->` decompressions),
 * bounded by a strict row and time budget so small Postgres tiers never thrash.
 */
export async function backfillProjectSummaryMetadata(projectIds: string[]): Promise<number> {
  if (!projectIds || projectIds.length === 0) return 0
  const ready = await ensureProjectSummaryColumn()
  if (!ready) return 0

  const uniqueIds = Array.from(new Set(projectIds.filter(Boolean))).slice(
    0,
    MAX_BACKFILL_ROWS_PER_CALL
  )
  const startedAt = Date.now()
  let updated = 0

  for (const id of uniqueIds) {
    if (Date.now() - startedAt > BACKFILL_TIME_BUDGET_MS) break
    try {
      const rows = await sequelize.query<{ id: string; metadata: Record<string, any> | null }>(
        SELECT_STALE_PROJECT_SUMMARY_SQL,
        {
          replacements: { id, version: SUMMARY_METADATA_VERSION },
          type: QueryTypes.SELECT,
        }
      )
      if (!rows || rows.length === 0) continue
      const summary = buildProjectSummaryMetadata(rows[0].metadata)
      await sequelize.query(BACKFILL_PROJECT_SUMMARY_SQL, {
        replacements: {
          id,
          summary: JSON.stringify(summary),
          version: SUMMARY_METADATA_VERSION,
        },
        type: QueryTypes.UPDATE,
      })
      updated += 1
    } catch (err) {
      console.warn(
        `[projectSummaryMetadata] Backfill skipped for ${id}:`,
        err instanceof Error ? err.message : err
      )
      break
    }
  }

  return updated
}

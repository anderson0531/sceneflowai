import { QueryTypes } from 'sequelize'
import { isDatabaseCircuitOpen, sequelize } from '@/config/database'
import { ensureProjectSummaryColumn } from '@/lib/projects/projectSummaryMetadata'

const REQUIRED_PROJECT_INDEXES = [
  'idx_projects_user_updated_at',
  'idx_projects_client_orders_active',
] as const

let indexesCompleted = false
let indexesPromise: Promise<void> | null = null

async function hasProjectIndexes(names: readonly string[]): Promise<boolean> {
  try {
    const rows = await sequelize.query<{ indexname: string }>(
      `SELECT indexname
         FROM pg_indexes
        WHERE schemaname = current_schema()
          AND tablename = 'projects'
          AND indexname IN (:names)`,
      {
        type: QueryTypes.SELECT,
        replacements: { names: [...names] },
      }
    )
    const found = new Set(rows.map((r) => r.indexname))
    return names.every((n) => found.has(n))
  } catch (err) {
    console.warn('[migrateProjectsIndexes] Index probe failed:', (err as Error)?.message)
    return false
  }
}

/**
 * Idempotently ensures performance indexes exist on `projects`:
 * - `(user_id, updated_at DESC)` for fast paginated project list & dashboard reads
 * - Partial index on active client-order rows so facet counts never decompress
 *   TOASTed `metadata` JSONB on non-client projects.
 *
 * Short-circuits after a single `pg_indexes` probe per warm isolate and never
 * throws to callers if DDL fails. Uses CONCURRENTLY so live reads/writes on
 * `projects` are never blocked.
 */
export async function ensureProjectsPerformanceIndexes(): Promise<void> {
  if (indexesCompleted || isDatabaseCircuitOpen()) return
  if (indexesPromise) return indexesPromise

  indexesPromise = (async () => {
    try {
      const summaryReady = await ensureProjectSummaryColumn()

      if (await hasProjectIndexes(REQUIRED_PROJECT_INDEXES)) {
        indexesCompleted = true
        return
      }

      await sequelize.query(`
        CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_projects_user_updated_at
          ON projects (user_id, updated_at DESC);
      `)

      if (summaryReady) {
        // Index the lightweight inline `summary_metadata` column instead of
        // TOASTed `metadata` so index creation never decompresses multi-MB JSONB blobs.
        await sequelize.query(`
          CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_projects_client_orders_active
            ON projects (user_id)
            WHERE status <> 'archived'
              AND LOWER(COALESCE(summary_metadata->'clientOrder'->>'isClientProject', 'false')) = 'true';
        `)
      }
      indexesCompleted = true
    } catch (err) {
      console.warn(
        '[migrateProjectsIndexes] Skipped index creation:',
        err instanceof Error ? err.message : err
      )
    } finally {
      indexesPromise = null
    }
  })()

  return indexesPromise
}

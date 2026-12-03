/**
 * Safe Admin Preview & Canary Model Override Store
 *
 * Production defaults remain strictly git-pinned in `modelConfig.ts`.
 * This store enables safe, reversible Admin Preview (`admin_only`) or
 * percentage-bucketed Canary (`canary_percent`) overrides so SceneFlow can
 * evaluate candidate models on real traffic before committing a Git pin bump.
 *
 * Persistence model:
 * - Async methods (`hydrateCanaryOverridesFromDb`, `listCanaryOverridesAsync`,
 *   `setCanaryOverrideAsync`, `resolveCanaryModelForRequestAsync`) persist
 *   overrides in Cloud SQL (`model_canary_overrides`) with a short TTL cache
 *   so changes propagate across serverless isolates without a redeploy.
 * - `SCENEFLOW_CANARY_OVERRIDES_JSON` remains supported as an env baseline.
 * - Sync helpers remain available for fast deterministic reads and unit tests.
 */

export type CanarySurface =
  | 'blueprint'
  | 'showrunner_pitch'
  | 'script_chunk'
  | 'script_ledger'
  | 'audience_resonance'
  | 'eval_judge'
  | 'image_keyframe'
  | 'video_standard'
  | 'video_creative'
  | 'tts_dialogue'

export type CanaryMode = 'off' | 'admin_only' | 'canary_percent'

export interface SurfaceCanaryOverride {
  surface: CanarySurface
  mode: CanaryMode
  /** Target model ID (e.g. 'gemini-3.8-flash' or 'anthropic/claude-sonnet-4.6') */
  candidateModelId: string
  /** Optional provider preference: 'vertex' | 'ai_gateway' | 'auto' */
  provider: 'vertex' | 'ai_gateway' | 'auto'
  /** Percentage of traffic (0–100) when mode === 'canary_percent' */
  percent: number
  updatedAt: string
  updatedBy?: string
  note?: string
}

export const VALID_CANARY_SURFACES: readonly CanarySurface[] = [
  'blueprint',
  'showrunner_pitch',
  'script_chunk',
  'script_ledger',
  'audience_resonance',
  'eval_judge',
  'image_keyframe',
  'video_standard',
  'video_creative',
  'tts_dialogue',
]

const DB_CACHE_TTL_MS = 30_000
const overrides = new Map<CanarySurface, SurfaceCanaryOverride>()
let lastDbHydrationAtMs = 0
let dbHydrationPromise: Promise<void> | null = null
let dbFailureWarned = false

function hashBucket(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h) % 100
}

/**
 * Optionally hydrate overrides from `SCENEFLOW_CANARY_OVERRIDES_JSON` env/Edge Config snapshot.
 */
function readEnvOverrides(): Partial<Record<CanarySurface, SurfaceCanaryOverride>> {
  const raw = process.env.SCENEFLOW_CANARY_OVERRIDES_JSON?.trim()
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    const result: Partial<Record<CanarySurface, SurfaceCanaryOverride>> = {}
    for (const surface of VALID_CANARY_SURFACES) {
      const entry = (parsed as Record<string, any>)[surface]
      if (entry && typeof entry === 'object' && typeof entry.candidateModelId === 'string') {
        result[surface] = {
          surface,
          mode: entry.mode === 'admin_only' || entry.mode === 'canary_percent' ? entry.mode : 'off',
          candidateModelId: entry.candidateModelId.trim(),
          provider:
            entry.provider === 'vertex' || entry.provider === 'ai_gateway' ? entry.provider : 'auto',
          percent: Math.max(0, Math.min(100, Number(entry.percent) || 0)),
          updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString(),
          updatedBy: typeof entry.updatedBy === 'string' ? entry.updatedBy : 'env',
          note: typeof entry.note === 'string' ? entry.note : undefined,
        }
      }
    }
    return result
  } catch {
    return {}
  }
}

function shouldSkipDbPersistence(): boolean {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)
}

export function resetCanaryDbHydrationCache(): void {
  lastDbHydrationAtMs = 0
  dbHydrationPromise = null
}

/**
 * Hydrate the in-process canary map from Cloud SQL (`model_canary_overrides`)
 * when the 30s cache TTL expires. Gracefully degrades to env/memory if DB is unavailable.
 */
export async function hydrateCanaryOverridesFromDb(force = false): Promise<void> {
  if (shouldSkipDbPersistence()) return
  const now = Date.now()
  if (!force && now - lastDbHydrationAtMs < DB_CACHE_TTL_MS) {
    return
  }
  if (dbHydrationPromise && !force) {
    return dbHydrationPromise
  }

  dbHydrationPromise = (async () => {
    try {
      const { ensureModelCanaryOverridesTable } = await import(
        '@/lib/database/migrateModelCanaryOverrides'
      )
      const { sequelize } = await import('@/models')
      const { QueryTypes } = await import('sequelize')

      await ensureModelCanaryOverridesTable()
      const rows = (await sequelize.query(
        `
        SELECT surface, mode, candidate_model_id, provider, percent, updated_at, updated_by, note
        FROM model_canary_overrides
        `,
        { type: QueryTypes.SELECT }
      )) as Array<{
        surface: string
        mode: string
        candidate_model_id: string
        provider: string
        percent: number
        updated_at: string | Date
        updated_by?: string | null
        note?: string | null
      }>

      overrides.clear()
      for (const row of rows) {
        if (!VALID_CANARY_SURFACES.includes(row.surface as CanarySurface)) continue
        const surface = row.surface as CanarySurface
        const mode: CanaryMode =
          row.mode === 'admin_only' || row.mode === 'canary_percent' ? row.mode : 'off'
        const candidateModelId = (row.candidate_model_id || '').trim()
        if (mode === 'off' || !candidateModelId) continue

        overrides.set(surface, {
          surface,
          mode,
          candidateModelId,
          provider:
            row.provider === 'vertex' || row.provider === 'ai_gateway' ? row.provider : 'auto',
          percent: Math.max(0, Math.min(100, Math.round(Number(row.percent) || 0))),
          updatedAt:
            row.updated_at instanceof Date
              ? row.updated_at.toISOString()
              : String(row.updated_at || new Date().toISOString()),
          updatedBy: row.updated_by || undefined,
          note: row.note || undefined,
        })
      }
      lastDbHydrationAtMs = Date.now()
      dbFailureWarned = false
    } catch (err) {
      lastDbHydrationAtMs = Date.now()
      if (!dbFailureWarned) {
        dbFailureWarned = true
        console.warn(
          '[CanaryOverrideStore] DB hydration unavailable, using in-memory/env overrides:',
          err instanceof Error ? err.message : err
        )
      }
    } finally {
      dbHydrationPromise = null
    }
  })()

  return dbHydrationPromise
}

export function listCanaryOverrides(): SurfaceCanaryOverride[] {
  const envMap = readEnvOverrides()
  const merged = new Map<CanarySurface, SurfaceCanaryOverride>()
  for (const [k, v] of Object.entries(envMap)) {
    if (v) merged.set(k as CanarySurface, v)
  }
  for (const [k, v] of overrides.entries()) {
    merged.set(k, v)
  }
  return Array.from(merged.values())
}

export async function listCanaryOverridesAsync(forceRefresh = false): Promise<SurfaceCanaryOverride[]> {
  await hydrateCanaryOverridesFromDb(forceRefresh)
  return listCanaryOverrides()
}

export function getCanaryOverride(surface: CanarySurface): SurfaceCanaryOverride | null {
  const mem = overrides.get(surface)
  if (mem) return mem
  const envMap = readEnvOverrides()
  return envMap[surface] ?? null
}

export async function getCanaryOverrideAsync(
  surface: CanarySurface
): Promise<SurfaceCanaryOverride | null> {
  await hydrateCanaryOverridesFromDb()
  return getCanaryOverride(surface)
}

export function setCanaryOverride(input: {
  surface: CanarySurface
  mode: CanaryMode
  candidateModelId: string
  provider?: 'vertex' | 'ai_gateway' | 'auto'
  percent?: number
  updatedBy?: string
  note?: string
}): SurfaceCanaryOverride {
  if (!VALID_CANARY_SURFACES.includes(input.surface)) {
    throw new Error(`Unsupported canary surface: ${input.surface}`)
  }
  const entry: SurfaceCanaryOverride = {
    surface: input.surface,
    mode: input.mode,
    candidateModelId: input.candidateModelId.trim(),
    provider: input.provider || 'auto',
    percent: Math.max(0, Math.min(100, Math.round(input.percent ?? 0))),
    updatedAt: new Date().toISOString(),
    updatedBy: input.updatedBy,
    note: input.note,
  }
  if (entry.mode === 'off' || !entry.candidateModelId) {
    overrides.delete(input.surface)
    return { ...entry, mode: 'off' }
  }
  overrides.set(input.surface, entry)
  return entry
}

export async function setCanaryOverrideAsync(input: {
  surface: CanarySurface
  mode: CanaryMode
  candidateModelId: string
  provider?: 'vertex' | 'ai_gateway' | 'auto'
  percent?: number
  updatedBy?: string
  note?: string
}): Promise<SurfaceCanaryOverride> {
  const entry = setCanaryOverride(input)
  if (shouldSkipDbPersistence()) {
    return entry
  }

  try {
    const { ensureModelCanaryOverridesTable } = await import(
      '@/lib/database/migrateModelCanaryOverrides'
    )
    const { sequelize } = await import('@/models')
    await ensureModelCanaryOverridesTable()

    if (entry.mode === 'off' || !entry.candidateModelId) {
      await sequelize.query(
        `DELETE FROM model_canary_overrides WHERE surface = :surface`,
        { replacements: { surface: entry.surface } }
      )
    } else {
      await sequelize.query(
        `
        INSERT INTO model_canary_overrides (
          surface, mode, candidate_model_id, provider, percent, updated_at, updated_by, note
        )
        VALUES (
          :surface, :mode, :candidateModelId, :provider, :percent, NOW(), :updatedBy, :note
        )
        ON CONFLICT (surface) DO UPDATE SET
          mode = EXCLUDED.mode,
          candidate_model_id = EXCLUDED.candidate_model_id,
          provider = EXCLUDED.provider,
          percent = EXCLUDED.percent,
          updated_at = NOW(),
          updated_by = EXCLUDED.updated_by,
          note = EXCLUDED.note
        `,
        {
          replacements: {
            surface: entry.surface,
            mode: entry.mode,
            candidateModelId: entry.candidateModelId,
            provider: entry.provider,
            percent: entry.percent,
            updatedBy: entry.updatedBy || null,
            note: entry.note || null,
          },
        }
      )
    }
    lastDbHydrationAtMs = Date.now()
  } catch (err) {
    console.warn(
      '[CanaryOverrideStore] Failed to persist canary override to DB (in-memory updated):',
      err instanceof Error ? err.message : err
    )
  }

  return entry
}

export function clearAllCanaryOverrides(): void {
  overrides.clear()
  resetCanaryDbHydrationCache()
}

function evaluateCanaryOverride(
  override: SurfaceCanaryOverride | null,
  input: {
    surface: CanarySurface
    isAdmin?: boolean
    bucketKey?: string
  }
): { active: boolean; modelId?: string; provider?: 'vertex' | 'ai_gateway' | 'auto' } {
  if (!override || override.mode === 'off' || !override.candidateModelId) {
    return { active: false }
  }
  if (override.mode === 'admin_only') {
    if (!input.isAdmin) return { active: false }
    return { active: true, modelId: override.candidateModelId, provider: override.provider }
  }
  if (override.mode === 'canary_percent') {
    if (override.percent <= 0) return { active: false }
    if (override.percent >= 100) {
      return { active: true, modelId: override.candidateModelId, provider: override.provider }
    }
    const bucket = hashBucket(`${input.surface}:${input.bucketKey || Math.random().toString(36)}`)
    if (bucket < override.percent) {
      return { active: true, modelId: override.candidateModelId, provider: override.provider }
    }
  }
  return { active: false }
}

/**
 * Resolve whether a request on `surface` should use an active canary model override.
 */
export function resolveCanaryModelForRequest(input: {
  surface: CanarySurface
  isAdmin?: boolean
  bucketKey?: string
}): { active: boolean; modelId?: string; provider?: 'vertex' | 'ai_gateway' | 'auto' } {
  return evaluateCanaryOverride(getCanaryOverride(input.surface), input)
}

/**
 * DB-hydrated canary resolution for serverless production request paths.
 */
export async function resolveCanaryModelForRequestAsync(input: {
  surface: CanarySurface
  isAdmin?: boolean
  bucketKey?: string
}): Promise<{ active: boolean; modelId?: string; provider?: 'vertex' | 'ai_gateway' | 'auto' }> {
  const override = await getCanaryOverrideAsync(input.surface)
  return evaluateCanaryOverride(override, input)
}

/**
 * Phase 1.2: Provider Run Regeneration & Efficiency Telemetry
 *
 * Aggregates `provider_api_runs` attempt metadata (`attemptNumber`, `pickupReason`,
 * `audienceResonanceScore`, `usableSeconds`) into Cost-Per-Usable-Second and
 * first-pass approval metrics so SceneFlow optimizes models on effective
 * approved output rather than raw API token/second price alone.
 */

import { computeEffectiveCostPerUsableSecond } from '@/lib/models/goldenEvalSuite'

export type PickupReason =
  | 'character_drift'
  | 'lip_sync'
  | 'pacing'
  | 'policy_block'
  | 'creative_edit'
  | 'technical_retry'

export interface AttemptTelemetryMetaInput {
  attemptNumber?: number
  pickupReason?: PickupReason
  audienceResonanceScore?: number
  parentRunId?: string
  usableSeconds?: number
}

export interface ProviderRunEfficiencySample {
  provider: string
  model: string
  operation: string
  status: string
  estimatedCogsUsd: number
  meta?: Record<string, unknown> | null
}

export interface ProviderEfficiencyMetrics {
  provider: string
  model: string
  operation: string
  totalRuns: number
  succeededRuns: number
  firstPassSuccesses: number
  firstPassRate: number
  retryCount: number
  retryRate: number
  avgAttemptsPerSuccess: number
  totalRawCogsUsd: number
  totalUsableSeconds: number
  effectiveCostPerUsableSecond: number
  pickupReasonCounts: Record<string, number>
}

export function buildAttemptTelemetryMeta(
  input: AttemptTelemetryMetaInput
): Record<string, unknown> {
  const attemptNumber = Math.max(1, Math.round(input.attemptNumber ?? 1))
  const meta: Record<string, unknown> = {
    attemptNumber,
    isRetry: attemptNumber > 1,
  }
  if (input.pickupReason) {
    meta.pickupReason = input.pickupReason
  }
  if (
    typeof input.audienceResonanceScore === 'number' &&
    Number.isFinite(input.audienceResonanceScore)
  ) {
    meta.audienceResonanceScore = Math.max(0, Math.min(100, input.audienceResonanceScore))
  }
  if (input.parentRunId) {
    meta.parentRunId = input.parentRunId
  }
  if (typeof input.usableSeconds === 'number' && input.usableSeconds > 0) {
    meta.usableSeconds = Number(input.usableSeconds.toFixed(2))
  }
  return meta
}

export function summarizeProviderAttemptEfficiency(
  runs: readonly ProviderRunEfficiencySample[]
): ProviderEfficiencyMetrics[] {
  const buckets = new Map<
    string,
    {
      provider: string
      model: string
      operation: string
      totalRuns: number
      succeededRuns: number
      firstPassSuccesses: number
      retryCount: number
      attemptSumOnSuccess: number
      totalRawCogsUsd: number
      totalUsableSeconds: number
      pickupReasonCounts: Record<string, number>
    }
  >()

  for (const run of runs) {
    const key = `${run.provider}::${run.model}::${run.operation}`
    const existing = buckets.get(key) || {
      provider: run.provider,
      model: run.model,
      operation: run.operation,
      totalRuns: 0,
      succeededRuns: 0,
      firstPassSuccesses: 0,
      retryCount: 0,
      attemptSumOnSuccess: 0,
      totalRawCogsUsd: 0,
      totalUsableSeconds: 0,
      pickupReasonCounts: {},
    }

    const meta = (run.meta || {}) as Record<string, unknown>
    const attemptNumber = Math.max(1, Math.round(Number(meta.attemptNumber ?? 1) || 1))
    const isRetry = Boolean(meta.isRetry) || attemptNumber > 1
    const usableSeconds = Math.max(0, Number(meta.usableSeconds ?? 0) || 0)
    const pickupReason =
      typeof meta.pickupReason === 'string' && meta.pickupReason.trim()
        ? meta.pickupReason.trim()
        : null

    existing.totalRuns += 1
    existing.totalRawCogsUsd += Math.max(0, Number(run.estimatedCogsUsd) || 0)
    if (isRetry) {
      existing.retryCount += 1
    }
    if (pickupReason) {
      existing.pickupReasonCounts[pickupReason] =
        (existing.pickupReasonCounts[pickupReason] || 0) + 1
    }

    if (run.status === 'succeeded') {
      existing.succeededRuns += 1
      existing.attemptSumOnSuccess += attemptNumber
      if (attemptNumber === 1 && !isRetry) {
        existing.firstPassSuccesses += 1
      }
      existing.totalUsableSeconds += usableSeconds
    }

    buckets.set(key, existing)
  }

  return Array.from(buckets.values())
    .map((b) => {
      const retryRate = b.totalRuns > 0 ? Number((b.retryCount / b.totalRuns).toFixed(4)) : 0
      const firstPassRate =
        b.succeededRuns > 0 ? Number((b.firstPassSuccesses / b.succeededRuns).toFixed(4)) : 0
      const avgAttemptsPerSuccess =
        b.succeededRuns > 0
          ? Number((b.attemptSumOnSuccess / b.succeededRuns).toFixed(2))
          : 0
      const effectiveCostPerUsableSecond =
        b.totalUsableSeconds > 0
          ? computeEffectiveCostPerUsableSecond({
              rawCostUsd: b.totalRawCogsUsd,
              retryCount: b.retryCount,
              usableSeconds: b.totalUsableSeconds,
            })
          : 0

      return {
        provider: b.provider,
        model: b.model,
        operation: b.operation,
        totalRuns: b.totalRuns,
        succeededRuns: b.succeededRuns,
        firstPassSuccesses: b.firstPassSuccesses,
        firstPassRate,
        retryCount: b.retryCount,
        retryRate,
        avgAttemptsPerSuccess,
        totalRawCogsUsd: Number(b.totalRawCogsUsd.toFixed(6)),
        totalUsableSeconds: Number(b.totalUsableSeconds.toFixed(2)),
        effectiveCostPerUsableSecond,
        pickupReasonCounts: b.pickupReasonCounts,
      }
    })
    .sort((a, b) => b.totalRuns - a.totalRuns)
}

export async function loadProviderEfficiencyRollup(periodDays = 30): Promise<{
  periodDays: number
  source: 'database' | 'empty'
  metrics: ProviderEfficiencyMetrics[]
}> {
  if (process.env.VITEST || process.env.NODE_ENV === 'test') {
    return { periodDays, source: 'empty', metrics: [] }
  }

  try {
    const { ensureProviderApiRunsTable } = await import('@/lib/database/migrateProviderApiRuns')
    const { sequelize } = await import('@/models')
    const { QueryTypes } = await import('sequelize')

    await ensureProviderApiRunsTable()
    const since = new Date(Date.now() - Math.max(1, periodDays) * 86_400_000)

    const rows = (await sequelize.query(
      `
      SELECT provider, model, operation, status, estimated_cogs_usd, meta
      FROM provider_api_runs
      WHERE created_at >= :since
      ORDER BY created_at DESC
      LIMIT 5000
      `,
      {
        replacements: { since },
        type: QueryTypes.SELECT,
      }
    )) as Array<{
      provider: string
      model: string
      operation: string
      status: string
      estimated_cogs_usd: string | number
      meta?: Record<string, unknown> | null
    }>

    const samples: ProviderRunEfficiencySample[] = rows.map((r) => ({
      provider: r.provider,
      model: r.model,
      operation: r.operation,
      status: r.status,
      estimatedCogsUsd: Number(r.estimated_cogs_usd) || 0,
      meta: r.meta || null,
    }))

    return {
      periodDays,
      source: 'database',
      metrics: summarizeProviderAttemptEfficiency(samples),
    }
  } catch (err) {
    console.warn(
      '[ProviderRunTelemetry] Unable to load efficiency rollup:',
      err instanceof Error ? err.message : err
    )
    return { periodDays, source: 'empty', metrics: [] }
  }
}

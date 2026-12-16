import { Op } from 'sequelize'
import { ensureProviderApiRunsTable } from '@/lib/database/migrateProviderApiRuns'
import {
  listSupportErrorReports,
  type GenerationErrorSupportReport,
} from '@/lib/support/generationErrorReport'
import { ProviderApiRun } from '@/models'
import { computeIncidentFingerprint } from './opsIncidentStore'
import {
  getProviderFailureSpikeThreshold,
  getProviderRateLimitSpikeThreshold,
  getSupportTicketStaleHours,
} from './opsMonitorConfig'
import type {
  OpsIncidentSource,
  OpsSeverity,
  ProviderHealthMetadata,
  SupportTicketMetadata,
} from './types'

export interface HealthFinding {
  fingerprint: string
  source: OpsIncidentSource
  severity: Exclude<OpsSeverity, 'noise'>
  title: string
  summary: string
  suggestedAction: string
  escalateImmediately: boolean
  metadata: ProviderHealthMetadata | SupportTicketMetadata | Record<string, unknown>
}

export interface InternalHealthScanResult {
  findings: HealthFinding[]
  openSupportTickets: GenerationErrorSupportReport[]
  staleSupportTicketsCount: number
  dbReachable: boolean
  errors: string[]
}

const HEALTH_WINDOW_MINUTES = 60

interface ProviderBucket {
  provider: string
  route: string
  model: string
  errorCode: string
  totalRuns: number
  failedCount: number
  timedOutCount: number
  rateLimitedCount: number
}

/**
 * Scans internal Postgres `provider_api_runs` over the past 60 minutes for
 * Vertex/Veo/ElevenLabs/Kling/Cloud Run outage or 429 spikes, and checks open
 * user-submitted support tickets for SLA staleness.
 *
 * If Postgres itself is unreachable, emits a P0 database connectivity finding
 * (which still persists to Vercel Private Blob and emails brian@sceneflowai.studio).
 */
export async function scanInternalPlatformHealth(options?: {
  now?: Date
  skipDatabase?: boolean
}): Promise<InternalHealthScanResult> {
  const now = options?.now ?? new Date()
  const findings: HealthFinding[] = []
  const errors: string[] = []
  let dbReachable = true
  let openSupportTickets: GenerationErrorSupportReport[] = []
  let staleSupportTicketsCount = 0

  // 1. Check Provider API runs in Cloud SQL Postgres
  if (!options?.skipDatabase) {
    try {
      await ensureProviderApiRunsTable()
      const since = new Date(now.getTime() - HEALTH_WINDOW_MINUTES * 60_000)

      const rows = await ProviderApiRun.findAll({
        where: {
          created_at: { [Op.gte]: since },
          credential_source: 'platform',
        },
        attributes: ['provider', 'route', 'model', 'status', 'error_code', 'http_status'],
        raw: true,
      })

      const buckets = new Map<string, ProviderBucket>()
      for (const row of rows as unknown as Array<{
        provider: string
        route: string
        model: string
        status: string
        error_code: string | null
        http_status: number | null
      }>) {
        const provider = row.provider || 'unknown'
        const route = row.route || 'unknown'
        const errorCode =
          row.error_code || (row.http_status ? `HTTP_${row.http_status}` : 'unknown')
        const key = `${provider}|${route}`
        let bucket = buckets.get(key)
        if (!bucket) {
          bucket = {
            provider,
            route,
            model: row.model || '',
            errorCode: 'none',
            totalRuns: 0,
            failedCount: 0,
            timedOutCount: 0,
            rateLimitedCount: 0,
          }
          buckets.set(key, bucket)
        }
        bucket.totalRuns += 1
        if (row.status === 'failed') {
          bucket.failedCount += 1
          bucket.errorCode = errorCode
        } else if (row.status === 'timed_out') {
          bucket.timedOutCount += 1
          bucket.errorCode = errorCode
        } else if (row.status === 'rate_limited') {
          bucket.rateLimitedCount += 1
          bucket.errorCode = errorCode
        }
      }

      const failThreshold = getProviderFailureSpikeThreshold()
      const rateLimitThreshold = getProviderRateLimitSpikeThreshold()

      for (const bucket of buckets.values()) {
        const hardErrors = bucket.failedCount + bucket.timedOutCount
        const failureRatePct =
          bucket.totalRuns > 0 ? Math.round((hardErrors / bucket.totalRuns) * 100) : 0

        if (
          hardErrors >= failThreshold ||
          (bucket.totalRuns >= 4 && failureRatePct >= 50 && hardErrors >= 3)
        ) {
          const isCompleteOutage = hardErrors >= failThreshold * 2 && failureRatePct >= 90
          const severity: 'P0' | 'P1' = isCompleteOutage ? 'P0' : 'P1'
          const metadata: ProviderHealthMetadata = {
            provider: bucket.provider,
            route: bucket.route,
            model: bucket.model || undefined,
            errorCode: bucket.errorCode,
            failedCount: bucket.failedCount,
            timedOutCount: bucket.timedOutCount,
            rateLimitedCount: bucket.rateLimitedCount,
            totalRuns: bucket.totalRuns,
            failureRatePct,
            windowMinutes: HEALTH_WINDOW_MINUTES,
          }

          findings.push({
            fingerprint: computeIncidentFingerprint([
              'provider_db',
              'failure_spike',
              bucket.provider,
              bucket.route,
              bucket.errorCode,
            ]),
            source: 'provider_db',
            severity,
            title: `${bucket.provider.toUpperCase()} failure spike on ${bucket.route} (${hardErrors}/${bucket.totalRuns} failed)`,
            summary: `${hardErrors} failed/timed-out runs (${failureRatePct}%) out of ${bucket.totalRuns} platform calls in the last ${HEALTH_WINDOW_MINUTES}m. Last error: ${bucket.errorCode}.`,
            suggestedAction: `Check ${bucket.provider} quotas, billing status, and Vercel Runtime Logs for ${bucket.route}.`,
            escalateImmediately: true,
            metadata,
          })
        } else if (bucket.rateLimitedCount >= rateLimitThreshold) {
          const metadata: ProviderHealthMetadata = {
            provider: bucket.provider,
            route: bucket.route,
            model: bucket.model || undefined,
            errorCode: 'HTTP_429',
            failedCount: bucket.failedCount,
            timedOutCount: bucket.timedOutCount,
            rateLimitedCount: bucket.rateLimitedCount,
            totalRuns: bucket.totalRuns,
            failureRatePct,
            windowMinutes: HEALTH_WINDOW_MINUTES,
          }

          findings.push({
            fingerprint: computeIncidentFingerprint([
              'provider_db',
              'rate_limit_spike',
              bucket.provider,
              bucket.route,
            ]),
            source: 'provider_db',
            severity: 'P1',
            title: `${bucket.provider.toUpperCase()} 429 quota throttling on ${bucket.route} (${bucket.rateLimitedCount} hits/hr)`,
            summary: `${bucket.rateLimitedCount} rate-limited (429) responses out of ${bucket.totalRuns} calls in the last ${HEALTH_WINDOW_MINUTES}m.`,
            suggestedAction: `Check Google Cloud / ${bucket.provider} RPM quotas or enable multi-region failover.`,
            escalateImmediately: true,
            metadata,
          })
        }
      }
    } catch (err) {
      dbReachable = false
      const message = err instanceof Error ? err.message : String(err)
      errors.push(`provider_db_scan_failed: ${message}`)
      findings.push({
        fingerprint: computeIncidentFingerprint(['provider_db', 'cloud_sql_unreachable']),
        source: 'provider_db',
        severity: 'P0',
        title: 'Cloud SQL Postgres Unreachable During Ops Health Scan',
        summary: `Ops Monitor could not query provider_api_runs: ${message.slice(0, 350)}`,
        suggestedAction:
          'Check Google Cloud SQL instance status, billing profile, and DATABASE_URL / Cloud SQL connector logs immediately.',
        escalateImmediately: true,
        metadata: {
          provider: 'postgres',
          route: '/api/cron/ops-monitor',
          errorCode: 'DB_UNREACHABLE',
          failedCount: 1,
          rateLimitedCount: 0,
          timedOutCount: 0,
          totalRuns: 1,
          failureRatePct: 100,
          windowMinutes: HEALTH_WINDOW_MINUTES,
        },
      })
    }
  }

  // 2. Check open in-app Support Escalation tickets for SLA staleness
  try {
    const reports = await listSupportErrorReports(50)
    openSupportTickets = reports.filter((r) => r.status === 'open')
    const staleHoursThreshold = getSupportTicketStaleHours()

    for (const ticket of openSupportTickets) {
      const createdMs = Date.parse(ticket.createdAt)
      if (!Number.isFinite(createdMs)) continue
      const ageHours = (now.getTime() - createdMs) / 3_600_000
      if (ageHours >= staleHoursThreshold) {
        staleSupportTicketsCount += 1
        const metadata: SupportTicketMetadata = {
          ticketId: ticket.ticketId,
          userEmail: ticket.user.email,
          mediaType: ticket.mediaType,
          category: ticket.category,
          ageHours: Math.round(ageHours * 10) / 10,
        }
        findings.push({
          fingerprint: computeIncidentFingerprint(['support_ticket_stale', ticket.ticketId]),
          source: 'support_ticket',
          severity: 'P1',
          title: `Unresolved Support Ticket ${ticket.ticketId} (${Math.round(ageHours)}h old) — ${ticket.title}`,
          summary: `Submitted by ${ticket.user.email || 'user'} (${ticket.mediaType} / ${ticket.category}) and still open after ${Math.round(ageHours)} hours.`,
          suggestedAction:
            'Open Admin Panel → Support Escalations to respond and resolve the ticket.',
          escalateImmediately: true,
          metadata,
        })
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    errors.push(`support_tickets_scan_failed: ${message}`)
  }

  return {
    findings,
    openSupportTickets,
    staleSupportTicketsCount,
    dbReachable,
    errors,
  }
}

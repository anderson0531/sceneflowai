import { redactSensitiveDiagnostics } from '@/lib/support/generationErrorReport'
import { parseEmailAddress, triageSupportEmail } from './emailTriage'
import { fetchUnprocessedSupportEmails } from './gmailSupportScanner'
import { scanInternalPlatformHealth } from './internalHealthScanner'
import {
  sendOpsDailyDigestEmail,
  sendOpsIncidentEscalation,
} from './opsEscalationEmailer'
import {
  computeIncidentFingerprint,
  listOpsIncidents,
  loadOpsMonitorState,
  markIncidentEscalated,
  markIncidentsIncludedInDigest,
  saveOpsMonitorState,
  upsertOpsIncident,
} from './opsIncidentStore'
import {
  getOpsEscalationRecipients,
  getVercelLogSpikeThreshold,
  shouldSendEmptyDigestHeartbeat,
} from './opsMonitorConfig'
import type {
  OpsDigestResult,
  OpsMonitorScanSummary,
  SupportEmailMetadata,
  VercelLogDrainEntry,
  VercelLogMetadata,
} from './types'
import { classifyVercelLogEntry } from './vercelLogTriage'

export interface LogDrainBatchResult {
  received: number
  matched: number
  uniqueIncidents: number
  escalated: number
  incidentIds: string[]
}

/**
 * Ingest a batch of Vercel Log Drain entries, deduplicate within the batch,
 * upsert incident records, and immediately escalate eligible P0/P1 incidents.
 */
export async function processVercelLogDrainBatch(
  entries: VercelLogDrainEntry[],
  options?: { now?: Date; dryRun?: boolean; includePreview?: boolean }
): Promise<LogDrainBatchResult> {
  const now = options?.now ?? new Date()
  const dryRun = options?.dryRun === true
  const spikeThreshold = getVercelLogSpikeThreshold()

  interface GroupedLog {
    classification: NonNullable<ReturnType<typeof classifyVercelLogEntry>>
    count: number
    latestEntry: VercelLogDrainEntry
  }

  const grouped = new Map<string, GroupedLog>()
  let matched = 0

  for (const entry of entries) {
    const classified = classifyVercelLogEntry(entry, {
      includePreview: options?.includePreview,
    })
    if (!classified || classified.severity === 'noise') continue
    matched += 1

    const existing = grouped.get(classified.fingerprint)
    if (existing) {
      existing.count += 1
      existing.latestEntry = entry
      // Preserve highest severity if mixed within batch
      if (classified.severity === 'P0' && existing.classification.severity !== 'P0') {
        existing.classification = classified
      }
    } else {
      grouped.set(classified.fingerprint, {
        classification: classified,
        count: 1,
        latestEntry: entry,
      })
    }
  }

  let escalated = 0
  const incidentIds: string[] = []

  for (const { classification, count, latestEntry } of grouped.values()) {
    if (classification.severity === 'noise') continue

    const metadata: VercelLogMetadata = {
      projectId: latestEntry.projectId,
      deploymentId: latestEntry.deploymentId,
      host: latestEntry.proxy?.host || latestEntry.host,
      path: classification.path,
      method: classification.method,
      statusCode: classification.statusCode,
      level: latestEntry.level || latestEntry.type,
      source: latestEntry.source,
      environment: latestEntry.environment || 'production',
      region: latestEntry.proxy?.region || latestEntry.executionRegion,
      requestId: latestEntry.requestId,
      sampleMessage: redactSensitiveDiagnostics(latestEntry.message || '')?.slice(0, 3500) || '',
      errorSignature: classification.errorSignature,
    }

    if (dryRun) {
      continue
    }

    const upsert = await upsertOpsIncident({
      fingerprint: classification.fingerprint,
      source: 'vercel_log_drain',
      severity: classification.severity,
      title: classification.title,
      summary: classification.summary,
      suggestedAction: classification.suggestedAction,
      incrementBy: count,
      metadata,
      escalateImmediately: classification.escalateImmediately,
      spikeThreshold,
      now,
    })

    incidentIds.push(upsert.incident.id)

    if (upsert.shouldEscalateNow) {
      const outcome = await sendOpsIncidentEscalation(upsert.incident)
      if (outcome.sent) {
        escalated += 1
        await markIncidentEscalated(upsert.incident.fingerprint, now)
      }
    }
  }

  if (!dryRun) {
    const state = await loadOpsMonitorState()
    state.logDrainStats = {
      lastReceivedAt: now.toISOString(),
      totalLogsProcessed: (state.logDrainStats?.totalLogsProcessed || 0) + entries.length,
      totalIncidentsMatched: (state.logDrainStats?.totalIncidentsMatched || 0) + matched,
      totalEscalationsSent: (state.logDrainStats?.totalEscalationsSent || 0) + escalated,
    }
    await saveOpsMonitorState(state)
  }

  return {
    received: entries.length,
    matched,
    uniqueIncidents: grouped.size,
    escalated,
    incidentIds,
  }
}

/**
 * Scheduled 15-minute scan:
 * 1) Polls support@sceneflowai.studio via Gmail API (Inbox + VIP Spam rescue)
 * 2) Scans internal Postgres `provider_api_runs` + open in-app support tickets
 * 3) Escalates any new P0/P1 incidents to brian@sceneflowai.studio immediately
 */
export async function runOpsMonitorScan(options?: {
  now?: Date
  dryRun?: boolean
  useAiTriage?: boolean
  skipDatabase?: boolean
}): Promise<OpsMonitorScanSummary> {
  const now = options?.now ?? new Date()
  const dryRun = options?.dryRun === true
  const errors: string[] = []

  const state = await loadOpsMonitorState()
  const processedSet = new Set(state.processedGmailIds || [])

  let emailsScanned = 0
  let emailsMatched = 0
  let emailsEscalated = 0
  let emailScanSkippedReason: string | undefined

  // 1. Scan support@sceneflowai.studio via Gmail API
  try {
    const fetchResult = await fetchUnprocessedSupportEmails({
      alreadyProcessedIds: processedSet,
    })

    if (!fetchResult.configured) {
      emailScanSkippedReason = fetchResult.skippedReason
    } else {
      for (const email of fetchResult.emails) {
        emailsScanned += 1
        const triage = await triageSupportEmail(email, { useAi: options?.useAiTriage })
        processedSet.add(email.gmailMessageId)

        if (triage.severity === 'noise') {
          continue
        }

        emailsMatched += 1
        const { email: fromEmail, domain: fromDomain } = parseEmailAddress(email.from)
        const fingerprint = computeIncidentFingerprint([
          'support_email',
          email.gmailThreadId || email.gmailMessageId,
          email.gmailMessageId,
        ])

        const metadata: SupportEmailMetadata = {
          gmailMessageId: email.gmailMessageId,
          gmailThreadId: email.gmailThreadId,
          from: email.from,
          fromEmail,
          fromDomain,
          to: email.to,
          subject: email.subject,
          receivedAt: email.receivedAt,
          snippet: email.snippet,
          bodyExcerpt: email.bodyText.slice(0, 2500),
          inSpam: email.inSpam,
          vipMatch: triage.vipMatch,
          category: triage.category,
          replyDraft: triage.replyDraft,
          triageMethod: triage.triageMethod,
        }

        if (dryRun) {
          continue
        }

        const upsert = await upsertOpsIncident({
          fingerprint,
          source: 'support_email',
          severity: triage.severity,
          title: triage.title,
          summary: triage.summary,
          suggestedAction: triage.suggestedAction,
          metadata,
          escalateImmediately: triage.severity === 'P0' || triage.severity === 'P1',
          now,
        })

        if (upsert.shouldEscalateNow) {
          const outcome = await sendOpsIncidentEscalation(upsert.incident)
          if (outcome.sent) {
            emailsEscalated += 1
            await markIncidentEscalated(upsert.incident.fingerprint, now)
          }
        }
      }

      if (!dryRun) {
        state.lastEmailScanAt = now.toISOString()
        state.lastEmailScanError = undefined
        state.processedGmailIds = [...processedSet]
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    errors.push(`gmail_scan_failed: ${message}`)
    if (!dryRun) {
      state.lastEmailScanAt = now.toISOString()
      state.lastEmailScanError = message.slice(0, 400)
    }
  }

  // 2. Scan internal Postgres provider_api_runs + open Support Tickets
  const health = await scanInternalPlatformHealth({
    now,
    skipDatabase: options?.skipDatabase,
  })
  errors.push(...health.errors)

  let healthEscalated = 0
  for (const finding of health.findings) {
    if (dryRun) continue
    const upsert = await upsertOpsIncident({
      fingerprint: finding.fingerprint,
      source: finding.source,
      severity: finding.severity,
      title: finding.title,
      summary: finding.summary,
      suggestedAction: finding.suggestedAction,
      metadata: finding.metadata,
      escalateImmediately: finding.escalateImmediately,
      now,
    })

    if (upsert.shouldEscalateNow) {
      const outcome = await sendOpsIncidentEscalation(upsert.incident)
      if (outcome.sent) {
        healthEscalated += 1
        await markIncidentEscalated(upsert.incident.fingerprint, now)
      }
    }
  }

  if (!dryRun) {
    state.lastHealthScanAt = now.toISOString()
    await saveOpsMonitorState(state)
  }

  return {
    ranAt: now.toISOString(),
    dryRun,
    emailsScanned,
    emailsMatched,
    emailsEscalated,
    emailScanSkippedReason,
    healthChecksFailed: health.findings.length,
    healthEscalated,
    openSupportTickets: health.openSupportTickets.length,
    staleSupportTickets: health.staleSupportTicketsCount,
    errors,
  }
}

/**
 * Daily Digest runner:
 * Collects open P0/P1 incidents, newly queued P2 support emails, un-escalated
 * minor runtime warnings, and open in-app creator tickets, and emails one clean
 * daily briefing to brian@sceneflowai.studio.
 */
export async function runOpsDailyDigest(options?: {
  now?: Date
  dryRun?: boolean
  force?: boolean
  runScanFirst?: boolean
  skipDatabase?: boolean
}): Promise<OpsDigestResult> {
  const now = options?.now ?? new Date()
  const dryRun = options?.dryRun === true
  const recipients = getOpsEscalationRecipients()

  if (options?.runScanFirst !== false) {
    await runOpsMonitorScan({
      now,
      dryRun,
      skipDatabase: options?.skipDatabase,
    })
  }

  const [openIncidents, health] = await Promise.all([
    listOpsIncidents({ limit: 200, status: 'open' }),
    scanInternalPlatformHealth({ now, skipDatabase: true }),
  ])

  const openCriticalOrHigh = openIncidents.filter(
    (item) => (item.severity === 'P0' || item.severity === 'P1') && item.escalationCount > 0
  )

  const newP2SupportEmails = openIncidents.filter(
    (item) =>
      item.source === 'support_email' &&
      item.severity === 'P2' &&
      !item.includedInDigestAt
  )

  const newP2RuntimeOrProvider = openIncidents.filter(
    (item) =>
      item.source !== 'support_email' &&
      !item.includedInDigestAt &&
      (item.severity === 'P2' || (item.severity === 'P1' && item.escalationCount === 0))
  )

  const openSupportTickets = health.openSupportTickets
  const totalItems =
    openCriticalOrHigh.length +
    newP2SupportEmails.length +
    newP2RuntimeOrProvider.length +
    openSupportTickets.length

  const counts = {
    openCriticalOrHigh: openCriticalOrHigh.length,
    newP2SupportEmails: newP2SupportEmails.length,
    newP2RuntimeOrProvider: newP2RuntimeOrProvider.length,
    openSupportTickets: openSupportTickets.length,
  }

  if (totalItems === 0 && !options?.force && !shouldSendEmptyDigestHeartbeat()) {
    return {
      ranAt: now.toISOString(),
      dryRun,
      sent: false,
      skippedReason: 'no_items_to_report',
      recipients,
      counts,
    }
  }

  if (dryRun) {
    return {
      ranAt: now.toISOString(),
      dryRun,
      sent: false,
      skippedReason: 'dry_run',
      recipients,
      counts,
    }
  }

  const emailOutcome = await sendOpsDailyDigestEmail({
    generatedAt: now.toISOString(),
    openCriticalOrHigh,
    newP2SupportEmails,
    newP2RuntimeOrProvider,
    openSupportTickets,
  })

  if (emailOutcome.sent) {
    const digestedFingerprints = [
      ...newP2SupportEmails.map((i) => i.fingerprint),
      ...newP2RuntimeOrProvider.map((i) => i.fingerprint),
    ]
    if (digestedFingerprints.length > 0) {
      await markIncidentsIncludedInDigest(digestedFingerprints, now)
    }
    const state = await loadOpsMonitorState()
    state.lastDigestSentAt = now.toISOString()
    await saveOpsMonitorState(state)
  }

  return {
    ranAt: now.toISOString(),
    dryRun,
    sent: emailOutcome.sent,
    skippedReason: emailOutcome.error,
    recipients,
    counts,
  }
}

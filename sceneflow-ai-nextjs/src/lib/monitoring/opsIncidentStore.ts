import crypto from 'crypto'
import { list, put } from '@vercel/blob'
import {
  fetchPrivateBlobJson,
  getPrivateBlobToken,
  hasPrivateBlobToken,
} from '@/lib/storage/privateBlob'
import { getOpsCooldownMinutes } from './opsMonitorConfig'
import type {
  OpsIncident,
  OpsIncidentMetadata,
  OpsIncidentSource,
  OpsIncidentStatus,
  OpsMonitorState,
  OpsSeverity,
} from './types'

export const OPS_MONITOR_BLOB_PREFIX = 'ops-monitor/'
export const OPS_MONITOR_STATE_PATH = 'ops-monitor/state.json'
export const OPS_INCIDENT_BLOB_PREFIX = 'ops-monitor/incidents/'

const MAX_PROCESSED_GMAIL_IDS = 500

const SEVERITY_RANK: Record<Exclude<OpsSeverity, 'noise'>, number> = {
  P0: 3,
  P1: 2,
  P2: 1,
}

const memoryIncidents = new Map<string, OpsIncident>()
let memoryState: OpsMonitorState | null = null

export function resetOpsMonitorMemoryStoreForTests(): void {
  memoryIncidents.clear()
  memoryState = null
}

function defaultState(nowIso = new Date().toISOString()): OpsMonitorState {
  return {
    updatedAt: nowIso,
    processedGmailIds: [],
    logDrainStats: {
      totalLogsProcessed: 0,
      totalIncidentsMatched: 0,
      totalEscalationsSent: 0,
    },
  }
}

export function computeIncidentFingerprint(parts: Array<string | number | undefined | null>): string {
  const normalized = parts
    .map((p) => String(p ?? '').trim().toLowerCase())
    .join('|')
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 24)
}

export function generateOpsIncidentId(now = new Date()): string {
  const yy = String(now.getUTCFullYear()).slice(-2)
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(now.getUTCDate()).padStart(2, '0')
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase()
  return `OPS-${yy}${mm}${dd}-${suffix}`
}

export function incidentBlobPath(fingerprint: string): string {
  const safe = fingerprint.replace(/[^A-Za-z0-9_-]/g, '')
  return `${OPS_INCIDENT_BLOB_PREFIX}${safe}.json`
}

export async function loadOpsMonitorState(): Promise<OpsMonitorState> {
  if (hasPrivateBlobToken()) {
    try {
      const listing = await list({
        prefix: OPS_MONITOR_STATE_PATH,
        limit: 1,
        token: getPrivateBlobToken(),
      })
      const blob =
        listing.blobs.find((item) => item.pathname === OPS_MONITOR_STATE_PATH) ||
        listing.blobs[0]
      if (blob?.url) {
        const stored = await fetchPrivateBlobJson<OpsMonitorState>(blob.url)
        if (stored && Array.isArray(stored.processedGmailIds)) {
          memoryState = stored
          return stored
        }
      }
    } catch (err) {
      console.warn('[OpsMonitor] Failed to load state from private blob:', err)
    }
  }
  return memoryState ?? defaultState()
}

export async function saveOpsMonitorState(state: OpsMonitorState): Promise<void> {
  const bounded: OpsMonitorState = {
    ...state,
    updatedAt: new Date().toISOString(),
    processedGmailIds: state.processedGmailIds.slice(-MAX_PROCESSED_GMAIL_IDS),
  }
  memoryState = bounded
  if (!hasPrivateBlobToken()) return
  await put(OPS_MONITOR_STATE_PATH, JSON.stringify(bounded, null, 2), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json; charset=utf-8',
    token: getPrivateBlobToken(),
  })
}

export async function readOpsIncidentByFingerprint(
  fingerprint: string
): Promise<OpsIncident | null> {
  if (hasPrivateBlobToken()) {
    try {
      const path = incidentBlobPath(fingerprint)
      const listing = await list({
        prefix: path,
        limit: 1,
        token: getPrivateBlobToken(),
      })
      const blob = listing.blobs.find((item) => item.pathname === path) || listing.blobs[0]
      if (blob?.url) {
        const stored = await fetchPrivateBlobJson<OpsIncident>(blob.url)
        if (stored?.fingerprint) {
          memoryIncidents.set(stored.fingerprint, stored)
          return stored
        }
      }
    } catch (err) {
      console.warn('[OpsMonitor] Failed to read incident from blob:', err)
    }
  }
  return memoryIncidents.get(fingerprint) ?? null
}

export async function saveOpsIncident(incident: OpsIncident): Promise<void> {
  memoryIncidents.set(incident.fingerprint, incident)
  if (!hasPrivateBlobToken()) return
  await put(incidentBlobPath(incident.fingerprint), JSON.stringify(incident, null, 2), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json; charset=utf-8',
    token: getPrivateBlobToken(),
  })
}

export async function listOpsIncidents(options?: {
  limit?: number
  status?: OpsIncidentStatus | 'all'
  source?: OpsIncidentSource | 'all'
}): Promise<OpsIncident[]> {
  const limit = Math.min(Math.max(options?.limit ?? 100, 1), 200)
  let records: OpsIncident[] = []

  if (hasPrivateBlobToken()) {
    const listing = await list({
      prefix: OPS_INCIDENT_BLOB_PREFIX,
      limit: 200,
      token: getPrivateBlobToken(),
    })
    const sortedBlobs = [...listing.blobs].sort(
      (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
    )
    const fetched = await Promise.all(
      sortedBlobs.slice(0, 150).map((blob) =>
        fetchPrivateBlobJson<OpsIncident>(blob.url).catch(() => null)
      )
    )
    records = fetched.filter((item): item is OpsIncident => Boolean(item?.fingerprint))
  } else {
    records = [...memoryIncidents.values()]
  }

  return records
    .filter((item) => {
      if (options?.status && options.status !== 'all' && item.status !== options.status) {
        return false
      }
      if (options?.source && options.source !== 'all' && item.source !== options.source) {
        return false
      }
      return true
    })
    .sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt))
    .slice(0, limit)
}

export interface UpsertIncidentInput {
  fingerprint: string
  source: OpsIncidentSource
  severity: Exclude<OpsSeverity, 'noise'>
  title: string
  summary: string
  suggestedAction?: string
  incrementBy?: number
  metadata: OpsIncidentMetadata
  escalateImmediately?: boolean
  spikeThreshold?: number
  now?: Date
}

export interface UpsertIncidentResult {
  incident: OpsIncident
  isNew: boolean
  shouldEscalateNow: boolean
  escalationReason?: string
}

/**
 * Determine if an incident should trigger an immediate email escalation to brian@sceneflowai.studio
 * respecting muted state, severity rules, spike thresholds, and anti-fatigue cooldowns.
 */
export function evaluateEscalationEligibility(
  incident: OpsIncident,
  options: {
    isNew: boolean
    escalateImmediately?: boolean
    spikeThreshold?: number
    upgradedSeverity?: boolean
    now: Date
  }
): { shouldEscalate: boolean; reason?: string } {
  if (incident.status === 'muted') {
    return { shouldEscalate: false, reason: 'incident_muted' }
  }

  // P2 items never interrupt immediately — they roll into the Daily Digest
  if (incident.severity === 'P2') {
    return { shouldEscalate: false, reason: 'queued_for_daily_digest' }
  }

  // If a spike threshold applies (e.g., non-critical runtime 5xx needs >=3 occurrences),
  // suppress immediate alert until the threshold is crossed.
  if (
    !options.escalateImmediately &&
    typeof options.spikeThreshold === 'number' &&
    incident.occurrences < options.spikeThreshold
  ) {
    return {
      shouldEscalate: false,
      reason: `below_spike_threshold (${incident.occurrences}/${options.spikeThreshold})`,
    }
  }

  // First escalation ever
  if (!incident.lastEscalatedAt) {
    return {
      shouldEscalate: true,
      reason: options.isNew ? 'new_high_severity_incident' : 'crossed_spike_threshold',
    }
  }

  // Severity upgraded from P1 -> P0 bypasses cooldown
  if (options.upgradedSeverity && incident.severity === 'P0') {
    return { shouldEscalate: true, reason: 'upgraded_to_p0' }
  }

  // Otherwise enforce per-severity cooldown window
  const cooldownMinutes = getOpsCooldownMinutes(incident.severity)
  const elapsedMs = options.now.getTime() - Date.parse(incident.lastEscalatedAt)
  if (elapsedMs >= cooldownMinutes * 60_000) {
    return {
      shouldEscalate: true,
      reason: `cooldown_elapsed (${cooldownMinutes}m)`,
    }
  }

  return { shouldEscalate: false, reason: 'within_cooldown' }
}

export async function upsertOpsIncident(
  input: UpsertIncidentInput
): Promise<UpsertIncidentResult> {
  const now = input.now ?? new Date()
  const nowIso = now.toISOString()
  const increment = Math.max(1, input.incrementBy ?? 1)
  const existing = await readOpsIncidentByFingerprint(input.fingerprint)

  if (!existing) {
    const incident: OpsIncident = {
      id: generateOpsIncidentId(now),
      fingerprint: input.fingerprint,
      source: input.source,
      severity: input.severity,
      status: 'open',
      title: input.title.slice(0, 220),
      summary: input.summary.slice(0, 2000),
      suggestedAction: input.suggestedAction?.slice(0, 1500),
      occurrences: increment,
      firstSeenAt: nowIso,
      lastSeenAt: nowIso,
      escalationCount: 0,
      metadata: input.metadata,
    }
    await saveOpsIncident(incident)
    const decision = evaluateEscalationEligibility(incident, {
      isNew: true,
      escalateImmediately: input.escalateImmediately,
      spikeThreshold: input.spikeThreshold,
      now,
    })
    return {
      incident,
      isNew: true,
      shouldEscalateNow: decision.shouldEscalate,
      escalationReason: decision.reason,
    }
  }

  const prevRank = SEVERITY_RANK[existing.severity]
  const nextRank = SEVERITY_RANK[input.severity]
  const upgradedSeverity = nextRank > prevRank
  const effectiveSeverity = upgradedSeverity ? input.severity : existing.severity

  // Reopen resolved incidents if they recur (keep muted incidents muted!)
  const nextStatus: OpsIncidentStatus =
    existing.status === 'muted'
      ? 'muted'
      : existing.status === 'resolved'
        ? 'open'
        : existing.status

  const updated: OpsIncident = {
    ...existing,
    severity: effectiveSeverity,
    status: nextStatus,
    title: input.title.slice(0, 220) || existing.title,
    summary: input.summary.slice(0, 2000) || existing.summary,
    suggestedAction: input.suggestedAction?.slice(0, 1500) ?? existing.suggestedAction,
    occurrences: existing.occurrences + increment,
    lastSeenAt: nowIso,
    metadata: { ...existing.metadata, ...input.metadata },
    ...(nextStatus === 'open' && existing.status === 'resolved'
      ? { resolvedAt: undefined, resolvedBy: undefined }
      : {}),
  }

  await saveOpsIncident(updated)
  const decision = evaluateEscalationEligibility(updated, {
    isNew: false,
    escalateImmediately: input.escalateImmediately,
    spikeThreshold: input.spikeThreshold,
    upgradedSeverity,
    now,
  })

  return {
    incident: updated,
    isNew: false,
    shouldEscalateNow: decision.shouldEscalate,
    escalationReason: decision.reason,
  }
}

export async function markIncidentEscalated(
  fingerprint: string,
  now = new Date()
): Promise<OpsIncident | null> {
  const existing = await readOpsIncidentByFingerprint(fingerprint)
  if (!existing) return null
  const updated: OpsIncident = {
    ...existing,
    lastEscalatedAt: now.toISOString(),
    escalationCount: (existing.escalationCount || 0) + 1,
  }
  await saveOpsIncident(updated)
  return updated
}

export async function markIncidentsIncludedInDigest(
  fingerprints: string[],
  now = new Date()
): Promise<void> {
  const nowIso = now.toISOString()
  await Promise.all(
    fingerprints.map(async (fp) => {
      const existing = await readOpsIncidentByFingerprint(fp)
      if (!existing) return
      await saveOpsIncident({
        ...existing,
        includedInDigestAt: nowIso,
      })
    })
  )
}

export async function updateOpsIncidentStatus(
  idOrFingerprint: string,
  status: OpsIncidentStatus,
  actorEmail?: string,
  note?: string
): Promise<OpsIncident | null> {
  let target = await readOpsIncidentByFingerprint(idOrFingerprint)
  if (!target) {
    const all = await listOpsIncidents({ limit: 200, status: 'all' })
    target = all.find((item) => item.id === idOrFingerprint || item.fingerprint === idOrFingerprint) ?? null
  }
  if (!target) return null

  const nowIso = new Date().toISOString()
  const updated: OpsIncident = {
    ...target,
    status,
    note: note?.trim().slice(0, 1500) ?? target.note,
    resolvedAt: status === 'resolved' ? nowIso : undefined,
    resolvedBy: status === 'resolved' ? actorEmail : undefined,
  }
  await saveOpsIncident(updated)
  return updated
}

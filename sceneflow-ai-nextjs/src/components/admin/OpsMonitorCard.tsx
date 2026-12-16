'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  BellOff,
  CheckCircle2,
  Loader2,
  Mail,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import type {
  OpsIncident,
  OpsIncidentStatus,
  OpsMonitorIntegrationStatus,
  OpsMonitorState,
  SupportEmailMetadata,
  VercelLogMetadata,
} from '@/lib/monitoring/types'

const SOURCE_LABELS: Record<OpsIncident['source'], string> = {
  support_email: 'Support Email',
  vercel_log_drain: 'Vercel Runtime',
  provider_db: 'Provider / DB',
  support_ticket: 'Ticket SLA',
}

function severityBadgeClass(severity: OpsIncident['severity']): string {
  if (severity === 'P0') {
    return 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
  }
  if (severity === 'P1') {
    return 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
  }
  return 'bg-sky-500/20 text-sky-200 border border-sky-500/30'
}

function StatusPill({ label, active, detail }: { label: string; active: boolean; detail?: string }) {
  return (
    <span
      title={detail}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
        active
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-emerald-400' : 'bg-amber-400'}`}
      />
      {label}
    </span>
  )
}

export function OpsMonitorCard() {
  const [incidents, setIncidents] = useState<OpsIncident[]>([])
  const [integrations, setIntegrations] = useState<OpsMonitorIntegrationStatus | null>(null)
  const [state, setState] = useState<OpsMonitorState | null>(null)
  const [loading, setLoading] = useState(true)
  const [runningAction, setRunningAction] = useState<string | null>(null)
  const [updatingKey, setUpdatingKey] = useState<string | null>(null)
  const [filter, setFilter] = useState<'open' | 'resolved' | 'muted' | 'all'>('open')

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/ops-monitor?limit=100', { cache: 'no-store' })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.success) {
        setIncidents(Array.isArray(data.incidents) ? data.incidents : [])
        setIntegrations(data.integrations || null)
        setState(data.state || null)
      }
    } catch {
      toast.error('Failed to load Ops & Support Monitor status')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const triggerAction = async (action: 'scan' | 'digest' | 'test-alert') => {
    setRunningAction(action)
    try {
      const res = await fetch('/api/admin/ops-monitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, force: true }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Action ${action} failed`)
      }

      if (action === 'scan') {
        const s = data.summary
        toast.success(
          `Scan complete: ${s?.emailsScanned ?? 0} email(s) scanned, ${(s?.emailsEscalated ?? 0) + (s?.healthEscalated ?? 0)} escalation(s) sent`
        )
      } else if (action === 'digest') {
        toast.success(
          data.digest?.sent
            ? `Daily digest emailed to ${(data.digest.recipients || []).join(', ')}`
            : `Digest skipped: ${data.digest?.skippedReason || 'no items'}`
        )
      } else {
        toast.success(
          `Test alert sent to ${(data.outcome?.recipients || []).join(', ')}`
        )
      }
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Ops action failed')
    } finally {
      setRunningAction(null)
    }
  }

  const updateIncident = async (incident: OpsIncident, status: OpsIncidentStatus) => {
    setUpdatingKey(incident.fingerprint)
    try {
      const res = await fetch('/api/admin/ops-monitor', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fingerprint: incident.fingerprint, status }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update incident')
      }
      setIncidents((prev) =>
        prev.map((item) => (item.fingerprint === incident.fingerprint ? data.incident : item))
      )
      toast.success(`Incident ${incident.id} marked ${status}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed')
    } finally {
      setUpdatingKey(null)
    }
  }

  const openCount = incidents.filter((i) => i.status === 'open' || i.status === 'acknowledged').length
  const p0Count = incidents.filter(
    (i) => (i.status === 'open' || i.status === 'acknowledged') && i.severity === 'P0'
  ).length
  const filtered = incidents.filter((i) => {
    if (filter === 'all') return true
    if (filter === 'open') return i.status === 'open' || i.status === 'acknowledged'
    return i.status === filter
  })

  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900/70 p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="h-5 w-5 text-cyan-400 mt-0.5" />
          <div>
            <h3 className="text-lg font-semibold text-white flex flex-wrap items-center gap-2">
              Support Email &amp; Runtime Ops Monitor
              {p0Count > 0 && (
                <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-xs font-medium text-rose-200">
                  {p0Count} P0 critical
                </span>
              )}
              {openCount > 0 && (
                <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-xs font-medium text-amber-200">
                  {openCount} open
                </span>
              )}
            </h3>
            <p className="text-xs text-gray-400">
              Scans <span className="font-mono text-gray-300">{integrations?.gmailMailbox || 'support@sceneflowai.studio'}</span> (Inbox + VIP Spam rescue), Vercel Log Drain errors, and Provider DB spikes — escalating P0/P1 immediately and P2 in a daily digest to{' '}
              <span className="font-mono text-cyan-300">
                {integrations?.escalationRecipients?.join(', ') || 'brian@sceneflowai.studio'}
              </span>
              .
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void triggerAction('scan')}
            disabled={runningAction !== null}
          >
            {runningAction === 'scan' ? (
              <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 mr-1" />
            )}
            Scan Now
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void triggerAction('digest')}
            disabled={runningAction !== null}
          >
            {runningAction === 'digest' ? (
              <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5 mr-1" />
            )}
            Send Digest
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void triggerAction('test-alert')}
            disabled={runningAction !== null}
          >
            {runningAction === 'test-alert' ? (
              <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
            ) : (
              <Mail className="h-3.5 w-3.5 mr-1" />
            )}
            Test Alert
          </Button>
          <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {integrations && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <StatusPill
            label={`Gmail: ${integrations.gmailConfigured ? integrations.gmailAuthMode : 'Not Configured'}`}
            active={integrations.gmailConfigured}
            detail="Set SUPPORT_GMAIL_REFRESH_TOKEN or SUPPORT_GMAIL_SERVICE_ACCOUNT_JSON"
          />
          <StatusPill
            label={`Log Drain: ${integrations.logDrainSecretConfigured ? 'Armed' : 'Missing Secret'}`}
            active={integrations.logDrainSecretConfigured}
            detail="Set VERCEL_LOG_DRAIN_SECRET & VERCEL_LOG_DRAIN_VERIFY_CODE"
          />
          <StatusPill
            label={`Resend: ${integrations.resendConfigured ? 'Ready' : 'Missing Key'}`}
            active={integrations.resendConfigured}
          />
          <StatusPill
            label={`AI Triage: ${integrations.aiTriageEnabled ? 'Gemini Flash' : 'Rules Only'}`}
            active={integrations.aiTriageEnabled}
          />
          <StatusPill
            label={`State Store: ${integrations.privateBlobConfigured ? 'Vercel Blob' : 'Memory'}`}
            active={integrations.privateBlobConfigured}
          />
        </div>
      )}

      {state && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg border border-gray-800 bg-gray-950/60 p-3 text-xs text-gray-400">
          <div>
            <span className="text-gray-500">Last Email/Health Scan:</span>{' '}
            <span className="text-gray-200">
              {state.lastHealthScanAt ? new Date(state.lastHealthScanAt).toLocaleString() : 'Never'}
            </span>
            {state.lastEmailScanError && (
              <p className="text-[11px] text-rose-300 mt-0.5 truncate" title={state.lastEmailScanError}>
                Gmail error: {state.lastEmailScanError}
              </p>
            )}
          </div>
          <div>
            <span className="text-gray-500">Log Drain Received:</span>{' '}
            <span className="text-gray-200">
              {state.logDrainStats?.totalLogsProcessed ?? 0} logs ({state.logDrainStats?.totalEscalationsSent ?? 0} alerts)
            </span>
          </div>
          <div>
            <span className="text-gray-500">Last Daily Digest:</span>{' '}
            <span className="text-gray-200">
              {state.lastDigestSentAt ? new Date(state.lastDigestSentAt).toLocaleString() : 'Never'}
            </span>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex rounded-lg border border-gray-700 overflow-hidden text-xs">
          {(['open', 'resolved', 'muted', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-2.5 py-1 capitalize transition-colors ${
                filter === tab
                  ? 'bg-cyan-600/30 text-cyan-200 font-medium'
                  : 'bg-gray-800/60 text-gray-400 hover:text-gray-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-gray-500">
          Showing {filtered.length} of {incidents.length} tracked incident(s)
        </span>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-sm text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading ops incidents…
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex items-center gap-2 py-4 text-sm text-gray-500">
          <Activity className="h-4 w-4 text-emerald-400" />
          No {filter === 'all' ? '' : filter} ops incidents recorded yet.
        </div>
      ) : (
        <div className="space-y-3 max-h-[30rem] overflow-y-auto pr-1">
          {filtered.map((incident) => {
            const emailMeta =
              incident.source === 'support_email'
                ? (incident.metadata as SupportEmailMetadata)
                : null
            const logMeta =
              incident.source === 'vercel_log_drain'
                ? (incident.metadata as VercelLogMetadata)
                : null

            return (
              <div
                key={incident.fingerprint}
                className="rounded-lg border border-gray-800 bg-gray-950/70 p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${severityBadgeClass(incident.severity)}`}
                    >
                      {incident.severity}
                    </span>
                    <span className="font-mono text-xs text-cyan-300">{incident.id}</span>
                    <span className="rounded bg-gray-800 px-1.5 py-0.5 text-[10px] text-gray-300">
                      {SOURCE_LABELS[incident.source]}
                    </span>
                    {incident.occurrences > 1 && (
                      <span className="rounded bg-purple-500/20 border border-purple-500/30 px-1.5 py-0.5 text-[10px] text-purple-200">
                        {incident.occurrences}x
                      </span>
                    )}
                    {emailMeta?.inSpam && (
                      <span className="rounded bg-rose-500/20 border border-rose-500/30 px-1.5 py-0.5 text-[10px] text-rose-200">
                        Rescued from Spam
                      </span>
                    )}
                    <span className="text-xs text-gray-500">
                      {new Date(incident.lastSeenAt).toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {emailMeta?.fromEmail && (
                      <a
                        href={`mailto:${emailMeta.fromEmail}?subject=${encodeURIComponent(`Re: ${emailMeta.subject}`)}`}
                        className="inline-flex items-center gap-1 rounded border border-gray-700 px-2 py-1 text-[11px] text-gray-300 hover:bg-gray-800"
                      >
                        <Mail className="h-3 w-3" />
                        Reply
                      </a>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-[11px]"
                      disabled={updatingKey === incident.fingerprint}
                      onClick={() =>
                        void updateIncident(
                          incident,
                          incident.status === 'resolved' ? 'open' : 'resolved'
                        )
                      }
                    >
                      <CheckCircle2 className="h-3 w-3 mr-1" />
                      {incident.status === 'resolved' ? 'Reopen' : 'Resolve'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-[11px]"
                      disabled={updatingKey === incident.fingerprint}
                      onClick={() =>
                        void updateIncident(
                          incident,
                          incident.status === 'muted' ? 'open' : 'muted'
                        )
                      }
                    >
                      <BellOff className="h-3 w-3 mr-1" />
                      {incident.status === 'muted' ? 'Unmute' : 'Mute'}
                    </Button>
                  </div>
                </div>

                <p className="text-xs font-medium text-gray-100">{incident.title}</p>
                <p className="text-xs text-gray-400">{incident.summary}</p>

                {emailMeta?.replyDraft && (
                  <details className="rounded border border-emerald-500/20 bg-emerald-950/20 px-2.5 py-1.5">
                    <summary className="cursor-pointer text-[11px] text-emerald-300 flex items-center gap-1">
                      <Sparkles className="h-3 w-3" />
                      AI Suggested Reply Draft
                    </summary>
                    <pre className="mt-2 whitespace-pre-wrap text-[11px] text-emerald-100 font-sans">
                      {emailMeta.replyDraft}
                    </pre>
                  </details>
                )}

                {logMeta?.sampleMessage && (
                  <details className="rounded border border-gray-800 bg-black/40 px-2.5 py-1.5">
                    <summary className="cursor-pointer text-[11px] text-gray-400 hover:text-gray-200">
                      Show redacted Vercel runtime log ({logMeta.path})
                    </summary>
                    <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-[10px] text-rose-200/90 font-mono">
                      {logMeta.sampleMessage}
                    </pre>
                  </details>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default OpsMonitorCard

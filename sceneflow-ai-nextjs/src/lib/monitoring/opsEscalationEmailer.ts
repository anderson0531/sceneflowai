import { escapeHtml } from '@/lib/email/officialEmail'
import { getAppBaseUrl, getResendFromEmail, sendEmail } from '@/lib/email/resendClient'
import type { GenerationErrorSupportReport } from '@/lib/support/generationErrorReport'
import {
  OPS_MONITOR_EMAIL_HEADER,
  getOpsEscalationRecipients,
} from './opsMonitorConfig'
import type {
  OpsIncident,
  ProviderHealthMetadata,
  SupportEmailMetadata,
  VercelLogMetadata,
} from './types'

const SOURCE_LABELS: Record<OpsIncident['source'], string> = {
  support_email: 'Support Email',
  vercel_log_drain: 'Vercel Runtime',
  provider_db: 'Provider / DB Health',
  support_ticket: 'Support Ticket SLA',
}

function severityStyles(severity: OpsIncident['severity']): {
  badgeBg: string
  badgeText: string
  border: string
  label: string
} {
  if (severity === 'P0') {
    return {
      badgeBg: '#7f1d1d',
      badgeText: '#fecaca',
      border: '#ef4444',
      label: 'P0 CRITICAL',
    }
  }
  if (severity === 'P1') {
    return {
      badgeBg: '#78350f',
      badgeText: '#fde68a',
      border: '#f59e0b',
      label: 'P1 HIGH',
    }
  }
  return {
    badgeBg: '#1e3a5f',
    badgeText: '#bae6fd',
    border: '#38bdf8',
    label: 'P2 DIGEST',
  }
}

export function buildOpsIncidentAlertEmail(incident: OpsIncident): {
  subject: string
  html: string
  text: string
  replyTo?: string
} {
  const style = severityStyles(incident.severity)
  const sourceLabel = SOURCE_LABELS[incident.source] || incident.source
  const adminUrl = `${getAppBaseUrl()}/dashboard/settings/admin`
  const subject = `[${style.label}] [${sourceLabel}] ${incident.title}`

  const rows: Array<[string, string | undefined]> = [
    ['Incident ID', incident.id],
    ['Severity', style.label],
    ['Source', sourceLabel],
    ['Occurrences', String(incident.occurrences)],
    ['First Seen (UTC)', incident.firstSeenAt],
    ['Last Seen (UTC)', incident.lastSeenAt],
  ]

  let replyTo: string | undefined
  let extraBlockHtml = ''
  let extraBlockText: string[] = []

  if (incident.source === 'support_email') {
    const meta = incident.metadata as SupportEmailMetadata
    replyTo = meta.fromEmail || undefined
    rows.push(
      ['From', meta.from],
      ['Subject', meta.subject],
      ['VIP Match', meta.vipMatch || undefined],
      ['Found In Spam', meta.inSpam ? 'YES — rescued from Spam folder' : undefined],
      ['Category', meta.category],
      ['Triage Engine', meta.triageMethod]
    )
    if (meta.bodyExcerpt || meta.snippet) {
      const excerpt = (meta.bodyExcerpt || meta.snippet).slice(0, 2500)
      extraBlockHtml += `<p style="margin:12px 0 6px;font-size:12px;font-weight:600;color:#94a3b8;">Message Excerpt</p><pre style="margin:0 0 14px;padding:12px;background:#020617;border:1px solid #1e293b;border-radius:8px;color:#e2e8f0;font-size:12px;white-space:pre-wrap;word-break:break-word;">${escapeHtml(excerpt)}</pre>`
      extraBlockText.push('--- Message Excerpt ---', excerpt, '')
    }
    if (meta.replyDraft) {
      extraBlockHtml += `<p style="margin:12px 0 6px;font-size:12px;font-weight:600;color:#6ee7b7;">Suggested Reply Draft</p><pre style="margin:0 0 14px;padding:12px;background:#022c22;border:1px solid #065f46;border-radius:8px;color:#d1fae5;font-size:12px;white-space:pre-wrap;word-break:break-word;">${escapeHtml(meta.replyDraft)}</pre>`
      extraBlockText.push('--- Suggested Reply Draft ---', meta.replyDraft, '')
    }
  } else if (incident.source === 'vercel_log_drain') {
    const meta = incident.metadata as VercelLogMetadata
    rows.push(
      ['Route', [meta.method, meta.path].filter(Boolean).join(' ')],
      ['HTTP Status', meta.statusCode ? String(meta.statusCode) : undefined],
      ['Log Level', meta.level],
      ['Region', meta.region],
      ['Deployment ID', meta.deploymentId],
      ['Request ID', meta.requestId],
      ['Host', meta.host]
    )
    if (meta.sampleMessage) {
      const sample = meta.sampleMessage.slice(0, 3500)
      extraBlockHtml += `<p style="margin:12px 0 6px;font-size:12px;font-weight:600;color:#fca5a5;">Redacted Runtime Log</p><pre style="margin:0 0 14px;padding:12px;background:#020617;border:1px solid #7f1d1d;border-radius:8px;color:#fecaca;font-size:11px;white-space:pre-wrap;word-break:break-word;">${escapeHtml(sample)}</pre>`
      extraBlockText.push('--- Redacted Runtime Log ---', sample, '')
    }
  } else if (incident.source === 'provider_db') {
    const meta = incident.metadata as ProviderHealthMetadata
    rows.push(
      ['Provider', meta.provider],
      ['Route', meta.route],
      ['Model', meta.model],
      ['Error Code', meta.errorCode],
      ['Failures / Total', `${meta.failedCount + meta.timedOutCount} / ${meta.totalRuns} (${meta.failureRatePct}%)`],
      ['Rate Limited (429)', meta.rateLimitedCount ? String(meta.rateLimitedCount) : undefined],
      ['Window', `${meta.windowMinutes} min`]
    )
  }

  const rowsHtml = rows
    .filter(([, val]) => Boolean(val))
    .map(
      ([label, val]) =>
        `<tr><td style="padding:6px 10px;border-bottom:1px solid #1e293b;color:#94a3b8;font-size:12px;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 10px;border-bottom:1px solid #1e293b;color:#f8fafc;font-size:12px;word-break:break-word;">${escapeHtml(val || '')}</td></tr>`
    )
    .join('')

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px;background:#020617;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:680px;margin:0 auto;background:#0f172a;border:1px solid ${style.border};border-radius:12px;padding:24px;">
    <div style="margin:0 0 10px;">
      <span style="display:inline-block;padding:3px 8px;border-radius:6px;background:${style.badgeBg};color:${style.badgeText};font-size:11px;font-weight:700;letter-spacing:0.06em;">${escapeHtml(style.label)}</span>
      <span style="margin-left:8px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#22d3ee;">${escapeHtml(sourceLabel)}</span>
    </div>
    <h1 style="margin:0 0 12px;font-size:19px;line-height:26px;color:#f8fafc;">${escapeHtml(incident.title)}</h1>
    <p style="margin:0 0 14px;font-size:14px;line-height:21px;color:#cbd5e1;">${escapeHtml(incident.summary)}</p>
    ${
      incident.suggestedAction
        ? `<div style="margin:0 0 16px;padding:12px;border-radius:8px;background:#1e293b;border-left:3px solid #22d3ee;"><p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;color:#94a3b8;">Recommended Action</p><p style="margin:0;font-size:13px;color:#f8fafc;">${escapeHtml(incident.suggestedAction)}</p></div>`
        : ''
    }
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:14px;border:1px solid #1e293b;">
      ${rowsHtml}
    </table>
    ${extraBlockHtml}
    <p style="margin:16px 0 0;font-size:12px;color:#94a3b8;">
      <a href="${escapeHtml(adminUrl)}" style="color:#22d3ee;font-weight:600;">Open SceneFlow Ops Monitor (Resolve / Mute)</a>
      ${replyTo ? ` · Reply directly to this email to respond to <strong>${escapeHtml(replyTo)}</strong>.` : ''}
    </p>
  </div>
</body>
</html>`

  const text = [
    `[${style.label}] SceneFlow Ops Escalation — ${incident.id}`,
    incident.title,
    '',
    incident.summary,
    ...(incident.suggestedAction ? ['', `Recommended Action: ${incident.suggestedAction}`] : []),
    '',
    ...rows.filter(([, v]) => Boolean(v)).map(([k, v]) => `${k}: ${v}`),
    '',
    ...extraBlockText,
    `Admin Ops Monitor: ${adminUrl}`,
  ].join('\n')

  return { subject, html, text, replyTo }
}

export async function sendOpsIncidentEscalation(
  incident: OpsIncident
): Promise<{ sent: boolean; error?: string; recipients: string[] }> {
  const recipients = getOpsEscalationRecipients()
  if (!process.env.RESEND_API_KEY?.trim()) {
    return { sent: false, error: 'RESEND_API_KEY not configured', recipients }
  }

  try {
    const { subject, html, text, replyTo } = buildOpsIncidentAlertEmail(incident)
    await sendEmail({
      to: recipients,
      subject,
      html,
      text,
      from: getResendFromEmail(),
      replyTo,
      headers: { [OPS_MONITOR_EMAIL_HEADER]: '1' },
      allowFallbackFrom: true,
    })
    return { sent: true, recipients }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.warn('[OpsMonitor] Failed to send escalation email:', msg)
    return { sent: false, error: msg, recipients }
  }
}

export interface OpsDigestEmailInput {
  generatedAt: string
  openCriticalOrHigh: OpsIncident[]
  newP2SupportEmails: OpsIncident[]
  newP2RuntimeOrProvider: OpsIncident[]
  openSupportTickets: GenerationErrorSupportReport[]
}

function renderIncidentListHtml(items: OpsIncident[]): string {
  if (items.length === 0) {
    return '<p style="margin:0 0 12px;font-size:13px;color:#64748b;">None.</p>'
  }
  return `<ul style="margin:0 0 16px;padding-left:18px;color:#e2e8f0;">${items
    .map((item) => {
      const meta = item.metadata as Partial<SupportEmailMetadata>
      const senderNote = meta.fromEmail ? ` (${escapeHtml(meta.fromEmail)})` : ''
      const occNote = item.occurrences > 1 ? ` · ${item.occurrences}x` : ''
      return `<li style="margin:0 0 10px;font-size:13px;line-height:19px;"><strong>[${escapeHtml(item.severity)}] ${escapeHtml(item.title)}</strong>${senderNote}${occNote}<br /><span style="color:#94a3b8;">${escapeHtml(item.summary.slice(0, 260))}</span></li>`
    })
    .join('')}</ul>`
}

export function buildOpsDailyDigestEmail(input: OpsDigestEmailInput): {
  subject: string
  html: string
  text: string
} {
  const adminUrl = `${getAppBaseUrl()}/dashboard/settings/admin`
  const dateTag = input.generatedAt.slice(0, 10)
  const totalItems =
    input.openCriticalOrHigh.length +
    input.newP2SupportEmails.length +
    input.newP2RuntimeOrProvider.length +
    input.openSupportTickets.length

  const subject =
    totalItems > 0
      ? `[Daily Digest] SceneFlow Support & Ops (${dateTag}) — ${totalItems} item(s)`
      : `[Daily Digest] SceneFlow Support & Ops (${dateTag}) — All Clear`

  const ticketsHtml =
    input.openSupportTickets.length === 0
      ? '<p style="margin:0 0 12px;font-size:13px;color:#64748b;">No open in-app support tickets.</p>'
      : `<ul style="margin:0 0 16px;padding-left:18px;color:#e2e8f0;">${input.openSupportTickets
          .slice(0, 15)
          .map(
            (t) =>
              `<li style="margin:0 0 8px;font-size:13px;"><strong>${escapeHtml(t.ticketId)}</strong> (${escapeHtml(t.mediaType)} / ${escapeHtml(t.category)}) — ${escapeHtml(t.title)} · ${escapeHtml(t.user.email || 'user')}</li>`
          )
          .join('')}</ul>`

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px;background:#020617;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:680px;margin:0 auto;background:#0f172a;border:1px solid #1e293b;border-radius:12px;padding:24px;">
    <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#22d3ee;">SceneFlow Ops &amp; Support Daily Digest</p>
    <h1 style="margin:0 0 14px;font-size:20px;color:#f8fafc;">Daily Briefing — ${escapeHtml(dateTag)}</h1>
    <p style="margin:0 0 18px;font-size:13px;color:#94a3b8;">
      Open P0/P1: <strong style="color:#f8fafc;">${input.openCriticalOrHigh.length}</strong> ·
      New P2 Support Emails: <strong style="color:#f8fafc;">${input.newP2SupportEmails.length}</strong> ·
      Minor Runtime Warnings: <strong style="color:#f8fafc;">${input.newP2RuntimeOrProvider.length}</strong> ·
      Open App Tickets: <strong style="color:#f8fafc;">${input.openSupportTickets.length}</strong>
    </p>

    <h2 style="margin:16px 0 8px;font-size:14px;color:#fca5a5;">1. Open Critical / High Incidents (P0 &amp; P1)</h2>
    ${renderIncidentListHtml(input.openCriticalOrHigh)}

    <h2 style="margin:16px 0 8px;font-size:14px;color:#7dd3fc;">2. Support Emails Queued for Review (P2)</h2>
    ${renderIncidentListHtml(input.newP2SupportEmails)}

    <h2 style="margin:16px 0 8px;font-size:14px;color:#fde68a;">3. Minor / Non-Spiking Runtime Warnings</h2>
    ${renderIncidentListHtml(input.newP2RuntimeOrProvider)}

    <h2 style="margin:16px 0 8px;font-size:14px;color:#a7f3d0;">4. Open In-App Creator Support Tickets</h2>
    ${ticketsHtml}

    <p style="margin:20px 0 0;font-size:12px;color:#94a3b8;">
      <a href="${escapeHtml(adminUrl)}" style="color:#22d3ee;font-weight:600;">Open SceneFlow Admin Panel → Ops Monitor</a>
    </p>
  </div>
</body>
</html>`

  const listToText = (items: OpsIncident[]) =>
    items.length === 0
      ? ['  (none)']
      : items.map(
          (i) =>
            `  - [${i.severity}] ${i.title} (${i.occurrences}x): ${i.summary.slice(0, 220)}`
        )

  const text = [
    `SceneFlow Ops & Support Daily Digest — ${dateTag}`,
    '',
    `1. Open P0/P1 Incidents (${input.openCriticalOrHigh.length}):`,
    ...listToText(input.openCriticalOrHigh),
    '',
    `2. Support Emails Queued for Review (${input.newP2SupportEmails.length}):`,
    ...listToText(input.newP2SupportEmails),
    '',
    `3. Minor Runtime Warnings (${input.newP2RuntimeOrProvider.length}):`,
    ...listToText(input.newP2RuntimeOrProvider),
    '',
    `4. Open In-App Support Tickets (${input.openSupportTickets.length}):`,
    ...(input.openSupportTickets.length === 0
      ? ['  (none)']
      : input.openSupportTickets
          .slice(0, 15)
          .map((t) => `  - ${t.ticketId} (${t.mediaType}): ${t.title} — ${t.user.email || 'user'}`)),
    '',
    `Admin Panel: ${adminUrl}`,
  ].join('\n')

  return { subject, html, text }
}

export async function sendOpsDailyDigestEmail(
  input: OpsDigestEmailInput
): Promise<{ sent: boolean; error?: string; recipients: string[] }> {
  const recipients = getOpsEscalationRecipients()
  if (!process.env.RESEND_API_KEY?.trim()) {
    return { sent: false, error: 'RESEND_API_KEY not configured', recipients }
  }

  try {
    const { subject, html, text } = buildOpsDailyDigestEmail(input)
    await sendEmail({
      to: recipients,
      subject,
      html,
      text,
      from: getResendFromEmail(),
      headers: { [OPS_MONITOR_EMAIL_HEADER]: '1' },
      allowFallbackFrom: true,
    })
    return { sent: true, recipients }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.warn('[OpsMonitor] Failed to send daily digest email:', msg)
    return { sent: false, error: msg, recipients }
  }
}

export async function sendOpsTestAlertEmail(
  triggeredBy?: string
): Promise<{ sent: boolean; error?: string; recipients: string[] }> {
  const recipients = getOpsEscalationRecipients()
  if (!process.env.RESEND_API_KEY?.trim()) {
    return { sent: false, error: 'RESEND_API_KEY not configured', recipients }
  }

  const nowIso = new Date().toISOString()
  const adminUrl = `${getAppBaseUrl()}/dashboard/settings/admin`
  const subject = '[SceneFlow Ops Test] Support & Runtime Monitoring Verified'
  const text = [
    'SceneFlow Ops & Support Monitor — Test Alert',
    `Triggered by: ${triggeredBy || 'admin'}`,
    `Timestamp (UTC): ${nowIso}`,
    `Recipients: ${recipients.join(', ')}`,
    '',
    'If you received this message, Resend escalation delivery to your inbox is working.',
    `Admin Panel: ${adminUrl}`,
  ].join('\n')

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px;background:#020617;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:600px;margin:0 auto;background:#0f172a;border:1px solid #10b981;border-radius:12px;padding:24px;">
    <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#10b981;">SceneFlow Ops Monitor — Verification</p>
    <h1 style="margin:0 0 12px;font-size:19px;color:#f8fafc;">Escalation Email Delivery Verified</h1>
    <p style="margin:0 0 12px;font-size:14px;color:#cbd5e1;">P0/P1 support email and Vercel runtime error escalations are configured to deliver to <strong>${escapeHtml(recipients.join(', '))}</strong>.</p>
    <p style="margin:0 0 14px;font-size:12px;color:#94a3b8;">Triggered by ${escapeHtml(triggeredBy || 'admin')} at ${escapeHtml(nowIso)}.</p>
    <p style="margin:0;font-size:12px;"><a href="${escapeHtml(adminUrl)}" style="color:#22d3ee;font-weight:600;">Open SceneFlow Admin Panel</a></p>
  </div>
</body>
</html>`

  try {
    await sendEmail({
      to: recipients,
      subject,
      html,
      text,
      from: getResendFromEmail(),
      headers: { [OPS_MONITOR_EMAIL_HEADER]: '1' },
      allowFallbackFrom: true,
    })
    return { sent: true, recipients }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { sent: false, error: msg, recipients }
  }
}

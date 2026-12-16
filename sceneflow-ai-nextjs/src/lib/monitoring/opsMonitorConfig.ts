import { hasPrivateBlobToken } from '@/lib/storage/privateBlob'
import type { OpsMonitorIntegrationStatus } from './types'

export const DEFAULT_OPS_ESCALATION_EMAIL = 'brian@sceneflowai.studio'
export const DEFAULT_SUPPORT_MAILBOX = 'support@sceneflowai.studio'
export const OPS_MONITOR_EMAIL_HEADER = 'X-SceneFlow-Ops-Monitor'

/**
 * High-priority partner, billing, grant, cloud, legal, and banking domains.
 * Inbound emails from these domains (or their subdomains) ALWAYS escalate
 * immediately and can never be downgraded to noise by AI triage.
 */
export const DEFAULT_P0_VIP_DOMAINS = [
  'google.com',
  'cloud.google.com',
  'payments.google.com',
  'withgoogle.com',
  'youtube.com',
  'irs.gov',
] as const

export const DEFAULT_P1_VIP_DOMAINS = [
  'whop.com',
  'vercel.com',
  'resend.com',
  'nvidia.com',
  'elevenlabs.io',
  'mercury.com',
  'relayfi.com',
  'bizee.com',
  'cloudflare.com',
  'namecheap.com',
  'godaddy.com',
  'stripe.com',
] as const

function parseCommaList(raw?: string): string[] {
  return (raw || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
}

export function getOpsEscalationRecipients(): string[] {
  const configured =
    process.env.OPS_ESCALATION_EMAIL?.trim() ||
    process.env.ADMIN_ALERT_EMAIL?.trim() ||
    ''

  const recipients = configured
    .split(',')
    .map((e) => e.trim())
    .filter((e) => Boolean(e) && !/@sfai\.studio$/i.test(e))

  return recipients.length > 0 ? recipients : [DEFAULT_OPS_ESCALATION_EMAIL]
}

export function getSupportMailboxEmail(): string {
  return (
    process.env.SUPPORT_GMAIL_IMPERSONATE_EMAIL?.trim() ||
    process.env.SUPPORT_GMAIL_USER_EMAIL?.trim() ||
    DEFAULT_SUPPORT_MAILBOX
  )
}

export function getOpsVipDomains(): {
  p0Domains: string[]
  p1Domains: string[]
  allDomains: string[]
} {
  const extra = parseCommaList(process.env.OPS_VIP_DOMAINS)
  const p0Domains = [...new Set([...DEFAULT_P0_VIP_DOMAINS])]
  const p1Domains = [...new Set([...DEFAULT_P1_VIP_DOMAINS, ...extra])]
  const allDomains = [...new Set([...p0Domains, ...p1Domains])]
  return { p0Domains, p1Domains, allDomains }
}

export function getOpsCooldownMinutes(severity: 'P0' | 'P1'): number {
  if (severity === 'P0') {
    const val = Number(process.env.OPS_COOLDOWN_P0_MINUTES ?? '30')
    return Number.isFinite(val) && val >= 1 ? val : 30
  }
  const val = Number(process.env.OPS_COOLDOWN_P1_MINUTES ?? '60')
  return Number.isFinite(val) && val >= 1 ? val : 60
}

/**
 * Number of occurrences of a non-critical Vercel 5xx error within the active window
 * required to escalate immediately as a P1 alert (below this it waits for the Daily Digest).
 */
export function getVercelLogSpikeThreshold(): number {
  const val = Number(process.env.OPS_LOG_SPIKE_THRESHOLD ?? '3')
  return Number.isFinite(val) && val >= 1 ? Math.floor(val) : 3
}

export function getProviderFailureSpikeThreshold(): number {
  const val = Number(process.env.OPS_PROVIDER_FAILURE_THRESHOLD ?? '5')
  return Number.isFinite(val) && val >= 1 ? Math.floor(val) : 5
}

export function getProviderRateLimitSpikeThreshold(): number {
  const val = Number(process.env.OPS_PROVIDER_RATE_LIMIT_THRESHOLD ?? '5')
  return Number.isFinite(val) && val >= 1 ? Math.floor(val) : 5
}

export function getSupportTicketStaleHours(): number {
  const val = Number(process.env.OPS_SUPPORT_TICKET_STALE_HOURS ?? '4')
  return Number.isFinite(val) && val >= 1 ? val : 4
}

export function shouldIncludePreviewLogs(): boolean {
  return process.env.OPS_MONITOR_INCLUDE_PREVIEW === 'true'
}

export function shouldSendEmptyDigestHeartbeat(): boolean {
  return process.env.OPS_DIGEST_SEND_HEARTBEAT === 'true'
}

export function isAiEmailTriageEnabled(): boolean {
  if (process.env.OPS_AI_EMAIL_TRIAGE === 'false') return false
  return Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON?.trim() &&
      (process.env.VERTEX_PROJECT_ID?.trim() || process.env.VERTEX_PROJECT_IDS?.trim())
  )
}

export function getGmailAuthMode(): 'oauth_refresh_token' | 'service_account_dwd' | 'unconfigured' {
  const hasOAuth = Boolean(
    process.env.SUPPORT_GMAIL_REFRESH_TOKEN?.trim() &&
      (process.env.SUPPORT_GMAIL_CLIENT_ID?.trim() ||
        process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ||
        process.env.GOOGLE_CLIENT_ID?.trim()) &&
      (process.env.SUPPORT_GMAIL_CLIENT_SECRET?.trim() ||
        process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ||
        process.env.GOOGLE_CLIENT_SECRET?.trim())
  )
  if (hasOAuth) return 'oauth_refresh_token'

  const hasDwd = Boolean(
    process.env.SUPPORT_GMAIL_SERVICE_ACCOUNT_JSON?.trim() ||
      (process.env.SUPPORT_GMAIL_USE_DWD === 'true' &&
        process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON?.trim())
  )
  if (hasDwd) return 'service_account_dwd'

  return 'unconfigured'
}

export function getOpsMonitorIntegrationStatus(): OpsMonitorIntegrationStatus {
  const gmailAuthMode = getGmailAuthMode()
  return {
    escalationRecipients: getOpsEscalationRecipients(),
    resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
    gmailConfigured: gmailAuthMode !== 'unconfigured',
    gmailAuthMode,
    gmailMailbox: getSupportMailboxEmail(),
    logDrainSecretConfigured: Boolean(process.env.VERCEL_LOG_DRAIN_SECRET?.trim()),
    logDrainVerifyCodeConfigured: Boolean(process.env.VERCEL_LOG_DRAIN_VERIFY_CODE?.trim()),
    privateBlobConfigured: hasPrivateBlobToken(),
    aiTriageEnabled: isAiEmailTriageEnabled(),
    vipDomains: getOpsVipDomains().allDomains,
  }
}

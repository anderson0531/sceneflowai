/**
 * Shared types for SceneFlow's Support Email & Vercel Runtime Operations Monitor.
 */

export type OpsSeverity = 'P0' | 'P1' | 'P2' | 'noise'

export type OpsIncidentSource =
  | 'support_email'
  | 'vercel_log_drain'
  | 'provider_db'
  | 'support_ticket'

export type OpsIncidentStatus = 'open' | 'acknowledged' | 'resolved' | 'muted'

export interface SupportEmailMetadata {
  gmailMessageId: string
  gmailThreadId?: string
  from: string
  fromEmail: string
  fromDomain: string
  to?: string
  subject: string
  receivedAt: string
  snippet: string
  bodyExcerpt?: string
  inSpam?: boolean
  vipMatch?: string | null
  category?: string
  replyDraft?: string
  triageMethod: 'deterministic' | 'ai_enriched'
}

export interface VercelLogMetadata {
  projectId?: string
  deploymentId?: string
  host?: string
  path: string
  method?: string
  statusCode?: number
  level?: string
  source?: string
  environment?: string
  region?: string
  requestId?: string
  sampleMessage: string
  errorSignature: string
}

export interface ProviderHealthMetadata {
  provider: string
  route: string
  model?: string
  errorCode?: string
  failedCount: number
  rateLimitedCount: number
  timedOutCount: number
  totalRuns: number
  failureRatePct: number
  windowMinutes: number
}

export interface SupportTicketMetadata {
  ticketId: string
  userEmail?: string
  mediaType: string
  category: string
  ageHours: number
}

export type OpsIncidentMetadata =
  | SupportEmailMetadata
  | VercelLogMetadata
  | ProviderHealthMetadata
  | SupportTicketMetadata
  | Record<string, unknown>

export interface OpsIncident {
  id: string
  fingerprint: string
  source: OpsIncidentSource
  severity: Exclude<OpsSeverity, 'noise'>
  status: OpsIncidentStatus
  title: string
  summary: string
  suggestedAction?: string
  occurrences: number
  firstSeenAt: string
  lastSeenAt: string
  lastEscalatedAt?: string
  escalationCount: number
  includedInDigestAt?: string
  resolvedAt?: string
  resolvedBy?: string
  note?: string
  metadata: OpsIncidentMetadata
}

export interface OpsMonitorState {
  updatedAt: string
  lastEmailScanAt?: string
  lastEmailScanError?: string
  lastHealthScanAt?: string
  lastDigestSentAt?: string
  processedGmailIds: string[]
  logDrainStats: {
    lastReceivedAt?: string
    totalLogsProcessed: number
    totalIncidentsMatched: number
    totalEscalationsSent: number
  }
}

export interface InboundSupportEmail {
  gmailMessageId: string
  gmailThreadId?: string
  from: string
  to?: string
  subject: string
  dateHeader?: string
  receivedAt: string
  snippet: string
  bodyText: string
  inSpam?: boolean
  headers: Record<string, string>
}

export interface EmailTriageResult {
  severity: OpsSeverity
  category: string
  title: string
  summary: string
  suggestedAction: string
  replyDraft?: string
  vipMatch: string | null
  triageMethod: 'deterministic' | 'ai_enriched'
  skipReason?: string
}

export interface VercelLogDrainEntry {
  id?: string
  message?: string
  timestamp?: number | string
  type?: string
  source?: string
  level?: string
  projectId?: string
  deploymentId?: string
  host?: string
  path?: string
  environment?: string
  requestId?: string
  executionRegion?: string
  statusCode?: number
  proxy?: {
    timestamp?: number
    method?: string
    host?: string
    path?: string
    userAgent?: string[]
    region?: string
    statusCode?: number
    clientIp?: string
  }
}

export interface VercelLogClassification {
  severity: OpsSeverity
  escalateImmediately: boolean
  fingerprint: string
  errorSignature: string
  path: string
  method?: string
  statusCode?: number
  title: string
  summary: string
  suggestedAction: string
  reason: string
}

export interface OpsMonitorIntegrationStatus {
  escalationRecipients: string[]
  resendConfigured: boolean
  gmailConfigured: boolean
  gmailAuthMode: 'oauth_refresh_token' | 'service_account_dwd' | 'unconfigured'
  gmailMailbox: string
  logDrainSecretConfigured: boolean
  logDrainVerifyCodeConfigured: boolean
  privateBlobConfigured: boolean
  aiTriageEnabled: boolean
  vipDomains: string[]
}

export interface OpsMonitorScanSummary {
  ranAt: string
  dryRun: boolean
  emailsScanned: number
  emailsMatched: number
  emailsEscalated: number
  emailScanSkippedReason?: string
  healthChecksFailed: number
  healthEscalated: number
  openSupportTickets: number
  staleSupportTickets: number
  errors: string[]
}

export interface OpsDigestResult {
  ranAt: string
  dryRun: boolean
  sent: boolean
  skippedReason?: string
  recipients: string[]
  counts: {
    openCriticalOrHigh: number
    newP2SupportEmails: number
    newP2RuntimeOrProvider: number
    openSupportTickets: number
  }
}

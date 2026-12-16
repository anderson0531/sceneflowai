import crypto from 'crypto'
import { redactSensitiveDiagnostics } from '@/lib/support/generationErrorReport'
import { computeIncidentFingerprint } from './opsIncidentStore'
import { shouldIncludePreviewLogs } from './opsMonitorConfig'
import type { VercelLogClassification, VercelLogDrainEntry } from './types'

const SELF_MONITOR_PATHS = [
  '/api/webhooks/vercel-log-drain',
  '/api/cron/ops-monitor',
  '/api/cron/ops-monitor-digest',
]

/**
 * Critical production paths where ANY 5xx or runtime error is an immediate P0 escalation.
 */
const CRITICAL_PATH_PREFIXES = [
  '/api/webhooks/whop',
  '/api/webhooks/paddle',
  '/api/auth/',
  '/api/billing/',
  '/api/checkout/',
  '/api/credits/',
  '/api/cron/credit-audit',
  '/api/cron/subscription-credits',
]

/**
 * Infrastructure / fatal runtime signatures that trigger immediate P0 escalation on any route.
 */
const P0_INFRA_SIGNATURES = [
  /FUNCTION_INVOCATION_FAILED/i,
  /FUNCTION_INVOCATION_TIMEOUT/i,
  /FATAL ERROR:\s*Reached heap limit/i,
  /JavaScript heap out of memory/i,
  /SequelizeConnection(?:Refused|TimedOut|AcquireTimeout)?Error/i,
  /ECONNREFUSED.*(?:5432|cloudsql|postgres)/i,
  /remaining connection slots are reserved/i,
  /password authentication failed for user/i,
  /BILLING_ACCOUNT_DISABLED/i,
  /Vertex AI authentication failed/i,
  /GOOGLE_APPLICATION_CREDENTIALS_JSON not configured/i,
  /Email delivery is not configured\. Set RESEND_API_KEY/i,
  /UnhandledPromiseRejection|ERR_UNHANDLED_REJECTION/i,
]

/**
 * High-severity runtime exception signatures in stdout/stderr logs.
 */
const P1_ERROR_SIGNATURES = [
  /\bTypeError:/,
  /\bReferenceError:/,
  /\bRangeError:/,
  /\bSyntaxError:/,
  /\bSequelize\w*Error\b/,
  /\bVertex AI error 5\d\d\b/i,
  /\bRESOURCE_EXHAUSTED\b/i,
  /\b500 Internal Server Error\b/i,
  /\bECONNRESET\b/,
  /\bETIMEDOUT\b/,
  /\bFailed to (?:create|update|save|process|generate|charge|deduct|refund)\b/i,
]

const BOT_NOISE_PATH_PATTERNS = [
  /^\/wp-(?:login|admin|content|includes)/i,
  /^\/xmlrpc\.php/i,
  /^\/\.env/i,
  /^\/\.git/i,
  /^\/phpmyadmin/i,
  /^\/actuator/i,
  /^\/favicon\.ico$/i,
  /^\/robots\.txt$/i,
]

/**
 * Verify Vercel Log Drain HMAC-SHA1 signature (`x-vercel-signature`).
 * See: https://vercel.com/docs/observability/log-drains/log-drains-reference#securing-your-log-drains
 */
export function verifyVercelLogDrainSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string
): boolean {
  if (!secret || !signatureHeader) return false
  const expected = crypto.createHmac('sha1', secret).update(rawBody, 'utf8').digest('hex')
  const provided = signatureHeader.trim().toLowerCase()
  const expectedBuf = Buffer.from(expected, 'utf8')
  const providedBuf = Buffer.from(provided, 'utf8')
  if (expectedBuf.length !== providedBuf.length) return false
  return crypto.timingSafeEqual(expectedBuf, providedBuf)
}

/**
 * Parse Vercel Log Drain payloads in JSON array, single JSON object, or NDJSON format.
 */
export function parseVercelLogDrainPayload(rawBody: string): VercelLogDrainEntry[] {
  const trimmed = rawBody.trim()
  if (!trimmed) return []

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed)
      return Array.isArray(parsed) ? (parsed as VercelLogDrainEntry[]) : []
    } catch {
      // Fall through to NDJSON parsing
    }
  }

  if (trimmed.startsWith('{') && !trimmed.includes('\n')) {
    try {
      const parsed = JSON.parse(trimmed)
      return parsed && typeof parsed === 'object' ? [parsed as VercelLogDrainEntry] : []
    } catch {
      return []
    }
  }

  const entries: VercelLogDrainEntry[] = []
  for (const line of trimmed.split(/\r?\n/)) {
    const clean = line.trim()
    if (!clean) continue
    try {
      const parsed = JSON.parse(clean)
      if (Array.isArray(parsed)) {
        entries.push(...(parsed as VercelLogDrainEntry[]))
      } else if (parsed && typeof parsed === 'object') {
        entries.push(parsed as VercelLogDrainEntry)
      }
    } catch {
      // Skip malformed line
    }
  }
  return entries
}

/**
 * Normalize dynamic IDs, UUIDs, timestamps, and query strings so repeated occurrences
 * of the exact same bug collapse into one incident fingerprint.
 */
export function normalizePathForFingerprint(rawPath: string): string {
  const withoutQuery = (rawPath || '/').split('?')[0] || '/'
  return withoutQuery
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':uuid')
    .replace(/\/[0-9a-f]{16,}/gi, '/:hex')
    .replace(/\/\d+(?=\/|$)/g, '/:id')
    .slice(0, 160)
}

export function normalizeErrorMessageForFingerprint(rawMessage: string): string {
  const firstLine = (rawMessage || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0) || 'runtime_error'

  return firstLine
    .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, ':ts')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':uuid')
    .replace(/\b[0-9a-f]{16,}\b/gi, ':hex')
    .replace(/\b\d{4,}\b/g, ':num')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180)
}

function isCriticalPath(path: string): boolean {
  const lower = path.toLowerCase()
  return CRITICAL_PATH_PREFIXES.some((prefix) => lower.startsWith(prefix))
}

function isBotNoisePath(path: string): boolean {
  return BOT_NOISE_PATH_PATTERNS.some((re) => re.test(path))
}

function isSelfMonitorPath(path: string): boolean {
  const lower = path.toLowerCase()
  return SELF_MONITOR_PATHS.some((prefix) => lower.startsWith(prefix))
}

/**
 * Classify a single Vercel runtime log entry into P0, P1, P2, or noise.
 */
export function classifyVercelLogEntry(
  entry: VercelLogDrainEntry,
  options?: { includePreview?: boolean }
): VercelLogClassification | null {
  const env = (entry.environment || 'production').toLowerCase()
  const includePreview = options?.includePreview ?? shouldIncludePreviewLogs()
  if (env !== 'production' && !includePreview) {
    return null
  }

  const rawPath = entry.proxy?.path || entry.path || '/'
  if (isSelfMonitorPath(rawPath)) {
    return null
  }

  const normalizedPath = normalizePathForFingerprint(rawPath)
  const method = entry.proxy?.method || undefined
  const statusCode =
    typeof entry.proxy?.statusCode === 'number'
      ? entry.proxy.statusCode
      : typeof entry.statusCode === 'number'
        ? entry.statusCode
        : undefined
  const level = (entry.level || '').toLowerCase()
  const type = (entry.type || '').toLowerCase()
  const rawMessage = redactSensitiveDiagnostics(entry.message || '') || ''

  // Drop bot scans & standard 4xx client errors unless they hit a P0 infra signature
  if (isBotNoisePath(rawPath) && (!statusCode || statusCode < 500)) {
    return null
  }

  const hasP0Infra = P0_INFRA_SIGNATURES.some((re) => re.test(rawMessage))
  const hasP1Sig = P1_ERROR_SIGNATURES.some((re) => re.test(rawMessage))
  const is5xx = typeof statusCode === 'number' && statusCode >= 500
  const isErrorLevel = level === 'error' || level === 'fatal' || type === 'stderr'
  const isCritical = isCriticalPath(normalizedPath)

  // Ignore normal info/warning logs and normal 2xx/3xx/4xx requests
  if (!hasP0Infra && !is5xx && !isErrorLevel) {
    return null
  }

  // Ignore noisy 4xx client logs even if emitted on stderr unless they carry a known error signature
  if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500 && !hasP0Infra && !hasP1Sig) {
    return null
  }

  // Filter harmless console.error / stderr messages that are actually info noise
  if (!hasP0Infra && !is5xx && !hasP1Sig && level !== 'fatal' && level !== 'error') {
    return null
  }

  const errorSignature = normalizeErrorMessageForFingerprint(
    rawMessage || (is5xx ? `HTTP ${statusCode} on ${normalizedPath}` : 'runtime_error')
  )
  const fingerprint = computeIncidentFingerprint([
    'vercel_log',
    normalizedPath,
    statusCode || 'no_status',
    errorSignature,
  ])

  // P0: Fatal infrastructure outage OR any error/5xx on critical billing/auth/credit paths
  if (hasP0Infra || level === 'fatal' || (isCritical && (is5xx || isErrorLevel))) {
    const reason = hasP0Infra
      ? 'infrastructure_or_fatal_signature'
      : isCritical
        ? 'critical_path_failure'
        : 'fatal_log_level'
    return {
      severity: 'P0',
      escalateImmediately: true,
      fingerprint,
      errorSignature,
      path: normalizedPath,
      method,
      statusCode,
      title: `Vercel P0 Runtime Error on ${normalizedPath}${statusCode ? ` (HTTP ${statusCode})` : ''}`,
      summary: errorSignature,
      suggestedAction:
        'Check Vercel Runtime Logs immediately and verify Cloud SQL, Vertex AI credentials, and Whop/Auth routes.',
      reason,
    }
  }

  // P1: API 5xx or structured runtime exception (subject to spike threshold before interrupting)
  if (is5xx || hasP1Sig || level === 'error') {
    const isApiRoute = normalizedPath.startsWith('/api/')
    return {
      severity: 'P1',
      // Wait for spike threshold (default 3 occurrences) on regular routes to avoid 1-off transient spam
      escalateImmediately: false,
      fingerprint,
      errorSignature,
      path: normalizedPath,
      method,
      statusCode,
      title: `Vercel Runtime Error on ${normalizedPath}${statusCode ? ` (HTTP ${statusCode})` : ''}`,
      summary: errorSignature,
      suggestedAction: isApiRoute
        ? `Inspect ${normalizedPath} in Vercel Runtime Logs for stack trace and recent deployment regressions.`
        : `Inspect page/SSR error on ${normalizedPath} in Vercel Runtime Logs.`,
      reason: is5xx ? 'http_5xx' : 'runtime_error_log',
    }
  }

  return null
}

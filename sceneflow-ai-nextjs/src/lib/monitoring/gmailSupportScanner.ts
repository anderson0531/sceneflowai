import { JWT } from 'google-auth-library'
import { redactSensitiveDiagnostics } from '@/lib/support/generationErrorReport'
import {
  getGmailAuthMode,
  getOpsVipDomains,
  getSupportMailboxEmail,
} from './opsMonitorConfig'
import type { InboundSupportEmail } from './types'

const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'
const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users'

interface GmailMessagePart {
  mimeType?: string
  body?: { data?: string; size?: number }
  parts?: GmailMessagePart[]
}

interface GmailMessagePayload {
  id: string
  threadId?: string
  labelIds?: string[]
  snippet?: string
  internalDate?: string
  payload?: {
    headers?: Array<{ name?: string; value?: string }>
    mimeType?: string
    body?: { data?: string }
    parts?: GmailMessagePart[]
  }
}

function parseServiceAccountJson(raw: string): { client_email: string; private_key: string } {
  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>
  } catch {
    const fixed = raw.replace(
      /("private_key"\s*:\s*")([\s\S]*?)("\s*,\s*"client_email")/,
      (_match, start: string, keyBody: string, end: string) =>
        `${start}${keyBody.replace(/\r?\n/g, '\\n')}${end}`
    )
    parsed = JSON.parse(fixed) as Record<string, unknown>
  }
  const client_email = String(parsed.client_email || '')
  const private_key = String(parsed.private_key || '')
  if (!client_email || !private_key) {
    throw new Error('Service account JSON missing client_email or private_key')
  }
  return { client_email, private_key }
}

async function getGmailAccessToken(): Promise<{ accessToken: string; userPath: string }> {
  const mode = getGmailAuthMode()

  if (mode === 'oauth_refresh_token') {
    const clientId = (
      process.env.SUPPORT_GMAIL_CLIENT_ID ||
      process.env.GOOGLE_OAUTH_CLIENT_ID ||
      process.env.GOOGLE_CLIENT_ID ||
      ''
    ).trim()
    const clientSecret = (
      process.env.SUPPORT_GMAIL_CLIENT_SECRET ||
      process.env.GOOGLE_OAUTH_CLIENT_SECRET ||
      process.env.GOOGLE_CLIENT_SECRET ||
      ''
    ).trim()
    const refreshToken = (process.env.SUPPORT_GMAIL_REFRESH_TOKEN || '').trim()

    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    })

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(10_000),
    })

    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      throw new Error(`Gmail OAuth token refresh failed (${res.status}): ${errText.slice(0, 300)}`)
    }

    const json = (await res.json()) as { access_token?: string }
    if (!json.access_token) {
      throw new Error('Gmail OAuth token response missing access_token')
    }
    return { accessToken: json.access_token, userPath: 'me' }
  }

  if (mode === 'service_account_dwd') {
    const rawSa =
      process.env.SUPPORT_GMAIL_SERVICE_ACCOUNT_JSON?.trim() ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON?.trim() ||
      ''
    const { client_email, private_key } = parseServiceAccountJson(rawSa)
    const subject = getSupportMailboxEmail()

    const jwtClient = new JWT({
      email: client_email,
      key: private_key,
      scopes: [GMAIL_READONLY_SCOPE],
      subject,
    })
    const authRes = await jwtClient.authorize()
    if (!authRes.access_token) {
      throw new Error('Gmail DWD service account authorization returned no access_token')
    }
    return { accessToken: authRes.access_token, userPath: encodeURIComponent(subject) }
  }

  throw new Error(
    'Gmail support mailbox monitoring is not configured. Set SUPPORT_GMAIL_REFRESH_TOKEN (OAuth) or SUPPORT_GMAIL_SERVICE_ACCOUNT_JSON (Domain-Wide Delegation).'
  )
}

function decodeBase64Url(data?: string): string {
  if (!data) return ''
  try {
    const normalized = data.replace(/-/g, '+').replace(/_/g, '/')
    return Buffer.from(normalized, 'base64').toString('utf8')
  } catch {
    return ''
  }
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractBodyText(payload?: GmailMessagePayload['payload']): string {
  if (!payload) return ''

  const findPart = (
    parts: GmailMessagePart[] | undefined,
    mimeType: string
  ): string | null => {
    if (!parts) return null
    for (const part of parts) {
      if (part.mimeType === mimeType && part.body?.data) {
        return decodeBase64Url(part.body.data)
      }
      if (part.parts?.length) {
        const nested = findPart(part.parts, mimeType)
        if (nested) return nested
      }
    }
    return null
  }

  const plain =
    (payload.mimeType === 'text/plain' && payload.body?.data
      ? decodeBase64Url(payload.body.data)
      : null) || findPart(payload.parts, 'text/plain')
  if (plain) return plain.trim()

  const html =
    (payload.mimeType === 'text/html' && payload.body?.data
      ? decodeBase64Url(payload.body.data)
      : null) || findPart(payload.parts, 'text/html')
  if (html) return stripHtmlTags(html)

  return ''
}

async function listGmailMessageIds(
  accessToken: string,
  userPath: string,
  query: string,
  maxResults: number,
  includeSpamTrash = false
): Promise<string[]> {
  const url = new URL(`${GMAIL_API_BASE}/${userPath}/messages`)
  url.searchParams.set('q', query)
  url.searchParams.set('maxResults', String(maxResults))
  if (includeSpamTrash) {
    url.searchParams.set('includeSpamTrash', 'true')
  }

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Gmail messages.list failed (${res.status}): ${errText.slice(0, 300)}`)
  }
  const data = (await res.json()) as { messages?: Array<{ id?: string }> }
  return (data.messages || []).map((m) => m.id).filter((id): id is string => Boolean(id))
}

async function fetchGmailMessage(
  accessToken: string,
  userPath: string,
  messageId: string
): Promise<InboundSupportEmail | null> {
  const url = `${GMAIL_API_BASE}/${userPath}/messages/${encodeURIComponent(messageId)}?format=full`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) return null

  const msg = (await res.json()) as GmailMessagePayload
  const headers: Record<string, string> = {}
  for (const h of msg.payload?.headers || []) {
    if (h.name && h.value) {
      headers[h.name] = h.value
    }
  }

  const getHeader = (name: string): string => {
    const match = Object.entries(headers).find(
      ([k]) => k.toLowerCase() === name.toLowerCase()
    )
    return match?.[1] || ''
  }

  const internalMs = msg.internalDate ? Number(msg.internalDate) : Date.now()
  const receivedAt = Number.isFinite(internalMs)
    ? new Date(internalMs).toISOString()
    : new Date().toISOString()
  const inSpam = Array.isArray(msg.labelIds) && msg.labelIds.includes('SPAM')
  const rawBody = extractBodyText(msg.payload) || msg.snippet || ''
  const safeBody = redactSensitiveDiagnostics(rawBody.slice(0, 4000)) || ''
  const safeSnippet = redactSensitiveDiagnostics((msg.snippet || rawBody).slice(0, 400)) || ''

  return {
    gmailMessageId: msg.id,
    gmailThreadId: msg.threadId,
    from: getHeader('From'),
    to: getHeader('To'),
    subject: getHeader('Subject') || '(No Subject)',
    dateHeader: getHeader('Date') || undefined,
    receivedAt,
    snippet: safeSnippet,
    bodyText: safeBody,
    inSpam,
    headers,
  }
}

export interface FetchSupportEmailsOptions {
  alreadyProcessedIds: Set<string>
  maxInboxMessages?: number
  maxVipSpamMessages?: number
}

export interface FetchSupportEmailsResult {
  configured: boolean
  skippedReason?: string
  emails: InboundSupportEmail[]
}

/**
 * Fetches recent unprocessed emails from support@sceneflowai.studio:
 * 1) Recent inbox messages (default: `in:inbox newer_than:2d`)
 * 2) Targeted VIP Spam rescue query (catches Google/Whop/Vercel/NVIDIA/IRS/bank emails
 *    that accidentally landed in Spam over the past 7 days!)
 */
export async function fetchUnprocessedSupportEmails(
  options: FetchSupportEmailsOptions
): Promise<FetchSupportEmailsResult> {
  if (getGmailAuthMode() === 'unconfigured') {
    return {
      configured: false,
      skippedReason: 'gmail_not_configured',
      emails: [],
    }
  }

  const { accessToken, userPath } = await getGmailAccessToken()
  const inboxQuery =
    process.env.SUPPORT_GMAIL_QUERY?.trim() || 'in:inbox newer_than:2d'
  const { allDomains } = getOpsVipDomains()
  const vipFromClause = allDomains
    .slice(0, 20)
    .map((d) => `from:${d}`)
    .join(' OR ')
  const vipSpamQuery = `in:spam (${vipFromClause}) newer_than:7d`

  const [inboxIds, vipSpamIds] = await Promise.all([
    listGmailMessageIds(accessToken, userPath, inboxQuery, options.maxInboxMessages ?? 25, false),
    listGmailMessageIds(
      accessToken,
      userPath,
      vipSpamQuery,
      options.maxVipSpamMessages ?? 10,
      true
    ).catch((err) => {
      console.warn('[OpsMonitor:Gmail] VIP spam rescue query failed:', err)
      return [] as string[]
    }),
  ])

  const uniqueNewIds = [...new Set([...vipSpamIds, ...inboxIds])].filter(
    (id) => !options.alreadyProcessedIds.has(id)
  )

  if (uniqueNewIds.length === 0) {
    return { configured: true, emails: [] }
  }

  const fetched = await Promise.all(
    uniqueNewIds.slice(0, 25).map((id) => fetchGmailMessage(accessToken, userPath, id))
  )

  return {
    configured: true,
    emails: fetched.filter((item): item is InboundSupportEmail => Boolean(item)),
  }
}

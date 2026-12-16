import { GEMINI_PRODUCT_MODELS } from '@/lib/config/modelConfig'
import { redactSensitiveDiagnostics } from '@/lib/support/generationErrorReport'
import { generateText } from '@/lib/vertexai/gemini'
import {
  OPS_MONITOR_EMAIL_HEADER,
  getOpsVipDomains,
  isAiEmailTriageEnabled,
} from './opsMonitorConfig'
import type { EmailTriageResult, InboundSupportEmail, OpsSeverity } from './types'

const SEVERITY_RANK: Record<OpsSeverity, number> = {
  P0: 3,
  P1: 2,
  P2: 1,
  noise: 0,
}

const P0_URGENT_KEYWORDS = [
  /\baccount\s+suspend(?:ed|sion)\b/i,
  /\bsuspended\b/i,
  /\bterminat(?:ed|ion)\b/i,
  /\baction\s+required\b/i,
  /\bimmediate\s+action\b/i,
  /\bpast[\s-]due\b/i,
  /\bpayment\s+(?:failed|declined|overdue)\b/i,
  /\bverif(?:y|ication)\s+(?:required|needed|pending|your)\b/i,
  /\bchargeback\b/i,
  /\bdispute\b/i,
  /\bfraud(?:ulent)?\b/i,
  /\bsecurity\s+alert\b/i,
  /\bunauthorized\s+access\b/i,
  /\bdmca\b/i,
  /\bsubpoena\b/i,
  /\blawsuit\b/i,
  /\bcease\s+and\s+desist\b/i,
  /\blegal\s+notice\b/i,
  /\bgdpr\b/i,
  /\bccpa\b/i,
  /\bdata\s+deletion\s+request\b/i,
  /\bproduction\s+(?:down|outage)\b/i,
  /\bsite\s+is\s+down\b/i,
  /\bstartup(?:s)?\s+(?:program|credit|grant|application)\b/i,
]

const P1_HIGH_KEYWORDS = [
  /\brefund\b/i,
  /\bdouble[\s-]charg(?:ed|e)\b/i,
  /\bbilling\s+(?:issue|error|problem|question)\b/i,
  /\bcredit(?:s)?\s+(?:missing|not\s+added|lost|wrong)\b/i,
  /\bcannot\s+(?:sign\s*in|log\s*in|access)\b/i,
  /\bcan'?t\s+(?:sign\s*in|log\s*in|access)\b/i,
  /\blogin\s+(?:fail|broken|error|issue)\b/i,
  /\b500\s+(?:error|internal)\b/i,
  /\bcrash(?:ed|ing)?\b/i,
  /\benterprise\b/i,
  /\bwhite[\s-]label\b/i,
  /\bpartner(?:ship)?\b/i,
  /\bgrant\b/i,
  /\bapplication\s+(?:review|status|update|approved|rejected|denied)\b/i,
  /\binvoice\b/i,
  /\burgent\b/i,
]

const MARKETING_NOISE_PATTERNS = [
  /\bunsubscribe\s+from\s+this\s+list\b/i,
  /\bseo\s+services\b/i,
  /\bbacklink(?:s)?\b/i,
  /\bguest\s+post\b/i,
  /\blead\s+generation\b/i,
  /\bcold\s+outreach\b/i,
  /\bspecial\s+offer\b/i,
  /\blimited[\s-]time\s+discount\b/i,
  /\bwe\s+noticed\s+your\s+website\b/i,
  /\btop\s+of\s+google\b/i,
]

export function parseEmailAddress(rawFrom: string): { email: string; domain: string } {
  const angleMatch = rawFrom.match(/<([^>]+)>/)
  const candidate = (angleMatch?.[1] || rawFrom).trim().toLowerCase()
  const emailMatch = candidate.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)
  const email = (emailMatch?.[0] || candidate).toLowerCase()
  const atIdx = email.lastIndexOf('@')
  const domain = atIdx >= 0 ? email.slice(atIdx + 1).replace(/[>\s]+$/, '') : ''
  return { email, domain }
}

export function matchVipDomain(
  domain: string
): { matchedDomain: string; tier: 'P0' | 'P1' } | null {
  const clean = domain.trim().toLowerCase()
  if (!clean) return null

  const { p0Domains, p1Domains } = getOpsVipDomains()
  const matches = (vip: string) => clean === vip || clean.endsWith(`.${vip}`)
  const bySpecificity = (a: string, b: string) => b.length - a.length

  for (const vip of [...p0Domains].sort(bySpecificity)) {
    if (matches(vip)) return { matchedDomain: vip, tier: 'P0' }
  }
  for (const vip of [...p1Domains].sort(bySpecificity)) {
    if (matches(vip)) return { matchedDomain: vip, tier: 'P1' }
  }
  return null
}

/**
 * Prevents infinite escalation loops where our own Ops Monitor alerts or
 * automated support confirmations get re-ingested from Gmail.
 */
export function isMonitorGeneratedEmail(email: InboundSupportEmail): boolean {
  const headerKey = Object.keys(email.headers).find(
    (k) => k.toLowerCase() === OPS_MONITOR_EMAIL_HEADER.toLowerCase()
  )
  if (headerKey && email.headers[headerKey]?.trim()) {
    return true
  }

  const subject = (email.subject || '').trim()
  if (
    /^\[(P0 CRITICAL|P1 HIGH|SceneFlow Ops|Daily Digest)\b/i.test(subject) ||
    /^We received your SceneFlow Support ticket \(SF-/i.test(subject) ||
    /^Update on SceneFlow Support ticket SF-/i.test(subject)
  ) {
    return true
  }

  return false
}

function matchesAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((re) => re.test(text))
}

/**
 * Fast, deterministic triage that works even when Vertex AI is unavailable.
 */
export function classifySupportEmailDeterministic(
  email: InboundSupportEmail
): EmailTriageResult {
  if (isMonitorGeneratedEmail(email)) {
    return {
      severity: 'noise',
      category: 'self_generated',
      title: email.subject || '(Monitor Email)',
      summary: 'Skipped internal SceneFlow Ops Monitor email to avoid alert loops.',
      suggestedAction: 'No action needed.',
      vipMatch: null,
      triageMethod: 'deterministic',
      skipReason: 'monitor_generated_email',
    }
  }

  const { email: fromEmail, domain: fromDomain } = parseEmailAddress(email.from)
  const vip = matchVipDomain(fromDomain)
  const combined = `${email.subject}\n${email.snippet}\n${email.bodyText.slice(0, 2500)}`
  const hasP0Keyword = matchesAny(combined, P0_URGENT_KEYWORDS)
  const hasP1Keyword = matchesAny(combined, P1_HIGH_KEYWORDS)

  // 1. VIP domains ALWAYS escalate (never suppressed as noise, even if Gmail put them in Spam)
  if (vip) {
    const severity: OpsSeverity =
      vip.tier === 'P0' || hasP0Keyword || email.inSpam ? 'P0' : 'P1'
    const spamTag = email.inSpam ? ' [FOUND IN SPAM]' : ''
    return {
      severity,
      category: 'vip_partner_or_grant',
      title: `VIP Email (${vip.matchedDomain})${spamTag}: ${email.subject || '(No Subject)'}`,
      summary: `${fromEmail} sent "${email.subject || '(No Subject)'}"${email.inSpam ? ' (caught in Spam folder!)' : ''}. Snippet: ${email.snippet.slice(0, 260)}`,
      suggestedAction: email.inSpam
        ? `Open support@sceneflowai.studio Spam folder, mark "${fromEmail}" as Not Spam, and respond immediately.`
        : `Review and reply directly to ${fromEmail} (Reply-To is set on this alert).`,
      vipMatch: vip.matchedDomain,
      triageMethod: 'deterministic',
    }
  }

  // 2. Non-VIP spam folder emails are ignored (we only rescue VIPs from Spam)
  if (email.inSpam) {
    return {
      severity: 'noise',
      category: 'spam',
      title: email.subject || '(Spam)',
      summary: 'Non-VIP email in Spam folder.',
      suggestedAction: 'No action needed.',
      vipMatch: null,
      triageMethod: 'deterministic',
      skipReason: 'non_vip_spam',
    }
  }

  // 3. Critical legal / security / outage / payment dispute keywords
  if (hasP0Keyword) {
    return {
      severity: 'P0',
      category: 'urgent_customer_or_legal',
      title: `Urgent Support Email: ${email.subject || '(No Subject)'}`,
      summary: `${fromEmail} sent an urgent email matching critical keywords. Snippet: ${email.snippet.slice(0, 260)}`,
      suggestedAction: `Inspect immediately and reply directly to ${fromEmail}.`,
      vipMatch: null,
      triageMethod: 'deterministic',
    }
  }

  // 4. Filter automated bulk / cold marketing noise
  const autoSubmitted = Object.entries(email.headers).find(
    ([k]) => k.toLowerCase() === 'auto-submitted'
  )?.[1]
  const hasListUnsubscribe = Object.keys(email.headers).some(
    (k) => k.toLowerCase() === 'list-unsubscribe'
  )
  const isNoReplyMarketing =
    (/no-?reply|newsletter|marketing|promotions/i.test(fromEmail) && hasListUnsubscribe) ||
    (autoSubmitted && /auto-generated|auto-replied/i.test(autoSubmitted) && !hasP1Keyword) ||
    matchesAny(combined, MARKETING_NOISE_PATTERNS)

  if (isNoReplyMarketing && !hasP1Keyword) {
    return {
      severity: 'noise',
      category: 'automated_or_marketing',
      title: email.subject || '(Automated Email)',
      summary: `Filtered automated/marketing email from ${fromEmail}.`,
      suggestedAction: 'No action needed.',
      vipMatch: null,
      triageMethod: 'deterministic',
      skipReason: 'marketing_or_automated',
    }
  }

  // 5. High-priority support / billing / auth / bug / partnership inquiries
  if (hasP1Keyword) {
    return {
      severity: 'P1',
      category: 'high_priority_support',
      title: `Support Escalation: ${email.subject || '(No Subject)'}`,
      summary: `${fromEmail} reported a high-priority billing, access, or product issue. Snippet: ${email.snippet.slice(0, 260)}`,
      suggestedAction: `Review customer context and reply to ${fromEmail}.`,
      vipMatch: null,
      triageMethod: 'deterministic',
    }
  }

  // 6. Standard human support inquiries -> P2 Daily Digest
  return {
    severity: 'P2',
    category: 'general_support',
    title: `Support Inquiry: ${email.subject || '(No Subject)'}`,
    summary: `${fromEmail}: ${email.snippet.slice(0, 280)}`,
    suggestedAction: `Include in daily digest and follow up with ${fromEmail} within 24h.`,
    vipMatch: null,
    triageMethod: 'deterministic',
  }
}

function parseAiTriageJson(rawText: string): {
  severity?: OpsSeverity
  category?: string
  summary?: string
  suggestedAction?: string
  replyDraft?: string
} | null {
  const trimmed = rawText.trim()
  const jsonBlock = trimmed.match(/\{[\s\S]*\}/)?.[0] || trimmed
  try {
    const parsed = JSON.parse(jsonBlock) as Record<string, unknown>
    const sev = typeof parsed.severity === 'string' ? parsed.severity.trim() : undefined
    const validSeverity: OpsSeverity | undefined =
      sev === 'P0' || sev === 'P1' || sev === 'P2' || sev === 'noise' ? sev : undefined
    return {
      severity: validSeverity,
      category: typeof parsed.category === 'string' ? parsed.category.trim().slice(0, 60) : undefined,
      summary: typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 600) : undefined,
      suggestedAction:
        typeof parsed.suggestedAction === 'string'
          ? parsed.suggestedAction.trim().slice(0, 400)
          : undefined,
      replyDraft:
        typeof parsed.replyDraft === 'string' ? parsed.replyDraft.trim().slice(0, 1200) : undefined,
    }
  } catch {
    return null
  }
}

/**
 * Full email triage: deterministic rules first, then optional Gemini Flash Lite
 * enrichment for summary, suggested reply, and upward severity escalation.
 *
 * Safety invariant: AI can UPGRADE severity (e.g. P2 -> P1/P0), and can downgrade
 * non-VIP cold spam from P2 -> noise, but can NEVER downgrade a VIP domain match
 * below its deterministic floor or downgrade a deterministic P0.
 */
export async function triageSupportEmail(
  email: InboundSupportEmail,
  options?: { useAi?: boolean }
): Promise<EmailTriageResult> {
  const base = classifySupportEmailDeterministic(email)
  if (base.severity === 'noise') {
    return base
  }

  const allowAi = options?.useAi ?? isAiEmailTriageEnabled()
  if (!allowAi) {
    return base
  }

  try {
    const safeBody =
      redactSensitiveDiagnostics(email.bodyText.slice(0, 3000)) || email.snippet.slice(0, 500)
    const prompt = [
      'You are the SceneFlow Studio Support Operations Triage Assistant.',
      'Classify this inbound email sent to support@sceneflowai.studio and return STRICT JSON only (no markdown fences).',
      'Severity rubric:',
      '- P0: Grant/program review or verification (Google for Startups, NVIDIA, ElevenLabs, Whop, Vercel, IRS, banking), legal/DMCA/GDPR, account suspension, security incident, payment dispute, or production outage.',
      '- P1: Paying customer blocked (billing/refund/credits/login failure/500 crash), enterprise/agency sales inquiry, or important partner question needing same-day reply.',
      '- P2: Routine customer question, feedback, feature request, or non-urgent inquiry suitable for a daily digest.',
      '- noise: Unsolicited cold sales pitch, SEO spam, automated newsletter, or irrelevant promo.',
      '',
      'Return JSON schema:',
      '{"severity":"P0|P1|P2|noise","category":"short_snake_case","summary":"1-2 concise sentences","suggestedAction":"1 concise concrete action","replyDraft":"short polite reply draft if human response is helpful, else empty string"}',
      '',
      `From: ${email.from}`,
      `Subject: ${email.subject}`,
      `In Spam Folder: ${email.inSpam ? 'YES' : 'NO'}`,
      `Body:\n${safeBody}`,
    ].join('\n')

    const res = await generateText(prompt, {
      model: GEMINI_PRODUCT_MODELS.lite,
      temperature: 0.1,
      maxOutputTokens: 512,
      timeoutMs: 12_000,
      thinkingLevel: 'minimal',
      responseMimeType: 'application/json',
    })

    const parsed = parseAiTriageJson(res.text)
    if (!parsed) {
      return base
    }

    let finalSeverity: OpsSeverity = base.severity
    if (parsed.severity) {
      if (base.vipMatch) {
        // VIP floor: never downgrade below deterministic VIP severity
        finalSeverity =
          SEVERITY_RANK[parsed.severity] >= SEVERITY_RANK[base.severity]
            ? parsed.severity
            : base.severity
      } else if (base.severity === 'P0') {
        finalSeverity = 'P0'
      } else if (base.severity === 'P2' && parsed.severity === 'noise') {
        // Allow AI to catch sneaky cold outreach that passed regex
        finalSeverity = 'noise'
      } else if (SEVERITY_RANK[parsed.severity] > SEVERITY_RANK[base.severity]) {
        // Allow AI to upgrade P2 -> P1/P0 or P1 -> P0
        finalSeverity = parsed.severity
      }
    }

    return {
      ...base,
      severity: finalSeverity,
      category: parsed.category || base.category,
      summary: parsed.summary || base.summary,
      suggestedAction: parsed.suggestedAction || base.suggestedAction,
      replyDraft: parsed.replyDraft || base.replyDraft,
      triageMethod: 'ai_enriched',
      ...(finalSeverity === 'noise' ? { skipReason: 'ai_filtered_noise' } : {}),
    }
  } catch (err) {
    console.warn('[OpsMonitor:EmailTriage] AI enrichment failed, using deterministic rules:', err)
    return base
  }
}

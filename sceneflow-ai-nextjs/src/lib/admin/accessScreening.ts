/**
 * Pre-Launch Access Request Intent & Risk Screening Engine
 *
 * Evaluates incoming waitlist & studio access requests to help admins separate
 * legitimate creators, studios, and agencies from suspicious handles, throwaway
 * emails, low-effort spam, or potential competitive/scraping reconnaissance.
 */

export type AccessRiskLevel = 'trusted' | 'review' | 'high_risk'

export interface AccessScreeningInput {
  email: string
  fullName?: string | null
  companyName?: string | null
  referenceUrl?: string | null
  useCase?: string | null
  requestedTier?: string | null
  requestedCredits?: number | null
  projectDetails?: string | null
  source?: string | null
  duplicateIpCount?: number
  accountRegistered?: boolean
}

export interface AccessScreeningResult {
  trustScore: number
  riskLevel: AccessRiskLevel
  verdictLabel: string
  domainType: 'business' | 'consumer' | 'disposable' | 'edu_gov'
  positiveSignals: string[]
  riskSignals: string[]
  suggestedAction: 'approve_explorer' | 'vet_via_jan_waitlist' | 'hold_or_decline'
}

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'guerrillamail.com',
  'guerrillamailblock.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'yopmail.com',
  'sharklasers.com',
  'trashmail.com',
  'maildrop.cc',
  'getnada.com',
  'mohmal.com',
  'dispostable.com',
  'throwawaymail.com',
  'fakeinbox.com',
  'mintemail.com',
  'emailondeck.com',
])

const CONSUMER_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'zoho.com',
])

const SUSPICIOUS_HANDLE_PATTERNS: Array<{ pattern: RegExp; label: string; penalty: number }> = [
  {
    pattern: /(?:666|creep|troll|scam|phish|exploit|hack|cracker|burner)/i,
    label: 'Red-flag email handle pattern',
    penalty: 30,
  },
  {
    pattern: /(?:scrape|crawler|bot\d*|spam|fake\d*|throwaway)/i,
    label: 'Automated/burner email handle pattern',
    penalty: 30,
  },
  {
    pattern: /^(?:test|asdf|qwerty|admin|user|demo)\d*$/i,
    label: 'Generic placeholder email handle',
    penalty: 20,
  },
]

const RECON_KEYWORD_PATTERNS =
  /\b(reverse[\s-]?engineer|scrape|crawler|api[\s-]?key|system[\s-]?prompt|pricing[\s-]?teardown|competitor[\s-]?analysis|benchmarking|clone\s+your|source[\s-]?code|bypass|unlimited\s+credits?|pentest)\b/i

const PRODUCTION_INTENT_KEYWORDS =
  /\b(film|documentary|series|episode|memoir|tribute|real\s+estate|listing|property|agency|client|commercial|brand|youtube|channel|wedding|legacy|tutorial|training|module|course|production|storyboard|narrat|multilingual|dubbing)\b/i

function isValidHttpUrl(raw?: string | null): boolean {
  if (!raw) return false
  const trimmed = raw.trim()
  if (!trimmed) return false
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    const parsed = new URL(candidate)
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      parsed.hostname.includes('.')
    )
  } catch {
    return false
  }
}

export function normalizeReferenceUrl(raw?: string | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim().slice(0, 500)
  if (!trimmed) return null
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  return isValidHttpUrl(candidate) ? candidate : null
}

export function assessPrelaunchAccessRequest(
  input: AccessScreeningInput
): AccessScreeningResult {
  let score = 50
  const positiveSignals: string[] = []
  const riskSignals: string[] = []

  const email = (input.email || '').trim().toLowerCase()
  const [localPart = '', domain = ''] = email.split('@')

  // 1. Domain classification
  let domainType: AccessScreeningResult['domainType'] = 'consumer'
  if (!domain || DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    domainType = 'disposable'
    score -= 45
    riskSignals.push('Disposable / temporary email domain')
  } else if (
    domain.endsWith('.edu') ||
    domain.includes('.edu.') ||
    domain.endsWith('.gov') ||
    domain.endsWith('.ac.uk')
  ) {
    domainType = 'edu_gov'
    score += 15
    positiveSignals.push(`Verified institutional domain (${domain})`)
  } else if (!CONSUMER_EMAIL_DOMAINS.has(domain)) {
    domainType = 'business'
    score += 20
    positiveSignals.push(`Custom studio/business domain (@${domain})`)
  }

  // 2. Local-part / handle check
  for (const rule of SUSPICIOUS_HANDLE_PATTERNS) {
    if (rule.pattern.test(localPart)) {
      score -= rule.penalty
      riskSignals.push(`${rule.label} (${localPart}@)`)
    }
  }
  if (/\d{5,}$/.test(localPart)) {
    score -= 10
    riskSignals.push('Heavy trailing digits in email handle')
  }

  // 3. Identity & portfolio verification
  const cleanName = (input.fullName || '').trim()
  const nameTokens = cleanName.split(/\s+/).filter((t) => /[a-zA-Z\p{L}]{2,}/u.test(t))
  const nameMatchesHandle =
    cleanName.length > 0 && cleanName.toLowerCase().replace(/[^a-z0-9]/g, '') === localPart.replace(/[^a-z0-9]/g, '')

  if (nameTokens.length >= 2 && !nameMatchesHandle) {
    score += 12
    positiveSignals.push('Full First + Last name provided')
  } else if (nameMatchesHandle || !cleanName) {
    score -= 10
    riskSignals.push(
      nameMatchesHandle
        ? 'Display name mirrors email handle (no full name)'
        : 'No name provided'
    )
  }

  const company = (input.companyName || '').trim()
  if (company.length >= 2) {
    score += 10
    positiveSignals.push(`Studio / Company: ${company.slice(0, 40)}`)
  } else {
    riskSignals.push('No studio or company name')
  }

  const validRefUrl = isValidHttpUrl(input.referenceUrl)
  if (validRefUrl) {
    score += 18
    positiveSignals.push('Provided verifiable website / channel link')
  }

  // 4. Project intent depth vs reconnaissance/vague signals
  const details = (input.projectDetails || '').trim()
  const wordCount = details ? details.split(/\s+/).filter(Boolean).length : 0
  const requestedTier = (input.requestedTier || 'explorer').trim().toLowerCase()
  const isHighTier =
    requestedTier === 'pro' ||
    requestedTier === 'founding_operator' ||
    requestedTier === 'studio' ||
    requestedTier === 'enterprise'

  if (details && RECON_KEYWORD_PATTERNS.test(details)) {
    score -= 35
    riskSignals.push('Competitive / reverse-engineering keywords in project note')
  }

  if (!details) {
    score -= isHighTier ? 18 : 6
    riskSignals.push('No project description provided')
  } else if (wordCount <= 4 || details.length < 28) {
    score -= 14
    riskSignals.push(`Very brief project note (${wordCount} words)`)
  } else if (details.length >= 80 && PRODUCTION_INTENT_KEYWORDS.test(details)) {
    score += 15
    positiveSignals.push('Detailed creative production scope described')
  } else if (PRODUCTION_INTENT_KEYWORDS.test(details)) {
    score += 6
    positiveSignals.push('Mentions concrete video/production workflow')
  }

  // 5. Tier alignment vs proof
  if (isHighTier && domainType === 'consumer' && (!company || !validRefUrl) && details.length < 60) {
    score -= 15
    riskSignals.push(
      `High-tier request (${requestedTier}) on free email without studio proof`
    )
  } else if (requestedTier === 'explorer') {
    score += 5
    positiveSignals.push('Conservative Explorer tier request')
  }

  // 6. Burst / duplicate IP check
  if ((input.duplicateIpCount ?? 0) > 1) {
    score -= 25
    riskSignals.push(`Multiple pending requests (${input.duplicateIpCount}) from same IP`)
  }

  const trustScore = Math.max(0, Math.min(100, Math.round(score)))
  let riskLevel: AccessRiskLevel = 'review'
  let verdictLabel = 'Needs Vetting'
  let suggestedAction: AccessScreeningResult['suggestedAction'] = 'vet_via_jan_waitlist'

  if (trustScore >= 72 && riskSignals.length <= 1 && domainType !== 'disposable') {
    riskLevel = 'trusted'
    verdictLabel = 'Likely Legitimate'
    suggestedAction = 'approve_explorer'
  } else if (
    trustScore < 40 ||
    domainType === 'disposable' ||
    riskSignals.some((r) => r.includes('Red-flag') || r.includes('reverse-engineering'))
  ) {
    riskLevel = 'high_risk'
    verdictLabel = 'High Risk / Hold'
    suggestedAction = 'hold_or_decline'
  }

  return {
    trustScore,
    riskLevel,
    verdictLabel,
    domainType,
    positiveSignals,
    riskSignals,
    suggestedAction,
  }
}

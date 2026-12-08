import Whop from '@whop/sdk'
import { DEFAULT_WHOP_COMPANY_ID } from './tierCatalog'

let client: Whop | null = null
let runtimeConfigLoaded = false

function sanitizeEnvValue(val: string | undefined): string {
  return (val || '').replace(/\\n/g, '').trim()
}

/**
 * Hydrates Whop runtime configuration from `platform_runtime_config` in Postgres
 * when `WHOP_API_KEY` is not present in the serverless environment.
 */
export async function ensureWhopRuntimeConfig(): Promise<void> {
  if (sanitizeEnvValue(process.env.WHOP_API_KEY)) {
    if (!sanitizeEnvValue(process.env.WHOP_COMPANY_ID)) {
      process.env.WHOP_COMPANY_ID = DEFAULT_WHOP_COMPANY_ID
    }
    return
  }

  if (runtimeConfigLoaded || process.env.NODE_ENV === 'test') {
    return
  }

  try {
    const { sequelize } = await import('@/config/database')
    const [rows] = (await sequelize.query(
      `SELECT key, value FROM platform_runtime_config WHERE key IN ('WHOP_API_KEY', 'WHOP_COMPANY_ID', 'WHOP_WEBHOOK_SECRET', 'PAYMENT_PROVIDER', 'RESEND_API_KEY', 'RESEND_FROM_EMAIL')`
    )) as [Array<{ key: string; value: string }>, unknown]

    for (const row of rows || []) {
      const cleaned = sanitizeEnvValue(row.value)
      if (cleaned && !sanitizeEnvValue(process.env[row.key])) {
        process.env[row.key] = cleaned
      }
    }
    if (!sanitizeEnvValue(process.env.WHOP_COMPANY_ID)) {
      process.env.WHOP_COMPANY_ID = DEFAULT_WHOP_COMPANY_ID
    }
    runtimeConfigLoaded = true
  } catch (error) {
    console.warn('[WhopClient] Could not load runtime config from database:', error)
  }
}

/**
 * Normalize Whop webhook secret for `@whop/sdk` (`standardwebhooks`).
 * Whop's v1 webhook secrets use a raw `ws_<hex>` format which contains `_` and
 * must be Base64-encoded before passing to `standardwebhooks` (`new Whop({ webhookKey })`).
 */
export function normalizeWhopWebhookKey(rawSecret: string | null | undefined): string | null {
  const cleaned = sanitizeEnvValue(rawSecret ?? undefined)
  if (!cleaned) return null
  if (cleaned.startsWith('ws_')) {
    return Buffer.from(cleaned, 'utf8').toString('base64')
  }
  return cleaned
}

export function getWhopClient(): Whop {
  const apiKey = sanitizeEnvValue(process.env.WHOP_API_KEY)
  if (!apiKey) {
    throw new Error('WHOP_API_KEY is not configured')
  }

  if (client) return client

  const webhookKey = normalizeWhopWebhookKey(process.env.WHOP_WEBHOOK_SECRET)

  client = new Whop({
    apiKey,
    webhookKey,
  })

  return client
}

export function getWhopCompanyId(): string {
  return sanitizeEnvValue(process.env.WHOP_COMPANY_ID) || DEFAULT_WHOP_COMPANY_ID
}

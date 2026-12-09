import crypto from 'crypto'
import { QueryTypes, type Transaction } from 'sequelize'
import { sequelize, User, SubscriptionTier } from '@/models'
import { hasColumns } from '@/lib/database/schemaProbe'
import { ensureCreditLotsTable } from '@/lib/database/migrateCreditLots'
import { assignBalances, loadUserLots, saveUserLots } from '@/lib/credits/creditLotStore'
import {
  addDays,
  applyPackGrant,
  createLot,
  expireDueLots,
  sumLots,
  type CreditLedgerIntent,
  type CreditLot,
} from '@/lib/credits/creditLots'
import { writeLedgerIntents } from '@/services/CreditService'
import { hasActiveSubscriptionAccess } from '@/lib/billing/subscriptionAccess'
import {
  getDefaultCreditsForTier,
  getDefaultDurationDaysForTier,
  getPrelaunchTierPreset,
} from '@/lib/billing/prelaunchAccess'
import {
  assessPrelaunchAccessRequest,
  normalizeReferenceUrl,
  type AccessScreeningResult,
} from '@/lib/admin/accessScreening'
import { buildOfficialEmail, listUnsubscribeHeaders } from '@/lib/email/officialEmail'
import { getAppBaseUrl, sendEmail } from '@/lib/email/resendClient'
import { LEGAL_SUPPORT_EMAIL } from '@/config/legal/legalCopy'
import { isAdminEmail } from '@/lib/adminUtils'
import {
  createSingleUseWhopInvitePromo,
  resolveInviteCheckoutTierAndPlan,
} from '@/lib/billing/whopPromoService'

export type AccessRequestStatus = 'pending' | 'invited' | 'approved' | 'declined' | 'revoked'
export type AccessRequestType = 'initial_access' | 'additional_credits'
export type AdminCreditMode = 'set' | 'add' | 'keep'

export interface PrelaunchAccessRequestRecord {
  id: string
  email: string
  user_id: string | null
  full_name: string | null
  company_name: string | null
  use_case: string | null
  requested_tier: string | null
  requested_credits: number | null
  project_details: string | null
  request_type: AccessRequestType
  status: AccessRequestStatus
  granted_tier: string | null
  granted_credits: number | null
  granted_duration_days: number | null
  fulfilled_at: string | null
  admin_notes: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
  reference_url?: string | null
  source?: string | null
  notified_at?: string | null
  request_ip?: string | null
  user_agent?: string | null
  invite_tier?: string | null
  whop_promo_code?: string | null
  whop_promo_code_id?: string | null
  invite_discount_percent?: number | null
  invite_duration_months?: number | null
  invite_expires_at?: string | null
  invited_at?: string | null
  // Joined user fields (when listed in admin console)
  registered_user_id?: string | null
  user_subscription_status?: string | null
  user_tier_name?: string | null
  user_tier_display_name?: string | null
  user_total_credits?: number | null
  user_is_active?: boolean | null
  // Server-computed intent & risk screening assessment
  screening?: AccessScreeningResult
}

export interface AdminManagedUserSummary {
  id: string
  email: string
  username: string
  first_name: string | null
  last_name: string | null
  is_active: boolean
  subscription_status: string | null
  subscription_start_date: string | null
  subscription_end_date: string | null
  tier_id: string | null
  tier_name: string | null
  tier_display_name: string | null
  credits: number
  subscription_credits_monthly: number
  addon_credits: number
  one_time_tiers_purchased: string[]
  has_active_access: boolean
  created_at: string
  last_login: string | null
}

let prelaunchAccessTableReady = false

export async function ensurePrelaunchAccessTable(): Promise<void> {
  if (prelaunchAccessTableReady) return

  if (
    await hasColumns('prelaunch_access_requests', [
      'id',
      'email',
      'status',
      'request_type',
      'fulfilled_at',
      'reference_url',
      'source',
      'notified_at',
      'request_ip',
      'user_agent',
      'invite_tier',
      'whop_promo_code',
      'whop_promo_code_id',
      'invite_discount_percent',
      'invite_duration_months',
      'invite_expires_at',
      'invited_at',
    ])
  ) {
    prelaunchAccessTableReady = true
    return
  }

  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS prelaunch_access_requests (
      id UUID PRIMARY KEY,
      email VARCHAR(255) NOT NULL,
      user_id UUID NULL,
      full_name VARCHAR(200) NULL,
      company_name VARCHAR(200) NULL,
      use_case VARCHAR(100) NULL,
      requested_tier VARCHAR(64) NULL,
      requested_credits BIGINT NULL,
      project_details TEXT NULL,
      reference_url TEXT NULL,
      source VARCHAR(100) NULL,
      request_ip VARCHAR(64) NULL,
      user_agent VARCHAR(400) NULL,
      notified_at TIMESTAMPTZ NULL,
      invite_tier VARCHAR(64) NULL,
      whop_promo_code VARCHAR(80) NULL,
      whop_promo_code_id VARCHAR(120) NULL,
      invite_discount_percent INTEGER NULL,
      invite_duration_months INTEGER NULL,
      invite_expires_at TIMESTAMPTZ NULL,
      invited_at TIMESTAMPTZ NULL,
      request_type VARCHAR(32) NOT NULL DEFAULT 'initial_access',
      status VARCHAR(32) NOT NULL DEFAULT 'pending',
      granted_tier VARCHAR(64) NULL,
      granted_credits BIGINT NULL,
      granted_duration_days INTEGER NULL,
      fulfilled_at TIMESTAMPTZ NULL,
      admin_notes TEXT NULL,
      reviewed_by VARCHAR(255) NULL,
      reviewed_at TIMESTAMPTZ NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)
  await sequelize.query(`
    ALTER TABLE prelaunch_access_requests
      ADD COLUMN IF NOT EXISTS reference_url TEXT NULL,
      ADD COLUMN IF NOT EXISTS source VARCHAR(100) NULL,
      ADD COLUMN IF NOT EXISTS request_ip VARCHAR(64) NULL,
      ADD COLUMN IF NOT EXISTS user_agent VARCHAR(400) NULL,
      ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ NULL,
      ADD COLUMN IF NOT EXISTS invite_tier VARCHAR(64) NULL,
      ADD COLUMN IF NOT EXISTS whop_promo_code VARCHAR(80) NULL,
      ADD COLUMN IF NOT EXISTS whop_promo_code_id VARCHAR(120) NULL,
      ADD COLUMN IF NOT EXISTS invite_discount_percent INTEGER NULL,
      ADD COLUMN IF NOT EXISTS invite_duration_months INTEGER NULL,
      ADD COLUMN IF NOT EXISTS invite_expires_at TIMESTAMPTZ NULL,
      ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ NULL;
  `)
  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_prelaunch_access_email_lower
      ON prelaunch_access_requests (LOWER(email));
  `)
  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_prelaunch_access_status_created
      ON prelaunch_access_requests (status, created_at DESC);
  `)

  prelaunchAccessTableReady = true
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254
}

function isUuid(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    val.trim()
  )
}

function parseStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map(String)
  if (typeof val === 'string') {
    const trimmed = val.trim()
    if (!trimmed) return []
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) return parsed.map(String)
      } catch {
        // ignore
      }
    }
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      return trimmed
        .slice(1, -1)
        .split(',')
        .map((s) => s.replace(/^"|"$/g, '').trim())
        .filter(Boolean)
    }
  }
  return []
}

async function resolveTierRow(
  tierIdOrName: string,
  tx?: Transaction
): Promise<SubscriptionTier> {
  const preset = getPrelaunchTierPreset(tierIdOrName)
  let tier = await SubscriptionTier.findOne({
    where: { name: preset.dbTierName },
    ...(tx ? { transaction: tx } : {}),
  })

  if (!tier && !tx) {
    try {
      const { seedSubscriptionTiers } = await import('@/lib/database/seedSubscriptionTiers')
      await seedSubscriptionTiers()
      tier = await SubscriptionTier.findOne({ where: { name: preset.dbTierName } })
    } catch (err) {
      console.warn('[AccessControlService] Failed to auto-seed subscription_tiers:', err)
    }
  }

  if (!tier) {
    throw new Error(`Subscription tier "${preset.dbTierName}" not found in database`)
  }
  return tier
}

async function findUserByIdOrEmail(idOrEmail: string): Promise<User | null> {
  const clean = idOrEmail.trim()
  if (!clean) return null
  if (isUuid(clean)) {
    const byPk = await User.findByPk(clean)
    if (byPk) return byPk
  }
  const normalized = normalizeEmail(clean)
  return User.findOne({
    where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), normalized),
  })
}

export async function submitPrelaunchAccessRequest(input: {
  email: string
  userId?: string | null
  fullName?: string | null
  companyName?: string | null
  useCase?: string | null
  requestedTier?: string | null
  requestedCredits?: number | null
  projectDetails?: string | null
  referenceUrl?: string | null
  source?: string | null
  requestIp?: string | null
  userAgent?: string | null
  requestType?: AccessRequestType
}): Promise<PrelaunchAccessRequestRecord> {
  await ensurePrelaunchAccessTable()

  const email = normalizeEmail(input.email || '')
  if (!isValidEmail(email)) {
    throw new Error('Please provide a valid email address.')
  }

  const requestType: AccessRequestType =
    input.requestType === 'additional_credits' ? 'additional_credits' : 'initial_access'
  const fullName = input.fullName?.trim().slice(0, 200) || null
  const companyName = input.companyName?.trim().slice(0, 200) || null
  const useCase = input.useCase?.trim().slice(0, 100) || null
  const requestedTier = input.requestedTier?.trim().toLowerCase().slice(0, 64) || 'explorer'
  const requestedCredits =
    typeof input.requestedCredits === 'number' && Number.isFinite(input.requestedCredits)
      ? Math.max(0, Math.round(input.requestedCredits))
      : null
  const projectDetails = input.projectDetails?.trim().slice(0, 4000) || null
  const referenceUrl = normalizeReferenceUrl(input.referenceUrl)
  const source = input.source?.trim().slice(0, 100) || null
  const requestIp = input.requestIp?.trim().slice(0, 64) || null
  const userAgent = input.userAgent?.trim().slice(0, 400) || null

  let resolvedUserId = input.userId || null
  if (!resolvedUserId) {
    const existingUser = await findUserByIdOrEmail(email)
    if (existingUser) resolvedUserId = existingUser.id
  }

  const existingPending = await sequelize.query<PrelaunchAccessRequestRecord>(
    `
      SELECT *
      FROM prelaunch_access_requests
      WHERE LOWER(email) = :email
        AND status = 'pending'
        AND request_type = :requestType
      ORDER BY created_at DESC
      LIMIT 1
    `,
    {
      replacements: { email, requestType },
      type: QueryTypes.SELECT,
    }
  )

  if (existingPending.length > 0) {
    const rowId = existingPending[0].id
    const updated = await sequelize.query<PrelaunchAccessRequestRecord>(
      `
        UPDATE prelaunch_access_requests
        SET
          user_id = COALESCE(:userId, user_id),
          full_name = COALESCE(:fullName, full_name),
          company_name = COALESCE(:companyName, company_name),
          use_case = COALESCE(:useCase, use_case),
          requested_tier = COALESCE(:requestedTier, requested_tier),
          requested_credits = COALESCE(:requestedCredits, requested_credits),
          project_details = COALESCE(:projectDetails, project_details),
          reference_url = COALESCE(:referenceUrl, reference_url),
          source = COALESCE(:source, source),
          request_ip = COALESCE(:requestIp, request_ip),
          user_agent = COALESCE(:userAgent, user_agent),
          updated_at = NOW()
        WHERE id = :rowId
        RETURNING *
      `,
      {
        replacements: {
          rowId,
          userId: resolvedUserId,
          fullName,
          companyName,
          useCase,
          requestedTier,
          requestedCredits,
          projectDetails,
          referenceUrl,
          source,
          requestIp,
          userAgent,
        },
        type: QueryTypes.SELECT,
      }
    )
    return updated[0]
  }

  const id = crypto.randomUUID()
  const inserted = await sequelize.query<PrelaunchAccessRequestRecord>(
    `
      INSERT INTO prelaunch_access_requests (
        id,
        email,
        user_id,
        full_name,
        company_name,
        use_case,
        requested_tier,
        requested_credits,
        project_details,
        reference_url,
        source,
        request_ip,
        user_agent,
        request_type,
        status,
        created_at,
        updated_at
      )
      VALUES (
        :id,
        :email,
        :userId,
        :fullName,
        :companyName,
        :useCase,
        :requestedTier,
        :requestedCredits,
        :projectDetails,
        :referenceUrl,
        :source,
        :requestIp,
        :userAgent,
        :requestType,
        'pending',
        NOW(),
        NOW()
      )
      RETURNING *
    `,
    {
      replacements: {
        id,
        email,
        userId: resolvedUserId,
        fullName,
        companyName,
        useCase,
        requestedTier,
        requestedCredits,
        projectDetails,
        referenceUrl,
        source,
        requestIp,
        userAgent,
        requestType,
      },
      type: QueryTypes.SELECT,
    }
  )

  return inserted[0]
}

export async function getUserAccessRequests(
  email: string,
  userId?: string | null
): Promise<PrelaunchAccessRequestRecord[]> {
  await ensurePrelaunchAccessTable()
  const normalized = normalizeEmail(email || '')
  if (!normalized && !userId) return []

  return sequelize.query<PrelaunchAccessRequestRecord>(
    `
      SELECT *
      FROM prelaunch_access_requests
      WHERE LOWER(email) = :email
         OR (:userId IS NOT NULL AND user_id = :userId)
      ORDER BY created_at DESC
      LIMIT 10
    `,
    {
      replacements: { email: normalized, userId: userId || null },
      type: QueryTypes.SELECT,
    }
  )
}

async function applyAccessAndCreditsInTx(params: {
  tx: Transaction
  userId: string
  tierName: string | null // null or 'keep' keeps current tier; otherwise activates tier
  preResolvedTier?: SubscriptionTier | null
  credits: number
  creditMode: AdminCreditMode
  durationDays: number
  adminEmail: string
  adminNotes?: string | null
  refPrefix?: string
}): Promise<{
  user: User
  appliedTierName: string | null
  appliedTierDisplayName: string | null
  previousCredits: number
  newCredits: number
}> {
  const {
    tx,
    userId,
    tierName,
    preResolvedTier,
    credits,
    creditMode,
    durationDays,
    adminEmail,
    adminNotes,
    refPrefix = 'admin_access',
  } = params

  const user = await User.findByPk(userId, {
    transaction: tx,
    lock: tx.LOCK.UPDATE,
  })
  if (!user) {
    throw new Error('Target user not found')
  }

  const now = new Date()
  const safeDuration = Math.max(1, Math.min(3650, Math.round(durationDays || 30)))
  let appliedTier: SubscriptionTier | null = null

  if (tierName && tierName !== 'keep' && tierName !== 'none') {
    appliedTier = preResolvedTier ?? (await resolveTierRow(tierName, tx))
    user.subscription_tier_id = appliedTier.id
    user.subscription_status = 'active'
    user.is_active = true
    user.subscription_start_date = now
    user.subscription_end_date = addDays(now, safeDuration)

    if (appliedTier.name === 'explorer') {
      const existingPurchased = Array.isArray(user.one_time_tiers_purchased)
        ? user.one_time_tiers_purchased
        : []
      if (!existingPurchased.includes('explorer')) {
        user.one_time_tiers_purchased = [...existingPurchased, 'explorer']
      }
    }
  } else {
    user.is_active = true
  }

  const { lots } = await loadUserLots(user, now, tx)
  const expired = expireDueLots(lots, now)
  const previousCredits = sumLots(expired.lots)
  const safeCredits = Math.max(0, Math.round(Number(credits || 0)))
  const refTag = `${refPrefix}_${now.getTime()}`

  if (creditMode === 'set') {
    const isExplorer = appliedTier?.name === 'explorer'
    const isMonthlyTier = Boolean(appliedTier && appliedTier.name !== 'explorer')
    const lotSource = isExplorer ? 'explorer' : isMonthlyTier ? 'subscription' : 'addon'
    const lotExpiryDays = isExplorer
      ? Math.max(safeDuration, 90)
      : isMonthlyTier
        ? safeDuration
        : 365

    const nextLots: CreditLot[] =
      safeCredits > 0
        ? [
            createLot({
              source: lotSource,
              credits: safeCredits,
              purchasedAt: now,
              expiresAt: addDays(now, lotExpiryDays),
              ref: refTag,
            }),
          ]
        : []

    await saveUserLots(user.id, nextLots, tx)
    assignBalances(user, nextLots, now)

    const delta = safeCredits - previousCredits
    if (delta !== 0) {
      const intents: CreditLedgerIntent[] = [
        {
          delta,
          prev: previousCredits,
          next: safeCredits,
          reason: 'adjustment',
          creditType: lotSource === 'subscription' ? 'subscription' : 'addon',
          meta: {
            kind: 'admin_set_balance',
            tier: tierName,
            granted_by: adminEmail,
            notes: adminNotes || null,
          },
        },
      ]
      await writeLedgerIntents(user.id, intents, tx, refTag)
    }
  } else if (creditMode === 'add' && safeCredits > 0) {
    const granted = applyPackGrant({
      lots: expired.lots,
      source: 'addon',
      credits: safeCredits,
      now,
      ref: refTag,
      ledgerReason: 'adjustment',
      meta: {
        kind: 'admin_grant',
        tier: tierName,
        granted_by: adminEmail,
        notes: adminNotes || null,
      },
    })
    await saveUserLots(user.id, granted.lots, tx)
    assignBalances(user, granted.lots, now)
    await writeLedgerIntents(user.id, granted.intents, tx, refTag)
  } else {
    // 'keep': preserve current active lots while syncing expired clean-up
    await saveUserLots(user.id, expired.lots, tx)
    assignBalances(user, expired.lots, now)
  }

  await user.save({ transaction: tx })

  return {
    user,
    appliedTierName: appliedTier?.name ?? null,
    appliedTierDisplayName: appliedTier?.display_name ?? null,
    previousCredits,
    newCredits: Number(user.credits || 0),
  }
}

/**
 * Automatically fulfills an unfulfilled admin pre-approval as soon as the user
 * logs in or queries `/api/subscription/status`.
 */
export async function fulfillPendingApprovedGrantForUser(input: {
  id: string
  email?: string | null
}): Promise<boolean> {
  if (!input.email) return false
  await ensurePrelaunchAccessTable()
  await ensureCreditLotsTable()

  const normalized = normalizeEmail(input.email)
  const unfulfilled = await sequelize.query<PrelaunchAccessRequestRecord>(
    `
      SELECT *
      FROM prelaunch_access_requests
      WHERE LOWER(email) = :email
        AND status = 'approved'
        AND fulfilled_at IS NULL
      ORDER BY reviewed_at DESC NULLS LAST, updated_at DESC
      LIMIT 1
    `,
    {
      replacements: { email: normalized },
      type: QueryTypes.SELECT,
    }
  )

  if (unfulfilled.length === 0) return false

  const reqHint = unfulfilled[0]
  const hintTierName =
    reqHint.request_type === 'additional_credits'
      ? 'keep'
      : reqHint.granted_tier || reqHint.requested_tier || 'explorer'
  const preResolvedTier =
    hintTierName && hintTierName !== 'keep' && hintTierName !== 'none'
      ? await resolveTierRow(hintTierName)
      : null

  return sequelize.transaction(async (tx) => {
    const lockedRows = await sequelize.query<PrelaunchAccessRequestRecord>(
      `
        SELECT *
        FROM prelaunch_access_requests
        WHERE id = :id
          AND status = 'approved'
          AND fulfilled_at IS NULL
        FOR UPDATE
      `,
      {
        replacements: { id: unfulfilled[0].id },
        type: QueryTypes.SELECT,
        transaction: tx,
      }
    )

    if (lockedRows.length === 0) return false
    const reqRow = lockedRows[0]
    const targetTier = reqRow.granted_tier || reqRow.requested_tier || 'explorer'
    const targetCredits =
      reqRow.granted_credits !== null && reqRow.granted_credits !== undefined
        ? Number(reqRow.granted_credits)
        : getDefaultCreditsForTier(targetTier)
    const targetDuration =
      reqRow.granted_duration_days || getDefaultDurationDaysForTier(targetTier)
    const creditMode: AdminCreditMode =
      reqRow.request_type === 'additional_credits' ? 'add' : 'set'

    await applyAccessAndCreditsInTx({
      tx,
      userId: input.id,
      tierName: reqRow.request_type === 'additional_credits' ? 'keep' : targetTier,
      preResolvedTier:
        reqRow.request_type === 'additional_credits' ? null : preResolvedTier,
      credits: targetCredits,
      creditMode,
      durationDays: targetDuration,
      adminEmail: reqRow.reviewed_by || 'admin_preapproval',
      adminNotes: reqRow.admin_notes,
      refPrefix: 'prelaunch_auto_fulfill',
    })

    await sequelize.query(
      `
        UPDATE prelaunch_access_requests
        SET fulfilled_at = NOW(),
            user_id = :userId,
            updated_at = NOW()
        WHERE id = :id
      `,
      {
        replacements: { id: reqRow.id, userId: input.id },
        transaction: tx,
      }
    )

    return true
  })
}

export async function adminGrantUserAccessAndCredits(input: {
  requestId?: string | null
  targetEmailOrUserId?: string | null
  tierName?: string | null // 'explorer' | 'hobbyist' | 'starter' | 'pro' | 'founding_operator' | 'studio' | 'enterprise' | 'keep'
  credits: number
  creditMode?: AdminCreditMode
  durationDays?: number
  adminEmail: string
  adminNotes?: string | null
}): Promise<{
  fulfilledImmediately: boolean
  email: string
  userId: string | null
  tierName: string | null
  newCredits: number
  message: string
}> {
  await ensurePrelaunchAccessTable()
  await ensureCreditLotsTable()

  let reqRow: PrelaunchAccessRequestRecord | null = null
  if (input.requestId) {
    const rows = await sequelize.query<PrelaunchAccessRequestRecord>(
      `SELECT * FROM prelaunch_access_requests WHERE id = :id LIMIT 1`,
      {
        replacements: { id: input.requestId },
        type: QueryTypes.SELECT,
      }
    )
    reqRow = rows[0] || null
    if (!reqRow) {
      throw new Error('Access request not found')
    }
  }

  const targetIdentifier = (
    input.targetEmailOrUserId ||
    reqRow?.user_id ||
    reqRow?.email ||
    ''
  ).trim()

  if (!targetIdentifier) {
    throw new Error('Target email or user ID is required')
  }

  const user = await findUserByIdOrEmail(targetIdentifier)
  const resolvedEmail = normalizeEmail(
    user?.email || reqRow?.email || targetIdentifier
  )

  const effectiveTier =
    input.tierName ??
    (reqRow?.request_type === 'additional_credits'
      ? 'keep'
      : reqRow?.requested_tier || 'explorer')
  const effectiveCredits = Math.max(0, Math.round(Number(input.credits ?? 0)))
  const effectiveMode: AdminCreditMode =
    input.creditMode ||
    (reqRow?.request_type === 'additional_credits' ? 'add' : 'set')
  const effectiveDuration =
    input.durationDays || getDefaultDurationDaysForTier(effectiveTier)
  const notes = input.adminNotes?.trim().slice(0, 2000) || null

  if (user) {
    // Resolve tier (and run auto-seed if needed) BEFORE opening sequelize.transaction
    // because DB_POOL_MAX=1 cannot acquire a second connection while a transaction holds the slot.
    const preResolvedTier =
      effectiveTier && effectiveTier !== 'keep' && effectiveTier !== 'none'
        ? await resolveTierRow(effectiveTier)
        : null

    const txResult = await sequelize.transaction(async (tx) => {
      const applied = await applyAccessAndCreditsInTx({
        tx,
        userId: user.id,
        tierName: effectiveTier,
        preResolvedTier,
        credits: effectiveCredits,
        creditMode: effectiveMode,
        durationDays: effectiveDuration,
        adminEmail: input.adminEmail,
        adminNotes: notes,
        refPrefix: 'admin_grant',
      })

      if (reqRow) {
        await sequelize.query(
          `
            UPDATE prelaunch_access_requests
            SET status = 'approved',
                user_id = :userId,
                granted_tier = :grantedTier,
                granted_credits = :grantedCredits,
                granted_duration_days = :durationDays,
                fulfilled_at = NOW(),
                admin_notes = COALESCE(:adminNotes, admin_notes),
                reviewed_by = :adminEmail,
                reviewed_at = NOW(),
                updated_at = NOW()
            WHERE id = :id
          `,
          {
            replacements: {
              id: reqRow.id,
              userId: user.id,
              grantedTier: effectiveTier,
              grantedCredits: effectiveCredits,
              durationDays: effectiveDuration,
              adminNotes: notes,
              adminEmail: input.adminEmail,
            },
            transaction: tx,
          }
        )
      } else {
        // Also close out any pending initial request for this email so queue stays tidy
        await sequelize.query(
          `
            UPDATE prelaunch_access_requests
            SET status = 'approved',
                user_id = :userId,
                granted_tier = :grantedTier,
                granted_credits = :grantedCredits,
                granted_duration_days = :durationDays,
                fulfilled_at = NOW(),
                admin_notes = COALESCE(:adminNotes, admin_notes),
                reviewed_by = :adminEmail,
                reviewed_at = NOW(),
                updated_at = NOW()
            WHERE LOWER(email) = :email
              AND status = 'pending'
          `,
          {
            replacements: {
              email: resolvedEmail,
              userId: user.id,
              grantedTier: effectiveTier,
              grantedCredits: effectiveCredits,
              durationDays: effectiveDuration,
              adminNotes: notes,
              adminEmail: input.adminEmail,
            },
            transaction: tx,
          }
        )
      }

      return applied
    })

    return {
      fulfilledImmediately: true,
      email: user.email,
      userId: user.id,
      tierName: txResult.appliedTierName || effectiveTier,
      newCredits: txResult.newCredits,
      message: `Activated ${user.email} (${txResult.newCredits.toLocaleString()} available credits).`,
    }
  }

  // User hasn't created their password account yet — store pre-approval for automatic fulfillment on signup/login!
  if (!isValidEmail(resolvedEmail)) {
    throw new Error('User not found and identifier is not a valid email address.')
  }

  const preapproveTier =
    !effectiveTier || effectiveTier === 'keep' ? 'explorer' : effectiveTier

  if (reqRow) {
    await sequelize.query(
      `
        UPDATE prelaunch_access_requests
        SET status = 'approved',
            granted_tier = :grantedTier,
            granted_credits = :grantedCredits,
            granted_duration_days = :durationDays,
            fulfilled_at = NULL,
            admin_notes = COALESCE(:adminNotes, admin_notes),
            reviewed_by = :adminEmail,
            reviewed_at = NOW(),
            updated_at = NOW()
        WHERE id = :id
      `,
      {
        replacements: {
          id: reqRow.id,
          grantedTier: preapproveTier,
          grantedCredits: effectiveCredits,
          durationDays: effectiveDuration,
          adminNotes: notes,
          adminEmail: input.adminEmail,
        },
      }
    )
  } else {
    await sequelize.query(
      `
        INSERT INTO prelaunch_access_requests (
          id,
          email,
          requested_tier,
          requested_credits,
          request_type,
          status,
          granted_tier,
          granted_credits,
          granted_duration_days,
          fulfilled_at,
          admin_notes,
          reviewed_by,
          reviewed_at,
          created_at,
          updated_at
        )
        VALUES (
          :id,
          :email,
          :grantedTier,
          :grantedCredits,
          'initial_access',
          'approved',
          :grantedTier,
          :grantedCredits,
          :durationDays,
          NULL,
          :adminNotes,
          :adminEmail,
          NOW(),
          NOW(),
          NOW()
        )
      `,
      {
        replacements: {
          id: crypto.randomUUID(),
          email: resolvedEmail,
          grantedTier: preapproveTier,
          grantedCredits: effectiveCredits,
          durationDays: effectiveDuration,
          adminNotes: notes,
          adminEmail: input.adminEmail,
        },
      }
    )
  }

  return {
    fulfilledImmediately: false,
    email: resolvedEmail,
    userId: null,
    tierName: preapproveTier,
    newCredits: effectiveCredits,
    message: `Pre-approved ${resolvedEmail} for ${preapproveTier} (${effectiveCredits.toLocaleString()} credits). Access & credits will activate automatically when they sign up.`,
  }
}

export async function adminRevokeUserAccess(input: {
  targetEmailOrUserId: string
  clearCredits?: boolean
  adminEmail: string
  adminNotes?: string | null
}): Promise<{ email: string; userId: string | null; message: string }> {
  await ensurePrelaunchAccessTable()
  await ensureCreditLotsTable()

  const user = await findUserByIdOrEmail(input.targetEmailOrUserId)
  const normalizedEmail = normalizeEmail(user?.email || input.targetEmailOrUserId)
  const notes = input.adminNotes?.trim().slice(0, 2000) || null

  if (user) {
    await sequelize.transaction(async (tx) => {
      const lockedUser = await User.findByPk(user.id, {
        transaction: tx,
        lock: tx.LOCK.UPDATE,
      })
      if (!lockedUser) return

      lockedUser.subscription_status = 'cancelled'
      lockedUser.subscription_tier_id = null
      lockedUser.subscription_end_date = new Date()
      lockedUser.one_time_tiers_purchased = []

      if (input.clearCredits) {
        const now = new Date()
        const { lots } = await loadUserLots(lockedUser, now, tx)
        const prevBalance = sumLots(expireDueLots(lots, now).lots)
        await saveUserLots(lockedUser.id, [], tx)
        assignBalances(lockedUser, [], now)
        if (prevBalance > 0) {
          await writeLedgerIntents(
            lockedUser.id,
            [
              {
                delta: -prevBalance,
                prev: prevBalance,
                next: 0,
                reason: 'adjustment',
                creditType: null,
                meta: {
                  kind: 'admin_revoke_clear_credits',
                  revoked_by: input.adminEmail,
                  notes,
                },
              },
            ],
            tx,
            `admin_revoke_${now.getTime()}`
          )
        }
      }

      await lockedUser.save({ transaction: tx })
    })
  }

  if (normalizedEmail) {
    await sequelize.query(
      `
        UPDATE prelaunch_access_requests
        SET status = 'revoked',
            admin_notes = COALESCE(:adminNotes, admin_notes),
            reviewed_by = :adminEmail,
            reviewed_at = NOW(),
            updated_at = NOW()
        WHERE LOWER(email) = :email
          AND status IN ('pending', 'approved')
      `,
      {
        replacements: {
          email: normalizedEmail,
          adminNotes: notes,
          adminEmail: input.adminEmail,
        },
      }
    )
  }

  return {
    email: user?.email || normalizedEmail,
    userId: user?.id || null,
    message: `Revoked Studio access for ${user?.email || normalizedEmail}${
      input.clearCredits ? ' and cleared credits to 0.' : '.'
    }`,
  }
}

export async function adminDeclineAccessRequest(input: {
  requestId: string
  adminEmail: string
  adminNotes?: string | null
}): Promise<{ id: string; email: string; message: string }> {
  await ensurePrelaunchAccessTable()

  const rows = await sequelize.query<PrelaunchAccessRequestRecord>(
    `
      UPDATE prelaunch_access_requests
      SET status = 'declined',
          admin_notes = COALESCE(:adminNotes, admin_notes),
          reviewed_by = :adminEmail,
          reviewed_at = NOW(),
          updated_at = NOW()
      WHERE id = :id
      RETURNING *
    `,
    {
      replacements: {
        id: input.requestId,
        adminNotes: input.adminNotes?.trim().slice(0, 2000) || null,
        adminEmail: input.adminEmail,
      },
      type: QueryTypes.SELECT,
    }
  )

  if (rows.length === 0) {
    throw new Error('Access request not found')
  }

  return {
    id: rows[0].id,
    email: rows[0].email,
    message: `Declined access request from ${rows[0].email}.`,
  }
}

export async function getAdminAccessDashboardData(options: {
  requestStatus?: string
  userFilter?: string
  search?: string
  limit?: number
}): Promise<{
  stats: {
    pendingRequests: number
    invitedRequests: number
    approvedRequests: number
    activeUsers: number
    totalUsers: number
    totalActiveCredits: number
  }
  requests: PrelaunchAccessRequestRecord[]
  users: AdminManagedUserSummary[]
}> {
  await ensurePrelaunchAccessTable()

  const limit = Math.min(200, Math.max(10, Number(options.limit || 100)))
  const searchRaw = (options.search || '').trim().toLowerCase()
  const searchPattern = searchRaw ? `%${searchRaw}%` : null
  const requestStatus = (options.requestStatus || 'all').trim().toLowerCase()
  const userFilter = (options.userFilter || 'all').trim().toLowerCase()

  const reqStatsRows = await sequelize.query<{
    pending_count: string
    invited_count: string
    approved_count: string
  }>(
    `
      SELECT
        COUNT(*) FILTER (WHERE status = 'pending')::text AS pending_count,
        COUNT(*) FILTER (WHERE status = 'invited')::text AS invited_count,
        COUNT(*) FILTER (WHERE status = 'approved')::text AS approved_count
      FROM prelaunch_access_requests
    `,
    { type: QueryTypes.SELECT }
  )
  const userStatsRows = await sequelize.query<{
    total_users: string
    active_users: string
    total_credits: string
  }>(
    `
      SELECT
        COUNT(*)::text AS total_users,
        COUNT(*) FILTER (
          WHERE is_active = true
            AND (
              subscription_status IN ('active', 'trial')
              OR one_time_tiers_purchased::text ILIKE '%explorer%'
              OR one_time_tiers_purchased::text ILIKE '%trial%'
            )
        )::text AS active_users,
        COALESCE(SUM(GREATEST(COALESCE(credits, 0), 0)), 0)::text AS total_credits
      FROM users
    `,
    { type: QueryTypes.SELECT }
  )

  const requestWhereClauses: string[] = ['1 = 1']
  if (
    requestStatus === 'pending' ||
    requestStatus === 'invited' ||
    requestStatus === 'approved' ||
    requestStatus === 'declined' ||
    requestStatus === 'revoked'
  ) {
    requestWhereClauses.push(`r.status = :requestStatus`)
  }
  if (searchPattern) {
    requestWhereClauses.push(
      `(LOWER(r.email) LIKE :searchPattern OR LOWER(COALESCE(r.full_name, '')) LIKE :searchPattern OR LOWER(COALESCE(r.company_name, '')) LIKE :searchPattern)`
    )
  }

  const requests = await sequelize.query<PrelaunchAccessRequestRecord>(
    `
      SELECT
        r.*,
        u.id AS registered_user_id,
        u.subscription_status AS user_subscription_status,
        t.name::text AS user_tier_name,
        t.display_name AS user_tier_display_name,
        COALESCE(u.credits, 0)::bigint AS user_total_credits,
        u.is_active AS user_is_active
      FROM prelaunch_access_requests r
      LEFT JOIN users u ON LOWER(u.email) = LOWER(r.email)
      LEFT JOIN subscription_tiers t ON t.id = u.subscription_tier_id
      WHERE ${requestWhereClauses.join(' AND ')}
      ORDER BY
        CASE
          WHEN r.status = 'pending' THEN 0
          WHEN r.status = 'invited' THEN 1
          ELSE 2
        END ASC,
        r.created_at DESC
      LIMIT :limit
    `,
    {
      replacements: {
        requestStatus,
        searchPattern,
        limit,
      },
      type: QueryTypes.SELECT,
    }
  )

  const userWhereClauses: string[] = ['1 = 1']
  if (searchPattern) {
    userWhereClauses.push(
      `(LOWER(u.email) LIKE :searchPattern OR LOWER(u.username) LIKE :searchPattern OR LOWER(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')) LIKE :searchPattern)`
    )
  }

  const rawUsers = await sequelize.query<{
    id: string
    email: string
    username: string
    first_name: string | null
    last_name: string | null
    is_active: boolean
    subscription_status: string | null
    subscription_start_date: string | null
    subscription_end_date: string | null
    tier_id: string | null
    tier_name: string | null
    tier_display_name: string | null
    credits: string | number | null
    subscription_credits_monthly: string | number | null
    addon_credits: string | number | null
    one_time_tiers_purchased: unknown
    created_at: string
    last_login: string | null
  }>(
    `
      SELECT
        u.id,
        u.email,
        u.username,
        u.first_name,
        u.last_name,
        u.is_active,
        u.subscription_status::text AS subscription_status,
        u.subscription_start_date,
        u.subscription_end_date,
        u.subscription_tier_id AS tier_id,
        t.name::text AS tier_name,
        t.display_name AS tier_display_name,
        COALESCE(u.credits, 0) AS credits,
        COALESCE(u.subscription_credits_monthly, 0) AS subscription_credits_monthly,
        COALESCE(u.addon_credits, 0) AS addon_credits,
        u.one_time_tiers_purchased,
        u.created_at,
        u.last_login
      FROM users u
      LEFT JOIN subscription_tiers t ON t.id = u.subscription_tier_id
      WHERE ${userWhereClauses.join(' AND ')}
      ORDER BY u.created_at DESC
      LIMIT :limit
    `,
    {
      replacements: { searchPattern, limit },
      type: QueryTypes.SELECT,
    }
  )

  const mappedUsers: AdminManagedUserSummary[] = rawUsers
    .map((u) => {
      const purchased = parseStringArray(u.one_time_tiers_purchased)
      const activeAccess =
        Boolean(u.is_active) &&
        hasActiveSubscriptionAccess({
          subscriptionStatus: u.subscription_status,
          tierName: u.tier_name,
          tierId: u.tier_id,
          oneTimeTiersPurchased: purchased,
        })
      return {
        id: u.id,
        email: u.email,
        username: u.username,
        first_name: u.first_name,
        last_name: u.last_name,
        is_active: Boolean(u.is_active),
        subscription_status: u.subscription_status,
        subscription_start_date: u.subscription_start_date,
        subscription_end_date: u.subscription_end_date,
        tier_id: u.tier_id,
        tier_name: u.tier_name,
        tier_display_name: u.tier_display_name,
        credits: Number(u.credits || 0),
        subscription_credits_monthly: Number(u.subscription_credits_monthly || 0),
        addon_credits: Number(u.addon_credits || 0),
        one_time_tiers_purchased: purchased,
        has_active_access: activeAccess,
        created_at: u.created_at,
        last_login: u.last_login,
      }
    })
    .filter((u) => {
      if (userFilter === 'active') return u.has_active_access
      if (userFilter === 'no_access') return !u.has_active_access
      return true
    })

  const ipCounts = new Map<string, number>()
  for (const r of requests) {
    const ip = r.request_ip?.trim()
    if (ip) {
      ipCounts.set(ip, (ipCounts.get(ip) || 0) + 1)
    }
  }

  return {
    stats: {
      pendingRequests: Number(reqStatsRows[0]?.pending_count || 0),
      invitedRequests: Number(reqStatsRows[0]?.invited_count || 0),
      approvedRequests: Number(reqStatsRows[0]?.approved_count || 0),
      activeUsers: Number(userStatsRows[0]?.active_users || 0),
      totalUsers: Number(userStatsRows[0]?.total_users || 0),
      totalActiveCredits: Number(userStatsRows[0]?.total_credits || 0),
    },
    requests: requests.map((r) => {
      const requestedCreditsNum =
        r.requested_credits !== null && r.requested_credits !== undefined
          ? Number(r.requested_credits)
          : null
      const ip = r.request_ip?.trim() || ''
      const screening = assessPrelaunchAccessRequest({
        email: r.email,
        fullName: r.full_name,
        companyName: r.company_name,
        referenceUrl: r.reference_url,
        useCase: r.use_case,
        requestedTier: r.requested_tier,
        requestedCredits: requestedCreditsNum,
        projectDetails: r.project_details,
        source: r.source,
        duplicateIpCount: ip ? ipCounts.get(ip) || 1 : 1,
        accountRegistered: Boolean(r.registered_user_id),
      })

      return {
        ...r,
        requested_credits: requestedCreditsNum,
        granted_credits:
          r.granted_credits !== null && r.granted_credits !== undefined
            ? Number(r.granted_credits)
            : null,
        user_total_credits:
          r.user_total_credits !== null && r.user_total_credits !== undefined
            ? Number(r.user_total_credits)
            : null,
        invite_discount_percent:
          r.invite_discount_percent !== null && r.invite_discount_percent !== undefined
            ? Number(r.invite_discount_percent)
            : null,
        invite_duration_months:
          r.invite_duration_months !== null && r.invite_duration_months !== undefined
            ? Number(r.invite_duration_months)
            : null,
        screening,
      }
    }),
    users: mappedUsers,
  }
}

export interface JanuaryWaitlistNoticeResult {
  sentCount: number
  skippedCount: number
  failedCount: number
  sentEmails: string[]
  skippedEmails: string[]
  errors: Array<{ email: string; error: string }>
}

function buildJanuaryNoticeNote(existingNotes: string | null, adminEmail: string): string {
  const stamp = new Date().toISOString().slice(0, 10)
  const entry = `[Jan early-access notice sent by ${adminEmail} on ${stamp}]`
  return existingNotes ? `${existingNotes}\n${entry}` : entry
}

export async function adminSendJanuaryWaitlistNotice(input: {
  adminEmail: string
  requestId?: string | null
  onlyTrustedAndReview?: boolean
  includeAlreadyNotified?: boolean
}): Promise<JanuaryWaitlistNoticeResult> {
  await ensurePrelaunchAccessTable()

  const requestId = input.requestId?.trim() || null
  let targets: PrelaunchAccessRequestRecord[]

  if (requestId) {
    if (!isUuid(requestId)) {
      throw new Error('Invalid access request ID.')
    }
    targets = await sequelize.query<PrelaunchAccessRequestRecord>(
      `
        SELECT
          r.*,
          u.id AS registered_user_id
        FROM prelaunch_access_requests r
        LEFT JOIN users u ON LOWER(u.email) = LOWER(r.email)
        WHERE r.id = :requestId
        LIMIT 1
      `,
      {
        replacements: { requestId },
        type: QueryTypes.SELECT,
      }
    )
    if (targets.length === 0) {
      throw new Error('Access request not found.')
    }
  } else {
    const notifiedClause = input.includeAlreadyNotified ? '' : 'AND r.notified_at IS NULL'
    targets = await sequelize.query<PrelaunchAccessRequestRecord>(
      `
        SELECT
          r.*,
          u.id AS registered_user_id
        FROM prelaunch_access_requests r
        LEFT JOIN users u ON LOWER(u.email) = LOWER(r.email)
        WHERE r.status = 'pending'
          AND r.request_type = 'initial_access'
          ${notifiedClause}
        ORDER BY r.created_at ASC
        LIMIT 100
      `,
      { type: QueryTypes.SELECT }
    )
  }

  const ipCounts = new Map<string, number>()
  for (const r of targets) {
    const ip = r.request_ip?.trim()
    if (ip) ipCounts.set(ip, (ipCounts.get(ip) || 0) + 1)
  }

  const appUrl = getAppBaseUrl()
  const sentEmails: string[] = []
  const skippedEmails: string[] = []
  const errors: Array<{ email: string; error: string }> = []

  for (const row of targets) {
    const requestedCreditsNum =
      row.requested_credits !== null && row.requested_credits !== undefined
        ? Number(row.requested_credits)
        : null
    const ip = row.request_ip?.trim() || ''
    const screening = assessPrelaunchAccessRequest({
      email: row.email,
      fullName: row.full_name,
      companyName: row.company_name,
      referenceUrl: row.reference_url,
      useCase: row.use_case,
      requestedTier: row.requested_tier,
      requestedCredits: requestedCreditsNum,
      projectDetails: row.project_details,
      source: row.source,
      duplicateIpCount: ip ? ipCounts.get(ip) || 1 : 1,
      accountRegistered: Boolean(row.registered_user_id),
    })

    // Bulk sends automatically protect against outreach to high-risk or suspicious accounts;
    // single-request sends remain available when an admin explicitly triggers them.
    if (!requestId && input.onlyTrustedAndReview !== false && screening.riskLevel === 'high_risk') {
      skippedEmails.push(row.email)
      continue
    }

    const firstName = row.full_name?.trim().split(/\s+/)[0] || null
    const greeting = firstName ? `Hi ${firstName},` : 'Hello,'
    const unsubscribeUrl = `${appUrl}/unsubscribe?email=${encodeURIComponent(row.email)}`
    const preset = getPrelaunchTierPreset(row.requested_tier)

    const officialMail = buildOfficialEmail({
      preheader: 'SceneFlow AI Studio Early Access Program (EAP) starts in January 2027 — your request is on our priority list.',
      heading: 'SceneFlow AI Studio Early Access Starts in January 2027',
      paragraphs: [
        greeting,
        `Thank you for requesting early access to SceneFlow AI Studio (${preset.label} tier). We wanted to share a quick schedule update: we are finalizing production capacity and starting our Early Access Program (EAP) cohort in January 2027.`,
        `Your request is active on our waitlist, and we will contact you at ${row.email} as soon as January 2027 EAP onboarding opens so you can enter Studio right away.`,
        'If you would like to share a link to your studio, YouTube channel, portfolio, or intended film project to help prioritize onboarding, simply reply to this email.',
      ],
      ctaLabel: 'Visit SceneFlow AI Studio',
      ctaUrl: appUrl,
      whyReceived: `You received this update because an Early Access Program request was submitted for ${row.email} at SceneFlow AI Studio.`,
      unsubscribeUrl,
    })

    try {
      await sendEmail({
        to: row.email,
        subject: 'SceneFlow AI Studio — Early Access Program Starts in January 2027',
        html: officialMail.html,
        text: officialMail.text,
        replyTo: LEGAL_SUPPORT_EMAIL,
        headers: listUnsubscribeHeaders(unsubscribeUrl),
        allowFallbackFrom: false,
      })

      const updatedNotes = buildJanuaryNoticeNote(row.admin_notes, input.adminEmail)
      await sequelize.query(
        `
          UPDATE prelaunch_access_requests
          SET
            notified_at = NOW(),
            admin_notes = :updatedNotes,
            updated_at = NOW()
          WHERE id = :id
        `,
        {
          replacements: { id: row.id, updatedNotes },
          type: QueryTypes.UPDATE,
        }
      )

      sentEmails.push(row.email)
    } catch (err) {
      errors.push({
        email: row.email,
        error: err instanceof Error ? err.message : 'Failed to send notice email',
      })
    }
  }

  return {
    sentCount: sentEmails.length,
    skippedCount: skippedEmails.length,
    failedCount: errors.length,
    sentEmails,
    skippedEmails,
    errors,
  }
}

export interface InviteCheckoutEligibility {
  allowed: boolean
  reason: 'admin' | 'invited' | 'active_subscription' | 'none'
  inviteRequest: PrelaunchAccessRequestRecord | null
}

/**
 * Determines whether a user can unlock Whop checkout while global PRELAUNCH_ACCESS_ONLY is active:
 * 1. Admins always allowed
 * 2. Active recurring subscribers allowed (to upgrade plans or buy Add-On credit packs)
 * 3. Users with an unexpired 'invited' pre-launch access request allowed
 */
export async function canUserUseInviteWhopCheckout(input: {
  userId?: string | null
  email?: string | null
}): Promise<InviteCheckoutEligibility> {
  const email = input.email ? normalizeEmail(input.email) : ''
  const userId = input.userId?.trim() || null

  if (email && isAdminEmail(email)) {
    return { allowed: true, reason: 'admin', inviteRequest: null }
  }

  await ensurePrelaunchAccessTable()

  if (userId || email) {
    const inviteRows = await sequelize.query<PrelaunchAccessRequestRecord>(
      `
        SELECT *
        FROM prelaunch_access_requests
        WHERE status = 'invited'
          AND (invite_expires_at IS NULL OR invite_expires_at > NOW())
          AND (
            (:email <> '' AND LOWER(email) = :email)
            OR (:userId IS NOT NULL AND user_id = :userId)
          )
        ORDER BY invited_at DESC NULLS LAST, updated_at DESC
        LIMIT 1
      `,
      {
        replacements: { email, userId },
        type: QueryTypes.SELECT,
      }
    )

    if (inviteRows.length > 0) {
      return {
        allowed: true,
        reason: 'invited',
        inviteRequest: inviteRows[0],
      }
    }
  }

  if (userId) {
    const subRows = await sequelize.query<{
      subscription_status: string | null
      is_active: boolean
      tier_name: string | null
      is_one_time: boolean | null
    }>(
      `
        SELECT
          u.subscription_status::text AS subscription_status,
          u.is_active,
          t.name::text AS tier_name,
          t.is_one_time
        FROM users u
        LEFT JOIN subscription_tiers t ON t.id = u.subscription_tier_id
        WHERE u.id = :userId
        LIMIT 1
      `,
      {
        replacements: { userId },
        type: QueryTypes.SELECT,
      }
    )

    const row = subRows[0]
    if (
      row &&
      row.is_active &&
      row.subscription_status === 'active' &&
      row.is_one_time === false
    ) {
      return {
        allowed: true,
        reason: 'active_subscription',
        inviteRequest: null,
      }
    }
  }

  return { allowed: false, reason: 'none', inviteRequest: null }
}

/**
 * Transitions any open 'invited' request row for a user/email to 'approved' once Whop checkout succeeds.
 */
export async function markWhopInviteFulfilledForUser(
  userId: string,
  email?: string | null
): Promise<number> {
  await ensurePrelaunchAccessTable()

  let resolvedEmail = email ? normalizeEmail(email) : ''
  if (!resolvedEmail && userId) {
    const found = await findUserByIdOrEmail(userId)
    if (found?.email) resolvedEmail = normalizeEmail(found.email)
  }

  const rows = await sequelize.query<{ id: string }>(
    `
      UPDATE prelaunch_access_requests
      SET
        status = 'approved',
        user_id = COALESCE(user_id, :userId),
        granted_tier = COALESCE(invite_tier, granted_tier),
        fulfilled_at = COALESCE(fulfilled_at, NOW()),
        updated_at = NOW()
      WHERE status = 'invited'
        AND (
          user_id = :userId
          OR (:email <> '' AND LOWER(email) = :email)
        )
      RETURNING id
    `,
    {
      replacements: { userId, email: resolvedEmail },
      type: QueryTypes.SELECT,
    }
  )

  return rows.length
}

export interface WhopInviteApprovalResult {
  id: string
  email: string
  tierName: string
  promoCode: string | null
  promoCodeId: string | null
  discountPercent: number
  durationMonths: number
  expiresAt: string | null
  emailSent: boolean
  emailError?: string
  message: string
}

export async function adminApproveWithWhopInvite(input: {
  requestId?: string | null
  targetEmailOrUserId?: string | null
  tierName?: string | null
  discountPercent?: number
  durationMonths?: number
  expiresInDays?: number
  adminEmail: string
  adminNotes?: string | null
  sendEmailNotice?: boolean
}): Promise<WhopInviteApprovalResult> {
  await ensurePrelaunchAccessTable()

  let reqRow: PrelaunchAccessRequestRecord | null = null
  if (input.requestId) {
    if (!isUuid(input.requestId)) {
      throw new Error('Invalid access request ID')
    }
    const found = await sequelize.query<PrelaunchAccessRequestRecord>(
      `SELECT * FROM prelaunch_access_requests WHERE id = :id LIMIT 1`,
      { replacements: { id: input.requestId }, type: QueryTypes.SELECT }
    )
    reqRow = found[0] || null
    if (!reqRow) {
      throw new Error('Access request not found')
    }
  }

  const targetIdentifier = (
    input.targetEmailOrUserId ||
    reqRow?.user_id ||
    reqRow?.email ||
    ''
  ).trim()

  if (!targetIdentifier) {
    throw new Error('Target email or user ID is required')
  }

  const user = await findUserByIdOrEmail(targetIdentifier)
  const resolvedEmail = normalizeEmail(user?.email || reqRow?.email || targetIdentifier)
  if (!isValidEmail(resolvedEmail)) {
    throw new Error('Valid target email address is required to issue a Whop checkout invite.')
  }

  const rawRequestedTier = input.tierName || reqRow?.invite_tier || reqRow?.requested_tier
  // Default Explorer inquiries to 'starter' unless explicitly chosen so card-on-file + add-ons work
  const fallbackTier =
    !input.tierName && (rawRequestedTier === 'explorer' || !rawRequestedTier)
      ? 'starter'
      : rawRequestedTier
  const { tierName } = resolveInviteCheckoutTierAndPlan(fallbackTier)

  const promoResult = await createSingleUseWhopInvitePromo({
    tierName,
    recipientEmail: resolvedEmail,
    discountPercent: input.discountPercent ?? 100,
    durationMonths: input.durationMonths ?? 1,
    expiresInDays: input.expiresInDays ?? 14,
  })

  const notes = input.adminNotes?.trim().slice(0, 2000) || null
  const auditNote = `[Whop invite (${promoResult.tierName}${promoResult.code ? ` · code ${promoResult.code}` : ''}) issued by ${input.adminEmail}]`
  const mergedNotes = notes ? `${notes}\n${auditNote}` : auditNote

  let savedId: string
  if (reqRow) {
    savedId = reqRow.id
    await sequelize.query(
      `
        UPDATE prelaunch_access_requests
        SET
          status = 'invited',
          user_id = COALESCE(:userId, user_id),
          invite_tier = :inviteTier,
          whop_promo_code = :promoCode,
          whop_promo_code_id = :promoCodeId,
          invite_discount_percent = :discountPercent,
          invite_duration_months = :durationMonths,
          invite_expires_at = :expiresAt,
          invited_at = NOW(),
          notified_at = COALESCE(notified_at, NOW()),
          admin_notes = :mergedNotes,
          reviewed_by = :adminEmail,
          reviewed_at = NOW(),
          updated_at = NOW()
        WHERE id = :id
      `,
      {
        replacements: {
          id: reqRow.id,
          userId: user?.id || null,
          inviteTier: promoResult.tierName,
          promoCode: promoResult.code,
          promoCodeId: promoResult.promoCodeId,
          discountPercent: promoResult.discountPercent,
          durationMonths: promoResult.durationMonths,
          expiresAt: promoResult.expiresAt,
          mergedNotes: reqRow.admin_notes ? `${reqRow.admin_notes}\n${mergedNotes}` : mergedNotes,
          adminEmail: input.adminEmail,
        },
        type: QueryTypes.UPDATE,
      }
    )
  } else {
    savedId = crypto.randomUUID()
    await sequelize.query(
      `
        INSERT INTO prelaunch_access_requests (
          id,
          email,
          user_id,
          full_name,
          requested_tier,
          request_type,
          status,
          invite_tier,
          whop_promo_code,
          whop_promo_code_id,
          invite_discount_percent,
          invite_duration_months,
          invite_expires_at,
          invited_at,
          notified_at,
          admin_notes,
          reviewed_by,
          reviewed_at,
          created_at,
          updated_at
        )
        VALUES (
          :id,
          :email,
          :userId,
          :fullName,
          :inviteTier,
          'initial_access',
          'invited',
          :inviteTier,
          :promoCode,
          :promoCodeId,
          :discountPercent,
          :durationMonths,
          :expiresAt,
          NOW(),
          NOW(),
          :mergedNotes,
          :adminEmail,
          NOW(),
          NOW(),
          NOW()
        )
      `,
      {
        replacements: {
          id: savedId,
          email: resolvedEmail,
          userId: user?.id || null,
          fullName: user
            ? [user.first_name, user.last_name].filter(Boolean).join(' ').trim() ||
              user.username ||
              null
            : null,
          inviteTier: promoResult.tierName,
          promoCode: promoResult.code,
          promoCodeId: promoResult.promoCodeId,
          discountPercent: promoResult.discountPercent,
          durationMonths: promoResult.durationMonths,
          expiresAt: promoResult.expiresAt,
          mergedNotes,
          adminEmail: input.adminEmail,
        },
        type: QueryTypes.INSERT,
      }
    )
  }

  let emailSent = false
  let emailError: string | undefined

  if (input.sendEmailNotice !== false) {
    const appUrl = getAppBaseUrl()
    const preset = getPrelaunchTierPreset(promoResult.tierName)
    const firstName = reqRow?.full_name?.trim().split(/\s+/)[0] || user?.first_name || null
    const greeting = firstName ? `Hi ${firstName},` : 'Hello,'
    const unsubscribeUrl = `${appUrl}/unsubscribe?email=${encodeURIComponent(resolvedEmail)}`

    const promoQuery = promoResult.code ? `&promo=${encodeURIComponent(promoResult.code)}` : ''
    const ctaUrl = user
      ? `${appUrl}/dashboard/settings/billing?inviteCheckout=1&checkoutTier=${encodeURIComponent(promoResult.tierName)}${promoQuery}`
      : `${appUrl}/login?mode=signup&checkoutTier=${encodeURIComponent(promoResult.tierName)}${promoQuery}`

    const discountLine =
      promoResult.discountPercent > 0 && promoResult.code
        ? `Your single-use early access Whop code is ${promoResult.code} (${promoResult.discountPercent}% off for ${promoResult.durationMonths} month${promoResult.durationMonths === 1 ? '' : 's'}).`
        : 'Your private early access checkout link is unlocked.'

    const expiryLabel = promoResult.expiresAt
      ? new Date(promoResult.expiresAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : '14 days'

    const officialMail = buildOfficialEmail({
      preheader: `Your private SceneFlow AI Studio invite${promoResult.code ? ` & Whop code (${promoResult.code})` : ''} is ready.`,
      heading: 'Your SceneFlow AI Studio Early Access Invite Is Ready',
      paragraphs: [
        greeting,
        `Great news — your SceneFlow AI Studio early access invite for ${preset.label} has been approved!`,
        discountLine,
        `Sign in with ${resolvedEmail} (or create your account with that exact email) and complete Whop checkout using your card on file before ${expiryLabel}. Putting a card on file protects Studio capacity, automatically enables plan upgrades, and unlocks 12-month Add-On credit packs whenever you need extra rendering credits.`,
      ],
      ctaLabel: user ? 'Complete Invite Checkout' : 'Create Account & Activate Invite',
      ctaUrl,
      whyReceived: `You received this invitation because ${resolvedEmail} requested early access to SceneFlow AI Studio.`,
      unsubscribeUrl,
    })

    try {
      await sendEmail({
        to: resolvedEmail,
        subject: promoResult.code
          ? `Your SceneFlow AI Studio Invite & Whop Code: ${promoResult.code}`
          : 'Your SceneFlow AI Studio Early Access Checkout Invite',
        html: officialMail.html,
        text: officialMail.text,
        replyTo: LEGAL_SUPPORT_EMAIL,
        headers: listUnsubscribeHeaders(unsubscribeUrl),
        allowFallbackFrom: true,
      })
      emailSent = true
    } catch (err) {
      emailError = err instanceof Error ? err.message : 'Failed to send invite email'
      console.warn('[Admin Access] Whop invite email failed:', emailError)
    }
  }

  return {
    id: savedId,
    email: resolvedEmail,
    tierName: promoResult.tierName,
    promoCode: promoResult.code,
    promoCodeId: promoResult.promoCodeId,
    discountPercent: promoResult.discountPercent,
    durationMonths: promoResult.durationMonths,
    expiresAt: promoResult.expiresAt,
    emailSent,
    ...(emailError ? { emailError } : {}),
    message: promoResult.code
      ? `Issued single-use Whop code ${promoResult.code} (${promoResult.tierName}) for ${resolvedEmail}${emailSent ? ' and emailed invite.' : emailError ? ` (email error: ${emailError}).` : '.'}`
      : `Unlocked invite-only Whop checkout (${promoResult.tierName}) for ${resolvedEmail}.`,
  }
}

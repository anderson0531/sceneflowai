import { Op } from 'sequelize'
import WorkspaceMember, { type WorkspaceMemberRole } from '@/models/WorkspaceMember'
import ProjectAssignment from '@/models/ProjectAssignment'
import SeriesAssignment from '@/models/SeriesAssignment'
import ProducerProfile from '@/models/ProducerProfile'
import User from '@/models/User'
import Project from '@/models/Project'
import { isUuid } from '@/lib/auth/isUuid'
import { resolveUserId } from '@/lib/userHelper'
import { ensureProducerPlatformSchema } from '@/lib/database/migrateProducerPlatform'
import { getProjectCreditsUsed } from '@/lib/credits/projectBudgetShared'
import {
  canRoleSpendCredits,
  normalizeLocalePmRouting,
  normalizeWorkspaceRole,
  resolveAutoAssignedPmForLocale,
  type EffectiveWorkspaceRole,
} from '@/lib/producer/teamGovernance'

export type EffectiveProjectRole = EffectiveWorkspaceRole

export interface WorkspaceAccessGrant {
  allowed: boolean
  role?: EffectiveProjectRole
  billingOwnerUserId?: string
  memberRecord?: WorkspaceMember
}

function currentMonthPeriodKey(now = new Date()): string {
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

function isEmailLike(value: string): boolean {
  return value.includes('@')
}

/**
 * Normalize a workspace user identifier that may arrive as an email address
 * (e.g. from legacy NextAuth JWT sessions where `session.user.id` fell back to
 * `session.user.email`) into its canonical PostgreSQL `users.id` UUID.
 *
 * Non-email identifiers (canonical UUIDs and synthetic test IDs) pass through
 * untouched with zero extra DB queries.
 */
async function resolveWorkspaceIdentity(
  rawId: string,
  peerOwnerId?: string
): Promise<{ userId: string; email: string | null }> {
  const trimmed = String(rawId || '').trim()
  if (!trimmed) {
    return { userId: '', email: null }
  }
  if (!isEmailLike(trimmed)) {
    return { userId: trimmed, email: null }
  }

  const normalizedEmail = trimmed.toLowerCase()

  // 1. Fast cached single-column SQL lookup in userHelper
  try {
    const resolved = await resolveUserId(normalizedEmail)
    if (typeof resolved === 'string' && resolved.trim() && !isEmailLike(resolved.trim())) {
      return { userId: resolved.trim(), email: normalizedEmail }
    }
  } catch {
    // Fall through to model lookup
  }

  // 2. Fallback via Sequelize User model
  try {
    if (typeof (User as { findOne?: unknown })?.findOne === 'function') {
      const found = await User.findOne({
        where: { email: normalizedEmail },
        attributes: ['id', 'email'],
      })
      if (found?.id && !isEmailLike(String(found.id))) {
        return { userId: String(found.id), email: normalizedEmail }
      }
    }
  } catch {
    // Fall through to owner email match
  }

  // 3. Direct check against known workspace owner's email (handles DB lag & mocked tests)
  if (peerOwnerId && !isEmailLike(peerOwnerId)) {
    try {
      if (typeof (User as { findByPk?: unknown })?.findByPk === 'function') {
        const owner = await User.findByPk(peerOwnerId, { attributes: ['id', 'email'] })
        if (owner?.email && owner.email.trim().toLowerCase() === normalizedEmail) {
          return { userId: peerOwnerId, email: normalizedEmail }
        }
      }
    } catch {
      // Leave unresolved so caller falls back to `member_email` safely
    }
  }

  // Never pass an unresolved email string into PostgreSQL UUID columns.
  return { userId: '', email: normalizedEmail }
}

/**
 * Guard against PostgreSQL `22P02: invalid input syntax for type uuid` when querying
 * UUID columns (`member_user_id`, `owner_user_id`).
 * - Never allows email strings.
 * - When `peerOwnerId` is a real UUID (production Postgres), requires `candidateId`
 *   to also be a valid UUID.
 * - Preserves unit tests using synthetic non-UUID IDs like `'owner-1'` / `'admin-user'`.
 */
function isSafeUuidColumnValue(candidateId: string, peerOwnerId?: string): boolean {
  if (!candidateId || isEmailLike(candidateId)) return false
  if (peerOwnerId && isUuid(peerOwnerId) && !isUuid(candidateId)) return false
  return true
}

async function resolveActiveMemberRecord(
  ownerUserId: string,
  actorUserId: string,
  actorEmailHint?: string | null
): Promise<WorkspaceMember | null> {
  if (!ownerUserId || isEmailLike(ownerUserId)) {
    return null
  }

  const canQueryByMemberUuid = isSafeUuidColumnValue(actorUserId, ownerUserId)
  let member: WorkspaceMember | null = null

  if (canQueryByMemberUuid) {
    member = await WorkspaceMember.findOne({
      where: {
        owner_user_id: ownerUserId,
        member_user_id: actorUserId,
        status: { [Op.ne]: 'revoked' },
      },
    })
  }

  if (!member) {
    let email = actorEmailHint?.trim().toLowerCase() || ''
    if (!email && canQueryByMemberUuid) {
      const actor = await User.findByPk(actorUserId).catch(() => null)
      email = actor?.email?.trim().toLowerCase() || ''
    }
    if (email) {
      const invited = await WorkspaceMember.findOne({
        where: {
          owner_user_id: ownerUserId,
          member_email: email,
          status: { [Op.ne]: 'revoked' },
        },
      })
      if (invited) {
        if (canQueryByMemberUuid) {
          await invited.update({
            member_user_id: actorUserId,
            status: 'active',
            invite_token: null,
          })
        }
        member = invited
      }
    }
  }

  if (!member || member.status === 'revoked') {
    return null
  }
  return member
}

/**
 * Checks whether `actorUserId` is an active Team Member (`admin`,
 * `project_manager`, or `qa_reviewer`) on `projectOwnerUserId`'s workspace with
 * permission to access `projectId` (via all-projects flag, direct
 * `ProjectAssignment`, or inherited parent `SeriesAssignment`).
 *
 * Also auto-binds invited rows matching the actor's verified email on first access.
 */
export async function checkWorkspaceProjectAccess(
  projectOwnerUserId: string,
  actorUserId: string,
  projectId: string,
  seriesIdHint?: string | null
): Promise<WorkspaceAccessGrant> {
  if (!projectOwnerUserId || !actorUserId) {
    return { allowed: false }
  }
  if (projectOwnerUserId === actorUserId) {
    return {
      allowed: true,
      role: 'owner',
      billingOwnerUserId: projectOwnerUserId,
    }
  }

  try {
    const ownerIdentity = await resolveWorkspaceIdentity(projectOwnerUserId)
    const effectiveOwnerId = ownerIdentity.userId || projectOwnerUserId
    const actorIdentity = await resolveWorkspaceIdentity(actorUserId, effectiveOwnerId)
    const effectiveActorId = actorIdentity.userId

    if (effectiveActorId && effectiveOwnerId === effectiveActorId) {
      return {
        allowed: true,
        role: 'owner',
        billingOwnerUserId: effectiveOwnerId,
      }
    }

    if (!effectiveOwnerId || isEmailLike(effectiveOwnerId)) {
      return { allowed: false }
    }

    await ensureProducerPlatformSchema()

    const member = await resolveActiveMemberRecord(
      effectiveOwnerId,
      effectiveActorId,
      actorIdentity.email
    )
    if (!member) {
      return { allowed: false }
    }

    const role: WorkspaceMemberRole = normalizeWorkspaceRole(member.role)

    if (role === 'admin' || member.access_all_projects) {
      return {
        allowed: true,
        role,
        billingOwnerUserId: effectiveOwnerId,
        memberRecord: member,
      }
    }

    const assignmentMemberId = effectiveActorId || member.member_user_id || ''
    if (!isSafeUuidColumnValue(assignmentMemberId, effectiveOwnerId)) {
      return { allowed: false }
    }

    const assignment = await ProjectAssignment.findOne({
      where: {
        project_id: projectId,
        owner_user_id: effectiveOwnerId,
        member_user_id: assignmentMemberId,
      },
    })

    if (assignment) {
      return {
        allowed: true,
        role,
        billingOwnerUserId: effectiveOwnerId,
        memberRecord: member,
      }
    }

    // Inherit access if this project is an episode of an assigned Series
    let effectiveSeriesId = seriesIdHint || null
    if (!effectiveSeriesId) {
      const proj = await Project.findByPk(projectId, {
        attributes: ['id', 'series_id'],
      }).catch(() => null)
      effectiveSeriesId = (proj as { series_id?: string | null } | null)?.series_id || null
    }

    if (effectiveSeriesId) {
      const seriesGrant = await SeriesAssignment.findOne({
        where: {
          series_id: effectiveSeriesId,
          owner_user_id: effectiveOwnerId,
          member_user_id: assignmentMemberId,
        },
      })
      if (seriesGrant) {
        return {
          allowed: true,
          role,
          billingOwnerUserId: effectiveOwnerId,
          memberRecord: member,
        }
      }
    }

    return { allowed: false }
  } catch (err) {
    console.warn('[workspaceAccess] checkWorkspaceProjectAccess fallback:', err)
    return { allowed: false }
  }
}

/**
 * Checks whether `actorUserId` may access a Series Room Bible & episode list
 * owned by `seriesOwnerUserId` (via owner match, active workspace admin /
 * `access_all_projects`, or explicit `SeriesAssignment`).
 */
export async function checkWorkspaceSeriesAccess(
  seriesOwnerUserId: string,
  actorUserId: string,
  seriesId: string
): Promise<WorkspaceAccessGrant> {
  if (!seriesOwnerUserId || !actorUserId) {
    return { allowed: false }
  }
  if (seriesOwnerUserId === actorUserId) {
    return {
      allowed: true,
      role: 'owner',
      billingOwnerUserId: seriesOwnerUserId,
    }
  }

  try {
    const ownerIdentity = await resolveWorkspaceIdentity(seriesOwnerUserId)
    const effectiveOwnerId = ownerIdentity.userId || seriesOwnerUserId
    const actorIdentity = await resolveWorkspaceIdentity(actorUserId, effectiveOwnerId)
    const effectiveActorId = actorIdentity.userId

    if (effectiveActorId && effectiveOwnerId === effectiveActorId) {
      return {
        allowed: true,
        role: 'owner',
        billingOwnerUserId: effectiveOwnerId,
      }
    }

    if (!effectiveOwnerId || isEmailLike(effectiveOwnerId)) {
      return { allowed: false }
    }

    await ensureProducerPlatformSchema()
    const member = await resolveActiveMemberRecord(
      effectiveOwnerId,
      effectiveActorId,
      actorIdentity.email
    )
    if (!member) {
      return { allowed: false }
    }

    const role: WorkspaceMemberRole = normalizeWorkspaceRole(member.role)
    if (role === 'admin' || member.access_all_projects) {
      return {
        allowed: true,
        role,
        billingOwnerUserId: effectiveOwnerId,
        memberRecord: member,
      }
    }

    const assignmentMemberId = effectiveActorId || member.member_user_id || ''
    if (!isSafeUuidColumnValue(assignmentMemberId, effectiveOwnerId)) {
      return { allowed: false }
    }

    const seriesAssignment = await SeriesAssignment.findOne({
      where: {
        series_id: seriesId,
        owner_user_id: effectiveOwnerId,
        member_user_id: assignmentMemberId,
      },
    })
    if (!seriesAssignment) {
      return { allowed: false }
    }

    return {
      allowed: true,
      role,
      billingOwnerUserId: effectiveOwnerId,
      memberRecord: member,
    }
  } catch (err) {
    console.warn('[workspaceAccess] checkWorkspaceSeriesAccess fallback:', err)
    return { allowed: false }
  }
}

/**
 * Automatically assigns a newly created client intake project to the workspace's
 * configured PM for `locale` (or `default` fallback) if that PM is active.
 */
export async function autoAssignProjectByLocale(input: {
  ownerUserId: string
  projectId: string
  locale?: string | null
}): Promise<{ assignedMemberUserId: string | null }> {
  try {
    await ensureProducerPlatformSchema()
    const profile = await ProducerProfile.findOne({
      where: { user_id: input.ownerUserId },
      attributes: ['id', 'locale_pm_routing'],
    })
    const routing = normalizeLocalePmRouting(profile?.locale_pm_routing)
    const targetMemberUserId = resolveAutoAssignedPmForLocale(routing, input.locale)
    if (!targetMemberUserId) {
      return { assignedMemberUserId: null }
    }

    const activeMember = await WorkspaceMember.findOne({
      where: {
        owner_user_id: input.ownerUserId,
        member_user_id: targetMemberUserId,
        status: 'active',
      },
    })
    if (!activeMember) {
      return { assignedMemberUserId: null }
    }

    await ProjectAssignment.findOrCreate({
      where: {
        project_id: input.projectId,
        member_user_id: targetMemberUserId,
      },
      defaults: {
        project_id: input.projectId,
        owner_user_id: input.ownerUserId,
        member_user_id: targetMemberUserId,
      },
    })
    return { assignedMemberUserId: targetMemberUserId }
  } catch (err) {
    console.warn('[workspaceAccess] autoAssignProjectByLocale skipped:', err)
    return { assignedMemberUserId: null }
  }
}

export type CreditSpendBlockCode =
  | 'PROJECT_CREDIT_CAP_REACHED'
  | 'PM_MONTHLY_CREDIT_LIMIT_REACHED'
  | 'WORKSPACE_SPEND_FORBIDDEN'

/**
 * Increment a non-owner workspace member's monthly credit usage counter
 * (resetting automatically when the UTC calendar month rolls over).
 */
export async function incrementWorkspaceMemberMonthlyCredits(input: {
  ownerUserId: string
  actorUserId: string
  credits: number
}): Promise<void> {
  const delta = Math.max(0, Math.ceil(Number(input.credits || 0)))
  if (!input.ownerUserId || !input.actorUserId || input.ownerUserId === input.actorUserId || delta <= 0) {
    return
  }
  try {
    const ownerIdentity = await resolveWorkspaceIdentity(input.ownerUserId)
    const effectiveOwnerId = ownerIdentity.userId || input.ownerUserId
    const actorIdentity = await resolveWorkspaceIdentity(input.actorUserId, effectiveOwnerId)
    const effectiveActorId = actorIdentity.userId
    if (!effectiveOwnerId || (effectiveActorId && effectiveOwnerId === effectiveActorId)) {
      return
    }
    await ensureProducerPlatformSchema()
    const member = await resolveActiveMemberRecord(
      effectiveOwnerId,
      effectiveActorId,
      actorIdentity.email
    )
    if (!member) return
    const periodKey = currentMonthPeriodKey()
    const usedThisMonth = member.credits_period_key === periodKey ? Number(member.credits_used_month || 0) : 0
    await member.update({
      credits_period_key: periodKey,
      credits_used_month: usedThisMonth + delta,
    })
  } catch (err) {
    console.warn('[workspaceAccess] incrementWorkspaceMemberMonthlyCredits skipped:', err)
  }
}

/**
 * Enforces both:
 * 1. Per-project credit ceiling (`project.metadata.clientOrder.creditBudgetCap`)
 * 2. Per-PM monthly credit limit (`workspace_members.monthly_credit_limit`)
 *
 * Returns the canonical `billingOwnerUserId` whose CreditLot wallet pays for
 * generation, plus audit metadata (`actor_user_id`).
 */
export async function resolveAndGuardProjectCreditSpend(input: {
  project: Project
  actorUserId: string
  requestedCredits: number
  /**
   * When true (default for backwards compatibility), increments `credits_used_month`
   * immediately. Pass `false` for pre-flight checks in `meteredGateway` and call
   * `incrementWorkspaceMemberMonthlyCredits` upon actual credit capture.
   */
  recordMemberSpend?: boolean
}): Promise<
  | {
      ok: true
      billingOwnerUserId: string
      actorUserId: string
      role: EffectiveProjectRole
      projectCreditsUsed: number
      projectCreditCap: number | null
    }
  | {
      ok: false
      status: number
      code: CreditSpendBlockCode
      error: string
      projectCreditsUsed?: number
      projectCreditCap?: number | null
    }
> {
  const rawProjectOwnerId = String((input.project as { user_id?: string }).user_id || '')
  const ownerIdentity = rawProjectOwnerId
    ? await resolveWorkspaceIdentity(rawProjectOwnerId)
    : { userId: '', email: null }
  const projectOwnerId = ownerIdentity.userId || rawProjectOwnerId
  const actorIdentity = await resolveWorkspaceIdentity(input.actorUserId, projectOwnerId)
  const resolvedActorId = actorIdentity.userId || input.actorUserId

  const metadata = (input.project.metadata || {}) as Record<string, unknown>
  const clientOrder = (metadata.clientOrder || {}) as {
    creditBudgetCap?: number | null
    enforceHardCap?: boolean
  }

  const used = getProjectCreditsUsed(metadata)
  const cap = Number(clientOrder.creditBudgetCap ?? 0)
  const effectiveCap = Number.isFinite(cap) && cap > 0 ? cap : null

  if (effectiveCap !== null && clientOrder.enforceHardCap !== false && input.requestedCredits > 0) {
    if (used + input.requestedCredits > effectiveCap) {
      return {
        ok: false,
        status: 402,
        code: 'PROJECT_CREDIT_CAP_REACHED',
        error: `Project credit cap reached (${used + input.requestedCredits} > ${effectiveCap} budgeted credits). Increase project ceiling in Budget Planner to continue.`,
        projectCreditsUsed: used,
        projectCreditCap: effectiveCap,
      }
    }
  }

  if (!projectOwnerId || projectOwnerId === resolvedActorId) {
    return {
      ok: true,
      billingOwnerUserId: projectOwnerId || resolvedActorId,
      actorUserId: resolvedActorId,
      role: 'owner',
      projectCreditsUsed: used,
      projectCreditCap: effectiveCap,
    }
  }

  const grant = await checkWorkspaceProjectAccess(
    projectOwnerId,
    resolvedActorId,
    input.project.id,
    (input.project as { series_id?: string | null }).series_id
  )
  if (!grant.allowed) {
    return {
      ok: false,
      status: 403,
      code: 'WORKSPACE_SPEND_FORBIDDEN',
      error: 'You do not have permission to spend credits on this project',
      projectCreditsUsed: used,
      projectCreditCap: effectiveCap,
    }
  }

  if (grant.role === 'owner') {
    return {
      ok: true,
      billingOwnerUserId: grant.billingOwnerUserId || projectOwnerId,
      actorUserId: actorIdentity.userId || projectOwnerId,
      role: 'owner',
      projectCreditsUsed: used,
      projectCreditCap: effectiveCap,
    }
  }

  if (!grant.memberRecord) {
    return {
      ok: false,
      status: 403,
      code: 'WORKSPACE_SPEND_FORBIDDEN',
      error: 'You do not have permission to spend credits on this project',
      projectCreditsUsed: used,
      projectCreditCap: effectiveCap,
    }
  }

  if (!canRoleSpendCredits(grant.role)) {
    return {
      ok: false,
      status: 403,
      code: 'WORKSPACE_SPEND_FORBIDDEN',
      error: 'QA Reviewers have review and approval access only and cannot spend generation credits.',
      projectCreditsUsed: used,
      projectCreditCap: effectiveCap,
    }
  }

  const member = grant.memberRecord
  const periodKey = currentMonthPeriodKey()
  const usedThisMonth = member.credits_period_key === periodKey ? Number(member.credits_used_month || 0) : 0

  if (
    typeof member.monthly_credit_limit === 'number' &&
    member.monthly_credit_limit > 0 &&
    input.requestedCredits > 0 &&
    usedThisMonth + input.requestedCredits > member.monthly_credit_limit
  ) {
    return {
      ok: false,
      status: 402,
      code: 'PM_MONTHLY_CREDIT_LIMIT_REACHED',
      error: `Monthly team member credit limit reached (${usedThisMonth + input.requestedCredits} > ${member.monthly_credit_limit} credits). Contact workspace owner.`,
      projectCreditsUsed: used,
      projectCreditCap: effectiveCap,
    }
  }

  if (input.recordMemberSpend !== false && input.requestedCredits > 0) {
    await member.update({
      credits_period_key: periodKey,
      credits_used_month: usedThisMonth + input.requestedCredits,
    })
  }

  return {
    ok: true,
    billingOwnerUserId: projectOwnerId,
    actorUserId: actorIdentity.userId || member.member_user_id || resolvedActorId,
    role: grant.role || 'project_manager',
    projectCreditsUsed: used,
    projectCreditCap: effectiveCap,
  }
}

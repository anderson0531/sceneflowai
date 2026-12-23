import { describe, it, expect, vi, beforeEach } from 'vitest'

const findMemberMock = vi.fn()
const findAssignmentMock = vi.fn()
const findUserByPkMock = vi.fn()
const findUserOneMock = vi.fn()
const findProjectByPkMock = vi.fn()
const resolveUserIdMock = vi.fn()

vi.mock('@/lib/database/migrateProducerPlatform', () => ({
  ensureProducerPlatformSchema: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/models/WorkspaceMember', () => ({
  default: {
    findOne: (...args: unknown[]) => findMemberMock(...args),
  },
}))

vi.mock('@/models/ProjectAssignment', () => ({
  default: {
    findOne: (...args: unknown[]) => findAssignmentMock(...args),
  },
}))

vi.mock('@/models/User', () => ({
  default: {
    findByPk: (...args: unknown[]) => findUserByPkMock(...args),
    findOne: (...args: unknown[]) => findUserOneMock(...args),
  },
}))

vi.mock('@/models/Project', () => ({
  default: {
    findByPk: (...args: unknown[]) => findProjectByPkMock(...args),
  },
}))

vi.mock('next-auth', () => ({
  getServerSession: vi.fn().mockResolvedValue(null),
}))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/services/AuthService', () => ({ AuthService: { verifyToken: vi.fn() } }))
vi.mock('@/lib/userHelper', () => ({
  resolveUser: vi.fn(),
  resolveUserId: (...args: unknown[]) => resolveUserIdMock(...args),
}))

import {
  checkWorkspaceProjectAccess,
  resolveAndGuardProjectCreditSpend,
} from '@/lib/producer/workspaceAccess'
import { assertProjectAccess } from '@/lib/projectAccess'

describe('Universal Workspace Team RBAC & Credit Ceiling Guardrails', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('grants owner and active workspace admin access to any workspace project', async () => {
    const ownerGrant = await checkWorkspaceProjectAccess('owner-1', 'owner-1', 'proj-1')
    expect(ownerGrant).toEqual({
      allowed: true,
      role: 'owner',
      billingOwnerUserId: 'owner-1',
    })

    findMemberMock.mockResolvedValue({
      id: 'mem-admin',
      role: 'admin',
      status: 'active',
      access_all_projects: true,
    })

    const adminGrant = await checkWorkspaceProjectAccess('owner-1', 'admin-user', 'proj-99')
    expect(adminGrant.allowed).toBe(true)
    expect(adminGrant.role).toBe('admin')
    expect(adminGrant.billingOwnerUserId).toBe('owner-1')
  })

  it('grants assigned Project Manager access to assigned project (200) and blocks unassigned project (403)', async () => {
    findProjectByPkMock.mockImplementation(async (id: string) => ({
      id,
      user_id: 'owner-1',
      metadata: {},
    }))
    findMemberMock.mockResolvedValue({
      id: 'mem-pm',
      role: 'project_manager',
      status: 'active',
      access_all_projects: false,
    })

    // Assigned to proj-assigned
    findAssignmentMock.mockImplementation(async ({ where }: any) =>
      where.project_id === 'proj-assigned' ? { id: 'assign-1' } : null
    )

    const allowedRes = await assertProjectAccess('proj-assigned', 'pm-user-1')
    expect(allowedRes.ok).toBe(true)
    if (allowedRes.ok) {
      expect(allowedRes.accessRole).toBe('project_manager')
      expect(allowedRes.billingOwnerUserId).toBe('owner-1')
    }

    const deniedRes = await assertProjectAccess('proj-unassigned', 'pm-user-1')
    expect(deniedRes.ok).toBe(false)
    if (!deniedRes.ok) {
      expect(deniedRes.status).toBe(403)
    }
  })

  it('enforces per-project creditBudgetCap (402) and per-PM monthly_credit_limit (402)', async () => {
    const cappedProject: any = {
      id: 'proj-capped',
      user_id: 'owner-1',
      metadata: {
        creditsUsed: 900,
        clientOrder: {
          isClientProject: true,
          creditBudgetCap: 950,
          enforceHardCap: true,
        },
      },
    }

    const projectCapBlocked = await resolveAndGuardProjectCreditSpend({
      project: cappedProject,
      actorUserId: 'owner-1',
      requestedCredits: 100, // 900 + 100 > 950
    })
    expect(projectCapBlocked.ok).toBe(false)
    if (!projectCapBlocked.ok) {
      expect(projectCapBlocked.status).toBe(402)
      expect(projectCapBlocked.error).toContain('Project credit cap reached')
    }

    // Within project cap, test PM monthly limit
    const now = new Date()
    const currentPeriod = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
    findMemberMock.mockResolvedValue({
      id: 'mem-pm',
      role: 'project_manager',
      status: 'active',
      access_all_projects: true,
      monthly_credit_limit: 500,
      credits_used_month: 480,
      credits_period_key: currentPeriod,
    })

    const pmCapBlocked = await resolveAndGuardProjectCreditSpend({
      project: {
        id: 'proj-open',
        user_id: 'owner-1',
        metadata: { creditsUsed: 100 },
      } as any,
      actorUserId: 'pm-user-1',
      requestedCredits: 40, // 480 + 40 > 500
    })
    expect(pmCapBlocked.ok).toBe(false)
    if (!pmCapBlocked.ok) {
      expect(pmCapBlocked.status).toBe(402)
    }
  })

  it('resolves email-based NextAuth session actorUserId to canonical owner UUID and never queries UUID member_user_id with an email', async () => {
    const ownerUuid = 'fd7a2e06-f15b-4734-a9b5-4de1419aac4d'
    const projectUuid = 'dc7893ef-e280-40ea-9655-0ebbedb22489'

    // Path A: resolveUserId returns the canonical UUID for the email session
    resolveUserIdMock.mockResolvedValueOnce(ownerUuid)
    const spendRes = await resolveAndGuardProjectCreditSpend({
      project: {
        id: projectUuid,
        user_id: ownerUuid,
        metadata: {},
      } as any,
      actorUserId: 'anderson0531@gmail.com',
      requestedCredits: 5,
      recordMemberSpend: false,
    })

    expect(spendRes).toEqual({
      ok: true,
      billingOwnerUserId: ownerUuid,
      actorUserId: ownerUuid,
      role: 'owner',
      projectCreditsUsed: 0,
      projectCreditCap: null,
    })
    expect(findMemberMock).not.toHaveBeenCalled()

    // Path B: resolveUserId throws/unavailable — falls back to matching owner's email via User.findByPk
    resolveUserIdMock.mockRejectedValueOnce(new Error('cache miss'))
    findUserOneMock.mockResolvedValueOnce(null)
    findUserByPkMock.mockResolvedValueOnce({ id: ownerUuid, email: 'Anderson0531@gmail.com' })

    const projectGrant = await checkWorkspaceProjectAccess(
      ownerUuid,
      'anderson0531@gmail.com',
      projectUuid
    )
    expect(projectGrant).toEqual({
      allowed: true,
      role: 'owner',
      billingOwnerUserId: ownerUuid,
    })
    expect(findMemberMock).not.toHaveBeenCalled()

    // Path C: Invited workspace member with unresolved email queries member_email ONLY (never member_user_id UUID column)
    resolveUserIdMock.mockResolvedValueOnce(undefined)
    findUserOneMock.mockResolvedValueOnce(null)
    findUserByPkMock.mockResolvedValueOnce({ id: ownerUuid, email: 'owner@studio.com' })
    findMemberMock.mockResolvedValueOnce({
      id: 'mem-invited-admin',
      role: 'admin',
      status: 'invited',
      access_all_projects: true,
      member_user_id: null,
      member_email: 'pm@agency.com',
      update: vi.fn(),
    })

    const invitedGrant = await checkWorkspaceProjectAccess(
      ownerUuid,
      'pm@agency.com',
      projectUuid
    )
    expect(invitedGrant.allowed).toBe(true)
    expect(invitedGrant.role).toBe('admin')
    expect(findMemberMock).toHaveBeenCalledTimes(1)
    const queryWhere = findMemberMock.mock.calls[0]?.[0]?.where
    expect(queryWhere.member_email).toBe('pm@agency.com')
    expect(queryWhere.member_user_id).toBeUndefined()
  })
})

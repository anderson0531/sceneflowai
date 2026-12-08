import { NextRequest } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { AuthService } from '@/services/AuthService'
import { resolveUser, resolveUserId } from '@/lib/userHelper'
import { isDatabaseUnavailableError } from '@/lib/database/connectionDiagnostics'
import Project from '@/models/Project'
import {
  checkWorkspaceProjectAccess,
  type EffectiveProjectRole,
} from '@/lib/producer/workspaceAccess'
import { getUiSandboxProject, isDemoProjectId } from '@/lib/demo/uiSandboxProject'

/**
 * Synthetic placeholder email created when a project was saved with a browser
 * localStorage `authUserId` before NextAuth ownership sync ran.
 */
export function isSyntheticTempUserEmail(email?: string | null): boolean {
  if (typeof email !== 'string') return false
  return /^user-.+@temp\.sceneflow\.ai$/i.test(email.trim())
}

/**
 * Resolve the authenticated user's canonical DB UUID (session.user.id may be email or legacy id).
 */
export async function getAuthenticatedUserId(req?: NextRequest): Promise<string | null> {
  try {
    const session = await getServerSession(authOptions as any).catch(() => null)
    const user = session?.user as { id?: string; email?: string } | undefined
    if (user?.id) {
      try {
        return await resolveUserId(user.id)
      } catch (err) {
        if (isDatabaseUnavailableError(err)) {
          return null
        }
        if (user.email) return await resolveUserId(user.email)
      }
    }
    if (user?.email) {
      return await resolveUserId(user.email)
    }
  } catch {
    /* fall through */
  }

  if (req) {
    const auth = req.headers.get('authorization') || ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
    if (token) {
      const vr = await AuthService.verifyToken(token)
      if (vr.success && vr.user?.id) {
        try {
          return await resolveUserId(vr.user.id)
        } catch (err) {
          if (isDatabaseUnavailableError(err)) {
            return null
          }
          if (vr.user.email) return await resolveUserId(vr.user.email)
        }
      }
    }
  }

  return null
}

export type ProjectAccessResult =
  | {
      ok: true
      project: Project
      migrated?: boolean
      accessRole?: EffectiveProjectRole
      billingOwnerUserId?: string
    }
  | { ok: false; status: number; error: string }

/**
 * Ensure the authenticated user may act on this project.
 * If the project still has a legacy localStorage owner id, migrate it when legacyOwnerId matches.
 */
export async function assertProjectAccess(
  projectId: string,
  ownerUserId: string,
  legacyOwnerId?: string | null
): Promise<ProjectAccessResult> {
  const isDemo = isDemoProjectId(projectId)
  const sandbox = isDemo ? getUiSandboxProject(projectId) : null
  const lookupId = sandbox?.id ? String(sandbox.id) : projectId

  let project = await Project.findByPk(lookupId)
  if (!project && sandbox) {
    // Materialize flagship demo/sandbox projects (e.g., Harbor Books Memoir) on demand
    // so authenticated users can test Share Continuity, Blueprint Share, and Studio flows.
    try {
      const [created] = await Project.findOrCreate({
        where: { id: lookupId },
        defaults: {
          id: lookupId,
          user_id: ownerUserId,
          title: String(sandbox.title || 'Sandbox Project').slice(0, 255),
          description: sandbox.description ? String(sandbox.description) : undefined,
          genre: sandbox.genre ? String(sandbox.genre) : undefined,
          status: 'in_progress',
          current_step: 'vision',
          step_progress: {},
          metadata: (sandbox.metadata || {}) as Record<string, any>,
        },
      })
      project = created
    } catch (err) {
      console.warn('[assertProjectAccess] Sandbox project materialization fallback:', err)
      project = await Project.findByPk(lookupId).catch(() => null)
    }
  }

  if (!project) {
    return { ok: false, status: 404, error: 'Project not found' }
  }

  if (isDemo) {
    return {
      ok: true,
      project,
      accessRole: 'owner',
      billingOwnerUserId: ownerUserId,
    }
  }

  const projectOwnerId = String((project as { user_id?: string }).user_id || '')

  if (!projectOwnerId || projectOwnerId === ownerUserId) {
    return {
      ok: true,
      project,
      accessRole: 'owner',
      billingOwnerUserId: projectOwnerId || ownerUserId,
    }
  }

  // Legacy: project created before login sync (localStorage authUserId)
  if (legacyOwnerId && projectOwnerId === legacyOwnerId) {
    await project.update({ user_id: ownerUserId })
    return { ok: true, project, migrated: true }
  }

  // Same account, different id representation (e.g. email vs uuid), or synthetic
  // localStorage placeholder user (`user-<uuid>@temp.sceneflow.ai`) created before
  // ownership sync ran.
  try {
    const resolvedOwner = await resolveUser(projectOwnerId)
    if (String(resolvedOwner.id || '') === ownerUserId) {
      return { ok: true, project }
    }
    if (isSyntheticTempUserEmail(resolvedOwner.email)) {
      await project.update({ user_id: ownerUserId })
      return { ok: true, project, migrated: true }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    if (msg.startsWith('User not found:')) {
      await project.update({ user_id: ownerUserId })
      return { ok: true, project, migrated: true }
    }
  }

  // Production project branched from a Blueprint project owned by this user
  const sourceBlueprintId = (project.metadata as { sourceBlueprintProjectId?: unknown } | null)
    ?.sourceBlueprintProjectId
  if (typeof sourceBlueprintId === 'string' && sourceBlueprintId.trim() && sourceBlueprintId !== projectId) {
    const sourceProject = await Project.findByPk(sourceBlueprintId.trim()).catch(() => null)
    const sourceOwnerId = String((sourceProject as { user_id?: string } | null)?.user_id || '')
    if (sourceOwnerId && sourceOwnerId === ownerUserId) {
      await project.update({ user_id: ownerUserId })
      return { ok: true, project, migrated: true, accessRole: 'owner', billingOwnerUserId: ownerUserId }
    }
  }

  // Universal Team Access: Workspace Admin or assigned Customer Project Manager
  if (projectOwnerId) {
    const teamGrant = await checkWorkspaceProjectAccess(projectOwnerId, ownerUserId, projectId)
    if (teamGrant.allowed) {
      return {
        ok: true,
        project,
        accessRole: teamGrant.role,
        billingOwnerUserId: teamGrant.billingOwnerUserId || projectOwnerId,
      }
    }
  }

  return {
    ok: false,
    status: 403,
    error: 'You do not have permission to share this project',
  }
}

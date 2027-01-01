/**
 * Server-side loader merging Project characters + Shared Continuity Library (`ReferenceAsset`)
 * verified `@handle` profiles so `@me`, `@cohost`, and recurring guests resolve across projects.
 */

import { listReferenceAssets } from '@/lib/referenceLibrary/assetRepository'
import type { HostIdentityBundle } from '@/lib/continuity/hostEnrollmentService'
import type { AvatarHandleCandidate } from '@/lib/avatar/resolveAvatarHandles'

export async function loadSharedAvatarHandleCandidates(args: {
  userId?: string | null
  projectCharacters?: Array<Record<string, unknown>> | null
}): Promise<AvatarHandleCandidate[]> {
  const candidates: AvatarHandleCandidate[] = []

  // 1. Project-local characters first
  for (const ch of args.projectCharacters || []) {
    if (!ch || typeof ch !== 'object') continue
    candidates.push({
      id: typeof ch.id === 'string' ? ch.id : null,
      libraryAssetId: typeof ch.libraryAssetId === 'string' ? ch.libraryAssetId : null,
      name: typeof ch.name === 'string' ? ch.name : null,
      avatarHandle: typeof ch.avatarHandle === 'string' ? ch.avatarHandle : null,
      referenceImage:
        typeof ch.referenceImage === 'string'
          ? ch.referenceImage
          : typeof ch.referenceUrl === 'string'
            ? ch.referenceUrl
            : null,
      voiceId: typeof ch.voiceId === 'string' ? ch.voiceId : null,
      hostIdentityBundle:
        ch.hostIdentityBundle && typeof ch.hostIdentityBundle === 'object'
          ? (ch.hostIdentityBundle as Partial<HostIdentityBundle>)
          : null,
    })
  }

  // 2. Shared Continuity Library (`ReferenceAsset` where kind='character') across all user projects
  if (args.userId?.trim()) {
    try {
      const lib = await listReferenceAssets(args.userId.trim(), {
        kind: 'character',
        limit: 100,
      })
      for (const asset of lib.assets) {
        const attrs = asset.attributes || {}
        const bundle =
          attrs.hostIdentityBundle && typeof attrs.hostIdentityBundle === 'object'
            ? (attrs.hostIdentityBundle as Partial<HostIdentityBundle>)
            : null
        const handle =
          typeof attrs.avatarHandle === 'string' && attrs.avatarHandle.trim()
            ? attrs.avatarHandle.trim()
            : bundle?.avatarHandle || null
        if (!handle && !bundle) continue
        candidates.push({
          id: (typeof attrs.legacyId === 'string' && attrs.legacyId) || asset.id,
          libraryAssetId: asset.id,
          name: asset.name,
          avatarHandle: handle,
          referenceImage: asset.referenceImageUrl || null,
          voiceId: typeof attrs.voiceId === 'string' ? attrs.voiceId : null,
          hostIdentityBundle: bundle,
        })
      }
    } catch (err) {
      console.warn('[AvatarHandleLoader] Continuity Library lookup skipped:', err)
    }
  }

  return candidates
}

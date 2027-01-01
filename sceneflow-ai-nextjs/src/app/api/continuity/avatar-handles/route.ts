import { NextRequest, NextResponse } from 'next/server'
import { getAuthenticatedUserId } from '@/lib/projectAccess'
import { listReferenceAssets } from '@/lib/referenceLibrary/assetRepository'
import {
  computeHostEnrollmentReadiness,
  isVerifiedAvatarBundle,
  type HostIdentityBundle,
} from '@/lib/continuity/hostEnrollmentService'

export const runtime = 'nodejs'

/**
 * GET /api/continuity/avatar-handles
 *
 * Returns all enrolled & verified `@handle` avatar entities (`@me`, `@cohost`, etc.)
 * from the authenticated user's shared Continuity Library (`ReferenceAsset`).
 */
export async function GET(req: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId(req)
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const result = await listReferenceAssets(userId, {
      kind: 'character',
      limit: 100,
    })

    const handles = result.assets
      .map((asset) => {
        const attrs = asset.attributes || {}
        const bundle = (attrs.hostIdentityBundle || null) as Partial<HostIdentityBundle> | null
        const avatarHandle =
          (typeof attrs.avatarHandle === 'string' && attrs.avatarHandle.trim()) ||
          bundle?.avatarHandle ||
          null
        if (!avatarHandle && !bundle) return null
        if (bundle?.biometricStatus === 'deleted') return null

        const readiness = computeHostEnrollmentReadiness(bundle)
        return {
          assetId: asset.id,
          characterId: (attrs.legacyId as string) || bundle?.characterId || asset.id,
          name: asset.name,
          avatarHandle,
          verified: isVerifiedAvatarBundle(bundle),
          biometricStatus: bundle?.biometricStatus || 'draft',
          facePlateCount: readiness.facePlateCount,
          hasFullBodyWardrobe: readiness.hasFullBodyWardrobe,
          hasVoiceClone: readiness.isReadyForVoiceClone,
          front0DegUrl: bundle?.plates?.front0DegUrl || asset.referenceImageUrl || null,
          left45DegUrl: bundle?.plates?.left45DegUrl || null,
          right45DegUrl: bundle?.plates?.right45DegUrl || null,
          fullBodyWardrobeUrl: bundle?.plates?.fullBodyWardrobeUrl || null,
          consentVerifiedAt: bundle?.consent?.verifiedAt || null,
          consentSha256: bundle?.consent?.consentSha256 || null,
          voiceConsentId: bundle?.consent?.voiceConsentId || null,
          originProjectId: asset.originProjectId || null,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)

    return NextResponse.json({
      success: true,
      handles,
    })
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Failed to list Continuity Library avatar handles'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { getAuthenticatedUserId } from '@/lib/projectAccess'
import { permanentlyDeleteAvatarBiometrics } from '@/lib/avatar/biometricDeletionService'

export const runtime = 'nodejs'
export const maxDuration = 60

type RouteCtx = { params: Promise<{ assetId: string }> }

/**
 * DELETE /api/continuity/avatar-handles/[assetId]
 *
 * Permanently erases all stored biometric face plates, wardrobe stills, voice samples,
 * consent recordings, and cloned voice bindings for a Continuity Library avatar handle
 * (and scrubs all linked project references).
 */
export async function DELETE(req: NextRequest, ctx: RouteCtx) {
  try {
    const actorUserId = await getAuthenticatedUserId(req)
    if (!actorUserId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const { assetId } = await ctx.params
    const cleanAssetId = decodeURIComponent(assetId || '').trim()
    const url = new URL(req.url)
    const projectId = url.searchParams.get('projectId')?.trim() || null
    const characterId = url.searchParams.get('characterId')?.trim() || null

    if (!cleanAssetId && !characterId) {
      return NextResponse.json(
        { success: false, error: 'assetId or characterId is required' },
        { status: 400 }
      )
    }

    const result = await permanentlyDeleteAvatarBiometrics({
      userId: actorUserId,
      assetId: cleanAssetId && cleanAssetId !== 'project-char' ? cleanAssetId : null,
      projectId,
      characterId,
    })

    return NextResponse.json(result)
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Failed to permanently delete biometric profile'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

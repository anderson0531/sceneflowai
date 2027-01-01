import { NextRequest, NextResponse } from 'next/server'
import { assertProjectAccess, getAuthenticatedUserId } from '@/lib/projectAccess'
import { verifyAvatarEnrollmentBiometrics } from '@/lib/avatar/biometricVerificationService'
import {
  createReferenceAsset,
  createReferenceAssetLink,
  getReferenceAssetById,
  updateReferenceAsset,
} from '@/lib/referenceLibrary/assetRepository'
import type { HostIdentityBundle } from '@/lib/continuity/hostEnrollmentService'

export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * POST /api/continuity/avatar-handles/verify
 *
 * Runs mandatory liveness + spoken consent + minor & public-figure anti-impersonation
 * verification on an enrolled QR cast member, then promotes the verified `@handle`
 * into BOTH the project character and the shared Continuity Library (`ReferenceAsset`).
 */
export async function POST(req: NextRequest) {
  try {
    const actorUserId = await getAuthenticatedUserId(req)
    if (!actorUserId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json().catch(() => ({}))) as {
      projectId?: string
      characterId?: string
      characterName?: string
      avatarHandle?: string
      voiceConsentId?: string
      verificationCode?: string
      consentPhrase?: string
      attestedAdult18Plus?: boolean
      attestedAuthorizedLikeness?: boolean
      legacyOwnerId?: string
    }

    const projectId = String(body.projectId || '').trim()
    const characterId = String(body.characterId || '').trim()
    if (!projectId || !characterId) {
      return NextResponse.json(
        { success: false, error: 'projectId and characterId are required' },
        { status: 400 }
      )
    }

    const access = await assertProjectAccess(
      projectId,
      actorUserId,
      typeof body.legacyOwnerId === 'string' && body.legacyOwnerId.trim()
        ? body.legacyOwnerId.trim()
        : undefined
    )
    if (!access.ok) {
      return NextResponse.json(
        { success: false, error: access.error },
        { status: access.status }
      )
    }

    const ownerUserId = access.billingOwnerUserId || actorUserId
    const md = ((access.project.metadata || {}) as Record<string, unknown>)
    const vp = ((md.visionPhase || {}) as Record<string, unknown>)
    const chars = Array.isArray(vp.characters)
      ? (vp.characters as Array<Record<string, unknown>>)
      : []
    const charIdx = chars.findIndex((c) => String(c.id || '') === characterId)
    if (charIdx < 0) {
      return NextResponse.json(
        { success: false, error: 'Character not found in project Continuity Library' },
        { status: 404 }
      )
    }

    const targetChar = chars[charIdx]
    const existingBundle = (targetChar.hostIdentityBundle ||
      {}) as Partial<HostIdentityBundle>
    const displayName = String(
      body.characterName || targetChar.name || existingBundle.displayName || 'Cast Member'
    ).trim()
    const avatarHandle = String(
      body.avatarHandle || existingBundle.avatarHandle || targetChar.avatarHandle || '@me'
    ).trim()
    const verificationCode = String(
      body.verificationCode || existingBundle.consent?.verificationCode || ''
    ).trim()

    if (!verificationCode) {
      return NextResponse.json(
        {
          success: false,
          error: 'A randomized liveness verification code from QR enrollment is required.',
        },
        { status: 400 }
      )
    }

    const result = await verifyAvatarEnrollmentBiometrics({
      userId: ownerUserId,
      projectId,
      displayName,
      avatarHandle,
      bundle: {
        ...existingBundle,
        characterId,
        displayName,
      },
      verificationCode,
      consentPhrase: body.consentPhrase ?? existingBundle.consent?.consentPhrase ?? null,
      voiceConsentId: body.voiceConsentId ?? existingBundle.consent?.voiceConsentId ?? null,
      attestedAdult18Plus: Boolean(body.attestedAdult18Plus),
      attestedAuthorizedLikeness: Boolean(body.attestedAuthorizedLikeness),
    })

    // Sync verified (or rejected) status to Shared Continuity Library ReferenceAsset
    let libraryAssetId =
      existingBundle.libraryAssetId ||
      (typeof targetChar.libraryAssetId === 'string' ? targetChar.libraryAssetId : null)

    if (result.verified) {
      try {
        const assetAttrs = {
          legacyId: characterId,
          role: typeof targetChar.role === 'string' ? targetChar.role : 'protagonist',
          appearance:
            typeof targetChar.appearanceDescription === 'string'
              ? targetChar.appearanceDescription
              : undefined,
          voiceId:
            result.updatedBundle.voice.elevenLabsVoiceId ||
            (typeof targetChar.voiceId === 'string' ? targetChar.voiceId : undefined),
          headshotUrl: result.updatedBundle.plates.front0DegUrl || undefined,
          fullBodyUrl: result.updatedBundle.plates.fullBodyWardrobeUrl || undefined,
          avatarHandle: result.avatarHandle,
          hostIdentityBundle: result.updatedBundle as unknown as Record<string, unknown>,
        }

        const existingAsset = libraryAssetId
          ? await getReferenceAssetById(libraryAssetId, ownerUserId)
          : null

        if (existingAsset) {
          await updateReferenceAsset(existingAsset.id, ownerUserId, {
            name: displayName,
            referenceImageUrl: result.updatedBundle.plates.front0DegUrl || existingAsset.referenceImageUrl,
            attributes: {
              ...(existingAsset.attributes || {}),
              ...assetAttrs,
            },
            tags: [
              ...new Set([
                ...(existingAsset.tags || []),
                'verified_avatar',
                ...(result.avatarHandle ? [result.avatarHandle] : []),
              ]),
            ],
          })
          libraryAssetId = existingAsset.id
        } else {
          const createdAsset = await createReferenceAsset({
            userId: ownerUserId,
            kind: 'character',
            name: displayName,
            description:
              typeof targetChar.description === 'string' ? targetChar.description : undefined,
            referenceImageUrl: result.updatedBundle.plates.front0DegUrl || undefined,
            originProjectId: projectId,
            attributes: assetAttrs,
            tags: [
              'verified_avatar',
              ...(result.avatarHandle ? [result.avatarHandle] : []),
            ],
          })
          libraryAssetId = createdAsset.id
          await createReferenceAssetLink({
            assetId: createdAsset.id,
            userId: ownerUserId,
            projectId,
            addedBy: 'user',
          })
        }
        result.updatedBundle.libraryAssetId = libraryAssetId
      } catch (libErr) {
        console.warn('[Avatar Verify] Continuity Library sync skipped:', libErr)
      }
    }

    // Persist updated character bundle on the project
    const nextChars = [...chars]
    nextChars[charIdx] = {
      ...targetChar,
      ...(libraryAssetId ? { libraryAssetId } : {}),
      avatarHandle: result.avatarHandle,
      hostIdentityBundle: result.updatedBundle,
    }
    await access.project.update({
      metadata: {
        ...md,
        visionPhase: {
          ...vp,
          characters: nextChars,
        },
      },
    })

    return NextResponse.json(
      {
        success: result.verified,
        verified: result.verified,
        biometricStatus: result.biometricStatus,
        avatarHandle: result.avatarHandle,
        libraryAssetId,
        consentSha256: result.consentSha256 ?? null,
        safetyScreening: result.safetyScreening,
        rejectionCode: result.rejectionCode,
        error: result.rejectionReason,
      },
      { status: result.verified ? 200 : 422 }
    )
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Failed to verify biometric avatar enrollment'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

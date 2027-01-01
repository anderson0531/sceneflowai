import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { assertProjectAccess, getAuthenticatedUserId } from '@/lib/projectAccess'
import { resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { createOrUpdateContinuityPortalLink } from '@/lib/continuity/continuityPortalService'
import { getGoogleVoiceCloneConsentForLocale } from '@/lib/continuity/voiceConsentScripts'
import {
  computeHostEnrollmentReadiness,
  getHostCalibrationScriptForLocale,
  HOST_AMBIENT_NOISE_MAX_DBFS,
  HOST_GROOMING_PREP_ITEMS,
  type HostIdentityBundle,
} from '@/lib/continuity/hostEnrollmentService'
import {
  buildAvatarLivenessConsentPhrase,
  checkHandleSafetyPolicy,
  generateAvatarVerificationCode,
  normalizeAvatarHandle,
} from '@/lib/avatar/avatarHandlePolicy'
import { VoiceConsent } from '@/models/VoiceConsent'

export const runtime = 'nodejs'

/**
 * POST /api/creator/host-enrollment/qr
 *
 * Phase 1E — QR "Groom Once" Mobile Enrollment:
 * Creates or refreshes an ephemeral mobile Continuity QR session tailored for Podcast Host
 * Cloning (mandatory camera-ready grooming/lighting/noise checklist + Front 0° / Left -45° /
 * Right +45° headshots + spoken Chirp 3 consent & warm podcast calibration recording).
 */
export async function POST(req: NextRequest) {
  try {
    const authSession = await getServerSession(authOptions).catch(() => null)
    const actorUserId = await getAuthenticatedUserId(req)
    if (!actorUserId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json().catch(() => ({}))) as {
      projectId?: string
      characterId?: string
      characterName?: string
      avatarHandle?: string
      locale?: string
      expiresInDays?: number
      legacyOwnerId?: string
    }

    const projectId = String(body.projectId || '').trim()
    if (!projectId) {
      return NextResponse.json(
        { success: false, error: 'projectId is required' },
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

    const { storyLocale } = await resolveRequestStoryLocale(req, { projectId })
    const effectiveLocale = String(body.locale || storyLocale || 'en').trim()

    const projectMd = (access.project.metadata || {}) as {
      visionPhase?: { characters?: Array<Record<string, unknown>> }
    }
    const chars = Array.isArray(projectMd.visionPhase?.characters)
      ? projectMd.visionPhase.characters
      : []
    const requestedChar =
      (body.characterId
        ? chars.find((c) => String(c.id || '') === String(body.characterId).trim())
        : undefined) || chars[0]

    const characterId = String(
      body.characterId || requestedChar?.id || 'host_primary'
    ).trim()
    const characterName = String(
      body.characterName || requestedChar?.name || 'Podcast Host'
    ).trim()

    const existingBundle = (requestedChar?.hostIdentityBundle ||
      null) as Partial<HostIdentityBundle> | null
    const requestedHandleRaw =
      typeof body.avatarHandle === 'string' && body.avatarHandle.trim()
        ? body.avatarHandle.trim()
        : existingBundle?.avatarHandle ||
          (typeof requestedChar?.avatarHandle === 'string' ? requestedChar.avatarHandle : null)

    const policyCheck = checkHandleSafetyPolicy({
      handle: requestedHandleRaw,
      displayName: characterName,
    })
    if (!policyCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          code: policyCheck.code,
          error: policyCheck.reason || 'Handle or name blocked by biometric safety policy',
        },
        { status: 400 }
      )
    }
    const avatarHandle =
      policyCheck.normalizedHandle || normalizeAvatarHandle(characterName) || '@me'

    // Mint randomized liveness verification code + VoiceConsent record for anti-impersonation audit
    const verificationCode =
      existingBundle?.consent?.verificationCode || generateAvatarVerificationCode()
    const livenessConsent = buildAvatarLivenessConsentPhrase({
      actorName: characterName,
      avatarHandle,
      verificationCode,
      locale: effectiveLocale,
    })
    let voiceConsentId: string | null = existingBundle?.consent?.voiceConsentId || null
    if (!voiceConsentId) {
      try {
        const consentRow = await VoiceConsent.create({
          user_id: access.billingOwnerUserId || actorUserId,
          consent_type: 'voice_verified',
          consent_status: 'pending',
          actor_name: characterName,
          consent_phrase: livenessConsent.fullScript,
          verification_code: verificationCode,
          sample_audio_urls: [],
          ip_address:
            req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
            req.headers.get('x-real-ip') ||
            null,
          user_agent: req.headers.get('user-agent')?.slice(0, 250) || null,
          expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        })
        voiceConsentId = consentRow.id
      } catch (consentErr) {
        console.warn('[Host Enrollment QR] VoiceConsent pre-registration skipped:', consentErr)
      }
    }

    const origin = req.headers.get('x-forwarded-host')
      ? `${req.headers.get('x-forwarded-proto') || 'https'}://${req.headers.get('x-forwarded-host')}`
      : new URL(req.url).origin

    const created = await createOrUpdateContinuityPortalLink({
      project: access.project,
      ownerUserId: access.billingOwnerUserId || actorUserId,
      ownerDisplayName: (authSession?.user as { name?: string })?.name || 'Studio Creator',
      clientMode: false,
      allowUploads: true,
      allowVoiceCapture: true,
      allowVideoClips: true,
      locale: effectiveLocale,
      expiresInDays: typeof body.expiresInDays === 'number' ? body.expiresInDays : 7,
      origin,
      portalMode: 'host_enrollment',
      hostEnrollmentCharacterId: characterId,
      hostEnrollmentCharacterName: characterName,
    })

    const readiness = computeHostEnrollmentReadiness(existingBundle)

    return NextResponse.json({
      success: true,
      token: created.token,
      sessionId: created.sessionId,
      shareUrl: created.url,
      qrPayloadUrl: created.qrPayloadUrl || created.url,
      characterId,
      characterName,
      avatarHandle,
      libraryAssetId:
        existingBundle?.libraryAssetId ||
        (typeof requestedChar?.libraryAssetId === 'string' ? requestedChar.libraryAssetId : null),
      voiceConsentId,
      verificationCode,
      livenessConsentScript: livenessConsent,
      biometricStatus: existingBundle?.biometricStatus || 'draft',
      locale: effectiveLocale,
      readiness,
      prepChecklist: HOST_GROOMING_PREP_ITEMS,
      ambientNoiseMaxDbfs: HOST_AMBIENT_NOISE_MAX_DBFS,
      consentScript: getGoogleVoiceCloneConsentForLocale(effectiveLocale),
      calibrationScript: getHostCalibrationScriptForLocale(effectiveLocale),
      slots: created.slots.filter(
        (s) => s.slotType === 'host_angle' || s.slotId === `voice:${characterId}`
      ),
    })
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Failed to create host enrollment QR session'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

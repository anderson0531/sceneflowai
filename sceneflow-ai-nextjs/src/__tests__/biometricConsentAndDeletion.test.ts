import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/models/VoiceConsent', () => ({
  VoiceConsent: {
    update: vi.fn().mockResolvedValue([1]),
    findOne: vi.fn().mockResolvedValue(null),
  },
}))

vi.mock('@/models/ModerationEvent', () => ({
  ModerationEvent: {
    create: vi.fn().mockResolvedValue({ id: 'mod_evt_1' }),
  },
}))

import {
  buildAvatarLivenessConsentPhrase,
  checkHandleSafetyPolicy,
  generateAvatarVerificationCode,
  normalizeAvatarHandle,
  validateAvatarPlateQuality,
} from '@/lib/avatar/avatarHandlePolicy'
import {
  buildHostEnrollmentPortalSlots,
  isVerifiedAvatarBundle,
  type HostIdentityBundle,
} from '@/lib/continuity/hostEnrollmentService'
import {
  transcriptContainsVerificationCode,
  verifyAvatarEnrollmentBiometrics,
  type BiometricMultimodalAssessment,
} from '@/lib/avatar/biometricVerificationService'
import {
  buildDeletedBiometricBundle,
  collectBiometricMediaUrls,
} from '@/lib/avatar/biometricDeletionService'

function baseEnrollmentBundle(): Partial<HostIdentityBundle> {
  return {
    hostId: 'host_brian',
    characterId: 'char_brian',
    displayName: 'Brian Anderson',
    avatarHandle: '@me',
    plates: {
      front0DegUrl: 'https://blob.test/front.jpg',
      left45DegUrl: 'https://blob.test/left45.jpg',
      right45DegUrl: 'https://blob.test/right45.jpg',
      fullBodyWardrobeUrl: 'https://blob.test/wardrobe.jpg',
    },
    voice: {
      locale: 'en-US',
      consentAudioBlobUrl: 'https://blob.test/consent.wav',
      referenceSliceWavUrl: 'https://blob.test/voice-15s.wav',
      googleVoiceCloningKey: 'chirp3_key_123',
      elevenLabsVoiceId: 'el_voice_123',
    },
  }
}

const PASSING_ASSESSMENT: BiometricMultimodalAssessment = {
  livenessCodeRecited: true,
  consentIntentSpoken: true,
  observedTranscript:
    'My name is Brian Anderson, I am over 18 years old, and I authorize SceneFlow. Verification code STUDIO-4819.',
  crossAngleSamePerson: true,
  appearsAdult18Plus: true,
  estimatedAgeBracket: 'adult',
  appearsPublicFigureOrCelebrity: false,
  matchedPublicFigureName: null,
  visualQualityAcceptable: true,
}

describe('Biometric Consent, Quality Gate, Anti-Impersonation & Permanent Erasure', () => {
  it('enforces @handle policy and blocks reserved & public-figure/celebrity handles', () => {
    expect(normalizeAvatarHandle('Me')).toBe('@me')
    expect(normalizeAvatarHandle('@Co-Host 1')).toBe('@co_host_1')

    expect(checkHandleSafetyPolicy({ handle: '@me', displayName: 'Brian Anderson' }).allowed).toBe(true)
    expect(checkHandleSafetyPolicy({ handle: '@sceneflow', displayName: 'Test' }).code).toBe(
      'reserved_handle'
    )
    expect(checkHandleSafetyPolicy({ handle: '@taylorswift', displayName: 'Host' }).code).toBe(
      'public_figure_blocked'
    )
    expect(checkHandleSafetyPolicy({ handle: '@host', displayName: 'Morgan Freeman' }).code).toBe(
      'public_figure_blocked'
    )
  })

  it('rejects low-resolution / over-compressed captures and accepts >=720p mobile plates', () => {
    const lowRes = validateAvatarPlateQuality({ width: 480, height: 640, bytes: 95_000 })
    expect(lowRes.passed).toBe(false)
    expect(lowRes.reason).toContain('720p')

    const overCompressed = validateAvatarPlateQuality({ width: 1080, height: 1440, bytes: 12_000 })
    expect(overCompressed.passed).toBe(false)

    const cleanMobile = validateAvatarPlateQuality({ width: 1080, height: 1440, bytes: 240_000 })
    expect(cleanMobile.passed).toBe(true)
  })

  it('generates randomized liveness verification code + full 4-visual-plate + voice QR slots', () => {
    const code = generateAvatarVerificationCode()
    expect(code).toMatch(/^[A-Z]+-\d{4}$/)

    const script = buildAvatarLivenessConsentPhrase({
      actorName: 'Brian',
      avatarHandle: '@me',
      verificationCode: 'STUDIO-4819',
      locale: 'en',
    })
    expect(script.fullScript).toContain('STUDIO-4819')
    expect(script.fullScript).toContain('over 18 years old')
    expect(script.fullScript).toContain('owner of this voice')
    expect(
      transcriptContainsVerificationCode('verification code studio four eight one nine', 'STUDIO-4819')
    ).toBe(true)

    const slots = buildHostEnrollmentPortalSlots({
      characterId: 'char_brian',
      characterName: 'Brian',
      includeFullBodyWardrobe: true,
    })
    expect(slots.map((s) => s.slotId)).toEqual([
      'host_angle:char_brian:front_0',
      'host_angle:char_brian:left_45',
      'host_angle:char_brian:right_45',
      'host_angle:char_brian:full_body_wardrobe',
      'voice:char_brian',
    ])
  })

  it('blocks enrollment on missing attestation, suspected minor, public figure, or liveness mismatch', async () => {
    // 1. Missing 18+ attestation
    const noAttest = await verifyAvatarEnrollmentBiometrics({
      userId: 'user-1',
      displayName: 'Brian Anderson',
      avatarHandle: '@me',
      bundle: baseEnrollmentBundle(),
      verificationCode: 'STUDIO-4819',
      attestedAdult18Plus: false,
      attestedAuthorizedLikeness: true,
      evaluateMultimodal: async () => PASSING_ASSESSMENT,
    })
    expect(noAttest.verified).toBe(false)
    expect(noAttest.rejectionCode).toBe('attestation_missing')

    // 2. Fail-closed Minor / Borderline Age block
    const minorBlock = await verifyAvatarEnrollmentBiometrics({
      userId: 'user-1',
      displayName: 'Young Subject',
      avatarHandle: '@me',
      bundle: baseEnrollmentBundle(),
      verificationCode: 'STUDIO-4819',
      attestedAdult18Plus: true,
      attestedAuthorizedLikeness: true,
      evaluateMultimodal: async () => ({
        ...PASSING_ASSESSMENT,
        appearsAdult18Plus: false,
        estimatedAgeBracket: 'minor',
      }),
    })
    expect(minorBlock.verified).toBe(false)
    expect(minorBlock.rejectionCode).toBe('minor_blocked')
    expect(minorBlock.safetyScreening.minorCheckPassed).toBe(false)

    // 3. Fail-closed Public Figure block
    const pubFigBlock = await verifyAvatarEnrollmentBiometrics({
      userId: 'user-1',
      displayName: 'Alias Name',
      avatarHandle: '@host',
      bundle: baseEnrollmentBundle(),
      verificationCode: 'STUDIO-4819',
      attestedAdult18Plus: true,
      attestedAuthorizedLikeness: true,
      evaluateMultimodal: async () => ({
        ...PASSING_ASSESSMENT,
        appearsPublicFigureOrCelebrity: true,
        matchedPublicFigureName: 'Famous Actor',
      }),
    })
    expect(pubFigBlock.verified).toBe(false)
    expect(pubFigBlock.rejectionCode).toBe('public_figure_blocked')

    // 4. Liveness code mismatch
    const livenessFail = await verifyAvatarEnrollmentBiometrics({
      userId: 'user-1',
      displayName: 'Brian Anderson',
      avatarHandle: '@me',
      bundle: baseEnrollmentBundle(),
      verificationCode: 'STUDIO-4819',
      attestedAdult18Plus: true,
      attestedAuthorizedLikeness: true,
      evaluateMultimodal: async () => ({
        ...PASSING_ASSESSMENT,
        livenessCodeRecited: false,
        observedTranscript: 'Hello world testing microphone',
      }),
    })
    expect(livenessFail.verified).toBe(false)
    expect(livenessFail.rejectionCode).toBe('liveness_failed')

    // 5. All checks pass -> Verified @me!
    const verified = await verifyAvatarEnrollmentBiometrics({
      userId: 'user-1',
      displayName: 'Brian Anderson',
      avatarHandle: '@me',
      bundle: baseEnrollmentBundle(),
      verificationCode: 'STUDIO-4819',
      attestedAdult18Plus: true,
      attestedAuthorizedLikeness: true,
      evaluateMultimodal: async () => PASSING_ASSESSMENT,
    })
    expect(verified.verified).toBe(true)
    expect(verified.biometricStatus).toBe('verified')
    expect(verified.consentSha256).toBeTruthy()
    expect(isVerifiedAvatarBundle(verified.updatedBundle)).toBe(true)
  })

  it('collects every biometric URL and scrubs bundles cleanly on permanent deletion', () => {
    const bundle = baseEnrollmentBundle()
    const urls = collectBiometricMediaUrls({ bundle })
    expect(urls).toEqual(
      expect.arrayContaining([
        'https://blob.test/front.jpg',
        'https://blob.test/left45.jpg',
        'https://blob.test/right45.jpg',
        'https://blob.test/wardrobe.jpg',
        'https://blob.test/consent.wav',
        'https://blob.test/voice-15s.wav',
      ])
    )

    const deleted = buildDeletedBiometricBundle(bundle, '2027-01-01T12:00:00.000Z')
    expect(deleted.biometricStatus).toBe('deleted')
    expect(deleted.avatarHandle).toBeNull()
    expect(deleted.plates.front0DegUrl).toBeNull()
    expect(deleted.plates.fullBodyWardrobeUrl).toBeNull()
    expect(deleted.voice.consentAudioBlobUrl).toBeNull()
    expect(deleted.voice.googleVoiceCloningKey).toBeNull()
    expect(deleted.voice.elevenLabsVoiceId).toBeNull()
    expect(deleted.consent?.revokedAt).toBe('2027-01-01T12:00:00.000Z')
    expect(isVerifiedAvatarBundle(deleted)).toBe(false)
  })

  it('fixes mobile QR portal bugs (host_angle accepted on upload, selfie capture=user, voice drawer on character_voice)', () => {
    const uploadSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/share/continuity/[token]/upload/route.ts'),
      'utf8'
    )
    expect(uploadSrc).toContain("'host_angle'")
    expect(uploadSrc).toContain('validateAvatarPlateQuality')

    const portalSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/continuity/ContinuityClientPortal.tsx'),
      'utf8'
    )
    expect(portalSrc).toContain("slot.slotType === 'character_voice'")
    expect(portalSrc).toContain("? 'user'")
  })
})

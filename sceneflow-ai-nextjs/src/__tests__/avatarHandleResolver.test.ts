import { describe, expect, it } from 'vitest'
import {
  detectWardrobeOverrideInPrompt,
  extractAvatarHandlesFromText,
  resolveAvatarHandlesInPrompt,
  type AvatarHandleCandidate,
} from '@/lib/avatar/resolveAvatarHandles'
import { resolveBeatVideoReferences } from '@/lib/vision/resolveBeatVideoReferences'
import type { HostIdentityBundle } from '@/lib/continuity/hostEnrollmentService'

function makeVerifiedBundle(
  handle: string,
  slug: string,
  opts: { withWardrobe?: boolean; biometricStatus?: HostIdentityBundle['biometricStatus'] } = {}
): HostIdentityBundle {
  return {
    hostId: `host_${slug}`,
    characterId: `char_${slug}`,
    displayName: slug === 'me' ? 'Brian' : 'Elena',
    avatarHandle: handle,
    libraryAssetId: `asset_${slug}`,
    enrollmentVersion: 2,
    enrollmentGroomingAckAt: '2026-12-30T10:00:00.000Z',
    plates: {
      front0DegUrl: `https://blob.test/${slug}-front.jpg`,
      left45DegUrl: `https://blob.test/${slug}-left45.jpg`,
      right45DegUrl: `https://blob.test/${slug}-right45.jpg`,
      fullBodyWardrobeUrl:
        opts.withWardrobe === false ? null : `https://blob.test/${slug}-wardrobe-full.jpg`,
    },
    voice: {
      locale: 'en-US',
      consentAudioBlobUrl: `https://blob.test/${slug}-consent.wav`,
      referenceSliceWavUrl: `https://blob.test/${slug}-voice-15s.wav`,
      googleVoiceCloningKey: `chirp3_${slug}`,
      elevenLabsVoiceId: `el_${slug}`,
    },
    biometricStatus: opts.biometricStatus ?? 'verified',
    consent: {
      voiceConsentId: `vc_${slug}`,
      verificationCode: 'STUDIO-4819',
      consentSha256: 'abc123sha256',
      attestedAdult18Plus: true,
      attestedAuthorizedLikeness: true,
      verifiedAt: '2026-12-30T10:05:00.000Z',
    },
    safetyScreening: {
      livenessPassed: true,
      crossAngleConsistencyPassed: true,
      minorCheckPassed: true,
      publicFigureCheckPassed: true,
      screenedAt: '2026-12-30T10:05:00.000Z',
    },
    defaults: {
      studioPresetId: 'dark_wood_broadcast',
      preferredMicProp: 'low_boom_sm7b',
    },
    updatedAt: '2026-12-30T10:05:00.000Z',
  }
}

describe('Verified @handle Prompt Resolver & Wardrobe-Override Intelligence', () => {
  const verifiedMe: AvatarHandleCandidate = {
    id: 'char_me',
    libraryAssetId: 'asset_me',
    name: 'Brian',
    avatarHandle: '@me',
    hostIdentityBundle: makeVerifiedBundle('@me', 'me'),
  }
  const verifiedCohost: AvatarHandleCandidate = {
    id: 'char_cohost',
    libraryAssetId: 'asset_cohost',
    name: 'Elena',
    avatarHandle: '@cohost',
    hostIdentityBundle: makeVerifiedBundle('@cohost', 'cohost'),
  }

  it('extracts @handle tokens cleanly and ignores email addresses', () => {
    const handles = extractAvatarHandlesFromText(
      'Contact founder@sceneflowai.studio while @me and @cohost interview @me on set!'
    )
    expect(handles).toEqual(['@me', '@cohost'])
  })

  it('binds 3 face angles + neutral wardrobe still when NO outfit override is in prompt', () => {
    const res = resolveAvatarHandlesInPrompt({
      prompt: 'Medium wide shot of @me gesturing warmly in a dark-wood podcast studio.',
      candidates: [verifiedMe],
      separateScoreActive: true,
    })

    expect(res.resolvedPrompt).toBe(
      'Medium wide shot of person [1] gesturing warmly in a dark-wood podcast studio.'
    )
    expect(res.resolvedHandles).toHaveLength(1)
    expect(res.resolvedHandles[0].wardrobeOverrideDropped).toBe(false)
    expect(res.referenceImages.map((p) => p.angle)).toEqual([
      'front_0',
      'left_45',
      'right_45',
      'full_body_wardrobe',
    ])
    expect(res.negativePrompt).toContain('no subtitles')
    expect(res.negativePrompt).toContain('no on-screen captions')
    expect(res.negativePrompt).toContain('no background music')
    expect(res.primaryAudioReference?.url).toBe('https://blob.test/me-voice-15s.wav')
    expect(res.auditLog.resolvedHandles).toEqual(['@me'])
    expect(res.auditLog.attachedImageUrls).toHaveLength(4)
  })

  it('automatically DROPS neutral full_body_wardrobe still and sends ONLY 3 clean face angles on outfit override', () => {
    const override = detectWardrobeOverrideInPrompt(
      '@me wearing a weathered medieval spacesuit walking across Mars.'
    )
    expect(override.hasOverride).toBe(true)

    const res = resolveAvatarHandlesInPrompt({
      prompt: '@me wearing a weathered medieval spacesuit walking across Mars.',
      candidates: [verifiedMe],
      separateScoreActive: true,
    })

    expect(res.resolvedHandles).toHaveLength(1)
    expect(res.resolvedHandles[0].wardrobeOverrideDropped).toBe(true)
    expect(res.referenceImages.map((p) => p.angle)).toEqual([
      'front_0',
      'left_45',
      'right_45',
    ])
    expect(
      res.referenceImages.some((p) => p.url.includes('wardrobe-full'))
    ).toBe(false)
    expect(res.referenceImages[0].label).toContain('face & hair identity ONLY')
    expect(res.auditLog.wardrobeOverrideDropped).toBe(true)
  })

  it('caps multi-host (@me + @cohost) shots at <= 4 total human plates to prevent face blending', () => {
    const res = resolveAvatarHandlesInPrompt({
      prompt: 'Two-shot across a desk: @me laughs while @cohost makes a point.',
      candidates: [verifiedMe, verifiedCohost],
    })

    expect(res.resolvedPrompt).toContain('person [1] laughs while person [2]')
    expect(res.resolvedHandles).toHaveLength(2)
    expect(res.referenceImages.length).toBeLessThanOrEqual(4)
    expect(res.resolvedHandles[0].attachedPlates.length).toBe(2)
    expect(res.resolvedHandles[1].attachedPlates.length).toBe(2)
  })

  it('refuses unverified or deleted biometric handles and never attaches their media', () => {
    const unverified: AvatarHandleCandidate = {
      id: 'char_pending',
      name: 'Guest',
      avatarHandle: '@guest',
      hostIdentityBundle: makeVerifiedBundle('@guest', 'guest', {
        biometricStatus: 'pending_verification',
      }),
    }
    const deleted: AvatarHandleCandidate = {
      id: 'char_del',
      name: 'Former',
      avatarHandle: '@former',
      hostIdentityBundle: makeVerifiedBundle('@former', 'former', {
        biometricStatus: 'deleted',
      }),
    }

    const res = resolveAvatarHandlesInPrompt({
      prompt: '@guest and @former walk into the room.',
      candidates: [unverified, deleted],
    })

    expect(res.resolvedHandles).toHaveLength(0)
    expect(res.referenceImages).toHaveLength(0)
    expect(res.rejectedUnverifiedHandles).toHaveLength(2)
    expect(res.primaryAudioReference).toBeNull()
  })

  it('expands verified hostIdentityBundle multi-angle plates inside resolveBeatVideoReferences and drops wardrobe on outfit change', () => {
    const beat = {
      beatId: 'beat-1',
      kind: 'action' as const,
      actionDescription: 'Brian walks down a neon alley wearing a red leather trench coat.',
      referenceSelection: {
        explicit: true,
        characterIds: ['char_me'],
        objectRefIds: [],
      },
      beatDirection: {
        shotType: 'Medium wide tracking shot',
        castInFrame: ['Brian'],
      },
    }

    const resolved = resolveBeatVideoReferences({
      scene: { sceneNumber: 1, heading: 'EXT. NEON ALLEY - NIGHT', beats: [beat] },
      beat,
      projectCharacters: [
        {
          id: 'char_me',
          name: 'Brian',
          referenceImage: 'https://blob.test/me-front.jpg',
          avatarHandle: '@me',
          hostIdentityBundle: makeVerifiedBundle('@me', 'me'),
        },
      ],
      locationReferences: [],
      objectReferences: [],
    })

    expect(resolved.urlList).toEqual([
      'https://blob.test/me-front.jpg',
      'https://blob.test/me-left45.jpg',
      'https://blob.test/me-right45.jpg',
    ])
    expect(resolved.urlList).not.toContain('https://blob.test/me-wardrobe-full.jpg')
  })
})

import { describe, expect, it } from 'vitest'
import {
  appendAvatarNegativeGuardrails,
  detectWardrobeOverrideInPrompt,
} from '@/lib/avatar/castAvatarPolicy'
import { resolveBeatVideoReferences } from '@/lib/vision/resolveBeatVideoReferences'
import type { HostIdentityBundle } from '@/lib/continuity/hostEnrollmentService'

function makeVerifiedBundle(
  slug: string,
  overrides: Partial<HostIdentityBundle> = {}
): HostIdentityBundle {
  return {
    hostId: `host_${slug}`,
    characterId: `char_${slug}`,
    displayName: slug === 'me' ? 'Brian Anderson' : 'Maya Lin',
    libraryAssetId: `asset_${slug}`,
    enrollmentVersion: 2,
    biometricStatus: 'verified',
    plates: {
      front0DegUrl: `https://blob.test/${slug}-front.jpg`,
      left45DegUrl: `https://blob.test/${slug}-left45.jpg`,
      right45DegUrl: `https://blob.test/${slug}-right45.jpg`,
      fullBodyWardrobeUrl: `https://blob.test/${slug}-neutral-wardrobe.jpg`,
    },
    voice: {
      locale: 'en-US',
      consentAudioBlobUrl: `https://blob.test/${slug}-consent.wav`,
      referenceSliceWavUrl: `https://blob.test/${slug}-voice-15s.wav`,
      googleVoiceCloningKey: `chirp3_${slug}`,
      elevenLabsVoiceId: `el_${slug}`,
    },
    consent: {
      voiceConsentId: `vc_${slug}`,
      verificationCode: 'STUDIO-4819',
      attestedAdult18Plus: true,
      attestedAuthorizedLikeness: true,
      verifiedAt: '2027-01-01T00:00:00.000Z',
    },
    safetyScreening: {
      livenessPassed: true,
      crossAngleConsistencyPassed: true,
      minorCheckPassed: true,
      publicFigureCheckPassed: true,
      screenedAt: '2027-01-01T00:00:00.000Z',
    },
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('Cast Avatar Automatic Scene & Shot Direction Reference Resolution', () => {
  it('detects outfit overrides in Scene Direction and Shot Direction text', () => {
    expect(
      detectWardrobeOverrideInPrompt('Brian Anderson wearing a medieval silver spacesuit on Mars')
        .hasOverride
    ).toBe(true)
    expect(
      detectWardrobeOverrideInPrompt('Maya Lin in a tailored crimson velvet tuxedo at the gala')
        .hasOverride
    ).toBe(true)
    expect(
      detectWardrobeOverrideInPrompt('Brian Anderson speaks calmly across the studio desk')
        .hasOverride
    ).toBe(false)
  })

  it('appends clean subtitle & separate-score negative guardrails without duplicates', () => {
    const res = appendAvatarNegativeGuardrails({
      existingNegative: 'blurry, no subtitles',
      separateScoreActive: true,
    })
    expect(res.combined).toContain('no subtitles')
    expect(res.combined).toContain('no on-screen captions')
    expect(res.combined).toContain('no background music')
    expect(res.combined).toContain('no soundtrack')
    expect(res.added).not.toContain('no subtitles')
  })

  it('expands verified Cast hostIdentityBundle multi-angle plates inside resolveBeatVideoReferences and drops neutral wardrobe on outfit changes', () => {
    const castChar = {
      id: 'char_me',
      name: 'Brian Anderson',
      referenceImage: 'https://blob.test/me-front.jpg',
      hostIdentityBundle: makeVerifiedBundle('me'),
    }

    // Standard studio beat (no outfit change): includes 3 clean face angles + neutral full-body wardrobe
    const standardBeat = resolveBeatVideoReferences({
      scene: {
        sceneNumber: 1,
        heading: 'INT. PODCAST STUDIO - DAY',
        characters: ['Brian Anderson'],
      },
      beat: {
        beatNumber: 1,
        character: 'Brian Anderson',
        actionDescription: 'Brian Anderson speaks warmly into the broadcast microphone in studio.',
      } as never,
      projectCharacters: [castChar],
      locationReferences: [],
      objectReferences: [],
    })
    expect(standardBeat.urlList).toContain('https://blob.test/me-front.jpg')
    expect(standardBeat.urlList).toContain('https://blob.test/me-left45.jpg')
    expect(standardBeat.urlList).toContain('https://blob.test/me-right45.jpg')
    expect(standardBeat.urlList).toContain('https://blob.test/me-neutral-wardrobe.jpg')

    // Outfit-change beat: automatically drops neutral full-body wardrobe and sends ONLY the 3 face angles
    const outfitChangeBeat = resolveBeatVideoReferences({
      scene: {
        sceneNumber: 2,
        heading: 'EXT. ROOFTOP - NIGHT',
        characters: ['Brian Anderson'],
      },
      beat: {
        beatNumber: 1,
        character: 'Brian Anderson',
        actionDescription: 'Brian Anderson wearing a futuristic silver spacesuit under the stars.',
      } as never,
      projectCharacters: [castChar],
      locationReferences: [],
      objectReferences: [],
    })
    expect(outfitChangeBeat.urlList).toContain('https://blob.test/me-front.jpg')
    expect(outfitChangeBeat.urlList).toContain('https://blob.test/me-left45.jpg')
    expect(outfitChangeBeat.urlList).toContain('https://blob.test/me-right45.jpg')
    expect(outfitChangeBeat.urlList).not.toContain('https://blob.test/me-neutral-wardrobe.jpg')
  })

  it('caps multi-host Cast Avatars at <= 4 total human reference plates so faces never blend', () => {
    const res = resolveBeatVideoReferences({
      scene: {
        sceneNumber: 3,
        heading: 'INT. STUDIO DESK - DAY',
        characters: ['Brian Anderson', 'Maya Lin'],
      },
      beat: {
        beatNumber: 1,
        character: 'Brian Anderson',
        actionDescription: 'Two-shot: Brian Anderson laughs while Maya Lin makes a point.',
        beatDirection: {
          castInFrame: ['Brian Anderson', 'Maya Lin'],
        },
      } as never,
      projectCharacters: [
        {
          id: 'char_me',
          name: 'Brian Anderson',
          referenceImage: 'https://blob.test/me-front.jpg',
          hostIdentityBundle: makeVerifiedBundle('me'),
        },
        {
          id: 'char_cohost',
          name: 'Maya Lin',
          referenceImage: 'https://blob.test/cohost-front.jpg',
          hostIdentityBundle: makeVerifiedBundle('cohost'),
        },
      ],
      locationReferences: [],
      objectReferences: [],
    })
    const charRefs = res.refs.filter((r) => r.role === 'character')
    expect(charRefs.length).toBeLessThanOrEqual(4)
    expect(res.urlList).toContain('https://blob.test/me-front.jpg')
    expect(res.urlList).toContain('https://blob.test/cohost-front.jpg')
  })
})

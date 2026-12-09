import { describe, it, expect } from 'vitest'
import {
  buildCharacterHairDescription,
  buildDualReferenceLabels,
  buildDualReferenceNegativeTerms,
  buildFramingAwareIdentityBlock,
  beatFrameCandidActionConstraint,
  BEAT_FRAME_CANDID_ACTION_CONSTRAINT,
  BEAT_FRAME_CANDID_ACTION_CONSTRAINT_FACE_CLOSE_UP,
  CLOSE_UP_IDENTITY_FRAMING_BLOCK,
  buildIdentityReferencePromptLine,
  buildWardrobeBindingSummary,
  buildWardrobeReferencePromptLine,
  CHARACTER_IDENTITY_REFERENCE_INSTRUCTION,
  FACE_CLOSE_UP_IDENTITY_REFERENCE_INSTRUCTION,
  DUAL_REFERENCE_GLOBAL_PRIORITY_BLOCK,
  FACE_CLOSE_UP_DUAL_REFERENCE_PRIORITY_BLOCK,
  characterIdentityReferenceInstruction,
  dualReferencePriorityBlock,
  formatConsistentWardrobeDescription,
  sceneIdentityBindPreamble,
  resolveCharacterReferencePair,
  resolveWardrobeIdForCharacterInScene,
  wardrobesForScene,
  WARDROBE_ONLY_REFERENCE_INSTRUCTION,
} from '@/lib/character/characterReferenceAssembly'

describe('characterReferenceAssembly', () => {
  const characterWithPortrait = {
    id: 'char-1',
    name: 'Marcus',
    referenceImage: 'https://example.com/portrait.jpg',
    wardrobes: [
      {
        id: 'w1',
        name: 'Office suit',
        description: 'Navy suit',
        isDefault: true,
        fullBodyUrl: 'https://example.com/turnaround.jpg',
      },
    ],
  }

  it('uses the first wardrobe when no scene assignment matches', () => {
    const pair = resolveCharacterReferencePair({
      character: {
        id: 'char-1',
        name: 'Marcus',
        referenceImage: 'https://example.com/portrait.jpg',
        wardrobes: [
          {
            id: 'w-first',
            name: 'Office suit',
            description: 'Navy suit',
            isDefault: false,
            fullBodyUrl: 'https://example.com/suit.jpg',
          },
          {
            id: 'w-flagged-default',
            name: 'Casual',
            description: 'Jeans',
            isDefault: true,
            fullBodyUrl: 'https://example.com/casual.jpg',
          },
        ],
      },
      includeWardrobeDiptych: true,
    })
    expect(pair.resolvedWardrobe?.id).toBe('w-first')
    expect(pair.wardrobeUrl).toBe('https://example.com/suit.jpg')
  })

  it('defaults to PiP combined reference when stored, or face + wardrobe pair when PiP is not yet persisted', () => {
    const dualPair = resolveCharacterReferencePair({ character: characterWithPortrait })
    expect(dualPair.identityUrl).toBe('https://example.com/portrait.jpg')
    expect(dualPair.wardrobeUrl).toBe('https://example.com/turnaround.jpg')
    expect(dualPair.hasDualReferences).toBe(true)
    expect(dualPair.resolvedWardrobe?.description).toBe('Navy suit')

    const pipPair = resolveCharacterReferencePair({
      character: {
        ...characterWithPortrait,
        wardrobes: [
          {
            ...characterWithPortrait.wardrobes[0],
            combinedCharacterRefUrl: 'https://example.com/marcus-pip.jpg',
          },
        ],
      },
    })
    expect(pipPair.wardrobeDiptychUrl).toBe('https://example.com/marcus-pip.jpg')
    expect(pipPair.hasWardrobeDiptych).toBe(true)
    expect(pipPair.hasStoredCombinedCharacterRef).toBe(true)
    expect(pipPair.hasDualReferences).toBe(false)
    expect(pipPair.wardrobeUrl).toBeUndefined()

    const identityOnly = resolveCharacterReferencePair({
      character: characterWithPortrait,
      includeWardrobeReferenceImages: false,
    })
    expect(identityOnly.identityUrl).toBe('https://example.com/portrait.jpg')
    expect(identityOnly.wardrobeUrl).toBeUndefined()
    expect(identityOnly.hasWardrobeDiptych).toBe(false)
    expect(identityOnly.hasDualReferences).toBe(false)
  })

  it('returns face-first dual references when includeWardrobeReferenceImages is opted in', () => {
    const pair = resolveCharacterReferencePair({
      character: characterWithPortrait,
      includeWardrobeReferenceImages: true,
    })
    expect(pair.identityUrl).toBe('https://example.com/portrait.jpg')
    expect(pair.wardrobeUrl).toBe('https://example.com/turnaround.jpg')
    expect(pair.wardrobeDiptychUrl).toBeUndefined()
    expect(pair.hasWardrobeDiptych).toBe(false)
    expect(pair.hasStoredCombinedCharacterRef).toBe(false)
    expect(pair.hasDualReferences).toBe(true)
    expect(pair.hasWardrobeOnlyReference).toBe(false)
    expect(pair.resolvedWardrobe?.description).toBe('Navy suit')
  })

  it('ignores stored PiP when includeWardrobeDiptych is off so opted-in dual slots stay dual', () => {
    const pair = resolveCharacterReferencePair({
      character: {
        id: 'char-1',
        name: 'Marcus',
        referenceImage: 'https://example.com/portrait.jpg',
        wardrobes: [
          {
            id: 'w1',
            isDefault: true,
            fullBodyUrl: 'https://example.com/full-body.jpg',
            combinedCharacterRefUrl: 'https://example.com/marcus-pip.jpg',
          },
        ],
      },
      includeWardrobeReferenceImages: true,
    })
    expect(pair.identityUrl).toBe('https://example.com/portrait.jpg')
    expect(pair.wardrobeUrl).toBe('https://example.com/full-body.jpg')
    expect(pair.hasDualReferences).toBe(true)
    expect(pair.hasStoredCombinedCharacterRef).toBe(false)
    expect(pair.wardrobeDiptychUrl).toBeUndefined()
  })

  it('still returns a leftover wardrobe sheet when includeWardrobeReferenceImages is opted in and includeWardrobeDiptych is off', () => {
    const pair = resolveCharacterReferencePair({
      character: {
        id: 'char-1',
        name: 'Elara',
        referenceImage: 'https://example.com/portrait.jpg',
        wardrobes: [
          {
            id: 'w-scene',
            name: 'Scene 4 look',
            headshotUrl: 'https://example.com/elara-diptych-scene4.jpg',
            isDefault: true,
          },
        ],
      },
      includeWardrobeReferenceImages: true,
    })
    expect(pair.wardrobeDiptychUrl).toBe('https://example.com/elara-diptych-scene4.jpg')
    expect(pair.hasWardrobeDiptych).toBe(true)
    expect(pair.hasDualReferences).toBe(false)
  })

  it('returns scene-matched wardrobe diptych when includeWardrobeDiptych is set and no fullBodyUrl', () => {
    const pair = resolveCharacterReferencePair({
      character: {
        id: 'char-1',
        name: 'Elara',
        referenceImage: 'https://example.com/portrait.jpg',
        wardrobes: [
          {
            id: 'w-scene',
            name: 'Scene 4 look',
            description: 'Hospital gown',
            sceneNumbers: [4],
            headshotUrl: 'https://example.com/elara-diptych-scene4.jpg',
            isDefault: false,
          },
          {
            id: 'w-default',
            name: 'Default',
            description: 'Casual',
            headshotUrl: 'https://example.com/elara-diptych-default.jpg',
            isDefault: true,
          },
        ],
      },
      sceneIndex: 3,
      includeWardrobeDiptych: true,
    })
    expect(pair.wardrobeDiptychUrl).toBe('https://example.com/elara-diptych-scene4.jpg')
    expect(pair.hasWardrobeDiptych).toBe(true)
    expect(pair.hasDualReferences).toBe(false)
    expect(pair.resolvedWardrobe?.id).toBe('w-scene')
  })

  it('prefers stored combinedCharacterRefUrl over dual refs', () => {
    const pair = resolveCharacterReferencePair({
      character: {
        id: 'char-1',
        name: 'Marcus',
        referenceImage: 'https://example.com/portrait.jpg',
        wardrobes: [
          {
            id: 'w1',
            isDefault: true,
            fullBodyUrl: 'https://example.com/full-body.jpg',
            combinedCharacterRefUrl: 'https://example.com/marcus-pip.jpg',
          },
        ],
      },
      includeWardrobeDiptych: true,
    })
    expect(pair.wardrobeDiptychUrl).toBe('https://example.com/marcus-pip.jpg')
    expect(pair.hasStoredCombinedCharacterRef).toBe(true)
    expect(pair.hasWardrobeDiptych).toBe(true)
    expect(pair.hasDualReferences).toBe(false)
    expect(pair.wardrobeUrl).toBeUndefined()
  })

  it('prefers fullBodyUrl over diptych when both exist', () => {
    const pair = resolveCharacterReferencePair({
      character: {
        id: 'char-1',
        name: 'Elara',
        referenceImage: 'https://example.com/portrait.jpg',
        wardrobes: [
          {
            id: 'w1',
            isDefault: true,
            headshotUrl: 'https://example.com/diptych.jpg',
            fullBodyUrl: 'https://example.com/full-body.jpg',
          },
        ],
      },
      includeWardrobeDiptych: true,
    })
    expect(pair.wardrobeUrl).toBe('https://example.com/full-body.jpg')
    expect(pair.hasDualReferences).toBe(true)
    expect(pair.wardrobeDiptychUrl).toBeUndefined()
  })

  it('does not steal a later scene-tagged look when sceneNumbers do not match', () => {
    const pair = resolveCharacterReferencePair({
      character: {
        id: 'char-1',
        name: 'Elara',
        referenceImage: 'https://example.com/portrait.jpg',
        wardrobes: [
          {
            id: 'w-first',
            name: 'Casual',
            isDefault: false,
          },
          {
            id: 'w-scene',
            name: 'Scene 4 look',
            sceneNumbers: [4],
            headshotUrl: 'https://example.com/elara-diptych-scene4.jpg',
            isDefault: false,
          },
        ],
      },
      sceneIndex: 1,
      includeWardrobeDiptych: true,
    })
    expect(pair.resolvedWardrobe?.id).toBe('w-first')
    expect(pair.wardrobeDiptychUrl).toBeUndefined()
    expect(pair.hasWardrobeDiptych).toBe(false)
  })

  it('prefers characterWardrobes override for diptych selection', () => {
    const pair = resolveCharacterReferencePair({
      character: {
        id: 'char-1',
        name: 'Elara',
        referenceImage: 'https://example.com/portrait.jpg',
        wardrobes: [
          {
            id: 'w-scene',
            name: 'Scene 4 look',
            sceneNumbers: [4],
            headshotUrl: 'https://example.com/elara-diptych-scene4.jpg',
            isDefault: false,
          },
          {
            id: 'w-picked',
            name: 'User picked',
            headshotUrl: 'https://example.com/elara-diptych-picked.jpg',
            isDefault: false,
          },
        ],
      },
      sceneIndex: 3,
      characterWardrobes: [{ characterId: 'char-1', wardrobeId: 'w-picked' }],
      includeWardrobeDiptych: true,
    })
    expect(pair.wardrobeDiptychUrl).toBe('https://example.com/elara-diptych-picked.jpg')
    expect(pair.resolvedWardrobe?.id).toBe('w-picked')
  })

  it('resolveWardrobeIdForCharacterInScene returns id from resolver', () => {
    const id = resolveWardrobeIdForCharacterInScene(
      {
        id: 'c1',
        name: 'Alex',
        wardrobes: [{ id: 'w1', sceneNumbers: [2], isDefault: false }],
      },
      {},
      1
    )
    expect(id).toBe('w1')
  })

  it('wardrobesForScene returns scene-assigned wardrobes when sceneNumbers match', () => {
    const char = {
      wardrobes: [
        { id: 'w1', sceneNumbers: [1], isDefault: true },
        { id: 'w2', sceneNumbers: [2] },
      ],
    }
    expect(wardrobesForScene(char, 0).map((w) => w.id)).toEqual(['w1'])
    expect(wardrobesForScene(char, 1).map((w) => w.id)).toEqual(['w2'])
  })

  it('wardrobesForScene returns all looks when no sceneNumbers match', () => {
    const char = {
      wardrobes: [
        { id: 'w1', sceneNumbers: [1], isDefault: false },
        { id: 'w2', isDefault: true },
      ],
    }
    expect(wardrobesForScene(char, 1).map((w) => w.id)).toEqual(['w1', 'w2'])
  })

  it('wardrobesForScene returns all wardrobes when sceneIndex is undefined', () => {
    const char = {
      wardrobes: [{ id: 'w1' }, { id: 'w2' }],
    }
    expect(wardrobesForScene(char).length).toBe(2)
  })

  it('returns portrait-only when no wardrobe image URLs', () => {
    const pair = resolveCharacterReferencePair({
      character: {
        name: 'Sarah',
        referenceImage: 'https://example.com/sarah.jpg',
        wardrobes: [{ id: 'w1', name: 'Casual', description: 'Jeans', isDefault: true }],
      },
    })
    expect(pair.identityUrl).toBe('https://example.com/sarah.jpg')
    expect(pair.wardrobeUrl).toBeUndefined()
    expect(pair.hasDualReferences).toBe(false)
  })

  it('returns no wardrobe image when portrait is missing (text-only wardrobe)', () => {
    const pair = resolveCharacterReferencePair({
      character: {
        name: 'Alex',
        wardrobes: [
          {
            id: 'w1',
            isDefault: true,
            fullBodyUrl: 'https://example.com/alex-turnaround.jpg',
          },
        ],
      },
    })
    expect(pair.identityUrl).toBeUndefined()
    expect(pair.wardrobeUrl).toBeUndefined()
    expect(pair.hasWardrobeOnlyReference).toBe(false)
    expect(pair.hasDualReferences).toBe(false)
  })

  it('resolves wardrobe text via characterWardrobes and attaches fullBodyUrl when opted in', () => {
    const pair = resolveCharacterReferencePair({
      character: {
        id: 'char-1',
        name: 'Marcus',
        referenceImage: 'https://example.com/portrait.jpg',
        wardrobes: [
          { id: 'w1', isDefault: true, fullBodyUrl: 'https://example.com/default.jpg' },
          { id: 'w2', description: 'Charcoal coat', fullBodyUrl: 'https://example.com/scene-outfit.jpg' },
        ],
      },
      characterWardrobes: [{ characterId: 'char-1', wardrobeId: 'w2' }],
      includeWardrobeReferenceImages: true,
    })
    expect(pair.wardrobeUrl).toBe('https://example.com/scene-outfit.jpg')
    expect(pair.hasDualReferences).toBe(true)
    expect(pair.resolvedWardrobe?.id).toBe('w2')
  })

  it('formatConsistentWardrobeDescription merges outfit + accessories cleanly without dangling words', () => {
    expect(
      formatConsistentWardrobeDescription(
        {
          description:
            'Wearing a dust-covered, rugged dark charcoal/slate canvas archivist smock and utilitarian work trousers over thermal underlayers, outfitted in reinforced knee patches',
          accessories: 'Brass pocket calipers',
        },
        undefined,
        { wordCap: 16 }
      )
    ).toBe(
      'a dust-covered, rugged dark charcoal/slate canvas archivist smock and utilitarian work trousers over thermal underlayers'
    )

    expect(
      formatConsistentWardrobeDescription(
        {
          description:
            'Orange canvas coveralls damp and soaked across shoulders from melting snow, increasingly weathered at the cuffs',
        },
        undefined,
        { wordCap: 12 }
      )
    ).toBe('Orange canvas coveralls damp and soaked across shoulders from melting snow')

    expect(
      formatConsistentWardrobeDescription(
        {
          description:
            'Heavy hooded duck canvas storm parka in high-visibility safety yellow/ochre over dark insulated bibs',
        },
        undefined,
        { wordCap: 12 }
      )
    ).toBe('Heavy hooded duck canvas storm parka in high-visibility safety yellow/ochre')
  })

  it('buildCharacterHairDescription formats bald and colored styles', () => {
    expect(buildCharacterHairDescription({ hairStyle: 'bald' })).toBe('bald head')
    expect(
      buildCharacterHairDescription({ hairStyle: 'swept back', hairColor: 'dark auburn' })
    ).toBe('dark auburn swept back hair')
  })

  it('buildDualReferenceLabels distinguishes identity and wardrobe slots', () => {
    const labels = buildDualReferenceLabels('Marcus', 1, 2)
    expect(labels.identityLabel).toContain('Identity reference 1')
    expect(labels.identityLabel).toContain('Char_Marcus')
    expect(labels.identityLabel).not.toMatch(/: Marcus$/)
    expect(labels.wardrobeLabel).toContain('Wardrobe reference 2')
    expect(labels.wardrobeLabel).toContain('Char_Marcus')
  })

  it('prompt lines use split identity vs wardrobe instructions', () => {
    const identityLine = buildIdentityReferencePromptLine('Marcus', 1)
    const wardrobeLine = buildWardrobeReferencePromptLine('Marcus', 2)
    expect(identityLine).toContain(CHARACTER_IDENTITY_REFERENCE_INSTRUCTION)
    expect(wardrobeLine).toContain(WARDROBE_ONLY_REFERENCE_INSTRUCTION)
    expect(identityLine).not.toContain('BOTTOM ROW')
    expect(wardrobeLine).not.toContain('2-row')
    expect(wardrobeLine.toLowerCase()).toContain('full-body')
  })

  it('binds wardrobe reference to person token for multi-character frames', () => {
    const identityLine = buildIdentityReferencePromptLine('Elara Vance', 1, 1)
    const wardrobeLine = buildWardrobeReferencePromptLine('Elara Vance', 2, 1)
    expect(identityLine).toContain('IDENTITY REFERENCE = person [1]')
    expect(wardrobeLine).toContain('apply this outfit ONLY to person [1] (Elara Vance)')
    expect(wardrobeLine).toContain('do not apply to any other character')
  })

  it('buildWardrobeBindingSummary maps each person to identity and wardrobe refs', () => {
    const summary = buildWardrobeBindingSummary([
      { characterName: 'Elara Vance', subjectOrdinal: 1, identitySendIndex: 1, wardrobeSendIndex: 3 },
      { characterName: 'Marcus Thorne', subjectOrdinal: 2, identitySendIndex: 2, wardrobeSendIndex: 4 },
    ])
    expect(summary).toMatch(/^SUBJECT BINDING:/)
    expect(summary).toContain('person [1] = Elara Vance: face/identity from Ref [1], outfit from Ref [3]')
    expect(summary).toContain('person [2] = Marcus Thorne: face/identity from Ref [2], outfit from Ref [4]')
    expect(summary).toContain('Never swap identity or wardrobe between people')
  })

  it('DUAL_REFERENCE_GLOBAL_PRIORITY_BLOCK establishes identity PRIMARY and wardrobe SECONDARY', () => {
    expect(DUAL_REFERENCE_GLOBAL_PRIORITY_BLOCK).toContain('PRIMARY')
    expect(DUAL_REFERENCE_GLOBAL_PRIORITY_BLOCK).toContain('SECONDARY')
    expect(DUAL_REFERENCE_GLOBAL_PRIORITY_BLOCK).toContain('photorealistic')
  })

  it('buildFramingAwareIdentityBlock adds wide-shot and close-up reinforcement', () => {
    expect(buildFramingAwareIdentityBlock('wide shot')).toContain('WIDE/ESTABLISHING')
    expect(buildFramingAwareIdentityBlock('medium shot')).toBe('')
    expect(buildFramingAwareIdentityBlock('medium close-up')).toBe(CLOSE_UP_IDENTITY_FRAMING_BLOCK)
    expect(buildFramingAwareIdentityBlock('Close-Up')).toContain('CLOSE-UP:')
    expect(buildFramingAwareIdentityBlock('Close-Up')).toMatch(/face close-up/)
    expect(buildFramingAwareIdentityBlock('Close-Up')).not.toMatch(/head is bowed/)
    expect(buildFramingAwareIdentityBlock('Close-Up')).toMatch(/garments only/)
    expect(buildFramingAwareIdentityBlock('Close-Up')).toMatch(/do not invent a different face/i)
    expect(buildFramingAwareIdentityBlock('Extreme Close-Up')).toBe('')
  })

  it('omits the headshot ban on face close-ups and keeps it on two-shots', () => {
    expect(beatFrameCandidActionConstraint('Two-Shot')).toBe(BEAT_FRAME_CANDID_ACTION_CONSTRAINT)
    expect(beatFrameCandidActionConstraint('Two-Shot')).toMatch(/headshot/)
    expect(beatFrameCandidActionConstraint('Close-Up')).toBe(
      BEAT_FRAME_CANDID_ACTION_CONSTRAINT_FACE_CLOSE_UP
    )
    expect(beatFrameCandidActionConstraint('Close-Up')).not.toMatch(/headshot/)
    expect(beatFrameCandidActionConstraint('Close-Up')).toMatch(/no turnaround framing/)
    expect(beatFrameCandidActionConstraint('medium close-up')).not.toMatch(/headshot/)
  })

  it('buildDualReferenceNegativeTerms includes anti-mannequin and anti-cartoon terms', () => {
    const terms = buildDualReferenceNegativeTerms()
    expect(terms).toContain('mannequin')
    expect(terms).toContain('cartoon')
    expect(terms).not.toContain('turnaround sheet')
  })

  it('identity instruction marks PRIMARY and wardrobe instruction marks SECONDARY', () => {
    expect(CHARACTER_IDENTITY_REFERENCE_INSTRUCTION).toContain('PRIMARY')
    expect(WARDROBE_ONLY_REFERENCE_INSTRUCTION).toContain('SECONDARY')
    expect(WARDROBE_ONLY_REFERENCE_INSTRUCTION).toMatch(/scene-state marks/i)
    expect(WARDROBE_ONLY_REFERENCE_INSTRUCTION).toMatch(/bruises/i)
    expect(DUAL_REFERENCE_GLOBAL_PRIORITY_BLOCK).toMatch(/visible scene-state marks/i)
  })

  it('treats the identity photo as face and body of the same person without PiP leak words', () => {
    const identity = CHARACTER_IDENTITY_REFERENCE_INSTRUCTION.toLowerCase()
    const dual = DUAL_REFERENCE_GLOBAL_PRIORITY_BLOCK.toLowerCase()
    const wardrobe = WARDROBE_ONLY_REFERENCE_INSTRUCTION.toLowerCase()
    for (const text of [identity, dual]) {
      expect(text).toMatch(/face close-up/)
      expect(text).toMatch(/standing figure/)
      expect(text).not.toMatch(/picture-in-picture/)
      expect(text).not.toMatch(/\bpip\b/)
      expect(text).not.toMatch(/inset/)
      expect(text).not.toMatch(/circular/)
    }
    expect(identity).toMatch(/do not invent a different face/)
    expect(identity).toMatch(/character-card layout/)
    expect(wardrobe).toMatch(/garments only/)
    expect(wardrobe).toMatch(/never a different person/)
  })

  it('treats a face close-up identity plate as the face, not the standing figure', () => {
    expect(characterIdentityReferenceInstruction('Close-Up')).toBe(
      FACE_CLOSE_UP_IDENTITY_REFERENCE_INSTRUCTION
    )
    expect(characterIdentityReferenceInstruction('Close-Up')).toMatch(/face plate/)
    expect(characterIdentityReferenceInstruction('Close-Up')).toMatch(
      /do not copy a standing full-length figure/i
    )
    expect(characterIdentityReferenceInstruction('Close-Up')).not.toMatch(
      /copy the face from the close-up and body identity from the standing figure/i
    )
    expect(characterIdentityReferenceInstruction('Two-Shot')).toBe(
      CHARACTER_IDENTITY_REFERENCE_INSTRUCTION
    )
    expect(dualReferencePriorityBlock('Close-Up')).toBe(FACE_CLOSE_UP_DUAL_REFERENCE_PRIORITY_BLOCK)
    expect(dualReferencePriorityBlock('Wide Shot')).toBe(DUAL_REFERENCE_GLOBAL_PRIORITY_BLOCK)
    expect(buildIdentityReferencePromptLine('Gideon Croft', 1, 1, undefined, 'Close-Up')).toContain(
      FACE_CLOSE_UP_IDENTITY_REFERENCE_INSTRUCTION
    )
    expect(sceneIdentityBindPreamble({ hasDual: true, shotType: 'Close-Up' })).toMatch(
      /face plate/
    )
    expect(sceneIdentityBindPreamble({ hasDual: true, shotType: 'Close-Up' })).toMatch(
      /do not copy a standing figure/i
    )
    expect(sceneIdentityBindPreamble({ hasDual: true, shotType: 'Two-Shot' })).toMatch(
      /head-to-toe/
    )
  })

  it('falls back to likenessImageUrl when referenceImage is empty on split age-variant cast rows', () => {
    const pair = resolveCharacterReferencePair({
      character: {
        name: 'Brian Eric Anderson Sr. (Age 34)',
        referenceImage: '',
        likenessImageUrl: 'https://example.com/brian-base-selfie.jpg',
        wardrobes: [
          {
            id: 'w-suit',
            name: 'Charcoal Suit',
            description: 'Tailored charcoal suit',
            fullBodyUrl: 'https://example.com/brian34-suit.jpg',
            isDefault: true,
          },
        ],
      },
      includeWardrobeReferenceImages: true,
      includeWardrobeDiptych: false,
    })

    expect(pair.identityUrl).toBe('https://example.com/brian-base-selfie.jpg')
    expect(pair.wardrobeUrl).toBe('https://example.com/brian34-suit.jpg')
    expect(pair.hasDualReferences).toBe(true)
  })

  it('auto-upgrades legacy wardrobe-primary combined-<timestamp>.jpg URLs when discrete face + full-body exist, while reusing face-primary combined-fp-<timestamp>.jpg', () => {
    const legacyPair = resolveCharacterReferencePair({
      character: {
        name: 'Nadia Koury',
        referenceImage: 'https://blob.example/characters/p1/c1/face.jpg',
        wardrobes: [
          {
            id: 'w1',
            name: 'FR Utility',
            description: 'Navy FR utility jacket',
            fullBodyUrl: 'https://blob.example/characters/p1/c1/wardrobes/w1/body.jpg',
            combinedCharacterRefUrl:
              'https://blob.example/characters/p1/c1/wardrobes/w1/combined-1762812345678.jpg',
            isDefault: true,
          },
        ],
      },
      includeWardrobeReferenceImages: true,
      includeWardrobeDiptych: true,
    })

    // Legacy wardrobe-primary URL is bypassed so stills recompose + persist Face-Primary PiP
    expect(legacyPair.hasWardrobeDiptych).toBe(false)
    expect(legacyPair.hasDualReferences).toBe(true)
    expect(legacyPair.identityUrl).toBe('https://blob.example/characters/p1/c1/face.jpg')
    expect(legacyPair.wardrobeUrl).toBe('https://blob.example/characters/p1/c1/wardrobes/w1/body.jpg')

    const facePrimaryPair = resolveCharacterReferencePair({
      character: {
        name: 'Nadia Koury',
        referenceImage: 'https://blob.example/characters/p1/c1/face.jpg',
        wardrobes: [
          {
            id: 'w1',
            name: 'FR Utility',
            description: 'Navy FR utility jacket',
            fullBodyUrl: 'https://blob.example/characters/p1/c1/wardrobes/w1/body.jpg',
            combinedCharacterRefUrl:
              'https://blob.example/characters/p1/c1/wardrobes/w1/combined-fp-1762812345678.jpg',
            isDefault: true,
          },
        ],
      },
      includeWardrobeReferenceImages: true,
      includeWardrobeDiptych: true,
    })

    // Upgraded Face-Primary PiP URL is attached directly as a single combined slot
    expect(facePrimaryPair.hasWardrobeDiptych).toBe(true)
    expect(facePrimaryPair.hasStoredCombinedCharacterRef).toBe(true)
    expect(facePrimaryPair.wardrobeDiptychUrl).toBe(
      'https://blob.example/characters/p1/c1/wardrobes/w1/combined-fp-1762812345678.jpg'
    )
  })
})

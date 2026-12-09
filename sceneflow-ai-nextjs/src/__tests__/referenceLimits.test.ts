import { describe, expect, it } from 'vitest'
import {
  MAX_GEMINI_CHARACTER_PLATES,
  MAX_REFERENCE_IMAGES_ECO,
  MAX_REFERENCE_IMAGES_FLASH_ANIMATIC,
  MAX_REFERENCE_IMAGES_PRO,
  MAX_VERTEX_GEMINI_REFERENCE_IMAGES,
  buildLocationReferenceEntry,
  buildPropReferenceMappingLines,
  buildSubjectCountGuardrail,
  getMaxReferenceImagesForTier,
  prioritizeReferenceImages,
  remapReferenceNumbersInPrompt,
  remapLibraryPromptTokens,
  resolveEffectiveImageTier,
  selectReferenceImagesInOrder,
  shouldUseWardrobeDiptychForPro,
  omitWardrobePlatesForFaceCloseUp,
  type PrioritizedReferenceImage,
} from '@/lib/vision/referenceLimits'

function ref(
  role: PrioritizedReferenceImage['role'],
  name: string,
  importance?: string,
  extra?: Partial<PrioritizedReferenceImage>
): PrioritizedReferenceImage {
  return {
    role,
    name,
    imageUrl: `https://example.com/${name.replace(/\s+/g, '-').toLowerCase()}.jpg`,
    importance,
    ...extra,
  }
}

describe('referenceLimits', () => {
  it('exports cap of 8 reference images', () => {
    expect(MAX_VERTEX_GEMINI_REFERENCE_IMAGES).toBe(8)
  })

  it('getMaxReferenceImagesForTier returns eco=3 and pro=10', () => {
    expect(getMaxReferenceImagesForTier('eco')).toBe(3)
    expect(getMaxReferenceImagesForTier('designer')).toBe(10)
    expect(getMaxReferenceImagesForTier('director')).toBe(10)
  })

  it('getMaxReferenceImagesForTier gives the flash animatic tier its own cap', () => {
    // Eco's 3 is a Fal Kling element budget; flash animatic beats run on Vertex,
    // where three slots cannot hold two subjects' identity and wardrobe.
    expect(getMaxReferenceImagesForTier('eco', { flashAnimatic: true })).toBe(
      MAX_REFERENCE_IMAGES_FLASH_ANIMATIC
    )
    expect(MAX_REFERENCE_IMAGES_FLASH_ANIMATIC).toBeGreaterThan(MAX_REFERENCE_IMAGES_ECO)
    expect(MAX_REFERENCE_IMAGES_FLASH_ANIMATIC).toBeLessThanOrEqual(
      MAX_VERTEX_GEMINI_REFERENCE_IMAGES
    )

    // The flag is opt-in, and it never touches the pro caps.
    expect(getMaxReferenceImagesForTier('eco', { flashAnimatic: false })).toBe(
      MAX_REFERENCE_IMAGES_ECO
    )
    expect(getMaxReferenceImagesForTier('designer', { flashAnimatic: true })).toBe(10)
    expect(getMaxReferenceImagesForTier('director', { flashAnimatic: true })).toBe(10)
  })

  it('the flash animatic cap keeps wardrobe and location that the eco cap dropped', () => {
    const refs = [
      ref('identity', 'Identity 1: Elara', undefined, {
        provisionalIndex: 1,
        characterName: 'Elara Vance',
        refRole: 'identity',
        imageUrl: 'https://example.com/elara-identity.jpg',
      }),
      ref('wardrobe', 'Wardrobe 2: Elara', undefined, {
        provisionalIndex: 2,
        characterName: 'Elara Vance',
        refRole: 'wardrobe',
        imageUrl: 'https://example.com/elara-wardrobe.jpg',
      }),
      ref('identity', 'Identity 3: Marcus', undefined, {
        provisionalIndex: 3,
        characterName: 'Marcus Thorne',
        refRole: 'identity',
        imageUrl: 'https://example.com/marcus-identity.jpg',
      }),
      ref('wardrobe', 'Wardrobe 4: Marcus', undefined, {
        provisionalIndex: 4,
        characterName: 'Marcus Thorne',
        refRole: 'wardrobe',
        imageUrl: 'https://example.com/marcus-wardrobe.jpg',
      }),
      ref('location', 'Location 5: Office', undefined, {
        provisionalIndex: 5,
        locationName: 'Office',
        imageUrl: 'https://example.com/office.jpg',
      }),
    ]

    // Identity outranks everything, so at 3 slots the survivors are two faces
    // and one outfit: Marcus renders in invented clothes, in an invented room.
    const eco = selectReferenceImagesInOrder(refs, MAX_REFERENCE_IMAGES_ECO)
    expect(eco.dropped.map((r) => r.provisionalIndex)).toEqual([4, 5])
    expect(eco.indexMap.get(4)).toBeNull()
    expect(eco.indexMap.get(5)).toBeNull()

    const flash = selectReferenceImagesInOrder(refs, MAX_REFERENCE_IMAGES_FLASH_ANIMATIC)
    expect(flash.dropped).toHaveLength(0)
    expect(flash.selected.map((r) => r.sendIndex)).toEqual([1, 2, 3, 4, 5])
  })

  it('a dropped wardrobe reference nulls its prompt mention, so the cap is not cosmetic', () => {
    const indexMap = new Map<number, number | null>([
      [1, 1],
      [2, 2],
      [3, 3],
      [4, null],
    ])

    const input = [
      '- SUBJECT REFERENCE (Ref Image [1]): Elara identity',
      '- WARDROBE REFERENCE (Ref Image [4]): Marcus charcoal suit',
      'Two-shot of person [1] and person [2].',
    ].join('\n')

    const output = remapReferenceNumbersInPrompt(input, indexMap)

    expect(output).not.toContain('WARDROBE REFERENCE')
    expect(output).not.toContain('charcoal suit')
  })

  it('resolveEffectiveImageTier upgrades eco whenever any reference is wanted', () => {
    expect(
      resolveEffectiveImageTier({
        modelTier: 'eco',
        distinctCharacterCount: 2,
        totalWantedRefs: 4,
      })
    ).toBe('designer')
    expect(
      resolveEffectiveImageTier({
        modelTier: 'eco',
        distinctCharacterCount: 1,
        totalWantedRefs: 4,
      })
    ).toBe('designer')
    expect(
      resolveEffectiveImageTier({
        modelTier: 'eco',
        distinctCharacterCount: 1,
        totalWantedRefs: 3,
      })
    ).toBe('designer')
    expect(
      resolveEffectiveImageTier({
        modelTier: 'eco',
        distinctCharacterCount: 1,
        totalWantedRefs: 1,
      })
    ).toBe('designer')
    expect(
      resolveEffectiveImageTier({
        modelTier: 'eco',
        distinctCharacterCount: 0,
        totalWantedRefs: 0,
      })
    ).toBe('eco')
    expect(
      resolveEffectiveImageTier({
        modelTier: 'designer',
        distinctCharacterCount: 2,
        totalWantedRefs: 10,
      })
    ).toBe('designer')
  })

  it('resolveEffectiveImageTier keeps eco for animatic beats that opt out', () => {
    expect(
      resolveEffectiveImageTier({
        modelTier: 'eco',
        distinctCharacterCount: 2,
        totalWantedRefs: 4,
        allowEcoWithReferences: true,
      })
    ).toBe('eco')
    // The opt-out never downgrades a tier the caller actually asked for.
    expect(
      resolveEffectiveImageTier({
        modelTier: 'designer',
        distinctCharacterCount: 2,
        totalWantedRefs: 4,
        allowEcoWithReferences: true,
      })
    ).toBe('designer')
  })

  it('buildSubjectCountGuardrail lists contiguous person tokens', () => {
    const guardrail = buildSubjectCountGuardrail([
      { characterName: 'Elara Vance', subjectOrdinal: 1 },
      { characterName: 'Marcus Thorne', subjectOrdinal: 2 },
    ])
    expect(guardrail).toMatch(/^SUBJECT COUNT: EXACTLY 2 people/)
    expect(guardrail).toContain('person [1] (Elara Vance)')
    expect(guardrail).toContain('person [2] (Marcus Thorne)')
    expect(guardrail).toContain('NOT additional people')
  })

  it('buildPropReferenceMappingLines emits one Ref Image line per prop with indices', () => {
    const mapping = buildPropReferenceMappingLines([
      { propName: 'Tiny lapel camera', sendIndex: 4 },
      { propName: 'Coffee mug', sendIndex: 5 },
    ])
    expect(mapping).toContain('PROP REFERENCES (2):')
    expect(mapping).toContain('Ref Image [4] = prop [4]')
    expect(mapping).toContain('Tiny lapel camera')
    expect(mapping).toContain('match shape, material, color, and design of prop [4]')
    expect(mapping).toContain('Ref Image [5] = prop [5]')
    expect(mapping).toContain('Coffee mug')
  })

  it('buildPropReferenceMappingLines describes appearance without a conditional insertion', () => {
    const mapping = buildPropReferenceMappingLines([
      { propName: 'Thirty-Inch Iron Rail Spanner', sendIndex: 7 },
    ])
    expect(mapping).toMatch(/match shape, material, color, and design of prop \[7\]/i)
    expect(mapping).not.toMatch(/if the scene prompt does not use/i)
    expect(mapping).not.toMatch(/This is not an instruction/i)
    expect(mapping).not.toMatch(/extract this prop/i)
  })

  it('buildPropReferenceMappingLines returns empty string when no valid props', () => {
    expect(buildPropReferenceMappingLines([])).toBe('')
    expect(buildPropReferenceMappingLines([{ propName: 'Mug' }])).toBe('')
    expect(buildPropReferenceMappingLines([{ sendIndex: 3 }])).toBe('')
  })

  it('prioritizes identity, wardrobe, location, then props by importance', () => {
    const refs = [
      ref('prop-other', 'Prop D'),
      ref('prop-important', 'Prop B', 'important'),
      ref('location', 'Location A'),
      ref('wardrobe', 'Wardrobe Elara'),
      ref('prop-critical', 'Prop C', 'critical'),
      ref('identity', 'Identity Elara'),
      ref('prop-other', 'Prop E'),
      ref('prop-important', 'Prop F', 'important'),
      ref('prop-other', 'Prop G'),
    ]

    const { selected, dropped } = prioritizeReferenceImages(refs)

    expect(selected.map((r) => r.name)).toEqual([
      'Identity Elara',
      'Wardrobe Elara',
      'Location A',
      'Prop C',
      'Prop B',
      'Prop F',
      'Prop D',
      'Prop E',
    ])
    expect(dropped.map((r) => r.name)).toEqual(['Prop G'])
  })

  it('keeps all refs when under the cap', () => {
    const refs = [ref('identity', 'Identity A'), ref('location', 'Location B')]
    const { selected, dropped } = prioritizeReferenceImages(refs)
    expect(selected).toHaveLength(2)
    expect(dropped).toHaveLength(0)
  })

  it('respects custom max count', () => {
    const refs = [
      ref('identity', 'Identity A'),
      ref('wardrobe', 'Wardrobe A'),
      ref('location', 'Location A'),
      ref('prop-critical', 'Prop A', 'critical'),
    ]
    const { selected, dropped } = prioritizeReferenceImages(refs, 2)
    expect(selected.map((r) => r.role)).toEqual(['identity', 'wardrobe'])
    expect(dropped).toHaveLength(2)
  })

  it('selectReferenceImagesInOrder preserves assembly order for dual-character scene', () => {
    const refs = [
      ref('identity', 'Identity reference 1: Elara Vance', undefined, {
        provisionalIndex: 1,
        characterName: 'Elara Vance',
        refRole: 'identity',
        imageUrl: 'https://example.com/elara-identity.jpg',
      }),
      ref('wardrobe', 'Wardrobe reference 2: Elara Vance (full-body outfit)', undefined, {
        provisionalIndex: 2,
        characterName: 'Elara Vance',
        refRole: 'wardrobe',
        imageUrl: 'https://example.com/elara-wardrobe.jpg',
      }),
      ref('identity', 'Identity reference 3: Marcus Thorne', undefined, {
        provisionalIndex: 3,
        characterName: 'Marcus Thorne',
        refRole: 'identity',
        imageUrl: 'https://example.com/marcus-identity.jpg',
      }),
      ref('wardrobe', 'Wardrobe reference 4: Marcus Thorne (full-body outfit)', undefined, {
        provisionalIndex: 4,
        characterName: 'Marcus Thorne',
        refRole: 'wardrobe',
        imageUrl: 'https://example.com/marcus-wardrobe.jpg',
      }),
      ref('location', 'Location reference 10: Office', undefined, {
        provisionalIndex: 10,
        locationName: "MARCUS THORNE'S OFFICE",
        imageUrl: 'https://example.com/office.jpg',
      }),
      ref('prop-critical', 'Prop reference 5: EMP', 'critical', {
        provisionalIndex: 5,
        propName: "Elara's EMP / Hacking Device",
        imageUrl: 'https://example.com/emp.jpg',
      }),
      ref('prop-important', 'Prop reference 6: Chip', 'important', {
        provisionalIndex: 6,
        propName: 'OmniCorp Encrypted Data Chip',
        imageUrl: 'https://example.com/chip.jpg',
      }),
      ref('prop-important', 'Prop reference 7: Tablet', 'important', {
        provisionalIndex: 7,
        propName: 'Transparent Tablet',
        imageUrl: 'https://example.com/tablet.jpg',
      }),
      ref('prop-other', 'Prop reference 8: Scanner', undefined, {
        provisionalIndex: 8,
        propName: "Elara's Biometric Scanner",
        imageUrl: 'https://example.com/scanner.jpg',
      }),
      ref('prop-other', 'Prop reference 9: Folder', undefined, {
        provisionalIndex: 9,
        propName: 'False Evidence Folder',
        imageUrl: 'https://example.com/folder.jpg',
      }),
    ]

    const { selected, dropped, indexMap } = selectReferenceImagesInOrder(refs)

    expect(selected).toHaveLength(8)
    expect(dropped).toHaveLength(2)
    expect(dropped.map((r) => r.provisionalIndex)).toEqual([8, 9])

    expect(selected.map((r) => r.sendIndex)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(selected.map((r) => r.characterName ?? r.propName ?? r.locationName)).toEqual([
      'Elara Vance',
      'Elara Vance',
      'Marcus Thorne',
      'Marcus Thorne',
      "MARCUS THORNE'S OFFICE",
      "Elara's EMP / Hacking Device",
      'OmniCorp Encrypted Data Chip',
      'Transparent Tablet',
    ])

    expect(indexMap.get(1)).toBe(1)
    expect(indexMap.get(2)).toBe(2)
    expect(indexMap.get(3)).toBe(3)
    expect(indexMap.get(4)).toBe(4)
    expect(indexMap.get(10)).toBe(5)
    expect(indexMap.get(5)).toBe(6)
    expect(indexMap.get(8)).toBeNull()
    expect(indexMap.get(9)).toBeNull()
  })

  it('selectReferenceImagesInOrder with groupByRole groups identities before wardrobes', () => {
    const refs = [
      ref('identity', 'Identity reference 1: Elara Vance', undefined, {
        provisionalIndex: 1,
        characterName: 'Elara Vance',
        refRole: 'identity',
        imageUrl: 'https://example.com/elara-identity.jpg',
      }),
      ref('wardrobe', 'Wardrobe reference 2: Elara Vance (full-body outfit)', undefined, {
        provisionalIndex: 2,
        characterName: 'Elara Vance',
        refRole: 'wardrobe',
        imageUrl: 'https://example.com/elara-wardrobe.jpg',
      }),
      ref('identity', 'Identity reference 3: Marcus Thorne', undefined, {
        provisionalIndex: 3,
        characterName: 'Marcus Thorne',
        refRole: 'identity',
        imageUrl: 'https://example.com/marcus-identity.jpg',
      }),
      ref('wardrobe', 'Wardrobe reference 4: Marcus Thorne (full-body outfit)', undefined, {
        provisionalIndex: 4,
        characterName: 'Marcus Thorne',
        refRole: 'wardrobe',
        imageUrl: 'https://example.com/marcus-wardrobe.jpg',
      }),
      ref('location', 'Location reference 10: Office', undefined, {
        provisionalIndex: 10,
        locationName: "MARCUS THORNE'S OFFICE",
        imageUrl: 'https://example.com/office.jpg',
      }),
      ref('prop-critical', 'Prop reference 5: EMP', 'critical', {
        provisionalIndex: 5,
        propName: "Elara's EMP / Hacking Device",
        imageUrl: 'https://example.com/emp.jpg',
      }),
      ref('prop-important', 'Prop reference 6: Chip', 'important', {
        provisionalIndex: 6,
        propName: 'OmniCorp Encrypted Data Chip',
        imageUrl: 'https://example.com/chip.jpg',
      }),
      ref('prop-important', 'Prop reference 7: Tablet', 'important', {
        provisionalIndex: 7,
        propName: 'Transparent Tablet',
        imageUrl: 'https://example.com/tablet.jpg',
      }),
      ref('prop-other', 'Prop reference 8: Scanner', undefined, {
        provisionalIndex: 8,
        propName: "Elara's Biometric Scanner",
        imageUrl: 'https://example.com/scanner.jpg',
      }),
      ref('prop-other', 'Prop reference 9: Folder', undefined, {
        provisionalIndex: 9,
        propName: 'False Evidence Folder',
        imageUrl: 'https://example.com/folder.jpg',
      }),
    ]

    const { selected, indexMap } = selectReferenceImagesInOrder(refs, 8, { groupByRole: true })

    expect(selected.map((r) => r.refRole)).toEqual([
      'identity',
      'identity',
      'wardrobe',
      'wardrobe',
      undefined,
      undefined,
      undefined,
      undefined,
    ])
    expect(selected[0].characterName).toBe('Elara Vance')
    expect(selected[1].characterName).toBe('Marcus Thorne')
    expect(selected[0].sendIndex).toBe(1)
    expect(selected[1].sendIndex).toBe(2)
    expect(selected[2].sendIndex).toBe(3)
    expect(selected[3].sendIndex).toBe(4)

    expect(indexMap.get(1)).toBe(1)
    expect(indexMap.get(3)).toBe(2)
    expect(indexMap.get(2)).toBe(3)
    expect(indexMap.get(4)).toBe(4)
  })

  it('sends location last on beat frames so in-action props sit before the plate', () => {
    const refs = [
      ref('identity', 'Piper PiP', undefined, {
        characterName: 'Piper Hayes',
        refRole: 'wardrobe-diptych',
        imageUrl: 'https://example.com/piper-pip.jpg',
      }),
      ref('identity', 'Gideon PiP', undefined, {
        characterName: 'Gideon Croft',
        refRole: 'wardrobe-diptych',
        imageUrl: 'https://example.com/gideon-pip.jpg',
      }),
      ref('location', 'Vault plate', undefined, {
        locationName: 'FREIGHT TUNNEL VAULT',
        promptToken: 'location [1]',
        imageUrl: 'https://example.com/vault.jpg',
      }),
      ref('prop-critical', 'Spanner', 'critical', {
        propName: 'Thirty-Inch Iron Rail Spanner',
        promptToken: 'prop [1]',
        imageUrl: 'https://example.com/spanner.jpg',
      }),
      ref('prop-important', 'Journal', 'important', {
        propName: "Arthur Pendelton's 1893 Journal",
        promptToken: 'prop [2]',
        imageUrl: 'https://example.com/journal.jpg',
      }),
    ]

    const { selected } = selectReferenceImagesInOrder(refs, 6, {
      groupByRole: true,
      locationLast: true,
    })

    expect(selected.map((r) => r.role)).toEqual([
      'identity',
      'identity',
      'prop-critical',
      'prop-important',
      'location',
    ])
    expect(selected[4].promptToken).toBe('location [5]')
    expect(selected[4].sendIndex).toBe(5)
    expect(selected[2].promptToken).toBe('prop [3]')
    expect(selected[3].promptToken).toBe('prop [4]')
  })

  it('remapLibraryPromptTokens rewrites composed prop and location tokens to send index', () => {
    const { selected, libraryTokenRewrites } = selectReferenceImagesInOrder(
      [
        ref('identity', 'Gideon identity', undefined, {
          characterName: 'Gideon Croft',
          refRole: 'identity',
          promptToken: 'person [1]',
        }),
        ref('wardrobe', 'Gideon wardrobe', undefined, {
          characterName: 'Gideon Croft',
          refRole: 'wardrobe',
        }),
        ref('prop-critical', 'Workbench', 'critical', {
          propName: 'Zinc workbench',
          promptToken: 'prop [1]',
        }),
        ref('location', 'Vault plate', undefined, {
          locationName: 'FREIGHT TUNNEL VAULT',
          promptToken: 'location [1]',
        }),
      ],
      8,
      { groupByRole: true, locationLast: true }
    )

    expect(selected.map((r) => r.promptToken)).toEqual([
      'person [1]',
      undefined,
      'prop [3]',
      'location [4]',
    ])
    expect(libraryTokenRewrites).toEqual([
      { from: 'prop [1]', to: 'prop [3]' },
      { from: 'location [1]', to: 'location [4]' },
    ])

    const rewritten = remapLibraryPromptTokens(
      'person [1] at location [1] rests a hand on prop [1].',
      libraryTokenRewrites
    )
    expect(rewritten).toBe('person [1] at location [4] rests a hand on prop [3].')
  })

  it('remapLibraryPromptTokens does not rewrite location [10] when mapping location [1]', () => {
    expect(
      remapLibraryPromptTokens('location [1] beside location [10]', [
        { from: 'location [1]', to: 'location [4]' },
      ])
    ).toBe('location [4] beside location [10]')
  })

  it('preserveLibraryPromptTokens keeps composed prop/location tokens and skips rewrites', () => {
    const { selected, libraryTokenRewrites } = selectReferenceImagesInOrder(
      [
        ref('identity', 'Piper identity', undefined, {
          characterName: 'Piper Hayes',
          refRole: 'identity',
          promptToken: 'person [1]',
        }),
        ref('wardrobe', 'Piper wardrobe', undefined, {
          characterName: 'Piper Hayes',
          refRole: 'wardrobe',
        }),
        ref('prop-critical', 'Workbench', 'critical', {
          propName: 'Zinc workbench',
          promptToken: 'prop [1]',
        }),
        ref('location', 'Vault plate', undefined, {
          locationName: 'FREIGHT TUNNEL VAULT',
          promptToken: 'location [1]',
        }),
      ],
      8,
      { groupByRole: true, locationLast: true, preserveLibraryPromptTokens: true }
    )

    expect(selected.map((r) => r.promptToken)).toEqual([
      'person [1]',
      undefined,
      'prop [1]',
      'location [1]',
    ])
    expect(selected.map((r) => r.sendIndex)).toEqual([1, 2, 3, 4])
    expect(libraryTokenRewrites).toEqual([])
  })

  it('sends a handheld prop after identity and before wardrobe on a beat frame', () => {
    const { selected } = selectReferenceImagesInOrder(
      [
        ref('identity', 'Gideon identity', undefined, {
          characterName: 'Gideon Croft',
          refRole: 'identity',
          promptToken: 'person [1]',
        }),
        ref('wardrobe', 'Gideon wardrobe', undefined, {
          characterName: 'Gideon Croft',
          refRole: 'wardrobe',
        }),
        ref('prop-critical', 'Spanner', 'critical', {
          propName: 'Thirty-Inch Iron Rail Spanner',
          promptToken: 'prop [1]',
          propDescription: 'Thirty-Inch Iron Rail Spanner as handled in the script',
        }),
        ref('location', 'Vault plate', undefined, {
          locationName: 'FREIGHT TUNNEL VAULT',
          promptToken: 'location [1]',
        }),
      ],
      8,
      { groupByRole: true, locationLast: true, preserveLibraryPromptTokens: true }
    )

    expect(selected.map((item) => item.propName || item.refRole || item.locationName)).toEqual([
      'identity',
      'Thirty-Inch Iron Rail Spanner',
      'wardrobe',
      'FREIGHT TUNNEL VAULT',
    ])
    expect(selected.map((item) => item.promptToken)).toEqual([
      'person [1]',
      'prop [1]',
      undefined,
      'location [1]',
    ])
    expect(selected.map((item) => item.sendIndex)).toEqual([1, 2, 3, 4])
  })

  it('remapReferenceNumbersInPrompt preserves stable subject ordinals in person tokens', () => {
    const indexMap = new Map<number, number | null>([
      [1, 1],
      [2, 3],
      [3, 2],
      [4, 4],
    ])

    const output = remapReferenceNumbersInPrompt(
      'Wide shot with person [1] and person [2] in frame.',
      indexMap
    )

    expect(output).toContain('person [1]')
    expect(output).toContain('person [2]')
    expect(output).not.toContain('person [3]')
  })

  it('remapReferenceNumbersInPrompt removes lines for dropped reference indices', () => {
    const indexMap = new Map<number, number | null>([
      [1, 1],
      [2, 2],
      [16, null],
    ])

    const input = [
      '- SUBJECT REFERENCE (Ref Image [1]): Identity',
      '- WARDROBE REFERENCE (Ref Image [2]): Outfit',
      '- LOCATION REFERENCE (Ref Image [16]): Apartment establishing shot',
      'Medium shot with person [1] in the apartment.',
    ].join('\n')

    const output = remapReferenceNumbersInPrompt(input, indexMap)

    expect(output).toContain('Ref Image [1]')
    expect(output).toContain('Ref Image [2]')
    expect(output).not.toContain('Ref Image [16]')
    expect(output).not.toContain('LOCATION REFERENCE')
  })

  it('remapReferenceNumbersInPrompt preserves section headers and newlines', () => {
    const indexMap = new Map<number, number | null>([
      [1, 1],
      [2, 2],
    ])
    const input = `[GLOBAL STYLE ANCHOR]
Master Style: photorealistic

[SCENE COMPOSITION & BEAT]
Action/Framing: person [1] holds the file.`
    const output = remapReferenceNumbersInPrompt(input, indexMap)
    expect(output).toContain('[GLOBAL STYLE ANCHOR]')
    expect(output).toContain('\n[SCENE COMPOSITION & BEAT]')
    expect(output).not.toMatch(/\[GLOBAL STYLE ANCHOR\]Master Style/)
  })

  it('remapReferenceNumbersInPrompt updates person and Refs tokens', () => {
    const indexMap = new Map<number, number | null>([
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [10, 5],
      [8, null],
      [9, null],
    ])

    const input =
      'Wide shot with person [1] and person [3], using Refs 1-4, 10. Prop ref 8 omitted.'
    const output = remapReferenceNumbersInPrompt(input, indexMap)

    expect(output).toContain('person [1]')
    expect(output).toContain('person [3]')
    expect(output).toContain('Refs 1, 2, 3, 4, 5')
    expect(output).not.toContain('ref 8')
  })
})

describe('omitWardrobePlatesForFaceCloseUp', () => {
  it('drops the wardrobe plate on a face CU when identity is attached', () => {
    const refs = [
      ref('identity', 'Gideon identity', undefined, {
        characterName: 'Gideon Croft',
        refRole: 'identity',
      }),
      ref('wardrobe', 'Gideon wardrobe', undefined, {
        characterName: 'Gideon Croft',
        refRole: 'wardrobe',
      }),
      ref('location', 'Vault', undefined, { locationName: 'Vault' }),
    ]
    const { kept, dropped } = omitWardrobePlatesForFaceCloseUp(refs, 'Close-Up')
    expect(dropped.map((item) => item.refRole)).toEqual(['wardrobe'])
    expect(kept.map((item) => item.role)).toEqual(['identity', 'location'])
  })

  it('keeps wardrobe on a two-shot and when identity is missing', () => {
    const dual = [
      ref('identity', 'Gideon identity', undefined, {
        characterName: 'Gideon Croft',
        refRole: 'identity',
      }),
      ref('wardrobe', 'Gideon wardrobe', undefined, {
        characterName: 'Gideon Croft',
        refRole: 'wardrobe',
      }),
    ]
    expect(omitWardrobePlatesForFaceCloseUp(dual, 'Two-Shot').dropped).toEqual([])

    const wardrobeOnly = [
      ref('wardrobe', 'Gideon wardrobe', undefined, {
        characterName: 'Gideon Croft',
        refRole: 'wardrobe',
      }),
    ]
    expect(omitWardrobePlatesForFaceCloseUp(wardrobeOnly, 'Close-Up').dropped).toEqual([])
  })

  it('does not drop a combined diptych plate', () => {
    const refs = [
      ref('identity', 'Gideon diptych', undefined, {
        characterName: 'Gideon Croft',
        refRole: 'wardrobe-diptych',
      }),
    ]
    expect(omitWardrobePlatesForFaceCloseUp(refs, 'MCU').dropped).toEqual([])
    expect(omitWardrobePlatesForFaceCloseUp(refs, 'MCU').kept).toEqual(refs)
  })

  it('drops wardrobe when Action/Framing is a close-up and shot type is only an angle', () => {
    const refs = [
      ref('identity', 'Gideon identity', undefined, {
        characterName: 'Gideon Croft',
        refRole: 'identity',
      }),
      ref('wardrobe', 'Gideon wardrobe', undefined, {
        characterName: 'Gideon Croft',
        refRole: 'wardrobe',
      }),
      ref('location', 'Vault', undefined, { locationName: 'Vault' }),
      ref('prop-critical', 'Photo', undefined, { propName: 'Framed Photo of Sarah' }),
    ]
    const { kept, dropped } = omitWardrobePlatesForFaceCloseUp(
      refs,
      'high angle',
      'Close-Up, high angle. Gideon leans over the bench.'
    )
    expect(dropped.map((item) => item.refRole)).toEqual(['wardrobe'])
    expect(kept.map((item) => item.role)).toEqual(['identity', 'location', 'prop-critical'])
  })
})

describe('shouldUseWardrobeDiptychForPro', () => {
  it('sends discrete plates on Final/Pro when total plate count fits under MAX_REFERENCE_IMAGES_PRO (10)', () => {
    expect(
      shouldUseWardrobeDiptychForPro({
        includeWardrobeDiptych: true,
        isBeatCloseUpFraming: false,
        useFlashDraftTier: false,
        discretePlateCount: 8,
      })
    ).toBe(false)
    expect(
      shouldUseWardrobeDiptychForPro({
        includeWardrobeDiptych: true,
        isBeatCloseUpFraming: false,
        useFlashDraftTier: false,
        discretePlateCount: MAX_REFERENCE_IMAGES_PRO,
      })
    ).toBe(false)
  })

  it('falls back to PiP when discrete plates exceed MAX_REFERENCE_IMAGES_PRO or on Flash draft', () => {
    expect(
      shouldUseWardrobeDiptychForPro({
        includeWardrobeDiptych: true,
        isBeatCloseUpFraming: false,
        useFlashDraftTier: false,
        discretePlateCount: MAX_REFERENCE_IMAGES_PRO + 1,
      })
    ).toBe(true)
    expect(
      shouldUseWardrobeDiptychForPro({
        includeWardrobeDiptych: true,
        isBeatCloseUpFraming: false,
        useFlashDraftTier: true,
        discretePlateCount: 4,
      })
    ).toBe(true)
  })

  it('consolidates 3+ character casts (>4 human plates) into PiP cards even when total plates <= 10 while keeping 1-2 character casts discrete', () => {
    // 2 characters (4 human plates) + 1 prop + 1 location = 6 total -> stays discrete
    expect(
      shouldUseWardrobeDiptychForPro({
        includeWardrobeDiptych: true,
        isBeatCloseUpFraming: false,
        useFlashDraftTier: false,
        discretePlateCount: 6,
        discreteCharacterPlateCount: MAX_GEMINI_CHARACTER_PLATES,
      })
    ).toBe(false)

    // 3 characters (6 human plates) + 1 prop + 1 location = 8 total (<=10) -> consolidates to 3 PiP cards
    expect(
      shouldUseWardrobeDiptychForPro({
        includeWardrobeDiptych: true,
        isBeatCloseUpFraming: false,
        useFlashDraftTier: false,
        discretePlateCount: 8,
        discreteCharacterPlateCount: 6,
      })
    ).toBe(true)
  })

  it('always disables PiP on face close-ups or explicit opt-out', () => {
    expect(
      shouldUseWardrobeDiptychForPro({
        includeWardrobeDiptych: true,
        isBeatCloseUpFraming: true,
        useFlashDraftTier: true,
        discretePlateCount: 12,
      })
    ).toBe(false)
    expect(
      shouldUseWardrobeDiptychForPro({
        includeWardrobeDiptych: false,
        isBeatCloseUpFraming: false,
        useFlashDraftTier: true,
        discretePlateCount: 12,
      })
    ).toBe(false)
  })

  it('buildLocationReferenceEntry preserves location metadata and intExt for scale overlay', () => {
    const entry = buildLocationReferenceEntry(
      {
        imageUrl: 'https://example.com/gantry.jpg',
        location: 'WHITE CITY SUBSTATION - 345KV STEP-DOWN GANTRY',
        description: 'Steel lattice gantry in freezing yard',
        intExt: 'EXT',
        canonicalScale: { ceilingHeightFt: 24 },
      },
      2
    )
    expect(entry?.locationName).toBe('WHITE CITY SUBSTATION - 345KV STEP-DOWN GANTRY')
    expect(entry?.locationDescription).toBe('Steel lattice gantry in freezing yard')
    expect(entry?.locationIntExt).toBe('EXT')
    expect(entry?.canonicalScale).toEqual({ ceilingHeightFt: 24 })
  })
})

import { describe, expect, it } from 'vitest'
import {
  applyInterleavedPairCaptionsToNamedImages,
  buildInterleavedReferencePairCaptions,
  formatInterleavedReferencePair,
} from '@/lib/imagen/interleavedReferencePair'
import { isIdentityReferencePartName } from '@/lib/vertexai/identityReferencePartName'
import { PROP_SCALE_FURNITURE } from '@/lib/imagen/propScaleClause'

const PIPER_VISION =
  'An East Asian woman in her mid-to-late 40s with a lean build and a warm ' +
  'light-tan complexion. She has straight, shoulder-length black hair with a center part.'

describe('formatInterleavedReferencePair', () => {
  it('emits the next-image caption then the descriptor', () => {
    expect(
      formatInterleavedReferencePair({
        role: 'IDENTITY',
        token: 'person [1]',
        descriptor: 'Facial reference for Piper Hayes: East Asian, warm light-tan complexion',
      })
    ).toBe(
      'The next image is the identity of person [1]. Facial reference for Piper Hayes: East Asian, warm light-tan complexion'
    )
  })
})

describe('buildInterleavedReferencePairCaptions', () => {
  it('shares person [1] across identity and wardrobe; prop/location stay [1] not send-index', () => {
    const captions = buildInterleavedReferencePairCaptions(
      [
        {
          imageUrl: 'https://example.com/piper-id.jpg',
          name: 'Reference image 1 — IDENTITY of person [1] (Piper Hayes)',
          role: 'identity',
          refRole: 'identity',
          characterName: 'Piper Hayes',
          subjectOrdinal: 1,
        },
        {
          imageUrl: 'https://example.com/piper-wardrobe.jpg',
          name: 'Reference image 2 — WARDROBE of person [1] (Piper Hayes) — full-body outfit',
          role: 'wardrobe',
          refRole: 'wardrobe',
          characterName: 'Piper Hayes',
          subjectOrdinal: 1,
        },
        {
          imageUrl: 'https://example.com/workbench.jpg',
          name: `Reference image 3 — PROP prop [3] (Zinc workbench): ${PROP_SCALE_FURNITURE}`,
          role: 'prop-critical',
          propName: 'Zinc workbench',
          promptToken: 'prop [1]',
          propDescription: PROP_SCALE_FURNITURE,
        },
        {
          imageUrl: 'https://example.com/vault.jpg',
          name: 'Reference image 4 — LOCATION location [4] (FREIGHT TUNNEL VAULT) — environment plate — match architecture, palette, and lighting; not a second wide subject',
          role: 'location',
          locationName: 'FREIGHT TUNNEL VAULT',
          promptToken: 'location [1]',
        },
      ],
      [
        {
          name: 'Piper Hayes',
          promptToken: 'person [1]',
          subjectOrdinal: 1,
          visionDescription: PIPER_VISION,
          wardrobeDescription: 'Subterranean Arrival charcoal wool overcoat over a dark knit, leather boots',
        },
      ]
    )

    expect(captions[0].name).toMatch(
      /^The next image is the identity of person \[1\]\. Facial reference for Piper Hayes:/
    )
    expect(captions[0].name).toMatch(/East Asian/)
    expect(captions[0].name).toContain(
      'clone exact 1:1 craniofacial bone structure and likeness from this photo'
    )
    expect(captions[0].name).not.toMatch(/celebrity/i)
    expect(captions[1].name).toMatch(
      /^The next image is the wardrobe of person \[1\]\. Outfit reference:/
    )
    expect(captions[1].name).toMatch(/Subterranean Arrival/)
    expect(captions[2].name).toMatch(/^The next image is prop \[1\]\. Object reference:/)
    expect(captions[3].name).toMatch(
      /^The next image is location \[1\]\. Environment reference:/
    )

    const joined = captions.map((caption) => caption.name).join('\n')
    expect(joined).not.toMatch(/prop \[3\]/)
    expect(joined).not.toMatch(/location \[4\]/)
    expect(joined).not.toMatch(/furniture \/ set-piece/)
    expect(joined).not.toMatch(/not a second wide subject/)
    expect(joined).not.toMatch(/do not enlarge/)

    expect(isIdentityReferencePartName(captions[0].name)).toBe(true)
    expect(isIdentityReferencePartName(captions[1].name)).toBe(false)
    expect(isIdentityReferencePartName(captions[2].name)).toBe(false)
    expect(isIdentityReferencePartName(captions[3].name)).toBe(false)
  })

  it('captions a framed photograph as a plate to copy, not the person it shows', () => {
    const [caption] = buildInterleavedReferencePairCaptions([
      {
        imageUrl: 'https://example.com/sarah.jpg',
        propName: 'Framed Photo of Sarah',
        promptToken: 'prop [2]',
        propDescription: "Sarah is a beautiful white woman in her 50's",
      },
    ])

    expect(caption.name).toContain('The next image is prop [2].')
    expect(caption.name).toContain('copy this framed photograph exactly')
    expect(caption.name).toContain('not in the room')
    expect(caption.name).not.toMatch(/beautiful white woman/i)
    expect(caption.name).not.toMatch(/Sarah is/i)
  })

  it('keeps a non-picture prop description', () => {
    const [caption] = buildInterleavedReferencePairCaptions([
      {
        imageUrl: 'https://example.com/lantern.jpg',
        propName: 'Brass lantern',
        promptToken: 'prop [1]',
        propDescription: 'Aged brass lantern with a glass chimney',
      },
    ])

    expect(caption.name).toContain('Aged brass lantern with a glass chimney')
    expect(caption.name).not.toContain('framed photograph')
  })

  it('does not face-crop a combined character plate and includes composite face close-up instructions', () => {
    const [caption] = buildInterleavedReferencePairCaptions(
      [
        {
          imageUrl: 'https://example.com/piper-diptych.jpg',
          name: 'Character reference: Char_Piper_Hayes — face and full-body wardrobe',
          role: 'identity',
          refRole: 'wardrobe-diptych',
          characterName: 'Piper Hayes',
          characterHeight: '5-foot-7 tall',
          subjectOrdinal: 1,
        },
      ],
      [
        {
          name: 'Piper Hayes',
          promptToken: 'person [1]',
          subjectOrdinal: 1,
          height: '5-foot-7 tall',
          wardrobeDescription: 'charcoal wool overcoat',
        },
      ]
    )

    expect(caption.name).toMatch(/^The next image is the identity and wardrobe of person \[1\]\./)
    expect(caption.name).toContain('5-foot-7 tall')
    expect(caption.name).toContain('face close-up')
    expect(caption.name).not.toContain('Do not copy the character-card layout or wardrobe overlay')
    expect(isIdentityReferencePartName(caption.name)).toBe(false)
  })

  it('keeps complete wardrobe text without mid-clause truncation or lookalike/overlay repetition', () => {
    const [caption] = buildInterleavedReferencePairCaptions(
      [
        {
          imageUrl: 'https://example.com/piper-diptych.jpg',
          name: 'Character reference: Char_Piper_Hayes — face and full-body wardrobe',
          role: 'identity',
          refRole: 'wardrobe-diptych',
          characterName: 'Piper Hayes',
          subjectOrdinal: 1,
        },
      ],
      [
        {
          name: 'Piper Hayes',
          promptToken: 'person [1]',
          subjectOrdinal: 1,
          visionDescription: PIPER_VISION,
          wardrobeDescription:
            'Heavy hooded duck canvas storm parka in high-visibility safety yellow/ochre over dark insulated bibs and heavy boots',
        },
      ]
    )

    expect(caption.name).toContain('over dark insulated bibs and heavy boots')
    expect(caption.name).toContain('exact 1:1 facial identity')
    expect(caption.name).not.toMatch(/celebrity/i)
    expect(caption.name).not.toContain('Do not copy the character-card layout or wardrobe overlay')
  })

  it('does not truncate INT./EXT. location descriptions in clipPairDescriptor', () => {
    const [caption] = buildInterleavedReferencePairCaptions([
      {
        imageUrl: 'https://example.com/vault.jpg',
        role: 'location',
        locationName: 'WHITE CITY SUBSTATION - CONVERTER VAULT STAIRWELL',
        locationDescription:
          'INT. WHITE CITY SUBSTATION - CONVERTER VAULT STAIRWELL. Damp concrete stairs beside copper busbars.',
        promptToken: 'location [1]',
      },
    ])

    expect(caption.name).toBe(
      'The next image is location [1]. Environment reference: INT. WHITE CITY SUBSTATION - CONVERTER VAULT STAIRWELL'
    )
    expect(caption.name).not.toBe('The next image is location [1]. Environment reference: INT')
  })

  it('does not prematurely truncate captions on honorific periods like Dr. or Mr.', () => {
    const [caption] = buildInterleavedReferencePairCaptions(
      [
        {
          imageUrl: 'https://example.com/vance-id.jpg',
          name: 'Identity reference: Dr. Elena Vance',
          role: 'identity',
          refRole: 'identity',
          characterName: 'Dr. Elena Vance',
          subjectOrdinal: 1,
        },
      ],
      [
        {
          name: 'Dr. Elena Vance',
          promptToken: 'person [1]',
          subjectOrdinal: 1,
          visionDescription: PIPER_VISION,
        },
      ]
    )

    expect(caption.name).toContain('Facial reference for Dr. Elena Vance:')
    expect(caption.name).toContain('East Asian')
    expect(caption.name).toContain('exact 1:1 craniofacial bone structure')
  })
})

describe('applyInterleavedPairCaptionsToNamedImages', () => {
  it('recaptions Char_ identity/wardrobe/prop/location labels with role-stable tokens', () => {
    const captions = applyInterleavedPairCaptionsToNamedImages(
      [
        {
          imageUrl: 'https://example.com/id.jpg',
          name: 'Identity reference: Char_Piper_Hayes',
        },
        {
          imageUrl: 'https://example.com/wardrobe.jpg',
          name: 'Wardrobe reference: Char_Piper_Hayes (full-body outfit)',
        },
        {
          imageUrl: 'https://example.com/prop.jpg',
          name: 'Prop: Zinc workbench',
        },
        {
          imageUrl: 'https://example.com/loc.jpg',
          name: 'Location reference 4: FREIGHT TUNNEL VAULT (extreme-wide establishing shot)',
        },
      ],
      {
        characters: [
          {
            name: 'Piper Hayes',
            visionDescription: PIPER_VISION,
            wardrobe: 'Subterranean Arrival charcoal wool overcoat',
          },
        ],
        objects: [{ name: 'Zinc workbench', description: PROP_SCALE_FURNITURE }],
        locations: [{ name: 'FREIGHT TUNNEL VAULT' }],
      }
    )

    expect(captions[0].name).toContain('The next image is the identity of person [1].')
    expect(captions[1].name).toContain('The next image is the wardrobe of person [1].')
    expect(captions[2].name).toContain('The next image is prop [1].')
    expect(captions[3].name).toContain('The next image is location [1].')
    expect(captions[2].name).not.toMatch(/furniture \/ set-piece/)
    expect(captions[3].name).not.toMatch(/extreme-wide establishing/)
  })

  it('does not invent 10-foot ceiling or 7-foot door on location captions without explicit measurements', () => {
    const [caption] = buildInterleavedReferencePairCaptions(
      [
        {
          imageUrl: 'https://example.com/chamber.jpg',
          role: 'location',
          locationName: 'SUBTERRANEAN CHAMBER',
          locationDescription: 'Damp limestone walls and a central zinc workbench',
          canonicalScale: { ceilingHeightFt: 10, doorHeightFt: 7 },
          promptToken: 'location [1]',
        },
      ],
      [{ name: 'Piper Hayes', promptToken: 'person [1]', subjectOrdinal: 1 }]
    )

    expect(caption.name).toBe(
      'The next image is location [1]. Environment reference: Damp limestone walls and a central zinc workbench'
    )
    expect(caption.name).not.toContain('7-foot door')
    expect(caption.name).not.toContain('10-foot ceiling')
  })
})

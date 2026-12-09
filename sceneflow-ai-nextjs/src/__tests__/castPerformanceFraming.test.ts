import { describe, expect, it } from 'vitest'
import { assembleStructuredStillPrompt, parseStillPromptSource } from '@/lib/imagen/structuredStillPrompt'
import {
  applyCastPerformanceToPrompt,
  castMemberHasBodyClause,
  enrichActionFramingWithCastPerformance,
  formatExclusionParagraph,
  parseNamedCastEmotions,
  recoverLeakedActionFromExclusions,
  stripLeakedExpressionSubjectPrefix,
} from '@/lib/scene/castPerformanceFraming'
import { PHYSICS_HALLUCINATION_NEGATIVE_PROMPT } from '@/lib/character/sceneCharacterHeadshot'
import { BEAT_FRAME_ANTI_POSE_NEGATIVE_PROMPT } from '@/lib/character/characterReferenceAssembly'

const TUNNEL_ACTION =
  "Two-Shot, low angle. The frozen spanner is wedged beside Piper Hayes's shoulder, blocking Piper Hayes's path. Body position: Gideon Croft has thrown himself onto the frozen concrete, fingers locked around the spanner. Gaze: Down at Piper Hayes. Cast in frame: Piper Hayes, Gideon Croft — and no other people."

describe('castMemberHasBodyClause', () => {
  it('does not treat a possessive landmark as a body', () => {
    expect(castMemberHasBodyClause(TUNNEL_ACTION, 'Piper Hayes')).toBe(false)
    expect(castMemberHasBodyClause(TUNNEL_ACTION, 'Gideon Croft')).toBe(true)
  })

  it('sees a tokenized body and ignores a possessive token landmark', () => {
    const tokenized =
      "Two-Shot, low angle. The frozen spanner is wedged beside person [1]'s shoulder, blocking person [1]'s path. Body position: person [2] has thrown himself onto the frozen concrete."
    expect(castMemberHasBodyClause(tokenized, 'Piper Hayes', 'person [1]')).toBe(false)
    expect(castMemberHasBodyClause(tokenized, 'Gideon Croft', 'person [2]')).toBe(true)
  })
})

describe('enrichActionFramingWithCastPerformance', () => {
  it('grounds the unblocked person, labels gaze, and expands both faces', () => {
    const framing = enrichActionFramingWithCastPerformance({
      actionFraming: TUNNEL_ACTION,
      castNames: ['Piper Hayes', 'Gideon Croft'],
      speakerName: 'Gideon Croft',
      defaultEmotion: 'terrified, horrified',
    })

    expect(framing).toMatch(
      /Two-Shot, low angle:\s*both Piper Hayes and Gideon Croft fully in frame/i
    )
    expect(framing).toMatch(
      /Piper Hayes stands on the set floor with full weight through both feet and a matching contact shadow/
    )
    expect(framing).toContain('Gaze (Gideon Croft): Down at Piper Hayes')
    expect(framing).toMatch(/Facial expression \(Piper Hayes\):/)
    expect(framing).toMatch(/Facial expression \(Gideon Croft\):/)
    expect(framing).toMatch(/eyes wide/)
    expect(framing).toMatch(/mouth open/)
    expect(framing).not.toMatch(/Directed emotion:/)
  })

  it('does not drop the non-speaker face when the beat emotion is shared', () => {
    const framing = enrichActionFramingWithCastPerformance({
      actionFraming:
        'Two-Shot. Body position: Gideon Croft braces on the spanner. Cast in frame: Piper Hayes, Gideon Croft — and no other people.',
      castNames: ['Piper Hayes', 'Gideon Croft'],
      defaultEmotion: 'quiet dread',
    })

    expect(framing).toMatch(/Facial expression \(Piper Hayes\):/)
    expect(framing).toMatch(/Facial expression \(Gideon Croft\):/)
    expect(framing).toMatch(/quiet dread/)
    expect(framing).toMatch(/Piper Hayes stands on the set floor/)
  })

  it('is idempotent after names are bound to person tokens', () => {
    const first = enrichActionFramingWithCastPerformance({
      actionFraming: TUNNEL_ACTION,
      castNames: ['Piper Hayes', 'Gideon Croft'],
      speakerName: 'Gideon Croft',
      defaultEmotion: 'terrified, horrified',
    })
    const tokenized = first
      .replace(/Piper Hayes/g, 'person [1]')
      .replace(/Gideon Croft/g, 'person [2]')
    const second = enrichActionFramingWithCastPerformance({
      actionFraming: tokenized,
      castNames: ['Piper Hayes', 'Gideon Croft'],
      tokensByName: { 'Piper Hayes': 'person [1]', 'Gideon Croft': 'person [2]' },
      speakerName: 'Gideon Croft',
      defaultEmotion: 'terrified, horrified',
    })

    expect(second.match(/stands on the set floor/g)).toHaveLength(1)
    expect(second.match(/Facial expression \(person \[1\]\)/g)).toHaveLength(1)
    expect(second.match(/Facial expression \(person \[2\]\)/g)).toHaveLength(1)
  })

  it('does not copy another subject\'s labeled expression onto the other face', () => {
    const framing = enrichActionFramingWithCastPerformance({
      actionFraming:
        'Two-Shot. person [1] and person [2] face each other. Facial expression (person [1]): wide, unblinking eyes, jaw set.',
      castNames: ['Piper Hayes', 'Gideon Croft'],
      tokensByName: { 'Piper Hayes': 'person [1]', 'Gideon Croft': 'person [2]' },
      defaultEmotion: 'person [1]: wide, unblinking eyes, jaw set',
    })

    expect(framing).toMatch(/Facial expression \(person \[1\]\):/)
    expect(framing).not.toMatch(/Facial expression \(Gideon Croft\):\s*person \[1\]:/)
    expect(framing).not.toMatch(/Facial expression \(person \[2\]\):\s*person \[1\]:/)
    expect(framing).not.toMatch(/Facial expression \(Piper Hayes\):\s*person \[1\]:/)
  })

  it('deduplicates identical shared expressions in 3+ character casts into one grouped cue and stays idempotent', () => {
    const threeShot =
      'Wide Establishing Shot, eye-level angle. person [1] balances on wet grating; person [2] leans against stanchions; person [3] watches overhead cable. Cast in frame: person [1], person [2], person [3] — and no other people.'
    const enriched = enrichActionFramingWithCastPerformance({
      actionFraming: threeShot,
      castNames: ['Mateo Silva', 'Marcus Alvarez', 'Nadia Koury'],
      tokensByName: {
        'Mateo Silva': 'person [1]',
        'Marcus Alvarez': 'person [2]',
        'Nadia Koury': 'person [3]',
      },
      defaultEmotion: 'Hyper-vigilant dread; jaws clenched and shallow chest breathing.',
    })

    const exprMatches = enriched.match(/Facial expression \([^)]+\):/g) ?? []
    expect(exprMatches).toHaveLength(1)
    expect(enriched).toContain(
      'Facial expression (Mateo Silva, Marcus Alvarez, Nadia Koury): Hyper-vigilant dread; jaws clenched and shallow chest breathing.'
    )

    const tokenized = enriched
      .replace(/Mateo Silva/g, 'person [1]')
      .replace(/Marcus Alvarez/g, 'person [2]')
      .replace(/Nadia Koury/g, 'person [3]')
    const reapplied = enrichActionFramingWithCastPerformance({
      actionFraming: tokenized,
      castNames: ['Mateo Silva', 'Marcus Alvarez', 'Nadia Koury'],
      tokensByName: {
        'Mateo Silva': 'person [1]',
        'Marcus Alvarez': 'person [2]',
        'Nadia Koury': 'person [3]',
      },
      defaultEmotion: 'Hyper-vigilant dread; jaws clenched and shallow chest breathing.',
    })
    expect(reapplied.match(/Facial expression \([^)]+\):/g)).toHaveLength(1)
  })
})

describe('parseNamedCastEmotions', () => {
  it('splits per-name cues and keeps an unlabeled string as shared', () => {
    expect(
      parseNamedCastEmotions(
        'Piper: terrified, eyes wide; Gideon: quiet dread, mouth closed',
        ['Piper Hayes', 'Gideon Croft']
      )
    ).toEqual({
      byName: {
        'Piper Hayes': 'terrified, eyes wide',
        'Gideon Croft': 'quiet dread, mouth closed',
      },
      shared: '',
    })
    expect(parseNamedCastEmotions('terrified, horrified', ['Piper Hayes', 'Gideon Croft'])).toEqual({
      byName: {},
      shared: 'terrified, horrified',
    })
  })

  it('maps person-token prefixes after tokenize', () => {
    expect(
      parseNamedCastEmotions(
        'person [1]: wide, unblinking eyes; person [2]: mouth tight',
        ['Piper Hayes', 'Gideon Croft'],
        { 'Piper Hayes': 'person [1]', 'Gideon Croft': 'person [2]' }
      )
    ).toEqual({
      byName: {
        'Piper Hayes': 'wide, unblinking eyes',
        'Gideon Croft': 'mouth tight',
      },
      shared: '',
    })
  })
})

describe('stripLeakedExpressionSubjectPrefix', () => {
  it('strips a leftover person-token prefix and refuses a foreign subject cue', () => {
    expect(
      stripLeakedExpressionSubjectPrefix('person [1]: wide, unblinking eyes', {
        currentName: 'Piper Hayes',
        currentToken: 'person [1]',
      })
    ).toBe('wide, unblinking eyes')
    expect(
      stripLeakedExpressionSubjectPrefix('person [1]: wide, unblinking eyes', {
        currentName: 'Gideon Croft',
        currentToken: 'person [2]',
        castNames: ['Piper Hayes', 'Gideon Croft'],
      })
    ).toBe('')
    expect(
      stripLeakedExpressionSubjectPrefix('Gideon Croft: wide, unblinking eyes', {
        currentName: 'Piper Hayes',
        castNames: ['Piper Hayes', 'Gideon Croft'],
      })
    ).toBe('')
  })
})

describe('exclusions repair', () => {
  it('pulls Directed emotion out of a mashed exclusions blob', () => {
    const recovered = recoverLeakedActionFromExclusions(
      'Strictly Avoid: Mannequin geometry.\nDirected emotion: Piper Hayes: terrified, horrified; Gideon Croft: terrified, horrified.\ntext overlay, floating objects, posing for camera'
    )
    expect(recovered.leakedAction).toMatch(/Directed emotion:/)
    expect(recovered.exclusions).not.toMatch(/Directed emotion/)
    expect(recovered.exclusions).toMatch(/floating objects/)
    expect(formatExclusionParagraph(recovered.exclusions)).toMatch(
      /^Strictly Avoid: Mannequin geometry\.\nStrictly Avoid: text overlay/
    )
  })
})

describe('insert/ECU cast grounding', () => {
  it('does not stand a body on the floor for a limb insert', () => {
    const framing = enrichActionFramingWithCastPerformance({
      actionFraming:
        'Insert Shot. Gideon Croft\'s right hand turns the manifold. Cast in frame: Gideon Croft — and no other people.',
      castNames: ['Gideon Croft'],
      shotType: 'Insert Shot',
    })
    expect(framing).not.toMatch(/stands on the set floor/)
    expect(framing).not.toMatch(/fully in frame/)
  })

  it('does not force floor-standing grounding on face Close-Up or seated/kneeling shots', () => {
    const cuFraming = enrichActionFramingWithCastPerformance({
      actionFraming:
        'Close-Up. Cast in frame: Piper Hayes — and no other people.',
      castNames: ['Piper Hayes'],
      shotType: 'Close-Up',
      defaultEmotion: 'angry',
    })
    expect(cuFraming).not.toMatch(/stands on the set floor/)
    // Reference-safe emotion tells should not prescribe jaw or brow anatomy
    expect(cuFraming).not.toMatch(/\bjaw\s+(?:clenched|set|tight)\b/i)
    expect(cuFraming).not.toMatch(/\bbrows\s+(?:drawn|lowered|knit)\b/i)

    const seatedFraming = enrichActionFramingWithCastPerformance({
      actionFraming:
        'Medium Shot. Gideon Croft is seated at the console reviewing readings. Cast in frame: Piper Hayes, Gideon Croft — and no other people.',
      castNames: ['Piper Hayes', 'Gideon Croft'],
      shotType: 'Medium Shot',
    })
    expect(seatedFraming).not.toMatch(/stands on the set floor/)
  })
})

describe('applyCastPerformanceToPrompt', () => {
  it('rewrites only the Action/Framing line of a sectioned still', () => {
    const prompt = `[STILL]
Action/Framing: ${TUNNEL_ACTION}
[EXCLUSIONS]
Strictly Avoid: Mannequin geometry.`
    const next = applyCastPerformanceToPrompt(prompt, {
      castNames: ['Piper Hayes', 'Gideon Croft'],
      defaultEmotion: 'terrified, horrified',
      speakerName: 'Gideon Croft',
    })
    expect(next).toMatch(/Action\/Framing: Two-Shot, low angle: both Piper Hayes and Gideon Croft fully in frame/)
    expect(next).toContain('[EXCLUSIONS]')
    expect(next).not.toMatch(/Directed emotion:/)
  })
})

describe('assembleStructuredStillPrompt leaked emotion', () => {
  it('moves Directed emotion out of [EXCLUSIONS] and keeps physics/anti-pose as Strictly Avoid', () => {
    const stored = `[STILL]
Action/Framing: ${TUNNEL_ACTION}

[EXCLUSIONS]
Strictly Avoid: Mannequin geometry, plastic skin.

Directed emotion: Piper Hayes: terrified, horrified; Gideon Croft: terrified, horrified.`

    const assembled = assembleStructuredStillPrompt({
      actionOrStructured: stored,
      refs: [
        { kind: 'person', token: 'person [1]', name: 'Piper Hayes', roleLabel: 'identity' },
        { kind: 'person', token: 'person [2]', name: 'Gideon Croft', roleLabel: 'identity' },
      ],
      includeCandid: true,
      exclusions: [
        'text overlay, captions, subtitles',
        PHYSICS_HALLUCINATION_NEGATIVE_PROMPT,
        BEAT_FRAME_ANTI_POSE_NEGATIVE_PROMPT,
      ].join(', '),
    })

    const parsed = parseStillPromptSource(assembled)
    expect(parsed.actionFraming).toMatch(/Facial expression \(person \[1\]\)/)
    expect(parsed.actionFraming).toMatch(/Facial expression \(person \[2\]\)/)
    expect(parsed.actionFraming).not.toMatch(/Directed emotion:/)
    expect(parsed.exclusions).not.toMatch(/Directed emotion|Facial expression|terrified/)
    expect(parsed.exclusions).toMatch(/Strictly Avoid:/)
    expect(parsed.exclusions).toMatch(/floating objects/)
    expect(parsed.exclusions).toMatch(/posing for camera/)
    expect(parsed.exclusions).toMatch(/text overlay/)
    const afterExclusions = assembled.split('[EXCLUSIONS]')[1] ?? ''
    expect(afterExclusions.trim().startsWith('Strictly Avoid:')).toBe(true)
    expect(afterExclusions).not.toMatch(/\n(?!Strictly Avoid:)[a-z][^:\n]+, [a-z]/)
  })
})

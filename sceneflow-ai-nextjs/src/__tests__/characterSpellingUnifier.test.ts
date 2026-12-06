import { describe, expect, it } from 'vitest'
import {
  applyCharacterSpellingUnifications,
  detectCharacterSpellingIssues,
  replaceCharacterSpellingsInProse,
  splitSpeakerDeliverySuffix,
} from '@/lib/character/characterSpellingUnifier'

describe('characterSpellingUnifier', () => {
  it('splits screenplay delivery suffixes while preserving age qualifiers', () => {
    expect(splitSpeakerDeliverySuffix('MARCUS (V.O.)')).toEqual({
      base: 'MARCUS',
      suffix: ' (V.O.)',
    })
    expect(splitSpeakerDeliverySuffix("Marcus Thorne (CONT'D)")).toEqual({
      base: 'Marcus Thorne',
      suffix: " (CONT'D)",
    })
    expect(splitSpeakerDeliverySuffix('John Miller (Age 16)')).toEqual({
      base: 'John Miller (Age 16)',
      suffix: '',
    })
  })

  it('detects "Marcus Thorne" vs "MARCUS" and "MARCUS THORNE" across Cast Library and scenes', () => {
    const characters = [
      {
        id: 'char-marcus',
        name: 'Marcus Thorne',
        referenceImage: 'https://cdn/marcus.png',
        voiceConfig: { voiceId: 'v-marcus' },
      },
      {
        id: 'char-marcus-dup',
        name: 'MARCUS',
      },
    ]
    const scenes = [
      {
        characters: ['Marcus Thorne', 'MARCUS'],
        dialogue: [
          { character: 'Marcus Thorne', characterId: 'char-marcus', line: 'Hold position.' },
          { character: 'MARCUS (V.O.)', characterId: 'char-marcus-dup', line: 'We are out of time.' },
        ],
      },
      {
        characters: ['MARCUS THORNE'],
        dialogue: [{ character: 'MARCUS THORNE', line: 'Open the vault.' }],
      },
    ]

    const audit = detectCharacterSpellingIssues(characters, scenes)

    expect(audit.groups).toHaveLength(1)
    expect(audit.groups[0]!.recommendedCanonicalName).toBe('Marcus Thorne')
    expect(audit.groups[0]!.recommendedPrimaryCharId).toBe('char-marcus')
    expect(audit.groups[0]!.duplicateLibraryCardIds).toEqual(['char-marcus-dup'])
    expect(audit.groups[0]!.variants.map((v) => v.rawName)).toEqual([
      'Marcus Thorne',
      'MARCUS',
      'MARCUS THORNE',
    ])
    expect(audit.groups[0]!.affectedSceneNumbers).toEqual([1, 2])
    expect(audit.issueCount).toBe(2)
  })

  it('detects close spelling typos like "Markus Thorne" and "Marcus Thorn"', () => {
    const characters = [{ id: 'c1', name: 'Marcus Thorne', referenceImage: 'https://cdn/m.png' }]
    const scenes = [
      { dialogue: [{ character: 'Markus Thorne', line: 'Watch out.' }] },
      { dialogue: [{ character: 'Marcus Thorn', line: 'Right behind you.' }] },
    ]

    const audit = detectCharacterSpellingIssues(characters, scenes)
    expect(audit.groups).toHaveLength(1)
    expect(audit.groups[0]!.recommendedCanonicalName).toBe('Marcus Thorne')
    expect(audit.groups[0]!.variants.map((v) => v.rawName)).toEqual(
      expect.arrayContaining(['Marcus Thorne', 'Markus Thorne', 'Marcus Thorn'])
    )
  })

  it('never groups distinct age-stage characters of the same person', () => {
    const characters = [
      { id: 'c-16', name: 'John Miller (Age 16)' },
      { id: 'c-62', name: 'John Miller (Age 62)' },
      { id: 'c-base', name: 'John Miller' },
    ]
    const audit = detectCharacterSpellingIssues(characters, [])
    expect(audit.groups).toHaveLength(0)
  })

  it('never bridges two distinct characters who share a first name via bare "MARCUS"', () => {
    const characters = [
      { id: 'c-thorne', name: 'Marcus Thorne' },
      { id: 'c-vance', name: 'Marcus Vance' },
    ]
    const scenes = [
      { dialogue: [{ character: 'MARCUS', line: 'Who goes there?' }] },
    ]

    const audit = detectCharacterSpellingIssues(characters, scenes)
    // Neither Marcus Thorne nor Marcus Vance should be merged together
    for (const group of audit.groups) {
      const names = group.variants.map((v) => v.rawName)
      expect(names.includes('Marcus Thorne') && names.includes('Marcus Vance')).toBe(false)
    }
    // MARCUS is still available in allObservedNames for manual 2-click assignment
    expect(audit.allObservedNames.some((v) => v.rawName === 'MARCUS')).toBe(true)
  })

  it('safely replaces prose variants without double-expanding existing targetName', () => {
    const input = 'Marcus Thorne enters. MARCUS grabs the key. MARCUS THORNE freezes. Marcus nods.'
    const res = replaceCharacterSpellingsInProse(input, 'Marcus Thorne', [
      'MARCUS',
      'MARCUS THORNE',
    ])

    expect(res.text).toBe(
      'Marcus Thorne enters. Marcus Thorne grabs the key. Marcus Thorne freezes. Marcus nods.'
    )
    expect(res.replacements).toBe(2)
  })

  it('atomically unifies Cast cards, dialogue, scene cast, beats, referenceSelection, audio, sceneDirection, and prose', () => {
    const characters = [
      {
        id: 'char-primary',
        name: 'Marcus Thorne',
        referenceImage: 'https://cdn/marcus.png',
        wardrobes: [{ id: 'w1', name: 'Trench Coat' }],
      },
      {
        id: 'char-dup',
        name: 'MARCUS',
        voiceConfig: { voiceId: 'voice-marcus' },
        wardrobes: [{ id: 'w2', name: 'Lab Suit' }],
      },
      {
        id: 'char-elena',
        name: 'Elena Vance',
      },
    ]

    const scenes = [
      {
        action: 'MARCUS enters the vault while Marcus Thorne checks the lock.',
        characters: ['Marcus Thorne', 'MARCUS', 'Elena Vance'],
        dialogue: [
          { character: 'MARCUS (V.O.)', characterId: 'char-dup', line: 'Almost there.' },
          { character: 'Marcus Thorne', characterId: 'char-primary', line: 'Stay back.' },
          { character: 'Elena Vance', characterId: 'char-elena', line: 'Got it.' },
        ],
        dialogueAudio: {
          en: [
            { character: 'MARCUS (V.O.)', characterId: 'char-dup', audioUrl: 'https://cdn/1.mp3' },
          ],
        },
        beats: [
          {
            beatId: 'b1',
            character: 'MARCUS',
            characterId: 'char-dup',
            actionDescription: 'MARCUS pulls the lever.',
            beatDirection: {
              castInFrame: ['MARCUS', 'Marcus Thorne', 'Elena Vance'],
            },
            referenceSelection: {
              characterIds: ['char-dup', 'char-primary', 'char-elena'],
              characterWardrobes: { 'char-dup': 'w2' },
            },
          },
        ],
        sceneDirection: {
          talent: {
            characters: ['MARCUS', 'Marcus Thorne'],
          },
        },
      },
    ]

    const result = applyCharacterSpellingUnifications(characters, scenes, [
      {
        targetName: 'Marcus Thorne',
        targetCharacterId: 'char-primary',
        variantNames: ['MARCUS'],
        mergeCharacterIds: ['char-dup'],
        replaceInActionText: true,
      },
    ])

    // Duplicate Cast card merged and removed; voiceConfig, wardrobes & alias preserved
    expect(result.characters).toHaveLength(2)
    const primary = result.characters.find((c) => c.id === 'char-primary')!
    expect(primary.name).toBe('Marcus Thorne')
    expect(primary.voiceConfig).toEqual({ voiceId: 'voice-marcus' })
    expect(primary.wardrobes).toHaveLength(2)
    expect(primary.aliases).toContain('MARCUS')

    // Scene fully standardized & deduplicated
    const s0 = result.scenes[0]!
    expect(s0.characters).toEqual(['Marcus Thorne', 'Elena Vance'])
    expect(s0.dialogue[0]).toMatchObject({
      character: 'Marcus Thorne (V.O.)',
      characterId: 'char-primary',
    })
    expect(s0.dialogueAudio.en[0]).toMatchObject({
      character: 'Marcus Thorne (V.O.)',
      characterId: 'char-primary',
    })
    expect(s0.beats[0].character).toBe('Marcus Thorne')
    expect(s0.beats[0].characterId).toBe('char-primary')
    expect(s0.beats[0].beatDirection.castInFrame).toEqual(['Marcus Thorne', 'Elena Vance'])
    expect(s0.beats[0].referenceSelection.characterIds).toEqual(['char-primary', 'char-elena'])
    expect(s0.beats[0].referenceSelection.characterWardrobes).toEqual({ 'char-primary': 'w2' })
    expect(s0.beats[0].actionDescription).toBe('Marcus Thorne pulls the lever.')
    expect(s0.sceneDirection.talent.characters).toEqual(['Marcus Thorne'])
    expect(s0.action).toBe(
      'Marcus Thorne enters the vault while Marcus Thorne checks the lock.'
    )

    expect(result.summary).toMatchObject({
      groupsApplied: 1,
      charactersMerged: 1,
      scenesUpdated: 1,
      dialogueLinesUpdated: 1,
      beatRefsUpdated: 1,
      audioEntriesUpdated: 1,
      proseReplacements: 2,
    })

    // Re-auditing after unification reports zero issues
    const afterAudit = detectCharacterSpellingIssues(result.characters, result.scenes)
    expect(afterAudit.groups).toHaveLength(0)
    expect(afterAudit.issueCount).toBe(0)
  })
})

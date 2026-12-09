import { describe, it, expect } from 'vitest'
import {
  buildFallbackBeatPlans,
  composeBeatActionFraming,
  composePersistedBeatStillPrompt,
  stillAllowsTypography,
  storedPromptMatchesDirection,
} from '@/lib/intelligence/beat-sequence-planner-fallback'
import {
  PROJECT_LOOKBOOK_VERSION,
  type ProjectLookbook,
} from '@/lib/intelligence/project-lookbook-fallback'
import {
  assembleStructuredStillPrompt,
  isStructuredStillPrompt,
  parseStillPromptSource,
} from '@/lib/imagen/structuredStillPrompt'
import {
  beatDirectionFingerprint,
  beatStillDirectionFingerprint,
} from '@/lib/script/beatDirectionFingerprint'
import type { SceneBeat } from '@/lib/script/segmentTypes'

const lookbook: ProjectLookbook = {
  version: PROJECT_LOOKBOOK_VERSION,
  fingerprint: 'deadbeef',
  masterStyle: 'Rain-slick neo-noir, live-action photoreal',
  colorPalette: 'Sodium orange against slate blue',
  lightingGrammar: 'Single hard key from a practical, deep falloff',
  lensAndFormat: 'Anamorphic 40mm, 2.39:1',
  textureAndGrade: '35mm grain, crushed blacks',
  negativeStyleTerms: ['illustration', 'cartoon'],
  sceneLooks: [{ sceneIndex: 0, lookNote: 'Warmer interior spill from the desk lamp' }],
  generatedAt: '2026-01-01T00:00:00.000Z',
}

describe('buildFallbackBeatPlans photorealistic prompts', () => {
  it('emits Action/Framing stills without F2V start-frame language', () => {
    const beats: SceneBeat[] = [
      {
        beatId: 'bt_0',
        sequenceIndex: 0,
        kind: 'action',
        actionDescription: 'Hero enters the room',
      },
    ]

    const plans = buildFallbackBeatPlans({
      scene: {
        heading: 'INT. OFFICE - DAY',
        action: 'Hero enters the room',
      },
      beats,
      sceneNumber: 1,
      artStyle: 'photorealistic',
    })

    expect(plans).toHaveLength(1)
    expect(plans[0].prompt).toContain('Hero enters the room')
    expect(plans[0].prompt.toLowerCase()).not.toContain('f2v')
    expect(plans[0].prompt.toLowerCase()).not.toContain('start frame')
    expect(plans[0].prompt.toLowerCase()).not.toContain('storyboard still')
  })

  it('does not inherit another character’s scene-description sentence on dialogue beats', () => {
    const beats: SceneBeat[] = [
      {
        beatId: 'bt_dlg',
        sequenceIndex: 0,
        kind: 'dialogue',
        character: 'Gideon',
        line: 'I reclaimed this room.',
      },
    ]

    const plans = buildFallbackBeatPlans({
      scene: {
        heading: 'INT. BRIEFING ROOM - DAY',
        action: 'The briefing continues.',
        sceneDirection: {
          sceneDescription:
            'Piper Hayes storms the briefing room and slams a folder on the table. Gideon reclaims his academic authority.',
        },
      },
      beats,
      sceneNumber: 2,
      artStyle: 'photorealistic',
    })

    expect(plans).toHaveLength(1)
    expect(plans[0].frozenMoment).toContain('Gideon')
    expect(plans[0].frozenMoment).toContain('I reclaimed this room')
    expect(plans[0].prompt).not.toMatch(/Piper Hayes/)
  })
})

describe('buildFallbackBeatPlans under a project lookbook', () => {
  const beats: SceneBeat[] = [
    {
      beatId: 'bt_0',
      sequenceIndex: 0,
      kind: 'action',
      actionDescription: 'Hero enters the room',
    },
    {
      beatId: 'bt_1',
      sequenceIndex: 1,
      kind: 'action',
      actionDescription: 'Hero sets the folder down',
    },
  ]

  const scene = {
    heading: 'INT. OFFICE - NIGHT',
    action: 'Hero enters the room',
    sceneDirection: { lighting: { overallMood: 'Low-key desk lamp' } },
  }

  it('wraps every beat in the film-wide style anchor', () => {
    const plans = buildFallbackBeatPlans({
      scene,
      beats,
      sceneNumber: 1,
      lookbook,
      artStyle: 'photorealistic',
    })

    expect(plans).toHaveLength(2)
    for (const plan of plans) {
      expect(plan.prompt.startsWith('[GLOBAL STYLE ANCHOR]')).toBe(true)
      expect(plan.prompt).toContain('Rain-slick neo-noir')
      expect(plan.prompt).toContain('Anamorphic 40mm')
      expect(plan.prompt).toContain('Sodium orange against slate blue')
      expect(plan.prompt).toContain('35mm grain, crushed blacks')
      expect(plan.prompt).toContain('[SCENE COMPOSITION & BEAT]')
    }

    // Every beat of this scene carries the same look, and only the same look.
    const anchors = plans.map((p) => p.prompt.split('[SCENE COMPOSITION & BEAT]')[0])
    expect(new Set(anchors).size).toBe(1)
    expect(anchors[0]).toContain('Warmer interior spill from the desk lamp')
  })

  it('keeps the style prose out of the parsed action text', () => {
    const [plan] = buildFallbackBeatPlans({
      scene,
      beats,
      sceneNumber: 1,
      lookbook,
      artStyle: 'photorealistic',
    })

    const { actionFraming, style } = parseStillPromptSource(plan.prompt)
    expect(actionFraming).toContain('Hero enters the room')
    expect(actionFraming).not.toMatch(/neo-noir|Anamorphic|crushed blacks/i)
    expect(style).toContain('Rain-slick neo-noir')
  })

  // A prompt that is not sectioned gets handed to the rules optimizer, which
  // rewrites the shot language and declares the frame to be about every
  // attached character. An unanchored project must not lose its beats that way.
  it('still sections the composition when the project has no lookbook', () => {
    const [plan] = buildFallbackBeatPlans({
      scene,
      beats,
      sceneNumber: 1,
      artStyle: 'photorealistic',
    })

    expect(plan.prompt).not.toContain('[GLOBAL STYLE ANCHOR]')
    expect(plan.prompt).toContain('[SCENE COMPOSITION & BEAT]')
    expect(isStructuredStillPrompt(plan.prompt)).toBe(true)
    expect(parseStillPromptSource(plan.prompt).actionFraming).toContain('Hero enters the room')
  })

  it('anchors an unanchored project on the code-owned art style when given one', () => {
    const [plan] = buildFallbackBeatPlans({
      scene,
      beats,
      sceneNumber: 1,
      artStyle: 'photorealistic',
      artStyleAnchor: 'live-action film still, photographed on real camera',
    })

    expect(plan.prompt.startsWith('[GLOBAL STYLE ANCHOR]')).toBe(true)
    expect(parseStillPromptSource(plan.prompt).style).toContain('live-action film still')
    expect(parseStillPromptSource(plan.prompt).actionFraming).not.toMatch(/live-action film still/i)
  })

  it('carries the direction lighting mood onto the plan for direction gap-fill', () => {
    const [plan] = buildFallbackBeatPlans({
      scene,
      beats,
      sceneNumber: 1,
      lookbook,
    })

    expect(plan.lighting).toBe('Low-key desk lamp')
    expect(plan.prompt).toContain('Low-key desk lamp')
  })
})

describe('composePersistedBeatStillPrompt', () => {
  it('wraps the direction in the lookbook rather than the wording it last shipped', () => {
    const beatDirection = {
      frozenMoment: 'Gideon at the zinc workbench',
      lightingAccent: 'Low-key practicals',
    }
    const prompt = composePersistedBeatStillPrompt({
      lookbook,
      sceneIndex: 0,
      beat: {
        beatId: 'bt_1',
        sequenceIndex: 0,
        kind: 'action',
        actionDescription: 'Gideon hunches over the seismograph.',
        beatDirection,
        // Keyed to the direction above, so the staleness check passes. The
        // composer still ignores it: a prompt can be current and wrong.
        storyboardImagePrompt: 'Wide shot: Piper sprints across the gantry.',
        storyboardImagePromptDirectionKey: beatDirectionFingerprint(beatDirection),
      },
    })

    expect(prompt).toBeDefined()
    expect(prompt!.startsWith('[TASK]')).toBe(true)
    expect(prompt).toContain('[STILL]')
    expect(prompt).toContain('[STYLE]')
    expect(prompt).toContain('[EXCLUSIONS]')
    expect(prompt).not.toContain('[REFERENCES]\n')
    expect(prompt).toContain('Rain-slick neo-noir')
    const parsed = parseStillPromptSource(prompt!)
    expect(parsed.style?.trim()).toBeTruthy()
    expect(parsed.actionFraming).toContain('Gideon at the zinc workbench')
    // One instant per still: the prose spans time, so it does not trail the
    // frozen moment and leave the model choosing which action to stage.
    expect(parsed.actionFraming).not.toMatch(/hunches over/)
    expect(parsed.actionFraming).not.toMatch(/Piper|gantry/)
  })

  it('re-emits a previous [REFERENCES] legend after a Still Director rewrite', () => {
    const previous = `[REFERENCES]
location [1] = FREIGHT TUNNEL VAULT - PNEUMATIC ACCESS — library location: match near-field materials and the mounting surface from this reference; do not pull back to a wide establishing shot
prop [2] = Brass pressure gauge — library prop

[TASK]
Produce one photograph of a single instant — a 1/500s exposure, everything in it simultaneous.

[STILL]
Action/Framing: Extreme Close-Up. Pressure gauge needle pinned to the maximum. No people in frame.

[STYLE]
Rain-slick neo-noir

[EXCLUSIONS]
Strictly Avoid: Mannequin geometry.`
    const prompt = composePersistedBeatStillPrompt({
      lookbook,
      sceneIndex: 0,
      beat: {
        beatId: 'bt_gauge',
        sequenceIndex: 0,
        kind: 'action',
        actionDescription: 'A brass pressure gauge redlines.',
        beatDirection: {
          shotType: 'Extreme Close-Up',
          frozenMoment: 'Pressure gauge needle pinned to the maximum.',
          castInFrame: [],
        },
        storyboardImagePrompt: previous,
      },
    })

    expect(prompt).toContain('[REFERENCES]')
    expect(prompt).toContain(
      'location [1] (FREIGHT TUNNEL VAULT - PNEUMATIC ACCESS) is the place in the location image of location [1].'
    )
    expect(prompt).toContain(
      'prop [2] (Brass pressure gauge) is the object in the prop image of prop [2].'
    )
    expect(prompt).not.toMatch(/two arms and two legs/)
    expect(prompt).not.toMatch(/only the specified limb\/hand/)
  })

  it('recomposes from direction when the stored prompt predates it', () => {
    const prompt = composePersistedBeatStillPrompt({
      lookbook,
      sceneIndex: 0,
      beat: {
        beatId: 'bt_1',
        sequenceIndex: 0,
        kind: 'action',
        actionDescription: 'Gideon hunches over the seismograph.',
        beatDirection: {
          frozenMoment: 'Gideon turns away from the dead seismograph',
          lightingAccent: 'Low-key practicals',
        },
        storyboardImagePrompt: 'Medium shot: Gideon at the zinc workbench.',
        storyboardImagePromptDirectionKey: beatDirectionFingerprint({
          frozenMoment: 'Gideon at the zinc workbench',
        }),
      },
    })

    expect(prompt).toContain('Gideon turns away from the dead seismograph')
    expect(prompt).not.toContain('zinc workbench')
  })

  it('states shot, blocking, prop handling and gaze so the frame is described', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_2',
      sequenceIndex: 1,
      kind: 'action',
      actionDescription: 'Brass pneumatic hatch collar flanked by three rusted locking dogs.',
      beatDirection: {
        shotType: 'Medium Shot',
        cameraAngle: 'low angle',
        blocking: 'Piper Hayes braces against the bulkhead, Gideon Croft behind her',
        propInteraction: 'Piper Hayes swings the Thirty-Inch Iron Rail Spanner at the dogs',
        gaze: 'toward the hatch wheel',
        keyProps: ['Thirty-Inch Iron Rail Spanner', 'Violet Ink Drafting Vellum'],
      },
    })

    expect(framing).toContain('Medium Shot, low angle')
    expect(framing).toContain('Brass pneumatic hatch collar')
    expect(framing).toContain('Body position: Piper Hayes braces against the bulkhead')
    expect(framing).toContain(
      'Hands and props: Piper Hayes swings the Thirty-Inch Iron Rail Spanner'
    )
    expect(framing).toContain('Gaze: toward the hatch wheel')
    expect(framing).not.toContain('Props in frame:')
    expect(framing).toContain('Props: Violet Ink Drafting Vellum')
    expect(framing.match(/Thirty-Inch Iron Rail Spanner/g)).toHaveLength(1)
  })

  it('stages one instant, not the frozen moment and the prose around it', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_instant',
      sequenceIndex: 7,
      kind: 'action',
      actionDescription: 'Gideon raises the spanner and swings it down onto the locking dogs.',
      beatDirection: {
        shotType: 'Medium Shot',
        frozenMoment: 'The spanner is already buried in the third dog, Gideon following through.',
      },
    })

    expect(framing).toContain('The spanner is already buried in the third dog')
    expect(framing).not.toMatch(/raises the spanner/)
  })

  it('locks quoted title copy and a named subject the frozen moment left out', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_title',
      sequenceIndex: 0,
      kind: 'action',
      actionDescription:
        "A strike-anywhere match flares, lighting a sepia photograph of the 1893 Chicago World's Fair Ferris Wheel. Typography fades in: 'A SceneFlow Studios Production'.",
      beatDirection: {
        shotType: 'Macro',
        cameraAngle: 'high angle',
        frozenMoment:
          'A lit match burns directly on a sepia photograph beneath glowing production credits.',
        castInFrame: [],
      },
    })

    expect(framing).toContain('A lit match burns directly on a sepia photograph')
    expect(framing).toContain("'A SceneFlow Studios Production'")
    expect(framing).toContain("1893 Chicago World's Fair Ferris Wheel")
    expect(framing).toContain("photograph of the 1893 Chicago World's Fair Ferris Wheel")
    expect(framing).not.toMatch(/Typography fades in/)
  })

  it('keeps a depiction clause the frozen moment left out', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_photo',
      sequenceIndex: 1,
      kind: 'action',
      actionDescription:
        'Gideon unpins the Framed Photo of Sarah, which depicts a woman with a frozen smile, from the wall.',
      beatDirection: {
        shotType: 'Medium Shot',
        frozenMoment:
          'Gideon Croft holds the Framed Photo of Sarah face-up over the Zinc workbench.',
        castInFrame: ['Gideon Croft'],
      },
    })

    expect(framing).toContain('holds the Framed Photo of Sarah face-up')
    expect(framing).toContain('the photograph depicts a woman with a frozen smile')
    expect(framing).not.toMatch(/unpins/)
  })

  it('does not repeat a depiction the frozen moment already states', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_photo_held',
      sequenceIndex: 2,
      kind: 'action',
      actionDescription:
        'He studies the photograph, which depicts Sarah standing beside an experimental 1893 induction coil.',
      beatDirection: {
        shotType: 'Close-Up',
        frozenMoment:
          'The photograph depicts Sarah standing beside an experimental 1893 induction coil.',
        castInFrame: ['Gideon Croft'],
      },
    })

    expect(framing.match(/induction coil/gi)).toHaveLength(1)
  })

  it('does not leak off-camera character names from actionDescription as Readable detail', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_c1fcb3d8-94f',
      sequenceIndex: 2,
      kind: 'dialogue',
      character: 'Piper Hayes',
      line: "The physics work and you know it. You didn't bury yourself in this tomb because the math failed.",
      actionDescription:
        "Piper Hayes confronts Gideon Croft from across the workbench, holding her ground with unyielding intensity. Her neck tenses as her lips deliver each biting word, exhaling faint condensation into the vault's humid air.",
      beatDirection: {
        shotType: 'Close-Up',
        cameraAngle: 'slightly low angle',
        frozenMoment:
          'Piper Hayes stands motionless with her lips pressed into a flat, resolved line over set teeth and her chin held firm.',
        castInFrame: ['Piper Hayes'],
      },
    })

    expect(framing).toContain('Piper Hayes stands motionless')
    expect(framing).not.toContain('Gideon Croft')
    expect(framing).not.toContain('Readable detail')
  })

  it('puts expanded face and body tells in Action/Framing, not a two-word mood footer', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_gideon',
      sequenceIndex: 0,
      kind: 'action',
      actionDescription: 'Gideon flinches as the vault lights die.',
      beatDirection: {
        shotType: 'Medium Wide',
        cameraAngle: 'eye-level',
        frozenMoment: 'person [1] standing motionless in the dim vault',
        blocking: 'person [1] stands perfectly still in the quiet room',
        emotion: 'sudden tension',
        castInFrame: ['Gideon Croft'],
      },
    })

    expect(framing).toContain('standing motionless in the dim vault')
    expect(framing).toContain('Body position: person [1] stands perfectly still')
    expect(framing).toContain('Facial expression:')
    expect(framing).toContain('sudden tension')
    expect(framing).toMatch(/eyes widened/)
    expect(framing).toMatch(/breath held/)
    expect(framing).not.toMatch(/flinches as the vault lights die/)
    expect(framing).toContain('Cast in frame: Gideon Croft — and no other people.')
  })

  it('does not put an expression on an insert that places nobody', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_empty_face',
      sequenceIndex: 4,
      kind: 'action',
      beatDirection: {
        shotType: 'Extreme Close-Up',
        frozenMoment: 'Pressure gauge needle pinned to the maximum.',
        emotion: 'sudden tension',
        castInFrame: [],
      },
    })

    expect(framing).toContain('No people in frame')
    expect(framing).not.toMatch(/Facial expression/)
  })

  it('describes the beat from its prose when no frozen moment is directed', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_prose',
      sequenceIndex: 8,
      kind: 'action',
      actionDescription: 'Gideon raises the spanner over the locking dogs.',
      beatDirection: { shotType: 'Medium Shot' },
    })

    expect(framing).toContain('Gideon raises the spanner over the locking dogs.')
  })

  it('ignores a frozen moment that only restates the spoken line', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_said',
      sequenceIndex: 9,
      kind: 'dialogue',
      character: 'Piper Hayes',
      line: 'You knew about the shaft and you said nothing.',
      beatDirection: {
        shotType: 'Two-Shot',
        frozenMoment: 'Piper says "You knew about the shaft and you said nothing."',
        blocking: 'Piper Hayes squares up to Gideon Croft across the tunnel',
        gaze: 'locked on Gideon Croft',
        castInFrame: ['Piper Hayes', 'Professor Gideon Croft'],
      },
    })

    expect(framing).not.toMatch(/you knew about the shaft/i)
    expect(framing).toContain('Two-Shot')
    expect(framing).toMatch(/both Piper Hayes and Professor Gideon Croft fully in frame/)
    expect(framing).toContain('Body position: Piper Hayes squares up to Gideon Croft')
    expect(framing).toContain('Gaze (Piper Hayes): locked on Gideon Croft')
    expect(framing).toContain('Cast in frame: Piper Hayes, Professor Gideon Croft')
  })

  it('keeps the spoken line out of the frame when direction describes one', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_speaks',
      sequenceIndex: 10,
      kind: 'dialogue',
      character: 'Piper Hayes',
      line: 'We are not going back down there.',
      beatDirection: {
        shotType: 'Medium Close-Up',
        blocking: 'Piper Hayes blocks the ladder with one arm',
      },
    })

    expect(framing).not.toMatch(/not going back down/i)
    expect(framing).toContain('Body position: Piper Hayes blocks the ladder')
  })

  it('holds one body position when blocking stages a fall into it', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_fall',
      sequenceIndex: 12,
      kind: 'action',
      beatDirection: {
        shotType: 'Wide Shot',
        cameraAngle: 'low angle',
        frozenMoment:
          'Piper Hayes sprawled across the damp flagstone floor, shielding the cylinder.',
        blocking:
          'Piper Hayes impacts the floor, tumbling out of the fog and curling into a defensive fetal position',
      },
    })

    expect(framing).toContain('Body position: Piper Hayes curling into a defensive fetal position.')
    expect(framing).not.toMatch(/impacts the floor/i)
    expect(framing).not.toMatch(/tumbling out of the fog/i)
  })

  it('falls back to the spoken line for a beat whose direction shows nothing', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_legacy',
      sequenceIndex: 11,
      kind: 'dialogue',
      character: 'Piper Hayes',
      line: 'We are not going back down there.',
      beatDirection: { shotType: 'Medium Close-Up' },
    })

    expect(framing).toContain('We are not going back down there.')
  })

  it('reduces a directed camera move to the angle the still is taken from', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_move',
      sequenceIndex: 6,
      kind: 'dialogue',
      character: 'Piper Hayes',
      line: 'You knew, and you said nothing.',
      beatDirection: {
        shotType: 'Two-Shot',
        cameraAngle: 'Dynamic, shifting from high-angle dominance to low-angle vulnerability',
      },
    })

    expect(framing).toContain('Two-Shot, low angle')
    expect(framing).not.toMatch(/shifting from/i)
    expect(framing).not.toMatch(/Dynamic/i)
  })

  it('composes the same frame no matter what was stored last time', () => {
    const beat: SceneBeat = {
      beatId: 'bt_3',
      sequenceIndex: 2,
      kind: 'action',
      actionDescription: 'Gideon Croft hunches over the seismograph.',
      beatDirection: {
        shotType: 'Medium Close-Up',
        blocking: 'Gideon Croft at the zinc workbench',
        gaze: 'toward the drum needle',
        keyProps: ['Violet Ink Drafting Vellum'],
      },
    }

    const first = composeBeatActionFraming(beat)

    expect(composeBeatActionFraming({ ...beat, storyboardImagePrompt: first })).toBe(first)
    expect(
      composeBeatActionFraming({
        ...beat,
        storyboardImagePrompt: 'Wide shot: an entirely different frame.',
        storyboardImagePromptDirectionKey: beatDirectionFingerprint(beat.beatDirection),
      })
    ).toBe(first)
    expect(first.match(/Body position:/g)).toHaveLength(1)
    expect(first).not.toMatch(/Props in frame:/)
  })

  it('says outright that an insert shot has nobody in it', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_gauge',
      sequenceIndex: 4,
      kind: 'action',
      actionDescription:
        'A brass pressure gauge redlines. Three heavy iron locking dogs scream against the metal.',
      beatDirection: {
        shotType: 'Extreme Close-Up',
        blocking: 'The brass pressure needle shakes violently in the red zone.',
        frozenMoment: 'Pressure gauge needle pinned to the maximum.',
        keyProps: ['Heavy iron spanner'],
        castInFrame: [],
      },
    })

    expect(framing).toContain('No people in frame')
    expect(framing).not.toMatch(/Cast in frame/)
    expect(framing).toContain('Props: Heavy iron spanner')
    expect(framing).not.toContain('Props in frame:')
    expect(framing).not.toMatch(/Gaze:/)
    expect(framing).not.toMatch(/Hands and props:/)
    expect(framing).not.toMatch(/Facial expression/)
    expect(framing.match(/No people in frame/g)).toHaveLength(1)
  })

  it('skips empty-cast Hands/props that restate the frozen moment or name a hand', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_empty_hands',
      sequenceIndex: 4,
      kind: 'action',
      beatDirection: {
        shotType: 'Extreme Close-Up',
        frozenMoment: 'Pressure gauge needle pinned to the maximum.',
        propInteraction: 'Hands gripping the gauge bezel',
        gaze: 'No characters in frame',
        castInFrame: [],
      },
    })
    expect(framing).not.toMatch(/Hands and props:/)
    expect(framing).not.toMatch(/Gaze:/)
    expect(framing).toContain('No people in frame')
  })

  it('keeps a real empty-cast prop placement that does not name a hand', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_empty_prop',
      sequenceIndex: 4,
      kind: 'action',
      beatDirection: {
        shotType: 'Extreme Close-Up',
        frozenMoment: 'Pressure gauge needle pinned to the maximum.',
        propInteraction: 'The brass pressure gauge is mounted on the vault iron.',
        castInFrame: [],
      },
    })
    expect(framing).toContain('Hands and props: The brass pressure gauge is mounted on the vault iron')
    expect(framing).not.toMatch(/Gaze:/)
  })

  it('closes the cast list so nobody else can join the frame', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_cast',
      sequenceIndex: 5,
      kind: 'action',
      actionDescription: 'Piper Hayes braces against the bulkhead.',
      beatDirection: {
        shotType: 'Medium Shot',
        castInFrame: ['Piper Hayes'],
      },
    })

    expect(framing).toContain('Cast in frame: Piper Hayes — and no other people.')
    expect(framing).not.toMatch(/No people in frame/)
  })

  it('grounds a two-shot person who is only a landmark and puts expanded faces on both', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_tunnel',
      sequenceIndex: 6,
      kind: 'dialogue',
      character: 'Gideon Croft',
      line: '[terrified] The ice is taking the tunnel.',
      beatDirection: {
        shotType: 'Two-Shot',
        cameraAngle: 'low angle',
        frozenMoment:
          "The frozen spanner is wedged beside Piper Hayes's shoulder, blocking Piper Hayes's path.",
        blocking:
          'Gideon Croft has thrown himself onto the frozen concrete, fingers locked around the spanner',
        emotion: 'terrified, horrified',
        gaze: 'Down at Piper Hayes',
        castInFrame: ['Piper Hayes', 'Gideon Croft'],
        keyProps: ['Thirty-Inch Iron Rail Spanner'],
      },
    })

    expect(framing).toMatch(
      /Two-Shot, low angle:\s*both Piper Hayes and Gideon Croft fully in frame/i
    )
    expect(framing).toMatch(
      /Piper Hayes stands on the set floor with full weight through both feet and a matching contact shadow/
    )
    expect(framing).toContain('Body position: Gideon Croft has thrown himself onto the frozen concrete')
    expect(framing).toContain('Gaze (Gideon Croft): Down at Piper Hayes')
    expect(framing).toMatch(/Facial expression \(Piper Hayes\):/)
    expect(framing).toMatch(/Facial expression \(Gideon Croft\):/)
    expect(framing).toMatch(/eyes wide/)
    expect(framing).toMatch(/mouth open/)
    expect(framing).not.toMatch(/Directed emotion:/)
  })

  it('does not drop the non-speaker face when beat emotion is shared', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_shared_face',
      sequenceIndex: 7,
      kind: 'action',
      beatDirection: {
        shotType: 'Two-Shot',
        blocking: 'Gideon Croft braces on the spanner',
        emotion: 'quiet dread',
        castInFrame: ['Piper Hayes', 'Gideon Croft'],
      },
    })

    expect(framing).toMatch(/Facial expression \(Piper Hayes\):/)
    expect(framing).toMatch(/Facial expression \(Gideon Croft\):/)
    expect(framing).toMatch(/quiet dread/)
    expect(framing).not.toMatch(/dropped/)
  })

  it('binds composed cast names to person tokens during still assembly', () => {
    const framing = composeBeatActionFraming({
      beatId: 'bt_4',
      sequenceIndex: 3,
      kind: 'action',
      actionDescription: 'Piper turns on Gideon.',
      beatDirection: { shotType: 'Two-Shot' },
    })

    const still = assembleStructuredStillPrompt({
      actionOrStructured: framing,
      refs: [
        { kind: 'person', token: 'person [1]', name: 'Piper Hayes', roleLabel: 'identity' },
        {
          kind: 'person',
          token: 'person [2]',
          name: 'Professor Gideon Croft',
          roleLabel: 'identity',
        },
      ],
      includeCandid: true,
    })

    expect(still).toContain('Action/Framing: Two-Shot. person [1] turns on person [2].')
    // Cast names belong in the legend; the composition itself must be tokenized.
    expect(parseStillPromptSource(still).actionFraming).not.toMatch(/Piper|Gideon/)
  })

  it('returns undefined when the beat has no stored look to compose', () => {
    expect(
      composePersistedBeatStillPrompt({
        lookbook,
        sceneIndex: 0,
        beat: {
          beatId: 'bt_1',
          sequenceIndex: 0,
          kind: 'action',
          actionDescription: 'Gideon hunches over the seismograph.',
        },
      })
    ).toBeUndefined()
  })

  it('storedPromptMatchesDirection ignores video-only direction edits', () => {
    const still = { shotType: 'Medium Shot', frozenMoment: 'Gideon at the bench' }
    const beat = {
      beatId: 'bt_1',
      sequenceIndex: 0,
      kind: 'action' as const,
      actionDescription: 'Gideon hunches over the seismograph.',
      beatDirection: { ...still, cameraMovement: 'dolly in' },
      storyboardImagePrompt: 'Medium Shot. Gideon at the bench.',
      storyboardImagePromptDirectionKey: beatStillDirectionFingerprint(still),
    }
    expect(storedPromptMatchesDirection(beat)).toBe(true)
  })

  it('storedPromptMatchesDirection treats an emotion edit as a stale still', () => {
    const still = { shotType: 'Medium Shot', frozenMoment: 'Gideon at the bench' }
    const beat = {
      beatId: 'bt_1',
      sequenceIndex: 0,
      kind: 'action' as const,
      actionDescription: 'Gideon hunches over the seismograph.',
      beatDirection: { ...still, emotion: 'sudden tension' },
      storyboardImagePrompt: 'Medium Shot. Gideon at the bench.',
      storyboardImagePromptDirectionKey: beatStillDirectionFingerprint(still),
    }
    expect(storedPromptMatchesDirection(beat)).toBe(false)
  })
})

describe('stillAllowsTypography', () => {
  it('keeps an explicit request', () => {
    expect(stillAllowsTypography({ allowTypography: true })).toBe(true)
  })

  it('derives from title/credit roles and overlay text', () => {
    expect(stillAllowsTypography({ beatRole: 'title_reveal' })).toBe(true)
    expect(stillAllowsTypography({ beatRole: 'credit' })).toBe(true)
    expect(stillAllowsTypography({ overlayText: 'THE LAST VACUUM' })).toBe(true)
    expect(stillAllowsTypography({ beatRole: 'opening' })).toBe(false)
  })

  it('still derives when Direct omitted the flag and the route defaulted it to false', () => {
    expect(stillAllowsTypography({ allowTypography: false, beatRole: 'title_reveal' })).toBe(
      true
    )
    expect(stillAllowsTypography({ allowTypography: false, overlayText: 'THE LAST VACUUM' })).toBe(
      true
    )
    expect(stillAllowsTypography({ allowTypography: false, beatRole: 'opening' })).toBe(false)
  })
})

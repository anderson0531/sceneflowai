import { describe, expect, it } from 'vitest'
import {
  LOCATION_OBJECT_INSERT_CONSUMPTION_INSTRUCTION,
  LOCATION_TURNAROUND_CONSUMPTION_INSTRUCTION,
  LOCATION_ENVIRONMENT_CONSUMPTION_INSTRUCTION,
  LOCATION_TURNAROUND_GENERATION_INSTRUCTION,
  LOCATION_TURNAROUND_USER_PROMPT_HINT,
  LOCATION_VERSION_CONSUMPTION_SUFFIX,
  LOCATION_VERSION_GENERATION_INSTRUCTION,
  buildLocationConsumptionInstruction,
  buildLocationReferencePromptLine,
  buildLocationVersionPrompt,
  buildLocationBasePrompt,
  resolveLocationBaseGenerationPrompt,
  resolveLocationVersionGenerationPrompt,
  sanitizeLegacyLocationPromptPriming,
  stripBeatPropsFromLocationStateNotes,
} from '@/lib/vision/locationReferencePrompts'
import {
  seedLocationDirectorPrompt,
  seedLocationVersionDirectorPrompt,
} from '@/lib/intelligence/reference-still-director-fallback'
import { buildSceneImageLocationLabel } from '@/lib/imagen/sceneImageReferenceLabels'
import { extractActionFramingBody } from '@/lib/imagen/structuredStillPrompt'
import { locationScaleClause } from '@/lib/imagen/locationScaleClause'

describe('locationReferencePrompts', () => {
  it('generation instruction requests single extreme-wide establishing shot without vault/wheel priming', () => {
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).toContain('extreme wide')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).toContain('single unified')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).toContain('not a 2x2 grid')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).toContain('not a multi-panel')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).toContain('no people')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).toContain('mounted position')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('hatch wheel')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('vault door')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('vault')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('door')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('wheel')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('hardware')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('lockdown wheel')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('bolted valve')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('ruler')
    expect(LOCATION_TURNAROUND_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('scale ticks')
    expect(LOCATION_ENVIRONMENT_CONSUMPTION_INSTRUCTION.toLowerCase()).not.toContain('chalkboard')
  })

  it('consumption instruction matches layout and palette from single reference', () => {
    expect(LOCATION_TURNAROUND_CONSUMPTION_INSTRUCTION.toLowerCase()).toContain('wide-angle')
    expect(LOCATION_TURNAROUND_CONSUMPTION_INSTRUCTION.toLowerCase()).toContain('match architectural layout')
    expect(LOCATION_TURNAROUND_CONSUMPTION_INSTRUCTION.toLowerCase()).toContain('color palette')
    expect(LOCATION_TURNAROUND_CONSUMPTION_INSTRUCTION).toContain('unbroken single-camera frame')
    expect(LOCATION_TURNAROUND_CONSUMPTION_INSTRUCTION.toLowerCase()).not.toContain('exactly one panel')
    expect(LOCATION_TURNAROUND_CONSUMPTION_INSTRUCTION.toLowerCase()).not.toContain('forward')
  })

  it('user prompt hint emphasizes single extreme-wide establishing shot', () => {
    expect(LOCATION_TURNAROUND_USER_PROMPT_HINT.toLowerCase()).toContain('extreme-wide')
    expect(LOCATION_TURNAROUND_USER_PROMPT_HINT.toLowerCase()).toContain('match layout and palette')
  })

  it('buildLocationReferencePromptLine includes reference index and consumption instruction without inventing doors', () => {
    const line = buildLocationReferencePromptLine('Kitchen', 5)
    expect(line).toContain('Reference image 5')
    expect(line).toContain('Kitchen')
    expect(line.toLowerCase()).toContain('wide-angle')
    expect(line.toLowerCase()).toContain('match architectural layout')
    expect(line).not.toContain('CURRENT set state')
    expect(line.toLowerCase()).not.toContain('right-margin scale ticks')
    expect(line.toLowerCase()).toContain('~10ft')
    expect(line.toLowerCase()).toContain('never invent doors')
    expect(line.toLowerCase()).not.toContain('door ~7ft')
  })

  it('attenuates location consumption on a close-up to lighting and palette bokeh', () => {
    const instruction = buildLocationConsumptionInstruction({
      shotType: 'Insert Shot',
      promptToken: 'location [2]',
    })
    expect(instruction.toLowerCase()).toContain('shallow-focus background bokeh')
    expect(instruction).toContain('location [2]')
    expect(instruction.toLowerCase()).not.toContain('match architectural layout')

    const line = buildLocationReferencePromptLine('TITLE SEQUENCE', 2, undefined, {
      shotType: 'Extreme Close-Up',
      promptToken: 'location [2]',
    })
    expect(line.toLowerCase()).toContain('bokeh')
    expect(line.toLowerCase()).not.toContain('match architectural layout')
  })

  it('keeps architectural layout match on a wide establishing shot', () => {
    expect(buildLocationConsumptionInstruction({ shotType: 'Wide Shot' })).toBe(
      `${LOCATION_TURNAROUND_CONSUMPTION_INSTRUCTION} ${locationScaleClause()}`
    )
    expect(buildLocationConsumptionInstruction({ shotType: 'Establishing Shot' })).toBe(
      `${LOCATION_TURNAROUND_CONSUMPTION_INSTRUCTION} ${locationScaleClause()}`
    )
  })

  it('treats a two-shot or MCU as environment, not a second wide subject', () => {
    expect(buildLocationConsumptionInstruction({ shotType: 'Two-Shot' })).toBe(
      `${LOCATION_ENVIRONMENT_CONSUMPTION_INSTRUCTION} ${locationScaleClause()}`
    )
    expect(buildLocationConsumptionInstruction({ shotType: 'Medium Shot' })).toBe(
      `${LOCATION_ENVIRONMENT_CONSUMPTION_INSTRUCTION} ${locationScaleClause()}`
    )
    const mcu = buildLocationConsumptionInstruction({
      shotType: 'Medium Close-Up',
      promptToken: 'location [1]',
    })
    expect(mcu).toContain('location [1]')
    expect(mcu.toLowerCase()).toContain('surrounding environment')
    expect(mcu.toLowerCase()).not.toContain('extreme-wide establishing shot of the environment')
  })

  it('matches near-field materials on an empty-cast object insert instead of ignoring the plate', () => {
    const instruction = buildLocationConsumptionInstruction({
      shotType: 'Extreme Close-Up',
      promptToken: 'location [1]',
      emptyCast: true,
    })
    expect(instruction).toContain('location [1]')
    expect(instruction.toLowerCase()).toContain('near-field materials')
    expect(instruction.toLowerCase()).toContain('mounting surface')
    expect(instruction.toLowerCase()).not.toContain('ignore architecture')
    expect(instruction.toLowerCase()).not.toContain('shallow-focus background bokeh')
    expect(instruction.toLowerCase()).not.toContain('match architectural layout')
    expect(LOCATION_OBJECT_INSERT_CONSUMPTION_INSTRUCTION.toLowerCase()).toContain(
      'near-field materials'
    )

    const fromAction = buildLocationConsumptionInstruction({
      shotType: 'medium shot',
      actionFraming: 'Extreme Close-Up. Pressure gauge needle pinned. No people in frame.',
      promptToken: 'location [1]',
    })
    expect(fromAction.toLowerCase()).toContain('near-field materials')
  })

  it('version consumption suffix is attached only for current set-state stills', () => {
    const line = buildLocationReferencePromptLine('Kitchen', 5, undefined, { currentSetState: true })
    expect(line).toContain(LOCATION_VERSION_CONSUMPTION_SUFFIX)
    expect(line.toLowerCase()).toContain('do not restore')
  })

  it('version generation prompt locks architecture to the base and bakes stateNotes', () => {
    const prompt = buildLocationVersionPrompt({
      locationName: 'FOYER',
      stateNotes: 'Front door exploded, debris across the floor',
    })
    expect(prompt).toContain(LOCATION_TURNAROUND_GENERATION_INSTRUCTION)
    expect(prompt).toContain(LOCATION_VERSION_GENERATION_INSTRUCTION)
    expect(prompt).toMatch(/front door exploded/i)
    expect(prompt.toLowerCase()).toContain('match architecture')
    expect(prompt.toLowerCase()).toContain('no people')
  })

  it('strips handheld beat props such as unspooled drafting vellum from version prompts', () => {
    const notes =
      'Front door exploded, debris across the floor. A heavy roll of drafting vellum with vibrant violet ink schematics is unspooled across the damp flagstones. The floor is flooded.'
    const cleaned = stripBeatPropsFromLocationStateNotes(notes, ['drafting vellum'])
    expect(cleaned.toLowerCase()).not.toMatch(/vellum/)
    expect(cleaned.toLowerCase()).not.toMatch(/unspooled/)
    expect(cleaned).toMatch(/exploded/i)
    expect(cleaned).toMatch(/flood/i)

    const prompt = buildLocationVersionPrompt({
      locationName: 'FOYER',
      stateNotes: notes,
      catalogPropNames: ['drafting vellum'],
    })
    expect(prompt).toContain(cleaned)
    expect(prompt).not.toMatch(/unspooled/i)
    expect(prompt).not.toMatch(/violet ink/i)
    expect(LOCATION_VERSION_GENERATION_INSTRUCTION.toLowerCase()).toContain('handheld')
    expect(LOCATION_VERSION_GENERATION_INSTRUCTION.toLowerCase()).toContain('keyprops')
    expect(LOCATION_VERSION_GENERATION_INSTRUCTION.toLowerCase()).toContain('permanent architectural fixtures')
    expect(LOCATION_VERSION_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('hardware')
    expect(LOCATION_VERSION_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('vault')
    expect(LOCATION_VERSION_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('wheel')
    expect(LOCATION_VERSION_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('hatch wheel')
    expect(LOCATION_VERSION_GENERATION_INSTRUCTION.toLowerCase()).not.toContain('vault door')
  })

  it('stripBeatPropsFromLocationStateNotes keeps structural clauses only', () => {
    const cleaned = stripBeatPropsFromLocationStateNotes(
      'Windows boarded. Piper unrolls drafting vellum across the desk. Furniture overturned.',
      ['drafting vellum']
    )
    expect(cleaned.toLowerCase()).toMatch(/windows boarded/)
    expect(cleaned.toLowerCase()).toMatch(/furniture overturned/)
    expect(cleaned.toLowerCase()).not.toMatch(/vellum/)
  })

  it('reduces mixed vault notes to the cracked gauge and drops the framed photo', () => {
    const notes = [
      'The cavernous 1906 Illinois Tunnel Company freight vault.',
      'Damp, curved charcoal-grey masonry walls covered in chalk equations.',
      'A single swinging filament bulb illuminates a zinc-topped drafting bench in the center.',
      'On the wall, the glass face of a brass pressure gauge connected to an eighteen-inch pneumatic mail sorting chute is cracked down the middle.',
      "Gideon's cheek resting on the stone ledge inches from the shattered glass of the Framed Photo of Sarah, which depicts Sarah smiling beside an experimental 1893 induction coil.",
      'light on',
    ].join(' ')
    const cleaned = stripBeatPropsFromLocationStateNotes(notes, [
      'Framed Photo of Sarah',
      'Brass pressure gauge',
    ])
    expect(cleaned.toLowerCase()).toMatch(/pressure gauge/)
    expect(cleaned.toLowerCase()).toMatch(/cracked/)
    expect(cleaned.toLowerCase()).not.toMatch(/gideon|sarah|cavernous|cheek|light on/)

    const prompt = buildLocationVersionPrompt({
      locationName: 'FREIGHT TUNNEL VAULT',
      stateNotes: notes,
      catalogPropNames: ['Framed Photo of Sarah', 'Brass pressure gauge'],
    })
    expect(prompt.toLowerCase()).toMatch(/pressure gauge/)
    expect(prompt.toLowerCase()).toMatch(/cracked/)
    expect(prompt.toLowerCase()).not.toMatch(/framed photo|gideon/)
  })

  it('points a pressure-gauge close-up at the unit on the location plate', () => {
    const instruction = buildLocationConsumptionInstruction({
      shotType: 'Extreme Close-Up',
      promptToken: 'location [1]',
      actionFraming:
        'Extreme Close-Up. The brass pressure gauge needle is pinned. No people in frame.',
      emptyCast: true,
      propNames: ['Brass pressure gauge'],
    })
    expect(instruction).toContain('location [1]')
    expect(instruction.toLowerCase()).toContain('brass pressure gauge')
    expect(instruction.toLowerCase()).toContain('unit mounted on location [1]')
    expect(instruction.toLowerCase()).toContain('near-field materials')
    expect(instruction.toLowerCase()).toContain('prop plate identifies the instrument')
    expect(instruction.toLowerCase()).not.toContain('shallow-focus background bokeh')
    expect(instruction.toLowerCase()).not.toContain('match architectural layout')
  })

  it('does not strip a hatch wheel from version notes even if the object catalog still lists it', () => {
    const notes =
      'Heavy hatch wheel mounted on the far vault door. The floor is flooded.'
    const cleaned = stripBeatPropsFromLocationStateNotes(notes, ['hatch wheel', 'wheel'])
    expect(cleaned.toLowerCase()).toMatch(/hatch wheel/)
    expect(cleaned.toLowerCase()).toMatch(/vault door/)
    expect(cleaned.toLowerCase()).toMatch(/flood/)
  })

  it('base location prompt includes mounted-architecture description', () => {
    const prompt = buildLocationBasePrompt(
      'VAULT',
      'INT',
      'NIGHT',
      'Industrial vault. Built-in set architecture (mounted in place): heavy door wheel.'
    )
    expect(prompt.toLowerCase()).toContain('heavy door wheel')
    expect(prompt).toContain(LOCATION_TURNAROUND_GENERATION_INSTRUCTION)
  })

  it('initializes LOCATION_VERSION_CONSUMPTION_SUFFIX without circular TDZ when locationReferencePrompts loads before structuredStillPrompt', () => {
    const body = extractActionFramingBody(
      `Action/Framing: Wide shot of the vault.\n${LOCATION_VERSION_CONSUMPTION_SUFFIX}`
    )
    expect(body).toBe('Wide shot of the vault.')
  })

  it('sanitizes legacy hardware/vaults priming and rejects contaminated stored prompts on non-vault locations', () => {
    const legacyCustomPrompt =
      'Sunlit parlor with oak wainscoting. ' +
      'Include any named built-in architectural hardware or permanent fixtures in their mounted position only when described for this location; never invent unrelated doors, vaults, or hardware. ' +
      'Empty scene with NO people or characters present.'
    const sanitized = sanitizeLegacyLocationPromptPriming(legacyCustomPrompt)
    expect(sanitized.toLowerCase()).not.toContain('vaults')
    expect(sanitized.toLowerCase()).not.toContain('hardware')
    expect(sanitized).toContain('Sunlit parlor with oak wainscoting.')

    // Stored auto-saved prompt poisoned with a vault door wheel on a non-vault room is invalidated
    const poisonedStored =
      'Sunlit parlor with oak wainscoting. Built-in set architecture (mounted in place): vault door wheel. ' +
      'Film production location reference photograph for visual consistency across scenes.'
    expect(
      resolveLocationBaseGenerationPrompt({
        storedPrompt: poisonedStored,
        locationName: 'CLARA PARLOR',
        description: 'Sunlit parlor with oak wainscoting.',
      })
    ).toBeUndefined()

    // Director seed heals poisoned stored prompt instead of replaying the vault door wheel
    const healedSeed = seedLocationDirectorPrompt({
      storedPrompt:
        'Sunlit parlor with oak wainscoting and a massive cast-iron vault door wheel on the back wall.',
      locationName: 'CLARA PARLOR',
      intExt: 'INT',
      timeOfDay: 'DAY',
      description: 'Sunlit parlor with oak wainscoting.',
    })
    expect(healedSeed.toLowerCase()).not.toContain('vault')
    expect(healedSeed.toLowerCase()).not.toContain('wheel')
    expect(healedSeed).toContain('Sunlit parlor with oak wainscoting.')

    // Genuine user-directed prompt without unbacked vault/wheel contamination stays intact
    expect(
      resolveLocationBaseGenerationPrompt({
        storedPrompt: 'Directed warehouse with skylight beams',
        locationName: 'WAREHOUSE',
        description: 'Brick warehouse',
      })
    ).toBe('Directed warehouse with skylight beams')

    // Version prompt poisoned with unbacked vault door wheel is invalidated and rebuilt cleanly
    const healedVerSeed = seedLocationVersionDirectorPrompt({
      storedPrompt:
        'Same location with heavy vault door wheel jammed shut and broken window glass.',
      locationName: 'CLARA PARLOR',
      stateNotes: 'Window glass shattered inward across the rug.',
      description: 'Sunlit parlor with oak wainscoting.',
    })
    expect(healedVerSeed.toLowerCase()).not.toContain('vault')
    expect(healedVerSeed.toLowerCase()).not.toContain('wheel')
    expect(healedVerSeed.toLowerCase()).toContain('window glass shattered')
    expect(
      resolveLocationVersionGenerationPrompt({
        storedPrompt: 'Directed parlor version with shattered window glass',
        locationName: 'CLARA PARLOR',
        stateNotes: 'Window glass shattered inward across the rug.',
      })
    ).toBe('Directed parlor version with shattered window glass')
  })
})

describe('buildSceneImageLocationLabel', () => {
  it('names the location token and leaves shot rules out of the caption', () => {
    expect(buildSceneImageLocationLabel('VAULT', 3, 'location [3]', { shotType: 'Wide Shot' })).toBe(
      'The next image is location [3].'
    )
  })

  it('uses the location token, not the send index, on a two-shot', () => {
    const label = buildSceneImageLocationLabel('VAULT', 5, 'location [5]', {
      shotType: 'Two-Shot',
    })
    expect(label).toBe('The next image is location [5].')
    expect(label).not.toContain('Reference image')
    expect(label).not.toContain('extreme-wide establishing shot')
  })

  it('keeps mounted-hardware rules out of the location caption', () => {
    const label = buildSceneImageLocationLabel('FREIGHT TUNNEL VAULT - WORKBENCH', 4, 'location [1]', {
      shotType: 'Medium Shot',
      actionFraming:
        'person [1] pulls down hard on the handle of prop [1] attached to the Massive brass lockdown wheel.',
    })
    expect(label).toBe('The next image is location [1].')
    expect(label).not.toContain('lockdown')
  })
})

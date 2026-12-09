import { describe, it, expect } from 'vitest'
import {
  isDetailShot,
  isFaceCloseUpShot,
  isInsertOrExtremeCloseUp,
  normalizeStillCameraAngle,
  normalizeStillFraming,
  normalizeStillLens,
  normalizeStillShotType,
  reduceActionToSingleInstant,
  resolveEffectiveStillShotType,
  resolveStillShotClass,
  stripLensSubjectNote,
  suppressDetailLensForShot,
} from '@/lib/imagen/stillFramingNormalize'

describe('reduceActionToSingleInstant', () => {
  it('keeps the position a staged fall ends in', () => {
    // The blocking behind the reported frame: three body positions in one line.
    expect(
      reduceActionToSingleInstant(
        'person [1] impacts the floor, tumbling out of the fog and curling into a defensive fetal position.'
      )
    ).toBe('person [1] curling into a defensive fetal position.')
  })

  it('keeps the held state when a move and a grip share the line', () => {
    expect(
      reduceActionToSingleInstant('person [1] falls to her knees and grips prop [6] against her chest')
    ).toBe('person [1] grips prop [6] against her chest')
  })

  it('carries a compound subject onto the surviving position', () => {
    expect(
      reduceActionToSingleInstant(
        'person [1] and person [2] stagger apart, each pressing a palm against the hatch'
      )
    ).toBe('person [1] and person [2] each pressing a palm against the hatch')
  })

  it('leaves blocking that is already one position exactly as written', () => {
    const held = 'person [1] crouched behind the crate, one hand on the hatch wheel'
    expect(reduceActionToSingleInstant(held)).toBe(held)
    expect(reduceActionToSingleInstant('Piper Hayes braces against the bulkhead')).toBe(
      'Piper Hayes braces against the bulkhead'
    )
  })

  it('leaves a move alone when no clause names where it lands', () => {
    const noLanding = 'person [1] staggers back and turns away'
    expect(reduceActionToSingleInstant(noLanding)).toBe(noLanding)
  })

  it('does not reduce when it cannot tell who the subject is', () => {
    const noSubject = 'tumbling out of the fog and curling into a fetal position'
    expect(reduceActionToSingleInstant(noSubject)).toBe(noSubject)
  })

  it('handles empty direction', () => {
    expect(reduceActionToSingleInstant('')).toBe('')
    expect(reduceActionToSingleInstant(undefined)).toBe('')
  })

  it('does not treat a prop move from coat to chest as a camera transition', () => {
    expect(
      reduceActionToSingleInstant(
        'person [1] pulls the dispatch cylinder from under her coat to her chest with both hands'
      )
    ).toBe('person [1] pulls the dispatch cylinder from under her coat to her chest with both hands')
  })
})

describe('normalizeStillCameraAngle', () => {
  it('reduces a camera move to the angle the frame ends on', () => {
    expect(
      normalizeStillCameraAngle('Dynamic, shifting from high-angle dominance to low-angle vulnerability')
    ).toBe('low angle')
  })

  it('reduces a bare start-to-end angle to its end state', () => {
    expect(normalizeStillCameraAngle('from eye level to overhead')).toBe('overhead angle')
    expect(normalizeStillCameraAngle('high-angle dominance then low-angle vulnerability')).toBe(
      'low angle'
    )
  })

  it('drops the mood a directed angle carries', () => {
    expect(normalizeStillCameraAngle('low-angle vulnerability')).toBe('low angle')
    expect(normalizeStillCameraAngle('oppressive high angle looking down')).toBe('high angle')
  })

  it('yields nothing when the field held only camera motion', () => {
    expect(normalizeStillCameraAngle('dynamic')).toBe('')
    expect(normalizeStillCameraAngle('slow dolly, continuous')).toBe('')
  })

  it('keeps an angle a photograph can be taken from', () => {
    expect(normalizeStillCameraAngle('low angle')).toBe('low angle')
    expect(normalizeStillCameraAngle("worm's-eye")).toBe("worm's-eye angle")
    expect(normalizeStillCameraAngle('Dutch tilt')).toBe('Dutch angle')
  })

  it('leaves a non-angle phrase that is not a move alone', () => {
    expect(normalizeStillCameraAngle('close to the ground')).toBe('close to the ground')
  })
})

describe('normalizeStillShotType', () => {
  it('strips the move off a shot scale', () => {
    expect(normalizeStillShotType('Tracking Two-Shot')).toBe('Two-Shot')
    expect(normalizeStillShotType('Handheld Medium Shot')).toBe('Medium Shot')
  })

  it('leaves a still-safe shot scale untouched', () => {
    expect(normalizeStillShotType('Extreme Close-Up')).toBe('Extreme Close-Up')
    expect(normalizeStillShotType('Medium Close-Up')).toBe('Medium Close-Up')
  })
})

describe('normalizeStillFraming', () => {
  it('turns a directed camera move into one shot a still can hold', () => {
    const { shot, rewrites } = normalizeStillFraming(
      'Two-Shot',
      'Dynamic, shifting from high-angle dominance to low-angle vulnerability'
    )

    expect(shot).toBe('Two-Shot, low angle')
    expect(rewrites).toEqual([
      {
        field: 'cameraAngle',
        from: 'Dynamic, shifting from high-angle dominance to low-angle vulnerability',
        to: 'low angle',
      },
    ])
  })

  it('still records a shot-scale rewrite when the scale itself named a move', () => {
    const { shot, rewrites } = normalizeStillFraming('Tracking Two-Shot', 'Eye-Level')
    expect(shot).toBe('Two-Shot, eye-level angle')
    expect(rewrites).toEqual([{ field: 'shotType', from: 'Tracking Two-Shot', to: 'Two-Shot' }])
  })

  it('reports no rewrite for direction a still could already use', () => {
    const { shot, rewrites } = normalizeStillFraming('Medium Shot', 'low angle')

    expect(shot).toBe('Medium Shot, low angle')
    expect(rewrites).toEqual([])
  })

  it('treats hyphens and case as authoring style rather than a rewrite', () => {
    expect(normalizeStillFraming('Medium Shot', 'Low-Angle').rewrites).toEqual([])
  })

  it('canonicalizes Eye-Level without calling it a camera move', () => {
    const { shot, rewrites } = normalizeStillFraming('Close-Up', 'Eye-Level')
    expect(shot).toBe('Close-Up, eye-level angle')
    expect(rewrites).toEqual([])
    expect(normalizeStillCameraAngle('Eye-Level')).toBe('eye-level angle')
    expect(normalizeStillCameraAngle('Overhead')).toBe('overhead angle')
  })

  it('does not report mood-only angle canonicalization as a camera move', () => {
    expect(normalizeStillFraming('Medium Shot', 'low-angle vulnerability').rewrites).toEqual([])
    expect(normalizeStillFraming('Medium Shot', 'low-angle vulnerability').shot).toBe(
      'Medium Shot, low angle'
    )
  })

  it('does not state the angle twice when the shot scale already names it', () => {
    expect(normalizeStillFraming('Low-Angle Wide Shot', 'low angle').shot).toBe(
      'Low-Angle Wide Shot'
    )
  })

  it('keeps the shot when the angle field held nothing usable', () => {
    const { shot, rewrites } = normalizeStillFraming('Wide Shot', 'dynamic, kinetic')

    expect(shot).toBe('Wide Shot')
    expect(rewrites).toEqual([
      { field: 'cameraAngle', from: 'dynamic, kinetic', to: '' },
    ])
  })

  it('returns nothing when the beat has no framing direction', () => {
    expect(normalizeStillFraming(undefined, null)).toEqual({ shot: '', rewrites: [] })
  })
})

describe('lens normalization', () => {
  it('drops the subject a film-wide lens note names', () => {
    expect(stripLensSubjectNote('Macro (100mm) for extreme detail on the needle and ash')).toBe(
      'Macro (100mm)'
    )
  })

  it('keeps a purpose clause that describes the lens rather than a subject', () => {
    expect(stripLensSubjectNote('Anamorphic 40mm for depth')).toBe('Anamorphic 40mm for depth')
  })

  it('closes parenthetical lens lists cleanly when stripping a subject note inside parentheses', () => {
    expect(
      stripLensSubjectNote(
        'Large-format digital capture with Panavision C-Series Anamorphic primes (primarily 35mm, 50mm, 85mm, with occasional 24mm for wide establishing architectural vistas)'
      )
    ).toBe(
      'Large-format digital capture with Panavision C-Series Anamorphic primes (primarily 35mm, 50mm, 85mm, with occasional 24mm)'
    )
  })

  it('recognizes the shots a detail lens belongs on', () => {
    expect(isDetailShot('Extreme Close-Up')).toBe(true)
    expect(isDetailShot('Insert Shot')).toBe(true)
    expect(isDetailShot('Close-Up')).toBe(true)
    expect(isDetailShot('Two-Shot')).toBe(false)
  })

  it('treats insert and ECU as limb-scale, not a face close-up', () => {
    expect(isInsertOrExtremeCloseUp('Insert Shot')).toBe(true)
    expect(isInsertOrExtremeCloseUp('Extreme Close-Up')).toBe(true)
    expect(isInsertOrExtremeCloseUp('Macro (100mm)')).toBe(true)
    expect(isInsertOrExtremeCloseUp('Close-Up')).toBe(false)
    expect(isInsertOrExtremeCloseUp('Two-Shot')).toBe(false)
  })

  it('treats Close-Up and MCU as face coverage, not insert/macro', () => {
    expect(isFaceCloseUpShot('Close-Up')).toBe(true)
    expect(isFaceCloseUpShot('Medium Close-Up')).toBe(true)
    expect(isFaceCloseUpShot('MCU')).toBe(true)
    expect(isFaceCloseUpShot('Extreme Close-Up')).toBe(false)
    expect(isFaceCloseUpShot('Insert Shot')).toBe(false)
    expect(isFaceCloseUpShot('Two-Shot')).toBe(false)
  })

  it('resolves TASK shot class from Action/Framing when the field is a stale medium shot', () => {
    const shot = resolveStillShotClass(
      'medium shot',
      'Action/Framing: Extreme Close-Up, eye-level. Pressure gauge needle pinned to the maximum.'
    )
    expect(shot.isInsertOrEcu).toBe(true)
    expect(shot.isDetail).toBe(true)
    expect(shot.shotHint.toLowerCase()).toContain('extreme close-up')
  })

  it('prefers beatDirection.shotType over a missing request shotType', () => {
    expect(
      resolveEffectiveStillShotType({
        beatShotType: 'Extreme Close-Up',
        requestShotType: '',
        kindFallback: 'medium shot',
      })
    ).toBe('Extreme Close-Up')
    expect(
      resolveEffectiveStillShotType({
        overlayShotType: 'Two-Shot',
        beatShotType: 'Extreme Close-Up',
        requestShotType: 'medium shot',
      })
    ).toBe('Two-Shot')
    expect(
      resolveEffectiveStillShotType({
        requestShotType: '',
        actionFraming: 'Extreme Close-Up. The needle is pinned.',
        kindFallback: 'medium shot',
      })
    ).toMatch(/Extreme Close-Up/i)
  })

  it('suppresses a detail lens on a shot that cannot hold one', () => {
    expect(suppressDetailLensForShot('Macro (100mm); shallow depth of field', 'Two-Shot')).toBe(
      'shallow depth of field'
    )
    expect(suppressDetailLensForShot('Macro (100mm)', 'Insert Shot')).toBe('Macro (100mm)')
    expect(suppressDetailLensForShot('Macro (100mm); 16:9 framing', 'Close-Up')).toBe('16:9 framing')
    expect(suppressDetailLensForShot('Macro (100mm)', 'Medium Close-Up')).toBe('')
  })

  it('leaves the lens family alone when the beat states no shot scale', () => {
    expect(suppressDetailLensForShot('Macro (100mm)', undefined)).toBe('Macro (100mm)')
  })

  it('strips the named subject and the detail family together for a wide shot', () => {
    expect(
      normalizeStillLens('Macro (100mm) for extreme detail on the needle and ash', 'Two-Shot')
    ).toBe('')
    expect(
      normalizeStillLens('Macro (100mm) for extreme detail on the needle and ash', 'Insert Shot')
    ).toBe('Macro (100mm)')
    expect(
      normalizeStillLens('Macro (100mm) for extreme detail on the needle and ash', 'Close-Up')
    ).toBe('')
    expect(
      normalizeStillLens('Macro (100mm) for extreme detail on the needle and ash; 16:9 framing', 'Close-Up')
    ).toBe('16:9 framing')
  })
})

/**
 * Relative proportional scale, rectilinear wide-shot lens physics, floor grounding,
 * and wide-shot video camera stability helpers.
 *
 * Generative image/video models cannot reliably convert isolated measurements
 * ("10-foot ceiling", "5'10\"") into exact pixel proportions because pixel height
 * depends on camera distance. This module translates measurements, cast heights,
 * prop specs, and shot types into relative architectural ratios, vertical
 * frame-height percentages, body-relative landmarks, and camera-geometry guards.
 *
 * Strictly client-safe (no server-only imports).
 */

import type { LocationCanonicalScale } from '@/lib/imagen/locationScaleClause'

const EXTREME_WIDE_RE =
  /\b(?:extreme\s+wide|very\s+wide|establishing|master\s+shot|\bews\b)\b/i

const WIDE_OR_FULL_BODY_RE =
  /\b(?:extreme\s+wide|very\s+wide|wide\s+establishing|establishing\s+shot|establishing\s+wide|wide\s+shot|wide\s+angle|wide\s+two[- ]?shot|master\s+shot|long\s+shot|full[- ]?body|full\s+shot|full[- ]?length|wide\s+frame|\bws\b|\bews\b|\bls\b)\b/i

const TIGHT_SHOT_RE =
  /\b(?:extreme\s+close[- ]?up|close[- ]?up|closeup|medium\s+close[- ]?up|\becu\b|\bcu\b|\bmcu\b|macro|insert\s+shot|detail\s+shot|headshot|chest[- ]?up|shoulders[- ]?up|bust\s+shot)\b/i

const EXPLICIT_DRAMATIC_ANGLE_RE =
  /\b(?:low[- ]?angle|high[- ]?angle|worm'?s[- ]?eye|bird'?s[- ]?eye|overhead|top[- ]?down|dutch\s+angle|canted\s+angle|oblique\s+angle|ground[- ]?level\s+looking\s+up)\b/i

const EXPLICIT_SHALLOW_DOF_RE =
  /\b(?:shallow\s+depth\s+of\s+field|shallow\s+dof|creamy\s+bokeh|heavy\s+bokeh|soft[- ]?focus\s+background|blurred\s+background)\b/i

const CHAOTIC_WIDE_CAMERA_RE =
  /\b(?:fast\s+orbit|rapid\s+orbit|orbit(?:ing|s)?|360[- ]?degree\s+spin|crane\s+sweep|sweeping\s+crane|whip[- ]?pan|swish[- ]?pan|fast\s+tracking|frantic\s+handheld|shaky\s+handheld|wild\s+handheld|swoop(?:ing|s)?)\b/i

const LINEAR_CAMERA_MOVE_RE =
  /\b(?:slow(?:ly)?|steady|gentle|subtle|lateral|track(?:ing)?|dolly|pan(?:ning)?|push(?:ing)?|pull(?:ing)?|glide|drift|static|locked[- ]?off|tripod|fixed)\b/i

export const EXPLICIT_FLOOR_GROUNDING_LINE =
  "Floor grounding: every standing figure's shoes rest flat and firmly on the floor plane with crisp ambient contact shadows directly beneath the soles—never floating, hovering, or pasted over the floor."

export const LIGHTING_DIRECTION_HARMONY_LINE =
  "Lighting integration: re-light every character to match the location plate's exact key-light direction, shadow softness, and color temperature so figures sit naturally at their true physical depth plane."

export const WIDE_OPENING_FRAME_CAPTION =
  'The next image is the opening frame (0s). Lock exact camera lens, room geometry, doorway and ceiling proportions, lighting, floor plane, and full-body character scale from this opening frame.'

export const WIDE_IDENTITY_ANTI_ZOOM_GUARDRAIL =
  'Use the character identity images strictly to keep faces sharp and likeness-locked during motion; preserve the exact opening-frame wide composition, architectural scale, and floor-grounded character size without zooming in or enlarging subjects.'

/** True when the shot requires full-body spatial proportion & rectilinear wide-lens locking. */
export function isWideOrFullBodyShotType(
  shotType?: string | null,
  actionFraming?: string | null
): boolean {
  const shot = (shotType || '').trim()
  if (shot) {
    if (TIGHT_SHOT_RE.test(shot) && !WIDE_OR_FULL_BODY_RE.test(shot)) return false
    if (WIDE_OR_FULL_BODY_RE.test(shot)) return true
  }
  const action = (actionFraming || '').trim()
  if (!action) return false
  if (TIGHT_SHOT_RE.test(action) && !WIDE_OR_FULL_BODY_RE.test(action)) return false
  return WIDE_OR_FULL_BODY_RE.test(action)
}

export function isExtremeOrEstablishingWide(shotType?: string | null): boolean {
  return EXTREME_WIDE_RE.test((shotType || '').trim())
}

/**
 * Parse character height strings into inches (clamped to human range 36–96 in).
 * Supports imperial (`5'10"`, `6 ft`, `5 feet 4 inches`, `5ft 11in`) and metric (`178 cm`, `1.78 m`).
 */
export function parseHeightInches(heightText?: string | null): number | null {
  const raw = (heightText || '').trim()
  if (!raw) return null

  // 5'10" or 5' 10 or 5’10”
  const ftInTick = raw.match(/\b([3-7])\s*['’]\s*(\d{1,2})?\s*(?:["”]|in(?:ch(?:es)?)?)?\b/i)
  if (ftInTick) {
    const feet = Number(ftInTick[1])
    const inches = ftInTick[2] ? Number(ftInTick[2]) : 0
    if (Number.isFinite(feet) && Number.isFinite(inches) && inches >= 0 && inches < 12) {
      const total = feet * 12 + inches
      return total >= 36 && total <= 96 ? total : null
    }
  }

  // 5 ft 10 in / 6 feet / 5.8 ft
  const ftWords = raw.match(
    /\b(\d+(?:\.\d+)?)\s*(?:ft|feet|foot)\b(?:\s*(\d{1,2})\s*(?:in(?:ch(?:es)?)?)?)?/i
  )
  if (ftWords) {
    const feet = Number(ftWords[1])
    const extraIn = ftWords[2] ? Number(ftWords[2]) : 0
    if (Number.isFinite(feet) && Number.isFinite(extraIn)) {
      const total = Math.round(feet * 12 + extraIn)
      return total >= 36 && total <= 96 ? total : null
    }
  }

  // 178 cm
  const cmMatch = raw.match(/\b(1\d{2}|2[0-3]\d)\s*cm\b/i)
  if (cmMatch) {
    const total = Math.round(Number(cmMatch[1]) / 2.54)
    return total >= 36 && total <= 96 ? total : null
  }

  // 1.78 m
  const meterMatch = raw.match(/\b([12]\.\d{1,2})\s*m(?:eters?|etres?)?\b/i)
  if (meterMatch) {
    const total = Math.round((Number(meterMatch[1]) * 100) / 2.54)
    return total >= 36 && total <= 96 ? total : null
  }

  return null
}

function describeFeetRelative(feet: number): string {
  const rounded = Math.round(feet * 2) / 2
  if (rounded <= 0.75) return 'roughly half a foot'
  if (rounded <= 1.25) return 'roughly one foot'
  if (rounded <= 1.75) return 'roughly one and a half feet'
  if (rounded <= 2.25) return 'roughly two feet'
  if (rounded <= 3.25) return 'roughly three feet'
  if (rounded <= 4.5) return 'at least four feet'
  return `roughly ${Math.round(rounded)} feet`
}

export interface ArchitecturalProportionalLockInput {
  scale: LocationCanonicalScale
  hasDoor: boolean
  isExterior: boolean
  shotType?: string | null
  hasCharacters?: boolean
  explicitCeiling?: boolean
  explicitDoor?: boolean
  fixtureHeights?: string
}

/**
 * Convert architectural scale into relative visual ratios & frame-height occupancy %.
 * Never invents doors when absent and never cites SVG margin ticks.
 */
export function formatArchitecturalProportionalLock(
  input: ArchitecturalProportionalLockInput
): string {
  const {
    scale,
    hasDoor,
    isExterior,
    shotType,
    hasCharacters = true,
    fixtureHeights,
  } = input

  const parts: string[] = []
  const isWide = isWideOrFullBodyShotType(shotType)
  const isEst = isExtremeOrEstablishingWide(shotType)

  if (isWide && hasCharacters) {
    parts.push(
      isEst
        ? 'full-body standing figure(s) occupy roughly 25%–35% of the vertical frame height (never enlarging characters to hero foreground prominence)'
        : 'full-body standing figure(s) occupy roughly 40%–55% of the vertical frame height with generous architectural headroom and floor visible beneath shoes'
    )
  }

  if (isExterior) {
    parts.push(
      `preserve true environmental scale from the location plate relative to full-body adult figures (~${Math.round(scale.figureHeightFt)}ft); never shrink surrounding terrain or structures around characters`
    )
    return parts.join('; ')
  }

  if (hasDoor) {
    const headClearance = Math.max(0.5, scale.doorHeightFt - scale.figureHeightFt)
    const headerToCeiling = Math.max(1, scale.ceilingHeightFt - scale.doorHeightFt)
    parts.push(
      `a standing adult's head clears the top of the doorframe (~${formatShortFt(scale.doorHeightFt)}ft) by ${describeFeetRelative(headClearance)} and shoulders span roughly half the doorway's width`
    )
    parts.push(
      `the ceiling (~${formatShortFt(scale.ceilingHeightFt)}ft) rises ${describeFeetRelative(headerToCeiling)} above the door header, leaving clear empty wall space above the frame`
    )
  } else {
    const ratioPct = Math.round((scale.figureHeightFt / Math.max(scale.ceilingHeightFt, 7)) * 100)
    const occupancyPhrase =
      ratioPct <= 50
        ? 'less than half of floor-to-ceiling height, leaving expansive empty wall space overhead'
        : ratioPct <= 65
          ? 'roughly half to three-fifths of floor-to-ceiling height with generous wall clearance overhead'
          : 'roughly two-thirds of floor-to-ceiling height with clear headroom beneath the ceiling'
    parts.push(
      `a standing adult spans ${occupancyPhrase} (~${formatShortFt(scale.ceilingHeightFt)}ft ceiling); never compress ceilings down toward the head and never invent doors absent from the plate`
    )
  }

  if (fixtureHeights?.trim()) {
    parts.push(`keep mounted fixtures accurately placed (${fixtureHeights.trim()})`)
  }

  parts.push('never shrink architecture to fill the frame')
  return parts.join('; ')
}

function formatShortFt(n: number): string {
  return Number.isInteger(n) ? `${n}` : n.toFixed(1)
}

export interface RelativeHeightCharacter {
  token: string
  name?: string
  height?: string | null
}

/**
 * Emit pairwise character-to-character visual height ratios when 2+ characters
 * with parseable heights appear in the same frame.
 */
export function formatMultiCharacterHeightLock(
  characters: RelativeHeightCharacter[]
): string | undefined {
  const parsed = characters
    .map((c) => {
      const inches = parseHeightInches(c.height)
      if (inches == null) return null
      const label = c.name?.trim() ? `${c.token} (${c.name.trim()})` : c.token
      return { label, inches }
    })
    .filter((entry): entry is { label: string; inches: number } => entry !== null)

  if (parsed.length < 2) return undefined

  const sorted = [...parsed].sort((a, b) => b.inches - a.inches)
  const tallest = sorted[0]
  const shortest = sorted[sorted.length - 1]
  const cues: string[] = []

  const describePair = (taller: { label: string; inches: number }, shorter: { label: string; inches: number }) => {
    const diff = taller.inches - shorter.inches
    if (diff >= 8) {
      return `${taller.label} stands a full head taller than ${shorter.label}, whose eyes sit roughly level with ${taller.label}'s collarbone`
    }
    if (diff >= 4) {
      return `${taller.label} stands half a head taller than ${shorter.label}, whose eyes sit near ${taller.label}'s chin/jawline`
    }
    return `${taller.label} and ${shorter.label} stand at nearly matching eye level`
  }

  cues.push(describePair(tallest, shortest))
  if (sorted.length >= 3) {
    const middle = sorted[1]
    if (tallest.inches - middle.inches >= 4) {
      cues.push(describePair(tallest, middle))
    } else if (middle.inches - shortest.inches >= 4) {
      cues.push(describePair(middle, shortest))
    }
  }

  return `Relative cast heights: ${cues.join('; ')}.`
}

/**
 * Translate prop names/descriptions/dimensions into body-relative visual scale landmarks.
 */
export function formatBodyRelativePropAnchor(
  description?: string | null,
  name?: string | null,
  dimensions?: string | null
): string | undefined {
  const combined = [name, description, dimensions].filter(Boolean).join(' ').toLowerCase()
  if (!combined.trim()) return undefined

  if (/\b(?:floor\s+lamp|standing\s+lamp|coat\s+rack|hat\s+stand)\b/.test(combined)) {
    return 'stands roughly a head taller than a standing adult'
  }
  if (/\b(?:suitcase|luggage|valise|briefcase|duffel|satchel|backpack|carry[- ]?on)\b/.test(combined)) {
    return 'reaches roughly mid-shin to knee height beside a standing leg'
  }
  if (/\b(?:side\s+table|end\s+table|nightstand|desk|workbench|work\s+bench|counter|countertop|console\s+table|dining\s+table|table)\b/.test(combined)) {
    return 'sits at roughly waist/hip height beside a standing adult'
  }
  if (/\b(?:chair|stool|armchair|ottoman|bench)\b/.test(combined)) {
    return 'seat sits at roughly knee height relative to a standing adult'
  }
  if (/\b(?:lantern|flashlight|torch|phone|smartphone|compass|keys?|badge|watch|notebook|journal|diary|mug|cup|glass|bottle|dagger|knife|pistol|vial|syringe|letter|envelope|pen|locket|ring)\b/.test(combined)) {
    return 'palm-to-hand sized relative to the character’s fingers and grip'
  }

  // Fallback on parsed numeric inches if no landmark noun matched
  const dimMatch = (dimensions || description || '').match(/(\d+(?:\.\d+)?)\s*[- ]?(?:inches?|in\.?|["”])/i)
  if (dimMatch) {
    const inches = Number(dimMatch[1])
    if (Number.isFinite(inches)) {
      if (inches <= 8) return 'palm-to-hand sized relative to the character’s hand'
      if (inches <= 16) return 'roughly forearm-sized relative to the character'
      if (inches <= 28) return 'reaches roughly mid-shin to knee height beside a standing leg'
      if (inches <= 40) return 'sits at roughly waist height beside a standing adult'
      if (inches >= 65 && inches <= 85) return 'stands roughly as tall as or slightly taller than a standing adult'
    }
  }

  return undefined
}

/**
 * Build rectilinear wide-shot lens physics & deep-focus depth-plane directives,
 * while honoring explicit director camera-angle or shallow-DOF overrides.
 */
export function buildWideShotCameraPhysicsLines(options: {
  shotType?: string | null
  actionFraming?: string | null
  cameraAngle?: string | null
}): string[] {
  if (!isWideOrFullBodyShotType(options.shotType, options.actionFraming)) {
    return []
  }
  const combined = [options.cameraAngle, options.shotType, options.actionFraming]
    .filter(Boolean)
    .join(' ')

  const lines: string[] = []
  if (EXPLICIT_DRAMATIC_ANGLE_RE.test(combined)) {
    lines.push(
      'Wide-shot lens physics: 24mm–28mm rectilinear wide lens preserving straight architectural geometry (zero fisheye barrel distortion) at the directed camera angle.'
    )
  } else {
    lines.push(
      'Wide-shot lens physics: 24mm–28mm rectilinear architectural lens, eye-level camera at ~5 feet, locked level horizon, straight vertical walls and doorframes (zero fisheye barrel distortion).'
    )
  }

  if (!EXPLICIT_SHALLOW_DOF_RE.test(combined)) {
    lines.push(
      'Depth planes: deep depth of field keeping foreground surfaces, midground full-body subjects, and distant architectural background walls simultaneously crisp (no telephoto background compression).'
    )
  }

  return lines
}

/**
 * Wide-shot video camera stability guard preventing room "breathing", doorway
 * warping, or floating feet during Omni / Veo clip synthesis.
 */
export function buildWideShotVideoStabilityClause(options: {
  shotType?: string | null
  cameraMovement?: string | null
  actionText?: string | null
  isKineticAction?: boolean
  hasCharacters?: boolean
}): string | undefined {
  if (options.isKineticAction) return undefined
  if (!isWideOrFullBodyShotType(options.shotType, options.actionText)) return undefined

  const rawMove = (options.cameraMovement || '').trim()
  const floorNote =
    options.hasCharacters === false
      ? ''
      : ' Keep standing and walking feet firmly planted on the floor plane with consistent contact shadows throughout the clip.'

  if (!rawMove) {
    return `Wide-shot stability: locked-off static tripod shot at eye level with a level horizon; keep straight vertical walls, doorways, and ceiling proportions rigid with zero room breathing or warping.${floorNote}`
  }

  if (CHAOTIC_WIDE_CAMERA_RE.test(rawMove)) {
    return `Wide-shot stability: use a slow, steady linear lateral tracking move with a locked level horizon (avoid rapid orbits, crane sweeps, or lens warping) so doorways, walls, and ceiling heights remain geometrically rigid.${floorNote}`
  }

  if (LINEAR_CAMERA_MOVE_RE.test(rawMove)) {
    return `Wide-shot stability: maintain a locked level horizon and rigid straight vertical walls, doorways, and ceiling proportions throughout the linear camera move with zero room breathing.${floorNote}`
  }

  return `Wide-shot stability: keep camera motion minimal and linear with a locked level horizon so architectural proportions remain rigid.${floorNote}`
}

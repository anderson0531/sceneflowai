/**
 * Reduce video direction to something a single still can hold.
 *
 * Scene direction is authored for coverage, then copied onto every beat, so a
 * frame request arrives asking for things a photograph cannot be. A beat shipped
 * `Two-Shot, Dynamic, shifting from high-angle dominance to low-angle
 * vulnerability` alongside the prompt's own "No camera motion." line, and a
 * film-wide `Macro (100mm) for extreme detail on the needle and ash` on a
 * two-shot of two people in a tunnel (production 2026-09-12). The model has to
 * pick a winner, and nothing in the request says which.
 *
 * Normalizing here fixes every stored project on its next generation, with no
 * migration and no change to how direction is authored.
 */

/** Motion the camera does over time, which a frozen instant cannot show. */
const CAMERA_MOTION_SOURCE =
  /\b(?:dynamic|dynamically|dynamism|kinetic|moving|movement|motion|dolly(?:ing|s)?|dollies|pan(?:ning|s)?|tilt(?:ing|s)?|track(?:ing|s)?|truck(?:ing)?|zoom(?:ing|s)?|push(?:ing)?[- ]?in|pull(?:ing)?[- ]?(?:out|back)|crane|craning|jib|steadicam|hand[- ]?held|whip|swish|orbit(?:ing)?|arc(?:ing)?|drift(?:ing)?|sweep(?:ing)?|shak(?:e|ing|y)|rack[- ]focus|slow[- ]motion|follow(?:ing)?|continuous)\b/
  .source

const HAS_CAMERA_MOTION = new RegExp(CAMERA_MOTION_SOURCE, 'i')
const CAMERA_MOTION_TOKENS = new RegExp(CAMERA_MOTION_SOURCE, 'gi')

/** How fast a move went, which is meaningless once the move is gone. */
const MOTION_QUALIFIER_TOKENS =
  /\b(?:slow(?:ly)?|fast|rapid(?:ly)?|quick(?:ly)?|gradual(?:ly)?|steady|steadily|smooth(?:ly)?|gentle|gently|sudden(?:ly)?|abrupt(?:ly)?|creeping)\b/gi

/** A move stated as a start and an end. The end is the frame that exists. */
const TRANSITION_PATTERNS: RegExp[] = [
  /\b(?:shift(?:ing|s)?|mov(?:ing|es)?|transition(?:ing|s)?|travel(?:l?ing|s)?|ris(?:ing|es)?|fall(?:ing|s)?|tilt(?:ing|s)?|push(?:ing|es)?|pull(?:ing|s)?|cran(?:ing|es)?|drift(?:ing|s)?|go(?:ing|es)?|swing(?:ing|s)?)\s+from\s+.+?\s+(?:to|into|toward|towards)\s+(.+)$/i,
  /^\s*from\s+.+?\s+(?:to|into|toward|towards)\s+(.+)$/i,
]

/** Words that make a phrase a camera angle rather than a mood. */
const ANGLE_KEYWORD =
  /\b(?:high|low|eye|overhead|worm|bird|dutch|canted|oblique|top|ground|shoulder|hip|knee|waist|chest|profile|frontal|rear|side|three[- ]quarter|over[- ]the[- ]shoulder|level|angle)\b/i

/**
 * Canonical angle for a phrase that carries emotive freight. Direction writes
 * "low-angle vulnerability" and the frame only needs "low angle"; the emotion
 * is already directed by the beat's expression cue.
 */
const ANGLE_CANONICAL: Array<[RegExp, string]> = [
  [/\bworm'?s[- ]eye\b/i, "worm's-eye angle"],
  [/\bbird'?s[- ]eye\b/i, "bird's-eye angle"],
  [/\btop[- ]down\b/i, 'top-down angle'],
  [/\boverhead\b/i, 'overhead angle'],
  [/\bover[- ]the[- ]shoulder\b/i, 'over-the-shoulder angle'],
  [/\b(?:dutch|canted|oblique)\b/i, 'Dutch angle'],
  [/\beye[- ]level\b/i, 'eye-level angle'],
  [/\bground[- ]level\b/i, 'ground-level angle'],
  [/\bshoulder[- ]level\b/i, 'shoulder-level angle'],
  [/\bhip[- ]level\b/i, 'hip-level angle'],
  [/\bthree[- ]quarter\b/i, 'three-quarter angle'],
  [/\bhigh\b/i, 'high angle'],
  [/\blow\b/i, 'low angle'],
  [/\bprofile\b/i, 'profile angle'],
  [/\bfrontal\b/i, 'frontal angle'],
]

/** Shots that are pointed at one small thing, so a detail lens belongs on them. */
const DETAIL_SHOT_PATTERN =
  /\b(?:macro|insert|detail|extreme[- ]close|extreme[- ]cu|close[- ]?up|closeup|\becu\b|\bcu\b)\b/i

/**
 * Limb/object inserts where full-body anatomy fights the frame.
 * A face Close-Up is a detail shot for location bokeh, but it still needs a head.
 */
const INSERT_OR_ECU_PATTERN =
  /\b(?:macro|insert|extreme[- ]close|extreme[- ]cu|\becu\b|probe lens)\b/i

/** Lens families that can only resolve one small subject. */
const DETAIL_LENS_PATTERN = /\b(?:macro|probe lens|microscop\w*|extreme[- ]detail)\b/i

function tidy(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*,+/g, ', ')
    .replace(/^[\s,;:.–—-]+/, '')
    .replace(/[\s,;:.–—-]+$/, '')
    .trim()
}

function reduceTransitionToEndState(value: string): string {
  for (const pattern of TRANSITION_PATTERNS) {
    const match = value.match(pattern)
    if (match?.[1]) return tidy(match[1])
  }

  // `X to Y` or `X then Y` with no verb naming the move. Only a reduction when
  // both halves read as framing, so "close to the ground" survives intact.
  const bare = value.match(/^(.+?)\s+(?:to|then)\s+(.+)$/i)
  if (bare && ANGLE_KEYWORD.test(bare[1]) && ANGLE_KEYWORD.test(bare[2])) {
    return tidy(bare[2])
  }

  return value
}

function stripCameraMotion(value: string): string {
  if (!HAS_CAMERA_MOTION.test(value)) return tidy(value)
  // The speed of a move goes with the move. Only dropped alongside one, so a
  // shot scale that is genuinely "gentle" keeps its word.
  return tidy(value.replace(CAMERA_MOTION_TOKENS, ' ').replace(MOTION_QUALIFIER_TOKENS, ' '))
}

/** Hyphens and case are authoring style, not meaning: "Low-Angle" is "low angle". */
function comparable(value: string): string {
  return value.toLowerCase().replace(/[-\s]+/g, ' ')
}

function sameWording(a: string, b: string): boolean {
  return comparable(a) === comparable(b)
}

/**
 * True when the field described a camera move a still cannot hold.
 *
 * Canonicalizing "Eye-Level" → "eye-level angle" is not a move — the warn that
 * cites this helper must stay silent for that case (production 2026-09-21).
 */
export function stillFramingDescribesCameraMove(value: string): boolean {
  const raw = tidy(value)
  if (!raw) return false
  if (HAS_CAMERA_MOTION.test(raw)) return true
  if (TRANSITION_PATTERNS.some((pattern) => pattern.test(raw))) return true
  const bare = raw.match(/^(.+?)\s+(?:to|then)\s+(.+)$/i)
  return Boolean(bare && ANGLE_KEYWORD.test(bare[1]) && ANGLE_KEYWORD.test(bare[2]))
}

/**
 * One camera angle a photograph can be taken from, or nothing when the field
 * held only motion and mood.
 */
export function normalizeStillCameraAngle(cameraAngle?: string | null): string {
  const raw = tidy(cameraAngle ?? '')
  if (!raw) return ''

  const reduced = reduceTransitionToEndState(raw)
  for (const [pattern, canonical] of ANGLE_CANONICAL) {
    if (pattern.test(reduced)) return canonical
  }

  const stripped = stripCameraMotion(reduced)
  return ANGLE_KEYWORD.test(stripped) || stripped.split(' ').length <= 3 ? stripped : ''
}

/** Shot scale with any camera move stripped off it. */
export function normalizeStillShotType(shotType?: string | null): string {
  const raw = tidy(shotType ?? '')
  if (!raw) return ''
  return stripCameraMotion(reduceTransitionToEndState(raw))
}

/** Travel or impact — the movement into a position, rather than the position. */
const BALLISTIC_VERB =
  /\b(?:impact(?:s|ed|ing)?|hit(?:s|ting)?|strik(?:e|es|ing)|struck|slam(?:s|med|ming)?|crash(?:es|ed|ing)?|tumbl(?:e|es|ed|ing)|roll(?:s|ed|ing)?|fall(?:s|ing)?|fell|drop(?:s|ped|ping)?|lung(?:e|es|ed|ing)|leap(?:s|ed|ing)?|div(?:e|es|ed|ing)|hurl(?:s|ed|ing)?|hurtl(?:e|es|ed|ing)|fling(?:s|ing)?|flung|stagger(?:s|ed|ing)?|stumbl(?:e|es|ed|ing)|swing(?:s|ing)?|swung|spin(?:s|ning)?|spun|whirl(?:s|ed|ing)?|burst(?:s|ing)?|scrambl(?:e|es|ed|ing)|charg(?:e|es|ed|ing)|rush(?:es|ed|ing)?)\b/i

/**
 * Prepositions that land a body or object somewhere, which is what makes a
 * clause a pose rather than a move. Bare prepositions need a determiner after
 * them so "out of the fog" and "in time" do not read as a landing place.
 */
const SETTLED_STATE =
  /\b(?:into|onto|against|atop|beneath|underneath)\b|\b(?:on|across|over|under|around|beside|behind|between|in)\s+(?:the|a|an|his|her|their|its|one)\b/i

/**
 * Subject a clause opens on: a reference token, a pronoun, or a run of
 * capitalized words, and any number of those joined by "and". Full names have
 * to survive whole — "Piper Hayes" reduced to "Piper" loses the binding that
 * `replaceLibraryNamesWithTokens` needs to find later.
 */
const SUBJECT_TERM =
  "(?:person \\[\\d+\\]|prop \\[\\d+\\]|she|he|they|it|[A-Z][\\w'’-]*(?:\\s+[A-Z][\\w'’-]*)*)"
const CLAUSE_SUBJECT = new RegExp(
  `^(${SUBJECT_TERM}(?:\\s+and\\s+${SUBJECT_TERM})*)\\s+\\S`
)

/**
 * Split action prose into the clauses that each name a position.
 *
 * Commas separate the stages of a move. Within the last stage, `and` chains
 * more of them ("tumbling out of the fog and curling into a ball") — but an
 * `and` in the opening clause usually joins two subjects, so only the final
 * comma segment is split that way.
 */
function splitActionClauses(text: string): string[] {
  const segments = text
    .split(',')
    .map((segment) => segment.trim())
    .filter(Boolean)
  if (segments.length === 0) return []

  const head = segments.slice(0, -1)
  const tail = segments[segments.length - 1]
  return [...head, ...tail.split(/\s+and\s+/i).map((part) => part.trim())].filter(Boolean)
}

/**
 * Reduce staged action to the one position the frame holds.
 *
 * Beat direction is authored as choreography — `person [1] impacts the floor,
 * tumbling out of the fog and curling into a defensive fetal position` — and an
 * image model handed three successive positions for one exposure renders them
 * superimposed: a body off the floor with a spare arm (production 2026-09-12).
 * `normalizeStillFraming` already does this for the camera; the body needs the
 * same treatment, because the frozen moment is the only instant that exists.
 *
 * Only a reduction when the prose actually stages a move: something earlier has
 * to be travel or impact toward a later landing place, and the subject has to
 * be identifiable. Anything else is returned untouched, so blocking that was
 * already one held position keeps its exact wording. Verb tense is left alone —
 * the surviving participle is labeled as a position by its facet, and guessing
 * past forms ("taking" to "taked") would corrupt more than it fixed.
 */
export function reduceActionToSingleInstant(value?: string | null): string {
  const raw = (value ?? '').trim()
  if (!raw) return ''

  const terminator = raw.match(/[.!?]$/)?.[0] ?? ''
  // Camera from→to reduction does not belong on blocking or prop handling.
  // `pulls the cylinder from under her coat to her chest` was collapsing to
  // `her chest with both hands` because `chest` is also an angle keyword.
  const reduced = raw.replace(/[.!?\s]+$/, '')
  const restore = (text: string) => `${text}${terminator}`

  const clauses = splitActionClauses(reduced)
  if (clauses.length < 2) return restore(reduced)

  let landing = -1
  for (let i = clauses.length - 1; i > 0; i -= 1) {
    if (SETTLED_STATE.test(clauses[i])) {
      landing = i
      break
    }
  }
  if (landing < 1) return restore(reduced)

  const travels = clauses.slice(0, landing).some((clause) => BALLISTIC_VERB.test(clause))
  if (!travels) return restore(reduced)

  const subject = clauses[0].match(CLAUSE_SUBJECT)?.[1]
  if (!subject) return restore(reduced)

  const terminal = clauses[landing]
  const pose = terminal.startsWith(subject) ? terminal : `${subject} ${terminal}`
  return restore(tidy(pose))
}

export interface NormalizedStillFraming {
  /** Shot clause to lead Action/Framing with, e.g. `Two-Shot, low angle`. */
  shot: string
  /** Values that were rewritten, so the bad direction data stays visible. */
  rewrites: Array<{ field: 'shotType' | 'cameraAngle'; from: string; to: string }>
}

export function normalizeStillFraming(
  shotType?: string | null,
  cameraAngle?: string | null
): NormalizedStillFraming {
  const rewrites: NormalizedStillFraming['rewrites'] = []

  const rawShot = tidy(shotType ?? '')
  const rawAngle = tidy(cameraAngle ?? '')
  const shot = normalizeStillShotType(rawShot)
  const angle = normalizeStillCameraAngle(rawAngle)

  if (rawShot && !sameWording(shot, rawShot) && stillFramingDescribesCameraMove(rawShot)) {
    rewrites.push({ field: 'shotType', from: rawShot, to: shot })
  }
  if (rawAngle && !sameWording(angle, rawAngle) && stillFramingDescribesCameraMove(rawAngle)) {
    rewrites.push({ field: 'cameraAngle', from: rawAngle, to: angle })
  }

  // A shot scale that already names the angle does not need it twice.
  const parts = [shot, angle].filter(Boolean)
  const deduped = parts.length === 2 && comparable(shot).includes(comparable(angle)) ? [shot] : parts

  return { shot: deduped.join(', '), rewrites }
}

export function isDetailShot(shotType?: string | null): boolean {
  return DETAIL_SHOT_PATTERN.test(shotType ?? '')
}

/** Insert / Extreme Close-Up / Macro — not a face Close-Up. */
export function isInsertOrExtremeCloseUp(shotType?: string | null): boolean {
  return INSERT_OR_ECU_PATTERN.test(shotType ?? '')
}

/**
 * Face Close-Up / MCU: a head in frame. Not an insert, ECU, or macro of a
 * limb or object. Close-Up is a detail shot for location bokeh, but a
 * film-wide macro lens does not belong on it.
 */
export function isFaceCloseUpShot(shotType?: string | null): boolean {
  if (!shotType?.trim()) return false
  if (isInsertOrExtremeCloseUp(shotType)) return false
  return /\b(?:medium[- ]?close[- ]?up|\bmcu\b|close[- ]?up|closeup|\bcu\b)\b/i.test(shotType)
}

/** Two-shot / medium / MCU: the location plate is environment, not a wide subject. */
export function isMediumCoverageLocationShot(shotType?: string | null): boolean {
  return /\b(?:two[-\s]?shot|medium(?:[-\s](?:close[-\s]?up|cu|shot))?|mcu)\b/i.test(
    shotType ?? ''
  )
}

/**
 * Coverage clause at the start of Action/Framing (`Extreme Close-Up, eye-level`).
 * Ignores verbs like "inserts the key" later in the sentence.
 */
export function leadingShotClause(actionFraming?: string | null): string {
  const text = (actionFraming ?? '').replace(/^\s*Action\/Framing:\s*/i, '').trim()
  if (!text) return ''
  const clause = (text.split(/[.\n]/)[0] ?? '').trim()
  if (!clause) return ''
  if (isInsertOrExtremeCloseUp(clause) || isDetailShot(clause)) return clause
  if (
    clause.length <= 80 &&
    /\b(?:shot|close-?up|closeup|ecu|cu|insert|macro|wide|establishing)\b/i.test(clause)
  ) {
    return clause
  }
  return ''
}

export interface StillShotClass {
  /** Best available shot phrase for TASK/legend (field, then leading Action clause). */
  shotHint: string
  isDetail: boolean
  isInsertOrEcu: boolean
}

/**
 * Shot class for TASK/legend. Action/Framing "Extreme Close-Up" wins over a
 * stale request default of "medium shot".
 */
export function resolveStillShotClass(
  shotType?: string | null,
  actionFraming?: string | null
): StillShotClass {
  const field = shotType ?? ''
  const lead = leadingShotClause(actionFraming)
  const insertLead = isInsertOrExtremeCloseUp(lead)
  const detailLead = isDetailShot(lead)
  return {
    shotHint: insertLead || detailLead ? lead || field : field || lead,
    isInsertOrEcu: isInsertOrExtremeCloseUp(field) || insertLead,
    isDetail: isDetailShot(field) || detailLead,
  }
}

/** Overlay > beat direction > request > Action/Framing clause > kind fallback. */
export function resolveEffectiveStillShotType(args: {
  overlayShotType?: string | null
  beatShotType?: string | null
  requestShotType?: string | null
  actionFraming?: string | null
  kindFallback?: string | null
}): string {
  const overlay = args.overlayShotType?.trim() || ''
  const beat = args.beatShotType?.trim() || ''
  const request = args.requestShotType?.trim() || ''
  const lead = leadingShotClause(args.actionFraming)
  return overlay || beat || request || lead || args.kindFallback?.trim() || ''
}

/**
 * Drop the subject a lens note names.
 *
 * `lensChoice` is authored per scene and then promoted to the film's lens
 * family, so one scene's "for extreme detail on the needle and ash" ends up
 * describing beats with no needle and no ash in them. Short purpose clauses
 * ("for depth", "for compression") describe the lens rather than a subject and
 * are kept.
 */
function balanceTrailingParens(candidate: string, original: string): string {
  const origOpen = (original.match(/\(/g) ?? []).length
  const origClose = (original.match(/\)/g) ?? []).length
  if (origOpen !== origClose) return candidate
  const open = (candidate.match(/\(/g) ?? []).length
  const close = (candidate.match(/\)/g) ?? []).length
  return open > close ? `${candidate}${')'.repeat(open - close)}` : candidate
}

export function stripLensSubjectNote(lensAndFormat?: string | null): string {
  const raw = tidy(lensAndFormat ?? '')
  if (!raw) return ''

  return raw
    .split(';')
    .map((clause) => {
      const match = clause.match(/^(.*?)\s+\bfor\b\s+(.+)$/i)
      if (!match) return tidy(clause)
      const head = tidy(match[1])
      const purpose = tidy(match[2])
      if (!head) return tidy(clause)
      const namesASubject = / \bon\b /i.test(` ${purpose} `) || purpose.split(' ').length > 3
      return namesASubject ? balanceTrailingParens(head, clause) : tidy(clause)
    })
    .filter(Boolean)
    .join('; ')
}

/**
 * Remove a detail-lens clause from a shot that cannot hold one. A macro lens
 * does not frame two people in a tunnel, and asking for both leaves the model
 * to decide which instruction to honor.
 *
 * Face Close-Up is a detail shot for location bokeh, but a film-wide Macro
 * 100mm (authored for inserts) turns the CU into a macro of the nearest prop.
 * Keep Macro/probe only on insert / ECU, or when the beat states no shot scale.
 */
export function suppressDetailLensForShot(
  lensAndFormat?: string | null,
  shotType?: string | null
): string {
  const raw = tidy(lensAndFormat ?? '')
  if (!raw) return ''
  if (!shotType?.trim() || isInsertOrExtremeCloseUp(shotType)) return raw

  const kept = raw
    .split(';')
    .map((clause) => tidy(clause))
    .filter((clause) => clause && !DETAIL_LENS_PATTERN.test(clause))

  return kept.join('; ')
}

/** Lens family for a still: no named subject, and no detail lens on a wide shot. */
export function normalizeStillLens(
  lensAndFormat?: string | null,
  shotType?: string | null
): string {
  return suppressDetailLensForShot(stripLensSubjectNote(lensAndFormat), shotType)
}

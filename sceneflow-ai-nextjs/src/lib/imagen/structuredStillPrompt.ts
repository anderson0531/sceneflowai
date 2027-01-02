/**
 * Code-owned structured still prompt for beat/animatic frames.
 *
 * Planner and intelligence supply Action/Framing (and maybe style).
 * This module binds attached library images to person/prop/location tokens
 * and emits consistent section headers so Vertex does not get a run-on blob.
 */

import {
  BEAT_FRAME_CANDID_ACTION_CONSTRAINT,
  BEAT_FRAME_CANDID_ACTION_CONSTRAINT_FACE_CLOSE_UP,
  LEGACY_BEAT_FRAME_CANDID_ACTION_CONSTRAINTS,
  beatFrameCandidActionConstraint,
  formatConsistentWardrobeDescription,
  isWideEstablishingShotType,
} from '@/lib/character/characterReferenceAssembly'
import {
  isDetailShot,
  isFaceCloseUpShot,
  resolveStillShotClass,
  isMediumCoverageLocationShot,
} from '@/lib/imagen/stillFramingNormalize'
import { buildIdentityPromptToken } from '@/lib/imagen/promptOptimizer'
import { extractSamePersonAgeStage } from '@/lib/character/ageStageContinuity'
import { buildIdentityTraitsClause } from '@/lib/imagen/identityTraitsClause'
import {
  mentionsWord,
  propHeadNoun,
  propSignificantWords,
} from '@/lib/script/propNameMatch'
import {
  clusterByObjectName,
  nameMatchesLibrary,
  pickCanonicalObject,
} from '@/lib/vision/objectDuplicateClusters'
import {
  enrichActionFramingWithCastPerformance,
  formatExclusionParagraph,
  recoverLeakedActionFromExclusions,
} from '@/lib/scene/castPerformanceFraming'
import { propScaleClause, formatPropScaleDescriptor } from '@/lib/imagen/propScaleClause'
import {
  formatLocationScaleDescriptor,
  hasExplicitLocationScale,
  locationScaleClause,
  type LocationCanonicalScale,
} from '@/lib/imagen/locationScaleClause'
import {
  buildWideShotCameraPhysicsLines,
  EXPLICIT_FLOOR_GROUNDING_LINE,
  formatMultiCharacterHeightLock,
  isWideOrFullBodyShotType,
  LIGHTING_DIRECTION_HARMONY_LINE,
} from '@/lib/imagen/proportionalScaleLock'
import { LOCATION_VERSION_CONSUMPTION_SUFFIX } from '@/lib/vision/locationReferencePrompts'
import { extractMountedSetFixturePhrases } from '@/lib/vision/mountedSetFixtures'
import {
  extractLocationResidentInstrumentPhrases,
  formatLocationResidentInstrumentDirective,
  isLocationResidentInstrumentName,
  primaryLocationResidentInstrument,
  propPlateIdentifiesInstrument,
} from '@/lib/vision/locationResidentInstruments'
import {
  formatImagesAboveBinding,
  type ReferenceImageBinding,
} from '@/lib/vision/referenceImageBinding'
import { isPhotorealisticArtStyle } from '@/lib/artStyle/globalArtStyle'
import { describeArtStyleAnchor } from '@/lib/vision/artStyle'

export const STILL_SECTION_REFERENCES = '[REFERENCES]'
export const STILL_SECTION_TASK = '[TASK]'
export const STILL_SECTION_STILL = '[STILL]'
export const STILL_SECTION_STYLE = '[STYLE]'
export const STILL_SECTION_EXCLUSIONS = '[EXCLUSIONS]'

export const STILL_PURPOSE_LINE =
  'Cinematic live-action film still of this beat, photographed on 35mm. Unbroken single-camera frame, unified 16:9 cinematic perspective, seamless single-layer optical exposure. Not a video start frame. No camera motion.'

export const STYLIZED_STILL_PURPOSE_LINE =
  'Cinematic stylized film still of this beat in the project Global Art Style. Unbroken single-camera frame, unified 16:9 cinematic perspective, cohesive single-layer artwork. Not a video start frame. No camera motion.'

export const STILL_WIDE_SPATIAL_LINE =
  'Continuous wide shot — one unified 16:9 cinematic perspective.'

/**
 * Earlier purpose/task wordings that still live on stored beat prompts.
 *
 * Assembly re-emits the current lines; parse has to strip the literals a
 * previous build wrote, or "Frozen animatic" leaks back into Action/Framing
 * and fights the photoreal style block all over again.
 */
export const LEGACY_STILL_PURPOSE_LINES = [
  'Frozen animatic film still of this beat. Not a video start frame. No camera motion.',
  'Cinematic live-action film still of this beat, photographed on 35mm. Not a video start frame. No camera motion.',
  'Cinematic live-action film still of this beat, photographed on 35mm. Unbroken single-camera frame, unified 16:9 cinematic perspective. Not a video start frame. No camera motion.',
] as const

export const LEGACY_STILL_TASK_LINES = [
  'Each subject has one head, two arms and two legs, each in exactly one position. Never duplicate, blur, streak or repeat a limb to imply movement.',
  'Produce one photograph of a single instant — a 1/500s exposure, everything in it simultaneous.',
  'Choose the most legible instant of the described action and render only that instant: the settled pose a viewer reads the whole action from, not the movement that produced it.',
  'Every person in frame must match the exact 1:1 facial structure, skin tone, hair, and likeness of their attached reference image — never substitute a celebrity, famous actor, or public-figure lookalike.',
  'The visible face and upper body match the IDENTITY plate — same bone structure, skin, and hair. Do not invent a different face.',
] as const

/**
 * The job, stated before the content it applies to.
 *
 * Positive framing for one crisp 1/500s exposure capturing the decisive,
 * visually engaging peak instant of the shot — avoiding superimposed multi-
 * position motion ghosts while keeping the action dynamic and expressive.
 */
export const STILL_TASK_INSTANT_LINES = [
  'Produce one photograph of a single instant — a crisp 1/500s exposure, everything in it simultaneous.',
  'Stage the decisive, visually engaging peak moment of the described action with natural weight, dynamic tension, and clear storytelling readability.',
] as const

export const STYLIZED_STILL_TASK_INSTANT_LINE_0 =
  'Produce one still frame of a single instant — everything in it simultaneous.'

export const STILL_TASK_FULL_BODY_LINES = [
  'Each subject has one head, two arms and two legs, each in exactly one settled pose, with anatomically distinct silhouettes.',
  'A body in contact with a surface rests on it with its full weight, in contact along its length, with a matching contact shadow.',
] as const

/**
 * Face Close-Up occupancy. Full-body TASK lines pull the camera back toward
 * the standing figure on the identity/wardrobe card (production 2026-09-18,
 * Gideon CU with chin tucked). Visible head, shoulders, and hands only.
 *
 * Use these when the identity plate may still be a leftover PiP / character card.
 */
export const STILL_TASK_FACE_CLOSE_UP_LINES = [
  'The visible face and upper body match the identity reference — same bone structure, skin, and hair from the face close-up in that photo. Do not copy a standing figure from the identity card.',
  'Visible hands keep one settled pose. Do not pull back to a standing full-length figure from the wardrobe or identity card.',
] as const

/**
 * Face Close-Up when identity is a dedicated headshot (9:16 / 1:1), not a card.
 * "Do not copy a standing figure from the identity card" taught Pro to ignore
 * the identity plate and invent a face (production 2026-09-21, Gideon CU).
 */
export const STILL_TASK_FACE_CLOSE_UP_IDENTITY_PLATE_LINES = [
  'The visible face and upper body match the identity image — same bone structure, skin, and hair. Do not invent a different face.',
  'Visible hands keep one settled pose. Do not pull back to a standing full-length figure.',
] as const

export const STILL_TASK_INSERT_FRAMING_LINE =
  'Tight macro framing; only the specified limb/hand enters the composition.'

export const STILL_TASK_OBJECT_INSERT_LINE =
  'Tight macro framing of the named instrument or surface; no people enter the composition.'

export const STILL_TASK_TOKEN_LINE =
  `Every token listed in ${STILL_SECTION_REFERENCES} appears in this frame and matches its reference image.`

export const STILL_TASK_PERSON_PROP_TOKEN_LINE =
  `Every person and prop token listed in ${STILL_SECTION_REFERENCES} appears in this frame and matches its reference image.`

/** Compact Pro TASK lead — descriptors already sit on the interleaved plates. */
export const STILL_TASK_PRO_LEAD = 'Generate a cinematic 35mm live-action still.'

export const STYLIZED_STILL_TASK_PRO_LEAD =
  'Generate a cinematic stylized still in the project Global Art Style.'

export const STILL_TASK_PAIRED_TOKEN_LINE =
  'Every person, prop, and location token in this task appears in this frame and matches its paired reference image.'

export const STILL_TASK_PAIRED_PERSON_PROP_TOKEN_LINE =
  'Every person and prop token in this task appears in this frame and matches its paired reference image.'

export const STILL_TASK_LOCATION_BOKEH_LINE =
  'Location is ambient lighting and color in shallow-focus background bokeh, not a second subject.'

export const STILL_TASK_LOCATION_NEARFIELD_LINE =
  'Match the location reference for near-field materials and the mounting surface around the subject. Do not pull back to a wide establishing shot of the whole room.'

export const STILL_TASK_LOCATION_ENVIRONMENT_LINE =
  'Location is the surrounding environment — match architecture, palette, and lighting from the plate. Do not copy the plate as an extreme-wide establishing shot or empty room.'

export const STILL_TASK_MOUNTED_FIXTURE_LINE =
  'Built-in hardware named in the action is already mounted on the location plate. Use that instance in its plate position. Do not invent a second copy in the foreground.'

export const STILL_TASK_PROP_TOKEN_LINE =
  `Every prop token listed in ${STILL_SECTION_REFERENCES} appears in this frame and matches its reference image.`

export const STILL_TASK_PAIRED_PROP_TOKEN_LINE =
  'Every prop token in this task appears in this frame and matches its paired reference image.'

export const STILL_TASK_PROP_SCALE_LINE =
  'Held props keep the physical size described in [REFERENCES] relative to the character; do not enlarge a library-prop still to fill the frame.'

export const STILL_TASK_PAIRED_PROP_SCALE_LINE =
  'Held props keep their described physical size relative to the character; do not enlarge a library-prop still to fill the frame.'

/**
 * Pro interleaved plates: occupancy says every token is in the frame; this
 * line says those looks come from the attached plates, not invention.
 * Affirmative and HUD-free — `[REFERENCES]` / send-index labels typeset onto
 * the still (production 2026-09-18).
 */
export const STILL_TASK_PAIRED_PLATES_MANDATORY_LINE =
  'The attached reference plates are required source material. Each person, prop, and location takes appearance from its paired plate.'

/** HUD-free Pro identity lock — aligned with per-image caption and lead wording. */
export const PAIRED_IDENTITY_LANDMARK_PREFIX = 'must match the identity image'
export const PAIRED_COMPOSITE_LANDMARK_PREFIX = 'must match the identity and wardrobe image'

export const PAIRED_IDENTITY_NON_CELEBRITY_LOCK =
  'exact 1:1 craniofacial bone structure, eye spacing, nose bridge, jawline, and unique non-celebrity likeness from the reference pixels (never cast or drift to a celebrity or famous actor lookalike)'

export const STILL_TASK_CHARACTER_LIKENESS_LOCK_LINE =
  'Every person in frame is the specific original non-celebrity individual from their attached reference image — clone exact 1:1 craniofacial bone structure, eye shape and spacing, nose bridge, jawline, and unique facial proportions from the reference pixels, and never substitute a celebrity, famous actor, or public-figure lookalike.'

export function formatPairedIdentityLandmarkLine(
  ref: StillPromptBoundRef,
  shotType?: string | null
): string | undefined {
  if (ref.kind !== 'person') return undefined
  const hasTraits = Boolean(ref.identityTraits?.trim())
  const hasWardrobe = Boolean(ref.wardrobeClause?.trim())
  if (!hasTraits && !hasWardrobe && !ref.isComposite) return undefined
  const named = ref.name?.trim() ? `${ref.token} (${ref.name})` : ref.token
  const plateRef = ref.isComposite
    ? `${PAIRED_COMPOSITE_LANDMARK_PREFIX} of ${ref.token}`
    : `${PAIRED_IDENTITY_LANDMARK_PREFIX} of ${ref.token}`
  let line = hasTraits
    ? `${named} ${plateRef} — portrait landmarks: ${ref.identityTraits!.trim()}`
    : `${named} ${plateRef}`
  if (ref.isComposite) {
    line +=
      '. Extract facial likeness from the primary face close-up and outfit from the inset full-body figure; do not render the character-card layout or wardrobe overlay'
  }
  if (hasWardrobe) {
    const wardrobeLabel =
      !shotType?.trim() || isFaceCloseUpShot(shotType)
        ? 'Garments at the collar and shoulders'
        : 'Wardrobe'
    line += `. ${wardrobeLabel}: ${ref.wardrobeClause!.trim()}`
  }
  return line
}

export function formatProportionalScaleTaskLine(
  refs: StillPromptBoundRef[],
  options?: { emptyCast?: boolean; shotType?: string | null; actionFraming?: string | null }
): string | undefined {
  const people = options?.emptyCast ? [] : refs.filter((ref) => ref.kind === 'person')
  if (people.length === 0) return undefined
  const isWide = isWideOrFullBodyShotType(options?.shotType, options?.actionFraming)
  const parts: string[] = []
  let hasLocationRef = false
  for (const ref of refs) {
    if (ref.kind === 'location') {
      hasLocationRef = true
      if (isWide || hasExplicitLocationScale(ref.description, ref.name, ref.canonicalScale)) {
        const scaleDesc = formatLocationScaleDescriptor(
          ref.description,
          ref.name,
          ref.canonicalScale,
          { hasCharacters: true, shotType: options?.shotType }
        )
        if (scaleDesc) {
          const label = ref.name?.trim() ? `${ref.token} (${ref.name})` : ref.token
          parts.push(`${label}: ${scaleDesc}`)
        }
      }
    } else if (ref.kind === 'prop' && (ref.dimensions?.trim() || isWide)) {
      const scaleDesc = formatPropScaleDescriptor(ref.description, ref.name, ref.dimensions)
      const label = ref.name?.trim() ? `${ref.token} (${ref.name})` : ref.token
      parts.push(`${label}: ${scaleDesc}`)
    }
  }
  const heightLock = formatMultiCharacterHeightLock(
    people.map((p) => ({ token: p.token, name: p.name, height: p.height }))
  )
  if (parts.length === 0 && !heightLock) return undefined
  const segments: string[] = []
  if (parts.length > 0) {
    segments.push(
      `Proportional scale lock: anchor relative spatial proportions between environment, fixtures, props, and standing characters (${parts.join('; ')}) — never enlarge characters to hero dominance or shrink architecture.`
    )
  }
  if (heightLock) {
    segments.push(heightLock)
  }
  if (isWide && hasLocationRef) {
    segments.push(LIGHTING_DIRECTION_HARMONY_LINE)
  }
  return segments.join(' ')
}

export function formatPairedIdentityLandmarkLines(
  refs: StillPromptBoundRef[],
  shotType?: string | null
): string[] {
  return refs
    .map((ref) => formatPairedIdentityLandmarkLine(ref, shotType))
    .filter((line): line is string => Boolean(line))
}

export function faceCloseUpTaskLines(
  refs?: StillPromptBoundRef[],
  refsKnown?: boolean
): readonly string[] {
  const people = refs?.filter((ref) => ref.kind === 'person') ?? []
  const dedicatedHeadshot =
    refsKnown === true && people.length > 0 && people.every((ref) => !ref.isComposite)
  return dedicatedHeadshot
    ? STILL_TASK_FACE_CLOSE_UP_IDENTITY_PLATE_LINES
    : STILL_TASK_FACE_CLOSE_UP_LINES
}

export const STILL_TASK_DETAIL_TOKEN_LINE =
  `${STILL_TASK_PERSON_PROP_TOKEN_LINE} ${STILL_TASK_LOCATION_BOKEH_LINE}`

export const STILL_EMPTY_CAST_LINE = 'No people in frame.'

export type StillOccupancyMode = 'references-section' | 'paired'

export interface StillTaskLineOptions {
  allowTypography?: boolean
  actionFraming?: string | null
  emptyCast?: boolean
  /** When omitted, occupancy is unknown and the generic token line is kept. */
  refs?: StillPromptBoundRef[]
  /**
   * Pro interleaved plates already carry descriptors. Occupancy must not cite
   * a `[REFERENCES]` section that is not in the request.
   */
  occupancyMode?: StillOccupancyMode
  /**
   * Pro 560-token plates: HUD-free IDENTITY landmark lines in TASK when the
   * `[REFERENCES]` wall is omitted.
   */
  includeAttachedIdentityTraits?: boolean
  /** Use medium-neutral instant lead instead of 35mm/1/500s photography language. */
  stylized?: boolean
}

export function stillActionHasEmptyCast(actionFraming?: string | null): boolean {
  return /\bno people in frame\b/i.test(actionFraming ?? '')
}

/** Two-shot / MCU / medium / detail: the plate is environment, not a wide subject. */
export function consumesLocationAsEnvironment(
  shotType?: string | null,
  actionFraming?: string | null
): boolean {
  const shot = resolveStillShotClass(shotType, actionFraming)
  const hint = shot.shotHint || shotType || ''
  if (isMediumCoverageLocationShot(hint)) return true
  if (shot.isDetail || shot.isInsertOrEcu) return true
  if (!hint.trim()) return false
  return !isWideEstablishingShotType(hint)
}

export function actionNamesMountedSetFixture(actionFraming?: string | null): boolean {
  return extractMountedSetFixturePhrases(actionFraming ?? '').length > 0
}

/**
 * Close-up or insert of a wall-mounted instrument. A wide shot that merely
 * mentions the gauge keeps the establishing-plate instruction.
 */
export function locationResidentInstrumentDirective(
  shotType: string | null | undefined,
  actionFraming: string | null | undefined,
  options?: {
    locationToken?: string | null
    props?: Array<{ name?: string | null; token?: string | null }>
  }
): string | undefined {
  if (!options?.locationToken?.trim()) return undefined
  const shot = resolveStillShotClass(shotType, actionFraming)
  const hint = shot.shotHint || shotType || ''
  if (isWideEstablishingShotType(hint) && !shot.isDetail && !shot.isInsertOrEcu) return undefined
  if (!shot.isDetail && !shot.isInsertOrEcu && !isDetailShot(hint)) return undefined

  const action = actionFraming ?? ''
  const phrases = extractLocationResidentInstrumentPhrases(action)
  const props = options.props ?? []
  const identified = props.filter(
    (prop) =>
      isLocationResidentInstrumentName(prop.name) &&
      ((prop.token && action.includes(prop.token)) ||
        propPlateIdentifiesInstrument(prop.name, phrases))
  )
  const instrument =
    primaryLocationResidentInstrument(action) ||
    identified.map((prop) => prop.name?.trim()).find(Boolean)
  if (!instrument) return undefined
  return formatLocationResidentInstrumentDirective({
    instrument,
    locationToken: options.locationToken,
    propPlateIdentifies: identified.length > 0,
  })
}

/**
 * Shot-aware TASK body. Insert/ECU with a visible limb keep limb framing.
 * Empty-cast object inserts do not ask for a hand. Title/credit inserts skip
 * anatomy so typography can be the subject. Token lines are omitted when the
 * caller knows there are no bound refs — never mention a missing [REFERENCES].
 */
export function stillTaskLines(
  shotType?: string | null,
  options?: StillTaskLineOptions
): string[] {
  const lines: string[] = options?.stylized
    ? [STYLIZED_STILL_TASK_INSTANT_LINE_0, STILL_TASK_INSTANT_LINES[1]]
    : [...STILL_TASK_INSTANT_LINES]
  const shot = resolveStillShotClass(shotType, options?.actionFraming)
  const emptyCast =
    options?.emptyCast ?? stillActionHasEmptyCast(options?.actionFraming)
  const refsKnown = options?.refs !== undefined
  const refs = options?.refs ?? []
  const hasPersonRefs = refs.some((ref) => ref.kind === 'person')
  const hasPropRefs = refs.some((ref) => ref.kind === 'prop')
  const hasLocationRef = refs.some((ref) => ref.kind === 'location')
  const locationToken = refs.find((ref) => ref.kind === 'location')?.token
  const instrumentDirective = locationResidentInstrumentDirective(
    shotType,
    options?.actionFraming,
    {
      locationToken,
      props: refs
        .filter((ref) => ref.kind === 'prop')
        .map((ref) => ({ name: ref.name, token: ref.token })),
    }
  )
  const asEnvironment = consumesLocationAsEnvironment(shotType, options?.actionFraming)
  const mediumCoverage = isMediumCoverageLocationShot(shot.shotHint || shotType)
  const pairedOccupancy = options?.occupancyMode === 'paired'
  const namedBinding = refsKnown && refs.length > 0
  const allTokenLine = pairedOccupancy ? STILL_TASK_PAIRED_TOKEN_LINE : STILL_TASK_TOKEN_LINE
  const personPropTokenLine = pairedOccupancy
    ? STILL_TASK_PAIRED_PERSON_PROP_TOKEN_LINE
    : STILL_TASK_PERSON_PROP_TOKEN_LINE
  const propTokenLine = pairedOccupancy ? STILL_TASK_PAIRED_PROP_TOKEN_LINE : STILL_TASK_PROP_TOKEN_LINE
  const propScaleLine = pairedOccupancy ? STILL_TASK_PAIRED_PROP_SCALE_LINE : STILL_TASK_PROP_SCALE_LINE
  const detailTokenLine = instrumentDirective
    ? personPropTokenLine
    : `${personPropTokenLine} ${STILL_TASK_LOCATION_BOKEH_LINE}`
  const commitTaskLines = () => {
    if (hasLocationRef && actionNamesMountedSetFixture(options?.actionFraming)) {
      lines.push(STILL_TASK_MOUNTED_FIXTURE_LINE)
    }
    if (instrumentDirective) lines.push(instrumentDirective)
    if (refs.some((ref) => ref.kind === 'location' && ref.currentSetState)) {
      lines.push(LOCATION_VERSION_CONSUMPTION_SUFFIX)
    }
    const proportionalScaleLine = formatProportionalScaleTaskLine(refs, {
      emptyCast,
      shotType: shot.shotHint || shotType,
      actionFraming: options?.actionFraming,
    })
    if (proportionalScaleLine) {
      lines.push(proportionalScaleLine)
    }
    if (
      options?.includeAttachedIdentityTraits &&
      pairedOccupancy &&
      refsKnown
    ) {
      lines.push(...formatPairedIdentityLandmarkLines(refs, shot.shotHint || shotType))
    }
    if (pairedOccupancy && !refsKnown) {
      lines.push(STILL_TASK_PAIRED_PLATES_MANDATORY_LINE)
    }
    return lines
  }

  if (!options?.allowTypography) {
    if (shot.isInsertOrEcu && emptyCast) {
      lines.push(STILL_TASK_OBJECT_INSERT_LINE)
    } else if (shot.isInsertOrEcu) {
      lines.push(STILL_TASK_INSERT_FRAMING_LINE)
    } else if (!emptyCast && isFaceCloseUpShot(shot.shotHint || shotType)) {
      // A location-only still must not be told to match an identity plate
      // that was never attached. That sentence is how a people-free title
      // beat invents a face.
      if (!refsKnown || hasPersonRefs) {
        lines.push(...faceCloseUpTaskLines(refs, refsKnown))
      }
    } else if (!emptyCast) {
      lines.push(...STILL_TASK_FULL_BODY_LINES)
      const widePhysicsLines = buildWideShotCameraPhysicsLines({
        shotType: shot.shotHint || shotType,
        actionFraming: options?.actionFraming,
      })
      if (widePhysicsLines.length > 0) {
        lines.push(...widePhysicsLines)
        lines.push(EXPLICIT_FLOOR_GROUNDING_LINE)
      }
      if (
        isWideOrFullBodyShotType(shot.shotHint || shotType, options?.actionFraming) &&
        refs.some((ref) => ref.kind === 'person' && ref.wardrobeSendIndex != null)
      ) {
        lines.push(
          'Full-body reference role: use each attached identity image strictly for face/hair/skin tone and each attached wardrobe image strictly for head-to-toe build, limb-to-height proportions, footwear, and outfit.'
        )
      }
    }
    if (!emptyCast && !shot.isInsertOrEcu && hasPersonRefs) {
      lines.push(STILL_TASK_CHARACTER_LIKENESS_LOCK_LINE)
    }
  }

  if (!refsKnown) {
    if (emptyCast && shot.isInsertOrEcu) {
      lines.push(STILL_TASK_LOCATION_NEARFIELD_LINE)
    } else if (shot.isDetail && !mediumCoverage && !options?.allowTypography) {
      lines.push(detailTokenLine)
    } else if (asEnvironment) {
      lines.push(personPropTokenLine)
      lines.push(STILL_TASK_LOCATION_ENVIRONMENT_LINE)
    } else {
      lines.push(allTokenLine)
    }
    return commitTaskLines()
  }

  if (refs.length === 0) return commitTaskLines()

  if (options?.allowTypography) {
    if (!namedBinding) lines.push(allTokenLine)
    return commitTaskLines()
  }

  if (emptyCast && shot.isInsertOrEcu) {
    if (hasPropRefs && !namedBinding) lines.push(propTokenLine)
    if (hasLocationRef) lines.push(STILL_TASK_LOCATION_NEARFIELD_LINE)
    if (hasPropRefs) lines.push(propScaleLine)
    return commitTaskLines()
  }

  if (shot.isDetail && !mediumCoverage) {
    if (!namedBinding && (hasPersonRefs || hasPropRefs)) {
      lines.push(hasLocationRef ? detailTokenLine : personPropTokenLine)
    } else if (hasLocationRef && !instrumentDirective) {
      lines.push(STILL_TASK_LOCATION_BOKEH_LINE)
    }
    if (hasPropRefs) lines.push(propScaleLine)
    return commitTaskLines()
  }

  if (hasLocationRef && asEnvironment) {
    if (!namedBinding && (hasPersonRefs || hasPropRefs)) {
      lines.push(personPropTokenLine)
    }
    lines.push(STILL_TASK_LOCATION_ENVIRONMENT_LINE)
    if (hasPropRefs) lines.push(propScaleLine)
    return commitTaskLines()
  }

  if (!namedBinding) lines.push(allTokenLine)
  if (hasPropRefs) lines.push(propScaleLine)
  return commitTaskLines()
}

export const STILL_TASK_LINES = stillTaskLines()

/**
 * Layout words that prime inset / split-frame output when listed as
 * exclusions (Gemini has no true negative field). Named for the sanitizer
 * and for stripping persisted `[EXCLUSIONS]` copy — never folded into the
 * default still exclusion paragraph.
 */
export const PIP_REPRODUCTION_EXCLUSION_TERMS = [
  'picture-in-picture',
  'pip',
  'inset frame',
  'circular frame',
  'floating portrait',
  'inset window',
  'floating avatar',
  'camera-in-camera',
  'badge overlay',
  'photo-in-photo',
  'secondary sub-frame',
  'split-screen output',
  'collage',
] as const

export const DEFAULT_STILL_QUALITY_EXCLUSIONS =
  'Strictly Avoid: Mannequin geometry, plastic skin, cartoon style, 3D render aesthetics, canvas textures, faceless figures, extra limbs, deformed anatomy. Maintain 100% photographic realism when art style is photorealistic.'

export const DEFAULT_STYLIZED_STILL_QUALITY_EXCLUSIONS =
  'Strictly Avoid: Photorealistic live-action photography, raw DSLR human skin pores, faceless figures, extra limbs, deformed anatomy. Maintain 100% adherence to the project Global Art Style across characters, wardrobe, props, and environment.'

export const DEFAULT_STILL_TEXT_EXCLUSIONS =
  'No dialogue captions, subtitles, or watermarks (except centered title typography on title beats).'

export const DEFAULT_STILL_EXCLUSIONS =
  `${DEFAULT_STILL_QUALITY_EXCLUSIONS} ${DEFAULT_STILL_TEXT_EXCLUSIONS}`

export const DEFAULT_STYLIZED_STILL_EXCLUSIONS =
  `${DEFAULT_STYLIZED_STILL_QUALITY_EXCLUSIONS} ${DEFAULT_STILL_TEXT_EXCLUSIONS}`

function defaultStillExclusions(allowTypography?: boolean, stylized?: boolean): string {
  if (stylized) {
    return allowTypography
      ? DEFAULT_STYLIZED_STILL_QUALITY_EXCLUSIONS
      : DEFAULT_STYLIZED_STILL_EXCLUSIONS
  }
  return allowTypography ? DEFAULT_STILL_QUALITY_EXCLUSIONS : DEFAULT_STILL_EXCLUSIONS
}

function sanitizeStylizedExclusions(text?: string): string {
  if (!text?.trim()) return ''
  return text
    .replace(/\bMaintain 100% photographic realism when art style is photorealistic\.?/gi, '')
    .replace(/\b(?:mannequin geometry|plastic skin|cartoon style|3d render aesthetics|3d render|canvas textures)\s*,?\s*/gi, '')
    .replace(/Strictly Avoid:\s*\./gi, '')
    .replace(/,\s*\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function stripTypographyExclusionLanguage(text: string): string {
  return text
    .replace(/\s*\(except centered title typography on title beats\)\.?/gi, '')
    .replace(/\bNo dialogue captions, subtitles, or watermarks\.?/gi, '')
    .replace(/\btext overlay\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+\./g, '.')
    .trim()
}

export type StillPromptRefKind = 'person' | 'prop' | 'location'

export interface StillPromptBoundRef {
  kind: StillPromptRefKind
  token: string
  name: string
  roleLabel: string
  /** Short observable traits, stated here and nowhere else in the prompt. */
  identityTraits?: string
  /** Character stature / height string (e.g. "5'10\"", "178 cm") for relative height locks. */
  height?: string
  /** Library description; used to lock prop/location scale in the legend. */
  description?: string
  /** Explicit physical dimensions for props (e.g., "12 inches tall x 4 inches wide"). */
  dimensions?: string
  /** Canonical scale overrides for locations (door/ceiling/fixture heights). */
  canonicalScale?: Partial<LocationCanonicalScale>
  /** Wardrobe/fabric/fit clause, folded into the same person line. */
  wardrobeClause?: string
  /** 1-based send index of the identity portrait or identity+wardrobe composite. */
  identitySendIndex?: number
  /** 1-based send index of a separate wardrobe image, when dual refs remain. */
  wardrobeSendIndex?: number
  /** True when identity and wardrobe share one composite/diptych slot. */
  isComposite?: boolean
  /** Location plate is a post-change version still, not the intact base. */
  currentSetState?: boolean
}

export function buildPropPromptToken(sendIndex: number): string {
  return `prop [${sendIndex}]`
}

export function buildLocationPromptToken(sendIndex: number): string {
  return `location [${sendIndex}]`
}

/** Assign stable 1-based prop/location tokens independent of image send index. */
export function assignStableLibraryTokens<T extends { name?: string }>(
  items: T[],
  kind: 'prop' | 'location'
): Array<T & { promptToken: string }> {
  return items.map((item, index) => ({
    ...item,
    promptToken: kind === 'prop' ? buildPropPromptToken(index + 1) : buildLocationPromptToken(index + 1),
  }))
}

export function bindLibraryNamesToTokens(
  text: string,
  named: Array<{ name?: string; promptToken?: string }>
): string {
  if (!text) return text
  const refs: StillPromptBoundRef[] = named
    .filter((item): item is { name: string; promptToken: string } =>
      Boolean(item.name?.trim() && item.promptToken?.trim())
    )
    .map((item) => ({
      kind: item.promptToken.startsWith('location') ? 'location' : 'prop',
      token: item.promptToken,
      name: item.name,
      roleLabel: item.promptToken.startsWith('location') ? 'library location' : 'library prop',
    }))
  return replaceLibraryNamesWithTokens(text, refs)
}

export function joinPromptBlocks(...blocks: Array<string | false | null | undefined>): string {
  return blocks
    .map((block) => (typeof block === 'string' ? block.trim() : ''))
    .filter(Boolean)
    .join('\n\n')
}

/** Keep extra still lines inside [STILL], not after [EXCLUSIONS]. */
export function injectBeforeStyleOrExclusions(prompt: string, block: string): string {
  const insertion = block.trim()
  if (!insertion) return prompt
  if (prompt.includes(insertion)) return prompt
  if (/\[STYLE\]/i.test(prompt)) {
    return prompt.replace(/\[STYLE\]/i, `${insertion}\n\n[STYLE]`)
  }
  if (/\[EXCLUSIONS/i.test(prompt)) {
    return prompt.replace(/\[EXCLUSIONS[^\]]*\]/i, `${insertion}\n\n$&`)
  }
  return joinPromptBlocks(prompt, insertion)
}

function extractSection(text: string, header: RegExp, nextHeaders: RegExp): string {
  const match = text.match(header)
  if (!match || match.index == null) return ''
  const start = match.index + match[0].length
  const rest = text.slice(start)
  const next = rest.search(nextHeaders)
  return (next === -1 ? rest : rest.slice(0, next)).trim()
}

const NEXT_SECTION =
  /\[(?:REFERENCES|TASK|STILL|STYLE|EXCLUSIONS|GLOBAL STYLE ANCHOR|SCENE COMPOSITION\s*&\s*BEAT|EXCLUSIONS\s*&\s*BOUNDARIES)\]/i

/** Lines this module owns and re-emits, so they must never read back as action. */
const STILL_BOILERPLATE_LINES = [
  STILL_PURPOSE_LINE,
  STYLIZED_STILL_PURPOSE_LINE,
  STILL_WIDE_SPATIAL_LINE,
  ...LEGACY_STILL_PURPOSE_LINES,
  BEAT_FRAME_CANDID_ACTION_CONSTRAINT,
  BEAT_FRAME_CANDID_ACTION_CONSTRAINT_FACE_CLOSE_UP,
  ...LEGACY_BEAT_FRAME_CANDID_ACTION_CONSTRAINTS,
  ...STILL_TASK_LINES,
  STYLIZED_STILL_TASK_INSTANT_LINE_0,
  STILL_TASK_TOKEN_LINE,
  STILL_TASK_PRO_LEAD,
  STYLIZED_STILL_TASK_PRO_LEAD,
  STILL_TASK_INSERT_FRAMING_LINE,
  STILL_TASK_OBJECT_INSERT_LINE,
  STILL_TASK_DETAIL_TOKEN_LINE,
  STILL_TASK_PERSON_PROP_TOKEN_LINE,
  STILL_TASK_PAIRED_TOKEN_LINE,
  STILL_TASK_PAIRED_PERSON_PROP_TOKEN_LINE,
  STILL_TASK_LOCATION_BOKEH_LINE,
  STILL_TASK_LOCATION_NEARFIELD_LINE,
  STILL_TASK_LOCATION_ENVIRONMENT_LINE,
  STILL_TASK_MOUNTED_FIXTURE_LINE,
  LOCATION_VERSION_CONSUMPTION_SUFFIX,
  STILL_TASK_PROP_TOKEN_LINE,
  STILL_TASK_PAIRED_PROP_TOKEN_LINE,
  STILL_TASK_PROP_SCALE_LINE,
  STILL_TASK_PAIRED_PROP_SCALE_LINE,
  STILL_TASK_PAIRED_PLATES_MANDATORY_LINE,
  STILL_TASK_CHARACTER_LIKENESS_LOCK_LINE,
  ...STILL_TASK_FACE_CLOSE_UP_LINES,
  ...STILL_TASK_FACE_CLOSE_UP_IDENTITY_PLATE_LINES,
  ...LEGACY_STILL_TASK_LINES,
]

/** Prefixes of code-owned lines whose tail varies with the beat's references. */
const STILL_BOILERPLATE_PREFIXES = [
  /^Also in frame:/i,
  /^Use the images above\.?$/i,
  /^person \[\d+\](?: \([^)]+\))? is the person in the identity/i,
  /^Clothes of person \[\d+\]/i,
  /^prop \[\d+\](?: \([^)]+\))? is the object in the prop image/i,
  /^location \[\d+\](?: \([^)]+\))? is the place in the location image/i,
  /^person \[\d+\](?: \([^)]+\))? must match the (?:IDENTITY plate|identity(?:\s+and\s+wardrobe)?\s+image)\b/i,
  /^Garments at the collar and shoulders:/i,
  /^Proportional scale lock:/i,
  /^The .+ in this frame is the unit mounted on location \[\d+\]/i,
]

/**
 * Recover the beat action from a `[STILL]` or `[SCENE COMPOSITION & BEAT]` body.
 *
 * An assembled still is persisted as the beat's stored prompt and read back on
 * the next generation, so parsing has to be the exact inverse of assembly.
 * Prompts stored before this was true carry one `Action/Framing:` wrapper per
 * regeneration around the code-owned purpose and candid lines; those layers are
 * unwrapped here rather than left for a human to clean up.
 */
export function extractActionFramingBody(section: string): string {
  if (!section) return ''

  const lines: string[] = []
  for (const rawLine of section.split('\n')) {
    if (!rawLine.trim()) {
      lines.push('')
      continue
    }

    let value = rawLine
    for (const boilerplate of STILL_BOILERPLATE_LINES) {
      value = value.split(boilerplate).join(' ')
    }

    let previous = ''
    while (previous !== value) {
      previous = value
      value = value.replace(/^\s*Action\/Framing:\s*/i, '')
    }

    const trimmed = value.trim()
    if (!trimmed) continue
    if (STILL_BOILERPLATE_PREFIXES.some((prefix) => prefix.test(trimmed))) continue
    lines.push(trimmed)
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export function parseStillPromptSource(text: string): {
  actionFraming: string
  style: string
  exclusions: string
} {
  const trimmed = (text || '').trim()
  if (!trimmed) {
    return { actionFraming: '', style: '', exclusions: '' }
  }

  const composition = extractSection(
    trimmed,
    /\[SCENE COMPOSITION\s*&\s*BEAT\]/i,
    NEXT_SECTION
  )
  const globalStyle = extractSection(trimmed, /\[GLOBAL STYLE ANCHOR\]/i, NEXT_SECTION)
  const styleSection = extractSection(trimmed, /\[STYLE\]/i, NEXT_SECTION)
  const exclusionsBoundaries = extractSection(
    trimmed,
    /\[EXCLUSIONS\s*&\s*BOUNDARIES\]/i,
    NEXT_SECTION
  )
  const exclusionsSection = extractSection(trimmed, /\[EXCLUSIONS\]/i, NEXT_SECTION)
  const stillSection = extractSection(trimmed, /\[STILL\]/i, NEXT_SECTION)

  let actionFraming = extractActionFramingBody(composition || stillSection)

  if (!actionFraming) {
    const withoutSections = trimmed
      .replace(/\[REFERENCES\][\s\S]*?(?=\[TASK\]|\[STILL\]|\[STYLE\]|\[SCENE COMPOSITION|$)/i, '')
      .replace(/\[TASK\][\s\S]*?(?=\[STILL\]|\[STYLE\]|\[SCENE COMPOSITION|$)/i, '')
      .replace(/\[GLOBAL STYLE ANCHOR\][\s\S]*?(?=\[SCENE COMPOSITION|\[STILL\]|\[STYLE\]|$)/i, '')
      .replace(/\[EXCLUSIONS[^\]]*\][\s\S]*$/i, '')
      .replace(/^Subjects (?:caught mid-action|absorbed in the action)[^.]*\.\s*/i, '')
      .replace(/^Cinematic film still\.\s*/i, '')
      .replace(/person \[\d+\](?: and person \[\d+\])* performing the following moment in-scene[^:]*:\s*/i, '')
      .trim()
    actionFraming = extractActionFramingBody(withoutSections)
  }

  const recovered = recoverLeakedActionFromExclusions(
    exclusionsSection || exclusionsBoundaries
  )
  if (recovered.leakedAction) {
    actionFraming = enrichActionFramingWithCastPerformance({
      actionFraming: [actionFraming, recovered.leakedAction].filter(Boolean).join(' '),
      castNames: [],
    })
  }

  return {
    actionFraming,
    style: styleSection || globalStyle,
    exclusions: recovered.exclusions,
  }
}

const STRUCTURED_SECTION_HEADER =
  /\[(?:REFERENCES|TASK|STILL|GLOBAL STYLE ANCHOR|SCENE COMPOSITION\s*&\s*BEAT)\]/i

/**
 * Is this prompt already written in section form?
 *
 * `optimizePromptForImagen` rewrites prose into its own template: it prepends
 * "Create an image about …", strips the shot language a beat planner wrote, and
 * collapses the text to a single line. Run over a sectioned prompt that buries
 * the headers mid-sentence, and `parseStillPromptSource` can no longer find
 * Action/Framing — so a caller that already composed sections must be handed
 * straight to assembly. A header alone is not enough: a style-only stub has
 * nothing for assembly to work with and is better off re-optimized.
 */
export function isStructuredStillPrompt(text: string): boolean {
  const trimmed = (text || '').trim()
  if (!trimmed) return false
  if (!STRUCTURED_SECTION_HEADER.test(trimmed)) return false
  return Boolean(parseStillPromptSource(trimmed).actionFraming)
}

/** How a prompt turned out to reference a library item, for logging. */
export type LibraryItemMatchBasis = 'token' | 'name' | 'head-noun' | 'full-overlap' | 'partial-overlap' | 'none'

export interface LibraryItemPromptMatch {
  matched: boolean
  basis: LibraryItemMatchBasis
  /** The term the prompt actually used, so a log can name it. */
  matchedTerm?: string
}

/**
 * Does the prompt actually direct this library item, and on what evidence?
 *
 * A reference image is consumed as an instruction. An attached prop the
 * composition never mentions asks the model to place an object without saying
 * where, why, or who touches it — so it invents an answer. But the reverse cut
 * just as deep: a composed frame writes props the way a script does ("the
 * spanner"), not the way a prop catalog does ("Thirty-Inch Iron Rail Spanner"),
 * and demanding the full label dropped references for props the frame is built
 * around. The object's own noun settles it either way.
 */
export function resolveLibraryItemPromptMatch(
  prompt: string,
  item: { name?: string; promptToken?: string }
): LibraryItemPromptMatch {
  const text = prompt || ''
  if (!text.trim()) return { matched: false, basis: 'none' }

  const token = item.promptToken?.trim()
  if (token && text.includes(token)) {
    return { matched: true, basis: 'token', matchedTerm: token }
  }

  const name = item.name?.trim()
  if (!name) return { matched: false, basis: 'none' }
  if (
    new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(name)}(?![\\p{L}\\p{N}_])`, 'iu').test(text)
  ) {
    return { matched: true, basis: 'name', matchedTerm: name }
  }

  const head = propHeadNoun(name)
  if (head && mentionsWord(text, head)) {
    return { matched: true, basis: 'head-noun', matchedTerm: head }
  }

  // Every identifying word, in some other order or phrasing.
  const words = propSignificantWords(name)
  if (words.length > 1 && words.every((word) => mentionsWord(text, word))) {
    return { matched: true, basis: 'full-overlap', matchedTerm: words.join(' ') }
  }

  // Frozen-moment nouns often drop catalog decoration ("roll of … with violet ink")
  // but still name the object ("drafting vellum"). Two identifying words is enough;
  // one would attach "roll" to any roll, or "rail" to a spanner.
  const mentioned = words.filter((word) => mentionsWord(text, word))
  if (mentioned.length >= 2) {
    return { matched: true, basis: 'partial-overlap', matchedTerm: mentioned.join(' ') }
  }

  return { matched: false, basis: 'none' }
}

export function promptReferencesLibraryItem(
  prompt: string,
  item: { name?: string; promptToken?: string }
): boolean {
  return resolveLibraryItemPromptMatch(prompt, item).matched
}

/** Match library items against Action/Framing only — not [REFERENCES] or mapping copy. */
export function actionFramingForLibraryMatch(prompt: string): string {
  const action = parseStillPromptSource(prompt).actionFraming.trim()
  return action || prompt
}

function propsUsedInAction(
  refs: StillPromptBoundRef[],
  actionFraming: string,
  keepAttachedProps?: boolean
): StillPromptBoundRef[] {
  if (keepAttachedProps) return refs
  return refs.filter((ref) => {
    if (ref.kind !== 'prop') return true
    return promptReferencesLibraryItem(actionFraming, {
      name: ref.name,
      promptToken: ref.token,
    })
  })
}

/**
 * Thin out library labels that describe the same physical object.
 *
 * The head-noun rule is what keeps a reference attached when a frame writes
 * "the spanner" for a "Thirty-Inch Iron Rail Spanner". But a library holding
 * several similar objects — cylinders that share a noun, or wrench/spanner
 * synonyms — matches all of them from one mention, so a beat spent several
 * reference slots on contradictory designs of one object.
 *
 * The prose decides which one: whichever label has the most of its own
 * describing words in the text. A group where none of them do is a genuine tie,
 * and the first is kept so the object still has exactly one design.
 * Labels the frame named in full stay; those are distinct props on purpose.
 */
export function dropDuplicateHeadNounMatches<T extends { name?: string }>(
  prompt: string,
  matched: Array<{ item: T; match: LibraryItemPromptMatch }>
): { kept: T[]; dropped: Array<{ item: T; keptInstead: string }> } {
  const kept: T[] = []
  const dropped: Array<{ item: T; keptInstead: string }> = []

  const fullyNamed = matched.filter((entry) => entry.match.basis === 'name')
  const namedItems = fullyNamed.map((entry) => entry.item)
  const namedNames = namedItems.map((item) => item.name ?? '').filter(Boolean)
  kept.push(...namedItems)

  const rest = matched.filter((entry) => entry.match.basis !== 'name')
  const synonymOfNamed: T[] = []
  const clusterable: T[] = []
  for (const entry of rest) {
    if (nameMatchesLibrary(entry.item.name ?? '', namedNames)) {
      synonymOfNamed.push(entry.item)
    } else {
      clusterable.push(entry.item)
    }
  }

  for (const item of synonymOfNamed) {
    const keptInstead =
      namedItems.find((named) => nameMatchesLibrary(item.name ?? '', [named.name ?? '']))?.name ?? ''
    dropped.push({ item, keptInstead })
  }

  for (const cluster of clusterByObjectName(clusterable)) {
    if (cluster.length === 1) {
      kept.push(cluster[0])
      continue
    }
    const winner = pickCanonicalObject(cluster, prompt)
    kept.push(winner)
    for (const item of cluster) {
      if (item === winner) continue
      dropped.push({ item, keptInstead: winner.name ?? '' })
    }
  }

  return { kept, dropped }
}

/**
 * Beat action from a stored prompt, whether that prompt is a full assembled
 * still or plain action text. Consumers (video prompts, seed prompts, re-runs)
 * want the beat, never the code-owned still boilerplate around it.
 */
export function actionFramingFromStoredPrompt(stored?: string | null): string {
  const text = stored?.trim()
  if (!text) return ''
  return parseStillPromptSource(text).actionFraming.trim()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const NAME_TITLE_PATTERN =
  /^(?:dr|doctor|prof|professor|mr|mrs|ms|miss|sir|madam|capt|captain|officer|det|detective|sgt|sergeant|lt|lieutenant|col|colonel|gen|general|father|mother|sister|brother|rev|reverend|judge|mayor|president|king|queen|lord|lady|uncle|aunt)\.?$/i

const NAME_SUFFIX_PATTERN = /^(?:sr|jr|ii|iii|iv|v)\.?$/i

function stripParentheticalQualifiers(raw: string): string {
  return raw.replace(/\s*\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * Shorter forms a script actually uses for a cast member — "Piper Hayes" is
 * written as "Piper", "Professor Gideon Croft" as "Gideon", and
 * "Brian Eric Anderson Sr. (Age 34)" as "Brian Eric Anderson Sr.", "Brian", or "Anderson".
 */
function personNameAliases(name: string): string[] {
  const stage = extractSamePersonAgeStage(name)
  const base = stripParentheticalQualifiers(stage.baseName || name)
  const parts = base.split(/\s+/).filter(Boolean)
  const withoutTitles = parts.filter((part) => !NAME_TITLE_PATTERN.test(part))
  const coreParts = withoutTitles.filter((part) => !NAME_SUFFIX_PATTERN.test(part))
  const aliases = new Set<string>()

  if (base && base.toLowerCase() !== name.trim().toLowerCase()) {
    aliases.add(base)
  }
  if (withoutTitles.length > 0 && withoutTitles.length !== parts.length) {
    aliases.add(withoutTitles.join(' '))
  }
  if (coreParts.length > 0 && coreParts.length !== withoutTitles.length) {
    aliases.add(coreParts.join(' '))
  }
  if (coreParts.length > 2) {
    aliases.add(`${coreParts[0]} ${coreParts[coreParts.length - 1]}`)
  }
  if (coreParts.length > 1) {
    aliases.add(coreParts[0])
    aliases.add(coreParts[coreParts.length - 1])
  }

  return [...aliases]
    .map((alias) => alias.replace(/[.,;:]+$/, '').trim())
    .filter((alias) => alias.length >= 3 && alias.toLowerCase() !== name.trim().toLowerCase())
}

/** Label words long enough to identify a prop, minus the object's own noun. */
function propModifierWords(name: string, head: string): string[] {
  return [
    ...new Set(
      name
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length >= 4 && word !== head)
    ),
  ]
}

/**
 * Patterns for props the frame names its own way.
 *
 * A prop catalog and a beat rarely agree on the middle word: the library holds
 * "Olive-drab aluminum cylinder" and the frame writes "Olive-drab dispatch
 * cylinder", so exact-name binding leaves `prop [6]` unused and the attached
 * image instructs nothing (production 2026-09-12).
 *
 * A modifier only anchors a pattern when no other ref with the same head noun
 * carries it. Three near-identical cylinders in one legend is exactly where a
 * loose bind would attach the wrong image, so "brass" — shared by two of them —
 * binds nothing, while "olive" binds only the one prop that owns it.
 */
function propAliasPatterns(
  refs: StillPromptBoundRef[]
): Array<{ name: string; token: string; pattern: RegExp }> {
  const props = refs
    .filter((ref) => ref.kind === 'prop' && ref.name.trim())
    .map((ref) => {
      const head = propHeadNoun(ref.name)
      return { ref, head, modifiers: propModifierWords(ref.name, head) }
    })
    .filter((entry) => entry.head && entry.modifiers.length > 0)

  const modifierOwners = new Map<string, Set<string>>()
  for (const entry of props) {
    for (const modifier of entry.modifiers) {
      const key = `${entry.head}|${modifier}`
      if (!modifierOwners.has(key)) modifierOwners.set(key, new Set())
      modifierOwners.get(key)!.add(entry.ref.token)
    }
  }

  const patterns: Array<{ name: string; token: string; pattern: RegExp }> = []
  for (const entry of props) {
    for (const modifier of entry.modifiers) {
      if (modifierOwners.get(`${entry.head}|${modifier}`)?.size !== 1) continue
      patterns.push({
        name: `${modifier} ${entry.head}`,
        token: entry.ref.token,
        // Up to three words of the frame's own wording between the two anchors.
        pattern: new RegExp(
          `\\b${escapeRegExp(modifier)}(?:[-\\s]\\w+){0,3}[-\\s]${escapeRegExp(entry.head)}s?\\b`,
          'gi'
        ),
      })
    }
  }

  return patterns
}

const FURNITURE_ALIAS_GROUPS = [
  ['workbench', 'work-bench', 'table', 'desk', 'bench'],
]

function pluralizableNoun(term: string): string {
  const escaped = escapeRegExp(term)
  if (term.endsWith('s')) return escaped
  if (term.endsWith('ch') || term.endsWith('sh')) return `${escaped}(?:es)?`
  return `${escaped}s?`
}

/**
 * When exactly one attached prop owns a head noun, rewrite that noun (and unique
 * furniture synonyms like table↔workbench) to the send-index token so action
 * copy that says "the workbench" still binds `prop [3]`.
 */
function uniquePropHeadNounPatterns(
  refs: StillPromptBoundRef[]
): Array<{ token: string; pattern: RegExp }> {
  const props = refs.filter((ref) => ref.kind === 'prop' && ref.name.trim())
  const byHead = new Map<string, StillPromptBoundRef[]>()
  for (const ref of props) {
    const head = propHeadNoun(ref.name)
    if (!head) continue
    const list = byHead.get(head) ?? []
    list.push(ref)
    byHead.set(head, list)
  }

  const patterns: Array<{ token: string; pattern: RegExp }> = []
  for (const [head, owners] of byHead) {
    if (owners.length !== 1) continue
    const group = FURNITURE_ALIAS_GROUPS.find((aliases) => aliases.includes(head))
    const aliases = (group ?? []).filter((alias) => {
      if (alias === head) return false
      return (byHead.get(alias)?.length ?? 0) === 0
    })
    const terms = [head, ...aliases].map(pluralizableNoun)
    patterns.push({
      token: owners[0].token,
      pattern: new RegExp(`\\b(?:${terms.join('|')})\\b`, 'gi'),
    })
  }
  return patterns
}

/** Ref names plus unambiguous person aliases, as name/token pairs. */
function bindableNameTokenPairs(
  refs: StillPromptBoundRef[]
): Array<{ name: string; token: string }> {
  const pairs = refs
    .filter((ref) => ref.name.trim())
    .map((ref) => ({ name: ref.name, token: ref.token }))

  const aliasOwners = new Map<string, Set<string>>()
  for (const ref of refs) {
    if (ref.kind !== 'person') continue
    for (const alias of personNameAliases(ref.name)) {
      const key = alias.toLowerCase()
      if (!aliasOwners.has(key)) aliasOwners.set(key, new Set())
      aliasOwners.get(key)!.add(ref.token)
    }
  }

  const reservedNames = new Set(refs.map((ref) => ref.name.toLowerCase()))
  const added = new Set<string>()
  for (const ref of refs) {
    if (ref.kind !== 'person') continue
    for (const alias of personNameAliases(ref.name)) {
      const key = alias.toLowerCase()
      // An alias shared by two cast members cannot be bound to either token.
      if (aliasOwners.get(key)?.size !== 1) continue
      if (reservedNames.has(key) || added.has(key)) continue
      added.add(key)
      pairs.push({ name: alias, token: ref.token })
    }
  }

  return pairs
}

/**
 * Replace library names with bound tokens (longest names first).
 *
 * Full labels and person aliases go first: they are the exact thing the library
 * recorded, so anything they match is settled before the looser prop patterns
 * get a turn. Those patterns cannot then re-match, because the text already
 * holds a token where the name used to be.
 */
export function replaceLibraryNamesWithTokens(
  text: string,
  refs: StillPromptBoundRef[]
): string {
  if (!text || refs.length === 0) return text

  // Exact full labels first (so multi-variant shots like `Brian (Age 17)` + `Brian (Age 58)`
  // bind each exact label before any shared/sibling fallback runs).
  const exactSorted = refs
    .filter((ref) => ref.name.trim())
    .sort((a, b) => b.name.length - a.name.length)
  let result = text
  for (const ref of exactSorted) {
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}_])${escapeRegExp(ref.name.trim())}(?![\\p{L}\\p{N}_])`,
      'giu'
    )
    result = result.replace(pattern, ref.token)
  }

  // When only ONE variant of a base person is attached to this shot (e.g. `Age 58`),
  // also absorb any stale sibling `(Age NN)` / era qualifier span in the prose so
  // old age text never leaks next to `person [N]`.
  const baseOwners = new Map<string, { base: string; core: string; tokens: Set<string> }>()
  for (const ref of refs) {
    if (ref.kind !== 'person' || !ref.name.trim()) continue
    const stage = extractSamePersonAgeStage(ref.name)
    const base = stripParentheticalQualifiers(stage.baseName || ref.name)
    if (!base) continue
    const core = base
      .split(/\s+/)
      .filter((p) => p && !NAME_TITLE_PATTERN.test(p) && !NAME_SUFFIX_PATTERN.test(p))
      .join(' ')
    const key = (core || base).toLowerCase()
    const entry = baseOwners.get(key) ?? { base, core: core || base, tokens: new Set<string>() }
    entry.tokens.add(ref.token)
    baseOwners.set(key, entry)
  }
  for (const entry of baseOwners.values()) {
    if (entry.tokens.size !== 1) continue
    const [token] = [...entry.tokens]
    for (const stem of [entry.base, entry.core]) {
      if (!stem || stem.length < 3) continue
      const siblingPattern = new RegExp(
        `(?<![\\p{L}\\p{N}_])${escapeRegExp(stem)}(?:\\s+(?:Sr|Jr|II|III|IV)\\.?)?\\s*\\((?:Age[d]?\\s*\\d{1,3}|\\d{1,3}(?:\\s*yrs?)?|Young|Teen|Adult|Older|Elder|(?:19|20)\\d{2})[^)]*\\)(?![\\p{L}\\p{N}_])`,
        'giu'
      )
      result = result.replace(siblingPattern, token)
    }
  }

  const sorted = bindableNameTokenPairs(refs).sort((a, b) => b.name.length - a.name.length)
  for (const pair of sorted) {
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}_])${escapeRegExp(pair.name)}(?![\\p{L}\\p{N}_])`,
      'giu'
    )
    result = result.replace(pattern, pair.token)
  }

  for (const alias of propAliasPatterns(refs).sort((a, b) => b.name.length - a.name.length)) {
    result = result.replace(alias.pattern, alias.token)
  }
  for (const head of uniquePropHeadNounPatterns(refs)) {
    result = result.replace(head.pattern, head.token)
  }
  return result
}

const ALREADY_BOUND_TO_LOCATION = /^\s+already on location \[\d+\]/i

/**
 * Point Action/Framing at the location plate for mounted set hardware.
 *
 * A lockdown wheel already lives on `location [N]`. Leaving the phrase unbound
 * makes the model invent a second copy in the foreground.
 */
export function bindMountedFixturesToLocationToken(
  text: string,
  locationToken?: string | null
): string {
  const token = locationToken?.trim()
  if (!text || !token) return text

  const phrases = extractMountedSetFixturePhrases(text).sort((a, b) => b.length - a.length)
  if (phrases.length === 0) return text

  let result = text
  for (const phrase of phrases) {
    const pattern = new RegExp(`\\b${escapeRegExp(phrase)}\\b`, 'gi')
    result = result.replace(pattern, (match: string, offset: number, full: string) => {
      const after = full.slice(offset + match.length)
      if (ALREADY_BOUND_TO_LOCATION.test(after)) return match
      return `${match} already on ${token}`
    })
  }
  return result
}

/**
 * Name references the action text never uses, so the legend is not dead weight.
 *
 * A reference image is consumed as an instruction, and a token that appears
 * only in `[REFERENCES]` instructs nothing — the model is handed a picture of a
 * cylinder and left to decide whether it is in the frame at all. Two things
 * produce that state and both shipped: prose that names a prop differently from
 * the library ("Olive-drab dispatch cylinder" against a library "Olive-drab
 * aluminum cylinder"), and location refs, whose token composed action almost
 * never mentions by name.
 *
 * Stating them keeps the legend honest without the caller having to rewrite the
 * beat. Props and people also warn, because for those a missing token usually
 * means a name mismatch worth fixing upstream.
 */
export function formatUnboundRefsInFrameLine(
  refs: StillPromptBoundRef[],
  actionFraming: string,
  shotType?: string | null
): string {
  const unbound = refs.filter((ref) => {
    if (actionFraming.includes(ref.token)) return false
    // Non-wide beats consume location as environment, not a second subject.
    if (ref.kind === 'location' && consumesLocationAsEnvironment(shotType, actionFraming)) {
      return false
    }
    return true
  })
  if (unbound.length === 0) return ''

  const mismatched = unbound.filter((ref) => ref.kind !== 'location')
  if (mismatched.length > 0) {
    console.warn(
      `[Still Prompt] Action text never uses ${mismatched
        .map((ref) => `${ref.token} (${ref.name})`)
        .join(', ')}; stated as in-frame instead — check the beat names these the way the library does`
    )
  }

  const sentences = unbound.map((ref) => {
    if (ref.kind === 'person') return formatPersonReferenceLegendLine(ref)
    if (ref.kind === 'prop') {
      const named = ref.name?.trim() ? `${ref.token} (${ref.name})` : ref.token
      return `${named} is the object in the prop image of ${ref.token}.`
    }
    const named = ref.name?.trim() ? `${ref.token} (${ref.name})` : ref.token
    return `${named} is the place in the location image of ${ref.token}.`
  })
  return `Also in frame: ${sentences.join(' ')}`
}

export function formatWardrobeLegendClause(
  description?: string | null,
  accessories?: string | null
): string | undefined {
  return formatConsistentWardrobeDescription(
    { description, accessories },
    undefined,
    { wordCap: 36 }
  )
}

/**
 * Bind a person token to the attached image(s) the model actually received.
 *
 * Action text uses `person [N]` only. When no separate wardrobe plate is attached,
 * the resolved scene wardrobe description is bound to `Clothes of person [N]: …`
 * alongside the identity plate.
 */
export function personBindingsForStillRef(ref: StillPromptBoundRef): ReferenceImageBinding[] {
  if (ref.isComposite) {
    return [{ role: 'character', token: ref.token, name: ref.name }]
  }
  const bindings: ReferenceImageBinding[] = []
  const hasWardrobe = ref.wardrobeSendIndex != null
  const hasIdentity = ref.identitySendIndex != null || !hasWardrobe
  if (hasIdentity) {
    bindings.push({
      role: 'identity',
      token: ref.token,
      name: ref.name,
      ...(!hasWardrobe && ref.wardrobeClause?.trim()
        ? { wardrobeDescription: ref.wardrobeClause.trim() }
        : {}),
    })
  }
  if (hasWardrobe) bindings.push({ role: 'wardrobe', token: ref.token, name: ref.name })
  return bindings
}

const personBindings = personBindingsForStillRef

export function formatPersonReferenceLegendLine(
  ref: StillPromptBoundRef,
  options?: { includeAttachedIdentityTraits?: boolean }
): string {
  const block = formatImagesAboveBinding(personBindings(ref))
  let line = block
    .split('\n')
    .filter((part) => part.trim() && part.trim() !== 'Use the images above.')
    .join(' ')
  if (
    options?.includeAttachedIdentityTraits &&
    ref.identityTraits?.trim() &&
    (ref.identitySendIndex != null || ref.isComposite)
  ) {
    line += ` Facial landmarks: ${ref.identityTraits.trim()} (verify exact 1:1 non-celebrity portrait geometry from the attached identity image; never substitute a celebrity or famous actor lookalike).`
  }
  return line
}

export function formatStillReferencesLegend(
  refs: StillPromptBoundRef[],
  shotType?: string | null,
  options?: {
    actionFraming?: string | null
    emptyCast?: boolean
    includeAttachedIdentityTraits?: boolean
  }
): string {
  if (refs.length === 0) return ''
  void shotType
  const lines = refs.map((ref) => {
    if (ref.kind === 'person') {
      return formatPersonReferenceLegendLine(ref, {
        includeAttachedIdentityTraits: options?.includeAttachedIdentityTraits,
      })
    }
    const named = ref.name?.trim() ? `${ref.token} (${ref.name})` : ref.token
    if (ref.kind === 'prop') {
      return `${named} is the object in the prop image of ${ref.token}. ${propScaleClause(ref.description, ref.name, ref.dimensions)}`
    }
    const baseLocationLine = `${named} is the place in the location image of ${ref.token}.`
    const isWide = isWideOrFullBodyShotType(shotType, options?.actionFraming)
    if (isWide || hasExplicitLocationScale(ref.description, ref.name, ref.canonicalScale)) {
      return `${baseLocationLine} ${locationScaleClause(ref.description, ref.name, ref.canonicalScale, { shotType, hasCharacters: !options?.emptyCast })}`
    }
    return baseLocationLine
  })
  return `${STILL_SECTION_REFERENCES}\nUse the images above.\n${lines.join('\n')}`
}

/** Recover bound refs from a stored still so a rewrite does not drop [REFERENCES]. */
export function parseStillReferencesLegend(text?: string | null): StillPromptBoundRef[] {
  const trimmed = (text || '').trim()
  if (!trimmed) return []
  const body = extractSection(trimmed, /\[REFERENCES\]/i, NEXT_SECTION)
  if (!body) return []

  const refs: StillPromptBoundRef[] = []
  for (const raw of body.split('\n')) {
    const line = raw.trim()
    if (!line) continue

    const person = line.match(/^(person\s*\[\d+\])\s*\(([^)]+)\)/i)
    if (person) {
      refs.push({
        kind: 'person',
        token: normalizePromptToken(person[1]),
        name: person[2].trim(),
        roleLabel: 'identity',
      })
      continue
    }

    const personEq = line.match(
      /^(person\s*\[\d+\])\s*=\s*(.+?)\s+—\s+([^:]+)(?::\s*.*)?$/i
    )
    if (personEq) {
      refs.push({
        kind: 'person',
        token: normalizePromptToken(personEq[1]),
        name: personEq[2].trim(),
        roleLabel: personEq[3].trim() || 'identity',
      })
      continue
    }

    const bound = line.match(
      /^((?:prop|location)\s*\[\d+\])\s*\(([^)]+)\)\s+is the (?:object in the prop image|place in the location image)/i
    )
    if (bound) {
      const token = normalizePromptToken(bound[1])
      const kind: StillPromptRefKind = token.toLowerCase().startsWith('location')
        ? 'location'
        : 'prop'
      refs.push({
        kind,
        token,
        name: bound[2].trim(),
        roleLabel: kind === 'location' ? 'library location' : 'library prop',
      })
      continue
    }

    const named = line.match(
      /^((?:prop|location)\s*\[\d+\])\s*=\s*(.+?)\s+—\s+([^:]+)(?::\s*.*)?$/i
    )
    if (!named) continue
    const token = normalizePromptToken(named[1])
    const kind: StillPromptRefKind = token.toLowerCase().startsWith('location')
      ? 'location'
      : 'prop'
    refs.push({
      kind,
      token,
      name: named[2].trim(),
      roleLabel: named[3].trim() || (kind === 'location' ? 'library location' : 'library prop'),
    })
  }
  return refs
}

function normalizePromptToken(token: string): string {
  return token.replace(/\s+/g, ' ').replace(/^(person|prop|location)\s*\[/i, (_, kind) => `${kind.toLowerCase()} [`)
}

export function stillRefsFromNamedLibrary(args: {
  people?: Array<{ name?: string; token?: string }>
  props?: Array<{ name?: string; token?: string }>
  locations?: Array<{ name?: string; token?: string; currentSetState?: boolean }>
  castInFrame?: string[] | null
}): StillPromptBoundRef[] {
  const refs: StillPromptBoundRef[] = []
  const castInFrame = args.castInFrame
  const castProvided = Array.isArray(castInFrame)
  const cast = (castInFrame ?? []).map((name) => name.trim()).filter(Boolean)
  const people = args.people ?? []
  const namedPeople = castProvided
    ? cast.map((name) => people.find((person) => person.name?.trim() === name) ?? { name })
    : people.filter((person) => person.name?.trim())

  namedPeople.forEach((person, index) => {
    const name = person.name?.trim()
    if (!name) return
    refs.push({
      kind: 'person',
      token: person.token?.trim() || `person [${index + 1}]`,
      name,
      roleLabel: 'identity',
    })
  })

  const props = (args.props ?? []).filter((item) => item.name?.trim())
  props.forEach((item, index) => {
    refs.push({
      kind: 'prop',
      token: item.token?.trim() || buildPropPromptToken(index + 1),
      name: item.name!.trim(),
      roleLabel: 'library prop',
    })
  })

  const locations = (args.locations ?? []).filter((item) => item.name?.trim())
  locations.forEach((item, index) => {
    refs.push({
      kind: 'location',
      token: item.token?.trim() || buildLocationPromptToken(index + 1),
      name: item.name!.trim(),
      roleLabel: 'library location',
      currentSetState: item.currentSetState,
    })
  })

  return refs
}

export function stillRefsFromAttachedImages(args: {
  selected: Array<{
    sendIndex?: number
    propName?: string
    locationName?: string
    characterName?: string
    refRole?: string
    role?: string
    promptToken?: string
    propDescription?: string
    propDimensions?: string
    locationDescription?: string
    canonicalScale?: Partial<LocationCanonicalScale>
    currentSetState?: boolean
  }>
  characterReferences: Array<{
    name: string
    promptToken?: string
    subjectOrdinal?: number
    appearanceDescription?: string | null
    visionDescription?: string | null
    hairStyle?: string
    hairColor?: string
    height?: string | null
    gender?: string | null
    wardrobeDescription?: string | null
    defaultWardrobe?: string | null
    wardrobeAccessories?: string | null
  }>
  /** Unused for attached identity/wardrobe images unless Pro landmark lock is on. */
  identityTraitsWordCap?: number
  /**
   * Pro 560-token plates: put short vision-derived landmarks on the person
   * legend line. Flash binds by send index only.
   */
  includeAttachedIdentityTraits?: boolean
  /**
   * Keep composed `prop [1]` / `location [1]` tokens instead of rewriting them
   * to the image send index. Pro interleaved pairs use role-stable tokens.
   */
  preferLibraryPromptTokens?: boolean
}): StillPromptBoundRef[] {
  const refs: StillPromptBoundRef[] = []
  const seenPerson = new Set<string>()
  const personSlots = new Map<
    string,
    { identitySendIndex?: number; wardrobeSendIndex?: number; isComposite: boolean }
  >()

  for (const entry of args.selected) {
    if (!entry.characterName) continue
    const slot = personSlots.get(entry.characterName) ?? {
      identitySendIndex: undefined,
      wardrobeSendIndex: undefined,
      isComposite: false,
    }
    if (entry.refRole === 'identity') {
      slot.identitySendIndex = entry.sendIndex
    } else if (entry.refRole === 'wardrobe-diptych') {
      if (slot.identitySendIndex == null) {
        slot.identitySendIndex = entry.sendIndex
        slot.isComposite = true
      } else {
        slot.wardrobeSendIndex = entry.sendIndex
      }
    } else if (entry.refRole === 'wardrobe') {
      slot.wardrobeSendIndex = entry.sendIndex
    }
    personSlots.set(entry.characterName, slot)
  }

  for (const entry of args.selected) {
    const sendIndex = entry.sendIndex
    if (entry.characterName && (entry.refRole === 'identity' || entry.refRole === 'wardrobe-diptych')) {
      if (seenPerson.has(entry.characterName)) continue
      seenPerson.add(entry.characterName)
      const char = args.characterReferences.find((c) => c.name === entry.characterName)
      const token =
        char?.promptToken ||
        (char?.subjectOrdinal != null
          ? buildIdentityPromptToken(char.subjectOrdinal)
          : sendIndex != null
            ? buildIdentityPromptToken(sendIndex)
            : '')
      if (!token) continue
      const slot = personSlots.get(entry.characterName)
      refs.push({
        kind: 'person',
        token,
        name: entry.characterName,
        roleLabel: slot?.isComposite ? 'character reference' : 'identity',
        identityTraits: args.includeAttachedIdentityTraits
          ? buildIdentityTraitsClause({
              appearanceDescription: char?.appearanceDescription,
              visionDescription: char?.visionDescription,
              hairStyle: char?.hairStyle,
              hairColor: char?.hairColor,
              height: char?.height,
              gender: char?.gender,
              wordCap: args.identityTraitsWordCap,
            })
          : undefined,
        wardrobeClause:
          !slot?.isComposite && slot?.wardrobeSendIndex == null
            ? formatWardrobeLegendClause(
                char?.wardrobeDescription || char?.defaultWardrobe,
                char?.wardrobeAccessories
              )
            : undefined,
        identitySendIndex: slot?.identitySendIndex,
        wardrobeSendIndex: slot?.isComposite ? undefined : slot?.wardrobeSendIndex,
        isComposite: slot?.isComposite,
        ...(char?.height?.trim() ? { height: char.height.trim() } : {}),
      })
      continue
    }

    if (entry.propName && (entry.promptToken || sendIndex != null)) {
      refs.push({
        kind: 'prop',
        token: args.preferLibraryPromptTokens
          ? (entry.promptToken as string) || buildPropPromptToken(sendIndex as number)
          : sendIndex != null
            ? buildPropPromptToken(sendIndex)
            : (entry.promptToken as string),
        name: entry.propName,
        roleLabel: 'library prop',
        description: entry.propDescription,
        dimensions: entry.propDimensions,
      })
      continue
    }

    if ((entry.locationName || entry.role === 'location') && (entry.promptToken || sendIndex != null)) {
      refs.push({
        kind: 'location',
        token: args.preferLibraryPromptTokens
          ? (entry.promptToken as string) || buildLocationPromptToken(sendIndex as number)
          : sendIndex != null
            ? buildLocationPromptToken(sendIndex)
            : (entry.promptToken as string),
        name: entry.locationName || 'Location',
        roleLabel: 'library location',
        description: entry.locationDescription,
        canonicalScale: entry.canonicalScale,
        currentSetState: entry.currentSetState,
      })
    }
  }

  return refs
}

function styleAlreadyHasPhotoreal(style: string): boolean {
  return /photorealistic|live-action|live action|photographed on real camera/i.test(style)
}

/**
 * Fold caller exclusions into the section, skipping what is already stated.
 *
 * An assembled still is persisted and re-assembled, so the parsed section
 * already carries everything a previous pass added; the containment check is
 * what keeps re-assembly byte-stable.
 */
function exclusionTermKey(term: string): string {
  return term.toLowerCase().replace(/[.\s]+$/g, '').replace(/\s+/g, ' ').trim()
}

function isPipReproductionExclusionTerm(term: string): boolean {
  const normalized = term.toLowerCase()
  for (const prime of PIP_REPRODUCTION_EXCLUSION_TERMS) {
    if (prime === 'pip') {
      if (/\bpip\b/.test(normalized)) return true
      continue
    }
    if (normalized.includes(prime)) return true
  }
  return false
}

/** Drop layout primes from `[EXCLUSIONS]` so persisted #329 copy cannot re-prime Gemini. */
function stripPipReproductionFromExclusions(text: string): string {
  if (!text.trim()) return text
  const parsed = parseExclusionBlock(text)
  const terms = unionExclusionTerms(parsed.terms.filter((term) => !isPipReproductionExclusionTerm(term)))
  const tails = unionExclusionTerms(parsed.tails.filter((term) => !isPipReproductionExclusionTerm(term)))
  const avoid = terms.length > 0 ? `Strictly Avoid: ${terms.join(', ')}.` : ''
  return [avoid, ...tails].filter(Boolean).join(' ')
}

function unionExclusionTerms(terms: string[]): string[] {
  const kept: string[] = []
  for (const term of terms) {
    const trimmed = term.replace(/[.\s]+$/g, '').trim()
    if (!trimmed) continue
    const key = exclusionTermKey(trimmed)
    const existing = kept.findIndex((item) => {
      const other = exclusionTermKey(item)
      return other === key || other.includes(key) || key.includes(other)
    })
    if (existing === -1) {
      kept.push(trimmed)
      continue
    }
    if (trimmed.length > kept[existing].length) kept[existing] = trimmed
  }
  return kept
}

function parseExclusionBlock(text: string): { terms: string[]; tails: string[] } {
  const terms: string[] = []
  const tails: string[] = []
  for (const raw of text.split(/\n+/)) {
    const part = raw.trim()
    if (!part) continue
    const isAvoid = /^strictly avoid:/i.test(part)
    const stripped = part.replace(/^strictly avoid:\s*/i, '')
    if (isAvoid) {
      const sentences = stripped.split(/(?<=\.)\s+/)
      const first = sentences.shift() ?? ''
      terms.push(...first.split(',').map((item) => item.trim()).filter(Boolean))
      for (const sentence of sentences) {
        const tail = sentence.trim()
        if (tail) tails.push(tail)
      }
    } else {
      tails.push(part)
    }
  }
  return { terms, tails }
}

/**
 * Fold caller exclusions into one Strictly Avoid paragraph, unioning terms
 * instead of appending a second copy of mannequin/cartoon/anatomy.
 */
function mergeExclusions(base: string, extra?: string): string {
  const recoveredBase = recoverLeakedActionFromExclusions(base)
  const recoveredExtra = recoverLeakedActionFromExclusions(extra ?? '')
  const primary = formatExclusionParagraph(recoveredBase.exclusions)
  const addition = formatExclusionParagraph(recoveredExtra.exclusions)
  let merged: string
  if (!addition) {
    merged = primary
  } else if (!primary) {
    merged = addition
  } else if (primary.toLowerCase().includes(addition.toLowerCase())) {
    merged = primary
  } else {
    const parsed = parseExclusionBlock(`${primary}\n${addition}`)
    const terms = unionExclusionTerms(parsed.terms)
    const tails = unionExclusionTerms(parsed.tails)
    const avoid = terms.length > 0 ? `Strictly Avoid: ${terms.join(', ')}.` : ''
    merged = [avoid, ...tails].filter(Boolean).join(' ')
  }
  return stripPipReproductionFromExclusions(merged)
}

export function assembleStructuredStillPrompt(input: {
  actionOrStructured: string
  refs?: StillPromptBoundRef[]
  photorealisticAnchor?: string
  artStyle?: string | null
  includeCandid?: boolean
  exclusions?: string
  shotType?: string
  allowTypography?: boolean
  includeAttachedIdentityTraits?: boolean
  /**
   * Designer/director interleaved pairs: omit the `[REFERENCES]` wall (descriptors
   * already sit on the plates) and do not cite that section from `[TASK]`.
   */
  omitReferencesSection?: boolean
  /** Keep explicitly attached prop plates even when frozenMoment paraphrases the noun. */
  keepAttachedProps?: boolean
}): string {
  const parsed = parseStillPromptSource(input.actionOrStructured)
  const styleSignal = input.artStyle?.trim() || parsed.style
  const isStylized = Boolean(styleSignal && !isPhotorealisticArtStyle(styleSignal))
  const boundRefs =
    input.refs && input.refs.length > 0
      ? input.refs
      : parseStillReferencesLegend(input.actionOrStructured)
  const tokenizedAction = replaceLibraryNamesWithTokens(parsed.actionFraming, boundRefs)
  const locationToken = boundRefs.find((ref) => ref.kind === 'location')?.token
  const fixtureBoundAction = bindMountedFixturesToLocationToken(tokenizedAction, locationToken)
  const actionFraming = enrichActionFramingWithCastPerformance({
    actionFraming: fixtureBoundAction,
    castNames: [],
    shotType: input.shotType,
  })
  const refs = propsUsedInAction(boundRefs, actionFraming, input.keepAttachedProps)
  const emptyCast = stillActionHasEmptyCast(actionFraming)
  const shot = resolveStillShotClass(input.shotType, actionFraming)

  const stillLines = input.omitReferencesSection
    ? []
    : [isStylized ? STYLIZED_STILL_PURPOSE_LINE : STILL_PURPOSE_LINE]
  if (isWideEstablishingShotType(shot.shotHint || input.shotType)) {
    stillLines.push(STILL_WIDE_SPATIAL_LINE)
  }
  if (input.includeCandid) {
    stillLines.push(beatFrameCandidActionConstraint(shot.shotHint || input.shotType))
  }
  if (actionFraming) {
    stillLines.push(`Action/Framing: ${actionFraming}`)
  }
  const inFrameLine = formatUnboundRefsInFrameLine(refs, actionFraming, input.shotType)
  if (inFrameLine) {
    stillLines.push(inFrameLine)
  }

  let style = parsed.style
  if (isStylized && !style && input.artStyle?.trim()) {
    style = describeArtStyleAnchor(input.artStyle)
  }
  if (
    !isStylized &&
    input.photorealisticAnchor &&
    !styleAlreadyHasPhotoreal(style) &&
    !styleAlreadyHasPhotoreal(actionFraming)
  ) {
    style = joinPromptBlocks(style, input.photorealisticAnchor)
  }

  const baseExclusions = isStylized
    ? sanitizeStylizedExclusions(parsed.exclusions) ||
      defaultStillExclusions(input.allowTypography, true)
    : parsed.exclusions || defaultStillExclusions(input.allowTypography)
  const extraExclusions = isStylized
    ? sanitizeStylizedExclusions(input.exclusions)
    : input.exclusions
  const mergedExclusions = mergeExclusions(baseExclusions, extraExclusions)
  const exclusions = input.allowTypography
    ? stripTypographyExclusionLanguage(mergedExclusions)
    : mergedExclusions

  const bindingLead = formatImagesAboveBinding(
    refs.flatMap((ref) =>
      ref.kind === 'person'
        ? personBindings(ref)
        : [
            {
              role: ref.kind,
              token: ref.token,
              name: ref.name,
            } satisfies ReferenceImageBinding,
          ]
    )
  )

  return joinPromptBlocks(
    input.omitReferencesSection ? bindingLead : '',
    input.omitReferencesSection
      ? ''
      : formatStillReferencesLegend(refs, input.shotType, {
          actionFraming,
          emptyCast,
          includeAttachedIdentityTraits: input.includeAttachedIdentityTraits,
        }),
    `${STILL_SECTION_TASK}\n${[
      input.omitReferencesSection
        ? isStylized
          ? STYLIZED_STILL_TASK_PRO_LEAD
          : STILL_TASK_PRO_LEAD
        : '',
      ...stillTaskLines(input.shotType, {
        allowTypography: input.allowTypography,
        actionFraming,
        emptyCast,
        refs,
        occupancyMode: input.omitReferencesSection ? 'paired' : 'references-section',
        includeAttachedIdentityTraits:
          Boolean(input.omitReferencesSection && input.includeAttachedIdentityTraits),
        stylized: isStylized,
      }),
    ]
      .filter(Boolean)
      .join('\n')}`,
    `${STILL_SECTION_STILL}\n${stillLines.join('\n')}`,
    style ? `${STILL_SECTION_STYLE}\n${style}` : '',
    `${STILL_SECTION_EXCLUSIONS}\n${exclusions}`
  )
}

const STRUCTURED_STILL_HEADER = /\[(?:REFERENCES|TASK|STILL)\]/

/** Structured still body, including a `SCENE PROMPT:` wrapper if present. */
export function extractStructuredStillBody(prompt: string): string {
  const scene = prompt.indexOf('SCENE PROMPT:')
  const search = scene >= 0 ? prompt.slice(scene) : prompt
  const start = search.search(STRUCTURED_STILL_HEADER)
  if (start < 0) return ''
  const body = search.slice(start)
  const crit = body.search(/\nCRITICAL REQUIREMENTS:/)
  return (crit >= 0 ? body.slice(0, crit) : body).trim()
}

export function replaceStructuredStillBody(prompt: string, nextStill: string): string {
  const replacement = nextStill.trim()
  const sceneIdx = prompt.indexOf('SCENE PROMPT:')
  const searchFrom = sceneIdx >= 0 ? sceneIdx : 0
  const prefix = prompt.slice(0, searchFrom)
  const rest = prompt.slice(searchFrom)
  const stillStartRel = rest.search(STRUCTURED_STILL_HEADER)
  if (stillStartRel < 0) {
    if (sceneIdx >= 0) return `${prefix}${rest.trim()}\n${replacement}`
    return replacement
  }
  const beforeStill = rest.slice(0, stillStartRel)
  const fromStill = rest.slice(stillStartRel)
  const crit = fromStill.search(/\nCRITICAL REQUIREMENTS:/)
  const tail = crit >= 0 ? fromStill.slice(crit) : ''
  return `${prefix}${beforeStill}${replacement}${tail}`
}

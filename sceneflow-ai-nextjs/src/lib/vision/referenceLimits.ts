import {
  buildIdentityReferenceLabel,
  buildWardrobeDiptychReferenceLabel,
  buildWardrobeReferenceLabel,
} from '@/lib/character/characterReferenceAssembly'
import { buildLocationReferenceLabel } from '@/lib/vision/locationReferencePrompts'
import { isFurnitureProp, propScaleClause } from '@/lib/imagen/propScaleClause'
import type { LocationCanonicalScale } from '@/lib/imagen/locationScaleClause'
import { isFaceCloseUpShot, resolveStillShotClass } from '@/lib/imagen/stillFramingNormalize'

export const MAX_VERTEX_GEMINI_REFERENCE_IMAGES = 8
/** Google Cloud Gemini Omni 1.2 Flash supports up to 10 reference images (keep human plates <= 4). */
export const MAX_OMNI_VIDEO_REFERENCE_IMAGES = 10
export const MAX_REFERENCE_IMAGES_ECO = 3
/**
 * Express draft beats on `gemini-3.1-flash-image`.
 *
 * The eco cap of 3 is a Fal Kling element budget, and reusing it on Vertex
 * multimodal silently dropped wardrobe and location references the moment a
 * scene had two characters — identity has top priority, so the survivors were
 * faces with no outfit and `remapReferenceNumbersInPrompt` nulled the mentions
 * of everything else. Flash takes more than three inline images; six covers two
 * fully referenced subjects plus a location.
 */
export const MAX_REFERENCE_IMAGES_FLASH_ANIMATIC = 6
/** Fal Kling O3 Omni: max 10 total elements + image_urls */
export const MAX_REFERENCE_IMAGES_PRO = 10
export const MAX_FAL_KLING_REFERENCE_SLOTS = 10
/**
 * Vertex Gemini character-consistency ceiling across human-bearing plates.
 *
 * Google documents max 4 character-consistency images on Nano Banana 2 / 2.1 / 3
 * and max 5 on Nano Banana Pro (`gemini-3-pro-image`). Because full-body wardrobe
 * plates also contain faces and human figures, sending discrete identity +
 * wardrobe plates for 3+ characters produces 6+ human plates and causes identity
 * blending across subjects on wide shots.
 */
export const MAX_GEMINI_CHARACTER_PLATES = 4

export type VertexImageTier = 'eco' | 'designer' | 'director'

export function getMaxReferenceImagesForTier(
  tier: VertexImageTier,
  options?: { flashAnimatic?: boolean }
): number {
  if (tier !== 'eco') return MAX_REFERENCE_IMAGES_PRO
  return options?.flashAnimatic ? MAX_REFERENCE_IMAGES_FLASH_ANIMATIC : MAX_REFERENCE_IMAGES_ECO
}

/**
 * Final/Pro stills send discrete face-cropped identity + wardrobe plates whenever
 * both the total plate count fits under MAX_REFERENCE_IMAGES_PRO (10) AND the
 * character-plate count fits within MAX_GEMINI_CHARACTER_PLATES (4). Flash draft
 * animatics or 3+ character dual-ref casts consolidate into Face-Primary cards
 * so each cast member occupies 1 character slot instead of 2; face close-ups
 * omit wardrobe plates separately.
 */
export function shouldUseWardrobeDiptychForPro(args: {
  includeWardrobeDiptych: boolean
  isBeatCloseUpFraming: boolean
  useFlashDraftTier: boolean
  discretePlateCount: number
  discreteCharacterPlateCount?: number
  maxProPlates?: number
  maxCharacterPlates?: number
}): boolean {
  if (!args.includeWardrobeDiptych || args.isBeatCloseUpFraming) return false
  if (args.useFlashDraftTier) return true
  const maxProPlates = args.maxProPlates ?? MAX_REFERENCE_IMAGES_PRO
  if (args.discretePlateCount > maxProPlates) return true
  const maxCharacterPlates = args.maxCharacterPlates ?? MAX_GEMINI_CHARACTER_PLATES
  return (
    args.discreteCharacterPlateCount != null &&
    args.discreteCharacterPlateCount > maxCharacterPlates
  )
}

/**
 * Auto-upgrade eco to designer when any reference images are needed.
 * Reference-bearing generations use designer tier (10 refs for Fal Kling O3), not eco (3 refs).
 */
export function resolveEffectiveImageTier(args: {
  modelTier?: VertexImageTier
  distinctCharacterCount: number
  totalWantedRefs: number
  /** Express animatic beats keep the eco (flash) tier even with references attached. */
  allowEcoWithReferences?: boolean
}): VertexImageTier {
  const baseTier = args.modelTier ?? 'designer'
  if (
    baseTier === 'eco' &&
    !args.allowEcoWithReferences &&
    (args.totalWantedRefs > 0 || args.distinctCharacterCount >= 1)
  ) {
    return 'designer'
  }
  return baseTier
}

export function buildSubjectCountGuardrail(
  entries: Array<{ characterName: string; subjectOrdinal: number }>
): string {
  if (entries.length < 2) return ''
  const peopleList = entries
    .map((entry) => `person [${entry.subjectOrdinal}] (${entry.characterName})`)
    .join(' and ')
  return (
    `SUBJECT COUNT: EXACTLY ${entries.length} people in this image - ${peopleList}. ` +
    `Do NOT add, invent, or duplicate any other people. ` +
    `Wardrobe, prop, and location reference images are NOT additional people.`
  )
}

export type ReferencePriorityRole =
  | 'identity'
  | 'wardrobe'
  | 'location'
  | 'prop-critical'
  | 'prop-important'
  | 'prop-other'

export type CharacterRefRole = 'identity' | 'wardrobe' | 'wardrobe-diptych'

export interface PrioritizedReferenceImage {
  imageUrl: string
  name: string
  role: ReferencePriorityRole
  importance?: string
  /** 1-based index assigned during assembly (embedded in labels before cap). */
  provisionalIndex?: number
  /** 1-based index in final multimodal send order (matches prompt Reference image N). */
  sendIndex?: number
  characterName?: string
  refRole?: CharacterRefRole
  /** Discrete headshot portrait URL when `refRole === 'wardrobe-diptych'` can be downgraded on close-ups. */
  fallbackIdentityUrl?: string
  propName?: string
  locationName?: string
  originalOrder?: number
  /**
   * Prompt token the still text uses for this plate.
   * After `selectReferenceImagesInOrder`, prop/location tokens equal send index
   * (`prop [3]`, `location [4]`) so `[N]` cannot mean both a person and a location.
   */
  promptToken?: string
  /** Library description; used to lock prop scale on the image label. */
  propDescription?: string
  /** Explicit physical dimensions for the prop (e.g. "12 inches long, handheld"). */
  propDimensions?: string
  /** Location description; used to lock door/ceiling scale on the send-time overlay. */
  locationDescription?: string
  /** Location INT/EXT indicator from script heading; used to skip exterior scale overlays. */
  locationIntExt?: string
  /** Explicit canonical architectural scale for the location. */
  canonicalScale?: Partial<LocationCanonicalScale>
  /** True when this plate is a post-change location version, not the intact base. */
  currentSetState?: boolean
  /** Person token index the scene prompt uses for this character. */
  subjectOrdinal?: number
  /** Character height phrase (e.g. "6-foot tall"). */
  characterHeight?: string
  /** Consistent scene wardrobe text when no separate wardrobe image is attached. */
  wardrobeDescription?: string
  /** Portrait-verified permanent facial traits (skin, hair, facial hair, age). */
  identityTraits?: string
}

/**
 * Label builders a caller can substitute. The image pipeline names references
 * by send index and person token; the video pipeline names them by `Char_`
 * alias because its prompt text is written that way.
 */
export interface ReferenceLabelOptions {
  buildIdentityLabel?: (name: string, index: number, personTokenIndex?: number) => string
  buildWardrobeLabel?: (name: string, index: number, personTokenIndex?: number) => string
  buildDiptychLabel?: (name: string, index?: number, personTokenIndex?: number) => string
  buildPropLabel?: (
    name: string,
    index: number,
    promptToken?: string,
    description?: string
  ) => string
  buildLocationLabel?: (name: string, index: number, promptToken?: string) => string
  /**
   * Send location after in-action props (characters, props, location last).
   * Cap priority still ranks location above extra props so the set plate is
   * not the first thing dropped.
   */
  locationLast?: boolean
}

export type ReferenceIndexMap = Map<number, number | null>

/** Rewrite a composed `prop [1]` / `location [1]` token to the send-index token. */
export interface LibraryPromptTokenRewrite {
  from: string
  to: string
}

function sendBoundLibraryToken(
  ref: Pick<PrioritizedReferenceImage, 'propName' | 'locationName' | 'promptToken'>,
  sendIndex: number
): string | undefined {
  if (ref.propName) return `prop [${sendIndex}]`
  if (ref.locationName) return `location [${sendIndex}]`
  return ref.promptToken
}

function replaceExactLibraryToken(text: string, from: string, to: string): string {
  const match = from.match(/^(person|prop|location)\s*\[(\d+)\]$/i)
  if (!match) return text.split(from).join(to)
  const pattern = new RegExp(`\\b${match[1]}\\s*\\[${match[2]}\\](?!\\d)`, 'gi')
  return text.replace(pattern, to)
}

/**
 * Replace library `prop [N]` / `location [N]` tokens with send-index tokens.
 * Two-phase so `location [1] → location [4]` cannot cascade into another rewrite.
 */
export function remapLibraryPromptTokens(
  text: string,
  rewrites: LibraryPromptTokenRewrite[]
): string {
  const actual = rewrites.filter((entry) => entry.from && entry.to && entry.from !== entry.to)
  if (!text || actual.length === 0) return text

  let result = text
  const placeholders = actual.map((entry, index) => ({
    ...entry,
    token: `\u0000LIBTOK${index}\u0000`,
  }))
  for (const entry of placeholders) {
    result = replaceExactLibraryToken(result, entry.from, entry.token)
  }
  for (const entry of placeholders) {
    result = result.split(entry.token).join(entry.to)
  }
  return result
}

const ROLE_PRIORITY: Record<ReferencePriorityRole, number> = {
  identity: 0,
  wardrobe: 1,
  location: 2,
  'prop-critical': 3,
  'prop-important': 4,
  'prop-other': 5,
}

/** Send-order ranks when a beat frame wants the location plate last. */
const LOCATION_LAST_SEND_PRIORITY: Record<ReferencePriorityRole, number> = {
  identity: 0,
  wardrobe: 1,
  'prop-critical': 2,
  'prop-important': 3,
  'prop-other': 4,
  location: 5,
}

function sendOrderPriority(
  role: ReferencePriorityRole,
  locationLast?: boolean
): number {
  if (locationLast) return LOCATION_LAST_SEND_PRIORITY[role]
  return ROLE_PRIORITY[role]
}

/**
 * A held prop sits after identity and before the wardrobe plate.
 * Furniture stays with the other set pieces, after wardrobe.
 */
function beatFrameSendRank(
  ref: Pick<PrioritizedReferenceImage, 'role' | 'propName' | 'propDescription'>,
  locationLast?: boolean
): number {
  const base = sendOrderPriority(ref.role, locationLast)
  if (
    locationLast &&
    ref.propName &&
    !isFurnitureProp(ref.propDescription, ref.propName)
  ) {
    return 0.5
  }
  return base
}

function propRole(importance?: string): ReferencePriorityRole {
  if (importance === 'critical') return 'prop-critical'
  if (importance === 'important') return 'prop-important'
  return 'prop-other'
}

/**
 * Face CU/MCU: a full-body wardrobe plate spends Pro's 560 visual tokens on a
 * standing figure and outvotes the identity headshot. Keep identity (+ location/
 * props). Outfit stays in TASK / identity-caption text.
 */
export function omitWardrobePlatesForFaceCloseUp<
  T extends {
    imageUrl?: string
    role?: ReferencePriorityRole
    refRole?: CharacterRefRole
    characterName?: string
    fallbackIdentityUrl?: string
  }
>(
  refs: T[],
  shotType?: string | null,
  actionFraming?: string | null
): { kept: T[]; dropped: T[] } {
  // Action/Framing can open with "Close-Up, high angle" while the stored
  // shot type is only the angle. The composed line is what the model sees.
  const shotHint = resolveStillShotClass(shotType, actionFraming).shotHint || shotType
  if (!isFaceCloseUpShot(shotHint)) {
    return { kept: refs, dropped: [] }
  }

  const charactersWithIdentity = new Set(
    refs
      .filter(
        (ref) => ref.refRole === 'identity' || ref.refRole === 'wardrobe-diptych'
      )
      .map((ref) => ref.characterName)
      .filter((name): name is string => Boolean(name))
  )

  const kept: T[] = []
  const dropped: T[] = []
  for (const ref of refs) {
    if (
      ref.refRole === 'wardrobe' &&
      ref.characterName &&
      charactersWithIdentity.has(ref.characterName)
    ) {
      dropped.push(ref)
      continue
    }
    // A 16:9 PiP character sheet is mostly a standing full-body figure with a small
    // corner headshot inset; on Face CU/MCU/ECU it biases pose/framing toward full
    // body and starves facial detail. Swap to the discrete portrait when available.
    if (
      ref.refRole === 'wardrobe-diptych' &&
      typeof ref.fallbackIdentityUrl === 'string' &&
      ref.fallbackIdentityUrl.trim().length > 0 &&
      ref.fallbackIdentityUrl.trim() !== ref.imageUrl
    ) {
      dropped.push(ref)
      kept.push({
        ...ref,
        imageUrl: ref.fallbackIdentityUrl.trim(),
        role: 'identity',
        refRole: 'identity',
      })
      continue
    }
    kept.push(ref)
  }
  return { kept, dropped }
}

export function prioritizeReferenceImages(
  refs: PrioritizedReferenceImage[],
  maxCount: number = MAX_VERTEX_GEMINI_REFERENCE_IMAGES
): { selected: PrioritizedReferenceImage[]; dropped: PrioritizedReferenceImage[] } {
  const sorted = [...refs].sort((a, b) => {
    const roleDiff = ROLE_PRIORITY[a.role] - ROLE_PRIORITY[b.role]
    if (roleDiff !== 0) return roleDiff
    return a.name.localeCompare(b.name)
  })

  return {
    selected: sorted.slice(0, maxCount),
    dropped: sorted.slice(maxCount),
  }
}

function applySendIndexLabel(
  ref: PrioritizedReferenceImage,
  sendIndex: number,
  labelOptions?: ReferenceLabelOptions
): string {
  const buildIdentity = labelOptions?.buildIdentityLabel ?? buildIdentityReferenceLabel
  const buildWardrobe = labelOptions?.buildWardrobeLabel ?? buildWardrobeReferenceLabel
  const buildDiptych = labelOptions?.buildDiptychLabel ?? buildWardrobeDiptychReferenceLabel

  if (ref.refRole === 'wardrobe-diptych' && ref.characterName) {
    return buildDiptych(ref.characterName, sendIndex, ref.subjectOrdinal)
  }
  if (ref.refRole === 'identity' && ref.characterName) {
    return buildIdentity(ref.characterName, sendIndex, ref.subjectOrdinal)
  }
  if (ref.refRole === 'wardrobe' && ref.characterName) {
    return buildWardrobe(ref.characterName, sendIndex, ref.subjectOrdinal)
  }
  if (ref.propName) {
    return labelOptions?.buildPropLabel
      ? labelOptions.buildPropLabel(
          ref.propName,
          sendIndex,
          ref.promptToken,
          ref.propDescription
        )
      : `Prop reference ${sendIndex}: ${ref.propName}: ${propScaleClause(ref.propDescription, ref.propName, ref.propDimensions)}`
  }
  if (ref.locationName) {
    return labelOptions?.buildLocationLabel
      ? labelOptions.buildLocationLabel(ref.locationName, sendIndex, ref.promptToken)
      : buildLocationReferenceLabel(ref.locationName, sendIndex)
  }
  return ref.name
}

/**
 * Priority-cap reference images but preserve original assembly order for multimodal send.
 * Renumbers survivors to sendIndex 1..N so prompt labels match image positions.
 */
export function selectReferenceImagesInOrder(
  refs: PrioritizedReferenceImage[],
  maxCount: number = MAX_VERTEX_GEMINI_REFERENCE_IMAGES,
  labelOptions?: ReferenceLabelOptions & {
    /** When true, group survivors by role (identity, wardrobe, location, props) for contiguous person tokens. */
    groupByRole?: boolean
    /**
     * Keep composed `prop [1]` / `location [1]` tokens so Pro interleaved pairs
     * and action text stay role-stable. Flash remaps to send index.
     */
    preserveLibraryPromptTokens?: boolean
  }
): {
  selected: PrioritizedReferenceImage[]
  dropped: PrioritizedReferenceImage[]
  indexMap: ReferenceIndexMap
  libraryTokenRewrites: LibraryPromptTokenRewrite[]
} {
  const tagged = refs.map((ref, originalOrder) => ({ ...ref, originalOrder }))
  const { selected: priorityKept } = prioritizeReferenceImages(tagged, maxCount)
  const keptUrls = new Set(priorityKept.map((r) => r.imageUrl))
  const groupByRole = Boolean(labelOptions?.groupByRole)
  const locationLast = Boolean(labelOptions?.locationLast)
  const preserveLibraryPromptTokens = Boolean(labelOptions?.preserveLibraryPromptTokens)

  const libraryTokenRewrites: LibraryPromptTokenRewrite[] = []
  const selected = tagged
    .filter((r) => keptUrls.has(r.imageUrl))
    .sort((a, b) => {
      if (groupByRole || locationLast) {
        const roleDiff = beatFrameSendRank(a, locationLast) - beatFrameSendRank(b, locationLast)
        if (roleDiff !== 0) return roleDiff
      }
      return (a.originalOrder ?? 0) - (b.originalOrder ?? 0)
    })
    .map((ref, idx) => {
      const sendIndex = idx + 1
      const promptToken = preserveLibraryPromptTokens
        ? ref.promptToken
        : sendBoundLibraryToken(ref, sendIndex)
      if (
        !preserveLibraryPromptTokens &&
        ref.promptToken &&
        promptToken &&
        ref.promptToken !== promptToken
      ) {
        libraryTokenRewrites.push({ from: ref.promptToken, to: promptToken })
      }
      const bound = { ...ref, sendIndex, promptToken }
      return {
        ...bound,
        name: applySendIndexLabel(bound, sendIndex, labelOptions),
      }
    })

  const dropped = tagged.filter((r) => !keptUrls.has(r.imageUrl))

  const indexMap: ReferenceIndexMap = new Map()
  for (const ref of tagged) {
    if (ref.provisionalIndex == null) continue
    const survivor = selected.find((s) => s.imageUrl === ref.imageUrl)
    indexMap.set(ref.provisionalIndex, survivor?.sendIndex ?? null)
  }

  return { selected, dropped, indexMap, libraryTokenRewrites }
}

/**
 * Remap reference number tokens in scene prompts after cap/renumber.
 * Maps old provisional indices to new send indices; drops mentions of removed refs.
 */
export function remapReferenceNumbersInPrompt(
  text: string,
  indexMap: ReferenceIndexMap
): string {
  if (!text || indexMap.size === 0) return text

  const remapNumber = (oldNum: number): string | null => {
    const mapped = indexMap.get(oldNum)
    if (mapped == null) return null
    return String(mapped)
  }

  let result = text

  // person [N] tokens are stable subject ordinals — do not remap them with image send indices
  result = result.replace(
    /(?:Reference image|Ref [Ii]mage)\s*(\d+)/g,
    (match, n) => {
      const remapped = remapNumber(parseInt(n, 10))
      return remapped == null ? '' : match.replace(n, remapped)
    }
  )

  result = result.replace(/\bRefs?\s+([\d,\s\-and]+)/gi, (match, group: string) => {
    const numbers = new Set<number>()
    const rangeParts = group.split(/,|\band\b/i)
    for (const part of rangeParts) {
      const trimmed = part.trim()
      const rangeMatch = trimmed.match(/^(\d+)\s*-\s*(\d+)$/)
      if (rangeMatch) {
        const start = parseInt(rangeMatch[1], 10)
        const end = parseInt(rangeMatch[2], 10)
        for (let i = Math.min(start, end); i <= Math.max(start, end); i++) {
          numbers.add(i)
        }
      } else {
        const single = parseInt(trimmed, 10)
        if (Number.isFinite(single)) numbers.add(single)
      }
    }

    const remapped = [...numbers]
      .map((n) => remapNumber(n))
      .filter((n): n is string => n != null)
      .map((n) => parseInt(n, 10))
      .sort((a, b) => a - b)

    if (remapped.length === 0) return ''
    return `Refs ${remapped.join(', ')}`
  })

  const droppedIndices = [...indexMap.entries()]
    .filter(([, mapped]) => mapped == null)
    .map(([old]) => old)

  if (droppedIndices.length > 0) {
    console.warn(
      `[Scene Image] Dropped reference indices from prompt after tier cap: ${droppedIndices.join(', ')}`
    )
    const droppedPattern = new RegExp(
      `(?:Ref(?:erence)?\\s*[Ii]mage\\s*\\[?(${droppedIndices.join('|')})\\]?|(?:person|prop|location)\\s*\\[(${droppedIndices.join('|')})\\])`,
      'i'
    )
    result = result
      .split('\n')
      .filter((line) => !droppedPattern.test(line))
      .join('\n')
  }

  return result
    .split('\n')
    .map((line) =>
      line
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\s+([,.])/g, '$1')
        .replace(/,\s*,/g, ',')
        .trimEnd()
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function buildCharacterReferenceEntries(
  imageReferences: Array<{
    imageUrl: string
    refRole: CharacterRefRole
    characterName: string
    wardrobeDescription?: string
    identityTraits?: string
  }>,
  characterReferences: Array<{
    name: string
    identityImageUrl?: string
    hasDualReferences?: boolean
    hasWardrobeDiptych?: boolean
    subjectOrdinal?: number
    wardrobeSummary?: string
    wardrobeDescription?: string
    identityTraits?: string
  }>,
  buildIdentityLabel: (name: string, index: number, personTokenIndex?: number) => string,
  buildWardrobeLabel: (name: string, index: number, personTokenIndex?: number) => string,
  startIndex: number,
  buildDiptychLabel?: (name: string, index?: number, personTokenIndex?: number) => string
): PrioritizedReferenceImage[] {
  const entries: PrioritizedReferenceImage[] = []
  let refImageIndex = startIndex

  for (const ref of imageReferences) {
    refImageIndex++
    const matchingCharRef = characterReferences.find((cr) => cr.name === ref.characterName)
    const subjectOrdinal = matchingCharRef?.subjectOrdinal
    let label: string
    if (ref.refRole === 'wardrobe-diptych') {
      label = buildDiptychLabel
        ? buildDiptychLabel(ref.characterName, refImageIndex, subjectOrdinal)
        : `Diptych ref: ${ref.characterName} — LEFT=identity face, RIGHT=wardrobe outfit`
    } else if (ref.refRole === 'identity') {
      label = buildIdentityLabel(ref.characterName, refImageIndex, subjectOrdinal)
    } else if (matchingCharRef?.hasDualReferences) {
      label = buildWardrobeLabel(ref.characterName, refImageIndex, subjectOrdinal)
    } else {
      label = `Character reference ${refImageIndex}: ${ref.characterName} (mannequin outfit sheet)`
    }
    const wardrobeDescription =
      (ref.refRole === 'identity' && !matchingCharRef?.hasDualReferences) ||
      ref.refRole === 'wardrobe-diptych'
        ? ref.wardrobeDescription || matchingCharRef?.wardrobeSummary || matchingCharRef?.wardrobeDescription
        : undefined
    const identityTraits =
      ref.refRole === 'identity' || ref.refRole === 'wardrobe-diptych'
        ? ref.identityTraits || matchingCharRef?.identityTraits
        : undefined
    entries.push({
      imageUrl: ref.imageUrl,
      name: label,
      role: ref.refRole === 'identity' || ref.refRole === 'wardrobe-diptych' ? 'identity' : 'wardrobe',
      provisionalIndex: refImageIndex,
      characterName: ref.characterName,
      refRole: ref.refRole,
      ...(ref.refRole === 'wardrobe-diptych' && matchingCharRef?.identityImageUrl
        ? { fallbackIdentityUrl: matchingCharRef.identityImageUrl }
        : {}),
      subjectOrdinal,
      ...(wardrobeDescription ? { wardrobeDescription } : {}),
      ...(identityTraits ? { identityTraits } : {}),
    })
  }

  return entries
}

export function buildPropReferenceMappingLines(
  props: Array<{
    propName?: string
    sendIndex?: number
    promptToken?: string
    propDescription?: string
    propDimensions?: string
  }>
): string {
  const valid = props.filter((p) => p.propName && p.sendIndex)
  if (!valid.length) return ''
  const lines = valid
    .map((p) => {
      const token = p.promptToken || `prop [${p.sendIndex}]`
      const scaleClause =
        p.propDimensions?.trim() || p.propDescription?.trim()
          ? ` ${propScaleClause(p.propDescription, p.propName, p.propDimensions)}`
          : ''
      return (
        `- PROP REFERENCE (Ref Image [${p.sendIndex}] = ${token}): ${p.propName} — ` +
        `match shape, material, color, and design of ${token}.${scaleClause}`
      )
    })
    .join('\n')
  return `PROP REFERENCES (${valid.length}):\n${lines}\n\n`
}

export function buildPropReferenceEntries(
  objectImageReferences: Array<{
    imageUrl: string
    name: string
    importance?: string
    promptToken?: string
    description?: string
    dimensions?: string
  }>,
  startIndex: number
): PrioritizedReferenceImage[] {
  const entries: PrioritizedReferenceImage[] = []
  let refImageIndex = startIndex

  for (const obj of objectImageReferences) {
    refImageIndex++
    entries.push({
      imageUrl: obj.imageUrl,
      name: `Prop reference ${refImageIndex}: ${obj.name}`,
      role: propRole(obj.importance),
      importance: obj.importance,
      provisionalIndex: refImageIndex,
      propName: obj.name,
      promptToken: obj.promptToken,
      propDescription: obj.description,
      propDimensions: obj.dimensions,
    })
  }

  return entries
}

export function buildLocationReferenceEntry(
  location: {
    imageUrl: string
    location?: string
    name?: string
    description?: string
    intExt?: string
    promptToken?: string
    boundVersionId?: string | null
    canonicalScale?: Partial<LocationCanonicalScale>
  } | null | undefined,
  startIndex: number
): PrioritizedReferenceImage | null {
  if (!location?.imageUrl) return null
  const refImageIndex = startIndex + 1
  const locationName = location.location || location.name || 'Location'
  return {
    imageUrl: location.imageUrl,
    name: buildLocationReferenceLabel(locationName, refImageIndex),
    role: 'location',
    provisionalIndex: refImageIndex,
    locationName,
    locationDescription: location.description,
    ...(location.intExt ? { locationIntExt: location.intExt } : {}),
    canonicalScale: location.canonicalScale,
    promptToken: location.promptToken,
    currentSetState: Boolean(location.boundVersionId?.trim()),
  }
}

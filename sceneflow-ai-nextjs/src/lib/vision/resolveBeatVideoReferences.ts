/**
 * Resolve prioritized reference images for Omni REF video generation on a beat.
 */

import {
  formatConsistentWardrobeDescription,
  resolveCharacterReferencePair,
} from '@/lib/character/characterReferenceAssembly'
import { formatNextImageCaption } from '@/lib/vision/referenceImageBinding'
import { autoSanitizePrompt } from '@/utils/promptModerator'
import {
  formatLocationScaleDescriptor,
  hasExplicitLocationScale,
} from '@/lib/imagen/locationScaleClause'
import { extractPropScalePhrase, formatPropScaleDescriptor } from '@/lib/imagen/propScaleClause'
import {
  buildIdentityTraitsClause,
  extractCharacterHeightPhrase,
} from '@/lib/imagen/identityTraitsClause'
import { getSceneBeats, hasVisualStagingForCastFilter } from '@/lib/script/beatMigration'
import { isBeatFrameStale } from '@/lib/storyboard/syncBeatStillPrompt'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import type { LocationReference, VisualReference } from '@/types/visionReferences'
import { beatHasOpeningEnvironmentState } from '@/lib/vision/locationStateAnalysis'
import {
  resolveBeatFrameGenerationContext,
  shouldUseExplicitBeatReferences,
} from '@/lib/vision/beatFrameGenerationContext'
import { shouldRelabelRefs } from '@/lib/video/normalizeReferenceImages'
import {
  locationReferenceForGeneration,
} from '@/lib/vision/locationVersionResolve'
import {
  objectReferenceForGeneration,
  type PropBeatPosition,
} from '@/lib/vision/propVersionResolve'
import {
  buildCharacterReferenceEntries,
  buildLocationReferenceEntry,
  buildPropReferenceEntries,
  MAX_GEMINI_CHARACTER_PLATES,
  MAX_VERTEX_GEMINI_REFERENCE_IMAGES,
  selectReferenceImagesInOrder,
  type PrioritizedReferenceImage,
} from '@/lib/vision/referenceLimits'
import {
  isVerifiedAvatarBundle,
  type HostIdentityBundle,
} from '@/lib/continuity/hostEnrollmentService'
import { detectWardrobeOverrideInPrompt } from '@/lib/avatar/resolveAvatarHandles'

export type LabeledVideoReference = {
  url: string
  type: 'character' | 'style'
  name: string
  role?: PrioritizedReferenceImage['role']
  refRole?: PrioritizedReferenceImage['refRole']
  characterName?: string
  propName?: string
  locationName?: string
  promptToken?: string
  subjectOrdinal?: number
  wardrobeDescription?: string
  identityTraits?: string
}

export type ResolvedBeatVideoReferences = {
  refs: PrioritizedReferenceImage[]
  labeledRefs: LabeledVideoReference[]
  urlList: string[]
  warnings: string[]
}

export type ResolveBeatVideoReferencesArgs = {
  scene: Record<string, unknown>
  beat: SceneBeat | null | undefined
  sceneIndex?: number
  projectCharacters: Array<{
    id?: string
    name?: string
    referenceImage?: string
    height?: string
    gender?: string
    hairStyle?: string
    hairColor?: string
    appearanceDescription?: string
    visionDescription?: string
    defaultWardrobe?: string
    wardrobeAccessories?: string
    wardrobes?: unknown[]
    avatarHandle?: string | null
    hostIdentityBundle?: Partial<HostIdentityBundle> | null
  }>
  locationReferences: LocationReference[]
  objectReferences: VisualReference[]
  filmTitle?: string
  /** Opt-in: attach full-body wardrobe reference image alongside identity. Defaults to false (identity + wardrobe text). */
  includeWardrobeReferenceImages?: boolean
  /** Opt-in: attach stored PiP combined character card instead of discrete identity portrait. Defaults to false. */
  includeWardrobeDiptych?: boolean
}

function videoPersonToken(personTokenIndex?: number): string {
  return personTokenIndex != null ? `person [${personTokenIndex}]` : 'person [1]'
}

const TIGHT_UPPER_BODY_SHOT_RE =
  /\b(?:extreme\s+close[- ]?up|close[- ]?up|medium\s+close[- ]?up|ecu|cu|mcu|chest[- ]up|shoulders[- ]up|head[- ]and[- ]shoulders|bust\s+shot)\b/i

function isBeatTightUpperBodyShot(beat: SceneBeat | null | undefined): boolean {
  if (!beat?.beatDirection) return false
  const dir = beat.beatDirection
  const shotText = [dir.shotType, dir.startFrame, dir.frozenMoment].filter(Boolean).join(' ')
  return TIGHT_UPPER_BODY_SHOT_RE.test(shotText)
}

function videoIdentityLabel(
  _name: string,
  _index: number,
  personTokenIndex?: number,
  heightPhrase?: string,
  hasSeparateWardrobeImage?: boolean,
  identityTraits?: string
): string {
  const base = formatNextImageCaption({
    role: 'identity',
    token: videoPersonToken(personTokenIndex),
  })
  const details: string[] = []
  if (!hasSeparateWardrobeImage) {
    details.push(
      'Preserve exact facial structure, eyes, eyebrows, nose, lips, hair, facial hair, and skin tone from this portrait; ignore studio backdrop and portrait clothing.'
    )
  }
  if (identityTraits) {
    details.push(`Portrait features: ${identityTraits}.`)
  }
  if (heightPhrase) {
    details.push(`Scale: ${heightPhrase}.`)
  }
  return details.length > 0 ? `${base} ${details.join(' ')}` : base
}

function formatShortWardrobeSummary(
  wardrobe?: {
    name?: string
    description?: string
    accessories?: string
    appearanceNotes?: string
  } | null,
  fallback?: {
    defaultWardrobe?: string
    wardrobeAccessories?: string
  } | null,
  options?: {
    upperBodyOnly?: boolean
  }
): string | undefined {
  const formatted = formatConsistentWardrobeDescription(wardrobe, fallback, {
    wordCap: 36,
    upperBodyOnly: options?.upperBodyOnly,
  })
  if (!formatted) return undefined
  const sanitized = autoSanitizePrompt(formatted, { logChanges: false }).sanitizedPrompt
  return sanitized.trim() || undefined
}

function videoWardrobeLabel(
  _name: string,
  _index: number,
  personTokenIndex?: number,
  wardrobeSummary?: string
): string {
  const base = formatNextImageCaption({
    role: 'wardrobe',
    token: videoPersonToken(personTokenIndex),
  })
  return wardrobeSummary ? `${base} Outfit: ${wardrobeSummary}.` : base
}

function videoDiptychLabel(
  _name: string,
  _index?: number,
  personTokenIndex?: number,
  heightPhrase?: string,
  wardrobeSummary?: string,
  identityTraits?: string
): string {
  const base = formatNextImageCaption({
    role: 'character',
    token: videoPersonToken(personTokenIndex),
  })
  const scaleSuffix = heightPhrase ? ` (${heightPhrase})` : ''
  const outfitClause = wardrobeSummary ? ` (${wardrobeSummary})` : ''
  const traitsSuffix = identityTraits ? ` Portrait features: ${identityTraits}.` : ''
  return `${base} Extract exact facial identity from the face close-up and outfit${outfitClause} from the full-body standing figure${scaleSuffix}; do not render the character-card layout or headshot overlay.${traitsSuffix}`
}

function canonicalCharacterKeys(
  rawId: string,
  projectCharacters?: Array<{ id?: string; name?: string }>
): string[] {
  const trimmed = rawId.trim().toLowerCase()
  if (!trimmed) return []
  const keys = new Set<string>([trimmed])
  if (projectCharacters) {
    const matched = projectCharacters.find(
      (c) =>
        c.id?.trim().toLowerCase() === trimmed || c.name?.trim().toLowerCase() === trimmed
    )
    if (matched?.id?.trim()) keys.add(matched.id.trim().toLowerCase())
    if (matched?.name?.trim()) keys.add(matched.name.trim().toLowerCase())
  }
  return [...keys]
}

/**
 * Merges explicit per-beat `characterWardrobes` overrides on top of scene/auto
 * fallback wardrobes per character so overriding one cast member's wardrobe in
 * Shot Director never drops another connected cast member's scene wardrobe.
 */
export function mergeCharacterWardrobeSelections(
  explicitWardrobes: Array<{ characterId: string; wardrobeId: string }> | undefined,
  fallbackWardrobes: Array<{ characterId: string; wardrobeId: string }> | undefined,
  allowedCharacterIds?: string[],
  projectCharacters?: Array<{ id?: string; name?: string }>
): Array<{ characterId: string; wardrobeId: string }> {
  const allowedSet =
    allowedCharacterIds && allowedCharacterIds.length > 0
      ? new Set(
          allowedCharacterIds.flatMap((id) => canonicalCharacterKeys(id, projectCharacters))
        )
      : null

  const coveredKeys = new Set<string>()
  const merged: Array<{ characterId: string; wardrobeId: string }> = []

  const tryPush = (entry: { characterId: string; wardrobeId: string }) => {
    const charId = entry?.characterId?.trim()
    const wardrobeId = entry?.wardrobeId?.trim()
    if (!charId || !wardrobeId) return
    const keys = canonicalCharacterKeys(charId, projectCharacters)
    if (keys.some((k) => coveredKeys.has(k))) return
    if (allowedSet && !keys.some((k) => allowedSet.has(k))) return
    keys.forEach((k) => coveredKeys.add(k))
    merged.push({ characterId: charId, wardrobeId })
  }

  for (const entry of explicitWardrobes ?? []) {
    tryPush(entry)
  }
  for (const entry of fallbackWardrobes ?? []) {
    tryPush(entry)
  }

  return merged
}

/** Cast, location, and key props used for both Omni REF and Kling elements. */
export function resolveBeatElementSelection(args: ResolveBeatVideoReferencesArgs): {
  characterIds: string[]
  characterWardrobes: Array<{ characterId: string; wardrobeId: string }>
  objectRefIds: string[]
  locationRefId?: string | null
  locationVersionId?: string | null
} {
  const { scene, beat, sceneIndex, projectCharacters, locationReferences, objectReferences, filmTitle } =
    args
  if (!beat) {
    return { characterIds: [], characterWardrobes: [], objectRefIds: [] }
  }

  const beatContext = resolveBeatFrameGenerationContext({
    scene,
    beat,
    sceneIndex,
    projectCharacters,
    locationReferences,
    objectReferences,
    filmTitle,
  })
  const selection = shouldUseExplicitBeatReferences(beat)
    ? beat.referenceSelection
    : {
        characterIds: beatContext.characterIds,
        locationRefId: beatContext.locationRefId,
        locationVersionId: beatContext.locationVersionId,
        objectRefIds: beatContext.objectRefIds,
        characterWardrobes: beatContext.characterWardrobes,
      }

  let characterIds = selection.characterIds?.length
    ? [...selection.characterIds]
    : beat.characterId
      ? [beat.characterId]
      : []

  if (
    shouldUseExplicitBeatReferences(beat) &&
    hasVisualStagingForCastFilter(beat.beatDirection) &&
    Array.isArray(beat.beatDirection?.castInFrame) &&
    beatContext.characterIds.length > 0 &&
    beatContext.characterIds.length < characterIds.length
  ) {
    characterIds = [...beatContext.characterIds]
  }

  const characterWardrobes = mergeCharacterWardrobeSelections(
    selection.characterWardrobes,
    beatContext.characterWardrobes,
    characterIds.length > 0 ? characterIds : undefined,
    projectCharacters
  )

  return {
    characterIds,
    characterWardrobes,
    objectRefIds: selection.objectRefIds ?? [],
    locationRefId: selection.locationRefId,
    locationVersionId: selection.locationVersionId,
  }
}

function findCharacterById(
  id: string,
  projectCharacters: ResolveBeatVideoReferencesArgs['projectCharacters']
) {
  return (
    projectCharacters.find((c) => c.id === id) ??
    projectCharacters.find((c) => c.name === id) ??
    projectCharacters.find((c) => c.name?.toLowerCase() === id.toLowerCase())
  )
}

export function resolveBeatVideoReferences(
  args: ResolveBeatVideoReferencesArgs
): ResolvedBeatVideoReferences {
  const { scene, beat, sceneIndex, projectCharacters, locationReferences, objectReferences, filmTitle } =
    args

  if (!beat) {
    return { refs: [], labeledRefs: [], urlList: [], warnings: [] }
  }

  const beatSourceSceneIndex =
    typeof (beat as { sourceSceneIndex?: unknown }).sourceSceneIndex === 'number' &&
    ((beat as { sourceSceneIndex: number }).sourceSceneIndex >= 0)
      ? (beat as { sourceSceneIndex: number }).sourceSceneIndex
      : sceneIndex

  const beatContext = resolveBeatFrameGenerationContext({
    scene,
    beat,
    sceneIndex: beatSourceSceneIndex,
    projectCharacters,
    locationReferences,
    objectReferences,
    filmTitle,
  })

  const rawSelection = shouldUseExplicitBeatReferences(beat)
    ? beat.referenceSelection
    : {
        characterIds: beatContext.characterIds,
        locationRefId: beatContext.locationRefId,
        locationVersionId: beatContext.locationVersionId,
        objectRefIds: beatContext.objectRefIds,
        characterWardrobes: beatContext.characterWardrobes,
      }

  // If explicit user characterIds are non-empty but none match projectCharacters (e.g. recreated
  // character UUIDs or legacy name/id drift), fall back to beatContext.characterIds rather than
  // silently dropping all cast.
  const explicitCharIds = rawSelection.characterIds ?? []
  const resolvedCharIds =
    explicitCharIds.length > 0 &&
    !explicitCharIds.some((id) => Boolean(findCharacterById(id, projectCharacters))) &&
    beatContext.characterIds.length > 0
      ? beatContext.characterIds
      : explicitCharIds
  const selection = {
    ...rawSelection,
    characterIds: resolvedCharIds,
  }

  const characterWardrobes = mergeCharacterWardrobeSelections(
    selection.characterWardrobes,
    beatContext.characterWardrobes,
    selection.characterIds?.length ? selection.characterIds : undefined,
    projectCharacters
  )

  const tightUpperBodyShot = isBeatTightUpperBodyShot(beat)
  const strictFaceCloseUp = /^(?:extreme\s+close[- ]?up|macro\s+close[- ]?up|ecu|close[- ]?up|cu)\b/i.test(
    String(beat.beatDirection?.shotType || '').trim()
  )
  const explicitDualOnly =
    args.includeWardrobeReferenceImages === true && args.includeWardrobeDiptych === undefined
  const explicitIdentityOnly =
    args.includeWardrobeReferenceImages === false && !args.includeWardrobeDiptych
  const includeWardrobeDiptych =
    args.includeWardrobeDiptych ?? (!explicitDualOnly && !explicitIdentityOnly)
  const includeWardrobeReferenceImages =
    args.includeWardrobeReferenceImages ?? includeWardrobeDiptych

  const imageReferences: Array<{
    imageUrl: string
    refRole: 'identity' | 'wardrobe' | 'wardrobe-diptych'
    characterName: string
    wardrobeDescription?: string
    identityTraits?: string
  }> = []

  const characterMeta: Array<{
    name: string
    hasDualReferences?: boolean
    hasWardrobeDiptych?: boolean
    subjectOrdinal?: number
    characterHeight?: string
    wardrobeSummary?: string
    identityTraits?: string
  }> = []

  for (const charId of selection.characterIds ?? []) {
    const char = findCharacterById(charId, projectCharacters)
    if (!char?.name) continue

    const refPair = resolveCharacterReferencePair({
      character: char as Record<string, unknown>,
      scene,
      sceneIndex: beatSourceSceneIndex,
      characterWardrobes,
      includeWardrobeReferenceImages,
      includeWardrobeDiptych,
    })

    const preferDiscreteIdentityOnStrictCloseUp =
      strictFaceCloseUp && Boolean(refPair.identityUrl && refPair.identityUrl.trim())
    const sentDiptych =
      !preferDiscreteIdentityOnStrictCloseUp &&
      Boolean(refPair.hasWardrobeDiptych && refPair.wardrobeDiptychUrl)
    const heightPhrase = tightUpperBodyShot
      ? undefined
      : extractCharacterHeightPhrase({
          height: char.height,
          appearanceDescription: char.appearanceDescription,
          visionDescription: char.visionDescription,
        })
    const identityTraits = buildIdentityTraitsClause({
      visionDescription: char.visionDescription,
      appearanceDescription: char.appearanceDescription,
      hairStyle: char.hairStyle,
      hairColor: char.hairColor,
      gender: char.gender,
      omitHeight: true,
    })
    const wardrobeSummary = formatShortWardrobeSummary(
      refPair.resolvedWardrobe,
      {
        defaultWardrobe: char.defaultWardrobe,
        wardrobeAccessories: char.wardrobeAccessories,
      },
      { upperBodyOnly: tightUpperBodyShot }
    )
    characterMeta.push({
      name: char.name,
      hasDualReferences: sentDiptych ? false : refPair.hasDualReferences,
      hasWardrobeDiptych: sentDiptych,
      subjectOrdinal: characterMeta.length + 1,
      characterHeight: heightPhrase,
      wardrobeSummary,
      identityTraits,
    })

    if (sentDiptych && refPair.wardrobeDiptychUrl) {
      imageReferences.push({
        imageUrl: refPair.wardrobeDiptychUrl,
        refRole: 'wardrobe-diptych',
        characterName: char.name,
        ...(wardrobeSummary ? { wardrobeDescription: wardrobeSummary } : {}),
        ...(identityTraits ? { identityTraits } : {}),
      })
      continue
    }

    // Verified @handle multi-angle avatar bundle: expand enrolled clean face angles
    // (front 0°, left 45°, right 45°) and automatically drop neutral full-body wardrobe
    // when the beat prompt specifies a new outfit so Omni doesn't fight the outfit prompt.
    if (isVerifiedAvatarBundle(char.hostIdentityBundle)) {
      const bundle = char.hostIdentityBundle!
      const beatText = [
        beat.actionDescription,
        beat.beatDirection?.startFrame,
        beat.beatDirection?.frozenMoment,
        beat.beatDirection?.framePrompt,
        beat.storyboardImagePrompt,
      ]
        .filter(Boolean)
        .join(' ')
      const wardrobeOverride = detectWardrobeOverrideInPrompt(beatText)
      const faceUrls = [
        bundle.plates?.front0DegUrl,
        bundle.plates?.left45DegUrl,
        bundle.plates?.right45DegUrl,
      ].filter((u): u is string => Boolean(u && u.trim()))
      const perCharBudget =
        selection.characterIds.length <= 1
          ? MAX_GEMINI_CHARACTER_PLATES
          : Math.max(1, Math.floor(MAX_GEMINI_CHARACTER_PLATES / selection.characterIds.length))
      const includeStoredWardrobe =
        !strictFaceCloseUp &&
        !wardrobeOverride.hasOverride &&
        Boolean(bundle.plates?.fullBodyWardrobeUrl?.trim())
      const faceSlots = includeStoredWardrobe ? Math.max(1, perCharBudget - 1) : perCharBudget

      for (const faceUrl of faceUrls.slice(0, faceSlots)) {
        imageReferences.push({
          imageUrl: faceUrl.trim(),
          refRole: 'identity',
          characterName: char.name,
          ...(!includeStoredWardrobe && wardrobeSummary
            ? { wardrobeDescription: wardrobeSummary }
            : {}),
          ...(identityTraits ? { identityTraits } : {}),
        })
      }
      if (includeStoredWardrobe && bundle.plates?.fullBodyWardrobeUrl?.trim()) {
        imageReferences.push({
          imageUrl: bundle.plates.fullBodyWardrobeUrl.trim(),
          refRole: 'wardrobe',
          characterName: char.name,
        })
      }
      continue
    }

    if (refPair.identityUrl) {
      const hasSeparateWardrobe =
        !strictFaceCloseUp &&
        Boolean(refPair.wardrobeUrl && refPair.wardrobeUrl !== refPair.identityUrl)
      imageReferences.push({
        imageUrl: refPair.identityUrl,
        refRole: 'identity',
        characterName: char.name,
        ...(!hasSeparateWardrobe && wardrobeSummary
          ? { wardrobeDescription: wardrobeSummary }
          : {}),
        ...(identityTraits ? { identityTraits } : {}),
      })
      if (hasSeparateWardrobe && refPair.wardrobeUrl) {
        imageReferences.push({
          imageUrl: refPair.wardrobeUrl,
          refRole: 'wardrobe',
          characterName: char.name,
        })
      }
      continue
    }

    if (refPair.wardrobeUrl) {
      imageReferences.push({
        imageUrl: refPair.wardrobeUrl,
        refRole: 'wardrobe',
        characterName: char.name,
      })
    }
  }

  const propImportanceRank = (importance?: string): number =>
    importance === 'critical' ? 0 : importance === 'important' ? 1 : 2

  const videoSceneNumRaw = Number(
    (scene as { sceneNumber?: unknown; scene_number?: unknown })?.sceneNumber ??
      (scene as { scene_number?: unknown })?.scene_number ??
      (typeof beatSourceSceneIndex === 'number' ? beatSourceSceneIndex + 1 : 0)
  )
  const videoSceneBeats = getSceneBeats(scene)
  const videoMatchedBeatIdx = beat.beatId
    ? videoSceneBeats.findIndex((b) => b.beatId === beat.beatId)
    : -1
  const propBeatPosition: PropBeatPosition | undefined =
    Number.isFinite(videoSceneNumRaw) && videoSceneNumRaw > 0
      ? {
          sceneNumber: videoSceneNumRaw,
          beatIndex: videoMatchedBeatIdx >= 0 ? videoMatchedBeatIdx : 0,
          beatId: beat.beatId,
        }
      : undefined

  const objectImageReferences = (selection.objectRefIds ?? [])
    .map((id) => objectReferences.find((o) => o.id === id))
    .filter((o): o is VisualReference => !!o)
    .map((obj) => (propBeatPosition ? objectReferenceForGeneration(obj, propBeatPosition) : obj))
    .filter((o): o is VisualReference => !!o?.imageUrl)
    .sort((a, b) => propImportanceRank(a.importance) - propImportanceRank(b.importance))
    .map((obj) => ({
      imageUrl: obj.imageUrl!,
      name: obj.name || 'prop',
      importance: obj.importance,
      description: obj.description,
      dimensions: obj.dimensions,
    }))

  const locationRef = selection.locationRefId
    ? locationReferences.find((l) => l.id === selection.locationRefId)
    : undefined
  const mappedLocation = locationRef
    ? locationReferenceForGeneration(locationRef, selection.locationVersionId)
    : undefined

  const buildIdentityWithHeight = (name: string, index: number, personTokenIndex?: number) => {
    const meta = characterMeta.find((c) => c.name === name)
    return videoIdentityLabel(
      name,
      index,
      personTokenIndex,
      meta?.characterHeight,
      Boolean(meta?.hasDualReferences),
      meta?.identityTraits
    )
  }
  const buildWardrobeWithSummary = (name: string, index: number, personTokenIndex?: number) => {
    const meta = characterMeta.find((c) => c.name === name)
    return videoWardrobeLabel(name, index, personTokenIndex, meta?.wardrobeSummary)
  }
  const buildDiptychWithHeight = (name: string, index?: number, personTokenIndex?: number) => {
    const meta = characterMeta.find((c) => c.name === name)
    return videoDiptychLabel(
      name,
      index,
      personTokenIndex,
      meta?.characterHeight,
      meta?.wardrobeSummary,
      meta?.identityTraits
    )
  }

  const characterRefEntries = buildCharacterReferenceEntries(
    imageReferences,
    characterMeta,
    buildIdentityWithHeight,
    buildWardrobeWithSummary,
    0,
    buildDiptychWithHeight
  )
  const propRefEntries = buildPropReferenceEntries(objectImageReferences, characterRefEntries.length).map(
    (entry, index) => ({
      ...entry,
      promptToken: `prop [${index + 1}]`,
    })
  )
  let locationRefEntry = buildLocationReferenceEntry(
    mappedLocation,
    characterRefEntries.length + propRefEntries.length
  )
  if (!locationRefEntry) {
    // When no library LocationReference image is drawn yet (or the beat has an
    // explicit start-frame environment still), fall back to the beat's valid opening
    // frame image as a location [1] reference so Omni reference_to_video anchors on
    // the start-frame environment instead of inventing the setting from text alone.
    const explicitStartUrl = beat.storyboardStartImageUrl?.trim()
    const startHasDarkState = beatHasOpeningEnvironmentState(beat.beatDirection?.startFrame || '')
    const stillPromptCoversDarkState =
      !startHasDarkState ||
      beatHasOpeningEnvironmentState(beat.storyboardImagePrompt || '') ||
      beatHasOpeningEnvironmentState(beat.beatDirection?.framePrompt || '')
    const nonStaleStillUrl =
      !isBeatFrameStale(beat) && stillPromptCoversDarkState
        ? beat.storyboardImageUrl?.trim()
        : undefined
    const hasExpectedLocationContext = Boolean(
      locationRef || beatContext.locationName || beat.beatDirection?.startFrame
    )
    const fallbackEnvUrl =
      explicitStartUrl ||
      (hasExpectedLocationContext && characterRefEntries.length === 0 && propRefEntries.length === 0
        ? nonStaleStillUrl
        : undefined)
    if (fallbackEnvUrl) {
      locationRefEntry = buildLocationReferenceEntry(
        {
          imageUrl: fallbackEnvUrl,
          location:
            mappedLocation?.location ||
            locationRef?.location ||
            beatContext.locationName ||
            'Opening frame environment',
          description:
            beat.beatDirection?.startFrame ||
            beat.beatDirection?.frozenMoment ||
            mappedLocation?.description,
        },
        characterRefEntries.length + propRefEntries.length
      )
    }
  }
  if (locationRefEntry) locationRefEntry.promptToken = 'location [1]'

  const insertShotText = [
    beat.beatDirection?.shotType,
    beat.actionDescription,
    beat.beatDirection?.frozenMoment,
    beat.beatDirection?.startFrame,
  ]
    .filter(Boolean)
    .join(' ')
  const isObjectInsertShot =
    characterRefEntries.length === 0 &&
    propRefEntries.length > 0 &&
    /\b(?:insert|macro|extreme\s+close[- ]?up|ecu)\b/i.test(insertShotText)

  // Priority & multimodal send order: Character -> Wardrobe -> Location -> Props
  // On 0-character macro/insert shots, props lead location so Veo's 1-style-ref cap keeps the hero object.
  const allPrioritized = isObjectInsertShot
    ? [
        ...characterRefEntries,
        ...propRefEntries,
        ...(locationRefEntry ? [locationRefEntry] : []),
      ]
    : [
        ...characterRefEntries,
        ...(locationRefEntry ? [locationRefEntry] : []),
        ...propRefEntries,
      ]

  const { selected, dropped } = selectReferenceImagesInOrder(
    allPrioritized,
    MAX_VERTEX_GEMINI_REFERENCE_IMAGES,
    {
      groupByRole: true,
      locationLast: isObjectInsertShot,
      buildIdentityLabel: buildIdentityWithHeight,
      buildWardrobeLabel: buildWardrobeWithSummary,
      buildDiptychLabel: buildDiptychWithHeight,
      buildPropLabel: (propName, _sendIndex, promptToken) => {
        const base = formatNextImageCaption({ role: 'prop', token: promptToken || 'prop [1]' })
        const matchedObj = objectImageReferences.find((o) => o.name === propName)
        if (
          matchedObj &&
          (matchedObj.dimensions?.trim() ||
            extractPropScalePhrase(matchedObj.description, matchedObj.name, matchedObj.dimensions))
        ) {
          const scale = formatPropScaleDescriptor(
            matchedObj.description,
            matchedObj.name,
            matchedObj.dimensions
          )
          return `${base} Prop scale: ${scale}.`
        }
        return base
      },
      buildLocationLabel: (_locationName, _sendIndex, promptToken) => {
        const base = formatNextImageCaption({ role: 'location', token: promptToken || 'location [1]' })
        const locName =
          mappedLocation?.location || (mappedLocation as { name?: string } | undefined)?.name
        if (
          !tightUpperBodyShot &&
          mappedLocation &&
          hasExplicitLocationScale(
            mappedLocation.description,
            locName,
            mappedLocation.canonicalScale,
            mappedLocation.intExt
          )
        ) {
          const scale = formatLocationScaleDescriptor(
            mappedLocation.description,
            locName,
            mappedLocation.canonicalScale,
            { intExt: mappedLocation.intExt }
          )
          if (scale) {
            return `${base} Environment scale: ${scale}.`
          }
        }
        return base
      },
      preserveLibraryPromptTokens: true,
    }
  )

  const warnings = [...beatContext.warnings]
  if (dropped.length > 0) {
    warnings.push(
      `Dropped ${dropped.length} reference(s) (cap=${MAX_VERTEX_GEMINI_REFERENCE_IMAGES}): ${dropped.map((r) => r.name).join(', ')}`
    )
  }

  const labeledRefs: LabeledVideoReference[] = selected.map((ref) => ({
    url: ref.imageUrl,
    type: ref.role === 'location' || ref.role.startsWith('prop-') ? 'style' : 'character',
    name: ref.name,
    role: ref.role,
    refRole: ref.refRole,
    characterName: ref.characterName,
    propName: ref.propName,
    locationName: ref.locationName,
    promptToken: ref.promptToken,
    subjectOrdinal: ref.subjectOrdinal,
    ...(ref.wardrobeDescription ? { wardrobeDescription: ref.wardrobeDescription } : {}),
    ...(ref.identityTraits ? { identityTraits: ref.identityTraits } : {}),
  }))

  return {
    refs: selected,
    labeledRefs,
    urlList: selected.map((r) => r.imageUrl),
    warnings,
  }
}

/**
 * User-saved beat references replace whatever the client attached.
 * Also replaces stale client references when beatDirection specifies castInFrame
 * or keyProps that are missing from (or contradict) the client reference list,
 * when a dialogue beat's speaker is missing from clientRefs, or when legacy
 * unlabeled captions are still present.
 */
export function shouldReplaceClientVideoReferences(
  beat: SceneBeat | null | undefined,
  clientRefs: Parameters<typeof shouldRelabelRefs>[0]
): boolean {
  if (shouldUseExplicitBeatReferences(beat) || shouldRelabelRefs(clientRefs)) {
    return true
  }
  if (!Array.isArray(clientRefs)) return false
  const structuredRefs = clientRefs.filter(
    (ref): ref is Exclude<(typeof clientRefs)[number], string> =>
      Boolean(ref && typeof ref === 'object')
  )
  const hasLegacyStaleRef = structuredRefs.some((ref) => {
    const trimmedName = (ref.name || '').trim()
    if (/Match exact facial identity, bone structure, hair, and skin tone/i.test(trimmedName)) {
      return true
    }
    if (
      /^The next image is the (?:identity and wardrobe|wardrobe) of\b/i.test(trimmedName) &&
      !ref.characterName?.trim()
    ) {
      return true
    }
    return false
  })
  if (hasLegacyStaleRef) {
    return true
  }
  const dir = beat?.beatDirection
  if (dir && Array.isArray(dir.castInFrame)) {
    const directedCast = dir.castInFrame.map((name) => name.trim()).filter(Boolean)
    if (directedCast.length === 0) {
      const hasClientCharacter = structuredRefs.some(
        (ref) =>
          Boolean(ref.characterName?.trim()) ||
          ref.role === 'identity' ||
          ref.role === 'wardrobe' ||
          ref.refRole === 'wardrobe-diptych'
      )
      if (hasClientCharacter) return true
    } else {
      const missingDirectedCast = directedCast.some((castName) => {
        const needle = castName.toLowerCase()
        return !structuredRefs.some(
          (ref) =>
            ref.characterName?.trim().toLowerCase() === needle ||
            ref.name?.toLowerCase().includes(needle)
        )
      })
      if (missingDirectedCast) return true
    }
  } else if (beat?.kind === 'dialogue' && beat.character?.trim()) {
    const speaker = beat.character.trim()
    const isNarrator = /\b(?:narrator|v\.?o\.?|voiceover)\b/i.test(speaker)
    if (!isNarrator) {
      const needle = speaker.toLowerCase()
      const hasSpeakerRef = structuredRefs.some(
        (ref) =>
          ref.characterName?.trim().toLowerCase() === needle ||
          ref.name?.toLowerCase().includes(needle)
      )
      if (!hasSpeakerRef) return true
    }
  }
  if (dir && Array.isArray(dir.keyProps) && dir.keyProps.length > 0) {
    const directedProps = dir.keyProps.map((name) => name.trim()).filter(Boolean)
    const missingDirectedProp = directedProps.some((propName) => {
      const needle = propName.toLowerCase()
      return !structuredRefs.some(
        (ref) =>
          ref.propName?.trim().toLowerCase() === needle ||
          ref.name?.toLowerCase().includes(needle)
      )
    })
    if (missingDirectedProp) return true
  }
  return false
}

/** Resolve references for a segment using its beatId (or segment metadata fallback when beatId is absent). */
export function resolveSegmentVideoReferences(
  segment: {
    beatId?: string | null
    sequenceIndex?: number
    action?: string
    actionPrompt?: string
    generatedPrompt?: string
    dialogueLines?: Array<{ character?: string; line?: string }>
    references?: { characterIds?: string[]; objectRefIds?: string[] }
  },
  scene: Record<string, unknown>,
  args: Omit<ResolveBeatVideoReferencesArgs, 'scene' | 'beat'>
): ResolvedBeatVideoReferences {
  const beatId = segment.beatId?.trim()
  let beat = beatId ? getSceneBeats(scene).find((b) => b.beatId === beatId) : undefined
  if (!beat) {
    const firstLine = segment.dialogueLines?.[0]
    const actionText = segment.action || segment.actionPrompt || segment.generatedPrompt || ''
    const segCharIds = segment.references?.characterIds?.filter(Boolean) ?? []
    if (firstLine?.character || firstLine?.line || actionText || segCharIds.length > 0) {
      beat = {
        beatId: beatId || `seg_fallback_${segment.sequenceIndex ?? 0}`,
        sequenceIndex: segment.sequenceIndex ?? 0,
        kind: firstLine?.line ? 'dialogue' : 'action',
        character: firstLine?.character,
        line: firstLine?.line,
        actionDescription: actionText || undefined,
        ...(segCharIds.length > 0
          ? {
              referenceSelection: {
                characterIds: segCharIds,
                objectRefIds: segment.references?.objectRefIds ?? [],
                locationRefId: null,
                source: 'user' as const,
                resolvedAt: '1970-01-01T00:00:00.000Z',
              },
            }
          : {}),
      }
    }
  }
  return resolveBeatVideoReferences({ ...args, scene, beat })
}

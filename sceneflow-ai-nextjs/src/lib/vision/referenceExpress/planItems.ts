import '@/models'
import { Project } from '@/models/Project'
import { resolveCharacterId } from '@/lib/vision/updateCharacterReference'
import type { CastingBriefVoiceConfig } from '@/lib/character/applyCastingBriefUpdate'
import type { ScreenplayContext } from '@/lib/voiceRecommendation'
import { getSceneBeats } from '@/lib/script/beatMigration'
import {
  requirementKey,
  readProjectReferenceSources,
  resolveBeatReferenceRequirements,
  resolveSceneRequiredReferences,
  type SceneReferenceOverrides,
  type SceneReferenceRequirement,
} from '@/lib/vision/sceneReferenceRequirements'
import {
  fingerprintSource,
  referenceExpressItemKey,
  type ReferenceExpressItem,
  type ReferenceExpressKind,
  type ReferenceExpressScope,
} from './types'
import {
  parseLocationVersionRequirementId,
  sortLocationVersionsChronologically,
} from '@/lib/vision/locationVersionResolve'
import { sortPropVersionsChronologically } from '@/lib/vision/propVersionResolve'
import { repairDuplicateReferenceIds } from '@/lib/vision/dedupeReferenceIds'
import { filterScenesForLocation } from '@/lib/vision/mountedSetFixtures'
import {
  resolveParentLocationAnchor,
  sortLocationsParentsFirst,
} from '@/lib/vision/locationFamily'
import {
  isSceneOutline,
  isSceneScriptReadyForReferences,
  sceneHasScreenplayBody,
} from '@/lib/vision/sceneScriptReadiness'
import {
  resolveProjectArtStyleSpec,
  type ArtStyleSpec,
} from '@/lib/artStyle/globalArtStyle'
import { resolveProjectArtStyle } from '@/lib/vision/artStyle'
import {
  sortCharactersFamilyAnchorsFirst,
  type CharacterFamilyRelationship,
} from '@/lib/character/characterFamily'
import {
  detectTraitDonorCandidatesFromProse,
  type CharacterLikenessFields,
} from '@/lib/character/characterReferencePrompts'

export type CastSource = {
  id?: string
  name?: string
  type?: string
  role?: string
  gender?: string
  ethnicity?: string
  build?: string
  hairStyle?: string
  hairColor?: string
  eyeColor?: string
  keyFeature?: string
  expression?: string
  referenceImage?: string
  description?: string
  appearance?: string
  appearanceDescription?: string
  age?: string | number
  ageRange?: string
  personality?: string
  defaultWardrobe?: string
  wardrobeAccessories?: string
  voiceDescription?: string
  voiceConfig?: CastingBriefVoiceConfig
  familyRelationships?: CharacterFamilyRelationship[]
  likenessSourceType?: string
  likenessMode?: string
  likenessCharacterId?: string
  likenessCharacterName?: string
  likenessImageUrl?: string
  secondaryLikenessCharacterId?: string
  secondaryLikenessCharacterName?: string
  secondaryLikenessImageUrl?: string
  likenessTransformNote?: string
  wardrobes?: Array<{
    id?: string
    name?: string
    description?: string
    accessories?: string
    appearanceNotes?: string
    isDefault?: boolean
    headshotUrl?: string
    fullBodyUrl?: string
    combinedCharacterRefUrl?: string
    previewImageUrl?: string
    sceneNumbers?: number[]
    needsImageRegen?: boolean
    generationPrompt?: string
  }>
  [key: string]: unknown
}

export type LocationSource = {
  id: string
  location?: string
  locationDisplay?: string
  imageUrl?: string
  intExt?: string
  timeOfDay?: string
  description?: string
  /** 1-based scenes this location was assigned to by the library. */
  sceneNumbers?: number[]
  versions?: Array<{
    id?: string
    name?: string
    stateNotes?: string
    imageUrl?: string
    generationPrompt?: string
    needsImageRegen?: boolean
    sceneNumbers?: number[]
    appliesFrom?: {
      sceneNumber: number
      beatIndex: number
      beatId?: string
    }
  }>
  [key: string]: unknown
}

export type PropSource = {
  id: string
  name?: string
  imageUrl?: string
  description?: string
  generationPrompt?: string
  category?: string
  importance?: string
  dimensions?: string
  sceneNumbers?: number[]
  versions?: Array<{
    id?: string
    name?: string
    stateNotes?: string
    imageUrl?: string
    generationPrompt?: string
    needsImageRegen?: boolean
    sceneNumbers?: number[]
    appliesFrom?: {
      sceneNumber: number
      beatIndex: number
      beatId?: string
    }
  }>
  [key: string]: unknown
}

export type ReferenceExpressPlanInput = {
  characters: CastSource[]
  locations: LocationSource[]
  props: PropSource[]
  /** Script scenes, so a run can be planned against particular scenes. */
  scenes?: Array<Record<string, any>>
}

/** Age arrives as either a band ("late 50s") or a number, depending on the source. */
export function castAgeText(age?: string | number): string | undefined {
  return age == null || age === '' ? undefined : String(age)
}

/** Prompt inputs for a cast item, in the order `buildCharacterReferencePrompt` reads them. */
export function castFingerprint(character: CastSource): string {
  const firstWardrobe = (character.wardrobes || [])[0]
  return fingerprintSource([
    character.name,
    character.description,
    character.appearance,
    character.appearanceDescription,
    castAgeText(character.age),
    character.personality,
    character.defaultWardrobe ?? firstWardrobe?.description,
    character.wardrobeAccessories ?? firstWardrobe?.accessories,
    character.likenessSourceType,
    character.likenessMode,
    character.likenessCharacterId,
    character.likenessCharacterName,
    character.likenessImageUrl,
    character.secondaryLikenessCharacterId,
    character.secondaryLikenessCharacterName,
    character.secondaryLikenessImageUrl,
    character.likenessTransformNote,
  ])
}

export function locationFingerprint(location: LocationSource): string {
  return fingerprintSource([
    location.location,
    location.intExt,
    location.timeOfDay,
    location.description,
  ])
}

export function locationVersionFingerprint(
  location: LocationSource,
  version: { name?: string; stateNotes?: string }
): string {
  return fingerprintSource([
    location.location,
    location.intExt,
    location.timeOfDay,
    location.description,
    version.name,
    version.stateNotes,
  ])
}

export function wardrobeFingerprint(wardrobe: {
  name?: string
  description?: string
  accessories?: string
  appearanceNotes?: string
}): string {
  return fingerprintSource([
    wardrobe.name,
    wardrobe.description,
    wardrobe.accessories,
    wardrobe.appearanceNotes,
  ])
}

export function propFingerprint(prop: PropSource): string {
  return fingerprintSource([
    prop.name,
    prop.description,
    prop.generationPrompt,
    prop.category,
  ])
}

export function propVersionFingerprint(
  prop: PropSource,
  version: NonNullable<PropSource['versions']>[number]
): string {
  return fingerprintSource([
    prop.name,
    prop.description,
    version.name,
    version.stateNotes,
    version.generationPrompt,
  ])
}

const hasImage = (url?: string): boolean => Boolean(url && url.trim())

function wardrobeImageUrl(wardrobe: {
  headshotUrl?: string
  fullBodyUrl?: string
  previewImageUrl?: string
}): string | undefined {
  for (const field of ['headshotUrl', 'fullBodyUrl', 'previewImageUrl'] as const) {
    const value = wardrobe[field]
    if (hasImage(value)) return value!.trim()
  }
  return undefined
}

function versionNeedsGeneration(
  location: { imageUrl?: string },
  version: { id?: string; stateNotes?: string; imageUrl?: string; needsImageRegen?: boolean }
): boolean {
  if (!version.id) return false
  if (!hasImage(location.imageUrl)) return false
  if (!version.stateNotes?.trim()) return false
  return !hasImage(version.imageUrl) || !!version.needsImageRegen
}

function wardrobeNeedsGeneration(
  character: CastSource,
  wardrobe: NonNullable<CastSource['wardrobes']>[number],
  mode: 'stale' | 'undrawn-or-stale'
): boolean {
  if (!wardrobe.id) return false
  if (!hasImage(character.referenceImage)) return false
  if (!wardrobe.description?.trim()) return false
  if (mode === 'stale') return !!wardrobe.needsImageRegen
  return !wardrobeImageUrl(wardrobe) || !!wardrobe.needsImageRegen
}

export function shouldIncludeNestedStills(scope: ReferenceExpressScope): boolean {
  if (scope.includeNestedStills === true) return true
  if (scope.includeNestedStills === false) return false
  if (scope.sceneIndices?.length) return true
  return (
    scope.kinds?.length === 1 &&
    (scope.kinds[0] === 'location' ||
      scope.kinds[0] === 'cast' ||
      scope.kinds[0] === 'prop')
  )
}

/** Project-wide Location Agent: catalog sync runs even when no stills are planned yet. */
export function wantsLocationCatalogSync(scope: ReferenceExpressScope): boolean {
  return scope.kinds?.length === 1 && scope.kinds[0] === 'location' && !scope.sceneIndices?.length
}

export function canStartReferenceExpressJob(
  items: { length: number },
  scope: ReferenceExpressScope
): boolean {
  return items.length > 0 || wantsLocationCatalogSync(scope)
}

const EXPRESS_KINDS: readonly ReferenceExpressKind[] = ['cast', 'location', 'prop']

export function filterExpressItemsByKinds(
  items: ReferenceExpressItem[],
  kinds?: ReferenceExpressKind[]
): ReferenceExpressItem[] {
  if (!kinds?.length) return items
  const wanted = new Set(kinds.filter((kind) => EXPRESS_KINDS.includes(kind)))
  if (wanted.size === 0) return items
  return items.filter((item) => wanted.has(item.kind))
}

/**
 * Plan the batch: every reference still missing an image, cast first so
 * character identity exists before locations and props are drawn around it.
 *
 * Narrators are skipped — they have no on-screen appearance to render.
 * Project Library Agent stays bases-only. Location / Cast Agents pass
 * `includeNestedStills` (or a single kind) so set versions and stale wardrobes
 * join the same job.
 */
function collectCastDonorLookupPairs(
  c: CastSource,
  selfId: string,
  allCharacters: ReadonlyArray<CastSource>
): Array<{ id: string; nameKey: string }> {
  const explicitMode = String(c.likenessSourceType || '').trim().toLowerCase()
  if (explicitMode === 'none') return []

  const pairs: Array<{ id: string; nameKey: string }> = []
  const hasPrimaryCast = Boolean(c.likenessCharacterId?.trim() || c.likenessCharacterName?.trim())
  const hasSecondaryCast = Boolean(
    c.secondaryLikenessCharacterId?.trim() || c.secondaryLikenessCharacterName?.trim()
  )
  const hasAnyUpload = Boolean(
    c.likenessImageUrl?.trim() || c.secondaryLikenessImageUrl?.trim()
  )

  if (explicitMode !== 'upload' && hasPrimaryCast) {
    const donorId = typeof c.likenessCharacterId === 'string' ? c.likenessCharacterId.trim() : ''
    const donorNameKey =
      typeof c.likenessCharacterName === 'string' && c.likenessCharacterName.trim()
        ? `name:${c.likenessCharacterName.trim().toLowerCase()}`
        : ''
    pairs.push({ id: donorId, nameKey: donorNameKey })
  }

  if (hasSecondaryCast) {
    const secId =
      typeof c.secondaryLikenessCharacterId === 'string'
        ? c.secondaryLikenessCharacterId.trim()
        : ''
    const secNameKey =
      typeof c.secondaryLikenessCharacterName === 'string' &&
      c.secondaryLikenessCharacterName.trim()
        ? `name:${c.secondaryLikenessCharacterName.trim().toLowerCase()}`
        : ''
    pairs.push({ id: secId, nameKey: secNameKey })
  }

  // Implicit prose trait inheritance (e.g. "Claire 44: ... inheriting Arthur's hazel eyes and Eleanor's cheekbones")
  if (!hasPrimaryCast && !hasSecondaryCast && !hasAnyUpload) {
    const proseDonors = detectTraitDonorCandidatesFromProse(
      c as unknown as CharacterLikenessFields,
      allCharacters as unknown as CharacterLikenessFields[],
      selfId
    )
    for (const d of proseDonors) {
      pairs.push({
        id: d.characterId,
        nameKey: d.characterName ? `name:${d.characterName.trim().toLowerCase()}` : '',
      })
    }
  }

  return pairs
}

function orderCastDonorsBeforeDependents<T extends CastSource & { __planOriginalIndex: number }>(
  characters: T[]
): T[] {
  const byLookupKey = new Map<string, T>()
  characters.forEach((c) => {
    const canonicalId = resolveCharacterId(c as CastSource, c.__planOriginalIndex)
    const legacyId = c.id || `char-${c.__planOriginalIndex}`
    byLookupKey.set(canonicalId, c)
    byLookupKey.set(legacyId, c)
    const lowerName = (c.name || '').trim().toLowerCase()
    if (lowerName && !byLookupKey.has(`name:${lowerName}`)) {
      byLookupKey.set(`name:${lowerName}`, c)
    }
  })

  const ordered: T[] = []
  const visitedIds = new Set<string>()
  const visitChar = (c: T, depth = 0) => {
    const id = resolveCharacterId(c as CastSource, c.__planOriginalIndex)
    if (visitedIds.has(id)) return
    if (depth < 6) {
      const donorPairs = collectCastDonorLookupPairs(c, id, characters)
      for (const pair of donorPairs) {
        const donor =
          (pair.id && byLookupKey.get(pair.id)) ||
          (pair.nameKey && byLookupKey.get(pair.nameKey)) ||
          (pair.id && byLookupKey.get(`name:${pair.id.toLowerCase()}`)) ||
          undefined
        if (donor) {
          const resolvedDonorId = resolveCharacterId(donor as CastSource, donor.__planOriginalIndex)
          if (resolvedDonorId !== id && !visitedIds.has(resolvedDonorId)) {
            visitChar(donor, depth + 1)
          }
        }
      }
    }
    visitedIds.add(id)
    ordered.push(c)
  }
  characters.forEach((c) => visitChar(c))
  return ordered
}

export function planReferenceExpressItems(
  input: ReferenceExpressPlanInput,
  kinds?: ReferenceExpressKind[],
  options?: { includeNestedStills?: boolean }
): ReferenceExpressItem[] {
  const items: ReferenceExpressItem[] = []
  const includeNested = options?.includeNestedStills === true

  const indexedCharacters = input.characters.map((character, originalIndex) => ({
    ...character,
    __planOriginalIndex: originalIndex,
  }))
  const familyOrdered = sortCharactersFamilyAnchorsFirst(indexedCharacters)

  // Ensure any likeness donor character (`likenessCharacterId` / `likenessCharacterName`) is generated before dependents
  const orderedCharacters = orderCastDonorsBeforeDependents(familyOrdered)

  orderedCharacters.forEach((character) => {
    const index = character.__planOriginalIndex
    if (character.type === 'narrator') return
    if (hasImage(character.referenceImage)) return
    const { __planOriginalIndex: _omit, ...cleanCharacter } = character
    items.push({
      kind: 'cast',
      targetId: resolveCharacterId(cleanCharacter as CastSource, index),
      label: cleanCharacter.name?.trim() || `Character ${index + 1}`,
      sourceFingerprint: castFingerprint(cleanCharacter as CastSource),
    })
  })

  if (includeNested) {
    const perCharacterWardrobeItems: ReferenceExpressItem[][] = []
    input.characters.forEach((character, index) => {
      if (character.type === 'narrator') return
      const targetId = resolveCharacterId(character, index)
      const characterName = character.name?.trim() || `Character ${index + 1}`
      const queuedWardrobes = (character.wardrobes || [])
        .filter((wardrobe) => wardrobeNeedsGeneration(character, wardrobe, 'stale'))
        .slice()
        .sort((a, b) => {
          const aDefault = (a as { isDefault?: boolean }).isDefault ? 0 : 1
          const bDefault = (b as { isDefault?: boolean }).isDefault ? 0 : 1
          return aDefault - bDefault
        })
      if (queuedWardrobes.length > 0) {
        perCharacterWardrobeItems.push(
          queuedWardrobes.map((wardrobe) => ({
            kind: 'cast' as const,
            targetId,
            wardrobeId: wardrobe.id,
            label: `${characterName} — ${wardrobe.name?.trim() || 'Wardrobe'}`,
            sourceFingerprint: wardrobeFingerprint(wardrobe),
          }))
        )
      }
    })
    const maxDepth = perCharacterWardrobeItems.reduce(
      (max, list) => Math.max(max, list.length),
      0
    )
    for (let depth = 0; depth < maxDepth; depth += 1) {
      for (const list of perCharacterWardrobeItems) {
        if (list[depth]) items.push(list[depth]!)
      }
    }
  }

  const orderedLocations = sortLocationsParentsFirst(input.locations)

  orderedLocations.forEach((location) => {
    if (hasImage(location.imageUrl)) return
    if (!location.id) return
    const parentAnchor = resolveParentLocationAnchor(location, orderedLocations)
    const parentTargetId = parentAnchor?.parentLocation?.id
    items.push({
      kind: 'location',
      targetId: location.id,
      label: location.location?.trim() || location.locationDisplay?.trim() || 'Location',
      sourceFingerprint: locationFingerprint(location),
      ...(parentTargetId ? { parentTargetId } : {}),
    })
  })

  if (includeNested) {
    const perLocationVersionItems: ReferenceExpressItem[][] = []
    orderedLocations.forEach((location) => {
      if (!location.id) return
      const sortedVersions = sortLocationVersionsChronologically(location.versions || [])
      const locVersionItems: ReferenceExpressItem[] = []
      let upstreamUpdating = false
      for (const version of sortedVersions) {
        if (!version.id || !version.stateNotes?.trim()) continue
        if (versionNeedsGeneration(location, version)) {
          locVersionItems.push(locationVersionItem(location, version))
          upstreamUpdating = true
        } else if (upstreamUpdating && hasImage(location.imageUrl) && hasImage(version.imageUrl)) {
          // Cascade downstream drawn versions in chronological order so they update on top of the new upstream version
          locVersionItems.push({ ...locationVersionItem(location, version), forceRegenerate: true })
        }
      }
      if (locVersionItems.length > 0) {
        perLocationVersionItems.push(locVersionItems)
      }
    })
    const maxVersionDepth = perLocationVersionItems.reduce(
      (max, list) => Math.max(max, list.length),
      0
    )
    for (let depth = 0; depth < maxVersionDepth; depth += 1) {
      for (const list of perLocationVersionItems) {
        if (list[depth]) items.push(list[depth]!)
      }
    }
  }

  input.props.forEach((prop) => {
    if (hasImage(prop.imageUrl)) return
    if (!prop.id) return
    items.push({
      kind: 'prop',
      targetId: prop.id,
      label: prop.name?.trim() || 'Prop',
      sourceFingerprint: propFingerprint(prop),
    })
  })

  if (includeNested) {
    const perPropVersionItems: ReferenceExpressItem[][] = []
    input.props.forEach((prop) => {
      if (!prop.id) return
      const sortedVersions = sortPropVersionsChronologically(prop.versions || [])
      const propVersionItems: ReferenceExpressItem[] = []
      let upstreamUpdating = false
      for (const version of sortedVersions) {
        if (!version.id || !version.stateNotes?.trim()) continue
        const propName = prop.name?.trim() || 'Prop'
        const versionLabel = `${propName} — ${version.name?.trim() || 'Variation'}`
        if (versionNeedsGeneration(prop, version)) {
          propVersionItems.push({
            kind: 'prop',
            targetId: prop.id,
            versionId: version.id,
            label: versionLabel,
            sourceFingerprint: propVersionFingerprint(prop, version),
          })
          upstreamUpdating = true
        } else if (
          upstreamUpdating &&
          hasImage(prop.imageUrl) &&
          hasImage(version.imageUrl)
        ) {
          propVersionItems.push({
            kind: 'prop',
            targetId: prop.id,
            versionId: version.id,
            label: versionLabel,
            sourceFingerprint: propVersionFingerprint(prop, version),
            forceRegenerate: true,
          })
        }
      }
      if (propVersionItems.length > 0) {
        perPropVersionItems.push(propVersionItems)
      }
    })
    const maxPropVersionDepth = perPropVersionItems.reduce(
      (max, list) => Math.max(max, list.length),
      0
    )
    for (let depth = 0; depth < maxPropVersionDepth; depth += 1) {
      for (const list of perPropVersionItems) {
        if (list[depth]) items.push(list[depth]!)
      }
    }
  }

  return filterExpressItemsByKinds(items, kinds)
}

export type LocationExpressSelection = {
  locationIds: string[]
  itemKeys: string[]
  preexistingVersionIds?: string[]
}

export function collectPreexistingVersionIds(
  locations: LocationSource[],
  locationIds: string[]
): string[] {
  const wanted = new Set(locationIds)
  const ids: string[] = []
  for (const location of locations) {
    if (!location.id || !wanted.has(location.id)) continue
    for (const version of location.versions || []) {
      if (version.id) ids.push(version.id)
    }
  }
  return ids
}

function locationBaseItem(
  location: LocationSource,
  force: boolean,
  parentTargetId?: string
): ReferenceExpressItem {
  return {
    kind: 'location',
    targetId: location.id,
    label: location.location?.trim() || location.locationDisplay?.trim() || 'Location',
    sourceFingerprint: locationFingerprint(location),
    ...(force ? { forceRegenerate: true } : {}),
    ...(parentTargetId ? { parentTargetId } : {}),
  }
}

/**
 * Stills the Location Agent checklist asked for, plus set versions catalog
 * sync just created on those locations, plus any downstream drawn set versions
 * that depend on an upstream base or earlier version being updated.
 */
export function planSelectedLocationExpressItems(
  input: ReferenceExpressPlanInput,
  scope: ReferenceExpressScope
): ReferenceExpressItem[] {
  const locationIds = new Set((scope.locationIds ?? []).filter((id) => id.trim()))
  if (locationIds.size === 0) return []
  const itemKeys = new Set((scope.itemKeys ?? []).map((key) => key.trim().toLowerCase()))
  const trackPreexisting = Array.isArray(scope.preexistingVersionIds)
  const preexisting = new Set(scope.preexistingVersionIds ?? [])
  const items: ReferenceExpressItem[] = []
  const orderedLocations = sortLocationsParentsFirst(input.locations)

  for (const location of orderedLocations) {
    if (!location.id || !locationIds.has(location.id)) continue
    const parentAnchor = resolveParentLocationAnchor(location, orderedLocations)
    const parentTargetId = parentAnchor?.parentLocation?.id
    const baseKey = referenceExpressItemKey({ kind: 'location', targetId: location.id })
    const baseSelected = itemKeys.has(baseKey.toLowerCase())
    if (baseSelected) {
      items.push(locationBaseItem(location, hasImage(location.imageUrl), parentTargetId))
    }

    if (!hasImage(location.imageUrl)) continue
    let upstreamUpdating = baseSelected
    const sortedVersions = sortLocationVersionsChronologically(location.versions || [])
    for (const version of sortedVersions) {
      if (!version.id || !version.stateNotes?.trim()) continue
      const key = referenceExpressItemKey({
        kind: 'location',
        targetId: location.id,
        versionId: version.id,
      })
      const selected = itemKeys.has(key.toLowerCase())
      const isNew = trackPreexisting && !preexisting.has(version.id)
      const drawn = hasImage(version.imageUrl)
      if (selected && drawn) {
        items.push({ ...locationVersionItem(location, version), forceRegenerate: true })
        upstreamUpdating = true
        continue
      }
      if (selected && !drawn) {
        items.push(locationVersionItem(location, version))
        upstreamUpdating = true
        continue
      }
      if (isNew && (!drawn || version.needsImageRegen)) {
        items.push(locationVersionItem(location, version))
        upstreamUpdating = true
        continue
      }
      if (upstreamUpdating && drawn) {
        items.push({ ...locationVersionItem(location, version), forceRegenerate: true })
      }
    }
  }

  return retainLocationItemsForReadyScenes(items, input)
}

/**
 * Drop location stills that only belong to scenes whose script is not ready.
 * A location with no scene assignment is left alone — the user added it by hand.
 * Cast and prop rows are unchanged.
 */
export function retainLocationItemsForReadyScenes(
  items: ReferenceExpressItem[],
  input: ReferenceExpressPlanInput
): ReferenceExpressItem[] {
  const scenes = input.scenes
  if (!scenes?.length) return items
  if (!scenes.some((scene) => sceneHasScreenplayBody(scene) || isSceneOutline(scene))) {
    return items
  }
  return items.filter((item) => {
    if (item.kind !== 'location') return true
    const location = input.locations.find((row) => row.id === item.targetId)
    if (!location) return false
    const version = item.versionId
      ? (location.versions || []).find((row) => row.id === item.versionId)
      : undefined
    return locationStillServesReadyScene(location, version?.sceneNumbers, scenes)
  })
}

function locationStillServesReadyScene(
  location: LocationSource,
  versionSceneNumbers: number[] | undefined,
  scenes: Array<Record<string, any>>
): boolean {
  const versionNumbers = (versionSceneNumbers || []).filter((n) => Number.isInteger(n) && n > 0)
  if (versionNumbers.length > 0) {
    return versionNumbers.some((n) => isSceneScriptReadyForReferences(scenes[n - 1]))
  }
  const matched = filterScenesForLocation(location, scenes)
  if (matched.length === 0) return true
  return matched.some((scene) => isSceneScriptReadyForReferences(scene))
}

/**
 * Base stills the Library Agent checklist named. A selected still that already
 * has an image is redrawn. Wardrobe looks and set versions are not in this
 * plan — those stay on Cast Agent and Location Agent.
 */
export function planSelectedLibraryBaseItems(
  input: ReferenceExpressPlanInput,
  itemKeys: string[]
): ReferenceExpressItem[] {
  const wanted = new Set(itemKeys.map((key) => key.trim().toLowerCase()).filter(Boolean))
  if (wanted.size === 0) return []
  const items: ReferenceExpressItem[] = []

  const orderedSelectedCast = orderCastDonorsBeforeDependents(
    input.characters.map((character, __planOriginalIndex) => ({
      ...character,
      __planOriginalIndex,
    }))
  )
  orderedSelectedCast.forEach((entry) => {
    const index = entry.__planOriginalIndex
    const { __planOriginalIndex: _omit, ...character } = entry
    if (character.type === 'narrator') return
    const targetId = resolveCharacterId(character as CastSource, index)
    const key = referenceExpressItemKey({ kind: 'cast', targetId })
    if (!wanted.has(key.toLowerCase())) return
    const drawn = hasImage(character.referenceImage)
    items.push({
      kind: 'cast',
      targetId,
      label: character.name?.trim() || `Character ${index + 1}`,
      sourceFingerprint: castFingerprint(character as CastSource),
      ...(drawn ? { forceRegenerate: true } : {}),
    })
  })

  for (const location of input.locations) {
    if (!location.id) continue
    const key = referenceExpressItemKey({ kind: 'location', targetId: location.id })
    if (!wanted.has(key.toLowerCase())) continue
    const drawn = hasImage(location.imageUrl)
    items.push({
      kind: 'location',
      targetId: location.id,
      label: location.location?.trim() || location.locationDisplay?.trim() || 'Location',
      sourceFingerprint: locationFingerprint(location),
      ...(drawn ? { forceRegenerate: true } : {}),
    })
  }

  for (const prop of input.props) {
    if (!prop.id) continue
    const key = referenceExpressItemKey({ kind: 'prop', targetId: prop.id })
    if (!wanted.has(key.toLowerCase())) continue
    const drawn = hasImage(prop.imageUrl)
    items.push({
      kind: 'prop',
      targetId: prop.id,
      label: prop.name?.trim() || 'Prop',
      sourceFingerprint: propFingerprint(prop),
      ...(drawn ? { forceRegenerate: true } : {}),
    })
  }

  return items
}

function locationVersionItem(
  location: LocationSource,
  version: NonNullable<LocationSource['versions']>[number]
): ReferenceExpressItem {
  const locationName = location.location?.trim() || location.locationDisplay?.trim() || 'Location'
  const versionName = version.name?.trim() || 'Set version'
  return {
    kind: 'location',
    targetId: location.id,
    versionId: version.id,
    label: `${locationName} — ${versionName}`,
    sourceFingerprint: locationVersionFingerprint(location, version),
  }
}

/** Requirement cast ids fall back to the character name, so match on either. */
function findCastIndex(characters: CastSource[], idOrName: string): number {
  const needle = idOrName.trim().toLowerCase()
  if (!needle) return -1
  const byId = characters.findIndex(
    (character) => String(character.id ?? '').toLowerCase() === needle
  )
  if (byId >= 0) return byId
  return characters.findIndex(
    (character) => String(character.name ?? '').trim().toLowerCase() === needle
  )
}

/**
 * Emit the items these requirements call for, cast first so character identity
 * exists before locations and props are drawn around it — the same ordering the
 * project-wide plan uses.
 *
 * Scene Ref Agent includes set versions and wardrobe looks used here. Versions
 * and wardrobe whose parent still is still missing are skipped here and
 * appended after that parent still lands in the same job.
 */
function planItemsForRequirements(
  input: ReferenceExpressPlanInput,
  requirements: SceneReferenceRequirement[],
  options?: { forceRegenerate?: boolean }
): ReferenceExpressItem[] {
  const items: ReferenceExpressItem[] = []
  const seen = new Set<string>()
  const force = options?.forceRegenerate === true
  const withForce = (item: ReferenceExpressItem): ReferenceExpressItem =>
    force ? { ...item, forceRegenerate: true } : item
  const push = (item: ReferenceExpressItem) => {
    const key = referenceExpressItemKey(item)
    if (seen.has(key)) return
    seen.add(key)
    items.push(withForce(item))
  }

  const requiredCastIndices = new Map<number, boolean>()
  for (const requirement of requirements) {
    if (requirement.kind !== 'cast') continue
    const index = findCastIndex(input.characters, requirement.id)
    if (index < 0) continue
    const character = input.characters[index]
    if (character.type === 'narrator') continue
    if (hasImage(character.referenceImage) && !requirement.stale && !force) continue
    requiredCastIndices.set(index, Boolean(requirement.stale))
  }

  if (requiredCastIndices.size > 0) {
    const orderedAllCast = orderCastDonorsBeforeDependents(
      input.characters.map((character, __planOriginalIndex) => ({
        ...character,
        __planOriginalIndex,
      }))
    )
    // Also pull in any undrawn likeness/parent donor(s) required by a scene character so donors render first
    const queue = [...requiredCastIndices.keys()]
    while (queue.length > 0) {
      const reqIndex = queue.shift()!
      const reqChar = input.characters[reqIndex]
      if (!reqChar) continue
      const reqId = resolveCharacterId(reqChar, reqIndex)
      const donorPairs = collectCastDonorLookupPairs(reqChar, reqId, input.characters)
      for (const pair of donorPairs) {
        const donorNeedle = pair.id || pair.nameKey.replace(/^name:/, '')
        if (!donorNeedle) continue
        const donorIndex = input.characters.findIndex((cand, candIdx) => {
          const canonicalId = resolveCharacterId(cand, candIdx)
          const legacyId = cand.id || `char-${candIdx}`
          return (
            canonicalId === donorNeedle ||
            legacyId === donorNeedle ||
            (cand.name || '').trim().toLowerCase() === donorNeedle.toLowerCase()
          )
        })
        if (
          donorIndex >= 0 &&
          donorIndex !== reqIndex &&
          input.characters[donorIndex]?.type !== 'narrator' &&
          !hasImage(input.characters[donorIndex]?.referenceImage) &&
          !requiredCastIndices.has(donorIndex)
        ) {
          requiredCastIndices.set(donorIndex, false)
          queue.push(donorIndex)
        }
      }
    }

    for (const entry of orderedAllCast) {
      const index = entry.__planOriginalIndex
      if (!requiredCastIndices.has(index)) continue
      const { __planOriginalIndex: _omit, ...character } = entry
      push({
        kind: 'cast',
        targetId: resolveCharacterId(character as CastSource, index),
        label: character.name?.trim() || `Character ${index + 1}`,
        sourceFingerprint: castFingerprint(character as CastSource),
      })
    }
  }

  for (const requirement of requirements) {
    if (requirement.kind !== 'wardrobe') continue
    const characterId = requirement.characterId || ''
    const index = findCastIndex(input.characters, characterId || requirement.id)
    if (index < 0) continue
    const character = input.characters[index]
    const wardrobe = (character.wardrobes || []).find((row) => row.id === requirement.id)
    if (!wardrobe?.id) continue
    if (!hasImage(character.referenceImage)) continue
    if (!wardrobe.description?.trim()) continue
    if (!force && !requirement.stale && !wardrobeNeedsGeneration(character, wardrobe, 'undrawn-or-stale')) continue
    const characterName = character.name?.trim() || `Character ${index + 1}`
    push({
      kind: 'cast',
      targetId: resolveCharacterId(character, index),
      wardrobeId: wardrobe.id,
      label: `${characterName} — ${wardrobe.name?.trim() || 'Wardrobe'}`,
      sourceFingerprint: wardrobeFingerprint(wardrobe),
      ...(requirement.stale ? { forceRegenerate: true } : {}),
    })
  }

  for (const requirement of requirements) {
    if (requirement.kind !== 'location') continue
    const parsed = parseLocationVersionRequirementId(requirement.id)
    if (parsed) {
      const location = input.locations.find((row) => row.id === parsed.locationId)
      const version = (location?.versions || []).find((row) => row.id === parsed.versionId)
      if (!location?.id || !version) continue
      if (!hasImage(location.imageUrl)) continue
      if (!version.stateNotes?.trim()) continue
      if (!force && !versionNeedsGeneration(location, version)) continue
      push(locationVersionItem(location, version))
      continue
    }
    const location = input.locations.find((row) => row.id === requirement.id)
    if (!location?.id) continue
    if (hasImage(location.imageUrl) && !requirement.stale && !force) continue
    push({
      kind: 'location',
      targetId: location.id,
      label: location.location?.trim() || location.locationDisplay?.trim() || 'Location',
      sourceFingerprint: locationFingerprint(location),
    })
  }

  for (const requirement of requirements) {
    if (requirement.kind !== 'prop') continue
    const prop = input.props.find((row) => row.id === requirement.id)
    if (!prop?.id) continue
    if (hasImage(prop.imageUrl) && !force) continue
    push({
      kind: 'prop',
      targetId: prop.id,
      label: prop.name?.trim() || 'Prop',
      sourceFingerprint: propFingerprint(prop),
    })
  }

  return items
}

/** Narrow a plan to the rows the caller named, by requirement key. */
function applyItemKeyFilter(
  items: ReferenceExpressItem[],
  itemKeys: string[] | undefined,
  input: ReferenceExpressPlanInput
): ReferenceExpressItem[] {
  if (!itemKeys?.length) return items
  const wanted = new Set(itemKeys.map((key) => key.trim().toLowerCase()))
  return items.filter((item) => {
    if (wanted.has(referenceExpressItemKey(item).toLowerCase())) return true
    if (wanted.has(`${item.kind}:${item.targetId}`.toLowerCase())) return true
    if (item.kind !== 'cast') return false
    const name = input.characters
      .find((character, index) => resolveCharacterId(character, index) === item.targetId)
      ?.name?.trim()
      .toLowerCase()
    return !!name && wanted.has(`cast:${name}`)
  })
}

function sceneRequirementVersionIds(
  input: ReferenceExpressPlanInput,
  scope: ReferenceExpressScope,
  locationId: string
): Set<string> | null {
  const sceneIndices = scope.sceneIndices
  if (!sceneIndices?.length || !input.scenes?.length) return null
  const wanted = new Set<string>()
  for (const sceneIndex of sceneIndices) {
    const scene = input.scenes[sceneIndex]
    if (!scene) continue
    const resolved = resolveSceneRequiredReferences({
      scene,
      sceneIndex,
      characters: input.characters,
      locationReferences: input.locations,
      objectReferences: input.props,
      overrides: (scene?.referenceOverrides as SceneReferenceOverrides | undefined) ?? null,
    })
    for (const requirement of resolved) {
      if (requirement.kind !== 'location') continue
      const parsed = parseLocationVersionRequirementId(requirement.id)
      if (parsed?.locationId === locationId) wanted.add(parsed.versionId)
    }
  }
  return wanted
}

function sceneRequirementWardrobeIds(
  input: ReferenceExpressPlanInput,
  scope: ReferenceExpressScope,
  characterId: string
): Set<string> | null {
  const sceneIndices = scope.sceneIndices
  if (!sceneIndices?.length || !input.scenes?.length) return null
  const wanted = new Set<string>()
  for (const sceneIndex of sceneIndices) {
    const scene = input.scenes[sceneIndex]
    if (!scene) continue
    const resolved = resolveSceneRequiredReferences({
      scene,
      sceneIndex,
      characters: input.characters,
      locationReferences: input.locations,
      objectReferences: input.props,
      overrides: (scene?.referenceOverrides as SceneReferenceOverrides | undefined) ?? null,
    })
    for (const requirement of resolved) {
      if (requirement.kind !== 'wardrobe') continue
      if (requirement.characterId === characterId || requirement.id) {
        if (!requirement.characterId || requirement.characterId === characterId) {
          wanted.add(requirement.id)
        }
      }
    }
  }
  return wanted
}

/**
 * After a new base or identity still lands, queue that row's nested stills so
 * Location / Cast / Scene Ref Agent can keep going without a client wait.
 */
export function planFollowOnNestedItems(
  item: ReferenceExpressItem,
  input: ReferenceExpressPlanInput,
  scope: ReferenceExpressScope = {}
): ReferenceExpressItem[] {
  if (!shouldIncludeNestedStills(scope)) return []

  if (item.kind === 'location' && !item.versionId) {
    const location = input.locations.find((row) => row.id === item.targetId)
    if (!location?.id) return []
    const wanted = sceneRequirementVersionIds(input, scope, location.id)
    const selectedLocation =
      !scope.locationIds?.length || scope.locationIds.includes(location.id)
    const itemKeys = new Set((scope.itemKeys ?? []).map((key) => key.trim().toLowerCase()))
    const trackPreexisting = Array.isArray(scope.preexistingVersionIds)
    const preexisting = new Set(scope.preexistingVersionIds ?? [])
    return sortLocationVersionsChronologically(location.versions || [])
      .filter((version) => {
        if (!versionNeedsGeneration(location, version)) return false
        if (wanted && !wanted.has(version.id!)) return false
        if (!selectedLocation) return false
        if (scope.locationIds?.length) {
          const key = referenceExpressItemKey({
            kind: 'location',
            targetId: location.id,
            versionId: version.id,
          }).toLowerCase()
          const selected = itemKeys.has(key)
          const isNew = trackPreexisting && !!version.id && !preexisting.has(version.id)
          const staleFromBaseRegen = hasImage(version.imageUrl) && !!version.needsImageRegen
          if (!selected && !isNew && !staleFromBaseRegen) return false
        }
        return true
      })
      .map((version) => locationVersionItem(location, version))
  }

  if (item.kind === 'cast' && !item.wardrobeId) {
    const index = input.characters.findIndex(
      (character, idx) => resolveCharacterId(character, idx) === item.targetId
    )
    if (index < 0) return []
    const character = input.characters[index]
    const characterName = character.name?.trim() || `Character ${index + 1}`
    const sceneScoped = !!scope.sceneIndices?.length
    const wanted = sceneRequirementWardrobeIds(input, scope, item.targetId)
    return (character.wardrobes || [])
      .filter((wardrobe) => {
        if (
          !wardrobeNeedsGeneration(
            character,
            wardrobe,
            sceneScoped ? 'undrawn-or-stale' : 'stale'
          )
        ) {
          return false
        }
        if (wanted && !wanted.has(wardrobe.id!)) return false
        return true
      })
      .map((wardrobe) => ({
        kind: 'cast' as const,
        targetId: item.targetId,
        wardrobeId: wardrobe.id,
        label: `${characterName} — ${wardrobe.name?.trim() || 'Wardrobe'}`,
        sourceFingerprint: wardrobeFingerprint(wardrobe),
      }))
  }

  return []
}

/**
 * Plan only what the given scenes need.
 *
 * A scene typically needs two characters, one location and a prop or two, so
 * this is the difference between four items and the whole library — and
 * between starting production at the scene card and detouring through the
 * Reference Library first.
 *
 * Deliberately a planning change and nothing else: the worker, the lease
 * guard, the `generation_jobs` row, Inngest dispatch and the browser's
 * rehydration all behave identically on a shorter `payload.items`.
 */
export function planSceneReferenceExpressItems(
  input: ReferenceExpressPlanInput,
  scope: ReferenceExpressScope = {}
): ReferenceExpressItem[] {
  const scenes = input.scenes ?? []
  const sceneIndices = [...new Set(scope.sceneIndices ?? [])]
    .filter((index) => Number.isInteger(index) && index >= 0 && index < scenes.length)
    .sort((a, b) => a - b)

  // No usable scene scope — the project-wide plan is the honest answer.
  if (sceneIndices.length === 0) {
    return applyItemKeyFilter(
      planReferenceExpressItems(input, scope.kinds, {
        includeNestedStills: shouldIncludeNestedStills(scope),
      }),
      scope.itemKeys,
      input
    )
  }

  const wanted = scope.itemKeys?.length
    ? new Set(scope.itemKeys.map((key) => key.trim().toLowerCase()))
    : null

  const requirements = new Map<string, SceneReferenceRequirement>()
  for (const sceneIndex of sceneIndices) {
    const scene = scenes[sceneIndex]
    if (!isSceneScriptReadyForReferences(scene)) continue
    const resolved = resolveSceneRequiredReferences({
      scene,
      sceneIndex,
      characters: input.characters,
      locationReferences: input.locations,
      objectReferences: input.props,
      overrides: (scene?.referenceOverrides as SceneReferenceOverrides | undefined) ?? null,
    })
    for (const requirement of resolved) {
      const key = requirementKey(requirement)
      if (wanted && !wanted.has(key.toLowerCase())) continue
      if (!requirements.has(key)) requirements.set(key, requirement)
    }
  }

  return filterExpressItemsByKinds(
    planItemsForRequirements(input, [...requirements.values()], {
      forceRegenerate: !!wanted,
    }),
    scope.kinds
  )
}

export type ContinuityShotRef = {
  sceneIndex: number
  beatId: string
}

/**
 * Plates for the included promo shots: wardrobe, location, props, and a
 * character identity still only when a required look has no face yet.
 *
 * A shot with a saved selection contributes that selection alone. A shot
 * without one falls back to its scene, once. Other scenes stay out of the
 * batch. Finished plates are skipped; stale plates are drawn again.
 * `itemKeys` is intentionally unused — a named key would force a redraw.
 */
export function planContinuityItems(
  input: ReferenceExpressPlanInput,
  shots: ContinuityShotRef[]
): ReferenceExpressItem[] {
  const scenes = input.scenes ?? []
  const requirements = new Map<string, SceneReferenceRequirement>()
  const sceneFallback = new Set<number>()

  const addAll = (resolved: SceneReferenceRequirement[]) => {
    for (const requirement of resolved) {
      const key = requirementKey(requirement)
      if (!requirements.has(key)) requirements.set(key, requirement)
    }
  }

  for (const shot of shots) {
    const sceneIndex = shot.sceneIndex
    if (!Number.isInteger(sceneIndex) || sceneIndex < 0 || sceneIndex >= scenes.length) continue
    const scene = scenes[sceneIndex]
    if (!isSceneScriptReadyForReferences(scene)) continue
    const beatId = shot.beatId?.trim()
    const beat = beatId
      ? getSceneBeats(scene).find((entry) => entry.beatId === beatId)
      : undefined
    const selected = beat
      ? resolveBeatReferenceRequirements({
          beat,
          scene,
          sceneIndex,
          characters: input.characters,
          locationReferences: input.locations,
          objectReferences: input.props,
        })
      : null
    if (selected) {
      addAll(selected)
      continue
    }
    if (sceneFallback.has(sceneIndex)) continue
    sceneFallback.add(sceneIndex)
    addAll(
      resolveSceneRequiredReferences({
        scene,
        sceneIndex,
        characters: input.characters,
        locationReferences: input.locations,
        objectReferences: input.props,
        overrides: (scene?.referenceOverrides as SceneReferenceOverrides | undefined) ?? null,
      })
    )
  }

  return planItemsForRequirements(input, [...requirements.values()])
}

export type ReferenceExpressContext = ReferenceExpressPlanInput & {
  /** Same shape the vision page passes to the Casting Brief generator. */
  screenplayContext: ScreenplayContext
  /** Global project/series art style ID or custom ArtStyleSpec string. */
  artStyle?: string
  artStyleSpec?: ArtStyleSpec
}

/** Read the reference slices of a project's metadata. */
export async function loadReferenceExpressContext(
  projectId: string
): Promise<ReferenceExpressContext | null> {
  const project = await Project.findByPk(projectId)
  if (!project) return null

  const metadata: Record<string, any> = project.metadata || {}
  const visionPhase: Record<string, any> = metadata.visionPhase || {}
  const sources = readProjectReferenceSources(project)
  const treatment: Record<string, any> = metadata.filmTreatmentVariant || {}
  const artStyleSpec = resolveProjectArtStyleSpec(metadata)
  const artStyle = resolveProjectArtStyle(metadata)

  return {
    characters: sources.characters,
    locations: repairDuplicateReferenceIds(sources.locationReferences, {
      fallbackPrefix: 'loc',
    }).rows,
    props: repairDuplicateReferenceIds(sources.objectReferences, {
      fallbackPrefix: 'prop',
    }).rows,
    scenes: sources.scenes,
    artStyle,
    artStyleSpec,
    screenplayContext: {
      genre: project.genre,
      tone: project.tone || treatment.tone_description || treatment.tone,
      setting: treatment.setting,
      logline: visionPhase.script?.logline || project.description,
    },
  }
}

/**
 * Resolve auto-selected references for Pre-Vis beat storyboard frames.
 */

import {
  findSceneObjects,
  libraryNamesFuzzyMatch,
  matchObjectsBySelectedNames,
} from '@/lib/character/matching'
import {
  collectEntityMaskPhrases,
  detectCharactersInText,
  intersectDetectedCharactersWithDirectionText,
  resolveBeatSpeaker,
  type DetectCharactersOptions,
} from '@/lib/scene/characterDetection'
import {
  filterCastInFrameByVisualStaging,
  getSceneBeats,
  hasVisualStagingForCastFilter,
  isNarratorBeat,
} from '@/lib/script/beatMigration'
import { extractLocation } from '@/lib/script/formatSceneHeading'
import { mentionsWord, propHeadNoun } from '@/lib/script/propNameMatch'
import type { BeatReferenceSelection, SceneBeat } from '@/lib/script/segmentTypes'
import type { LocationReference, VisualReference } from '@/types/visionReferences'
import { isStoryboardNoCharacterScene } from '@/lib/script/sceneClassification'
import {
  buildSceneStagingText,
  findLocationReferencesAssignedToScene,
  findMatchingLocationReferences,
  isNoTalentSceneForFrames,
  resolveSceneNumberForLocationMatch,
} from '@/lib/vision/frameGenerationContext'
import {
  objectReferenceForGeneration,
  type PropBeatPosition,
} from '@/lib/vision/propVersionResolve'
import {
  resolveWardrobeForCharacter,
  resolveWardrobeIdForCharacterInScene,
} from '@/lib/character/characterReferenceAssembly'
import { isWardrobeStaleForSceneScript } from '@/lib/character/wardrobeScriptSync'
import { collapseObjectClusters } from '@/lib/vision/objectDuplicateClusters'
import { isMountedSetFixtureName } from '@/lib/vision/mountedSetFixtures'
import {
  locationReferenceForGeneration,
  resolveLocationVersionForBeat,
} from '@/lib/vision/locationVersionResolve'

export function toBeatReferenceSelection(
  ctx: Pick<
    BeatReferenceSelection,
    'characterIds' | 'locationRefId' | 'locationVersionId' | 'objectRefIds' | 'characterWardrobes'
  > & { source?: BeatReferenceSelection['source'] }
): BeatReferenceSelection {
  return {
    characterIds: ctx.characterIds,
    locationRefId: ctx.locationRefId,
    locationVersionId: ctx.locationVersionId ?? null,
    objectRefIds: ctx.objectRefIds,
    characterWardrobes: ctx.characterWardrobes ?? [],
    resolvedAt: new Date().toISOString(),
    source: ctx.source ?? 'auto',
  }
}

export type LocationMatchConfidence = 'assigned' | 'heading' | 'direction' | 'weak' | 'none'

/**
 * Why a reference is attached to this frame.
 *
 * Every failure where a frame carried cast or props it had no business with
 * looked identical in the logs: a list of names, with nothing saying which of
 * several selectors put them there or what text they matched. Recording it is
 * the difference between "the direction is wrong" and "the matcher is wrong".
 */
export interface AttachedReferenceProvenance {
  kind: 'character' | 'location' | 'prop'
  name: string
  selector: string
  /** The text or label that matched, when the selector matched on one. */
  matchedTerm?: string
}

export type ResolvedBeatFrameContext = BeatReferenceSelection & {
  locationMatchConfidence: LocationMatchConfidence
  warnings: string[]
  /** Character display names for UI summary. */
  characterNames: string[]
  locationName?: string
  objectNames: string[]
  /** What selected each attached reference, in attach order. */
  referenceProvenance: AttachedReferenceProvenance[]
}

export type ResolveBeatFrameGenerationContextArgs = {
  scene: Record<string, unknown>
  beat: SceneBeat
  sceneIndex?: number
  projectCharacters: Array<{ id?: string; name?: string; type?: string; referenceImage?: string; wardrobes?: unknown[] }>
  locationReferences: LocationReference[]
  objectReferences: VisualReference[]
  filmTitle?: string
}

function sceneHeadingText(scene: Record<string, unknown>): string {
  const heading = scene?.heading
  if (typeof heading === 'string') return heading
  if (heading && typeof heading === 'object' && 'text' in heading) {
    return String((heading as { text?: string }).text || '')
  }
  return ''
}

/**
 * Text that decides which props are on camera for THIS beat.
 *
 * Scene-level text (heading, scene action, scene key props) is deliberately
 * excluded: scene direction is the catalog of props present in the scene, and
 * the beat decides which of them the frame actually shows. Attaching a prop
 * the beat never mentions gives the image model a reference with no direction,
 * which it resolves by inventing the prop into the frame.
 */
function buildBeatPropMatchText(beat: SceneBeat): string {
  const hasVisualStaging = Boolean(
    beat.actionDescription?.trim() ||
      beat.beatDirection?.frozenMoment?.trim() ||
      beat.beatDirection?.propInteraction?.trim() ||
      (Array.isArray(beat.beatDirection?.keyProps) && beat.beatDirection.keyProps.length > 0)
  )
  return [
    beat.actionDescription || '',
    beat.beatDirection?.frozenMoment || '',
    ...(beat.beatDirection?.keyProps ?? []),
    beat.beatDirection?.propInteraction || '',
    // Only fall back to spoken dialogue when the beat has no visual staging or direction at all;
    // otherwise mentioning an off-camera prop in dialogue attaches an undirected prop plate.
    ...(!hasVisualStaging ? [beat.line || ''] : []),
  ]
    .filter(Boolean)
    .join(' ')
    .trim()
}

/**
 * Text that decides which cast are on camera for THIS beat.
 *
 * Beat-scoped for the same reason props are: the scene's cast list is who is
 * in the scene, not who is in the frame. Direction facets are included because
 * blocking, gaze and prop handling are where the beat says who is standing
 * where — and they are carried into the composed prompt verbatim.
 */
function buildBeatCastMatchText(beat: SceneBeat): string {
  return [
    beat.actionDescription || '',
    beat.beatDirection?.blocking || '',
    beat.beatDirection?.gaze || '',
    beat.beatDirection?.propInteraction || '',
    beat.beatDirection?.frozenMoment || '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim()
}

/**
 * Anyone in shot at all? Pronouns, body parts, and unnamed-person nouns all
 * say yes without naming a character.
 *
 * A beat whose text has none of these is framing a prop, a room, or a title
 * card. Handing it the scene's cast attaches identity references the
 * composition never directs, and the image model resolves an undirected
 * portrait by putting that face in the frame — which is how an insert of a
 * pneumatic hatch collar came back with two characters standing in it.
 */
const INANIMATE_BODY_PART_IDIOMS_RE =
  /\b(?:clock|watch|rock|cliff|mountain|stone|dial|card|coin|type|north|south|east|west)\s+faces?\b|\b(?:head|foot|feet|back|mouth|eye|eyes|leg|legs|arm|arms|neck|shoulder|shoulders|body|bodies)\s+of\s+(?:the\s+|a\s+|an\s+)?(?:room|hall|hallway|corridor|stairs|staircase|stairwell|table|desk|bed|chair|bench|couch|sofa|door|doorway|vault|tunnel|cave|pipe|river|storm|hurricane|needle|camera|lens|frame|shot|car|truck|van|bus|train|ship|boat|house|building|wall|hill|mountain|bottle|jar|glass|page|line|queue|water|work|evidence)\b/gi

function beatTextImpliesPerson(text: string): boolean {
  if (!text.trim()) return false
  const scrubbed = text.replace(INANIMATE_BODY_PART_IDIOMS_RE, ' ')
  return /\b(he|him|his|she|her|hers|they|them|their|theirs|i|me|my|we|us|our|you|your|himself|herself|themselves|someone|somebody|anyone|man|men|woman|women|boy|girl|kid|child|children|person|people|figure|figures|silhouette|crowd|guard|guards|officer|worker|workers|soldier|passenger|bystander|body|face|faces|head|hand|hands|finger|fingers|fist|palm|wrist|arm|arms|shoulder|shoulders|eye|eyes|gaze|mouth|jaw|knee|knees|leg|legs|foot|feet|back|chest|profile|portrait)\b/i.test(
    scrubbed
  )
}

function pickBestLocationRef(
  scene: Record<string, unknown>,
  locationRefs: LocationReference[],
  sceneIndex?: number,
  beat?: SceneBeat
): {
  id: string | null
  confidence: LocationMatchConfidence
  name?: string
  warnings: string[]
} {
  const warnings: string[] = []
  if (!locationRefs.length) return { id: null, confidence: 'none', warnings }

  const matchPool = (
    pool: LocationReference[],
    includeWithoutImages: boolean
  ): { id: string; confidence: LocationMatchConfidence; name?: string; multiWarning?: string } | null => {
    if (!pool.length) return null

    const sceneNumber = resolveSceneNumberForLocationMatch(scene, sceneIndex)
    if (sceneNumber !== undefined) {
      const assigned = findLocationReferencesAssignedToScene(pool, sceneNumber, {
        includeWithoutImages,
      })
      if (assigned.length === 1) {
        return {
          id: assigned[0].id,
          confidence: 'assigned',
          name: assigned[0].location,
        }
      }
      if (assigned.length > 1) {
        return {
          id: assigned[0].id,
          confidence: 'assigned',
          name: assigned[0].location,
          multiWarning: `Multiple location references are assigned to Scene ${sceneNumber} — using the first match.`,
        }
      }
    }

    const beatSourceSceneIndex =
      typeof (beat as { sourceSceneIndex?: unknown } | undefined)?.sourceSceneIndex === 'number' &&
      (beat as { sourceSceneIndex: number }).sourceSceneIndex >= 0
        ? (beat as { sourceSceneIndex: number }).sourceSceneIndex
        : undefined
    if (beatSourceSceneIndex !== undefined) {
      const sourceSceneNumber = beatSourceSceneIndex + 1
      const sourceAssigned = findLocationReferencesAssignedToScene(pool, sourceSceneNumber, {
        includeWithoutImages,
      })
      if (sourceAssigned.length > 0) {
        return {
          id: sourceAssigned[0].id,
          confidence: 'assigned',
          name: sourceAssigned[0].location,
        }
      }
      const bySourceIdx = pool.find((r) => r.sourceSceneIndex === beatSourceSceneIndex)
      if (bySourceIdx) {
        return {
          id: bySourceIdx.id,
          confidence: 'assigned',
          name: bySourceIdx.location,
        }
      }
    }

    const headingLoc = (extractLocation(sceneHeadingText(scene)) || '').toUpperCase()
    if (headingLoc) {
      for (const ref of pool) {
        const loc = (ref.location || '').toUpperCase()
        const display = (ref.locationDisplay || '').toUpperCase()
        if (loc && (loc === headingLoc || loc.includes(headingLoc) || headingLoc.includes(loc))) {
          return { id: ref.id, confidence: 'heading', name: ref.location }
        }
        if (display && display.includes(headingLoc)) {
          return { id: ref.id, confidence: 'heading', name: ref.location }
        }
      }
    }

    const matches = findMatchingLocationReferences(scene, pool, sceneIndex, {
      includeWithoutImages,
    })
    if (matches.length > 0) {
      const first = matches[0]
      const ref = pool.find((r) => r.id === first.id)
      const confidence: LocationMatchConfidence = headingLoc ? 'direction' : 'weak'
      return { id: first.id, confidence, name: first.name ?? ref?.location }
    }

    if (beat) {
      const beatBlob = [
        beat.beatDirection?.startFrame,
        beat.beatDirection?.frozenMoment,
        beat.beatDirection?.blocking,
        beat.actionDescription,
      ]
        .filter((part): part is string => Boolean(part?.trim()))
        .join(' ')
        .toLowerCase()
      if (beatBlob) {
        for (const ref of pool) {
          const loc = (ref.location || '').trim()
          if (loc.length >= 4 && beatBlob.includes(loc.toLowerCase())) {
            return { id: ref.id, confidence: 'direction', name: ref.location }
          }
        }
      }
    }

    return null
  }

  const withImages = locationRefs.filter((r) => Boolean(r.imageUrl?.trim()))
  const drawnHit = matchPool(withImages, false)
  if (drawnHit) {
    if (drawnHit.multiWarning) warnings.push(drawnHit.multiWarning)
    return { id: drawnHit.id, confidence: drawnHit.confidence, name: drawnHit.name, warnings }
  }

  const undrawnHit = matchPool(locationRefs, true)
  if (undrawnHit) {
    if (undrawnHit.multiWarning) warnings.push(undrawnHit.multiWarning)
    return { id: undrawnHit.id, confidence: undrawnHit.confidence, name: undrawnHit.name, warnings }
  }

  return { id: null, confidence: 'none', warnings }
}

function uniqueProjectCharacters<
  T extends { id?: string; name?: string },
>(chars: T[]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const char of chars) {
    const key = (char.id || char.name || '').trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(char)
  }
  return out
}

function characterDetectionOptions(
  filmTitle: string | undefined,
  objectReferences: VisualReference[] | undefined,
  locationReferences: LocationReference[] | undefined
): DetectCharactersOptions {
  return {
    excludeTexts: filmTitle ? [filmTitle] : [],
    maskPhrases: collectEntityMaskPhrases({
      objectNames: (objectReferences || []).map((obj) => obj.name),
      locationNames: (locationReferences || []).map((loc) => loc.location || loc.locationDisplay),
    }),
  }
}

function uniqueObjects<T extends { id?: string; name?: string }>(objects: T[]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const obj of objects) {
    const key = String(obj.id || obj.name || '').toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(obj)
  }
  return out
}

/**
 * Library props this beat's direction actually names.
 *
 * `keyProps` leads, then names found in the beat's own action and prop
 * handling. Scene-level catalogs stay out: a prop the beat never mentions
 * arrives with no instruction and the model invents it into the frame.
 */
function detectBeatNamedProps(
  beat: SceneBeat,
  objectReferences: VisualReference[]
): { objects: VisualReference[]; directedIds: Set<string> } {
  const matchText = buildBeatPropMatchText(beat)
  const keyProps = beat.beatDirection?.keyProps ?? []
  const directedObjects = matchObjectsBySelectedNames(keyProps, objectReferences as any[])
  const directedIds = new Set(directedObjects.map((obj) => String(obj.id || obj.name)))
  const objects = collapseObjectClusters(
    uniqueObjects([
      ...directedObjects,
      ...findSceneObjects(matchText, objectReferences as any[], undefined, {
        matchDescriptions: false,
      }),
    ]),
    matchText
  ).filter((obj) => !isMountedSetFixtureName(obj.name))
  return { objects, directedIds }
}

/**
 * Cast the beat states outright, matched onto project character rows.
 *
 * Nothing falls back here. A stated name the library does not have is a name
 * with no reference image, and substituting the scene's cast for it is exactly
 * what this gate exists to stop.
 */
function resolveDirectedCast(
  names: string[],
  projectCharacters: ResolveBeatFrameGenerationContextArgs['projectCharacters']
): ResolveBeatFrameGenerationContextArgs['projectCharacters'] {
  const candidates = projectCharacters.filter((c) => c.type !== 'narrator')
  const matched: ResolveBeatFrameGenerationContextArgs['projectCharacters'] = []
  for (const name of names) {
    const stated = typeof name === 'string' ? name.trim() : ''
    if (!stated) continue
    const hit =
      candidates.find((c) => (c.name || '').trim().toLowerCase() === stated.toLowerCase()) ??
      candidates.find((c) => c.name && libraryNamesFuzzyMatch(stated, c.name))
    if (hit) matched.push(hit)
  }
  return uniqueProjectCharacters(matched)
}

/**
 * The cast a beat states, or null when it states none.
 *
 * Null and the empty array are different answers, and the difference is the
 * point: null is a beat that never said who was on camera, where guessing from
 * its prose is all there is, while the empty array is a beat that said nobody.
 */
export function directedCastForBeat(
  beat: SceneBeat | undefined | null,
  projectCharacters: ResolveBeatFrameGenerationContextArgs['projectCharacters']
): ResolveBeatFrameGenerationContextArgs['projectCharacters'] | null {
  const stated = filterCastInFrameByVisualStaging(beat?.beatDirection)
  if (!Array.isArray(stated)) return null
  return resolveDirectedCast(stated, projectCharacters)
}

/**
 * When beat-scoped name detect misses (pronouns, "the man"), pull talent from
 * other beats, scene dialogue, and remaining scene text rather than generating
 * a people frame with no identity references.
 *
 * Only reached for beats whose direction does not state `castInFrame`.
 */
function resolveSceneCastFallback(
  scene: Record<string, unknown>,
  projectCharacters: ResolveBeatFrameGenerationContextArgs['projectCharacters'],
  filmTitle: string | undefined,
  objectReferences: VisualReference[],
  locationReferences: LocationReference[]
): ResolveBeatFrameGenerationContextArgs['projectCharacters'] {
  const detectOptions = characterDetectionOptions(filmTitle, objectReferences, locationReferences)
  const beats = getSceneBeats(scene)
  const found: ResolveBeatFrameGenerationContextArgs['projectCharacters'] = []

  for (const other of beats) {
    if (isNarratorBeat(other) || other.kind === 'narration') continue
    const speaker = resolveBeatSpeaker(other, projectCharacters)
    if (speaker) found.push(speaker)
    found.push(
      ...detectCharactersInText(
        [other.actionDescription || '', other.line || '', other.character || ''].join(' '),
        projectCharacters,
        detectOptions
      )
    )
  }

  const dialogue = Array.isArray(scene.dialogue) ? scene.dialogue : []
  for (const line of dialogue) {
    if (!line || typeof line !== 'object') continue
    const row = line as { character?: string; characterId?: string | null; kind?: string }
    if (row.kind === 'narration') continue
    const speaker = resolveBeatSpeaker(
      { character: row.character, characterId: row.characterId },
      projectCharacters
    )
    if (speaker) found.push(speaker)
  }

  const sceneText = [
    sceneHeadingText(scene),
    String(scene.action || ''),
    ...beats.map((b) => `${b.actionDescription || ''} ${b.line || ''} ${b.character || ''}`),
  ].join(' ')
  found.push(...detectCharactersInText(sceneText, projectCharacters, detectOptions))

  return uniqueProjectCharacters(found)
}

type CastSelector =
  | 'no-talent-scene'
  | 'direction-cast-in-frame'
  | 'narration-beat'
  | 'beat-text'
  | 'lone-project-character'
  | 'scene-cast-fallback'
  | 'beat-speaker'

function resolveBeatCharacters(
  scene: Record<string, unknown>,
  beat: SceneBeat,
  projectCharacters: ResolveBeatFrameGenerationContextArgs['projectCharacters'],
  filmTitle: string | undefined,
  objectReferences: VisualReference[],
  locationReferences: LocationReference[]
): {
  characters: Array<{ id?: string; name?: string; referenceImage?: string }>
  selector: CastSelector
} {
  if (isNoTalentSceneForFrames(scene)) return { characters: [], selector: 'no-talent-scene' }

  // Stated cast is the answer, not a hint — and the empty list is an answer
  // too. Everything below exists because nothing used to say who was on
  // camera; once the beat says it, guessing can only contradict the direction.
  // Narration beats included: a narrated beat can still show someone, and the
  // blanket exclusion below is only there for beats that never said.
  const directedCast = directedCastForBeat(beat, projectCharacters)
  if (directedCast) {
    return { characters: directedCast, selector: 'direction-cast-in-frame' }
  }

  if (isNarratorBeat(beat) || beat.kind === 'narration') {
    return { characters: [], selector: 'narration-beat' }
  }

  const detectOptions = characterDetectionOptions(filmTitle, objectReferences, locationReferences)
  let matched: ResolveBeatFrameGenerationContextArgs['projectCharacters'] = []
  let selector: CastSelector

  if (beat.kind === 'action') {
    const beatCastText = buildBeatCastMatchText(beat)
    const actionContext = [sceneHeadingText(scene), beatCastText].join(' ')
    matched = detectCharactersInText(actionContext, projectCharacters, detectOptions)
    selector = 'beat-text'
    // Guessing at who is on camera is only warranted when the beat says there
    // is someone on camera. An object or environment beat resolves to no cast.
    if (matched.length === 0 && beatTextImpliesPerson(beatCastText)) {
      const nonNarrators = projectCharacters.filter(
        (c) => c.type !== 'narrator' && (c.referenceImage || c.id || c.name)
      )
      if (nonNarrators.length === 1) {
        matched = [nonNarrators[0]]
        selector = 'lone-project-character'
      } else {
        matched = resolveSceneCastFallback(
          scene,
          projectCharacters,
          filmTitle,
          objectReferences,
          locationReferences
        )
        selector = 'scene-cast-fallback'
      }
    }
  } else {
    const speaker = resolveBeatSpeaker(beat, projectCharacters)
    matched = speaker ? [speaker] : []
    selector = 'beat-speaker'
    if (!speaker) {
      matched = resolveSceneCastFallback(
        scene,
        projectCharacters,
        filmTitle,
        objectReferences,
        locationReferences
      )
      selector = 'scene-cast-fallback'
    }
  }

  return {
    characters: intersectDetectedCharactersWithDirectionText(
      matched,
      buildSceneStagingText(scene),
      projectCharacters,
      detectOptions
    ),
    selector,
  }
}

function buildCharacterWardrobes(
  scene: Record<string, unknown>,
  characterIds: string[],
  projectCharacters: ResolveBeatFrameGenerationContextArgs['projectCharacters'],
  sceneIndex?: number
): Array<{ characterId: string; wardrobeId: string }> {
  const result: Array<{ characterId: string; wardrobeId: string }> = []
  for (const charId of characterIds) {
    const char = projectCharacters.find((c) => c.id === charId || c.name === charId)
    if (!char) continue
    const wardrobeId = resolveWardrobeIdForCharacterInScene(
      char as Record<string, unknown>,
      scene,
      sceneIndex
    )
    if (wardrobeId) {
      result.push({ characterId: charId, wardrobeId })
    }
  }
  return result
}

const loggedBeatReferenceProvenance = new Map<string, string>()

export function resolveBeatFrameGenerationContext(
  args: ResolveBeatFrameGenerationContextArgs
): ResolvedBeatFrameContext {
  const { scene, beat, sceneIndex, projectCharacters, locationReferences, objectReferences, filmTitle } = args
  const warnings: string[] = []

  const { characters: matchedChars, selector: castSelector } = resolveBeatCharacters(
    scene,
    beat,
    projectCharacters,
    filmTitle,
    objectReferences,
    locationReferences
  )
  const characterIds = matchedChars
    .map((c) => c.id || c.name)
    .filter((id): id is string => !!id)

  for (const char of matchedChars) {
    if (!char.referenceImage) {
      warnings.push(`${char.name} has no reference image — generation may drift.`)
    }
  }

  const locationPick = pickBestLocationRef(scene, locationReferences, sceneIndex, beat)
  warnings.push(...locationPick.warnings)
  if (locationPick.confidence === 'weak') {
    warnings.push('Location match is uncertain — verify the selected environment reference.')
  }
  if (locationPick.confidence === 'none' && locationReferences.some((l) => l.imageUrl)) {
    warnings.push('No location auto-matched — pick one manually if needed.')
  }
  if (locationPick.id) {
    const locRef = locationReferences.find((l) => l.id === locationPick.id)
    if (locRef && !locRef.imageUrl) {
      warnings.push(`Location "${locRef.location}" has no reference image yet.`)
    }
  }

  const beatDirectionKeyProps = beat.beatDirection?.keyProps ?? []
  const { objects: detectedObjects, directedIds: directedObjectIds } = detectBeatNamedProps(
    beat,
    objectReferences
  )
  const objectRefIds = detectedObjects.map((o) => o.id).filter(Boolean) as string[]

  const beatSourceSceneIndex =
    typeof (beat as { sourceSceneIndex?: unknown }).sourceSceneIndex === 'number' &&
    (beat as { sourceSceneIndex: number }).sourceSceneIndex >= 0
      ? (beat as { sourceSceneIndex: number }).sourceSceneIndex
      : sceneIndex
  const characterWardrobes = buildCharacterWardrobes(
    scene,
    characterIds,
    projectCharacters,
    beatSourceSceneIndex
  )

  const beats = getSceneBeats(scene)
  const beatIndex = Math.max(
    0,
    beats.findIndex((b) => b.beatId === beat.beatId)
  )
  const sceneNumber = resolveSceneNumberForLocationMatch(scene, sceneIndex) ?? (sceneIndex ?? 0) + 1
  const matchedLocation = locationPick.id
    ? locationReferences.find((l) => l.id === locationPick.id)
    : undefined
  const locationVersion = matchedLocation
    ? resolveLocationVersionForBeat(matchedLocation, {
        sceneNumber,
        beatIndex,
        beatId: beat.beatId,
      })
    : null
  if (locationVersion && !locationVersion.imageUrl) {
    warnings.push(
      `Location version "${locationVersion.name}" has no reference image yet — using the base establishing shot.`
    )
  }
  if (locationVersion?.needsImageRegen) {
    warnings.push(
      `Location version "${locationVersion.name}" is stale — regenerate from the base location image.`
    )
  }

  for (const char of matchedChars) {
    const resolvedWardrobe = resolveWardrobeForCharacter(
      char as Record<string, unknown>,
      scene,
      characterWardrobes,
      beatSourceSceneIndex
    )
    if (
      resolvedWardrobe &&
      isWardrobeStaleForSceneScript(resolvedWardrobe, scene, char.name)
    ) {
      const wardrobeLabel =
        typeof resolvedWardrobe.name === 'string' && resolvedWardrobe.name.trim()
          ? resolvedWardrobe.name.trim()
          : 'Wardrobe'
      warnings.push(
        `Wardrobe "${char.name} — ${wardrobeLabel}" is out of sync with the script — update or regenerate the wardrobe reference.`
      )
    }
  }

  const referenceProvenance: AttachedReferenceProvenance[] = [
    ...matchedChars.map((char) => ({
      kind: 'character' as const,
      name: char.name || '',
      selector: castSelector,
      matchedTerm:
        castSelector === 'direction-cast-in-frame'
          ? (beat.beatDirection?.castInFrame ?? []).join(', ')
          : undefined,
    })),
    ...(locationPick.id
      ? [
          {
            kind: 'location' as const,
            name: locationPick.name || locationPick.id,
            selector: locationVersion
              ? `location-${locationPick.confidence}-version`
              : `location-${locationPick.confidence}`,
          },
        ]
      : []),
    ...detectedObjects.map((obj) => {
      const directed = directedObjectIds.has(String(obj.id || obj.name))
      return {
        kind: 'prop' as const,
        name: obj.name,
        selector: directed ? 'direction-key-prop' : 'beat-text',
        matchedTerm: directed ? beatDirectionKeyProps.join(', ') || undefined : obj.name,
      }
    }),
  ]

  if (referenceProvenance.length > 0) {
    const summary = referenceProvenance
      .map(
        (entry) =>
          `${entry.kind} "${entry.name}" via ${entry.selector}` +
          (entry.matchedTerm ? ` ("${entry.matchedTerm}")` : '')
      )
      .join('; ')
    if (loggedBeatReferenceProvenance.get(beat.beatId) !== summary) {
      loggedBeatReferenceProvenance.set(beat.beatId, summary)
      console.log(
        `[Beat References] Beat ${beat.beatId} attaching ${referenceProvenance.length} reference(s): ${summary}`
      )
    }
  }

  return {
    characterIds,
    locationRefId: locationPick.id,
    locationVersionId: locationVersion?.id ?? null,
    objectRefIds,
    characterWardrobes,
    locationMatchConfidence: locationPick.confidence,
    warnings,
    characterNames: matchedChars.map((c) => c.name || '').filter(Boolean),
    locationName: locationPick.name,
    objectNames: detectedObjects.map((o) => o.name),
    referenceProvenance,
  }
}

export function mapBeatReferenceSelectionForApi(
  selection: BeatReferenceSelection,
  projectCharacters: any[],
  locationReferences: LocationReference[],
  objectReferences: VisualReference[],
  beatPosition?: PropBeatPosition
): {
  selectedCharacters: string[]
  locationReferences: LocationReference[]
  objectReferences: VisualReference[]
  characterWardrobes: Array<{ characterId: string; wardrobeId: string }>
  characterSelectionExplicit: boolean
  skipObjectAutoDetection: boolean
} {
  const selectedCharacters = selection.characterIds
    .map((id) => {
      const byId = projectCharacters.find((c) => c.id === id)
      if (byId) return byId.id || byId.name
      const byName = projectCharacters.find(
        (c) => c.name === id || c.name?.toLowerCase() === id.toLowerCase()
      )
      return byName?.id || byName?.name || id
    })
    .filter(Boolean) as string[]

  const locationRef = selection.locationRefId
    ? locationReferences.find((l) => l.id === selection.locationRefId)
    : undefined
  const mappedLocation = locationRef
    ? locationReferenceForGeneration(locationRef, selection.locationVersionId)
    : undefined

  const objects = selection.objectRefIds
    .map((id) => objectReferences.find((o) => o.id === id))
    .filter((o): o is VisualReference => !!o)
    .map((obj) => (beatPosition ? objectReferenceForGeneration(obj, beatPosition) : obj))

  return {
    selectedCharacters,
    locationReferences: mappedLocation ? [mappedLocation] : [],
    objectReferences: objects,
    characterWardrobes: selection.characterWardrobes || [],
    characterSelectionExplicit: true,
    skipObjectAutoDetection: true,
  }
}

/**
 * Same verified payload Express and Direct Frame send: saved user selection
 * when present, otherwise auto-resolved beat context.
 */
export function resolveVerifiedBeatRefsForApi(args: {
  beat: SceneBeat
  scene: Record<string, unknown>
  sceneIndex?: number
  projectCharacters: any[]
  locationReferences: LocationReference[]
  objectReferences: VisualReference[]
  filmTitle?: string
}): ReturnType<typeof mapBeatReferenceSelectionForApi> {
  let selection = shouldUseExplicitBeatReferences(args.beat)
    ? explicitBeatReferenceSelection({
        beat: args.beat,
        objectReferences: args.objectReferences,
      })
    : toBeatReferenceSelection(
        resolveBeatFrameGenerationContext({
          scene: args.scene,
          beat: args.beat,
          sceneIndex: args.sceneIndex,
          projectCharacters: args.projectCharacters,
          locationReferences: args.locationReferences,
          objectReferences: args.objectReferences,
          filmTitle: args.filmTitle,
        })
      )
  if (
    shouldUseExplicitBeatReferences(args.beat) &&
    hasVisualStagingForCastFilter(args.beat.beatDirection) &&
    Array.isArray(args.beat.beatDirection?.castInFrame) &&
    args.projectCharacters.length > 0
  ) {
    const directedCast = directedCastForBeat(args.beat, args.projectCharacters)
    if (
      directedCast &&
      directedCast.length > 0 &&
      directedCast.length < (selection.characterIds?.length ?? 0)
    ) {
      const allowedKeys = new Set(
        directedCast
          .flatMap((c) => [c.id, c.name])
          .filter((v): v is string => Boolean(v?.trim()))
          .map((v) => v.trim().toLowerCase())
      )
      const prunedIds = selection.characterIds.filter((id) =>
        allowedKeys.has(id.trim().toLowerCase())
      )
      if (prunedIds.length > 0) {
        selection = {
          ...selection,
          characterIds: prunedIds,
          ...(selection.characterWardrobes
            ? {
                characterWardrobes: selection.characterWardrobes.filter((w) =>
                  allowedKeys.has(w.characterId.trim().toLowerCase())
                ),
              }
            : {}),
        }
      }
    }
  }
  if (shouldUseExplicitBeatReferences(args.beat) && selection.characterIds.length > 0) {
    const autoWardrobes = buildCharacterWardrobes(
      args.scene,
      selection.characterIds,
      args.projectCharacters,
      args.sceneIndex
    )
    const explicitWardrobes = selection.characterWardrobes ?? []
    const coveredLower = new Set(
      explicitWardrobes.flatMap((cw) => {
        const key = cw.characterId.trim().toLowerCase()
        const char = args.projectCharacters.find(
          (c) => c.id?.toLowerCase() === key || c.name?.toLowerCase() === key
        )
        return [
          key,
          ...(char?.id ? [String(char.id).toLowerCase()] : []),
          ...(char?.name ? [String(char.name).toLowerCase()] : []),
        ]
      })
    )
    const mergedWardrobes = [
      ...explicitWardrobes,
      ...autoWardrobes.filter((cw) => !coveredLower.has(cw.characterId.trim().toLowerCase())),
    ]
    selection = {
      ...selection,
      characterWardrobes: mergedWardrobes,
    }
  }
  const resolvedSceneNum = resolveSceneNumberForLocationMatch(args.scene, args.sceneIndex)
  const sceneBeats = getSceneBeats(args.scene)
  const matchedBeatIdx = args.beat.beatId
    ? sceneBeats.findIndex((b) => b.beatId === args.beat.beatId)
    : -1
  const resolvedBeatIdx =
    matchedBeatIdx >= 0
      ? matchedBeatIdx
      : typeof (args.beat as unknown as { beatIndex?: unknown }).beatIndex === 'number'
        ? Number((args.beat as unknown as { beatIndex: number }).beatIndex)
        : 0
  const beatPosition: PropBeatPosition | undefined =
    typeof resolvedSceneNum === 'number' && resolvedSceneNum > 0
      ? {
          sceneNumber: resolvedSceneNum,
          beatIndex: resolvedBeatIdx,
          beatId: args.beat.beatId,
        }
      : undefined

  return mapBeatReferenceSelectionForApi(
    selection,
    args.projectCharacters,
    args.locationReferences,
    args.objectReferences,
    beatPosition
  )
}

export function shouldUseExplicitBeatReferences(
  beat: SceneBeat | undefined | null
): beat is SceneBeat & { referenceSelection: BeatReferenceSelection } {
  return !!(
    beat?.referenceSelection &&
    Array.isArray(beat.referenceSelection.characterIds) &&
    beat.referenceSelection.resolvedAt &&
    beat.referenceSelection.source === 'user'
  )
}

/**
 * Props a saved selection carries that this beat's direction no longer asks for.
 *
 * A user selection is authoritative and stays attached — it is a person saying
 * what they want in the shot. But direction gets revised after a selection is
 * saved, and a reference the current beat says nothing about arrives with no
 * instruction, which the model resolves by inventing the object into the frame.
 * Naming those props is how that becomes diagnosable instead of mysterious.
 */
export function propsSelectionOutrunsDirection(args: {
  selection: Pick<BeatReferenceSelection, 'objectRefIds'>
  beat?: SceneBeat | null
  objectReferences: VisualReference[]
}): string[] {
  const { selection, beat, objectReferences } = args
  if (!beat || selection.objectRefIds.length === 0) return []

  const supportedText = buildBeatPropMatchText(beat).toLowerCase()
  const keyProps = beat.beatDirection?.keyProps ?? []

  const unsupported: string[] = []
  for (const id of selection.objectRefIds) {
    const ref = objectReferences.find((obj) => obj.id === id || obj.name === id)
    const name = ref?.name?.trim()
    if (!name) continue
    if (keyProps.some((prop) => libraryNamesFuzzyMatch(prop, name))) continue
    if (mentionsWord(supportedText, propHeadNoun(name))) continue
    unsupported.push(name)
  }
  return unsupported
}

/**
 * The saved selection to generate from, warning about anything in it the beat's
 * current direction has moved on from.
 */
export function explicitBeatReferenceSelection(args: {
  beat: SceneBeat & { referenceSelection: BeatReferenceSelection }
  objectReferences?: VisualReference[]
}): BeatReferenceSelection {
  const selection = args.beat.referenceSelection
  const objectReferences = args.objectReferences ?? []
  const unsupported = propsSelectionOutrunsDirection({
    selection,
    beat: args.beat,
    objectReferences,
  })
  if (unsupported.length > 0) {
    console.warn(
      `[Beat References] Beat ${args.beat.beatId} saved selection carries ${unsupported.length} prop(s) its current direction does not mention: ${unsupported.join(', ')} — the frame will be handed a reference with no instruction attached to it`
    )
  }

  const { objects: named } = detectBeatNamedProps(args.beat, objectReferences)
  const present = new Set(selection.objectRefIds)
  const added = named.filter((obj) => obj.id && !present.has(obj.id))
  if (added.length === 0) return selection

  console.log(
    `[Beat References] Beat ${args.beat.beatId} saved selection omitted ${added.length} prop(s) its direction names: ${added
      .map((obj) => obj.name)
      .filter(Boolean)
      .join(', ')} — attaching their reference images`
  )
  return {
    ...selection,
    objectRefIds: [...selection.objectRefIds, ...added.map((obj) => obj.id as string)],
  }
}

/**
 * Cast this beat names in its own text.
 *
 * Deliberately stricter than `resolveBeatFrameGenerationContext`, which falls
 * back to the scene cast — and, for a one-character project, to that lone
 * character — when a beat names nobody. That fallback is right for an ordinary
 * scene and wrong for a title sequence, where it would put a face on a card
 * that should only carry typography.
 */
export function detectCharactersNamedInBeat(args: {
  beat: SceneBeat
  promptText?: string
  projectCharacters: ResolveBeatFrameGenerationContextArgs['projectCharacters']
  filmTitle?: string
  objectReferences?: VisualReference[]
  locationReferences?: LocationReference[]
}): Array<{ id?: string; name?: string }> {
  const { beat, promptText, projectCharacters } = args
  if (projectCharacters.length === 0) return []
  if (isNarratorBeat(beat) || beat.kind === 'narration') return []

  const text = [beat.actionDescription, beat.line, beat.character, promptText]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
    .join(' ')
  if (!text) return []

  return detectCharactersInText(
    text,
    projectCharacters,
    characterDetectionOptions(args.filmTitle, args.objectReferences, args.locationReferences)
  )
}

/**
 * Title-scene beat a scoped regen must clarify before drawing.
 *
 * A stored prompt that still matches a character-free direction is replayed
 * forever, and the title rule then sends the still with no identity plate.
 * Direct Shot's empty-note optimize writes cast, frozen moment, and blocking;
 * this is the same gap. An explicit empty `castInFrame` is a decision to
 * leave the frame people-free, and a beat that already names someone does
 * not need another pass.
 */
export function titleBeatNeedsCastClarify(args: {
  scene: Record<string, unknown>
  beat: SceneBeat
  sceneNumber?: number
  projectCharacters: ResolveBeatFrameGenerationContextArgs['projectCharacters']
  filmTitle?: string
  objectReferences?: VisualReference[]
  locationReferences?: LocationReference[]
  promptText?: string
}): boolean {
  if (!isStoryboardNoCharacterScene(args.scene, args.sceneNumber)) return false
  const stated = args.beat.beatDirection?.castInFrame
  if (Array.isArray(stated)) return false
  return (
    detectCharactersNamedInBeat({
      beat: args.beat,
      promptText: args.promptText,
      projectCharacters: args.projectCharacters,
      filmTitle: args.filmTitle,
      objectReferences: args.objectReferences,
      locationReferences: args.locationReferences,
    }).length === 0
  )
}

/**
 * Object references the prompt names outright.
 *
 * A planned prompt is free to name any prop in the reference catalog, and the
 * beat's own text is what auto-resolve matched against — so a prop the planner
 * staged but the beat never mentioned arrived with no reference image, and the
 * image model invented its appearance. Only references that have an image are
 * candidates; naming one without an image adds nothing to attach.
 */
function detectObjectsNamedInText(
  text: string,
  objectReferences: VisualReference[]
): VisualReference[] {
  if (!text.trim()) return []
  return objectReferences.filter((ref) => {
    if (!ref.imageUrl?.trim()) return false
    const name = ref.name?.trim()
    if (!name || name.length < 3) return false
    if (isMountedSetFixtureName(name)) return false
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'iu').test(text)
  })
}

export type UnionBeatSelectionArgs = {
  selection: BeatReferenceSelection
  promptText?: string
  /** The beat the selection is for, so stated direction can close the union. */
  beat?: SceneBeat | null
  projectCharacters: ResolveBeatFrameGenerationContextArgs['projectCharacters']
  scene: Record<string, unknown>
  sceneIndex?: number
  filmTitle?: string
  objectReferences?: VisualReference[]
  locationReferences?: LocationReference[]
}

/**
 * Add characters and props named in prompt text to an existing beat selection.
 *
 * Only for facets the beat left unstated. Expanding a selection to match the
 * prompt closes a loop on itself: the prompt names someone, so a reference is
 * attached; the reference is attached, so the prompt's post-filters keep the
 * name. Nothing in that circuit ever consults the direction, which is how five
 * rounds of hardening the prompt builder failed to remove cast the beat never
 * asked for. Stated cast and stated key props end the loop — the direction is
 * the complete answer, so there is nothing left for the prompt to add.
 */
export function unionBeatSelectionWithPromptText(
  args: UnionBeatSelectionArgs
): BeatReferenceSelection {
  const {
    selection,
    promptText,
    beat,
    projectCharacters,
    scene,
    sceneIndex,
    filmTitle,
    objectReferences = [],
    locationReferences = [],
  } = args
  if (!promptText?.trim()) return selection

  const castIsStated = Array.isArray(beat?.beatDirection?.castInFrame)
  const propsAreStated = (beat?.beatDirection?.keyProps ?? []).length > 0

  const characterIds = [...selection.characterIds]
  if (projectCharacters.length > 0 && !castIsStated) {
    const extra = detectCharactersInText(
      promptText,
      projectCharacters,
      characterDetectionOptions(filmTitle, objectReferences, locationReferences)
    )
    const seen = new Set(characterIds.map((id) => id.toLowerCase()))
    for (const char of extra) {
      const id = char.id || char.name
      if (!id) continue
      if (seen.has(id.toLowerCase()) || seen.has((char.name || '').toLowerCase())) continue
      seen.add(id.toLowerCase())
      characterIds.push(id)
    }
  }

  const objectRefIds = [...selection.objectRefIds]
  if (!propsAreStated) {
    const seenObjects = new Set(objectRefIds.map((id) => id.toLowerCase()))
    for (const ref of detectObjectsNamedInText(promptText, objectReferences)) {
      const id = ref.id || ref.name
      if (!id || seenObjects.has(id.toLowerCase())) continue
      seenObjects.add(id.toLowerCase())
      objectRefIds.push(id)
    }
  }

  const castChanged = characterIds.length !== selection.characterIds.length
  const propsChanged = objectRefIds.length !== selection.objectRefIds.length
  if (!castChanged && !propsChanged) return selection

  return {
    ...selection,
    characterIds,
    objectRefIds,
    ...(castChanged
      ? {
          characterWardrobes: buildCharacterWardrobes(
            scene,
            characterIds,
            projectCharacters,
            sceneIndex
          ),
        }
      : {}),
  }
}

/**
 * Resolve characters, locations, and objects for keyframe generation (Quick Generate + dialog defaults).
 * Uses Enhanced scene direction, heading location, and segment text — not "all project characters".
 */

import { findSceneCharacters, findSceneObjects } from '@/lib/character/matching'
import {
  resolveCharacterReferencePair,
  resolveWardrobeForCharacter,
} from '@/lib/character/characterReferenceAssembly'
import { extractLocation } from '@/lib/script/formatSceneHeading'
import type { LocationReference, VisualReference } from '@/types/visionReferences'

/** Flatten scene.sceneDirection (string or nested DetailedSceneDirection-like) for matching. */
export function buildSceneDirectionText(scene: any): string {
  if (!scene) return ''
  if (typeof scene.sceneDirectionText === 'string' && scene.sceneDirectionText.trim()) {
    return scene.sceneDirectionText.trim()
  }
  const dir = scene.sceneDirection ?? scene.detailedDirection
  if (!dir) return ''
  if (typeof dir === 'string') return dir.trim()

  const parts: string[] = []
  if (typeof dir.sceneDescription === 'string' && dir.sceneDescription.trim()) {
    parts.push(dir.sceneDescription.trim())
  }
  const pushVal = (label: string, val: unknown) => {
    if (val == null) return
    if (typeof val === 'string' && val.trim()) parts.push(`${label}: ${val.trim()}`)
    else if (typeof val === 'object') parts.push(`${label}: ${JSON.stringify(val)}`)
  }
  pushVal('scene', dir.scene)
  pushVal('camera', dir.camera)
  pushVal('lighting', dir.lighting)
  pushVal('talent', dir.talent)
  pushVal('audio', dir.audio)
  pushVal('atmosphere', dir.atmosphere)
  pushVal('keyProps', dir.keyProps)
  return parts.join('\n')
}

/** Staging-relevant prose from scene direction (talent blocking/actions/emotion + scene description). */
export function buildSceneStagingText(scene: any): string {
  if (!scene) return ''
  const parts: string[] = []
  const dir = scene.sceneDirection ?? scene.detailedDirection
  if (dir && typeof dir === 'object') {
    if (typeof dir.sceneDescription === 'string' && dir.sceneDescription.trim()) {
      parts.push(dir.sceneDescription.trim())
    }
  }
  const talentText = talentTextFromScene(scene)
  if (talentText.trim()) parts.push(talentText.trim())
  return parts.join(' ')
}

function talentTextFromScene(scene: any): string {
  const t = scene?.sceneDirection?.talent ?? scene?.detailedDirection?.talent
  if (!t) return ''
  if (typeof t === 'string') return t
  return [t.blocking, t.emotionalBeat, ...(Array.isArray(t.keyActions) ? t.keyActions : [])]
    .filter(Boolean)
    .join(' ')
}

/** Heuristic: scene has no on-screen talent (align with VisionPage handleGenerateSceneImage). */
export function isNoTalentSceneForFrames(scene: any): boolean {
  const talentText = talentTextFromScene(scene)
  if (!talentText.trim()) return false
  return /\b(n\/a|no\s+(live\s+)?actors?|no\s+talent|no\s+performers?|no\s+people|no\s+characters|no\s+human)\b/i.test(
    talentText
  )
}

export type ResolvedLocationForFrames = {
  id: string
  name: string
  imageUrl?: string
  description?: string
  canonicalScale?: LocationReference['canonicalScale']
}

/** 1-based scene number for location assignment matching. */
export function resolveSceneNumberForLocationMatch(
  scene: Record<string, unknown> | null | undefined,
  sceneIndex?: number
): number | undefined {
  if (!scene) return undefined
  if (typeof scene.sceneNumber === 'number' && scene.sceneNumber > 0) {
    return scene.sceneNumber
  }
  if (typeof sceneIndex === 'number' && sceneIndex >= 0) {
    return sceneIndex + 1
  }
  return undefined
}

export type FindLocationReferenceOptions = {
  /**
   * Also return refs that have no image yet. Frame generation wants only the
   * drawn ones — there is nothing to attach otherwise — but a scene's
   * requirement list wants the undrawn ones most of all, since those are the
   * gap to fill before the scene can be shot.
   */
  includeWithoutImages?: boolean
}

/**
 * The fields location matching actually reads. Structural, because several
 * callers hold a narrower row than the full `LocationReference`.
 */
export type LocationReferenceMatchable = {
  id: string
  location?: string
  locationDisplay?: string
  imageUrl?: string
  description?: string
  sceneNumbers?: number[]
  canonicalScale?: LocationReference['canonicalScale']
}

/** Location refs explicitly assigned to a scene via sceneNumbers. */
export function findLocationReferencesAssignedToScene<T extends LocationReferenceMatchable>(
  locationRefs: T[],
  sceneNumber: number,
  options: FindLocationReferenceOptions = {}
): T[] {
  return locationRefs.filter(
    (ref) =>
      (options.includeWithoutImages || !!ref.imageUrl) &&
      Array.isArray(ref.sceneNumbers) &&
      ref.sceneNumbers.includes(sceneNumber)
  )
}

/**
 * Match project location references to this scene (scene assignments, then heading + direction text).
 */
export function findMatchingLocationReferences(
  scene: any,
  locationRefs: LocationReferenceMatchable[],
  sceneIndex?: number,
  options: FindLocationReferenceOptions = {}
): ResolvedLocationForFrames[] {
  if (!locationRefs?.length) return []
  const withImages = options.includeWithoutImages
    ? locationRefs
    : locationRefs.filter((r) => r.imageUrl)
  if (!withImages.length) return []

  const sceneNumber = resolveSceneNumberForLocationMatch(scene, sceneIndex)
  const matches: LocationReferenceMatchable[] = []
  const seen = new Set<string>()

  if (sceneNumber !== undefined) {
    for (const ref of findLocationReferencesAssignedToScene(withImages, sceneNumber, options)) {
      if (!seen.has(ref.id)) {
        seen.add(ref.id)
        matches.push(ref)
      }
    }
    if (matches.length > 0) {
      return matches.map((ref) => ({
        id: ref.id,
        name: ref.location ?? '',
        imageUrl: ref.imageUrl,
        description: ref.description,
        ...(ref.canonicalScale ? { canonicalScale: ref.canonicalScale } : {}),
      }))
    }
  }

  const heading = typeof scene?.heading === 'string' ? scene.heading : scene?.heading?.text || ''
  const fromHeading = extractLocation(heading)
  const directionBlob = `${buildSceneDirectionText(scene)} ${heading}`.toLowerCase()
  const headingLoc = (fromHeading || '').toUpperCase()

  for (const ref of withImages) {
    const loc = (ref.location || '').toUpperCase()
    const display = (ref.locationDisplay || '').toUpperCase()
    const desc = (ref.description || '').toLowerCase()

    let hit = false
    if (headingLoc && (loc === headingLoc || loc.includes(headingLoc) || headingLoc.includes(loc))) {
      hit = true
    }
    if (!hit && headingLoc && display.includes(headingLoc)) {
      hit = true
    }
    if (!hit && loc.length >= 4) {
      const words = loc.split(/[\s\-]+/).filter(w => w.length >= 4)
      hit = words.some(w => directionBlob.includes(w.toLowerCase()))
    }
    if (!hit && desc.length >= 6) {
      const descWords = desc.split(/\s+/).filter(w => w.length >= 5)
      hit = descWords.some(w => directionBlob.includes(w))
    }

    if (hit && !seen.has(ref.id)) {
      seen.add(ref.id)
      matches.push(ref)
    }
  }

  return matches.map(ref => ({
    id: ref.id,
    name: ref.location ?? '',
    imageUrl: ref.imageUrl,
    description: ref.description,
    ...(ref.canonicalScale ? { canonicalScale: ref.canonicalScale } : {}),
  }))
}

export type FrameGenerationCharacterPayload = {
  name: string
  appearance?: string
  /** Main character portrait for identity consistency */
  referenceUrl?: string
  /** Scene wardrobe headshot — preferred sole character reference for beat frames */
  sceneHeadshotUrl?: string
  /** Wardrobe turnaround sheet for outfit consistency */
  wardrobeReferenceUrl?: string
  ethnicity?: string
  age?: string
  height?: string
  wardrobe?: string
  wardrobeAccessories?: string
  hasCostumeReference?: boolean
  hasDualReferences?: boolean
  emotion?: string
  selectedWardrobeId?: string
  hairStyle?: string
  hairColor?: string
}

export type ResolveFrameGenerationContextArgs = {
  scene: any
  segment: {
    userEditedPrompt?: string
    generatedPrompt?: string
    action?: string
    shotType?: string | null
    dialogueLines?: Array<{ character?: string; text?: string; line?: string }>
    segmentDirection?: {
      characters?: string[] | Array<{ name?: string }>
      talentAction?: string
      keyProps?: string[]
      shotType?: string | null
    }
  }
  /** Project characters (Vision store shape) */
  projectCharacters: any[]
  objectReferences: VisualReference[]
  locationReferences: LocationReference[]
}

export type ResolvedFrameGenerationContext = {
  /** Text used for findSceneCharacters / findSceneObjects */
  sceneMatchText: string
  charactersPayload: FrameGenerationCharacterPayload[]
  objectRefsForApi: Array<{
    name: string
    description?: string
    category: 'prop' | 'vehicle' | 'set-piece' | 'costume' | 'technology' | 'other'
    importance: 'critical' | 'important' | 'background'
    imageUrl?: string
  }>
  /** Library IDs for matched props (for UI selection) */
  matchedObjectRefIds: string[]
  locationRefsForApi: ResolvedLocationForFrames[]
}

/**
 * Main character portrait URL — always identity reference, never wardrobe turnaround.
 */
export function pickReferenceUrlForCharacter(projectChar: any, scene: any): string | undefined {
  const url = projectChar?.referenceImage
  return typeof url === 'string' && url.trim() ? url.trim() : undefined
}

/** Wardrobe turnaround URL when resolved wardrobe has fullBodyUrl. */
export function pickWardrobeReferenceUrlForCharacter(
  projectChar: any,
  scene: any
): string | undefined {
  const resolved = resolveWardrobeForCharacter(projectChar, scene)
  const url = resolved?.fullBodyUrl
  return typeof url === 'string' && url.trim() ? url.trim() : undefined
}

/** Wardrobe description for the resolved outfit (for text prompts), if any */
function pickWardrobeDescriptionForCharacter(projectChar: any, scene: any): string | undefined {
  const wardrobes = projectChar?.wardrobes
  if (!Array.isArray(wardrobes) || wardrobes.length === 0) {
    return projectChar?.defaultWardrobe || projectChar?.wardrobe
  }

  const charId = projectChar?.id || projectChar?.name
  const sceneWardrobes = scene?.characterWardrobes
  let resolved: any = null

  if (Array.isArray(sceneWardrobes) && charId) {
    const override = sceneWardrobes.find(
      (cw: any) => cw.characterId === charId || cw.characterId === projectChar?.id
    )
    if (override?.wardrobeId) {
      resolved = wardrobes.find((w: any) => w.id === override.wardrobeId)
    }
  }

  const sceneNum = typeof scene?.sceneNumber === 'number' ? scene.sceneNumber : undefined
  if (!resolved && sceneNum != null) {
    resolved = wardrobes.find(
      (w: any) => Array.isArray(w.sceneNumbers) && w.sceneNumbers.includes(sceneNum)
    )
  }
  if (!resolved) {
    resolved = wardrobes[0]
  }

  if (resolved?.description) return resolved.description as string
  return projectChar?.defaultWardrobe || projectChar?.wardrobe
}

function dialogueSpeakerFallback(segment: ResolveFrameGenerationContextArgs['segment'], projectCharacters: any[]) {
  const names = new Set<string>()
  for (const line of segment.dialogueLines || []) {
    const c = line.character?.trim()
    if (c) names.add(c)
  }
  const out: any[] = []
  for (const name of names) {
    const full = projectCharacters.find(
      pc => pc.name === name || pc.name?.toLowerCase() === name.toLowerCase()
    )
    if (full) out.push(full)
  }
  return out
}

/**
 * Resolve who/what/where to send to /api/production/generate-segment-frames when the user did not open the dialog.
 */
export function resolveFrameGenerationContext(args: ResolveFrameGenerationContextArgs): ResolvedFrameGenerationContext {
  const { scene, segment, projectCharacters, objectReferences, locationReferences } = args

  const segmentPrompt =
    segment.userEditedPrompt || segment.generatedPrompt || segment.action || ''
  const segDir = segment.segmentDirection
  const segDirChars = Array.isArray(segDir?.characters)
    ? segDir!.characters!.map(c => (typeof c === 'string' ? c : (c as { name?: string }).name || '')).join(' ')
    : ''
  const segDirText = [segDir?.talentAction, ...(segDir?.keyProps || [])].filter(Boolean).join(' ')

  const sceneMatchText = [
    segmentPrompt,
    scene?.action || '',
    scene?.visualDescription || '',
    scene?.narration || '',
    buildSceneDirectionText(scene),
    segDirChars,
    segDirText,
    ...(scene?.dialogue || []).map((d: any) => `${d.character || ''} ${d.text || d.line || ''}`),
    ...(segment.dialogueLines || []).map(d => {
      const t = 'text' in d && (d as { text?: string }).text != null ? (d as { text?: string }).text! : (d as { line?: string }).line || ''
      return `${d.character || ''} ${t}`
    }),
  ]
    .join(' ')
    .trim()

  const sceneNumber = typeof scene?.sceneNumber === 'number' ? scene.sceneNumber : undefined
  const maskPhrases = [
    ...objectReferences.map((obj) => obj.name).filter(Boolean),
    ...locationReferences.map((loc) => loc.location || loc.locationDisplay || '').filter(Boolean),
  ]

  let matchedChars = isNoTalentSceneForFrames(scene)
    ? []
    : findSceneCharacters(sceneMatchText, projectCharacters as any[], { maskPhrases })

  if (!isNoTalentSceneForFrames(scene) && matchedChars.length === 0) {
    matchedChars = dialogueSpeakerFallback(segment, projectCharacters)
  }

  // Sort by role like VisionPage (protagonist first)
  const roleOrder: Record<string, number> = { protagonist: 0, main: 1, supporting: 2 }
  const sorted = [...matchedChars].sort((a, b) => {
    return (roleOrder[a.role || 'supporting'] ?? 2) - (roleOrder[b.role || 'supporting'] ?? 2)
  })

  const segmentShotType = segDir?.shotType || segment.shotType
  const charactersPayload: FrameGenerationCharacterPayload[] = sorted.map((c) => {
    const refPair = resolveCharacterReferencePair({
      character: c,
      scene,
      includeWardrobeReferenceImages: true,
      includeWardrobeDiptych: true,
      shotType: segmentShotType,
    })
    const resolvedWardrobe = resolveWardrobeForCharacter(c, scene)
    const wardrobeHeadshotUrl =
      refPair.wardrobeDiptychUrl ||
      (typeof resolvedWardrobe?.headshotUrl === 'string' && resolvedWardrobe.headshotUrl.trim()
        ? resolvedWardrobe.headshotUrl.trim()
        : undefined)
    const hasDualReferences = refPair.hasDualReferences
    const hasSceneHeadshot = refPair.hasWardrobeDiptych && !hasDualReferences
    const hasCostumeReference = !!refPair.wardrobeUrl || hasSceneHeadshot
    return {
      name: c.name,
      appearance: c.appearanceDescription || c.description,
      referenceUrl: refPair.identityUrl,
      sceneHeadshotUrl: hasSceneHeadshot ? wardrobeHeadshotUrl : undefined,
      wardrobeReferenceUrl: hasSceneHeadshot ? undefined : refPair.wardrobeUrl,
      ethnicity: c.ethnicity,
      age: c.age,
      height: c.height,
      wardrobe: hasSceneHeadshot || hasCostumeReference
        ? undefined
        : pickWardrobeDescriptionForCharacter(c, scene),
      wardrobeAccessories: hasSceneHeadshot || hasCostumeReference
        ? undefined
        : (resolvedWardrobe?.accessories as string | undefined),
      hasCostumeReference,
      hasDualReferences,
      selectedWardrobeId: resolvedWardrobe?.id as string | undefined,
      hairStyle: c.hairStyle,
      hairColor: c.hairColor,
    }
  })

  const detectedObjects = findSceneObjects(sceneMatchText, objectReferences as any[], sceneNumber)

  const objectRefsForApi = detectedObjects.map(obj => ({
    name: obj.name,
    description: obj.description,
    category: (obj.category || 'prop') as const,
    importance: (obj.importance || 'important') as const,
    imageUrl: obj.imageUrl,
  }))

  const matchedObjectRefIds = detectedObjects.map(o => o.id).filter(Boolean) as string[]

  const locationRefsForApi = findMatchingLocationReferences(scene, locationReferences)

  return {
    sceneMatchText,
    charactersPayload,
    objectRefsForApi,
    matchedObjectRefIds,
    locationRefsForApi,
  }
}

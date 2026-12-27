import { composeBeatActionFraming } from '@/lib/intelligence/beat-sequence-planner-fallback'
import type { BeatSequenceReferenceCatalog } from '@/lib/intelligence/beat-sequence-planner-fallback'
import {
  applyStillDirectorPatch,
  buildPreviousBeatContinuity,
  buildStillDirectorSceneContext,
  shouldSkipStillDirectorAuto,
  type DirectBeatStillRequest,
  type StillDirectorBoundContinuity,
  type StillDirectorPatch,
} from '@/lib/intelligence/beat-still-director-fallback'
import { getSceneBeats, isBeatExcluded } from '@/lib/script/beatMigration'
import { parsePersistedMusicCues, resolveBeatMusicCue } from '@/lib/script/sceneMusicCues'
import type { GlobalFilmingStyle } from '@/lib/script/filmingStyle'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import { runWithConcurrencyLimit } from '@/lib/utils/concurrency'
import { extractRetryAfterMs, isRateLimitError } from '@/lib/utils/adaptive-concurrency'
import type { ProjectLookbook } from '@/lib/intelligence/project-lookbook-fallback'
import {
  boundBeatReferenceSelection,
  directionFromDirectorPatch,
  freshBeatReferenceSelection,
  saveDirectorPatchToScenes,
} from '@/lib/vision/saveBeatDirection'
import { resolveBeatElementSelection } from '@/lib/vision/resolveBeatVideoReferences'
import { resolveWardrobeForCharacter } from '@/lib/character/characterReferenceAssembly'
import { extractSamePersonAgeStage } from '@/lib/character/ageStageContinuity'
import type { LocationReference, VisualReference } from '@/types/visionReferences'

/**
 * Sequential multi-shot continuity chunks (`2` consecutive beats per Still Director call).
 * Pairing 2 consecutive shots with elevated output headroom preserves full single-shot
 * "Optimize" spatial detail on startFrame/clipAction/endFrame while letting Gemini
 * choreograph 180-degree camera axis, screen-left/right geography, shot-scale progression,
 * and prop carryover sequentially across every cut.
 */
export const SHOT_DIRECTION_BEAT_CHUNK = 2
export const SHOT_DIRECTION_CONTINUITY_BOUND_DEFAULT = true

/**
 * Default sequential chunk execution within a single scene so Chunk N+1 receives
 * the freshly directed end-state, blocking, and eyeline from Chunk N.
 * Override with SHOT_DIRECTION_TEXT_CONCURRENCY when parallel chunking is desired.
 */
export const DEFAULT_SHOT_DIRECTION_TEXT_CONCURRENCY = 1

export function getShotDirectionTextConcurrency(): number {
  const raw = Number(process.env.SHOT_DIRECTION_TEXT_CONCURRENCY)
  if (!Number.isFinite(raw) || raw < 1) return DEFAULT_SHOT_DIRECTION_TEXT_CONCURRENCY
  return Math.floor(raw)
}

export interface ShotDirectionTarget {
  beat: SceneBeat
  beatIndex: number
}

/** Shootable shots. Inception leaves user and director stamps alone unless forced. */
export function shotDirectionTargets(
  scene: unknown,
  options?: { force?: boolean; beatIds?: string[] }
): ShotDirectionTarget[] {
  const allowedIds =
    Array.isArray(options?.beatIds) && options.beatIds.length > 0
      ? new Set(options.beatIds.map((id) => String(id).trim()).filter(Boolean))
      : null
  return getSceneBeats((scene ?? {}) as Record<string, unknown>)
    .map((beat, beatIndex) => ({ beat, beatIndex }))
    .filter(({ beat }) => {
      if (isBeatExcluded(beat)) return false
      if (allowedIds && (!beat.beatId || !allowedIds.has(beat.beatId))) return false
      if (!options?.force && shouldSkipStillDirectorAuto(beat)) return false
      return true
    })
}

export function chunkShotDirectionTargets<T>(
  targets: T[],
  chunkSize: number = SHOT_DIRECTION_BEAT_CHUNK
): T[][] {
  const size = Math.max(1, Math.floor(chunkSize))
  const chunks: T[][] = []
  for (let offset = 0; offset < targets.length; offset += size) {
    chunks.push(targets.slice(offset, offset + size))
  }
  return chunks
}

export function shotDirectionCatalogFromPhase(visionPhase: {
  characters?: Array<{
    name?: string
    type?: string
    referenceImage?: string
    imageUrl?: string
    wardrobes?: Array<{ fullBodyUrl?: string; combinedCharacterRefUrl?: string }>
  }>
  references?: {
    objectReferences?: Array<{ name?: string; imageUrl?: string }>
    locationReferences?: Array<{
      location?: string
      name?: string
      imageUrl?: string
      versions?: Array<{ imageUrl?: string }>
    }>
  }
} | null | undefined): BeatSequenceReferenceCatalog {
  const characters = Array.isArray(visionPhase?.characters) ? visionPhase.characters : []
  const objectReferences = Array.isArray(visionPhase?.references?.objectReferences)
    ? visionPhase.references.objectReferences
    : []
  const locationReferences = Array.isArray(visionPhase?.references?.locationReferences)
    ? visionPhase.references.locationReferences
    : []
  // Include all named cast (excluding off-screen narrators), props, and locations even
  // before their reference images are drawn so script-inception direction uses exact
  // canonical names and wardrobe/set vocabulary from pass 1.
  const dedupe = (names: string[]): string[] => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const raw of names) {
      const trimmed = raw.trim()
      if (!trimmed) continue
      const key = trimmed.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push(trimmed)
    }
    return out
  }
  return {
    characterNames: dedupe(
      characters
        .filter((character) => String(character?.type ?? '').trim().toLowerCase() !== 'narrator')
        .map((character) => String(character?.name ?? ''))
        .filter((name) => !/^narrator$/i.test(name.trim()))
    ),
    propNames: dedupe(objectReferences.map((object) => String(object?.name ?? ''))),
    locationNames: dedupe(
      locationReferences.map((location) => String(location?.location || location?.name || ''))
    ),
  }
}

const PATCH_FIELDS = [
  'actionFraming',
  'actionDescription',
  'shotType',
  'cameraAngle',
  'frozenMoment',
  'startFrame',
  'clipAction',
  'endFrame',
  'blocking',
  'gaze',
  'emotion',
  'propInteraction',
  'lightingAccent',
  'cameraMovement',
  'audioCue',
  'voiceDirection',
] as const

export function shotPatchHasDirection(patch: StillDirectorPatch | undefined): boolean {
  if (!patch) return false
  return (
    PATCH_FIELDS.some((key) => typeof patch[key] === 'string' && patch[key]!.trim().length > 0) ||
    (Array.isArray(patch.castInFrame) && patch.castInFrame.length > 0) ||
    (patch.keyProps?.length ?? 0) > 0
  )
}

export interface ShotDirectionChunkResult {
  usedAI: boolean
  patches: Array<{
    beatIndex: number
    beatId?: string
    patch: StillDirectorPatch
  }>
  fallbackReason?: string
}

/**
 * Builds the bound continuity snapshot for a beat so the Still Director aligns
 * its direction with the shot's existing Cast, Wardrobes, Location/Set Version,
 * and Props by default rather than inventing unbound continuity changes.
 */
export function buildBeatBoundContinuity(args: {
  scene: Record<string, unknown> | undefined
  beat: SceneBeat
  sceneIdx?: number
  characters?: Array<Record<string, any>>
  locationReferences?: Array<Record<string, any>>
  objectReferences?: Array<Record<string, any>>
}): StillDirectorBoundContinuity | undefined {
  const characters = Array.isArray(args.characters) ? args.characters : []
  const locationReferences = Array.isArray(args.locationReferences)
    ? (args.locationReferences as LocationReference[])
    : []
  const objectReferences = Array.isArray(args.objectReferences)
    ? (args.objectReferences as VisualReference[])
    : []
  if (
    characters.length === 0 &&
    locationReferences.length === 0 &&
    objectReferences.length === 0
  ) {
    return undefined
  }
  const sceneObj = args.scene ?? {}
  const resolved = resolveBeatElementSelection({
    scene: sceneObj,
    beat: args.beat,
    sceneIndex: args.sceneIdx,
    projectCharacters: characters as any,
    locationReferences,
    objectReferences,
  })
  const castNames: string[] = []
  const wardrobes: NonNullable<StillDirectorBoundContinuity['wardrobes']> = []
  for (const charId of resolved.characterIds) {
    const charObj = characters.find(
      (c) => (c.id || c.name) === charId || String(c.name || '').trim() === charId
    )
    if (!charObj) continue
    const charName = String(charObj.name || '').trim()
    if (!charName) continue
    castNames.push(charName)
    const w = resolveWardrobeForCharacter(
      charObj,
      sceneObj,
      resolved.characterWardrobes,
      args.sceneIdx
    )
    if (w) {
      const wName = typeof w.name === 'string' && w.name.trim() ? w.name.trim() : 'Wardrobe'
      const wDesc = [
        typeof w.description === 'string' ? w.description.trim() : '',
        typeof w.accessories === 'string' ? w.accessories.trim() : '',
        typeof w.appearanceNotes === 'string' ? w.appearanceNotes.trim() : '',
      ]
        .filter(Boolean)
        .join('; ')
      wardrobes.push({
        characterName: charName,
        wardrobeName: wName,
        ...(wDesc ? { description: wDesc } : {}),
      })
    } else if (typeof charObj.defaultWardrobe === 'string' && charObj.defaultWardrobe.trim()) {
      wardrobes.push({
        characterName: charName,
        wardrobeName: 'Default Wardrobe',
        description: charObj.defaultWardrobe.trim(),
      })
    }
  }

  let location: StillDirectorBoundContinuity['location']
  if (resolved.locationRefId) {
    const locObj = locationReferences.find((l) => l.id === resolved.locationRefId)
    if (locObj) {
      const verObj = resolved.locationVersionId
        ? locObj.versions?.find((v) => v.id === resolved.locationVersionId)
        : undefined
      const locName =
        locObj.location?.trim() || locObj.locationDisplay?.trim() || 'Connected Location'
      const locDesc = [
        locObj.description?.trim(),
        verObj?.stateNotes?.trim() || verObj?.description?.trim(),
      ]
        .filter(Boolean)
        .join(' — ')
      location = {
        name: locName,
        ...(verObj?.name?.trim() ? { versionName: verObj.name.trim() } : {}),
        ...(locDesc ? { description: locDesc } : {}),
      }
    }
  }

  const propNames = resolved.objectRefIds
    .map((id) => objectReferences.find((o) => o.id === id)?.name?.trim())
    .filter((name): name is string => Boolean(name))

  return {
    ...(castNames.length > 0 ? { castNames } : {}),
    ...(wardrobes.length > 0 ? { wardrobes } : {}),
    ...(location ? { location } : {}),
    propNames,
  }
}

/**
 * Ask the Still Director for every eligible shot in a scene, a few beats per
 * call and several calls at once. One scene at a time is the caller's job.
 */
export function scopeShotDirectionCatalogForContinuity(args: {
  catalog: BeatSequenceReferenceCatalog | undefined
  scene?: unknown
  boundCastNames?: string[]
  allowUnboundReferences?: boolean
}): BeatSequenceReferenceCatalog | undefined {
  const { catalog, scene, boundCastNames = [], allowUnboundReferences } = args
  if (!catalog || allowUnboundReferences === true || !catalog.characterNames?.length) {
    return catalog
  }

  const sceneRec = (scene && typeof scene === 'object' ? scene : {}) as Record<string, unknown>
  const rawSceneChars = Array.isArray(sceneRec.characters) ? sceneRec.characters : []
  const sceneCharNames = rawSceneChars
    .map((entry) =>
      typeof entry === 'string'
        ? entry.trim()
        : entry && typeof entry === 'object' && 'name' in entry
          ? String((entry as { name?: unknown }).name ?? '').trim()
          : ''
    )
    .filter(Boolean)

  // Prefer beat-level bound cast when present; otherwise fall back to scene-level cast
  const activeNames = boundCastNames.length > 0 ? boundCastNames : sceneCharNames
  if (activeNames.length === 0) return catalog

  const activeByBase = new Map<string, Set<string>>()
  for (const rawName of activeNames) {
    const trimmed = rawName.trim()
    if (!trimmed) continue
    const baseKey = extractSamePersonAgeStage(trimmed).baseName.trim().toLowerCase()
    if (!baseKey) continue
    let set = activeByBase.get(baseKey)
    if (!set) {
      set = new Set<string>()
      activeByBase.set(baseKey, set)
    }
    set.add(trimmed.toLowerCase())
  }

  if (activeByBase.size === 0) return catalog

  const filteredCharacterNames = catalog.characterNames.filter((catName) => {
    const trimmed = catName.trim()
    if (!trimmed) return false
    const baseKey = extractSamePersonAgeStage(trimmed).baseName.trim().toLowerCase()
    const allowedVariants = activeByBase.get(baseKey)
    if (!allowedVariants) return true
    return allowedVariants.has(trimmed.toLowerCase())
  })

  if (filteredCharacterNames.length === catalog.characterNames.length) {
    return catalog
  }

  return {
    ...catalog,
    characterNames: filteredCharacterNames,
  }
}

export const DEFAULT_MIN_SHOT_CHUNK_BUDGET_MS = 15_000

export interface ShotDirectionChunkCallContext {
  remainingBudgetMs?: number
  signal?: AbortSignal
}

export async function runShotDirectionChunks(args: {
  scene: Record<string, unknown>
  sceneIdx?: number
  catalog?: BeatSequenceReferenceCatalog
  characters?: Array<Record<string, any>>
  locationReferences?: Array<Record<string, any>>
  objectReferences?: Array<Record<string, any>>
  allowUnboundReferences?: boolean
  filmingStyle?: GlobalFilmingStyle | null
  concurrency?: number
  chunkSize?: number
  force?: boolean
  /** Optional subset of beatIds to optimize (used when resuming deferred chunks). */
  beatIds?: string[]
  /** Optional absolute epoch ms deadline; skips starting new chunks once remaining time falls below minChunkBudgetMs. */
  deadlineAtMs?: number
  minChunkBudgetMs?: number
  now?: () => number
  signal?: AbortSignal
  direct: (
    request: DirectBeatStillRequest,
    context?: ShotDirectionChunkCallContext
  ) => Promise<ShotDirectionChunkResult>
}): Promise<{
  patches: Array<{ beatIndex: number; beatId?: string; patch: StillDirectorPatch }>
  failed: number
  deferred: number
  deferredBeatIds: string[]
  requested: number
}> {
  const targets = shotDirectionTargets(args.scene, { force: args.force, beatIds: args.beatIds })
  const chunks = chunkShotDirectionTargets(targets, args.chunkSize)
  const beats = getSceneBeats(args.scene)
  const sceneMusicCues = parsePersistedMusicCues(args.scene.sceneMusicCues, beats)
  const workingBeats: SceneBeat[] = [...beats]
  const concurrency = Math.max(1, args.concurrency ?? getShotDirectionTextConcurrency())
  const now = args.now ?? Date.now
  const minChunkBudgetMs = Math.max(
    1_000,
    Math.floor(args.minChunkBudgetMs ?? DEFAULT_MIN_SHOT_CHUNK_BUDGET_MS)
  )
  const collected: Array<{ beatIndex: number; beatId?: string; patch: StillDirectorPatch }> = []
  const deferredBeatIds: string[] = []
  let failed = 0
  let deferred = 0

  await runWithConcurrencyLimit(
    chunks,
    concurrency,
    async (chunk, _chunkIndex, control) => {
      if (args.signal?.aborted) return
      const remainingBudgetMs =
        typeof args.deadlineAtMs === 'number' && Number.isFinite(args.deadlineAtMs)
          ? args.deadlineAtMs - now()
          : undefined
      if (remainingBudgetMs !== undefined && remainingBudgetMs < minChunkBudgetMs) {
        deferred += chunk.length
        for (const target of chunk) {
          if (target.beat.beatId) deferredBeatIds.push(target.beat.beatId)
        }
        return
      }
      // Rebuild sceneContext from live `workingBeats` before each chunk so chunk N+1 sees
      // the freshly optimized shotType, blocking, gaze, and endFrame from chunk N.
      const sceneContext = buildStillDirectorSceneContext(args.scene, workingBeats)
      const chunkBeats = chunk.map(({ beat, beatIndex }) => {
        const currentBeat = workingBeats[beatIndex] ?? beat
        const boundContinuity = buildBeatBoundContinuity({
          scene: args.scene,
          beat: currentBeat,
          sceneIdx: args.sceneIdx,
          characters: args.characters,
          locationReferences: args.locationReferences,
          objectReferences: args.objectReferences,
        })
        const prevBeat = beatIndex > 0 ? workingBeats[beatIndex - 1] : undefined
        const nextBeat = beatIndex + 1 < workingBeats.length ? workingBeats[beatIndex + 1] : undefined
        const previousBeatContinuity =
          beatIndex > 0 ? buildPreviousBeatContinuity(prevBeat, beatIndex - 1) : undefined
        const activeCue = resolveBeatMusicCue(sceneMusicCues, beatIndex)
        const musicCue = activeCue?.intent
          ? {
              intent: activeCue.intent,
              ...(activeCue.motif ? { motif: activeCue.motif } : {}),
              ...(activeCue.entry ? { entry: activeCue.entry } : {}),
              ...(activeCue.exit ? { exit: activeCue.exit } : {}),
              isCueStart: beatIndex === activeCue.beatStart,
              isCueEnd: beatIndex === activeCue.beatEnd,
              isSilenceDrop: activeCue.exit === 'hard' && beatIndex === activeCue.beatEnd,
            }
          : undefined
        return {
          beatIndex,
          beat: currentBeat,
          ...(boundContinuity ? { boundContinuity } : {}),
          ...(previousBeatContinuity ? { previousBeatContinuity } : {}),
          ...(musicCue ? { musicCue } : {}),
          previousMoment: prevBeat ? composeBeatActionFraming(prevBeat) : undefined,
          nextMoment: nextBeat ? composeBeatActionFraming(nextBeat) : undefined,
        }
      })
      const chunkBoundCastNames = chunkBeats.flatMap(
        (entry) => entry.boundContinuity?.castNames ?? []
      )
      const scopedCatalog = scopeShotDirectionCatalogForContinuity({
        catalog: args.catalog,
        scene: args.scene,
        boundCastNames: chunkBoundCastNames,
        allowUnboundReferences: args.allowUnboundReferences,
      })
      const request: DirectBeatStillRequest = {
        mode: 'optimize',
        catalog: scopedCatalog,
        ...(args.allowUnboundReferences !== undefined
          ? { allowUnboundReferences: args.allowUnboundReferences }
          : {}),
        ...(sceneContext ? { sceneContext } : {}),
        ...(args.filmingStyle ? { filmingStyle: args.filmingStyle } : {}),
        beats: chunkBeats,
      }
      try {
        const result = await args.direct(request, {
          ...(remainingBudgetMs !== undefined ? { remainingBudgetMs } : {}),
          ...(args.signal ? { signal: args.signal } : {}),
        })
        if (!result.usedAI) {
          if (result.fallbackReason && isRateLimitError(result.fallbackReason)) {
            control.reportRateLimit({ retryAfterMs: extractRetryAfterMs(result.fallbackReason) })
          }
          if (!args.signal?.aborted) failed += chunk.length
          return
        }
        for (const target of chunk) {
          const match =
            result.patches.find((entry) => entry.beatId && entry.beatId === target.beat.beatId) ??
            result.patches.find((entry) => entry.beatIndex === target.beatIndex)
          if (match && shotPatchHasDirection(match.patch)) {
            collected.push({
              beatIndex: target.beatIndex,
              beatId: target.beat.beatId,
              patch: match.patch,
            })
            const applied = applyStillDirectorPatch(workingBeats[target.beatIndex], match.patch, {
              generatedBy: 'director',
              skipIfProtected: false,
            })
            workingBeats[target.beatIndex] = applied.beat
          } else if (!args.signal?.aborted) {
            failed += 1
          }
        }
      } catch (err) {
        if (isRateLimitError(err)) {
          control.reportRateLimit({ retryAfterMs: extractRetryAfterMs(err) })
        }
        if (!args.signal?.aborted) failed += chunk.length
      }
    },
    { signal: args.signal, label: 'shot-direction-batch' }
  )

  collected.sort((a, b) => a.beatIndex - b.beatIndex)
  return { patches: collected, failed, deferred, deferredBeatIds, requested: targets.length }
}

export function applyOptimizedShotPatches(args: {
  scenes: any[]
  sceneIdx: number
  patches: Array<{ beatId?: string; beatIndex: number; patch: StillDirectorPatch }>
  characters: Array<{ id?: string; name: string; referenceImage?: string; type?: string }>
  locationReferences: Array<{ id: string }>
  objectReferences: Array<{ id: string; name: string }>
  promptComposition?: { artStyleAnchor?: string; lookbook?: ProjectLookbook }
  force?: boolean
  /**
   * When false/omitted (default), preserves each beat's bound continuity references
   * (only pruning off-camera characters) rather than wiping `referenceSelection`
   * via `freshBeatReferenceSelection`.
   */
  allowUnboundReferences?: boolean
}): { scenes: any[]; optimized: number; skipped: number } {
  let scenes = Array.isArray(args.scenes) ? args.scenes : []
  let optimized = 0
  let skipped = 0
  if (!scenes[args.sceneIdx]) return { scenes, optimized, skipped }
  const allowUnbound = args.allowUnboundReferences === true

  for (const entry of args.patches) {
    const scene = scenes[args.sceneIdx]
    const beats = getSceneBeats(scene)
    const current =
      (entry.beatId ? beats.find((beat) => beat.beatId === entry.beatId) : undefined) ??
      (Number.isInteger(entry.beatIndex) ? beats[entry.beatIndex] : undefined)
    if (!current?.beatId || isBeatExcluded(current)) {
      skipped += 1
      continue
    }
    if (!args.force && shouldSkipStillDirectorAuto(current)) {
      skipped += 1
      continue
    }
    if (!shotPatchHasDirection(entry.patch)) {
      skipped += 1
      continue
    }
    const directed = {
      ...current,
      actionDescription: entry.patch.actionDescription?.trim() || current.actionDescription,
      beatDirection: directionFromDirectorPatch(current.beatDirection, entry.patch, args.characters),
    }
    const referenceSelection = allowUnbound
      ? freshBeatReferenceSelection({
          scene,
          beat: directed,
          sceneIdx: args.sceneIdx,
          characters: args.characters,
          locationReferences: args.locationReferences,
          objectReferences: args.objectReferences,
        })
      : boundBeatReferenceSelection({
          scene,
          beat: current,
          directedBeat: directed,
          sceneIdx: args.sceneIdx,
          characters: args.characters,
          locationReferences: args.locationReferences,
          objectReferences: args.objectReferences,
        })
    scenes = saveDirectorPatchToScenes({
      scenes,
      sceneIdx: args.sceneIdx,
      beatId: current.beatId,
      patch: entry.patch,
      generatedBy: 'director',
      referenceSelection,
      characters: args.characters,
      objectReferences: args.objectReferences,
      promptComposition: args.promptComposition,
      allowUnboundReferences: allowUnbound,
    })
    optimized += 1
  }

  return { scenes, optimized, skipped }
}

/**
 * Resolve which PropVersion applies to a prop at a given beat, anchor
 * chronological prop variations (Base -> Step 1 -> Step 2), and shape
 * generation-ready VisualReference payloads.
 *
 * Mirrors `locationVersionResolve.ts` for cross-scene prop change consistency
 * (e.g., an intact watch that gets cracked in Scene 3 and stays cracked in
 * Scenes 4–7).
 */

import type {
  PropVersion,
  PropVersionAppliesFrom,
  VisualReference,
} from '@/types/visionReferences'
import { buildObjectReferencePrompt } from '@/lib/vision/referenceExpressPrompts'

export interface PropBeatPosition {
  /** 1-based scene number */
  sceneNumber: number
  /** 0-based beat index within the scene */
  beatIndex: number
  beatId?: string
}

const hasImageUrl = (url?: string): boolean => Boolean(url && url.trim())

export function comparePropBeatPosition(
  a: PropBeatPosition,
  b: PropBeatPosition
): number {
  if (a.sceneNumber !== b.sceneNumber) return a.sceneNumber - b.sceneNumber
  return a.beatIndex - b.beatIndex
}

export function propVersionStart(
  version: Pick<PropVersion, 'appliesFrom' | 'sceneNumbers'>
): PropBeatPosition | null {
  if (version.appliesFrom) {
    return {
      sceneNumber: version.appliesFrom.sceneNumber,
      beatIndex: version.appliesFrom.beatIndex,
      beatId: version.appliesFrom.beatId,
    }
  }
  const nums = (version.sceneNumbers || [])
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b)
  if (nums.length > 0) {
    return { sceneNumber: nums[0], beatIndex: 0 }
  }
  return null
}

/**
 * Sort prop variations chronologically by `appliesFrom` / earliest `sceneNumber`.
 * Variations without a start point keep their relative order at the end.
 */
export function sortPropVersionsChronologically<
  T extends Pick<PropVersion, 'appliesFrom' | 'sceneNumbers'>
>(versions: T[]): T[] {
  return versions
    .map((version, index) => ({
      version,
      index,
      start: propVersionStart(version),
    }))
    .sort((a, b) => {
      if (a.start && b.start) {
        const cmp = comparePropBeatPosition(a.start, b.start)
        return cmp !== 0 ? cmp : a.index - b.index
      }
      if (a.start) return -1
      if (b.start) return 1
      return a.index - b.index
    })
    .map((entry) => entry.version)
}

export interface PropVersionAnchor<TVersion = PropVersion> {
  version?: TVersion
  stepIndex: number
  previousVersion?: TVersion
  anchorImageUrl?: string
  anchorLabel: string
  anchoredToPreviousVersion: boolean
}

/**
 * Resolve the visual anchor image for generating a prop variation.
 * Step 1 anchors to the parent prop's Base still.
 * Step k anchors to the nearest preceding drawn variation still so cumulative
 * changes stay consistent, falling back to Base when earlier steps are undrawn.
 */
export function resolveAnchorForPropVersion<
  TVersion extends {
    id?: string
    name?: string
    stateNotes?: string
    imageUrl?: string
    appliesFrom?: PropVersionAppliesFrom
    sceneNumbers?: number[]
  }
>(
  prop: { imageUrl?: string; versions?: TVersion[] },
  versionId?: string | null
): PropVersionAnchor<TVersion> {
  const ordered = sortPropVersionsChronologically(prop.versions || [])
  const stepIndex = versionId
    ? ordered.findIndex((v) => v.id === versionId)
    : -1
  const version = stepIndex >= 0 ? ordered[stepIndex] : undefined
  const baseImageUrl = hasImageUrl(prop.imageUrl)
    ? prop.imageUrl!.trim()
    : undefined

  if (stepIndex > 0) {
    for (let i = stepIndex - 1; i >= 0; i--) {
      const prev = ordered[i]
      if (hasImageUrl(prev.imageUrl)) {
        return {
          version,
          stepIndex,
          previousVersion: prev,
          anchorImageUrl: prev.imageUrl!.trim(),
          anchorLabel: `Step ${i + 1}${prev.name?.trim() ? ` (${prev.name.trim()})` : ''}`,
          anchoredToPreviousVersion: true,
        }
      }
    }
  }

  return {
    version,
    stepIndex,
    anchorImageUrl: baseImageUrl,
    anchorLabel: 'Base',
    anchoredToPreviousVersion: false,
  }
}

export function findPropVersion(
  prop: VisualReference | undefined,
  versionId: string | undefined | null
): PropVersion | undefined {
  if (!prop || !versionId || !prop.versions?.length) return undefined
  return prop.versions.find((v) => v.id === versionId)
}

/**
 * Sticky-forward resolution of which PropVersion applies at `beat`.
 *
 * 1. If `explicitVersionId` is given and matches a version on `prop`, use it.
 * 2. Otherwise inspect versions in chronological order and pick the latest
 *    version whose start position is <= `beat` (or whose `sceneNumbers` include
 *    `beat.sceneNumber`).
 * 3. When `requireDrawnImage` is true (default for frame/video generation),
 *    only versions with a usable `imageUrl` are eligible so an undrawn draft
 *    never drops the prop's base visual reference.
 */
export function resolvePropVersionForBeat(
  prop: VisualReference | undefined,
  beat: PropBeatPosition | undefined,
  options?: {
    explicitVersionId?: string | null
    requireDrawnImage?: boolean
  }
): PropVersion | undefined {
  if (!prop || !prop.versions?.length) return undefined
  const requireDrawn = options?.requireDrawnImage ?? true

  if (options?.explicitVersionId) {
    const direct = findPropVersion(prop, options.explicitVersionId)
    if (direct && (!requireDrawn || hasImageUrl(direct.imageUrl))) {
      return direct
    }
  }

  if (!beat) return undefined

  const ordered = sortPropVersionsChronologically(prop.versions)
  let active: PropVersion | undefined

  for (const version of ordered) {
    if (requireDrawn && !hasImageUrl(version.imageUrl)) continue

    if (version.appliesFrom) {
      if (
        (version.appliesFrom.beatId &&
          beat.beatId &&
          version.appliesFrom.beatId === beat.beatId) ||
        comparePropBeatPosition(version.appliesFrom, beat) <= 0
      ) {
        active = version
      }
      continue
    }

    const nums = (version.sceneNumbers || [])
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b)
    if (nums.length > 0 && nums[0] <= beat.sceneNumber) {
      active = version
    }
  }

  return active
}

/**
 * Shape a VisualReference for frame or video generation.
 *
 * When a drawn PropVersion applies at the target beat (or is explicitly bound),
 * swaps `imageUrl` to the variation still, enriches `description` with the
 * variation's visible state delta, and records `boundVersionId`.
 * Falls back transparently to the base prop when no variation applies.
 */
export function objectReferenceForGeneration(
  prop: VisualReference,
  target?: PropBeatPosition | string | null
): VisualReference {
  const version =
    typeof target === 'string'
      ? findPropVersion(prop, target)
      : resolvePropVersionForBeat(prop, target ?? undefined, {
          requireDrawnImage: true,
        })

  if (!version || !hasImageUrl(version.imageUrl)) {
    return prop
  }

  const baseDesc = (prop.description || '').trim()
  const stateDelta = (version.stateNotes || '').trim()
  const mergedDescription = stateDelta
    ? baseDesc
      ? `${baseDesc}. Current state (${version.name}): ${stateDelta}`
      : `Current state (${version.name}): ${stateDelta}`
    : baseDesc || undefined

  return {
    ...prop,
    imageUrl: version.imageUrl!.trim(),
    description: mergedDescription,
    boundVersionId: version.id,
  }
}

export function appendDirectedPropVersion(
  prop: VisualReference,
  input: {
    id?: string
    name: string
    stateNotes: string
    appliesFrom?: PropVersionAppliesFrom
    sceneNumbers?: number[]
    reason?: string
  }
): { prop: VisualReference; version: PropVersion } {
  const name = input.name.trim()
  const stateNotes = input.stateNotes.trim()
  const derivedScenes =
    input.sceneNumbers && input.sceneNumbers.length > 0
      ? Array.from(new Set(input.sceneNumbers)).sort((a, b) => a - b)
      : input.appliesFrom
        ? [input.appliesFrom.sceneNumber]
        : []

  const version: PropVersion = {
    id:
      input.id ||
      `prop-ver-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    stateNotes,
    ...(derivedScenes.length > 0 ? { sceneNumbers: derivedScenes } : {}),
    ...(input.appliesFrom ? { appliesFrom: input.appliesFrom } : {}),
    ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),
    needsImageRegen: true,
    createdAt: new Date().toISOString(),
  }

  const nextVersions = sortPropVersionsChronologically([
    ...(prop.versions || []),
    version,
  ])

  return {
    prop: { ...prop, versions: nextVersions },
    version,
  }
}

export function patchPropVersion(
  prop: VisualReference,
  versionId: string,
  patch: Partial<PropVersion>
): VisualReference {
  const existing = prop.versions || []
  const next = existing.map((v) =>
    v.id === versionId ? { ...v, ...patch } : v
  )
  return {
    ...prop,
    versions: sortPropVersionsChronologically(next),
  }
}

export function removePropVersion(
  prop: VisualReference,
  versionId: string
): VisualReference {
  const next = (prop.versions || []).filter((v) => v.id !== versionId)
  return {
    ...prop,
    versions: next.length > 0 ? next : undefined,
  }
}

/**
 * When the base prop still changes, mark any already-drawn variations as
 * needing regeneration so the visual chain stays consistent with the new base.
 */
export function withStalePropVersionsAfterBaseChange(
  prop: VisualReference
): VisualReference {
  if (!prop.versions?.length) return prop
  return {
    ...prop,
    versions: prop.versions.map((v) =>
      hasImageUrl(v.imageUrl) ? { ...v, needsImageRegen: true } : v
    ),
  }
}

/**
 * When an earlier prop variation still changes, mark all chronologically later
 * drawn variations as needing regeneration so the chain stays consistent.
 */
export function withStaleDownstreamPropVersionsAfterVersionChange(
  prop: VisualReference,
  changedVersionId: string
): VisualReference {
  if (!prop.versions?.length) return prop
  const ordered = sortPropVersionsChronologically(prop.versions)
  const changedIdx = ordered.findIndex((v) => v.id === changedVersionId)
  if (changedIdx < 0) return prop

  const downstreamIds = new Set(
    ordered.slice(changedIdx + 1).map((v) => v.id)
  )
  if (downstreamIds.size === 0) return prop

  return {
    ...prop,
    versions: prop.versions.map((v) =>
      downstreamIds.has(v.id) && hasImageUrl(v.imageUrl)
        ? { ...v, needsImageRegen: true }
        : v
    ),
  }
}

/**
 * Build a continuity-locked image prompt for a PropVersion anchored to its
 * Base prop still (or preceding variation still).
 */
export function buildPropVariationPrompt(
  prop: Pick<VisualReference, 'name' | 'description' | 'category' | 'dimensions'>,
  version: Pick<PropVersion, 'name' | 'stateNotes'>,
  anchor?: {
    anchorLabel?: string
    previousVersion?: { stateNotes?: string }
    anchoredToPreviousVersion?: boolean
  },
  artStyle?: string | null
): string {
  const basePrompt = buildObjectReferencePrompt(prop as VisualReference, artStyle)
  const stateNotes = version.stateNotes.trim()
  const prevNotes = anchor?.previousVersion?.stateNotes?.trim()

  const parts = [
    `PROP VARIATION CONTINUITY — EXACT SAME OBJECT AS REFERENCE IMAGE (${anchor?.anchorLabel || 'Base'}):`,
    `Preserve the exact shape, silhouette, materials, markings, colors, scale, and camera angle of "${prop.name}" from the reference image.`,
    prevNotes
      ? `Retain the existing prior state (${prevNotes}) while applying the new visible physical change below.`
      : null,
    `Apply ONLY this physical state change ("${version.name}"): ${stateNotes}.`,
    `Base prop context: ${basePrompt}`,
    `Isolated studio prop reference on a clean neutral backdrop, no hands, no people, sharp focus showing the altered state clearly.`,
  ].filter(Boolean)

  return parts.join(' ')
}

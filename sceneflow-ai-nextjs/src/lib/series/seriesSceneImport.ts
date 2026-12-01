import crypto from 'crypto'

export interface ClonedSceneImportResult {
  newSceneId: string
  insertedAtIndex: number
  updatedTargetMetadata: Record<string, unknown>
}

/**
 * Pure one-way scene clone helper for the opt-in "Import Existing Scene" callback use case
 * (e.g., "Previously on…" or shared family milestone flashback from another episode in the same Series).
 *
 * Deep-clones the selected scene + optional production segments into the target episode's
 * `visionPhase.script.scenes` without mutating the source episode.
 */
export function cloneSceneFromSourceEpisode(args: {
  sourceMetadata: Record<string, unknown> | null | undefined
  targetMetadata: Record<string, unknown> | null | undefined
  sourceEpisodeNumber: number
  sourceSceneId?: string
  sourceSceneIndex?: number
  insertAtIndex?: number
  includeProductionMedia?: boolean
}): ClonedSceneImportResult {
  const srcMeta = args.sourceMetadata || {}
  const srcVision = (srcMeta.visionPhase as Record<string, unknown> | undefined) || {}
  const srcScript =
    (srcVision.script as Record<string, unknown> | undefined) ||
    (srcMeta.script as Record<string, unknown> | undefined) ||
    {}
  const srcScenes = Array.isArray(srcScript.scenes)
    ? (srcScript.scenes as Array<Record<string, unknown>>)
    : []

  if (srcScenes.length === 0) {
    throw new Error('Source episode has no scenes available to import')
  }

  let matchedIndex = -1
  if (args.sourceSceneId) {
    matchedIndex = srcScenes.findIndex(
      (s) => s.sceneId === args.sourceSceneId || s.id === args.sourceSceneId
    )
  }
  if (matchedIndex < 0 && typeof args.sourceSceneIndex === 'number') {
    if (args.sourceSceneIndex >= 0 && args.sourceSceneIndex < srcScenes.length) {
      matchedIndex = args.sourceSceneIndex
    }
  }
  if (matchedIndex < 0) {
    throw new Error('Requested scene was not found in the source episode')
  }

  const originalScene = srcScenes[matchedIndex]
  const originalSceneId =
    (typeof originalScene.sceneId === 'string' && originalScene.sceneId) ||
    (typeof originalScene.id === 'string' && originalScene.id) ||
    `scene-${matchedIndex + 1}`

  const newSceneId = `imported-ep${args.sourceEpisodeNumber}-${crypto.randomBytes(4).toString('hex')}`
  const clonedScene: Record<string, unknown> = {
    ...JSON.parse(JSON.stringify(originalScene)),
    id: newSceneId,
    sceneId: newSceneId,
    importedFromEpisode: {
      episodeNumber: args.sourceEpisodeNumber,
      sourceSceneId: originalSceneId,
      importedAt: new Date().toISOString(),
    },
  }

  // Deep-clone target metadata before mutating
  const nextTargetMeta = JSON.parse(JSON.stringify(args.targetMetadata || {})) as Record<
    string,
    unknown
  >
  const targetVision =
    (nextTargetMeta.visionPhase as Record<string, unknown> | undefined) || {}
  const targetScript =
    (targetVision.script as Record<string, unknown> | undefined) || {}
  const targetScenes = Array.isArray(targetScript.scenes)
    ? [...(targetScript.scenes as Array<Record<string, unknown>>)]
    : []

  const clampedIdx =
    typeof args.insertAtIndex === 'number' && Number.isFinite(args.insertAtIndex)
      ? Math.max(0, Math.min(targetScenes.length, Math.floor(args.insertAtIndex)))
      : targetScenes.length

  targetScenes.splice(clampedIdx, 0, clonedScene)

  // Re-number sequential sceneNumber fields cleanly
  const renumbered = targetScenes.map((scene, idx) => ({
    ...scene,
    sceneNumber: idx + 1,
  }))

  // Optionally copy rendered production segments for that scene so flashback plays immediately
  const targetProdState =
    (targetVision.sceneProductionState as Record<string, unknown> | undefined) || {}
  if (args.includeProductionMedia !== false) {
    const srcProdState =
      (srcVision.sceneProductionState as Record<string, unknown> | undefined) || {}
    const sourceProd =
      srcProdState[originalSceneId] || srcProdState[String(matchedIndex + 1)]
    if (sourceProd && typeof sourceProd === 'object') {
      targetProdState[newSceneId] = JSON.parse(JSON.stringify(sourceProd))
    }
  }

  nextTargetMeta.visionPhase = {
    ...targetVision,
    script: {
      ...targetScript,
      scenes: renumbered,
    },
    sceneProductionState: targetProdState,
  }

  return {
    newSceneId,
    insertedAtIndex: clampedIdx,
    updatedTargetMetadata: nextTargetMeta,
  }
}

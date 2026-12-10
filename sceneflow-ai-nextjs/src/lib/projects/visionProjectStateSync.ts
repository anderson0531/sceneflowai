export interface SceneBookmarkRefValue {
  sceneId: string
  sceneNumber: number
}

export interface VisionProjectLike {
  metadata?: Record<string, any> | null
  [key: string]: any
}

/**
 * Check whether `candidate` is a valid ISO/date script timestamp that is
 * greater than or equal to `current` (or valid when `current` is absent).
 */
export function shouldAdvanceScriptTimestamp(current: unknown, candidate: unknown): boolean {
  if (typeof candidate !== 'string' || !candidate.trim()) return false
  const candidateMs = new Date(candidate).getTime()
  if (!Number.isFinite(candidateMs)) return false

  if (typeof current !== 'string' || !current.trim()) return true
  const currentMs = new Date(current).getTime()
  if (!Number.isFinite(currentMs)) return true
  return candidateMs >= currentMs
}

/**
 * Functionally merge a partial `visionPhase` (and optional top-level `metadata`)
 * patch onto a project snapshot without clobbering unrelated slices such as
 * `bookmark`, `references`, `characters`, or `reviews`.
 *
 * When `visionPatch` carries `scriptUpdatedAt`, it will never move the existing
 * `visionPhase.scriptUpdatedAt` backwards to an older timestamp.
 */
export function applyVisionPhasePatchToProject<T extends VisionProjectLike | null | undefined>(
  prevProject: T,
  visionPatch:
    | Record<string, unknown>
    | ((prevVisionPhase: Record<string, any>) => Record<string, unknown>),
  metadataPatch?: Record<string, unknown>,
  options?: { allowTimestampRewind?: boolean }
): T {
  if (!prevProject) return prevProject
  const prevMetadata = (prevProject.metadata || {}) as Record<string, any>
  const prevVisionPhase = (prevMetadata.visionPhase || {}) as Record<string, any>

  const resolvedPatch =
    typeof visionPatch === 'function' ? visionPatch(prevVisionPhase) : visionPatch
  const sanitizedVisionPatch = { ...resolvedPatch }
  if (!options?.allowTimestampRewind && 'scriptUpdatedAt' in sanitizedVisionPatch) {
    if (
      !shouldAdvanceScriptTimestamp(
        prevVisionPhase.scriptUpdatedAt,
        sanitizedVisionPatch.scriptUpdatedAt
      )
    ) {
      delete sanitizedVisionPatch.scriptUpdatedAt
    }
  }

  return {
    ...prevProject,
    metadata: {
      ...prevMetadata,
      ...(metadataPatch || {}),
      visionPhase: {
        ...prevVisionPhase,
        ...sanitizedVisionPatch,
      },
    },
  }
}

/**
 * Preserve an in-flight or post-fetch local bookmark mutation when a full-project
 * `GET` (`loadProject` / Phase 2 `hydrateImages`) completes after the user toggled
 * or cleared a bookmark.
 */
export function mergeFetchedProjectPreservingPendingBookmark<T extends VisionProjectLike>(
  fetchedProject: T,
  options: {
    bookmarkChangedDuringFetch: boolean
    pendingBookmark: SceneBookmarkRefValue | null | undefined
  }
): { project: T; preservedBookmark: boolean } {
  if (!options.bookmarkChangedDuringFetch) {
    return { project: fetchedProject, preservedBookmark: false }
  }
  return {
    project: applyVisionPhasePatchToProject(fetchedProject, {
      bookmark: options.pendingBookmark ? options.pendingBookmark : null,
    }),
    preservedBookmark: true,
  }
}

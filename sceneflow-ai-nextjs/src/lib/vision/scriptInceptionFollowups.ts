export interface SceneShotDirectionResult {
  optimized: number
  failed: number
  skipped: number
  deferred?: number
  deferredBeatIds?: string[]
  requested?: number
  scene?: unknown
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const name = (error as { name?: string }).name
  return name === 'AbortError'
}

export async function requestSceneShotDirection(args: {
  projectId: string
  sceneIndex: number
  /** Rewrite shots that already have user or director stamps. */
  force?: boolean
  /** Optional subset of beatIds to optimize (used when resuming deferred chunks). */
  beatIds?: string[]
  /** Automatic continuation passes when the server defers remaining beats under its soft deadline (default: 1). */
  maxContinuationPasses?: number
  signal?: AbortSignal
  fetchImpl?: typeof fetch
}): Promise<SceneShotDirectionResult> {
  const fetchImpl = args.fetchImpl ?? fetch
  const maxContinuations = Math.max(0, Math.floor(args.maxContinuationPasses ?? 1))

  const runPass = async (passBeatIds?: string[]) => {
    const body: Record<string, unknown> = {
      projectId: args.projectId,
      sceneIndex: args.sceneIndex,
      ...(args.force ? { force: true } : {}),
      ...(passBeatIds && passBeatIds.length > 0 ? { beatIds: passBeatIds } : {}),
    }
    const response = await fetchImpl('/api/vision/direct-scene-shots', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: args.signal,
    })
    const data = (await response.json().catch(() => ({}))) as {
      error?: string
      optimized?: number
      failed?: number
      deferred?: number
      deferredBeatIds?: string[]
      skipped?: number
      requested?: number
      scene?: unknown
    }
    if (!response.ok) {
      const fallbackMsg =
        response.status === 504
          ? 'Shot direction timed out (HTTP 504)'
          : `Shot direction failed (HTTP ${response.status})`
      throw new Error(data.error || fallbackMsg)
    }
    return data
  }

  const first = await runPass(args.beatIds)
  let totalOptimized = first.optimized ?? 0
  let totalFailed = first.failed ?? 0
  let totalSkipped = first.skipped ?? 0
  let latestDeferred = first.deferred ?? 0
  let latestDeferredBeatIds = Array.isArray(first.deferredBeatIds)
    ? first.deferredBeatIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : []
  let latestScene = first.scene
  const totalRequested = first.requested

  let pass = 0
  while (
    pass < maxContinuations &&
    latestDeferredBeatIds.length > 0 &&
    totalOptimized > 0 &&
    !args.signal?.aborted
  ) {
    pass += 1
    try {
      const next = await runPass(latestDeferredBeatIds)
      const passOptimized = next.optimized ?? 0
      totalOptimized += passOptimized
      totalFailed += next.failed ?? 0
      totalSkipped += next.skipped ?? 0
      latestDeferred = next.deferred ?? 0
      latestDeferredBeatIds = Array.isArray(next.deferredBeatIds)
        ? next.deferredBeatIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        : []
      if (next.scene !== undefined) latestScene = next.scene
      if (passOptimized === 0) break
    } catch (err) {
      if (args.signal?.aborted || isAbortError(err)) throw err
      // Preserve partial progress already persisted on pass 1 instead of failing the whole call.
      break
    }
  }

  return {
    optimized: totalOptimized,
    failed: totalFailed,
    skipped: totalSkipped,
    ...(latestDeferred > 0 ? { deferred: latestDeferred } : {}),
    ...(latestDeferredBeatIds.length > 0 ? { deferredBeatIds: latestDeferredBeatIds } : {}),
    requested: totalRequested,
    scene: latestScene,
  }
}

export interface ScriptInceptionFollowupResult {
  cancelled: boolean
  sceneDirection: {
    attached: number
    failures: number
    deferred: number
    error?: string
  }
  shotDirection: {
    optimized: number
    failed: number
    scenesCompleted: number
  }
}

async function readSseEvents(
  response: Response,
  onEvent: (event: Record<string, unknown>) => void
): Promise<void> {
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string }
    throw new Error(data.error || 'Scene direction failed')
  }
  const reader = response.body?.getReader()
  if (!reader) throw new Error('No response stream')
  const decoder = new TextDecoder()
  let buffer = ''

  const drain = (final: boolean) => {
    const parts = buffer.split('\n\n')
    buffer = final ? '' : (parts.pop() ?? '')
    const events = final ? parts : parts
    for (const part of events) {
      const line = part
        .split('\n')
        .map((entry) => entry.trim())
        .find((entry) => entry.startsWith('data:'))
      if (!line) continue
      onEvent(JSON.parse(line.slice(line.indexOf(':') + 1).trim()) as Record<string, unknown>)
    }
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) {
      buffer += decoder.decode()
      drain(true)
      break
    }
    buffer += decoder.decode(value, { stream: true })
    drain(false)
  }
}

/**
 * After a script is saved: scene direction for every scene, then shot
 * direction one scene at a time. Cancel stops the next scene; the scene
 * already in flight finishes on the server and is persisted there.
 */
export async function runScriptInceptionFollowups(args: {
  projectId: string
  sceneCount: number
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  onSceneDirectionProgress?: (done: number, total: number) => void
  onShotDirectionProgress?: (done: number, total: number) => void
  onSceneDirected?: (
    sceneIndex: number,
    scene: unknown,
    result: SceneShotDirectionResult
  ) => void
}): Promise<ScriptInceptionFollowupResult> {
  const fetchImpl = args.fetchImpl ?? fetch
  const result: ScriptInceptionFollowupResult = {
    cancelled: args.signal?.aborted === true,
    sceneDirection: { attached: 0, failures: 0, deferred: 0 },
    shotDirection: { optimized: 0, failed: 0, scenesCompleted: 0 },
  }
  if (args.sceneCount <= 0 || args.signal?.aborted) return result

  args.onSceneDirectionProgress?.(0, args.sceneCount)
  try {
    const response = await fetchImpl('/api/vision/attach-scene-directions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: args.projectId }),
      signal: args.signal,
    })
    await readSseEvents(response, (event) => {
      if (event.type === 'progress') {
        args.onSceneDirectionProgress?.(
          Number(event.done) || 0,
          Number(event.total) || args.sceneCount
        )
      } else if (event.type === 'complete') {
        result.sceneDirection.attached = Number(event.attached) || 0
        result.sceneDirection.deferred = Number(event.deferred) || 0
        result.sceneDirection.failures = Array.isArray(event.directionFailures)
          ? event.directionFailures.length
          : 0
        if (event.cancelled === true) result.cancelled = true
      } else if (event.type === 'error') {
        result.sceneDirection.error = String(event.error || 'Scene direction failed')
      }
    })
  } catch (error) {
    if (args.signal?.aborted || isAbortError(error)) {
      result.cancelled = true
      return result
    }
    result.sceneDirection.error = error instanceof Error ? error.message : 'Scene direction failed'
  }

  if (result.cancelled || args.signal?.aborted) {
    result.cancelled = true
    return result
  }

  args.onShotDirectionProgress?.(0, args.sceneCount)
  for (let sceneIndex = 0; sceneIndex < args.sceneCount; sceneIndex += 1) {
    if (args.signal?.aborted) {
      result.cancelled = true
      break
    }
    try {
      const directed = await requestSceneShotDirection({
        projectId: args.projectId,
        sceneIndex,
        signal: args.signal,
        fetchImpl,
      })
      if (directed.scene !== undefined) {
        args.onSceneDirected?.(sceneIndex, directed.scene, directed)
      }
      result.shotDirection.optimized += directed.optimized
      result.shotDirection.failed += directed.failed
      result.shotDirection.scenesCompleted += 1
      args.onShotDirectionProgress?.(sceneIndex + 1, args.sceneCount)
    } catch (error) {
      if (args.signal?.aborted || isAbortError(error)) {
        result.cancelled = true
        break
      }
      result.shotDirection.failed += 1
      result.shotDirection.scenesCompleted += 1
      args.onShotDirectionProgress?.(sceneIndex + 1, args.sceneCount)
    }
  }

  return result
}

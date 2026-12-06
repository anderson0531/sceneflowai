import {
  replaceScriptScenes,
  scriptScenes,
} from '@/lib/projects/refreshQueuedScriptPut'
import { MEDIA_VERSION_LIST_KEYS, stripBase64FromMetadata } from '@/lib/storage/mediaStorage'

/**
 * Drop the parts of a project PUT that have no business being re-sent.
 *
 * Vercel Functions reject a body over 4.5MB with 413, and the Vision page
 * persists the entire metadata blob on every script save. Two fields do most
 * of the damage:
 *
 * - `visionPhase.production` already has its own PATCH
 *   (`/api/projects/[id]/production`). Re-sending every take and asset URL
 *   alongside a beat-prompt refresh is what pushes a working project over
 *   the limit (production 2026-09-12, project 4a0457c8).
 * - `visionPhase.scenes` is a legacy mirror of `script.script.scenes`. The
 *   PUT rebuilds it from the canonical list, so the client copy is a second
 *   full script in the same body.
 *
 * PUT also strips MediaVersion `prompt`s, and drops version arrays when the
 * body is still over 4.5MB. The server unions omitted history with stored
 * stills, so live `storyboardImageUrl` / `beatDirection` stay authoritative.
 *
 * Base64 data URIs are stripped as a last line of defence: they belong in
 * Blob, and a single wardrobe still stored inline is enough to 413 on its own.
 *
 * The PUT deep-merges `visionPhase`, so omitting a key leaves the stored
 * value in place. Callers that actually rewrote production (the segmented-
 * script migration) pass `persistProduction: true`.
 */
export const VERCEL_FUNCTION_BODY_LIMIT_BYTES = 4.5 * 1024 * 1024
/** Leave room under the request cap so UTF-8 and headers do not 413 a body measured at the edge. */
export const VERCEL_FUNCTION_REQUEST_HEADROOM_BYTES = 256 * 1024
export const VERCEL_FUNCTION_REQUEST_BUDGET_BYTES =
  VERCEL_FUNCTION_BODY_LIMIT_BYTES - VERCEL_FUNCTION_REQUEST_HEADROOM_BYTES
/** Leave room for the GET envelope (`success`, project fields, omitted flags). */
export const VERCEL_FUNCTION_RESPONSE_HEADROOM_BYTES = 100 * 1024
export const VERCEL_FUNCTION_RESPONSE_BUDGET_BYTES =
  VERCEL_FUNCTION_BODY_LIMIT_BYTES - VERCEL_FUNCTION_RESPONSE_HEADROOM_BYTES

export type ProjectResponseOmittedLayer =
  | 'versionPrompts'
  | 'versionArrays'
  | 'reviewHistory'
  | 'translations'

export type ProjectPutOmittedLayer = 'versionPrompts' | 'versionArrays'

export interface FitProjectResponseResult {
  metadata: Record<string, any>
  omitted: ProjectResponseOmittedLayer[]
  bytes: number
}

export interface FitProjectPutResult<T extends ProjectPutBody = ProjectPutBody> {
  body: Omit<T, 'persistProduction'>
  omitted: ProjectPutOmittedLayer[]
  bytes: number
  exceedsLimit: boolean
}

export interface ProjectPutBody {
  metadata?: Record<string, any>
  persistProduction?: boolean
  [key: string]: unknown
}

function cloneJson<T>(value: T): T {
  if (value === undefined || value === null || typeof value !== 'object') {
    return value
  }
  const serialized = JSON.stringify(value)
  if (typeof serialized !== 'string') return value
  return JSON.parse(serialized)
}

function jsonByteLength(value: unknown): number {
  try {
    const json = JSON.stringify(value)
    if (typeof json !== 'string') return 0
    return typeof Buffer !== 'undefined'
      ? Buffer.byteLength(json, 'utf8')
      : new TextEncoder().encode(json).length
  } catch {
    return Number.POSITIVE_INFINITY
  }
}

const fittedPutPayloadCache = new WeakMap<object, Map<number, FitProjectPutResult<any>>>()

function visionScriptScenes(visionPhase: Record<string, any> | undefined): any[] {
  const scenes = visionPhase?.script?.script?.scenes
  return Array.isArray(scenes) ? scenes : []
}

function forEachStillHost(
  metadata: Record<string, any>,
  visit: (host: Record<string, any>) => void
): void {
  const vision = metadata.visionPhase
  if (!vision || typeof vision !== 'object') return
  for (const scene of visionScriptScenes(vision)) {
    if (!scene || typeof scene !== 'object') continue
    visit(scene)
    for (const line of scene.dialogue || []) {
      if (line && typeof line === 'object') visit(line)
    }
    for (const frame of scene.storyboardFrames || []) {
      if (frame && typeof frame === 'object') visit(frame)
    }
    for (const beat of scene.beats || []) {
      if (beat && typeof beat === 'object') visit(beat)
    }
  }
}

function stripMediaVersionPromptsInPlace(metadata: Record<string, any>): boolean {
  let stripped = false
  forEachStillHost(metadata, (host) => {
    for (const key of MEDIA_VERSION_LIST_KEYS) {
      const list = host[key]
      if (!Array.isArray(list)) continue
      host[key] = list.map((entry: unknown) => {
        if (!entry || typeof entry !== 'object' || !('prompt' in entry)) return entry
        stripped = true
        const { prompt: _prompt, ...rest } = entry as Record<string, unknown>
        return rest
      })
    }
  })
  return stripped
}

function dropMediaVersionArraysInPlace(metadata: Record<string, any>): boolean {
  let dropped = false
  forEachStillHost(metadata, (host) => {
    for (const key of MEDIA_VERSION_LIST_KEYS) {
      if (key in host) {
        delete host[key]
        dropped = true
      }
    }
  })
  return dropped
}

export function slimProjectPutPayload<T extends ProjectPutBody>(
  body: T
): Omit<T, 'persistProduction'> {
  const persistProduction = Boolean(body.persistProduction)
  const { persistProduction: _flag, ...rest } = body
  const metadata = rest.metadata
  if (!metadata || typeof metadata !== 'object') {
    return rest
  }

  const visionPhase = metadata.visionPhase
  if (!visionPhase || typeof visionPhase !== 'object') {
    return {
      ...rest,
      metadata: stripBase64FromMetadata(metadata),
    }
  }

  const nextVision: Record<string, any> = { ...visionPhase }
  const canonicalScenes = nextVision.script?.script?.scenes
  if (Array.isArray(canonicalScenes) && canonicalScenes.length > 0 && 'scenes' in nextVision) {
    delete nextVision.scenes
  }
  if (!persistProduction && 'production' in nextVision) {
    delete nextVision.production
  }

  // Dedicated endpoints own finalCut (/api/projects/[id]/final-cut), share links
  // (/api/vision/create-share-link), and storyboardRevision (/api/projects/[id]/storyboard-revision).
  // Dropping them from Vision PUT payloads prevents stale page state from reverting them.
  const {
    finalCut: _finalCut,
    storyboardShareLink: _storyboardShareLink,
    screeningRoomShareLink: _screeningRoomShareLink,
    storyboardRevision: _storyboardRevision,
    ...restMetadata
  } = metadata

  return {
    ...rest,
    metadata: stripBase64FromMetadata({
      ...restMetadata,
      visionPhase: nextVision,
    }),
  }
}

/** Fields this write is changing. The PUT deep-merge keeps everything else. */
export function visionPhasePut(
  fields: Record<string, unknown>,
  options?: { persistProduction?: boolean }
): ProjectPutBody {
  return {
    metadata: { visionPhase: fields },
    ...(options?.persistProduction ? { persistProduction: true } : {}),
  }
}

/** Slim, then stringify — for the project PUTs that still fetch instead of using the save queue. */
export function stringifyProjectPut(body: ProjectPutBody): string {
  return JSON.stringify(fitProjectPutPayload(body).body)
}

/** True when the stringified body is large enough that Vercel will 413 it. */
export function projectPutWouldExceedBodyLimit(body: unknown): boolean {
  const bytes = jsonByteLength(body)
  return Number.isFinite(bytes) && bytes >= VERCEL_FUNCTION_BODY_LIMIT_BYTES
}

/**
 * Slim a PUT, then drop MediaVersion prompts (and version arrays if still over
 * 4.5MB). Merge-on-PUT keeps omitted version history and live still URLs.
 */
export function fitProjectPutPayload<T extends ProjectPutBody>(
  body: T,
  options?: { budgetBytes?: number }
): FitProjectPutResult<T> {
  const budget = options?.budgetBytes ?? VERCEL_FUNCTION_REQUEST_BUDGET_BYTES
  if (body && typeof body === 'object') {
    const cached = fittedPutPayloadCache.get(body)?.get(budget)
    if (cached) return cached as FitProjectPutResult<T>
  }

  const next = cloneJson(slimProjectPutPayload(body)) as Omit<T, 'persistProduction'>
  const omitted: ProjectPutOmittedLayer[] = []
  const metadata = next.metadata

  if (metadata && typeof metadata === 'object') {
    if (stripMediaVersionPromptsInPlace(metadata)) {
      omitted.push('versionPrompts')
    }
  }

  let bytes = jsonByteLength(next)

  if (
    metadata &&
    typeof metadata === 'object' &&
    bytes >= budget &&
    dropMediaVersionArraysInPlace(metadata)
  ) {
    omitted.push('versionArrays')
    bytes = jsonByteLength(next)
  }

  const result: FitProjectPutResult<T> = {
    body: next,
    omitted,
    bytes,
    exceedsLimit: bytes >= budget,
  }

  if (body && typeof body === 'object') {
    let byBudget = fittedPutPayloadCache.get(body)
    if (!byBudget) {
      byBudget = new Map()
      fittedPutPayloadCache.set(body, byBudget)
    }
    byBudget.set(budget, result)
  }

  return result
}

function visionPhaseScript(body: ProjectPutBody): unknown {
  return body.metadata?.visionPhase?.script
}

function putBodyWithScenes(
  body: ProjectPutBody,
  scenes: any[],
  scriptUpdatedAt: string,
  options?: {
    partialSceneBatch?: boolean
    stripNonScriptFields?: boolean
    isFinalBatch?: boolean
  }
): ProjectPutBody {
  const vision = body.metadata?.visionPhase
  if (!vision || typeof vision !== 'object') return body

  if (options?.stripNonScriptFields) {
    const minimalScript = replaceScriptScenes(
      vision.script && typeof vision.script === 'object'
        ? { script: { scenes: [] } }
        : vision.script,
      scenes
    )
    const next: ProjectPutBody = {
      ...(options?.partialSceneBatch ? { partialSceneBatch: true } : {}),
      ...(options?.isFinalBatch && Array.isArray(body.sceneOrderIds)
        ? { sceneOrderIds: body.sceneOrderIds }
        : {}),
      ...(options?.isFinalBatch && Array.isArray(body.deletedSceneIds)
        ? { deletedSceneIds: body.deletedSceneIds }
        : {}),
      metadata: {
        visionPhase: {
          script: minimalScript,
          scriptUpdatedAt,
        },
      },
    }
    return next
  }

  const {
    sceneOrderIds: _orderIds,
    deletedSceneIds: _deletedIds,
    ...restBody
  } = body

  return {
    ...restBody,
    ...(options?.partialSceneBatch ? { partialSceneBatch: true } : {}),
    ...(options?.isFinalBatch && Array.isArray(body.sceneOrderIds)
      ? { sceneOrderIds: body.sceneOrderIds }
      : {}),
    ...(options?.isFinalBatch && Array.isArray(body.deletedSceneIds)
      ? { deletedSceneIds: body.deletedSceneIds }
      : {}),
    metadata: {
      ...body.metadata,
      visionPhase: {
        ...vision,
        script: replaceScriptScenes(vision.script, scenes),
        scriptUpdatedAt,
      },
    },
  }
}

function extractNonScriptPutBody(body: ProjectPutBody): ProjectPutBody | null {
  const metadata = body.metadata
  if (!metadata || typeof metadata !== 'object') return null
  const vision = metadata.visionPhase
  const { visionPhase: _vp, ...restMeta } = metadata

  let nextVision: Record<string, unknown> | undefined
  if (vision && typeof vision === 'object') {
    const {
      script: _script,
      scenes: _scenes,
      scriptUpdatedAt: _at,
      production: _prod,
      ...restVision
    } = vision
    if (Object.keys(restVision).length > 0) {
      nextVision = restVision
    }
  }

  const {
    partialSceneBatch: _psb,
    sceneOrderIds: _soi,
    deletedSceneIds: _dsi,
    confirmScriptReplace: _csr,
    metadata: _m,
    ...restTopBody
  } = body

  const hasMeta = Object.keys(restMeta).length > 0 || Boolean(nextVision)
  const hasTop = Object.keys(restTopBody).length > 0
  if (!hasMeta && !hasTop) return null

  return {
    ...restTopBody,
    ...(hasMeta
      ? {
          metadata: {
            ...restMeta,
            ...(nextVision ? { visionPhase: nextVision } : {}),
          },
        }
      : {}),
  }
}

/**
 * Split a still-too-large script PUT into scene batches that each fit.
 * Returns null when the body has no script scenes, or when even a stripped
 * single-scene batch exceeds the budget.
 */
export function splitScriptPutIntoFittingBatches(
  body: ProjectPutBody,
  options?: { budgetBytes?: number; nowIso?: () => string }
): ProjectPutBody[] | null {
  const budget = options?.budgetBytes ?? VERCEL_FUNCTION_REQUEST_BUDGET_BYTES
  const rawScenes = scriptScenes(visionPhaseScript(body))
  if (!Array.isArray(rawScenes) || rawScenes.length === 0) return null

  const scenes = rawScenes.map((scene: any, idx: number) => {
    if (!scene || typeof scene !== 'object') return scene
    if (scene.id || scene.sceneId) return scene
    const fallbackId = `scene-${scene.sceneNumber || idx + 1}`
    return { ...scene, id: fallbackId, sceneId: fallbackId }
  })

  const timestamp = () => options?.nowIso?.() ?? new Date().toISOString()

  const nonScriptLeadBatch = extractNonScriptPutBody(body)
  let stripNonScriptFromFirstSceneBatch = false

  // Check if Batch #1 with [scenes[0]] + non-script fields fits; if not, emit non-script
  // fields as their own lightweight lead batch first so every scene batch is script-only!
  if (
    jsonByteLength(
      putBodyWithScenes(body, [scenes[0]], timestamp(), {
        partialSceneBatch: true,
        stripNonScriptFields: false,
      })
    ) >= budget
  ) {
    if (!nonScriptLeadBatch || jsonByteLength(nonScriptLeadBatch) >= budget) {
      return null
    }
    stripNonScriptFromFirstSceneBatch = true
  }

  if (scenes.length === 1 && !stripNonScriptFromFirstSceneBatch) {
    return null
  }

  const sceneSlices: any[][] = []
  let current: any[] = []

  for (const scene of scenes) {
    const isFirstSceneBatch = sceneSlices.length === 0
    const stripNonScript = stripNonScriptFromFirstSceneBatch || !isFirstSceneBatch
    const candidate = [...current, scene]
    const fits =
      jsonByteLength(
        putBodyWithScenes(body, candidate, timestamp(), {
          partialSceneBatch: true,
          stripNonScriptFields: stripNonScript,
          isFinalBatch: true,
        })
      ) < budget

    if (fits) {
      current = candidate
      continue
    }

    if (current.length === 0) return null
    sceneSlices.push(current)

    // Subsequent slices always strip non-script fields
    const singleFits =
      jsonByteLength(
        putBodyWithScenes(body, [scene], timestamp(), {
          partialSceneBatch: true,
          stripNonScriptFields: true,
          isFinalBatch: true,
        })
      ) < budget
    if (!singleFits) return null
    current = [scene]
  }

  if (current.length > 0) {
    sceneSlices.push(current)
  }

  const batches: ProjectPutBody[] = []
  if (stripNonScriptFromFirstSceneBatch && nonScriptLeadBatch) {
    batches.push(nonScriptLeadBatch)
  }

  for (let i = 0; i < sceneSlices.length; i++) {
    const isFirstSceneBatch = i === 0
    const isFinalBatch = i === sceneSlices.length - 1
    batches.push(
      putBodyWithScenes(body, sceneSlices[i], timestamp(), {
        partialSceneBatch: true,
        stripNonScriptFields: stripNonScriptFromFirstSceneBatch || !isFirstSceneBatch,
        isFinalBatch,
      })
    )
  }

  return batches.length > 1 ? batches : null
}

export interface SlimProjectResponseOptions {
  /** Keep `visionPhase.production`. Default omits it — that blob is what 413s GET/PUT echoes. */
  includeProduction?: boolean
  /**
   * Skip the deep-clone base64 strip pass when the caller already verified
   * `calculateBase64Size(metadata) === 0`.
   */
  skipBase64Strip?: boolean
  /**
   * Mutate the passed metadata tree in place instead of cloning. Safe only
   * when the caller owns a fresh per-request object (e.g., from `sequelize.query`).
   */
  inPlace?: boolean
}

/**
 * Slim a project metadata blob for a Function *response*.
 *
 * Vercel 413s a body over 4.5MB on the way out as well as in. GET and PUT
 * used to echo production takes plus any leftover data URIs; location persist
 * then looked like a failed save even after the Blob upload succeeded.
 *
 * GET also drops MediaVersion `prompt`s (they duplicate the live still prompt)
 * so Frames restore still has id/url/createdAt/source.
 */
export function slimProjectResponseMetadata(
  metadata: Record<string, any> | null | undefined,
  options?: SlimProjectResponseOptions
): Record<string, any> {
  if (!metadata || typeof metadata !== 'object') return {}
  const stripped = options?.skipBase64Strip
    ? options.inPlace
      ? metadata
      : { ...metadata }
    : (stripBase64FromMetadata(metadata) as Record<string, any>)
  const visionPhase = stripped.visionPhase
  if (!visionPhase || typeof visionPhase !== 'object') return stripped

  const nextVision: Record<string, any> = options?.inPlace ? visionPhase : { ...visionPhase }
  const canonicalScenes = nextVision.script?.script?.scenes
  if (Array.isArray(canonicalScenes) && canonicalScenes.length > 0 && 'scenes' in nextVision) {
    delete nextVision.scenes
  }
  if (!options?.includeProduction && 'production' in nextVision) {
    delete nextVision.production
  }

  const next = options?.inPlace
    ? ((stripped.visionPhase = nextVision), stripped)
    : {
        ...stripped,
        visionPhase: nextVision,
      }
  stripMediaVersionPromptsInPlace(next)
  return next
}

/**
 * Drop GET-only layers until metadata JSON fits under the Function budget.
 * Never removes live beats, beatDirection, or current still URLs.
 */
export function fitProjectResponseMetadata(
  metadata: Record<string, any> | null | undefined,
  options?: { budgetBytes?: number; inPlace?: boolean }
): FitProjectResponseResult {
  const budget = options?.budgetBytes ?? VERCEL_FUNCTION_RESPONSE_BUDGET_BYTES
  const next: Record<string, any> =
    metadata && typeof metadata === 'object'
      ? options?.inPlace
        ? metadata
        : cloneJson(metadata)
      : {}
  const omitted: ProjectResponseOmittedLayer[] = []

  if (stripMediaVersionPromptsInPlace(next)) {
    omitted.push('versionPrompts')
  }

  let bytes = jsonByteLength(next)

  if (bytes >= budget && dropMediaVersionArraysInPlace(next)) {
    omitted.push('versionArrays')
    bytes = jsonByteLength(next)
  }

  const vision = next.visionPhase
  if (bytes >= budget && vision && typeof vision === 'object' && 'reviewHistory' in vision) {
    delete vision.reviewHistory
    omitted.push('reviewHistory')
    bytes = jsonByteLength(next)
  }
  if (bytes >= budget && vision && typeof vision === 'object' && 'translations' in vision) {
    delete vision.translations
    omitted.push('translations')
    bytes = jsonByteLength(next)
  }

  return { metadata: next, omitted, bytes }
}

export interface CompactProjectPutAckArgs {
  staleScriptWriteBlocked?: boolean
  scriptUpdatedAt?: unknown
  script?: unknown
}

/**
 * PUT ack small enough to return. The Vision page only reads `ok`,
 * `staleScriptWriteBlocked`, and the server script when a stale write was blocked.
 */
export function compactProjectPutAck(args: CompactProjectPutAckArgs): Record<string, unknown> {
  const scriptUpdatedAt =
    typeof args.scriptUpdatedAt === 'string' ? args.scriptUpdatedAt : undefined
  const body: Record<string, unknown> = {
    success: true,
    ...(scriptUpdatedAt ? { scriptUpdatedAt } : {}),
  }
  if (!args.staleScriptWriteBlocked) return body

  body.staleScriptWriteBlocked = true
  body.project = {
    metadata: {
      visionPhase: {
        ...(scriptUpdatedAt ? { scriptUpdatedAt } : {}),
        ...(args.script != null ? { script: args.script } : {}),
      },
    },
  }
  return body
}

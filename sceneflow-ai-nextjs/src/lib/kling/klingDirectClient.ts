/**
 * Direct Kling AI API client (klingai.com) — primary SceneFlow video engine.
 * Supports official JWT auth (AccessKey + SecretKey) and gateway Bearer token mode.
 */

import jwt from 'jsonwebtoken'
import {
  ByokRateLimitError,
  type ResolvedKlingCredential,
} from '@/lib/byok/resolveProviderCredential'
import {
  getKlingApiBaseUrl,
  getKlingCapabilities,
  getKlingDefaultModel,
  getKlingElementCreateModel,
  getKlingElementEndpoint,
  getKlingElementPollIntervalMs,
  getKlingElementPollPath,
  getKlingElementPollTimeoutSec,
  getKlingWatermarkDefault,
  getKlingPollIntervalMs,
  getKlingSegmentPollTimeoutSec,
  hasDirectKlingCredentials,
  isKlingSoundEnabled,
} from './config'
import {
  KLING_DUAL_IMAGE_PRESETS,
  type KlingAvatarInput,
  type KlingImageListEntry,
  type KlingModelId,
  type KlingQuality,
  resolveKlingApiModelName,
  type KlingSubmitResult,
  type KlingVideoInput,
  type KlingWebhookPayload,
} from './types'

export type { KlingAvatarInput, KlingVideoInput } from './types'

type KlingTaskStatus = 'submitted' | 'processing' | 'succeed' | 'failed'

interface KlingTaskResponse {
  code?: number
  message?: string
  data?: {
    task_id?: string
    task_status?: KlingTaskStatus
    task_status_msg?: string
    element_id?: string
    task_result?: {
      videos?: Array<{ url?: string; id?: string; duration?: string | number }>
      images?: Array<{ url?: string; id?: string }>
    }
  }
}

export interface BuildKlingBodyResult {
  body: Record<string, unknown>
  droppedKeys: string[]
  endpoint: 'text2video' | 'image2video'
}

export const KLING_V45_SEPARATE_SCORE_AUDIO_GUARDRAIL =
  'Diegetic SFX, foley, and ambient sound only; no background music and no musical score.'

function isOfficialV4ApiModel(apiModelName: string): boolean {
  return apiModelName.startsWith('kling-v4') || apiModelName.startsWith('kling-4.')
}

function isOfficialV3ApiModel(apiModelName: string): boolean {
  return apiModelName.startsWith('kling-v3')
}

/**
 * Official klingai.com duration mapping:
 * - Kling 4.5 / v4*: 3–45s whole seconds (supports native 30s action sequences).
 * - Kling v3*: 3–15s whole seconds.
 * - Legacy Kling v2*: "5" or "10" enum only.
 */
function mapOfficialKlingDuration(
  seconds: number | undefined,
  apiModelName: string
): string {
  const raw = seconds ?? 10
  if (isOfficialV4ApiModel(apiModelName)) {
    return String(Math.min(45, Math.max(3, Math.round(raw))))
  }
  if (isOfficialV3ApiModel(apiModelName)) {
    return String(Math.min(15, Math.max(3, Math.round(raw))))
  }
  return raw <= 7 ? '5' : '10'
}

function isOfficialV2ApiModel(apiModelName: string): boolean {
  return apiModelName.startsWith('kling-v2')
}

function supportsOfficialNativeAudio(apiModelName: string): boolean {
  return (
    isOfficialV4ApiModel(apiModelName) ||
    apiModelName === 'kling-v2-6' ||
    apiModelName === 'kling-v3' ||
    apiModelName === 'kling-v3-omni'
  )
}

function mapOfficialKlingMode(
  quality: KlingQuality,
  hasEndFrame: boolean,
  apiModelName: string
): 'std' | 'pro' {
  // Kling 4.5 natively supports 720p ('std') even on bookend FTV takes so users can
  // review at 720p and explicitly promote approved takes to 1080p ('pro').
  if (isOfficialV4ApiModel(apiModelName)) {
    return quality === 'std' ? 'std' : 'pro'
  }
  if (hasEndFrame) return 'pro'
  if (quality === 'std') return 'std'
  return 'pro'
}

function mapAspectRatio(ratio?: string, hasStartFrame?: boolean): string {
  if (ratio === '9:16') return '9:16'
  if (ratio === '1:1') return '1:1'
  if (ratio === 'auto' && hasStartFrame) return 'auto'
  return '16:9'
}

function truncatePrompt(text: string, max = 2500): string {
  return text.length > max ? text.slice(0, max) : text
}

function hasResolvedKlingCredentials(byokCredential?: ResolvedKlingCredential): boolean {
  if (byokCredential?.source === 'byok') {
    return Boolean(
      (byokCredential.accessKey && byokCredential.secretKey) || byokCredential.apiKey
    )
  }
  return hasDirectKlingCredentials()
}

/** Exported for unit tests */
export function buildKlingAuthHeader(byokCredential?: ResolvedKlingCredential): string {
  if (byokCredential?.source === 'byok') {
    const accessKey = byokCredential.accessKey?.trim()
    const secretKey = byokCredential.secretKey?.trim()
    if (accessKey && secretKey) {
      const now = Math.floor(Date.now() / 1000)
      const token = jwt.sign(
        { iss: accessKey, exp: now + 1800, nbf: now - 5 },
        secretKey,
        { algorithm: 'HS256', header: { alg: 'HS256', typ: 'JWT' } }
      )
      return `Bearer ${token}`
    }
    const apiKey = byokCredential.apiKey?.trim()
    if (apiKey) {
      return `Bearer ${apiKey}`
    }
    throw new Error('BYOK Kling credentials are incomplete')
  }

  const apiKey = process.env.KLING_API_KEY?.trim()
  if (apiKey) {
    return `Bearer ${apiKey}`
  }

  const accessKey = process.env.KLING_ACCESS_KEY?.trim()
  const secretKey = process.env.KLING_SECRET_KEY?.trim()
  if (!accessKey || !secretKey) {
    throw new Error('Kling credentials missing: set KLING_API_KEY or KLING_ACCESS_KEY + KLING_SECRET_KEY')
  }

  const now = Math.floor(Date.now() / 1000)
  const token = jwt.sign(
    { iss: accessKey, exp: now + 1800, nbf: now - 5 },
    secretKey,
    { algorithm: 'HS256', header: { alg: 'HS256', typ: 'JWT' } }
  )
  return `Bearer ${token}`
}

/** Exported for unit tests */
export function extractKlingVideoUrl(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined
  const d = data as KlingTaskResponse['data']
  const videos = d?.task_result?.videos
  if (videos?.[0]?.url) return videos[0].url
  return undefined
}

/** Exported for unit tests — reads task_result.videos[0].id for extend chaining */
export function extractKlingVideoId(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined
  const d = data as KlingTaskResponse['data']
  const videos = d?.task_result?.videos
  if (videos?.[0]?.id) return videos[0].id
  return undefined
}

export interface KlingPollResult {
  videoUrl: string
  videoId?: string
}

export function parseKlingWebhookPayload(body: unknown): KlingWebhookPayload | null {
  if (!body || typeof body !== 'object') return null
  const raw = body as Record<string, unknown>
  const data = (raw.data as Record<string, unknown> | undefined) ?? raw
  const taskId = (data.task_id as string | undefined) ?? (raw.task_id as string | undefined)
  if (!taskId) return null
  return {
    task_id: taskId,
    task_status: data.task_status as KlingWebhookPayload['task_status'],
    task_status_msg: data.task_status_msg as string | undefined,
    task_result: data.task_result as KlingWebhookPayload['task_result'],
  }
}

async function resolveImageForKling(
  source: string,
  byokCredential?: ResolvedKlingCredential
): Promise<string> {
  if (source.startsWith('http://') || source.startsWith('https://')) {
    return source
  }

  const dataMatch = source.match(/^data:([^;]+);base64,(.+)$/)
  const mime = dataMatch?.[1] || 'image/png'
  const base64 = dataMatch?.[2] || source

  const baseUrl = getKlingApiBaseUrl()
  const res = await fetch(`${baseUrl}/images/upload`, {
    method: 'POST',
    headers: {
      Authorization: buildKlingAuthHeader(byokCredential),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      image: base64,
      mime_type: mime,
    }),
  })

  if (!res.ok) {
    if (res.status === 429 && byokCredential?.source === 'byok') {
      throw new ByokRateLimitError(`BYOK Kling image upload rate limited (429)`, {
        provider: 'kling',
        status: 429,
        bucketNamespace: byokCredential.bucketNamespace,
      })
    }
    throw new Error(`Kling image upload failed: ${res.status}`)
  }

  const json = (await res.json()) as { data?: { url?: string } }
  if (!json.data?.url) {
    throw new Error('Kling image upload completed without URL')
  }
  return json.data.url
}

async function klingRequest(
  path: string,
  body: Record<string, unknown>,
  byokCredential?: ResolvedKlingCredential
): Promise<KlingTaskResponse> {
  const baseUrl = getKlingApiBaseUrl()
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      Authorization: buildKlingAuthHeader(byokCredential),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  const json = (await res.json().catch(() => ({}))) as KlingTaskResponse
  if (res.status === 429 && byokCredential?.source === 'byok') {
    throw new ByokRateLimitError(
      json.message || 'BYOK Kling API rate limited (429)',
      {
        provider: 'kling',
        status: 429,
        bucketNamespace: byokCredential.bucketNamespace,
      }
    )
  }
  if (!res.ok || (json.code != null && json.code !== 0)) {
    throw new Error(json.message || `Kling API error: ${res.status}`)
  }
  return json
}

async function klingGet(
  path: string,
  byokCredential?: ResolvedKlingCredential
): Promise<KlingTaskResponse> {
  const baseUrl = getKlingApiBaseUrl()
  const res = await fetch(`${baseUrl}${path}`, {
    headers: { Authorization: buildKlingAuthHeader(byokCredential) },
  })
  const json = (await res.json().catch(() => ({}))) as KlingTaskResponse
  if (res.status === 429 && byokCredential?.source === 'byok') {
    throw new ByokRateLimitError(
      json.message || 'BYOK Kling API rate limited (429)',
      {
        provider: 'kling',
        status: 429,
        bucketNamespace: byokCredential.bucketNamespace,
      }
    )
  }
  if (!res.ok || (json.code != null && json.code !== 0)) {
    throw new Error(json.message || `Kling API error: ${res.status}`)
  }
  return json
}

export type KlingTaskEndpoint =
  | 'text2video'
  | 'image2video'
  | 'video-extend'
  | 'lip-sync'
  | 'avatar/image2video'

export async function pollKlingTask(
  taskId: string,
  endpoint: KlingTaskEndpoint,
  maxWaitSec = 300,
  intervalMs = 5000,
  byokCredential?: ResolvedKlingCredential
): Promise<string> {
  const result = await pollKlingTaskResult(taskId, endpoint, maxWaitSec, intervalMs, byokCredential)
  return result.videoUrl
}

export async function pollKlingTaskResult(
  taskId: string,
  endpoint: KlingTaskEndpoint,
  maxWaitSec = 300,
  intervalMs = 5000,
  byokCredential?: ResolvedKlingCredential
): Promise<KlingPollResult & { durationSec?: number }> {
  const deadline = Date.now() + maxWaitSec * 1000

  while (Date.now() < deadline) {
    const json = await klingGet(`/videos/${endpoint}/${taskId}`, byokCredential)
    const status = json.data?.task_status

    if (status === 'succeed') {
      const videoUrl = extractKlingVideoUrl(json.data)
      if (!videoUrl) throw new Error('Kling task succeeded without video URL')
      const rawDur = json.data?.task_result?.videos?.[0]?.duration
      const parsedDur = rawDur != null ? Number(rawDur) : NaN
      return {
        videoUrl,
        videoId: extractKlingVideoId(json.data),
        durationSec: Number.isFinite(parsedDur) && parsedDur > 0 ? parsedDur : undefined,
      }
    }

    if (status === 'failed') {
      throw new Error(json.data?.task_status_msg || 'Kling video generation failed')
    }

    await new Promise((r) => setTimeout(r, intervalMs))
  }

  throw new Error('Kling video generation timed out')
}

function buildImageList(input: KlingVideoInput): KlingImageListEntry[] {
  const list: KlingImageListEntry[] = [...(input.image_list ?? [])]
  if (input.startFrame && !list.some((e) => e.type === 'first_frame')) {
    list.push({ url: input.startFrame, type: 'first_frame' })
  }
  if (input.lastFrame && !list.some((e) => e.type === 'end_frame')) {
    list.push({ url: input.lastFrame, type: 'end_frame' })
  }
  if (input.secondaryImageUrl) {
    list.push({ url: input.secondaryImageUrl, type: 'end_frame' })
  }
  return list
}

/**
 * Build gated Kling request body. Unsupported params for the model are stripped.
 */
export function buildKlingVideoBody(
  input: KlingVideoInput,
  resolvedImageList?: KlingImageListEntry[]
): BuildKlingBodyResult {
  const model = (input.model_name || getKlingDefaultModel()) as KlingModelId
  const caps = getKlingCapabilities(model)
  const droppedKeys: string[] = []

  const imageList = resolvedImageList ?? buildImageList(input)
  const hasStart = imageList.some((e) => e.type === 'first_frame')
  const endFrame = imageList.find((e) => e.type === 'end_frame')
  const hasEndFrame = !!endFrame
  const quality: KlingQuality =
    input.mode === 'std' || input.mode === 'pro' || input.mode === '4k'
      ? input.mode
      : 'std'

  const apiModelName = resolveKlingApiModelName(model)
  const isV4 = isOfficialV4ApiModel(apiModelName)
  const officialMode = mapOfficialKlingMode(quality, hasEndFrame, apiModelName)

  if (quality === '4k' || (!isV4 && hasEndFrame && quality === 'std')) {
    droppedKeys.push('mode')
  }

  const maxPromptChars = isV4 ? 50000 : 2500
  const rawPrompt = input.prompt.trim()
  const promptWithAudioGuard =
    isV4 &&
    rawPrompt.length > 0 &&
    !/no\s+(?:background\s+)?music|no\s+musical\s+score|no\s+score\b/i.test(rawPrompt)
      ? `${rawPrompt}\n${KLING_V45_SEPARATE_SCORE_AUDIO_GUARDRAIL}`
      : rawPrompt

  const body: Record<string, unknown> = {
    model_name: apiModelName,
    prompt: truncatePrompt(promptWithAudioGuard, maxPromptChars),
    duration: mapOfficialKlingDuration(input.duration, apiModelName),
    aspect_ratio: mapAspectRatio(input.aspect_ratio, hasStart),
    mode: officialMode,
  }

  if (input.negative_prompt) {
    body.negative_prompt = truncatePrompt(input.negative_prompt, maxPromptChars)
  }

  if (!isOfficialV2ApiModel(apiModelName) && input.cfg_scale != null) {
    const cfg = Math.min(1, Math.max(0, input.cfg_scale))
    body.cfg_scale = cfg
  } else if (input.cfg_scale != null) {
    droppedKeys.push('cfg_scale')
  }

  const soundOn =
    input.sound === true ||
    input.sound === 'on' ||
    (input.sound !== false && input.sound !== 'off' && isKlingSoundEnabled())
  if (supportsOfficialNativeAudio(apiModelName) && soundOn) {
    body.sound = 'on'
  } else if (soundOn) {
    droppedKeys.push('sound')
  }

  if (caps.watermark && input.watermark_enabled != null) {
    body.watermark_enabled = input.watermark_enabled
  } else if (input.watermark_enabled != null) {
    droppedKeys.push('watermark_enabled')
  } else if (caps.watermark && getKlingWatermarkDefault()) {
    body.watermark_enabled = true
  }

  const firstFrame = imageList.find((e) => e.type === 'first_frame')
  if (firstFrame) {
    body.image = firstFrame.url
  }
  if (endFrame) {
    body.image_tail = endFrame.url
  } else if (imageList.length > 0 && !firstFrame) {
    droppedKeys.push('image')
  }

  if (caps.v2v && input.video_url) {
    body.video_url = input.video_url
  } else if (input.video_url) {
    droppedKeys.push('video_url')
  }

  if (caps.elements && input.element_list?.length) {
    body.element_list = input.element_list.slice(0, caps.maxElements)
  } else if (input.element_list?.length) {
    droppedKeys.push('element_list')
  }

  if (caps.voiceList && input.voice_list?.length) {
    body.voice_list = input.voice_list.slice(0, caps.maxVoices).map((v) => ({
      voice_id: v.voice_id,
    }))
  } else if (input.voice_list?.length) {
    droppedKeys.push('voice_list')
  }

  if (caps.multiShot && input.multi_shot) {
    body.multi_shot = true
    if (input.shot_type) body.shot_type = input.shot_type
    if (input.multi_prompt?.length) {
      body.multi_prompt = input.multi_prompt
        .slice(0, caps.maxMultiPromptScenes)
        .map((row) => ({
          index: row.index,
          prompt: truncatePrompt(row.prompt),
          duration: String(row.duration),
        }))
    }
  } else {
    if (input.multi_shot) droppedKeys.push('multi_shot')
    if (input.shot_type) droppedKeys.push('shot_type')
    if (input.multi_prompt?.length) droppedKeys.push('multi_prompt')
  }

  if (caps.presets && input.preset) {
    const isDual = KLING_DUAL_IMAGE_PRESETS.includes(input.preset as never)
    if (!isDual || imageList.length >= 2) {
      body.preset = input.preset
    } else {
      droppedKeys.push('preset')
    }
  } else if (input.preset) {
    droppedKeys.push('preset')
  }

  if (caps.faceConsistency && input.face_consistency && hasStart) {
    body.face_consistency = true
  } else if (input.face_consistency) {
    droppedKeys.push('face_consistency')
  }

  if (input.webhook_url) {
    body.callback_url = input.webhook_url
  }

  const endpoint: 'text2video' | 'image2video' = hasStart ? 'image2video' : 'text2video'

  if (droppedKeys.length) {
    console.log(`[Kling] Dropped unsupported params for ${model}: ${droppedKeys.join(', ')}`)
  }

  return { body, droppedKeys, endpoint }
}

export interface KlingElementMultiInput {
  name: string
  description?: string
  frontalImageUrl: string
  referImageUrls: string[]
  tagId?: string
}

/** Exported for unit tests — builds image_refer create-element body. */
export function buildKlingElementMultiBody(
  input: KlingElementMultiInput,
  resolved: { frontal: string; refers: string[] }
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    reference_type: 'image_refer',
    element_name: input.name.slice(0, 20),
    element_description: (input.description || input.name).slice(0, 100),
    element_image_list: {
      frontal_image: resolved.frontal,
      refer_images: resolved.refers.slice(0, 3).map((image_url) => ({ image_url })),
    },
  }

  const model = getKlingElementCreateModel()
  if (model) body.model = model

  if (input.tagId?.trim()) {
    body.tag_list = [{ tag_id: input.tagId.trim() }]
  }

  return body
}

export async function pollKlingElementTask(
  taskId: string,
  byokCredential?: ResolvedKlingCredential
): Promise<string> {
  const deadline = Date.now() + getKlingElementPollTimeoutSec() * 1000
  const intervalMs = getKlingElementPollIntervalMs()
  const pollPath = getKlingElementPollPath(taskId)

  while (Date.now() < deadline) {
    const json = await klingGet(pollPath, byokCredential)
    const elementId = json.data?.element_id
    if (elementId) return elementId

    const status = json.data?.task_status
    if (status === 'succeed') {
      if (json.data?.element_id) return json.data.element_id
      throw new Error('Kling element task succeeded without element_id')
    }
    if (status === 'failed') {
      throw new Error(json.data?.task_status_msg || 'Kling element registration failed')
    }

    await new Promise((r) => setTimeout(r, intervalMs))
  }

  throw new Error('Kling element registration timed out')
}

/** Multi-image bind element (identity frontal + wardrobe refer images). */
export async function registerKlingElementMulti(
  input: KlingElementMultiInput & { byokCredential?: ResolvedKlingCredential }
): Promise<string> {
  const frontal = await resolveImageForKling(input.frontalImageUrl, input.byokCredential)
  const refers: string[] = []
  for (const url of input.referImageUrls.slice(0, 3)) {
    refers.push(await resolveImageForKling(url, input.byokCredential))
  }
  if (refers.length < 1) {
    throw new Error('Multi-image element requires at least one refer image')
  }

  const body = buildKlingElementMultiBody(input, { frontal, refers })
  const create = await klingRequest(getKlingElementEndpoint(), body, input.byokCredential)

  const immediateId = create.data?.element_id
  if (immediateId) return immediateId

  const taskId = create.data?.task_id
  if (!taskId) {
    throw new Error('Kling element registration completed without element_id or task_id')
  }

  return pollKlingElementTask(taskId, input.byokCredential)
}

export async function registerKlingElement(
  imageUrl: string,
  name?: string,
  byokCredential?: ResolvedKlingCredential
): Promise<string> {
  const resolved = await resolveImageForKling(imageUrl, byokCredential)
  const create = await klingRequest(
    getKlingElementEndpoint(),
    {
      image: resolved,
      name: name?.slice(0, 128) || 'sceneflow-element',
    },
    byokCredential
  )
  const elementId = create.data?.element_id
  if (elementId) return elementId

  const taskId = create.data?.task_id
  if (taskId) return pollKlingElementTask(taskId, byokCredential)

  throw new Error('Kling element registration completed without element_id')
}

export async function submitKlingVideo(
  input: KlingVideoInput & { byokCredential?: ResolvedKlingCredential },
  options?: { webhookUrl?: string; byokCredential?: ResolvedKlingCredential }
): Promise<KlingSubmitResult> {
  const byokCredential = options?.byokCredential ?? input.byokCredential
  if (!hasResolvedKlingCredentials(byokCredential)) {
    throw new Error('Direct Kling credentials are not configured')
  }

  const imageList = buildImageList(input)
  const resolvedList: KlingImageListEntry[] = []
  for (const entry of imageList) {
    resolvedList.push({
      ...entry,
      url: await resolveImageForKling(entry.url, byokCredential),
    })
  }

  const withWebhook: KlingVideoInput = {
    ...input,
    webhook_url: options?.webhookUrl ?? input.webhook_url,
  }

  const { body, endpoint } = buildKlingVideoBody(withWebhook, resolvedList)
  const create = await klingRequest(`/videos/${endpoint}`, body, byokCredential)
  const taskId = create.data?.task_id
  if (!taskId) {
    throw new Error('Kling video task created without task_id')
  }

  return {
    taskId,
    endpoint,
    asyncMode: !!options?.webhookUrl || !!input.webhook_url,
  }
}

export async function runKlingVideo(
  input: KlingVideoInput & { byokCredential?: ResolvedKlingCredential },
  options?: { byokCredential?: ResolvedKlingCredential }
): Promise<Buffer> {
  const byokCredential = options?.byokCredential ?? input.byokCredential
  const submit = await submitKlingVideo(input, { byokCredential })
  const polled = await pollKlingTaskResult(
    submit.taskId,
    submit.endpoint,
    getKlingSegmentPollTimeoutSec(),
    getKlingPollIntervalMs(),
    byokCredential
  )
  const res = await fetch(polled.videoUrl)
  if (!res.ok) throw new Error(`Kling video download failed: ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

export interface KlingExtendInput {
  videoId: string
  prompt?: string
  negativePrompt?: string
  cfgScale?: number
  webhookUrl?: string
  /** Intentionally ignored — model/mode inherited from parent video */
  model?: string
  byokCredential?: ResolvedKlingCredential
}

export interface BuildKlingExtendBodyResult {
  body: Record<string, unknown>
  droppedKeys: string[]
}

/** Exported for unit tests */
export function buildKlingExtendBody(input: KlingExtendInput): BuildKlingExtendBodyResult {
  const droppedKeys: string[] = []
  const body: Record<string, unknown> = {
    video_id: input.videoId,
  }

  if (input.prompt) {
    body.prompt = truncatePrompt(input.prompt)
  }
  if (input.negativePrompt) {
    body.negative_prompt = truncatePrompt(input.negativePrompt)
  }
  if (input.cfgScale != null) {
    body.cfg_scale = Math.min(1, Math.max(0, input.cfgScale))
  }
  if (input.webhookUrl) {
    body.callback_url = input.webhookUrl
  }
  if (input.model) {
    droppedKeys.push('model_name')
    droppedKeys.push('mode')
  }

  return { body, droppedKeys }
}

export async function submitKlingVideoExtend(
  input: KlingExtendInput
): Promise<KlingSubmitResult> {
  if (!hasResolvedKlingCredentials(input.byokCredential)) {
    throw new Error('Direct Kling credentials are not configured')
  }

  const { body } = buildKlingExtendBody(input)
  const create = await klingRequest('/videos/video-extend', body, input.byokCredential)
  const taskId = create.data?.task_id
  if (!taskId) {
    throw new Error('Kling video-extend task created without task_id')
  }

  return {
    taskId,
    endpoint: 'video-extend',
    asyncMode: !!input.webhookUrl,
  }
}

export async function runKlingVideoExtend(input: KlingExtendInput): Promise<{
  buffer: Buffer
  videoId?: string
}> {
  const submit = await submitKlingVideoExtend(input)
  const polled = await pollKlingTaskResult(
    submit.taskId,
    'video-extend',
    300,
    5000,
    input.byokCredential
  )
  const res = await fetch(polled.videoUrl)
  if (!res.ok) throw new Error(`Kling extend download failed: ${res.status}`)
  return {
    buffer: Buffer.from(await res.arrayBuffer()),
    videoId: polled.videoId,
  }
}

export async function submitKlingLipSync(input: {
  videoUrl: string
  audioUrl: string
  webhookUrl?: string
  byokCredential?: ResolvedKlingCredential
}): Promise<KlingSubmitResult> {
  if (!hasResolvedKlingCredentials(input.byokCredential)) {
    throw new Error('Direct Kling credentials are not configured')
  }

  const body: Record<string, unknown> = {
    video_url: input.videoUrl,
    audio_url: input.audioUrl,
    audio_type: 'url',
    mode: 'audio2video',
  }
  if (input.webhookUrl) {
    body.callback_url = input.webhookUrl
  }

  const create = await klingRequest('/videos/lip-sync', body, input.byokCredential)
  const taskId = create.data?.task_id
  if (!taskId) throw new Error('Kling lip-sync task created without task_id')

  return {
    taskId,
    endpoint: 'lip-sync',
    asyncMode: !!input.webhookUrl,
  }
}

export async function runKlingLipSync(
  videoUrl: string,
  audioUrl: string,
  byokCredential?: ResolvedKlingCredential
): Promise<Buffer> {
  if (!hasResolvedKlingCredentials(byokCredential)) {
    throw new Error('Direct Kling credentials are not configured')
  }

  const submit = await submitKlingLipSync({ videoUrl, audioUrl, byokCredential })
  const outUrl = await pollKlingTask(submit.taskId, 'lip-sync', 300, 5000, byokCredential)
  const res = await fetch(outUrl)
  if (!res.ok) throw new Error(`Kling lip-sync download failed: ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

/** Exported for unit tests — builds official POST /v1/videos/avatar/image2video payload. */
export function buildKlingAvatarBody(
  input: KlingAvatarInput,
  resolvedImage: string
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    image: resolvedImage,
    sound_file: input.soundFile.trim(),
    mode: input.mode === 'std' ? 'std' : 'pro',
  }
  if (input.prompt?.trim()) {
    body.prompt = truncatePrompt(input.prompt.trim(), 2500)
  }
  if (input.webhookUrl?.trim()) {
    body.callback_url = input.webhookUrl.trim()
  }
  if (input.externalTaskId?.trim()) {
    body.external_task_id = input.externalTaskId.trim()
  }
  return body
}

export async function submitKlingAvatar(
  input: KlingAvatarInput & { byokCredential?: ResolvedKlingCredential }
): Promise<KlingSubmitResult> {
  if (!hasResolvedKlingCredentials(input.byokCredential)) {
    throw new Error('Direct Kling credentials are not configured')
  }
  if (!input.image?.trim()) {
    throw new Error('Host portrait image is required for Kling Avatar')
  }
  if (!input.soundFile?.trim()) {
    throw new Error('Driving voice audio URL is required for Kling Avatar')
  }

  const resolvedImage = await resolveImageForKling(input.image.trim(), input.byokCredential)
  const body = buildKlingAvatarBody(input, resolvedImage)
  const create = await klingRequest('/videos/avatar/image2video', body, input.byokCredential)
  const taskId = create.data?.task_id
  if (!taskId) {
    throw new Error('Kling Avatar task created without task_id')
  }
  return {
    taskId,
    endpoint: 'avatar/image2video',
    asyncMode: !!input.webhookUrl,
  }
}

export async function runKlingAvatar(
  input: KlingAvatarInput & { byokCredential?: ResolvedKlingCredential }
): Promise<{ buffer: Buffer; durationSec?: number; videoId?: string }> {
  const submit = await submitKlingAvatar(input)
  const polled = await pollKlingTaskResult(
    submit.taskId,
    'avatar/image2video',
    300,
    5000,
    input.byokCredential
  )
  const res = await fetch(polled.videoUrl)
  if (!res.ok) throw new Error(`Kling Avatar video download failed: ${res.status}`)
  return {
    buffer: Buffer.from(await res.arrayBuffer()),
    durationSec: polled.durationSec,
    videoId: polled.videoId,
  }
}

export async function downloadKlingVideoUrl(url: string): Promise<Buffer> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Kling video download failed: ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

export type KlingOmniImageResolution = '1k' | '2k'

export interface BuildKlingOmniImageBodyInput {
  prompt: string
  elementList?: Array<{ element_id: string }>
  imageList?: Array<{ image: string }>
  resolution?: KlingOmniImageResolution
  aspectRatio?: string
  n?: number
  resultType?: 'single' | 'series'
}

/** Exported for unit tests — official POST /images/omni-image body. */
export function buildKlingOmniImageBody(
  input: BuildKlingOmniImageBodyInput
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model_name: 'kling-v3-omni',
    prompt: truncatePrompt(input.prompt),
    aspect_ratio: input.aspectRatio || '16:9',
    resolution: input.resolution === '2k' ? '2k' : '1k',
    n: input.n ?? 1,
    result_type: input.resultType ?? 'single',
  }

  if (input.elementList?.length) {
    body.element_list = input.elementList.map((entry) => ({
      element_id: entry.element_id,
    }))
  }
  if (input.imageList?.length) {
    body.image_list = input.imageList.map((entry) => ({ image: entry.image }))
  }

  if (getKlingWatermarkDefault()) {
    body.watermark_info = { enabled: true }
  }

  return body
}

/** Exported for unit tests */
export function extractKlingImageUrl(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined
  const d = data as KlingTaskResponse['data']
  const images = d?.task_result?.images
  if (images?.[0]?.url) return images[0].url
  return undefined
}

export async function pollKlingOmniImageTask(
  taskId: string,
  maxWaitSec = getKlingElementPollTimeoutSec(),
  intervalMs = getKlingElementPollIntervalMs(),
  byokCredential?: ResolvedKlingCredential
): Promise<string> {
  const deadline = Date.now() + maxWaitSec * 1000
  const path = `/images/omni-image/${encodeURIComponent(taskId)}`

  while (Date.now() < deadline) {
    const json = await klingGet(path, byokCredential)
    const status = json.data?.task_status

    if (status === 'succeed') {
      const imageUrl = extractKlingImageUrl(json.data)
      if (!imageUrl) throw new Error('Kling omni-image task succeeded without image URL')
      return imageUrl
    }

    if (status === 'failed') {
      throw new Error(json.data?.task_status_msg || 'Kling omni-image generation failed')
    }

    await new Promise((r) => setTimeout(r, intervalMs))
  }

  throw new Error('Kling omni-image generation timed out')
}

export async function submitKlingOmniImage(input: {
  prompt: string
  elementList?: Array<{ element_id: string }>
  imageList?: Array<{ image: string }>
  resolution?: KlingOmniImageResolution
  aspectRatio?: string
  byokCredential?: ResolvedKlingCredential
}): Promise<{ taskId: string }> {
  if (!hasResolvedKlingCredentials(input.byokCredential)) {
    throw new Error('Direct Kling credentials are not configured')
  }

  const resolvedImages: Array<{ image: string }> = []
  for (const entry of input.imageList ?? []) {
    resolvedImages.push({ image: await resolveImageForKling(entry.image, input.byokCredential) })
  }

  const body = buildKlingOmniImageBody({
    prompt: input.prompt,
    elementList: input.elementList,
    imageList: resolvedImages.length ? resolvedImages : undefined,
    resolution: input.resolution,
    aspectRatio: input.aspectRatio,
  })
  const create = await klingRequest('/images/omni-image', body, input.byokCredential)
  const taskId = create.data?.task_id
  if (!taskId) {
    throw new Error('Kling omni-image task created without task_id')
  }
  return { taskId }
}

export async function runKlingOmniImage(input: {
  prompt: string
  elementList?: Array<{ element_id: string }>
  imageList?: Array<{ image: string }>
  resolution?: KlingOmniImageResolution
  aspectRatio?: string
  byokCredential?: ResolvedKlingCredential
}): Promise<Buffer> {
  const submit = await submitKlingOmniImage(input)
  const imageUrl = await pollKlingOmniImageTask(
    submit.taskId,
    getKlingElementPollTimeoutSec(),
    getKlingElementPollIntervalMs(),
    input.byokCredential
  )
  const res = await fetch(imageUrl)
  if (!res.ok) throw new Error(`Kling omni-image download failed: ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

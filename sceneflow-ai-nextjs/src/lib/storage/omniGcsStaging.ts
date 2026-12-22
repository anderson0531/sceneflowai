/**
 * Ephemeral GCS staging & download helpers for Gemini Omni 1.2 Flash
 * Interactions API (`task: 'upscale'`, stateless `task: 'edit'`, and
 * `delivery: 'uri'` large-output delivery).
 *
 * Uses `GCS_RENDER_BUCKET` (`sceneflow-render-jobs`), which already grants
 * Vertex AI read/write permissions and enforces a 7-day auto-delete lifecycle.
 */

import { Storage } from '@google-cloud/storage'
import { parseGoogleServiceAccountJson } from '@/lib/byok/resolveProviderCredential'

const DEFAULT_OMNI_GCS_BUCKET = 'sceneflow-render-jobs'

let cachedStorage: Storage | null = null

export function getOmniGcsBucketName(): string {
  return (
    process.env.GCS_RENDER_BUCKET ||
    process.env.SCENEFLOW_RENDER_BUCKET ||
    DEFAULT_OMNI_GCS_BUCKET
  ).trim()
}

export function isOmniGcsStagingConfigured(): boolean {
  const raw =
    process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON ||
    process.env.GCP_SERVICE_ACCOUNT_KEY
  return Boolean(raw && raw.trim().length > 20)
}

function getOmniGcsClient(): Storage {
  if (!cachedStorage) {
    const raw =
      process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON ||
      process.env.GCP_SERVICE_ACCOUNT_KEY
    if (!raw?.trim()) {
      throw new Error(
        'GOOGLE_APPLICATION_CREDENTIALS_JSON is not configured for Omni GCS video staging'
      )
    }
    const creds = parseGoogleServiceAccountJson(raw)
    if (!creds) {
      throw new Error('Invalid GOOGLE_APPLICATION_CREDENTIALS_JSON for Omni GCS video staging')
    }
    cachedStorage = new Storage({
      credentials: creds,
      projectId: creds.project_id,
    })
  }
  return cachedStorage
}

function sanitizeSegment(raw?: string): string {
  const cleaned = (raw || 'default')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned.slice(0, 64) || 'default'
}

/**
 * Build a GCS output directory prefix (`gs://<bucket>/omni-outputs/<scope>/`)
 * required by Vertex AI Interactions API when `response_format.delivery === 'uri'`.
 */
export function getOmniGcsOutputPrefix(scope?: string): string {
  const bucket = getOmniGcsBucketName()
  return `gs://${bucket}/omni-outputs/${sanitizeSegment(scope)}/`
}

/** Parse a `gs://bucket/path` URI into bucket + object path. */
export function parseGcsUri(gcsUri: string): { bucket: string; objectPath: string } | null {
  const match = gcsUri.trim().match(/^gs:\/\/([^/]+)\/(.+)$/)
  if (!match) return null
  return { bucket: match[1], objectPath: match[2] }
}

/**
 * Stage an HTTP(S) or data-URI video to GCS so Vertex AI Interactions API can
 * read it directly via `{ type: 'video', uri: 'gs://...', mime_type: 'video/mp4' }`.
 * If `sourceVideoUrl` is already a `gs://` URI, returns it unchanged (`staged: false`).
 */
export async function stageVideoUrlToGcs(
  sourceVideoUrl: string,
  keyPrefix: string
): Promise<{ gcsUri: string; mimeType: string; staged: boolean }> {
  const trimmed = sourceVideoUrl.trim()
  if (trimmed.startsWith('gs://')) {
    return { gcsUri: trimmed, mimeType: 'video/mp4', staged: false }
  }

  let buffer: Buffer
  let mimeType = 'video/mp4'

  if (trimmed.startsWith('data:')) {
    const match = trimmed.match(/^data:([^;]+);base64,(.+)$/)
    if (!match) {
      throw new Error('Invalid base64 video data URI for Omni staging')
    }
    mimeType = match[1].split(';')[0].trim() || 'video/mp4'
    buffer = Buffer.from(match[2], 'base64')
  } else if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    const res = await fetch(trimmed)
    if (!res.ok) {
      throw new Error(`Failed to fetch source video for Omni staging (HTTP ${res.status})`)
    }
    const ct = res.headers.get('content-type')
    if (ct && ct.toLowerCase().startsWith('video/')) {
      mimeType = ct.split(';')[0].trim()
    }
    buffer = Buffer.from(await res.arrayBuffer())
  } else {
    throw new Error('Unsupported sourceVideoUrl scheme for Omni GCS staging')
  }

  if (buffer.length === 0) {
    throw new Error('Source video downloaded for Omni staging is empty')
  }

  const bucketName = getOmniGcsBucketName()
  const ext = mimeType.includes('webm') ? 'webm' : mimeType.includes('quicktime') ? 'mov' : 'mp4'
  const randomSuffix = Math.random().toString(36).slice(2, 8)
  const objectPath = `omni-inputs/${sanitizeSegment(keyPrefix)}-${Date.now()}-${randomSuffix}.${ext}`

  const storage = getOmniGcsClient()
  const file = storage.bucket(bucketName).file(objectPath)
  await file.save(buffer, {
    contentType: mimeType,
    resumable: buffer.length > 5 * 1024 * 1024,
  })

  const gcsUri = `gs://${bucketName}/${objectPath}`
  console.log(
    `[Omni GCS] Staged source video (${Math.round(buffer.length / 1024)} KB) -> ${gcsUri}`
  )
  return { gcsUri, mimeType, staged: true }
}

/** Download a video buffer from a `gs://bucket/path` URI produced by Vertex AI. */
export async function downloadVideoFromGcsUri(gcsUri: string): Promise<Buffer> {
  const parsed = parseGcsUri(gcsUri)
  if (!parsed) {
    throw new Error(`Invalid GCS URI: ${gcsUri}`)
  }
  const storage = getOmniGcsClient()
  const [buffer] = await storage.bucket(parsed.bucket).file(parsed.objectPath).download()
  console.log(
    `[Omni GCS] Downloaded ${Math.round(buffer.length / 1024)} KB from ${gcsUri}`
  )
  return buffer
}

/** Best-effort cleanup of a temporary `gs://` file (bucket 7-day lifecycle is the safety net). */
export async function deleteGcsUriSafe(gcsUri?: string | null): Promise<void> {
  if (!gcsUri || !gcsUri.startsWith('gs://')) return
  const parsed = parseGcsUri(gcsUri)
  if (!parsed) return
  try {
    const storage = getOmniGcsClient()
    await storage.bucket(parsed.bucket).file(parsed.objectPath).delete({ ignoreNotFound: true })
  } catch (err) {
    console.warn(
      `[Omni GCS] Cleanup skipped for ${gcsUri}:`,
      err instanceof Error ? err.message : String(err)
    )
  }
}

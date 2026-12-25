/**
 * Multimodal Scene Video Reviewer (Server / Intelligence Engine)
 *
 * Uses Vertex AI Gemini multimodal vision + video inspection (`generateWithVision`)
 * to evaluate a scene's rendered MP4 and/or shot video clips + keyframes +
 * canonical references from both an Audience (AR Score) and Director perspective.
 */

import { SUPPORTED_LANGUAGES } from '@/constants/languages'
import { getAudienceResonanceModel, getGeminiTextModel } from '@/lib/config/modelConfig'
import type { StillDirectorPatch } from '@/lib/intelligence/beat-still-director-fallback'
import {
  ANOMALY_CATEGORY_LABELS,
  FLOWDIRECTOR_TOLERANCE_PRESETS,
  STAGE_DIMENSION_DEFINITIONS,
  computeFlowDirectorStageMediaHash,
  inferConservativeMixerPatchFromText,
  normalizeRecommendationMixerPatch,
  normalizeRecommendationShotPatch,
  normalizeReviewLanguageCode,
  normalizeToleranceTier,
  reviewStageFromSource,
  synthesizeFlowDirectorShotFixInstruction,
  type AnomalyCategory,
  type AnomalyOrigin,
  type AnomalySeverity,
  type AudiencePerspectiveReview,
  type DirectorPerspectiveReview,
  type FlowDirectorMixerPatch,
  type FlowDirectorReviewStage,
  type FlowDirectorToleranceTier,
  type PerspectiveDimension,
  type RecommendationCategory,
  type RecommendationTarget,
  type ResolvedReviewSource,
  type SceneVideoAnomaly,
  type SceneVideoRecommendation,
  type SceneVideoReviewResult,
  type SceneVideoReviewSourceMode,
  type ShotReviewAssessment,
} from '@/lib/intelligence/scene-video-reviewer-types'
import {
  preferStoredSpokenTranslation,
  type StoredSceneLines,
} from '@/lib/scene/languageClipPrompt'
import {
  isLanguageClipTarget,
  normalizeStreamLanguage,
  resolveLanguageClipPlayback,
} from '@/lib/scene/languageClipVersions'
import { getSceneBeats, isBeatExcluded } from '@/lib/script/beatMigration'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import {
  downloadGcsAssetFromHttpsUrl,
  isGcsUri,
  parseGcsHttpsUrl,
  uploadToGCS,
} from '@/lib/storage/gcsAssets'
import { safeParseJsonFromText } from '@/lib/safeJson'
import { generateWithVision, type VisionPart } from '@/lib/vertexai/gemini'
import { isLiveStudioBeat, isLiveStudioSegment } from '@/lib/production/productionStrategy'

// ============================================================================
// Constants & Caps
// ============================================================================

const MAX_INLINE_VIDEO_BYTES = 12 * 1024 * 1024 // 12 MB max single inline video
const MAX_TOTAL_INLINE_BYTES = 14 * 1024 * 1024 // ~18.7 MB base64 cumulative ceiling (<20 MB Vertex cap)
const MAX_GCS_STAGE_VIDEO_BYTES = 120 * 1024 * 1024 // 120 MB cap for ephemeral GCS fileData staging
const MAX_INLINE_IMAGE_BYTES = 4 * 1024 * 1024 // 4 MB inline cap per image
const MAX_SHOT_CLIPS_IN_PROMPT = 10
const MAX_KEYFRAMES_IN_PROMPT = 12
const MAX_REFERENCE_PLATES = 8
const MEDIA_FETCH_TIMEOUT_MS = 15_000

const VALID_ANOMALY_CATEGORIES = new Set<AnomalyCategory>([
  'identity_drift',
  'wardrobe_mismatch',
  'prop_inconsistency',
  'axis_180_violation',
  'morphing_artifact',
  'frozen_motion',
  'gibberish_text',
  'lighting_jump',
  'script_deviation',
  'audio_sync_mismatch',
  'framing_clipping',
])

const VALID_SEVERITIES = new Set<AnomalySeverity>(['critical', 'major', 'minor'])
const VALID_ORIGINS = new Set<AnomalyOrigin>(['frame', 'motion', 'both', 'script', 'audio'])
const VALID_TARGETS = new Set<RecommendationTarget>([
  'shot_director',
  'scene_director',
  'audio_mixer',
])
const VALID_REC_CATEGORIES = new Set<RecommendationCategory>([
  'visual_prompt',
  'camera_blocking',
  'continuity_fix',
  'motion_retake',
  'script_pacing',
  'dialogue_polish',
  'audio_sync',
  'mixer_edit',
])

// ============================================================================
// Input Interfaces
// ============================================================================

export interface ReviewerSegmentInput {
  segmentId: string
  beatId?: string | null
  sequenceIndex?: number
  startTime?: number
  endTime?: number
  actualVideoDuration?: number | null
  videoTrimInSec?: number | null
  videoTrimOutSec?: number | null
  status?: string
  activeAssetUrl?: string | null
  currentTakeId?: string
  assetType?: 'video' | 'image' | null
  generatedPrompt?: string
  videoPrompt?: string | null
  userEditedPrompt?: string | null
  negativePrompt?: string
  cameraMovement?: string
  shotType?: string
  cameraAngle?: string
  startFrameUrl?: string | null
  endFrameUrl?: string | null
  references?: {
    startFrameUrl?: string | null
    endFrameUrl?: string | null
  }
  takes?: Array<{
    id: string
    assetUrl: string
    videoUrl?: string
    prompt?: string
    status?: string
    createdAt?: string
  }>
  languageVersions?: Record<
    string,
    {
      takes?: Array<{
        id: string
        assetUrl: string
        videoUrl?: string
        prompt?: string
        status?: string
        createdAt?: string
      }>
      currentTakeId?: string
    }
  >
  dialoguePortion?: {
    character?: string
    excerpt?: string
    lineId?: string
  }
  dialogueLines?: Array<{
    id?: string
    character: string
    line: string
  }>
}

export interface ReviewerStreamInput {
  id: string
  language?: string
  streamType?: 'video' | 'animatic'
  status?: string
  mp4Url?: string | null
  duration?: number
  completedAt?: string
}

export interface ReviewerReferenceCatalog {
  characters?: Array<{
    id?: string
    name: string
    description?: string
    appearanceDescription?: string
    referenceImage?: string
    defaultWardrobe?: string
    type?: string
    wardrobes?: Array<{
      id?: string
      name?: string
      description?: string
      sceneNumbers?: number[]
      isDefault?: boolean
      headshotUrl?: string
      fullBodyUrl?: string
      previewImageUrl?: string
      combinedCharacterRefUrl?: string
    }>
  }>
  locationReferences?: Array<{
    id: string
    name?: string
    location?: string
    description?: string
    imageUrl?: string
    sceneNumbers?: number[]
    versions?: Array<{
      id?: string
      name?: string
      imageUrl?: string
      stateNotes?: string
      appliesFromScene?: number
    }>
  }>
  objectReferences?: Array<{
    id: string
    name: string
    description?: string
    imageUrl?: string
    sceneNumbers?: number[]
  }>
}

export interface ReviewSceneVideoInput {
  projectId?: string
  sceneId: string
  sceneNumber: number
  sceneIndex: number
  scene: Record<string, unknown>
  sourceMode?: SceneVideoReviewSourceMode
  streamId?: string
  segments?: ReviewerSegmentInput[]
  productionStreams?: ReviewerStreamInput[]
  renderedSceneUrl?: string | null
  references?: ReviewerReferenceCatalog
  previousArScore?: number
  language?: string
  sceneTranslation?: StoredSceneLines | null
  /** Audience quality tolerance tier ('social' | 'standard' | 'cinema'). Defaults to 'standard'. */
  toleranceTier?: FlowDirectorToleranceTier
}

// ============================================================================
// Media Resolution Helpers (GCS URI & Inline Base64)
// ============================================================================

/**
 * Convert a GCS URI (`gs://...`) or GCS HTTPS URL (`https://storage.googleapis.com/...`)
 * into a canonical `gs://bucket/path` URI suitable for Vertex AI `fileData`.
 */
export function toVertexGcsUri(url: string | undefined | null): string | null {
  if (!url || typeof url !== 'string') return null
  const trimmed = url.trim()
  if (!trimmed) return null
  if (isGcsUri(trimmed)) return trimmed
  const parsed = parseGcsHttpsUrl(trimmed)
  if (!parsed) return null
  const decodedPath = (() => {
    try {
      return decodeURIComponent(parsed.filePath)
    } catch {
      return parsed.filePath
    }
  })()
  return `gs://${parsed.bucketName}/${decodedPath}`
}

async function fetchMediaBuffer(
  url: string,
  defaultMimeType: string,
  maxBytes: number
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!url || typeof url !== 'string') return null
  const trimmed = url.trim()
  if (!trimmed) return null

  try {
    if (trimmed.startsWith('data:')) {
      const match = trimmed.match(/^data:([^;]+);base64,(.+)$/)
      if (match) {
        const buffer = Buffer.from(match[2], 'base64')
        if (buffer.byteLength <= maxBytes) {
          return { buffer, mimeType: match[1] || defaultMimeType }
        }
      }
      return null
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), MEDIA_FETCH_TIMEOUT_MS)
    try {
      const response = await fetch(trimmed, { signal: controller.signal })
      if (response.ok) {
        const contentLength = Number(response.headers.get('content-length') || 0)
        if (contentLength > maxBytes) {
          console.warn(
            `[SceneVideoReviewer] Skipping media (${contentLength} bytes > ${maxBytes}): ${trimmed.slice(0, 80)}`
          )
          return null
        }
        const arrayBuffer = await response.arrayBuffer()
        if (arrayBuffer.byteLength > maxBytes) {
          console.warn(
            `[SceneVideoReviewer] Media buffer exceeded cap (${arrayBuffer.byteLength} > ${maxBytes})`
          )
          return null
        }
        const rawMime = response.headers.get('content-type')?.split(';')[0]?.trim()
        const mimeType =
          rawMime && rawMime !== 'application/octet-stream' ? rawMime : defaultMimeType
        return { buffer: Buffer.from(arrayBuffer), mimeType }
      }
    } finally {
      clearTimeout(timer)
    }

    if (parseGcsHttpsUrl(trimmed)) {
      const downloaded = await downloadGcsAssetFromHttpsUrl(trimmed)
      if (downloaded.buffer.byteLength <= maxBytes) {
        return {
          buffer: downloaded.buffer,
          mimeType: downloaded.contentType || defaultMimeType,
        }
      }
    }
  } catch (err) {
    console.warn(
      `[SceneVideoReviewer] Failed to fetch media (${trimmed.slice(0, 80)}):`,
      err instanceof Error ? err.message : String(err)
    )
  }

  return null
}

/**
 * Fetch a media URL (image or video) into base64 `inlineData`.
 * Supports `data:` URLs, GCS HTTPS URLs (via service account fallback), and standard HTTPS URLs.
 */
export async function fetchMediaAsInlinePart(
  url: string,
  defaultMimeType: string,
  maxBytes: number
): Promise<VisionPart | null> {
  const loaded = await fetchMediaBuffer(url, defaultMimeType, maxBytes)
  if (!loaded) return null
  return {
    inlineData: {
      mimeType: loaded.mimeType,
      data: loaded.buffer.toString('base64'),
    },
  }
}

/**
 * Resolve a video URL into a Vertex AI `VisionPart`.
 * - When `preferFileUri` is true and the URL points to GCS, returns a `fileData` part (`gs://...`).
 * - Otherwise downloads the video and uses `inlineData` if within `maxInlineBytes`.
 * - If a non-GCS video (e.g., Vercel Blob full-scene MP4) exceeds `maxInlineBytes` and GCS
 *   credentials are available, stages it ephemerally to GCS so Vertex AI can ingest it via
 *   `fileData` (`gs://...`) without hitting the 20 MB inline payload ceiling.
 */
export async function resolveVideoVisionPart(
  url: string,
  options: {
    preferFileUri?: boolean
    maxInlineBytes?: number
    projectId?: string
    videoMetadata?: { fps?: number; startOffset?: string; endOffset?: string }
  } = { preferFileUri: true }
): Promise<{ part: VisionPart; usedFileUri: boolean; inlineBytes: number } | null> {
  if (!url || typeof url !== 'string') return null
  const trimmed = url.trim()
  if (!trimmed) return null

  const videoMeta = options.videoMetadata

  if (options.preferFileUri !== false) {
    const gcsUri = toVertexGcsUri(trimmed)
    if (gcsUri) {
      return {
        part: {
          fileData: {
            mimeType: 'video/mp4',
            fileUri: gcsUri,
          },
          ...(videoMeta ? { videoMetadata: videoMeta } : {}),
        },
        usedFileUri: true,
        inlineBytes: 0,
      }
    }
  }

  const inlineCap = Math.min(
    MAX_INLINE_VIDEO_BYTES,
    Math.max(0, options.maxInlineBytes ?? MAX_INLINE_VIDEO_BYTES)
  )
  const canStageGcs = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON?.trim())
  const fetchLimit = canStageGcs ? MAX_GCS_STAGE_VIDEO_BYTES : inlineCap
  if (fetchLimit <= 0) return null

  const loaded = await fetchMediaBuffer(trimmed, 'video/mp4', fetchLimit)
  if (!loaded) return null

  if (loaded.buffer.byteLength <= inlineCap) {
    return {
      part: {
        inlineData: {
          mimeType: loaded.mimeType,
          data: loaded.buffer.toString('base64'),
        },
        ...(videoMeta ? { videoMetadata: videoMeta } : {}),
      },
      usedFileUri: false,
      inlineBytes: loaded.buffer.byteLength,
    }
  }

  if (canStageGcs) {
    try {
      const staged = await uploadToGCS(loaded.buffer, {
        projectId: options.projectId || 'flowdirector-review',
        category: 'renders',
        subcategory: 'scenes',
        filename: `flowdirector-stage-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`,
        contentType: loaded.mimeType || 'video/mp4',
      })
      if (staged.gcsPath) {
        return {
          part: {
            fileData: {
              mimeType: loaded.mimeType || 'video/mp4',
              fileUri: staged.gcsPath,
            },
            ...(videoMeta ? { videoMetadata: videoMeta } : {}),
          },
          usedFileUri: true,
          inlineBytes: 0,
        }
      }
    } catch (stageErr) {
      console.warn(
        '[SceneVideoReviewer] Ephemeral GCS video staging failed:',
        stageErr instanceof Error ? stageErr.message : String(stageErr)
      )
    }
  }

  return null
}

// ============================================================================
// Shot & Stream Resolution
// ============================================================================

export interface NormalizedShotContext {
  shotNumber: number // 1-based
  beatIndex: number
  beatId: string
  segmentId?: string
  timecodeRange: string
  kind: 'action' | 'spoken'
  beatKind?: string
  speaker?: string
  scriptText: string
  localizedScriptText?: string
  actionDescription?: string
  shotType?: string
  cameraAngle?: string
  cameraMovement?: string
  blocking?: string
  lightingAccent?: string
  castInFrame?: string[]
  keyProps?: string[]
  framePrompt?: string
  videoPrompt?: string
  negativePrompt?: string
  videoClipUrl?: string
  usingMasterClipFallback?: boolean
  clipDurationSec?: number
  videoTrimInSec?: number | null
  videoTrimOutSec?: number | null
  startFrameUrl?: string
  endFrameUrl?: string
  isLiveStudio?: boolean
  isUserUpload?: boolean
}

function formatTimecodeSec(sec: number): string {
  const safe = Math.max(0, Math.round(sec))
  const mins = Math.floor(safe / 60)
  const rem = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

export function resolveLanguageDisplayName(language?: string | null): string {
  const langKey = normalizeStreamLanguage(language || 'en')
  const match = SUPPORTED_LANGUAGES.find((l) => l.code === langKey)
  return match?.name || langKey.toUpperCase()
}

/**
 * Pair scene beats and segments into an ordered shot-by-shot ledger.
 * When `options.language` is a non-English target (e.g. 'es'), resolves localized
 * video clips (`segment.languageVersions[lang]`) and translated dialogue lines.
 */
export function buildShotContextLedger(
  scene: Record<string, unknown>,
  segmentsInput?: ReviewerSegmentInput[],
  options?: {
    language?: string | null
    sceneTranslation?: StoredSceneLines | null
  }
): NormalizedShotContext[] {
  const langKey = normalizeStreamLanguage(options?.language || 'en')
  const isLocalizedReview = isLanguageClipTarget(langKey)
  const allBeats = getSceneBeats(scene)
  const activeBeats = allBeats
    .map((beat, beatIndex) => ({ beat, beatIndex }))
    .filter(({ beat }) => !isBeatExcluded(beat))

  const rawSegments: ReviewerSegmentInput[] = Array.isArray(segmentsInput) && segmentsInput.length > 0
    ? segmentsInput
    : Array.isArray(scene.segments)
      ? (scene.segments as ReviewerSegmentInput[])
      : []

  const ledger: NormalizedShotContext[] = []
  let runningSec = 0

  if (activeBeats.length > 0) {
    activeBeats.forEach(({ beat, beatIndex }, idx) => {
      const shotNumber = idx + 1
      const matchedSegment =
        rawSegments.find((s) => s.beatId && s.beatId === beat.beatId) ??
        rawSegments[idx]

      const dur =
        matchedSegment &&
        typeof matchedSegment.endTime === 'number' &&
        typeof matchedSegment.startTime === 'number' &&
        matchedSegment.endTime > matchedSegment.startTime
          ? matchedSegment.endTime - matchedSegment.startTime
          : typeof beat.estimatedDuration === 'number' && beat.estimatedDuration > 0
            ? beat.estimatedDuration
            : 5

      const startSec =
        typeof matchedSegment?.startTime === 'number' ? matchedSegment.startTime : runningSec
      const endSec =
        typeof matchedSegment?.endTime === 'number' && matchedSegment.endTime > startSec
          ? matchedSegment.endTime
          : startSec + dur
      runningSec = endSec

      const latestTakeUrl =
        matchedSegment?.takes && matchedSegment.takes.length > 0
          ? matchedSegment.takes[matchedSegment.takes.length - 1]?.assetUrl
          : undefined
      const masterClipUrl = matchedSegment?.activeAssetUrl || latestTakeUrl || undefined
      const masterIsVideo =
        !!masterClipUrl &&
        (matchedSegment?.assetType === 'video' ||
          /\.(mp4|webm|mov)(\?|$)/i.test(masterClipUrl) ||
          matchedSegment?.status === 'COMPLETE' ||
          matchedSegment?.status === 'UPLOADED')

      let resolvedClipUrl: string | undefined = masterIsVideo ? masterClipUrl : undefined
      let usingMasterClipFallback = false
      let localizedTakePrompt: string | undefined

      if (isLocalizedReview && matchedSegment) {
        const playback = resolveLanguageClipPlayback(matchedSegment as any, langKey)
        if (!playback.usingMaster && playback.url) {
          resolvedClipUrl = playback.url
          usingMasterClipFallback = false
          const langTakes = matchedSegment.languageVersions?.[langKey]?.takes
          const matchedTake = Array.isArray(langTakes)
            ? langTakes.find((t) => t.id === playback.takeId) ?? langTakes[0]
            : undefined
          if (matchedTake?.prompt?.trim()) {
            localizedTakePrompt = matchedTake.prompt.trim()
          }
        } else if (masterIsVideo && masterClipUrl) {
          resolvedClipUrl = masterClipUrl
          usingMasterClipFallback = true
        } else {
          resolvedClipUrl = undefined
          usingMasterClipFallback = false
        }
      }

      const startFrameUrl =
        matchedSegment?.startFrameUrl ||
        matchedSegment?.references?.startFrameUrl ||
        beat.storyboardStartImageUrl ||
        beat.storyboardImageUrl ||
        (beat as { imageUrl?: string }).imageUrl ||
        undefined
      const endFrameUrl =
        matchedSegment?.endFrameUrl ||
        matchedSegment?.references?.endFrameUrl ||
        beat.storyboardEndImageUrl ||
        (beat as { endFrameImageUrl?: string }).endFrameImageUrl ||
        (beat as { endImageUrl?: string }).endImageUrl ||
        undefined

      const dir = beat.beatDirection
      const rawBeatKind = String((beat as { kind?: string }).kind || 'action')
      const isSpokenBeat =
        rawBeatKind === 'dialogue' ||
        rawBeatKind === 'narration' ||
        rawBeatKind === 'spoken'
      const speaker =
        beat.character ||
        (beat as { speaker?: string }).speaker ||
        (rawBeatKind === 'narration' ? 'NARRATOR' : undefined)
      const englishLine =
        beat.line ||
        matchedSegment?.dialoguePortion?.excerpt ||
        matchedSegment?.dialogueLines?.[0]?.line ||
        ''

      const scriptText = isSpokenBeat
        ? `${speaker ? `${speaker}: ` : ''}"${englishLine}"${beat.actionDescription ? ` (${beat.actionDescription})` : ''}`
        : beat.actionDescription || beat.text || ''

      let localizedScriptText: string | undefined
      if (isLocalizedReview && isSpokenBeat) {
        const sceneDialogueList =
          Array.isArray(scene.dialogue) && scene.dialogue.length > 0
            ? (scene.dialogue as unknown[])
            : activeBeats
                .filter(({ beat: b }) => {
                  const k = String((b as { kind?: string }).kind || '')
                  return k === 'dialogue' || k === 'spoken'
                })
                .map(({ beat: b }) => ({
                  lineId: b.lineId,
                  line: b.line || b.text || '',
                }))
        const translatedLine = preferStoredSpokenTranslation({
          translation: options?.sceneTranslation ?? undefined,
          kind: beat.kind,
          lineId: beat.lineId || matchedSegment?.dialoguePortion?.lineId,
          beatId: beat.beatId,
          dialogue: sceneDialogueList,
          englishLine,
          isExcerpt: !beat.line?.trim() && !!matchedSegment?.dialoguePortion?.excerpt?.trim(),
        })
        if (translatedLine) {
          localizedScriptText = `${speaker ? `${speaker}: ` : ''}"${translatedLine}"${beat.actionDescription ? ` (${beat.actionDescription})` : ''}`
        }
      }

      ledger.push({
        shotNumber,
        beatIndex,
        beatId: beat.beatId,
        segmentId: matchedSegment?.segmentId,
        timecodeRange: `${formatTimecodeSec(startSec)} - ${formatTimecodeSec(endSec)}`,
        kind: isSpokenBeat ? 'spoken' : 'action',
        beatKind: rawBeatKind,
        speaker,
        scriptText: scriptText.trim(),
        localizedScriptText: localizedScriptText?.trim(),
        actionDescription: beat.actionDescription,
        shotType: dir?.shotType || matchedSegment?.shotType,
        cameraAngle: dir?.cameraAngle || matchedSegment?.cameraAngle,
        cameraMovement: dir?.cameraMovement || matchedSegment?.cameraMovement,
        blocking: dir?.blocking,
        lightingAccent: dir?.lightingAccent,
        castInFrame: dir?.castInFrame,
        keyProps: dir?.keyProps,
        framePrompt: dir?.framePrompt || beat.storyboardImagePrompt,
        videoPrompt:
          localizedTakePrompt ||
          matchedSegment?.userEditedPrompt ||
          matchedSegment?.videoPrompt ||
          matchedSegment?.generatedPrompt ||
          dir?.videoPrompt,
        negativePrompt: matchedSegment?.negativePrompt,
        videoClipUrl: resolvedClipUrl,
        usingMasterClipFallback,
        clipDurationSec:
          typeof matchedSegment?.actualVideoDuration === 'number' &&
          matchedSegment.actualVideoDuration > 0
            ? matchedSegment.actualVideoDuration
            : dur,
        videoTrimInSec: matchedSegment?.videoTrimInSec ?? null,
        videoTrimOutSec: matchedSegment?.videoTrimOutSec ?? null,
        startFrameUrl: startFrameUrl || undefined,
        endFrameUrl: endFrameUrl || undefined,
        isLiveStudio:
          isLiveStudioBeat(beat) ||
          isLiveStudioSegment(matchedSegment as Record<string, unknown> | undefined),
        isUserUpload: Boolean((matchedSegment as { isUserUpload?: boolean } | undefined)?.isUserUpload),
      })
    })
    return ledger
  }

  // Fallback if scene only has segments and no beats yet
  rawSegments.forEach((seg, idx) => {
    const shotNumber = idx + 1
    const startSec = typeof seg.startTime === 'number' ? seg.startTime : runningSec
    const endSec =
      typeof seg.endTime === 'number' && seg.endTime > startSec ? seg.endTime : startSec + 5
    runningSec = endSec
    const latestTakeUrl =
      seg.takes && seg.takes.length > 0 ? seg.takes[seg.takes.length - 1]?.assetUrl : undefined
    const masterClipUrl = seg.activeAssetUrl || latestTakeUrl || undefined
    const masterIsVideo =
      !!masterClipUrl &&
      (seg.assetType === 'video' ||
        /\.(mp4|webm|mov)(\?|$)/i.test(masterClipUrl) ||
        seg.status === 'COMPLETE' ||
        seg.status === 'UPLOADED')

    let resolvedClipUrl: string | undefined = masterIsVideo ? masterClipUrl : undefined
    let usingMasterClipFallback = false
    let localizedTakePrompt: string | undefined

    if (isLocalizedReview) {
      const playback = resolveLanguageClipPlayback(seg as any, langKey)
      if (!playback.usingMaster && playback.url) {
        resolvedClipUrl = playback.url
        usingMasterClipFallback = false
        const langTakes = seg.languageVersions?.[langKey]?.takes
        const matchedTake = Array.isArray(langTakes)
          ? langTakes.find((t) => t.id === playback.takeId) ?? langTakes[0]
          : undefined
        if (matchedTake?.prompt?.trim()) {
          localizedTakePrompt = matchedTake.prompt.trim()
        }
      } else if (masterIsVideo && masterClipUrl) {
        resolvedClipUrl = masterClipUrl
        usingMasterClipFallback = true
      } else {
        resolvedClipUrl = undefined
      }
    }

    ledger.push({
      shotNumber,
      beatIndex: idx,
      beatId: seg.beatId || `beat-${idx + 1}`,
      segmentId: seg.segmentId,
      timecodeRange: `${formatTimecodeSec(startSec)} - ${formatTimecodeSec(endSec)}`,
      kind: 'action',
      scriptText: seg.userEditedPrompt || seg.videoPrompt || seg.generatedPrompt || `Shot ${shotNumber}`,
      shotType: seg.shotType,
      cameraAngle: seg.cameraAngle,
      cameraMovement: seg.cameraMovement,
      videoPrompt: localizedTakePrompt || seg.userEditedPrompt || seg.videoPrompt || seg.generatedPrompt,
      negativePrompt: seg.negativePrompt,
      videoClipUrl: resolvedClipUrl,
      usingMasterClipFallback,
      startFrameUrl: seg.startFrameUrl || seg.references?.startFrameUrl || undefined,
      endFrameUrl: seg.endFrameUrl || seg.references?.endFrameUrl || undefined,
    })
  })

  return ledger
}

/**
 * Select the rendered scene MP4 stream to inspect when available.
 * When `language` is provided, selects a stream matching that language and
 * avoids falling back to an English stream when reviewing a non-English language.
 */
export function selectRenderedStreamForReview(
  streams: ReviewerStreamInput[] | undefined,
  renderedSceneUrl: string | null | undefined,
  preferredStreamId?: string,
  language?: string | null
): { url: string; streamId?: string; streamLabel?: string; language?: string } | null {
  const list = Array.isArray(streams) ? streams : []
  const completeStreams = list.filter((s) => s && s.mp4Url && s.status === 'complete')

  if (preferredStreamId) {
    const exact = list.find((s) => s.id === preferredStreamId && s.mp4Url)
    if (exact?.mp4Url) {
      const exactLang = normalizeStreamLanguage(exact.language || 'en')
      return {
        url: exact.mp4Url,
        streamId: exact.id,
        streamLabel: `${exact.streamType === 'animatic' ? 'Animatic' : 'Video'} (${exactLang.toUpperCase()})`,
        language: exactLang,
      }
    }
  }

  const hasExplicitLanguage = typeof language === 'string' && language.trim().length > 0
  const targetLang = normalizeStreamLanguage(language || 'en')

  if (hasExplicitLanguage) {
    const langStreams = completeStreams.filter(
      (s) => normalizeStreamLanguage(s.language || 'en') === targetLang
    )
    const langVideoStreams = langStreams.filter((s) => s.streamType === 'video')
    const chosenForLang =
      langVideoStreams[langVideoStreams.length - 1] ?? langStreams[langStreams.length - 1]
    if (chosenForLang?.mp4Url) {
      return {
        url: chosenForLang.mp4Url,
        streamId: chosenForLang.id,
        streamLabel: `${chosenForLang.streamType === 'animatic' ? 'Animatic' : 'Video'} (${targetLang.toUpperCase()})`,
        language: targetLang,
      }
    }
    // For non-English reviews, do not fall back to an English stream or master renderedSceneUrl
    if (isLanguageClipTarget(targetLang)) {
      return null
    }
  }

  // Prefer AI video streams over animatic streams by default
  const videoStreams = completeStreams.filter((s) => s.streamType === 'video')
  const chosen = videoStreams[videoStreams.length - 1] ?? completeStreams[completeStreams.length - 1]
  if (chosen?.mp4Url) {
    const chosenLang = normalizeStreamLanguage(chosen.language || 'en')
    return {
      url: chosen.mp4Url,
      streamId: chosen.id,
      streamLabel: `${chosen.streamType === 'animatic' ? 'Animatic' : 'Video'} (${chosenLang.toUpperCase()})`,
      language: chosenLang,
    }
  }

  if (renderedSceneUrl && typeof renderedSceneUrl === 'string' && renderedSceneUrl.trim()) {
    return {
      url: renderedSceneUrl.trim(),
      streamLabel: 'Rendered Scene MP4',
      language: 'en',
    }
  }

  return null
}

// ============================================================================
// Multimodal Prompt Construction
// ============================================================================

const SYSTEM_INSTRUCTION = `You are SceneFlow AI's FlowDirector — a unified Multimodal Visual Resonance Reviewer evaluating generated Stills, Shot Clips, or Rendered Scene MP4s against the screenplay, shot direction, and canonical reference plates.

Your job has THREE core deliverables:
1. UNIFIED VISUAL RESONANCE SCORING (ALIGNED WITH AUDIENCE RESONANCE & ACTIVE QUALITY TOLERANCE TIER):
   - Evaluate from ONE unified viewer-centered production perspective (do NOT invent a separate competing "Director" score).
   - Strictly follow the active AUDIENCE TOLERANCE TIER provided in the user prompt (Social/Casual vs. Creator/Pro Web vs. Cinema/Broadcast) when deciding severity and point deductions.
   - Score the exact 5 stage-specific "visualDimensions" requested in the schema — ONLY grade criteria relevant to the inspected stage (e.g., never penalize static Stills for missing audio or video motion).
   - For EVERY dimension in "visualDimensions", write a concrete 1–2 sentence "feedback" explanation stating clearly WHY it received that score (referencing specific shots or visual evidence).
   - CRITICAL SCORING CALIBRATION RULES:
     * PROPORTIONAL SHOT-WEIGHTED DEDUCTIONS: If a scene has N shots (e.g. 4 shots) and an issue occurs in only 1 shot while the other N-1 shots succeed, weight the scene-level penalty proportionally by 1/N. A single minor issue in 1 of 4 shots should reduce the scene score by only ~1–4 points, NEVER 15–25 points.
     * SCORE STABILITY ACROSS ITERATIONS: When a Previous Score for the SAME stage is provided, anchor your evaluation to that baseline and adjust proportionally based on resolved issues vs. newly introduced anomalies.

2. SHOT-BY-SHOT COMPLIANCE & ANOMALY DETECTION:
   - Evaluate every shot in the Shot Ledger against its written script beat, dialogue, cast in frame, key props, and camera direction.
   - Identify concrete anomalies with exact shotNumber, beatId, segmentId, timecode, category, severity ('critical' | 'major' | 'minor'), and origin ('frame' | 'motion' | 'both' | 'script' | 'audio').
   - Distinguish whether a visual problem originates in a static keyframe ('frame' -> update Shot Direction + regenerate still/keyframe), only during video motion ('motion' -> refine camera/motion/negativePrompt + retake clip), in audio/timing ('audio' -> Audio/Mixer adjustment), or in script pacing ('script' -> Scene Director).
   - Whenever a shot falls below the active tolerance tier's pickup bar or has an actionable anomaly, populate "fixInstruction" on that shotBreakdown item with concise, imperative Shot Director instructions fixing the exact root cause while preserving passing elements.

3. OPTIONAL, ROUTABLE RECOMMENDATIONS ('shot_director' | 'scene_director' | 'audio_mixer'):
   - Every recommendation MUST specify its routing target:
     * "target": "audio_mixer" — ECONOMICAL MIXER AUTO-EDIT (0 CREDITS · INSTANT · NON-DESTRUCTIVE):
       - In Clips and Scene stages, many shots are 10s–15s clips with generous editorial handle. Whenever an issue can be resolved cleanly in the Production Mixer WITHOUT regenerating the clip — such as late-clip tail morphing/drift, extra unintended gestures or dead air after dialogue finishes, frozen closing frames, opening 1–2s settling jitter, sluggish/rushed motion speed, noisy native clip audio, dialogue/lip-sync drift, or abrupt audio cuts — PREFER "target": "audio_mixer" (category: "mixer_edit" or "audio_sync") and populate a concrete "mixerPatch"!
       - Populate "shotNumber", "beatId", "segmentId", and "mixerPatch" with exact, safe values (e.g. "trimEndBySec": 3.0 to trim the last 3s, "trimStartBySec": 1.5 to trim opening jitter, "videoPlaybackRate": 1.15, "includeClipAudio": false, "audioLeadInSec": 0.3, "audioTailOutSec": 0.3, "musicVolume": 0.4).
       - SAFETY: Never trim spoken dialogue mid-sentence; keep at least 2.0s of playable clip remaining. Never emit "mixerPatch" when reviewing static Stills.
     * "target": "shot_director" — Use this for core visual defects that affect the main body of a shot (identity swap, wrong wardrobe/prop throughout, framing/blocking rewrite, or still keyframe fix).
       - Populate "shotNumber" (1-based), "beatId", "segmentId" (if present), "directorInstruction", and "shotPatch" (structured StillDirectorPatch fields including startFrame, clipAction, endFrame, frozenMoment, shotType, cameraAngle, cameraMovement, blocking, gaze, emotion, propInteraction, lightingAccent, castInFrame, keyProps, transition).
       - When a motion artifact (morphing, extra limbs, jitter, gibberish text) is present, populate "negativePromptAdditions" with specific comma-separated negative tokens AND "videoMotionGuidance" with concrete motion stability guidance.
       - Set "regenerateKeyframeRecommended": true if the start/end still itself has an identity, wardrobe, prop, or framing error.
       - DUAL-PATH CHOICE (Clips/Scene stages): If a shot_director issue occurs primarily near the start or end of a 10s–15s clip (e.g., final 2–4s morphing/drift) and could alternatively be trimmed out in the Mixer without spending credits to regenerate, ALSO populate an optional "mixerPatch" so the user can choose between a 0-credit Mixer trim and a full Shot Director retake!
     * "target": "scene_director" — Use this ONLY for multi-shot structural revisions, dialogue rewrites, or narrative pacing changes requiring script edits.
     * LIVE STUDIO & USER-UPLOADED SHOTS ("captureSource=LIVE_STUDIO"): These shots are real creator recordings filmed on camera/screen (and are uncapped in duration — do NOT penalize >15s length). NEVER recommend AI Shot Director retakes or keyframe regeneration on live studio shots, and NEVER suggest muting their native speech audio ("includeClipAudio": false) unless the microphone track is severely corrupted. Prefer non-destructive "audio_mixer" trims or music ducking instead.

Respond ONLY with valid JSON matching the requested schema.`

export function buildSceneTextPrompt(args: {
  sceneNumber: number
  sceneHeading?: string
  scene: Record<string, unknown>
  shots: NormalizedShotContext[]
  reviewedSource: ResolvedReviewSource
  streamLabel?: string
  references?: ReviewerReferenceCatalog
  previousArScore?: number
  language?: string | null
  sceneTranslation?: StoredSceneLines | null
  toleranceTier?: FlowDirectorToleranceTier
}): string {
  const {
    sceneNumber,
    scene,
    shots,
    reviewedSource,
    streamLabel,
    references,
    previousArScore,
    language,
    sceneTranslation,
  } = args

  const toleranceTier = normalizeToleranceTier(args.toleranceTier)
  const toleranceSpec = FLOWDIRECTOR_TOLERANCE_PRESETS[toleranceTier]
  const stage: FlowDirectorReviewStage = reviewStageFromSource(reviewedSource)
  const stageDims = STAGE_DIMENSION_DEFINITIONS[stage]

  const langKey = normalizeStreamLanguage(language || 'en')
  const languageLabel = resolveLanguageDisplayName(langKey)
  const isLocalizedReview = isLanguageClipTarget(langKey)

  const heading =
    args.sceneHeading ||
    (typeof scene.heading === 'string'
      ? scene.heading
      : (scene.heading as { text?: string } | undefined)?.text) ||
    `Scene ${sceneNumber}`
  const action = String(scene.action || scene.visualDescription || '').trim()
  const narration = String(scene.narration || '').trim()
  const dialogueList = Array.isArray(scene.dialogue) ? scene.dialogue : []
  const dialogueBlock =
    dialogueList.length > 0
      ? dialogueList
          .map(
            (d: { character?: string; line?: string; text?: string }, i: number) =>
              `  ${i + 1}. ${d.character || 'SPEAKER'}: "${d.line || d.text || ''}"`
          )
          .join('\n')
      : '  (No dialogue lines)'

  const localizedNarration = sceneTranslation?.narration?.trim()
  const localizedDialogueList = Array.isArray(sceneTranslation?.dialogue)
    ? sceneTranslation!.dialogue
    : []
  const localizedDialogueBlock =
    localizedDialogueList.length > 0
      ? localizedDialogueList
          .map((line, i) => {
            const speaker =
              (dialogueList[i] as { character?: string } | undefined)?.character || 'SPEAKER'
            return `  ${i + 1}. ${speaker} (${langKey.toUpperCase()}): "${line || ''}"`
          })
          .join('\n')
      : shots
          .filter((s) => !!s.localizedScriptText)
          .map((s) => `  Shot #${s.shotNumber} (${langKey.toUpperCase()}): ${s.localizedScriptText}`)
          .join('\n')

  const sceneDir = (scene.sceneDirection || scene.detailedDirection || {}) as Record<string, unknown>
  const dirSummary = Object.keys(sceneDir).length > 0 ? JSON.stringify(sceneDir) : '(None specified)'

  const charCatalog = (references?.characters || [])
    .filter((c) => c.type !== 'narrator')
    .map(
      (c) =>
        `- ${c.name}: ${c.appearanceDescription || c.description || 'Canonical character'}${c.defaultWardrobe ? ` | Wardrobe: ${c.defaultWardrobe}` : ''}`
    )
    .join('\n')

  const locCatalog = (references?.locationReferences || [])
    .filter((l) => !l.sceneNumbers || l.sceneNumbers.includes(sceneNumber))
    .map((l) => `- ${l.location || l.name}: ${l.description || 'Canonical location'}`)
    .join('\n')

  const propCatalog = (references?.objectReferences || [])
    .filter((o) => !o.sceneNumbers || o.sceneNumbers.includes(sceneNumber))
    .map((o) => `- ${o.name}: ${o.description || 'Canonical prop'}`)
    .join('\n')

  const shotLedgerText = shots
    .map((s) => {
      const clipSourceTag =
        isLocalizedReview && s.videoClipUrl
          ? `, clipLanguageSource="${
              s.usingMasterClipFallback
                ? s.kind === 'spoken' || s.beatKind === 'title'
                  ? `MASTER_EN_FALLBACK (Not yet localized to ${langKey.toUpperCase()})`
                  : 'SHARED_MASTER_ACTION_CLIP'
                : `LOCALIZED_${langKey.toUpperCase()}`
            }"`
          : ''
      const liveSourceTag =
        s.isLiveStudio || s.isUserUpload ? ', captureSource="LIVE_STUDIO"' : ''
      return [
        `SHOT #${s.shotNumber} [beatId="${s.beatId}"${s.segmentId ? `, segmentId="${s.segmentId}"` : ''}, timecode="${s.timecodeRange}", kind="${s.kind}"${liveSourceTag}]`,
        `  Script Beat: ${s.scriptText || '(none)'}`,
        ...(s.localizedScriptText
          ? [`  Localized Beat (${languageLabel} / ${langKey.toUpperCase()}): ${s.localizedScriptText}`]
          : []),
        `  Camera Direction: shotType="${s.shotType || 'auto'}", angle="${s.cameraAngle || 'auto'}", movement="${s.cameraMovement || 'auto'}"`,
        `  Blocking & Lighting: blocking="${s.blocking || 'n/a'}", lighting="${s.lightingAccent || 'n/a'}"`,
        `  Cast in Frame: ${s.castInFrame?.join(', ') || '(auto)'} | Key Props: ${s.keyProps?.join(', ') || '(none)'}`,
        `  Current Frame Prompt: ${(s.framePrompt || '(none)').slice(0, 320)}`,
        `  Current Video Prompt: ${(s.videoPrompt || '(none)').slice(0, 320)}`,
        ...(typeof s.clipDurationSec === 'number' && s.clipDurationSec > 0
          ? [
              `  Clip Timing: sourceDuration=${s.clipDurationSec.toFixed(1)}s${
                (typeof s.videoTrimInSec === 'number' && s.videoTrimInSec > 0) ||
                (typeof s.videoTrimOutSec === 'number' && s.videoTrimOutSec > 0)
                  ? `, activeTrim=${(s.videoTrimInSec ?? 0).toFixed(1)}s–${(s.videoTrimOutSec ?? s.clipDurationSec).toFixed(1)}s`
                  : ', activeTrim=untrimmed'
              }`,
            ]
          : []),
        `  Media Attached: videoClip=${s.videoClipUrl ? 'YES' : 'NO'}${clipSourceTag}, startKeyframe=${s.startFrameUrl ? 'YES' : 'NO'}, endKeyframe=${s.endFrameUrl ? 'YES' : 'NO'}`,
      ].join('\n')
    })
    .join('\n\n')

  const modeFocusGuidance =
    stage === 'stills'
      ? 'MODE FOCUS — STILLS (KEYFRAMES): You are inspecting static shot Start and End keyframe stills alongside canonical reference plates prior to or independent of video motion. Evaluate script fidelity, character/wardrobe/prop continuity, Start-to-End visual progression, framing/composition, lighting/style cohesion, and emotional storytelling. Do NOT penalize static stills for lacking audio or video motion. Set anomaly origin to "frame" (or "script") and set "regenerateKeyframeRecommended": true on visual shot fixes.'
      : stage === 'clips'
        ? 'MODE FOCUS — CLIPS (SHOT VIDEO CLIPS): You are inspecting individual rendered shot video clips (MP4). Focus on temporal motion stability, morphing/anatomy artifacts, camera movement execution, acting performance, and shot-to-shot continuity.'
        : 'MODE FOCUS — SCENE (RENDERED SCENE MP4): You are inspecting the assembled full-scene MP4 stream. Focus on holistic story arc, cut rhythm/pacing, audio-visual synchronization and lip-sync, world continuity, and final viewer polish.'

  const stageDimensionsSchemaLines = stageDims
    .map(
      (dim) =>
        `    { "id": "${dim.id}", "name": "${dim.name}", "weight": ${dim.weight}, "score": <0-100>, "feedback": "<1-2 concise sentences explaining why this score was given, citing specific shots>" }`
    )
    .join(',\n')

  const languageVersionSection = isLocalizedReview
    ? `
--- TARGET LANGUAGE VERSION EVALUATION: ${languageLabel.toUpperCase()} (${langKey.toUpperCase()}) ---
You are specifically evaluating the ${languageLabel} (${langKey.toUpperCase()}) language version of Scene ${sceneNumber}.
Your unified score ("arScore"), executive summary, 5 visual dimensions, shot breakdown notes, anomalies, and recommendations MUST distinctively reflect this ${languageLabel} version:
1. DUBBING CADENCE, LIP-SYNC & TEMPORAL FIT: Evaluate whether the ${languageLabel} dialogue delivery and lip movements fit naturally within each shot's timecode window without rushing, premature cutoffs, or audio-visual desynchronization (flag issues as category="audio_sync_mismatch", origin="audio" or "motion", target="audio_mixer").
2. EMOTIONAL & SUBTEXT LOCALIZATION FIDELITY: Assess how effectively the ${languageLabel} adaptation preserves the emotional tone, character urgency, and dramatic subtext for a native ${languageLabel} audience.
3. LOCALIZED SIGNAGE, TITLES & BURNED-IN CAPTIONS: Inspect whether any on-screen titles or environmental signage are properly rendered in ${languageLabel}, and flag any unintended burned-in subtitles/captions or garbled text as category="gibberish_text".
4. UNLOCALIZED MASTER CLIP DETECTION: If any spoken or title shot in the ledger is marked clipLanguageSource="MASTER_EN_FALLBACK", flag that the shot is still using the English master clip and needs a localized ${languageLabel} clip render.

Localized ${languageLabel} Narration:
${localizedNarration || '(None / uses master narration)'}

Localized ${languageLabel} Dialogue:
${localizedDialogueBlock || '  (See per-shot localized prompts and beats in Shot Ledger)'}
`
    : ''

  return `=== MULTIMODAL SCENE VISUAL REVIEW REQUEST ===
Scene Number: ${sceneNumber}
Scene Heading: ${heading}
Target Review Language: ${languageLabel} (${langKey.toUpperCase()})
Review Stage / Source: ${stage.toUpperCase()} (${reviewedSource})${streamLabel ? ` (${streamLabel})` : ''}
Quality Standard / Tolerance Tier: ${toleranceSpec.label} (Ship Bar: ${toleranceSpec.shipThreshold}+)
${toleranceSpec.rubricGuidance}
${modeFocusGuidance}
${typeof previousArScore === 'number' ? `Previous ${stage.toUpperCase()} Stage Score: ${previousArScore}/100` : ''}
${languageVersionSection}
--- SCREENPLAY CONTEXT ---
Action / Visual Description:
${action || '(None)'}

Narration:
${narration || '(None)'}

Dialogue:
${dialogueBlock}

Scene-Level Direction Metadata:
${dirSummary}

--- CANONICAL PRODUCTION BIBLE ---
Characters:
${charCatalog || '(None listed)'}

Locations:
${locCatalog || '(None listed)'}

Props / Set Pieces:
${propCatalog || '(None listed)'}

--- SHOT-BY-SHOT LEDGER (${shots.length} SHOTS) ---
${shotLedgerText}

--- OUTPUT JSON SCHEMA ---
Return ONLY a single valid JSON object with this exact structure:
{
  "arScore": <number 0-100 representing the weighted average of the 5 visualDimensions below, calibrated to the ${toleranceSpec.label} tier>,
  "executiveSummary": "<2-3 sentence synthesis of what works well in this ${stage} stage and the highest-value optional pickup(s)>",
  "visualDimensions": [
${stageDimensionsSchemaLines}
  ],
  "audiencePerspective": {
    "arScore": <same unified 0-100 score>,
    "summary": "<viewer-facing synthesis for this ${stage} stage>",
    "emotionalArcAssessment": "<how the emotional arc lands visually>",
    "narrativeClarity": "<how clearly the story beat reads>",
    "pacingAndMomentum": "<visual rhythm and energy>"
  },
  "shotBreakdown": [
    {
      "shotNumber": <1-based integer>,
      "beatId": "<exact beatId from Shot Ledger>",
      "segmentId": "<exact segmentId from Shot Ledger if present>",
      "timecodeRange": "<MM:SS - MM:SS>",
      "score": <0-100>,
      "status": "pass" | "warning" | "fail",
      "scriptComplianceScore": <0-100>,
      "scriptComplianceNote": "<how well the shot matches its written beat, cast, props, and dialogue>",
      "visualQualityNote": "<assessment of composition, motion/still clarity, lighting, and realism>",
      "continuityNote": "<identity, wardrobe, prop, and eyeline continuity with adjacent shots>",
      "fixInstruction": "<if score < ${toleranceSpec.shotFixThreshold}, status is warning/fail, or an actionable defect exists, write concise imperative Shot Director instructions fixing the exact cause while preserving passing traits; otherwise omit>"
    }
  ],
  "anomalies": [
    {
      "id": "anom-1",
      "shotNumber": <1-based integer or null if scene-wide>,
      "beatId": "<exact beatId if shot-specific>",
      "segmentId": "<exact segmentId if shot-specific>",
      "timecode": "<MM:SS - MM:SS>",
      "category": "identity_drift" | "wardrobe_mismatch" | "prop_inconsistency" | "axis_180_violation" | "morphing_artifact" | "frozen_motion" | "gibberish_text" | "lighting_jump" | "script_deviation" | "audio_sync_mismatch" | "framing_clipping",
      "severity": "critical" | "major" | "minor",
      "origin": "frame" | "motion" | "both" | "script" | "audio",
      "title": "<concise anomaly title>",
      "description": "<clear explanation of the anomaly>",
      "evidence": "<what is visibly/aurally happening in the frame or video clip>"
    }
  ],
  "recommendations": [
    {
      "id": "rec-1",
      "title": "<concise recommendation title>",
      "description": "<what this change accomplishes>",
      "rationale": "<why this improves visual quality, continuity, or viewer resonance>",
      "priority": "high" | "medium" | "low",
      "estimatedArImpact": <integer 1-15>,
      "target": "shot_director" | "scene_director" | "audio_mixer",
      "category": "visual_prompt" | "camera_blocking" | "continuity_fix" | "motion_retake" | "script_pacing" | "dialogue_polish" | "audio_sync" | "mixer_edit",
      "shotNumber": <1-based integer when shot-specific (shot_director or audio_mixer)>,
      "beatId": "<exact beatId when shot-specific>",
      "segmentId": "<exact segmentId when shot-specific>",
      "timecode": "<MM:SS - MM:SS>",
      "directorInstruction": "<complete, actionable instruction to execute in Shot Director, Scene Director, or Production Mixer>",
      "mixerPatch": {
        "summary": "<optional concise 0-credit Mixer auto-edit summary, e.g. 'Trim last 3.0s to cut tail morphing'>",
        "trimStartBySec": <optional number 0.1-12: trim N seconds off opening>,
        "trimEndBySec": <optional number 0.1-12: trim N seconds off tail>,
        "videoTrimInSec": <optional absolute trim-in timestamp in seconds>,
        "videoTrimOutSec": <optional absolute trim-out timestamp in seconds>,
        "videoPlaybackRate": <optional speed 0.5-1.5, e.g. 1.15>,
        "includeClipAudio": <optional boolean: false mutes noisy native clip audio>,
        "clipAudioVolume": <optional 0-1.5>,
        "audioLeadInSec": <optional J-cut 0-1.0>,
        "audioTailOutSec": <optional L-cut 0-1.0>,
        "postSegmentPause": <optional tail hold 0-5.0>,
        "musicVolume": <optional shot score ducking 0-1.0>
      },
      "shotPatch": {
        "shotType": "<optional updated shot type, e.g. Medium Close-Up>",
        "cameraAngle": "<optional updated angle, e.g. Eye-Level>",
        "cameraMovement": "<optional updated movement, e.g. Slow Push-In>",
        "frozenMoment": "<optional updated keyframe frozen moment description>",
        "startFrame": "<optional updated t=0s start frame staging>",
        "clipAction": "<optional updated 2s-8s clip motion progression>",
        "endFrame": "<optional updated t=10s settled end frame staging>",
        "actionDescription": "<optional updated beat action description>",
        "blocking": "<optional precise spatial blocking and posture>",
        "gaze": "<optional eyeline/gaze direction>",
        "emotion": "<optional physicalized emotion>",
        "propInteraction": "<optional explicit prop handling>",
        "lightingAccent": "<optional lighting consistency note>",
        "castInFrame": ["<exact character names in frame>"],
        "keyProps": ["<exact prop names in frame>"]
      },
      "negativePromptAdditions": "<comma-separated negative tokens if suppressing morphing/artifacts>",
      "videoMotionGuidance": "<optional motion constraint note for clip regeneration>",
      "regenerateKeyframeRecommended": <boolean>,
      "revisionDepth": "light" | "moderate" | "deep"
    }
  ]
}`
}

// ============================================================================
// Response Normalization & Validation
// ============================================================================

function clampScore(value: unknown, fallback: number = 75): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.max(0, Math.min(100, Math.round(num)))
}

/**
 * Deterministically calibrate FlowDirector's unified Visual Resonance score so that:
 * 1. Localized shot anomalies deduct proportionally to shot share (`1 / totalShots`)
 *    and according to the active Quality Tolerance Tier (`social` | `standard` | `cinema`).
 * 2. Re-evaluations with `previousArScore` (same stage & language) are anchored against
 *    uncalibrated LLM score swings.
 * 3. Unified perspective: `overallScore` and legacy `directorScore` both equal `arScore`
 *    (aligned with Audience Resonance — no artificial separate Director penalty).
 */
export function calibrateSceneReviewScores(args: {
  rawArScore: number
  rawDirectorScore?: number
  rawOverallScore?: unknown
  previousArScore?: number
  totalShots: number
  shotBreakdown: ShotReviewAssessment[]
  anomalies: SceneVideoAnomaly[]
  recommendationsCount: number
  toleranceTier?: FlowDirectorToleranceTier
}): {
  arScore: number
  directorScore: number
  overallScore: number
  audienceAnomalyPenalty: number
  directorAnomalyPenalty: number
} {
  const {
    rawArScore,
    previousArScore,
    shotBreakdown,
    anomalies,
  } = args
  const toleranceTier = normalizeToleranceTier(args.toleranceTier)
  const totalShots = Math.max(1, args.totalShots || shotBreakdown.length || 1)

  // Severity weights scale cleanly with the active audience tolerance tier
  const weights =
    toleranceTier === 'social'
      ? { critical: 18, major: 10, minor: 4 }
      : toleranceTier === 'cinema'
        ? { critical: 26, major: 16, minor: 8 }
        : { critical: 22, major: 14, minor: 6 }

  let audienceAnomalyPenalty = 0

  for (const anomaly of anomalies) {
    const isShotLocalized = Boolean(anomaly.shotNumber || anomaly.beatId)
    const shotShare = isShotLocalized
      ? 1 / totalShots
      : Math.min(1, 2 / Math.max(2, totalShots))

    const severityWeight =
      anomaly.severity === 'critical'
        ? weights.critical
        : anomaly.severity === 'major'
          ? weights.major
          : weights.minor

    audienceAnomalyPenalty += severityWeight * shotShare
  }

  const shotAvg =
    shotBreakdown.length > 0
      ? shotBreakdown.reduce((sum, s) => sum + s.score, 0) / shotBreakdown.length
      : rawArScore

  let arScore = clampScore(rawArScore, 78)

  // Floor based on shot-weighted average minus proportional penalty
  const shotWeightedFloor = Math.max(
    0,
    Math.round(shotAvg - Math.ceil(audienceAnomalyPenalty * 0.5) - 2)
  )
  if (arScore < shotWeightedFloor) {
    arScore = shotWeightedFloor
  }

  // Floor based on previousArScore (same stage & language) when re-evaluating
  if (typeof previousArScore === 'number' && Number.isFinite(previousArScore) && previousArScore > 0) {
    const maxAllowedDropFromPrev =
      anomalies.length === 0
        ? 2
        : Math.max(3, Math.ceil(audienceAnomalyPenalty) + 1)
    const previousFloor = Math.max(0, Math.round(previousArScore - maxAllowedDropFromPrev))
    if (arScore < previousFloor) {
      arScore = previousFloor
    }
  }

  arScore = clampScore(arScore, 78)

  return {
    arScore,
    directorScore: arScore,
    overallScore: arScore,
    audienceAnomalyPenalty,
    directorAnomalyPenalty: audienceAnomalyPenalty,
  }
}

export function normalizeReviewResult(
  raw: Record<string, unknown>,
  context: {
    sceneId: string
    sceneNumber: number
    sceneHeading?: string
    reviewedLanguage?: string
    reviewedLanguageLabel?: string
    reviewedSource: ResolvedReviewSource
    reviewedStage?: FlowDirectorReviewStage
    toleranceTier?: FlowDirectorToleranceTier
    mediaHash?: string
    inspectedShotUrls?: Record<string, string>
    uninspectedShotNumbers?: number[]
    reviewedStreamId?: string
    reviewedStreamLabel?: string
    reviewedVideoUrl?: string
    reviewedClipCount: number
    reviewedKeyframeCount: number
    referencePlateCount: number
    shots: NormalizedShotContext[]
    modelId: string
    previousArScore?: number
  }
): SceneVideoReviewResult {
  const rawAud = (raw.audiencePerspective ?? {}) as Record<string, unknown>
  const rawDir = (raw.directorPerspective ?? {}) as Record<string, unknown>
  const toleranceTier = normalizeToleranceTier(context.toleranceTier)
  const toleranceSpec = FLOWDIRECTOR_TOLERANCE_PRESETS[toleranceTier]
  const reviewedStage: FlowDirectorReviewStage =
    context.reviewedStage ?? reviewStageFromSource(context.reviewedSource)

  const rawArScore = clampScore(raw.arScore ?? rawAud.arScore, 78)
  const rawDirectorScore = clampScore(raw.directorScore ?? rawDir.directorScore, rawArScore)

  // 1. Normalize anomalies first so shot breakdown and score calibration can weight them
  const rawAnomalies = Array.isArray(raw.anomalies) ? raw.anomalies : []
  const anomalies: SceneVideoAnomaly[] = rawAnomalies.map((item, idx) => {
    const obj = (item ?? {}) as Record<string, unknown>
    const rawCat = String(obj.category || '').trim() as AnomalyCategory
    const category: AnomalyCategory = VALID_ANOMALY_CATEGORIES.has(rawCat)
      ? rawCat
      : 'script_deviation'
    const rawSev = String(obj.severity || '').trim() as AnomalySeverity
    const severity: AnomalySeverity = VALID_SEVERITIES.has(rawSev) ? rawSev : 'minor'
    const rawOrigin = String(obj.origin || '').trim() as AnomalyOrigin
    const origin: AnomalyOrigin = VALID_ORIGINS.has(rawOrigin) ? rawOrigin : 'both'

    const shotNum = Number(obj.shotNumber)
    const matchedShot =
      (typeof obj.beatId === 'string'
        ? context.shots.find((s) => s.beatId === obj.beatId)
        : undefined) ??
      (Number.isInteger(shotNum) && shotNum >= 1 ? context.shots[shotNum - 1] : undefined)

    return {
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `anom-${idx + 1}`,
      shotNumber: matchedShot?.shotNumber ?? (Number.isInteger(shotNum) && shotNum >= 1 ? shotNum : undefined),
      beatId: matchedShot?.beatId ?? (typeof obj.beatId === 'string' ? obj.beatId : undefined),
      segmentId:
        matchedShot?.segmentId ?? (typeof obj.segmentId === 'string' ? obj.segmentId : undefined),
      timecode:
        typeof obj.timecode === 'string' && obj.timecode.trim()
          ? obj.timecode.trim()
          : matchedShot?.timecodeRange,
      category,
      severity,
      origin,
      title:
        typeof obj.title === 'string' && obj.title.trim()
          ? obj.title.trim()
          : ANOMALY_CATEGORY_LABELS[category],
      description:
        typeof obj.description === 'string' && obj.description.trim()
          ? obj.description.trim()
          : 'Detected visual or continuity discrepancy.',
      evidence:
        typeof obj.evidence === 'string' && obj.evidence.trim()
          ? obj.evidence.trim()
          : 'Observed during multimodal scene inspection.',
    }
  })

  // 2. Normalize shot breakdown with severity-proportional shot floors
  const cleanShotBaseline = Math.max(
    85,
    typeof context.previousArScore === 'number' ? context.previousArScore : 0,
    rawArScore
  )
  const rawBreakdown = Array.isArray(raw.shotBreakdown) ? raw.shotBreakdown : []
  const shotBreakdown: ShotReviewAssessment[] = context.shots.map((shot) => {
    const rawMatch = (rawBreakdown.find((entry: any) => {
      if (!entry || typeof entry !== 'object') return false
      if (entry.beatId && entry.beatId === shot.beatId) return true
      if (entry.segmentId && shot.segmentId && entry.segmentId === shot.segmentId) return true
      return Number(entry.shotNumber) === shot.shotNumber
    }) ?? {}) as Record<string, unknown>

    const shotAnomalies = anomalies.filter(
      (a) => a.beatId === shot.beatId || a.shotNumber === shot.shotNumber
    )
    const hasCritical = shotAnomalies.some((a) => a.severity === 'critical')
    const hasMajor = shotAnomalies.some((a) => a.severity === 'major')
    const hasMinor = !hasCritical && !hasMajor && shotAnomalies.length > 0

    const defaultScore = hasCritical
      ? 55
      : hasMajor
        ? 70
        : hasMinor
          ? Math.max(78, cleanShotBaseline - 6 * shotAnomalies.length)
          : Math.max(82, cleanShotBaseline)

    const rawStatus = String(rawMatch.status || '').toLowerCase()
    let score = clampScore(rawMatch.score, defaultScore)

    // Prevent clean shots or minor-anomaly shots from being disproportionately tanked
    if (shotAnomalies.length === 0 && rawStatus !== 'fail' && rawStatus !== 'warning') {
      score = Math.max(score, Math.min(82, cleanShotBaseline))
    } else if (hasMinor && rawStatus !== 'fail') {
      const minorShotFloor = Math.max(74, cleanShotBaseline - 10 * shotAnomalies.length)
      score = Math.max(score, minorShotFloor)
    }

    const status: 'pass' | 'warning' | 'fail' =
      rawStatus === 'fail' || hasCritical || score < toleranceSpec.polishThreshold
        ? 'fail'
        : rawStatus === 'warning' ||
            hasMajor ||
            score < toleranceSpec.shipThreshold ||
            (toleranceSpec.minorCountsAsWarning && shotAnomalies.length > 0)
          ? 'warning'
          : 'pass'

    return {
      shotNumber: shot.shotNumber,
      beatId: shot.beatId,
      segmentId: shot.segmentId,
      timecodeRange:
        typeof rawMatch.timecodeRange === 'string' && rawMatch.timecodeRange.trim()
          ? rawMatch.timecodeRange.trim()
          : shot.timecodeRange,
      score,
      status,
      scriptComplianceScore: clampScore(rawMatch.scriptComplianceScore, score),
      scriptComplianceNote:
        typeof rawMatch.scriptComplianceNote === 'string' && rawMatch.scriptComplianceNote.trim()
          ? rawMatch.scriptComplianceNote.trim()
          : 'Matches scripted beat action and framing.',
      visualQualityNote:
        typeof rawMatch.visualQualityNote === 'string' && rawMatch.visualQualityNote.trim()
          ? rawMatch.visualQualityNote.trim()
          : shot.videoClipUrl
            ? 'Video clip inspected.'
            : shot.startFrameUrl
              ? 'Keyframe still inspected (video clip not yet rendered).'
              : 'Evaluated from shot direction and prompt.',
      continuityNote:
        typeof rawMatch.continuityNote === 'string' && rawMatch.continuityNote.trim()
          ? rawMatch.continuityNote.trim()
          : 'Consistent with scene references.',
      hasVideoClip: !!shot.videoClipUrl,
      hasKeyframe: !!shot.startFrameUrl,
      anomalyIds: shotAnomalies.map((a) => a.id),
      ...(typeof rawMatch.fixInstruction === 'string' && rawMatch.fixInstruction.trim()
        ? { fixInstruction: rawMatch.fixInstruction.trim() }
        : {}),
    }
  })

  // 3. Normalize recommendations
  const rawRecs = Array.isArray(raw.recommendations) ? raw.recommendations : []
  const recommendations: SceneVideoRecommendation[] = rawRecs
    .map((item, idx): SceneVideoRecommendation | null => {
      const obj = (item ?? {}) as Record<string, unknown>
      const title = typeof obj.title === 'string' ? obj.title.trim() : ''
      const description = typeof obj.description === 'string' ? obj.description.trim() : ''
      const directorInstruction =
        typeof obj.directorInstruction === 'string' && obj.directorInstruction.trim()
          ? obj.directorInstruction.trim()
          : description || title
      if (!directorInstruction) return null

      const rawCategory = String(obj.category || '').trim() as RecommendationCategory
      const category: RecommendationCategory = VALID_REC_CATEGORIES.has(rawCategory)
        ? rawCategory
        : 'visual_prompt'

      const shotNum = Number(obj.shotNumber)
      const matchedShot =
        (typeof obj.beatId === 'string'
          ? context.shots.find((s) => s.beatId === obj.beatId)
          : undefined) ??
        (typeof obj.segmentId === 'string'
          ? context.shots.find((s) => s.segmentId === obj.segmentId)
          : undefined) ??
        (Number.isInteger(shotNum) && shotNum >= 1 ? context.shots[shotNum - 1] : undefined)

      const rawTarget = String(obj.target || '').trim() as RecommendationTarget
      const isSceneLevelCategory =
        category === 'script_pacing' || category === 'dialogue_polish'
      const isAudioCategory = category === 'audio_sync' || category === 'mixer_edit'
      const target: RecommendationTarget = VALID_TARGETS.has(rawTarget)
        ? rawTarget
        : isAudioCategory
          ? 'audio_mixer'
          : isSceneLevelCategory && !matchedShot
            ? 'scene_director'
            : 'shot_director'

      // If target is shot_director but no shot was matched, bind to first shot with an anomaly or Shot 1
      const effectiveShot =
        target === 'shot_director'
          ? matchedShot ??
            context.shots.find((s) =>
              anomalies.some((a) => a.beatId === s.beatId || a.shotNumber === s.shotNumber)
            ) ??
            context.shots[0]
          : matchedShot

      const priorityRaw = String(obj.priority || '').toLowerCase()
      const priority: 'high' | 'medium' | 'low' =
        priorityRaw === 'high' || priorityRaw === 'medium' || priorityRaw === 'low'
          ? priorityRaw
          : 'medium'

      const impactNum = Number(obj.estimatedArImpact)
      const estimatedArImpact = Number.isFinite(impactNum)
        ? Math.max(1, Math.min(20, Math.round(impactNum)))
        : priority === 'high'
          ? 6
          : priority === 'medium'
            ? 4
            : 2

      let shotPatch: StillDirectorPatch | undefined = normalizeRecommendationShotPatch(
        obj.shotPatch
      )
      if (target === 'shot_director' && !shotPatch) {
        // Synthesize a baseline shotPatch from directorInstruction so applying it always updates direction
        shotPatch = {
          blocking: directorInstruction,
        }
      }

      // Structured non-destructive Production Mixer auto-edit (Clips & Scene stages only)
      let mixerPatch: FlowDirectorMixerPatch | undefined =
        reviewedStage !== 'stills'
          ? normalizeRecommendationMixerPatch(obj.mixerPatch)
          : undefined
      if (
        !mixerPatch &&
        reviewedStage !== 'stills' &&
        (target === 'audio_mixer' || category === 'mixer_edit')
      ) {
        mixerPatch = inferConservativeMixerPatchFromText(
          `${title} ${description} ${directorInstruction}`,
          effectiveShot?.clipDurationSec
        )
      }

      const rawDepth = String(obj.revisionDepth || '').toLowerCase()
      const revisionDepth: 'light' | 'moderate' | 'deep' | undefined =
        target === 'scene_director'
          ? rawDepth === 'deep' || rawDepth === 'moderate' || rawDepth === 'light'
            ? rawDepth
            : 'light'
          : undefined

      return {
        id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `rec-${idx + 1}`,
        title: title || `Director Adjustment ${idx + 1}`,
        description: description || directorInstruction,
        rationale:
          typeof obj.rationale === 'string' && obj.rationale.trim()
            ? obj.rationale.trim()
            : 'Improves visual continuity, script compliance, and audience resonance.',
        priority,
        estimatedArImpact,
        target,
        category,
        shotNumber: effectiveShot?.shotNumber,
        beatId: effectiveShot?.beatId,
        segmentId: effectiveShot?.segmentId,
        timecode:
          typeof obj.timecode === 'string' && obj.timecode.trim()
            ? obj.timecode.trim()
            : effectiveShot?.timecodeRange,
        directorInstruction,
        shotPatch,
        ...(mixerPatch ? { mixerPatch } : {}),
        negativePromptAdditions:
          typeof obj.negativePromptAdditions === 'string' && obj.negativePromptAdditions.trim()
            ? obj.negativePromptAdditions.trim()
            : undefined,
        videoMotionGuidance:
          typeof obj.videoMotionGuidance === 'string' && obj.videoMotionGuidance.trim()
            ? obj.videoMotionGuidance.trim()
            : undefined,
        regenerateKeyframeRecommended: Boolean(obj.regenerateKeyframeRecommended),
        revisionDepth,
        applied: false,
      }
    })
    .filter((rec): rec is SceneVideoRecommendation => rec !== null)

  // Guarantee every shot below the active tolerance bar or with actionable feedback
  // carries concrete fixInstruction so Shot Director auto-populates ready-to-run repair steps.
  const enrichedShotBreakdown: ShotReviewAssessment[] = shotBreakdown.map((shot) => {
    const synthesized = synthesizeFlowDirectorShotFixInstruction({
      shot,
      anomalies,
      recommendations,
      toleranceTier,
    })
    if (!synthesized?.instruction) return shot
    return {
      ...shot,
      fixInstruction: shot.fixInstruction?.trim() || synthesized.instruction,
    }
  })

  // 4. Calibrate unified scene-level score according to active tolerance tier
  const { arScore, directorScore, overallScore } = calibrateSceneReviewScores({
    rawArScore,
    rawDirectorScore,
    rawOverallScore: raw.overallScore,
    previousArScore: context.previousArScore,
    totalShots: context.shots.length,
    shotBreakdown: enrichedShotBreakdown,
    anomalies,
    recommendationsCount: recommendations.length,
    toleranceTier,
  })

  const arLiftDelta = Math.max(0, arScore - rawArScore)
  const stageDimensionDefs = STAGE_DIMENSION_DEFINITIONS[reviewedStage]
  const rawVisualDims = Array.isArray(raw.visualDimensions)
    ? raw.visualDimensions
    : Array.isArray(rawAud.dimensions)
      ? rawAud.dimensions
      : []

  const visualDimensions: PerspectiveDimension[] = stageDimensionDefs.map((def, idx) => {
    const match =
      (rawVisualDims.find(
        (entry: any) =>
          entry &&
          typeof entry === 'object' &&
          (entry.id === def.id ||
            String(entry.name || '').trim().toLowerCase() === def.name.toLowerCase())
      ) as Record<string, unknown> | undefined) ??
      (rawVisualDims[idx] && typeof rawVisualDims[idx] === 'object'
        ? (rawVisualDims[idx] as Record<string, unknown>)
        : undefined)

    let dimScore = clampScore(match?.score, arScore)
    if (arLiftDelta > 0) {
      dimScore = clampScore(dimScore + Math.round(arLiftDelta * 0.8), arScore)
    }
    return {
      id: def.id,
      name: def.name,
      weight: def.weight,
      description: def.description,
      score: dimScore,
      feedback:
        typeof match?.feedback === 'string' && match.feedback.trim()
          ? match.feedback.trim()
          : def.defaultFeedback,
    }
  })

  const audiencePerspective: AudiencePerspectiveReview = {
    arScore,
    summary:
      typeof rawAud.summary === 'string' && rawAud.summary.trim()
        ? rawAud.summary.trim()
        : typeof raw.executiveSummary === 'string' && raw.executiveSummary.trim()
          ? raw.executiveSummary.trim()
          : 'Scene delivers clear visual intent with optional pickups available below.',
    emotionalArcAssessment:
      typeof rawAud.emotionalArcAssessment === 'string' && rawAud.emotionalArcAssessment.trim()
        ? rawAud.emotionalArcAssessment.trim()
        : 'Emotional progression tracks the scripted beats.',
    narrativeClarity:
      typeof rawAud.narrativeClarity === 'string' && rawAud.narrativeClarity.trim()
        ? rawAud.narrativeClarity.trim()
        : 'Story progression is readable across the sequence.',
    pacingAndMomentum:
      typeof rawAud.pacingAndMomentum === 'string' && rawAud.pacingAndMomentum.trim()
        ? rawAud.pacingAndMomentum.trim()
        : 'Shot cadence maintains steady momentum.',
    dimensions: visualDimensions,
  }

  const resolvedLang = normalizeReviewLanguageCode(context.reviewedLanguage || 'en')
  const resolvedLangLabel =
    context.reviewedLanguageLabel || resolveLanguageDisplayName(resolvedLang)

  return {
    sceneId: context.sceneId,
    sceneNumber: context.sceneNumber,
    sceneHeading: context.sceneHeading,
    reviewedLanguage: resolvedLang,
    reviewedLanguageLabel: resolvedLangLabel,
    reviewedSource: context.reviewedSource,
    reviewedStage,
    toleranceTier,
    ...(context.mediaHash ? { mediaHash: context.mediaHash } : {}),
    ...(context.inspectedShotUrls ? { inspectedShotUrls: context.inspectedShotUrls } : {}),
    ...(context.uninspectedShotNumbers && context.uninspectedShotNumbers.length > 0
      ? { uninspectedShotNumbers: context.uninspectedShotNumbers }
      : {}),
    reviewedStreamId: context.reviewedStreamId,
    reviewedStreamLabel: context.reviewedStreamLabel,
    reviewedVideoUrl: context.reviewedVideoUrl,
    reviewedClipCount: context.reviewedClipCount,
    totalShotCount: context.shots.length,
    reviewedKeyframeCount: context.reviewedKeyframeCount,
    referencePlateCount: context.referencePlateCount,
    modelId: context.modelId,
    generatedAt: new Date().toISOString(),
    arScore,
    previousArScore: context.previousArScore,
    directorScore,
    overallScore,
    executiveSummary:
      typeof raw.executiveSummary === 'string' && raw.executiveSummary.trim()
        ? raw.executiveSummary.trim()
        : audiencePerspective.summary,
    visualDimensions,
    audiencePerspective,
    shotBreakdown: enrichedShotBreakdown,
    anomalies,
    recommendations,
  }
}

// ============================================================================
// Main Multimodal Review Execution
// ============================================================================

/**
 * Resolve which media modalities to attach for the 3 distinct review modes:
 * - 'stills': Inspects ONLY shot keyframe stills (`includeKeyframes: true`)
 * - 'shot_clips': Inspects ONLY individual shot video clips (`includeShotClips: true`)
 * - 'rendered_mp4': Inspects ONLY the full rendered scene MP4 stream (`includeRenderedMp4: true`)
 * - 'auto': Picks the highest available stage (Scene -> Clips -> Stills) without mixing Stills & Clips
 */
export function resolveMediaInclusionForSourceMode(args: {
  sourceMode: SceneVideoReviewSourceMode
  hasRenderedStream: boolean
  hasShotClips: boolean
  hasKeyframes: boolean
}): {
  effectiveMode: 'stills' | 'shot_clips' | 'rendered_mp4'
  includeRenderedMp4: boolean
  includeShotClips: boolean
  includeKeyframes: boolean
} {
  const { sourceMode, hasRenderedStream, hasShotClips, hasKeyframes } = args

  if (sourceMode === 'stills') {
    return {
      effectiveMode: 'stills',
      includeRenderedMp4: false,
      includeShotClips: false,
      includeKeyframes: true,
    }
  }

  if (sourceMode === 'shot_clips') {
    return {
      effectiveMode: 'shot_clips',
      includeRenderedMp4: false,
      includeShotClips: hasShotClips,
      // Only fall back to keyframes if no shot clips exist at all
      includeKeyframes: !hasShotClips && hasKeyframes,
    }
  }

  if (sourceMode === 'rendered_mp4') {
    return {
      effectiveMode: 'rendered_mp4',
      includeRenderedMp4: hasRenderedStream,
      includeShotClips: !hasRenderedStream && hasShotClips,
      includeKeyframes: !hasRenderedStream && !hasShotClips && hasKeyframes,
    }
  }

  // 'auto' selects the most complete single stage available (Scene -> Clips -> Stills)
  if (hasRenderedStream) {
    return {
      effectiveMode: 'rendered_mp4',
      includeRenderedMp4: true,
      includeShotClips: false,
      includeKeyframes: false,
    }
  }
  if (hasShotClips) {
    return {
      effectiveMode: 'shot_clips',
      includeRenderedMp4: false,
      includeShotClips: true,
      includeKeyframes: false,
    }
  }
  return {
    effectiveMode: 'stills',
    includeRenderedMp4: false,
    includeShotClips: false,
    includeKeyframes: true,
  }
}

export async function reviewSceneVideoMultimodal(
  input: ReviewSceneVideoInput
): Promise<SceneVideoReviewResult> {
  const sourceMode: SceneVideoReviewSourceMode = input.sourceMode || 'auto'
  const toleranceTier: FlowDirectorToleranceTier = normalizeToleranceTier(input.toleranceTier)
  const selectedStream = selectRenderedStreamForReview(
    input.productionStreams,
    input.renderedSceneUrl,
    input.streamId,
    input.language
  )
  const effectiveLanguage = normalizeReviewLanguageCode(
    input.language || selectedStream?.language || 'en'
  )
  const effectiveLanguageLabel = resolveLanguageDisplayName(effectiveLanguage)
  const shots = buildShotContextLedger(input.scene, input.segments, {
    language: effectiveLanguage,
    sceneTranslation: input.sceneTranslation,
  })
  const shotsWithClips = shots.filter((s) => !!s.videoClipUrl)
  const shotsWithKeyframes = shots.filter((s) => !!s.startFrameUrl)

  const { effectiveMode, includeRenderedMp4, includeShotClips, includeKeyframes } =
    resolveMediaInclusionForSourceMode({
      sourceMode,
      hasRenderedStream: Boolean(selectedStream && selectedStream.url.length > 0),
      hasShotClips: shotsWithClips.length > 0,
      hasKeyframes: shotsWithKeyframes.length > 0,
    })

  const parts: VisionPart[] = []
  let usedAnyGcsFileUri = false
  let inlineBytesUsed = 0
  const gcsVideoRetryList: Array<{ partIndex: number; url: string }> = []

  // 1. Attach Canonical Reference Plates (preferring scene-specific wardrobe & active location version plates)
  let referencePlateCount = 0
  const refCandidates: Array<{ label: string; url: string }> = []
  for (const char of input.references?.characters || []) {
    if (char.type === 'narrator') continue
    const wardrobes = Array.isArray(char.wardrobes) ? char.wardrobes : []
    const sceneWardrobe =
      wardrobes.find((w) => Array.isArray(w.sceneNumbers) && w.sceneNumbers.includes(input.sceneNumber)) ??
      wardrobes.find((w) => w.isDefault) ??
      wardrobes[0]
    const wardrobeUrl =
      sceneWardrobe?.combinedCharacterRefUrl ||
      sceneWardrobe?.headshotUrl ||
      sceneWardrobe?.fullBodyUrl ||
      sceneWardrobe?.previewImageUrl
    const plateUrl = wardrobeUrl || char.referenceImage
    if (plateUrl) {
      const wardrobeTag = sceneWardrobe?.name ? ` (${sceneWardrobe.name})` : ''
      refCandidates.push({
        label: `[CANONICAL CHARACTER REFERENCE — ${char.name}${wardrobeTag}]`,
        url: plateUrl,
      })
    }
  }
  for (const loc of input.references?.locationReferences || []) {
    if (loc.sceneNumbers && !loc.sceneNumbers.includes(input.sceneNumber)) continue
    const versions = Array.isArray(loc.versions) ? loc.versions : []
    const activeVersion = versions
      .filter((v) => v.imageUrl && (v.appliesFromScene == null || v.appliesFromScene <= input.sceneNumber))
      .sort((a, b) => (b.appliesFromScene ?? 0) - (a.appliesFromScene ?? 0))[0]
    const locUrl = activeVersion?.imageUrl || loc.imageUrl
    if (locUrl) {
      const verTag = activeVersion?.name ? ` (${activeVersion.name})` : ''
      refCandidates.push({
        label: `[CANONICAL LOCATION REFERENCE — ${loc.location || loc.name || 'Location'}${verTag}]`,
        url: locUrl,
      })
    }
  }
  for (const obj of input.references?.objectReferences || []) {
    if (
      obj.imageUrl &&
      (!obj.sceneNumbers || obj.sceneNumbers.includes(input.sceneNumber))
    ) {
      refCandidates.push({
        label: `[CANONICAL PROP REFERENCE — ${obj.name}]`,
        url: obj.imageUrl,
      })
    }
  }

  // Reserve a bounded portion of the inline budget (up to 4 MB) for reference plates so clips/stills always fit
  const maxRefInlineBudget = 4 * 1024 * 1024
  for (const candidate of refCandidates.slice(0, MAX_REFERENCE_PLATES)) {
    const remainingRefBudget = Math.min(
      MAX_INLINE_IMAGE_BYTES,
      maxRefInlineBudget - inlineBytesUsed
    )
    if (remainingRefBudget <= 0) break
    const loaded = await fetchMediaBuffer(candidate.url, 'image/jpeg', remainingRefBudget)
    if (loaded) {
      parts.push({ text: candidate.label })
      parts.push({
        inlineData: {
          mimeType: loaded.mimeType,
          data: loaded.buffer.toString('base64'),
        },
      })
      inlineBytesUsed += loaded.buffer.byteLength
      referencePlateCount += 1
    }
  }

  // 2. Attach Rendered Scene MP4 (when Scene mode is selected)
  let attachedRenderedMp4 = false
  if (includeRenderedMp4 && selectedStream) {
    const resolvedVideo = await resolveVideoVisionPart(selectedStream.url, {
      preferFileUri: true,
      maxInlineBytes: Math.max(0, MAX_TOTAL_INLINE_BYTES - inlineBytesUsed),
      projectId: input.projectId,
    })
    if (resolvedVideo) {
      parts.push({
        text: `[RENDERED SCENE MP4 STREAM — ${selectedStream.streamLabel || 'Full Scene Render'}]`,
      })
      const idx = parts.push(resolvedVideo.part) - 1
      attachedRenderedMp4 = true
      inlineBytesUsed += resolvedVideo.inlineBytes
      if (resolvedVideo.usedFileUri) {
        usedAnyGcsFileUri = true
        gcsVideoRetryList.push({ partIndex: idx, url: selectedStream.url })
      }
    }
  }

  // 3. Attach Shot Video Clips (Clips mode, 2 FPS sampling) or Start+End Keyframes (Stills mode)
  let reviewedClipCount = 0
  let reviewedKeyframeCount = 0
  const uninspectedShotNumbers: number[] = []

  for (const shot of shots) {
    let shotVisuallyAttached = false

    if (includeShotClips && shot.videoClipUrl) {
      if (reviewedClipCount < MAX_SHOT_CLIPS_IN_PROMPT) {
        const remainingBudget = Math.max(0, MAX_TOTAL_INLINE_BYTES - inlineBytesUsed)
        const resolvedClip = await resolveVideoVisionPart(shot.videoClipUrl, {
          preferFileUri: true,
          maxInlineBytes: remainingBudget,
          projectId: input.projectId,
          videoMetadata: { fps: 2 },
        })
        if (resolvedClip) {
          parts.push({
            text: `[SHOT #${shot.shotNumber} VIDEO CLIP (MP4) — beatId="${shot.beatId}"${shot.segmentId ? `, segmentId="${shot.segmentId}"` : ''}, timecode="${shot.timecodeRange}"]`,
          })
          const idx = parts.push(resolvedClip.part) - 1
          reviewedClipCount += 1
          inlineBytesUsed += resolvedClip.inlineBytes
          shotVisuallyAttached = true
          if (resolvedClip.usedFileUri) {
            usedAnyGcsFileUri = true
            gcsVideoRetryList.push({ partIndex: idx, url: shot.videoClipUrl })
          }
        }
      }
      if (!shotVisuallyAttached) {
        uninspectedShotNumbers.push(shot.shotNumber)
      }
    }

    if (includeKeyframes && shot.startFrameUrl) {
      if (reviewedKeyframeCount < MAX_KEYFRAMES_IN_PROMPT) {
        const remainingBudget = Math.min(
          MAX_INLINE_IMAGE_BYTES,
          Math.max(0, MAX_TOTAL_INLINE_BYTES - inlineBytesUsed)
        )
        if (remainingBudget > 0) {
          const startLoaded = await fetchMediaBuffer(shot.startFrameUrl, 'image/jpeg', remainingBudget)
          if (startLoaded) {
            parts.push({
              text: `[SHOT #${shot.shotNumber} START KEYFRAME STILL — beatId="${shot.beatId}"]`,
            })
            parts.push({
              inlineData: {
                mimeType: startLoaded.mimeType,
                data: startLoaded.buffer.toString('base64'),
              },
            })
            inlineBytesUsed += startLoaded.buffer.byteLength
            reviewedKeyframeCount += 1
            shotVisuallyAttached = true
          }
        }
        // Attach dedicated End Keyframe when present & distinct so FlowDirector inspects F2V pairs
        if (
          shot.endFrameUrl &&
          shot.endFrameUrl.trim() !== shot.startFrameUrl.trim()
        ) {
          const endBudget = Math.min(
            MAX_INLINE_IMAGE_BYTES,
            Math.max(0, MAX_TOTAL_INLINE_BYTES - inlineBytesUsed)
          )
          if (endBudget > 0) {
            const endLoaded = await fetchMediaBuffer(shot.endFrameUrl, 'image/jpeg', endBudget)
            if (endLoaded) {
              parts.push({
                text: `[SHOT #${shot.shotNumber} END KEYFRAME STILL — beatId="${shot.beatId}"]`,
              })
              parts.push({
                inlineData: {
                  mimeType: endLoaded.mimeType,
                  data: endLoaded.buffer.toString('base64'),
                },
              })
              inlineBytesUsed += endLoaded.buffer.byteLength
            }
          }
        }
      }
      if (!shotVisuallyAttached) {
        uninspectedShotNumbers.push(shot.shotNumber)
      }
    }
  }

  // Prevent silent text-only hallucinations when the requested stage's media failed to load
  if (!attachedRenderedMp4 && reviewedClipCount === 0 && reviewedKeyframeCount === 0) {
    if (effectiveMode === 'rendered_mp4') {
      throw new Error(
        'Could not load the rendered Scene MP4 for visual inspection (it may exceed the inline video limit). Render or re-export the scene MP4, or review Clips/Stills directly.'
      )
    }
    if (effectiveMode === 'shot_clips') {
      throw new Error(
        'No rendered shot clips could be loaded for Clips inspection. Render at least one clip first, or switch FlowDirector to Stills mode.'
      )
    }
    throw new Error(
      'No shot stills/keyframes exist yet to inspect. Generate Stills first before running FlowDirector.'
    )
  }

  const reviewedSource: ResolvedReviewSource =
    attachedRenderedMp4 && reviewedClipCount > 0
      ? 'hybrid'
      : attachedRenderedMp4
        ? 'rendered_mp4'
        : reviewedClipCount > 0
          ? 'shot_clips'
          : 'keyframes_only'
  const reviewedStage: FlowDirectorReviewStage = reviewStageFromSource(reviewedSource)

  const { mediaHash, inspectedShotUrls } = computeFlowDirectorStageMediaHash({
    stage: reviewedStage,
    shots,
    renderedStreamUrl: selectedStream?.url ?? null,
  })

  // 4. Append Full Screenplay, Shot Ledger & Schema Instructions
  const promptText = buildSceneTextPrompt({
    sceneNumber: input.sceneNumber,
    scene: input.scene,
    shots,
    reviewedSource,
    streamLabel: selectedStream?.streamLabel,
    references: input.references,
    previousArScore: input.previousArScore,
    language: effectiveLanguage,
    sceneTranslation: input.sceneTranslation,
    toleranceTier,
  })
  parts.push({ text: promptText })

  const preferredModel = getAudienceResonanceModel() || getGeminiTextModel('flash')
  const mediaResolution =
    reviewedStage === 'stills' ? 'MEDIA_RESOLUTION_HIGH' : 'MEDIA_RESOLUTION_MEDIUM'
  let visionResponse

  try {
    visionResponse = await generateWithVision(parts, {
      model: preferredModel,
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.2,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      mediaResolution,
      thinkingLevel: 'low',
      timeoutMs: 120_000,
    })
  } catch (err) {
    // If Vertex AI rejected a gs:// fileUri (e.g. cross-project IAM or bucket ACL),
    // automatically convert gs:// video parts to inline base64 (within safe cap) and retry.
    if (usedAnyGcsFileUri && gcsVideoRetryList.length > 0) {
      console.warn(
        '[SceneVideoReviewer] Retrying multimodal review with inline video bytes after fileData error:',
        err instanceof Error ? err.message : String(err)
      )
      const fallbackParts = [...parts]
      let retryInlineBytes = inlineBytesUsed
      for (const item of gcsVideoRetryList) {
        const remaining = Math.max(0, MAX_TOTAL_INLINE_BYTES - retryInlineBytes)
        if (remaining <= 0) break
        const loaded = await fetchMediaBuffer(item.url, 'video/mp4', remaining)
        if (loaded) {
          fallbackParts[item.partIndex] = {
            inlineData: {
              mimeType: loaded.mimeType,
              data: loaded.buffer.toString('base64'),
            },
          }
          retryInlineBytes += loaded.buffer.byteLength
        }
      }
      visionResponse = await generateWithVision(fallbackParts, {
        model: preferredModel,
        systemInstruction: SYSTEM_INSTRUCTION,
        temperature: 0.2,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
        mediaResolution,
        thinkingLevel: 'low',
        timeoutMs: 120_000,
      })
    } else {
      throw err
    }
  }

  const parsed = safeParseJsonFromText(visionResponse.text) as Record<string, unknown>
  const heading =
    typeof input.scene.heading === 'string'
      ? input.scene.heading
      : (input.scene.heading as { text?: string } | undefined)?.text

  return normalizeReviewResult(parsed, {
    sceneId: input.sceneId,
    sceneNumber: input.sceneNumber,
    sceneHeading: heading,
    reviewedLanguage: effectiveLanguage,
    reviewedLanguageLabel: effectiveLanguageLabel,
    reviewedSource,
    reviewedStage,
    toleranceTier,
    mediaHash,
    inspectedShotUrls,
    uninspectedShotNumbers,
    reviewedStreamId: selectedStream?.streamId,
    reviewedStreamLabel: selectedStream?.streamLabel,
    reviewedVideoUrl: selectedStream?.url ?? shotsWithClips[0]?.videoClipUrl,
    reviewedClipCount,
    reviewedKeyframeCount,
    referencePlateCount,
    shots,
    modelId: visionResponse.modelId || preferredModel,
    previousArScore: input.previousArScore,
  })
}

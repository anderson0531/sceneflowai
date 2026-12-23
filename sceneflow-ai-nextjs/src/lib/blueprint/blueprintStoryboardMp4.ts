/**
 * Blueprint Storyboard → Downloadable 1080p MP4 Pipeline.
 *
 * Compiles a Client Blueprint's illustrated beats + per-chapter narrated audio
 * + optional instrumental underscore into a Cloud Run FFmpeg `RenderJobSpec`
 * (`1080p`, `24fps`, subtle Ken Burns motion & smooth dissolves).
 *
 * Respects the provider's configurable `storyboardMp4Policy` on `ProducerProfile`:
 *  - `disabled`             — MP4 download hidden/rejected (browser player only)
 *  - `watermarked_preview`  — Free watermarked preview for family buy-in
 *  - `paid_addon`           — Clean 1080p MP4 sold as standalone $79–$149 deliverable
 *  - `included`             — Clean 1080p MP4 included free with Blueprint Pass
 */

import crypto from 'crypto'
import { v4 as uuidv4 } from 'uuid'
import CollabSession from '@/models/CollabSession'
import RenderJob from '@/models/RenderJob'
import { uploadJobSpec, getOutputPath } from '@/lib/gcs/renderStorage'
import { triggerCloudRunJob, isCloudRunJobsEnabled } from '@/lib/video/CloudRunJobsService'
import type {
  KenBurnsSettings,
  RenderAudioClip,
  RenderJobSpec,
  RenderSegment,
} from '@/lib/video/renderTypes'
import type {
  BlueprintSessionPayload,
  BlueprintShareSettings,
  BlueprintStoryboardMp4Entry,
} from '@/lib/blueprint/shareTypes'
import type { StoryboardMp4Policy } from '@/lib/producer/producerProfileService'
import { resolveBeatAudioForLanguage } from '@/lib/blueprint/storyboardPlayerHelpers'
import { resolveBeatIllustrationUrl } from '@/lib/blueprint/mergeBeatIllustrations'
import { resolveShareChapterMusicSource } from '@/lib/blueprint/chapterBackgroundMusic'
import { getAppBaseUrl } from '@/lib/email/resendClient'
import { sendAutomatedClientPortalEmail } from '@/lib/intake/automatedClientBlueprint'

const DEFAULT_SILENT_BEAT_DURATION_SEC = 8
const TRANSITION_OVERLAP_SEC = 0.5

const KEN_BURNS_CYCLE: readonly KenBurnsSettings[] = [
  { zoomStart: 1.0, zoomEnd: 1.1, panX: 0.08, panY: 0, easing: 'smooth' },
  { zoomStart: 1.1, zoomEnd: 1.0, panX: -0.08, panY: -0.04, easing: 'drift' },
  { zoomStart: 1.0, zoomEnd: 1.12, panX: 0, panY: -0.06, easing: 'smooth' },
  { zoomStart: 1.08, zoomEnd: 1.0, panX: 0.06, panY: 0.04, easing: 'drift' },
]

export interface StoryboardMp4AccessDecision {
  policy: StoryboardMp4Policy
  allowed: boolean
  watermarked: boolean
  unlocked: boolean
  addonPriceUsd: number
  checkoutUrl: string | null
  reason?: string
}

export function resolveStoryboardMp4AccessPolicy(
  shareSettings?: BlueprintShareSettings | null
): StoryboardMp4AccessDecision {
  const cfg = shareSettings?.brandProfileSnapshot?.blueprintDeliveryConfig
  const policy: StoryboardMp4Policy =
    shareSettings?.storyboardMp4Policy ?? cfg?.storyboardMp4Policy ?? 'watermarked_preview'
  const addonPriceUsd = Number(
    shareSettings?.storyboardMp4AddonPriceUsd ?? cfg?.storyboardMp4AddonPriceUsd ?? 99
  )
  const checkoutUrl =
    shareSettings?.storyboardMp4CheckoutUrl ?? cfg?.storyboardMp4CheckoutUrl ?? null
  const unlocked = Boolean(shareSettings?.storyboardMp4Unlocked)

  if (policy === 'disabled') {
    return {
      policy,
      allowed: false,
      watermarked: false,
      unlocked: false,
      addonPriceUsd,
      checkoutUrl,
      reason: 'Storyboard MP4 downloads are disabled for this studio.',
    }
  }

  if (policy === 'included') {
    return {
      policy,
      allowed: true,
      watermarked: false,
      unlocked: true,
      addonPriceUsd,
      checkoutUrl,
    }
  }

  if (policy === 'paid_addon') {
    if (unlocked) {
      return {
        policy,
        allowed: true,
        watermarked: false,
        unlocked: true,
        addonPriceUsd,
        checkoutUrl,
      }
    }
    return {
      policy,
      allowed: false,
      watermarked: false,
      unlocked: false,
      addonPriceUsd,
      checkoutUrl,
      reason: `Clean 1080p Storyboard Film is available as a $${addonPriceUsd} add-on deliverable.`,
    }
  }

  // Default: 'watermarked_preview'
  return {
    policy: 'watermarked_preview',
    allowed: true,
    watermarked: !unlocked,
    unlocked,
    addonPriceUsd,
    checkoutUrl,
  }
}

export interface BuiltBlueprintStoryboardSpec {
  jobSpec: RenderJobSpec
  sourceHash: string
  totalDurationSec: number
  segmentCount: number
  audioClipCount: number
}

export function buildBlueprintStoryboardRenderSpec(input: {
  jobId: string
  projectId: string
  sessionId: string
  payload: BlueprintSessionPayload
  language: string
  watermarked: boolean
  origin?: string
}): BuiltBlueprintStoryboardSpec | { error: string } {
  const treatment = (input.payload.treatment || {}) as Record<string, any>
  const rawBeats = Array.isArray(treatment.beats) ? treatment.beats : []
  const lang = (input.language || input.payload.sectionAudioLanguage || 'en').trim().toLowerCase()
  const resolvedBeatAudio = resolveBeatAudioForLanguage(input.payload.beatAudioByLanguage, lang)
  const beatAudioMap = resolvedBeatAudio.beatAudioMap || {}

  const segments: RenderSegment[] = []
  const audioClips: RenderAudioClip[] = []
  let cursorSec = 0

  for (let i = 0; i < rawBeats.length; i++) {
    const beat = rawBeats[i] || {}
    const imageUrl =
      resolveBeatIllustrationUrl(beat) ||
      (i === 0 ? input.payload.heroImageUrl || String(treatment.heroImageUrl || '') : '')
    if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) continue

    const beatAudio = beatAudioMap[String(i)]
    const durationFromAudio =
      beatAudio?.durationMs && Number.isFinite(beatAudio.durationMs) && beatAudio.durationMs > 500
        ? Math.max(4, Math.ceil((beatAudio.durationMs / 1000) * 10) / 10 + 0.6)
        : null
    const durationFromBeat =
      typeof beat.estimatedDurationSec === 'number' && beat.estimatedDurationSec > 2
        ? beat.estimatedDurationSec
        : typeof beat.minutes === 'number' && beat.minutes > 0
          ? Math.min(25, Math.max(6, Math.round(beat.minutes * 6)))
          : null

    const rawDuration = durationFromAudio ?? durationFromBeat ?? DEFAULT_SILENT_BEAT_DURATION_SEC
    const isFirst = segments.length === 0
    const segmentDuration = isFirst ? rawDuration : rawDuration + TRANSITION_OVERLAP_SEC

    segments.push({
      segmentId: `bp-beat-${i + 1}`,
      imageUrl,
      startTime: Number(cursorSec.toFixed(2)),
      duration: Number(segmentDuration.toFixed(2)),
      kenBurns: KEN_BURNS_CYCLE[i % KEN_BURNS_CYCLE.length],
      ...(isFirst
        ? {}
        : {
            transitionIn: 'dissolve' as const,
            transitionInSec: TRANSITION_OVERLAP_SEC,
          }),
    })

    if (beatAudio?.url && /^https?:\/\//i.test(beatAudio.url)) {
      audioClips.push({
        url: beatAudio.url,
        startTime: Number((cursorSec + (isFirst ? 0.25 : TRANSITION_OVERLAP_SEC)).toFixed(2)),
        duration: Number(
          (
            (beatAudio.durationMs && beatAudio.durationMs > 0
              ? beatAudio.durationMs / 1000
              : rawDuration - 0.5)
          ).toFixed(2)
        ),
        volume: 1.0,
        type: 'narration',
      })
    }

    cursorSec += rawDuration
  }

  if (segments.length === 0) {
    return {
      error: 'No illustrated storyboard chapters are ready to render yet.',
    }
  }

  const totalDurationSec = Number(cursorSec.toFixed(2))

  // Add story-matched background underscore at 30% of previous level (0.06 vs 0.20)
  // so narration remains crisp and effortless to understand.
  const resolvedMusic = resolveShareChapterMusicSource({
    chapterMusicUrl: input.payload.chapterMusicUrl,
    chapterMusicMood: input.payload.chapterMusicMood,
    treatment,
  })
  const musicTrackUrl =
    resolvedMusic.mode === 'url' && /^https?:\/\//i.test(resolvedMusic.url)
      ? resolvedMusic.url
      : null
  if (musicTrackUrl) {
    audioClips.push({
      url: musicTrackUrl,
      startTime: 0,
      duration: totalDurationSec,
      volume: 0.06,
      type: 'music',
    })
  }

  const hashPayload = JSON.stringify({
    lang,
    watermarked: input.watermarked,
    segments: segments.map((s) => ({ id: s.segmentId, url: s.imageUrl, d: s.duration })),
    audio: audioClips.map((a) => ({ url: a.url, s: a.startTime, d: a.duration })),
  })
  const sourceHash = crypto.createHash('sha256').update(hashPayload).digest('hex').slice(0, 16)

  const baseOrigin = (input.origin || getAppBaseUrl()).replace(/\/$/, '')
  const callbackUrl = `${baseOrigin}/api/export/render-callback`
  const title = String(treatment.title || 'Storyboard Blueprint Film').trim()

  const jobSpec: RenderJobSpec = {
    jobId: input.jobId,
    projectId: input.projectId,
    sceneId: input.sessionId,
    projectTitle: input.watermarked ? `${title} (Preview)` : title,
    // Cloud Run FFmpeg worker handles `project_animatic` natively with zero container changes
    renderType: 'project_animatic',
    streamType: 'animatic',
    resolution: '1080p',
    fps: 24,
    segments,
    audioClips,
    outputPath: getOutputPath(input.jobId),
    callbackUrl,
    createdAt: new Date().toISOString(),
    language: lang,
    includeSubtitles: false,
    kenBurnsConfig: {
      intensity: 'subtle',
      transitionStyle: 'crossfade',
      transitionDuration: TRANSITION_OVERLAP_SEC,
    },
  }

  return {
    jobSpec,
    sourceHash,
    totalDurationSec,
    segmentCount: segments.length,
    audioClipCount: audioClips.length,
  }
}

export async function enqueueBlueprintStoryboardMp4Render(input: {
  session: CollabSession
  payload: BlueprintSessionPayload
  language: string
  origin?: string
  /** True when initiated by the authenticated Blueprint creator in Studio. */
  ownerBypass?: boolean
}): Promise<
  | {
      ok: true
      cached: boolean
      entry: BlueprintStoryboardMp4Entry
      access: StoryboardMp4AccessDecision
    }
  | {
      ok: false
      status: number
      error: string
      access?: StoryboardMp4AccessDecision
    }
> {
  const baseAccess = resolveStoryboardMp4AccessPolicy(input.payload.shareSettings)
  const access: StoryboardMp4AccessDecision = input.ownerBypass
    ? {
        ...baseAccess,
        allowed: true,
        watermarked: false,
        unlocked: true,
      }
    : baseAccess
  if (!access.allowed) {
    return {
      ok: false,
      status: access.policy === 'paid_addon' ? 402 : 403,
      error: access.reason || 'Storyboard MP4 download is not available.',
      access,
    }
  }

  const lang = (input.language || input.payload.sectionAudioLanguage || 'en').trim().toLowerCase()
  const sessionId = String((input.session as { id?: string }).id || '')
  const projectId = String(
    (input.session as { project_id?: string }).project_id || input.payload.projectId || ''
  )
  const ownerUserId = String((input.session as { owner_user_id?: string }).owner_user_id || '')

  if (!projectId || !ownerUserId) {
    return {
      ok: false,
      status: 400,
      error: 'Blueprint session is missing project or owner reference.',
      access,
    }
  }

  const jobId = uuidv4()
  const built = buildBlueprintStoryboardRenderSpec({
    jobId,
    projectId,
    sessionId,
    payload: input.payload,
    language: lang,
    watermarked: access.watermarked,
    origin: input.origin,
  })
  if ('error' in built) {
    return { ok: false, status: 400, error: built.error, access }
  }

  // Return cached completed or in-flight MP4 render if content hash matches
  const existingMap = input.payload.storyboardMp4ByLanguage || {}
  const existing = existingMap[lang]
  if (
    existing &&
    existing.sourceHash === built.sourceHash &&
    existing.watermarked === access.watermarked &&
    (existing.status === 'completed' ||
      existing.status === 'queued' ||
      existing.status === 'processing')
  ) {
    return { ok: true, cached: true, entry: existing, access }
  }

  if (!isCloudRunJobsEnabled()) {
    return {
      ok: false,
      status: 503,
      error: 'Cloud Run MP4 rendering is not configured in this environment.',
      access,
    }
  }

  const specPath = await uploadJobSpec(built.jobSpec)

  try {
    await RenderJob.create({
      id: jobId,
      project_id: projectId,
      scene_id: sessionId,
      user_id: ownerUserId,
      status: 'QUEUED',
      progress: 0,
      resolution: '1080p',
      language: lang,
      include_subtitles: false,
      render_type: 'blueprint_storyboard',
      stream_type: 'animatic',
      estimated_duration: built.totalDurationSec,
    })
  } catch (dbErr) {
    console.warn('[blueprintStoryboardMp4] RenderJob insert warning:', dbErr)
  }

  try {
    await triggerCloudRunJob(jobId, specPath)
  } catch (triggerErr) {
    await RenderJob.update(
      { status: 'FAILED', error: String(triggerErr) },
      { where: { id: jobId } }
    ).catch(() => undefined)
    return {
      ok: false,
      status: 500,
      error: 'Failed to launch Storyboard MP4 render job.',
      access,
    }
  }

  const entry: BlueprintStoryboardMp4Entry = {
    jobId,
    status: 'queued',
    sourceHash: built.sourceHash,
    watermarked: access.watermarked,
    language: lang,
    requestedAt: new Date().toISOString(),
  }

  await CollabSession.update(
    {
      payload: {
        ...input.payload,
        storyboardMp4ByLanguage: {
          ...existingMap,
          [lang]: entry,
        },
      } as unknown as Record<string, unknown>,
    },
    { where: { id: sessionId } }
  )

  return { ok: true, cached: false, entry, access }
}

/**
 * Handles Cloud Run callback completion/failure for `render_type === 'blueprint_storyboard'`.
 * Persists the signed MP4 URL onto the `CollabSession` payload and idempotently emails
 * the customer their 1080p Storyboard Film download link.
 */
export async function handleBlueprintStoryboardRenderCallback(input: {
  sessionId: string
  jobId: string
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED'
  downloadUrl?: string | null
  error?: string | null
  language?: string | null
}): Promise<{ updated: boolean; emailSent: boolean }> {
  const session = await CollabSession.findByPk(input.sessionId).catch(() => null)
  if (!session) return { updated: false, emailSent: false }

  const payload = (session.payload || {}) as unknown as BlueprintSessionPayload
  const lang = (input.language || payload.sectionAudioLanguage || 'en').trim().toLowerCase()
  const existingMap = { ...(payload.storyboardMp4ByLanguage || {}) }
  const prev = existingMap[lang]

  const mappedStatus: BlueprintStoryboardMp4Entry['status'] =
    input.status === 'COMPLETED'
      ? 'completed'
      : input.status === 'FAILED'
        ? 'failed'
        : input.status === 'PROCESSING'
          ? 'processing'
          : 'queued'

  const nowIso = new Date().toISOString()
  let emailSent = false
  let emailedAt = prev?.emailedAt

  if (
    mappedStatus === 'completed' &&
    input.downloadUrl &&
    !emailedAt &&
    payload.shareSettings?.customerEmail
  ) {
    const brandName =
      payload.shareSettings?.brandProfileSnapshot?.brandName ||
      payload.ownerDisplayName ||
      'Production Studio'
    const title = String((payload.treatment as Record<string, any>)?.title || 'Your Storyboard Film')
    emailSent = await sendAutomatedClientPortalEmail({
      toEmail: payload.shareSettings.customerEmail,
      customerName: payload.shareSettings.customerName,
      brandName,
      subject: `${brandName} — Your 1080p Storyboard Film MP4 Is Ready: "${title}"`,
      heading: 'Your 1080p Storyboard Film Is Ready to Download',
      paragraphs: [
        `Hi ${payload.shareSettings.customerName || 'there'},`,
        `Your narrated 1080p Storyboard Film MP4 for "${title}" has finished rendering and is ready to download or share with family and teammates.`,
      ],
      ctaLabel: 'Download 1080p Storyboard MP4',
      ctaUrl: input.downloadUrl,
    })
    if (emailSent) {
      emailedAt = nowIso
    }
  }

  existingMap[lang] = {
    jobId: input.jobId,
    status: mappedStatus,
    downloadUrl: input.downloadUrl || prev?.downloadUrl,
    sourceHash: prev?.sourceHash || '',
    watermarked: prev?.watermarked ?? false,
    language: lang,
    requestedAt: prev?.requestedAt || nowIso,
    ...(mappedStatus === 'completed' ? { completedAt: nowIso } : {}),
    ...(input.error ? { error: input.error } : {}),
    ...(emailedAt ? { emailedAt } : {}),
  }

  await CollabSession.update(
    {
      payload: {
        ...payload,
        storyboardMp4ByLanguage: existingMap,
      } as unknown as Record<string, unknown>,
    },
    { where: { id: input.sessionId } }
  )

  return { updated: true, emailSent }
}

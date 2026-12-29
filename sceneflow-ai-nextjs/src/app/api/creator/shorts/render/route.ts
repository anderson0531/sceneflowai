import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import {
  buildCaptionCuesFromSpokenSegments,
  compileKineticCaptionsToRenderOverlays,
  type KineticCaptionRenderOverlay,
  type KineticCaptionStyleId,
} from '@/lib/creator/kineticCaptionsEngine'
import type { ShortsReframeMode } from '@/lib/creator/shortsAndAutopilot'
import {
  isCompositeHostLayout,
  resolvePortraitReframeForUploadedLayout,
  type UploadedClipLayout,
} from '@/lib/creator/uploadedClipLayout'

export const runtime = 'nodejs'
export const maxDuration = 60

interface RenderShortBody {
  projectId: string
  sceneId?: string
  sceneNumber?: number
  sourceVideoUrl: string
  startSec?: number
  endSec?: number
  hookBanner?: string
  spokenExcerpt?: string
  reframeMode?: ShortsReframeMode
  uploadedClipLayout?: UploadedClipLayout
  captionStyle?: KineticCaptionStyleId
  includeCaptions?: boolean
  musicAudioUrl?: string
  language?: string
  loudnessTarget?: 'web-14lufs' | 'podcast-16lufs' | 'broadcast-24lkfs' | 'off'
}

/**
 * POST /api/creator/shorts/render
 *
 * Pillar 6 (1-Click 9:16 Viral Shorts Cloud Run FFmpeg Renderer):
 * Submits a real `1080×1920` (9:16) Cloud Run FFmpeg render job using the chosen
 * `portraitFramingMode` (`crop_fill`, `split_screen`, `blur_pillarbox`), burned-in
 * viral kinetic captions + top hook banner, and `-14 LUFS` + real-time sidechain
 * music ducking. Returns `{ jobId, pollUrl }` for client polling.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id || session?.user?.email
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json()) as RenderShortBody
    const {
      projectId,
      sceneId = `short-${Date.now()}`,
      sceneNumber = 1,
      sourceVideoUrl,
      startSec = 0,
      endSec = 35,
      hookBanner = '',
      spokenExcerpt = '',
      reframeMode = 'crop_fill',
      uploadedClipLayout,
      captionStyle = 'hormozi_pop',
      includeCaptions = true,
      musicAudioUrl,
      language = 'en',
      loudnessTarget = 'web-14lufs',
    } = body

    if (!projectId?.trim() || !sourceVideoUrl?.trim()) {
      return NextResponse.json(
        { error: 'projectId and sourceVideoUrl are required' },
        { status: 400 }
      )
    }

    const trimStart = Math.max(0, Number(startSec) || 0)
    const durationSec = Math.max(5, Math.min(90, (Number(endSec) || trimStart + 35) - trimStart))
    const trimEnd = trimStart + durationSec

    const effectiveReframe: ShortsReframeMode =
      reframeMode === 'crop_fill' && isCompositeHostLayout(uploadedClipLayout)
        ? (resolvePortraitReframeForUploadedLayout(uploadedClipLayout) as ShortsReframeMode)
        : reframeMode

    const ffReframe =
      effectiveReframe === 'split_lr_stack' ||
      effectiveReframe === 'pip_br_stack' ||
      effectiveReframe === 'pip_bl_stack' ||
      effectiveReframe === 'pip_tr_stack' ||
      effectiveReframe === 'pip_tl_stack' ||
      effectiveReframe === 'split_screen' ||
      effectiveReframe === 'blur_pillarbox'
        ? effectiveReframe
        : 'crop_fill'

    const textOverlays: KineticCaptionRenderOverlay[] = []

    if (hookBanner.trim()) {
      textOverlays.push({
        id: 'short-hook-banner',
        text: hookBanner.trim().toUpperCase(),
        position: { x: 50, y: 14, anchor: 'center' },
        style: {
          fontFamily: 'Montserrat',
          fontSize: 4.2,
          fontWeight: 900,
          color: '#FFFFFF',
          backgroundColor: '#09090B',
          backgroundOpacity: 0.78,
          textShadow: true,
        },
        timing: {
          startTime: 0,
          duration: Math.min(4.5, durationSec),
          fadeInMs: 120,
          fadeOutMs: 220,
        },
      })
    }

    if (includeCaptions && spokenExcerpt.trim()) {
      const cues = buildCaptionCuesFromSpokenSegments(
        [{ text: spokenExcerpt.trim(), startSec: 0, endSec: durationSec }],
        captionStyle
      )
      textOverlays.push(...compileKineticCaptionsToRenderOverlays(cues, captionStyle, '9:16'))
    }

    const origin = req.nextUrl.origin
    const renderEndpoint = `${origin}/api/scene/${encodeURIComponent(sceneId)}/render`

    const forwardRes = await fetch(renderEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: req.headers.get('cookie') || '',
      },
      body: JSON.stringify({
        projectId,
        sceneNumber,
        resolution: '1080p',
        aspectRatio: '9:16',
        portraitFramingMode: ffReframe,
        sidechainDuckMusic: Boolean(musicAudioUrl),
        loudnessTarget,
        encodeQuality: 'delivery',
        segments: [
          {
            segmentId: `short-seg-1`,
            sequenceIndex: 0,
            videoUrl: sourceVideoUrl.trim(),
            startTime: 0,
            endTime: durationSec,
            videoTrimInSec: trimStart,
            videoTrimOutSec: trimEnd,
            includeAudio: true,
            audioSource: 'original',
            audioVolume: 1.0,
            portraitFramingMode: ffReframe,
          },
        ],
        audioConfig: {
          includeNarration: false,
          includeDialogue: false,
          includeMusic: Boolean(musicAudioUrl),
          includeSfx: false,
          includeSegmentAudio: true,
          language,
          narrationVolume: 1.0,
          dialogueVolume: 1.0,
          musicVolume: 0.35,
          sfxVolume: 0.8,
          segmentAudioVolume: 1.0,
          autoDuckMusic: Boolean(musicAudioUrl),
          loudnessTarget,
        },
        audioData: musicAudioUrl
          ? { musicUrl: musicAudioUrl, musicDuration: durationSec }
          : undefined,
        textOverlays,
      }),
    })

    const data = await forwardRes.json().catch(() => ({}))
    if (!forwardRes.ok) {
      return NextResponse.json(
        { error: data?.error || `Shorts render failed (${forwardRes.status})` },
        { status: forwardRes.status }
      )
    }

    return NextResponse.json({
      success: true,
      jobId: data.jobId,
      status: data.status || 'PROCESSING',
      pollUrl: `/api/scene/${encodeURIComponent(sceneId)}/render?jobId=${encodeURIComponent(data.jobId || '')}`,
      aspectRatio: '9:16',
      portraitFramingMode: ffReframe,
      durationSec,
    })
  } catch (error) {
    console.error('[Creator Shorts Render] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Shorts render failed' },
      { status: 500 }
    )
  }
}

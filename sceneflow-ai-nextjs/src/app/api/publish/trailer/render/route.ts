/**
 * Beat-woven promo trailer render in the project's source frame.
 *
 * Starts the stitch and returns the job id. The browser polls job status.
 * Waiting here used to outlive the gateway and the finished file was lost.
 *
 * POST /api/publish/trailer/render
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { PROMO_AUDIO_MIX } from '@/lib/publish/promoAudioMix'
import { promoShotIncluded, promoStudioWatermarkPayload } from '@/lib/publish/promoTimeline'
import type { PromoTrailerBeatPlan } from '@/types/publishingAssets'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await request.json()) as {
      projectId?: string
      videoUrl?: string
      beatPlan?: PromoTrailerBeatPlan[]
      targetDurationSec?: number
      title?: string
      narrationAudioUrl?: string
      /** Seconds of picture before the narration voice begins. */
      narrationStartSec?: number
      /** Shot-aligned narration overlay cues (preferred when present). */
      narrationCues?: Array<{
        id?: string
        url: string
        startTime: number
        duration?: number
        volume?: number
      }>
      musicAudioUrl?: string
      promoSceneId?: string
      aspect?: '16:9' | '9:16'
      language?: string
      /** Missing or true burns in SceneFlow Studio. False leaves the file clean. */
      watermarkEnabled?: boolean
    }

    const projectId = (body.projectId || '').trim()
    const fallbackVideoUrl = (body.videoUrl || '').trim()
    const beatPlan = body.beatPlan || []
    const targetDurationSec = body.targetDurationSec || 60
    const aspectRatio = body.aspect === '9:16' ? '9:16' : '16:9'
    const language = body.language?.trim() || 'en'

    if (!projectId || beatPlan.length === 0) {
      return NextResponse.json(
        { error: 'projectId and beatPlan are required' },
        { status: 400 }
      )
    }

    const playingPlan = beatPlan.filter((beat) => promoShotIncluded(beat))
    const clipSegments = playingPlan
      .map((beat, idx) => {
        const videoUrl = (beat.videoUrl || fallbackVideoUrl || '').trim()
        const imageUrl = !videoUrl ? (beat.imageUrl || beat.frameUrl || '').trim() : ''
        const mediaUrl = videoUrl || imageUrl
        if (!mediaUrl) return null
        const isStill = !videoUrl && !!imageUrl
        const duration = beat.durationSec ?? beat.endSec - beat.startSec
        return {
          segmentId: `beat-${beat.beatId}-${idx}`,
          sequenceIndex: idx,
          videoUrl: mediaUrl,
          ...(isStill ? { assetType: 'image' as const } : {}),
          startTime: beat.videoUrl || isStill ? 0 : beat.startSec,
          endTime: beat.videoUrl || isStill ? Math.max(0.5, duration) : beat.endSec,
          audioSource: isStill ? ('none' as const) : ('original' as const),
          audioVolume: isStill ? 0 : PROMO_AUDIO_MIX.clip,
          ...(isStill ? { holdStyle: 'push' as const } : {}),
          pauseDuration: 0,
        }
      })
      .filter(Boolean) as Array<{
      segmentId: string
      sequenceIndex: number
      videoUrl: string
      assetType?: 'video' | 'image'
      startTime: number
      endTime: number
      audioSource: 'original' | 'none'
      audioVolume: number
      holdStyle?: 'freeze' | 'push' | 'pingpong'
      pauseDuration: number
    }>

    if (clipSegments.length === 0 && !fallbackVideoUrl) {
      return NextResponse.json(
        {
          error:
            'No usable video clips on the beat plan. Generate scene videos or a master stream first.',
        },
        { status: 400 }
      )
    }

    const segments =
      clipSegments.length > 0
        ? clipSegments
        : playingPlan.map((beat, idx) => ({
            segmentId: `beat-${beat.beatId}-${idx}`,
            sequenceIndex: idx,
            videoUrl: fallbackVideoUrl,
            startTime: beat.startSec,
            endTime: beat.endSec,
            audioSource: 'original' as const,
            audioVolume: PROMO_AUDIO_MIX.clip,
            pauseDuration: 0,
          }))

    const totalBeatSec = playingPlan.reduce(
      (sum, b) => sum + (b.durationSec ?? b.endSec - b.startSec),
      0
    )
    const durationSec = Math.min(targetDurationSec, Math.max(30, totalBeatSec))

    const audioTracks: Record<string, unknown> = {}
    const validCueTracks = Array.isArray(body.narrationCues)
      ? body.narrationCues.filter((c) => c && typeof c.url === 'string' && c.url.trim())
      : []
    if (validCueTracks.length > 0) {
      audioTracks.narration = validCueTracks.map((cue, idx) => ({
        id: cue.id || `promo-narration-cue-${idx}`,
        url: cue.url.trim(),
        startTime: typeof cue.startTime === 'number' && cue.startTime >= 0 ? cue.startTime : 0,
        ...(typeof cue.duration === 'number' && cue.duration > 0 ? { duration: cue.duration } : {}),
        volume:
          typeof cue.volume === 'number' && Number.isFinite(cue.volume)
            ? cue.volume * PROMO_AUDIO_MIX.narration
            : PROMO_AUDIO_MIX.narration,
      }))
    } else if (body.narrationAudioUrl) {
      audioTracks.narration = [
        {
          id: 'promo-narration',
          url: body.narrationAudioUrl,
          startTime:
            typeof body.narrationStartSec === 'number' && body.narrationStartSec > 0
              ? body.narrationStartSec
              : 0,
          volume: PROMO_AUDIO_MIX.narration,
        },
      ]
    }
    if (body.musicAudioUrl) {
      // Omit per-clip volume so buildSceneRenderAudioClips honors audioConfig.musicVolume +
      // audioConfig.autoDuckMusic during spoken narration/dialogue segments, and pass duration
      // so speech-overlap ducking and end-of-trailer clamping apply cleanly.
      audioTracks.music = [
        {
          id: 'promo-music',
          url: body.musicAudioUrl,
          startTime: 0,
          duration: durationSec,
          loop: true,
        },
      ]
    }

    const stitchRes = await fetch(new URL('/api/publish/stream/render', request.url).toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: request.headers.get('cookie') || '',
      },
      body: JSON.stringify({
        projectId,
        sceneId: body.promoSceneId || 'promo-trailer',
        sceneNumber: 0,
        resolution: '1080p',
        aspect: aspectRatio,
        aspectRatio,
        audioConfig: {
          includeNarration: validCueTracks.length > 0 || !!body.narrationAudioUrl,
          includeDialogue: false,
          includeMusic: !!body.musicAudioUrl,
          includeSfx: false,
          includeSegmentAudio: true,
          language,
          segmentAudioVolume: PROMO_AUDIO_MIX.clip,
          narrationVolume: PROMO_AUDIO_MIX.narration,
          musicVolume: PROMO_AUDIO_MIX.music,
          autoDuckMusic: true,
        },
        segments,
        audioTracks,
        textOverlays: [],
        ...(body.watermarkEnabled === false ? {} : { watermark: promoStudioWatermarkPayload() }),
      }),
    })

    const stitchText = await stitchRes.text()
    let stitchData: {
      jobId?: string
      error?: string
      downloadUrl?: string
      publicUrl?: string
      outputUrl?: string
      mp4Url?: string
    } = {}
    try {
      stitchData = stitchText ? JSON.parse(stitchText) : {}
    } catch {
      return NextResponse.json(
        { error: `Trailer render failed (${stitchRes.status})` },
        { status: stitchRes.ok ? 502 : stitchRes.status }
      )
    }

    if (!stitchRes.ok) {
      return NextResponse.json(
        { error: stitchData.error || `Trailer render failed (${stitchRes.status})` },
        { status: stitchRes.status }
      )
    }

    if (typeof stitchData.jobId === 'string' && stitchData.jobId.trim()) {
      return NextResponse.json({
        success: true,
        jobId: stitchData.jobId,
        status: 'PROCESSING',
        durationSec,
        aspect: aspectRatio,
        beatCount: beatPlan.length,
        usedPerBeatClips: clipSegments.length > 0,
      })
    }

    const immediate =
      stitchData.downloadUrl || stitchData.publicUrl || stitchData.outputUrl || stitchData.mp4Url
    if (typeof immediate === 'string' && immediate.startsWith('http')) {
      return NextResponse.json({
        success: true,
        mp4Url: immediate,
        status: 'COMPLETED',
        durationSec,
        aspect: aspectRatio,
        beatCount: beatPlan.length,
        usedPerBeatClips: clipSegments.length > 0,
      })
    }

    return NextResponse.json({ error: 'Trailer stitch did not start' }, { status: 502 })
  } catch (error) {
    console.error('[Trailer Render] POST error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Trailer render failed' },
      { status: 500 }
    )
  }
}

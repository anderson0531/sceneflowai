import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { runKlingLipSync, runKlingVideo } from '@/lib/kling/klingDirectClient'
import { moderateKlingVideoBuffer } from '@/lib/moderation/klingSafetyGuard'
import { uploadVideo as uploadVideoToGCS } from '@/lib/storage/gcsAssets'
import { CreditService } from '@/services/CreditService'
import { getKlingCreditsForGeneration } from '@/lib/credits/creditCosts'
import { resolveKlingCredentialForUser } from '@/lib/byok/resolveProviderCredential'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'

export const runtime = 'nodejs'
export const maxDuration = 300

interface HostF2VLipSyncRequest {
  startFrameUrl: string
  endFrameUrl?: string
  audioUrl: string
  prompt?: string
  durationSeconds?: 5 | 10
  quality?: 'std' | 'pro'
  projectId?: string
  sceneId?: string
  segmentId?: string
  language?: string
  voiceSource?: 'ai_voice' | 'cloned_voice' | 'recorded_voice' | 'dubbed_track'
}

/**
 * POST /api/kling/host-f2v-lipsync
 *
 * Two-stage cinematic studio host pipeline:
 *  1. Generates a 5s or 10s Bookend F2V clip anchored to real 2K Host Plates
 *     (`startFrameUrl` -> optional `endFrameUrl`) for natural camera push-ins & gestures.
 *  2. Runs Kling Lip-Sync locking mouth & jaw motion precisely to the Creator's chosen
 *     AI Voice, Cloned Voice, Recorded Voice, or Multi-Language Dubbed audio track.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const userId = String(session.user.id)

    const body = (await req.json()) as HostF2VLipSyncRequest
    const {
      startFrameUrl,
      endFrameUrl,
      audioUrl,
      prompt: rawPrompt,
      durationSeconds = 10,
      quality = 'pro',
      projectId,
      sceneId,
      segmentId,
      language = 'en',
      voiceSource = 'ai_voice',
    } = body

    if (!startFrameUrl?.trim() || !audioUrl?.trim()) {
      return NextResponse.json(
        { error: 'startFrameUrl (2K Opening Host Plate) and audioUrl (voice track) are required.' },
        { status: 400 }
      )
    }

    const safeDuration: 5 | 10 = Number(durationSeconds) <= 6 ? 5 : 10
    const safeQuality: 'std' | 'pro' = endFrameUrl?.trim() ? 'pro' : quality === 'std' ? 'std' : 'pro'

    const byokCredential = await resolveKlingCredentialForUser(userId).catch(() => ({
      source: 'platform' as const,
    }))
    const isByok = byokCredential.source === 'byok'

    const f2vCredits = isByok
      ? 0
      : getKlingCreditsForGeneration({
          durationSeconds: safeDuration,
          quality: safeQuality,
          operation: 'video',
          audio: false,
        })
    const lipCredits = isByok
      ? 0
      : getKlingCreditsForGeneration({
          durationSeconds: safeDuration,
          quality: 'pro',
          operation: 'lipsync',
        })
    const totalCredits = f2vCredits + lipCredits

    if (!isByok && totalCredits > 0) {
      const hasCredits = await CreditService.ensureCredits(userId, totalCredits)
      if (!hasCredits) {
        const breakdown = await CreditService.getCreditBreakdown(userId)
        return NextResponse.json(
          {
            error: 'INSUFFICIENT_CREDITS',
            message: `Bookend F2V (${safeDuration}s) + Lip-Sync requires ${totalCredits} credits. You have ${breakdown.total_credits}.`,
            required: totalCredits,
            available: breakdown.total_credits,
          },
          { status: 402 }
        )
      }
    }

    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, { projectId })
    const cleanPrompt = rawPrompt?.trim()
      ? await englishForModel(rawPrompt.trim(), storyLocale, properNouns)
      : 'Smooth broadcast studio close-up shot of presenter speaking naturally to the camera lens with subtle authentic head motion, gentle hand gestures, locked lighting and crisp optical depth of field.'

    // Stage 1: Generate clean silent 5s/10s Bookend F2V clip from 2K Host Plates
    const f2vBuffer = await runKlingVideo(
      {
        prompt: cleanPrompt,
        startFrame: startFrameUrl.trim(),
        ...(endFrameUrl?.trim() ? { lastFrame: endFrameUrl.trim() } : {}),
        duration: safeDuration,
        mode: safeQuality,
        aspect_ratio: '16:9',
        sound: 'off',
        face_consistency: true,
      },
      { byokCredential }
    )

    const rawF2vUrl = await uploadVideoToGCS(
      f2vBuffer,
      `host-f2v/${segmentId || 'host'}-base-${Date.now()}.mp4`,
      projectId || 'default'
    )

    // Stage 2: Lock exact lip-sync to the Creator's chosen voice audio track
    const syncedBuffer = await runKlingLipSync(rawF2vUrl, audioUrl.trim(), byokCredential)

    await moderateKlingVideoBuffer(syncedBuffer, {
      userId,
      projectId,
      sceneId,
      segmentId,
    })

    const assetUrl = await uploadVideoToGCS(
      syncedBuffer,
      `host-f2v/${segmentId || 'host'}-${language || 'en'}-synced-${Date.now()}.mp4`,
      projectId || 'default'
    )

    if (!isByok && totalCredits > 0) {
      await CreditService.charge(userId, totalCredits, 'ai_usage', projectId, {
        operation: 'kling_host_f2v_lipsync',
        durationSec: safeDuration,
        hasEndFrame: Boolean(endFrameUrl?.trim()),
        voiceSource,
        segmentId,
        language,
      })
    }

    return NextResponse.json({
      success: true,
      assetUrl,
      rawF2vUrl,
      durationSec: safeDuration,
      language,
      voiceSource,
      segmentId,
      creditsCharged: totalCredits,
    })
  } catch (error) {
    console.error('[Kling Host F2V + LipSync] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Host F2V + Lip-Sync failed' },
      { status: 500 }
    )
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { runKlingAvatar } from '@/lib/kling/klingDirectClient'
import { KLING_AVATAR_MAX_SEC, type KlingAvatarMode } from '@/lib/kling/types'
import { moderateKlingVideoBuffer } from '@/lib/moderation/klingSafetyGuard'
import { uploadVideo as uploadVideoToGCS } from '@/lib/storage/gcsAssets'
import { CreditService } from '@/services/CreditService'
import { getKlingCreditsForGeneration } from '@/lib/credits/creditCosts'
import { resolveKlingCredentialForUser } from '@/lib/byok/resolveProviderCredential'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'

export const runtime = 'nodejs'
export const maxDuration = 300

interface KlingAvatarRequestBody {
  imageUrl: string
  audioUrl: string
  prompt?: string
  mode?: KlingAvatarMode
  audioDurationSeconds?: number
  projectId?: string
  sceneId?: string
  segmentId?: string
  language?: string
  voiceSource?: 'ai_voice' | 'cloned_voice' | 'recorded_voice' | 'dubbed_track'
}

/**
 * POST /api/kling/avatar
 *
 * Drives a real 2K/4K Studio Host Plate (or Continuity portrait) directly from ANY voice
 * audio track (AI Studio Voice, Cloned Host Voice, Recorded 48kHz Voice, or Multi-Language Dub)
 * via Kling Avatar (`POST /v1/videos/avatar/image2video`, 2s–300s, std 720p / pro 1080p).
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const userId = String(session.user.id)

    const body = (await req.json()) as KlingAvatarRequestBody
    const {
      imageUrl,
      audioUrl,
      prompt: rawPrompt,
      mode = 'pro',
      audioDurationSeconds,
      projectId,
      sceneId,
      segmentId,
      language = 'en',
      voiceSource = 'ai_voice',
    } = body

    if (!imageUrl?.trim() || !audioUrl?.trim()) {
      return NextResponse.json(
        { error: 'Both imageUrl (2K Host Plate) and audioUrl (voice track) are required.' },
        { status: 400 }
      )
    }

    const safeMode: KlingAvatarMode = mode === 'std' ? 'std' : 'pro'
    const estDuration = Math.max(
      2,
      Math.min(KLING_AVATAR_MAX_SEC, Number(audioDurationSeconds) || 10)
    )

    const byokCredential = await resolveKlingCredentialForUser(userId).catch(() => ({
      source: 'platform' as const,
    }))
    const isByok = byokCredential.source === 'byok'

    const estimatedCredits = isByok
      ? 0
      : getKlingCreditsForGeneration({
          durationSeconds: estDuration,
          quality: safeMode,
          operation: 'avatar',
        })

    if (!isByok && estimatedCredits > 0) {
      const hasCredits = await CreditService.ensureCredits(userId, estimatedCredits)
      if (!hasCredits) {
        const breakdown = await CreditService.getCreditBreakdown(userId)
        return NextResponse.json(
          {
            error: 'INSUFFICIENT_CREDITS',
            message: `Kling Avatar (${safeMode.toUpperCase()}, ~${Math.round(estDuration)}s) requires ${estimatedCredits} credits. You have ${breakdown.total_credits}.`,
            required: estimatedCredits,
            available: breakdown.total_credits,
          },
          { status: 402 }
        )
      }
    }

    let promptForModel: string | undefined
    if (rawPrompt?.trim()) {
      const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, { projectId })
      promptForModel = await englishForModel(rawPrompt.trim(), storyLocale, properNouns)
    } else {
      promptForModel =
        'Natural broadcast studio presenter looking directly into the camera lens, authentic subtle micro-expressions, relaxed eye blinks, natural head nods and subtle shoulder movement while speaking clearly.'
    }

    const result = await runKlingAvatar({
      image: imageUrl.trim(),
      soundFile: audioUrl.trim(),
      prompt: promptForModel,
      mode: safeMode,
      byokCredential,
    })

    await moderateKlingVideoBuffer(result.buffer, {
      userId,
      projectId,
      sceneId,
      segmentId,
    })

    const assetUrl = await uploadVideoToGCS(
      result.buffer,
      `avatar/${segmentId || 'host'}-${language || 'en'}-${safeMode}-${Date.now()}.mp4`,
      projectId || 'default'
    )

    const finalDuration = result.durationSec ?? estDuration
    const finalCredits = isByok
      ? 0
      : getKlingCreditsForGeneration({
          durationSeconds: finalDuration,
          quality: safeMode,
          operation: 'avatar',
        })

    if (!isByok && finalCredits > 0) {
      await CreditService.charge(userId, finalCredits, 'ai_usage', projectId, {
        operation: 'kling_avatar',
        mode: safeMode,
        voiceSource,
        segmentId,
        language,
        durationSec: finalDuration,
      })
    }

    return NextResponse.json({
      success: true,
      assetUrl,
      durationSec: finalDuration,
      mode: safeMode,
      language,
      voiceSource,
      segmentId,
      creditsCharged: finalCredits,
    })
  } catch (error) {
    console.error('[Kling Avatar] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Kling Avatar generation failed' },
      { status: 500 }
    )
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateImageWithGemini, type ReferenceImage } from '@/lib/gemini/imageClient'
import { uploadReferenceLibraryBase64Image } from '@/lib/storage/referenceLibraryStorage'
import { getCreditCost } from '@/lib/credits/creditCosts'
import { CreditService } from '@/services/CreditService'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'

export const runtime = 'nodejs'
export const maxDuration = 90

interface ComposeHostPlateRequest {
  /** Real 2K/4K photo of the creator / host. */
  hostPhotoUrl: string
  /** Optional Continuity Location Studio Set background image to composite & relight into. */
  studioLocationUrl?: string
  studioLocationName?: string
  /** Optional opening host plate when generating a matching closing pose for 10s Bookend F2V. */
  openingPlateUrl?: string
  /** 'opening' = primary 2K Studio Host Plate, 'closing' = subtle natural concluding pose for F2V bookend. */
  pose?: 'opening' | 'closing'
  /** Framing scale for the presenter shot. */
  framing?: 'closeup' | 'medium_closeup' | 'medium'
  /** Optional wardrobe or lighting note from Live Shot Direction. */
  directionNote?: string
  projectId?: string
}

/**
 * POST /api/vision/compose-host-plate
 *
 * Phase 2: Places & seamlessly relights a real 2K/4K creator photograph into a pinned
 * Continuity Location Studio Set (using Nano Banana 3 / Gemini 2K Image) while strictly
 * preserving the host's real facial identity, skin texture, hair, and wardrobe.
 * Also supports generating a matched Concluding Pose Plate for 10s Bookend F2V.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const userId = String(session.user.id)

    const creditCost = getCreditCost('IMAGE_GENERATION')
    const hasCredits = await CreditService.ensureCredits(userId, creditCost)
    if (!hasCredits) {
      const breakdown = await CreditService.getCreditBreakdown(userId)
      return NextResponse.json(
        {
          error: 'INSUFFICIENT_CREDITS',
          message: `Composing a 2K Studio Host Plate requires ${creditCost} credits. You have ${breakdown.total_credits}.`,
          required: creditCost,
          available: breakdown.total_credits,
        },
        { status: 402 }
      )
    }

    const body = (await req.json()) as ComposeHostPlateRequest
    const {
      hostPhotoUrl,
      studioLocationUrl,
      studioLocationName,
      openingPlateUrl,
      pose = 'opening',
      framing = 'medium_closeup',
      directionNote,
      projectId,
    } = body

    if (!hostPhotoUrl?.trim()) {
      return NextResponse.json({ error: 'hostPhotoUrl is required' }, { status: 400 })
    }

    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, { projectId })
    const cleanDirection = directionNote?.trim()
      ? await englishForModel(directionNote.trim(), storyLocale, properNouns)
      : ''

    const framingText =
      framing === 'closeup'
        ? 'tight broadcast head-and-shoulders close-up shot (50mm cinema prime lens, eye-line on upper third)'
        : framing === 'medium'
          ? 'waist-up medium broadcast presenter shot (35mm cinema lens, comfortable desk/studio headroom)'
          : 'chest-up medium close-up broadcast presenter shot (50mm cinema prime lens, eye-line on upper third)'

    const referenceImages: ReferenceImage[] = []

    if (pose === 'closing' && openingPlateUrl?.trim()) {
      referenceImages.push({
        referenceId: 1,
        imageUrl: openingPlateUrl.trim(),
        subjectDescription:
          'Opening Studio Host Plate (t=0s): preserve exact host face, hair, clothing, studio set background, camera angle, and lighting.',
      })
      referenceImages.push({
        referenceId: 2,
        imageUrl: hostPhotoUrl.trim(),
        subjectDescription: 'Real host identity anchor photograph.',
      })
    } else {
      referenceImages.push({
        referenceId: 1,
        imageUrl: hostPhotoUrl.trim(),
        subjectDescription:
          'Real human host/presenter photograph: strictly preserve exact facial features, eye shape, skin tone, hair, age, glasses/accessories, and authentic photographic identity.',
      })
      if (studioLocationUrl?.trim()) {
        referenceImages.push({
          referenceId: 2,
          imageUrl: studioLocationUrl.trim(),
          subjectDescription: `Continuity Studio Set background (${studioLocationName || 'Studio Location'}): preserve exact room architecture, shelves, practical lights, and color palette behind the seated presenter.`,
        })
      }
    }

    const prompt =
      pose === 'closing' && openingPlateUrl?.trim()
        ? [
            'Photorealistic 16:9 broadcast cinema photograph — CONCLUDING POSE PLATE (t=10s) matching Reference [1] for Frame-to-Video (F2V) bookend interpolation.',
            'Keep the EXACT same person from Reference [1] and [2], the EXACT same wardrobe, camera focal length, studio set background, and lighting setup.',
            'Show a subtle, natural end-of-thought presenter pose: slight warm attentive smile, tiny 4-degree relaxed head angle shift, shoulders settled naturally, eyes engaged directly with the camera lens.',
            cleanDirection ? `Additional direction: ${cleanDirection}.` : '',
            'Ultra-crisp 2K broadcast photography, natural skin pores, zero plastic smoothing, no text, no watermarks.',
          ]
            .filter(Boolean)
            .join(' ')
        : [
            `Photorealistic 16:9 broadcast cinema photograph of the EXACT real person from Reference [1] seated as a podcast / studio presenter, framed as a ${framingText}.`,
            studioLocationUrl?.trim()
              ? 'Seamlessly place and physically relight the person from Reference [1] inside the exact studio environment shown in Reference [2], matching room color temperature, soft 45-degree studio key light, subtle practical rim light on hair and shoulders, and natural f/2.0 optical background depth separation.'
              : 'Clean modern dark-wood acoustic podcast studio background with warm practical accent lights and subtle optical f/2.0 bokeh.',
            'Strictly preserve the real person’s exact facial geometry, eyes, natural skin texture, hairstyle, and clothing from Reference [1] — zero AI beautification or face alteration.',
            'Confident, relaxed posture looking directly into the camera lens, neutral poised opening expression ready to speak.',
            cleanDirection ? `Direction notes: ${cleanDirection}.` : '',
            'Shot on cinema camera, crisp focus on eyes, authentic broadcast color, no text, no watermarks.',
          ]
            .filter(Boolean)
            .join(' ')

    const base64Image = await generateImageWithGemini(prompt, {
      aspectRatio: '16:9',
      numberOfImages: 1,
      imageSize: '2K',
      personGeneration: 'allow_adult',
      referenceImages,
      negativePrompt:
        'plastic skin, airbrushed face, altered facial identity, extra fingers, text, watermark, cartoon, illustration, 3d render, distorted eyes',
    })

    const imageUrl = await uploadReferenceLibraryBase64Image(
      base64Image,
      `studio-host-plate-${pose}-${Date.now()}.png`,
      projectId || 'default',
      userId
    )

    await CreditService.charge(userId, creditCost, 'ai_usage', projectId, {
      operation: 'compose_2k_studio_host_plate',
      pose,
      framing,
      hasStudioLocation: Boolean(studioLocationUrl?.trim()),
    })

    return NextResponse.json({
      success: true,
      imageUrl,
      pose,
      framing,
      creditsCharged: creditCost,
    })
  } catch (error) {
    console.error('[Compose 2K Host Plate] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Could not compose 2K Studio Host Plate' },
      { status: 500 }
    )
  }
}

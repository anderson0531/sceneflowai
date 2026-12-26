import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateImageWithGemini, type ReferenceImage } from '@/lib/gemini/imageClient'
import { uploadReferenceLibraryBase64Image } from '@/lib/storage/referenceLibraryStorage'
import { getCreditCost } from '@/lib/credits/creditCosts'
import { CreditService } from '@/services/CreditService'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import {
  buildMultiCamHostPlatePrompt,
  DEFAULT_THREE_CAM_PACK,
  VIRTUAL_CAMERA_ANGLES,
  type VirtualCameraAngleId,
} from '@/lib/creator/multiCamVirtualStudio'

export const runtime = 'nodejs'
export const maxDuration = 180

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
  /** Framing scale for single-plate generation. */
  framing?: 'closeup' | 'medium_closeup' | 'medium'
  /** Pillar 2 Multi-Cam Virtual Studio single angle override. */
  cameraAngle?: VirtualCameraAngleId
  /** Pillar 2: Generate a matched 3-angle Virtual Studio Pack (Wide Desk, Tight Close-Up, 45° Side). */
  generateAnglePack?: boolean
  /** Optional custom angle list when generateAnglePack === true. */
  angles?: VirtualCameraAngleId[]
  /** Optional wardrobe or lighting note from Live Shot Direction. */
  directionNote?: string
  projectId?: string
}

/**
 * POST /api/vision/compose-host-plate
 *
 * Phase 2 + Pillar 2 (Multi-Cam Virtual Studio):
 * - Places & seamlessly relights a real 2K/4K creator photograph into a Continuity Studio Set.
 * - Supports generating a matched Concluding Pose Plate for 10s Bookend F2V.
 * - Supports generating a matched 3-Camera Virtual Studio Pack (`wide_desk`, `tight_closeup`,
 *   `side_45_left`) locked to the EXACT same Continuity Studio Set, lighting, and wardrobe!
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const userId = String(session.user.id)

    const body = (await req.json()) as ComposeHostPlateRequest
    const {
      hostPhotoUrl,
      studioLocationUrl,
      studioLocationName,
      openingPlateUrl,
      pose = 'opening',
      framing = 'medium_closeup',
      cameraAngle,
      generateAnglePack = false,
      angles: rawAngles,
      directionNote,
      projectId,
    } = body

    if (!hostPhotoUrl?.trim()) {
      return NextResponse.json({ error: 'hostPhotoUrl is required' }, { status: 400 })
    }

    const perPlateCost = getCreditCost('IMAGE_GENERATION')
    const packAngles: VirtualCameraAngleId[] = generateAnglePack
      ? (Array.isArray(rawAngles) && rawAngles.length > 0
          ? rawAngles
          : DEFAULT_THREE_CAM_PACK
        ).filter((a): a is VirtualCameraAngleId => a in VIRTUAL_CAMERA_ANGLES)
      : []

    const totalCredits = generateAnglePack
      ? perPlateCost * Math.max(1, packAngles.length)
      : perPlateCost

    const hasCredits = await CreditService.ensureCredits(userId, totalCredits)
    if (!hasCredits) {
      const breakdown = await CreditService.getCreditBreakdown(userId)
      return NextResponse.json(
        {
          error: 'INSUFFICIENT_CREDITS',
          message: `Generating ${generateAnglePack ? `${packAngles.length}-Angle Virtual Studio Pack` : '2K Studio Host Plate'} requires ${totalCredits} credits. You have ${breakdown.total_credits}.`,
          required: totalCredits,
          available: breakdown.total_credits,
        },
        { status: 402 }
      )
    }

    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, { projectId })
    const cleanDirection = directionNote?.trim()
      ? await englishForModel(directionNote.trim(), storyLocale, properNouns)
      : ''

    // ---- Pillar 2: 3-Angle Multi-Cam Virtual Studio Pack ----
    if (generateAnglePack && packAngles.length > 0) {
      const anglePlates: Partial<Record<VirtualCameraAngleId, string>> = {}
      let anchorPlateUrl: string | null = null

      for (const angle of packAngles) {
        const refs: ReferenceImage[] = [
          {
            referenceId: 1,
            imageUrl: hostPhotoUrl.trim(),
            subjectDescription:
              'EXACT real human host/creator photograph: preserve exact facial features, eyes, skin texture, hair, and wardrobe.',
          },
        ]

        if (anchorPlateUrl) {
          refs.push({
            referenceId: 2,
            imageUrl: anchorPlateUrl,
            subjectDescription:
              'Primary Cam A anchor shot from this EXACT studio shoot: preserve identical studio set, lighting direction, color temperature, and wardrobe from a different camera lens/angle.',
          })
        } else if (studioLocationUrl?.trim()) {
          refs.push({
            referenceId: 2,
            imageUrl: studioLocationUrl.trim(),
            subjectDescription: `Continuity Studio Set (${studioLocationName || 'Studio Location'}): exact physical room, backdrop lighting, and depth.`,
          })
        }

        const prompt = buildMultiCamHostPlatePrompt({
          angle,
          hasStudioLocation: Boolean(studioLocationUrl?.trim()),
          hasAnchorPlate: Boolean(anchorPlateUrl),
          directionNote: cleanDirection || undefined,
        })

        const base64Image = await generateImageWithGemini(prompt, {
          aspectRatio: '16:9',
          numberOfImages: 1,
          imageSize: '2K',
          quality: 'quality',
          personGeneration: 'allow_adult',
          referenceImages: refs,
          negativePrompt:
            'plastic skin, airbrushed face, altered facial identity, extra fingers, text, watermark, cartoon, illustration, 3d render, distorted eyes',
        })

        const uploadedUrl = await uploadReferenceLibraryBase64Image(
          base64Image,
          `studio-multicam-${angle}-${Date.now()}.png`,
          projectId || 'default',
          userId
        )

        anglePlates[angle] = uploadedUrl
        if (!anchorPlateUrl) {
          anchorPlateUrl = uploadedUrl
        }
      }

      await CreditService.charge(userId, totalCredits, 'ai_usage', projectId, {
        operation: 'compose_2k_multicam_virtual_studio_pack',
        angles: packAngles,
        hasStudioLocation: Boolean(studioLocationUrl?.trim()),
      })

      return NextResponse.json({
        success: true,
        imageUrl: anchorPlateUrl,
        anglePlates,
        angles: packAngles,
        creditsCharged: totalCredits,
      })
    }

    // ---- Single 2K Host Plate (Opening, Closing Bookend, or Specific Virtual Camera Angle) ----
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
          'EXACT real human host/creator photograph: preserve exact facial features, eyes, skin texture, hair, and wardrobe.',
      })
      if (studioLocationUrl?.trim()) {
        referenceImages.push({
          referenceId: 2,
          imageUrl: studioLocationUrl.trim(),
          subjectDescription: `Continuity Studio Set (${studioLocationName || 'Studio Location'}): exact physical room, backdrop lighting, and depth.`,
        })
      }
    }

    const prompt =
      pose === 'closing' && openingPlateUrl?.trim()
        ? [
            'Photorealistic 16:9 broadcast cinema photograph showing the EXACT same host from Reference [1] and Reference [2] 10 seconds later at the end of a spoken sentence.',
            'Keep the exact studio background, camera angle, lens, lighting, wardrobe, and hair 100% locked to Reference [1].',
            'Change ONLY a subtle, natural concluding expression: slight relaxed head tilt (~4 degrees), warm confident subtle smile or poised breath, relaxed shoulders.',
            cleanDirection ? `Direction notes: ${cleanDirection}.` : '',
            'True-to-life natural skin texture, razor-sharp cinema lens focus, zero AI beauty smoothing, no text, no watermarks.',
          ]
            .filter(Boolean)
            .join(' ')
        : cameraAngle && cameraAngle in VIRTUAL_CAMERA_ANGLES
          ? buildMultiCamHostPlatePrompt({
              angle: cameraAngle,
              hasStudioLocation: Boolean(studioLocationUrl?.trim()),
              hasAnchorPlate: false,
              directionNote: cleanDirection || undefined,
            })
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
      quality: 'quality',
      personGeneration: 'allow_adult',
      referenceImages,
      negativePrompt:
        'plastic skin, airbrushed face, altered facial identity, extra fingers, text, watermark, cartoon, illustration, 3d render, distorted eyes',
    })

    const imageUrl = await uploadReferenceLibraryBase64Image(
      base64Image,
      `studio-host-plate-${cameraAngle || pose}-${Date.now()}.png`,
      projectId || 'default',
      userId
    )

    await CreditService.charge(userId, perPlateCost, 'ai_usage', projectId, {
      operation: 'compose_2k_studio_host_plate',
      pose,
      framing,
      cameraAngle,
      hasStudioLocation: Boolean(studioLocationUrl?.trim()),
    })

    return NextResponse.json({
      success: true,
      imageUrl,
      pose,
      framing,
      cameraAngle,
      creditsCharged: perPlateCost,
    })
  } catch (error) {
    console.error('[Compose 2K Host Plate] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to compose 2K host plate' },
      { status: 500 }
    )
  }
}

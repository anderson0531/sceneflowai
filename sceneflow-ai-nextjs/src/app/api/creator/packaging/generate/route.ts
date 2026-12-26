import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateImageWithGemini, type ReferenceImage } from '@/lib/gemini/imageClient'
import { uploadReferenceLibraryBase64Image } from '@/lib/storage/referenceLibraryStorage'
import { CreditService } from '@/services/CreditService'
import { IMAGE_CREDITS } from '@/lib/credits/creditCosts'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import {
  ANTI_SLOP_THUMBNAIL_NEGATIVE_PROMPT,
  buildEditorialThumbnailPhotoPrompt,
  PACKAGING_ARCHETYPES,
  type PackagingArchetypeId,
} from '@/lib/creator/packagingLab'

export const runtime = 'nodejs'
export const maxDuration = 180

interface PackagingGenerateBody {
  projectId?: string
  hostPhotoUrl?: string
  studioReferenceUrl?: string
  episodeConcept?: string
  visualPropHint?: string
  archetypes?: PackagingArchetypeId[]
  language?: string
}

/**
 * POST /api/creator/packaging/generate
 *
 * Pillar 1 (Anti-Cartoon Packaging Lab):
 * Generates strictly photographic, text-free 2K editorial base photographs via Nano Banana 3
 * anchored on the real creator's photo. Crisp vector typography is layered separately on the
 * client canvas / sharp compositor so thumbnails NEVER have mangled AI text or cartoonish look.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id || session?.user?.email
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json()) as PackagingGenerateBody
    const {
      projectId,
      hostPhotoUrl,
      studioReferenceUrl,
      episodeConcept = '',
      visualPropHint = '',
      archetypes: rawArchetypes,
      language,
    } = body

    const validArchetypes: PackagingArchetypeId[] = (
      Array.isArray(rawArchetypes) && rawArchetypes.length > 0
        ? rawArchetypes
        : (['documentary_authority', 'editorial_contrast', 'intimate_cinema'] as PackagingArchetypeId[])
    ).filter((a): a is PackagingArchetypeId => a in PACKAGING_ARCHETYPES)

    const requestedArchetypes: PackagingArchetypeId[] =
      validArchetypes.length > 0 ? validArchetypes.slice(0, 3) : ['documentary_authority']

    const perImageCost = IMAGE_CREDITS.GEMINI_IMAGEN ?? 15
    const totalCredits = perImageCost * requestedArchetypes.length

    const hasCredits = await CreditService.ensureCredits(userId, totalCredits)
    if (!hasCredits) {
      const breakdown = await CreditService.getCreditBreakdown(userId)
      return NextResponse.json(
        {
          error: 'INSUFFICIENT_CREDITS',
          message: `Generating ${requestedArchetypes.length} 2K Editorial Thumbnail Plate(s) requires ${totalCredits} credits. You have ${breakdown.total_credits}.`,
          required: totalCredits,
          available: breakdown.total_credits,
        },
        { status: 402 }
      )
    }

    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, {
      explicit: language,
      projectId,
      userIdOrEmail: userId,
    })

    const cleanConcept = episodeConcept.trim()
      ? await englishForModel(episodeConcept.trim().slice(0, 400), storyLocale, properNouns)
      : ''
    const cleanProp = visualPropHint.trim()
      ? await englishForModel(visualPropHint.trim().slice(0, 180), storyLocale, properNouns)
      : ''

    const referenceImages: ReferenceImage[] = []
    const hasRealHostPhoto = Boolean(hostPhotoUrl?.trim() && /^https?:\/\//i.test(hostPhotoUrl.trim()))
    const hasStudioReference = Boolean(
      studioReferenceUrl?.trim() && /^https?:\/\//i.test(studioReferenceUrl.trim())
    )

    if (hasRealHostPhoto) {
      referenceImages.push({
        referenceId: 1,
        imageUrl: hostPhotoUrl!.trim(),
        subjectDescription:
          'EXACT real human creator identity anchor: preserve real facial structure, eyes, natural skin texture, hairstyle, and authentic appearance with zero cartoonification.',
      })
    }
    if (hasStudioReference) {
      referenceImages.push({
        referenceId: referenceImages.length + 1,
        imageUrl: studioReferenceUrl!.trim(),
        subjectDescription:
          'Continuity studio environment / scene atmosphere lighting and backdrop reference.',
      })
    }

    const plates: Array<{
      archetype: PackagingArchetypeId
      label: string
      referenceStyle: string
      recommendedPlacement: string
      imageUrl: string
    }> = []

    for (const archetype of requestedArchetypes) {
      const prompt = buildEditorialThumbnailPhotoPrompt({
        archetype,
        episodeConcept: cleanConcept,
        hasRealHostPhoto,
        hasStudioReference,
        visualPropHint: cleanProp || undefined,
      })

      const base64Image = await generateImageWithGemini(prompt, {
        aspectRatio: '16:9',
        numberOfImages: 1,
        imageSize: '2K',
        quality: 'quality',
        personGeneration: 'allow_adult',
        ...(referenceImages.length > 0 ? { referenceImages } : {}),
        negativePrompt: ANTI_SLOP_THUMBNAIL_NEGATIVE_PROMPT,
      })

      const imageUrl = await uploadReferenceLibraryBase64Image(
        base64Image,
        `packaging-2k-${archetype}-${Date.now()}.png`,
        projectId || 'default',
        userId
      )

      const spec = PACKAGING_ARCHETYPES[archetype]
      plates.push({
        archetype,
        label: spec.label,
        referenceStyle: spec.referenceStyle,
        recommendedPlacement: spec.recommendedPlacement,
        imageUrl,
      })
    }

    await CreditService.charge(userId, totalCredits, 'ai_usage', projectId, {
      operation: 'creator_packaging_2k_editorial_plates',
      count: plates.length,
      archetypes: requestedArchetypes,
    })

    return NextResponse.json({
      success: true,
      plates,
      creditsCharged: totalCredits,
    })
  } catch (error) {
    console.error('[Creator Packaging Generate] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to generate editorial thumbnail plates' },
      { status: 500 }
    )
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { getAuthenticatedUserId, assertProjectAccess } from '@/lib/projectAccess'
import { CreditService } from '@/services/CreditService'
import { IMAGE_CREDITS } from '@/lib/credits/creditCosts'
import { generateImageWithGemini, type ReferenceImage } from '@/lib/gemini/imageClient'
import { uploadImageToBlob } from '@/lib/storage/blob'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { resolveVariantArtStyle } from '@/lib/treatment/blueprintFoundation'
import { getArtStyleNegativeTerms, getArtStylePromptSuffix } from '@/lib/vision/artStyle'
import { findActiveBlueprintSession, getPayload } from '@/lib/blueprint/shareSession'
import {
  mergeBeatIllustrationsIntoBeats,
  type BeatIllustrationPatch,
} from '@/lib/blueprint/mergeBeatIllustrations'
import {
  isPhotorealisticBeatStyle,
  recommendArtStyleForStoryline,
} from '@/lib/blueprint/beatArtStyleRecommendation'
import { stripLeadingChapterNumber } from '@/lib/blueprint/beatFormatting'

export const runtime = 'nodejs'
export const maxDuration = 300

const MAX_BEATS_PER_BATCH = 12

interface IllustrateBeatsBody {
  projectId: string
  variantId?: string
  beatIndex?: number
  force?: boolean
  /** Optional art style preset override (omit or pass 'auto' to use the storyline recommendation). */
  artStyle?: string
  /** Optional live client beats snapshot so unsaved edits/durations are never overwritten by a stale DB read. */
  beats?: Array<Record<string, any>>
}

export function buildBeatStoryboardPrompt(params: {
  beat: Record<string, unknown>
  beatIndex: number
  variant: Record<string, unknown>
  artStyleId: string
  artStyleSuffix: string
  negativeTerms?: string
}): string {
  const { beat, beatIndex, variant, artStyleId, artStyleSuffix, negativeTerms } = params
  const rawTitle = String(beat.title || `Chapter ${beatIndex + 1}`).trim()
  const title = stripLeadingChapterNumber(rawTitle) || `Chapter ${beatIndex + 1}`
  const synopsis = String(beat.synopsis || beat.intent || '').trim()
  const era = String(beat.eraOrAge || '').trim()
  const settingHint = String(beat.settingHint || variant.setting || '').trim()
  const tone = String(variant.tone || 'cinematic').trim()
  const characters = Array.isArray(beat.characters)
    ? beat.characters.map((c) => String(c || '').trim()).filter(Boolean)
    : []

  const photoreal = isPhotorealisticBeatStyle(artStyleId)
  const openingFrame = photoreal
    ? `Photorealistic 16:9 live-action cinema film still for Chapter ${beatIndex + 1}: "${title}". Shot on 35mm anamorphic cinema lens, real human actors, authentic skin and wardrobe textures, natural filmic lighting.`
    : `16:9 widescreen production keyframe for Chapter ${beatIndex + 1}: "${title}".`

  const avoidLine = photoreal
    ? `Strictly avoid: ${negativeTerms || 'anime, cartoon, illustration, painting, sketch, cel shading, 3D render'}, comic book, storyboard drawing, hand-drawn lines.`
    : negativeTerms
      ? `Strictly avoid: ${negativeTerms}.`
      : ''

  const parts = [
    openingFrame,
    synopsis ? `Scene action & moment: ${synopsis}` : '',
    era ? `Historical era / character age context: ${era}.` : '',
    settingHint ? `Environment & setting: ${settingHint}.` : '',
    characters.length > 0 ? `Key subjects in frame: ${characters.join(', ')}.` : '',
    `Emotional tone: ${tone}.`,
    artStyleSuffix ||
      (photoreal
        ? 'photorealistic, cinematic film still, professional cinematography, natural lighting, shallow depth of field, 8K, sharp focus'
        : 'High-production cinematic lighting, expressive framing.'),
    avoidLine,
    'No text, no captions, no watermarks, no UI overlays, no split-screen.',
  ].filter(Boolean)

  return parts.join(' ')
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId(request)
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await request.json().catch(() => ({}))) as IllustrateBeatsBody
    const {
      projectId,
      variantId,
      beatIndex,
      force = false,
      artStyle: requestedArtStyle,
      beats: clientBeats,
    } = body

    if (!projectId) {
      return NextResponse.json(
        { success: false, error: 'projectId is required' },
        { status: 400 }
      )
    }

    const access = await assertProjectAccess(projectId, userId)
    if (!access.ok) {
      return NextResponse.json(
        { success: false, error: access.error },
        { status: access.status }
      )
    }

    const billingOwnerId = access.billingOwnerUserId || userId
    const project = access.project
    const metadata = { ...((project.metadata || {}) as Record<string, any>) }

    const variants: Array<Record<string, any>> = Array.isArray(metadata.treatmentVariants)
      ? [...metadata.treatmentVariants]
      : metadata.filmTreatmentVariant
        ? [metadata.filmTreatmentVariant]
        : []

    if (variants.length === 0) {
      return NextResponse.json(
        { success: false, error: 'No Blueprint variant found on project' },
        { status: 404 }
      )
    }

    const targetVariantIdx = variantId
      ? Math.max(
          0,
          variants.findIndex((v) => String(v?.id) === String(variantId))
        )
      : 0
    const variant = { ...variants[targetVariantIdx] }
    const dbBeats: Array<Record<string, any>> = Array.isArray(variant.beats)
      ? variant.beats.map((b: Record<string, any>) => ({ ...b }))
      : []
    const beats: Array<Record<string, any>> =
      Array.isArray(clientBeats) && clientBeats.length > 0
        ? clientBeats.map((b: Record<string, any>) => ({ ...b }))
        : dbBeats

    if (beats.length === 0) {
      return NextResponse.json(
        { success: false, error: 'No story beats found on Blueprint variant' },
        { status: 400 }
      )
    }

    let indicesToGenerate: number[] = []
    if (typeof beatIndex === 'number') {
      if (beatIndex < 0 || beatIndex >= beats.length) {
        return NextResponse.json(
          { success: false, error: 'Invalid beatIndex' },
          { status: 400 }
        )
      }
      indicesToGenerate = [beatIndex]
    } else {
      indicesToGenerate = beats
        .map((b, idx) => ({
          idx,
          hasImg: Boolean(b?.imageUrl || b?.storyboardStillUrl || b?.stillUrl),
        }))
        .filter((item) => force || !item.hasImg)
        .map((item) => item.idx)
        .slice(0, MAX_BEATS_PER_BATCH)
    }

    if (indicesToGenerate.length === 0) {
      return NextResponse.json({
        success: true,
        generatedCount: 0,
        creditsCharged: 0,
        beats,
      })
    }

    const creditsPerBeat = IMAGE_CREDITS.FRAME_GENERATION
    const requiredCredits = indicesToGenerate.length * creditsPerBeat
    const hasCredits = await CreditService.ensureCredits(billingOwnerId, requiredCredits)
    if (!hasCredits) {
      const breakdown = await CreditService.getCreditBreakdown(billingOwnerId).catch(() => null)
      return NextResponse.json(
        {
          success: false,
          error: 'Insufficient credits for beat storyboard illustrations',
          creditsRequired: requiredCredits,
          creditsAvailable: breakdown?.total_credits ?? 0,
        },
        { status: 402 }
      )
    }

    const { storyLocale, properNouns } = await resolveRequestStoryLocale(request, {
      projectId,
      userIdOrEmail: billingOwnerId,
    })

    const explicitStyle =
      typeof requestedArtStyle === 'string' &&
      requestedArtStyle.trim() &&
      requestedArtStyle.trim().toLowerCase() !== 'auto'
        ? requestedArtStyle.trim()
        : null
    const recommendation = recommendArtStyleForStoryline(variant)
    const effectiveArtStyleId =
      explicitStyle || recommendation.styleId || resolveVariantArtStyle(variant) || 'photorealistic'
    const artStyleSuffix = getArtStylePromptSuffix(effectiveArtStyleId)
    const negativeTerms = getArtStyleNegativeTerms(effectiveArtStyleId)

    const visionChars: Array<Record<string, any>> = Array.isArray(
      metadata.visionPhase?.characters
    )
      ? metadata.visionPhase.characters
      : []

    let generatedCount = 0
    const illustratedByIndex: Record<number, BeatIllustrationPatch> = {}
    const errors: Array<{ beatIndex: number; message: string }> = []

    for (const idx of indicesToGenerate) {
      const beat = beats[idx]
      try {
        const prompt = buildBeatStoryboardPrompt({
          beat,
          beatIndex: idx,
          variant,
          artStyleId: effectiveArtStyleId,
          artStyleSuffix,
          negativeTerms,
        })

        // Attach up to 2 Continuity character portrait references matching beat.characters
        const beatCharNames = Array.isArray(beat.characters)
          ? beat.characters.map((c: unknown) => String(c || '').toLowerCase().trim())
          : []
        const matchedRefs: ReferenceImage[] = []
        for (const vc of visionChars) {
          if (matchedRefs.length >= 2) break
          const refUrl = vc?.referenceImage || vc?.imageUrl
          const cName = String(vc?.name || '').trim()
          if (!refUrl || !cName) continue
          if (
            beatCharNames.some(
              (bn: string) =>
                bn === cName.toLowerCase() || cName.toLowerCase().includes(bn)
            )
          ) {
            matchedRefs.push({
              referenceId: matchedRefs.length + 1,
              imageUrl: String(refUrl),
              subjectDescription: `Character reference for "${cName}" — preserve facial identity and appearance`,
            })
          }
        }

        const modelPrompt = await englishForModel(prompt, storyLocale, properNouns)
        const base64Image = await generateImageWithGemini(modelPrompt, {
          aspectRatio: '16:9',
          imageSize: '1K',
          ...(matchedRefs.length > 0 ? { referenceImages: matchedRefs } : {}),
        })

        const blobUrl = await uploadImageToBlob(
          base64Image,
          `blueprint-beats/beat-${idx + 1}-${Date.now()}.png`,
          projectId
        )

        const illustratedAt = new Date().toISOString()
        const imagePatch: BeatIllustrationPatch = {
          imageUrl: blobUrl,
          storyboardStillUrl: blobUrl,
          illustratedAt,
        }
        illustratedByIndex[idx] = imagePatch
        beats[idx] = {
          ...beat,
          ...imagePatch,
        }
        generatedCount += 1
      } catch (err) {
        console.error(`[blueprint/beats/illustrate] Beat ${idx} failed:`, err)
        errors.push({
          beatIndex: idx,
          message: err instanceof Error ? err.message : 'Illustration failed',
        })
      }
    }

    let creditsCharged = 0
    if (generatedCount > 0) {
      creditsCharged = generatedCount * creditsPerBeat
      await CreditService.charge(
        billingOwnerId,
        creditsCharged,
        'ai_usage',
        projectId,
        {
          feature: 'blueprint_beat_illustration',
          projectId,
          generatedCount,
        }
      )

      // Reload fresh project metadata AFTER the long-running image generation
      // loop so we NEVER overwrite newer edits (like a 40-min runtime update or
      // AR optimization) saved while illustrations were generating.
      if (typeof (project as { reload?: () => Promise<unknown> }).reload === 'function') {
        await (project as { reload: () => Promise<unknown> }).reload()
      }
      const freshMetadata = { ...((project.metadata || {}) as Record<string, any>) }
      const freshVariants: Array<Record<string, any>> = Array.isArray(
        freshMetadata.treatmentVariants
      )
        ? [...freshMetadata.treatmentVariants]
        : freshMetadata.filmTreatmentVariant
          ? [freshMetadata.filmTreatmentVariant]
          : [...variants]
      const freshIdx = variantId
        ? Math.max(
            0,
            freshVariants.findIndex((v) => String(v?.id) === String(variantId))
          )
        : Math.min(targetVariantIdx, Math.max(0, freshVariants.length - 1))
      const freshVariant = { ...(freshVariants[freshIdx] || variant) }
      const baseBeatsForMerge =
        Array.isArray(freshVariant.beats) && freshVariant.beats.length > 0
          ? freshVariant.beats
          : beats
      const mergedFreshBeats = mergeBeatIllustrationsIntoBeats(
        baseBeatsForMerge,
        illustratedByIndex
      )

      freshVariant.beats = mergedFreshBeats
      freshVariants[freshIdx] = freshVariant
      freshMetadata.treatmentVariants = freshVariants
      if (freshMetadata.filmTreatmentVariant?.id === freshVariant.id) {
        freshMetadata.filmTreatmentVariant = {
          ...freshMetadata.filmTreatmentVariant,
          beats: mergeBeatIllustrationsIntoBeats(
            Array.isArray(freshMetadata.filmTreatmentVariant.beats) &&
              freshMetadata.filmTreatmentVariant.beats.length > 0
              ? freshMetadata.filmTreatmentVariant.beats
              : mergedFreshBeats,
            illustratedByIndex
          ),
        }
      }

      project.set('metadata', freshMetadata)
      project.changed('metadata', true)
      await project.save()

      // Sync active Blueprint share session if one exists (merge images only)
      try {
        const activeShare = await findActiveBlueprintSession(projectId, billingOwnerId)
        if (activeShare) {
          const sharePayload = getPayload(activeShare)
          if (sharePayload) {
            const shareBeats = Array.isArray(sharePayload.treatment?.beats)
              ? mergeBeatIllustrationsIntoBeats(
                  sharePayload.treatment.beats as Array<Record<string, any>>,
                  illustratedByIndex
                )
              : mergedFreshBeats
            await activeShare.update({
              payload: {
                ...sharePayload,
                treatment: {
                  ...sharePayload.treatment,
                  beats: shareBeats,
                },
              },
            })
          }
        }
      } catch (shareSyncErr) {
        console.warn('[blueprint/beats/illustrate] Share sync warning:', shareSyncErr)
      }
    }

    if (generatedCount === 0 && errors.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: errors[0].message,
          errors,
        },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      generatedCount,
      creditsCharged,
      artStyleUsed: effectiveArtStyleId,
      recommendedArtStyle: recommendation,
      beats,
      illustratedByIndex,
      ...(errors.length > 0 ? { partialErrors: errors } : {}),
    })
  } catch (error) {
    console.error('[blueprint/beats/illustrate] POST error:', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Beat illustration failed',
      },
      { status: 500 }
    )
  }
}

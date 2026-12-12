import { NextRequest, NextResponse } from 'next/server'
import Project from '@/models/Project'
import { sequelize } from '@/config/database'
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
  extractBeatIllustrationsMap,
  mergeBeatIllustrationsIntoBeats,
  type BeatIllustrationPatch,
} from '@/lib/blueprint/mergeBeatIllustrations'
import { isBeatIllustrationRateLimitError } from '@/lib/blueprint/beatIllustrationQueue'
import {
  isPhotorealisticBeatStyle,
  resolveEffectiveBeatArtStyle,
} from '@/lib/blueprint/beatArtStyleRecommendation'
import { stripLeadingChapterNumber } from '@/lib/blueprint/beatFormatting'

export const runtime = 'nodejs'
export const maxDuration = 300

const MAX_BEATS_PER_BATCH = 24
const LEGACY_BATCH_INTER_BEAT_DELAY_MS = 500
const LEGACY_BATCH_RATE_LIMIT_COOLDOWN_MS = 4500

interface IllustrateBeatsBody {
  projectId: string
  variantId?: string
  beatIndex?: number
  force?: boolean
  /** Optional art style preset override (omit or pass 'auto'/'blueprint' to use the Blueprint's locked art style). */
  artStyle?: string
  /** Optional structured ArtStyleSpec from the Blueprint (supports custom/AI-directed visual styles). */
  artStyleSpec?: Record<string, unknown> | null
  /** Optional live client beats snapshot so unsaved edits/durations are never overwritten by a stale DB read. */
  beats?: Array<Record<string, any>>
  /** Skip per-beat share session sync during multi-beat client-queued runs (caller syncs once at the end). */
  skipShareSync?: boolean
  /** Sync persisted beat illustrations to the active Blueprint share session without generating images. */
  syncShareOnly?: boolean
}

export function buildBeatStoryboardPrompt(params: {
  beat: Record<string, unknown>
  beatIndex: number
  variant: Record<string, unknown>
  artStyleId: string
  artStyleSuffix: string
  negativeTerms?: string
  isPhotorealistic?: boolean
}): string {
  const { beat, beatIndex, variant, artStyleId, artStyleSuffix, negativeTerms, isPhotorealistic } =
    params
  const rawTitle = String(beat.title || `Chapter ${beatIndex + 1}`).trim()
  const title = stripLeadingChapterNumber(rawTitle) || `Chapter ${beatIndex + 1}`
  const synopsis = String(beat.synopsis || beat.intent || '').trim()
  const era = String(beat.eraOrAge || '').trim()
  const settingHint = String(beat.settingHint || variant.setting || '').trim()
  const tone = String(variant.tone || 'cinematic').trim()
  const characters = Array.isArray(beat.characters)
    ? beat.characters.map((c) => String(c || '').trim()).filter(Boolean)
    : []

  const photoreal =
    typeof isPhotorealistic === 'boolean'
      ? isPhotorealistic
      : isPhotorealisticBeatStyle(artStyleId)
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
      artStyleSpec: requestedArtStyleSpec,
      beats: clientBeats,
      skipShareSync = false,
      syncShareOnly = false,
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

    if (syncShareOnly) {
      try {
        const activeShare = await findActiveBlueprintSession(projectId, billingOwnerId)
        if (activeShare) {
          const sharePayload = getPayload(activeShare)
          const persistedBeats = Array.isArray(variant.beats)
            ? (variant.beats as Array<Record<string, any>>)
            : []
          const persistedPatchMap = extractBeatIllustrationsMap(persistedBeats)
          if (sharePayload && Object.keys(persistedPatchMap).length > 0) {
            const shareBeats = Array.isArray(sharePayload.treatment?.beats)
              ? mergeBeatIllustrationsIntoBeats(
                  sharePayload.treatment.beats as Array<Record<string, any>>,
                  persistedPatchMap
                )
              : persistedBeats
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
      return NextResponse.json({ success: true, synced: true })
    }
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

    const resolvedBeatStyle = resolveEffectiveBeatArtStyle(variant, {
      requestedArtStyle,
      requestedArtStyleSpec,
      projectMetadata: metadata,
    })
    const effectiveArtStyleId = resolvedBeatStyle.styleId
    const artStyleSuffix = resolvedBeatStyle.promptSuffix
    const negativeTerms = resolvedBeatStyle.negativeTerms
    const isPhotoreal = resolvedBeatStyle.isPhotorealistic

    const visionChars: Array<Record<string, any>> = Array.isArray(
      metadata.visionPhase?.characters
    )
      ? metadata.visionPhase.characters
      : []

    let generatedCount = 0
    const illustratedByIndex: Record<number, BeatIllustrationPatch> = {}
    const errors: Array<{ beatIndex: number; message: string; rateLimited?: boolean }> = []
    const isSingleBeat = indicesToGenerate.length === 1
    const routeDeadlineAt = Date.now() + (isSingleBeat ? 95_000 : 250_000)

    for (let pos = 0; pos < indicesToGenerate.length; pos++) {
      const idx = indicesToGenerate[pos]
      if (request.signal?.aborted) {
        break
      }
      // Pace consecutive calls if a legacy caller requests multiple beats in one POST.
      if (pos > 0) {
        await new Promise((r) => setTimeout(r, LEGACY_BATCH_INTER_BEAT_DELAY_MS))
        if (request.signal?.aborted) break
      }
      const beat = beats[idx]
      try {
        const prompt = buildBeatStoryboardPrompt({
          beat,
          beatIndex: idx,
          variant,
          artStyleId: effectiveArtStyleId,
          artStyleSuffix,
          negativeTerms,
          isPhotorealistic: isPhotoreal,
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
          deadlineAt: routeDeadlineAt,
          signal: request.signal,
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
          clearLocalizedImages: true,
        }
        illustratedByIndex[idx] = imagePatch
        beats[idx] = {
          ...beat,
          ...imagePatch,
        }
        generatedCount += 1
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Illustration failed'
        const rateLimited = isBeatIllustrationRateLimitError(undefined, message)
        console.error(`[blueprint/beats/illustrate] Beat ${idx} failed:`, err)
        errors.push({
          beatIndex: idx,
          message,
          ...(rateLimited ? { rateLimited: true } : {}),
        })
        // Cool down before attempting the next beat in legacy multi-beat mode.
        if (rateLimited && pos < indicesToGenerate.length - 1 && !request.signal?.aborted) {
          await new Promise((r) => setTimeout(r, LEGACY_BATCH_RATE_LIMIT_COOLDOWN_MS))
        }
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

      const applyIllustrationsToProject = (
        targetProject: any
      ): Array<Record<string, any>> => {
        const freshMetadata = { ...((targetProject.metadata || {}) as Record<string, any>) }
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
        const merged = mergeBeatIllustrationsIntoBeats(
          baseBeatsForMerge,
          illustratedByIndex
        )

        freshVariant.beats = merged
        freshVariants[freshIdx] = freshVariant
        freshMetadata.treatmentVariants = freshVariants
        if (freshMetadata.filmTreatmentVariant?.id === freshVariant.id) {
          freshMetadata.filmTreatmentVariant = {
            ...freshMetadata.filmTreatmentVariant,
            beats: mergeBeatIllustrationsIntoBeats(
              Array.isArray(freshMetadata.filmTreatmentVariant.beats) &&
                freshMetadata.filmTreatmentVariant.beats.length > 0
                ? freshMetadata.filmTreatmentVariant.beats
                : merged,
              illustratedByIndex
            ),
          }
        }

        targetProject.set('metadata', freshMetadata)
        targetProject.changed('metadata', true)
        return merged
      }

      // Persist beat illustrations inside a brief row-locked transaction AFTER
      // Gemini & Blob complete so 2 concurrent beat workers never overwrite each
      // other's newly generated imageUrl — and never overwrite newer runtime/AR
      // edits saved while illustrations were generating.
      let mergedFreshBeats: Array<Record<string, any>> = beats
      let savedWithLock = false
      try {
        await sequelize.transaction(async (transaction) => {
          const lockedProject = await Project.findByPk(projectId, {
            transaction,
            lock: transaction.LOCK.UPDATE,
          })
          if (!lockedProject) return
          mergedFreshBeats = applyIllustrationsToProject(lockedProject)
          await lockedProject.save({ transaction })
          savedWithLock = true
        })
      } catch (txErr) {
        console.warn('[blueprint/beats/illustrate] Row-locked save fallback:', txErr)
      }

      if (!savedWithLock) {
        // Fallback: reload fresh project metadata before saving so newer edits
        // (like a 40-min runtime update or AR optimization) are never overwritten.
        if (typeof (project as { reload?: () => Promise<unknown> }).reload === 'function') {
          await (project as { reload: () => Promise<unknown> }).reload()
        }
        mergedFreshBeats = applyIllustrationsToProject(project)
        await project.save()
      }

      // Sync active Blueprint share session unless caller is running a queued
      // multi-beat batch and will issue one consolidated sync at completion.
      if (!skipShareSync) {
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
    }

    if (generatedCount === 0 && errors.length > 0) {
      const rateLimited = errors.some(
        (e) => e.rateLimited || isBeatIllustrationRateLimitError(undefined, e.message)
      )
      return NextResponse.json(
        {
          success: false,
          error: errors[0].message,
          errors,
          ...(rateLimited ? { retryable: true, retryAfterMs: 5000 } : {}),
        },
        { status: rateLimited ? 429 : 500 }
      )
    }

    return NextResponse.json({
      success: true,
      generatedCount,
      creditsCharged,
      artStyleUsed: effectiveArtStyleId,
      recommendedArtStyle: {
        styleId: resolvedBeatStyle.styleId,
        styleName: resolvedBeatStyle.styleName,
        source: resolvedBeatStyle.source,
      },
      beats,
      illustratedByIndex,
      ...(errors.length > 0 ? { partialErrors: errors } : {}),
    })
  } catch (error) {
    console.error('[blueprint/beats/illustrate] POST error:', error)
    const errMsg = error instanceof Error ? error.message : 'Beat illustration failed'
    const rateLimited = isBeatIllustrationRateLimitError(undefined, errMsg)
    return NextResponse.json(
      {
        success: false,
        error: errMsg,
        ...(rateLimited ? { retryable: true, retryAfterMs: 5000 } : {}),
      },
      { status: rateLimited ? 429 : 500 }
    )
  }
}

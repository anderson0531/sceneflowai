import { NextRequest, NextResponse } from 'next/server'
import Project from '@/models/Project'
import { sequelize } from '@/config/database'
import { getAuthenticatedUserId, assertProjectAccess } from '@/lib/projectAccess'
import { CreditService } from '@/services/CreditService'
import { IMAGE_CREDITS } from '@/lib/credits/creditCosts'
import { editVertexImage } from '@/lib/vertexai/vertexImageClient'
import { uploadImageToBlob } from '@/lib/storage/blob'
import { findActiveBlueprintSession, getPayload } from '@/lib/blueprint/shareSession'
import { translateBlueprintNarrationBatch } from '@/lib/blueprint/translateBlueprintNarration'
import {
  mergeBeatIllustrationsIntoBeats,
  normalizeBeatIllustrationLanguage,
  resolveBeatIllustrationUrl,
  type BeatIllustrationPatch,
} from '@/lib/blueprint/mergeBeatIllustrations'
import {
  buildIllustrationTranslationInstruction,
  detectIllustrationVisibleText,
} from '@/lib/blueprint/translateBeatIllustration'
import { isBeatIllustrationRateLimitError } from '@/lib/blueprint/beatIllustrationQueue'

export const runtime = 'nodejs'
export const maxDuration = 180

interface TranslateIllustrationsBody {
  projectId: string
  variantId?: string
  targetLanguage: string
  beatIndex?: number
  force?: boolean
  beats?: Array<Record<string, any>>
  skipShareSync?: boolean
}

export interface BeatIllustrationTranslationItemResult {
  beatIndex: number
  status: 'translated' | 'shared_no_text' | 'already_translated' | 'no_image' | 'failed'
  imageUrl?: string
  detectedTexts?: string[]
  translatedTexts?: string[]
  creditsCharged?: number
  error?: string
}

/**
 * POST /api/blueprint/beats/translate-illustrations
 *
 * Inspects Blueprint beat illustrations for visible text/captions/signage:
 * - Illustrations WITHOUT text are marked `imageHasText: false` and shared across
 *   all languages at zero image-generation cost.
 * - Illustrations WITH visible text have their text translated and cleanly edited
 *   into `targetLanguage`, saved under `beat.imageUrlsByLanguage[lang]`, and synced
 *   to any active Blueprint Share session.
 */
export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId(request)
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await request.json().catch(() => ({}))) as TranslateIllustrationsBody
    const {
      projectId,
      variantId,
      targetLanguage: rawTargetLanguage,
      beatIndex,
      force = false,
      beats: clientBeats,
      skipShareSync = false,
    } = body

    if (!projectId) {
      return NextResponse.json({ success: false, error: 'projectId is required' }, { status: 400 })
    }

    const targetLanguage = normalizeBeatIllustrationLanguage(rawTargetLanguage)
    if (!rawTargetLanguage || targetLanguage === 'en') {
      return NextResponse.json(
        { success: false, error: 'Select a non-English target language to translate illustrations' },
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

    let indicesToProcess: number[] = []
    if (typeof beatIndex === 'number') {
      if (beatIndex < 0 || beatIndex >= beats.length) {
        return NextResponse.json({ success: false, error: 'Invalid beatIndex' }, { status: 400 })
      }
      indicesToProcess = [beatIndex]
    } else {
      indicesToProcess = beats.map((_, idx) => idx)
    }

    const creditsPerImage = IMAGE_CREDITS.FRAME_GENERATION
    const patchesByIndex: Record<number, BeatIllustrationPatch> = {}
    const results: BeatIllustrationTranslationItemResult[] = []
    let translatedCount = 0
    let sharedNoTextCount = 0
    let skippedAlreadyTranslatedCount = 0
    let creditsCharged = 0

    for (const idx of indicesToProcess) {
      if (request.signal?.aborted) break
      const beat = beats[idx]
      const baseUrl = resolveBeatIllustrationUrl(beat, 'en')
      if (!baseUrl) {
        results.push({ beatIndex: idx, status: 'no_image' })
        continue
      }

      const existingLocalizedUrl =
        beat?.imageUrlsByLanguage && typeof beat.imageUrlsByLanguage === 'object'
          ? (beat.imageUrlsByLanguage as Record<string, string>)[targetLanguage]
          : undefined

      if (!force && existingLocalizedUrl) {
        skippedAlreadyTranslatedCount += 1
        results.push({
          beatIndex: idx,
          status: 'already_translated',
          imageUrl: existingLocalizedUrl,
          creditsCharged: 0,
        })
        continue
      }

      if (!force && beat?.imageHasText === false) {
        sharedNoTextCount += 1
        results.push({
          beatIndex: idx,
          status: 'shared_no_text',
          imageUrl: baseUrl,
          creditsCharged: 0,
        })
        continue
      }

      try {
        // 1. Inspect base illustration via Gemini Vision for visible text/captions/signage
        const detection = await detectIllustrationVisibleText(baseUrl, request.signal)

        if (!detection.hasVisibleText || detection.detectedTexts.length === 0) {
          sharedNoTextCount += 1
          patchesByIndex[idx] = {
            imageHasText: false,
            detectedImageTexts: [],
          }
          results.push({
            beatIndex: idx,
            status: 'shared_no_text',
            imageUrl: baseUrl,
            detectedTexts: [],
            creditsCharged: 0,
          })
          continue
        }

        // 2. Ensure credits ONLY when an illustration actually contains text and needs editing
        const hasCredits = await CreditService.ensureCredits(billingOwnerId, creditsPerImage)
        if (!hasCredits) {
          const breakdown = await CreditService.getCreditBreakdown(billingOwnerId).catch(() => null)
          return NextResponse.json(
            {
              success: false,
              error: 'Insufficient credits to translate illustration with text',
              creditsRequired: creditsPerImage,
              creditsAvailable: breakdown?.total_credits ?? 0,
              translatedCount,
              sharedNoTextCount,
              creditsCharged,
              results,
              patchesByIndex,
            },
            { status: 402 }
          )
        }

        // 3. Translate detected text snippets accurately into the target language
        const translatedTexts = await translateBlueprintNarrationBatch(
          detection.detectedTexts,
          targetLanguage,
          'en'
        )

        const instruction = buildIllustrationTranslationInstruction({
          targetLanguage,
          detectedTexts: detection.detectedTexts,
          translatedTexts,
        })

        // 4. Edit ONLY the visible text inside the illustration while preserving the artwork
        const edited = await editVertexImage({
          sourceImage: baseUrl,
          instruction,
          aspectRatio: '16:9',
          editIntent: 'preVisEdit',
          signal: request.signal,
        })

        const editedDataUrl = edited.imageBase64
          ? `data:${edited.mimeType || 'image/png'};base64,${edited.imageBase64}`
          : ''
        if (!editedDataUrl) {
          throw new Error('Image translation returned empty result')
        }

        const filename = `blueprint-beats/beat-${idx + 1}-${targetLanguage}-${Date.now()}.png`
        const uploadedUrl = await uploadImageToBlob(editedDataUrl, filename, projectId)

        await CreditService.charge(
          billingOwnerId,
          creditsPerImage,
          'ai_usage',
          projectId,
          {
            feature: 'blueprint_beat_illustration_translate',
            projectId,
            variantId: variant.id,
            beatIndex: idx,
            targetLanguage,
            detectedTexts: detection.detectedTexts,
          }
        )
        creditsCharged += creditsPerImage
        translatedCount += 1

        patchesByIndex[idx] = {
          imageHasText: true,
          detectedImageTexts: detection.detectedTexts,
          imageUrlsByLanguage: {
            [targetLanguage]: uploadedUrl,
          },
        }
        results.push({
          beatIndex: idx,
          status: 'translated',
          imageUrl: uploadedUrl,
          detectedTexts: detection.detectedTexts,
          translatedTexts,
          creditsCharged: creditsPerImage,
        })
      } catch (beatErr) {
        const message =
          beatErr instanceof Error ? beatErr.message : 'Illustration translation failed'
        const rateLimited = isBeatIllustrationRateLimitError(undefined, message)
        console.warn(
          `[blueprint/beats/translate-illustrations] Beat ${idx + 1} (${targetLanguage}) failed:`,
          message
        )
        results.push({
          beatIndex: idx,
          status: 'failed',
          error: message,
        })
        if (indicesToProcess.length === 1) {
          return NextResponse.json(
            {
              success: false,
              error: message,
              results,
              ...(rateLimited ? { retryable: true, retryAfterMs: 5000 } : {}),
            },
            { status: rateLimited ? 429 : 500 }
          )
        }
      }
    }

    // Persist patches inside a row-locked transaction so concurrent workers never collide
    let mergedFreshBeats = mergeBeatIllustrationsIntoBeats(beats, patchesByIndex)
    if (Object.keys(patchesByIndex).length > 0) {
      const applyPatchesToProject = (targetProject: any): Array<Record<string, any>> => {
        const freshMeta = { ...((targetProject.metadata || {}) as Record<string, any>) }
        const freshVariants: Array<Record<string, any>> = Array.isArray(freshMeta.treatmentVariants)
          ? freshMeta.treatmentVariants.map((v: Record<string, any>) => ({ ...v }))
          : freshMeta.filmTreatmentVariant
            ? [{ ...freshMeta.filmTreatmentVariant }]
            : []
        const freshIdx = variantId
          ? Math.max(
              0,
              freshVariants.findIndex((v) => String(v?.id) === String(variantId))
            )
          : targetVariantIdx
        const freshVariant = freshVariants[freshIdx] ? { ...freshVariants[freshIdx] } : { ...variant }
        const existingBeats: Array<Record<string, any>> = Array.isArray(freshVariant.beats)
          ? freshVariant.beats
          : beats
        const nextBeats = mergeBeatIllustrationsIntoBeats(existingBeats, patchesByIndex)
        freshVariant.beats = nextBeats
        freshVariants[freshIdx] = freshVariant
        freshMeta.treatmentVariants = freshVariants
        if (
          freshMeta.filmTreatmentVariant &&
          String(freshMeta.filmTreatmentVariant?.id || '') === String(freshVariant.id || '')
        ) {
          freshMeta.filmTreatmentVariant = {
            ...freshMeta.filmTreatmentVariant,
            beats: nextBeats,
          }
        }
        targetProject.metadata = freshMeta
        if (typeof targetProject.changed === 'function') {
          targetProject.changed('metadata', true)
        }
        return nextBeats
      }

      let savedWithLock = false
      try {
        await sequelize.transaction(async (transaction) => {
          const lockedProject = await Project.findByPk(projectId, {
            transaction,
            lock: transaction.LOCK.UPDATE,
          })
          if (!lockedProject) return
          mergedFreshBeats = applyPatchesToProject(lockedProject)
          await lockedProject.save({ transaction })
          savedWithLock = true
        })
      } catch (txErr) {
        console.warn('[blueprint/beats/translate-illustrations] Row-locked save fallback:', txErr)
      }

      if (!savedWithLock) {
        if (typeof (project as { reload?: () => Promise<unknown> }).reload === 'function') {
          await (project as { reload: () => Promise<unknown> }).reload()
        }
        mergedFreshBeats = applyPatchesToProject(project)
        await project.save()
      }

      if (!skipShareSync) {
        try {
          const activeShare = await findActiveBlueprintSession(projectId, billingOwnerId)
          if (activeShare) {
            const sharePayload = getPayload(activeShare)
            if (sharePayload) {
              const shareBeats = Array.isArray(sharePayload.treatment?.beats)
                ? mergeBeatIllustrationsIntoBeats(
                    sharePayload.treatment.beats as Array<Record<string, any>>,
                    patchesByIndex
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
          console.warn('[blueprint/beats/translate-illustrations] Share sync warning:', shareSyncErr)
        }
      }
    }

    return NextResponse.json({
      success: true,
      targetLanguage,
      translatedCount,
      sharedNoTextCount,
      skippedAlreadyTranslatedCount,
      creditsCharged,
      results,
      patchesByIndex,
      beats: mergedFreshBeats,
    })
  } catch (error) {
    console.error('[blueprint/beats/translate-illustrations] POST error:', error)
    const errMsg = error instanceof Error ? error.message : 'Illustration translation failed'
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

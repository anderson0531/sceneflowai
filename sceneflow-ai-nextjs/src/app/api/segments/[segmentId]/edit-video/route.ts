import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { resolveUserId } from '@/lib/userHelper'
import { CreditService } from '@/services/CreditService'
import { logProviderCost } from '@/lib/credits/costTracking'
import { OMNI_MODEL_ID } from '@/lib/credits/quoteGenerationCredits'
import { resolveGenerationQuote } from '@/lib/credits/resolveGenerationQuote'
import {
  recordProviderRunFinish,
  recordProviderRunStart,
} from '@/lib/credits/meteredGateway'
import {
  normalizeOmniResolution,
  type OmniReferenceImage,
  type OmniVideoResolution,
} from '@/lib/gemini/omniVideoInteractions'
import {
  downloadVideoFile,
  editVideoWithOmni,
  waitForVideoCompletion,
} from '@/lib/gemini/videoClient'
import { deleteGcsUriSafe } from '@/lib/storage/omniGcsStaging'
import { uploadVideoToBlob } from '@/lib/storage/blob'
import { runInVideoGenerationGate } from '@/lib/video/videoGenerationGate'
import {
  extractAvatarHandlesFromText,
  resolveAvatarHandlesInPrompt,
} from '@/lib/avatar/resolveAvatarHandles'
import { loadSharedAvatarHandleCandidates } from '@/lib/avatar/loadSharedAvatarHandles'
import { getVideoDurationFromBuffer } from '@/lib/video/serverVideoDuration'
import { appendTakeToProductionSceneFast } from '@/lib/projects/fastProductionScenePatch'
import { classifyVertexRateLimitHttp } from '@/lib/gemini/vertexRateLimit'
import { isVertexContentPolicyError } from '@/lib/generation/contentPolicy'
import {
  englishForModel,
  resolveRequestStoryLocale,
} from '@/i18n/server/requestLocale'
import type { SceneSegmentTake } from '@/components/vision/scene-production/types'

export const maxDuration = 300
export const runtime = 'nodejs'

interface EditVideoRequest {
  projectId: string
  sceneId: string
  instruction: string
  sourceVideoUrl?: string
  previousInteractionId?: string
  previousInteractionExpiry?: string
  resolution?: '360p' | '720p' | '1080p' | '4k' | '4K'
  durationSeconds?: number
  sourceTakeId?: string
  thumbnailUrl?: string
  prompt?: string
  clipLanguage?: string
  referenceImages?: Array<{ url?: string; imageUrl?: string; label?: string; name?: string }>
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ segmentId: string }> }
) {
  let activeHoldId: string | null = null
  let activeRunId: string | null = null
  let activeHoldCredits = 0
  let stagedInputGcsUri: string | undefined
  let outputGcsUri: string | undefined
  const { segmentId } = await params

  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    let dbUserId = String(session.user.id)
    try {
      dbUserId = await resolveUserId(dbUserId)
    } catch {
      // Keep session id fallback
    }

    const body = (await req.json()) as Partial<EditVideoRequest>
    const projectId = body.projectId?.trim() || ''
    const sceneId = body.sceneId?.trim() || ''
    const instruction = body.instruction?.trim() || ''
    const sourceVideoUrl = body.sourceVideoUrl?.trim() || ''
    const previousInteractionId = body.previousInteractionId?.trim() || ''

    if (!projectId || !sceneId || !instruction) {
      return NextResponse.json(
        { error: 'Missing required fields: projectId, sceneId, instruction' },
        { status: 400 }
      )
    }

    if (!sourceVideoUrl && !previousInteractionId) {
      return NextResponse.json(
        { error: 'Either sourceVideoUrl or previousInteractionId is required to edit a clip' },
        { status: 400 }
      )
    }

    const { storyLocale } = await resolveRequestStoryLocale(req, {
      projectId,
      userId: dbUserId,
    })
    const modelInstruction = (await englishForModel(instruction, storyLocale)).trim() || instruction

    const targetRes: OmniVideoResolution = normalizeOmniResolution(body.resolution || '720p')
    const durationSeconds = Math.max(
      1,
      Math.min(15, Math.round(Number(body.durationSeconds) || 15))
    )

    const referenceImages: OmniReferenceImage[] = Array.isArray(body.referenceImages)
      ? body.referenceImages
          .slice(0, 6)
          .map((ref) => ({
            imageUrl: ref.imageUrl || ref.url,
            label: ref.label || ref.name,
          }))
          .filter((ref) => Boolean(ref.imageUrl))
      : []

    const quote = await resolveGenerationQuote({
      kind: 'clip',
      provider: 'google_vertex',
      model: OMNI_MODEL_ID,
      resolution: targetRes,
      durationSeconds,
      audio: true,
      referenceImageCount: referenceImages.length,
      userKeyUsed: false,
    })

    const reservation = await CreditService.reserveCredits({
      userId: dbUserId,
      amount: quote.credits,
      reason: 'ai_usage',
      provider: 'vertex',
      operation: `omni_edit_${targetRes}`,
      projectId,
      ref: projectId,
      ttlSeconds: 1800,
      meta: {
        route: '/api/segments/[segmentId]/edit-video',
        segmentId,
        sceneId,
        projectId,
        resolution: targetRes,
        duration: durationSeconds,
        model: OMNI_MODEL_ID,
        instructionPreview: instruction.slice(0, 140),
      },
    })
    activeHoldId = reservation.holdId
    activeHoldCredits = quote.credits

    activeRunId = await recordProviderRunStart({
      userId: dbUserId,
      projectId,
      route: '/api/segments/[segmentId]/edit-video',
      provider: 'google_vertex',
      model: OMNI_MODEL_ID,
      operation: `omni_edit_${targetRes}`,
      credentialSource: 'platform',
      holdId: activeHoldId,
      estimatedCogsUsd: quote.cogsUsd,
      unitsBilled: durationSeconds,
      unitType: 'per_second',
      meta: { segmentId, sceneId, resolution: targetRes },
    })

    let resolvedEditMode: 'stateful' | 'stateless' = 'stateless'
    let dispatchEditInstruction = modelInstruction
    let dispatchEditRefs = referenceImages

    if (extractAvatarHandlesFromText(modelInstruction || '').length > 0) {
      try {
        const handleCandidates = await loadSharedAvatarHandleCandidates({
          userId: dbUserId,
          projectCharacters: [],
        })
        const resolved = resolveAvatarHandlesInPrompt({
          prompt: modelInstruction,
          candidates: handleCandidates,
          separateScoreActive: true,
        })
        if (resolved.resolvedHandles.length > 0) {
          dispatchEditInstruction = resolved.resolvedPrompt
          const seenUrls = new Set(
            dispatchEditRefs.map((r) => r.imageUrl || r.url).filter(Boolean)
          )
          const extraRefs = resolved.referenceImages
            .filter((p) => !seenUrls.has(p.url))
            .map((p) => ({
              imageUrl: p.url,
              url: p.url,
              type: 'character' as const,
              label: p.label,
            }))
          dispatchEditRefs = [...extraRefs, ...dispatchEditRefs]
          console.log(
            '[AvatarHandleResolver][ClipDirector] Resolved @handles:',
            JSON.stringify(resolved.auditLog)
          )
        }
      } catch (handleErr) {
        console.warn('[AvatarHandleResolver][ClipDirector] Resolution skipped:', handleErr)
      }
    }

    const result = await runInVideoGenerationGate(async () => {
      const submit = await editVideoWithOmni({
        instruction: dispatchEditInstruction,
        sourceVideoUrl: sourceVideoUrl || undefined,
        previousInteractionId: previousInteractionId || undefined,
        previousInteractionExpiry: body.previousInteractionExpiry,
        resolution: targetRes,
        referenceImages: dispatchEditRefs.length > 0 ? dispatchEditRefs : undefined,
        scopeId: projectId,
      })
      resolvedEditMode = submit.editMode
      stagedInputGcsUri = submit.stagedInputGcsUri

      if (submit.status === 'FAILED') {
        throw new Error(submit.error || 'Omni video edit submission failed')
      }
      if (submit.status === 'COMPLETED' && submit.videoUrl) {
        return submit
      }
      if (!submit.operationName) {
        throw new Error('Omni video edit did not return an interaction ID for polling')
      }
      const completed = await waitForVideoCompletion(submit.operationName, 240, 8, {
        initialDelaySeconds: 12,
      })
      if (completed.status !== 'COMPLETED' || !completed.videoUrl) {
        throw new Error(completed.error || 'Omni video edit failed or timed out')
      }
      return completed
    })

    if (result.videoUrl?.startsWith('gs://')) {
      outputGcsUri = result.videoUrl
    }

    const videoBuffer = await downloadVideoFile(result.videoUrl!)
    if (!videoBuffer || videoBuffer.length === 0) {
      throw new Error('Failed to download edited video bytes from Vertex AI')
    }

    const measuredDuration =
      (await getVideoDurationFromBuffer(videoBuffer).catch(() => null)) ?? durationSeconds

    const filename = `segments/${segmentId}-edit-${targetRes}-${Date.now()}.mp4`
    const assetUrl = await uploadVideoToBlob(videoBuffer, filename, projectId)

    const nowIso = new Date().toISOString()
    const newTake: SceneSegmentTake = {
      id: `${segmentId}-edit-${Date.now()}`,
      createdAt: nowIso,
      assetUrl,
      videoUrl: assetUrl,
      ...(body.thumbnailUrl ? { thumbnailUrl: body.thumbnailUrl } : {}),
      durationSec: measuredDuration,
      status: 'COMPLETE',
      notes: `Clip Director (${resolvedEditMode === 'stateful' ? 'linked take' : 'source clip'}): ${instruction.slice(0, 120)}`,
      prompt: body.prompt?.trim()
        ? `${body.prompt.trim()}\n[Edit] ${instruction}`
        : instruction,
      resolution: targetRes,
      qualityTier: targetRes === '1080p' || targetRes === '4k' ? 'premium' : 'fast',
      editInstruction: instruction,
      ...(body.sourceTakeId ? { editedFromTakeId: body.sourceTakeId } : {}),
      ...(result.veoVideoRef ? { veoVideoRef: result.veoVideoRef } : {}),
      ...(result.veoVideoRefExpiry ? { veoVideoRefExpiry: result.veoVideoRefExpiry } : {}),
      synthIdEmbedded: true,
      provenanceProvider: 'google_vertex_synthid',
    }

    await appendTakeToProductionSceneFast({
      projectId,
      sceneId,
      segmentId,
      take: newTake,
      clipLanguage: body.clipLanguage,
    }).catch((err) => {
      console.warn('[Omni Edit] Fast DB persist skipped (client state will sync):', err)
    })

    const finalQuote = await resolveGenerationQuote({
      kind: 'clip',
      provider: 'google_vertex',
      model: OMNI_MODEL_ID,
      resolution: targetRes,
      durationSeconds: Math.max(1, Math.min(durationSeconds, Math.round(measuredDuration))),
      audio: true,
      referenceImageCount: referenceImages.length,
      userKeyUsed: false,
    })
    const finalCredits = Math.min(activeHoldCredits, finalQuote.credits)

    const captured = await CreditService.captureHold({
      holdId: activeHoldId,
      finalAmount: finalCredits,
      reason: 'ai_usage',
      ref: projectId,
      meta: {
        projectId,
        segmentId,
        sceneId,
        assetCategory: 'clips',
        resolution: targetRes,
        isRetake: true,
        editMode: resolvedEditMode,
        operation: `omni_edit_${targetRes}`,
      },
    })
    activeHoldId = null

    const settledRunId = activeRunId
    activeRunId = null
    await recordProviderRunFinish({
      runId: settledRunId,
      status: 'succeeded',
      unitsBilled: measuredDuration,
      unitType: 'per_second',
      estimatedCogsUsd: finalQuote.cogsUsd,
      ledgerId: captured.ledgerId,
      chargedCredits: captured.charged,
      httpStatus: 200,
    })

    await logProviderCost({
      userId: dbUserId,
      operation: `omni_edit_${targetRes}`,
      provider: 'sceneflow-ai',
      model: OMNI_MODEL_ID,
      creditsCharged: captured.charged,
      providerCostUsd: finalQuote.cogsUsd,
      marginPercent: 0,
      videoDurationSec: measuredDuration,
      projectId,
      sceneId,
      segmentId,
      byok: false,
      resolution: targetRes,
      vendor: 'google_vertex',
      timestamp: new Date(),
    })

    return NextResponse.json({
      success: true,
      segmentId,
      assetUrl,
      take: newTake,
      resolution: targetRes,
      editMode: resolvedEditMode,
      durationSeconds: measuredDuration,
      creditsCharged: captured.charged,
      synthIdEmbedded: true,
      provenanceProvider: 'google_vertex_synthid',
    })
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : 'Failed to edit clip'
    console.error('[Omni Edit] Error:', error)

    if (activeHoldId) {
      await CreditService.releaseHold({
        holdId: activeHoldId,
        reason: 'EDIT_FAILED',
        meta: { segmentId, error: errMsg.slice(0, 200) },
      }).catch((e) => console.error('[Omni Edit] Failed to release hold:', e))
      activeHoldId = null
    }
    if (activeRunId) {
      const isRateLimit = Boolean(classifyVertexRateLimitHttp(errMsg))
      await recordProviderRunFinish({
        runId: activeRunId,
        status: isRateLimit ? 'rate_limited' : 'failed',
        httpStatus: isRateLimit ? 429 : 500,
        errorCode: isRateLimit ? 'RATE_LIMITED' : 'EDIT_FAILED',
        estimatedCogsUsd: 0,
        chargedCredits: 0,
      }).catch(() => {})
      activeRunId = null
    }

    if (errMsg === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json(
        { error: 'Insufficient credits', code: 'INSUFFICIENT_CREDITS', required: activeHoldCredits || undefined },
        { status: 402 }
      )
    }
    const rateLimit = classifyVertexRateLimitHttp(errMsg)
    if (rateLimit) {
      return NextResponse.json(
        { error: rateLimit.error, retryAfter: rateLimit.retryAfter, isRateLimited: true },
        { status: rateLimit.status, headers: rateLimit.headers }
      )
    }
    if (isVertexContentPolicyError(errMsg) || errMsg.toLowerCase().includes('content_blocked')) {
      return NextResponse.json(
        { error: 'Vertex safety filter blocked this edit instruction. Soften wording and retry.', code: 'CONTENT_POLICY_VIOLATION', technicalDetails: errMsg },
        { status: 422 }
      )
    }
    return NextResponse.json({ error: errMsg }, { status: 500 })
  } finally {
    if (stagedInputGcsUri) void deleteGcsUriSafe(stagedInputGcsUri)
    if (outputGcsUri) void deleteGcsUriSafe(outputGcsUri)
  }
}

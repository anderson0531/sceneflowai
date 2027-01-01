import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { resolveUserId } from '@/lib/userHelper'
import { CreditService } from '@/services/CreditService'
import { logProviderCost } from '@/lib/credits/costTracking'
import {
  OMNI_MODEL_ID,
  operationForVideoUpscale,
} from '@/lib/credits/quoteGenerationCredits'
import { resolveGenerationQuote } from '@/lib/credits/resolveGenerationQuote'
import {
  recordProviderRunFinish,
  recordProviderRunStart,
} from '@/lib/credits/meteredGateway'
import {
  isValidOmniUpscaleTransition,
  normalizeOmniResolution,
  type OmniVideoResolution,
} from '@/lib/gemini/omniVideoInteractions'
import {
  downloadVideoFile,
  upscaleVideoWithOmni,
  waitForVideoCompletion,
} from '@/lib/gemini/videoClient'
import { deleteGcsUriSafe } from '@/lib/storage/omniGcsStaging'
import { uploadVideoToBlob } from '@/lib/storage/blob'
import { runInVideoGenerationGate } from '@/lib/video/videoGenerationGate'
import { getVideoDurationFromBuffer } from '@/lib/video/serverVideoDuration'
import { appendTakeToProductionSceneFast } from '@/lib/projects/fastProductionScenePatch'
import { classifyVertexRateLimitHttp } from '@/lib/gemini/vertexRateLimit'
import type { SceneSegmentTake } from '@/components/vision/scene-production/types'

export const maxDuration = 300
export const runtime = 'nodejs'

interface UpscaleVideoRequest {
  projectId: string
  sceneId: string
  sourceVideoUrl: string
  sourceResolution?: string
  targetResolution: '720p' | '1080p' | '4k' | '4K'
  durationSeconds?: number
  sourceTakeId?: string
  thumbnailUrl?: string
  prompt?: string
  clipLanguage?: string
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

    const body = (await req.json()) as Partial<UpscaleVideoRequest>
    const projectId = body.projectId?.trim() || ''
    const sceneId = body.sceneId?.trim() || ''
    const sourceVideoUrl = body.sourceVideoUrl?.trim() || ''
    if (!projectId || !sceneId || !sourceVideoUrl || !body.targetResolution) {
      return NextResponse.json(
        { error: 'Missing required fields: projectId, sceneId, sourceVideoUrl, targetResolution' },
        { status: 400 }
      )
    }

    const sourceRes = normalizeOmniResolution(body.sourceResolution || '720p')
    const targetRes = normalizeOmniResolution(body.targetResolution)
    if (targetRes === '360p' || !isValidOmniUpscaleTransition(sourceRes, targetRes)) {
      return NextResponse.json(
        {
          error:
            sourceRes === '360p' && targetRes === '4k'
              ? 'Direct 360p -> 4K upscale is not supported. Upscale to 720p or 1080p first.'
              : `Invalid upscale path: ${sourceRes} -> ${targetRes}`,
          code: 'INVALID_UPSCALE_PATH',
        },
        { status: 400 }
      )
    }

    const operation = operationForVideoUpscale({
      fromResolution: sourceRes,
      toResolution: targetRes,
    })
    if (!operation) {
      return NextResponse.json(
        { error: `Unsupported upscale path: ${sourceRes} -> ${targetRes}` },
        { status: 400 }
      )
    }

    const durationSeconds = Math.max(
      1,
      Math.min(15, Math.round(Number(body.durationSeconds) || 15))
    )

    const quote = await resolveGenerationQuote({
      kind: 'clip',
      provider: 'google_vertex',
      model: OMNI_MODEL_ID,
      resolution: targetRes,
      operationOverride: operation,
      units: durationSeconds,
      durationSeconds,
      userKeyUsed: false,
      userId: dbUserId,
    })

    const reservation = await CreditService.reserveCredits({
      userId: dbUserId,
      amount: quote.credits,
      reason: 'ai_usage',
      provider: 'vertex',
      operation: quote.operation,
      projectId,
      ref: projectId,
      ttlSeconds: 1800,
      meta: {
        route: '/api/segments/[segmentId]/upscale-video',
        segmentId,
        sceneId,
        projectId,
        sourceResolution: sourceRes,
        targetResolution: targetRes,
        duration: durationSeconds,
        model: OMNI_MODEL_ID,
      },
    })
    activeHoldId = reservation.holdId
    activeHoldCredits = quote.credits

    activeRunId = await recordProviderRunStart({
      userId: dbUserId,
      projectId,
      route: '/api/segments/[segmentId]/upscale-video',
      provider: 'google_vertex',
      model: OMNI_MODEL_ID,
      operation: quote.operation,
      credentialSource: 'platform',
      holdId: activeHoldId,
      estimatedCogsUsd: quote.cogsUsd,
      unitsBilled: durationSeconds,
      unitType: 'per_second',
      meta: { segmentId, sceneId, sourceRes, targetRes },
    })

    const result = await runInVideoGenerationGate(async () => {
      const submit = await upscaleVideoWithOmni({
        sourceVideoUrl,
        targetResolution: targetRes as Exclude<OmniVideoResolution, '360p'>,
        scopeId: projectId,
      })
      stagedInputGcsUri = submit.stagedInputGcsUri

      if (submit.status === 'FAILED') {
        throw new Error(submit.error || 'Omni upscale submission failed')
      }
      if (submit.status === 'COMPLETED' && submit.videoUrl) {
        return submit
      }
      if (!submit.operationName) {
        throw new Error('Omni upscale did not return an interaction ID for polling')
      }
      const completed = await waitForVideoCompletion(submit.operationName, 240, 8, {
        initialDelaySeconds: 10,
      })
      if (completed.status !== 'COMPLETED' || !completed.videoUrl) {
        throw new Error(completed.error || 'Omni upscale failed or timed out')
      }
      return completed
    })

    if (result.videoUrl?.startsWith('gs://')) {
      outputGcsUri = result.videoUrl
    }

    const videoBuffer = await downloadVideoFile(result.videoUrl!)
    if (!videoBuffer || videoBuffer.length === 0) {
      throw new Error('Failed to download upscaled video bytes from Vertex AI')
    }

    const measuredDuration =
      (await getVideoDurationFromBuffer(videoBuffer).catch(() => null)) ?? durationSeconds

    const filename = `segments/${segmentId}-upscale-${targetRes}-${Date.now()}.mp4`
    const assetUrl = await uploadVideoToBlob(videoBuffer, filename, projectId)

    const nowIso = new Date().toISOString()
    const newTake: SceneSegmentTake = {
      id: `${segmentId}-upscale-${Date.now()}`,
      createdAt: nowIso,
      assetUrl,
      videoUrl: assetUrl,
      ...(body.thumbnailUrl ? { thumbnailUrl: body.thumbnailUrl } : {}),
      durationSec: measuredDuration,
      status: 'COMPLETE',
      notes: `Upscaled ${sourceRes} → ${targetRes === '4k' ? '4K' : targetRes}`,
      ...(body.prompt?.trim() ? { prompt: body.prompt.trim() } : {}),
      resolution: targetRes,
      qualityTier: targetRes === '1080p' || targetRes === '4k' ? 'premium' : 'fast',
      upscaledFromResolution: sourceRes as '360p' | '720p' | '1080p',
      ...(body.sourceTakeId ? { upscaledFromTakeId: body.sourceTakeId } : {}),
      ...(result.veoVideoRef ? { veoVideoRef: result.veoVideoRef } : {}),
      ...(result.veoVideoRefExpiry ? { veoVideoRefExpiry: result.veoVideoRefExpiry } : {}),
      synthIdEmbedded: true,
      provenanceProvider: 'google_vertex_synthid',
    }

    // Persist directly to DB so the paid upscaled take is never lost even if the tab closes
    await appendTakeToProductionSceneFast({
      projectId,
      sceneId,
      segmentId,
      take: newTake,
      clipLanguage: body.clipLanguage,
    }).catch((err) => {
      console.warn('[Omni Upscale] Fast DB persist skipped (client state will sync):', err)
    })

    // Re-quote using measured duration if shorter than requested estimate (never overcharge beyond hold)
    const finalQuote = await resolveGenerationQuote({
      kind: 'clip',
      provider: 'google_vertex',
      model: OMNI_MODEL_ID,
      resolution: targetRes,
      operationOverride: operation,
      units: Math.max(1, Math.min(durationSeconds, Math.round(measuredDuration))),
      durationSeconds: Math.max(1, Math.min(durationSeconds, Math.round(measuredDuration))),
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
        assetCategory: 'render',
        resolution: targetRes,
        sourceResolution: sourceRes,
        targetResolution: targetRes,
        operation: finalQuote.operation,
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
      operation: finalQuote.operation,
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
      upscaledFromResolution: sourceRes,
      durationSeconds: measuredDuration,
      creditsCharged: captured.charged,
      synthIdEmbedded: true,
      provenanceProvider: 'google_vertex_synthid',
    })
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : 'Failed to upscale clip'
    console.error('[Omni Upscale] Error:', error)

    if (activeHoldId) {
      await CreditService.releaseHold({
        holdId: activeHoldId,
        reason: 'UPSCALE_FAILED',
        meta: { segmentId, error: errMsg.slice(0, 200) },
      }).catch((e) => console.error('[Omni Upscale] Failed to release hold:', e))
      activeHoldId = null
    }
    if (activeRunId) {
      const isRateLimit = Boolean(classifyVertexRateLimitHttp(errMsg))
      await recordProviderRunFinish({
        runId: activeRunId,
        status: isRateLimit ? 'rate_limited' : 'failed',
        httpStatus: isRateLimit ? 429 : 500,
        errorCode: isRateLimit ? 'RATE_LIMITED' : 'UPSCALE_FAILED',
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
    return NextResponse.json({ error: errMsg }, { status: 500 })
  } finally {
    // Best-effort cleanup of ephemeral GCS input/output objects
    if (stagedInputGcsUri) void deleteGcsUriSafe(stagedInputGcsUri)
    if (outputGcsUri) void deleteGcsUriSafe(outputGcsUri)
  }
}

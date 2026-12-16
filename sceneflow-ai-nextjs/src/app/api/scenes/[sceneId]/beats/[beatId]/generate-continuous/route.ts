import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import Project from '@/models/Project'
import { sequelize } from '@/config/database'
import { isBeatFirstPipelineEnabled, getSceneBeats } from '@/lib/script/beatMigration'
import { enforceVideoGenerationUnlock } from '@/lib/script/enforceVideoGenerationUnlock'
import { compileBeatVideoPromptFromDirection } from '@/lib/scene/beatVideoPromptCompiler'
import { resolveUserId } from '@/lib/userHelper'
import { resolveProjectArtStyle } from '@/lib/vision/artStyle'
import type { DetailedSceneDirection } from '@/types/scene-direction'
import { resolveBeatVideoReferences } from '@/lib/vision/resolveBeatVideoReferences'
import {
  findSceneById,
  getVisionScriptScenes,
} from '@/lib/script/resolveSceneById'
import type { SceneSegment } from '@/components/vision/scene-production/types'
import { getBeatChainSegments } from '@/lib/video/veoChainQueue'
import {
  generateSegmentVideoCore,
  SegmentVideoExtRefRequiredError,
  SegmentVideoOmniTimeoutError,
  SegmentVideoRateLimitError,
} from '@/lib/video/generateSegmentVideo'
import { isVertexContentPolicyError } from '@/lib/generation/contentPolicy'
import { evaluateGenerationErrorForApi } from '@/lib/errors/generationErrorServerEvaluator'
import { CreditService } from '@/services/CreditService'
import { resolveGenerationQuote } from '@/lib/credits/resolveGenerationQuote'
import { executeMeteredProviderCall } from '@/lib/credits/meteredGateway'

export const maxDuration = 300
export const runtime = 'nodejs'

interface GenerateContinuousBody {
  projectId: string
  guidePrompt?: string
  aspectRatio?: '16:9' | '9:16'
  resolution?: '360p' | '720p' | '1080p' | '4k'
  qualityTier?: 'fast' | 'premium'
  videoProvider?: 'kling' | 'vertex'
}

function readProductionSegments(
  metadata: Record<string, unknown>,
  sceneId: string
): SceneSegment[] {
  const visionPhase = (metadata.visionPhase || {}) as Record<string, unknown>
  const production = (visionPhase.production || {}) as Record<string, unknown>
  const scenes = (production.scenes || {}) as Record<string, { segments?: SceneSegment[] }>
  const sceneProd = scenes[sceneId]
  return Array.isArray(sceneProd?.segments) ? sceneProd.segments : []
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ sceneId: string; beatId: string }> }
) {
  try {
    const { sceneId, beatId } = await context.params
    const body = (await req.json()) as GenerateContinuousBody
    const { projectId, guidePrompt, aspectRatio, resolution, qualityTier, videoProvider } = body
    const chainVideoProvider: 'kling' | 'vertex' =
      videoProvider === 'kling' ? 'kling' : 'vertex'

    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 })
    }

    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    let dbUserId = String(session.user.id)
    try {
      dbUserId = await resolveUserId(dbUserId)
    } catch {
      // Provenance/cost skip non-UUID values.
    }

    await sequelize.authenticate()
    const project = await Project.findByPk(projectId)
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    const metadata = (project.metadata || {}) as Record<string, unknown>
    const visionPhase = metadata.visionPhase || {}
    const scenes = [...getVisionScriptScenes(visionPhase as Record<string, unknown>)]
    const { scene: matchedScene, index: matchedSceneIndex } = findSceneById(scenes, sceneId)
    if (!matchedScene) {
      return NextResponse.json({ error: 'Scene not found' }, { status: 404 })
    }

    if (isBeatFirstPipelineEnabled()) {
      const unlock = await enforceVideoGenerationUnlock(project, sceneId)
      if (!unlock.ok) return unlock.response
    }

    const beats = getSceneBeats(matchedScene as Record<string, unknown>)
    const beat = beats.find((b) => b.beatId === beatId)
    if (!beat) {
      return NextResponse.json({ error: 'Beat not found' }, { status: 404 })
    }

    const allSegments = readProductionSegments(metadata, sceneId)
    const chainSegments = getBeatChainSegments(allSegments, beatId)
    if (chainSegments.length === 0) {
      return NextResponse.json(
        {
          error:
            'No production segments for this beat. Derive segments from beats first.',
          code: 'NO_CHAIN_SEGMENTS',
        },
        { status: 400 }
      )
    }

    const artStyleId = resolveProjectArtStyle(metadata)
    const characters =
      (visionPhase as { characters?: Array<Record<string, unknown>> }).characters || []
    const sceneDirection =
      (matchedScene as { sceneDirection?: unknown; detailedDirection?: unknown }).sceneDirection ??
      (matchedScene as { detailedDirection?: unknown }).detailedDirection ??
      null
    const beatIndex = beats.findIndex((b) => b.beatId === beatId)
    const compiled = compileBeatVideoPromptFromDirection(
      beat,
      sceneDirection as DetailedSceneDirection | null,
      {
        artStyleId,
        previousBeat: beatIndex > 0 ? beats[beatIndex - 1] : undefined,
      }
    )
    const locationReferences =
      ((visionPhase as { references?: { locationReferences?: unknown[] } }).references
        ?.locationReferences || []) as never[]
    const objectReferences =
      ((visionPhase as { references?: { objectReferences?: unknown[] } }).references
        ?.objectReferences || []) as never[]
    const resolvedRefs = resolveBeatVideoReferences({
      scene: matchedScene,
      beat,
      sceneIndex: matchedSceneIndex >= 0 ? matchedSceneIndex : undefined,
      projectCharacters: characters,
      locationReferences,
      objectReferences,
    })
    const sceneImageUrl =
      typeof (matchedScene as { imageUrl?: string }).imageUrl === 'string'
        ? (matchedScene as { imageUrl: string }).imageUrl.trim()
        : undefined

    // Pre-check total chain credit requirement before starting part 0
    let estimatedChainCredits = 0
    for (let i = 0; i < chainSegments.length; i++) {
      const seg = chainSegments[i]
      const segDuration = Math.max(3, Math.round(seg.endTime - seg.startTime) || 8)
      const q = await resolveGenerationQuote({
        kind: 'clip',
        provider: chainVideoProvider === 'kling' ? 'kling' : 'google_vertex',
        resolution: resolution || (qualityTier === 'premium' ? '1080p' : '720p'),
        durationSeconds: segDuration,
        audio: true,
        referenceImageCount: i === 0 && resolvedRefs.urlList.length > 0 ? resolvedRefs.labeledRefs.length : 0,
      })
      estimatedChainCredits += q.credits
    }
    const canAffordChain = await CreditService.ensureCredits(dbUserId, estimatedChainCredits)
    if (!canAffordChain) {
      return NextResponse.json(
        {
          success: false,
          error: 'Insufficient credits',
          code: 'INSUFFICIENT_CREDITS',
          required: estimatedChainCredits,
        },
        { status: 402 }
      )
    }

    const parts: Array<{
      segmentId: string
      partIndex: number
      assetUrl: string
      veoVideoRef?: string
      veoVideoRefExpiry?: string
      durationProbed?: number | null
      method: string
      generationProvider?: string
      fallbackModelFamily?: string
      wasPolicyFallback?: boolean
    }> = []

    let totalCreditsCharged = 0
    let previousVeoRef: string | undefined
    let previousAssetUrl: string | undefined
    let previousLastFrameUrl: string | undefined

    for (let i = 0; i < chainSegments.length; i++) {
      const segment = chainSegments[i]
      const hasRefs = resolvedRefs.urlList.length > 0
      const method =
        i > 0 && previousVeoRef
          ? 'EXT'
          : hasRefs
            ? 'REF'
            : 'T2V'

      const prompt =
        segment.userEditedPrompt ||
        segment.generatedPrompt ||
        (segment.dialoguePortion?.excerpt
          ? compiled.prompt.replace(beat.line ?? '', segment.dialoguePortion.excerpt)
          : compiled.prompt)

      const startFrameUrl =
        method === 'EXT'
          ? segment.startFrameUrl ||
            segment.references?.startFrameUrl ||
            previousLastFrameUrl ||
            undefined
          : undefined

      const segmentDuration = Math.max(3, Math.round(segment.endTime - segment.startTime) || 8)
      const segmentResolution = resolution || (qualityTier === 'premium' ? '1080p' : '720p')
      const meteredPart = await executeMeteredProviderCall({
        userId: dbUserId,
        projectId,
        sceneId,
        segmentId: segment.segmentId,
        route: '/api/scenes/[sceneId]/beats/[beatId]/generate-continuous',
        provider: chainVideoProvider === 'kling' ? 'kling' : 'vertex',
        model: chainVideoProvider === 'kling' ? 'kling-v3-omni' : 'gemini-omni-1.2-flash',
        operation: 'continuous_video_segment',
        quoteInput: {
          kind: 'clip',
          provider: chainVideoProvider === 'kling' ? 'kling' : 'google_vertex',
          resolution: segmentResolution,
          durationSeconds: segmentDuration,
          audio: true,
          referenceImageCount: method === 'REF' ? resolvedRefs.labeledRefs.length : 0,
        },
        meta: { beatId, partIndex: i, method },
        execute: () =>
          generateSegmentVideoCore({
            segmentId: segment.segmentId,
            projectId,
            sceneId,
            userId: dbUserId,
            prompt,
            negativePrompt: compiled.negativePrompt,
            genType: method === 'T2V' ? 'T2V' : 'I2V',
            generationMethod: method,
            startFrameUrl,
            referenceImages:
              method === 'REF'
                ? resolvedRefs.labeledRefs.map((ref) => ({
                    url: ref.url,
                    type: ref.type,
                    name: ref.name,
                    role: ref.role,
                    refRole: ref.refRole,
                    characterName: ref.characterName,
                    propName: ref.propName,
                    locationName: ref.locationName,
                    promptToken: ref.promptToken,
                    subjectOrdinal: ref.subjectOrdinal,
                    wardrobeDescription: ref.wardrobeDescription,
                    identityTraits: ref.identityTraits,
                  }))
                : undefined,
            previousSegmentVeoRef: previousVeoRef,
            previousSegmentAssetUrl: previousAssetUrl,
            previousSegmentLastFrameUrl: previousLastFrameUrl,
            sceneImageUrl,
            segmentIndex: segment.sequenceIndex,
            totalSegments: allSegments.length,
            duration: segmentDuration,
            aspectRatio: aspectRatio || '16:9',
            resolution: segmentResolution,
            qualityTier,
            guidePrompt,
            requireVeoRefForExt: i > 0 && method === 'EXT' && chainVideoProvider === 'vertex',
            videoProvider: chainVideoProvider,
            existingStemSourceAudioUrl: segment.stemSeparation?.sourceAudioUrl,
            existingStemSourceHash: segment.stemSeparation?.sourceHash,
            existingStemStatus: segment.stemSeparation?.status,
            existingStemJobId: segment.stemSeparation?.jobId,
          }),
        resolveSettlement: async (videoResult, initialQuote) => {
          if (!videoResult.wasOmniTimeoutFailover || videoResult.generationProvider !== 'vertex') {
            return {}
          }
          const failoverDuration = videoResult.requestedDurationSeconds ?? segmentDuration
          const failoverQuote = await resolveGenerationQuote({
            kind: 'clip',
            provider: 'google_vertex',
            model: videoResult.videoModel,
            resolution: videoResult.resolution || segmentResolution,
            durationSeconds: failoverDuration,
            audio: true,
            referenceImageCount: 0,
          })
          return {
            finalCredits: initialQuote
              ? Math.min(failoverQuote.credits, initialQuote.credits)
              : failoverQuote.credits,
            estimatedCogsUsd: failoverQuote.cogsUsd,
            unitsBilled: failoverDuration,
            unitType: 'per_second',
            meta: {
              wasOmniTimeoutFailover: true,
              failoverModel: videoResult.videoModel,
              failoverOperation: failoverQuote.operation,
            },
          }
        },
      })
      const result = meteredPart.result
      totalCreditsCharged += meteredPart.creditsCharged

      parts.push({
        segmentId: segment.segmentId,
        partIndex:
          segment.dialoguePortion?.partIndex ??
          segment.videoChain?.partIndex ??
          i,
        assetUrl: result.assetUrl,
        veoVideoRef: result.veoVideoRef,
        veoVideoRefExpiry: result.veoVideoRefExpiry,
        durationProbed: result.actualDurationSeconds,
        method: result.methodSelection?.method ?? method,
        generationProvider: result.generationProvider,
        fallbackModelFamily: result.fallbackModelFamily,
        wasPolicyFallback: result.wasPolicyFallback,
      })

      previousVeoRef = result.veoVideoRef
      previousAssetUrl = result.assetUrl
      previousLastFrameUrl = result.lastFrameUrl ?? undefined
    }

    const lastPart = parts[parts.length - 1]

    return NextResponse.json({
      success: true,
      beatId,
      sceneId,
      projectId,
      parts,
      combinedAssetUrl: lastPart?.assetUrl,
      extensionCount: Math.max(0, parts.length - 1),
      creditsCharged: totalCreditsCharged,
    })
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json(
        {
          success: false,
          error: 'Insufficient credits',
          code: 'INSUFFICIENT_CREDITS',
        },
        { status: 402 }
      )
    }
    if (error instanceof SegmentVideoRateLimitError) {
      return NextResponse.json(
        {
          error: error.message,
          retryAfter: error.retryAfter,
          isRateLimited: true,
        },
        { status: 429 }
      )
    }
    if (error instanceof SegmentVideoOmniTimeoutError) {
      return NextResponse.json(
        {
          success: false,
          error: error.message,
          code: error.code,
          reason: error.reason,
          retryable: true,
          creditsCharged: 0,
          suggestedActions: error.suggestedActions,
        },
        { status: 504 }
      )
    }
    if (error instanceof SegmentVideoExtRefRequiredError) {
      return NextResponse.json(
        { error: error.message, code: 'VEO_EXT_REF_REQUIRED' },
        { status: 400 }
      )
    }
    const message = error instanceof Error ? error.message : 'Continuous generation failed'
    console.error('[generate-continuous]', message, error)
    const isPolicy = isVertexContentPolicyError(message)
    const userGuidance = await evaluateGenerationErrorForApi({
      mediaType: 'clip',
      rawError: message,
      statusCode: isPolicy ? 422 : 500,
      errorCode: isPolicy ? 'CONTENT_POLICY_VIOLATION' : undefined,
    })
    if (isPolicy) {
      return NextResponse.json(
        {
          success: false,
          error: userGuidance.explanation,
          userGuidance,
          technicalDetails: message,
          code: 'CONTENT_POLICY_VIOLATION',
        },
        { status: 422 }
      )
    }
    return NextResponse.json(
      {
        success: false,
        error: userGuidance.explanation,
        userGuidance,
        technicalDetails: message,
      },
      { status: 500 }
    )
  }
}

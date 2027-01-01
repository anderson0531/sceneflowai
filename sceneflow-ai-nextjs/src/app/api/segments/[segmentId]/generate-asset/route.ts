import { NextRequest, NextResponse } from 'next/server'
import { generateImageWithGemini } from '@/lib/gemini/imageClient'
import { getEndpointStatus } from '@/lib/gemini/productionVideoClient'
import { classifyVertexRateLimitHttp } from '@/lib/gemini/vertexRateLimit'
import { uploadImageToBlob } from '@/lib/storage/blob'
import {
  generateSegmentVideoCore,
  SegmentVideoExtRefRequiredError,
  SegmentVideoAggregatorAsyncError,
  SegmentVideoAggregatorNotConfiguredError,
  SegmentVideoKlingAsyncError,
  SegmentVideoKlingNotConfiguredError,
  SegmentVideoOmniTimeoutError,
  SegmentVideoRateLimitError,
  KlingSafetyGuardBlockedError,
} from '@/lib/video/generateSegmentVideo'
import { runInVideoGenerationGate } from '@/lib/video/videoGenerationGate'
import {
  extractAvatarHandlesFromText,
  resolveAvatarHandlesInPrompt,
} from '@/lib/avatar/resolveAvatarHandles'
import { loadSharedAvatarHandleCandidates } from '@/lib/avatar/loadSharedAvatarHandles'
import { getAggregatorCreditsForModel, getAggregatorModel } from '@/lib/aggregator/modelRegistry'
import { isAggregatorEnabled } from '@/lib/aggregator/config'
import { buildAggregatorRouteProbeResult, buildRoutingTrace } from '@/lib/aggregator/routeProbe'
import { CreditService } from '@/services/CreditService'
import { IMAGE_CREDITS, VIDEO_CREDITS } from '@/lib/credits/creditCosts'
import { logProviderCost } from '@/lib/credits/costTracking'
import { resolveGenerationQuote } from '@/lib/credits/resolveGenerationQuote'
import {
  executeMeteredProviderCall,
  inferVendorFromProviderOrModel,
  recordProviderRunFinish,
  recordProviderRunStart,
} from '@/lib/credits/meteredGateway'
import {
  resolveKlingCredentialForUser,
  resolveVertexCredentialForUser,
} from '@/lib/byok/resolveProviderCredential'
import { CreditHold } from '@/models'
import { updateKlingJob } from '@/lib/kling/jobStore'
import { updateAggregatorJob } from '@/lib/aggregator/jobStore'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { applyBeatsToScene, isBeatExcluded, isBeatFirstPipelineEnabled, getSceneBeats } from '@/lib/script/beatMigration'
import { enforceVideoGenerationUnlock } from '@/lib/script/enforceVideoGenerationUnlock'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import { compileBeatVideoPromptFromDirection } from '@/lib/scene/beatVideoPromptCompiler'
import { buildSceneStateLedger } from '@/lib/scene/sceneStateLedger'
import { isBeatFrameStale } from '@/lib/storyboard/syncBeatStillPrompt'
import { buildExpressReferenceCatalog } from '@/lib/sceneGeneration/expressOrchestrator'
import {
  expectsUnstatedCast,
  plateNamesFromVideoRefs,
  rewriteThinClipPrompt,
} from '@/lib/intelligence/shotDirectionPreflight'
import {
  parsePersistedMusicCues,
  resolveBeatMusicCue,
} from '@/lib/script/sceneMusicCues'
import type { DetailedSceneDirection } from '@/types/scene-direction'
import {
  getArtStyleNegativeTerms,
  getArtStyleVideoPromptSuffix,
  isPhotorealisticArtStyle,
  resolveProjectArtStyle,
} from '@/lib/vision/artStyle'
import Project from '@/models/Project'
import { sequelize } from '@/config/database'
import { resolveUserId } from '@/lib/userHelper'
import {
  type VideoGenerationMethod,
  promoteMethodForResolvedRefs,
  type MethodSelectionResult,
} from '@/lib/vision/intelligentMethodSelection'
import {
  clampOmniDurationForMethod,
  getVeoModel,
  MAX_OMNI_VIDEO_CLIP_SECONDS,
} from '@/lib/config/modelConfig'
import type { StemSeparationResult } from '@/lib/audio/stemSeparation'
import { autoSanitizePrompt } from '@/utils/promptModerator'
import { isVertexContentPolicyError } from '@/lib/generation/contentPolicy'
import { extractVeoRaiDetailsFromErrorString } from '@/lib/vertexai/safety'
import { evaluateGenerationErrorForApi } from '@/lib/errors/generationErrorServerEvaluator'
import { normalizeReferenceImages, type VeoReferenceImage } from '@/lib/video/normalizeReferenceImages'
import {
  resolveBeatVideoReferences,
  resolveBeatElementSelection,
  shouldReplaceClientVideoReferences,
} from '@/lib/vision/resolveBeatVideoReferences'
import {
  findSceneById,
  getVisionScriptScenes,
} from '@/lib/script/resolveSceneById'
import {
  buildElementPromptBindings,
  collectKlingElementSources,
  persistKlingElementIdsToProject,
  resolveKlingElementsFromSources,
} from '@/lib/kling/elementRegistry'
import { resolveKlingApiModelName } from '@/lib/kling/types'
import {
  applyClipCaptionsDirective,
  cleanSpokenLineText,
  composeLanguageClipPrompt,
  extractPromptSignageText,
  extractPromptSignageTexts,
  extractSpokenLineFromPrompt,
  normalizeSpokenMatchKey,
  preferStoredSpokenTranslation,
  preserveSignageCaseAndFormulaStyle,
  type StoredSceneLines,
} from '@/lib/scene/languageClipPrompt'
import {
  isLanguageClipTarget,
  normalizeStreamLanguage,
  resolveProjectMasterLanguage,
} from '@/lib/scene/languageClipVersions'
import { translateWithVertexAI } from '@/lib/vertexai/translate'
import {
  isStoredTranslationTimedForShot,
  translateAndAdaptTimedDialogue,
} from '@/lib/translation/scriptAdaptation'
import type { PromoSceneBeat } from '@/lib/publish/buildPromoScene'

export const maxDuration = 600 // 10 minutes (Fluid Compute) for video generation + timeout failover
export const runtime = 'nodejs'

interface GenerateAssetRequest {
  prompt: string
  genType: 'T2V' | 'I2V' | 'T2I' | 'UPLOAD'
  referenceImageIds?: string[]
  startFrameUrl?: string
  endFrameUrl?: string  // Veo 3.1: For Frame-to-Video (FTV) generation with end frame
  sourceVideoUrl?: string  // Veo 3.1: Source video URL for extension mode - Veo handles frame continuity automatically
  referenceImages?: Array<{ url: string; type?: 'style' | 'character'; name?: string; role?: string }> | string[]  // Veo 3.1: Up to 8 reference images
  generationMethod?: 'T2V' | 'I2V' | 'FTV' | 'EXT' | 'REF' | 'AUTO'  // Veo 3.1: Explicit generation method (AUTO = intelligent selection)
  sceneId: string
  projectId: string
  // Optional video settings from prompt builder
  negativePrompt?: string
  duration?: number
  aspectRatio?: '16:9' | '9:16'
  resolution?: '360p' | '720p' | '1080p' | '4k' | '4K'
  frameRate?: 24 | 30
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high'
  omniMultiShot?: boolean
  /** Standard Vertex engine selector (false routes kinetic action F2V to Veo 3.1 predictLongRunning). */
  preferOmni?: boolean
  qualityTier?: 'fast' | 'premium'  // Veo quality tier - FTV benefits from premium
  // Context for intelligent method selection
  segmentIndex?: number
  totalSegments?: number
  sceneImageUrl?: string
  previousSegmentAssetUrl?: string
  previousSegmentLastFrameUrl?: string
  previousSegmentVeoRef?: string
  previousSegmentVeoRefExpiry?: string
  isEstablishingShot?: boolean
  // Audio context for atmospheric guidance (Veo 3.1 native dialogue / ambience)
  audioContext?: {
    hasNarration?: boolean
    narrationText?: string
    emotionalTone?: string
    dialogueBeat?: string
    suggestedAtmosphere?: string
  }
  // Guide prompt containing voice/dialogue cues for Veo 3.1 native audio
  // Composed by GuidePromptEditor with proper voice anchors and Veo formatting
  guidePrompt?: string
  existingStemSourceAudioUrl?: string
  existingStemSourceHash?: string
  existingStemStatus?: string
  existingStemJobId?: string
  /** Beat-first: segment source beat for prompt compilation */
  beatId?: string
  /** Full API prompt override — skips server assembly and pre-flight rewrite */
  apiPromptOverride?: string
  /** Opt-in Vertex Veo backup when Kling policy blocks. Default true on Kling path. */
  allowPolicyFallback?: boolean
  /** Primary video backend for this generation. */
  videoProvider?: 'kling' | 'vertex' | 'aggregator'
  videoModel?: string
  klingModel?: string
  klingQuality?: 'std' | 'pro' | '4k'
  cfgScale?: number
  sound?: boolean
  watermarkEnabled?: boolean
  elementList?: string[]
  voiceList?: Array<{ voice_id: string; name?: string }>
  multiShot?: boolean
  shotType?: 'customize' | 'intelligence'
  multiPrompt?: Array<{ index: number; prompt: string; duration: string | number }>
  preset?: string
  allowVeoFallback?: boolean
  expressMode?: boolean
  /** Attach beat/animatic frame as start image. Default false for REF ingredients. */
  useBeatFrameAsStart?: boolean
  /** Target non-English stream language code when generating a localized clip take. */
  clipLanguage?: string
  /** When true, intentionally include burned-in captions in the clip prompt (default false). */
  includeCaptions?: boolean
  /** Start-Frame I2V prompt mode (`'presenter_lock'` strips unseen objects/props while keeping Voice DNA). */
  i2vPromptMode?: import('@/lib/video/buildSegmentEnhancedPrompt').I2VPromptMode
  /** Phase 1B/2A: Enables Podcast Host Cloning prompt rules + automatic 720p draft ASR/VLM QA. */
  hostPodcastMode?: boolean
  /** Adds centered 9:16 crop safe-zone framing guidance onto 16:9 host masters (T4). */
  shortsSafeZone?: boolean
  /** Explicitly opt into Phase 2A 720p draft ASR + VLM continuity QA inspection. */
  enableDraftQa?: boolean
  /** Expected spoken dialogue line for deterministic WER/stutter/truncation diffing in Draft QA. */
  expectedDialogue?: string
  /** Optional studio backdrop description for visual continuity check in Draft QA. */
  expectedStudioDescription?: string
  /** Current retry attempt index (0 = first draft, 1 = auto-retry) for Draft QA retry cap. */
  draftQaAttemptIndex?: number
  /** When true, verify aggregator routing without generating video or charging credits. */
  routeProbe?: boolean
  /** True only when this request ran on the user's own provider key. */
  userKeyUsed?: boolean
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ segmentId: string }> }
) {
  let requestBody: Partial<GenerateAssetRequest> = {}
  let activeHoldId: string | null = null
  let activeRunId: string | null = null
  let activeHoldCredits = 0
  let activeHoldCogsUsd = 0
  let activeHoldModel = 'unknown'
  let activeHoldOperation = 'segment_video'
  let activeDbUserId: string | null = null
  let activeSegmentId = ''
  try {
    const { segmentId } = await params
    activeSegmentId = segmentId
    requestBody = await req.json()
    const body = requestBody as GenerateAssetRequest
    const clientPrompt = body.prompt?.trim() || ''
    let prompt = body.prompt
    let negativePrompt = body.negativePrompt
    let guidePrompt = body.guidePrompt
    let referenceImages = normalizeReferenceImages(
      body.referenceImages as string[] | GenerateAssetRequest['referenceImages'],
    )
    let genType = body.genType
    let startFrameUrl = body.startFrameUrl
    const {
      referenceImageIds, 
      endFrameUrl,
      sourceVideoUrl,
      generationMethod,
      sceneId, 
      projectId,
      duration,
      aspectRatio,
      resolution,
      frameRate,
      thinkingLevel,
      omniMultiShot,
      preferOmni,
      qualityTier,  // User-selected quality tier (FTV defaults to premium)
      // Context for intelligent method selection
      segmentIndex = 0,
      totalSegments = 1,
      sceneImageUrl,
      previousSegmentAssetUrl,
      previousSegmentLastFrameUrl,
      previousSegmentVeoRef,
      previousSegmentVeoRefExpiry,
      isEstablishingShot = false,
      // Audio context for atmospheric guidance
      audioContext,
      existingStemSourceAudioUrl,
      existingStemSourceHash,
      existingStemStatus
      ,
      existingStemJobId
      ,
      beatId,
      apiPromptOverride,
      allowPolicyFallback,
      videoProvider,
      videoModel,
      klingModel,
      klingQuality,
      cfgScale,
      sound,
      watermarkEnabled,
      elementList,
      voiceList,
      multiShot,
      shotType,
      multiPrompt,
      preset,
      allowVeoFallback,
      expressMode,
      useBeatFrameAsStart,
      clipLanguage,
      includeCaptions,
      i2vPromptMode,
      hostPodcastMode,
      shortsSafeZone,
      enableDraftQa,
      expectedDialogue,
      expectedStudioDescription,
      draftQaAttemptIndex,
      routeProbe,
    } = body
    const clientRequestedCaptions = /\bInclude clear on-screen captions\b/i.test(clientPrompt)
    const effectiveIncludeCaptions =
      includeCaptions !== undefined ? includeCaptions === true : clientRequestedCaptions

    // Get user session for authentication
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    let dbUserId = String(session.user.id)
    try {
      dbUserId = await resolveUserId(dbUserId)
    } catch {
      // Keep the session key. Provenance/cost inserts skip non-UUID values.
    }
    activeDbUserId = dbUserId
    let resolvedGenerationMethod = generationMethod as VideoGenerationMethod | undefined

    const resolvedVideoProvider =
      videoProvider === 'aggregator'
        ? 'aggregator'
        : videoProvider === 'kling'
          ? 'kling'
          : 'vertex'

    // Never trust client-supplied body.userKeyUsed. Resolve credentials server-side;
    // keep userKeyUsed=false until the downstream provider client actually executes with BYOK credentials.
    const [resolvedVertexCred, resolvedKlingCred] = await Promise.all([
      resolveVertexCredentialForUser(dbUserId).catch(() => ({ source: 'platform' as const })),
      resolvedVideoProvider === 'kling'
        ? resolveKlingCredentialForUser(dbUserId).catch(() => ({ source: 'platform' as const }))
        : Promise.resolve({ source: 'platform' as const }),
    ])
    void resolvedVertexCred
    void resolvedKlingCred
    const userKeyUsed = false

    if (
      routeProbe === true &&
      (genType === 'T2V' || genType === 'I2V')
    ) {
      if (resolvedVideoProvider === 'aggregator') {
        const probe = await buildAggregatorRouteProbeResult(videoModel)
        return NextResponse.json({
          success: true,
          routeProbe: true,
          segmentId,
          routingTrace: buildRoutingTrace('aggregator', 'aggregator'),
          routing: probe.routing,
          renderfulProbe: probe.renderfulProbe,
          diagnostics: probe.diagnostics,
        })
      }
      if (resolvedVideoProvider === 'kling') {
        const { isKlingConfigured, getKlingDefaultModel } = await import('@/lib/kling/config')
        return NextResponse.json({
          success: true,
          routeProbe: true,
          segmentId,
          routingTrace: buildRoutingTrace('kling', 'kling'),
          routing: {
            requestedProvider: 'kling',
            wouldRouteTo: 'kling',
            klingConfigured: isKlingConfigured(),
            defaultModel: getKlingDefaultModel(),
          },
        })
      }
      return NextResponse.json({
        success: true,
        routeProbe: true,
        segmentId,
        routingTrace: buildRoutingTrace('vertex', 'vertex'),
        routing: {
          requestedProvider: 'vertex',
          aggregatorEnabled: isAggregatorEnabled(),
          wouldRouteTo: 'vertex',
        },
      })
    }

    if (!prompt || !genType || !sceneId || !projectId) {
      return NextResponse.json(
        { error: 'Missing required fields: prompt, genType, sceneId, projectId' },
        { status: 400 }
      )
    }

    let cachedProject: Awaited<ReturnType<typeof Project.findByPk>> | null = null
    let cachedScene: Record<string, unknown> | undefined
    let cachedBeat: SceneBeat | undefined
    let resolvedTranslatedSpokenLine: string | undefined
    let resolvedSignageTranslatedText: string | undefined
    const resolvedSignageTranslations: Record<string, string> = {}

    const localizeCompiledBeatPrompt = async (
      beat: SceneBeat,
      compiledPrompt: string
    ): Promise<string> => {
      const englishLine = beat.line?.trim() || ''
      const clientSpoken = extractSpokenLineFromPrompt(clientPrompt)
      const clientHasTranslatedSpoken = Boolean(
        clientSpoken &&
          (!englishLine ||
            normalizeSpokenMatchKey(clientSpoken) !== normalizeSpokenMatchKey(englishLine))
      )
      const masterLangKey = resolveProjectMasterLanguage(
        (cachedProject?.metadata as Record<string, unknown> | undefined) ?? undefined
      )
      const isLangClip = isLanguageClipTarget(clipLanguage, masterLangKey)
      if (!isLangClip && !clientHasTranslatedSpoken) {
        if (includeCaptions !== undefined || clientRequestedCaptions) {
          return applyClipCaptionsDirective(compiledPrompt, {
            includeCaptions: effectiveIncludeCaptions,
            spokenLine: englishLine,
            targetLanguage: masterLangKey,
            masterLanguage: masterLangKey,
            kind: beat.kind,
          })
        }
        return compiledPrompt
      }

      const langKey = isLangClip ? normalizeStreamLanguage(clipLanguage) : undefined
      const visionPhase = (cachedProject?.metadata?.visionPhase || {}) as Record<
        string,
        unknown
      >
      const translations = (visionPhase.translations || {}) as Record<
        string,
        Record<number, StoredSceneLines>
      >
      const scenes = getVisionScriptScenes(visionPhase)
      const sceneIdx = findSceneById(scenes, sceneId).index
      const promoBeat = beat as PromoSceneBeat

      if (!resolvedTranslatedSpokenLine) {
        const targetDurationSeconds = Math.min(
          14,
          Math.max(
            3,
            typeof duration === 'number' && duration > 0
              ? Math.min(14, duration > 10 ? duration - 1 : duration)
              : typeof beat.durationSeconds === 'number' && beat.durationSeconds > 0
                ? Math.min(14, beat.durationSeconds)
                : 14
          )
        )
        const effectiveLang = langKey || normalizeStreamLanguage(clipLanguage) || 'es'
        if (
          clientHasTranslatedSpoken &&
          clientSpoken &&
          (beat.kind === 'title' ||
            !englishLine ||
            isStoredTranslationTimedForShot(
              englishLine,
              clientSpoken,
              effectiveLang,
              targetDurationSeconds
            ))
        ) {
          resolvedTranslatedSpokenLine = clientSpoken
        } else if (isLangClip && langKey && englishLine) {
          let stored = preferStoredSpokenTranslation({
            translation: sceneIdx >= 0 ? translations?.[langKey]?.[sceneIdx] : undefined,
            kind: beat.kind,
            lineId: beat.lineId,
            beatId: beat.beatId,
            dialogue: Array.isArray(cachedScene?.dialogue)
              ? (cachedScene.dialogue as unknown[])
              : undefined,
            englishLine,
          })
          if (
            !stored &&
            typeof promoBeat.sourceSceneIndex === 'number' &&
            promoBeat.sourceSceneIndex >= 0
          ) {
            const sourceScene = scenes[promoBeat.sourceSceneIndex] as
              | Record<string, unknown>
              | undefined
            const sourceBeats = sourceScene ? getSceneBeats(sourceScene) : []
            const sourceBeat = sourceBeats.find((b) => b.beatId === promoBeat.sourceBeatId)
            stored = preferStoredSpokenTranslation({
              translation: translations?.[langKey]?.[promoBeat.sourceSceneIndex],
              kind: beat.kind,
              lineId: sourceBeat?.lineId || beat.lineId,
              beatId: promoBeat.sourceBeatId || beat.beatId,
              dialogue: Array.isArray(sourceScene?.dialogue)
                ? (sourceScene.dialogue as unknown[])
                : undefined,
              englishLine,
            })
          }
          if (!stored && translations?.[langKey]) {
            for (let idx = 0; idx < scenes.length; idx += 1) {
              if (idx === sceneIdx) continue
              const candTrans = translations[langKey]?.[idx]
              if (!candTrans) continue
              const candScene = scenes[idx] as Record<string, unknown> | undefined
              const candBeats = candScene ? getSceneBeats(candScene) : []
              const sharedBeat = candBeats.find(
                (b) =>
                  b.beatId === beat.beatId ||
                  ((b as PromoSceneBeat).sourceSceneIndex === sceneIdx &&
                    (b as PromoSceneBeat).sourceBeatId === beat.beatId)
              )
              stored = preferStoredSpokenTranslation({
                translation: candTrans,
                kind: beat.kind,
                lineId: sharedBeat?.lineId || beat.lineId,
                beatId: sharedBeat?.beatId || beat.beatId,
                dialogue: Array.isArray(candScene?.dialogue)
                  ? (candScene.dialogue as unknown[])
                  : undefined,
                englishLine,
              })
              if (stored) break
            }
          }
          if (
            stored &&
            beat.kind !== 'title' &&
            !isStoredTranslationTimedForShot(englishLine, stored, langKey, targetDurationSeconds)
          ) {
            stored = undefined
          }
          if (stored) {
            resolvedTranslatedSpokenLine = stored
          } else {
            try {
              if (beat.kind === 'title') {
                const spokenToTranslate = cleanSpokenLineText(englishLine) || englishLine
                const result = await translateWithVertexAI({
                  text: spokenToTranslate,
                  targetLanguage: langKey,
                  sourceLanguage: masterLangKey,
                })
                if (result.translatedText?.trim()) {
                  resolvedTranslatedSpokenLine =
                    cleanSpokenLineText(result.translatedText) || result.translatedText.trim()
                }
              } else {
                const adapted = await translateAndAdaptTimedDialogue({
                  sourceText: englishLine,
                  targetLanguage: langKey,
                  sourceLanguage: masterLangKey,
                  targetDurationSeconds,
                })
                if (adapted.translatedText?.trim()) {
                  resolvedTranslatedSpokenLine =
                    cleanSpokenLineText(adapted.translatedText) || adapted.translatedText.trim()
                }
              }
            } catch (translateErr) {
              console.warn(
                `[Segment Asset Generation] Failed to translate beat line for ${langKey}:`,
                translateErr
              )
            }
          }
        }
      }

      const compiledSignageSources = extractPromptSignageTexts(compiledPrompt, englishLine)
      const compiledSignage = compiledSignageSources[0]
      const clientSignageSources = extractPromptSignageTexts(
        clientPrompt,
        resolvedTranslatedSpokenLine || englishLine
      )
      for (let i = 0; i < compiledSignageSources.length; i += 1) {
        const src = compiledSignageSources[i]
        if (resolvedSignageTranslations[src]) continue
        const clientCand = clientSignageSources[i]
        if (clientCand && clientCand !== src) {
          resolvedSignageTranslations[src] = preserveSignageCaseAndFormulaStyle(src, clientCand)
          continue
        }
        if (langKey) {
          const anyStoredSignage = Object.values(translations?.[langKey] || {})
            .map((t) => t?.signageByText?.[src])
            .find(Boolean)
          const storedSignage =
            (sceneIdx >= 0 ? translations?.[langKey]?.[sceneIdx]?.signageByText?.[src] : undefined) ||
            (typeof promoBeat.sourceSceneIndex === 'number' && promoBeat.sourceSceneIndex >= 0
              ? translations?.[langKey]?.[promoBeat.sourceSceneIndex]?.signageByText?.[src]
              : undefined) ||
            anyStoredSignage
          if (storedSignage) {
            resolvedSignageTranslations[src] = preserveSignageCaseAndFormulaStyle(
              src,
              storedSignage
            )
            continue
          }
          try {
            const result = await translateWithVertexAI({
              text: src,
              targetLanguage: langKey,
              sourceLanguage: masterLangKey,
            })
            if (result.translatedText?.trim()) {
              resolvedSignageTranslations[src] = preserveSignageCaseAndFormulaStyle(
                src,
                result.translatedText
              )
            }
          } catch (signageErr) {
            console.warn(
              `[Segment Asset Generation] Failed to translate signage "${src}" for ${langKey}:`,
              signageErr
            )
          }
        }
      }
      if (!resolvedSignageTranslatedText && compiledSignage && resolvedSignageTranslations[compiledSignage]) {
        resolvedSignageTranslatedText = resolvedSignageTranslations[compiledSignage]
      }

      if (
        !resolvedTranslatedSpokenLine &&
        !resolvedSignageTranslatedText &&
        Object.keys(resolvedSignageTranslations).length === 0
      ) {
        return applyClipCaptionsDirective(compiledPrompt, {
          includeCaptions: effectiveIncludeCaptions,
          spokenLine: englishLine,
          targetLanguage: langKey,
          masterLanguage: masterLangKey,
          kind: beat.kind,
        })
      }

      const composed = composeLanguageClipPrompt({
        sourcePrompt: compiledPrompt,
        guidePrompt,
        character: beat.character,
        kind: beat.kind,
        englishLine,
        translatedLine: resolvedTranslatedSpokenLine,
        signageSourceText: compiledSignage,
        signageTranslatedText: resolvedSignageTranslatedText,
        signageTranslations: resolvedSignageTranslations,
        targetLanguage: langKey,
        masterLanguage: masterLangKey,
        includeCaptions: effectiveIncludeCaptions,
        durationSeconds: typeof duration === 'number' && duration > 0 ? duration : undefined,
      })
      if (composed.guidePrompt) {
        guidePrompt = composed.guidePrompt
      }
      return composed.prompt || compiledPrompt
    }

    const rawBodyRecord = body as unknown as Record<string, unknown>
    const hasExplicitUserPromptOverride = Boolean(
      rawBodyRecord.isUserEditedPrompt === true ||
        (typeof rawBodyRecord.userEditedPrompt === 'string' &&
          rawBodyRecord.userEditedPrompt.trim().length > 0)
    )
    let englishCompiledPrompt = ''
    if (isBeatFirstPipelineEnabled()) {
      await sequelize.authenticate()
      const project = await Project.findByPk(projectId)
      const unlock = await enforceVideoGenerationUnlock(project, sceneId)
      if (!unlock.ok) return unlock.response
      const sceneRecord = unlock.scene
      cachedProject = project
      if (sceneRecord) cachedScene = sceneRecord as Record<string, unknown>

      if (
        beatId &&
        sceneRecord &&
        (genType === 'T2V' || genType === 'I2V' || generationMethod === 'REF')
      ) {
        const beats = getSceneBeats(sceneRecord as Record<string, unknown>)
        const activeBeats = beats.filter((b) => !isBeatExcluded(b))
        const beatIndex = beats.findIndex((b) => b.beatId === beatId)
        const activeBeatIndex = activeBeats.findIndex((b) => b.beatId === beatId)
        let beat = beatIndex >= 0 ? beats[beatIndex] : undefined
        cachedBeat = beat
        if (beat) {
          const artStyleId = resolveProjectArtStyle(project?.metadata)
          const sceneDirection =
            (sceneRecord as { sceneDirection?: unknown; detailedDirection?: unknown })
              .sceneDirection ??
            (sceneRecord as { detailedDirection?: unknown }).detailedDirection ??
            null
          const stateLedger = buildSceneStateLedger(activeBeats)
          // Music the beat plays under shapes how it should be shot, so the
          // clip's pacing matches the score that will sit beneath it.
          const musicCue = resolveBeatMusicCue(
            parsePersistedMusicCues(
              (sceneRecord as Record<string, unknown>).sceneMusicCues,
              activeBeats
            ),
            Math.max(activeBeatIndex, 0)
          )
          const dropStaleStartFrameIfNeeded = (candidateBeat: SceneBeat) => {
            const trimmedStart = startFrameUrl?.trim()
            const hasDedicatedActionStart =
              Boolean(candidateBeat.storyboardStartImageUrl?.trim()) &&
              trimmedStart === candidateBeat.storyboardStartImageUrl?.trim()
            const startFrameDirection = candidateBeat.beatDirection?.startFrame?.trim() || ''
            const directsDarkStart =
              /\b(?:pitch-black|blackout|complete darkness|unlit|dark shadow|zero electrical light|without a single electric)\b/i.test(
                startFrameDirection
              )
            const stillDescribesLit =
              /\b(?:blazing|incandescent|illuminated|glowing|golden glare|amber highlights)\b/i.test(
                `${candidateBeat.beatDirection?.frozenMoment || ''} ${candidateBeat.storyboardImagePrompt || ''}`
              )
            if (
              resolvedVideoProvider === 'vertex' &&
              trimmedStart &&
              !endFrameUrl?.trim() &&
              resolvedGenerationMethod !== 'EXT' &&
              !hasDedicatedActionStart &&
              (isBeatFrameStale(candidateBeat) ||
                (Boolean(startFrameDirection) &&
                  trimmedStart !== candidateBeat.storyboardImageUrl?.trim()) ||
                (directsDarkStart && stillDescribesLit))
            ) {
              console.log(
                `[Segment Asset Generation] Dropping stale/mismatched startFrameUrl for beat ${beatId} so Omni follows timed 0s–2s startFrame prompt direction`
              )
              startFrameUrl = undefined
              if (genType === 'I2V') genType = 'T2V'
              if (resolvedGenerationMethod === 'I2V') resolvedGenerationMethod = 'T2V'
              return true
            }
            return false
          }

          const resolveTargetMethodForPrompt = (): {
            targetMethod: 'reference' | 'frame'
            hasEndFrame: boolean
          } => {
            const hasStart = Boolean(startFrameUrl?.trim())
            const hasEnd = Boolean(endFrameUrl?.trim())
            const hasClientRefs = Array.isArray(referenceImages) && referenceImages.length > 0
            if (resolvedGenerationMethod === 'FTV') {
              return { targetMethod: 'frame', hasEndFrame: hasEnd }
            }
            if (resolvedGenerationMethod === 'I2V') {
              return { targetMethod: 'frame', hasEndFrame: hasEnd }
            }
            // Handle AUTO / unspecified generationMethod when frames will condition the clip
            if (
              (!resolvedGenerationMethod || resolvedGenerationMethod === 'AUTO') &&
              hasStart &&
              (hasEnd || genType === 'I2V' || !hasClientRefs)
            ) {
              return { targetMethod: 'frame', hasEndFrame: hasEnd }
            }
            return { targetMethod: 'reference', hasEndFrame: false }
          }

          // Drop stale/mismatched startFrameUrl BEFORE choosing frame vs reference compilation
          dropStaleStartFrameIfNeeded(beat)
          const initialPromptTarget = resolveTargetMethodForPrompt()
          const resolveEffectivePromptDuration = (target: {
            targetMethod: 'reference' | 'frame'
            hasEndFrame: boolean
          }): number => {
            if (resolvedVideoProvider === 'vertex' && preferOmni !== false) {
              const methodForClamp: 'FTV' | 'EXT' | 'REF' | 'I2V' | 'T2V' =
                resolvedGenerationMethod === 'EXT'
                  ? 'EXT'
                  : target.targetMethod === 'frame'
                    ? target.hasEndFrame
                      ? 'FTV'
                      : 'I2V'
                    : 'REF'
              return clampOmniDurationForMethod(
                typeof duration === 'number' && duration > 0
                  ? duration
                  : MAX_OMNI_VIDEO_CLIP_SECONDS,
                methodForClamp
              )
            }
            return typeof duration === 'number' && duration > 0
              ? duration
              : MAX_OMNI_VIDEO_CLIP_SECONDS
          }
          const initialPromptDuration = resolveEffectivePromptDuration(initialPromptTarget)
          const compiled = compileBeatVideoPromptFromDirection(
            beat,
            sceneDirection as DetailedSceneDirection | null,
            {
              artStyleId,
              targetMethod: initialPromptTarget.targetMethod,
              hasEndFrame: initialPromptTarget.hasEndFrame,
              durationSeconds: initialPromptDuration,
              omniMultiShot: omniMultiShot === true,
              previousBeat:
                activeBeatIndex > 0
                  ? activeBeats[activeBeatIndex - 1]
                  : beatIndex > 0
                    ? beats[beatIndex - 1]
                    : undefined,
              sceneState: activeBeatIndex >= 0 ? stateLedger[activeBeatIndex] : undefined,
              ...(musicCue ? { musicCue } : {}),
            }
          )
          englishCompiledPrompt = compiled.prompt
          if (!hasExplicitUserPromptOverride) {
            prompt = await localizeCompiledBeatPrompt(beat, compiled.prompt)
          }
          negativePrompt = negativePrompt || compiled.negativePrompt

          // Run thin-clip preflight BEFORE resolving reference images so first-take
          // undirected beats bind character/location/prop plates to the newly authored beatDirection.
          if (!hasExplicitUserPromptOverride && cachedProject) {
            try {
              const visionPhase = (cachedProject.metadata?.visionPhase || {}) as Record<
                string,
                unknown
              >
              const references = ((visionPhase.references || {}) as {
                objectReferences?: Array<{ name?: string; imageUrl?: string }>
                locationReferences?: Array<{ location?: string; name?: string; imageUrl?: string }>
              })
              const projectCharacters =
                (visionPhase.characters as Array<{ id?: string; name?: string }>) || []
              const basePromptForPreflight = englishCompiledPrompt || prompt
              const prepared = await rewriteThinClipPrompt({
                beat,
                beats,
                beatIndex: Math.max(beatIndex, 0),
                prompt: basePromptForPreflight,
                plateNames: plateNamesFromVideoRefs(referenceImages || []),
                expectsCast: expectsUnstatedCast({
                  scene: sceneRecord as Record<string, unknown>,
                  beat,
                  projectCharacters,
                  filmTitle: cachedProject.metadata?.title || cachedProject.title,
                  objectReferences: references.objectReferences,
                  locationReferences: references.locationReferences,
                  promptText: basePromptForPreflight,
                }),
                sceneDirection: sceneDirection as DetailedSceneDirection | null,
                artStyleId,
                previousBeat:
                  activeBeatIndex > 0
                    ? activeBeats[activeBeatIndex - 1]
                    : beatIndex > 0
                      ? beats[beatIndex - 1]
                      : undefined,
                sceneState: activeBeatIndex >= 0 ? stateLedger[activeBeatIndex] : undefined,
                ...(musicCue ? { musicCue } : {}),
                durationSeconds: initialPromptDuration,
                omniMultiShot: omniMultiShot === true,
                catalog: buildExpressReferenceCatalog(cachedProject),
              })
              const droppedAfterPreflight =
                prepared.beat !== beat ? dropStaleStartFrameIfNeeded(prepared.beat) : false
              if (
                prepared.beat !== beat ||
                droppedAfterPreflight ||
                !englishCompiledPrompt ||
                prepared.prompt !== englishCompiledPrompt
              ) {
                const postPreflightTarget = resolveTargetMethodForPrompt()
                const postPreflightDuration = resolveEffectivePromptDuration(postPreflightTarget)
                const recompiledPrompt =
                  postPreflightTarget.targetMethod === 'frame'
                    ? compileBeatVideoPromptFromDirection(
                        prepared.beat,
                        sceneDirection as DetailedSceneDirection | null,
                        {
                          artStyleId,
                          targetMethod: 'frame',
                          hasEndFrame: postPreflightTarget.hasEndFrame,
                          durationSeconds: postPreflightDuration,
                          omniMultiShot: omniMultiShot === true,
                          previousBeat:
                            activeBeatIndex > 0
                              ? activeBeats[activeBeatIndex - 1]
                              : beatIndex > 0
                                ? beats[beatIndex - 1]
                                : undefined,
                          sceneState: activeBeatIndex >= 0 ? stateLedger[activeBeatIndex] : undefined,
                          ...(musicCue ? { musicCue } : {}),
                        }
                      ).prompt
                    : prepared.prompt
                prompt = await localizeCompiledBeatPrompt(prepared.beat, recompiledPrompt)
              }
              if (prepared.beat !== beat && beatIndex >= 0) {
                beat = prepared.beat
                cachedBeat = prepared.beat
                const nextBeats = [...beats]
                nextBeats[beatIndex] = prepared.beat
                cachedScene = applyBeatsToScene(
                  sceneRecord as Record<string, unknown>,
                  nextBeats
                )
                const scenes = getVisionScriptScenes(visionPhase)
                const found = findSceneById(scenes, sceneId)
                if (found.scene && found.index >= 0) {
                  scenes[found.index] = cachedScene
                  cachedProject.changed('metadata', true)
                  await cachedProject.save()
                }
              }
            } catch (preflightError) {
              console.warn(
                '[Segment Asset Generation] Preflight clip rewrite failed; using the compiled prompt:',
                preflightError
              )
            }
          }
        }
      }
    }

    if (resolvedGenerationMethod === 'FTV' || resolvedGenerationMethod === 'I2V') {
      referenceImages = undefined
    } else if (beatId && projectId) {
      try {
        let projectForRefs = cachedProject
        let sceneForRefs = cachedScene
        let beat = cachedBeat
        const knownAndKept =
          !!beat &&
          !!sceneForRefs &&
          !shouldReplaceClientVideoReferences(beat, referenceImages)
        if (!knownAndKept) {
          if (!beat || !sceneForRefs || !projectForRefs) {
            if (!projectForRefs) {
              await sequelize.authenticate()
              projectForRefs = await Project.findByPk(projectId)
              cachedProject = projectForRefs
            }
            const scenesForRefs = getVisionScriptScenes(
              projectForRefs?.metadata?.visionPhase as Record<string, unknown> | undefined
            )
            const found = findSceneById(scenesForRefs, sceneId)
            sceneForRefs = found.scene
              ? (found.scene as Record<string, unknown>)
              : undefined
            const beats = sceneForRefs ? getSceneBeats(sceneForRefs) : []
            beat = beats.find((b) => b.beatId === beatId)
          }
          if (
            beat &&
            sceneForRefs &&
            projectForRefs &&
            shouldReplaceClientVideoReferences(beat, referenceImages)
          ) {
            const scenesForIndex = getVisionScriptScenes(
              projectForRefs?.metadata?.visionPhase as Record<string, unknown> | undefined
            )
            const sceneIndex = findSceneById(scenesForIndex, sceneId).index
            const resolved = resolveBeatVideoReferences({
              scene: sceneForRefs,
              beat,
              sceneIndex: sceneIndex >= 0 ? sceneIndex : undefined,
              projectCharacters:
                projectForRefs?.metadata?.visionPhase?.characters ||
                projectForRefs?.metadata?.characters ||
                [],
              locationReferences:
                projectForRefs?.metadata?.visionPhase?.references?.locationReferences || [],
              objectReferences:
                projectForRefs?.metadata?.visionPhase?.references?.objectReferences || [],
            })
            const userLockedReferences = beat.referenceSelection?.source === 'user'
            if (userLockedReferences || resolved.labeledRefs.length > 0) {
              referenceImages = resolved.labeledRefs.map(
                (ref): VeoReferenceImage => ({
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
                })
              )
              console.log(
                `[Segment Asset Generation] Server-resolved ${referenceImages.length} labeled REF image(s) for beat ${beatId}`
              )
            }
          }
        }
      } catch (relabelError) {
        console.warn(
          '[Segment Asset Generation] Beat reference relabel failed; using client refs:',
          relabelError
        )
      }
    }

    if (cachedProject) {
      const globalArtStyleId = resolveProjectArtStyle(cachedProject.metadata)
      if (globalArtStyleId && !isPhotorealisticArtStyle(globalArtStyleId)) {
        const videoStyleSuffix = getArtStyleVideoPromptSuffix(globalArtStyleId)
        if (
          videoStyleSuffix &&
          prompt &&
          !prompt.toLowerCase().includes(videoStyleSuffix.slice(0, 32).toLowerCase())
        ) {
          prompt = `${prompt.replace(/\.+\s*$/, '')}. ${videoStyleSuffix}`
        }
        const styleNeg = getArtStyleNegativeTerms(globalArtStyleId)
        if (styleNeg) {
          negativePrompt = negativePrompt ? `${negativePrompt}, ${styleNeg}` : styleNeg
        }
      }
    }

    if ((genType === 'T2V' || genType === 'I2V') && String(cachedBeat?.kind) !== 'title') {
      const masterLangForCaptions = resolveProjectMasterLanguage(
        (cachedProject?.metadata as Record<string, unknown> | undefined) ?? undefined
      )
      const isLangClip = isLanguageClipTarget(clipLanguage, masterLangForCaptions)
      if (effectiveIncludeCaptions) {
        prompt = applyClipCaptionsDirective(prompt, {
          includeCaptions: true,
          spokenLine:
            resolvedTranslatedSpokenLine ||
            extractSpokenLineFromPrompt(prompt) ||
            cachedBeat?.line,
          targetLanguage: isLangClip ? normalizeStreamLanguage(clipLanguage) : masterLangForCaptions,
          masterLanguage: masterLangForCaptions,
          kind: cachedBeat?.kind,
        })
        if (negativePrompt) {
          negativePrompt = negativePrompt
            .replace(/\b(?:subtitles|captions|text overlay|on-screen dialogue text)\b\s*,?\s*/gi, '')
            .replace(/,\s*$/, '')
            .trim()
        }
      } else if (isLangClip || includeCaptions === false) {
        prompt = applyClipCaptionsDirective(prompt, {
          includeCaptions: false,
          spokenLine:
            resolvedTranslatedSpokenLine ||
            extractSpokenLineFromPrompt(prompt) ||
            cachedBeat?.line,
          targetLanguage: isLangClip ? normalizeStreamLanguage(clipLanguage) : masterLangForCaptions,
          masterLanguage: masterLangForCaptions,
          kind: cachedBeat?.kind,
        })
        const captionNeg = 'subtitles, captions, burned-in text, on-screen dialogue text'
        if (!negativePrompt) {
          negativePrompt = captionNeg
        } else if (!/\bcaptions\b/i.test(negativePrompt)) {
          negativePrompt = `${negativePrompt}, captions, burned-in text, on-screen dialogue text`
        }
      }
    }

    resolvedGenerationMethod = promoteMethodForResolvedRefs(
      resolvedGenerationMethod,
      genType,
      referenceImages?.length ?? 0
    )

    console.log(
      `[Segment Asset Generation] Generating asset for segment: ${segmentId} Type: ${genType} method: ${resolvedGenerationMethod || genType} refs: ${referenceImages?.length ?? 0}`
    )

    let assetUrl: string
    let assetType: 'video' | 'image'
    let lastFrameUrl: string | null = null
    let veoVideoRef: string | undefined = undefined  // Store Veo video reference for video extension
    let veoVideoRefExpiry: string | undefined = undefined  // ISO timestamp when veoVideoRef expires (48 hours)
    let methodSelectionResult: MethodSelectionResult | undefined = undefined
    let stemSeparation: StemSeparationResult | undefined = undefined
    let actualVideoDurationSeconds: number | null = null
    let detectedSpeechStartSec: number | null = null
    let detectedSpeechEndSec: number | null = null
    let draftQa: import('@/lib/video/draftClipQaService').DraftClipQaResult | undefined = undefined
    let requestedVideoDurationSeconds: number | undefined = undefined
    let generationProvider: 'vertex' | 'fal' | 'kling' | 'aggregator' | undefined
    let fallbackModelFamily: 'kling' | undefined
    let wasPolicyFallback: boolean | undefined
    let provenanceId: string | undefined
    let contentHash: string | undefined
    let aggregatorVendor: string | undefined
    let responseVideoModel: string | undefined
    let billingModelId: string | undefined
    let modelUpgraded: boolean | undefined
    let effectiveModel: string | undefined
    let upgradeLabel: string | undefined
    let responseResolution: '360p' | '720p' | '1080p' | '4k' | '4K' | undefined
    let responseQualityTier: 'fast' | 'premium' | undefined

    if (genType === 'T2V' || genType === 'I2V') {
      console.log(
        `[Segment Asset Generation] videoProvider=${resolvedVideoProvider} aggregatorEnabled=${isAggregatorEnabled()}`
      )

      if (resolvedVideoProvider === 'aggregator' && !isAggregatorEnabled()) {
        return NextResponse.json(
          {
            error:
              'Multiplatform video is not configured on the server. Set VIDEO_AGGREGATOR_API_KEY in Vercel.',
            code: 'AGGREGATOR_NOT_CONFIGURED',
            routingTrace: buildRoutingTrace('aggregator', 'vertex'),
          },
          { status: 503 }
        )
      }

      if (resolvedVideoProvider === 'aggregator') {
        console.log(
          `[Segment Asset Generation] Using multiplatform aggregator (model=${videoModel || 'default'})`
        )
      } else if (resolvedVideoProvider === 'kling') {
        const catalogModel = klingModel || 'kling-v3-omni'
        console.log(
          `[Segment Asset Generation] Using direct Kling API (catalog=${catalogModel}, api=${resolveKlingApiModelName(catalogModel)})`
        )
      } else {
        console.log('[Segment Asset Generation] Using Gemini Omni Flash for video generation')
        console.log(
          '[Segment Asset Generation] Endpoint status:',
          JSON.stringify(getEndpointStatus(['global']))
        )
      }

      let resolvedElementList = elementList
      let elementBindings: ReturnType<typeof buildElementPromptBindings> | undefined
      let effectivePrompt = prompt

      if (resolvedVideoProvider === 'kling' && beatId && projectId) {
        try {
          if (!cachedProject) {
            await sequelize.authenticate()
            cachedProject = await Project.findByPk(projectId)
          }
          const projectForElements = cachedProject
          const scenesForElements = getVisionScriptScenes(
            projectForElements?.metadata?.visionPhase as Record<string, unknown> | undefined
          )
          const { scene: sceneForElements, index: elementSceneIndex } = findSceneById(scenesForElements, sceneId)
          const beats = sceneForElements
            ? getSceneBeats(sceneForElements as Record<string, unknown>)
            : []
          const beat = beats.find((b) => b.beatId === beatId)
          if (beat && sceneForElements) {
            const visionMeta = (projectForElements?.metadata?.visionPhase || {}) as Record<
              string,
              unknown
            >
            const references = (visionMeta.references || {}) as {
              objectReferences?: unknown[]
              locationReferences?: unknown[]
            }
            const elementSelection = resolveBeatElementSelection({
              scene: sceneForElements,
              beat,
              sceneIndex: elementSceneIndex >= 0 ? elementSceneIndex : undefined,
              projectCharacters:
                (visionMeta.characters as Array<{ id?: string; name?: string }>) || [],
              locationReferences: (references.locationReferences || []) as never[],
              objectReferences: (references.objectReferences || []) as never[],
            })
            const sources = collectKlingElementSources({
              characters: (visionMeta.characters as never[]) || [],
              characterIds: elementSelection.characterIds,
              characterWardrobes: elementSelection.characterWardrobes,
              scene: sceneForElements as Record<string, unknown>,
              sceneIndex: elementSceneIndex >= 0 ? elementSceneIndex : undefined,
              objectReferences: (references.objectReferences || []) as never[],
              objectRefIds: elementSelection.objectRefIds,
              locationReferences: (references.locationReferences || []) as never[],
              locationRefId: elementSelection.locationRefId,
              locationVersionId: elementSelection.locationVersionId,
            })
            const resolvedElements = await resolveKlingElementsFromSources(
              sources,
              klingModel
            )
            if (resolvedElements.elementIds.length) {
              resolvedElementList = [
                ...(resolvedElementList || []),
                ...resolvedElements.elementIds,
              ]
              elementBindings = buildElementPromptBindings(sources, resolvedElements.bindings)
              const wardrobeLines = sources
                .filter((s) => s.type === 'character' && s.wardrobeDescription?.trim())
                .map((s) => {
                  const displayName = s.matchNames?.[0] || s.name
                  return `Clothes of ${displayName}: ${s.wardrobeDescription!.replace(/[.;,\s]+$/g, '')}.`
                })
              if (wardrobeLines.length > 0) {
                effectivePrompt = `${wardrobeLines.join(' ')}\n\n${effectivePrompt}`
              }
            }
            if (resolvedElements.newRegistrations.length) {
              await persistKlingElementIdsToProject(
                projectId,
                resolvedElements.newRegistrations
              )
            }
          }
        } catch (elementErr) {
          console.warn('[Segment Asset Generation] Kling element resolution failed:', elementErr)
        }
      }

      const referenceImageCount = referenceImages?.length ?? 0
      const previewDuration = duration ?? 10
      const previewQuote = resolvedVideoProvider === 'kling'
        ? await resolveGenerationQuote({
            kind: 'clip',
            provider: 'kling',
            model: klingModel,
            resolution: klingQuality === 'std' ? '720p' : klingQuality === '4k' ? '4k' : resolution || '1080p',
            durationSeconds: previewDuration,
            audio: sound !== false,
            referenceImageCount,
            userKeyUsed,
          })
        : resolvedVideoProvider === 'vertex'
          ? await resolveGenerationQuote({
              kind: 'clip',
              provider: 'google_vertex',
              model:
                videoModel ||
                (preferOmni === false ? getVeoModel(qualityTier || 'fast') : undefined),
              resolution: resolution || (qualityTier === 'premium' ? '1080p' : '720p'),
              durationSeconds: previewDuration,
              audio: true,
              referenceImageCount,
              userKeyUsed,
            })
          : null
      const previewCredits = previewQuote
        ? previewQuote.credits
        : getAggregatorCreditsForModel(videoModel || '', previewDuration)
      const aggPreviewModel =
        resolvedVideoProvider === 'aggregator' ? getAggregatorModel(videoModel || '') : null
      const previewCogsUsd = previewQuote
        ? previewQuote.cogsUsd
        : (aggPreviewModel?.costPerSecondUsd ?? 0.08) * Math.max(4, previewDuration)
      const previewModelId =
        previewQuote?.model ||
        (resolvedVideoProvider === 'kling'
          ? klingModel || 'kling-v3-omni'
          : videoModel || 'gemini-omni-1.2-flash')
      const previewOperation =
        previewQuote?.operation ||
        (resolvedVideoProvider === 'aggregator' ? 'aggregator_video' : 'segment_video')

      // Atomically reserve credits via escrow hold BEFORE calling external video provider
      const reservation = await CreditService.reserveCredits({
        userId: dbUserId,
        amount: previewCredits,
        reason: userKeyUsed ? 'byok_platform_fee' : 'ai_usage',
        provider: resolvedVideoProvider,
        operation: previewOperation,
        projectId,
        ref: projectId,
        ttlSeconds: 1800,
        meta: {
          route: '/api/segments/[segmentId]/generate-asset',
          segmentId,
          sceneId,
          projectId,
          duration: previewDuration,
          model: previewModelId,
          billingCogsUsd: previewCogsUsd,
          billingOperation: previewOperation,
          credentialSource: userKeyUsed ? 'byok' : 'platform',
        },
      })
      activeHoldId = reservation.holdId
      activeHoldCredits = previewCredits
      activeHoldCogsUsd = previewCogsUsd
      activeHoldModel = previewModelId
      activeHoldOperation = previewOperation

      activeRunId = await recordProviderRunStart({
        userId: dbUserId,
        projectId,
        route: '/api/segments/[segmentId]/generate-asset',
        provider: inferVendorFromProviderOrModel(resolvedVideoProvider, previewModelId),
        model: previewModelId,
        operation: previewOperation,
        credentialSource: userKeyUsed ? 'byok' : 'platform',
        holdId: activeHoldId,
        estimatedCogsUsd: previewCogsUsd,
        unitsBilled: previewDuration,
        unitType: 'per_second',
        meta: { segmentId, sceneId, genType },
      })

      // Auto-enrich Acoustic Voice DNA cues from project cast matching speakers in prompt/guide
      // so Start-Frame-Only `I2V` (including Minimal Presenter Lock) always retains Omni voice match.
      const speakerVoiceCues: Array<{ characterName: string; cue: string }> = [
        ...((audioContext as { speakerVoiceCues?: Array<{ characterName: string; cue: string }> } | undefined)
          ?.speakerVoiceCues ?? []),
      ]
      const seenSpeakerVoiceKeys = new Set(
        speakerVoiceCues.map((entry) => entry.characterName.trim().toLowerCase())
      )
      const cachedProjectMeta = (
        cachedProject as unknown as { metadata?: Record<string, unknown> } | null
      )?.metadata
      const projectCharsForVoice = (
        ((cachedProjectMeta?.visionPhase as Record<string, unknown> | undefined)?.characters as
          | Array<{ name?: string; veoVoiceCue?: string }>
          | undefined) ?? []
      )
      const promptAndGuideLower = `${effectivePrompt || ''}\n${guidePrompt || ''}`.toLowerCase()
      for (const ch of projectCharsForVoice) {
        const chName = ch?.name?.trim()
        const chCue = ch?.veoVoiceCue?.trim()
        if (!chName || !chCue) continue
        if (seenSpeakerVoiceKeys.has(chName.toLowerCase())) continue
        const firstWord = chName.split(/\s+/)[0]?.toLowerCase() || ''
        if (
          promptAndGuideLower.includes(chName.toLowerCase()) ||
          (firstWord.length >= 3 && promptAndGuideLower.includes(firstWord))
        ) {
          seenSpeakerVoiceKeys.add(chName.toLowerCase())
          speakerVoiceCues.push({ characterName: chName, cue: chCue })
        }
      }
      const resolvedAudioContext =
        audioContext || speakerVoiceCues.length > 0
          ? {
              ...(audioContext ?? {}),
              ...(speakerVoiceCues.length > 0 ? { speakerVoiceCues } : {}),
            }
          : undefined

      // Intercept verified @handle tokens (e.g. @me, @cohost) from Shared Continuity Library
      // + Project Cast before dispatching to Omni/Veo/Kling — auto-injecting multi-angle face
      // plates, dropping neutral wardrobe on outfit override, adding subtitle/music guardrails,
      // and binding allowlist-ready voice references with structured audit logging.
      let dispatchPrompt = effectivePrompt
      let dispatchNegativePrompt = negativePrompt
      let dispatchReferenceImages = referenceImages
      let dispatchGenerationMethod = resolvedGenerationMethod
      let dispatchAudioReference:
        | { url?: string; mimeType?: string; label?: string }
        | undefined

      if (extractAvatarHandlesFromText(effectivePrompt || '').length > 0) {
        try {
          const projectCharsRaw =
            ((cachedProjectMeta?.visionPhase as Record<string, unknown> | undefined)?.characters as
              | Array<Record<string, unknown>>
              | undefined) ?? []
          const handleCandidates = await loadSharedAvatarHandleCandidates({
            userId: dbUserId,
            projectCharacters: projectCharsRaw,
          })
          const handleResolution = resolveAvatarHandlesInPrompt({
            prompt: effectivePrompt || '',
            candidates: handleCandidates,
            negativePrompt,
            separateScoreActive: true,
          })
          if (handleResolution.resolvedHandles.length > 0) {
            dispatchPrompt = handleResolution.resolvedPrompt
            dispatchNegativePrompt = handleResolution.negativePrompt
            const existingUrls = new Set(
              (dispatchReferenceImages ?? []).map((r) => r.url?.trim()).filter(Boolean)
            )
            const avatarRefEntries = handleResolution.referenceImages
              .filter((p) => !existingUrls.has(p.url))
              .map((p) => ({
                url: p.url,
                type: 'character' as const,
                name: p.label,
                role: p.role,
                characterName: p.characterName,
              }))
            dispatchReferenceImages = [
              ...avatarRefEntries,
              ...(dispatchReferenceImages ?? []),
            ]
            if (dispatchGenerationMethod === 'T2V' && dispatchReferenceImages.length > 0) {
              dispatchGenerationMethod = 'REF'
            }
            if (handleResolution.primaryAudioReference) {
              dispatchAudioReference = {
                url: handleResolution.primaryAudioReference.url,
                mimeType: handleResolution.primaryAudioReference.mimeType,
                label: `Speaker voice reference for ${handleResolution.primaryAudioReference.handle}`,
              }
            }
            console.log(
              '[AvatarHandleResolver] Resolved @handles before video dispatch:',
              JSON.stringify(handleResolution.auditLog)
            )
          } else if (handleResolution.rejectedUnverifiedHandles.length > 0) {
            console.warn(
              '[AvatarHandleResolver] Unverified @handles skipped:',
              JSON.stringify(handleResolution.rejectedUnverifiedHandles)
            )
          }
        } catch (handleErr) {
          console.warn('[AvatarHandleResolver] Resolution skipped:', handleErr)
        }
      }

      const videoResult = await runInVideoGenerationGate(() => generateSegmentVideoCore({
        segmentId,
        projectId,
        sceneId,
        userId: dbUserId,
        prompt: dispatchPrompt,
        negativePrompt: dispatchNegativePrompt,
        genType,
        generationMethod: dispatchGenerationMethod,
        startFrameUrl,
        endFrameUrl,
        sourceVideoUrl,
        previousSegmentVeoRef,
        previousSegmentVeoRefExpiry,
        previousSegmentAssetUrl,
        previousSegmentLastFrameUrl,
        referenceImages: dispatchReferenceImages,
        audioReference: dispatchAudioReference,
        sceneImageUrl,
        segmentIndex,
        totalSegments,
        duration,
        aspectRatio,
        resolution,
        frameRate,
        thinkingLevel,
        omniMultiShot,
        preferOmni,
        qualityTier,
        guidePrompt,
        isEstablishingShot,
        i2vPromptMode,
        hostPodcastMode: hostPodcastMode === true,
        shortsSafeZone: shortsSafeZone === true,
        enableDraftQa: enableDraftQa === true,
        expectedDialogue,
        expectedStudioDescription,
        draftQaAttemptIndex: typeof draftQaAttemptIndex === 'number' ? draftQaAttemptIndex : 0,
        audioContext: resolvedAudioContext,
        existingStemSourceAudioUrl,
        existingStemSourceHash,
        existingStemStatus,
        existingStemJobId,
        requireVeoRefForExt:
          resolvedGenerationMethod === 'EXT' &&
          !sourceVideoUrl &&
          !previousSegmentVeoRef &&
          resolvedVideoProvider === 'vertex',
        apiPromptOverride,
        allowPolicyFallback: allowPolicyFallback === true,
        videoProvider: resolvedVideoProvider,
        videoModel,
        klingModel,
        klingQuality,
        cfgScale,
        sound,
        watermarkEnabled,
        elementList: resolvedElementList,
        elementBindings,
        voiceList,
        multiShot,
        shotType,
        multiPrompt,
        preset: preset as GenerateAssetRequest['preset'],
        allowVeoFallback: allowVeoFallback === true,
        expressMode: expressMode === true,
        useBeatFrameAsStart: useBeatFrameAsStart === true,
      }))

      assetUrl = videoResult.assetUrl
      assetType = videoResult.assetType
      lastFrameUrl = videoResult.lastFrameUrl
      veoVideoRef = videoResult.veoVideoRef
      veoVideoRefExpiry = videoResult.veoVideoRefExpiry
      methodSelectionResult = videoResult.methodSelection
      stemSeparation = videoResult.stemSeparation
      actualVideoDurationSeconds = videoResult.actualDurationSeconds ?? null
      detectedSpeechStartSec = videoResult.detectedSpeechStartSec ?? null
      detectedSpeechEndSec = videoResult.detectedSpeechEndSec ?? null
      draftQa = videoResult.draftQa
      requestedVideoDurationSeconds = videoResult.requestedDurationSeconds
      generationProvider = videoResult.generationProvider
      fallbackModelFamily = videoResult.fallbackModelFamily
      wasPolicyFallback = videoResult.wasPolicyFallback
      provenanceId = videoResult.provenanceId
      contentHash = videoResult.contentHash
      aggregatorVendor = videoResult.aggregatorVendor
      responseVideoModel = videoResult.videoModel
      billingModelId = videoResult.billingModelId
      modelUpgraded = videoResult.modelUpgraded
      effectiveModel = videoResult.effectiveAggregatorType
      upgradeLabel = videoResult.upgradeLabel
      responseResolution = videoResult.resolution
      responseQualityTier = videoResult.qualityTier

      const billedDuration = requestedVideoDurationSeconds ?? duration ?? 15
      const billedUserId = dbUserId

      // Compute final billable credits & COGS from the actual execution provider/model
      let finalCredits = previewCredits
      let finalCogsUsd = previewCogsUsd
      let finalOperation = previewOperation
      let finalModel = previewModelId
      let finalResolution: string | null = responseResolution ?? resolution ?? null
      let finalMeta: Record<string, unknown> = {
        segmentId,
        generationProvider: generationProvider ?? resolvedVideoProvider,
      }

      if (generationProvider === 'kling') {
        const finalQuote = await resolveGenerationQuote({
          kind: 'clip',
          provider: 'kling',
          model: videoResult.klingModel || klingModel,
          resolution:
            klingQuality === 'std'
              ? '720p'
              : klingQuality === '4k'
                ? '4k'
                : resolution || '1080p',
          durationSeconds: billedDuration,
          audio: sound !== false,
          referenceImageCount,
          userKeyUsed,
        })
        finalCredits = finalQuote.credits
        finalCogsUsd = finalQuote.cogsUsd
        finalOperation = finalQuote.operation
        finalModel = finalQuote.model
        finalResolution = finalQuote.resolution
        finalMeta = {
          ...finalMeta,
          klingModel: videoResult.klingModel || klingModel,
          ...(videoResult.wasVeoFallback ? { wasVeoFallback: true } : {}),
        }
      } else if (wasPolicyFallback) {
        finalCredits =
          billedDuration >= 8
            ? VIDEO_CREDITS.KLING_VIDEO_10S
            : VIDEO_CREDITS.KLING_VIDEO_5S
        finalCogsUsd = billedDuration >= 8 ? 1.1 : 0.65
        finalOperation = 'fal_kling_video'
        finalModel = 'fal-kling'
        finalMeta = {
          ...finalMeta,
          operation: 'fal_kling_video',
          generationProvider: generationProvider ?? 'fal',
        }
      } else if (generationProvider === 'aggregator' && videoModel) {
        const creditsModelId = billingModelId ?? videoModel
        const aggModel = getAggregatorModel(creditsModelId)
        finalCredits = getAggregatorCreditsForModel(creditsModelId, billedDuration)
        finalCogsUsd = (aggModel?.costPerSecondUsd ?? 0.08) * Math.max(4, billedDuration)
        finalOperation = 'aggregator_video'
        finalModel = creditsModelId
        finalMeta = {
          ...finalMeta,
          operation: 'aggregator_video',
          videoModel: creditsModelId,
          ...(modelUpgraded ? { modelUpgraded: true, selectedVideoModel: videoModel } : {}),
        }
      } else if (generationProvider === 'vertex') {
        const finalQuote = await resolveGenerationQuote({
          kind: 'clip',
          provider: 'google_vertex',
          model: responseVideoModel || videoModel || undefined,
          resolution: resolution || (qualityTier === 'premium' ? '1080p' : '720p'),
          durationSeconds: billedDuration,
          audio: true,
          referenceImageCount,
          userKeyUsed,
        })
        finalCredits = videoResult.wasOmniTimeoutFailover
          ? Math.min(finalQuote.credits, activeHoldCredits)
          : finalQuote.credits
        finalCogsUsd = finalQuote.cogsUsd
        finalOperation = finalQuote.operation
        finalModel = finalQuote.model
        finalResolution = finalQuote.resolution
        finalMeta = {
          ...finalMeta,
          qualityTier: responseQualityTier || qualityTier || 'fast',
          ...(videoResult.wasOmniTimeoutFailover ? { wasOmniTimeoutFailover: true } : {}),
        }
      }

      // Compute scene & retake attribution for Scene-Level Cost Transparency
      const masterLangForSpend = resolveProjectMasterLanguage(
        (cachedProject?.metadata as Record<string, unknown> | undefined) ?? undefined
      )
      const isLangSpendClip = isLanguageClipTarget(clipLanguage, masterLangForSpend)
      const prodSceneForSpend = (
        (cachedProject?.metadata as Record<string, any> | undefined)?.visionPhase?.production?.scenes?.[sceneId]
      ) as { segments?: Array<{ segmentId?: string; takes?: unknown[]; languageVersions?: Record<string, { takes?: unknown[] }> }> } | undefined
      const existingSegForSpend = prodSceneForSpend?.segments?.find((s) => s?.segmentId === segmentId)
      const existingTakesCount = isLangSpendClip && clipLanguage
        ? (existingSegForSpend?.languageVersions?.[normalizeStreamLanguage(clipLanguage)]?.takes?.length ?? 0)
        : (existingSegForSpend?.takes?.length ?? 0)
      finalMeta = {
        ...finalMeta,
        projectId,
        sceneId,
        segmentId,
        ...(cachedBeat?.beatId ? { beatId: cachedBeat.beatId } : {}),
        assetCategory: isLangSpendClip ? 'localization' : 'clips',
        ...(finalResolution ? { resolution: finalResolution } : {}),
        takeNumber: existingTakesCount + 1,
        isRetake: existingTakesCount >= 1,
      }

      // Fail-closed hold capture on sync success
      const captured = await CreditService.captureHold({
        holdId: activeHoldId,
        finalAmount: finalCredits,
        reason: userKeyUsed ? 'byok_platform_fee' : 'ai_usage',
        ref: projectId,
        meta: finalMeta,
      })
      activeHoldId = null

      const settledRunId = activeRunId
      activeRunId = null
      await recordProviderRunFinish({
        runId: settledRunId,
        status: 'succeeded',
        unitsBilled: billedDuration,
        unitType: 'per_second',
        estimatedCogsUsd: finalCogsUsd,
        ledgerId: captured.ledgerId,
        chargedCredits: captured.charged,
        httpStatus: 200,
        meta: finalMeta,
      })

      await logProviderCost({
        userId: billedUserId,
        operation: finalOperation,
        provider: 'sceneflow-ai',
        model: finalModel,
        creditsCharged: captured.charged,
        providerCostUsd: finalCogsUsd,
        marginPercent: 0,
        videoDurationSec: billedDuration,
        projectId,
        sceneId,
        segmentId,
        byok: userKeyUsed,
        resolution: finalResolution,
        vendor: inferVendorFromProviderOrModel(generationProvider ?? resolvedVideoProvider, finalModel),
        timestamp: new Date(),
      })

    } else if (genType === 'T2I') {
      // Image generation using Gemini API under credit escrow (fail-closed)
      const meteredStill = await executeMeteredProviderCall({
        userId: dbUserId,
        projectId,
        sceneId,
        segmentId,
        route: '/api/segments/[segmentId]/generate-asset',
        provider: 'vertex',
        model: 'gemini-3.1-flash-image',
        operation: 'segment_still',
        quoteInput: {
          kind: 'still',
          imageCount: 1,
          floorCredits: IMAGE_CREDITS.IMAGEN_4,
          userKeyUsed: false,
        },
        meta: { label: 'segment_still', projectId, sceneId, segmentId, assetCategory: 'stills' },
        execute: async () => {
          const base64Image = await generateImageWithGemini(prompt, {
            aspectRatio: '16:9',
            numberOfImages: 1,
            imageSize: '2K',
            // TODO: Add reference images support when available
          })

          return await uploadImageToBlob(
            base64Image,
            `segments/${segmentId}-${Date.now()}.png`
          )
        },
      })

      assetUrl = meteredStill.result
      assetType = 'image'

    } else {
      return NextResponse.json(
        { error: 'UPLOAD type should be handled via upload endpoint' },
        { status: 400 }
      )
    }

    return NextResponse.json({
      success: true,
      segmentId,
      assetUrl,
      assetType,
      effectivePrompt: prompt,
      lastFrameUrl,
      veoVideoRef,  // Gemini Files API reference for video extension
      veoVideoRefExpiry,  // ISO timestamp when veoVideoRef expires (48 hours from generation)
      status: assetType === 'video' && assetUrl.startsWith('job:') ? 'QUEUED' : 'COMPLETE',
      jobId: assetType === 'video' && assetUrl.startsWith('job:') ? assetUrl.replace('job:', '') : undefined,
      requestedDurationSeconds: requestedVideoDurationSeconds,
      actualDurationSeconds: actualVideoDurationSeconds ?? undefined,
      detectedSpeechStartSec: detectedSpeechStartSec ?? undefined,
      detectedSpeechEndSec: detectedSpeechEndSec ?? undefined,
      draftQa,
      resolution: responseResolution,
      qualityTier: responseQualityTier,
      // Method selection info for UI feedback
      methodSelection: methodSelectionResult ? {
        method: methodSelectionResult.method,
        confidence: methodSelectionResult.confidence,
        reasoning: methodSelectionResult.reasoning,
        warnings: methodSelectionResult.warnings,
      } : undefined,
      stemSeparation,
      generationProvider,
      synthIdEmbedded:
        assetType === 'video' &&
        (generationProvider === 'vertex' || (!generationProvider && resolvedVideoProvider === 'vertex')),
      provenanceProvider:
        assetType === 'video' &&
        (generationProvider === 'vertex' || (!generationProvider && resolvedVideoProvider === 'vertex'))
          ? 'google_vertex_synthid'
          : undefined,
      fallbackModelFamily,
      wasPolicyFallback,
      usedBackupEngine: wasPolicyFallback === true,
      provenanceId,
      contentHash,
      videoModel: responseVideoModel,
      billingModelId,
      modelUpgraded,
      effectiveModel,
      upgradeLabel,
      aggregatorVendor,
      routingTrace: buildRoutingTrace(
        resolvedVideoProvider,
        generationProvider === 'aggregator' ? 'aggregator' : 'vertex'
      ),
    })
  } catch (error: any) {
    console.error('[Segment Asset Generation] Error:', error)

    if (error instanceof SegmentVideoKlingAsyncError) {
      // Keep hold PENDING for the Kling completion webhook and bind holdId/runId to jobId
      if (activeHoldId) {
        const asyncBillingMeta = {
          klingJobId: error.jobId,
          billingHoldId: activeHoldId,
          billingRunId: activeRunId,
          billingUserId: activeDbUserId,
          billingCredits: activeHoldCredits,
          billingCogsUsd: activeHoldCogsUsd,
          billingModel: error.modelName || activeHoldModel,
          billingOperation: activeHoldOperation,
          segmentId: activeSegmentId || (await params).segmentId,
          projectId: requestBody.projectId ?? null,
          sceneId: requestBody.sceneId ?? null,
        }
        await CreditHold.update(
          {
            ref: `kling_job:${error.jobId}`,
            meta: asyncBillingMeta,
          },
          { where: { id: activeHoldId } }
        ).catch((e) =>
          console.error('[Segment Asset Generation] Failed to bind Kling async hold metadata:', e)
        )
        await updateKlingJob(error.jobId, asyncBillingMeta as any).catch((e) =>
          console.warn('[Segment Asset Generation] Failed to attach billing metadata to Kling job:', e)
        )
      }
      return NextResponse.json(
        {
          success: true,
          status: 'PROCESSING',
          segmentId: (await params).segmentId,
          klingJobId: error.jobId,
          generationProvider: 'kling',
          klingModel: error.modelName,
        },
        { status: 202 }
      )
    }

    if (error instanceof SegmentVideoAggregatorAsyncError) {
      // Keep hold PENDING for the Aggregator completion webhook and bind holdId/runId to jobId
      if (activeHoldId) {
        const asyncBillingMeta = {
          aggregatorJobId: error.jobId,
          aggregatorVendor: error.vendor,
          billingHoldId: activeHoldId,
          billingRunId: activeRunId,
          billingUserId: activeDbUserId,
          billingCredits: activeHoldCredits,
          billingCogsUsd: activeHoldCogsUsd,
          billingModel: requestBody.videoModel || activeHoldModel,
          billingOperation: 'aggregator_video',
          segmentId: activeSegmentId || (await params).segmentId,
          projectId: requestBody.projectId ?? null,
          sceneId: requestBody.sceneId ?? null,
        }
        await CreditHold.update(
          {
            ref: `agg_job:${error.jobId}`,
            meta: asyncBillingMeta,
          },
          { where: { id: activeHoldId } }
        ).catch((e) =>
          console.error('[Segment Asset Generation] Failed to bind Aggregator async hold metadata:', e)
        )
        await updateAggregatorJob(error.jobId, asyncBillingMeta as any).catch((e) =>
          console.warn('[Segment Asset Generation] Failed to attach billing metadata to Aggregator job:', e)
        )
      }
      return NextResponse.json(
        {
          success: true,
          status: 'PROCESSING',
          segmentId: (await params).segmentId,
          aggregatorJobId: error.jobId,
          generationProvider: 'aggregator',
          aggregatorVendor: error.vendor,
          videoModel: requestBody.videoModel,
        },
        { status: 202 }
      )
    }

    // Any non-async failure: release pending hold and record failed/rate-limited telemetry
    if (activeHoldId || activeRunId) {
      const errMsg = String(error?.message || '')
      const isRateLimit =
        error instanceof SegmentVideoRateLimitError ||
        Boolean(classifyVertexRateLimitHttp(errMsg))
      const isOmniTimeout = error instanceof SegmentVideoOmniTimeoutError
      const errCode = isRateLimit
        ? 'RATE_LIMITED'
        : isOmniTimeout
          ? error.code
          : String(error?.code || error?.name || 'PROVIDER_ERROR').slice(0, 128)
      if (activeHoldId) {
        await CreditService.releaseHold({
          holdId: activeHoldId,
          reason: errCode,
          meta: { segmentId: activeSegmentId },
        }).catch((relErr: unknown) =>
          console.error('[Segment Asset Generation] Failed to release credit hold:', relErr)
        )
        activeHoldId = null
      }
      if (activeRunId) {
        await recordProviderRunFinish({
          runId: activeRunId,
          status: isRateLimit ? 'rate_limited' : isOmniTimeout ? 'timed_out' : 'failed',
          httpStatus: isRateLimit ? 429 : isOmniTimeout ? 504 : 500,
          errorCode: errCode,
          estimatedCogsUsd: 0,
          chargedCredits: 0,
        })
        activeRunId = null
      }
    }

    if (error?.message === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json(
        {
          error: 'Insufficient credits',
          code: 'INSUFFICIENT_CREDITS',
          required: activeHoldCredits || undefined,
        },
        { status: 402 }
      )
    }

    if (error instanceof SegmentVideoKlingNotConfiguredError) {
      return NextResponse.json(
        {
          error: error.message,
          code: 'KLING_NOT_CONFIGURED',
          routingTrace: buildRoutingTrace('kling', 'vertex'),
        },
        { status: 503 }
      )
    }

    if (error instanceof SegmentVideoAggregatorNotConfiguredError) {
      return NextResponse.json(
        {
          error: error.message,
          code: 'AGGREGATOR_NOT_CONFIGURED',
          routingTrace: buildRoutingTrace(
            requestBody.videoProvider === 'aggregator' ? 'aggregator' : 'vertex',
            'vertex'
          ),
        },
        { status: 503 }
      )
    }

    if (error instanceof SegmentVideoRateLimitError) {
      const classified = classifyVertexRateLimitHttp(error.message)
      const retryAfter = classified?.retryAfter ?? error.retryAfter
      return NextResponse.json(
        {
          error: error.message,
          retryAfter,
          isRateLimited: true,
        },
        { status: 429, headers: { 'Retry-After': String(retryAfter) } }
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
        {
          error: error.message,
          code: 'VEO_EXT_REF_REQUIRED',
        },
        { status: 400 }
      )
    }

    if (error instanceof KlingSafetyGuardBlockedError) {
      return NextResponse.json(
        {
          error: error.message,
          code: 'CONTENT_POLICY_VIOLATION',
          blocked: true,
          categories: error.flaggedCategories,
          source: 'kling_hive_guard',
        },
        { status: 422 }
      )
    }
    
    // Parse and simplify Vertex AI error messages
    let errorMessage = error.message || 'Failed to generate asset'
    let statusCode = 500
    let retryAfter: number | undefined = undefined

    const vertexRateLimit = classifyVertexRateLimitHttp(errorMessage)
    if (vertexRateLimit) {
      return NextResponse.json(
        {
          error: vertexRateLimit.error,
          retryAfter: vertexRateLimit.retryAfter,
          isRateLimited: true,
          routingTrace: buildRoutingTrace(
            requestBody.videoProvider === 'aggregator' ? 'aggregator' : 'vertex',
            requestBody.videoProvider === 'aggregator' && isAggregatorEnabled()
              ? 'aggregator'
              : 'vertex'
          ),
        },
        { status: vertexRateLimit.status, headers: vertexRateLimit.headers }
      )
    }
    
    // Extract cleaner error from Vertex AI JSON responses
    if (errorMessage.includes('Vertex AI error')) {
      try {
        // Try to parse the JSON error from Vertex AI
        const jsonMatch = errorMessage.match(/\{[\s\S]*\}/)
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0])
          if (parsed.error?.message) {
            errorMessage = `Vertex AI: ${parsed.error.message}`
          }
        }
      } catch {
        // Keep original message if parsing fails
      }
    }
    
    // Handle common error types with user-friendly messages
    const originalErrorMessage = errorMessage // Preserve original for details
    // Determine the effective generation method for error context
    const effectiveGenerationMethod = requestBody.generationMethod || requestBody.genType
    const isFTVMethod = effectiveGenerationMethod === 'FTV'
    const hasMultipleFrames = !!(requestBody.startFrameUrl && requestBody.endFrameUrl)
    
    const errLow = errorMessage.toLowerCase()
    const isAggregatorRequest = requestBody.videoProvider === 'aggregator'

    if (
      !isAggregatorRequest &&
      (isVertexContentPolicyError(errorMessage) ||
        errorMessage.includes('Content Safety Filter') ||
        errorMessage.includes('Content Policy') ||
        errLow.includes('safety filter') ||
        errorMessage.includes('filtered') ||
        errorMessage.includes('violate') ||
        errorMessage.includes('usage guidelines'))
    ) {
      statusCode = 422 // Unprocessable Entity - indicates content issue, not server error

      const hints: string[] = [
        'Safety filters evaluate your prompt together with any attached start frame, end frame, or reference plates.',
        isFTVMethod || hasMultipleFrames
          ? 'Retry with Start Frame (Image-to-Video) or adjust the shot in Shot Director.'
          : 'Use Shot Director to soften dramatic, medical, or conflict phrasing, or switch Clips to Creative.',
      ]
      if (requestBody.allowPolicyFallback !== true) {
        hints.push(
          'Switch Clips to Creative mode in the toolbar to use an alternate video engine when blocked.'
        )
      }

      const optionalSanitized: { prompt?: string; guidePrompt?: string } = {}
      const changeAcc: string[] = []
      if (requestBody.prompt?.trim()) {
        const sp = autoSanitizePrompt(requestBody.prompt, { logChanges: false })
        if (sp.wasModified) {
          optionalSanitized.prompt = sp.sanitizedPrompt
          changeAcc.push(...sp.changes)
        }
      }
      if (requestBody.guidePrompt?.trim()) {
        const sg = autoSanitizePrompt(requestBody.guidePrompt, { logChanges: false })
        if (sg.wasModified) {
          optionalSanitized.guidePrompt = sg.sanitizedPrompt
          changeAcc.push(...sg.changes)
        }
      }
      const sanitizationChanges = changeAcc.length > 0 ? changeAcc : undefined
      const optionalSanitizedOut =
        optionalSanitized.prompt || optionalSanitized.guidePrompt ? optionalSanitized : undefined

      if (isFTVMethod || hasMultipleFrames) {
        errorMessage =
          'Content policy: Vertex blocked this generation. Two-frame transitions often trigger false-positive safety blocks — retry with Start Frame or adjust the prompt in Shot Director.'
      } else {
        errorMessage =
          'Content policy: Vertex blocked this generation. Use Shot Director to soften sensitive phrasing or switch Clips to Creative.'
      }

      const vertexRaiDetails = extractVeoRaiDetailsFromErrorString(originalErrorMessage) || undefined
      const policyGuidance = await evaluateGenerationErrorForApi({
        mediaType: requestBody.genType === 'T2I' ? 'still' : 'clip',
        rawError: originalErrorMessage,
        statusCode: 422,
        errorCode: 'CONTENT_POLICY_VIOLATION',
        generationMethod: effectiveGenerationMethod,
        provider: requestBody.videoProvider || 'vertex',
        hasStartFrame: Boolean(requestBody.startFrameUrl),
        isFTVRelated: isFTVMethod || hasMultipleFrames,
      })

      return NextResponse.json(
        {
          error: errorMessage,
          userGuidance: policyGuidance,
          technicalDetails: originalErrorMessage,
          retryAfter,
          isRateLimited: false,
          code: 'CONTENT_POLICY_VIOLATION',
          generationMethod: effectiveGenerationMethod,
          isFTVRelated: isFTVMethod || hasMultipleFrames,
          suggestion: isFTVMethod || hasMultipleFrames ? 'RETRY_I2V' : 'REPHRASE_PROMPT',
          retryI2VData:
            (isFTVMethod || hasMultipleFrames) && requestBody.startFrameUrl
              ? {
                  startFrameUrl: requestBody.startFrameUrl,
                  prompt: requestBody.prompt,
                }
              : undefined,
          hints,
          optionalSanitized: optionalSanitizedOut,
          sanitizationChanges,
          vertexDetails: originalErrorMessage,
          /** Parsed categories / probabilities when includeRaiReason is enabled on Veo */
          vertexRaiDetails,
          details: process.env.NODE_ENV === 'development' ? (error instanceof Error ? error.stack : undefined) : undefined,
        },
        { status: 422 }
      )
    } else if (errorMessage.includes('Vertex AI Interactions error 400')) {
      statusCode = 400
    } else if (errorMessage.includes('Invalid JSON payload') || errorMessage.includes('INVALID_ARGUMENT')) {
      statusCode = 400
    } else if (errorMessage.includes('timeout') || errorMessage.includes('DEADLINE_EXCEEDED')) {
      statusCode = 504
    }

    const userGuidance = await evaluateGenerationErrorForApi({
      mediaType: requestBody.genType === 'T2I' ? 'still' : 'clip',
      rawError: originalErrorMessage,
      statusCode,
      errorCode: isAggregatorRequest ? 'AGGREGATOR_GENERATION_FAILED' : undefined,
      generationMethod: effectiveGenerationMethod,
      provider: requestBody.videoProvider || 'vertex',
      hasStartFrame: Boolean(requestBody.startFrameUrl),
    })

    return NextResponse.json(
      {
        error: userGuidance.explanation,
        userGuidance,
        technicalDetails: originalErrorMessage,
        retryAfter,
        isRateLimited: statusCode === 429,
        routingTrace: buildRoutingTrace(
          requestBody.videoProvider === 'aggregator' ? 'aggregator' : 'vertex',
          requestBody.videoProvider === 'aggregator' && isAggregatorEnabled()
            ? 'aggregator'
            : 'vertex'
        ),
        ...(isAggregatorRequest
          ? {
              code: 'AGGREGATOR_GENERATION_FAILED',
              generationProvider: 'aggregator' as const,
              videoModel: requestBody.videoModel,
            }
          : {}),
        details: process.env.NODE_ENV === 'development' ? (error instanceof Error ? error.stack : undefined) : undefined,
      },
      { status: statusCode }
    )
  }
}



import { NextRequest, NextResponse } from 'next/server'
import { generateImageWithGemini } from '@/lib/gemini/imageClient'
import {
  GEMINI_IMAGE_MODELS,
  isDesignerGeminiImageModel,
  resolveDesignerGeminiImageModel,
  resolveDraftGeminiImageModel,
} from '@/lib/config/modelConfig'
import { lintShotPromptConsistency } from '@/lib/vision/lintShotPromptConsistency'
import {
  selectFullContinuityAuditPlates,
  type ReferenceAdherencePlate,
} from '@/lib/imagen/referenceAdherence'
import { scheduleAsyncStillContinuityAudit } from '@/lib/scene/auditStillContinuityAsync'
import {
  extractAvatarHandlesFromText,
  resolveAvatarHandlesInPrompt,
} from '@/lib/avatar/resolveAvatarHandles'
import { loadSharedAvatarHandleCandidates } from '@/lib/avatar/loadSharedAvatarHandles'
import { generateImageWithVertexKlingFallback } from '@/lib/generation/vertexImageWithKlingFallback'
import {
  ContentPolicyExhaustedError,
  getKlingFallbackProvider,
  isVertexContentPolicyError,
} from '@/lib/generation/contentPolicy'
import { generateKlingOmniStill } from '@/lib/kling/generateKlingOmniStill'
import {
  CREATIVE_KLING_UNAVAILABLE_CODE,
  CREATIVE_KLING_UNAVAILABLE_MESSAGE,
  IMAGE_CONTENT_POLICY_CODE,
  IMAGE_CONTENT_POLICY_USER_MESSAGE,
  IMAGE_SAFETY_CODE,
  IMAGE_SAFETY_USER_MESSAGE,
  isCreativeStillGeneration,
  parseStillGenerationMode,
  resolveVertexStillPolicyAttempts,
} from '@/lib/generation/stillPolicy'
import { uploadImageToBlob } from '@/lib/storage/blob'
import { optimizePromptForImagen, generateLinkingDescription, extractDemographicAnchor, buildIdentityPromptToken, sanitizePromptForIdentityRefs, filterCharactersForPromptRefs, promptPlacesCharacter, stripReferenceImageMappingBlock } from '@/lib/imagen/promptOptimizer'
import { ethnicityKeyFeature } from '@/lib/imagen/characterKeyFeatures'
import { buildIdentityTraitsClause } from '@/lib/imagen/identityTraitsClause'
import {
  buildSceneImageNegativePrompt,
  ORIGINAL_ADULT_SUBJECT_REQUIREMENT,
} from '@/lib/imagen/sceneImageNegativePrompt'
import {
  buildSceneImageDiptychLabel,
  buildSceneImageIdentityLabel,
  buildSceneImageLocationLabel,
  buildSceneImagePropLabel,
  buildSceneImageWardrobeLabel,
} from '@/lib/imagen/sceneImageReferenceLabels'
import { waitForGCSURIs, checkGCSURIAccessibility } from '@/lib/storage/gcsAccessibility'
import { generateDirectionHash, generateImageSourceHash } from '@/lib/utils/contentHash'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { resolveUserId } from '@/lib/userHelper'
import { CreditService } from '@/services/CreditService'
import { IMAGE_CREDITS } from '@/lib/credits/creditCosts'
import { resolveGenerationQuote } from '@/lib/credits/resolveGenerationQuote'
import { logProviderCost } from '@/lib/credits/costTracking'
import {
  executeMeteredProviderCall,
  inferVendorFromProviderOrModel,
  ProjectCreditCapError,
  recordProviderRunFinish,
  recordProviderRunStart,
  WorkspaceSpendForbiddenError,
} from '@/lib/credits/meteredGateway'
import Project from '../../../../models/Project'
import { ensureDatabaseConnection } from '../../../../config/database'
import { extractLocation } from '@/lib/script/formatSceneHeading'
import {
  formatReferenceReadinessMessage,
  resolveSceneReferenceReadiness,
} from '@/lib/vision/referenceReadiness'
import {
  readProjectReferenceSources,
  resolveBeatReferenceRequirements,
  resolveSceneRequiredReferences,
} from '@/lib/vision/sceneReferenceRequirements'
import {
  generateSceneImagePromptWithDeadline,
  detectSceneType,
  extractDirectionMetadata,
  assignPropAndLocationReferenceIndices,
  parseVisualSetupOverlay,
  parseTalentDirectionOverlay,
  type CharacterContext,
  type PropContext,
  type LocationContext,
  type SceneImageIntelligenceRequest,
  type SceneImageIntelligenceResult,
} from '@/lib/intelligence/scene-image-intelligence'
import { shouldUseCustomPromptOverride } from '@/lib/vision/preVisDirectGenerate'
import {
  ensureProjectLookbook,
  getSceneLookNote,
  type ProjectLookbook,
} from '@/lib/intelligence/project-lookbook'
import {
  composeBeatActionFraming,
  composePersistedBeatStillPrompt,
  TITLE_BEAT_ACTION_LEAD_IN,
  stillAllowsTypography,
} from '@/lib/intelligence/beat-sequence-planner-fallback'
import { applySceneImageAiResultToPrompt } from '@/lib/scene/sceneImageAiPromptApply'
import {
  actionFramingFromStoredPrompt,
  assembleStructuredStillPrompt,
  assignStableLibraryTokens,
  bindLibraryNamesToTokens,
  buildLocationPromptToken,
  buildPropPromptToken,
  dropDuplicateHeadNounMatches,
  formatPairedIdentityLandmarkLines,
  formatStillReferencesLegend,
  formatWardrobeLegendClause,
  isStructuredStillPrompt,
  joinPromptBlocks,
  injectBeforeStyleOrExclusions,
  parseStillPromptSource,
  personBindingsForStillRef,
  resolveLibraryItemPromptMatch,
  actionFramingForLibraryMatch,
  stillActionHasEmptyCast,
  stillRefsFromAttachedImages,
  stillRefsFromNamedLibrary,
  STILL_SECTION_TASK,
  STILL_TASK_CHARACTER_LIKENESS_LOCK_LINE,
  STILL_TASK_PRO_LEAD,
  STYLIZED_STILL_TASK_PRO_LEAD,
  type LibraryItemPromptMatch,
} from '@/lib/imagen/structuredStillPrompt'
import { buildInterleavedReferencePairCaptions } from '@/lib/imagen/interleavedReferencePair'
import { formatImagesAboveBinding } from '@/lib/vision/referenceImageBinding'
import {
  sanitizeBeatStillPrompt,
  sanitizePhotorealNegativeTermsForGemini,
  sanitizePromptForGeminiMultimodal,
} from '@/lib/imagen/sanitizeBeatStillPrompt'
import {
  collectEntityMaskPhrases,
  detectCharactersInText,
  intersectDetectedCharactersWithDirectionText,
  resolveBeatSpeaker,
} from '@/lib/scene/characterDetection'
import { isStoryboardNoCharacterScene } from '@/lib/script/sceneClassification'
import { getSceneBeats, isNarratorBeat, resolveDialogueBeat } from '@/lib/script/beatMigration'
import { NARRATOR_CHARACTER, type BeatKind, type SceneBeat } from '@/lib/script/segmentTypes'
import { DEFAULT_VEO_CLIP_DURATION } from '@/lib/config/modelConfig'
import {
  resolveVisualGender,
  correctPronounsToGender,
  isFemaleGender,
} from '@/lib/character/visualGender'
import {
  buildCharacterHairAnchor,
  buildCharacterHairDescription,
  beatFrameNeedsHairLock,
  beatFrameCandidActionConstraint,
  isExplicitDirectToCameraBeat,
  buildDualReferenceNegativeTerms,
  buildFramingAwareIdentityBlock,
  buildHairCompositionLock,
  buildHairStyleNegativeTerms,
  buildIdentityLockLine,
  buildIdentityReferencePromptLine,
  buildWardrobeReferencePromptLine,
  BEAT_FRAME_ANTI_POSE_NEGATIVE_PROMPT,
  buildWardrobeBindingSummary,
  dualReferencePriorityBlock,
  formatConsistentWardrobeDescription,
  sceneIdentityBindPreamble,
  EXPRESSION_OVERRIDE_INSTRUCTION,
  isWideEstablishingShotType,
  resolveCharacterReferencePair,
} from '@/lib/character/characterReferenceAssembly'
import {
  consolidateBeatCharacterRefsIntoPipBadges,
  cropIdentityReferenceImagesForPro,
  expandLeftoverDiptychSheetsIntoDualSlots,
} from '@/lib/character/composeIdentityWardrobeDiptych'
import {
  persistCombinedCharacterRefUrl,
  uploadCombinedCharacterRef,
  wardrobeExpectedFingerprint,
} from '@/lib/character/combinedCharacterRef'
import {
  overlayLocationScaleOnReferenceImages,
  type OverlayableLocationReference,
} from '@/lib/vision/locationScaleOverlay'
import {
  buildCombinedCharacterConsumptionLine,
  combinedCharacterReferenceInstruction,
  mergeBeatFrameNegativePrompt,
} from '@/lib/character/sceneCharacterHeadshot'
import {
  buildSceneAppearanceContinuityPromptSection,
  formatVisualExpressionCue,
  resolveBeatDirectedEmotion,
  resolveDirectedEmotionForCharacter,
  resolveSceneAppearanceContinuity,
  stripAllCues,
  stripPromptMetaInstructions,
} from '@/lib/scene/performanceCues'
import { applyCastPerformanceToPrompt } from '@/lib/scene/castPerformanceFraming'
import { WARDROBE_TURNAROUND_CONSUMPTION_INSTRUCTION } from '@/lib/character/wardrobeReferencePrompts'
import {
  buildLocationReferencePromptLine,
  isObjectInsertLocationShot,
} from '@/lib/vision/locationReferencePrompts'
import {
  isFaceCloseUpShot,
  resolveEffectiveStillShotType,
  resolveStillShotClass,
} from '@/lib/imagen/stillFramingNormalize'
import { resolveBeatVideoReferences } from '@/lib/vision/resolveBeatVideoReferences'
import {
  expectsUnstatedCast,
  hasCompleteAuthoredBeatDirection,
  plateNamesFromSelection,
  rewriteThinStillBeat,
} from '@/lib/intelligence/shotDirectionPreflight'
import {
  buildBeatBoundContinuity,
  shotDirectionCatalogFromPhase,
} from '@/lib/vision/shotDirectionBatch'
import { buildStillDirectorSceneContext } from '@/lib/intelligence/beat-still-director-fallback'
import { applyBeatsToScene } from '@/lib/script/beatMigration'
import {
  MAX_GEMINI_CHARACTER_PLATES,
  MAX_REFERENCE_IMAGES_PRO,
  buildSubjectCountGuardrail,
  getMaxReferenceImagesForTier,
  buildCharacterReferenceEntries,
  buildLocationReferenceEntry,
  buildPropReferenceEntries,
  buildPropReferenceMappingLines,
  remapReferenceNumbersInPrompt,
  remapLibraryPromptTokens,
  resolveEffectiveImageTier,
  selectReferenceImagesInOrder,
  shouldUseWardrobeDiptychForPro,
  omitWardrobePlatesForFaceCloseUp,
  type VertexImageTier,
} from '@/lib/vision/referenceLimits'
import {
  resolveStoryboardGeneration,
  getPhotorealisticPromptAnchor,
} from '@/lib/storyboard/storyboardQuality'
import { usesFlashDraftTier } from '@/lib/sceneGeneration/animaticImageModel'
import {
  getArtStyleNegativeTerms,
  getArtStylePromptSuffix,
  isPhotorealisticArtStyle,
  resolveProjectArtStyle,
} from '@/lib/vision/artStyle'
import { editImageWithGeminiStudio } from '@/lib/gemini/geminiStudioImageClient'
import {
  buildEndFramePrompt,
  buildStartFramePrompt,
  resolveAlignedStartFramePrompt,
} from '@/lib/scene/deriveSegmentsFromBeats'
import { directClipFrameBookends } from '@/lib/intelligence/clip-frame-bookend-director'
import { resolveBeatClipPrompt } from '@/lib/intelligence/clip-frame-bookend-director-fallback'
import {
  buildPreVisEndFrameEditInstruction,
  buildPreVisStartFrameEditInstruction,
} from '@/lib/vision/framePromptBaseline'
import { buildSceneStagingText } from '@/lib/vision/frameGenerationContext'
import {
  buildBeatArcContext,
  formatBeatArcContextLines,
  type BeatArcContext,
} from '@/lib/vision/beatArcContext'
import {
  directedCastForBeat,
  resolveBeatFrameGenerationContext,
  resolveVerifiedBeatRefsForApi,
  shouldUseExplicitBeatReferences,
} from '@/lib/vision/beatFrameGenerationContext'
import { locationReferenceForGeneration } from '@/lib/vision/locationVersionResolve'
import { resolveImageDeadlineAt } from '@/lib/scene/sceneImageTimeBudget'
import { englishForModelBatch, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import {
  isExpressImageRateLimitError,
  isIdentityRefRateLimitExhausted,
  isTransientExpressImageError,
  resolveExpressImageErrorStatus,
} from '@/lib/sceneGeneration/expressImageErrors'
import {
  isVertexImageAbortedByClient,
  type VertexReferenceImage,
} from '@/lib/vertexai/vertexImageClient'
import { runInSceneImageAdmission } from '@/lib/vertexai/vertexImageGate'
import { evaluateGenerationErrorForApi } from '@/lib/errors/generationErrorServerEvaluator'

export const runtime = 'nodejs'
export const maxDuration = 300  // One still, the blob upload, and the credit charge

/**
 * Wall clock this route may spend generating. The rest of `maxDuration` covers
 * the blob upload, the credit charge, and writing the response, so exceeding
 * this budget is a warning the route can act on rather than a hard kill.
 */
const ROUTE_TIME_BUDGET_MS = maxDuration * 1000 - 20_000

/**
 * Flatten a persisted `BeatDirection` into a compact single-line summary the
 * rules-based prompt path can embed into `fullSceneContext`. Fields left
 * undefined by the LLM are simply omitted.
 */
function formatBeatDirectionForContext(
  direction: SceneBeat['beatDirection'] | undefined
): string {
  if (!direction) return ''
  const segments: string[] = []
  if (direction.shotType) segments.push(`shot ${direction.shotType}`)
  if (direction.cameraAngle) segments.push(`angle ${direction.cameraAngle}`)
  if (direction.cameraMovement) segments.push(direction.cameraMovement)
  if (direction.blocking) segments.push(direction.blocking)
  if (direction.emotion) segments.push(`emotion ${direction.emotion}`)
  if (direction.gaze) segments.push(`gaze ${direction.gaze}`)
  if (direction.keyProps && direction.keyProps.length > 0) {
    segments.push(`props ${direction.keyProps.join(', ')}`)
  }
  if (direction.propInteraction) segments.push(direction.propInteraction)
  if (direction.lightingAccent) segments.push(direction.lightingAccent)
  if (direction.frozenMoment) segments.push(direction.frozenMoment)
  return segments.filter(Boolean).join('; ')
}

function appendSceneImagePromptModifiers(
  basePrompt: string,
  ctx: {
    storyboardQuality: 'draft' | 'final' | undefined
    artStyle?: string
    fullSceneContext: string
    characterReferences: any[]
    isBeatFrame: boolean
    beatDirectedEmotion?: string
    /** Whose face a beat-level expression belongs on, in a multi-subject frame. */
    beatSpeakerName?: string
    beatForEmotion?: { line?: string } | null
    shotType?: string | null
  }
): string {
  let optimizedPrompt = basePrompt.trim()

  const photorealisticAnchor = getPhotorealisticPromptAnchor(
    ctx.storyboardQuality,
    ctx.artStyle
  )
  const alreadyHasPhotoreal =
    /photorealistic|live-action|live action|photographed on real camera/i.test(optimizedPrompt)
  const structured = isStructuredStillPrompt(optimizedPrompt)
  const appendBlock = (block: string) => {
    optimizedPrompt = structured
      ? injectBeforeStyleOrExclusions(optimizedPrompt, block)
      : joinPromptBlocks(optimizedPrompt, block)
  }
  if (photorealisticAnchor && !alreadyHasPhotoreal && !structured) {
    optimizedPrompt = joinPromptBlocks(optimizedPrompt, photorealisticAnchor)
  }

  // Every clause below tells the model something about a person on camera. A
  // beat that frames a prop or an empty room places nobody, and attaching
  // wardrobe, hair and expression direction for absent cast is how an
  // industrial hatch insert acquired two faces and "violent anticipation".
  const characterReferences = ctx.isBeatFrame
    ? ctx.characterReferences.filter((ref: any) => promptPlacesCharacter(optimizedPrompt, ref))
    : ctx.characterReferences
  if (characterReferences.length !== ctx.characterReferences.length) {
    console.log(
      `[Scene Image] Beat composition places ${characterReferences.length} of ${ctx.characterReferences.length} character(s); skipping subject direction for the rest`
    )
  }

  const personTokens = characterReferences
    .map((ref: { promptToken?: string }) => ref.promptToken)
    .filter((token): token is string => !!token)
  const hairCompositionLock = buildHairCompositionLock(ctx.fullSceneContext, personTokens)
  if (hairCompositionLock && !optimizedPrompt.includes('do not pull hair back')) {
    appendBlock(hairCompositionLock)
  }

  if (ctx.isBeatFrame && characterReferences.length > 0) {
    const emotionsByName: Record<string, string> = {}
    const tokensByName: Record<string, string> = {}
    for (const ref of characterReferences) {
      const name = typeof ref.name === 'string' ? ref.name.trim() : ''
      if (!name) continue
      const emotion = typeof ref.directedEmotion === 'string' ? ref.directedEmotion.trim() : ''
      if (emotion) emotionsByName[name] = emotion
      const token = typeof ref.promptToken === 'string' ? ref.promptToken.trim() : ''
      if (token) tokensByName[name] = token
    }
    optimizedPrompt = applyCastPerformanceToPrompt(optimizedPrompt, {
      castNames: characterReferences
        .map((ref: { name?: string }) => ref.name?.trim() ?? '')
        .filter(Boolean),
      emotionsByName,
      tokensByName,
      speakerName: ctx.beatSpeakerName,
      defaultEmotion: ctx.beatDirectedEmotion,
      shotType: ctx.shotType,
    })

    const continuitySection = buildSceneAppearanceContinuityPromptSection(
      characterReferences.map(
        (ref: { name: string; sceneAppearanceContinuity?: string }) => ({
          name: ref.name,
          continuity: ref.sceneAppearanceContinuity || '',
        })
      )
    )
    if (
      continuitySection &&
      !optimizedPrompt.includes('Scene appearance continuity')
    ) {
      appendBlock(continuitySection)
    }
  } else if (
    ctx.beatForEmotion?.line &&
    // Cast the beat narrowed away means the frame holds a prop or a room, not a
    // face, so there is no expression to direct.
    (!ctx.isBeatFrame || ctx.characterReferences.length === 0)
  ) {
    const expressionCue = formatVisualExpressionCue(ctx.beatForEmotion.line)
    if (expressionCue && !optimizedPrompt.includes('Facial expression:')) {
      appendBlock(expressionCue)
    }
  }

  return optimizedPrompt
}

function lookupSubjectOrdinal(
  characterReferences: Array<{ name: string; subjectOrdinal?: number }>,
  characterName?: string
): number | undefined {
  if (!characterName) return undefined
  return characterReferences.find((cr) => cr.name === characterName)?.subjectOrdinal
}

/** Shape `buildIdentityTraitsClause` reads, as the route's character refs carry it. */
type CharacterReferenceForTraits = {
  name?: string
  appearanceDescription?: string | null
  visionDescription?: string | null
  hairStyle?: string
  hairColor?: string
  wardrobeDescription?: string | null
  defaultWardrobe?: string | null
}

/**
 * Report how each subject is bound.
 *
 * When identity/wardrobe images are attached, the legend binds by token only.
 * Restating ethnicity/hair/age in prose is a text-to-image substitute Pro will
 * illustrate instead of the photos. Traits belong on the T2I path, not here.
 */
function logIdentityAnchors(
  stillRefs: Array<{ kind: string; token: string; name: string; identityTraits?: string }>,
  characterReferences: CharacterReferenceForTraits[]
): void {
  for (const ref of stillRefs) {
    if (ref.kind !== 'person') continue
    if (ref.identityTraits) {
      console.log(`[Scene Image] Identity anchor: ${ref.token} (${ref.name}) — ${ref.identityTraits}`)
      continue
    }
    const char = characterReferences.find((cr) => cr.name === ref.name)
    const describedBy = char?.visionDescription || char?.appearanceDescription
    console.log(
      `[Scene Image] Identity bind: ${ref.token} (${ref.name}) — reference image owns identity` +
        `${describedBy ? '; no text substitute' : ' (no stored vision/appearance description)'}.`
    )
  }
}

/**
 * @deprecated Use generateLinkingDescription from promptOptimizer instead
 * Extract VISUAL ANCHORS from appearance description for Imagen API
 * 
 * The model needs key visual differentiators to "latch onto" the reference image.
 * Too generic ("a man") = model ignores specific features
 * Too specific (conflicting details) = model follows text over image
 * 
 * Goal: 3-6 word description with KEY VISUAL ANCHORS (hair, glasses, beard, age)
 * These anchors tell the model WHICH pixels in the reference image are important.
 */
function createVisualAnchorDescription(char: any, index: number): string {
  const description = char.visionDescription || char.appearanceDescription || ''
  const descLower = description.toLowerCase()
  const resolved = resolveVisualGender(char)
  const isFemale =
    resolved.gender != null
      ? isFemaleGender(resolved.gender)
      : descLower.includes('woman') ||
        descLower.includes('female') ||
        descLower.includes('she ')
  
  const anchors: string[] = []
  
  // AGE ANCHOR - critical differentiator
  if (descLower.includes('late 50s') || descLower.includes('early 60s') || descLower.includes('60s')) {
    anchors.push('older')
  } else if (descLower.includes('late 40s') || descLower.includes('50s')) {
    anchors.push('middle-aged')
  } else if (descLower.includes('late 20s') || descLower.includes('early 30s') || descLower.includes('30s')) {
    anchors.push('young')
  }
  
  // HAIR ANCHOR - very distinctive
  if (descLower.includes('curly afro') || descLower.includes('afro')) {
    anchors.push('with curly afro')
  } else if (descLower.includes('salt-and-pepper') && descLower.includes('hair')) {
    anchors.push('with salt-and-pepper hair')
  } else if (descLower.includes('bald')) {
    anchors.push('bald')
  } else if (descLower.includes('grey hair') || descLower.includes('gray hair')) {
    anchors.push('with grey hair')
  } else if (descLower.includes('short') && descLower.includes('cropped')) {
    anchors.push('with short cropped hair')
  }
  
  // BEARD ANCHOR - important for men
  if (!isFemale) {
    if (descLower.includes('salt-and-pepper') && descLower.includes('beard')) {
      anchors.push('grey beard')
    } else if (descLower.includes('full beard')) {
      anchors.push('full beard')
    } else if (descLower.includes('beard')) {
      anchors.push('beard')
    }
  }
  
  // GLASSES ANCHOR - very distinctive
  if (descLower.includes('glasses')) {
    anchors.push('glasses')
  }
  
  // Build the description
  const gender =
    resolved.gender === 'non-binary'
      ? 'person'
      : isFemale
        ? 'woman'
        : 'man'
  let result: string
  
  if (anchors.length === 0) {
    result = `a ${gender}`
  } else if (anchors.length === 1) {
    // "an older man" or "a man with curly afro"
    const anchor = anchors[0]
    if (anchor.startsWith('with') || anchor === 'bald') {
      result = `a ${gender} ${anchor}`
    } else {
      result = `${anchor.startsWith('o') ? 'an' : 'a'} ${anchor} ${gender}`
    }
  } else {
    // Combine anchors: "an older man with grey beard"
    const ageAnchor = anchors.find(a => ['older', 'middle-aged', 'young'].includes(a))
    const otherAnchors = anchors.filter(a => !['older', 'middle-aged', 'young'].includes(a))
    
    if (ageAnchor) {
      const article = ageAnchor.startsWith('o') ? 'an' : 'a'
      result = `${article} ${ageAnchor} ${gender}`
      if (otherAnchors.length > 0) {
        // Join with "and" for readability
        const features = otherAnchors.map(a => a.startsWith('with') ? a.substring(5) : a).join(' and ')
        result += ` with ${features}`
      }
    } else {
      // No age anchor, just combine features
      const features = otherAnchors.map(a => a.startsWith('with') ? a.substring(5) : a).join(' and ')
      result = `a ${gender} with ${features}`
    }
  }
  
  console.log(`[Scene Image] Visual anchor description for ${char.name} (ref ${index}): "${result}"`)
  return result
}

/**
 * Strip emotional descriptors from character descriptions
 * Keeps only physical characteristics, lets scene drive emotions
 */
function stripEmotionalDescriptors(description: string): string {
  // Remove common emotional/expression terms
  const emotionalTerms = [
    // "friendly smile", "warm expression", "wide smile", etc.
    /\b(friendly|warm|cheerful|happy|sad|worried|confident|stern|serious|welcoming|inviting|wide|bright|broad)\s+(smile|expression|demeanor|look|face|grin)\b/gi,
    // "smiling", "frowning", "grinning", "beaming"
    /\b(smiling|frowning|grinning|beaming)\b/gi,
    // "with a happy expression", "with a smile", "and a wide smile"
    /\b(with|and)\s+a\s+(happy|sad|worried|confident|friendly|stern|serious|warm|cheerful|weary|tired|energetic|excited|wide|bright|broad)?\s*(smile|expression|look|demeanor|face|appearance|frown|grin|smirk)\b/gi,
    // "and a smile", ", a smile"
    /[,\s]+(and\s+)?a\s+(smile|frown|grin|smirk)\b/gi,
    // "appears happy", "looks tired"
    /\b(appears|looks|seems)\s+(happy|sad|worried|confident|tired|energetic|friendly|stern|serious|cheerful)\b/gi,
  ]
  
  let cleaned = description
  emotionalTerms.forEach(pattern => {
    cleaned = cleaned.replace(pattern, '')
  })
  
  // Clean up double spaces and punctuation
  cleaned = cleaned.replace(/\s{2,}/g, ' ').replace(/\s+\./g, '.').trim()
  
  return cleaned
}

/**
 * Strip clothing/wardrobe descriptors from character descriptions
 * Prevents conflicts when explicit wardrobe (defaultWardrobe) is set separately
 * Only applied when character has explicit wardrobe to avoid duplicate/conflicting instructions
 */
function stripClothingDescriptors(description: string): string {
  // Remove common clothing/wardrobe patterns
  const clothingTerms = [
    // "wearing a blue suit" patterns
    /\b(wearing|dressed in|clothed in|clad in)\s+(a\s+)?[^,.]+?(suit|shirt|dress|coat|jacket|pants|jeans|trousers|uniform|outfit|attire|clothes|clothing|t-shirt|tee|sweater|hoodie|blazer|tie|blouse|skirt|shorts|vest|cardigan|polo|button-down|oxford)[^,.]*[,.]?/gi,
    // ", in a blue suit," patterns
    /[,\s]+in\s+(a\s+)?[^,.]+?(suit|shirt|dress|coat|jacket|pants|jeans|trousers|uniform|outfit|attire)[^,.]*[,.]?/gi,
    // "with a tie", "with a watch" - wardrobe accessories (not physical features)
    /\bwith\s+(a\s+)?(tie|bow tie|necklace|bracelet|watch|earrings|ring|scarf|hat|cap|glasses|sunglasses|handbag|purse|briefcase)\b/gi,
    // Standalone clothing references at end of description
    /[,\s]+(casual|formal|business|professional|smart|elegant)\s+(attire|clothes|clothing|wear|outfit|look)[,.]?$/gi,
    // "dressed formally", "dressed casually"
    /\bdressed\s+(formally|casually|professionally|elegantly|smartly)\b/gi,
  ]
  
  let cleaned = description
  clothingTerms.forEach(pattern => {
    cleaned = cleaned.replace(pattern, '')
  })
  
  // Clean up double spaces, dangling commas, and punctuation artifacts
  cleaned = cleaned
    .replace(/,\s*,/g, ',')       // double commas
    .replace(/\s+,/g, ',')        // space before comma
    .replace(/,\s*\./g, '.')      // comma before period
    .replace(/\s{2,}/g, ' ')      // multiple spaces
    .replace(/,\s*$/g, '')        // trailing comma
    .replace(/^\s*,/g, '')        // leading comma
    .trim()
  
  return cleaned
}

export async function POST(req: NextRequest) {
  return runInSceneImageAdmission(() => postGenerateImage(req))
}

async function postGenerateImage(req: NextRequest) {
  let userId: string | null = null
  let creditsCharged = 0
  let activeHoldId: string | null = null
  let activeRunId: string | null = null
  let activeRequiredCredits: number = IMAGE_CREDITS.IMAGEN_4
  const routeStart = Date.now()
  /** Nothing downstream of the image call can run if the image itself overruns. */
  const imageDeadlineAt = resolveImageDeadlineAt(routeStart, ROUTE_TIME_BUDGET_MS)
  let logContext: Record<string, unknown> = {}

  try {
    // 1. Authenticate user (normalize email-based NextAuth session IDs to canonical DB UUID)
    const session = await getServerSession(authOptions)
    const rawUserId = session?.user?.id || session?.user?.email || null

    if (!rawUserId) {
      return NextResponse.json(
        { success: false, error: 'Authentication required', code: 'AUTH_REQUIRED' },
        { status: 401 }
      )
    }

    userId = rawUserId
    if (userId.includes('@')) {
      try {
        const resolved = await resolveUserId(userId)
        if (resolved) userId = resolved
      } catch {
        // Keep raw email so downstream CreditService/workspaceAccess can still resolve or auto-create
      }
    }

    const body = await req.json()
    const {
      projectId,
      sceneIndex,
      scenePrompt: enteredScenePrompt,           // Legacy support
      customPrompt: enteredCustomPrompt,          // NEW: From prompt builder
      artStyle: requestedArtStyle,              // NEW: User's art style selection
      shotType,              // NEW: Camera framing
      cameraAngle,           // NEW: Camera angle
      lighting,              // NEW: Lighting selection
      characters,            // NEW: From prompt data object
      selectedCharacters = [], // Legacy support - array or extracted from object
      quality = 'auto',
      personGeneration,       // NEW: Optional personGeneration setting (default: 'allow_adult')
      characterWardrobes = [], // NEW: Scene-level wardrobe overrides - array of { characterId, wardrobeId }
      sceneReferences = [],   // NEW: Scene backdrop references from Reference Library
      objectReferences = [],  // NEW: Prop/object references from Reference Library
      excludeCharacters: excludeCharactersParam = false,  // NEW: Generate scene reference only (no people) for reference library
      locationReferences = [],  // NEW: Location references for environment consistency
      skipObjectAutoDetection = false,  // NEW: Skip auto-detection of objects (for batch mode)
      useAIPrompt = true,  // NEW: Use Gemini intelligence for prompt generation (default: true)
      allowTypography: requestedAllowTypography = false,  // Title/credit beats may render on-screen text
      frameType = 'establishing',  // 'establishing' | 'dialogue' | 'custom' | 'beat'
      dialogueIndex,  // Required when frameType === 'dialogue'
      beatIndex,  // Required when frameType === 'beat' (unless beatId is provided)
      beatId,  // Optional stable beat id when frameType === 'beat'
      customFrameId,  // Required when frameType === 'custom'
      /** In-memory scene snapshot (Express) merged over DB scene at sceneIndex */
      sceneOverride,
      modelTier,
      storyboardQuality,
      /** Express draft beat frames — eligible for the flash image model. */
      animaticDraft = false,
      skipLikenessValidation = false,
      failFastOnRateLimit: requestedFailFastOnRateLimit,
      /** Pre-resolved look from an Express run — skips per-beat re-derivation. */
      lookbook: passedLookbook,
      generationMode = 'default',
      includeWardrobeReferenceImages = true,
      includeWardrobeDiptych = true,
      fromDialog = false,
      negativePrompt,
      thinkingLevel,
      visualSetup,
      talentDirection,
      userDirection: enteredUserDirection,
      wardrobeTextOverrides,
      frameRole = 'start',
      startFrameUrl,
      regenerate = false,
      stillPolicyMode: stillPolicyModeRaw,
      stillGenerationMode: stillGenerationModeRaw,
    } = body

    let artStyle: string | undefined =
      typeof requestedArtStyle === 'string' && requestedArtStyle.trim()
        ? requestedArtStyle.trim()
        : undefined
    const stillGenerationMode = parseStillGenerationMode(
      stillGenerationModeRaw ?? stillPolicyModeRaw
    )
    const stillPolicyMode = stillGenerationMode

    logContext = {
      projectId,
      sceneIndex,
      frameType: frameType ?? 'establishing',
      beatId,
      frameRole: frameRole ?? 'start',
    }

    // Prompt-builder text is typed by the creator in their own language, and
    // everything here becomes an image prompt, so normalize once at the entry.
    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, { projectId })
    const [customPrompt, scenePrompt, userDirection] = await englishForModelBatch(
      [enteredCustomPrompt, enteredScenePrompt, enteredUserDirection],
      storyLocale,
      properNouns
    )

    const resolvedGen = resolveStoryboardGeneration({
      storyboardQuality:
        storyboardQuality === 'final' || storyboardQuality === 'draft'
          ? storyboardQuality
          : undefined,
      legacyImageQuality:
        quality === 'max' || quality === 'auto' ? quality : undefined,
    })
    const effectiveImageSize = resolvedGen.imageSize
    const effectiveImagenQuality = resolvedGen.imagenQuality

    const resolvedModelTier =
      modelTier === 'eco' || modelTier === 'designer' || modelTier === 'director'
        ? modelTier
        : resolvedGen.modelTier
    
    // Client explicitly chose characters (even if empty = no characters wanted); mutable for dialogue frames
    let characterSelectionExplicit = body.characterSelectionExplicit ?? false
    
    const isDialogueFrame = frameType === 'dialogue'
    const isBeatFrame = frameType === 'beat'
    const isCustomFrame = frameType === 'custom'
    // Draft/flash vs Final/pro must be known before character slots are built:
    // Final sends discrete identity + wardrobe plates, never a PiP badge card.
    const useFlashDraftTier = usesFlashDraftTier({
      isBeatFrame,
      resolvedModelTier,
      animaticDraft,
    })
    if (isDialogueFrame && (typeof dialogueIndex !== 'number' || dialogueIndex < 0)) {
      return NextResponse.json(
        { success: false, error: 'dialogueIndex is required when frameType is dialogue' },
        { status: 400 }
      )
    }
    if (
      isBeatFrame &&
      (typeof beatIndex !== 'number' || beatIndex < 0) &&
      !(typeof beatId === 'string' && beatId.trim())
    ) {
      return NextResponse.json(
        { success: false, error: 'beatIndex or beatId is required when frameType is beat' },
        { status: 400 }
      )
    }
    if (isCustomFrame && (!customFrameId || typeof customFrameId !== 'string')) {
      return NextResponse.json(
        { success: false, error: 'customFrameId is required when frameType is custom' },
        { status: 400 }
      )
    }
    
    let overlayShotType = ''
    let effectiveShotType = shotType
    let effectiveCameraAngle = cameraAngle
    let effectiveLighting = lighting
    if (generationMode === 'direct' && visualSetup && typeof visualSetup === 'object') {
      const vs = visualSetup as Record<string, string>
      if (vs.shotType) {
        overlayShotType = vs.shotType
        effectiveShotType = vs.shotType
      }
      if (vs.cameraAngle) effectiveCameraAngle = vs.cameraAngle
      if (vs.lighting) effectiveLighting = vs.lighting
    }
    let dialogueFrameContext = ''
    let beatKindForIntelligence: BeatKind | undefined
    let dialogueResolvedBeat: SceneBeat | undefined
    let dialogueResolvedBeatIndex = -1
    let beatArcContext: BeatArcContext | undefined
    
    let effectiveExcludeCharacters = excludeCharactersParam
    
    // Handle both legacy (selectedCharacters) and new (characters) formats
    // If excludeCharacters is true, ignore all character references for scene environment-only image
    let characterArray = effectiveExcludeCharacters ? [] : (characters || selectedCharacters || [])

    console.log('[Scene Image] Generating scene image')
    console.log('[Scene Image] Selected characters:', characterArray.length)
    console.log('[Scene Image] Raw selectedCharacters:', JSON.stringify(characterArray))

    // Single unified project load for both character and scene data
    let project = null
    let resolvedScene: any = null
    let characterObjects = characterArray
    let projectCharacters: any[] = []

    // Filter out null/undefined values immediately
    const beforeFilterCount = characterArray.length
    characterObjects = characterObjects.filter((c: any) => c != null)
    const afterFilterCount = characterObjects.length

    console.log(`[Scene Image] Filtered ${beforeFilterCount - afterFilterCount} null values`)
    console.log('[Scene Image] DEBUG - selectedCharacters type:', characterObjects[0] ? typeof characterObjects[0] : 'empty array')
    console.log('[Scene Image] DEBUG - selectedCharacters[0]:', characterObjects[0] ? JSON.stringify(characterObjects[0]).substring(0, 200) : 'none')
    console.log('[Scene Image] DEBUG - projectId:', projectId)

    const clientVerifiedBeatRefs =
      body.characterSelectionExplicit === true && skipObjectAutoDetection === true
    const honorExplicitChars = clientVerifiedBeatRefs && characterObjects.length > 0

    let effectiveBeatIndex =
      isBeatFrame && typeof beatIndex === 'number' && beatIndex >= 0 ? beatIndex : -1
    let effectiveCharacterWardrobes = characterWardrobes

    if (projectId) {
      // Self-heal Cloud SQL TLS alert 42 (stale ephemeral client cert on warm isolates)
      // instead of raw sequelize.authenticate(), which fails the whole Scene Image job.
      await ensureDatabaseConnection('scene/generate-image')
      project = await Project.findByPk(projectId, {
        attributes: ['id', 'metadata', 'user_id', 'title', 'status', 'current_step']
      })
      
      if (!project) {
        return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 })
      }

      const projectGlobalArtStyle = resolveProjectArtStyle(project.metadata)
      const hasSeriesArtLock = Boolean(
        project.metadata?.seriesId &&
          projectGlobalArtStyle &&
          projectGlobalArtStyle !== 'photorealistic'
      )
      if (hasSeriesArtLock) {
        artStyle = projectGlobalArtStyle
      } else if (
        !artStyle ||
        (artStyle === 'photorealistic' && projectGlobalArtStyle !== 'photorealistic')
      ) {
        artStyle = projectGlobalArtStyle
      }

      const allCharacters = project.metadata?.visionPhase?.characters || []
      projectCharacters = allCharacters
      const scenesForType = project.metadata?.visionPhase?.script?.script?.scenes || []
      const filmTitleForDetection =
        (project.metadata?.title as string | undefined) || project.title || undefined
      const projectObjectRefsForDetect =
        project.metadata?.visionPhase?.references?.objectReferences || []
      const projectLocationRefsForDetect =
        project.metadata?.visionPhase?.references?.locationReferences || []
      const entityMaskPhrases = collectEntityMaskPhrases({
        objectNames: [
          ...projectObjectRefsForDetect.map((obj: { name?: string }) => obj.name),
          ...(Array.isArray(objectReferences) ? objectReferences.map((obj: { name?: string }) => obj.name) : []),
        ],
        locationNames: [
          ...projectLocationRefsForDetect.map(
            (loc: { location?: string; name?: string; locationDisplay?: string }) =>
              loc.location || loc.locationDisplay || loc.name
          ),
          ...(Array.isArray(locationReferences)
            ? locationReferences.map(
                (loc: { location?: string; name?: string; locationDisplay?: string }) =>
                  loc.location || loc.locationDisplay || loc.name
              )
            : []),
        ],
      })
      const characterDetectOptions = {
        excludeTexts: filmTitleForDetection ? [filmTitleForDetection] : [],
        maskPhrases: entityMaskPhrases,
      }
      if (typeof sceneIndex === 'number') {
        const scenesForResolution = scenesForType
        const dbScene = scenesForResolution[sceneIndex]
        resolvedScene =
          sceneOverride && typeof sceneOverride === 'object'
            ? { ...(dbScene || {}), ...sceneOverride }
            : dbScene
      }

      if (
        effectiveCharacterWardrobes.length === 0 &&
        resolvedScene &&
        Array.isArray(resolvedScene.characterWardrobes)
      ) {
        effectiveCharacterWardrobes = resolvedScene.characterWardrobes
      }

      if (isBeatFrame && resolvedScene) {
        if (typeof beatId === 'string' && beatId.trim()) {
          const beats = getSceneBeats(resolvedScene as Record<string, unknown>)
          const idx = beats.findIndex((b) => b.beatId === beatId.trim())
          if (idx >= 0) effectiveBeatIndex = idx
        }
        if (effectiveBeatIndex < 0) {
          return NextResponse.json(
            { success: false, error: 'Beat not found for beatIndex/beatId' },
            { status: 400 }
          )
        }

        const targetBeatForWardrobes = getSceneBeats(resolvedScene as Record<string, unknown>)[
          effectiveBeatIndex
        ]
        if (
          Array.isArray(targetBeatForWardrobes?.referenceSelection?.characterWardrobes) &&
          targetBeatForWardrobes.referenceSelection.characterWardrobes.length > 0
        ) {
          const explicitClientKeys = new Set(
            (Array.isArray(characterWardrobes) ? characterWardrobes : []).map((cw: any) =>
              String(cw?.characterId || '').trim().toLowerCase()
            )
          )
          const beatWardrobeEntries =
            targetBeatForWardrobes.referenceSelection.characterWardrobes.filter(
              (cw) => !explicitClientKeys.has(String(cw?.characterId || '').trim().toLowerCase())
            )
          if (beatWardrobeEntries.length > 0) {
            const beatKeys = new Set(
              beatWardrobeEntries.map((cw) => String(cw.characterId || '').trim().toLowerCase())
            )
            effectiveCharacterWardrobes = [
              ...(Array.isArray(characterWardrobes) ? characterWardrobes : []),
              ...beatWardrobeEntries,
              ...effectiveCharacterWardrobes.filter(
                (cw: any) =>
                  !explicitClientKeys.has(String(cw?.characterId || '').trim().toLowerCase()) &&
                  !beatKeys.has(String(cw?.characterId || '').trim().toLowerCase())
              ),
            ]
          }
        }

        if (frameRole === 'action-start') {
          const beats = getSceneBeats(resolvedScene as Record<string, unknown>)
          const beat = beats[effectiveBeatIndex]
          if (!beat) {
            return NextResponse.json(
              { success: false, error: 'Beat not found for start frame generation' },
              { status: 400 }
            )
          }
          const resolvedStillUrl =
            (typeof startFrameUrl === 'string' && startFrameUrl.trim()) ||
            beat.storyboardImageUrl?.trim()

          if (resolvedStillUrl) {
            const durationSeconds =
              typeof beat.durationSeconds === 'number' && beat.durationSeconds > 0
                ? beat.durationSeconds
                : DEFAULT_VEO_CLIP_DURATION
            const clipPrompt = resolveBeatClipPrompt(beat, {
              scene: resolvedScene as Record<string, unknown>,
              previousBeat: effectiveBeatIndex > 0 ? beats[effectiveBeatIndex - 1] : null,
            })
            const shotStillPrompt =
              actionFramingFromStoredPrompt(beat.storyboardImagePrompt) ||
              beat.storyboardImagePrompt?.trim() ||
              beat.actionDescription?.trim() ||
              ''
            const userCustomPrompt =
              typeof customPrompt === 'string' && customPrompt.trim()
                ? customPrompt.trim()
                : undefined
            const bookends = userCustomPrompt
              ? null
              : await directClipFrameBookends({
                  clipPrompt,
                  shotStillPrompt,
                  beat,
                  durationSeconds,
                })
            const startPrompt =
              userCustomPrompt ||
              bookends?.startFramePrompt ||
              buildStartFramePrompt(beat, {
                clipPrompt,
                scene: resolvedScene as Record<string, unknown>,
              })
            const baseStartInstruction = buildPreVisStartFrameEditInstruction({
              shotStillPrompt: shotStillPrompt || startPrompt,
              startFramePrompt: startPrompt,
              customPrompt: userCustomPrompt,
            })
            const instruction = !isPhotorealisticArtStyle(artStyle)
              ? `${baseStartInstruction}\n\nGLOBAL ART STYLE LOCK: Preserve the exact rendering medium (${getArtStylePromptSuffix(artStyle)}) of the source frame. Do NOT introduce live-action photorealism.`
              : baseStartInstruction

            const bookendRefs = resolveBeatVideoReferences({
              scene: resolvedScene as Record<string, unknown>,
              beat,
              sceneIndex,
              projectCharacters: allCharacters,
              locationReferences: projectLocationRefsForDetect,
              objectReferences: projectObjectRefsForDetect,
              includeWardrobeDiptych: false,
              includeWardrobeReferenceImages: true,
              filmTitle: filmTitleForDetection,
            })
            const bookendReferenceImages = bookendRefs.labeledRefs
              .filter((r) => Boolean(r.url && r.url.trim() && r.url !== resolvedStillUrl))
              .slice(0, 5)
              .map((r) => ({ imageUrl: r.url, name: r.name }))
            const bookendImageSize: '1K' | '2K' =
              String(effectiveImageSize) === '2K' || String(effectiveImageSize) === '4K' ? '2K' : '1K'

            const startFrameModel =
              resolvedModelTier === 'eco'
                ? resolveDraftGeminiImageModel()
                : resolveDesignerGeminiImageModel()
            const startFrameRes = resolvedModelTier === 'eco' ? '1k' : '2k'
            activeRequiredCredits = IMAGE_CREDITS.FRAME_GENERATION
            const meteredStartFrame = await executeMeteredProviderCall({
              userId: userId!,
              projectId: projectId || null,
              route: '/api/scene/generate-image',
              provider: 'vertex',
              model: startFrameModel,
              operation: 'beat_start_frame',
              quoteInput: {
                kind: 'still',
                model: startFrameModel,
                resolution: startFrameRes,
                imageCount: 1,
              },
              meta: {
                label: 'beat_start_frame',
                sceneIndex,
                beatIndex: effectiveBeatIndex,
                beatId: beat.beatId,
                assetCategory: 'stills',
                isRetake: Boolean(beat.storyboardStartImageUrl),
              },
              execute: async () => {
                const editResult = await editImageWithGeminiStudio({
                  sourceImage: resolvedStillUrl,
                  instruction,
                  referenceImages: bookendReferenceImages.length > 0 ? bookendReferenceImages : undefined,
                  aspectRatio: '16:9',
                  imageSize: bookendImageSize,
                  modelTier: resolvedModelTier,
                  editIntent: 'keyframeStart',
                  segmentDurationSeconds: durationSeconds,
                  negativePrompt: mergeBeatFrameNegativePrompt(
                    !isPhotorealisticArtStyle(artStyle) ? getArtStyleNegativeTerms(artStyle) : undefined
                  ),
                  deadlineAt: imageDeadlineAt,
                  signal: req.signal,
                })

                return await uploadImageToBlob(
                  editResult.imageBase64,
                  `projects/${projectId}/scenes/${sceneIndex}/beats/${beat.beatId || effectiveBeatIndex}-start-${Date.now()}.png`
                )
              },
            })

            return NextResponse.json({
              success: true,
              imageUrl: meteredStartFrame.result,
              prompt: instruction,
              frameType: 'beat',
              frameRole: 'action-start',
              beatIndex: effectiveBeatIndex,
              model: 'vertex-gemini',
              provider: 'vertex-gemini',
              storage: 'vercel-blob',
              creditsCharged: meteredStartFrame.creditsCharged,
            })
          }
        }

        if (frameRole === 'end') {
          const beats = getSceneBeats(resolvedScene as Record<string, unknown>)
          const beat = beats[effectiveBeatIndex]
          if (!beat) {
            return NextResponse.json(
              { success: false, error: 'Beat not found for end frame generation' },
              { status: 400 }
            )
          }
          const resolvedStartUrl =
            (typeof startFrameUrl === 'string' && startFrameUrl.trim()) ||
            beat.storyboardStartImageUrl?.trim() ||
            beat.storyboardImageUrl?.trim()
          if (!resolvedStartUrl) {
            return NextResponse.json(
              { success: false, error: 'Start frame required before generating end frame' },
              { status: 400 }
            )
          }

          const durationSeconds =
            typeof beat.durationSeconds === 'number' && beat.durationSeconds > 0
              ? beat.durationSeconds
              : DEFAULT_VEO_CLIP_DURATION
          const clipPrompt = resolveBeatClipPrompt(beat, {
            scene: resolvedScene as Record<string, unknown>,
            previousBeat: effectiveBeatIndex > 0 ? beats[effectiveBeatIndex - 1] : null,
          })
          const shotStillPrompt =
            actionFramingFromStoredPrompt(beat.storyboardImagePrompt) ||
            beat.storyboardImagePrompt?.trim() ||
            beat.actionDescription?.trim() ||
            ''
          const prevBeat = effectiveBeatIndex > 0 ? beats[effectiveBeatIndex - 1] : null
          const startFrameCopiedFromPreviousShot = Boolean(
            prevBeat &&
              resolvedStartUrl &&
              (resolvedStartUrl === prevBeat.storyboardEndImageUrl?.trim() ||
                resolvedStartUrl === prevBeat.storyboardStartImageUrl?.trim() ||
                resolvedStartUrl === prevBeat.storyboardImageUrl?.trim())
          )
          const userCustomPrompt =
            typeof customPrompt === 'string' && customPrompt.trim()
              ? customPrompt.trim()
              : undefined
          const bookends = userCustomPrompt
            ? null
            : await directClipFrameBookends({
                clipPrompt,
                shotStillPrompt,
                beat,
                durationSeconds,
                startFrameUrl: resolvedStartUrl,
                startFrameCopiedFromPreviousShot,
              })
          const endPrompt =
            userCustomPrompt ||
            bookends?.endFramePrompt ||
            buildEndFramePrompt(beat, {
              clipPrompt,
              scene: resolvedScene as Record<string, unknown>,
            })
          const startPromptForEnd =
            bookends?.startFramePrompt ||
            resolveAlignedStartFramePrompt(beat, {
              clipPrompt,
              scene: resolvedScene as Record<string, unknown>,
            }) ||
            shotStillPrompt ||
            endPrompt
          const beatActionProgression =
            beat.beatDirection?.clipAction?.trim() ||
            beat.actionDescription?.trim() ||
            beat.beatDirection?.blocking?.trim() ||
            undefined
          const beatEmotionShift = beat.beatDirection?.emotion?.trim() || undefined
          const baseEndInstruction = buildPreVisEndFrameEditInstruction({
            startFramePrompt: startPromptForEnd,
            endFramePrompt: endPrompt,
            actionProgression: beatActionProgression,
            emotionShift: beatEmotionShift,
            startFrameCopiedFromPreviousShot,
            durationSeconds,
          })
          const instruction = !isPhotorealisticArtStyle(artStyle)
            ? `${baseEndInstruction}\n\nGLOBAL ART STYLE LOCK: Preserve the exact rendering medium (${getArtStylePromptSuffix(artStyle)}) of the source frame. Do NOT introduce live-action photorealism.`
            : baseEndInstruction

          const bookendRefs = resolveBeatVideoReferences({
            scene: resolvedScene as Record<string, unknown>,
            beat,
            sceneIndex,
            projectCharacters: allCharacters,
            locationReferences: projectLocationRefsForDetect,
            objectReferences: projectObjectRefsForDetect,
            includeWardrobeDiptych: false,
            includeWardrobeReferenceImages: true,
            filmTitle: filmTitleForDetection,
          })
          const bookendReferenceImages = bookendRefs.labeledRefs
            .filter((r) => Boolean(r.url && r.url.trim() && r.url !== resolvedStartUrl))
            .slice(0, 5)
            .map((r) => {
              const cleanName =
                r.characterName?.trim()
                  ? r.role === 'wardrobe'
                    ? `Wardrobe reference for ${r.characterName.trim()} (continuity only)`
                    : `Character identity reference: ${r.characterName.trim()}`
                  : r.locationName?.trim()
                    ? `Location reference: ${r.locationName.trim()}`
                    : r.propName?.trim()
                      ? `Prop reference: ${r.propName.trim()}`
                      : r.name
              return { imageUrl: r.url, name: cleanName }
            })
          const bookendImageSize: '1K' | '2K' =
            String(effectiveImageSize) === '2K' || String(effectiveImageSize) === '4K' ? '2K' : '1K'

          const endFrameModel =
            resolvedModelTier === 'eco'
              ? resolveDraftGeminiImageModel()
              : resolveDesignerGeminiImageModel()
          const endFrameRes = resolvedModelTier === 'eco' ? '1k' : '2k'
          activeRequiredCredits = IMAGE_CREDITS.FRAME_GENERATION
          const meteredEndFrame = await executeMeteredProviderCall({
            userId: userId!,
            projectId: projectId || null,
            route: '/api/scene/generate-image',
            provider: 'vertex',
            model: endFrameModel,
            operation: 'beat_end_frame',
            quoteInput: {
              kind: 'still',
              model: endFrameModel,
              resolution: endFrameRes,
              imageCount: 1,
            },
            meta: { label: 'beat_end_frame', sceneIndex, beatIndex: effectiveBeatIndex },
            execute: async () => {
              const editResult = await editImageWithGeminiStudio({
                sourceImage: resolvedStartUrl,
                instruction,
                referenceImages: bookendReferenceImages.length > 0 ? bookendReferenceImages : undefined,
                aspectRatio: '16:9',
                imageSize: bookendImageSize,
                modelTier: resolvedModelTier,
                editIntent: 'keyframeEnd',
                segmentDurationSeconds: durationSeconds,
                negativePrompt: mergeBeatFrameNegativePrompt(
                  !isPhotorealisticArtStyle(artStyle) ? getArtStyleNegativeTerms(artStyle) : undefined
                ),
                deadlineAt: imageDeadlineAt,
                signal: req.signal,
              })

              return await uploadImageToBlob(
                editResult.imageBase64,
                `projects/${projectId}/scenes/${sceneIndex}/beats/${beat.beatId || effectiveBeatIndex}-end-${Date.now()}.png`
              )
            },
          })

          return NextResponse.json({
            success: true,
            imageUrl: meteredEndFrame.result,
            prompt: instruction,
            frameType: 'beat',
            frameRole: 'end',
            beatIndex: effectiveBeatIndex,
            model: 'vertex-gemini',
            provider: 'vertex-gemini',
            storage: 'vercel-blob',
            creditsCharged: meteredEndFrame.creditsCharged,
          })
        }
      }

      const storyboardNoCharacterScene =
        !!resolvedScene &&
        isStoryboardNoCharacterScene(
          resolvedScene as Record<string, unknown>,
          (sceneIndex ?? 0) + 1,
          scenesForType.length
        )
      if (storyboardNoCharacterScene && !honorExplicitChars) {
        effectiveExcludeCharacters = true
        characterObjects = []
        characterSelectionExplicit = true
        characterArray = []
        console.log('[Scene Image] Title/credits/no-talent scene — excluding character references')
      } else if (storyboardNoCharacterScene) {
        console.log('[Scene Image] Title/no-talent scene but honoring explicit character selection')
      }
      console.log('[Scene Image] DEBUG - characters in project:', allCharacters.length)
      console.log('[Scene Image] DEBUG - characters from DB:', allCharacters.map((c: any) => ({
        name: c.name,
        hasRefImage: !!c.referenceImage,
        refImagePrefix: c.referenceImage ? c.referenceImage.substring(0, 40) : 'none'
      })))
      
      // ALWAYS load characters from database if we have a projectId
      if (characterObjects.length > 0) {
        // If selectedCharacters are IDs (strings), match them
        if (typeof characterObjects[0] === 'string') {
          characterObjects = characterObjects.map((charId: string) => {
            const byId = allCharacters.find((c: any) => c.id === charId)
            if (byId) return byId
            return allCharacters.find((c: any) => c.name === charId)
          }).filter((c: any) => c != null)
          
          console.log('[Scene Image] Loaded character objects by ID:', characterObjects.length)
        } 
        // If selectedCharacters are already objects, reload them from DB
        else if (typeof characterObjects[0] === 'object') {
          characterObjects = characterObjects.map((char: any) => {
            if (!char) return null
            
            // Try ID match first (if ID exists)
            if (char.id) {
              const byId = allCharacters.find((c: any) => c.id === char.id)
              if (byId) return byId
            }
            
            // Fallback to name match
            if (char.name) {
              const byName = allCharacters.find((c: any) => c.name === char.name)
              if (byName) return byName
            }
            
            return null
          }).filter((c: any) => c != null)
          
          console.log('[Scene Image] Reloaded character objects from DB:', characterObjects.length)
        }
      } else if (projectId && typeof sceneIndex === 'number') {
        // Dialogue storyboard frame: select speaking character only (skip narrator)
        if (isDialogueFrame && resolvedScene) {
          characterSelectionExplicit = true
          const dialogueLines = Array.isArray(resolvedScene.dialogue) ? resolvedScene.dialogue : []
          const line = dialogueLines[dialogueIndex!]
          if (line) {
            const speakerName = String(line.character || '').trim()
            const isNarrationLine =
              line.kind === 'narration' ||
              line.characterId === 'narrator' ||
              speakerName.toUpperCase() === NARRATOR_CHARACTER
            if (isNarrationLine) {
              characterObjects = []
              beatKindForIntelligence = 'narration'
            } else if (speakerName && allCharacters.length > 0) {
              const speakerLower = speakerName.toLowerCase()
              const speakerChar = allCharacters.find((c: any) => {
                if (!c?.name) return false
                if (c.type === 'narrator') return false
                const nameLower = c.name.toLowerCase()
                return nameLower === speakerLower || nameLower.includes(speakerLower) || speakerLower.includes(nameLower)
              })
              if (speakerChar) {
                characterObjects = [speakerChar]
                console.log(`[Scene Image] Dialogue frame: selected speaker "${speakerName}"`)
              }
            }
          }
        } else if (isBeatFrame && resolvedScene) {
          if (!clientVerifiedBeatRefs) {
            characterSelectionExplicit = true
          }
          const beats = getSceneBeats(resolvedScene as Record<string, unknown>)
          let beat = beats[effectiveBeatIndex]
          if (
            beat &&
            !skipLikenessValidation &&
            !shouldUseCustomPromptOverride(generationMode, customPrompt) &&
            !hasCompleteAuthoredBeatDirection(beat)
          ) {
            try {
              const autoPreCtx = resolveBeatFrameGenerationContext({
                scene: resolvedScene as Record<string, unknown>,
                beat,
                sceneIndex,
                projectCharacters: allCharacters,
                locationReferences: projectLocationRefsForDetect,
                objectReferences: projectObjectRefsForDetect,
                filmTitle: filmTitleForDetection,
              })
              const rewrittenBeat = await rewriteThinStillBeat({
                beat,
                beats,
                beatIndex: effectiveBeatIndex,
                catalog: shotDirectionCatalogFromPhase(project?.metadata?.visionPhase),
                boundContinuity: buildBeatBoundContinuity({
                  scene: resolvedScene as Record<string, unknown>,
                  beat,
                  sceneIdx: sceneIndex,
                  characters: allCharacters,
                  locationReferences: projectLocationRefsForDetect,
                  objectReferences: projectObjectRefsForDetect,
                }),
                sceneContext: buildStillDirectorSceneContext(
                  resolvedScene as Record<string, unknown>,
                  beats
                ),
                check: {
                  composedText: composeBeatActionFraming(beat),
                  plateNames: plateNamesFromSelection({
                    selectedCharacters: autoPreCtx.characterIds,
                    objectReferences: projectObjectRefsForDetect.filter((o: { id?: string }) =>
                      autoPreCtx.objectRefIds.includes(String(o?.id || ''))
                    ),
                    projectCharacters: allCharacters,
                  }),
                  expectsCast: expectsUnstatedCast({
                    scene: resolvedScene as Record<string, unknown>,
                    beat,
                    sceneNumber:
                      typeof resolvedScene?.sceneNumber === 'number'
                        ? resolvedScene.sceneNumber
                        : sceneIndex + 1,
                    projectCharacters: allCharacters,
                    filmTitle: filmTitleForDetection,
                    objectReferences: projectObjectRefsForDetect,
                    locationReferences: projectLocationRefsForDetect,
                    promptText: composeBeatActionFraming(beat),
                  }),
                },
              })
              if (rewrittenBeat !== beat) {
                beat = rewrittenBeat
                const updatedBeats = beats.map((b, idx) =>
                  idx === effectiveBeatIndex ? rewrittenBeat : b
                )
                resolvedScene = applyBeatsToScene(
                  resolvedScene as Record<string, unknown>,
                  updatedBeats
                )
              }
            } catch (preflightErr) {
              console.warn('[Scene Image] First-take beat preflight rewrite skipped:', preflightErr)
            }
          }
          if (beat) {
            beatKindForIntelligence = beat.kind
            effectiveShotType = resolveEffectiveStillShotType({
              overlayShotType,
              beatShotType: beat.beatDirection?.shotType,
              requestShotType: shotType,
              actionFraming: [
                beat.beatDirection?.frozenMoment,
                beat.actionDescription,
                beat.storyboardImagePrompt,
              ]
                .filter(Boolean)
                .join('. '),
              kindFallback: effectiveShotType,
            })
            // Null when the beat never stated its cast, which is the only case
            // the name-detection and scene-cast fallbacks below are for.
            const directedCast =
              clientVerifiedBeatRefs || (storyboardNoCharacterScene && !honorExplicitChars)
                ? null
                : directedCastForBeat(beat, allCharacters)
            if (storyboardNoCharacterScene && !honorExplicitChars) {
              if (!clientVerifiedBeatRefs) characterObjects = []
              if (beat.kind === 'action') {
                const actionText = beat.actionDescription?.trim() || ''
                const displayAction = actionText || 'Scene action unfolds'
                dialogueFrameContext =
                  `Storyboard silent action frame. No dialogue, no lip-sync. ` +
                  `Abstract/digital composition with NO people. Visual direction: ${displayAction}. `
                effectiveShotType = effectiveShotType || 'medium shot'
              }
            } else if (beat.kind === 'action') {
              const actionText = beat.actionDescription?.trim() || ''
              if (!clientVerifiedBeatRefs) {
                // Beat-scoped only: do not scan full scene.action (other beats' characters leak in)
                const actionContext = [
                  resolvedScene?.heading || '',
                  actionText,
                ].join(' ')
                const detectedChars = detectCharactersInText(actionContext, allCharacters, characterDetectOptions)
                characterObjects = detectedChars
                if (detectedChars.length > 0) {
                  console.log(
                    `[Scene Image] Action beat: detected ${detectedChars.length} character(s) from action text:`,
                    detectedChars.map((c: any) => c.name)
                  )
                }
              }
              const displayAction = actionText || 'Scene action unfolds'
              dialogueFrameContext =
                `Storyboard silent action frame. No dialogue, no lip-sync, no on-screen text. ` +
                `Visual direction: ${displayAction}. `
              effectiveShotType = effectiveShotType || 'medium shot'
            } else if (isNarratorBeat(beat)) {
              if (!clientVerifiedBeatRefs) characterObjects = []
              dialogueFrameContext =
                `Storyboard voiceover backdrop frame. NO narrator on screen, NO talking head, NO lip-sync, NO text or subtitles. ` +
                `Illustrate the silent visual environment, staging, and atmosphere only. `
              effectiveShotType = effectiveShotType || 'wide shot'
            } else if (beat.characterId || beat.character) {
              if (!clientVerifiedBeatRefs) {
                const speakerChar = resolveBeatSpeaker(beat, allCharacters)
                if (speakerChar) characterObjects = [speakerChar]
              }
              const speakerName = (beat.character || '').trim()
              dialogueFrameContext =
                `Storyboard dialogue frame. Focus on ${speakerName || 'the speaker'} mid-conversation with natural expression and no text or speech bubbles. ` +
                'Frame the speaking character prominently — medium close-up or over-the-shoulder — with scene continuity preserved. '
              effectiveShotType = effectiveShotType || 'medium close-up'
            }
            if (directedCast) {
              characterObjects = directedCast
              console.log(
                `[Scene Image] Beat states its cast (${directedCast.length}):`,
                directedCast.map((c: any) => c.name).join(', ') || 'nobody'
              )
            }
            const shouldFillCharacters =
              !directedCast &&
              characterObjects.length === 0 &&
              !effectiveExcludeCharacters &&
              !(storyboardNoCharacterScene && !honorExplicitChars) &&
              !isNarratorBeat(beat) &&
              beat.kind !== 'narration'
            if (shouldFillCharacters) {
              const autoCtx = resolveBeatFrameGenerationContext({
                scene: resolvedScene as Record<string, unknown>,
                beat,
                sceneIndex,
                projectCharacters: allCharacters,
                locationReferences: projectLocationRefsForDetect,
                objectReferences: projectObjectRefsForDetect,
                filmTitle: filmTitleForDetection,
              })
              characterObjects = autoCtx.characterIds
                .map((id) =>
                  allCharacters.find((c: any) => c.id === id || c.name === id)
                )
                .filter((c: any) => c != null)
              if (characterObjects.length > 0) {
                console.log(
                  `[Scene Image] Beat frame filled ${characterObjects.length} character(s) from scene-cast fallback:`,
                  characterObjects.map((c: any) => c.name)
                )
              }
            }
            console.log(`[Scene Image] Beat frame ${effectiveBeatIndex}: kind=${beat.kind}`)
            // Spoken dialogue (`beat.line`) is deliberately excluded: naming an off-screen
            // character in dialogue ("Where is Marcus?") must not attach their face plate.
            const promptUnionText = [
              typeof customPrompt === 'string' ? customPrompt : '',
              beat.actionDescription,
              beat.character,
            ]
              .filter(Boolean)
              .join(' ')
            // Not for a beat that stated its cast. Widening the selection to
            // whoever the prompt text names is half of a loop that confirms
            // itself: the extra reference makes the next prompt name them
            // again, and no step in the circuit ever asks the direction.
            if (
              promptUnionText &&
              !directedCast &&
              !effectiveExcludeCharacters &&
              !(storyboardNoCharacterScene && !honorExplicitChars) &&
              allCharacters.length > 0
            ) {
              const extra = detectCharactersInText(promptUnionText, allCharacters, characterDetectOptions)
              const seen = new Set(
                characterObjects.map((c: any) => String(c?.id || c?.name || '').toLowerCase())
              )
              let added = 0
              for (const extraChar of extra) {
                const key = String(extraChar.id || extraChar.name || '').toLowerCase()
                if (!key || seen.has(key)) continue
                seen.add(key)
                characterObjects.push(extraChar)
                added++
              }
              if (added > 0) {
                console.log(
                  `[Scene Image] Beat prompt named extra character(s); union refs:`,
                  characterObjects.map((c: any) => c.name)
                )
              }
            }
          }
        } else if (characterSelectionExplicit) {
          console.log('[Scene Image] Character selection was explicit (from dialog or no-talent detection) — skipping auto-detect')
          console.log('[Scene Image] Proceeding with 0 characters as intended by user')
        } else {
          console.log('[Scene Image] No characterObjects provided, attempting to auto-detect from scene')
          if (resolvedScene) {
            const scene = resolvedScene
            if (storyboardNoCharacterScene) {
              console.log('[Scene Image] No-talent/title scene — skipping character auto-detection')
              characterObjects = []
              characterSelectionExplicit = true
            } else {
              const sceneText = [
                scene.heading || '',
                scene.action || '',
                scene.visualDescription || '',
                ...(scene.dialogue || []).map((d: any) => d.character || ''),
              ].join(' ')

              const detectedChars = detectCharactersInText(sceneText, allCharacters, characterDetectOptions)

              if (detectedChars.length > 0) {
                characterObjects = detectedChars
                console.log(
                  `[Scene Image] Auto-detected ${detectedChars.length} character(s) from scene:`,
                  detectedChars.map((c: any) => c.name)
                )
              } else {
                console.log(
                  '[Scene Image] No characters detected in scene text, proceeding without character references'
                )
              }
            }
          }
        }
      }
      
      if (
        characterObjects.length > 0 &&
        resolvedScene &&
        !honorExplicitChars &&
        !clientVerifiedBeatRefs
      ) {
        characterObjects = intersectDetectedCharactersWithDirectionText(
          characterObjects,
          buildSceneStagingText(resolvedScene),
          allCharacters,
          characterDetectOptions
        )
      }

      // DEBUG: Log character properties and ensure referenceImage is populated
      if (characterObjects.length > 0) {
        console.log('[Scene Image] DEBUG - First character keys:', Object.keys(characterObjects[0]))
        console.log('[Scene Image] DEBUG - Has referenceImage:', !!characterObjects[0].referenceImage)
        
        // Log all characters' reference image status
        characterObjects.forEach((char: any, idx: number) => {
          console.log(`[Scene Image] Character ${idx + 1} (${char.name}):`, {
            hasReferenceImage: !!char.referenceImage,
            referenceImageUrl: char.referenceImage ? char.referenceImage.substring(0, 50) + '...' : 'none'
          })
        })
        
        // Check for characters missing reference images
        const missingImages = characterObjects.filter((c: any) => !c.referenceImage)
        if (missingImages.length > 0) {
          console.warn(`[Scene Image] WARNING: ${missingImages.length} character(s) missing referenceImage:`, 
            missingImages.map((c: any) => c.name))
          console.warn('[Scene Image] These characters will be included in prompt text only (no visual reference)')
        }
      } else if (projectId) {
        // Even if no characterObjects found, log available characters from project
        console.log('[Scene Image] DEBUG - No characterObjects found, but project has', allCharacters.length, 'characters')
        if (allCharacters.length > 0) {
          allCharacters.forEach((char: any, idx: number) => {
            console.log(`[Scene Image] Available character ${idx + 1}:`, {
              name: char.name,
              hasReferenceImage: !!char.referenceImage
            })
          })
        }
      }
    }

    // Filter for valid characters (we don't need reference images anymore)
    characterObjects = characterObjects.filter((c: any) => c != null)
    console.log('[Scene Image] Valid character objects:', characterObjects.length)
    
    // Load scene data (reuse same project variable)
    let fullSceneContext = scenePrompt || ''
    let sceneData: any = null  // Store scene for hash calculation
    let references: any[] = []  // Store references for hash calculation

    if (project && typeof sceneIndex === 'number') {
      const scene = resolvedScene
      sceneData = scene  // Capture for hash calculation
      references = project.metadata?.visionPhase?.references || []  // Capture references
      
      if (scene) {
        // Dialogue storyboard frame: focus on the speaking character (or backdrop for narration)
        if (isDialogueFrame) {
          const dialogueLines = Array.isArray(scene.dialogue) ? scene.dialogue : []
          const line = dialogueLines[dialogueIndex]
          if (!line) {
            return NextResponse.json(
              { success: false, error: `Dialogue line at index ${dialogueIndex} not found` },
              { status: 400 }
            )
          }
          const speakerName = String(line.character || '').trim()
          const lineText = String(line.line ?? line.text ?? '').trim()
          const isNarrationLine =
            line.kind === 'narration' ||
            line.characterId === 'narrator' ||
            speakerName.toUpperCase() === NARRATOR_CHARACTER

          if (isNarrationLine) {
            beatKindForIntelligence = 'narration'
            characterSelectionExplicit = true
            characterObjects = []
            dialogueFrameContext =
              `Storyboard voiceover backdrop frame. NO narrator on screen, NO talking head, NO lip-sync. ` +
              `Illustrate the visual scene and mood implied by this voiceover` +
              (lineText ? `: "${lineText}"` : '') +
              `. Show environment, subjects, and atmosphere only. `
            effectiveShotType = effectiveShotType || 'wide shot'
          } else {
            beatKindForIntelligence = 'dialogue'
            const voiceDir = line.voiceDirection ? ` (${line.voiceDirection})` : ''
            dialogueFrameContext =
              `Storyboard dialogue frame. Focus on ${speakerName || 'the speaker'} delivering this line${voiceDir}: "${lineText}". ` +
              'Frame the speaking character prominently — medium close-up or over-the-shoulder — with scene continuity preserved. '
            effectiveShotType = effectiveShotType || 'medium close-up'
            effectiveCameraAngle = effectiveCameraAngle || 'eye level'
          }
        } else if (isCustomFrame) {
          const customFrames = Array.isArray(scene.storyboardFrames) ? scene.storyboardFrames : []
          const customFrame = customFrames.find((f: any) => f?.id === customFrameId)
          if (!customFrame) {
            return NextResponse.json(
              { success: false, error: `Custom storyboard frame ${customFrameId} not found` },
              { status: 400 }
            )
          }
          const label = String(customFrame.label || 'Custom storyboard frame').trim()
          const character = String(customFrame.character || '').trim()
          const lineText = String(customFrame.line || '').trim()
          dialogueFrameContext =
            `Storyboard custom frame "${label}". ` +
            (character ? `Feature ${character}${lineText ? ` — "${lineText}"` : ''}. ` : '') +
            'Create a cinematic storyboard cut that fits the scene continuity. '
          if (character && projectCharacters.length > 0) {
            characterSelectionExplicit = true
            const charLower = character.toLowerCase()
            const match = projectCharacters.find((c: any) => {
              if (!c?.name) return false
              const nameLower = c.name.toLowerCase()
              return nameLower === charLower || nameLower.includes(charLower) || charLower.includes(nameLower)
            })
            if (match) characterObjects = [match]
          }
        }

        // PRIORITY 1: Enhanced Scene Direction (customPrompt from PromptBuilder, or sceneDirectionText)
        // PRIORITY 2: Original script components (action + visualDescription)
        const sceneDirectionText = scene.sceneDirectionText || ''
        
        if (shouldUseCustomPromptOverride(generationMode, customPrompt)) {
          fullSceneContext = customPrompt
          console.log('[Scene Image] Using custom prompt from ScenePromptBuilder')
        } else if (isBeatFrame && scene) {
          const beats = getSceneBeats(scene as Record<string, unknown>)
          const beat = beats[effectiveBeatIndex]
          const beatAction = beat?.actionDescription?.trim() || beat?.line?.trim() || ''
          beatArcContext = buildBeatArcContext(
            scene as Record<string, unknown>,
            effectiveBeatIndex,
            beats
          )
          const base = beatAction || scene.action || scene.visualDescription || scene.heading || ''
          const beatDirectionText = formatBeatDirectionForContext(beat?.beatDirection)
          const contextParts = [base]
          if (beatDirectionText) contextParts.push(`Beat direction: ${beatDirectionText}`)
          contextParts.push(...formatBeatArcContextLines(beatArcContext))
          if (beatArcContext.stagingText) {
            contextParts.push(`Scene staging: ${beatArcContext.stagingText}`)
          }
          fullSceneContext = contextParts.filter(Boolean).join('\n\n')
          console.log(
            `[Scene Image] Using beat-primary context for beat frame${
              beatArcContext.movementPosition ? ` (${beatArcContext.movementPosition})` : ''
            }`
          )
        } else if (isDialogueFrame && scene && typeof dialogueIndex === 'number') {
          const resolved = resolveDialogueBeat(scene as Record<string, unknown>, dialogueIndex)
          if (resolved) {
            dialogueResolvedBeat = resolved.beat
            dialogueResolvedBeatIndex = resolved.beatIndex
            const beatAction =
              resolved.beat.actionDescription?.trim() || resolved.beat.line?.trim() || ''
            beatArcContext = buildBeatArcContext(
              scene as Record<string, unknown>,
              resolved.beatIndex
            )
            const base =
              beatAction || scene.action || scene.visualDescription || scene.heading || ''
            const contextParts = [base, ...formatBeatArcContextLines(beatArcContext)]
            if (beatArcContext.stagingText) {
              contextParts.push(`Scene staging: ${beatArcContext.stagingText}`)
            }
            fullSceneContext = contextParts.filter(Boolean).join('\n\n')
            console.log(
              `[Scene Image] Using beat-primary context for dialogue frame${
                beatArcContext.movementPosition ? ` (${beatArcContext.movementPosition})` : ''
              }`
            )
          } else if (sceneDirectionText && sceneDirectionText.trim()) {
            fullSceneContext = sceneDirectionText.trim()
            const scriptExtra =
              scene.action &&
              scene.visualDescription &&
              scene.action !== scene.visualDescription
                ? `${scene.action} ${scene.visualDescription}`
                : scene.action || scene.visualDescription || ''
            const extraTrimmed = String(scriptExtra || '').trim()
            if (extraTrimmed && !fullSceneContext.includes(extraTrimmed)) {
              fullSceneContext = `${fullSceneContext}\n\n${extraTrimmed}`
            }
            console.log('[Scene Image] Using enhanced Scene Direction as base context')
          } else {
            fullSceneContext = scene.action || scene.visualDescription || scene.heading || ''
            if (
              scene.action &&
              scene.visualDescription &&
              scene.action !== scene.visualDescription
            ) {
              fullSceneContext = `${scene.action} ${scene.visualDescription}`
            }
            console.log(
              '[Scene Image] Using original script components (action/visualDescription)'
            )
          }
        } else if (sceneDirectionText && sceneDirectionText.trim()) {
          fullSceneContext = sceneDirectionText.trim()
          const scriptExtra =
            scene.action &&
            scene.visualDescription &&
            scene.action !== scene.visualDescription
              ? `${scene.action} ${scene.visualDescription}`
              : scene.action || scene.visualDescription || ''
          const extraTrimmed = String(scriptExtra || '').trim()
          if (
            extraTrimmed &&
            !fullSceneContext.includes(extraTrimmed)
          ) {
            fullSceneContext = `${fullSceneContext}\n\n${extraTrimmed}`
          }
          console.log('[Scene Image] Using enhanced Scene Direction as base context')
        } else if (scenePrompt && scenePrompt.trim()) {
          fullSceneContext = scenePrompt
          console.log('[Scene Image] Using explicitly provided scenePrompt')
        } else {
          // Fallback to original script components
          // Prefer action (detailed) over visualDescription (camera-focused)
          fullSceneContext = scene.action || scene.visualDescription || scene.heading || ''

          // If both action and visualDescription exist and are different, combine them
          if (scene.action && scene.visualDescription && scene.action !== scene.visualDescription) {
            fullSceneContext = `${scene.action} ${scene.visualDescription}`
          }
          console.log('[Scene Image] Using original script components (action/visualDescription)')
        }
        
        if (dialogueFrameContext && !shouldUseCustomPromptOverride(generationMode, customPrompt)) {
          fullSceneContext = `${dialogueFrameContext}${fullSceneContext}`
        }

        fullSceneContext = stripPromptMetaInstructions(fullSceneContext)
        
        console.log('[Scene Image] Scene context established:', {
          hasVisualDescription: !!scene.visualDescription,
          hasAction: !!scene.action,
          hasSceneDirection: !!(scene.sceneDirection || scene.detailedDirection || sceneDirectionText),
          hasCustomPrompt: !!customPrompt,
          contextLength: fullSceneContext.length,
          sceneIndex: sceneIndex
        })
      }
    }
    
    // Initialize variables to hold selected references
    let detectedObjectReferences = objectReferences || []
    let matchedLocationReference: any = locationReferences.length > 0 ? locationReferences[0] : null

    if (
      isBeatFrame &&
      body.characterSelectionExplicit === true &&
      skipObjectAutoDetection === true
    ) {
      console.log('[Scene Image] Beat frame using client-verified references', {
        characters: characterObjects.map((c: any) => c?.name).filter(Boolean),
        location: matchedLocationReference?.location || matchedLocationReference?.name,
        objects: detectedObjectReferences.map((o: any) => o?.name).filter(Boolean),
      })
    }
    
    // Fetch available project references for the AI to choose from
    const projectObjectRefs = project?.metadata?.visionPhase?.references?.objectReferences || []
    const projectLocationRefs = project?.metadata?.visionPhase?.references?.locationReferences || []

    if (isBeatFrame && !matchedLocationReference && resolvedScene) {
      const beatsForLocation = getSceneBeats(resolvedScene as Record<string, unknown>)
      const beatForLocation = beatsForLocation[effectiveBeatIndex]
      if (beatForLocation) {
        const pickLocation = (locationRefId?: string | null, versionId?: string | null) => {
          if (!locationRefId) return null
          const loc = projectLocationRefs.find(
            (candidate: { id?: string }) => candidate.id === locationRefId
          )
          if (!loc) return null
          const mapped = locationReferenceForGeneration(loc, versionId)
          return mapped.imageUrl ? mapped : null
        }

        if (shouldUseExplicitBeatReferences(beatForLocation)) {
          matchedLocationReference = pickLocation(
            beatForLocation.referenceSelection.locationRefId,
            beatForLocation.referenceSelection.locationVersionId
          )
        }

        if (!matchedLocationReference) {
          const autoCtx = resolveBeatFrameGenerationContext({
            scene: resolvedScene as Record<string, unknown>,
            beat: beatForLocation,
            sceneIndex,
            projectCharacters,
            locationReferences: projectLocationRefs,
            objectReferences: projectObjectRefs,
          })
          matchedLocationReference = pickLocation(autoCtx.locationRefId, autoCtx.locationVersionId)
          if (matchedLocationReference) {
            console.log('[Scene Image] Beat frame auto-selected location from scene assignment:', {
              location: matchedLocationReference.location,
              confidence: autoCtx.locationMatchConfidence,
              versionId: autoCtx.locationVersionId,
              sceneIndex,
            })
          }
        }

        if (detectedObjectReferences.length === 0 && !skipObjectAutoDetection) {
          const hydrated = resolveVerifiedBeatRefsForApi({
            beat: beatForLocation,
            scene: resolvedScene as Record<string, unknown>,
            sceneIndex,
            projectCharacters,
            locationReferences: projectLocationRefs,
            objectReferences: projectObjectRefs,
          })
          if (hydrated.objectReferences.length > 0) {
            detectedObjectReferences = hydrated.objectReferences
            console.log(
              `[Scene Image] Beat frame hydrated ${hydrated.objectReferences.length} object reference(s) from beat selection`
            )
          }
        }
      }
    }

    // We pass all available references to the AI, and let it filter them.
    // If the user manually provided references (objectReferences or locationReferences), we bypass auto-detection for those categories.
    const autoDetectObjects = detectedObjectReferences.length === 0 && !skipObjectAutoDetection
    let autoDetectLocations = !matchedLocationReference
    
    // Intercept verified @handle tokens (e.g. @me, @cohost) from Shared Continuity Library
    // before still generation so creators don't have to manually attach reference files.
    const combinedStillHandleText = [customPrompt, scenePrompt, fullSceneContext]
      .filter(Boolean)
      .join('\n')
    if (extractAvatarHandlesFromText(combinedStillHandleText).length > 0) {
      try {
        const handleCandidates = await loadSharedAvatarHandleCandidates({
          userId,
          projectCharacters: projectCharacters as Array<Record<string, unknown>>,
        })
        const resolved = resolveAvatarHandlesInPrompt({
          prompt: combinedStillHandleText,
          candidates: handleCandidates,
          separateScoreActive: false,
        })
        if (resolved.resolvedHandles.length > 0) {
          for (const entry of resolved.resolvedHandles) {
            const existsInObjs = characterObjects.some(
              (c: any) =>
                String(c?.id || '') === entry.characterId ||
                String(c?.name || '').toLowerCase() === entry.displayName.toLowerCase()
            )
            const frontPlate =
              entry.attachedPlates.find((p) => p.angle === 'front_0')?.url ||
              entry.attachedPlates[0]?.url
            const wardrobePlate = entry.wardrobeOverrideDropped
              ? undefined
              : entry.attachedPlates.find((p) => p.angle === 'full_body_wardrobe')?.url
            if (!existsInObjs && frontPlate) {
              characterObjects.push({
                id: entry.characterId,
                name: entry.displayName,
                avatarHandle: entry.handle,
                referenceImage: frontPlate,
                ...(wardrobePlate ? { fullBodyUrl: wardrobePlate } : {}),
              })
            }
            if (fullSceneContext) {
              const handleRe = new RegExp(`(?<![a-z0-9_.])${entry.handle}\\b`, 'gi')
              fullSceneContext = fullSceneContext.replace(handleRe, entry.displayName)
            }
          }
          console.log(
            '[AvatarHandleResolver][StillImage] Resolved @handles:',
            JSON.stringify(resolved.auditLog)
          )
        }
      } catch (handleErr) {
        console.warn('[AvatarHandleResolver][StillImage] Resolution skipped:', handleErr)
      }
    }

    // Build character references using visionDescription (preferred) or fallback descriptions
    // IMPORTANT: referenceId is ONLY assigned to characters with GCS images
    // This ensures the [1], [2] markers in the prompt match the API's referenceImages array
    let gcsRefIndex = 0
    let subjectOrdinalCounter = 0
    const beatForEmotion =
      isBeatFrame && sceneData
        ? getSceneBeats(sceneData as Record<string, unknown>)[effectiveBeatIndex]
        : isDialogueFrame && dialogueResolvedBeat
          ? dialogueResolvedBeat
          : undefined
    const allowTypography = stillAllowsTypography({
      allowTypography: requestedAllowTypography,
      beatRole: beatForEmotion?.beatRole,
      overlayText: beatForEmotion?.overlayText,
    })
    const projectCharactersForBeat = projectCharacters
    const beatSpeakerName =
      beatForEmotion?.character?.trim() ||
      (beatForEmotion ? resolveBeatSpeaker(beatForEmotion, projectCharactersForBeat)?.name : undefined)
    const beatDirectedEmotion = beatForEmotion
      ? resolveBeatDirectedEmotion({
          beatLine: beatForEmotion.line,
          beatAction: beatForEmotion.actionDescription,
          beatDirectionEmotion: beatForEmotion.beatDirection?.emotion,
          voiceDirection: beatForEmotion.voiceDirection,
        })
      : ''

    if (beatSpeakerName && fullSceneContext) {
      const speakerChar = characterObjects.find((c: any) => {
        const name = (c?.name || '').toLowerCase()
        const speaker = beatSpeakerName.toLowerCase()
        return name === speaker || name.includes(speaker) || speaker.includes(name)
      })
      if (speakerChar) {
        const resolved = resolveVisualGender(speakerChar)
        if (resolved.isAuthoritative && resolved.gender) {
          fullSceneContext = correctPronounsToGender(fullSceneContext, resolved.gender, {
            characterName: speakerChar.name,
          })
        }
      }
    }

    const beatActionFramingPreview = beatForEmotion
      ? composeBeatActionFraming(beatForEmotion)
      : undefined
    const isBeatCloseUpFraming =
      isBeatFrame &&
      isFaceCloseUpShot(
        resolveStillShotClass(
          effectiveShotType,
          beatActionFramingPreview
        ).shotHint || effectiveShotType
      )
    const discreteCharacterPlateCount = characterObjects.reduce((count: number, char: any) => {
      const discretePair = resolveCharacterReferencePair({
        character: char,
        scene: sceneData as Record<string, unknown>,
        sceneIndex,
        characterWardrobes: effectiveCharacterWardrobes,
        includeWardrobeReferenceImages,
        includeWardrobeDiptych: false,
      })
      if (discretePair.identityUrl) {
        return (
          count +
          (discretePair.wardrobeUrl || discretePair.wardrobeDiptychUrl ? 2 : 1)
        )
      }
      return count + (discretePair.wardrobeUrl ? 1 : 0)
    }, 0)
    const beatPropMatchCorpus = isBeatFrame
      ? [
          beatActionFramingPreview,
          beatForEmotion?.actionDescription,
          ...(beatForEmotion?.beatDirection?.keyProps ?? []),
        ]
          .filter(Boolean)
          .join('\n')
      : ''
    const discretePropPlateCount = detectedObjectReferences.filter((obj: any) => {
      if (!obj?.imageUrl) return false
      if (!isBeatFrame || skipObjectAutoDetection) return true
      return resolveLibraryItemPromptMatch(beatPropMatchCorpus, obj).matched
    }).length
    const discreteLocationPlateCount =
      matchedLocationReference?.imageUrl ||
      (!isBeatFrame && autoDetectLocations && projectLocationRefs.length > 0)
        ? 1
        : 0
    const discretePlateCount =
      discreteCharacterPlateCount + discretePropPlateCount + discreteLocationPlateCount
    const effectiveIncludeWardrobeDiptych = shouldUseWardrobeDiptychForPro({
      includeWardrobeDiptych: Boolean(includeWardrobeDiptych),
      isBeatCloseUpFraming,
      useFlashDraftTier,
      discretePlateCount,
      discreteCharacterPlateCount,
      maxProPlates: MAX_REFERENCE_IMAGES_PRO,
      maxCharacterPlates: MAX_GEMINI_CHARACTER_PLATES,
    })

    const beatFrameHairLockNeeded =
      isBeatFrame && beatFrameNeedsHairLock(fullSceneContext, effectiveShotType)
    let characterReferences = characterObjects.map((char: any, idx: number) => {
      const resolvedGender = resolveVisualGender(char)
      // Prefer Gemini Vision description over manual description
      const rawDescription = char.visionDescription || char.appearanceDescription || 
        `${char.ethnicity || ''} ${char.subject || 'person'}`.trim()
      
      // Strip emotional descriptors - let scene drive emotions
      let description = stripEmotionalDescriptors(rawDescription)
      if (resolvedGender.isAuthoritative && resolvedGender.gender) {
        description = correctPronounsToGender(description, resolvedGender.gender, {
          characterName: char.name,
        })
      }
      
      // Determine wardrobe for this character in this scene
      // Check for scene-level wardrobe override first
      let effectiveWardrobe = char.defaultWardrobe
      let effectiveAccessories = char.wardrobeAccessories
      
      const charId = char.id || char.name // Some characters may use name as ID
      const sceneWardrobeOverride = effectiveCharacterWardrobes.find(
        (cw: { characterId: string; wardrobeId: string }) => cw.characterId === charId
      )
      
      if (sceneWardrobeOverride && char.wardrobes && Array.isArray(char.wardrobes)) {
        // Find the specific wardrobe in the character's collection
        const selectedWardrobe = char.wardrobes.find(
          (w: { id: string; description: string; accessories?: string }) => w.id === sceneWardrobeOverride.wardrobeId
        )
        if (selectedWardrobe) {
          effectiveWardrobe = selectedWardrobe.description
          effectiveAccessories = selectedWardrobe.accessories
          console.log(`[Scene Image] Using scene-level wardrobe override for ${char.name}: "${selectedWardrobe.name}"`)
        }
      } else if (!sceneWardrobeOverride && char.wardrobes && Array.isArray(char.wardrobes) && char.wardrobes.length > 0) {
        // Auto-lookup: find wardrobe by scene number when no explicit override
        const sceneNum = sceneIndex !== undefined ? sceneIndex + 1 : undefined
        let foundSceneMatch = false
        if (sceneNum) {
          const matchedWardrobe = char.wardrobes.find(
            (w: { sceneNumbers?: number[]; description: string; accessories?: string; name?: string }) =>
              w.sceneNumbers && w.sceneNumbers.includes(sceneNum)
          )
          if (matchedWardrobe) {
            effectiveWardrobe = matchedWardrobe.description
            effectiveAccessories = matchedWardrobe.accessories
            foundSceneMatch = true
            console.log(`[Scene Image] Auto-matched wardrobe for ${char.name} in scene ${sceneNum}: "${matchedWardrobe.name}"`)
          }
        }
        
        // Fallback to the first wardrobe in the collection — richer text than the
        // legacy defaultWardrobe string, without a global isDefault flag.
        if (!foundSceneMatch) {
          const firstWardrobe = char.wardrobes[0] as
            | { description?: string; accessories?: string; name?: string }
            | undefined
          if (firstWardrobe && firstWardrobe.description) {
            effectiveWardrobe = firstWardrobe.description
            effectiveAccessories = firstWardrobe.accessories
            console.log(`[Scene Image] Using first wardrobe from collection for ${char.name}: "${firstWardrobe.name}" (description: ${firstWardrobe.description.substring(0, 60)}...)`)
          }
        }
      }

      const wardrobeOverrides = body.wardrobeTextOverrides as Record<string, string> | undefined
      if (wardrobeOverrides && char.name && wardrobeOverrides[char.name]?.trim()) {
        effectiveWardrobe = wardrobeOverrides[char.name].trim()
        console.log(`[Scene Image] Using wardrobe text override for ${char.name}`)
      }
      
      // Strip clothing descriptors if explicit wardrobe is set to prevent conflicts
      // Example: visionDescription says "wearing a blue suit" but defaultWardrobe says "casual jeans and t-shirt"
      if (effectiveWardrobe) {
        const originalDescription = description
        description = stripClothingDescriptors(description)
        if (description !== originalDescription) {
          console.log(`[Scene Image] Stripped clothing from description for ${char.name} (explicit wardrobe: "${effectiveWardrobe}")`)
          console.log(`[Scene Image]   Original: "${originalDescription}"`)
          console.log(`[Scene Image]   Cleaned:  "${description}"`)
        }
      }
      
      // Identity + wardrobe references — prefer single-slot composite card (wardrobe + inset headshot)
      const refPair = resolveCharacterReferencePair({
        character: char,
        scene: sceneData as Record<string, unknown>,
        sceneIndex,
        characterWardrobes: effectiveCharacterWardrobes,
        includeWardrobeReferenceImages,
        includeWardrobeDiptych: effectiveIncludeWardrobeDiptych,
      })
      const hasExplicitTextOverride = Boolean(
        wardrobeOverrides && char.name && wardrobeOverrides[char.name]?.trim()
      )
      if (!hasExplicitTextOverride && refPair.resolvedWardrobe?.description?.trim()) {
        effectiveWardrobe = refPair.resolvedWardrobe.description.trim()
        if (refPair.resolvedWardrobe.accessories !== undefined) {
          effectiveAccessories = refPair.resolvedWardrobe.accessories
        }
      }
      const hasWardrobeDiptych = refPair.hasWardrobeDiptych
      const wardrobeDiptychUrl = refPair.wardrobeDiptychUrl
      const identitySlotUrl = hasWardrobeDiptych ? undefined : refPair.identityUrl
      const identityImageUrl = refPair.identityUrl
      const wardrobeImageUrl = includeWardrobeReferenceImages ? refPair.wardrobeUrl : undefined
      const hasDualReferences = refPair.hasDualReferences
      const hasWardrobeOnlyReference = refPair.hasWardrobeOnlyReference
      const hasWardrobeReference = !!(wardrobeImageUrl || hasWardrobeDiptych)
      const hasCostumeReference = hasWardrobeReference
      const isStoredPip = refPair.hasStoredCombinedCharacterRef

      if (hasDualReferences) {
        console.log(
          `[Scene Image] ✓ Dual references for ${char.name}: identity portrait + wardrobe turnaround`
        )
      } else if (hasWardrobeDiptych && !isStoredPip) {
        console.log(
          `[Scene Image] ✓ Leftover wardrobe sheet for ${char.name} will be split into identity + wardrobe slots`
        )
      } else if (hasWardrobeOnlyReference) {
        console.log(
          `[Scene Image] ✓ Wardrobe-only reference for ${char.name} (no identity portrait)`
        )
      }

      console.log(`[Scene Image] Using ${char.visionDescription ? 'Gemini Vision' : 'manual'} description for ${char.name}`)
      
      // Extract age and add explicit age clause only when there is no portrait
      // to bind. Age in prose is a T2I substitute Pro will paint instead of the photo.
      const ageMatch = description.match(/\b(late\s*)?(\d{1,2})s?\b/i)
      const ageClause =
        identityImageUrl || wardrobeDiptychUrl
          ? ''
          : ageMatch
            ? ` Exact age: ${ageMatch[0]}.`
            : ''
      
      // Extract key physical features to emphasize in prompt
      const keyFeatures: string[] = []
      
      // Prioritize key features: hairStyle (especially "Bald"), keyFeature, hairColor
      if (char.hairStyle) {
        if (char.hairStyle.toLowerCase() === 'bald') {
          keyFeatures.push('bald head')
        } else if (char.hairColor && char.hairStyle) {
          keyFeatures.push(`${char.hairColor} ${char.hairStyle} hair`)
        } else {
          keyFeatures.push(`${char.hairStyle} hair`)
        }
      }
      
      if (char.keyFeature) {
        keyFeatures.push(char.keyFeature)
      }
      
      const ethnicityFeature = ethnicityKeyFeature(char.ethnicity, {
        referenceImage: char.referenceImage,
        identityReferenceId: char.identityReferenceId,
        hasReferenceImage: Boolean(char.referenceImage || char.identityReferenceId),
      })
      if (
        ethnicityFeature &&
        !keyFeatures.some((f) => f.toLowerCase().includes(ethnicityFeature.toLowerCase()))
      ) {
        keyFeatures.push(ethnicityFeature)
      }

      if (keyFeatures.length === 0) {
        const visionLandmarks = buildIdentityTraitsClause({
          visionDescription: char.visionDescription,
          appearanceDescription: char.appearanceDescription,
          hairStyle: char.hairStyle,
          hairColor: char.hairColor,
          gender: resolvedGender.gender,
        })
        if (visionLandmarks) {
          keyFeatures.push(
            ...visionLandmarks
              .split(',')
              .map((part: string) => part.trim())
              .filter(Boolean)
          )
        }
      }

      console.log(`[Scene Image] Extracted key features for ${char.name}:`, keyFeatures)

      const appearanceSource =
        char.appearanceDescription || char.visionDescription || char.description || ''
      const rawHairAnchor = buildCharacterHairAnchor({
        hairStyle: char.hairStyle,
        hairColor: char.hairColor,
        appearanceDescription: appearanceSource,
        visionDescription: char.visionDescription,
      })
      const hasIdentityReferenceImage = !!(identityImageUrl || wardrobeDiptychUrl)
      const hairAnchor =
        hasIdentityReferenceImage && !beatFrameHairLockNeeded
          ? undefined
          : rawHairAnchor || undefined
      const hairDescription =
        buildCharacterHairDescription(char) ??
        (hairAnchor ? hairAnchor.replace(/ matching identity reference$/i, '') : undefined)

      // When a costume reference image exists, do not write the outfit in prose —
      // Pro will illustrate the paragraph instead of the photo. Bind to the
      // wardrobe slot; dual-ref consumption already says "outfit shown in their
      // wardrobe reference."
      let wardrobeDescription = ''
      if (effectiveWardrobe && !hasCostumeReference) {
        wardrobeDescription = `, wearing ${effectiveWardrobe}`
        if (effectiveAccessories) {
          wardrobeDescription += `, ${effectiveAccessories}`
        }
        console.log(`[Scene Image] ${char.name} wardrobe: ${wardrobeDescription}`)
      }

      const identityReferenceId = identitySlotUrl ? ++gcsRefIndex : undefined
      const diptychReferenceId = wardrobeDiptychUrl ? ++gcsRefIndex : undefined
      const wardrobeReferenceId = wardrobeImageUrl ? ++gcsRefIndex : undefined
      const hasReferenceImage = !!(diptychReferenceId || identityReferenceId || wardrobeReferenceId)
      const referenceId = diptychReferenceId ?? identityReferenceId ?? wardrobeReferenceId
      
      // subjectTextDescription: metadata for structured API reference payload (not repeated in scene prompt)
      // promptToken: reference-first binding for all prompt text — "person [N]" only when identity ref exists
      let subjectTextDescription: string | undefined
      if (diptychReferenceId || identityReferenceId) {
        subjectTextDescription = char.name || 'person'
      } else if (hasReferenceImage && appearanceSource) {
        subjectTextDescription =
          extractDemographicAnchor(appearanceSource, resolvedGender.gender) ||
          createVisualAnchorDescription(char, referenceId ?? idx + 1)
        console.log(
          `[Scene Image] ${char.name} subjectDescription: "${subjectTextDescription}"`
        )
      } else if (hasReferenceImage) {
        subjectTextDescription = createVisualAnchorDescription(char, referenceId ?? idx + 1)
        console.log(
          `[Scene Image] ${char.name} subjectDescription (visual anchor): "${subjectTextDescription}"`
        )
      }
      
      const linkingRefId =
        diptychReferenceId ??
        identityReferenceId ??
        (hasWardrobeOnlyReference ? wardrobeReferenceId : undefined)
      const hasSubjectReference = !!linkingRefId
      const subjectOrdinal = hasSubjectReference ? ++subjectOrdinalCounter : undefined
      const promptToken =
        subjectOrdinal != null ? buildIdentityPromptToken(subjectOrdinal) : undefined
      const linkingDescription = promptToken
      
      if (hasReferenceImage) {
        console.log(
          `[Scene Image] ${char.name} diptychRef: ${diptychReferenceId ?? 'none'}, identityRef: ${identityReferenceId ?? 'none'}, wardrobeRef: ${wardrobeReferenceId ?? 'none'}`
        )
        console.log(`[Scene Image] ${char.name} promptToken (for prompt): "${promptToken}"`)
        console.log(`[Scene Image] ${char.name} subjectDescription (for API): "${subjectTextDescription}"`)
      } else {
        console.log(`[Scene Image] ${char.name} has no reference image, will use text description only`)
      }
      
      return {
        referenceId,
        diptychReferenceId,
        identityReferenceId,
        wardrobeReferenceId,
        name: char.name,
        description: `${description}${ageClause}${wardrobeDescription}`,
        imageUrl: wardrobeDiptychUrl ?? identityImageUrl ?? wardrobeImageUrl,
        wardrobeDiptychImageUrl: wardrobeDiptychUrl,
        identityImageUrl,
        wardrobeImageUrl,
        ethnicity: char.ethnicity,
        keyFeatures: keyFeatures.length > 0 ? keyFeatures : undefined,
        hairDescription,
        hairAnchor,
        hairStyle: char.hairStyle,
        hairColor: char.hairColor,
        height: char.height,
        defaultWardrobe: hasWardrobeReference ? undefined : effectiveWardrobe,
        wardrobeAccessories: hasWardrobeReference ? undefined : effectiveAccessories,
        wardrobeDescription:
          formatConsistentWardrobeDescription(refPair.resolvedWardrobe, {
            defaultWardrobe: effectiveWardrobe,
            wardrobeAccessories: effectiveAccessories,
          }) ?? effectiveWardrobe,
        hasCostumeReference,
        hasWardrobeDiptych,
        hasDualReferences,
        hasWardrobeOnlyReference,
        isStoredPip,
        characterId: charId,
        wardrobeId: refPair.resolvedWardrobe?.id,
        resolvedWardrobe: refPair.resolvedWardrobe,
        subjectOrdinal,
        linkingDescription,
        promptToken,
        subjectTextDescription,
        appearanceDescription: char.appearanceDescription || char.visionDescription,
        visionDescription: char.visionDescription,
        appearanceNotes: refPair.resolvedWardrobe?.appearanceNotes,
        sceneAppearanceContinuity: resolveSceneAppearanceContinuity(
          refPair.resolvedWardrobe?.appearanceNotes
        ),
        directedEmotion: resolveDirectedEmotionForCharacter({
          characterName: char.name,
          beatSpeaker: beatSpeakerName,
          beatLine: beatForEmotion?.line,
          beatAction: beatForEmotion?.actionDescription,
          appearanceNotes: refPair.resolvedWardrobe?.appearanceNotes,
          voiceDirection: beatForEmotion?.voiceDirection,
        }),
        gender: resolvedGender.gender,
        genderSource: resolvedGender.source,
      }
    })

    if (
      effectiveIncludeWardrobeDiptych &&
      !isBeatCloseUpFraming &&
      characterReferences.some(
        (ref: any) => ref.hasDualReferences || ref.hasWardrobeDiptych || ref.isStoredPip
      )
    ) {
      characterReferences = await consolidateBeatCharacterRefsIntoPipBadges(characterReferences, {
        persistCombined: async ({ ref, composite }) => {
          const r = ref as {
            characterId?: string
            wardrobeId?: string
            resolvedWardrobe?: {
              name?: string
              description?: string
              accessories?: string
              appearanceNotes?: string
            } | null
          }
          if (!projectId || !r.characterId || !r.wardrobeId) return null
          const blobUrl = await uploadCombinedCharacterRef({
            composite,
            projectId,
            characterId: r.characterId,
            wardrobeId: r.wardrobeId,
          })
          if (!blobUrl) return null
          await persistCombinedCharacterRefUrl({
            projectId,
            characterId: r.characterId,
            wardrobeId: r.wardrobeId,
            combinedCharacterRefUrl: blobUrl,
            expectedFingerprint: wardrobeExpectedFingerprint(r.resolvedWardrobe || {}),
          })
          return blobUrl
        },
      })
      for (const ref of characterReferences) {
        if (ref.identityReferenceId || ref.wardrobeReferenceId || ref.diptychReferenceId) {
          console.log(
            `[Scene Image] ${ref.name} diptychRef: ${ref.diptychReferenceId ?? 'none'}, identityRef: ${ref.identityReferenceId ?? 'none'}, wardrobeRef: ${ref.wardrobeReferenceId ?? 'none'}`
          )
        }
      }
    } else if (
      characterReferences.some((ref: any) => ref.hasWardrobeDiptych || ref.isStoredPip)
    ) {
      characterReferences = await expandLeftoverDiptychSheetsIntoDualSlots(characterReferences)
      for (const ref of characterReferences) {
        if (ref.identityReferenceId || ref.wardrobeReferenceId || ref.diptychReferenceId) {
          console.log(
            `[Scene Image] ${ref.name} diptychRef: ${ref.diptychReferenceId ?? 'none'}, identityRef: ${ref.identityReferenceId ?? 'none'}, wardrobeRef: ${ref.wardrobeReferenceId ?? 'none'}`
          )
        }
      }
    }
    
    // =========================================================================
    // PROMPT GENERATION: AI Intelligence → Rules-based fallback
    // =========================================================================
    
    let optimizedPrompt: string
    let usedAIIntelligence = false
    let aiNegativePromptAdditions: string[] = []
    /** Subset of characterReferences whose refs are sent to the image model (may be filtered after AI prompt). */
    let characterReferencesForImages = characterReferences
    let bustPromptCache = !!regenerate
    let sceneImageIntelligenceRequest: SceneImageIntelligenceRequest | null = null
    let sceneImageAiResult: SceneImageIntelligenceResult | null = null
    let aiSceneType: string | undefined

    const usingCustomPrompt = shouldUseCustomPromptOverride(generationMode, customPrompt)
    const runsSceneIntelligence =
      !usingCustomPrompt && !effectiveExcludeCharacters && !!useAIPrompt && !!project && !!sceneData
    // A beat frame is composed from its beat direction whether or not the caller
    // asked for intelligence. Express asks for neither intelligence nor a custom
    // prompt precisely so this runs: direction is the record of the shot, and a
    // prompt written by anything else is a second opinion on it.
    const beatForPromptCompose =
      isBeatFrame && sceneData && !usingCustomPrompt && !effectiveExcludeCharacters
        ? getSceneBeats(sceneData as Record<string, unknown>)[effectiveBeatIndex]
        : undefined
    // A frame regenerated on its own has to land in the same film as its
    // neighbours. After any Express run this is a free read of the persisted
    // look; only a project that never ran Express pays for a derivation, so it
    // is read only when a branch that composes a prompt will use it.
    const projectLookbook: ProjectLookbook | undefined =
      passedLookbook && typeof passedLookbook === 'object' && passedLookbook.masterStyle
        ? (passedLookbook as ProjectLookbook)
        : project && (beatForPromptCompose || runsSceneIntelligence)
          ? await ensureProjectLookbook(project, artStyle)
          : undefined
    // Stamp stable prop tokens before compose and the unnamed-prop drop.
    // Compose tokenizes "iron spanner" to prop [1]; without this the drop
    // cannot match catalog names against an already-tokenized action.
    detectedObjectReferences = detectedObjectReferences.map((obj: any, index: number) => ({
      ...obj,
      promptToken: obj.promptToken || buildPropPromptToken(index + 1),
    }))
    if (matchedLocationReference) {
      matchedLocationReference = {
        ...matchedLocationReference,
        promptToken:
          matchedLocationReference.promptToken || buildLocationPromptToken(1),
      }
    }
    const directedFramePrompt = beatForPromptCompose?.beatDirection?.framePrompt?.trim()
    const persistedBeatPrompt = directedFramePrompt
      ? characterReferences.length > 0
        ? sanitizePromptForIdentityRefs(directedFramePrompt, characterReferences, {
            protectPhrases: detectedObjectReferences
              .map((obj: { name?: string }) => obj.name)
              .filter((name: unknown): name is string => typeof name === 'string'),
          })
        : directedFramePrompt
      : beatForPromptCompose
      ? composePersistedBeatStillPrompt({
          lookbook: projectLookbook,
          sceneIndex: sceneIndex || 0,
          beat: beatForPromptCompose,
          actionLeadIn: allowTypography ? TITLE_BEAT_ACTION_LEAD_IN : undefined,
          refs: stillRefsFromNamedLibrary({
            people: characterReferences.map((ref: { name?: string; promptToken?: string }) => ({
              name: ref.name,
              token: ref.promptToken,
            })),
            props: detectedObjectReferences.map((obj: { name?: string; promptToken?: string }) => ({
              name: obj.name,
              token: obj.promptToken,
            })),
            locations: matchedLocationReference
              ? [
                  {
                    name:
                      matchedLocationReference.location ||
                      matchedLocationReference.name ||
                      'Location',
                    token: matchedLocationReference.promptToken,
                  },
                ]
              : [],
            castInFrame: beatForPromptCompose.beatDirection?.castInFrame,
          }),
        })
      : undefined

    if (usingCustomPrompt) {
      let promptBody = stripPromptMetaInstructions(customPrompt.trim())
      if (allowTypography) {
        promptBody =
          'Abstract cinematic digital composition with NO people and NO character portraits. ' +
          'Centered title typography is the primary subject. ' +
          promptBody
      }
      // Express and the prompt builder send prompts that are already composed in
      // sections. Those go to still assembly as they stand — the rules optimizer
      // would wrap them in its own template and delete the shot language the beat
      // planner wrote. Cast names still become person tokens here, because the
      // by-name binding in assembly only runs for beat frames.
      if (characterReferences.length === 0) {
        optimizedPrompt = promptBody
        console.log('[Scene Image] Using custom prompt as provided (no character references)')
      } else if (isStructuredStillPrompt(promptBody)) {
        optimizedPrompt = sanitizePromptForIdentityRefs(promptBody, characterReferences, {
          protectPhrases: detectedObjectReferences
            .map((obj: { name?: string }) => obj.name)
            .filter((name: unknown): name is string => typeof name === 'string'),
        })
        console.log(
          '[Scene Image] Using structured custom prompt as composed (bound cast names to person tokens)'
        )
      } else {
        optimizedPrompt = optimizePromptForImagen({
          sceneAction: promptBody,
          visualDescription: promptBody,
          characterReferences: characterReferences,
          artStyle: artStyle || 'photorealistic',
          objectReferences: detectedObjectReferences
        })
        console.log('[Scene Image] Added character references to user-edited prompt (re-optimized)')
      }

      // A sectioned prompt gets its realism anchor from the [STYLE] block that
      // appendSceneImagePromptModifiers and still assembly own; appending a
      // comma-spliced suffix here would leave it dangling after [EXCLUSIONS].
      const effectiveArtStyle = artStyle || 'photorealistic'
      if (isPhotorealisticArtStyle(effectiveArtStyle) && !isStructuredStillPrompt(optimizedPrompt)) {
        const lower = optimizedPrompt.toLowerCase()
        const hasRealismKeywords =
          lower.includes('photorealistic') ||
          lower.includes('live-action') ||
          lower.includes('live action') ||
          lower.includes('photograph')
        if (!hasRealismKeywords) {
          optimizedPrompt = `${optimizedPrompt.trim()}, ${getArtStylePromptSuffix(effectiveArtStyle)}`
        }
      } else if (!isPhotorealisticArtStyle(effectiveArtStyle) && !isStructuredStillPrompt(optimizedPrompt)) {
        const suffix = getArtStylePromptSuffix(effectiveArtStyle)
        if (suffix && !optimizedPrompt.toLowerCase().includes(suffix.toLowerCase())) {
          optimizedPrompt = `${optimizedPrompt.trim()}, ${suffix}`
        }
      }
    } else if (effectiveExcludeCharacters) {
      // Scene reference mode: Focus on environment, props, lighting - no people
      const sceneReferencePrefix = `Cinematic establishing shot, empty scene composition. Focus on environment details, lighting, atmosphere, and props. NO PEOPLE in the frame. `
      const sceneReferenceSuffix = ` The image should serve as a reference for scene consistency - capturing the location, time of day, lighting mood, and key props without any characters.`
      
      optimizedPrompt = optimizePromptForImagen({
        sceneAction: sceneReferencePrefix + fullSceneContext + sceneReferenceSuffix,
        visualDescription: fullSceneContext,
        characterReferences: [],
        artStyle: artStyle || 'photorealistic',
        objectReferences: detectedObjectReferences
      })
      console.log('[Scene Image] Building scene reference prompt (excludeCharacters=true)')
    } else if (persistedBeatPrompt) {
      // Composed from the beat's own direction, so there is nothing for the
      // optimizer or the intelligence call to add — either would reintroduce
      // staging the direction does not ask for.
      optimizedPrompt = persistedBeatPrompt
      console.log('[Scene Image] Composed prompt from beat direction')
    } else if (runsSceneIntelligence) {
      // =====================================================================
      // AI INTELLIGENCE PATH: Use Gemini to generate a smart, context-aware prompt
      // =====================================================================
      console.log('[Scene Image] Attempting AI-powered prompt intelligence...')
      
      // Detect scene type from heading
      const scenes = project.metadata?.visionPhase?.script?.script?.scenes || []
      const sceneType = detectSceneType(
        sceneData.heading || '',
        fullSceneContext,
        (sceneIndex || 0) + 1,
        scenes.length
      )
      aiSceneType = sceneType
      
      // Extract useful direction metadata (lighting, framing, mood)
      const directionMetadata = {
        ...extractDirectionMetadata(sceneData.sceneDirection),
        ...(effectiveShotType ? { framingHint: effectiveShotType } : {}),
      }
      
      // Build film context from project metadata
      const treatment = project.metadata?.visionPhase?.treatment || project.metadata?.treatmentPhase
      const filmContext = {
        title: project.metadata?.title || project.title || undefined,
        logline: treatment?.logline || treatment?.synopsis || undefined,
        genre: treatment?.genre ? (Array.isArray(treatment.genre) ? treatment.genre : [treatment.genre]) : undefined,
        tone: treatment?.tone || undefined,
        visualStyle: treatment?.visualStyle || undefined,
      }

      // Build character contexts with resolved wardrobes
      const characterContexts: CharacterContext[] = characterReferences.map((ref: any) => ({
        name: ref.name,
        promptToken: ref.promptToken,
        subjectOrdinal: ref.subjectOrdinal,
        linkingDescription: ref.promptToken ?? ref.linkingDescription,
        appearanceDescription: ref.appearanceDescription,
        wardrobeDescription: ref.defaultWardrobe,
        wardrobeAccessories: ref.wardrobeAccessories,
        hairDescription: ref.hairAnchor ?? ref.hairDescription,
        gender: ref.gender ?? undefined,
        hasReferenceImage:
          !!ref.diptychReferenceId || !!ref.identityReferenceId || !!ref.wardrobeReferenceId,
        referenceIndex:
          ref.diptychReferenceId ?? ref.identityReferenceId ?? ref.wardrobeReferenceId,
        identityReferenceIndex: ref.diptychReferenceId ?? ref.identityReferenceId,
        wardrobeReferenceIndex: ref.wardrobeReferenceId,
        hasDualReferences: !!ref.hasDualReferences,
        hasCostumeReference: !!ref.hasCostumeReference,
        directedEmotion: ref.directedEmotion,
        sceneAppearanceContinuity: ref.sceneAppearanceContinuity,
      }))
      
      // Build prop contexts
      const propContexts: PropContext[] = detectedObjectReferences.map((obj: any) => ({
        name: obj.name,
        description: obj.description,
        category: obj.category,
        importance: obj.importance,
        hasReferenceImage: !!obj.imageUrl,
      }))
      
      // Build available location contexts
      const availableLocationsContext: LocationContext[] = projectLocationRefs.map((locRef: any) => ({
        name: locRef.location || locRef.name || 'Unknown location',
        hasReferenceImage: !!locRef.imageUrl,
      }))
      
      // We pass the project references to AI, except if the user explicitly provided them
      const propsToPassToAI = autoDetectObjects 
        ? projectObjectRefs.map((obj: any) => ({
            name: obj.name,
            description: obj.description,
            category: obj.category,
            importance: obj.importance,
            hasReferenceImage: !!obj.imageUrl,
          }))
        : propContexts
        
      const locationsToPassToAI = autoDetectLocations ? availableLocationsContext : (matchedLocationReference ? [{
        name: matchedLocationReference.location || matchedLocationReference.name || 'Unknown location',
        hasReferenceImage: !!matchedLocationReference.imageUrl,
      }] : [])

      const { props: propsWithIndices, locations: locationsWithIndices } =
        assignPropAndLocationReferenceIndices(
          characterContexts,
          propsToPassToAI,
          locationsToPassToAI
        )
      const propsWithTokens = assignStableLibraryTokens(propsWithIndices, 'prop')
      const locationsWithTokens = assignStableLibraryTokens(locationsWithIndices, 'location')
      const libraryTokenItems = [...propsWithTokens, ...locationsWithTokens]
      
      // Count total reference images that MIGHT be sent (will be refined after AI selects)
      // We'll update this count later, but for the prompt, we just let it know how many are available
      const totalAvailableRefImages =
        characterReferences.filter(
          (r: any) => r.diptychReferenceId || r.identityReferenceId || r.wardrobeReferenceId
        ).reduce(
          (sum: number, r: any) =>
            sum +
            (r.diptychReferenceId
              ? 1
              : (r.identityReferenceId ? 1 : 0) + (r.wardrobeReferenceId ? 1 : 0)),
          0
        ) +
        propsWithTokens.filter((o) => o.hasReferenceImage).length +
        locationsWithTokens.filter((l) => l.hasReferenceImage).length
      
      // Call Gemini intelligence
      const beatForIntelligence =
        isBeatFrame && sceneData
          ? getSceneBeats(sceneData as Record<string, unknown>)[effectiveBeatIndex]
          : isDialogueFrame && dialogueResolvedBeat
            ? dialogueResolvedBeat
            : undefined
      const intelligenceBeatIndex = isBeatFrame
        ? effectiveBeatIndex
        : isDialogueFrame && dialogueResolvedBeatIndex >= 0
          ? dialogueResolvedBeatIndex
          : undefined
      const intelligenceTotalBeats =
        intelligenceBeatIndex != null && sceneData
          ? getSceneBeats(sceneData as Record<string, unknown>).length
          : undefined

      sceneImageIntelligenceRequest = {
        sceneHeading: sceneData.heading || '',
        sceneAction: bindLibraryNamesToTokens(fullSceneContext, libraryTokenItems),
        sceneNumber: (sceneIndex || 0) + 1,
        totalScenes: scenes.length,
        filmContext,
        sceneType,
        beatKind: beatKindForIntelligence,
        beatIndex: intelligenceBeatIndex,
        totalBeats: intelligenceTotalBeats,
        beatAction: bindLibraryNamesToTokens(
          stripPromptMetaInstructions(
            stripAllCues(beatForIntelligence?.actionDescription || beatForIntelligence?.line || '')
          ),
          libraryTokenItems
        ),
        beatDirectedEmotion: beatDirectedEmotion || undefined,
        beatRole: beatForIntelligence?.beatRole,
        sceneArc: beatArcContext?.sceneArc,
        movementSummary: beatArcContext?.movementSummary
          ? bindLibraryNamesToTokens(beatArcContext.movementSummary, libraryTokenItems)
          : undefined,
        movementPosition: beatArcContext?.movementPosition,
        previousBeatMoment: beatArcContext?.previousBeatMoment
          ? bindLibraryNamesToTokens(beatArcContext.previousBeatMoment, libraryTokenItems)
          : undefined,
        nextBeatMoment: beatArcContext?.nextBeatMoment
          ? bindLibraryNamesToTokens(beatArcContext.nextBeatMoment, libraryTokenItems)
          : undefined,
        beatDirection: beatForIntelligence?.beatDirection
          ? {
              shotType: beatForIntelligence.beatDirection.shotType,
              cameraAngle: beatForIntelligence.beatDirection.cameraAngle,
              cameraMovement: beatForIntelligence.beatDirection.cameraMovement,
              castInFrame: beatForIntelligence.beatDirection.castInFrame,
              blocking: beatForIntelligence.beatDirection.blocking,
              emotion: beatForIntelligence.beatDirection.emotion,
              gaze: beatForIntelligence.beatDirection.gaze,
              keyProps: beatForIntelligence.beatDirection.keyProps,
              propInteraction: beatForIntelligence.beatDirection.propInteraction,
              lightingAccent: beatForIntelligence.beatDirection.lightingAccent,
              frozenMoment: beatForIntelligence.beatDirection.frozenMoment,
              audioCue: beatForIntelligence.beatDirection.audioCue,
              transition: beatForIntelligence.beatDirection.transition,
            }
          : undefined,
        directionMetadata,
        characters: characterContexts,
        props: propsWithTokens,
        availableLocations: locationsWithTokens,
        artStyle: artStyle || 'photorealistic',
        referenceImageCount: totalAvailableRefImages,
        projectId,
        bustPromptCache,
        visualSetup: parseVisualSetupOverlay(visualSetup),
        talentDirection: parseTalentDirectionOverlay(talentDirection),
        userDirection: userDirection?.trim() || undefined,
        lookbook: projectLookbook,
        sceneLookNote: getSceneLookNote(projectLookbook, sceneIndex || 0),
      }

      const aiResult = await generateSceneImagePromptWithDeadline(sceneImageIntelligenceRequest)
      sceneImageAiResult = aiResult

      const appliedAiPrompt = applySceneImageAiResultToPrompt({
        aiResult,
        characterReferences,
        fullSceneContext: bindLibraryNamesToTokens(fullSceneContext, libraryTokenItems),
        artStyle,
        autoDetectObjects,
        autoDetectLocations,
        projectObjectRefs,
        projectLocationRefs,
        detectedObjectReferences,
        matchedLocationReference,
        sceneType: aiSceneType,
        protectPhrases: libraryTokenItems.map((item) => item.name).filter(Boolean),
        isBeatFrame,
      })
      optimizedPrompt = appliedAiPrompt.optimizedPrompt
      usedAIIntelligence = appliedAiPrompt.usedAIIntelligence
      characterReferencesForImages = appliedAiPrompt.characterReferencesForImages
      detectedObjectReferences = appliedAiPrompt.detectedObjectReferences.map((obj: any) => ({
        ...obj,
        promptToken:
          obj.promptToken ||
          propsWithTokens.find((p) => p.name.toLowerCase() === String(obj.name || '').toLowerCase())
            ?.promptToken,
      }))
      matchedLocationReference = appliedAiPrompt.matchedLocationReference
        ? {
            ...appliedAiPrompt.matchedLocationReference,
            promptToken:
              appliedAiPrompt.matchedLocationReference.promptToken ||
              locationsWithTokens.find(
                (loc) =>
                  loc.name.toLowerCase() ===
                  String(
                    appliedAiPrompt.matchedLocationReference.location ||
                      appliedAiPrompt.matchedLocationReference.name ||
                      ''
                  ).toLowerCase()
              )?.promptToken ||
              buildLocationPromptToken(1),
          }
        : appliedAiPrompt.matchedLocationReference
      aiNegativePromptAdditions = appliedAiPrompt.aiNegativePromptAdditions
    } else {
      // Rules-based optimizer (no AI, no custom prompt)
      const rulesProps = assignStableLibraryTokens(detectedObjectReferences, 'prop')
      detectedObjectReferences = rulesProps
      const rulesScene = bindLibraryNamesToTokens(fullSceneContext, rulesProps)
      optimizedPrompt = optimizePromptForImagen({
        sceneAction: rulesScene,
        visualDescription: rulesScene,
        characterReferences: characterReferences,
        artStyle: artStyle || 'photorealistic',
        objectReferences: detectedObjectReferences
      })
      console.log('[Scene Image] Optimized scene description prompt (rules-based)')
      if (detectedObjectReferences.length > 0) {
        console.log('[Scene Image] Included', detectedObjectReferences.length, 'object reference(s) in prompt optimization')
      }
    }

    optimizedPrompt = appendSceneImagePromptModifiers(optimizedPrompt, {
      storyboardQuality: resolvedGen.storyboardQuality,
      artStyle,
      fullSceneContext,
      characterReferences,
      isBeatFrame,
      beatDirectedEmotion,
      beatSpeakerName,
      beatForEmotion,
      shotType: effectiveShotType,
    })

    // Validate we have a prompt to send to the model
    if (!optimizedPrompt || !optimizedPrompt.trim()) {
      console.warn('[Scene Image] Missing scene description/prompt. projectId, sceneIndex, scenePrompt/customPrompt are required.')
      return NextResponse.json({
        success: false,
        error: 'Missing scene description. Provide projectId+sceneIndex or a scenePrompt/customPrompt.'
      }, { status: 400 })
    }

    console.log('[Scene Image] Pre-bind prompt preview:', optimizedPrompt.substring(0, 80))

    // Build character references using Blob URLs
    // Filter for characters that have reference images
    const charactersWithImages = characterObjects.filter((c: any) => c.referenceImage)
    const charactersWithoutImages = characterObjects.filter((c: any) => !c.referenceImage)

    console.log(`[Scene Image] Character reference status:`, {
      totalCharacters: characterObjects.length,
      withImages: charactersWithImages.length,
      withoutImages: charactersWithoutImages.length,
      withoutImagesNames: charactersWithoutImages.map((c: any) => c.name)
    })
    
    if (charactersWithoutImages.length > 0) {
      console.warn(`[Scene Image] ${charactersWithoutImages.length} character(s) will be included in prompt text only (no reference images):`, 
        charactersWithoutImages.map((c: any) => c.name))
      console.warn('[Scene Image] These characters should have referenceImage saved to database for optimal image generation')
    }

    // A reference row with no image is still named by the beat planner, so the
    // model invents an appearance for it — and invents a different one on the
    // next frame. Refuse the frame instead of banking that inconsistency.
    //
    // Scoped as tightly as the evidence allows: this beat's own saved
    // `referenceSelection` is exactly what the frame will try to attach, so it
    // is the right gate when present. Without one, fall back to the scene's
    // resolved requirements — never the whole library, which would make this
    // frame wait on references no frame in this scene will ever use.
    if (isBeatFrame && project && resolvedScene) {
      const sources = readProjectReferenceSources(project)
      const beat = getSceneBeats(resolvedScene as Record<string, unknown>)[effectiveBeatIndex]
      const requirements =
        resolveBeatReferenceRequirements({
          beat,
          scene: resolvedScene,
          sceneIndex: sceneIndex ?? 0,
          characters: sources.characters,
          locationReferences: sources.locationReferences,
          objectReferences: sources.objectReferences,
        }) ??
        resolveSceneRequiredReferences({
          scene: resolvedScene,
          sceneIndex: sceneIndex ?? 0,
          characters: sources.characters,
          locationReferences: sources.locationReferences,
          objectReferences: sources.objectReferences,
          overrides: resolvedScene.referenceOverrides ?? null,
        })

      const readiness = resolveSceneReferenceReadiness(requirements)
      if (!readiness.ready) {
        return NextResponse.json(
          {
            success: false,
            error: formatReferenceReadinessMessage(readiness, 'scene'),
            code: 'MISSING_REFERENCE_IMAGES',
            missingCast: readiness.missingCast,
            missingWardrobe: readiness.missingWardrobe,
            missingLocations: readiness.missingLocations,
            missingObjects: readiness.missingObjects,
          },
          { status: 422 }
        )
      }
    }

    const talentBeatMissingIdentityRefs =
      skipLikenessValidation &&
      isBeatFrame &&
      !effectiveExcludeCharacters &&
      beatKindForIntelligence !== 'narration' &&
      characterObjects.length > 0 &&
      charactersWithImages.length === 0
    if (talentBeatMissingIdentityRefs) {
      const missingNames =
        charactersWithoutImages.map((c: any) => c.name).filter(Boolean).join(', ') ||
        'selected characters'
      return NextResponse.json(
        {
          success: false,
          error: `Talent beat is missing character reference images: ${missingNames} — add in Reference Library before Stills Agent.`,
          code: 'MISSING_CHARACTER_REFERENCE_IMAGES',
        },
        { status: 422 }
      )
    }
    
    let imageUrl = ''

    let generationModelId = 'gemini-image'
    let generationProvider: 'vertex' | 'kling' = 'vertex'
    let wasPolicyFallback = false
    let promptForResponse = stripReferenceImageMappingBlock(optimizedPrompt)

    const hairCompositionLock = buildHairCompositionLock(
      fullSceneContext,
      characterReferences
        .map((ref: { promptToken?: string }) => ref.promptToken)
        .filter((token): token is string => !!token)
    )

    // An identity reference the composition never names is read the same way an
    // unnamed prop is: an image with no instruction attached, which the model
    // resolves by putting that person in the frame. The prop guard below has
    // done this for objects; beat frames now hold cast to the same rule, so the
    // reference stays out of both the sent images and the [REFERENCES] legend.
    if (isBeatFrame) {
      const explicitCastInFrame = beatForEmotion?.beatDirection?.castInFrame
      const beatHasExplicitEmptyCast =
        stillActionHasEmptyCast(optimizedPrompt) ||
        (Array.isArray(explicitCastInFrame) && explicitCastInFrame.length === 0)
      const beatSourcePlacementText = !beatHasExplicitEmptyCast
        ? [
            beatForEmotion?.actionDescription,
            beatForEmotion?.character,
            ...(Array.isArray(explicitCastInFrame) ? explicitCastInFrame : []),
          ]
            .filter(Boolean)
            .join(' ')
        : ''
      const keepSingleVerifiedCharacter =
        !beatHasExplicitEmptyCast &&
        characterSelectionExplicit &&
        characterReferencesForImages.length === 1
      const unplacedCast = keepSingleVerifiedCharacter
        ? []
        : characterReferencesForImages.filter(
            (ref: any) =>
              !promptPlacesCharacter(optimizedPrompt, ref) &&
              !(beatSourcePlacementText && promptPlacesCharacter(beatSourcePlacementText, ref))
          )
      if (unplacedCast.length > 0) {
        console.log(
          `[Scene Image] Dropping ${unplacedCast.length} character reference(s) not placed by the frame:`,
          unplacedCast.map((ref: any) => ref.name).join(', ')
        )
        characterReferencesForImages = characterReferencesForImages.filter(
          (ref: any) => !unplacedCast.includes(ref)
        )
      }
    }

    // Build image references — identity and wardrobe are separate slots when both exist
    const imageReferences: Array<{
      referenceId: number
      imageUrl: string
      subjectDescription: string
      refRole: 'identity' | 'wardrobe' | 'wardrobe-diptych'
      characterName: string
    }> = []

    for (const ref of characterReferencesForImages) {
      if (ref.diptychReferenceId && ref.wardrobeDiptychImageUrl) {
        imageReferences.push({
          referenceId: ref.diptychReferenceId,
          imageUrl: ref.wardrobeDiptychImageUrl,
          subjectDescription: ref.subjectTextDescription || `${ref.name} wardrobe diptych`,
          refRole: 'wardrobe-diptych',
          characterName: ref.name,
        })
      } else if (ref.identityReferenceId && ref.identityImageUrl) {
        imageReferences.push({
          referenceId: ref.identityReferenceId,
          imageUrl: ref.identityImageUrl,
          subjectDescription: ref.subjectTextDescription || `${ref.name} identity`,
          refRole: 'identity',
          characterName: ref.name,
        })
      }
      if (ref.wardrobeReferenceId && ref.wardrobeImageUrl) {
        imageReferences.push({
          referenceId: ref.wardrobeReferenceId,
          imageUrl: ref.wardrobeImageUrl,
          subjectDescription: `${ref.name} wardrobe`,
          refRole: 'wardrobe',
          characterName: ref.name,
        })
      }
    }

    console.log(`[Scene Image] Using ${imageReferences.length} character reference image(s) for structured API call`)

    // Facial negatives are only safe for characters the model cannot see. When
    // an identity reference is attached, the image owns the face, and naming
    // features in text next to that image competes with it.
    const characterSpecificNegatives: string[] = []
    characterObjects.forEach((char: any) => {
      const charRef = characterReferences.find((cr: { name?: string }) => cr.name === char.name)
      if (charRef?.identityImageUrl || charRef?.wardrobeDiptychImageUrl) return

      // If reference is bald, exclude hair
      if (char.hairStyle && char.hairStyle.toLowerCase() === 'bald') {
        characterSpecificNegatives.push('hair', 'full head of hair', 'long hair', 'short hair')
      }
      
      // If reference has beard, exclude clean-shaven
      if (char.keyFeature && char.keyFeature.toLowerCase().includes('beard')) {
        characterSpecificNegatives.push('clean-shaven', 'no facial hair', 'shaved')
      }

      characterSpecificNegatives.push(
        ...buildHairStyleNegativeTerms(
          char.hairStyle,
          charRef?.hairDescription || charRef?.hairAnchor
        )
      )
      
      // REMOVED: Wardrobe-specific negatives - using positive reinforcement in prompt instead
      // Gemini docs recommend describing what you WANT, not what to avoid
    })
    
    const negativePromptParts: string[] = [...new Set(characterSpecificNegatives)]
    const styleNegativeTerms = getArtStyleNegativeTerms(artStyle)
    if (styleNegativeTerms) {
      negativePromptParts.push(styleNegativeTerms)
    }
    const hasAnyDualRef = characterReferences.some((cr: any) => cr.hasDualReferences)
    if (hasAnyDualRef && (artStyle || 'photorealistic').trim() === 'photorealistic') {
      negativePromptParts.push(buildDualReferenceNegativeTerms())
    }
    if (aiNegativePromptAdditions.length) {
      negativePromptParts.push(...aiNegativePromptAdditions)
    }
    const isDirectAddressDialogue =
      isBeatFrame &&
      beatKindForIntelligence === 'dialogue' &&
      isExplicitDirectToCameraBeat(beatForEmotion)
    if (isBeatFrame && !isDirectAddressDialogue) {
      negativePromptParts.push(BEAT_FRAME_ANTI_POSE_NEGATIVE_PROMPT)
    }
    const finalNegativePrompt = buildSceneImageNegativePrompt({
      allowTypography,
      artStyle,
      extraTerms: [mergeBeatFrameNegativePrompt(negativePromptParts.join(', '))],
    })
    
    console.log(`[Scene Image] Negative prompt includes ${characterSpecificNegatives.length} character-specific exclusions (characters without an identity reference only)`)

    // Attaching a prop the frame never names hands the model an object with no
    // direction, and it resolves that by inventing the prop into the shot. Beat
    // frames therefore only carry references their composition actually uses.
    if (isBeatFrame) {
      const unnamedProps: any[] = []
      const namedProps: Array<{ item: any; match: LibraryItemPromptMatch }> = []
      const propMatchCorpus = [
        actionFramingForLibraryMatch(optimizedPrompt),
        beatForEmotion?.actionDescription,
        ...(beatForEmotion?.beatDirection?.keyProps ?? []),
      ]
        .filter(Boolean)
        .join('\n')
      for (const obj of detectedObjectReferences) {
        if (!obj?.imageUrl) continue
        const match = resolveLibraryItemPromptMatch(propMatchCorpus, obj)
        if (match.matched) {
          console.log(
            `[Scene Image] Prop reference "${obj.name}" kept — frame names it by ${match.basis} ("${match.matchedTerm}")`
          )
          namedProps.push({ item: obj, match })
        } else if (skipObjectAutoDetection) {
          console.log(
            `[Scene Image] Prop reference "${obj.name}" kept — explicitly attached via verified beat references`
          )
          namedProps.push({
            item: obj,
            match: {
              matched: true,
              basis: 'token',
              matchedTerm: obj.promptToken || obj.name || 'prop',
            },
          })
        } else {
          unnamedProps.push(obj)
        }
      }

      // One mentioned object is one object. Several library labels for the
      // same tool — shared head nouns or wrench/spanner synonyms — describe it
      // several contradictory ways.
      const { kept, dropped } = dropDuplicateHeadNounMatches(optimizedPrompt, namedProps)
      for (const entry of dropped) {
        console.log(
          `[Scene Image] Dropping prop reference "${entry.item.name}" — same physical object as "${entry.keptInstead}", which the frame names more closely`
        )
      }

      if (unnamedProps.length > 0) {
        console.log(
          `[Scene Image] Dropping ${unnamedProps.length} prop reference(s) not named in the frame:`,
          unnamedProps.map((o: any) => o.name).join(', ')
        )
      }
      detectedObjectReferences = detectedObjectReferences.filter((obj: any) =>
        kept.includes(obj)
      )
    }

    // Build object reference images for inclusion in generation
    const objectImageReferences = detectedObjectReferences
      .filter((obj: any) => obj.imageUrl)
      .map((obj: any) => ({
        imageUrl: obj.imageUrl,
        name: obj.name || 'prop',
        importance: obj.importance,
        description: typeof obj.description === 'string' ? obj.description : undefined,
        dimensions: typeof obj.dimensions === 'string' ? obj.dimensions : undefined,
        promptToken: typeof obj.promptToken === 'string' ? obj.promptToken : undefined,
      }))
    
    if (objectImageReferences.length > 0) {
      console.log(`[Scene Image] Including ${objectImageReferences.length} object reference image(s):`,
        objectImageReferences.map((o: any) => o.name))
    }

    // Vertex AI image generation (see docs/VERTEX_MEDIA_MIGRATION.md)
    let base64Image: string | null = null
    let generationAttempt = 0
    // Identity-ref jobs already retry inside vertexImageClient (up to 3× with long backoff).
    // Cap outer attempts so we do not multiply into ~12 Vertex calls per frame under 429 storms.
    // Draft beat frames run on flash; final beats stay on pro. The tier the
    // caller resolved to decides, so the prompt builder's Draft and a per-beat
    // regen land on the same model Express does instead of being forced to pro.
    // Routing to Vertex is unchanged either way — only the tier differs.
    const forceVertexGeminiImagePath = isBeatFrame || skipLikenessValidation
    const forceDesignerImagePath = forceVertexGeminiImagePath && !useFlashDraftTier
    const useVertexGeminiImage =
      forceVertexGeminiImagePath ||
      imageReferences.length > 0 ||
      objectImageReferences.length > 0 ||
      (matchedLocationReference && matchedLocationReference.imageUrl)
    // Express fail-fast and identity-ref jobs: one Vertex pass. Manual text-only keeps more attempts.
    const maxGenerationAttempts = skipLikenessValidation || useVertexGeminiImage ? 1 : 4
    const rateLimitBackoffMs = [5000, 15000, 30000]

    promptForResponse = stripReferenceImageMappingBlock(optimizedPrompt)

    // Pre-validate creative Kling provider availability BEFORE reserving credits
    if (isCreativeStillGeneration(stillGenerationMode) && !getKlingFallbackProvider()) {
      return NextResponse.json(
        {
          success: false,
          error: CREATIVE_KLING_UNAVAILABLE_MESSAGE,
          code: CREATIVE_KLING_UNAVAILABLE_CODE,
        },
        { status: 422 }
      )
    }

    // Compute actual effective credit cost for this tier/resolution and reserve atomically BEFORE generation.
    // Nano Banana 3 quotes strictly from provider COGS × user tier wholesale multiplier (no legacy 30/50 cr Pro floor!).
    const isPlannedProStill =
      !useFlashDraftTier &&
      (resolvedGen.storyboardQuality === 'final' ||
        resolvedModelTier === 'designer' ||
        resolvedModelTier === 'director' ||
        forceDesignerImagePath)
    const normalizedPlannedSize = String(effectiveImageSize || (isPlannedProStill ? '2K' : '1K')).toLowerCase()
    const is4KImage = normalizedPlannedSize === '4k' || normalizedPlannedSize === '8k'
    const plannedResolution =
      normalizedPlannedSize === '8k'
        ? '8k'
        : normalizedPlannedSize === '4k'
          ? '4k'
          : isPlannedProStill || normalizedPlannedSize === '2k'
            ? '2k'
            : '1k'
    const plannedModelId = isCreativeStillGeneration(stillGenerationMode)
      ? 'kling-omni-image'
      : is4KImage || isPlannedProStill
        ? resolveDesignerGeminiImageModel()
        : resolveDraftGeminiImageModel()
    const isPlannedNanoBanana = plannedModelId.toLowerCase().includes('nano-banana')
    const plannedFloorCredits = isCreativeStillGeneration(stillGenerationMode)
      ? IMAGE_CREDITS.FAL_KLING_IMAGE
      : isPlannedNanoBanana
        ? undefined
        : is4KImage
          ? IMAGE_CREDITS.PRO_IMAGE_4K
          : isPlannedProStill
            ? IMAGE_CREDITS.FINAL_FRAME_GENERATION
            : IMAGE_CREDITS.IMAGEN_4
    const plannedQuote = await resolveGenerationQuote({
      kind: 'still',
      model: plannedModelId,
      resolution: plannedResolution,
      imageCount: 1,
      floorCredits: plannedFloorCredits,
      userId: userId ?? null,
    })
    activeRequiredCredits = plannedQuote.credits
    const reservation = await CreditService.reserveCredits({
      userId: userId!,
      amount: plannedQuote.credits,
      reason: 'ai_usage',
      provider: isCreativeStillGeneration(stillGenerationMode) ? 'kling' : 'vertex',
      operation: plannedQuote.operation,
      projectId: projectId || null,
      ref: projectId || null,
      ttlSeconds: 900,
      meta: {
        route: '/api/scene/generate-image',
        sceneIndex,
        beatId: beatId ?? null,
        frameType,
        model: plannedModelId,
        imageSize: effectiveImageSize,
      },
    })
    activeHoldId = reservation.holdId
    activeRunId = await recordProviderRunStart({
      userId: userId!,
      projectId: projectId || null,
      route: '/api/scene/generate-image',
      provider: isCreativeStillGeneration(stillGenerationMode) ? 'kling' : 'vertex',
      model: plannedModelId,
      operation: plannedQuote.operation,
      credentialSource: 'platform',
      holdId: activeHoldId,
      estimatedCogsUsd: plannedQuote.cogsUsd,
      unitsBilled: 1,
      unitType: 'per_image',
      meta: { sceneIndex, beatId: beatId ?? null, frameType, imageSize: effectiveImageSize },
    })

    let asyncAuditPlates: ReferenceAdherencePlate[] = []

    while (generationAttempt < maxGenerationAttempts) {
      try {
        generationAttempt++
        console.log(`[Scene Image] Generation attempt ${generationAttempt}/${maxGenerationAttempts}`)
        
        if (useVertexGeminiImage) {
          const baseImageTier: VertexImageTier = useFlashDraftTier
            ? 'eco'
            : forceDesignerImagePath
              ? 'designer'
              : resolvedModelTier === 'eco' ||
                  resolvedModelTier === 'designer' ||
                  resolvedModelTier === 'director'
                ? resolvedModelTier
                : 'designer'

          // Combine character, object, and location reference images (priority-capped)
          const characterRefEntries = buildCharacterReferenceEntries(
            imageReferences,
            characterReferences,
            buildSceneImageIdentityLabel,
            buildSceneImageWardrobeLabel,
            0,
            buildSceneImageDiptychLabel
          )
          const propRefEntries = buildPropReferenceEntries(
            objectImageReferences,
            characterRefEntries.length
          )
          const locationRefEntry = buildLocationReferenceEntry(
            matchedLocationReference,
            characterRefEntries.length + propRefEntries.length
          )
          const allPrioritizedRefs = [
            ...characterRefEntries,
            ...propRefEntries,
            ...(locationRefEntry ? [locationRefEntry] : []),
          ]

          const distinctCharacterCount = new Set(
            imageReferences.map((ref) => ref.characterName)
          ).size
          const totalWantedRefs = allPrioritizedRefs.length
          const effectiveImageTier = resolveEffectiveImageTier({
            modelTier: baseImageTier,
            distinctCharacterCount,
            totalWantedRefs,
            allowEcoWithReferences: useFlashDraftTier,
          })
          const referenceImageCap = getMaxReferenceImagesForTier(effectiveImageTier, {
            flashAnimatic: useFlashDraftTier,
          })

          if (effectiveImageTier !== baseImageTier) {
            console.log(
              `[Scene Image] Upgraded image tier ${baseImageTier} -> ${effectiveImageTier} (${distinctCharacterCount} characters, ${totalWantedRefs} refs, cap=${referenceImageCap})`
            )
          }

          console.log(
            `[Scene Image] Using Vertex Gemini Image (tier=${effectiveImageTier}, storyboardQuality=${resolvedGen.storyboardQuality}, model=${
              effectiveImageTier === 'eco'
                ? resolveDraftGeminiImageModel()
                : resolveDesignerGeminiImageModel()
            }${useFlashDraftTier ? ', draft beat' : ''}) for reference images`
          )

          const locationShotOptions = {
            shotType: effectiveShotType,
            actionFraming: beatForEmotion
              ? [
                  beatForEmotion.beatDirection?.shotType,
                  beatForEmotion.beatDirection?.frozenMoment,
                  beatForEmotion.actionDescription,
                ]
                  .filter(Boolean)
                  .join('. ')
              : undefined,
            emptyCast: Array.isArray(beatForEmotion?.beatDirection?.castInFrame)
              ? beatForEmotion.beatDirection.castInFrame.length === 0
              : undefined,
          }

          const useInterleavedProRefs = effectiveImageTier !== 'eco'
          const { kept: refsForCap, dropped: cuWardrobeDropped } =
            !isCreativeStillGeneration(stillGenerationMode)
              ? omitWardrobePlatesForFaceCloseUp(
                  allPrioritizedRefs,
                  effectiveShotType,
                  beatForEmotion ? composeBeatActionFraming(beatForEmotion) : undefined
                )
              : { kept: allPrioritizedRefs, dropped: [] as typeof allPrioritizedRefs }
          if (cuWardrobeDropped.length > 0) {
            console.log(
              `[Scene Image] Omitting ${cuWardrobeDropped.length} full-body wardrobe plate(s) on face close-up so Pro's 560-token slot stays on identity:`,
              cuWardrobeDropped.map((r) => r.characterName).join(', ')
            )
          }
          const {
            selected: selectedReferenceImages,
            dropped: droppedReferenceImages,
            indexMap,
            libraryTokenRewrites,
          } =
            selectReferenceImagesInOrder(
              refsForCap,
              referenceImageCap,
              {
                buildIdentityLabel: buildSceneImageIdentityLabel,
                buildWardrobeLabel: buildSceneImageWardrobeLabel,
                buildDiptychLabel: buildSceneImageDiptychLabel,
                buildPropLabel: buildSceneImagePropLabel,
                buildLocationLabel: (name, index, token) =>
                  buildSceneImageLocationLabel(name, index, token, locationShotOptions),
                groupByRole: true,
                locationLast: isBeatFrame,
                preserveLibraryPromptTokens: useInterleavedProRefs,
              }
            )

          if (droppedReferenceImages.length > 0) {
            // A dropped prop or location costs the frame a detail. A dropped
            // character reference costs it the identity or the outfit, and the
            // prompt's `[N]` mentions get nulled to match, so it has to read
            // louder than the props do.
            const droppedCharacterRefs = droppedReferenceImages.filter((r) => r.characterName)
            const log = droppedCharacterRefs.length > 0 ? console.warn : console.log
            log(
              `[Scene Image] Dropped ${droppedReferenceImages.length} reference image(s) (tier=${effectiveImageTier}, cap=${referenceImageCap}):`,
              droppedReferenceImages.map((r) => r.name).join(', ')
            )
            if (droppedCharacterRefs.length > 0) {
              console.warn(
                `[Scene Image] ⚠️  ${droppedCharacterRefs.length} of those are character reference(s): ` +
                  `${droppedCharacterRefs.map((r) => `${r.characterName} ${r.refRole}`).join(', ')}. ` +
                  'Raise the tier cap or send fewer subjects — likeness will drift without them.'
              )
            }
          }

          console.log(
            `[Scene Image] Reference send order: ${selectedReferenceImages
              .map((r) => `${r.sendIndex}=${r.name}`)
              .join(', ')}`
          )

          // Both tiers caption each plate with "The next image is …" and the
          // same person/prop/location token the instruction uses. Pro then
          // omits the [REFERENCES] wall so those tokens are not typeset onto
          // the still.
          const captionedReferenceImages = useInterleavedProRefs
            ? buildInterleavedReferencePairCaptions(
                selectedReferenceImages,
                characterReferences
              )
            : selectedReferenceImages.map((ref) => ({
                imageUrl: ref.imageUrl,
                name: ref.name,
              }))
          // Preserve location metadata for overlayLocationScaleOnReferenceImages
          // before reducing to Vertex { imageUrl, name, ... } entries.
          const allReferenceImages: Array<
            OverlayableLocationReference & VertexReferenceImage & { imageUrl: string; name: string }
          > = captionedReferenceImages.map((ref, idx) => {
            const selected = selectedReferenceImages[idx]
            if (!selected) return ref
            return {
              ...ref,
              ...(selected.role ? { role: selected.role } : {}),
              ...(selected.locationName ? { locationName: selected.locationName } : {}),
              ...(selected.locationDescription
                ? { locationDescription: selected.locationDescription }
                : {}),
              ...(selected.locationIntExt ? { locationIntExt: selected.locationIntExt } : {}),
              ...(selected.canonicalScale ? { canonicalScale: selected.canonicalScale } : {}),
            }
          })
          const selectedReferenceUrls = new Set(selectedReferenceImages.map((ref) => ref.imageUrl))
          const cappedObjectImageReferences = objectImageReferences.filter((obj) =>
            selectedReferenceUrls.has(obj.imageUrl)
          )
          const cappedLocationEntry = selectedReferenceImages.find((ref) => ref.role === 'location')
          const cappedLocationReference =
            cappedLocationEntry?.imageUrl &&
            matchedLocationReference?.imageUrl === cappedLocationEntry.imageUrl
              ? matchedLocationReference
              : null
          const cappedImageReferences = selectedReferenceImages
            .filter((entry) => entry.characterName && entry.refRole)
            .map((entry) => {
              const source = imageReferences.find((r) => r.imageUrl === entry.imageUrl)!
              return {
                ...source,
                referenceId: entry.sendIndex!,
                sendIndex: entry.sendIndex!,
              }
            })

          asyncAuditPlates = selectFullContinuityAuditPlates({
            identities: cappedImageReferences
              .filter((r) => r.refRole === 'identity' || r.refRole === 'wardrobe-diptych')
              .map((r) => ({ name: r.characterName, imageUrl: r.imageUrl })),
            wardrobes: cappedImageReferences
              .filter((r) => r.refRole === 'wardrobe')
              .map((r) => ({ name: `${r.characterName} wardrobe`, imageUrl: r.imageUrl })),
            locations: cappedLocationReference?.imageUrl
              ? [
                  {
                    name: cappedLocationReference.location || cappedLocationReference.name || 'Location',
                    imageUrl: cappedLocationReference.imageUrl,
                  },
                ]
              : [],
            objects: cappedObjectImageReferences.map((obj) => ({
              name: obj.name,
              description: obj.description,
              imageUrl: obj.imageUrl,
            })),
          })
          
          console.log(`[Scene Image] Labeled reference images: ${allReferenceImages.map(r => r.name).join(', ')}`)
          
          // Build multimodal prompt with explicit per-image role instructions
          let geminiPrompt = ''
          
          // Character reference instructions
          if (cappedImageReferences.length > 0) {
            geminiPrompt += `CHARACTER REFERENCES (${cappedImageReferences.length}):\n`
            const hasAnyDual = characterReferences.some((cr: any) => cr.hasDualReferences)
            const hasAnyDiptych = characterReferences.some((cr: any) => cr.hasWardrobeDiptych)
            if (hasAnyDiptych) {
              geminiPrompt += `${combinedCharacterReferenceInstruction(effectiveShotType)}\n`
            }
            if (hasAnyDual) {
              geminiPrompt += `${dualReferencePriorityBlock(effectiveShotType)}\n`
              const framingBlock = buildFramingAwareIdentityBlock(effectiveShotType)
              if (framingBlock) {
                geminiPrompt += `${framingBlock}\n`
              }
            }
            cappedImageReferences.forEach((ref) => {
              const matchingCharRef = characterReferences.find(
                (cr: any) => cr.name === ref.characterName
              )
              const subjectOrdinal = lookupSubjectOrdinal(characterReferences, ref.characterName)
              const identitySendIndexForChar = cappedImageReferences.find(
                (r) =>
                  r.characterName === ref.characterName &&
                  (r.refRole === 'identity' || r.refRole === 'wardrobe-diptych')
              )?.referenceId
              if (ref.refRole === 'wardrobe-diptych') {
                geminiPrompt += `- ${buildSceneImageDiptychLabel(
                  ref.characterName,
                  ref.referenceId,
                  subjectOrdinal
                )}\n`
                geminiPrompt += `  ${buildCombinedCharacterConsumptionLine(
                  ref.characterName,
                  subjectOrdinal ?? identitySendIndexForChar ?? ref.referenceId,
                  effectiveShotType
                )}\n`
                geminiPrompt += `  ${buildIdentityLockLine(
                  ref.characterName,
                  ref.referenceId,
                  subjectOrdinal
                )}\n`
                const hairLock =
                  matchingCharRef?.hairAnchor ?? matchingCharRef?.hairDescription
                if (hairLock) {
                  geminiPrompt +=
                    `  Hairstyle lock: ${hairLock} — do not restyle for framing or injuries.\n`
                }
              } else if (ref.refRole === 'identity') {
                geminiPrompt += `${buildIdentityReferencePromptLine(
                  ref.characterName,
                  ref.referenceId,
                  subjectOrdinal,
                  buildSceneImageIdentityLabel(
                    ref.characterName,
                    ref.referenceId,
                    subjectOrdinal
                  ),
                  effectiveShotType
                )}\n`
                const hairLock =
                  matchingCharRef?.hairAnchor ?? matchingCharRef?.hairDescription
                if (hairLock) {
                  geminiPrompt +=
                    `  Hairstyle lock: ${hairLock} — do not restyle for framing or injuries.\n`
                }
              } else if (matchingCharRef?.hasDualReferences) {
                geminiPrompt += `${buildWardrobeReferencePromptLine(
                  ref.characterName,
                  ref.referenceId,
                  subjectOrdinal,
                  buildSceneImageWardrobeLabel(
                    ref.characterName,
                    ref.referenceId,
                    subjectOrdinal
                  )
                )}\n`
              } else {
                geminiPrompt += `- ${buildSceneImageWardrobeLabel(
                  ref.characterName,
                  ref.referenceId,
                  subjectOrdinal
                )}\n  ${WARDROBE_TURNAROUND_CONSUMPTION_INSTRUCTION}\n`
              }
            })
            const distinctCharacterNames = [
              ...new Set(cappedImageReferences.map((ref) => ref.characterName)),
            ]
            if (distinctCharacterNames.length >= 2) {
              const wardrobeBindingEntries = distinctCharacterNames
                .map((characterName) => {
                  const identityRef = cappedImageReferences.find(
                    (r) =>
                      r.characterName === characterName &&
                      (r.refRole === 'identity' || r.refRole === 'wardrobe-diptych')
                  )
                  const wardrobeRef = cappedImageReferences.find(
                    (r) => r.characterName === characterName && r.refRole === 'wardrobe'
                  )
                  if (!identityRef) return null
                  const subjectOrdinal = lookupSubjectOrdinal(characterReferences, characterName)
                  if (subjectOrdinal == null) return null
                  return {
                    characterName,
                    subjectOrdinal,
                    identitySendIndex: identityRef.referenceId,
                    wardrobeSendIndex: wardrobeRef?.referenceId,
                    isDiptych: identityRef.refRole === 'wardrobe-diptych',
                  }
                })
                .filter(
                  (
                    entry
                  ): entry is {
                    characterName: string
                    subjectOrdinal: number
                    identitySendIndex: number
                    wardrobeSendIndex?: number
                    isDiptych?: boolean
                  } => entry != null
                )
              const wardrobeBindingSummary = buildWardrobeBindingSummary(wardrobeBindingEntries)
              if (wardrobeBindingSummary) {
                geminiPrompt += `${wardrobeBindingSummary}\n`
              }
            }
            const hasIdentityOnly = characterReferences.some(
              (cr: any) =>
                cr.identityImageUrl &&
                !cr.hasDualReferences &&
                !cr.hasWardrobeOnlyReference &&
                !cr.hasWardrobeDiptych
            )
            geminiPrompt += sceneIdentityBindPreamble({
              shotType: effectiveShotType,
              hasDiptych: hasAnyDiptych,
              hasDual: hasAnyDual,
              hasIdentityOnly,
            })
            geminiPrompt += `${EXPRESSION_OVERRIDE_INSTRUCTION}\n\n`
          }
          
          // Object reference instructions
          const selectedPropRefs = selectedReferenceImages.filter(
            (r) => r.propName && r.sendIndex
          )
          if (selectedPropRefs.length > 0) {
            geminiPrompt += buildPropReferenceMappingLines(selectedPropRefs)
          }
          
          // Location reference instructions
          if (cappedLocationReference?.imageUrl && cappedLocationEntry?.sendIndex) {
            const locationName =
              cappedLocationReference.location ||
              cappedLocationReference.name ||
              'Location'
            const locationToken =
              cappedLocationEntry.promptToken ||
              buildLocationPromptToken(cappedLocationEntry.sendIndex)
            const locationLabel = buildSceneImageLocationLabel(
              locationName,
              cappedLocationEntry.sendIndex,
              locationToken,
              locationShotOptions
            )
            geminiPrompt += `${buildLocationReferencePromptLine(locationName, cappedLocationEntry.sendIndex, locationLabel, {
              currentSetState: Boolean(cappedLocationReference.boundVersionId),
              shotType: locationShotOptions.shotType,
              promptToken: locationToken,
              actionFraming: locationShotOptions.actionFraming,
              emptyCast: locationShotOptions.emptyCast,
              locationDescription: cappedLocationReference.description,
              canonicalScale: cappedLocationReference.canonicalScale,
            })} Use token ${locationToken} in the scene prompt. Environment: "${locationName}". Match lighting to the scene prompt Style section.\n\n`
          }

          const scenePromptBody = stripReferenceImageMappingBlock(optimizedPrompt)
          const remappedNumbers = remapReferenceNumbersInPrompt(scenePromptBody, indexMap)
          const remappedOptimizedPrompt = useInterleavedProRefs
            ? remappedNumbers
            : remapLibraryPromptTokens(remappedNumbers, libraryTokenRewrites)
          const includeAttachedIdentityTraits = useInterleavedProRefs
          const stillRefs = stillRefsFromAttachedImages({
            selected: selectedReferenceImages,
            characterReferences,
            includeAttachedIdentityTraits,
            preferLibraryPromptTokens: useInterleavedProRefs,
          })
          const structuredStillRaw = isBeatFrame
            ? assembleStructuredStillPrompt({
                actionOrStructured: remappedOptimizedPrompt,
                refs: stillRefs,
                photorealisticAnchor: getPhotorealisticPromptAnchor(
                  resolvedGen.storyboardQuality,
                  artStyle
                ),
                artStyle,
                includeCandid: !isExplicitDirectToCameraBeat(beatForEmotion),
                // Exclusions belong in their own section mid-prompt. Passed as a
                // negative prompt they are appended last, so the request ends on
                // a list of things not to draw instead of the identity lock.
                exclusions: finalNegativePrompt,
                shotType: effectiveShotType,
                allowTypography,
                includeAttachedIdentityTraits,
                omitReferencesSection: useInterleavedProRefs,
                keepAttachedProps: Boolean(skipObjectAutoDetection),
              })
            : useInterleavedProRefs
              ? joinPromptBlocks(
                  formatImagesAboveBinding(
                    stillRefs.flatMap((ref) =>
                      ref.kind === 'person'
                        ? personBindingsForStillRef(ref)
                        : [{ role: ref.kind, token: ref.token, name: ref.name }]
                    )
                  ),
                  `${STILL_SECTION_TASK}\n${[
                    isPhotorealisticArtStyle(artStyle)
                      ? STILL_TASK_PRO_LEAD
                      : STYLIZED_STILL_TASK_PRO_LEAD,
                    ...(stillRefs.some((ref) => ref.kind === 'person')
                      ? [STILL_TASK_CHARACTER_LIKENESS_LOCK_LINE]
                      : []),
                    ...formatPairedIdentityLandmarkLines(stillRefs, effectiveShotType),
                  ].join('\n')}`,
                  remappedOptimizedPrompt
                )
              : // Reference-first binding leaves `person [N]` as the only mention of
                // the subject. The legend binds that token to the attached images;
                // Flash matches by send index in [REFERENCES].
                joinPromptBlocks(
                  formatStillReferencesLegend(stillRefs, effectiveShotType, {
                    includeAttachedIdentityTraits,
                  }),
                  stillRefs.some((ref) => ref.kind === 'person')
                    ? `${STILL_SECTION_TASK}\n${STILL_TASK_CHARACTER_LIKENESS_LOCK_LINE}`
                    : '',
                  remappedOptimizedPrompt
                )
          const structuredStill = isBeatFrame
            ? sanitizeBeatStillPrompt(structuredStillRaw)
            : structuredStillRaw
          promptForResponse = structuredStill
          logIdentityAnchors(stillRefs, characterReferences)
          console.log(
            '[Scene Image] Assembled scene prompt preview:',
            structuredStill.substring(0, 500)
          )
          const distinctCharacterNamesForBinding = [
            ...new Set(cappedImageReferences.map((ref) => ref.characterName)),
          ]
          let subjectBindingSummary = ''
          let subjectBindingEntries: Array<{
            characterName: string
            subjectOrdinal: number
            identitySendIndex: number
            wardrobeSendIndex?: number
            isDiptych?: boolean
          }> = []
          if (distinctCharacterNamesForBinding.length >= 2) {
            subjectBindingEntries = distinctCharacterNamesForBinding
              .map((characterName) => {
                const identityRef = cappedImageReferences.find(
                  (r) =>
                    r.characterName === characterName &&
                    (r.refRole === 'identity' || r.refRole === 'wardrobe-diptych')
                )
                const wardrobeRef = cappedImageReferences.find(
                  (r) => r.characterName === characterName && r.refRole === 'wardrobe'
                )
                if (!identityRef) return null
                const subjectOrdinal = lookupSubjectOrdinal(characterReferences, characterName)
                if (subjectOrdinal == null) return null
                return {
                  characterName,
                  subjectOrdinal,
                  identitySendIndex: identityRef.referenceId,
                  wardrobeSendIndex: wardrobeRef?.referenceId,
                  isDiptych: identityRef.refRole === 'wardrobe-diptych',
                }
              })
              .filter(
                (
                  entry
                ): entry is {
                  characterName: string
                  subjectOrdinal: number
                  identitySendIndex: number
                  wardrobeSendIndex?: number
                  isDiptych?: boolean
                } => entry != null
              )
            subjectBindingSummary = buildWardrobeBindingSummary(subjectBindingEntries)
          }
          const subjectCountGuardrail =
            subjectBindingEntries.length >= 2
              ? buildSubjectCountGuardrail(
                  subjectBindingEntries.map((entry) => ({
                    characterName: entry.characterName,
                    subjectOrdinal: entry.subjectOrdinal,
                  }))
                )
              : ''
          if (subjectCountGuardrail) {
            geminiPrompt += `${subjectCountGuardrail}\n\n`
          }
          if (subjectBindingSummary) {
            geminiPrompt += `${subjectBindingSummary}\n\n`
          }
          geminiPrompt += `SCENE PROMPT:\n${structuredStill}\n\n`
          
          geminiPrompt += `CRITICAL REQUIREMENTS:\n`
          if (!isBeatFrame) {
            // Beat frames already state candid action, expression, dual-priority,
            // and photoreal in [STILL]/[STYLE]/[EXCLUSIONS] plus the character
            // preamble. Restating them here is what made Flash refuse, then
            // recover on Pro looking like a Final frame (production 2026-09-15).
            geminiPrompt += `- ${beatFrameCandidActionConstraint(effectiveShotType)}\n`
            geminiPrompt += `- ${EXPRESSION_OVERRIDE_INSTRUCTION}\n`
          }
          geminiPrompt += `- Match character identity from identity reference images (bone structure, features, hair, skin tone, age, ethnicity — NOT facial expression)\n`
          geminiPrompt += `- ${ORIGINAL_ADULT_SUBJECT_REQUIREMENT}\n`
          const appearanceContinuitySection = buildSceneAppearanceContinuityPromptSection(
            characterReferences.map(
              (ref: { name: string; sceneAppearanceContinuity?: string }) => ({
                name: ref.name,
                continuity: ref.sceneAppearanceContinuity || '',
              })
            )
          )
          if (appearanceContinuitySection) {
            geminiPrompt += `- ${appearanceContinuitySection}\n`
            geminiPrompt +=
              '- Preserve wardrobe-visible scene marks (bruises, wounds, makeup wear) even when facial emotion changes between beats\n'
          }
          if (hairCompositionLock) {
            geminiPrompt += `- ${hairCompositionLock}\n`
          }
          if (subjectBindingSummary) {
            geminiPrompt +=
              '- Each person [N] must use ONLY their paired identity and wardrobe reference images.\n'
          }
          if (cappedImageReferences.length > 0) {
            const wardrobeReminders = characterReferences
              .filter((cr: any) => cr.defaultWardrobe && !cr.hasWardrobeReference)
              .map((cr: any) => `${cr.name}: "${cr.defaultWardrobe}"`)
            if (wardrobeReminders.length > 0) {
              geminiPrompt += `- WARDROBE MUST BE EXACT: ${wardrobeReminders.join('; ')}\n`
            }
            if (hasAnyDualRef && !isBeatFrame) {
              geminiPrompt += `- ${dualReferencePriorityBlock(effectiveShotType)}\n`
            }
            const wardrobeOnlyNames = characterReferences
              .filter((cr: any) => cr.hasWardrobeOnlyReference)
              .map((cr: any) => cr.name)
            if (wardrobeOnlyNames.length > 0) {
              geminiPrompt += `- WARDROBE-ONLY REFERENCE: ${wardrobeOnlyNames.join(', ')} — ${WARDROBE_TURNAROUND_CONSUMPTION_INSTRUCTION}\n`
            }
          }
          if (!allowTypography) {
            geminiPrompt += `- No dialogue captions, subtitles, or watermarks\n`
          }
          geminiPrompt += `- Match props and environment to their reference images\n`
          if (cappedLocationReference?.imageUrl) {
            const stillAction = parseStillPromptSource(structuredStill).actionFraming
            const emptyCast = stillActionHasEmptyCast(stillAction)
            const shot = resolveStillShotClass(effectiveShotType, stillAction)
            geminiPrompt += isObjectInsertLocationShot({
              shotType: effectiveShotType,
              actionFraming: stillAction,
              emptyCast,
            })
              ? '- Location: match near-field materials and the mounting surface from the location reference; do not pull back to a wide establishing shot\n'
              : shot.isDetail
              ? '- Location background: match ambient lighting tone and color palette of the location reference in shallow-focus background bokeh\n'
              : '- Location background: match the wide-angle location reference for layout, furniture placement, and color palette\n'
          }
          if (!isBeatFrame && (artStyle || 'photorealistic').trim() === 'photorealistic') {
            geminiPrompt +=
              '- Output must look like a live-action photograph or film frame, NOT illustration, NOT storyboard sketch, NOT cartoon or anime\n'
            const avoidTerms = getArtStyleNegativeTerms(artStyle)
            if (avoidTerms) {
              geminiPrompt += `- AVOID: ${avoidTerms}\n`
            }
          }

          if (allReferenceImages.length > 0 || isBeatFrame) {
            geminiPrompt = joinPromptBlocks(subjectCountGuardrail, structuredStill)
          }

          if (isBeatFrame) {
            geminiPrompt = sanitizeBeatStillPrompt(geminiPrompt)
          }

          if (isCreativeStillGeneration(stillGenerationMode)) {
            if (!getKlingFallbackProvider()) {
              return NextResponse.json(
                {
                  success: false,
                  error: CREATIVE_KLING_UNAVAILABLE_MESSAGE,
                  code: CREATIVE_KLING_UNAVAILABLE_CODE,
                },
                { status: 422 }
              )
            }
            const characterOrdinals = characterReferences
              .map((ref: { name?: string; subjectOrdinal?: number }) => ({
                name: String(ref.name || ''),
                subjectOrdinal: ref.subjectOrdinal,
              }))
              .filter((entry: { name: string }) => Boolean(entry.name))
            const klingResult = await generateKlingOmniStill({
              prompt: geminiPrompt,
              selectedReferences: selectedReferenceImages,
              characterOrdinals,
              characterLibrary: characterObjects,
              characterWardrobes: effectiveCharacterWardrobes,
              projectId,
              resolution:
                effectiveImageSize === '1K' || useFlashDraftTier ? '1k' : '2k',
            })
            base64Image = klingResult.imageBase64
            generationModelId = klingResult.modelId
            generationProvider = 'kling'
            wasPolicyFallback = true
            promptForResponse = geminiPrompt
          } else {
            const sanitizedGeminiPrompt = isBeatFrame
              ? sanitizeBeatStillPrompt(geminiPrompt)
              : geminiPrompt
            const rawVertexPrompt = useInterleavedProRefs
              ? joinPromptBlocks(subjectCountGuardrail, structuredStill)
              : sanitizedGeminiPrompt
            const vertexLint = lintShotPromptConsistency({
              prompt: rawVertexPrompt,
              assetKind: 'still',
            })
            if (vertexLint.changed) {
              console.log(
                `[Scene Image] Pre-flight linter repaired still prompt (${vertexLint.issues.map((i) => i.code).join(', ')})`
              )
            }
            const isPhotoreal = isPhotorealisticArtStyle(artStyle)
            const vertexPrompt = sanitizePromptForGeminiMultimodal(
              vertexLint.changed ? vertexLint.sanitizedPrompt : rawVertexPrompt,
              { isPhotorealistic: isPhotoreal }
            )
            const vertexNegativePrompt = sanitizePhotorealNegativeTermsForGemini(
              finalNegativePrompt,
              { isPhotorealistic: isPhotoreal }
            )

            const preppedReferenceImages = await overlayLocationScaleOnReferenceImages(
              allReferenceImages.length > 0
                ? await cropIdentityReferenceImagesForPro(allReferenceImages)
                : allReferenceImages
            )
            const vertexReferenceImages: VertexReferenceImage[] = preppedReferenceImages.map((ref) => ({
              imageUrl: ref.imageUrl,
              name: ref.name,
              ...(ref.base64Image ? { base64Image: ref.base64Image } : {}),
              ...(ref.mimeType ? { mimeType: ref.mimeType } : {}),
              ...(ref.proIdentityCrop ? { proIdentityCrop: ref.proIdentityCrop } : {}),
            }))
            const vertexResult = await generateImageWithVertexKlingFallback({
              prompt: vertexPrompt,
              aspectRatio: '16:9',
              imageSize: effectiveImageSize,
              referenceImages: vertexReferenceImages,
              ...(isBeatFrame || !vertexNegativePrompt
                ? {}
                : { negativePrompt: vertexNegativePrompt }),
              ...(effectiveImageTier ? { modelTier: effectiveImageTier } : {}),
              ...(effectiveImageTier !== 'eco'
                ? {
                    thinkingLevel:
                      isWideEstablishingShotType(effectiveShotType) ||
                      characterObjects.length >= 2
                        ? 'high'
                        : 'medium',
                  }
                : {}),
              failFastOnRateLimit:
                requestedFailFastOnRateLimit === false
                  ? false
                  : Boolean(requestedFailFastOnRateLimit ?? skipLikenessValidation),
              requireAllReferenceImages: allReferenceImages.length > 0,
              policyMaxAttempts: resolveVertexStillPolicyAttempts(stillGenerationMode),
              skipProductionStillFraming: isBeatFrame,
              shotType: effectiveShotType,
              allowTypography,
              deadlineAt: imageDeadlineAt,
              signal: req.signal,
            })

            base64Image = vertexResult.imageBase64
            generationModelId = vertexResult.modelId
            generationProvider = vertexResult.generationProvider
            wasPolicyFallback = false
            if (vertexResult.policyRefusalRecovered === true) {
              console.warn(
                `[Scene Image] ⚠️  Frame was content-refused before it rendered; ${vertexResult.modelId} produced it from softened wording. Expect identity drift — the refused content is why references get ignored.`
              )
            }
          }
        } else {
          console.log('[Scene Image] Using Vertex Imagen text-to-image (no reference images)')
          const imagenStillRaw = isBeatFrame
            ? assembleStructuredStillPrompt({
                actionOrStructured: optimizedPrompt,
                refs: characterReferencesForImages
                  .filter((ref: { promptToken?: string; name?: string }) => ref.promptToken && ref.name)
                  .map((ref: CharacterReferenceForTraits & { promptToken: string; name: string }) => ({
                    kind: 'person' as const,
                    token: ref.promptToken,
                    name: ref.name,
                    roleLabel: 'identity',
                    identityTraits: buildIdentityTraitsClause(ref),
                    wardrobeClause: formatWardrobeLegendClause(
                      ref.wardrobeDescription || ref.defaultWardrobe
                    ),
                  })),
                photorealisticAnchor: getPhotorealisticPromptAnchor(
                  resolvedGen.storyboardQuality,
                  artStyle
                ),
                artStyle,
                includeCandid: !isExplicitDirectToCameraBeat(beatForEmotion),
                shotType: effectiveShotType,
                allowTypography,
              })
            : optimizedPrompt
          const imagenStillLint = lintShotPromptConsistency({
            prompt: isBeatFrame ? sanitizeBeatStillPrompt(imagenStillRaw) : imagenStillRaw,
            assetKind: 'still',
          })
          if (imagenStillLint.changed) {
            console.log(
              `[Scene Image] Pre-flight linter repaired text-only still prompt (${imagenStillLint.issues.map((i) => i.code).join(', ')})`
            )
          }
          const imagenStill = imagenStillLint.sanitizedPrompt
          promptForResponse = imagenStill
          if (isCreativeStillGeneration(stillGenerationMode)) {
            if (!getKlingFallbackProvider()) {
              return NextResponse.json(
                {
                  success: false,
                  error: CREATIVE_KLING_UNAVAILABLE_MESSAGE,
                  code: CREATIVE_KLING_UNAVAILABLE_CODE,
                },
                { status: 422 }
              )
            }
            const klingResult = await generateKlingOmniStill({
              prompt: imagenStill,
              selectedReferences: [],
              projectId,
              resolution:
                effectiveImageSize === '1K' || useFlashDraftTier ? '1k' : '2k',
            })
            base64Image = klingResult.imageBase64
            generationModelId = klingResult.modelId
            generationProvider = 'kling'
            wasPolicyFallback = true
          } else {
            const isPhotoreal = isPhotorealisticArtStyle(artStyle)
            const imagenPrompt = sanitizePromptForGeminiMultimodal(imagenStill, {
              isPhotorealistic: isPhotoreal,
            })
            const vertexNegativePrompt = sanitizePhotorealNegativeTermsForGemini(
              finalNegativePrompt,
              { isPhotorealistic: isPhotoreal }
            )
            const effectivePersonGeneration = effectiveExcludeCharacters
              ? 'dont_allow'
              : personGeneration || 'allow_adult'
            base64Image = await generateImageWithGemini(imagenPrompt, {
              aspectRatio: '16:9',
              numberOfImages: 1,
              imageSize: effectiveImageSize,
              quality: effectiveImagenQuality,
              personGeneration: effectivePersonGeneration,
              ...(isBeatFrame || !vertexNegativePrompt
                ? {}
                : { negativePrompt: vertexNegativePrompt }),
              deadlineAt: imageDeadlineAt,
              signal: req.signal,
            })
            generationModelId = GEMINI_IMAGE_MODELS.flash
            generationProvider = 'vertex'
          }
        }
        
        // Success - break out of retry loop
        if (base64Image) {
          break
        }
        
      } catch (error: any) {
        const errorMessage = error?.message || String(error)
        console.error(`[Scene Image] Generation attempt ${generationAttempt} failed:`, errorMessage)

        if (isVertexImageAbortedByClient(error, req.signal)) {
          console.warn('[Scene Image] abortedByClient — stopping Vertex without retry', {
            ...logContext,
            elapsedMs: Date.now() - routeStart,
          })
          throw error
        }

        const errorLower = errorMessage.toLowerCase()
        const isTransientError = isTransientExpressImageError(error)
        const isRateLimitError = isExpressImageRateLimitError(error)
        const status = resolveExpressImageErrorStatus(error)

        // Vertex already ran its identity-ref 429 ladder — do not outer-retry into another burst.
        if (isIdentityRefRateLimitExhausted(error)) {
          console.warn(
            '[Scene Image] Identity-ref rate limit exhausted inside Vertex client; skipping outer retry burst'
          )
          throw error
        }

        if (isTransientError && generationAttempt < maxGenerationAttempts) {
          if (Date.now() - routeStart > ROUTE_TIME_BUDGET_MS) {
            console.warn(
              `[Scene Image] Route time budget exceeded (${ROUTE_TIME_BUDGET_MS}ms), skipping further retries`
            )
            throw error
          }
          const retryDelay =
            rateLimitBackoffMs[generationAttempt - 1] ??
            rateLimitBackoffMs[rateLimitBackoffMs.length - 1]
          const retryReason = isRateLimitError
            ? 'Vertex rate limit'
            : status === 504
              ? 'Vertex transient error (504 gateway timeout)'
              : status === 502 || status === 503
                ? `Vertex transient error (HTTP ${status})`
                : 'Vertex transient error'
          console.log(
            `[Scene Image] ${retryReason} (attempt ${generationAttempt}/${maxGenerationAttempts}). Retrying after ${retryDelay}ms...`
          )
          await new Promise((resolve) => setTimeout(resolve, retryDelay))
          continue
        }

        const isReferenceImageError =
          !isTransientError &&
          (errorLower.includes('failed to download reference') ||
            errorLower.includes('reference image') ||
            (errorLower.includes('reference') &&
              (errorLower.includes('not found') ||
                errorLower.includes('access') ||
                errorLower.includes('permission'))))

        if (isReferenceImageError && generationAttempt < maxGenerationAttempts) {
          if (Date.now() - routeStart > ROUTE_TIME_BUDGET_MS) {
            console.warn(
              `[Scene Image] Route time budget exceeded (${ROUTE_TIME_BUDGET_MS}ms), skipping further retries`
            )
            throw error
          }
          const retryDelay = 1000 * Math.pow(2, generationAttempt - 1)
          console.log(
            `[Scene Image] Reference image access error. Retrying after ${retryDelay}ms...`
          )
          await new Promise((resolve) => setTimeout(resolve, retryDelay))
          continue
        }

        throw error
      }
    }
    

    if (!base64Image) {
      throw new Error('Failed to generate image after all retry attempts')
    }

    // Upload to Vercel Blob storage
    imageUrl = await uploadImageToBlob(
      base64Image,
      `scenes/scene-${Date.now()}.png`
    )

    console.log('[Scene Image] ✓ Image generated and uploaded')

    // The uploaded still is the result. A likeness or adherence vision call
    // held this request after the image existed and, on drift, spent a second
    // generation. The user can see whether the plates landed.

    // Calculate workflow sync hashes for tracking staleness
    const basedOnDirectionHash = sceneData ? generateDirectionHash(sceneData) : undefined
    const basedOnReferencesHash = sceneData ? generateImageSourceHash(sceneData) : undefined

    // 3. Settle escrowed credits on success (fail-closed)
    const isProStill =
      isDesignerGeminiImageModel(generationModelId) ||
      generationModelId.toLowerCase().includes('pro') ||
      resolvedGen.storyboardQuality === 'final'
    const normalizedFinalSize = String(effectiveImageSize || (isProStill ? '2K' : '1K')).toLowerCase()
    const isFinal4K = normalizedFinalSize === '4k' || normalizedFinalSize === '8k'
    const finalResolution =
      normalizedFinalSize === '8k'
        ? '8k'
        : normalizedFinalSize === '4k'
          ? '4k'
          : !useFlashDraftTier && (isProStill || normalizedFinalSize === '2k')
            ? '2k'
            : '1k'
    const isFinalNanoBanana = generationModelId.toLowerCase().includes('nano-banana')
    const effectiveFloorCredits =
      generationProvider === 'kling'
        ? IMAGE_CREDITS.FAL_KLING_IMAGE
        : isFinalNanoBanana
          ? undefined
          : isFinal4K
            ? IMAGE_CREDITS.PRO_IMAGE_4K
            : isProStill
              ? IMAGE_CREDITS.FINAL_FRAME_GENERATION
              : IMAGE_CREDITS.IMAGEN_4
    const finalQuote = await resolveGenerationQuote({
      kind: 'still',
      model: generationModelId,
      resolution: finalResolution,
      imageCount: 1,
      floorCredits: effectiveFloorCredits,
      userId: userId ?? null,
    })
    const settlementMeta = {
      label: generationProvider === 'kling' ? 'kling_image_generate' : 'vertex_image_generate',
      sceneIndex,
      assetCategory: 'stills',
      resolution: isFinal4K ? '4k' : '1080p',
      model: generationModelId,
      provider: generationProvider,
      stillPolicyMode: stillGenerationMode ?? 'auto',
    }
    const captured = await CreditService.captureHold({
      holdId: activeHoldId!,
      finalAmount: finalQuote.credits,
      reason: 'ai_usage',
      ref: projectId || null,
      meta: settlementMeta,
    })
    activeHoldId = null
    creditsCharged = captured.charged

    const settledRunId = activeRunId
    activeRunId = null
    await recordProviderRunFinish({
      runId: settledRunId,
      status: 'succeeded',
      unitsBilled: 1,
      unitType: 'per_image',
      estimatedCogsUsd: finalQuote.cogsUsd,
      ledgerId: captured.ledgerId,
      chargedCredits: creditsCharged,
      httpStatus: 200,
      meta: settlementMeta,
    })
    await logProviderCost({
      userId: userId!,
      operation: finalQuote.operation,
      provider: 'sceneflow-ai',
      model: generationModelId,
      creditsCharged,
      providerCostUsd: finalQuote.cogsUsd,
      marginPercent: 0,
      imageCount: 1,
      projectId: projectId || undefined,
      byok: false,
      resolution: isFinal4K ? '4k' : '1080p',
      vendor: inferVendorFromProviderOrModel(generationProvider, generationModelId),
      timestamp: new Date(),
    })
    console.log(`[Scene Image] Charged ${creditsCharged} credits to user ${userId}`)

    // Get updated balance for response
    let newBalance: number | undefined
    try {
      const breakdown = await CreditService.getCreditBreakdown(userId!)
      newBalance = breakdown.total_credits
    } catch {
      // Ignore balance lookup errors
    }

    const response: any = {
      success: true,
      imageUrl,
      model: generationModelId,
      quality: quality,
      provider: generationProvider,
      wasPolicyFallback,
      stillPolicyMode: stillPolicyMode ?? null,
      storage: 'vercel-blob',
      // Include hashes for workflow sync tracking
      basedOnDirectionHash,
      basedOnReferencesHash,
      // AI intelligence info
      usedAIIntelligence,
      // Credit info
      creditsCharged,
      creditsBalance: newBalance,
      prompt: promptForResponse,
      frameType: isDialogueFrame ? 'dialogue' : isCustomFrame ? 'custom' : isBeatFrame ? 'beat' : 'establishing',
      ...(isDialogueFrame ? { dialogueIndex } : {}),
      ...(isCustomFrame ? { customFrameId } : {}),
      ...(isBeatFrame ? { beatIndex: effectiveBeatIndex, frameRole: frameRole || 'start' } : {}),
    }

    console.log('[Scene Image] Generation succeeded', {
      ...logContext,
      usedAIIntelligence,
      model: generationModelId,
      elapsedMs: Date.now() - routeStart,
    })

    // Phase 1B: Decoupled post-response VLM continuity audit (zero sync latency,
    // zero resampling, never blocks or holds the Vertex image lane).
    if (
      isBeatFrame &&
      (frameRole || 'start') === 'start' &&
      projectId &&
      typeof sceneIndex === 'number' &&
      sceneIndex >= 0 &&
      asyncAuditPlates.length > 0
    ) {
      scheduleAsyncStillContinuityAudit({
        projectId,
        sceneIndex,
        beatId: beatForEmotion?.beatId ?? beatId ?? null,
        beatIndex: effectiveBeatIndex >= 0 ? effectiveBeatIndex : null,
        imageUrl,
        shotType: effectiveShotType,
        plates: asyncAuditPlates,
      })
    }

    return NextResponse.json(response)
  } catch (error: any) {
    // Release any pending credit hold and finalize telemetry on failure
    if (activeHoldId || activeRunId) {
      const errMsg = String(error?.message || '')
      const isQuota =
        errMsg.includes('quota') ||
        errMsg.includes('Quota exceeded') ||
        errMsg.includes('RESOURCE_EXHAUSTED') ||
        errMsg.includes('429')
      const errCode = isQuota
        ? 'RATE_LIMITED'
        : String(error?.code || error?.name || 'IMAGE_GENERATION_FAILED').slice(0, 128)
      if (activeHoldId) {
        await CreditService.releaseHold({
          holdId: activeHoldId,
          reason: errCode,
        }).catch((relErr: unknown) =>
          console.error('[Scene Image] Failed to release credit hold on error:', relErr)
        )
        activeHoldId = null
      }
      if (activeRunId) {
        await recordProviderRunFinish({
          runId: activeRunId,
          status: isQuota ? 'rate_limited' : 'failed',
          httpStatus: isQuota ? 429 : 500,
          errorCode: errCode,
          estimatedCogsUsd: 0,
          chargedCredits: 0,
        })
        activeRunId = null
      }
    }

    if (error instanceof WorkspaceSpendForbiddenError || error?.code === 'WORKSPACE_SPEND_FORBIDDEN') {
      return NextResponse.json(
        {
          success: false,
          error: error.message || 'You do not have permission to spend credits on this project',
          code: 'WORKSPACE_SPEND_FORBIDDEN',
        },
        { status: 403 }
      )
    }

    if (
      error instanceof ProjectCreditCapError ||
      error?.code === 'PROJECT_CREDIT_CAP_REACHED' ||
      error?.code === 'PM_MONTHLY_CREDIT_LIMIT_REACHED'
    ) {
      return NextResponse.json(
        {
          success: false,
          error: error.message || 'Project credit cap reached',
          code: error.code || 'PROJECT_CREDIT_CAP_REACHED',
        },
        { status: 402 }
      )
    }

    if (error?.message === 'INSUFFICIENT_CREDITS') {
      const breakdown = userId
        ? await CreditService.getCreditBreakdown(userId).catch(() => ({ total_credits: 0 }))
        : { total_credits: 0 }
      return NextResponse.json(
        {
          success: false,
          error: 'Insufficient credits',
          code: 'INSUFFICIENT_CREDITS',
          required: activeRequiredCredits,
          balance: breakdown.total_credits,
          suggestedTopUp: { pack: 'quick_fix', name: 'Quick Fix', price: 25, credits: 2000 },
        },
        { status: 402 }
      )
    }

    console.error('[Scene Image] Error:', error)
    console.error('[Scene Image] Error stack:', error.stack)
    console.error('[Scene Image] Error details:', {
      message: error.message,
      name: error.name,
      code: error.code,
      statusCode: error.statusCode
    })

    if (isVertexImageAbortedByClient(error, req.signal)) {
      console.warn('[Scene Image] abortedByClient', {
        ...logContext,
        elapsedMs: Date.now() - routeStart,
      })
      return NextResponse.json(
        {
          success: false,
          error: 'Request aborted',
          errorType: 'abortedByClient',
          retryable: false,
        },
        { status: 499 }
      )
    }
    
    // Check if it's a quota error
    const isQuotaError = error.message?.includes('quota') || 
                        error.message?.includes('Quota exceeded') ||
                        error.message?.includes('RESOURCE_EXHAUSTED') ||
                        error.message?.includes('429')
    
    if (isQuotaError) {
      console.warn('[Scene Image] Quota/rate limit — client may retry', {
        ...logContext,
        errorType: 'rateLimited',
        googleError: error.message?.substring(0, 300),
        elapsedMs: Date.now() - routeStart,
      })
      const quotaGuidance = await evaluateGenerationErrorForApi({
        mediaType: 'still',
        rawError: error.message,
        statusCode: 429,
        errorCode: 'quota',
      })
      return NextResponse.json({
        success: false,
        error: quotaGuidance.explanation,
        userGuidance: quotaGuidance,
        technicalDetails: error.message,
        errorType: 'quota',
        googleError: error.message,
        retryable: true,
        documentation: 'https://cloud.google.com/vertex-ai/docs/quotas'
      }, { status: 429 })
    }

    if (
      error instanceof ContentPolicyExhaustedError ||
      error?.name === 'ContentPolicyExhaustedError' ||
      isVertexContentPolicyError(error?.message)
    ) {
      const policyGuidance = await evaluateGenerationErrorForApi({
        mediaType: 'still',
        rawError: error?.message,
        statusCode: 422,
        errorCode: IMAGE_CONTENT_POLICY_CODE,
      })
      return NextResponse.json(
        {
          success: false,
          error: IMAGE_CONTENT_POLICY_USER_MESSAGE,
          code: IMAGE_CONTENT_POLICY_CODE,
          userGuidance: policyGuidance,
          technicalDetails: error?.message,
        },
        { status: 422 }
      )
    }

    if (
      error?.message === CREATIVE_KLING_UNAVAILABLE_MESSAGE ||
      error?.code === CREATIVE_KLING_UNAVAILABLE_CODE
    ) {
      const klingGuidance = await evaluateGenerationErrorForApi({
        mediaType: 'still',
        rawError: CREATIVE_KLING_UNAVAILABLE_MESSAGE,
        statusCode: 422,
        errorCode: CREATIVE_KLING_UNAVAILABLE_CODE,
      })
      return NextResponse.json(
        {
          success: false,
          error: CREATIVE_KLING_UNAVAILABLE_MESSAGE,
          code: CREATIVE_KLING_UNAVAILABLE_CODE,
          userGuidance: klingGuidance,
          technicalDetails: error?.message,
        },
        { status: 422 }
      )
    }
    
    // Evaluate raw upstream error into concise creator-facing guidance while preserving technicalDetails
    const rawMessage = error.message || 'Failed to generate scene image'
    const detailedError = `${rawMessage}${error.code ? ` (Code: ${error.code})` : ''}${error.statusCode ? ` (Status: ${error.statusCode})` : ''}`
    const userGuidance = await evaluateGenerationErrorForApi({
      mediaType: 'still',
      rawError: detailedError,
      statusCode: typeof error.statusCode === 'number' ? error.statusCode : 500,
      errorCode: typeof error.code === 'string' ? error.code : undefined,
    })
    const httpStatus =
      userGuidance.category === 'timeout'
        ? 504
        : userGuidance.category === 'provider_unavailable'
          ? 503
          : 500
    
    return NextResponse.json({
      success: false,
      error: userGuidance.explanation,
      userGuidance,
      technicalDetails: detailedError,
      errorType: 'api',
      errorDetails: {
        originalMessage: error.message,
        code: error.code,
        statusCode: error.statusCode,
        name: error.name
      }
    }, { status: httpStatus })
  }
}

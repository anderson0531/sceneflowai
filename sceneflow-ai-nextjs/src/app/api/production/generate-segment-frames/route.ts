import { NextRequest, NextResponse } from 'next/server'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
// NOTE: Vertex AI Imagen import removed - using Gemini Studio exclusively due to Vertex auth issues
// import { callVertexAIImagen } from '@/lib/vertexai/client'
import { generateImageWithGeminiStudio, editImageWithGeminiStudio } from '@/lib/gemini/geminiStudioImageClient'
import { uploadImageToBlob } from '@/lib/storage/blob'
import { evaluateGenerationErrorForApi } from '@/lib/errors/generationErrorServerEvaluator'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import {
  inferActionType, 
  getActionWeights,
  buildEndFramePrompt,
  enhancePrompt,
  determineTransitionType,
  buildKeyframePrompt,
  type KeyframeContext
} from '@/lib/intelligence'
import { buildPreVisEndFrameEditInstruction } from '@/lib/vision/framePromptBaseline'
import { artStylePresets } from '@/constants/artStylePresets'
import type { TransitionType, ActionType, AnchorStatus } from '@/components/vision/scene-production/types'
import type { DetailedSceneDirection } from '@/types/scene-direction'
import {
  buildSimplifiedBeatFramePrompt,
  mergeBeatFrameNegativePrompt,
  resolveSceneHeadshotsForBeatCharacters,
} from '@/lib/character/sceneCharacterHeadshot'
import {
  bindingsFromReferenceRecords,
  formatImagesAboveBinding,
  formatNextImageCaption,
  rewriteVisualNamesToTokens,
} from '@/lib/vision/referenceImageBinding'
import { formatConsistentWardrobeDescription } from '@/lib/character/characterReferenceAssembly'
import {
  composeIdentityWardrobeDiptych,
  composeIdentityWardrobePipFromDiptychUrl,
  cropIdentityReferenceImagesForPro,
} from '@/lib/character/composeIdentityWardrobeDiptych'
import { overlayLocationScaleOnReferenceImages } from '@/lib/vision/locationScaleOverlay'
import {
  formatLocationScaleDescriptor,
  type LocationCanonicalScale,
} from '@/lib/imagen/locationScaleClause'
import {
  buildWideShotCameraPhysicsLines,
  EXPLICIT_FLOOR_GROUNDING_LINE,
  formatMultiCharacterHeightLock,
  isWideOrFullBodyShotType,
  LIGHTING_DIRECTION_HARMONY_LINE,
} from '@/lib/imagen/proportionalScaleLock'
import {
  sanitizeBeatStillPrompt,
  sanitizePhotorealNegativeTermsForGemini,
  sanitizePromptForGeminiMultimodal,
} from '@/lib/imagen/sanitizeBeatStillPrompt'
import { lintShotPromptConsistency } from '@/lib/vision/lintShotPromptConsistency'
import { applyInterleavedPairCaptionsToNamedImages } from '@/lib/imagen/interleavedReferencePair'
import {
  STILL_SECTION_TASK,
  STILL_TASK_PRO_LEAD,
  STYLIZED_STILL_TASK_PRO_LEAD,
} from '@/lib/imagen/structuredStillPrompt'
import { buildArtStyleSpecFromValue, isPhotorealisticArtStyle } from '@/lib/artStyle/globalArtStyle'
import { getArtStyleNegativeTerms, resolveProjectArtStyle } from '@/lib/vision/artStyle'
import Project from '@/models/Project'
import { ensureDatabaseConnection } from '@/config/database'
import {
  formatVisualExpressionCue,
  parsePerformanceCue,
  stripAllCues,
} from '@/lib/scene/performanceCues'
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
  isCreativeStillGeneration,
  parseStillGenerationMode,
} from '@/lib/generation/stillPolicy'
import type { PrioritizedReferenceImage } from '@/lib/vision/referenceLimits'
import { IMAGE_CREDITS } from '@/lib/credits/creditCosts'
import {
  GEMINI_IMAGE_MODELS,
  resolveDesignerGeminiImageModel,
  resolveDraftGeminiImageModel,
} from '@/lib/config/modelConfig'

function isValidInternalFrameRequest(req: NextRequest): boolean {
  const jobSecret = process.env.INTERNAL_JOB_SECRET || 'sceneflow-internal'
  const apiSecret = process.env.INTERNAL_API_SECRET?.trim()
  const jobHeader = req.headers.get('x-internal-job')?.trim()
  const apiKeyHeader = req.headers.get('x-internal-api-key')?.trim()
  if (jobHeader && jobHeader === jobSecret) return true
  if (apiSecret && apiKeyHeader && apiKeyHeader === apiSecret) return true
  return false
}

export const maxDuration = 120 // 2 minutes for potentially generating both frames
export const runtime = 'nodejs'

/** Pure decision for whether to preserve an existing Pre-Vis start frame. */
export function resolveStartFrameGenerationPlan(params: {
  frameType: 'start' | 'end' | 'both'
  providedStartFrameUrl?: string | null
  forceRegenerateStart?: boolean
  startTransitionMode?: 'camera_cut' | 'continuous' | 'none'
  previousEndFrameUrl?: string | null
}): { skipStartGeneration: boolean; preservedStartUrl?: string } {
  const preservedStartUrl = params.providedStartFrameUrl?.trim() || undefined
  // Explicit continuous shot copying previous segment's end frame must never be shadowed by an older Pre-Vis still.
  const copyPrevEndAsStart =
    params.startTransitionMode === 'continuous' && Boolean(params.previousEndFrameUrl?.trim())
  const skipStartGeneration =
    !copyPrevEndAsStart &&
    !!preservedStartUrl &&
    (params.frameType === 'both' ||
      (params.frameType === 'start' && !params.forceRegenerateStart))
  return { skipStartGeneration, preservedStartUrl }
}

/**
 * Automated end-frame edit uses the start frame as the sole source image.
 * Character/object references belong in manual ImageEditModal refinement only.
 */
export function resolveEndFrameEditReferenceImage(_args: {
  characters: Array<{ referenceUrl?: string }>
  startFrameReference: string
}): string | undefined {
  return undefined
}

/** Extract directed emotion for a character from segment dialogue / emotional arc. */
export function resolveCharacterEmotionForBeat(
  characterName: string,
  segmentContent?: FrameGenerationRequest['segmentContent']
): string | undefined {
  if (!segmentContent) return undefined

  const matchingLines = (segmentContent.dialogueLines || []).filter(
    (line) => line.character?.toLowerCase() === characterName.toLowerCase()
  )

  for (let i = matchingLines.length - 1; i >= 0; i--) {
    const line = matchingLines[i]
    if (line.emotion?.trim()) return line.emotion.trim()
    const lineText = ('text' in line ? line.text : (line as { line?: string }).line) || ''
    const fromCue = parsePerformanceCue(lineText).visualExpression
    if (fromCue) return fromCue
  }

  return segmentContent.emotionalArc?.end?.trim() || segmentContent.emotionalArc?.start?.trim()
}

interface FrameGenerationRequest {
  // Required fields
  sceneId: string
  segmentId: string
  segmentIndex: number
  actionPrompt: string
  duration: number
  
  // Which frame to generate
  frameType: 'start' | 'end' | 'both'
  
  // Transition from previous segment (affects start frame generation)
  transitionType?: TransitionType
  
  // Reference images
  previousEndFrameUrl?: string | null  // For CONTINUE transitions
  sceneImageUrl?: string | null         // Fallback reference
  startFrameUrl?: string | null         // Required for end frame generation
  /** Beat-level Pre-Vis visual prompt (storyboardImagePrompt) */
  startFramePrompt?: string | null
  /** Beat-level end-frame delta from derive-segments */
  endFramePrompt?: string | null
  beatId?: string | null

  // Character data for identity lock
  characters?: Array<{
    name: string
    appearance?: string
    ethnicity?: string
    age?: string
    height?: string
    wardrobe?: string
    wardrobeAccessories?: string
    referenceUrl?: string
    /** Pre-generated scene wardrobe headshot — skips on-the-fly generation */
    sceneHeadshotUrl?: string
    wardrobeReferenceUrl?: string
    hasDualReferences?: boolean
    hasCostumeReference?: boolean
    emotion?: string
    hairStyle?: string
    hairColor?: string
    characterRecord?: Record<string, unknown>
    selectedWardrobeId?: string
  }>
  
  /** Scene index (0-based) for wardrobe resolution */
  sceneIndex?: number
  /** Full scene record for wardrobe resolution */
  sceneRecord?: Record<string, unknown> | null
  
  // Scene context for prompt enhancement
  sceneContext?: {
    location?: string
    timeOfDay?: string
    atmosphere?: string
    lighting?: string
    heading?: string
  }
  
  // Trigger reason (for transition type determination)
  triggerReason?: string
  
  // Aspect ratio
  aspectRatio?: '16:9' | '9:16' | '1:1'
  
  // NEW: User customization options from FramePromptDialog
  customPrompt?: string          // User-edited prompt to use instead of actionPrompt
  negativePrompt?: string        // Elements to avoid in generation
  usePreviousEndFrame?: boolean  // Copy previous end frame as start frame (skip generation)
  startTransitionMode?: 'camera_cut' | 'continuous' | 'none'
  /** When true, regenerate start even if startFrameUrl (Pre-Vis) is already set */
  forceRegenerateStart?: boolean
  
  // NEW: Visual setup from guided mode (for prompt construction)
  visualSetup?: {
    location: string
    timeOfDay: string
    weather: string
    atmosphere: string
    shotType: string
    cameraAngle: string
    lighting: string
  }
  
  // NEW: Scene direction for intelligent prompt building
  sceneDirection?: DetailedSceneDirection | null
  
  // Shot metadata for keyframe rules
  previousShotType?: string      // For shot consistency on CONTINUE
  isPanTransition?: boolean      // Whether this is a pan/dolly transition
  
  // Object references (auto-detected from segment text for prop/set consistency)
  objectReferences?: Array<{
    name: string
    description?: string
    category?: 'prop' | 'vehicle' | 'set-piece' | 'costume' | 'technology' | 'other'
    importance?: 'critical' | 'important' | 'background'
    imageUrl?: string
  }>
  
  // Location references for environment consistency (from dialog selection)
  locationReferences?: Array<{
    name: string
    description?: string
    imageUrl?: string
    canonicalScale?: LocationCanonicalScale
  }>
  
  // Art style for frame generation (default: photorealistic)
  artStyle?: string
  
  // Phase 8: Per-segment direction with keyframe-specific descriptions
  segmentDirection?: {
    keyframeStartDescription?: string
    keyframeEndDescription?: string
    environmentDescription?: string
    colorPalette?: string
    depthOfField?: string
    shotType?: string
    cameraMovement?: string
    emotionalBeat?: string
    lightingMood?: string
    isNoTalent?: boolean
    talentAction?: string
  } | null
  
  // Model quality tier for generation
  modelTier?: 'eco' | 'designer' | 'director'
  
  // Thinking level for complex prompts
  thinkingLevel?: 'low' | 'high'

  /** Frames Standard | Creative generation mode. Legacy stillPolicyMode still accepted. */
  stillPolicyMode?: 'safety' | 'creative' | 'standard'
  stillGenerationMode?: 'standard' | 'creative'

  projectId?: string
  
  // Phase 11: Segment content context for intelligent end frames
  segmentContent?: {
    /** Dialogue lines spoken during this segment */
    dialogueLines?: Array<{ character: string; text: string; emotion?: string }>
    /** Narration text playing over this segment */
    narrationText?: string
    /** Emotional arc: start → end */
    emotionalArc?: { start: string; end: string }
    /** Camera movement during segment */
    cameraMovement?: string
    /** Talent action during this segment */
    talentAction?: string
    /** Start frame description for explicit delta */
    startFrameDescription?: string
  }
  
  // Phase 11: Previous segment's end frame URL for continuity chain
  // When generating start frame of segment N, use segment N-1's end frame
  previousSegmentEndFrameUrl?: string | null
}

interface FrameGenerationResponse {
  success: boolean
  segmentId: string
  
  // Generated frames
  startFrameUrl?: string
  startFramePrompt?: string
  endFrameUrl?: string
  endFramePrompt?: string
  
  // Metadata
  actionType: ActionType
  transitionType: TransitionType
  anchorStatus: AnchorStatus
  
  // Generation parameters used
  imageStrength?: number
  guidanceScale?: number
  
  error?: string
}

/**
 * Phase 11: Build a content delta string from segment content
 * Describes what CHANGED during the segment for end frame generation
 */
function buildContentDelta(
  content: FrameGenerationRequest['segmentContent'],
  duration: number
): string {
  if (!content) return ''
  
  const parts: string[] = []
  
  // Dialogue-driven visual state (never inject quoted dialogue lines into image prompts)
  if (content.dialogueLines?.length) {
    const lastLine = content.dialogueLines[content.dialogueLines.length - 1]
    const emotionSuffix = lastLine.emotion ? ` with ${lastLine.emotion} expression` : ''
    if (content.dialogueLines.length === 1) {
      parts.push(`After ${lastLine.character} finishes speaking${emotionSuffix}`)
    } else {
      const speakers = [...new Set(content.dialogueLines.map(d => d.character))]
      parts.push(`After spoken exchange between ${speakers.join(' and ')}, settling on ${lastLine.character}${emotionSuffix}`)
    }
  }
  
  // Narration pacing context without raw voiceover text
  if (content.narrationText) {
    parts.push(`Settled visual atmosphere after ${duration}s voiceover beat`)
  }
  
  // Talent action
  if (content.talentAction) {
    parts.push(`Action: ${content.talentAction}`)
  }
  
  // Emotional arc
  if (content.emotionalArc?.end) {
    parts.push(`Expression: ${content.emotionalArc.end}`)
  }
  
  // Camera movement end state
  if (content.cameraMovement && content.cameraMovement !== 'Static') {
    const m = content.cameraMovement.toLowerCase()
    if (m.includes('dolly in') || m.includes('push in')) {
      parts.push('Camera closer — tighter framing')
    } else if (m.includes('pull back') || m.includes('dolly out')) {
      parts.push('Camera pulled back — wider framing')
    } else if (m.includes('pan')) {
      parts.push('Camera panned — shifted composition')
    }
  }
  
  return parts.length > 0 ? `[Content delta: ${parts.join('. ')}]` : ''
}

const NO_TALENT_SCENE_TOKENS = [
  'n/a', 'no on-screen talent', 'no talent', 'no actors', 'no characters',
  'no people', 'abstract', 'title sequence', 'text only', 'graphics only',
  'vfx only', 'visual effects only', 'no performers',
] as const

/** Shared with start + end frame paths — skip portrait refs for abstract / no-talent scenes */
function isNoTalentFromSceneDirection(sceneDirection: DetailedSceneDirection | null | undefined): boolean {
  if (!sceneDirection?.talent) return false
  const talentStr =
    typeof sceneDirection.talent === 'string'
      ? sceneDirection.talent
      : (sceneDirection.talent.blocking || sceneDirection.talent.emotionalBeat || '')
  const lower = talentStr.toLowerCase()
  return NO_TALENT_SCENE_TOKENS.some(x => lower.includes(x))
}

const MAX_GEMINI_REFERENCE_IMAGES = 8

/**
 * Generate Segment Frames API
 * 
 * Keyframe State Machine implementation for generating Start and End frames.
 * 
 * Principles:
 * - CONTINUE transitions: Start frame inherits from previous segment's end frame
 * - CUT transitions: Start frame is freshly generated from scene image or prompt
 * - End frames use inverse proportionality: low action = high identity lock
 * 
 * This enables Frame-Anchored Video Production where Veo 3.1 FTV mode uses
 * both start AND end frames for constrained video generation with minimal character drift.
 */
export async function POST(req: NextRequest) {
  try {
    const body: FrameGenerationRequest = await req.json()
    const {
      sceneId,
      segmentId,
      segmentIndex,
      actionPrompt,
      duration,
      frameType,
      transitionType: requestedTransition,
      previousEndFrameUrl,
      sceneImageUrl,
      startFrameUrl: providedStartFrameUrl,
      startFramePrompt: providedStartFramePrompt,
      endFramePrompt: providedEndFramePrompt,
      beatId,
      characters = [],
      sceneContext = {},
      triggerReason,
      aspectRatio = '16:9',
      // NEW: User customization options
      customPrompt,
      negativePrompt,
      startTransitionMode,
      visualSetup,
      // NEW: Scene direction for intelligent prompts
      sceneDirection,
      previousShotType,
      isPanTransition = false,
      // Phase 8: Per-segment direction
      segmentDirection: segmentDir,
      // NEW: Object references for prop consistency
      objectReferences = [],
      // NEW: Location references for environment consistency
      locationReferences = [],
      // NEW: Art style for frame generation
      artStyle: requestedArtStyle,
      // Model quality tier: 'eco' (Draft) for cost-optimized iteration, 'designer' (Final) for production
      modelTier = 'eco',
      // Thinking level: 'low' for fast iteration, 'high' for complex multi-character scenes
      thinkingLevel = 'low',
      stillPolicyMode: stillPolicyModeRaw,
      stillGenerationMode: stillGenerationModeRaw,
      projectId,
      // Phase 11: Segment content context for intelligent end frames
      segmentContent,
      // Phase 11: Previous segment end frame for continuity chain
      previousSegmentEndFrameUrl,
      forceRegenerateStart = false,
      sceneIndex,
      sceneRecord,
    } = body

    const stillGenerationMode = parseStillGenerationMode(
      stillGenerationModeRaw ?? stillPolicyModeRaw
    )

    let artStyle: string =
      typeof requestedArtStyle === 'string' && requestedArtStyle.trim()
        ? requestedArtStyle.trim()
        : ''
    if (projectId && (!artStyle || artStyle === 'photorealistic')) {
      try {
        await ensureDatabaseConnection('production/generate-segment-frames')
        const project = await Project.findByPk(projectId, { attributes: ['id', 'metadata'] })
        const projectGlobalArtStyle = resolveProjectArtStyle(project?.metadata)
        if (projectGlobalArtStyle && projectGlobalArtStyle !== 'photorealistic') {
          artStyle = projectGlobalArtStyle
        }
      } catch (projectErr) {
        console.warn('[Generate Frames] Could not resolve project artStyle:', projectErr)
      }
    }
    if (!artStyle) artStyle = 'photorealistic'

    const isPhotorealistic = isPhotorealisticArtStyle(artStyle)
    const styleSpec = buildArtStyleSpecFromValue(artStyle)
    const selectedStyle =
      artStylePresets.find((s) => s.id === artStyle) || {
        id: styleSpec.presetId || artStyle,
        name: styleSpec.title || artStyle,
        promptSuffix: styleSpec.stylePrompt || artStyle,
      }

    const mergedNegativePrompt = mergeBeatFrameNegativePrompt(
      [
        negativePrompt,
        !isPhotorealistic ? getArtStyleNegativeTerms(artStyle) : undefined,
      ]
        .filter(Boolean)
        .join(', ') || undefined
    )

    const { skipStartGeneration, preservedStartUrl } = resolveStartFrameGenerationPlan({
      frameType,
      providedStartFrameUrl,
      forceRegenerateStart,
      startTransitionMode,
      previousEndFrameUrl,
    })
    
    // Both the typed prompt and the stored action text can be in the creator's
    // language; the image model needs English.
    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, {
      projectId: (body as { projectId?: string }).projectId,
    })

    // Use custom prompt if provided, otherwise fall back to action prompt
    const rawEffectivePrompt = await englishForModel(
      customPrompt?.trim() || actionPrompt,
      storyLocale,
      properNouns
    )
    const expressionCue = formatVisualExpressionCue(rawEffectivePrompt)
    const effectivePrompt = expressionCue
      ? `${stripAllCues(rawEffectivePrompt)}. ${expressionCue}`
      : stripAllCues(rawEffectivePrompt)

    // Get user session or internal worker auth
    const session = await getServerSession(authOptions)
    const isInternalCall = isValidInternalFrameRequest(req)
    let billingUserId: string | null = session?.user?.id || session?.user?.email || null
    if (billingUserId && billingUserId.includes('@')) {
      try {
        const { resolveUserId } = await import('@/lib/userHelper')
        const resolved = await resolveUserId(billingUserId)
        if (resolved) billingUserId = resolved
      } catch {
        // Keep raw email so downstream meteredGateway/workspaceAccess can still resolve
      }
    }

    if (!billingUserId && isInternalCall && projectId) {
      try {
        await ensureDatabaseConnection('production/generate-segment-frames-owner')
        const ownerProj = await Project.findByPk(projectId, { attributes: ['id', 'user_id'] })
        if (ownerProj?.user_id) {
          billingUserId = String(ownerProj.user_id)
        }
      } catch (ownerErr) {
        console.warn('[Generate Frames] Could not resolve project owner for internal call:', ownerErr)
      }
    }

    if (!billingUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { executeMeteredProviderCall } = await import('@/lib/credits/meteredGateway')

    // Validate required fields
    if (!sceneId || !segmentId || !actionPrompt) {
      return NextResponse.json(
        { error: 'Missing required fields: sceneId, segmentId, actionPrompt' },
        { status: 400 }
      )
    }

    console.log('[Generate Frames] Starting for segment:', segmentId)
    console.log('[Generate Frames] Action prompt:', actionPrompt.substring(0, 100))
    console.log('[Generate Frames] Frame type requested:', frameType)

    // Analyze the action to determine weights
    const actionType = inferActionType(actionPrompt)
    const weights = getActionWeights(actionType)
    
    console.log('[Generate Frames] Inferred action type:', actionType)
    console.log('[Generate Frames] Image strength:', weights.imageStrength)

    // Determine transition type if not explicitly provided
    const transitionType = requestedTransition || determineTransitionType(
      segmentIndex,
      actionPrompt,
      undefined, // Previous segment action not available
      triggerReason
    )
    
    console.log('[Generate Frames] Transition type:', transitionType)

    // Art style info resolved above for both start and end frame generation
    console.log(`[Generate Frames] Art style: ${selectedStyle.name} (photorealistic: ${isPhotorealistic})`)

    let generatedStartFrameUrl: string | undefined
    let startFramePrompt: string | undefined
    let generatedEndFrameUrl: string | undefined
    let endFramePrompt: string | undefined

    // ========================================================================
    // GENERATE START FRAME
    // ========================================================================
    if (skipStartGeneration && preservedStartUrl) {
      console.log('[Generate Frames] Preserving existing Pre-Vis start frame')
      startFramePrompt = 'Preserved from Pre-Vis beat frame'
    } else if (frameType === 'start' || frameType === 'both') {
      console.log('[Generate Frames] Generating start frame...')
      
        // Check if user wants to use previous segment's end frame directly (seamless continuity)
      if (startTransitionMode === 'continuous' && previousEndFrameUrl) {
        console.log('[Generate Frames] Using previous end frame as start frame (seamless continuity)')
        generatedStartFrameUrl = previousEndFrameUrl
        startFramePrompt = 'Copied from previous segment end frame for seamless continuity'
      } else {
        // Generate a new start frame
        
        // Determine which reference image to use for start frame
        let referenceImageUrl: string | undefined
        let imageStrength = 0 // T2I mode by default
        
        if (startTransitionMode !== 'none' && transitionType === 'CONTINUE' && previousEndFrameUrl) {
          // Continuation: use previous segment's end frame with high strength
          referenceImageUrl = previousEndFrameUrl
          imageStrength = Math.min(0.90, weights.imageStrength + 0.1) // Boost for continuation
          console.log('[Generate Frames] Using previous end frame for continuation (Camera Cut)')
        } else if (startTransitionMode !== 'none' && sceneImageUrl) {
          // CUT transition: use scene image as reference
          referenceImageUrl = sceneImageUrl
          imageStrength = 0.75 // Moderate strength for establishing
          console.log('[Generate Frames] Using scene image for new shot')
        }
        
        // Phase 8: If segment direction has keyframe-specific descriptions, use them directly
        // These are rich, AI-generated descriptions specifically designed for keyframe generation
        if (!customPrompt && segmentDir?.keyframeStartDescription && segmentDir.keyframeStartDescription.trim().length > 20) {
          let keyframePrompt = segmentDir.keyframeStartDescription.trim()
          // Enrich with color palette and DOF if not already present
          if (segmentDir.colorPalette && !keyframePrompt.toLowerCase().includes('color palette')) {
            keyframePrompt += ` Color palette: ${segmentDir.colorPalette}.`
          }
          if (segmentDir.depthOfField && !keyframePrompt.toLowerCase().includes('dof') && !keyframePrompt.toLowerCase().includes('depth of field')) {
            keyframePrompt += ` ${segmentDir.depthOfField}.`
          }
          startFramePrompt = keyframePrompt
          console.log('[Generate Frames] Using segment direction keyframe start description (Phase 8)')
        } else         // Build enhanced start frame prompt using intelligent keyframe builder if scene direction available
        if (sceneDirection && !customPrompt) {
          // Use intelligent keyframe prompt builder
          const keyframeContext: KeyframeContext = {
            segmentIndex,
            transitionType: startTransitionMode === 'none' ? 'CUT' : transitionType,
            previousEndFrameUrl: startTransitionMode !== 'none' ? previousEndFrameUrl || undefined : undefined,
            previousShotType,
            isPanTransition,
          }
          
          const enhancedFrame = buildKeyframePrompt({
            actionPrompt: effectivePrompt,
            framePosition: 'start',
            duration,
            sceneDirection,
            keyframeContext,
            characters: characters.map(c => ({
              name: c.name,
              appearance: c.appearance,
              ethnicity: c.ethnicity,
              age: c.age,
              wardrobe: c.wardrobe
            })),
            objectReferences: objectReferences.map(obj => ({
              name: obj.name,
              description: obj.description,
              category: obj.category,
              importance: obj.importance,
              imageUrl: obj.imageUrl
            })),
            artStyle,
          })
          
          startFramePrompt = enhancedFrame.prompt
          console.log('[Generate Frames] Using intelligent keyframe prompt with scene direction')
          console.log('[Generate Frames] Injected direction:', enhancedFrame.injectedDirection)
        } else {
          // Fallback to original enhancePrompt
          startFramePrompt = enhancePrompt(
            `Opening frame: ${effectivePrompt}`,
            {
              actionType,
              framePosition: 'start',
              characters: characters.map(c => ({
                name: c.name,
                appearance: c.appearance,
                ethnicity: c.ethnicity,
                age: c.age,
                wardrobe: c.wardrobe
              })),
              // Merge visualSetup (from guided mode) with sceneContext
              sceneContext: {
                location: visualSetup?.location || sceneContext.location || sceneContext.heading,
                timeOfDay: visualSetup?.timeOfDay || sceneContext.timeOfDay,
                atmosphere: visualSetup?.atmosphere || sceneContext.atmosphere,
                lighting: visualSetup?.lighting || sceneContext.lighting,
                // New from visualSetup
                shotType: visualSetup?.shotType,
                cameraAngle: visualSetup?.cameraAngle,
                weather: visualSetup?.weather,
              },
              actionDescription: effectivePrompt
            }
          )
          
          // Apply art style to fallback prompt (replace generic quality suffix with selected style)
          startFramePrompt = startFramePrompt.replace(
            /professional cinematography, 8K quality, film grain/i,
            `Cinematic quality, 8K, ${selectedStyle.promptSuffix}`
          )
        }
        
        console.log('[Generate Frames] Start frame prompt (pre-headshot):', startFramePrompt.substring(0, 150))
      
      // Prepare reference images
      // The scene image already contains characters in context - use it as the SINGLE reference
      // Adding separate character portrait refs is redundant and exceeds the 2-ref limit for 16:9
      const startReferenceImages: Array<{
        referenceId: number
        imageUrl: string
        subjectDescription: string
      }> = []
      
      if (referenceImageUrl) {
        // Scene image or previous frame already has characters - use as single reference
        startReferenceImages.push({
          referenceId: 1,
          imageUrl: referenceImageUrl,
          subjectDescription: transitionType === 'CONTINUE' 
            ? 'Previous frame - maintain exact visual continuity including character appearance'
            : 'Scene establishing shot - match location, style, and character appearance'
        })
        console.log('[Generate Frames] Using scene/previous frame as single reference (characters already in context)')
      } else {
        // No scene image - fall back to character portrait references
        const startCharsWithRefs = characters.filter(c => c.referenceUrl)
        console.log(`[Generate Frames] No scene image, using ${startCharsWithRefs.length} character portrait refs`)
        
        const maxRefs = aspectRatio === '1:1' ? 4 : 2
        startCharsWithRefs.slice(0, maxRefs).forEach((char, index) => {
          startReferenceImages.push({
            referenceId: index + 1,
            imageUrl: char.referenceUrl!,
            subjectDescription: `Character: ${char.name} - match exact appearance`
          })
        })
      }
      
      // Generate start frame using Gemini Studio (Vertex AI was deprecated due to auth issues)
      // Gemini Studio handles both character portraits AND scene/frame references
      let startImageDataUrl: string
      
      // Collect all reference images: character portraits + scene image + prop references
      let allReferenceImages: Array<{
        imageUrl: string
        name: string
        role?: string
        characterName?: string
        wardrobeDescription?: string
        locationName?: string
        locationDescription?: string
        base64Image?: string
        mimeType?: string
      }> = []
      
      // CRITICAL: Detect no-talent scenes (title sequences, abstract visuals, VFX-only)
      const isNoTalentSegment = isNoTalentFromSceneDirection(sceneDirection)
      
      // Determine reference image budget allocation:
      // - Location references get 1 guaranteed slot (environment consistency is high-value)
      // - Character portraits get up to 2 slots (reduced from 3 to accommodate location)
      // - Scene/frame reference gets 1 slot
      // - Props/objects fill remaining slots up to 5 total
      const hasLocationRefs = locationReferences.filter(l => l.imageUrl).length > 0
      const maxCharRefs = hasLocationRefs ? 2 : 3
      
      const charPool = isNoTalentSegment ? [] : characters.slice(0, maxCharRefs)
      if (isNoTalentSegment) {
        console.log('[Generate Frames] No-talent scene detected — skipping character references')
      }

      // Identity-first default: skip legacy diptych scene-headshot synthesis when a dedicated
      // identity portrait (referenceUrl) is present; send the crisp identity plate + wardrobe text.
      const charsNeedingLegacySceneHeadshot = charPool.filter((c) => !c.referenceUrl?.trim())
      const sceneHeadshotResults =
        charsNeedingLegacySceneHeadshot.length > 0 && !isNoTalentSegment
          ? await resolveSceneHeadshotsForBeatCharacters({
              characters: charsNeedingLegacySceneHeadshot.map((c) => ({
                name: c.name,
                referenceUrl: c.referenceUrl,
                sceneHeadshotUrl: c.sceneHeadshotUrl,
                wardrobe: c.wardrobe,
                wardrobeAccessories: c.wardrobeAccessories,
                emotion: c.emotion ?? resolveCharacterEmotionForBeat(c.name, segmentContent),
                hairStyle: c.hairStyle,
                hairColor: c.hairColor,
                appearance: c.appearance,
                characterRecord: c.characterRecord,
                scene: sceneRecord,
                sceneIndex,
                selectedWardrobeId: c.selectedWardrobeId,
                hasDualReferences: c.hasDualReferences,
              })),
              beatAction: effectivePrompt,
              sceneAction: sceneContext?.heading || sceneContext?.location,
              uploadPathPrefix: `scenes/${sceneId}/segments/${segmentId}/scene-headshots`,
              artStyle,
            })
          : []

      const sceneHeadshotByName = new Map(
        sceneHeadshotResults.map((r) => [r.name, r.sceneHeadshotUrl])
      )

      if (sceneHeadshotResults.some((r) => r.generated)) {
        console.log(
          '[Generate Frames] Generated scene wardrobe headshots:',
          sceneHeadshotResults.filter((r) => r.generated).map((r) => r.name).join(', ')
        )
      }

      // Simplified beat prompt when scene headshots are available (reference-first, emotion only)
      const headshotChars = charPool.filter((c) => sceneHeadshotByName.get(c.name))
      if (headshotChars.length > 0 && !customPrompt) {
        const simplifiedCharacters = headshotChars.map((c, idx) => ({
          name: c.name,
          referenceIndex: idx + 1,
          emotion: c.emotion ?? resolveCharacterEmotionForBeat(c.name, segmentContent),
        }))
        startFramePrompt = buildSimplifiedBeatFramePrompt({
          beatAction: effectivePrompt,
          characters: simplifiedCharacters,
          artStyleSuffix: `Cinematic quality, 8K, ${selectedStyle.promptSuffix}`,
        })
        startFramePrompt = sanitizeBeatStillPrompt(startFramePrompt)
        console.log('[Generate Frames] Using simplified beat frame prompt (character reference-first)')
      }

      const maxReferenceImages = modelTier === 'eco' ? 6 : MAX_GEMINI_REFERENCE_IMAGES
      const personTokenByName = new Map<string, string>()
      const personTokenFor = (name: string) => {
        const existing = personTokenByName.get(name)
        if (existing) return existing
        const token = `person [${personTokenByName.size + 1}]`
        personTokenByName.set(name, token)
        return token
      }
      let propOrdinal = 0

      for (const c of charPool) {
        const sceneHeadshotUrl = sceneHeadshotByName.get(c.name)
        const consistentWardrobe = formatConsistentWardrobeDescription({
          description: c.wardrobe,
          accessories: c.wardrobeAccessories,
        })

        if (
          c.hasDualReferences &&
          c.referenceUrl &&
          c.wardrobeReferenceUrl &&
          allReferenceImages.length < maxReferenceImages
        ) {
          allReferenceImages.push({
            imageUrl: c.referenceUrl,
            name: formatNextImageCaption({
              role: 'identity',
              token: personTokenFor(c.name),
              descriptor: c.name,
            }),
            role: 'identity',
            characterName: c.name,
          })
          if (allReferenceImages.length < maxReferenceImages) {
            allReferenceImages.push({
              imageUrl: c.wardrobeReferenceUrl,
              name: formatNextImageCaption({
                role: 'wardrobe',
                token: personTokenFor(c.name),
                descriptor: c.name,
              }),
              role: 'wardrobe',
              characterName: c.name,
            })
          }
          continue
        }

        if (sceneHeadshotUrl && !c.referenceUrl && allReferenceImages.length < maxReferenceImages) {
          const pip = await composeIdentityWardrobePipFromDiptychUrl({
            diptychUrl: sceneHeadshotUrl,
            label: c.name,
          })
          allReferenceImages.push({
            imageUrl: pip?.dataUrl ?? sceneHeadshotUrl,
            name: formatNextImageCaption({
              role: 'character',
              token: personTokenFor(c.name),
              descriptor: c.name,
            }),
            role: 'character',
            characterName: c.name,
          })
          continue
        }
        if (!c.referenceUrl || allReferenceImages.length >= maxReferenceImages) continue
        allReferenceImages.push({
          imageUrl: c.referenceUrl,
          name: formatNextImageCaption({
            role: 'identity',
            token: personTokenFor(c.name),
            descriptor: c.name,
          }),
          role: 'identity',
          characterName: c.name,
          ...(consistentWardrobe ? { wardrobeDescription: consistentWardrobe } : {}),
        })
      }

      // Legacy wardrobe turnaround refs only when no scene headshot or dual refs were resolved
      for (const c of charPool) {
        if (sceneHeadshotByName.get(c.name)) continue
        if (c.hasDualReferences) continue
        if (!c.wardrobeReferenceUrl || allReferenceImages.length >= maxReferenceImages) {
          if (c.wardrobeReferenceUrl && allReferenceImages.length >= maxReferenceImages) {
            console.warn(`[Generate Frames] Wardrobe ref dropped for ${c.name} — reference budget full`)
          }
          continue
        }
        allReferenceImages.push({
          imageUrl: c.wardrobeReferenceUrl,
          name: formatNextImageCaption({
            role: 'wardrobe',
            token: personTokenFor(c.name),
            descriptor: c.name,
          }),
        })
      }

      if (mergedNegativePrompt && startFramePrompt && !startFramePrompt.includes('Avoid:')) {
        startFramePrompt = `${startFramePrompt}\n\nAvoid: ${mergedNegativePrompt}`
        console.log('[Generate Frames] Added negative prompt:', mergedNegativePrompt.substring(0, 100))
      }
      
      // Add location reference images (1 guaranteed slot)
      const locationRefs = locationReferences.filter(l => l.imageUrl).slice(0, 1)
      for (const loc of locationRefs) {
        if (allReferenceImages.length < maxReferenceImages) {
          allReferenceImages.push({
            imageUrl: loc.imageUrl!,
            name: formatNextImageCaption({
              role: 'location',
              token: 'location [1]',
              descriptor: loc.name,
            }),
            role: 'location',
            locationName: loc.name,
            locationDescription: loc.description,
          })
        }
      }
      
      // Add scene/frame reference if available
      if (referenceImageUrl && allReferenceImages.length < maxReferenceImages) {
        allReferenceImages.push({
          imageUrl: referenceImageUrl,
          name: 'Scene Reference'
        })
      }
      
      // Add prop/object reference images (prioritize critical -> important -> other props with images)
      const importanceRank = (imp?: string): number =>
        imp === 'critical' ? 0 : imp === 'important' ? 1 : 2
      const propRefs = [...objectReferences]
        .filter(obj => obj.imageUrl)
        .sort((a, b) => importanceRank(a.importance) - importanceRank(b.importance))
        .slice(0, Math.max(0, maxReferenceImages - allReferenceImages.length))
      for (const prop of propRefs) {
        allReferenceImages.push({
          imageUrl: prop.imageUrl!,
          name: formatNextImageCaption({
            role: 'prop',
            token: `prop [${++propOrdinal}]`,
            descriptor: prop.name,
          }),
        })
      }

      const useInterleavedProRefs = modelTier !== 'eco'
      if (useInterleavedProRefs && allReferenceImages.length > 0) {
        const captioned = applyInterleavedPairCaptionsToNamedImages(allReferenceImages, {
          characters: charPool.map((c) => ({
            name: c.name,
            appearance: c.appearance,
            wardrobe: formatConsistentWardrobeDescription({
              description: c.wardrobe,
              accessories: c.wardrobeAccessories,
            }) || c.wardrobe,
            hairStyle: c.hairStyle,
            hairColor: c.hairColor,
          })),
          objects: objectReferences,
          locations: locationRefs,
        })
        allReferenceImages = allReferenceImages.map((prev, idx) => ({
          ...prev,
          name: captioned[idx]?.name ?? prev.name,
        }))
      }
      
      console.log(`[Generate Frames] Using Gemini Studio with ${allReferenceImages.length} reference image(s)`)
      console.log(`[Generate Frames] References: ${allReferenceImages.map(r => r.name).join(', ') || 'none'}`)
      
      // Build enhanced prompt for Gemini
      // CRITICAL: For non-photorealistic styles, we MUST make the style directive prominent
      // because reference images are photorealistic and would otherwise dominate the output
      let geminiPrompt = startFramePrompt
      
      if (!isPhotorealistic) {
        // Non-photorealistic: Style transformation is MANDATORY
        if (charPool.length > 0 && !isNoTalentSegment) {
          geminiPrompt = `MANDATORY ART STYLE: ${selectedStyle.name.toUpperCase()}
Style specification: ${selectedStyle.promptSuffix}

Generate a frame in ${selectedStyle.name} style. The reference images show character IDENTITY only (facial structure, ethnicity, distinguishing features). You MUST render them in ${selectedStyle.name} style - do NOT output photorealistic images.

${startFramePrompt}

CRITICAL REQUIREMENTS:
- Render in ${selectedStyle.name} style: ${selectedStyle.promptSuffix}
- Transform the photorealistic references INTO ${selectedStyle.name} aesthetic
- Preserve character IDENTITY (face shape, ethnicity, age, distinguishing features)
- The output MUST look like ${selectedStyle.name}, NOT photorealistic photography`
        } else if (referenceImageUrl) {
          geminiPrompt = `MANDATORY ART STYLE: ${selectedStyle.name.toUpperCase()}
Style specification: ${selectedStyle.promptSuffix}

Generate a frame in ${selectedStyle.name} style. Use the reference for scene composition but render in ${selectedStyle.name} style.

${startFramePrompt}

CRITICAL: Output must be ${selectedStyle.name} style, not photorealistic.`
        } else {
          geminiPrompt = `MANDATORY ART STYLE: ${selectedStyle.name.toUpperCase()}
Style specification: ${selectedStyle.promptSuffix}

${startFramePrompt}

Render this scene in ${selectedStyle.name} style.`
        }
      }

      const frameBindings = bindingsFromReferenceRecords(
        allReferenceImages.map((ref) => ({
          name: ref.name,
          role: ref.role,
          characterName: ref.characterName,
          wardrobeDescription: ref.wardrobeDescription,
          locationName: ref.locationName,
        }))
      )
      const referenceBinding = formatImagesAboveBinding(frameBindings)
      if (referenceBinding) {
        geminiPrompt = `${referenceBinding}\n\n${rewriteVisualNamesToTokens(geminiPrompt, frameBindings)}`
      }

      const frameEffectiveShotType =
        visualSetup?.shotType || segmentDir?.shotType || previousShotType
      const frameEffectiveCameraAngle = visualSetup?.cameraAngle
      const isWideSegmentStart = isWideOrFullBodyShotType(frameEffectiveShotType, geminiPrompt)
      const wideScaleTaskLines: string[] = []
      if (isWideSegmentStart && !geminiPrompt.includes('Wide-shot lens physics:')) {
        if (charPool.length > 0 && !isNoTalentSegment) {
          const primaryLocation = locationRefs[0]
          const scaleParts: string[] = []
          if (primaryLocation) {
            const locScaleDesc = formatLocationScaleDescriptor(
              primaryLocation.description,
              primaryLocation.name,
              primaryLocation.canonicalScale,
              { hasCharacters: true, shotType: frameEffectiveShotType }
            )
            if (locScaleDesc) {
              scaleParts.push(`location [1] (${primaryLocation.name}): ${locScaleDesc}`)
            }
          }
          const heightLock = formatMultiCharacterHeightLock(
            charPool.map((c) => ({
              token: personTokenByName.get(c.name) || c.name,
              name: c.name,
              height: c.height,
            }))
          )
          if (scaleParts.length > 0) {
            wideScaleTaskLines.push(
              `Proportional scale lock: anchor relative spatial proportions between environment, fixtures, props, and standing characters (${scaleParts.join('; ')}) — never enlarge characters to hero dominance or shrink architecture.`
            )
          }
          if (heightLock) {
            wideScaleTaskLines.push(heightLock)
          }
          if (primaryLocation) {
            wideScaleTaskLines.push(LIGHTING_DIRECTION_HARMONY_LINE)
          }
        }
        wideScaleTaskLines.push(
          ...buildWideShotCameraPhysicsLines({
            shotType: frameEffectiveShotType,
            actionFraming: geminiPrompt,
            cameraAngle: frameEffectiveCameraAngle,
          })
        )
        if (charPool.length > 0 && !isNoTalentSegment) {
          wideScaleTaskLines.push(EXPLICIT_FLOOR_GROUNDING_LINE)
        }
      }

      if (useInterleavedProRefs && !geminiPrompt.includes(STILL_SECTION_TASK)) {
        const proLead = isPhotorealistic ? STILL_TASK_PRO_LEAD : STYLIZED_STILL_TASK_PRO_LEAD
        const taskBlock = [proLead, ...wideScaleTaskLines].join('\n')
        geminiPrompt = `${STILL_SECTION_TASK}\n${taskBlock}\n\n${geminiPrompt}`
      } else if (wideScaleTaskLines.length > 0) {
        geminiPrompt = `${geminiPrompt}\n\n${wideScaleTaskLines.join('\n')}`
      }
      
      const startLint = lintShotPromptConsistency({ prompt: geminiPrompt, assetKind: 'still' })
      if (startLint.changed) {
        console.log(
          `[Generate Frames] Pre-flight linter repaired start frame prompt (${startLint.issues.map((i) => i.code).join(', ')})`
        )
        geminiPrompt = startLint.sanitizedPrompt
      }

      const studioPrompt = geminiPrompt
      const useCreativeStart = isCreativeStillGeneration(stillGenerationMode)

      if (useCreativeStart && !getKlingFallbackProvider()) {
        return NextResponse.json(
          {
            success: false,
            error: CREATIVE_KLING_UNAVAILABLE_MESSAGE,
            code: CREATIVE_KLING_UNAVAILABLE_CODE,
          },
          { status: 422 }
        )
      }

      const startFrameModel = useCreativeStart
        ? 'kling-omni-image'
        : modelTier === 'eco'
          ? resolveDraftGeminiImageModel()
          : resolveDesignerGeminiImageModel()
      const startFrameIsNanoBanana = startFrameModel.toLowerCase().includes('nano-banana')
      const startFloorCredits = useCreativeStart
        ? IMAGE_CREDITS.FAL_KLING_IMAGE
        : startFrameIsNanoBanana
          ? undefined
          : modelTier === 'eco'
            ? IMAGE_CREDITS.FRAME_GENERATION
            : IMAGE_CREDITS.FINAL_FRAME_GENERATION

      const meteredStart = await executeMeteredProviderCall({
        userId: billingUserId,
        projectId: projectId || null,
        sceneId,
        segmentId,
        route: '/api/production/generate-segment-frames',
        provider: useCreativeStart ? 'kling' : 'vertex',
        model: startFrameModel,
        operation: 'segment_start_frame',
        quoteInput: {
          kind: 'still',
          model: startFrameModel,
          resolution: modelTier === 'eco' ? '1k' : '2k',
          imageCount: 1,
          floorCredits: startFloorCredits,
        },
        meta: { segmentId, framePosition: 'start', modelTier },
        execute: async () => {
          if (useCreativeStart) {
            const klingRefs: PrioritizedReferenceImage[] = []
            for (const c of charPool) {
              const consistentWardrobe = formatConsistentWardrobeDescription({
                description: c.wardrobe,
                accessories: c.wardrobeAccessories,
              })
              if (c.referenceUrl) {
                klingRefs.push({
                  imageUrl: c.referenceUrl,
                  name: c.name,
                  role: 'identity',
                  refRole: 'identity',
                  characterName: c.name,
                  ...(consistentWardrobe && !c.hasDualReferences
                    ? { wardrobeDescription: consistentWardrobe }
                    : {}),
                })
              }
              if (c.hasDualReferences && c.wardrobeReferenceUrl) {
                klingRefs.push({
                  imageUrl: c.wardrobeReferenceUrl,
                  name: `${c.name} wardrobe`,
                  role: 'wardrobe',
                  refRole: 'wardrobe',
                  characterName: c.name,
                })
              }
            }
            for (const loc of locationRefs) {
              if (loc.imageUrl) {
                klingRefs.push({
                  imageUrl: loc.imageUrl,
                  name: loc.name,
                  role: 'location',
                  locationName: loc.name,
                })
              }
            }
            for (const obj of objectReferences) {
              if (obj.imageUrl) {
                klingRefs.push({
                  imageUrl: obj.imageUrl,
                  name: obj.name,
                  role: 'prop-other',
                  propName: obj.name,
                })
              }
            }
            const klingResult = await generateKlingOmniStill({
              prompt: geminiPrompt,
              selectedReferences: klingRefs,
              projectId,
              resolution: modelTier === 'eco' ? '1k' : '2k',
            })
            startImageDataUrl = klingResult.imageBase64
          } else {
            const studioReferenceImages = await overlayLocationScaleOnReferenceImages(
              allReferenceImages.length > 0
                ? await cropIdentityReferenceImagesForPro(allReferenceImages)
                : allReferenceImages
            )
            const result = await generateImageWithGeminiStudio({
              prompt: isPhotorealistic
                ? sanitizePromptForGeminiMultimodal(studioPrompt, { isPhotorealistic: true })
                : studioPrompt,
              aspectRatio: aspectRatio as '16:9' | '9:16' | '1:1',
              imageSize: modelTier === 'eco' ? '1K' : '2K',
              referenceImages: studioReferenceImages.length > 0 ? studioReferenceImages : undefined,
              modelTier,
              thinkingLevel,
              negativePrompt: isPhotorealistic
                ? sanitizePhotorealNegativeTermsForGemini(mergedNegativePrompt, {
                    isPhotorealistic: true,
                  })
                : mergedNegativePrompt
            })
            startImageDataUrl = result.imageBase64
          }

          // Upload to blob storage
          return await uploadImageToBlob(
            startImageDataUrl,
            `scenes/${sceneId}/segments/${segmentId}/start-frame-${Date.now()}.png`
          )
        },
      })

      generatedStartFrameUrl = meteredStart.result
      console.log('[Generate Frames] Start frame generated:', generatedStartFrameUrl)
      } // End of else block for generating new start frame
    }

    // ========================================================================
    // GENERATE END FRAME
    // ========================================================================
    if (frameType === 'end' || frameType === 'both') {
      console.log('[Generate Frames] Generating end frame...')
      
      // For end frame, we need a start frame reference
      const startFrameReference = generatedStartFrameUrl || providedStartFrameUrl
      
      if (!startFrameReference) {
        return NextResponse.json(
          { error: 'End frame generation requires a start frame reference' },
          { status: 400 }
        )
      }
      
      const copiedPrevEndAsStart = Boolean(
        startTransitionMode === 'continuous' && previousEndFrameUrl
      )
      const usePreVisEditPath =
        !!preservedStartUrl || !!providedStartFramePrompt?.trim() || copiedPrevEndAsStart

      // Pre-Vis anchored: minimal directed progression from start-frame visual (no scene-direction bloat)
      if (customPrompt?.trim()) {
        endFramePrompt = buildPreVisEndFrameEditInstruction({
          customPrompt,
          endFramePrompt: providedEndFramePrompt,
          actionProgression: effectivePrompt,
          emotionShift: segmentDir?.emotionalBeat,
          startFrameCopiedFromPreviousShot: copiedPrevEndAsStart,
          durationSeconds: duration,
        })
        console.log('[Generate Frames] Using custom Pre-Vis end frame progression')
      } else if (usePreVisEditPath) {
        endFramePrompt = buildPreVisEndFrameEditInstruction({
          startFramePrompt: providedStartFramePrompt,
          endFramePrompt: providedEndFramePrompt,
          fallbackActionPrompt: effectivePrompt,
          actionProgression: effectivePrompt,
          emotionShift: segmentDir?.emotionalBeat,
          startFrameCopiedFromPreviousShot: copiedPrevEndAsStart,
          durationSeconds: duration,
        })
        console.log('[Generate Frames] Using Pre-Vis minimal end frame progression', {
          beatId: beatId || 'n/a',
          copiedPrevEndAsStart,
        })
      } else if (segmentDir?.keyframeEndDescription && segmentDir.keyframeEndDescription.trim().length > 20) {
        let keyframePrompt = segmentDir.keyframeEndDescription.trim()
        if (segmentDir.colorPalette && !keyframePrompt.toLowerCase().includes('color palette')) {
          keyframePrompt += ` Color palette: ${segmentDir.colorPalette}.`
        }
        if (segmentDir.depthOfField && !keyframePrompt.toLowerCase().includes('dof') && !keyframePrompt.toLowerCase().includes('depth of field')) {
          keyframePrompt += ` ${segmentDir.depthOfField}.`
        }
        
        // Ensure the end frame prompt explicitly references the start frame
        // This makes it an "edit" of the start frame rather than a standalone prompt
        const startDesc = segmentContent?.startFrameDescription || startFramePrompt || actionPrompt || 'the start frame'
        keyframePrompt = `Edit the start frame image to reflect ${duration}s of action. The original image showed: ${startDesc.substring(0, 120)}. ` +
          `Apply these changes: ${keyframePrompt}. Maintain absolute consistency of the background, characters, and overall scene.`
          
        // Phase 11: Append content-aware delta to the keyframe description
        if (segmentContent) {
          const contentDelta = buildContentDelta(segmentContent, duration)
          if (contentDelta) {
            keyframePrompt += ` ${contentDelta}`
          }
        }
        endFramePrompt = keyframePrompt
        console.log('[Generate Frames] Using formatted segment direction keyframe end description (Phase 8+11)')
      } else if (sceneDirection) {
        const keyframeContext: KeyframeContext = {
          segmentIndex,
          transitionType,
          previousEndFrameUrl: previousEndFrameUrl || undefined,
          previousShotType,
          isPanTransition,
        }
        
        const enhancedFrame = buildKeyframePrompt({
          actionPrompt: effectivePrompt,
          framePosition: 'end',
          duration,
          sceneDirection,
          keyframeContext,
          characters: characters.map(c => ({
            name: c.name,
            appearance: c.appearance,
            ethnicity: c.ethnicity,
            age: c.age,
            wardrobe: c.wardrobe
          })),
          objectReferences: objectReferences.map(obj => ({
            name: obj.name,
            description: obj.description,
            category: obj.category,
            importance: obj.importance,
            imageUrl: obj.imageUrl
          })),
          previousFrameDescription: `Opening frame showing: ${actionPrompt}`,
          artStyle,
          // Phase 11: Pass segment content for content-aware end frames
          segmentContent: segmentContent ? {
            ...segmentContent,
            startFrameDescription: segmentDir?.keyframeStartDescription || startFramePrompt || actionPrompt,
          } : undefined,
        })
        
        endFramePrompt = enhancedFrame.prompt
        console.log('[Generate Frames] Using intelligent keyframe prompt for end frame')
        console.log('[Generate Frames] Injected direction:', enhancedFrame.injectedDirection)
      } else {
        // Fallback to original buildEndFramePrompt
        endFramePrompt = buildEndFramePrompt(
          `Opening frame showing: ${actionPrompt}`,
          actionPrompt,
          duration,
          {
            actionType,
            characters: characters.map(c => ({
              name: c.name,
              appearance: c.appearance,
              ethnicity: c.ethnicity,
              age: c.age,
              wardrobe: c.wardrobe
            })),
            // Merge visualSetup (from guided mode) with sceneContext
            sceneContext: {
              location: visualSetup?.location || sceneContext.location || sceneContext.heading,
              timeOfDay: visualSetup?.timeOfDay || sceneContext.timeOfDay,
              atmosphere: visualSetup?.atmosphere || sceneContext.atmosphere,
              lighting: visualSetup?.lighting || sceneContext.lighting,
              // New from visualSetup
              shotType: visualSetup?.shotType,
              cameraAngle: visualSetup?.cameraAngle,
              weather: visualSetup?.weather,
            }
          }
        )
        
        // Apply art style to fallback end frame prompt (replace generic quality suffix with selected style)
        endFramePrompt = endFramePrompt.replace(
          /professional cinematography, 8K quality, film grain/i,
          `Cinematic quality, 8K, ${selectedStyle.promptSuffix}`
        )
      }
      
      console.log('[Generate Frames] End frame prompt:', endFramePrompt.substring(0, 150))

      if (!isPhotorealistic) {
        endFramePrompt = `GLOBAL ART STYLE LOCK (${selectedStyle.name}): Preserve the exact stylized rendering medium (${selectedStyle.promptSuffix}) of the source start frame. Do NOT introduce live-action photorealism.\n\n${endFramePrompt}`
      }

      if (transitionType === 'CONTINUE') {
        endFramePrompt =
          `TEMPORAL CONTINUITY: Sequential continuation from the opening frame — advance character posture, blocking, facial expression, and camera framing to the completed end state while preserving wardrobe, props, and set unless the beat explicitly changes them.\n\n${endFramePrompt}`
      }

      const endLint = lintShotPromptConsistency({ prompt: endFramePrompt!, assetKind: 'still' })
      if (endLint.changed) {
        console.log(
          `[Generate Frames] Pre-flight linter repaired end frame prompt (${endLint.issues.map((i) => i.code).join(', ')})`
        )
        endFramePrompt = endLint.sanitizedPrompt
      }

      // End keyframe = directed edit of start frame only (no identity/object refs — manual edit handles those)
      console.log('[Generate Frames] End frame via edit API (keyframeEnd, no reference images)')

      const endFrameModel =
        modelTier === 'eco' ? resolveDraftGeminiImageModel() : resolveDesignerGeminiImageModel()
      const endFrameIsNanoBanana = endFrameModel.toLowerCase().includes('nano-banana')
      const meteredEnd = await executeMeteredProviderCall({
        userId: billingUserId,
        projectId: projectId || null,
        sceneId,
        segmentId,
        route: '/api/production/generate-segment-frames',
        provider: 'vertex',
        model: endFrameModel,
        operation: 'segment_end_frame',
        quoteInput: {
          kind: 'still',
          model: endFrameModel,
          resolution: modelTier === 'eco' ? '1k' : '2k',
          imageCount: 1,
          floorCredits: endFrameIsNanoBanana ? undefined : IMAGE_CREDITS.FRAME_GENERATION,
        },
        meta: { segmentId, framePosition: 'end', modelTier },
        execute: async () => {
          const endResult = await editImageWithGeminiStudio({
            sourceImage: startFrameReference,
            instruction: endFramePrompt!,
            referenceImage: resolveEndFrameEditReferenceImage({
              characters,
              startFrameReference: String(startFrameReference),
            }),
            aspectRatio: aspectRatio as '16:9' | '9:16' | '1:1',
            imageSize: modelTier === 'eco' ? '1K' : '2K',
            editIntent: 'keyframeEnd',
            segmentDurationSeconds: duration,
            modelTier,
            thinkingLevel,
            negativePrompt: mergedNegativePrompt,
          })
          const endImageDataUrl = endResult.imageBase64

          // Upload to blob storage
          return await uploadImageToBlob(
            endImageDataUrl,
            `scenes/${sceneId}/segments/${segmentId}/end-frame-${Date.now()}.png`
          )
        },
      })

      generatedEndFrameUrl = meteredEnd.result
      console.log('[Generate Frames] End frame generated:', generatedEndFrameUrl)
    }

    const resolvedStartFrameUrl = generatedStartFrameUrl ?? preservedStartUrl

    // Determine anchor status
    let anchorStatus: AnchorStatus = 'pending'
    if (resolvedStartFrameUrl) {
      anchorStatus = 'start-locked'
    }
    if (resolvedStartFrameUrl && generatedEndFrameUrl) {
      anchorStatus = 'fully-anchored'
    }

    const response: FrameGenerationResponse = {
      success: true,
      segmentId,
      startFrameUrl: resolvedStartFrameUrl,
      startFramePrompt,
      endFrameUrl: generatedEndFrameUrl,
      endFramePrompt,
      actionType,
      transitionType,
      anchorStatus,
      imageStrength: weights.imageStrength,
      guidanceScale: weights.guidanceScale,
    }

    console.log('[Generate Frames] Complete:', {
      segmentId,
      anchorStatus,
      hasStartFrame: !!resolvedStartFrameUrl,
      hasEndFrame: !!generatedEndFrameUrl
    })

    return NextResponse.json(response)

  } catch (error) {
    console.error('[Generate Frames] Error:', error)
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'

    if (errorMessage === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json(
        {
          success: false,
          error: 'Insufficient credits',
          code: 'INSUFFICIENT_CREDITS',
          required: IMAGE_CREDITS.FRAME_GENERATION,
        },
        { status: 402 }
      )
    }

    if (
      error instanceof ContentPolicyExhaustedError ||
      (error && typeof error === 'object' && (error as { name?: string }).name === 'ContentPolicyExhaustedError') ||
      isVertexContentPolicyError(errorMessage)
    ) {
      const policyGuidance = await evaluateGenerationErrorForApi({
        mediaType: 'still',
        rawError: errorMessage,
        statusCode: 422,
        errorCode: IMAGE_CONTENT_POLICY_CODE,
      })
      return NextResponse.json(
        {
          success: false,
          error: IMAGE_CONTENT_POLICY_USER_MESSAGE,
          code: IMAGE_CONTENT_POLICY_CODE,
          userGuidance: policyGuidance,
          technicalDetails: errorMessage,
        },
        { status: 422 }
      )
    }

    const userGuidance = await evaluateGenerationErrorForApi({
      mediaType: 'still',
      rawError: errorMessage,
      statusCode: 500,
    })

    return NextResponse.json(
      {
        success: false,
        error: userGuidance.explanation,
        userGuidance,
        technicalDetails: errorMessage,
        details: errorMessage,
      },
      { status: 500 }
    )
  }
}

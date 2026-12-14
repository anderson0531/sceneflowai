/**
 * Intelligent Method Selection for Veo Video Generation
 * 
 * Automatically selects the optimal Veo 3.1 generation method based on:
 * - Segment position (first vs continuation)
 * - Available references (scene image, character refs)
 * - Camera/shot type changes
 * - Previous segment video availability (for EXT mode)
 * 
 * Veo 3.1 Method Constraints:
 * REF (referenceImages): Omni reference_to_video — up to 8 labeled refs; may combine with startFrame on Omni
 * - I2V (image): Uses startFrame to animate
 * - FTV: Uses both startFrame and lastFrame for interpolation
 * - EXT: Requires veoVideoRef from previous Veo generation
 */

export type VideoGenerationMethod = 'T2V' | 'I2V' | 'FTV' | 'EXT' | 'REF' | 'AUTO'

const FRAME_LOCKED_METHODS = new Set<VideoGenerationMethod>(['I2V', 'EXT', 'FTV'])

/**
 * Batch/API often send genType 'T2V' (legacy enum) even when labeled REF images
 * were resolved. Promote those to REF so Omni gets reference_to_video.
 * Explicit I2V / EXT / FTV stay frame-locked.
 */
export function promoteMethodForResolvedRefs(
  requestedMethod: VideoGenerationMethod | undefined,
  genType: 'T2V' | 'I2V' | undefined,
  referenceCount: number
): VideoGenerationMethod {
  const requested = (requestedMethod || genType || 'T2V') as VideoGenerationMethod
  if (referenceCount <= 0) return requested
  if (FRAME_LOCKED_METHODS.has(requested)) return requested
  return 'REF'
}

export interface MethodSelectionContext {
  segmentIndex: number
  totalSegments: number
  hasSceneImage: boolean
  /** Beat-first: approved storyboard start frame URL. */
  hasStartFrameUrl?: boolean
  /** Explicit segment end-frame URL (required for true Veo FTV interpolation). */
  hasEndFrameUrl: boolean
  hasCharacterRefs: boolean
  hasPreviousLastFrame: boolean
  hasPreviousVeoRef: boolean  // For EXT mode
  isEstablishingShot: boolean
  shotType?: 'wide' | 'medium' | 'close-up' | 'extreme-close-up' | 'unknown'
  previousShotType?: 'wide' | 'medium' | 'close-up' | 'extreme-close-up' | 'unknown'
  hasDialogue: boolean
  hasSignificantMotion: boolean
}

export interface MethodSelectionResult {
  method: Exclude<VideoGenerationMethod, 'AUTO'>
  confidence: number  // 0-1 scale
  reasoning: string
  warnings?: string[]
  fallbackMethod?: Exclude<VideoGenerationMethod, 'AUTO'>
}

/**
 * Analyzes prompt text to detect shot type
 */
export function detectShotType(prompt: string): MethodSelectionContext['shotType'] {
  const text = prompt.toLowerCase()
  
  if (/\b(extreme close[- ]?up|ecu|macro|detail shot)\b/.test(text)) {
    return 'extreme-close-up'
  }
  if (/\b(close[- ]?up|cu|tight shot|face|eyes|hands)\b/.test(text)) {
    return 'close-up'
  }
  if (/\b(medium|mid[- ]?shot|waist|ms|mcu|mcl)\b/.test(text)) {
    return 'medium'
  }
  if (/\b(wide|establishing|master|long shot|full shot|ws|els)\b/.test(text)) {
    return 'wide'
  }
  
  return 'unknown'
}

/**
 * Detects if prompt contains dialogue
 */
export function hasDialogueInPrompt(prompt: string): boolean {
  const text = prompt.toLowerCase()
  return /\b(says?|speaks?|talks?|dialogue|conversation|asks?|replies?|whispers?|shouts?|yells?)\b/.test(text) ||
    /"[^"]+"/i.test(prompt) ||  // Quoted speech
    /\b(lines?|delivery|monologue)\b/.test(text)
}

/**
 * Detects significant motion in prompt
 */
export function hasMotionInPrompt(prompt: string): boolean {
  const text = prompt.toLowerCase()
  return /\b(runs?|fights?|chases?|explosion|crash|falls?|jumps?|attacks?|escapes?|action|moves?|walks?|drives?|flies?)\b/.test(text)
}

/**
 * Main method selection function
 * Analyzes context and returns the optimal Veo generation method
 */
export function selectOptimalMethod(context: MethodSelectionContext): MethodSelectionResult {
  const {
    segmentIndex,
    hasSceneImage,
    hasStartFrameUrl,
    hasEndFrameUrl,
    hasCharacterRefs,
    hasPreviousLastFrame,
    hasPreviousVeoRef,
    isEstablishingShot,
    shotType,
    previousShotType,
    hasDialogue,
    hasSignificantMotion,
  } = context
  
  const isFirstSegment = segmentIndex === 0
  const hasReferences = hasCharacterRefs
  const shotTypeChanged = previousShotType && shotType && previousShotType !== shotType
  const isCloseUp = shotType === 'close-up' || shotType === 'extreme-close-up'
  const hasFrameAnchor = Boolean(hasStartFrameUrl || hasSceneImage)
  
  // Decision Tree (per-shot archetype order: Continuation -> Kinetic Action -> Dialogue CU -> Fresh Staging REF -> Establishing F2V)

  // Rule 1: Continuation with valid prior Veo/Omni video ref and unchanged framing → EXT
  if (!isFirstSegment && !shotTypeChanged && hasPreviousVeoRef) {
    return {
      method: 'EXT',
      confidence: 0.95,
      reasoning:
        isCloseUp && hasDialogue
          ? 'Close-up with dialogue - EXT provides seamless lip sync and expression continuity'
          : 'Continuation of same shot type - EXT provides seamless transition',
    }
  }

  // Rule 2: Kinetic action shot with approved keyframes → FTV (bookend) or I2V (never Omni REF)
  if (hasSignificantMotion && hasStartFrameUrl) {
    return {
      method: hasEndFrameUrl ? 'FTV' : 'I2V',
      confidence: hasEndFrameUrl ? 0.96 : 0.9,
      reasoning: hasEndFrameUrl
        ? 'High-kinetic action shot with start and end keyframes — FTV bookends physical motion cleanly'
        : 'High-kinetic action shot with start keyframe — I2V grounds motion physics cleanly',
      fallbackMethod: hasReferences ? 'REF' : 'T2V',
    }
  }

  // Rule 3: Dialogue close-up with approved start frame → FTV/I2V (locks face & expression)
  if (isCloseUp && hasDialogue && hasStartFrameUrl) {
    return {
      method: hasEndFrameUrl ? 'FTV' : 'I2V',
      confidence: 0.94,
      reasoning: 'Dialogue close-up with approved frame — F2V locks facial identity and lip-sync performance',
      fallbackMethod: hasReferences ? 'REF' : undefined,
    }
  }

  // Rule 4: Establishing / atmospheric shot with scene or start frame and no cast refs → I2V/FTV
  if (isEstablishingShot && hasFrameAnchor && !hasReferences) {
    return {
      method: hasStartFrameUrl && hasEndFrameUrl ? 'FTV' : 'I2V',
      confidence: 0.95,
      reasoning: 'Establishing shot with scene image - I2V animates the composed scene frame',
    }
  }

  // Rule 5: Fresh camera staging / multi-subject blocking with character/library refs → REF
  if (hasCharacterRefs) {
    return {
      method: 'REF',
      confidence: 0.94,
      reasoning: 'Beat references resolved — Omni REF preserves character, wardrobe, location, and props with staging freedom',
      fallbackMethod: hasStartFrameUrl ? 'I2V' : undefined,
    }
  }

  // Rule 6: Approved start frame without library refs → FTV or I2V
  if (hasStartFrameUrl) {
    return {
      method: hasEndFrameUrl ? 'FTV' : 'I2V',
      confidence: 0.92,
      reasoning: hasEndFrameUrl
        ? 'Approved storyboard start and end frames — FTV interpolates between keyframes'
        : 'Approved storyboard start frame — I2V animates from keyframe',
    }
  }
  
  // Rule 7: First segment with scene image → I2V
  if (isFirstSegment && hasSceneImage) {
    return {
      method: 'I2V',
      confidence: 0.90,
      reasoning: 'First segment with scene image - I2V provides precise control over opening frame',
      fallbackMethod: hasReferences ? 'REF' : 'T2V',
    }
  }
  
  // Rule 8: Has previous last frame but no Veo ref → I2V with last frame
  if (!isFirstSegment && hasPreviousLastFrame && !hasPreviousVeoRef) {
    return {
      method: 'I2V',
      confidence: 0.78,
      reasoning: 'Previous frame available but no Veo reference - I2V with last frame as start',
      warnings: ['Video was regenerated - using I2V instead of EXT'],
    }
  }
  
  // Default fallback → T2V
  return {
    method: 'T2V',
    confidence: 0.50,
    reasoning: 'Fallback - basic text-to-video generation',
    warnings: [
      'Consider adding reference images for better quality',
      'Generate a scene image for visual consistency',
    ],
  }
}

/**
 * Validates if a method can be used with given context
 */
export function validateMethodForContext(
  method: Exclude<VideoGenerationMethod, 'AUTO'>,
  context: MethodSelectionContext
): { valid: boolean; error?: string; suggestion?: Exclude<VideoGenerationMethod, 'AUTO'> } {
  switch (method) {
    case 'I2V':
      if (!context.hasSceneImage && !context.hasPreviousLastFrame) {
        return {
          valid: false,
          error: 'I2V requires a start frame (scene image or previous frame)',
          suggestion: context.hasCharacterRefs ? 'REF' : 'T2V',
        }
      }
      break
      
    case 'EXT':
      if (!context.hasPreviousVeoRef) {
        return {
          valid: false,
          error: 'EXT requires a previous Veo-generated video reference',
          suggestion: context.hasPreviousLastFrame ? 'I2V' : 'REF',
        }
      }
      break
      
    case 'FTV':
      if (!context.hasSceneImage || !context.hasEndFrameUrl) {
        return {
          valid: false,
          error:
            'FTV requires both a start frame (scene image or startFrameUrl) and an end frame URL',
          suggestion: context.hasSceneImage ? 'I2V' : context.hasCharacterRefs ? 'REF' : 'T2V',
        }
      }
      break
      
    case 'REF':
      if (!context.hasCharacterRefs) {
        return {
          valid: false,
          error: 'REF requires at least one reference image',
          suggestion: 'T2V',
        }
      }
      break
  }
  
  return { valid: true }
}

/**
 * Gets the method with fallback if primary is invalid
 * 
 * FRAME-FIRST WORKFLOW: I2V and FTV methods REQUIRE frames.
 * If frames are missing, we DO NOT silently fall back to T2V.
 * Instead, we return the method with warnings and let the UI block the action.
 * This ensures users generate frames before video for character consistency.
 */
export function getMethodWithFallback(
  requestedMethod: VideoGenerationMethod,
  context: MethodSelectionContext
): MethodSelectionResult {
  // If AUTO, use intelligent selection
  if (requestedMethod === 'AUTO') {
    return selectOptimalMethod(context)
  }
  
  // Validate requested method
  const validation = validateMethodForContext(requestedMethod, context)
  
  if (validation.valid) {
    return {
      method: requestedMethod,
      confidence: 1.0,
      reasoning: 'User-selected method is valid for context',
    }
  }
  
  // FRAME-FIRST WORKFLOW: For I2V and FTV, do NOT silently fall back to T2V
  // Return the method with error - let UI/API handle the prerequisite enforcement
  if (requestedMethod === 'I2V' || requestedMethod === 'FTV') {
    return {
      method: requestedMethod,
      confidence: 0,
      reasoning: validation.error || 'Missing prerequisites for frame-based generation',
      warnings: [
        validation.error!,
        'FRAME-FIRST: Generate keyframes in the Frame step before video generation.',
        'Character faces baked into frames provide better consistency than T2V.',
      ],
      fallbackMethod: validation.suggestion,
    }
  }
  
  // Explicit REF stays REF. Demoting it to T2V dropped the reference images and
  // sent Omni a prose description of the plates instead.
  if (requestedMethod === 'REF') {
    return {
      method: 'REF',
      confidence: validation.valid ? 1 : 0.7,
      reasoning: validation.valid
        ? 'User-selected method is valid for context'
        : `${validation.error || 'REF requested'}. Keeping reference-to-video.`,
      warnings: validation.error ? [validation.error] : undefined,
    }
  }

  // Explicit beat-first T2V must not be rewritten to I2V because a scene image exists.
  if (requestedMethod === 'T2V') {
    return {
      method: 'T2V',
      confidence: 0.7,
      reasoning: `${validation.error || 'Beat-first method'}. Keeping text-to-video instead of animating a scene image.`,
      warnings: validation.error ? [validation.error] : undefined,
    }
  }

  // EXT without a Veo ref may use the suggested method. REF/T2V never reach this branch.
  if (validation.suggestion) {
    const fallbackResult = selectOptimalMethod(context)
    return {
      method: validation.suggestion,
      confidence: fallbackResult.confidence * 0.9,
      reasoning: `${validation.error}. Using ${validation.suggestion} instead.`,
      warnings: [validation.error!],
    }
  }
  
  // Ultimate fallback
  return selectOptimalMethod(context)
}

/**
 * Builds context from segment and scene data
 */
export function buildMethodSelectionContext(
  segment: {
    segmentId: string
    sequenceIndex: number
    generatedPrompt?: string
    isEstablishingShot?: boolean
    references?: {
      startFrameUrl?: string | null
      endFrameUrl?: string | null
      characterIds?: string[]
    }
  },
  scene: {
    imageUrl?: string
  },
  previousSegment?: {
    activeAssetUrl?: string | null
    generatedPrompt?: string | null
    takes?: Array<{ veoVideoRef?: string }>
  },
  totalSegments: number = 1,
  allCharacterRefs: string[] = []
): MethodSelectionContext {
  const prompt = segment.generatedPrompt || ''
  const shotType = detectShotType(prompt)
  const previousPrompt = previousSegment?.generatedPrompt || ''
  
  // Check if previous segment has a Veo reference
  const hasPreviousVeoRef = previousSegment?.takes?.some(t => t.veoVideoRef) || false
  const hasPreviousLastFrame = !!previousSegment?.activeAssetUrl
  
  // Check character references
  const hasCharacterRefs = (segment.references?.characterIds?.length || 0) > 0 || allCharacterRefs.length > 0
  
  // hasSceneImage is true if:
  // 1. Scene has an imageUrl, OR
  // 2. Segment has a startFrameUrl explicitly set (user selected a start frame)
  const hasStartFrame = !!segment.references?.startFrameUrl
  const hasEndFrameUrl = !!segment.references?.endFrameUrl
  const hasSceneImage = !!scene.imageUrl || hasStartFrame
  
  return {
    segmentIndex: segment.sequenceIndex,
    totalSegments,
    hasSceneImage,
    hasStartFrameUrl: hasStartFrame,
    hasEndFrameUrl,
    hasCharacterRefs,
    hasPreviousLastFrame: hasPreviousLastFrame || hasStartFrame,  // Also consider explicit startFrameUrl
    hasPreviousVeoRef,
    isEstablishingShot: segment.isEstablishingShot || false,
    shotType,
    previousShotType: previousPrompt ? detectShotType(previousPrompt) : undefined,
    hasDialogue: hasDialogueInPrompt(prompt),
    hasSignificantMotion: hasMotionInPrompt(prompt),
  }
}

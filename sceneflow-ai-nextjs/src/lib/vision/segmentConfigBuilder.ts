/**
 * Pure segment config builder — no React hooks.
 * Dynamically imported by useVideoQueue to avoid webpack TDZ with DirectorConsole.
 */

import { resolveVeoRefForExtension } from '@/lib/video/veoChainQueue'
import type { SceneSegment, VideoGenerationMethod } from '@/components/vision/scene-production/types'
import {
  collectDraftStoryboardFrameWarnings,
  resolveEffectiveStoryboardTier,
} from '@/lib/storyboard/storyboardQuality'
import { getSceneBeats, isBeatExcluded } from '@/lib/script/beatMigration'
import {
  beatDirectionOwnsVideoPrompt,
  compileBeatVideoPromptFromDirection,
  isStaleSavedVideoPrompt,
  sameBeatOwnVideoPrompt,
} from '@/lib/scene/beatVideoPromptCompiler'
import { buildSceneStateLedger } from '@/lib/scene/sceneStateLedger'
import { parsePersistedMusicCues, resolveBeatMusicCue } from '@/lib/script/sceneMusicCues'
import type { DetailedSceneDirection } from '@/types/scene-direction'
import {
  applyVideoGenerationToConfig,
  resolveVideoGeneration,
  type VideoGenerationMode,
  type VideoGenerationQuality,
  type VideoSourceMethod,
} from '@/lib/video/videoGenerationPolicy'
import type { VideoGenerationConfig, ApprovalStatus } from '@/components/vision/scene-production/types'
import {
  buildDefaultBatchGuidePrompt,
  type GuideCharacterDemographic,
  type GuidePromptSceneContext,
} from '@/lib/scene/segmentGuidePrompt'
import {
  compileFtvTransitionPrompt,
  narrowPromptForFtvFrameLock,
  buildMinimalFtvPerformPrompt,
  FTV_SILENT_MOTION_HINT,
  buildFtvSilentMotionHint,
} from '@/lib/vision/ftvPromptNormalize'
import { resolvePreferredStoryboardUrl } from '@/lib/storyboard/mergeSceneMedia'
import {
  assignStillUrl,
  BEAT_ACTION_START_STILL_SLOT,
  BEAT_END_STILL_SLOT,
  BEAT_START_STILL_SLOT,
  END_FRAME_STILL_SLOT,
  START_FRAME_STILL_SLOT,
  mediaRecencyMs,
  resolveDesignatedStillUrl,
  stillVersionsOnRow,
  type MediaVersionSource,
} from '@/lib/storyboard/mediaVersions'
import {
  resolveSegmentVideoReferences,
  type LabeledVideoReference,
} from '@/lib/vision/resolveBeatVideoReferences'
import {
  normalizeReferenceImages,
  prioritizeAndCapOmniVideoReferences,
} from '@/lib/video/normalizeReferenceImages'
import { MAX_OMNI_VIDEO_REFERENCE_IMAGES } from '@/lib/vision/referenceLimits'
import type { LocationReference } from '@/types/visionReferences'
import type { VisualReference } from '@/types/visionReferences'
import {
  optimizeStandardOmniSettings,
  STANDARD_TAKE_DURATION_SECONDS,
} from '@/lib/intelligence/standard-shot-settings'
import {
  clampOmniDurationForMethod,
  isOmniInteractionContinuationRef,
} from '@/lib/config/modelConfig'
import { estimateSpokenDurationSeconds } from '@/lib/scene/dialogueSegmentSplit'
import { resolveShotClipRoute } from '@/lib/video/resolveShotClipRoute'
import { clampKling45Duration } from '@/lib/script/klingActionDirectives'

export { STANDARD_TAKE_DURATION_SECONDS }

/** Scene script + audio fields used to auto-build Veo guide text for batch generate */
export type SegmentGuideContext = {
  scene: GuidePromptSceneContext
  characters?: GuideCharacterDemographic[]
  sceneIndex?: number
  filmTitle?: string
  projectCharacters?: Array<{
    id?: string
    name?: string
    type?: string
    referenceImage?: string
    description?: string
    appearanceDescription?: string
    visionDescription?: string
    height?: string
    gender?: string
    hairStyle?: string
    hairColor?: string
    defaultWardrobe?: string
    wardrobeAccessories?: string
    wardrobes?: unknown[]
  }>
  locationReferences?: LocationReference[]
  objectReferences?: VisualReference[]
  /** Full scene record for beat / reference resolution */
  fullScene?: Record<string, unknown>
}

/**
 * FTV-SPECIFIC: Removes motion language that conflicts with end-frame anchoring
 * 
 * Problem: Prompts like "camera pulls back" or "character walks away" cause Veo
 * to generate video that doesn't match the end frame because the motion described
 * moves AWAY from the end state rather than TOWARDS it.
 * 
 * Solution: Strip out directional motion that could conflict, and add anchoring language.
 * 
 * Design Decision: Anchoring phrase is PREPENDED (not appended) because Veo 3.1
 * weights the beginning of prompts more heavily for compositional guidance.
 */
function sanitizeFTVPrompt(prompt: string): string {
  if (!prompt) return prompt
  
  // Motion phrases that commonly conflict with end-frame matching
  // These describe movement AWAY from a position rather than towards it
  const conflictingPatterns = [
    // Camera movements away
    /camera\s+(pulls?\s+back|dollies?\s+(back|out)|zooms?\s+out|tracks?\s+(back|away)|retreats?|withdraws?)/gi,
    /pull-?back/gi,
    /dolly\s+out/gi,
    /zoom\s+out/gi,
    /wide-?angle.*reveals?/gi,
    /revealing\s+(the|a)/gi,
    // Character movements away
    /(walks?|moves?|steps?|turns?|exits?|leaves?|departs?)\s+(away|off|out|back)/gi,
    /walking\s+away/gi,
    /turning\s+away/gi,
    /exits?\s+(the\s+)?(scene|frame|room|shot)/gi,
    // Generic away movements
    /moves?\s+to\s+(the\s+)?(background|distance|far)/gi,
    /recedes?/gi,
    /fades?\s+(away|out|back)/gi,
  ]
  
  let sanitized = prompt
  
  // Remove conflicting motion phrases
  for (const pattern of conflictingPatterns) {
    sanitized = sanitized.replace(pattern, '')
  }
  
  // Clean up any double spaces or orphaned punctuation
  sanitized = sanitized
    .replace(/\s+/g, ' ')
    .replace(/\s+\./g, '.')
    .replace(/\.\s*\./g, '.')
    .replace(/,\s*,/g, ',')
    .replace(/^\s*[,\.]\s*/g, '')
    .trim()
  
  return sanitized
}

/**
 * FTV-SPECIFIC: Minimal text for frame-to-frame interpolation.
 *
 * Start/end images encode blocking and pose; when dialogue exists, only the perform cue
 * (`Name speaks, "..."`) is sent. Silent beats get a one-line motion hint plus optional camera metadata.
 */
export function generateFTVMotionPrompt(segment: SceneSegment, skipAnchoringPhrase?: boolean): string {
  let basePrompt = ''

  if (segment.userInstruction && segment.userInstruction.trim()) {
    basePrompt = segment.userInstruction.trim()
  } else if (segment.userEditedPrompt && segment.userEditedPrompt.trim()) {
    basePrompt = segment.userEditedPrompt.trim()
  } else if (segment.videoPrompt && segment.videoPrompt.trim()) {
    basePrompt = segment.videoPrompt.trim()
  } else if (segment.generatedPrompt && segment.generatedPrompt.trim()) {
    basePrompt = segment.generatedPrompt.trim()
  } else {
    const parts: string[] = []
    if (segment.action || segment.actionPrompt) {
      parts.push(segment.action || segment.actionPrompt || '')
    }
    if (segment.emotionalBeat) {
      parts.push(`Emotional tone: ${segment.emotionalBeat}`)
    }
    basePrompt = parts.join('. ') || 'Subtle ambient motion and natural movement.'
  }

  basePrompt = compileFtvTransitionPrompt(basePrompt, { hasEndFrame: true })
  basePrompt = sanitizeFTVPrompt(basePrompt)

  const cameraMovement = segment.cameraMovement || ''
  if (cameraMovement && cameraMovement.toLowerCase() !== 'static') {
    const isConflicting = /pull|back|out|away|retreat|reveal/i.test(cameraMovement)
    if (!isConflicting && !basePrompt.toLowerCase().includes('camera')) {
      basePrompt = `Camera ${cameraMovement}. ${basePrompt}`.trim()
    }
  }

  const dialogueOnly = buildMinimalFtvPerformPrompt(segment, basePrompt)
  if (dialogueOnly) {
    if (basePrompt && !basePrompt.includes(dialogueOnly) && !/\bspeaks,\s*"/i.test(basePrompt)) {
      return `${basePrompt} ${dialogueOnly}`.trim()
    }
    return basePrompt || dialogueOnly
  }

  if (!basePrompt.trim()) {
    basePrompt = 'Subtle natural motion and expression between the two keyframes.'
  }

  const hasTransitionLanguage = /\b(interpolat|transition|between.*frame|start.*end\s*frame|end\s*keyframe|final\s*frame|smoothly\s*(interpolate|transition)|match.*end)\b/i.test(
    basePrompt
  )

  if (skipAnchoringPhrase || hasTransitionLanguage) {
    console.log(
      '[FTV Prompt] Silent beat — skipping short motion hint:',
      skipAnchoringPhrase ? 'explicitly requested' : 'prompt already has transition language'
    )
    return basePrompt
  }

  const motionHint = buildFtvSilentMotionHint(segment.cameraMovement, basePrompt)
  const finalPrompt = `${motionHint}\n\n${basePrompt}`
  console.log('[FTV Prompt] Silent beat with motion hint:', finalPrompt.substring(0, 120) + '...')
  return finalPrompt
}

/**
 * Generates a motion-focused prompt for Frame-to-Video interpolation
 * Describes movement between start and end frames, not the visual content
 * 
 * Priority:
 * 1. segment.userInstruction (user override)
 * 2. segment.userEditedPrompt (user-edited version)
 * 3. segment.generatedPrompt (AI cinematic description with scene context)
 * 4. Generated from segment metadata (action, camera, emotion)
 * 
 * Note: For Veo 3.1 speech synthesis, the generatedPrompt should include
 * dialogue in the format: "Character speaks the following line [emotion]: 'text'"
 * 
 * IMPORTANT: For FTV mode, this function routes to generateFTVMotionPrompt()
 * which prefers dialogue-only perform cues; silent beats use a short motion hint.
 */
export function generateMotionPrompt(segment: SceneSegment, sceneImageUrl?: string): string {
  const masterSceneStart =
    segment.sequenceIndex === 0 && sceneImageUrl?.trim() ? sceneImageUrl.trim() : ''
  // Check if this is FTV mode (has both start and end frames)
  const hasStartFrame = !!(
    segment.startFrameUrl ||
    segment.references?.startFrameUrl ||
    masterSceneStart
  )
  // I2V/T2V: use visual prompt logic (start frame only; no end-frame interpolation)
  // Priority 1: User instruction override
  if (segment.userInstruction && segment.userInstruction.trim()) {
    return segment.userInstruction.trim()
  }
  
  // Priority 2: User-edited prompt (can serve as motion instruction)
  if (segment.userEditedPrompt && segment.userEditedPrompt.trim()) {
    return segment.userEditedPrompt.trim()
  }
  
  // Priority 3: AI-generated cinematic prompt (includes scene description & dialogue)
  // This is critical for Veo 3.1 speech synthesis - it contains the full context
  if (segment.generatedPrompt && segment.generatedPrompt.trim()) {
    // Add camera motion context if available
    const cameraMovement = segment.cameraMovement || ''
    if (cameraMovement && cameraMovement.toLowerCase() !== 'static') {
      return `Camera ${cameraMovement}. ${segment.generatedPrompt.trim()}`
    }
    return segment.generatedPrompt.trim()
  }
  
  const action = segment.action || segment.actionPrompt || ''
  const cameraMovement = segment.cameraMovement || ''
  const emotionalBeat = segment.emotionalBeat || ''
  
  // Build motion-focused prompt from metadata
  const parts: string[] = []
  
  // Camera movement first (most important for interpolation)
  if (cameraMovement) {
    parts.push(`Camera ${cameraMovement}.`)
  }
  
  // Character/subject action
  if (action) {
    const motionAction = action.replace(/^(The )?character /, '')
    parts.push(motionAction)
  }
  
  // Emotional context for subtle performance
  if (emotionalBeat) {
    parts.push(`Emotional tone: ${emotionalBeat}.`)
  }
  
  // Default motion instruction if nothing specific
  if (parts.length === 0) {
    parts.push('Smooth camera movement, subtle ambient motion.')
  }
  
  return parts.join(' ')
}

/**
 * Generates a visual-focused prompt for I2V/T2V generation
 * Describes the scene and atmosphere
 * 
 * Priority:
 * 1. segment.userInstruction (user override)
 * 2. segment.userEditedPrompt (user-edited version)
 * 3. segment.generatedPrompt (AI-generated from script)
 * 4. segment.actionPrompt (action description)
 * 5. Built from metadata (shotType, action)
 */
export function generateVisualPrompt(segment: SceneSegment, sceneImageUrl?: string): string {
  // Priority 1: User instruction override
  if (segment.userInstruction && segment.userInstruction.trim()) {
    return segment.userInstruction.trim()
  }
  
  // Priority 2: User-edited prompt
  if (segment.userEditedPrompt && segment.userEditedPrompt.trim()) {
    return segment.userEditedPrompt.trim()
  }
  
  // Priority 3: Generated prompt from AI/script
  if (segment.generatedPrompt && segment.generatedPrompt.trim()) {
    return segment.generatedPrompt.trim()
  }
  
  // Priority 4: Action prompt
  if (segment.actionPrompt && segment.actionPrompt.trim()) {
    return segment.actionPrompt.trim()
  }
  
  // Priority 5: Build from metadata
  const action = segment.action || ''
  const shotType = segment.shotType || 'medium shot'
  
  const parts: string[] = []
  
  parts.push(`${shotType},`)
  
  if (action) {
    parts.push(action)
  }
  
  // Add cinematic quality markers
  parts.push('cinematic lighting, film grain, high quality')
  
  return parts.join(' ')
}

/**
 * Determines the recommended generation method based on available assets.
 *
 * Priority:
 * 1. EXT — continuation with valid prior veoVideoRef
 * 2. REF — beat references resolve (Omni reference_to_video / Kling elements)
 * 3. EXT — existing video asset
 * 4. T2V — fallback (do not silently I2V from an animatic start frame)
 */
export function detectRecommendedMethod(
  segment: SceneSegment,
  _sceneImageUrl?: string,
  allSegments?: SceneSegment[],
  guideContext?: SegmentGuideContext
): VideoGenerationMethod {
  if (
    segment.veoTimelineContinuation ||
    segment.generationMethod === 'EXT' ||
    segment.videoChain?.chainMethod === 'extension'
  ) {
    const segments = allSegments ?? []
    const partIndex =
      segment.dialoguePortion?.partIndex ?? segment.videoChain?.partIndex ?? segment.sequenceIndex
    if (partIndex > 0) {
      const prev =
        segments.find(
          (s) =>
            s.beatId === segment.beatId &&
            (s.dialoguePortion?.partIndex === partIndex - 1 ||
              s.videoChain?.partIndex === partIndex - 1)
        ) ?? segments.find((s) => s.sequenceIndex === segment.sequenceIndex - 1)
      if (prev?.takes?.[0]?.veoVideoRef?.trim()) {
        return 'EXT'
      }
    }
  }

  const hasExistingVideo = !!(segment.activeAssetUrl && segment.assetType === 'video')

  if (
    guideContext?.fullScene &&
    guideContext.projectCharacters &&
    segment.beatId
  ) {
    const resolved = resolveSegmentVideoReferences(segment, guideContext.fullScene, {
      sceneIndex: guideContext.sceneIndex,
      projectCharacters: guideContext.projectCharacters,
      locationReferences: guideContext.locationReferences ?? [],
      objectReferences: guideContext.objectReferences ?? [],
      filmTitle: guideContext.filmTitle,
    })
    if (resolved.urlList.length > 0) {
      return 'REF'
    }
  }

  // Video Extension: If we have existing video and want to extend
  if (hasExistingVideo) {
    return 'EXT'
  }

  // Text-to-Video: no library ingredients — do not silently I2V from animatic frames
  return 'T2V'
}

/** Attach the beat/animatic frame only when the user opted in or the mode is explicitly I2V/EXT. */
/**
 * Option A two-stage wide-shot filter: when an approved Stage 1 Start Still is
 * attached as the Opening Frame (0s) alongside Omni `REF`, keep ONLY character
 * identity portraits (drop location, prop, and separate wardrobe plates since the
 * Start Still already locks room/prop/wardrobe scale) and reserve 1 multimodal
 * slot for `startFrame`.
 */
export function filterIdentityRefsForStartAnchoredVideo(
  refs: VideoGenerationConfig['referenceImages'],
  maxSlots: number = Math.max(1, MAX_OMNI_VIDEO_REFERENCE_IMAGES - 1)
): NonNullable<VideoGenerationConfig['referenceImages']> {
  if (!Array.isArray(refs) || refs.length === 0) return []
  type VideoReferenceEntry = Exclude<
    NonNullable<VideoGenerationConfig['referenceImages']>,
    string[]
  >[number]
  const filtered: VideoReferenceEntry[] = []
  for (const entry of refs) {
    if (!entry || typeof entry === 'string') continue
    const role = (entry.role || '').toLowerCase()
    const refRole = (entry.refRole || '').toLowerCase()
    if (
      role === 'location' ||
      role === 'prop' ||
      role === 'wardrobe' ||
      refRole === 'location' ||
      refRole === 'prop' ||
      refRole === 'wardrobe'
    ) {
      continue
    }
    if (
      role === 'identity' ||
      role === 'character' ||
      refRole === 'identity' ||
      refRole === 'wardrobe-diptych' ||
      entry.type === 'character'
    ) {
      filtered.push(entry)
    }
  }
  return filtered.slice(0, maxSlots)
}

export function shouldAttachBeatStartFrame(input: {
  mode?: string | null
  useBeatFrameAsStart?: boolean | null
}): boolean {
  if (input.useBeatFrameAsStart === true) return true
  const mode = input.mode ?? ''
  return (
    mode === 'I2V' ||
    mode === 'FTV' ||
    mode === 'EXT' ||
    mode === 'IMAGE_TO_VIDEO' ||
    mode === 'EXTEND'
  )
}

/** Resolve beat reference images when guide context includes full scene + libraries. */
export function resolveConfigReferences(
  segment: SceneSegment,
  guideContext?: SegmentGuideContext
): { referenceImages?: string[]; labeledRefs: LabeledVideoReference[] } {
  if (
    !guideContext?.fullScene ||
    !guideContext.projectCharacters ||
    !segment.beatId
  ) {
    return { labeledRefs: [] }
  }
  const resolved = resolveSegmentVideoReferences(segment, guideContext.fullScene, {
    sceneIndex: guideContext.sceneIndex,
    projectCharacters: guideContext.projectCharacters,
    locationReferences: guideContext.locationReferences ?? [],
    objectReferences: guideContext.objectReferences ?? [],
    filmTitle: guideContext.filmTitle,
  })
  if (resolved.urlList.length === 0) {
    return { labeledRefs: [] }
  }
  return {
    referenceImages: resolved.urlList,
    labeledRefs: resolved.labeledRefs,
  }
}

/** Prefer labeled refs for Omni; fall back to bare URL list when labels unavailable. */
export function toConfigReferenceImages(resolved: {
  referenceImages?: string[]
  labeledRefs: LabeledVideoReference[]
}): VideoGenerationConfig['referenceImages'] {
  if (resolved.labeledRefs.length > 0) {
    return resolved.labeledRefs.map((r) => ({
      url: r.url,
      type: r.type,
      name: r.name,
      role: r.role,
      refRole: r.refRole,
      characterName: r.characterName,
      propName: r.propName,
      locationName: r.locationName,
      promptToken: r.promptToken,
      subjectOrdinal: r.subjectOrdinal,
      wardrobeDescription: r.wardrobeDescription,
      identityTraits: r.identityTraits,
    }))
  }
  if (resolved.referenceImages?.length) {
    return resolved.referenceImages
  }
  return undefined
}

/** True when batch auto-guide can include dialogue (IDs or embedded segment lines). */
export function segmentHasBatchGuideDialogue(segment: SceneSegment): boolean {
  return (
    (segment.dialogueLineIds?.length ?? 0) > 0 ||
    (segment.dialogueLines?.length ?? 0) > 0
  )
}

/** Stamp a production start/end still as a versioned current pointer. */
export function stampProductionFrameUrl(
  segment: SceneSegment,
  frameType: 'start' | 'end',
  url: string,
  source: MediaVersionSource = 'generate'
): SceneSegment {
  const trimmed = url.trim()
  if (!trimmed) return segment
  const spec = frameType === 'start' ? START_FRAME_STILL_SLOT : END_FRAME_STILL_SLOT
  const refs = assignStillUrl(
    { ...(segment.references || {}) } as Record<string, unknown>,
    spec,
    trimmed,
    { source }
  )
  return {
    ...segment,
    ...(frameType === 'start' ? { startFrameUrl: trimmed } : { endFrameUrl: trimmed }),
    references: refs as SceneSegment['references'],
  }
}

/** Apply a beat-level start frame URL to all production segments for that beat. */
export function applyStartFrameUrlToProductionSegments(
  segments: SceneSegment[],
  beatId: string,
  newUrl: string,
  source: MediaVersionSource = 'generate'
): SceneSegment[] {
  const trimmed = newUrl.trim()
  if (!trimmed || !beatId.trim()) return segments

  return segments.map((seg) => {
    if (seg.beatId !== beatId) return seg
    return stampProductionFrameUrl(seg, 'start', trimmed, source)
  })
}

/** Apply a beat-level end frame URL to all production segments for that beat. */
export function applyEndFrameUrlToProductionSegments(
  segments: SceneSegment[],
  beatId: string,
  newUrl: string,
  source: MediaVersionSource = 'generate'
): SceneSegment[] {
  const trimmed = newUrl.trim()
  if (!trimmed || !beatId.trim()) return segments

  return segments.map((seg) => {
    if (seg.beatId !== beatId) return seg
    return stampProductionFrameUrl(seg, 'end', trimmed, source)
  })
}

/** Live beat start/end frames reconciled with production segment overrides and source method. */
export function resolveExpressGenerationMethod(
  hasRefs: boolean,
  hasStartFrame: boolean,
  hasEndFrame = false,
  preferredSourceMethod?: 'reference' | 'frame'
): 'REF' | 'I2V' | 'FTV' | 'T2V' {
  if (preferredSourceMethod === 'frame') {
    if (hasStartFrame && hasEndFrame) return 'FTV'
    return 'I2V'
  }
  if (preferredSourceMethod === 'reference') {
    return hasRefs ? 'REF' : 'T2V'
  }
  return hasRefs ? 'REF' : hasStartFrame && hasEndFrame ? 'FTV' : hasStartFrame ? 'I2V' : 'T2V'
}

/** Live beat start frame reconciled with production segment overrides. */
export function resolveEffectiveStartFrameUrl(
  segment: SceneSegment,
  scene?: Record<string, unknown> | null,
  sceneImageUrl?: string
): string | null {
  const beatId = segment.beatId?.trim()
  const segmentUrl =
    segment.startFrameUrl?.trim() ||
    segment.references?.startFrameUrl?.trim() ||
    null

  let beatUrl: string | null = null
  let beatActionStartUrl: string | null = null
  let beatStillUrl: string | null = null
  let beatRow: Record<string, unknown> | undefined
  let beatPreferredSlot = BEAT_START_STILL_SLOT
  if (beatId && scene) {
    const beat = getSceneBeats(scene).find((b) => b.beatId === beatId)
    beatRow = beat as unknown as Record<string, unknown> | undefined
    beatActionStartUrl =
      resolveDesignatedStillUrl(
        beat?.storyboardStartImageUrl,
        beat?.storyboardStartImageVersionId,
        beat?.storyboardStartImageVersions
      ) || null
    beatStillUrl =
      resolveDesignatedStillUrl(
        beat?.storyboardImageUrl,
        beat?.storyboardImageVersionId,
        beat?.storyboardImageVersions
      ) || null
    if (beatActionStartUrl && beatStillUrl && beatActionStartUrl !== beatStillUrl) {
      const actionStartAt = mediaRecencyMs(
        beatActionStartUrl,
        stillVersionsOnRow(beatRow, BEAT_ACTION_START_STILL_SLOT)
      )
      const stillAt = mediaRecencyMs(
        beatStillUrl,
        stillVersionsOnRow(beatRow, BEAT_START_STILL_SLOT)
      )
      if (stillAt > 0 && actionStartAt > 0 && stillAt > actionStartAt) {
        beatUrl = beatStillUrl
        beatPreferredSlot = BEAT_START_STILL_SLOT
      } else {
        beatUrl = beatActionStartUrl
        beatPreferredSlot = BEAT_ACTION_START_STILL_SLOT
      }
    } else if (beatActionStartUrl) {
      beatUrl = beatActionStartUrl
      beatPreferredSlot = BEAT_ACTION_START_STILL_SLOT
    } else {
      beatUrl = beatStillUrl
      beatPreferredSlot = BEAT_START_STILL_SLOT
    }
  }

  // If beat has a dedicated F2V Start Frame (storyboardStartImageUrl) that is not older
  // than the Shot Still and the segment still holds the Pre-Vis Shot Still, prefer the F2V Start Frame.
  if (
    beatPreferredSlot === BEAT_ACTION_START_STILL_SLOT &&
    beatActionStartUrl &&
    segmentUrl &&
    beatStillUrl &&
    segmentUrl === beatStillUrl
  ) {
    return beatActionStartUrl
  }

  if (beatUrl && segmentUrl) {
    if (beatUrl === segmentUrl) return beatUrl
    const beatVersions = stillVersionsOnRow(beatRow, beatPreferredSlot)
    const segVersions = stillVersionsOnRow(
      segment.references as unknown as Record<string, unknown> | undefined,
      START_FRAME_STILL_SLOT
    )
    const beatAt = mediaRecencyMs(beatUrl, beatVersions)
    const segmentAt = mediaRecencyMs(segmentUrl, segVersions)
    if (beatAt && segmentAt) return beatAt >= segmentAt ? beatUrl : segmentUrl
    if (beatVersions.some((v) => v.url === segmentUrl)) return beatUrl
    return resolvePreferredStoryboardUrl(segmentUrl, beatUrl) || segmentUrl || beatUrl
  }
  if (beatUrl) return beatUrl
  if (segmentUrl) return segmentUrl

  const masterSceneFrame =
    segment.sequenceIndex === 0 && sceneImageUrl?.trim()
      ? sceneImageUrl.trim()
      : null

  return masterSceneFrame || null
}

function resolveEffectiveEndUrl(
  segment: SceneSegment,
  beatRow: Record<string, unknown> | undefined,
  beatEndUrl: string | null,
  cleanSegEnd: string | null
): string | null {
  if (beatEndUrl && cleanSegEnd) {
    if (beatEndUrl === cleanSegEnd) return beatEndUrl
    const beatVersions = stillVersionsOnRow(beatRow, BEAT_END_STILL_SLOT)
    const segVersions = stillVersionsOnRow(
      segment.references as unknown as Record<string, unknown> | undefined,
      END_FRAME_STILL_SLOT
    )
    const beatAt = mediaRecencyMs(beatEndUrl, beatVersions)
    const segAt = mediaRecencyMs(cleanSegEnd, segVersions)
    if (beatAt && segAt) return beatAt >= segAt ? beatEndUrl : cleanSegEnd
    if (beatVersions.some((v) => v.url === cleanSegEnd)) return beatEndUrl
    return resolvePreferredStoryboardUrl(cleanSegEnd, beatEndUrl) || beatEndUrl || cleanSegEnd
  }
  return beatEndUrl || cleanSegEnd || null
}

/**
 * Frames sent to frame-to-video. A single beat still copied into both slots is
 * not a start+end keyframe pair, whereas a beat with a distinct `storyboardEndImageUrl`
 * (or segment with a distinct `endFrameUrl`) provides true start+end F2V keyframes.
 */
export function resolveF2VFrameUrls(
  segment: SceneSegment,
  scene?: Record<string, unknown> | null
): { startFrameUrl: string | null; endFrameUrl: string | null } {
  const beatId = segment.beatId?.trim()
  let beatRow: Record<string, unknown> | undefined
  let beatStill: string | null = null
  let beatActionStartStill: string | null = null
  let beatEndStill: string | null = null
  if (beatId && scene) {
    const beat = getSceneBeats(scene).find((row) => row.beatId === beatId)
    beatRow = beat as unknown as Record<string, unknown> | undefined
    beatStill =
      resolveDesignatedStillUrl(
        beat?.storyboardImageUrl,
        beat?.storyboardImageVersionId,
        beat?.storyboardImageVersions
      ) || null
    beatActionStartStill =
      resolveDesignatedStillUrl(
        beat?.storyboardStartImageUrl,
        beat?.storyboardStartImageVersionId,
        beat?.storyboardStartImageVersions
      ) || null
    beatEndStill =
      resolveDesignatedStillUrl(
        beat?.storyboardEndImageUrl,
        beat?.storyboardEndImageVersionId,
        beat?.storyboardEndImageVersions
      ) || null
  }
  const segStart =
    segment.startFrameUrl?.trim() ||
    segment.references?.startFrameUrl?.trim() ||
    null
  const dedicatedSegStart =
    segStart && (!beatStill || segStart !== beatStill) ? segStart : null
  const rawStart =
    beatActionStartStill ||
    dedicatedSegStart ||
    segStart ||
    beatStill ||
    null
  const segEndCandidate =
    segment.endFrameUrl?.trim() ||
    segment.references?.endFrameUrl?.trim() ||
    null
  const cleanSegEnd =
    segEndCandidate && !/last[_-]?frame/i.test(segEndCandidate) ? segEndCandidate : null
  const rawEnd = resolveEffectiveEndUrl(segment, beatRow, beatEndStill, cleanSegEnd)

  const distinctEnd =
    rawEnd && (!beatStill || rawEnd !== beatStill) ? rawEnd : null

  if (distinctEnd && rawStart) {
    return {
      startFrameUrl: rawStart,
      endFrameUrl: distinctEnd,
    }
  }

  const dedicated = (url?: string | null) => {
    const trimmed = url?.trim() || null
    if (!trimmed || /last[_-]?frame/i.test(trimmed) || (beatStill && trimmed === beatStill)) {
      return null
    }
    return trimmed
  }
  return {
    startFrameUrl:
      beatActionStartStill ||
      dedicated(segment.startFrameUrl || segment.references?.startFrameUrl),
    endFrameUrl: dedicated(rawEnd),
  }
}

/** Opening frame for a continuous clip: the previous beat's end frame. */
export function f2vStartFromPreviousEnd(previousEndUrl?: string | null): string | null {
  const trimmed = previousEndUrl?.trim()
  return trimmed || null
}

/** Resolved URLs passed to Veo (segment fields + beat end frame + first-segment scene master frame). */
export function resolveSegmentFrameUrls(
  segment: SceneSegment,
  sceneImageUrl?: string,
  scene?: Record<string, unknown> | null
) {
  const startFrameUrl = resolveEffectiveStartFrameUrl(segment, scene, sceneImageUrl)
  let beatRow: Record<string, unknown> | undefined
  let beatEndUrl: string | null = null
  const beatId = segment.beatId?.trim()
  if (beatId && scene) {
    const beat = getSceneBeats(scene).find((b) => b.beatId === beatId)
    beatRow = beat as unknown as Record<string, unknown> | undefined
    const candidateEnd =
      resolveDesignatedStillUrl(
        beat?.storyboardEndImageUrl,
        beat?.storyboardEndImageVersionId,
        beat?.storyboardEndImageVersions
      ) || null
    const candidateStart =
      resolveDesignatedStillUrl(
        beat?.storyboardStartImageUrl,
        beat?.storyboardStartImageVersionId,
        beat?.storyboardStartImageVersions
      ) ||
      resolveDesignatedStillUrl(
        beat?.storyboardImageUrl,
        beat?.storyboardImageVersionId,
        beat?.storyboardImageVersions
      ) ||
      null
    if (candidateEnd && candidateEnd !== candidateStart) {
      beatEndUrl = candidateEnd
    }
  }
  const segEnd = segment.endFrameUrl || segment.references?.endFrameUrl || null
  const cleanSegEnd = segEnd && !/last[_-]?frame/i.test(segEnd) ? segEnd : null
  const endFrameUrl = resolveEffectiveEndUrl(segment, beatRow, beatEndUrl, cleanSegEnd)
  return { startFrameUrl, endFrameUrl }
}

/**
 * Generates confidence score for the recommended method
 * 
 * VISUAL FIDELITY SCORE: Predicts the likelihood of accurate generation
 * without character drift, hallucinations, or needing retakes.
 * 
 * Higher scores = fewer "slot machine" retakes
 * Lower scores = warn user about potential inconsistencies
 * 
 * Score factors:
 * - Method type (FTV > I2V > EXT > T2V)
 * - Frame anchors (more constraints = higher fidelity)
 * - Prompt quality (specific, detailed prompts = better results)
 * - Character references (helps maintain consistency)
 */
export function calculateConfidence(segment: SceneSegment, method: VideoGenerationMethod): number {
  const hasStartFrame = !!(segment.startFrameUrl || segment.references?.startFrameUrl)
  const hasEndFrame = !!(segment.endFrameUrl || segment.references?.endFrameUrl)
  const hasCharacterRefs = (segment.references?.characterRefs?.length || 0) > 0
  
  // Get the active prompt for quality analysis
  const activePrompt = segment.userEditedPrompt || segment.generatedPrompt || segment.userInstruction || ''
  const promptQuality = analyzePromptQuality(activePrompt)
  
  let confidence = 50 // Base confidence
  
  switch (method) {
    case 'FTV':
      // Frame-to-Video: HIGHEST FIDELITY
      // Both start+end frames constrain the output, minimizing drift
      confidence = 92
      // Prompt quality adds up to 8 points for perfect prompt
      confidence += Math.round(promptQuality * 0.08)
      break
      
    case 'I2V':
      // Image-to-Video: GOOD FIDELITY
      // Start frame anchors the beginning, but ending is unconstrained
      confidence = 75
      // Prompt is more important here since ending is unconstrained
      confidence += Math.round(promptQuality * 0.12)
      if (hasCharacterRefs) confidence += 5
      break
      
    case 'EXT':
      // Extend: MODERATE FIDELITY
      // Uses previous video context but drift increases with extensions
      confidence = 68
      confidence += Math.round(promptQuality * 0.08)
      break
      
    case 'T2V':
      // Text-to-Video: LOWEST FIDELITY
      // No visual reference = highest risk of drift/hallucination
      confidence = 35
      // Prompt quality is critical for T2V - adds up to 20 points
      confidence += Math.round(promptQuality * 0.20)
      if (hasCharacterRefs) confidence += 10
      break
  }
  
  return Math.min(100, Math.max(10, confidence))
}

/**
 * Analyzes prompt quality to estimate generation accuracy
 * Returns a score from 0-100
 * 
 * Factors:
 * - Length (too short = vague, too long = potentially conflicting)
 * - Specificity (concrete nouns, actions vs abstract concepts)
 * - Motion clarity (for video: describes actions, camera movement)
 * - Quality markers (cinematic, photorealistic, etc.)
 */
function analyzePromptQuality(prompt: string): number {
  if (!prompt || prompt.trim().length === 0) return 0
  
  const text = prompt.toLowerCase()
  const wordCount = prompt.split(/\s+/).length
  
  let score = 50 // Base score
  
  // Length scoring: optimal is 30-80 words
  if (wordCount < 10) score -= 20      // Too vague
  else if (wordCount < 20) score -= 10 // A bit short
  else if (wordCount <= 80) score += 15 // Good length
  else if (wordCount <= 120) score += 5 // Slightly long
  else score -= 10                      // Too long, may conflict
  
  // Specificity: concrete visual descriptors
  const specificTerms = [
    'camera', 'slowly', 'smoothly', 'gradually', 'subtle',
    'lighting', 'shadow', 'bright', 'dark', 'golden',
    'close-up', 'wide shot', 'medium shot', 'tracking',
    'expression', 'gesture', 'posture', 'movement'
  ]
  const specificCount = specificTerms.filter(term => text.includes(term)).length
  score += Math.min(15, specificCount * 3)
  
  // Motion/action clarity (important for video)
  const actionTerms = ['moves', 'walks', 'turns', 'looks', 'reaches', 'speaks', 'gestures', 'stands', 'sits']
  const hasActions = actionTerms.some(term => text.includes(term))
  if (hasActions) score += 10
  
  // Quality markers that help guide generation
  const qualityMarkers = ['cinematic', 'photorealistic', 'film grain', 'professional', 'high quality', '8k', '4k']
  const hasQuality = qualityMarkers.some(term => text.includes(term))
  if (hasQuality) score += 5
  
  // Negative: vague/abstract terms that can cause inconsistency
  const vagueTerms = ['beautiful', 'amazing', 'cool', 'nice', 'interesting', 'dynamic']
  const vagueCount = vagueTerms.filter(term => text.includes(term)).length
  score -= vagueCount * 5
  
  return Math.min(100, Math.max(0, score))
}

/**
 * Determines approval status based on segment state
 */
export function determineApprovalStatus(segment: SceneSegment): ApprovalStatus {
  // Already has video = rendered
  if (segment.activeAssetUrl && segment.assetType === 'video' && segment.status === 'COMPLETE') {
    return 'rendered'
  }
  
  // Currently generating
  if (segment.status === 'GENERATING') {
    return 'rendering'
  }
  
  // Has error
  if (segment.status === 'ERROR') {
    return 'error'
  }
  
  // Default: auto-ready (system configured, not yet user-reviewed)
  return 'auto-ready'
}

export interface SegmentConfigResult {
  /** Auto-drafted video generation config */
  config: VideoGenerationConfig
  /** Whether this segment is ready for rendering */
  isReady: boolean
  /** Whether user has reviewed this config */
  isApproved: boolean
  /** Recommended method display label */
  methodLabel: string
  /** Short description of why this method was chosen */
  methodReason: string
  /** Soft warning when start frame is still draft quality */
  qualityWarning?: string
}

export function buildDraftVideoGenerationConfig(
  segment: SceneSegment,
  sceneImageUrl: string | undefined,
  allSegments: SceneSegment[],
  guideContext: SegmentGuideContext | undefined,
  defaultAspectRatio: '16:9' | '9:16' | '1:1' | '4:3' = '16:9'
): {
  config: VideoGenerationConfig
  method: VideoGenerationMethod
  methodLabel: string
  methodReason: string
} {
  const method = detectRecommendedMethod(segment, sceneImageUrl, allSegments, guideContext)
  const confidence = calculateConfidence(segment, method)
  const approvalStatus = determineApprovalStatus(segment)
  const { startFrameUrl: resolvedStart, endFrameUrl: resolvedEnd } = resolveSegmentFrameUrls(
    segment,
    sceneImageUrl,
    guideContext?.fullScene
  )
  const draftTargetMethod: 'reference' | 'frame' =
    method === 'FTV' || method === 'I2V' ? 'frame' : 'reference'
  const draftHasEndFrame = Boolean(method === 'FTV' && resolvedEnd)
  let effectiveSegment = segment
  if (guideContext?.fullScene && segment.beatId && !segment.userInstruction?.trim()) {
    const fullScene = guideContext.fullScene as Record<string, unknown>
    const sceneBeats = getSceneBeats(fullScene)
    const beatIndex = sceneBeats.findIndex((entry) => entry.beatId === segment.beatId)
    const beat = beatIndex >= 0 ? sceneBeats[beatIndex] : undefined
    if (beat) {
      const spokenLine =
        segment.dialoguePortion?.excerpt?.trim() || beat.line?.trim() || undefined
      const userEdited = segment.userEditedPrompt?.trim()
      const hasGenuineUserEdited = Boolean(
        userEdited && !isStaleSavedVideoPrompt(beat, userEdited, spokenLine, draftTargetMethod)
      )
      const currentGenerated = segment.generatedPrompt?.trim() || ''
      if (
        !hasGenuineUserEdited &&
        (beatDirectionOwnsVideoPrompt(beat) ||
          draftTargetMethod === 'frame' ||
          !currentGenerated ||
          isStaleSavedVideoPrompt(beat, currentGenerated, spokenLine, draftTargetMethod))
      ) {
        const previousBeat = beatIndex > 0 ? sceneBeats[beatIndex - 1] : undefined
        const musicCue = resolveBeatMusicCue(
          parsePersistedMusicCues(fullScene.sceneMusicCues, sceneBeats),
          beatIndex
        )
        const sceneDirection = (fullScene.sceneDirection ??
          fullScene.detailedDirection ??
          null) as any
        const compiledPrompt = compileBeatVideoPromptFromDirection(beat, sceneDirection, {
          previousBeat,
          targetMethod: draftTargetMethod,
          hasEndFrame: draftHasEndFrame,
          ...(segment.dialoguePortion?.excerpt?.trim()
            ? { excerpt: segment.dialoguePortion.excerpt.trim() }
            : {}),
          continuesSameLine: (segment.dialoguePortion?.partIndex ?? 0) > 0,
          ...(musicCue ? { musicCue } : {}),
        }).prompt
        effectiveSegment = {
          ...segment,
          userEditedPrompt: undefined,
          generatedPrompt: compiledPrompt,
        }
      }
    }
  }
  const motionPrompt = generateMotionPrompt(effectiveSegment, sceneImageUrl)
  const visualPrompt = generateVisualPrompt(effectiveSegment, sceneImageUrl)

  const guidePrompt =
    guideContext?.scene && segmentHasBatchGuideDialogue(segment)
      ? buildDefaultBatchGuidePrompt(
          segment,
          guideContext.scene,
          guideContext.characters ?? []
        )
      : ''

  const referenceImages = toConfigReferenceImages(
    resolveConfigReferences(segment, guideContext)
  )

  const isContinuation =
    segment.veoTimelineContinuation ||
    segment.generationMethod === 'EXT' ||
    segment.videoChain?.chainMethod === 'extension'

  const extVeoRef =
    isContinuation ? resolveVeoRefForExtension(allSegments, segment) : undefined

  const dialogueText = segment.dialogueLines?.map((d) => d.line).join(' ') || ''
  const spokenEstimate = dialogueText.trim()
    ? Math.ceil(estimateSpokenDurationSeconds(dialogueText))
    : undefined

  const optimized = optimizeStandardOmniSettings({
    segment,
    sceneHeading: guideContext?.scene?.heading,
    sceneAction: guideContext?.scene?.action,
    sceneNumber: guideContext?.sceneIndex,
    ingredientCount: referenceImages?.length ?? 0,
    spokenDurationSeconds: spokenEstimate,
    isContinuation,
    hasOmniInteractionRef: isOmniInteractionContinuationRef(extVeoRef),
  })

  const effectiveMethod = optimized.method
  const attachStart = shouldAttachBeatStartFrame({ mode: effectiveMethod, useBeatFrameAsStart: false })

  const hasPersistedUserDuration =
    typeof segment.userDurationSeconds === 'number' &&
    Number.isFinite(segment.userDurationSeconds) &&
    segment.userDurationSeconds > 0

  const config: VideoGenerationConfig = {
    mode: effectiveMethod,
    prompt: visualPrompt,
    motionPrompt,
    visualPrompt,
    aspectRatio:
      defaultAspectRatio === '1:1' || defaultAspectRatio === '4:3' ? '16:9' : defaultAspectRatio,
    resolution: optimized.resolution,
    duration: hasPersistedUserDuration
      ? segment.userDurationSeconds!
      : optimized.duration,
    ...(hasPersistedUserDuration ? { userDurationOverride: true } : {}),
    frameRate: optimized.frameRate,
    thinkingLevel: optimized.thinkingLevel,
    omniMultiShot: optimized.omniMultiShot,
    optimizedSettingsReason: optimized.reason,
    negativePrompt: segment.negativePrompt?.trim() || '',
    approvalStatus,
    confidence,
    guidePrompt: guidePrompt || undefined,
    referenceImages: referenceImages?.length ? referenceImages : undefined,
    startFrameUrl: attachStart ? resolvedStart : null,
    endFrameUrl: null,
    sourceVideoUrl:
      extVeoRef ??
      (segment.activeAssetUrl && segment.assetType === 'video'
        ? segment.activeAssetUrl
        : null),
    videoProvider: 'vertex',
    sound: true,
    allowVeoFallback: false,
    useBeatFrameAsStart: false,
  }

  const methodLabels: Record<VideoGenerationMethod, string> = {
    FTV: 'Frame Interpolation',
    I2V: 'Image to Video',
    T2V: 'Text to Video',
    EXT: 'Video Extension',
    REF: 'Reference-Based',
    CIN: 'Cinematic',
  }

  const methodReasons: Record<VideoGenerationMethod, string> = {
    FTV: 'Legacy interpolation mode',
    I2V: 'Start frame opted in',
    T2V: 'No library ingredients — generate characters or locations first',
    EXT: 'Existing video can be extended',
    REF: 'Library ingredients (character, location, prop) guide generation',
    CIN: 'Cinematic element',
  }

  return {
    config,
    method: effectiveMethod,
    methodLabel: methodLabels[effectiveMethod],
    methodReason: methodReasons[effectiveMethod],
  }
}

/**
 * Pure batch config builder for Director Console queue initialization.
 */
export function buildSegmentConfigsMap(
  segments: SceneSegment[],
  sceneImageUrl?: string,
  guideContext?: SegmentGuideContext,
  defaultAspectRatio: '16:9' | '9:16' | '1:1' | '4:3' = '16:9'
): Map<string, SegmentConfigResult> {
  const configMap = new Map<string, SegmentConfigResult>()

  const validSegments = segments.filter(
    (s): s is SceneSegment => s != null && typeof s.segmentId === 'string'
  )

  for (const segment of validSegments) {
    const drafted = buildDraftVideoGenerationConfig(
      segment,
      sceneImageUrl,
      validSegments,
      guideContext,
      defaultAspectRatio
    )
    const { config, methodLabel, methodReason } = drafted

    configMap.set(segment.segmentId, {
      config,
      isReady: config.confidence >= 50 && config.approvalStatus !== 'error',
      isApproved: config.approvalStatus === 'user-approved',
      methodLabel,
      methodReason,
    })
  }

  return configMap
}

function isCharacterConfigRef(ref: unknown): boolean {
  if (!ref || typeof ref !== 'object') return false
  const entry = ref as {
    type?: string
    role?: string
    refRole?: string
    characterName?: string
  }
  return (
    entry.type === 'character' ||
    entry.role === 'identity' ||
    entry.role === 'wardrobe' ||
    entry.refRole === 'identity' ||
    entry.refRole === 'wardrobe' ||
    entry.refRole === 'wardrobe-diptych' ||
    Boolean(entry.characterName?.trim())
  )
}

/**
 * Resolve initial reference images for both Take Dialog (`DirectorDialog`) and
 * consolidated Quick Generate / Regenerate Clip:
 * - Always preselects beat-resolved references (including scene-assigned PiP character+wardrobe).
 * - Preserves `user-approved` saved Take reference lists while backfilling missing character
 *   references if an older pre-fix config saved without character slots.
 */
export function resolveInitialTakeReferenceImages(
  autoRefs: VideoGenerationConfig['referenceImages'],
  savedConfig?: VideoGenerationConfig
): VideoGenerationConfig['referenceImages'] {
  if (
    savedConfig?.approvalStatus === 'user-approved' &&
    Array.isArray(savedConfig.referenceImages) &&
    savedConfig.referenceImages.length > 0
  ) {
    const saved = savedConfig.referenceImages
    const savedHasCharacter = saved.some((entry) => isCharacterConfigRef(entry))
    if (savedHasCharacter || !Array.isArray(autoRefs) || autoRefs.length === 0) {
      const normalizedSaved = normalizeReferenceImages(saved)
      return normalizedSaved
        ? (prioritizeAndCapOmniVideoReferences(normalizedSaved) as VideoGenerationConfig['referenceImages'])
        : saved
    }
    const existingUrls = new Set(
      saved
        .map((entry) => (typeof entry === 'string' ? entry : entry.url))
        .filter(Boolean)
    )
    const missingCharacters = autoRefs.filter((entry) => {
      if (typeof entry === 'string') return false
      return isCharacterConfigRef(entry) && !existingUrls.has(entry.url)
    })
    if (missingCharacters.length === 0) return saved
    const merged = normalizeReferenceImages([...missingCharacters, ...saved])
    return merged
      ? (prioritizeAndCapOmniVideoReferences(merged) as VideoGenerationConfig['referenceImages'])
      : ([...missingCharacters, ...saved].slice(0, 8) as VideoGenerationConfig['referenceImages'])
  }
  const normalizedAuto = Array.isArray(autoRefs) ? normalizeReferenceImages(autoRefs) : undefined
  return normalizedAuto
    ? (prioritizeAndCapOmniVideoReferences(normalizedAuto) as VideoGenerationConfig['referenceImages'])
    : autoRefs
}

export interface BuildConsolidatedTakeConfigInput {
  segment: SceneSegment
  allSegments: SceneSegment[]
  sceneImageUrl?: string
  guideContext?: SegmentGuideContext
  savedConfig?: VideoGenerationConfig
  defaultAspectRatio?: '16:9' | '9:16' | '1:1' | '4:3'
  quality?: VideoGenerationQuality | null
  generationMode?: VideoGenerationMode | null
  sourceMethod?: VideoSourceMethod | null
  artStyleId?: string
  /** Optional engine duration snapper (e.g. snapDurationForEngine from videoEngineOptions). */
  snapDuration?: (rawDuration: number, isCreative: boolean, quality?: VideoGenerationQuality | null) => number
}

/**
 * Canonical Take configuration builder shared across:
 * 1. Quick "Generate Clip" / "Regenerate Clip" (`onGenerateClip`)
 * 2. "Clips Agent" (`handleVideoAgentConfirm`)
 * 3. Aligned 1:1 with `DirectorDialog` (Take dialog) initialization & `handleGenerate`
 *
 * Guarantees identical character+wardrobe PiP reference attachment, REF vs FTV/I2V
 * method selection (never hijacking Reference mode into I2V from a static still),
 * beat-compiled prompt + guidePrompt, and Omni shot settings (`thinkingLevel`, `frameRate`).
 */
export function buildConsolidatedTakeConfig(
  input: BuildConsolidatedTakeConfigInput
): VideoGenerationConfig {
  const {
    segment,
    allSegments,
    sceneImageUrl,
    guideContext,
    savedConfig,
    defaultAspectRatio = '16:9',
    quality,
    generationMode,
    sourceMethod,
    artStyleId,
    snapDuration,
  } = input

  const { config: autoConfig } = buildDraftVideoGenerationConfig(
    segment,
    sceneImageUrl,
    allSegments,
    guideContext,
    defaultAspectRatio
  )

  const isContinuation = Boolean(
    segment.veoTimelineContinuation ||
      segment.generationMethod === 'EXT' ||
      segment.videoChain?.chainMethod === 'extension'
  )

  const takeMode: VideoGenerationMode = generationMode
    ? generationMode
    : savedConfig?.videoProvider
      ? savedConfig.videoProvider === 'vertex'
        ? 'standard'
        : 'creative'
      : autoConfig.videoProvider === 'kling' || autoConfig.videoProvider === 'aggregator'
        ? 'creative'
        : 'standard'

  const policy = resolveVideoGeneration({
    quality,
    mode: takeMode,
    sourceMethod,
  })

  const fullScene = (guideContext?.fullScene ?? null) as Record<string, unknown> | null
  const f2vFrames = resolveF2VFrameUrls(segment, fullScene)
  const segFrames = resolveSegmentFrameUrls(segment, sceneImageUrl, fullScene)

  const allBeats = getSceneBeats(fullScene)
  const beatIndex = segment.beatId
    ? allBeats.findIndex((entry) => entry.beatId === segment.beatId)
    : -1
  const beat = beatIndex >= 0 ? allBeats[beatIndex] : undefined
  const previousBeat = beatIndex > 0 ? allBeats[beatIndex - 1] : undefined
  const isContinuousCut =
    isContinuation ||
    segment.transitionType === 'CONTINUE' ||
    segment.veoTimelineContinuation === true ||
    beat?.beatDirection?.transition === 'CONTINUE'

  const userSavedFrameMode =
    sourceMethod == null &&
    savedConfig?.approvalStatus === 'user-approved' &&
    (savedConfig.mode === 'FTV' || savedConfig.mode === 'I2V')
  const requestedRouteMethod: VideoSourceMethod =
    takeMode === 'creative'
      ? 'frame'
      : userSavedFrameMode
        ? 'frame'
        : policy.sourceMethod

  const canConsiderFrameStart = requestedRouteMethod !== 'reference'
  let effectiveStartFrameUrl =
    (canConsiderFrameStart ? f2vFrames.startFrameUrl : null) ||
    resolveEffectiveStartFrameUrl(segment, fullScene, sceneImageUrl) ||
    savedConfig?.startFrameUrl?.trim() ||
    segment.startFrameUrl?.trim() ||
    segment.references?.startFrameUrl?.trim() ||
    null

  let previousLastFrameUrl: string | null = null
  if (allSegments.length > 1) {
    const segIdx = allSegments.findIndex((s) => s.segmentId === segment.segmentId)
    if (segIdx > 0) {
      const prevSeg = allSegments[segIdx - 1]
      const prevBeat = prevSeg?.beatId
        ? allBeats.find((b) => b.beatId === prevSeg.beatId)
        : allBeats[segIdx - 1]
      previousLastFrameUrl =
        prevBeat?.storyboardEndImageUrl?.trim() ||
        prevSeg?.endFrameUrl?.trim() ||
        prevSeg?.references?.endFrameUrl?.trim() ||
        null
    }
  }
  if (canConsiderFrameStart && !effectiveStartFrameUrl && isContinuousCut && previousLastFrameUrl) {
    effectiveStartFrameUrl = previousLastFrameUrl
  }

  const rawEnd =
    f2vFrames.endFrameUrl ||
    segFrames.endFrameUrl ||
    savedConfig?.endFrameUrl?.trim() ||
    segment.endFrameUrl?.trim() ||
    segment.references?.endFrameUrl?.trim() ||
    null
  const cleanEnd = rawEnd && !/last[_-]?frame/i.test(rawEnd) ? rawEnd : null
  const effectiveEndFrameUrl =
    cleanEnd && cleanEnd !== effectiveStartFrameUrl ? cleanEnd : null

  const resolvedReferenceImages = resolveInitialTakeReferenceImages(
    autoConfig.referenceImages,
    savedConfig
  )
  const refCount = Array.isArray(resolvedReferenceImages) ? resolvedReferenceImages.length : 0

  const dialogueText =
    segment.dialogueLines?.map((d) => d.line).join(' ') ||
    segment.dialoguePortion?.excerpt ||
    (beat?.kind === 'dialogue' ? beat.line || '' : '')
  const spokenEstimate = dialogueText.trim()
    ? Math.ceil(estimateSpokenDurationSeconds(dialogueText))
    : undefined
  const extVeoRef = isContinuation
    ? resolveVeoRefForExtension(allSegments, segment)
    : undefined

  const explicitUserDuration =
    savedConfig?.userDurationOverride &&
    typeof savedConfig.duration === 'number' &&
    Number.isFinite(savedConfig.duration) &&
    savedConfig.duration > 0
      ? savedConfig.duration
      : typeof segment.userDurationSeconds === 'number' &&
          Number.isFinite(segment.userDurationSeconds) &&
          segment.userDurationSeconds > 0
        ? segment.userDurationSeconds
        : undefined
  const hasExplicitUserDuration = explicitUserDuration !== undefined

  const rawDurationForRoute = isContinuation
    ? 10
    : explicitUserDuration !== undefined
      ? explicitUserDuration
      : savedConfig?.approvalStatus === 'user-approved' && savedConfig.duration
        ? savedConfig.duration
        : autoConfig.duration || STANDARD_TAKE_DURATION_SECONDS

  const shotRoute = resolveShotClipRoute({
    requestedSourceMethod: requestedRouteMethod,
    mode: takeMode,
    quality: policy.quality,
    productionLane: beat?.beatDirection?.productionLane ?? null,
    klingReason: beat?.beatDirection?.klingReason ?? null,
    targetDurationSeconds: beat?.beatDirection?.targetDurationSeconds ?? null,
    shotType:
      beat?.beatDirection?.shotType ||
      segment.shotType ||
      segment.segmentDirection?.shotType ||
      undefined,
    actionText: [
      beat?.actionDescription,
      beat?.beatDirection?.clipAction,
      beat?.beatDirection?.blocking,
      segment.action,
      segment.actionPrompt,
      segment.segmentDirection?.talentAction,
    ]
      .filter(Boolean)
      .join(' '),
    dialogueText,
    cameraMovement:
      beat?.beatDirection?.cameraMovement ||
      segment.cameraMovement ||
      segment.segmentDirection?.cameraMovement ||
      undefined,
    beatKind: beat?.kind,
    sceneHeading: guideContext?.scene?.heading,
    castCount: Array.isArray(beat?.beatDirection?.castInFrame)
      ? beat.beatDirection.castInFrame.length
      : undefined,
    isEstablishingShot: segment.isEstablishingShot,
    isContinuation: isContinuousCut,
    previousShotType: previousBeat?.beatDirection?.shotType,
    hasStartFrame: Boolean(effectiveStartFrameUrl),
    hasEndFrame: Boolean(effectiveEndFrameUrl),
    hasPreviousLastFrame: Boolean(previousLastFrameUrl),
    hasPreviousOmniRef: isOmniInteractionContinuationRef(extVeoRef),
    refCount,
    spokenDurationSeconds: spokenEstimate,
    requestedDuration: rawDurationForRoute,
    userSelectedDuration: hasExplicitUserDuration,
  })

  const userOptedBeatStart =
    savedConfig?.approvalStatus === 'user-approved' && savedConfig.useBeatFrameAsStart === true
  const userExplicitlyDisabledBeatStart =
    savedConfig?.approvalStatus === 'user-approved' && savedConfig.useBeatFrameAsStart === false

  const wideOptionAActive = Boolean(
    shotRoute.attachStartFrameWithIdentityRefs &&
      effectiveStartFrameUrl &&
      !userExplicitlyDisabledBeatStart
  )
  const wideFilteredIdentityRefs = wideOptionAActive
    ? filterIdentityRefsForStartAnchoredVideo(resolvedReferenceImages)
    : undefined

  let effectiveMethod: VideoGenerationMethod
  if (isContinuation && shotRoute.method === 'EXT') {
    effectiveMethod = 'EXT'
  } else if (shotRoute.method === 'FTV' || shotRoute.method === 'I2V') {
    effectiveMethod = shotRoute.method
  } else if (wideOptionAActive) {
    // Option A: Start Still (0s) + Character Identity Refs only on Omni `REF`;
    // if no character identity portraits remain after filtering, degrade cleanly to `I2V`.
    effectiveMethod =
      wideFilteredIdentityRefs && wideFilteredIdentityRefs.length > 0 ? 'REF' : 'I2V'
  } else if (shotRoute.method === 'REF') {
    effectiveMethod = 'REF'
  } else if (userOptedBeatStart && effectiveStartFrameUrl) {
    effectiveMethod = effectiveEndFrameUrl ? 'FTV' : 'I2V'
  } else {
    effectiveMethod = shotRoute.method
  }

  const effectiveReferenceImages =
    effectiveMethod === 'REF'
      ? wideOptionAActive
        ? wideFilteredIdentityRefs
        : resolvedReferenceImages
      : undefined

  const preferFrameMode =
    shotRoute.resolvedSourceMethod === 'frame' ||
    effectiveMethod === 'FTV' ||
    effectiveMethod === 'I2V'
  const useBeatFrameAsStart = preferFrameMode || userOptedBeatStart || wideOptionAActive

  const isFrameMode = effectiveMethod === 'FTV' || effectiveMethod === 'I2V'
  const targetMethod: 'reference' | 'frame' = isFrameMode ? 'frame' : 'reference'

  const activeBeats = allBeats.filter((entry) => !isBeatExcluded(entry))
  const activeBeatIndex = beat
    ? activeBeats.findIndex((entry) => entry.beatId === beat.beatId)
    : -1
  const stateLedger = allBeats.length > 0 ? buildSceneStateLedger(activeBeats) : []
  const musicCue =
    activeBeatIndex >= 0 && fullScene
      ? resolveBeatMusicCue(
          parsePersistedMusicCues(fullScene.sceneMusicCues, activeBeats),
          activeBeatIndex
        )
      : undefined
  const sceneDirection = ((fullScene?.sceneDirection ??
    fullScene?.detailedDirection ??
    null) || null) as DetailedSceneDirection | null

  const optimized = optimizeStandardOmniSettings({
    segment,
    sceneHeading: guideContext?.scene?.heading,
    sceneAction: guideContext?.scene?.action,
    sceneNumber: guideContext?.sceneIndex,
    ingredientCount: effectiveMethod === 'REF' ? refCount : 0,
    spokenDurationSeconds: spokenEstimate,
    isContinuation,
    hasOmniInteractionRef: isOmniInteractionContinuationRef(extVeoRef),
  })

  const effectiveIsKling =
    takeMode === 'creative' || shotRoute.recommendedProvider === 'kling'
  const effectivePolicy = effectiveIsKling
    ? resolveVideoGeneration({ quality: policy.quality, mode: 'creative' })
    : policy

  const rawDuration = effectiveIsKling
    ? (shotRoute.klingDurationSeconds ?? rawDurationForRoute)
    : takeMode === 'standard' && (!shotRoute.preferOmni || requestedRouteMethod === 'auto')
      ? shotRoute.duration
      : rawDurationForRoute
  const snappedDuration = effectiveIsKling
    ? clampKling45Duration(rawDuration, shotRoute.klingDurationSeconds ?? 15)
    : takeMode === 'standard' && !shotRoute.preferOmni
      ? shotRoute.duration
      : snapDuration
        ? snapDuration(rawDuration, false, quality)
        : clampOmniDurationForMethod(rawDuration, effectiveMethod)
  const duration =
    !effectiveIsKling && shotRoute.preferOmni
      ? clampOmniDurationForMethod(snappedDuration, effectiveMethod)
      : snappedDuration

  const compiledForMethod = beat
    ? compileBeatVideoPromptFromDirection(beat, sceneDirection, {
        ...(artStyleId ? { artStyleId } : {}),
        targetMethod,
        hasEndFrame: Boolean(effectiveMethod === 'FTV' && effectiveEndFrameUrl),
        durationSeconds: duration,
        omniMultiShot:
          takeMode === 'standard' && shotRoute.preferOmni ? optimized.omniMultiShot : undefined,
        previousBeat:
          activeBeatIndex > 0
            ? activeBeats[activeBeatIndex - 1]
            : beatIndex > 0
              ? allBeats[beatIndex - 1]
              : undefined,
        sceneState: activeBeatIndex >= 0 ? stateLedger[activeBeatIndex] : undefined,
        excerpt: segment.dialoguePortion?.excerpt?.trim(),
        continuesSameLine: (segment.dialoguePortion?.partIndex ?? 0) > 0,
        ...(musicCue ? { musicCue } : {}),
      }).prompt
    : undefined

  const spokenLine =
    segment.dialoguePortion?.excerpt?.trim() || beat?.line?.trim() || undefined
  const userEdited = segment.userEditedPrompt?.trim()
  const hasGenuineUserEdited = Boolean(
    userEdited &&
      (!beat || !isStaleSavedVideoPrompt(beat, userEdited, spokenLine, targetMethod))
  )
  const preserveStoredForMethod =
    !segment.isStale &&
    Boolean(segment.generatedPrompt?.trim()) &&
    sameBeatOwnVideoPrompt(segment.generatedPrompt, compiledForMethod)

  let resolvedPrompt: string
  if (hasGenuineUserEdited && userEdited) {
    resolvedPrompt = userEdited
  } else if (isFrameMode && effectiveMethod === 'FTV' && !compiledForMethod) {
    resolvedPrompt = generateFTVMotionPrompt(segment)
  } else {
    resolvedPrompt =
      (preserveStoredForMethod ? segment.generatedPrompt?.trim() : undefined) ||
      compiledForMethod ||
      (segment.generatedPrompt?.trim() && beat && beatDirectionOwnsVideoPrompt(beat)
        ? segment.generatedPrompt.trim()
        : undefined) ||
      savedConfig?.prompt ||
      autoConfig.visualPrompt
  }

  const effectiveResolution =
    quality != null
      ? effectivePolicy.resolution
      : ((savedConfig?.approvalStatus === 'user-approved' && savedConfig.resolution) ||
          autoConfig.resolution ||
          effectivePolicy.resolution)

  const effectiveQualityTier =
    !effectiveIsKling
      ? shotRoute.qualityTierOverride ??
        (effectiveResolution === '1080p' || effectiveResolution === '4k'
          ? 'premium'
          : 'fast')
      : effectivePolicy.qualityTier

  const attachStart =
    useBeatFrameAsStart ||
    effectiveMethod === 'I2V' ||
    effectiveMethod === 'FTV' ||
    effectiveMethod === 'EXT'

  const baseConfig: VideoGenerationConfig = {
    ...(savedConfig ?? {}),
    ...autoConfig,
    mode: effectiveMethod,
    prompt: resolvedPrompt,
    motionPrompt: resolvedPrompt,
    visualPrompt: resolvedPrompt,
    negativePrompt:
      [savedConfig?.negativePrompt?.trim(), autoConfig.negativePrompt?.trim()]
        .filter(Boolean)
        .filter((val, idx, arr) => arr.indexOf(val) === idx)
        .join(', ') || '',
    guidePrompt: autoConfig.guidePrompt || savedConfig?.guidePrompt || undefined,
    aspectRatio: autoConfig.aspectRatio,
    startFrameUrl: attachStart ? effectiveStartFrameUrl : null,
    endFrameUrl: effectiveMethod === 'FTV' ? effectiveEndFrameUrl : null,
    referenceImages: effectiveReferenceImages,
    useBeatFrameAsStart: attachStart,
    useCustomApiPrompt: savedConfig?.useCustomApiPrompt ?? autoConfig.useCustomApiPrompt ?? false,
    apiPromptOverride:
      (savedConfig?.useCustomApiPrompt ?? autoConfig.useCustomApiPrompt)
        ? (savedConfig?.apiPromptOverride ?? autoConfig.apiPromptOverride)?.trim() || undefined
        : undefined,
    frameRate: !effectiveIsKling ? optimized.frameRate : undefined,
    thinkingLevel: !effectiveIsKling ? optimized.thinkingLevel : undefined,
    omniMultiShot:
      !effectiveIsKling && shotRoute.preferOmni ? optimized.omniMultiShot : undefined,
    preferOmni: !effectiveIsKling ? shotRoute.preferOmni : false,
    bookendRecommended: shotRoute.bookendRecommended || undefined,
    optimizedSettingsReason: effectiveIsKling
      ? `${shotRoute.reason}`
      : requestedRouteMethod === 'auto' || !shotRoute.preferOmni
        ? `${shotRoute.reason} · ${effectiveResolution}`
        : optimized.reason.replace(/\b(?:360p|720p|1080p|4k)\b/i, effectiveResolution),
    approvalStatus:
      savedConfig?.approvalStatus === 'user-approved' ? 'user-approved' : 'auto-ready',
    i2vPromptMode:
      savedConfig?.i2vPromptMode ??
      (effectiveMethod === 'I2V' && shotRoute.archetype === 'dialogue_closeup_f2v'
        ? 'presenter_lock'
        : 'directed'),
    ...(hasExplicitUserDuration ? { userDurationOverride: true } : {}),
  }

  const applied = applyVideoGenerationToConfig(baseConfig, effectivePolicy, {
    mode: effectiveMethod,
    duration,
    resolution: (effectiveIsKling && effectiveResolution === '360p'
      ? '720p'
      : effectiveResolution) as '720p' | '1080p',
  })

  return {
    ...applied,
    resolution: effectiveIsKling && effectiveResolution === '360p' ? '720p' : effectiveResolution,
    qualityTier: effectiveQualityTier,
    expressMode: undefined,
  }
}

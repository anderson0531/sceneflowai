/**
 * Deterministic production segment derivation from approved storyboard beats.
 * One beat = one segment unless spoken duration exceeds the Omni 10s clip budget,
 * in which case the line is split across continuation shots (never shortened).
 */

import {
  estimateSpokenDurationSeconds,
  planDialogueLineSplits,
  resolveBeatSpokenDuration,
  VEO_DIALOGUE_CLIP_MAX_SEC,
} from '@/lib/scene/dialogueSegmentSplit'
import { formatPerformanceClause, parsePerformanceCue } from '@/lib/scene/performanceCues'
import { KLING_SINGLE_CLIP_MAX_SEC } from '@/lib/kling/types'
import {
  clampKling45Duration,
  isKlingProductionLane,
  KLING_ACTION_DEFAULT_DURATION_SEC,
  KLING_CREATIVE_DEFAULT_DURATION_SEC,
} from '@/lib/script/klingActionDirectives'
import {
  getSceneBeats,
  isBeatExcluded,
  isStoryboardApproved,
} from '@/lib/script/beatMigration'
import {
  parsePersistedMusicCues,
  resolveBeatMusicCue,
} from '@/lib/script/sceneMusicCues'
import {
  isLiveStudioBeat,
  isUncappedDurationSegment,
} from '@/lib/production/productionStrategy'
import { collectDraftStoryboardFrameWarnings } from '@/lib/storyboard/storyboardQuality'
import { actionFramingFromStoredPrompt } from '@/lib/imagen/structuredStillPrompt'
import { composeBeatActionFraming } from '@/lib/intelligence/beat-sequence-planner-fallback'
import {
  extractClipPromptFacets,
  isMeaningfulDirectionFacet,
  resolveBeatClipPrompt,
  type ResolveBeatClipPromptOptions,
} from '@/lib/intelligence/clip-frame-bookend-director-fallback'
import {
  affirmativeStartFrameState,
  compileBeatVideoPromptFromDirection,
} from '@/lib/scene/beatVideoPromptCompiler'
import {
  hasPhysicalRealismClause,
  resolveStillPhysicalRealismDirective,
} from '@/lib/generation/physicalRealismGuidance'
import {
  buildPreVisEndFrameEditInstruction,
  buildPreVisStartFrameEditInstruction,
  stripFrameEditPreamble,
} from '@/lib/vision/framePromptBaseline'
import type { SceneBeat, SceneMusicCue } from '@/lib/script/segmentTypes'
import type { DetailedSceneDirection } from '@/types/scene-direction'
import type { SceneSegment } from '@/components/vision/scene-production/types'
import type { VideoGenerationMethod } from '@/components/vision/scene-production/types'
import {
  asMediaVersions,
  BEAT_ACTION_START_STILL_SLOT,
  BEAT_END_STILL_SLOT,
  BEAT_START_STILL_SLOT,
  END_FRAME_STILL_SLOT,
  mediaRecencyMs,
  resolveDesignatedStillUrl,
  resolveLiveTake,
  START_FRAME_STILL_SLOT,
  stillVersionsOnRow,
  unionMediaVersions,
  unionRowsById,
} from '@/lib/storyboard/mediaVersions'

function mintSegmentId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `seg_${crypto.randomUUID().slice(0, 12)}`
  }
  return `seg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
}

/** Snap spoken timeline duration to Kling single-clip bounds (3–15s). */
function snapToKlingDuration(seconds: number): number {
  const rounded = Math.round(seconds)
  return Math.min(KLING_SINGLE_CLIP_MAX_SEC, Math.max(3, rounded))
}

function shortenVisualPrompt(text: string, maxLen = 160): string {
  const trimmed = text.replace(/\s+/g, ' ').trim()
  if (trimmed.length <= maxLen) return trimmed
  return `${trimmed.slice(0, maxLen).trim()}…`
}

function cleanBookendClause(value?: string | null): string {
  if (!value) return ''
  return value
    .replace(/\s+/g, ' ')
    .replace(/\.\s*\./g, '.')
    .trim()
    .replace(/[.]+$/, '')
    .trim()
}

function meaningfulBookendField(value?: string | null): string {
  const cleaned = cleanBookendClause(value)
  if (!cleaned || !isMeaningfulDirectionFacet(cleaned)) return ''
  return cleaned
}

/**
 * Build a directed prompt for the F2V Start Frame (t=0s) aligned with the beat's Clips prompt:
 * illustrates the starting action, opening staging, and initial pose at the beginning
 * of the shot (before the beat's movement unfolds), with consistent lighting and location.
 */
export function buildStartFramePrompt(
  beat: SceneBeat,
  options?: ResolveBeatClipPromptOptions
): string {
  const clipPrompt = resolveBeatClipPrompt(beat, options)
  const facets = extractClipPromptFacets(clipPrompt)
  const d = beat.beatDirection
  const startCues: string[] = []

  const noPeopleInFrame =
    facets.noPeopleInFrame ||
    /\bno people in frame\b/i.test(clipPrompt) ||
    (Array.isArray(d?.castInFrame) &&
      d.castInFrame.length === 0 &&
      beat.kind === 'action' &&
      !beat.character?.trim() &&
      !facets.visiblePeople?.trim())

  const startState = affirmativeStartFrameState(
    meaningfulBookendField(d?.startFrame || facets.startFrame)
  )
  const baseAction = meaningfulBookendField(
    d?.clipAction ||
      facets.clipAction ||
      facets.statedAction ||
      facets.lead ||
      actionFramingFromStoredPrompt(beat.storyboardImagePrompt) ||
      (beat.kind === 'action' ? beat.actionDescription?.trim() : undefined) ||
      beat.line?.replace(/\[[^\]]*\]/g, '').trim()
  )

  const shotType = meaningfulBookendField(facets.shot || d?.shotType)
  const cameraAngle = meaningfulBookendField(facets.angle || d?.cameraAngle)
  const cameraMove = meaningfulBookendField(facets.camera || d?.cameraMovement)
  const lens = meaningfulBookendField(facets.lens || d?.lensAndMovement)
  const blocking = meaningfulBookendField(facets.blocking || d?.blocking)
  const space = meaningfulBookendField(facets.space || d?.spatialRelation)
  const propInteraction = meaningfulBookendField(facets.propInteraction || d?.propInteraction)
  const props = meaningfulBookendField(
    facets.props || (d?.keyProps?.length ? d.keyProps.join(', ') : '')
  )
  const emotion = meaningfulBookendField(facets.emotion || d?.emotion)
  const gaze = meaningfulBookendField(facets.gaze || d?.gaze)
  const lighting = meaningfulBookendField(facets.lighting || d?.lightingAccent)

  if (shotType || cameraAngle) {
    const cam = [shotType, cameraAngle].filter(Boolean).join(', ')
    if (cam) startCues.push(`Opening framing (${cam})`)
  }
  if (cameraMove) {
    if (/^static\b/i.test(cameraMove)) {
      startCues.push(
        lens && !/^static$/i.test(lens)
          ? `Static camera lock at initial composition (t=0s; ${lens})`
          : 'Static camera lock at initial composition (t=0s)'
      )
    } else {
      startCues.push(`Camera positioned at initial starting point before ${cameraMove}`)
    }
  }
  if (startState) {
    startCues.push(`Opening frame state (t=0s): ${startState}`)
  } else if (baseAction) {
    startCues.push(`Starting action state (t=0s): ${baseAction}`)
  }
  const openingRefText = (startState || baseAction || '').toLowerCase()
  if (blocking && (!openingRefText || !openingRefText.includes(blocking.toLowerCase()))) {
    startCues.push(
      noPeopleInFrame
        ? `Initial spatial staging at the start of action: ${blocking}`
        : `Initial opening posture and staging at the start of action: ${blocking}`
    )
  }
  if (
    space &&
    (!openingRefText || !openingRefText.includes(space.toLowerCase())) &&
    (!blocking || !blocking.toLowerCase().includes(space.toLowerCase()))
  ) {
    startCues.push(`Spatial composition: ${space}`)
  }
  if (propInteraction) {
    startCues.push(`Initial prop position before interaction completes: ${propInteraction}`)
  } else if (props) {
    startCues.push(`Props in frame: ${props}`)
  }
  if (noPeopleInFrame) {
    if (emotion) {
      startCues.push(`Atmospheric tone: ${emotion}`)
    }
    startCues.push('No people in frame')
  } else if (emotion || gaze) {
    const expr = [
      emotion ? `initial ${emotion} expression` : '',
      gaze ? `gaze directed ${gaze}` : '',
    ]
      .filter(Boolean)
      .join(', ')
    if (expr) startCues.push(expr)
  }
  if (lighting) {
    startCues.push(`Consistent lighting and location (${lighting})`)
  } else {
    startCues.push('Maintain consistent lighting, shadows, and location architecture')
  }
  if (d?.physicalRealism === true) {
    startCues.push(resolveStillPhysicalRealismDirective({ emptyCast: noPeopleInFrame }))
  }

  if (startCues.length > 0) {
    return `${startCues.map(cleanBookendClause).filter(Boolean).join('. ')}.`
  }

  if (beat.kind === 'action') {
    return `Starting action state (t=0s): subject positioned at opening stance just as action begins (${beat.actionDescription ?? 'initial staging'}), with consistent lighting and location.`
  }
  if (beat.kind === 'narration') {
    return `Opening frame state (t=0s) establishing the initial composition before movement begins, with consistent lighting and location.`
  }
  return `Starting action state (t=0s): subject poised at opening speaking posture and expression before delivering line, with consistent lighting and location.`
}

function describeCameraEndFrameProgression(
  cameraMove?: string,
  shotType?: string,
  cameraAngle?: string
): string {
  const camFraming = [shotType, cameraAngle].filter(Boolean).join(', ')
  if (!cameraMove) {
    return camFraming ? `Concluding framing (${camFraming})` : ''
  }
  if (/^static\b/i.test(cameraMove)) {
    return camFraming
      ? `Concluding framing (${camFraming}). Camera remains static holding locked composition while scene action and lighting progress to their terminal t=T state`
      : 'Camera remains static holding locked composition while scene action and lighting progress to their terminal t=T state'
  }
  if (
    /push[-\s]?in|dolly[-\s]?(?:in|forward)|zoom[-\s]?in|move\s+forward|draws?\s+deeper|creep[-\s]?in|track[-\s]?(?:in|forward)|micro[-\s]?dolly\s+forward/i.test(
      cameraMove
    )
  ) {
    return `Camera completes ${cameraMove}, advancing deeper into the space with tighter terminal framing${cameraAngle ? ` (${cameraAngle})` : ''} as near-field foreground elements from t=0s pass out of the frame edges and deeper background architecture and focal subjects scale larger with forward 3D parallax`
  }
  if (/pull[-\s]?(?:back|out)|dolly[-\s]?(?:out|back)|zoom[-\s]?out|widen/i.test(cameraMove)) {
    return `Camera completes ${cameraMove}, widening the terminal framing${cameraAngle ? ` (${cameraAngle})` : ''} to reveal expanded surrounding architecture and environment beyond the t=0s crop while initial focal elements recede to a smaller scale`
  }
  if (/pan\b|tilt\b|track|follow|orbit|arc\b|crane|pedestal|rise|descend|sweep/i.test(cameraMove)) {
    return `Camera completes ${cameraMove}, shifting background perspective, spatial crop, and 3D parallax to the terminal t=T vantage point${camFraming ? ` (${camFraming})` : ''} as trailing t=0s elements exit the frame edge and adjacent environment enters view`
  }
  return `Camera settles after ${cameraMove}, shifting perspective, spatial scale, and background framing from t=0s to the terminal t=T vantage point${camFraming ? ` (${camFraming})` : ''}`
}

export function buildEndFramePrompt(
  beat: SceneBeat,
  options?: ResolveBeatClipPromptOptions
): string {
  const clipPrompt = resolveBeatClipPrompt(beat, options)
  const facets = extractClipPromptFacets(clipPrompt)
  const d = beat.beatDirection
  const endCues: string[] = []

  const noPeopleInFrame =
    facets.noPeopleInFrame ||
    /\bno people in frame\b/i.test(clipPrompt) ||
    (Array.isArray(d?.castInFrame) &&
      d.castInFrame.length === 0 &&
      beat.kind === 'action' &&
      !beat.character?.trim() &&
      !facets.visiblePeople?.trim())

  const endOn = meaningfulBookendField(d?.endFrame || facets.endOn || d?.frozenMoment)
  const baseAction = meaningfulBookendField(
    d?.clipAction ||
      facets.clipAction ||
      facets.statedAction ||
      facets.lead ||
      actionFramingFromStoredPrompt(beat.storyboardImagePrompt) ||
      (beat.kind === 'action' ? beat.actionDescription?.trim() : undefined) ||
      beat.line?.replace(/\[[^\]]*\]/g, '').trim()
  )
  const shotType = meaningfulBookendField(facets.shot || d?.shotType)
  const cameraAngle = meaningfulBookendField(facets.angle || d?.cameraAngle)
  const cameraMove = meaningfulBookendField(facets.camera || d?.cameraMovement)
  const blocking = meaningfulBookendField(facets.blocking || d?.blocking)
  const propInteraction = meaningfulBookendField(facets.propInteraction || d?.propInteraction)
  const props = meaningfulBookendField(
    facets.props || (d?.keyProps?.length ? d.keyProps.join(', ') : '')
  )
  const emotion = meaningfulBookendField(facets.emotion || d?.emotion)
  const gaze = meaningfulBookendField(facets.gaze || d?.gaze)
  const lighting = meaningfulBookendField(facets.lighting || d?.lightingAccent)

  if (endOn) {
    endCues.push(`Concluding action state (t=T): ${endOn}`)
  } else if (baseAction) {
    endCues.push(`Concluding action state (t=T): ${baseAction}`)
  }
  const cameraProgression = describeCameraEndFrameProgression(cameraMove, shotType, cameraAngle)
  if (cameraProgression) {
    endCues.push(cameraProgression)
  }
  if (blocking && (!endOn || !endOn.toLowerCase().includes(blocking.toLowerCase()))) {
    endCues.push(`Final blocking position: ${blocking}`)
  }
  if (propInteraction) {
    endCues.push(`Completed prop state: ${propInteraction}`)
  } else if (props) {
    endCues.push(`Props remain: ${props}`)
  }
  if (noPeopleInFrame) {
    if (emotion) {
      endCues.push(`Sustained atmospheric tone: ${emotion}`)
    }
    endCues.push('No people in frame')
  } else if (emotion || gaze) {
    const expr = [
      emotion ? `expression shifts to ${emotion}` : '',
      gaze ? `gaze directed ${gaze}` : '',
    ]
      .filter(Boolean)
      .join(', ')
    if (expr) endCues.push(expr)
  }

  if (endCues.length > 0) {
    if (lighting) {
      endCues.push(`Consistent lighting and location (${lighting})`)
    } else {
      endCues.push('Maintain consistent lighting and location')
    }
    if (d?.physicalRealism === true) {
      endCues.push(resolveStillPhysicalRealismDirective({ emptyCast: noPeopleInFrame }))
    }
    return `${endCues.map(cleanBookendClause).filter(Boolean).join('. ')}.`
  }

  const startVisual =
    actionFramingFromStoredPrompt(beat.storyboardStartImagePrompt) ||
    actionFramingFromStoredPrompt(beat.storyboardImagePrompt) ||
    (beat.kind === 'action' ? beat.actionDescription?.trim() : undefined) ||
    beat.line?.replace(/\[[^\]]*\]/g, '').trim()

  if (beat.kind === 'action') {
    if (startVisual) {
      return `Concluding pose and spatial progression at end of action while preserving consistent lighting, location, and character identity: ${shortenVisualPrompt(startVisual)}.`
    }
    return `Motion completion: ${beat.actionDescription ?? 'camera movement and completed action pose'}, with consistent lighting and location.`
  }
  if (beat.kind === 'narration') {
    if (startVisual) {
      return `Concluding frame progression while preserving world lighting and location: ${shortenVisualPrompt(startVisual)}.`
    }
    return `Visual progression matching narration mood; concluding environmental state with consistent lighting and location.`
  }
  return `Subject settles into concluding reaction pose and expression after speaking; weight shifted slightly with natural follow-through, maintaining consistent lighting and location.`
}

/**
 * Verify whether a persisted Start/End Still Frame prompt is aligned with the beat's
 * canonical Clips prompt. Rejects prompts with recursive edit preambles, legacy restrictive
 * end-frame preambles ("DO NOT change the background" / "Edit start frame:"), double periods,
 * facial expressions on no-people shots, mismatched shot/camera types, or missing quoted title text.
 */
export function isStoredFrameBookendPromptAligned(
  storedPrompt: string | null | undefined,
  beat: SceneBeat,
  options?: ResolveBeatClipPromptOptions
): boolean {
  const raw = (storedPrompt || '').trim()
  if (!raw) return false

  // Reject nested preambles ("Edit start frame: Edit the reference shot still...") or double periods ("..")
  if (/Edit start frame:\s*Edit the reference shot still/i.test(raw)) return false
  if (/^Edit the start frame image[\s\S]*?(?:DO NOT change the background|\bEdit start frame:)/i.test(raw)) {
    return false
  }
  if (/\.\s*\./.test(raw)) return false

  const clipPrompt = resolveBeatClipPrompt(beat, options)
  if (!clipPrompt) return true

  const facets = extractClipPromptFacets(clipPrompt)
  const d = beat.beatDirection
  const noPeopleInFrame =
    facets.noPeopleInFrame ||
    /\bno people in frame\b/i.test(clipPrompt) ||
    (Array.isArray(d?.castInFrame) &&
      d.castInFrame.length === 0 &&
      beat.kind === 'action' &&
      !beat.character?.trim() &&
      !facets.visiblePeople?.trim())

  const body = stripFrameEditPreamble(raw)
  if (!body) return false

  if (noPeopleInFrame && /\b(expression|gaze directed|opening posture)\b/i.test(body)) {
    return false
  }
  if (d?.physicalRealism === true && !hasPhysicalRealismClause(body)) {
    return false
  }
  if (!d?.physicalRealism && hasPhysicalRealismClause(body)) {
    return false
  }

  if (facets.shot) {
    const openingFramingMatch = body.match(/Opening framing \(([^)]+)\)/i)
    if (
      openingFramingMatch &&
      !openingFramingMatch[1].toLowerCase().includes(facets.shot.toLowerCase())
    ) {
      return false
    }
  }

  if (
    facets.camera &&
    /^static\b/i.test(facets.camera) &&
    /Camera positioned at initial starting point before|Camera settles after|Camera completes/i.test(
      body
    )
  ) {
    return false
  }

  // If the clip lead/action has quoted title text (e.g. "Episode 1: The White City Current"), the bookend must preserve it
  const quotedLeadMatches = (facets.statedAction || facets.lead || '').match(/"([^"]{3,80})"/g)
  if (quotedLeadMatches && beat.kind === 'action') {
    for (const q of quotedLeadMatches) {
      const inner = q.slice(1, -1).trim()
      if (inner && !raw.toLowerCase().includes(inner.toLowerCase())) {
        return false
      }
    }
  }

  return true
}

/**
 * Resolve the aligned Start Frame (t=0s) action prompt for a beat, replacing stale or
 * misaligned `storyboardStartImagePrompt` values with the Clips-aligned prompt.
 */
export function resolveAlignedStartFramePrompt(
  beat: SceneBeat,
  options?: ResolveBeatClipPromptOptions
): string {
  const stored = beat.storyboardStartImagePrompt?.trim()
  if (stored && isStoredFrameBookendPromptAligned(stored, beat, options)) {
    return stripFrameEditPreamble(stored) || buildStartFramePrompt(beat, options)
  }
  return buildStartFramePrompt(beat, options)
}

/**
 * Resolve the aligned End Frame (t=T) action prompt for a beat, replacing stale or
 * misaligned `storyboardEndImagePrompt` values with the Clips-aligned prompt.
 */
export function resolveAlignedEndFramePrompt(
  beat: SceneBeat,
  options?: ResolveBeatClipPromptOptions
): string {
  const stored = beat.storyboardEndImagePrompt?.trim()
  if (stored && isStoredFrameBookendPromptAligned(stored, beat, options)) {
    let body = stripFrameEditPreamble(stored)
    const movementIdx = body.search(/Movement delta:\s*/i)
    if (movementIdx >= 0) {
      body = body.slice(movementIdx).replace(/^Movement delta:\s*/i, '').trim()
    }
    return body || buildEndFramePrompt(beat, options)
  }
  return buildEndFramePrompt(beat, options)
}

/**
 * Resolve the full Pre-Vis Start Frame edit instruction (`Edit the reference shot still...`)
 * guaranteed to be aligned with the Clips prompt and free of recursive boilerplate.
 */
export function resolveAlignedStartFrameInstruction(
  beat: SceneBeat,
  options?: ResolveBeatClipPromptOptions
): string {
  const stored = beat.storyboardStartImagePrompt?.trim()
  if (stored && isStoredFrameBookendPromptAligned(stored, beat, options)) {
    if (/^Edit the reference shot still/i.test(stored)) {
      return stored
    }
  }
  const startPrompt = resolveAlignedStartFramePrompt(beat, options)
  return buildPreVisStartFrameEditInstruction({
    shotStillPrompt: actionFramingFromStoredPrompt(beat.storyboardImagePrompt) || undefined,
    startFramePrompt: startPrompt,
  })
}

/**
 * Resolve the full Pre-Vis End Frame edit instruction (`Edit the start frame image...`)
 * guaranteed to be aligned with the Clips prompt and free of recursive boilerplate.
 */
export function resolveAlignedEndFrameInstruction(
  beat: SceneBeat,
  options?: ResolveBeatClipPromptOptions
): string {
  const stored = beat.storyboardEndImagePrompt?.trim()
  if (stored && isStoredFrameBookendPromptAligned(stored, beat, options)) {
    if (/^Edit the start frame image/i.test(stored)) {
      return stored
    }
  }
  const startPrompt = resolveAlignedStartFramePrompt(beat, options)
  const endPrompt = resolveAlignedEndFramePrompt(beat, options)
  return buildPreVisEndFrameEditInstruction({
    startFramePrompt: startPrompt,
    endFramePrompt: endPrompt,
    durationSeconds:
      typeof beat.durationSeconds === 'number' && beat.durationSeconds > 0
        ? beat.durationSeconds
        : undefined,
  })
}

function beatDirectionSummary(beat: SceneBeat): string {
  const d = beat.beatDirection
  if (!d) return ''
  const parts: string[] = []
  if (d.shotType) parts.push(d.shotType)
  if (d.cameraMovement) parts.push(d.cameraMovement)
  if (d.blocking) parts.push(d.blocking)
  if (d.emotion) parts.push(d.emotion)
  return parts.filter(Boolean).join('; ')
}

function buildVideoPrompt(beat: SceneBeat, spokenText?: string): string {
  const summary = beatDirectionSummary(beat)
  const summarySuffix = summary ? ` ${summary}.` : ''
  if (beat.kind === 'action') {
    return `${beat.actionDescription ?? 'Scene action unfolds with natural motion'}${summarySuffix}`
  }
  const rawLine = spokenText ?? beat.line ?? ''
  const parsed = parsePerformanceCue(rawLine)
  const line = parsed.spokenText.replace(/"/g, "'").trim()
  const deliverySuffix = parsed.deliveryProse
    ? ` Delivery: ${parsed.deliveryProse}.`
    : ''
  const performance = formatPerformanceClause(beat.voiceDirection)
  if (beat.kind === 'narration') {
    if (line) {
      return `Visual backdrop for narration; atmospheric motion, no on-screen dialogue text. Voiceover narration: "${line}".${deliverySuffix}${performance}${summarySuffix}`
    }
    return `Visual backdrop for narration; atmospheric motion, no on-screen dialogue text.${summarySuffix}`
  }
  const character = beat.character ?? 'Character'
  return `${character} speaks with natural lip sync: "${line}".${deliverySuffix}${performance}${summarySuffix}`
}

function isBeatEstablishing(beat: SceneBeat, sequenceIndex: number): boolean {
  if (beat.kind !== 'action') return false
  if (beat.beatRole === 'establishing') return true
  if (sequenceIndex === 0 && /\bestablishing\b/i.test(beat.beatDirection?.shotType || '')) {
    return true
  }
  return false
}

function beatToSegment(
  beat: SceneBeat,
  sequenceIndex: number,
  startTime: number,
  opts: {
    duration?: number
    generationMethod?: VideoGenerationMethod
    spokenExcerpt?: string
    dialoguePortion?: SceneSegment['dialoguePortion']
    veoTimelineContinuation?: boolean
    videoChain?: SceneSegment['videoChain']
    transitionType?: SceneSegment['transitionType']
    sceneDirection?: DetailedSceneDirection | null
    musicCue?: SceneMusicCue
  } = {}
): { segment: SceneSegment; duration: number } {
  const fullSpoken = beat.line ?? ''
  const spokenText = opts.spokenExcerpt ?? fullSpoken
  const liveStudio = isLiveStudioBeat(beat)
  const isEstablishing = isBeatEstablishing(beat, sequenceIndex)
  const beatProductionLane = beat.beatDirection?.productionLane
  const isKlingLane = isKlingProductionLane(beatProductionLane)
  const duration =
    opts.duration ??
    (liveStudio
      ? Math.max(
          3,
          Math.round(
            (typeof beat.liveDirection?.targetDurationSec === 'number' &&
            beat.liveDirection.targetDurationSec > 0
              ? beat.liveDirection.targetDurationSec
              : 0) ||
              (typeof beat.durationSeconds === 'number' && beat.durationSeconds > 0
                ? beat.durationSeconds
                : 0) ||
              estimateSpokenDurationSeconds(spokenText) ||
              20
          )
        )
      : isKlingLane
        ? clampKling45Duration(
            (typeof beat.beatDirection?.targetDurationSeconds === 'number' &&
            beat.beatDirection.targetDurationSeconds > 0
              ? beat.beatDirection.targetDurationSeconds
              : undefined) ??
              (typeof beat.durationSeconds === 'number' && beat.durationSeconds > 0
                ? beat.durationSeconds
                : undefined),
            beatProductionLane === 'kling_action'
              ? KLING_ACTION_DEFAULT_DURATION_SEC
              : KLING_CREATIVE_DEFAULT_DURATION_SEC
          )
      : beat.kind === 'action'
        ? isEstablishing
          ? Math.min(
              10,
              Math.max(
                4,
                typeof beat.durationSeconds === 'number' && beat.durationSeconds > 0
                  ? Math.round(beat.durationSeconds)
                  : 6
              )
            )
          : 15
        : snapToKlingDuration(
            typeof beat.durationSeconds === 'number' && beat.durationSeconds > 0
              ? beat.durationSeconds
              : estimateSpokenDurationSeconds(spokenText) || 15
          ))
  const endTime = startTime + duration

  const generationMethod: VideoGenerationMethod = opts.generationMethod ?? 'REF'

  const beatRow = beat as unknown as Record<string, unknown>
  const actionStartCandidate = resolveDesignatedStillUrl(
    beat.storyboardStartImageUrl,
    beat.storyboardStartImageVersionId,
    beat.storyboardStartImageVersions
  )
  const shotStillCandidate = resolveDesignatedStillUrl(
    beat.storyboardImageUrl,
    beat.storyboardImageVersionId,
    beat.storyboardImageVersions
  )
  let chosenStartSlot = BEAT_START_STILL_SLOT
  const preVisStartUrl = (() => {
    if (actionStartCandidate && shotStillCandidate && actionStartCandidate !== shotStillCandidate) {
      const actionStartAt = mediaRecencyMs(
        actionStartCandidate,
        stillVersionsOnRow(beatRow, BEAT_ACTION_START_STILL_SLOT)
      )
      const shotStillAt = mediaRecencyMs(
        shotStillCandidate,
        stillVersionsOnRow(beatRow, BEAT_START_STILL_SLOT)
      )
      if (shotStillAt > 0 && actionStartAt > 0 && shotStillAt > actionStartAt) {
        chosenStartSlot = BEAT_START_STILL_SLOT
        return shotStillCandidate
      }
      chosenStartSlot = BEAT_ACTION_START_STILL_SLOT
      return actionStartCandidate
    }
    if (actionStartCandidate) {
      chosenStartSlot = BEAT_ACTION_START_STILL_SLOT
      return actionStartCandidate
    }
    return shotStillCandidate || undefined
  })()
  const preVisEndUrl = resolveDesignatedStillUrl(
    beat.storyboardEndImageUrl,
    beat.storyboardEndImageVersionId,
    beat.storyboardEndImageVersions
  )
  const explicitStartVersions = asMediaVersions(beatRow[chosenStartSlot.versionsKey])
  const explicitStartVersionId =
    typeof beatRow[chosenStartSlot.versionIdKey] === 'string'
      ? (beatRow[chosenStartSlot.versionIdKey] as string)
      : undefined
  const explicitEndVersions = asMediaVersions(beatRow[BEAT_END_STILL_SLOT.versionsKey])
  const explicitEndVersionId =
    typeof beatRow[BEAT_END_STILL_SLOT.versionIdKey] === 'string'
      ? (beatRow[BEAT_END_STILL_SLOT.versionIdKey] as string)
      : undefined
  const fullyAnchored = !!(preVisStartUrl && preVisEndUrl)

  const beatTransition = beat.beatDirection?.transition
  const segmentTransition =
    opts.transitionType ??
    (beatTransition === 'CONTINUE' ? 'CONTINUE' : 'CUT')

  const generatedPrompt =
    beat.beatDirection || opts.sceneDirection
      ? compileBeatVideoPromptFromDirection(beat, opts.sceneDirection, {
          ...(opts.spokenExcerpt ? { excerpt: opts.spokenExcerpt } : {}),
          continuesSameLine: opts.veoTimelineContinuation ?? false,
          durationSeconds: duration,
          ...(opts.musicCue ? { musicCue: opts.musicCue } : {}),
        }).prompt
      : buildVideoPrompt(beat, spokenText)

  const alignedStartStored =
    beat.storyboardStartImagePrompt?.trim() &&
    isStoredFrameBookendPromptAligned(beat.storyboardStartImagePrompt, beat, {
      clipPrompt: generatedPrompt,
      sceneDirection: opts.sceneDirection,
    })
      ? stripFrameEditPreamble(actionFramingFromStoredPrompt(beat.storyboardStartImagePrompt))
      : undefined

  const segment: SceneSegment = {
    segmentId: mintSegmentId(),
    sequenceIndex,
    startTime,
    endTime,
    status: 'DRAFT',
    assetType: null,
    takes: [],
    segmentDirection: null,
    transitionType: segmentTransition,
    ...(preVisStartUrl
      ? {
          startFrameUrl: preVisStartUrl,
          anchorStatus: fullyAnchored
            ? ('fully-anchored' as const)
            : ('start-locked' as const),
        }
      : {}),
    ...(preVisEndUrl ? { endFrameUrl: preVisEndUrl } : {}),
    dialogueLineIds: beat.lineId && beat.kind !== 'action' ? [beat.lineId] : [],
    dialogueLines:
      beat.kind !== 'action' && spokenText
        ? [
            {
              id: beat.lineId ?? beat.beatId,
              character: beat.character ?? '',
              line: spokenText,
              ...(beat.voiceDirection?.trim()
                ? { voiceDirection: beat.voiceDirection.trim() }
                : {}),
            },
          ]
        : [],
    ...(opts.dialoguePortion ? { dialoguePortion: opts.dialoguePortion } : {}),
    generationMethod,
    references: {
      startFrameUrl: preVisStartUrl,
      endFrameUrl: preVisEndUrl,
      ...(explicitStartVersions.length > 0 ? { startFrameVersions: explicitStartVersions } : {}),
      ...(explicitStartVersionId ? { startFrameVersionId: explicitStartVersionId } : {}),
      ...(explicitEndVersions.length > 0 ? { endFrameVersions: explicitEndVersions } : {}),
      ...(explicitEndVersionId ? { endFrameVersionId: explicitEndVersionId } : {}),
      characterIds: beat.characterId ? [beat.characterId] : [],
      sceneRefIds: [],
      objectRefIds: [],
    },
    startFramePrompt:
      alignedStartStored ||
      actionFramingFromStoredPrompt(beat.storyboardImagePrompt) ||
      composeBeatActionFraming(beat) ||
      beat.actionDescription ||
      spokenText,
    endFramePrompt: resolveAlignedEndFramePrompt(beat, {
      clipPrompt: generatedPrompt,
      sceneDirection: opts.sceneDirection,
    }),
    generatedPrompt,
    action: beat.actionDescription ?? '',
    beatId: beat.beatId,
    ...(isEstablishing ? { isEstablishingShot: true } : {}),
    ...(beat.captureMode ? { captureMode: beat.captureMode } : {}),
    ...(beat.liveDirection ? { liveDirection: beat.liveDirection } : {}),
    ...(beat.deliveryFormatHint ? { deliveryFormatHint: beat.deliveryFormatHint } : {}),
    veoTimelineContinuation: opts.veoTimelineContinuation ?? false,
    ...(opts.videoChain ? { videoChain: opts.videoChain } : {}),
  }

  return { segment, duration }
}

function appendSegmentsFromBeat(
  beat: SceneBeat,
  segments: SceneSegment[],
  startTime: number,
  sequenceIndex: number,
  scene: Record<string, unknown>,
  language: string,
  musicCue?: SceneMusicCue
): { startTime: number; sequenceIndex: number } {
  const sceneDirection =
    scene.sceneDirection && typeof scene.sceneDirection === 'object'
      ? (scene.sceneDirection as DetailedSceneDirection)
      : null
  const spokenText = beat.line ?? ''

  // Live Studio shots are filmed by the creator (camera, teleprompter, or desktop studio)
  // and are NEVER split across 10-15s AI clip boundaries or snapped to Kling/Veo duration caps.
  if (isLiveStudioBeat(beat)) {
    const spokenDuration = resolveBeatSpokenDuration(beat, scene, language)
    const liveDuration = Math.max(
      3,
      Math.round(
        (typeof beat.liveDirection?.targetDurationSec === 'number' &&
        beat.liveDirection.targetDurationSec > 0
          ? beat.liveDirection.targetDurationSec
          : 0) ||
          spokenDuration ||
          (typeof beat.durationSeconds === 'number' && beat.durationSeconds > 0
            ? beat.durationSeconds
            : 0) ||
          estimateSpokenDurationSeconds(spokenText) ||
          20
      )
    )
    const { segment, duration } = beatToSegment(beat, sequenceIndex, startTime, {
      duration: liveDuration,
      sceneDirection,
      musicCue,
    })
    segments.push(segment)
    return { startTime: startTime + duration, sequenceIndex: sequenceIndex + 1 }
  }

  const parts =
    beat.kind !== 'action' && spokenText.trim()
      ? planDialogueLineSplits(spokenText, VEO_DIALOGUE_CLIP_MAX_SEC)
      : []

  if (parts.length > 1) {
    let nextStart = startTime
    let nextIndex = sequenceIndex
    for (const part of parts) {
      const isContinuation = part.partIndex > 0
      const { segment, duration } = beatToSegment(beat, nextIndex, nextStart, {
        duration: Math.min(
          VEO_DIALOGUE_CLIP_MAX_SEC,
          Math.max(4, part.veoDuration)
        ),
        generationMethod: isContinuation ? 'EXT' : 'REF',
        spokenExcerpt: part.excerpt,
        dialoguePortion: {
          lineId: beat.lineId ?? beat.beatId,
          partIndex: part.partIndex,
          partCount: part.partCount,
          excerpt: part.excerpt,
        },
        veoTimelineContinuation: isContinuation,
        videoChain: {
          partIndex: part.partIndex,
          partCount: part.partCount,
          chainMethod: isContinuation ? 'extension' : 'initial',
          ...(isContinuation
            ? { extensionSeconds: part.veoDuration, extensionStep: part.partIndex }
            : {}),
        },
        transitionType: isContinuation
          ? 'CONTINUE'
          : beat.beatDirection?.transition === 'CONTINUE'
            ? 'CONTINUE'
            : 'CUT',
        sceneDirection,
        musicCue,
      })
      segments.push(segment)
      nextStart += duration
      nextIndex += 1
    }
    return { startTime: nextStart, sequenceIndex: nextIndex }
  }

  const spokenDuration = resolveBeatSpokenDuration(beat, scene, language)
  const durationOverride =
    beat.kind === 'action'
      ? undefined
      : snapToKlingDuration(
          spokenDuration || estimateSpokenDurationSeconds(beat.line ?? '') || 8
        )

  const { segment, duration } = beatToSegment(beat, sequenceIndex, startTime, {
    duration: durationOverride,
    sceneDirection,
    musicCue,
  })
  segments.push(segment)
  return { startTime: startTime + duration, sequenceIndex: sequenceIndex + 1 }
}

export interface DeriveSegmentsResult {
  segments: SceneSegment[]
  errors: string[]
  /** Non-blocking quality notices (e.g. draft storyboard frames). */
  warnings?: string[]
  /** Scene with updated beats (e.g. after split application). */
  updatedScene?: Record<string, unknown>
}

export interface DeriveSegmentsOptions {
  requireApproved?: boolean
  language?: string
  existingSegments?: SceneSegment[]
}

/** The running order segments have to match: active beats, in beat order. */
export function activeBeatIdOrder(scene: Record<string, unknown>): string[] {
  return getSceneBeats(scene)
    .filter((beat) => !isBeatExcluded(beat))
    .map((beat) => beat.beatId)
}

/** The beat order the segments currently express, de-duplicated across splits. */
function segmentBeatIdOrder(segments: SceneSegment[]): string[] {
  const order: string[] = []
  for (const segment of segments) {
    if (!segment.beatId) continue
    if (order.includes(segment.beatId)) continue
    order.push(segment.beatId)
  }
  return order
}

/**
 * Auto-derive attempt identity. Include and exclude change the active beat
 * list, so each set is allowed its own derive. A scene-only key would keep
 * the Mixer on the shorter list after a beat is included again.
 */
export function productionDeriveAttemptKey(
  sceneId: string,
  scene: Record<string, unknown>
): string {
  return `${sceneId}::${activeBeatIdOrder(scene).join('|')}`
}

/**
 * Whether the segments still run in the beats' order.
 *
 * Set membership is not enough on its own: a beat reorder changes no ids at
 * all, so without this the segment row, its `sequenceIndex` and its timeline
 * keep the order the beats had before the move.
 */
export function segmentOrderMatchesBeats(
  scene: Record<string, unknown>,
  segments: SceneSegment[] | null | undefined
): boolean {
  const existing = segments ?? []
  if (existing.length === 0) return true

  const segmentOrder = segmentBeatIdOrder(existing)
  if (segmentOrder.length === 0) return true

  const beatOrder = activeBeatIdOrder(scene).filter((beatId) =>
    segmentOrder.includes(beatId)
  )
  return beatOrder.join('|') === segmentOrder.join('|')
}

/** Production clips cover every active beat, in beat order. Dialogue splits are allowed. */
export function segmentsAreOnePerActiveBeat(
  scene: Record<string, unknown>,
  segments: SceneSegment[] | null | undefined
): boolean {
  return segmentsCoverActiveBeats(scene, segments)
}

function segmentsCoverActiveBeats(
  scene: Record<string, unknown>,
  segments: SceneSegment[] | null | undefined
): boolean {
  const beatOrder = activeBeatIdOrder(scene)
  const existing = segments ?? []
  if (beatOrder.length === 0) return true
  if (existing.length === 0) return false

  const byBeat = new Map<string, SceneSegment[]>()
  const seenOrder: string[] = []
  for (const segment of existing) {
    if (!segment.beatId || !beatOrder.includes(segment.beatId)) continue
    if (!byBeat.has(segment.beatId)) {
      byBeat.set(segment.beatId, [])
      seenOrder.push(segment.beatId)
    }
    byBeat.get(segment.beatId)!.push(segment)
  }

  if (seenOrder.length !== beatOrder.length) return false
  if (seenOrder.join('|') !== beatOrder.join('|')) return false

  for (const beatId of beatOrder) {
    const parts = [...(byBeat.get(beatId) ?? [])].sort(
      (a, b) => (a.dialoguePortion?.partIndex ?? 0) - (b.dialoguePortion?.partIndex ?? 0)
    )
    if (parts.length === 0) return false
    const partCount = parts[0].dialoguePortion?.partCount ?? 1
    if (partCount <= 1) {
      if (parts.length !== 1) return false
      continue
    }
    if (parts.length !== partCount) return false
    for (let i = 0; i < parts.length; i++) {
      if ((parts[i].dialoguePortion?.partIndex ?? 0) !== i) return false
      if ((parts[i].dialoguePortion?.partCount ?? 1) !== partCount) return false
    }
  }
  return true
}

/**
 * Whether production segments should be rebuilt from beats.
 * A missing still does not block this: the Mixer still needs a row for that beat.
 * Extra clips on the same beat are stale unless they are a well-formed dialogue split.
 */
export function needsProductionDerive(
  scene: Record<string, unknown>,
  segments: SceneSegment[] | null | undefined
): boolean {
  const activeBeats = getSceneBeats(scene).filter((beat) => !isBeatExcluded(beat))
  if (activeBeats.length === 0) return false
  return !segmentsAreOnePerActiveBeat(scene, segments)
}

/**
 * Reorder existing production segments into the beats' running order.
 *
 * This is what a beat reorder needs rather than a re-derive. Every segment
 * already exists and may hold generated video, while a re-derive rewrites
 * prompts and refuses outright on a beat whose storyboard frame is still
 * missing. Segments are matched to their beat by `beatId`, keep their own
 * duration, and have `sequenceIndex` and cumulative timing recomputed.
 *
 * Returns the input untouched when the segments do not correspond to the
 * active beats — a segment with no beat link, or one whose beat is gone, means
 * beats were added or removed and that is a derive, not a reorder.
 */
export function reorderSegmentsToMatchBeats(
  scene: Record<string, unknown>,
  segments: SceneSegment[] | null | undefined
): SceneSegment[] {
  const existing = segments ?? []
  if (existing.length < 2) return existing

  const beatOrder = activeBeatIdOrder(scene)
  const position = new Map(beatOrder.map((beatId, index) => [beatId, index]))
  if (existing.some((seg) => !seg.beatId || !position.has(seg.beatId))) return existing

  const ordered = [...existing].sort((a, b) => {
    const byBeat =
      (position.get(a.beatId as string) ?? 0) - (position.get(b.beatId as string) ?? 0)
    if (byBeat !== 0) return byBeat
    // Several segments on one beat are a dialogue split, whose parts run in
    // their own order inside the beat.
    return (a.dialoguePortion?.partIndex ?? 0) - (b.dialoguePortion?.partIndex ?? 0)
  })

  let startTime = 0
  return ordered.map((segment, index) => {
    const duration = Math.max(0, (segment.endTime ?? 0) - (segment.startTime ?? 0))
    const next: SceneSegment = {
      ...segment,
      sequenceIndex: index,
      startTime,
      endTime: startTime + duration,
    }
    startTime += duration
    return next
  })
}

function existingSegmentScore(segment: SceneSegment): number {
  let score = 0
  if (segment.status === 'COMPLETE' && segment.assetType === 'video' && segment.activeAssetUrl) {
    score += 100
  } else if (segment.activeAssetUrl) {
    score += 40
  }
  if ((segment.takes?.length ?? 0) > 0) score += 10
  if ((segment.dialoguePortion?.partIndex ?? 0) === 0) score += 5
  return score
}

/** One surviving row per beat. Prefer a completed video over the first split. */
function preferExistingSegment(candidates: SceneSegment[]): SceneSegment | undefined {
  if (candidates.length === 0) return undefined
  return [...candidates].sort((a, b) => existingSegmentScore(b) - existingSegmentScore(a))[0]
}

/** Preserve generated/uploaded assets when re-deriving extension timing. */
export function mergeDerivedSegmentsWithExisting(
  newSegments: SceneSegment[],
  existing: SceneSegment[]
): SceneSegment[] {
  if (existing.length === 0) return newSegments

  const merged = newSegments.map((seg) => {
    const partIndex = seg.dialoguePortion?.partIndex ?? 0
    const newPartCount = seg.dialoguePortion?.partCount ?? 1
    const candidates = existing.filter((existingSeg) => existingSeg.beatId === seg.beatId)
    const partMatch =
      newPartCount > 1
        ? existing.find(
            (existingSeg) =>
              existingSeg.beatId === seg.beatId &&
              (existingSeg.dialoguePortion?.partIndex ?? 0) === partIndex
          )
        : undefined
    const match = partMatch ?? preferExistingSegment(candidates)
    if (!match) return seg
    const takes = candidates.reduce(
      (rows, candidate) => unionRowsById(rows, candidate.takes, 'id'),
      seg.takes ?? []
    )
    const preferredTakeId = match.currentTakeId || seg.currentTakeId
    const preferredActiveUrl = match.activeAssetUrl ?? seg.activeAssetUrl
    const liveTake = resolveLiveTake(takes, preferredTakeId, preferredActiveUrl)
    const hasPlayableTake = Boolean(liveTake?.url)

    const existingStart =
      match.startFrameUrl?.trim() ||
      match.references?.startFrameUrl?.trim() ||
      undefined
    const derivedStart =
      seg.startFrameUrl?.trim() ||
      seg.references?.startFrameUrl?.trim() ||
      undefined
    const preservedStart = (() => {
      if (existingStart && derivedStart && existingStart !== derivedStart) {
        const existingVersions = stillVersionsOnRow(
          match.references as unknown as Record<string, unknown> | undefined,
          START_FRAME_STILL_SLOT
        )
        const derivedVersions = stillVersionsOnRow(
          seg.references as unknown as Record<string, unknown> | undefined,
          START_FRAME_STILL_SLOT
        )
        const existingAt = mediaRecencyMs(existingStart, existingVersions)
        const derivedAt = mediaRecencyMs(derivedStart, derivedVersions)
        if (derivedAt > 0 && existingAt > 0 && derivedAt >= existingAt) {
          return derivedStart
        }
        if (derivedVersions.some((v) => v.url === existingStart)) {
          return derivedStart
        }
      }
      return existingStart || derivedStart
    })()

    const existingEnd =
      match.endFrameUrl?.trim() ||
      match.references?.endFrameUrl?.trim() ||
      undefined
    const derivedEnd =
      seg.endFrameUrl?.trim() ||
      seg.references?.endFrameUrl?.trim() ||
      undefined
    const preservedEnd = (() => {
      if (existingEnd && derivedEnd && existingEnd !== derivedEnd) {
        const existingEndVersions = stillVersionsOnRow(
          match.references as unknown as Record<string, unknown> | undefined,
          END_FRAME_STILL_SLOT
        )
        const derivedEndVersions = stillVersionsOnRow(
          seg.references as unknown as Record<string, unknown> | undefined,
          END_FRAME_STILL_SLOT
        )
        const existingAt = mediaRecencyMs(existingEnd, existingEndVersions)
        const derivedAt = mediaRecencyMs(derivedEnd, derivedEndVersions)
        if (derivedAt > 0 && existingAt > 0 && derivedAt >= existingAt) {
          return derivedEnd
        }
        if (derivedEndVersions.some((v) => v.url === existingEnd)) {
          return derivedEnd
        }
      }
      return existingEnd || derivedEnd
    })()

    const mergedStartVersions =
      match.references?.startFrameVersions && seg.references?.startFrameVersions
        ? unionMediaVersions(seg.references.startFrameVersions, match.references.startFrameVersions)
        : match.references?.startFrameVersions ?? seg.references?.startFrameVersions
    const mergedEndVersions =
      match.references?.endFrameVersions && seg.references?.endFrameVersions
        ? unionMediaVersions(seg.references.endFrameVersions, match.references.endFrameVersions)
        : match.references?.endFrameVersions ?? seg.references?.endFrameVersions

    return {
      ...seg,
      segmentId: match.segmentId,
      status:
        hasPlayableTake && (!match.status || match.status === 'DRAFT')
          ? 'COMPLETE'
          : (match.status ?? seg.status),
      assetType:
        hasPlayableTake && !match.assetType
          ? 'video'
          : (match.assetType ?? seg.assetType),
      activeAssetUrl:
        (typeof preferredActiveUrl === 'string' && preferredActiveUrl.trim()) ||
        liveTake?.url ||
        preferredActiveUrl,
      takes,
      currentTakeId: preferredTakeId || liveTake?.id,
      isUserUpload: match.isUserUpload,
      isEstablishingShot: seg.isEstablishingShot ?? match.isEstablishingShot,
      actualVideoDuration: match.actualVideoDuration ?? seg.actualVideoDuration,
      captureMode: match.captureMode ?? seg.captureMode,
      liveDirection: match.liveDirection ?? seg.liveDirection,
      deliveryFormatHint: match.deliveryFormatHint ?? seg.deliveryFormatHint,
      recordingSource: match.recordingSource ?? seg.recordingSource,
      userEditedPrompt: match.userEditedPrompt ?? seg.userEditedPrompt,
      ...(preservedStart ? { startFrameUrl: preservedStart } : {}),
      references: {
        ...seg.references,
        ...(mergedStartVersions ? { startFrameVersions: mergedStartVersions } : {}),
        ...(match.references?.startFrameVersionId || seg.references?.startFrameVersionId
          ? {
              startFrameVersionId:
                preservedStart === derivedStart && seg.references?.startFrameVersionId
                  ? seg.references.startFrameVersionId
                  : match.references?.startFrameVersionId ?? seg.references?.startFrameVersionId,
            }
          : {}),
        ...(mergedEndVersions ? { endFrameVersions: mergedEndVersions } : {}),
        ...(match.references?.endFrameVersionId || seg.references?.endFrameVersionId
          ? {
              endFrameVersionId:
                preservedEnd === derivedEnd && seg.references?.endFrameVersionId
                  ? seg.references.endFrameVersionId
                  : match.references?.endFrameVersionId ?? seg.references?.endFrameVersionId,
            }
          : {}),
        ...(preservedStart ? { startFrameUrl: preservedStart } : {}),
        ...(preservedEnd ? { endFrameUrl: preservedEnd } : {}),
      },
      endFrameUrl: preservedEnd,
      watermarkCropPercent: match.watermarkCropPercent ?? seg.watermarkCropPercent,
      videoTrimInSec: match.videoTrimInSec ?? seg.videoTrimInSec,
      videoTrimOutSec: match.videoTrimOutSec ?? seg.videoTrimOutSec,
      detectedSpeechStartSec: match.detectedSpeechStartSec ?? seg.detectedSpeechStartSec,
      detectedSpeechEndSec: match.detectedSpeechEndSec ?? seg.detectedSpeechEndSec,
      // Derived rows are the included beats. A false left from when this beat
      // was excluded must not hide it in the Mixer again.
      mixerBeatIncluded:
        match.mixerBeatIncluded === false
          ? true
          : (match.mixerBeatIncluded ?? seg.mixerBeatIncluded),
    }
  })

  // Preserve full uncapped duration for uploaded / Live Studio takes on re-derive
  // and ripple subsequent startTime/endTime so long live recordings are never truncated.
  const needsUncappedRipple = merged.some(
    (s) =>
      isUncappedDurationSegment(s) &&
      typeof s.actualVideoDuration === 'number' &&
      Number.isFinite(s.actualVideoDuration) &&
      s.actualVideoDuration > 0 &&
      Math.abs((s.endTime - s.startTime) - s.actualVideoDuration) > 0.05
  )
  if (!needsUncappedRipple) {
    return merged
  }

  let cursor = 0
  return merged.map((s) => {
    const baseDuration =
      isUncappedDurationSegment(s) &&
      typeof s.actualVideoDuration === 'number' &&
      Number.isFinite(s.actualVideoDuration) &&
      s.actualVideoDuration > 0
        ? s.actualVideoDuration
        : Math.max(0.5, s.endTime - s.startTime)
    const startTime = cursor
    const endTime = cursor + baseDuration
    cursor = endTime
    return {
      ...s,
      startTime,
      endTime,
    }
  })
}

export function deriveSegmentsFromBeats(
  scene: Record<string, unknown>,
  options?: DeriveSegmentsOptions
): DeriveSegmentsResult {
  const errors: string[] = []

  if (options?.requireApproved === true && !isStoryboardApproved(scene)) {
    errors.push('Pre-vis must be approved before deriving segments')
    return { segments: [], errors }
  }

  const beats = getSceneBeats(scene)
  if (beats.length === 0) {
    errors.push('Scene has no beats')
    return { segments: [], errors }
  }

  const activeBeats = beats.filter((beat) => !isBeatExcluded(beat))
  if (activeBeats.length === 0) {
    errors.push('Scene has no active beats (all beats are excluded)')
    return { segments: [], errors }
  }

  const missingFrames = activeBeats.filter(
    (b) => !isLiveStudioBeat(b) && !b.storyboardImageUrl?.trim()
  )
  const warnings = [
    ...collectDraftStoryboardFrameWarnings(scene),
    ...(missingFrames.length > 0
      ? [
          `${missingFrames.length} beat(s) missing storyboard frames: ${missingFrames.map((b) => b.beatId).join(', ')}`,
        ]
      : []),
  ]

  const language = options?.language ?? 'en'
  const musicCues = parsePersistedMusicCues(scene.sceneMusicCues, activeBeats)
  const segments: SceneSegment[] = []
  let startTime = 0
  let sequenceIndex = 0

  for (let beatIndex = 0; beatIndex < activeBeats.length; beatIndex++) {
    const beat = activeBeats[beatIndex]
    const musicCue = resolveBeatMusicCue(musicCues, beatIndex)
    const next = appendSegmentsFromBeat(
      beat,
      segments,
      startTime,
      sequenceIndex,
      scene,
      language,
      musicCue
    )
    startTime = next.startTime
    sequenceIndex = next.sequenceIndex
  }

  const mergedSegments = options?.existingSegments?.length
    ? mergeDerivedSegmentsWithExisting(segments, options.existingSegments)
    : segments
  const activeIds = new Set(mergedSegments.map((segment) => segment.beatId).filter(Boolean))
  const preservedExcluded: SceneSegment[] = []
  const seenExcluded = new Set<string>()
  for (const beat of beats) {
    if (!isBeatExcluded(beat) || !beat.beatId || activeIds.has(beat.beatId) || seenExcluded.has(beat.beatId)) {
      continue
    }
    const kept = (options?.existingSegments ?? []).find((segment) => segment.beatId === beat.beatId)
    if (!kept) continue
    seenExcluded.add(beat.beatId)
    preservedExcluded.push(kept)
  }

  return {
    segments: [...mergedSegments, ...preservedExcluded],
    errors,
    ...(warnings.length ? { warnings } : {}),
  }
}

/**
 * Split long dialogue at derive time when spoken duration exceeds the Omni 10s clip budget.
 * extendBeatId is ignored for backward compatibility — all spoken beats are considered.
 */
export function applyBeatSplitAndDerive(
  scene: Record<string, unknown>,
  _beatId: string,
  options?: Pick<DeriveSegmentsOptions, 'language' | 'existingSegments'>
): DeriveSegmentsResult {
  return deriveSegmentsFromBeats(scene, options)
}

/**
 * Pillar 3: Auto Visual-Pacing & Pattern-Interrupt Director (Retention Engine)
 *
 * Audits beat/shot cadence across a scene (handling both 8–15s AI dialogue cuts
 * AND 20–180s Live Studio / Kling Avatar takes) to eliminate visual fatigue:
 *  - Detects static talking-head stretches > 6s (or consecutive identical-framing host beats)
 *  - Assigns alternating zero-credit FFmpeg Smart Punch-Ins (1.0x <-> 1.12x)
 *  - Recommends Multi-Cam Virtual Studio angle switches (Cam A / Cam B / Cam C)
 *  - Generates timed editorial motion-graphic callout overlays (stats, quotes, bullets)
 */

import type { SceneSegment } from '@/components/vision/scene-production/types'
import {
  selectNextHostCameraAngle,
  type VirtualCameraAngleId,
} from './multiCamVirtualStudio'
import { isPunchInSafeForLayout } from './uploadedClipLayout'

export type PatternInterruptType =
  | 'ffmpeg_punch_in'
  | 'virtual_angle_cut'
  | 'broll_cutaway'
  | 'graphic_callout'

export interface RetentionBeatAction {
  segmentId: string
  shotNumber: number
  durationSec: number
  startSec: number
  endSec: number
  isTalkingHead: boolean
  staticRunSec: number
  interruptType: PatternInterruptType | 'none'
  /** Zero-credit centered FFmpeg zoom factor (e.g. 1.12) */
  recommendedPunchInScale: number
  /** Recommended Multi-Cam Virtual Studio angle for variety (guaranteed != previous talking beat) */
  recommendedCameraAngle: VirtualCameraAngleId
  /**
   * True when this beat follows another <=10s non-EXT talking-head beat (T9 benchmark rule):
   * enforces an intentional camera angle change to eliminate Frame-0 jump-cut distortion.
   */
  requiresIntentionalAngleCut?: boolean
  /** Optional editorial callout text overlay */
  graphicCalloutText?: string
  /** Optional B-roll cutaway visual suggestion */
  brollSuggestion?: string
  reason: string
}

export interface RetentionPacingAudit {
  retentionScore: number
  totalDurationSec: number
  longestStaticStretchSec: number
  patternInterruptCount: number
  flaggedShots: number
  summary: string
  actions: RetentionBeatAction[]
}

const ANGLE_ROTATION: VirtualCameraAngleId[] = ['wide_desk', 'tight_closeup', 'side_45_left']

function isLikelyTalkingHead(seg: SceneSegment): boolean {
  const hasDialogue = Array.isArray(seg.dialogueLines) && seg.dialogueLines.length > 0
  if (hasDialogue) return true
  if (seg.captureMode === 'live_studio') return true
  const text = `${seg.action || ''} ${seg.generatedPrompt || ''}`.toLowerCase()
  return /(host|presenter|talking|speaks|camera|monologue|interview|podcast|close-up)/i.test(text)
}

function extractShortCalloutPhrase(seg: SceneSegment): string | undefined {
  const spoken = (seg.dialogueLines ?? [])
    .map((l) => l.line?.trim())
    .filter(Boolean)
    .join(' ')
  if (!spoken) return undefined
  // Look for numbers/percentages or crisp short clause (<= 42 chars)
  const statMatch = spoken.match(/\b(\d+[%xX]|\$\d[\d,.]*|\d+\s+(?:seconds|minutes|steps|rules|ways|reasons|cameras))\b/i)
  if (statMatch?.[0]) {
    return statMatch[0].toUpperCase()
  }
  const firstSentence = spoken.split(/[.!?]/)[0]?.trim() || ''
  const words = firstSentence.split(/\s+/).filter(Boolean)
  if (words.length >= 3 && words.length <= 6) {
    return words.join(' ').toUpperCase()
  }
  return undefined
}

/**
 * Fast, deterministic retention pacing audit that runs immediately client- or server-side
 * and can be enriched further by Gemini in `POST /api/creator/retention-audit`.
 */
export function analyzeSceneRetentionPacing(
  segments: SceneSegment[],
  maxStaticSeconds = 6.5
): RetentionPacingAudit {
  let cursor = 0
  let consecutiveTalkingSec = 0
  let longestStaticStretchSec = 0
  let talkingStreakIndex = 0
  let lastHostAngle: VirtualCameraAngleId | null = null
  let prevWasShortNonExtHost = false
  let flaggedShots = 0
  let patternInterruptCount = 0

  const actions: RetentionBeatAction[] = segments.map((seg, idx) => {
    const rawDur =
      typeof seg.actualVideoDuration === 'number' && seg.actualVideoDuration > 0
        ? seg.actualVideoDuration
        : seg.endTime > seg.startTime
          ? seg.endTime - seg.startTime
          : 8
    const durationSec = Math.max(1, Math.round(rawDur * 10) / 10)
    const startSec = Math.round(cursor * 10) / 10
    cursor += durationSec
    const endSec = Math.round(cursor * 10) / 10

    const talking = isLikelyTalkingHead(seg)
    const punchInAllowed = isPunchInSafeForLayout(seg.uploadedClipLayout, seg.recordingSource)
    const isExtContinuation = seg.generationMethod === 'EXT'
    const isShortNonExtHost = talking && !isExtContinuation && durationSec <= 10.5
    let interruptType: PatternInterruptType | 'none' = 'none'
    let recommendedPunchInScale = 1.0
    let recommendedCameraAngle: VirtualCameraAngleId = 'medium_closeup'
    let requiresIntentionalAngleCut = false
    let graphicCalloutText: string | undefined
    let brollSuggestion: string | undefined
    let reason = 'Good natural visual cut cadence.'

    if (talking) {
      consecutiveTalkingSec += durationSec
      longestStaticStretchSec = Math.max(longestStaticStretchSec, consecutiveTalkingSec)
      recommendedCameraAngle = selectNextHostCameraAngle(
        lastHostAngle,
        talkingStreakIndex,
        ANGLE_ROTATION
      )
      lastHostAngle = recommendedCameraAngle
      requiresIntentionalAngleCut = prevWasShortNonExtHost && !isExtContinuation
      prevWasShortNonExtHost = isShortNonExtHost
      const callout = extractShortCalloutPhrase(seg)

      if (durationSec > 12) {
        // Long uncut studio monologue (>12s): flag for B-roll insert OR graphic callout + safe punch-in
        flaggedShots++
        patternInterruptCount++
        interruptType = callout ? 'graphic_callout' : 'broll_cutaway'
        recommendedPunchInScale = punchInAllowed && talkingStreakIndex % 2 === 1 ? 1.12 : 1.0
        graphicCalloutText = callout
        brollSuggestion = `Insert a 3–4s illustrative B-roll cutaway around ${Math.round(durationSec * 0.45)}s to break up this ${Math.round(durationSec)}s studio shot.`
        reason = punchInAllowed
          ? `Long ${Math.round(durationSec)}s uncut talking shot — add cutaway/callout around midpoint to hold retention.`
          : `Long ${Math.round(durationSec)}s split/PiP host clip — preserving corner PiP framing (zoom punch-in disabled); add callout or B-roll cutaway instead.`
      } else if (consecutiveTalkingSec > maxStaticSeconds && talkingStreakIndex > 0) {
        // Back-to-back 8–12s dialogue shots with no visual reset -> alternate punch-in + camera angle!
        flaggedShots++
        patternInterruptCount++
        if (talkingStreakIndex % 3 === 2) {
          interruptType = 'broll_cutaway'
          recommendedPunchInScale = 1.0
          brollSuggestion = `Cut to visual proof / B-roll for Shot #${idx + 1} (${Math.round(consecutiveTalkingSec)}s cumulative host screen time).`
          reason = `${Math.round(consecutiveTalkingSec)}s of consecutive host dialogue — B-roll cutaway resets viewer attention.`
        } else if (talkingStreakIndex % 2 === 1 && punchInAllowed) {
          interruptType = 'ffmpeg_punch_in'
          recommendedPunchInScale = 1.12
          graphicCalloutText = callout
          reason = `Consecutive host shot (${Math.round(consecutiveTalkingSec)}s run) — apply zero-credit 112% FFmpeg punch-in + ${recommendedCameraAngle.replace('_', ' ')} framing.`
        } else if (talkingStreakIndex % 2 === 1 && !punchInAllowed) {
          interruptType = callout ? 'graphic_callout' : 'virtual_angle_cut'
          recommendedPunchInScale = 1.0
          graphicCalloutText = callout
          reason = `Consecutive split/PiP host clip (${Math.round(consecutiveTalkingSec)}s run) — zoom punch-in disabled to protect PiP framing; use callout or angle cut.`
        } else {
          interruptType = 'virtual_angle_cut'
          recommendedPunchInScale = 1.0
          reason = `Switch to ${recommendedCameraAngle.replace('_', ' ')} virtual camera to break visual monotony.`
        }
      }
      talkingStreakIndex++
    } else {
      consecutiveTalkingSec = 0
      talkingStreakIndex = 0
      lastHostAngle = null
      prevWasShortNonExtHost = false
      reason = 'Visual B-roll / action shot naturally resets viewer attention.'
    }

    return {
      segmentId: seg.segmentId,
      shotNumber: idx + 1,
      durationSec,
      startSec,
      endSec,
      isTalkingHead: talking,
      staticRunSec: Math.round(consecutiveTalkingSec * 10) / 10,
      interruptType,
      recommendedPunchInScale,
      recommendedCameraAngle,
      requiresIntentionalAngleCut,
      graphicCalloutText,
      brollSuggestion,
      reason,
    }
  })

  // Compute Retention Score (0..100)
  let score = 94
  if (longestStaticStretchSec > 18) score -= 24
  else if (longestStaticStretchSec > 12) score -= 14
  else if (longestStaticStretchSec > 8) score -= 7
  score -= Math.min(25, flaggedShots * 4)
  if (segments.length === 0) score = 0

  const retentionScore = Math.max(35, Math.min(100, score))
  const summary =
    flaggedShots === 0
      ? `Strong visual pacing across ${segments.length} shots (${Math.round(cursor)}s total).`
      : `Detected ${flaggedShots} static host stretch(es) up to ${Math.round(longestStaticStretchSec)}s. Applying zero-credit 112% FFmpeg punch-ins, virtual angle switches, and callouts eliminates visual fatigue.`

  return {
    retentionScore,
    totalDurationSec: Math.round(cursor * 10) / 10,
    longestStaticStretchSec: Math.round(longestStaticStretchSec * 10) / 10,
    patternInterruptCount,
    flaggedShots,
    summary,
    actions,
  }
}

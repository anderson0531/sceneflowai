/**
 * Canonical Per-Shot Clip Auto-Router (Phase 2)
 *
 * Unifies shot motion complexity (`fidelityPlanner.ts`), continuation detection,
 * framing scale, and asset availability into a single deterministic routing
 * decision shared by:
 *   - `segmentConfigBuilder.ts` (`buildConsolidatedTakeConfig`)
 *   - Director Console / Take Dialog / Clips Agent UI
 *   - Autonomous Production Agent (`runProductionAgent.ts`)
 *   - Server video execution (`generate-asset` -> `generateSegmentVideoCore`)
 *
 * Quality-first routing matrix on Standard (`videoProvider === 'vertex'`) when
 * `requestedSourceMethod === 'auto'`:
 *   1. Continuation shot -> EXT (valid Omni handle, 10s API cap) or F2V (`FTV` ≤10s / `I2V` 15s) on Omni Flash 1.2
 *   2. High-Kinetic Action (`hero_action`) -> NEVER Omni `REF`. Routes to Bookend `FTV`
 *      (8s stability) or `I2V` (6s) on **Veo 3.1** (`preferOmni: false`: `veo-3.1-generate-001`
 *      Premium on `final` with automatic Fast fallback on transient 5xx; `veo-3.1-fast-generate-001`
 *      on `draft`).
 *   3. Dialogue Close-Up / Continued Headshot with approved Start Frame -> Start-Frame-Only **`I2V`**
 *      on Omni Flash 1.2 at **15s** (locks exact face & expression, zero reference-ignore drift,
 *      avoids FTV 10s cap and artificial end-pose freeze while unlocking the full 15s dialogue/multi-language envelope).
 *   4. Fresh camera angle / multi-subject blocking / medium dialogue with refs -> `REF`
 *      (Ingredients-to-Video) on Omni Flash 1.2 at **15s** (maximum staging freedom, no drift).
 *   5. Atmospheric / establishing / 0-cast Hero Still -> F2V (`FTV` ≤10s / `I2V` 15s) on Omni Flash 1.2
 *      (locks approved Hero Still architecture and lighting).
 *
 * Strictly client-safe (no server-only imports).
 */

import {
  classifySegmentMotion,
  type SegmentMotionClass,
} from '@/lib/video/fidelityPlanner'
import { isWideOrFullBodyShotType } from '@/lib/imagen/proportionalScaleLock'
import {
  clampKling45Duration,
  isKlingProductionLane,
  KLING_ACTION_DEFAULT_DURATION_SEC,
  KLING_CREATIVE_DEFAULT_DURATION_SEC,
  type BeatKlingReason,
  type BeatProductionLane,
} from '@/lib/script/klingActionDirectives'
import {
  clampDurationForVeoPredictLongRunning,
  clampOmniDurationForMethod,
  MAX_OMNI_FTV_EXT_SECONDS,
  MAX_OMNI_VIDEO_CLIP_SECONDS,
  MAX_VEO_PREDICT_LONG_RUNNING_SECONDS,
  type VeoClipDuration,
} from '@/lib/config/modelConfig'
import type {
  VideoGenerationMode,
  VideoGenerationQuality,
  VideoSourceMethod,
} from '@/lib/video/videoGenerationPolicy'
import type { VideoGenerationMethod } from '@/lib/vision/intelligentMethodSelection'

export type ShotClipRoutingArchetype =
  | 'explicit_override'
  | 'kling_action_sequence'
  | 'kling_creative_policy'
  | 'continuation'
  | 'hero_action_veo_f2v'
  | 'dialogue_closeup_f2v'
  | 'wide_still_with_identity_refs'
  | 'fresh_staging_omni_ref'
  | 'establishing_still_f2v'
  | 'fallback_t2v'

export interface ResolveShotClipRouteInput {
  requestedSourceMethod?: VideoSourceMethod | null
  mode: VideoGenerationMode
  quality: VideoGenerationQuality
  /** Per-beat mixed-engine execution lane from BeatDirection (`standard_omni` | `kling_action` | `kling_creative`). */
  productionLane?: BeatProductionLane | null
  klingReason?: BeatKlingReason | null
  targetDurationSeconds?: number | null
  shotType?: string | null
  actionText?: string | null
  dialogueText?: string | null
  cameraMovement?: string | null
  beatKind?: string | null
  sceneHeading?: string | null
  castCount?: number | null
  isEstablishingShot?: boolean
  isContinuation?: boolean
  previousShotType?: string | null
  hasStartFrame: boolean
  hasEndFrame: boolean
  hasPreviousLastFrame?: boolean
  hasPreviousOmniRef?: boolean
  refCount: number
  spokenDurationSeconds?: number | null
  requestedDuration?: number | null
  /** True when requestedDuration reflects an explicit user choice (never snap back to heuristic 6s/8s). */
  userSelectedDuration?: boolean
}

export interface ResolvedShotClipRoute {
  /** Concrete conditioning family for prompt compilation & UI badges ('reference' | 'frame'). */
  resolvedSourceMethod: 'reference' | 'frame'
  /** Exact generation method sent to Vertex/Omni or Kling. */
  method: Exclude<VideoGenerationMethod, 'AUTO'>
  /**
   * True -> Gemini Omni 1.2 Flash (Interactions API).
   * False -> Veo 3.1 predictLongRunning (`veo-3.1-generate-001` / `veo-3.1-fast-generate-001`)
   * or Direct Kling 4.5 when `mode === 'creative'` or `recommendedProvider === 'kling'`.
   */
  preferOmni: boolean
  /** Explicit provider recommendation when a beat overrides Standard scenes onto Direct Kling 4.5. */
  recommendedProvider?: 'vertex' | 'kling'
  /** Direct Kling model selected for Creative/Action beats (`kling-v4.5`). */
  recommendedKlingModel?: 'kling-v4.5'
  /** Default 720p (`std`) on Draft/Preview; `pro` (1080p) on Final/Promote. */
  recommendedKlingQuality?: 'std' | 'pro'
  /** Full Kling 4.5 duration in seconds (3–45s, e.g., 30s action set-pieces). */
  klingDurationSeconds?: number
  /** Quality tier override for Veo 3.1 kinetic action F2V ('premium' on final, 'fast' on draft). */
  qualityTierOverride?: 'fast' | 'premium'
  /** Stability-safe duration for Omni/Veo (or clamped representative duration when Kling 4.5 runs >15s). */
  duration: VeoClipDuration
  motionClass: SegmentMotionClass
  archetype: ShotClipRoutingArchetype
  /** True when a kinetic action shot lacks an End Frame bookend and would benefit from generating one. */
  bookendRecommended: boolean
  /**
   * Two-stage wide-shot Option A lock: attach the approved Stage 1 Start Still as the
   * opening frame (`useBeatFrameAsStart = true`) alongside character identity portraits ONLY
   * (dropping raw location/prop/wardrobe plates to prevent multi-reference lens/scale drift).
   */
  attachStartFrameWithIdentityRefs?: boolean
  /** Compact UI badge/tooltip explanation of why this engine and method were selected. */
  reason: string
}

/**
 * Extended kinetic action detector layered on top of `classifySegmentMotion` so physical
 * choreography that causes Omni 1.2 Flash `REF` hallucinations reliably routes to Veo 3.1 F2V.
 */
const KINETIC_ACTION_REGEX =
  /\b(chase|chasing|fight|fighting|brawl|combat|battle|duel|struggle|wrestl\w*|punch\w*|kick\w*|tackl\w*|sprint\w*|run(?:s|ning)?\s+(?:through|across|down|away|toward|from|into)|leap\w*|jump\w*|div(?:e|es|ing)|fall(?:s|ing)?\s+(?:down|from|off|back|through)|tumbl\w*|roll(?:s|ing)?\s+(?:across|out|away)|explod\w*|explosion|crash\w*|shatter\w*|smash\w*|slam\w*|dodg\w*|parry|sword|gunfire|firefight|shoot\w*|stunt|collapse\w*|gallop\w*|skid\w*|power[- ]?drift\w*|whip\s*pan|tracking\s+shot|fast\s+tracking|high[- ]speed|hand[- ]to[- ]hand|hurl\w*|flings?|throws?\s+(?:him|her|them|the)|swings?\s+(?:at|down|the)|lunges?|charges?\s+(?:at|forward|through))\b/i

const STRICT_CLOSEUP_REGEX = /\b(extreme\s+close[- ]?up|ecu|close[- ]?up|\bcu\b|tight\s+(?:shot|single|frame)|choker)\b/i
const MCU_REGEX = /\b(medium\s+close[- ]?up|\bmcu\b|head\s+and\s+shoulders)\b/i

function snapOmniDuration(
  seconds?: number | null,
  fallback: VeoClipDuration = MAX_OMNI_VIDEO_CLIP_SECONDS,
  method: 'T2V' | 'REF' | 'I2V' | 'FTV' | 'EXT' = 'REF'
): VeoClipDuration {
  const raw =
    seconds != null && Number.isFinite(seconds) && seconds > 0 ? seconds : fallback
  return clampOmniDurationForMethod(raw, method)
}

function resolveDialogueDuration(
  _spokenDurationSeconds?: number | null,
  requestedDuration?: number | null,
  method: 'T2V' | 'REF' | 'I2V' | 'FTV' | 'EXT' = 'I2V'
): VeoClipDuration {
  const defaultCap: VeoClipDuration =
    method === 'FTV' || method === 'EXT'
      ? MAX_OMNI_FTV_EXT_SECONDS
      : MAX_OMNI_VIDEO_CLIP_SECONDS
  if (requestedDuration != null && Number.isFinite(requestedDuration) && requestedDuration > 0) {
    return snapOmniDuration(requestedDuration, defaultCap, method)
  }
  return defaultCap
}

function classifyEffectiveMotion(input: ResolveShotClipRouteInput): SegmentMotionClass {
  const base = classifySegmentMotion({
    id: 'shot',
    durationSec: input.requestedDuration ?? 8,
    actionText: input.actionText ?? undefined,
    dialogueText: input.dialogueText ?? undefined,
    shotType: input.shotType ?? undefined,
    cameraMovement: input.cameraMovement ?? undefined,
  })
  if (base === 'hero_action') return 'hero_action'

  const kineticText = `${input.actionText || ''} ${input.cameraMovement || ''}`
  if (KINETIC_ACTION_REGEX.test(kineticText)) {
    return 'hero_action'
  }
  return base
}

function isDialogueHeadshotCloseUp(input: ResolveShotClipRouteInput): boolean {
  const hasSpokenDialogue =
    Boolean(input.dialogueText?.trim()) || input.beatKind === 'dialogue'
  if (!hasSpokenDialogue) return false

  const shotText = (input.shotType || '').trim()
  if (STRICT_CLOSEUP_REGEX.test(shotText)) return true

  // Medium Close-Up qualifies as a continued dialogue headshot when the previous shot
  // was also a tight/MCU framing (avoids drift across sustained back-and-forth headshots).
  if (MCU_REGEX.test(shotText)) {
    const prevText = (input.previousShotType || '').trim()
    if (!prevText || STRICT_CLOSEUP_REGEX.test(prevText) || MCU_REGEX.test(prevText)) {
      return true
    }
  }
  return false
}

export function resolveShotClipRoute(
  input: ResolveShotClipRouteInput
): ResolvedShotClipRoute {
  const motionClass = classifyEffectiveMotion(input)
  const veoActionTier: 'fast' | 'premium' = input.quality === 'final' ? 'premium' : 'fast'

  // ── Mode 1: Creative (Kling 4.5) OR Per-Beat Kling Action / Creative Lane ──
  const isBeatKlingLane = isKlingProductionLane(input.productionLane)
  if (input.mode === 'creative' || isBeatKlingLane) {
    const method: Exclude<VideoGenerationMethod, 'AUTO'> = input.isContinuation
      ? input.hasStartFrame || input.hasPreviousLastFrame
        ? 'I2V'
        : 'T2V'
      : input.hasStartFrame
        ? input.hasEndFrame
          ? 'FTV'
          : 'I2V'
        : 'T2V'
    const isActionLane = input.productionLane === 'kling_action'
    const defaultKlingSec = isActionLane
      ? KLING_ACTION_DEFAULT_DURATION_SEC
      : KLING_CREATIVE_DEFAULT_DURATION_SEC
    const requestedKlingSec =
      input.userSelectedDuration && input.requestedDuration != null && input.requestedDuration > 0
        ? input.requestedDuration
        : input.targetDurationSeconds ?? input.requestedDuration ?? defaultKlingSec
    const klingDur = clampKling45Duration(requestedKlingSec, defaultKlingSec)
    const klingQuality: 'std' | 'pro' = input.quality === 'final' ? 'pro' : 'std'
    const resLabel = klingQuality === 'pro' ? '1080p' : '720p'
    const archetype: ShotClipRoutingArchetype = isActionLane
      ? 'kling_action_sequence'
      : input.productionLane === 'kling_creative'
        ? 'kling_creative_policy'
        : 'explicit_override'
    const reason = isActionLane
      ? `Kling 4.5 Action · ${method} · ${klingDur}s (${resLabel})`
      : input.productionLane === 'kling_creative'
        ? `Kling 4.5 Creative · ${method} · ${klingDur}s (${resLabel})`
        : `Creative · Kling 4.5 ${method} · ${klingDur}s (${resLabel})`
    return {
      resolvedSourceMethod: 'frame',
      method,
      preferOmni: false,
      recommendedProvider: 'kling',
      recommendedKlingModel: 'kling-v4.5',
      recommendedKlingQuality: klingQuality,
      klingDurationSeconds: klingDur,
      duration: snapOmniDuration(Math.min(MAX_OMNI_VIDEO_CLIP_SECONDS, klingDur), MAX_OMNI_VIDEO_CLIP_SECONDS, 'REF'),
      motionClass: isActionLane ? 'hero_action' : motionClass,
      archetype,
      bookendRecommended: (isActionLane || motionClass === 'hero_action') && !input.hasEndFrame,
      reason,
    }
  }

  const effectiveRequest: VideoSourceMethod = input.requestedSourceMethod ?? 'auto'

  // ── Mode 2: Explicit Reference override on Standard ───────────────────────
  if (effectiveRequest === 'reference') {
    if (input.isContinuation && input.hasPreviousOmniRef) {
      return {
        resolvedSourceMethod: 'reference',
        method: 'EXT',
        preferOmni: true,
        duration: MAX_OMNI_FTV_EXT_SECONDS,
        motionClass,
        archetype: 'explicit_override',
        bookendRecommended: false,
        reason: 'Manual Reference · Omni EXT continuation',
      }
    }
    const method: Exclude<VideoGenerationMethod, 'AUTO'> = input.refCount > 0 ? 'REF' : 'T2V'
    return {
      resolvedSourceMethod: 'reference',
      method,
      preferOmni: true,
      duration: snapOmniDuration(input.requestedDuration, MAX_OMNI_VIDEO_CLIP_SECONDS, method),
      motionClass,
      archetype: 'explicit_override',
      bookendRecommended: motionClass === 'hero_action' && !input.hasEndFrame,
      reason:
        method === 'REF'
          ? 'Manual Reference · Omni Ingredients (REF)'
          : 'Manual Reference · Omni T2V (no refs bound)',
    }
  }

  // ── Mode 3: Explicit Frame override on Standard ───────────────────────────
  if (effectiveRequest === 'frame') {
    const hasStart = input.hasStartFrame || Boolean(input.isContinuation && input.hasPreviousLastFrame)
    if (!hasStart) {
      return {
        resolvedSourceMethod: 'frame',
        method: 'T2V',
        preferOmni: true,
        duration: snapOmniDuration(input.requestedDuration, MAX_OMNI_VIDEO_CLIP_SECONDS, 'T2V'),
        motionClass,
        archetype: 'explicit_override',
        bookendRecommended: motionClass === 'hero_action',
        reason: 'Manual Frame · Missing Start Frame (fallback T2V)',
      }
    }
    const method: Exclude<VideoGenerationMethod, 'AUTO'> = input.hasEndFrame ? 'FTV' : 'I2V'
    const hasExplicitDuration =
      input.userSelectedDuration === true &&
      input.requestedDuration != null &&
      Number.isFinite(input.requestedDuration) &&
      input.requestedDuration > 0
    // When both Start + End frames exist in Frame (F2V) mode, ALWAYS preserve FTV
    // bookend interpolation on Omni 1.2 Flash (3–10s) for consistent look & audio.
    // Never silently drop the End Frame to I2V when duration > 10s — clamp to 10s instead.
    if (method === 'FTV') {
      const requested = input.requestedDuration ?? MAX_OMNI_FTV_EXT_SECONDS
      const ftvDuration = snapOmniDuration(
        input.requestedDuration,
        MAX_OMNI_FTV_EXT_SECONDS,
        'FTV'
      )
      const clampedFromLong = requested > MAX_OMNI_FTV_EXT_SECONDS
      return {
        resolvedSourceMethod: 'frame',
        method: 'FTV',
        preferOmni: true,
        duration: ftvDuration,
        motionClass,
        archetype: 'explicit_override',
        bookendRecommended: false,
        reason: clampedFromLong
          ? `Frame · Bookend FTV (${ftvDuration}s max with End Frame)`
          : `Frame · Bookend FTV (${ftvDuration}s)`,
      }
    }

    // Start-Frame-Only I2V in Manual Frame mode (Omni 1.2 Flash up to 15s)
    const i2vFallback: VeoClipDuration =
      motionClass === 'hero_action' && !hasExplicitDuration
        ? 6
        : MAX_OMNI_VIDEO_CLIP_SECONDS
    const i2vDuration = snapOmniDuration(input.requestedDuration, i2vFallback, 'I2V')
    return {
      resolvedSourceMethod: 'frame',
      method: 'I2V',
      preferOmni: true,
      duration: i2vDuration,
      motionClass,
      archetype: 'explicit_override',
      bookendRecommended: motionClass === 'hero_action',
      reason: `Manual Frame · I2V (${i2vDuration}s)`,
    }
  }

  // ── Mode 4: Standard 'auto' Per-Shot Auto-Router ──────────────────────────

  // Priority 1: Continuation shot -> EXT (if valid Omni handle, 10s cap) else F2V (FTV ≤10s / I2V 15s)
  if (input.isContinuation) {
    if (input.hasPreviousOmniRef) {
      return {
        resolvedSourceMethod: 'frame',
        method: 'EXT',
        preferOmni: true,
        duration: MAX_OMNI_FTV_EXT_SECONDS,
        motionClass,
        archetype: 'continuation',
        bookendRecommended: false,
        reason: 'Auto · Continuation EXT (Omni chain)',
      }
    }
    if (input.hasStartFrame || input.hasPreviousLastFrame) {
      const method: Exclude<VideoGenerationMethod, 'AUTO'> = input.hasEndFrame ? 'FTV' : 'I2V'
      return {
        resolvedSourceMethod: 'frame',
        method,
        preferOmni: true,
        duration: resolveDialogueDuration(input.spokenDurationSeconds, input.requestedDuration, method),
        motionClass,
        archetype: 'continuation',
        bookendRecommended: false,
        reason: `Auto · Continuation F2V (${method} from prior frame)`,
      }
    }
  }

  // Priority 2: High-Kinetic Action (`hero_action`) -> NEVER Omni REF!
  // Bookend FTV (Start+End) uses Omni 1.2 Flash (3–10s) for consistent look & audio and NEVER
  // silently drops the End Frame; start-only I2V preserves Veo 3.1 (<=8s) / Omni (10–15s).
  if (motionClass === 'hero_action') {
    const tierLabel = veoActionTier === 'premium' ? 'Premium' : 'Fast'
    const hasExplicitDuration =
      input.userSelectedDuration === true &&
      input.requestedDuration != null &&
      Number.isFinite(input.requestedDuration) &&
      input.requestedDuration > 0
    if (input.hasStartFrame && input.hasEndFrame) {
      const ftvDuration = hasExplicitDuration
        ? snapOmniDuration(input.requestedDuration, MAX_OMNI_FTV_EXT_SECONDS, 'FTV')
        : 8
      const clampedFromLong =
        hasExplicitDuration && (input.requestedDuration ?? 0) > MAX_OMNI_FTV_EXT_SECONDS
      return {
        resolvedSourceMethod: 'frame',
        method: 'FTV',
        preferOmni: true,
        duration: ftvDuration,
        motionClass,
        archetype: 'hero_action_veo_f2v',
        bookendRecommended: false,
        reason: clampedFromLong
          ? `Auto · Action Bookend FTV (${ftvDuration}s max with End Frame)`
          : `Auto · Action Bookend FTV (${ftvDuration}s)`,
      }
    }
    if (input.hasStartFrame) {
      if (hasExplicitDuration) {
        const requested = input.requestedDuration!
        if (requested > MAX_VEO_PREDICT_LONG_RUNNING_SECONDS) {
          const omniDur = snapOmniDuration(requested, MAX_OMNI_VIDEO_CLIP_SECONDS, 'I2V')
          return {
            resolvedSourceMethod: 'frame',
            method: 'I2V',
            preferOmni: true,
            duration: omniDur,
            motionClass,
            archetype: 'explicit_override',
            bookendRecommended: false,
            reason: `Auto · Action I2V (${omniDur}s user duration)`,
          }
        }
        const veoDur = clampDurationForVeoPredictLongRunning(requested)
        return {
          resolvedSourceMethod: 'frame',
          method: 'I2V',
          preferOmni: false,
          qualityTierOverride: veoActionTier,
          duration: veoDur,
          motionClass,
          archetype: 'hero_action_veo_f2v',
          bookendRecommended: true,
          reason: `Auto · Action F2V (Veo 3.1 ${tierLabel} ${veoDur}s — add End Frame for Bookend)`,
        }
      }
      return {
        resolvedSourceMethod: 'frame',
        method: 'I2V',
        preferOmni: false,
        qualityTierOverride: veoActionTier,
        duration: 6,
        motionClass,
        archetype: 'hero_action_veo_f2v',
        bookendRecommended: true,
        reason: `Auto · Action F2V (Veo 3.1 ${tierLabel} 6s — add End Frame for Bookend)`,
      }
    }
    // No start frame yet: keep kinetic shots tight (6s) by default unless user explicitly chose a duration
    const fallbackMethod: Exclude<VideoGenerationMethod, 'AUTO'> =
      input.refCount > 0 ? 'REF' : 'T2V'
    const fallbackDuration: VeoClipDuration = hasExplicitDuration
      ? snapOmniDuration(input.requestedDuration, MAX_OMNI_VIDEO_CLIP_SECONDS, fallbackMethod)
      : 6
    return {
      resolvedSourceMethod: fallbackMethod === 'REF' ? 'reference' : 'frame',
      method: fallbackMethod,
      preferOmni: true,
      duration: fallbackDuration,
      motionClass,
      archetype: 'hero_action_veo_f2v',
      bookendRecommended: true,
      reason: 'Auto · Action (generate Start/End frames to unlock Veo 3.1 Bookend F2V)',
    }
  }

  // Priority 3: Dialogue Close-Up / Continued Headshot with approved Start Frame ->
  // Honor explicit Start+End Bookend FTV (<=10s) on Omni unless the user explicitly pinned >10s
  // in Auto mode; start-only defaults to 15s I2V for unhurried speech & multi-language dubs.
  if (input.hasStartFrame && isDialogueHeadshotCloseUp(input)) {
    const pinnedOverFtvCap =
      input.userSelectedDuration === true &&
      typeof input.requestedDuration === 'number' &&
      input.requestedDuration > MAX_OMNI_FTV_EXT_SECONDS
    const method: Exclude<VideoGenerationMethod, 'AUTO'> =
      input.hasEndFrame && !pinnedOverFtvCap ? 'FTV' : 'I2V'
    const dialogueDur = resolveDialogueDuration(
      input.spokenDurationSeconds,
      input.requestedDuration,
      method
    )
    return {
      resolvedSourceMethod: 'frame',
      method,
      preferOmni: true,
      duration: dialogueDur,
      motionClass,
      archetype: 'dialogue_closeup_f2v',
      bookendRecommended: false,
      reason:
        method === 'FTV'
          ? `Auto · Dialogue Headshot Bookend FTV (${dialogueDur}s)`
          : `Auto · Dialogue Headshot F2V (${method} · ${dialogueDur}s)`,
    }
  }

  // Priority 3.5: Wide / Establishing shot with cast & approved Stage 1 Start Still ->
  // Two-stage Option A scale lock: attach the scale-locked Start Still as Opening Frame (0s)
  // paired with Character Identity refs ONLY on Omni `REF` (15s default), dropping raw
  // location/prop/wardrobe plates so multi-reference implicit lens conflict cannot shrink doors
  // or enlarge figures while keeping faces sharp during motion.
  const isWideCastShotWithStartStill =
    input.hasStartFrame &&
    !(input.hasStartFrame && input.hasEndFrame) &&
    input.refCount > 0 &&
    (input.castCount ?? 0) > 0 &&
    (Boolean(input.isEstablishingShot) || isWideOrFullBodyShotType(input.shotType))
  if (isWideCastShotWithStartStill) {
    const refDur = snapOmniDuration(input.requestedDuration, MAX_OMNI_VIDEO_CLIP_SECONDS, 'REF')
    return {
      resolvedSourceMethod: 'reference',
      method: 'REF',
      preferOmni: true,
      attachStartFrameWithIdentityRefs: true,
      duration: refDur,
      motionClass,
      archetype: 'wide_still_with_identity_refs',
      bookendRecommended: false,
      reason: `Auto · Wide Still + Identity Refs (Omni REF · ${refDur}s)`,
    }
  }

  // Priority 4: Fresh staging / multi-subject blocking / medium dialogue with library refs -> Omni REF (15s default).
  // Skip REF when the user explicitly generated a distinct Start+End keyframe pair so Bookend FTV is honored.
  if (
    input.refCount > 0 &&
    !(input.hasStartFrame && input.hasEndFrame) &&
    !(input.isEstablishingShot && input.castCount === 0 && input.hasStartFrame)
  ) {
    const refDur = snapOmniDuration(input.requestedDuration, MAX_OMNI_VIDEO_CLIP_SECONDS, 'REF')
    return {
      resolvedSourceMethod: 'reference',
      method: 'REF',
      preferOmni: true,
      duration: refDur,
      motionClass,
      archetype: 'fresh_staging_omni_ref',
      bookendRecommended: false,
      reason: `Auto · Ingredients REF (${refDur}s)`,
    }
  }

  // Priority 5: Bookend Start+End pair or Establishing / atmospheric Hero Still -> F2V on Omni
  // (FTV bookend capped at 10s; Start-Frame-Only I2V defaults to 15s)
  if (input.hasStartFrame) {
    const method: Exclude<VideoGenerationMethod, 'AUTO'> = input.hasEndFrame ? 'FTV' : 'I2V'
    const estDur = snapOmniDuration(
      input.requestedDuration,
      method === 'FTV' ? MAX_OMNI_FTV_EXT_SECONDS : MAX_OMNI_VIDEO_CLIP_SECONDS,
      method
    )
    return {
      resolvedSourceMethod: 'frame',
      method,
      preferOmni: true,
      duration: estDur,
      motionClass,
      archetype: 'establishing_still_f2v',
      bookendRecommended: false,
      reason:
        method === 'FTV'
          ? `Auto · Bookend FTV (${estDur}s)`
          : `Auto · Hero Still F2V (${method} · ${estDur}s)`,
    }
  }

  // Priority 6: Fallback T2V (15s default on Omni)
  return {
    resolvedSourceMethod: 'reference',
    method: 'T2V',
    preferOmni: true,
    duration: snapOmniDuration(input.requestedDuration, MAX_OMNI_VIDEO_CLIP_SECONDS, 'T2V'),
    motionClass,
    archetype: 'fallback_t2v',
    bookendRecommended: false,
    reason: 'Auto · Text-to-Video (no frames or library refs bound)',
  }
}

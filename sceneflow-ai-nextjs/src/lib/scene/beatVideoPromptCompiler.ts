/**
 * Compile clean Veo video prompts from beats — no SFX/music language.
 *
 * A beat scored by a music cue carries that cue as tonal direction only: what
 * the moment should feel like and how it should move, never what it should
 * sound like. The score is generated separately and mixed under the clip, and
 * a cue spans several beats while each clip is a few seconds, so asking the
 * model for music would seam the score at every cut and bake it in unmixable.
 *
 * The compiled string is one motion direction plus a fidelity close. It names
 * the shot, who may appear, which objects exist, and whether anyone speaks.
 * A second scene-level camera is left off when this beat already has a shot
 * or a move, so the model is not asked to dolly and establish at once.
 */

import {
  isMultiSceneStyleBibleArc,
  isPhotorealisticArtStyle,
} from '@/lib/artStyle/globalArtStyle'
import { getArtStyleNegativeTerms, getArtStyleVideoPromptSuffix } from '@/lib/vision/artStyle'
import { lintShotPromptConsistency } from '@/lib/vision/lintShotPromptConsistency'
import { affirmativeStartFrameState } from '@/lib/vision/locationStateAnalysis'

export { affirmativeStartFrameState }
import {
  formatPerformanceClause,
  parsePerformanceCue,
  resolveBeatDirectedEmotion,
} from '@/lib/scene/performanceCues'
import {
  normalizeSingleCastShotType,
  sanitizeSingleCastListenerPhrasing,
} from '@/lib/intelligence/beat-sequence-planner-fallback'
import {
  correctPronounsToGender,
  type CharacterGender,
} from '@/lib/character/visualGender'
import { toCharacterPromptAlias } from '@/lib/character/characterPromptAlias'
import {
  deidentifyPromptForProminentPersonPolicy,
  softenVideoSafetyTriggerClusters,
  splitSentencesPreservingTitles,
} from '@/lib/generation/prominentPersonSafePrompt'
import { softenStillPhrasingForPolicy } from '@/lib/generation/policySafePhrasing'
import {
  hasPhysicalRealismClause,
  PHYSICAL_REALISM_VIDEO_NEGATIVES,
  resolveClipPhysicalRealismDirective,
} from '@/lib/generation/physicalRealismGuidance'
import { buildWideShotVideoStabilityClause } from '@/lib/imagen/proportionalScaleLock'
import {
  isKlingProductionLane,
  KLING_V45_SEPARATE_SCORE_AUDIO_GUARDRAIL,
} from '@/lib/script/klingActionDirectives'
import { beatDirectionFingerprint } from '@/lib/script/beatDirectionFingerprint'
import type { SceneBeat, SceneMusicCue } from '@/lib/script/segmentTypes'
import { formatMusicCueSteer } from '@/lib/script/sceneMusicCues'
import {
  compileSceneStateContinuityClause,
  type CumulativeSceneStateAtBeat,
} from '@/lib/scene/sceneStateLedger'
import { estimateSpokenDurationSeconds } from '@/lib/scene/dialogueSegmentSplit'
import type {
  DetailedSceneDirection,
  SceneSegmentPromptBundleEntry,
} from '@/types/scene-direction'

const BASE_NEGATIVES = [
  'blurry',
  'low quality',
  'watermark',
  'text overlay',
  'subtitles',
  'sound effects',
  'foley',
  'music',
  'audio waveform',
  'morphing artifacts',
  'temporal inconsistency',
].join(', ')

const SILENT_NEGATIVES = 'dialogue, talking, lip sync'

export interface BeatVideoPromptResult {
  prompt: string
  negativePrompt: string
}

export interface CompileBeatVideoPromptOptions {
  artStyleId?: string
  excerpt?: string
  characterGender?: CharacterGender | null
  characterName?: string
  /** Cue scoring this beat, if any; enters as tonal direction, never as audio. */
  musicCue?: SceneMusicCue
  /** Previous beat in running order — incoming screen direction for continuity. */
  previousBeat?: SceneBeat | null
  /** True when this clip continues a split spoken line. */
  continuesSameLine?: boolean
  /** Optional cumulative scene state ledger entry for multi-shot wardrobe/lighting carryover. */
  sceneState?: CumulativeSceneStateAtBeat | null
  /**
   * Target video conditioning mode:
   * - 'reference' (default): Reference-to-Video (R2V) using character/location/prop reference plates.
   * - 'frame': Frame-to-Video (FTV / I2V) conditioned on Start Frame (and optional End Frame) images.
   */
  targetMethod?: 'reference' | 'frame'
  /**
   * When `targetMethod === 'frame'`, indicates whether a distinct End Frame is attached (`FTV`)
   * vs. Start Frame only (`I2V`). Defaults to `true` when omitted.
   */
  hasEndFrame?: boolean
  /**
   * Target clip duration in seconds (e.g., 15 for Omni 1.2 Flash default, 10 for FTV/EXT, 8 for Veo).
   * When > 10s, engages Zero-Vacuum Choreography: speech-anchored temporal envelope,
   * post-speech mouth-closed hold, and single-shot anti-cut lock (unless `omniMultiShot` is true).
   */
  durationSeconds?: number
  /** When true, allows multi-shot editorial transitions inside a single Omni clip. */
  omniMultiShot?: boolean
  /** Spoken stream language code (e.g. 'en', 'es', 'ja', 'zh') for accurate speech-window estimation. */
  language?: string
}

export interface ShotTemporalEnvelope {
  totalSec: number
  startEndSec: number
  actionMidSec: number
  actionEndSec: number
  isExtended: boolean
  speechAnchored: boolean
}

/**
 * Compute deterministic 3-phase Zero-Vacuum temporal bounds for a shot of length `durationSec`.
 * - For legacy/FTV <= 10s clips: preserves `0s–2s`, `2s–5s` / `5s–8s` (or `2s–8s`), `8s–10s`.
 * - For 12s–15s Omni clips: anchors dialogue beats around actual spoken line duration so
 *   speech plays unhurriedly with a clean post-speech silent reaction hold, and scales action
 *   beats proportionally (`0s–2s`, `2s–7s`, `7s–12s`, `12s–15s` at 15s).
 */
export function computeShotTemporalEnvelope(
  durationSec?: number | null,
  opts?: { hasDialogue?: boolean; spokenLine?: string; language?: string }
): ShotTemporalEnvelope {
  const totalSec =
    typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0
      ? Math.round(durationSec)
      : 10
  if (totalSec <= 10) {
    return {
      totalSec: 10,
      startEndSec: 2,
      actionMidSec: 5,
      actionEndSec: 8,
      isExtended: false,
      speechAnchored: false,
    }
  }

  const startEndSec = totalSec >= 20 ? Math.min(8, Math.max(3, Math.round(totalSec * 0.25))) : 2
  if (opts?.hasDialogue && opts.spokenLine?.trim()) {
    const estSpoken = estimateSpokenDurationSeconds(opts.spokenLine, opts.language || 'en')
    const padded = Math.ceil(estSpoken * 1.15)
    const speechEndSec = Math.min(totalSec - 3, Math.max(startEndSec + 4, startEndSec + padded))
    const midSec = Math.round((startEndSec + speechEndSec) / 2)
    return {
      totalSec,
      startEndSec,
      actionMidSec: midSec,
      actionEndSec: speechEndSec,
      isExtended: true,
      speechAnchored: true,
    }
  }

  const tailPad = totalSec >= 20 ? Math.min(5, Math.max(3, Math.round(totalSec * 0.14))) : 3
  const actionEndSec = Math.max(startEndSec + 4, totalSec - tailPad)
  const actionMidSec = Math.round((startEndSec + actionEndSec) / 2)
  return {
    totalSec,
    startEndSec,
    actionMidSec,
    actionEndSec,
    isExtended: true,
    speechAnchored: false,
  }
}

function normalizeLine(text: string): string {
  return text.replace(/\[[^\]]*\]/g, '').trim().toLowerCase()
}

function findBundleEntryForBeat(
  beat: SceneBeat,
  bundle: SceneSegmentPromptBundleEntry[] | undefined
): SceneSegmentPromptBundleEntry | undefined {
  if (!bundle?.length) return undefined

  const lineNorm = normalizeLine(beat.line ?? '')

  if (beat.kind === 'narration') {
    return bundle.find(
      (e) => e.kind === 'narration' && normalizeLine(e.lineText) === lineNorm
    )
  }

  if (beat.kind === 'dialogue') {
    const byLine = bundle.find(
      (e) =>
        e.kind === 'dialogue' &&
        normalizeLine(e.lineText) === lineNorm &&
        (!beat.character ||
          e.character?.toLowerCase() === beat.character.toLowerCase())
    )
    if (byLine) return byLine
  }

  return undefined
}

/** Join prompt segments with single periods; collapse double periods. */
export function normalizePromptJoin(...segments: string[]): string {
  const joined = segments
    .map((s) => s.trim().replace(/\.+$/, ''))
    .filter(Boolean)
    .join('. ')
  return joined.replace(/\.\.+/g, '.').trim()
}

/** True when summary largely duplicates content already in videoPrompt. */
export function isRedundantSummary(summary: string, videoPrompt: string): boolean {
  const s = summary.trim().toLowerCase()
  const v = videoPrompt.trim().toLowerCase()
  if (!s || !v) return false
  if (v.includes(s)) return true
  if (s.includes(v.slice(0, Math.min(48, v.length)))) return true

  const sWords = new Set(s.split(/\s+/).filter((w) => w.length > 3))
  const vWords = new Set(v.split(/\s+/).filter((w) => w.length > 3))
  if (sWords.size === 0) return false
  let overlap = 0
  for (const w of sWords) {
    if (vWords.has(w)) overlap++
  }
  return overlap / sWords.size >= 0.6
}

function tokenAlreadyInPrompt(token: string, videoPrompt: string): boolean {
  const t = token.trim().replace(/\.+$/, '').toLowerCase()
  const v = videoPrompt.trim().replace(/\.+$/, '').toLowerCase()
  if (!t) return true
  return v.includes(t)
}

function beatDirectsCamera(beat: SceneBeat): boolean {
  const direction = beat.beatDirection
  return Boolean(direction?.shotType?.trim() || direction?.cameraMovement?.trim())
}

function sceneDirectionMotionHints(
  direction: DetailedSceneDirection | null | undefined,
  videoPrompt: string,
  omitCamera: boolean
): string {
  if (!direction) return ''
  const parts: string[] = []
  const camera = direction.camera
  if (!omitCamera) {
    if (camera?.coveragePhilosophy && !tokenAlreadyInPrompt(String(camera.coveragePhilosophy), videoPrompt)) {
      parts.push(String(camera.coveragePhilosophy))
    }
    if (camera?.movement && !tokenAlreadyInPrompt(String(camera.movement), videoPrompt)) {
      parts.push(String(camera.movement))
    }
    if (camera?.shots?.[0] && !tokenAlreadyInPrompt(String(camera.shots[0]), videoPrompt)) {
      parts.push(String(camera.shots[0]))
    }
  }
  if (
    direction.lighting?.overallMood &&
    !tokenAlreadyInPrompt(String(direction.lighting.overallMood), videoPrompt)
  ) {
    parts.push(String(direction.lighting.overallMood))
  }
  // Omit talent.emotionalBeat — often trigger salad and duplicates mood in videoPrompt
  if (
    direction.veoOptimization?.motionQuality &&
    !tokenAlreadyInPrompt(String(direction.veoOptimization.motionQuality), videoPrompt)
  ) {
    parts.push(`${direction.veoOptimization.motionQuality} motion`)
  }
  return parts.slice(0, 2).filter(Boolean).join(', ')
}

function pushClause(clauses: string[], existing: string, label: string, value?: string) {
  const piece = value?.trim()
  if (!piece) return
  if (tokenAlreadyInPrompt(piece, existing)) return
  const clause = `${label}: ${piece}`
  if (tokenAlreadyInPrompt(clause, existing)) return
  clauses.push(clause)
}

function isSingleCastBeat(beat: SceneBeat): boolean {
  const cast = beat.beatDirection?.castInFrame
  if (Array.isArray(cast)) {
    return cast.map((name) => name.trim()).filter(Boolean).length === 1
  }
  return beat.kind === 'dialogue' && Boolean(beat.character?.trim())
}

export interface ResolvedBeatClipDirection {
  /** Opening visual state at t=0s before the 10s clip action unfolds. */
  startFrame?: string
  /** Temporal motion and action progression across the 10s clip (0s → 10s). */
  clipAction?: string
  /** Directed character performance emotion or atmospheric/cinematic mood & pacing arc. */
  emotion?: string
  /** Terminal settled visual state at t=10s ("End on:") after the clip's action completes. */
  endFrame?: string
}

const TIME_WORD_OR_NUM =
  '(?:t\\s*=\\s*)?(?:\\d+(?:\\.\\d+)?\\s*(?:s|sec(?:ond)?s?)?|(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen)(?:\\s+seconds?)?)'

const LEADING_TIME_LABEL_RE = new RegExp(
  `^(?:(?:0\\s*s?\\s*[–-]\\s*2\\s*s\\s*(?:\\((?:start\\s+frame|opening)\\))?|2\\s*s?\\s*[–-]\\s*(?:5|6|7|8|9|10|11|12)\\s*s\\s*(?:\\((?:action|dialogue(?:\\s*&\\s*action)?)\\))?|(?:5|6|7)\\s*s?\\s*[–-]\\s*(?:8|10|11|12)\\s*s\\s*(?:\\(action\\s+progression\\))?|(?:6|7|8|9|10|11|12)\\s*s?\\s*[–-]\\s*(?:10|12|15)\\s*s\\s*(?:\\((?:end\\s+frame|silent\\s+reaction|reaction\\s*&\\s*settle)\\))?|start\\s+frame|opening\\s+frame|clip\\s+action(?:\\s*\\((?:10|12|15)s\\))?|action\\s+progression|action|end\\s+frame|end\\s+on)\\s*:\\s*|(?:(?:from|between)\\s+${TIME_WORD_OR_NUM}\\s+(?:to|and|[–-])\\s+${TIME_WORD_OR_NUM}(?:\\s+seconds?)?|(?:at|by|during)\\s+${TIME_WORD_OR_NUM}(?:\\s*[–-]\\s*${TIME_WORD_OR_NUM})?(?:\\s+seconds?)?)\\s*[,:—-]\\s*)`,
  'i'
)

/**
 * Strip redundant leading temporal or section labels (e.g. "At t=0s,",
 * "From t=0s to t=10s,", "From two to five seconds,", "End on:", "Start frame:")
 * so timed clip prompts and UI tiles do not stack duplicate prefixes.
 */
export function stripLeadingTimeLabel(value?: string | null): string {
  let out = (value ?? '').trim()
  if (!out) return ''
  let strippedAny = false
  let prev = ''
  while (out && out !== prev) {
    prev = out
    const next = out.replace(LEADING_TIME_LABEL_RE, '').trim()
    if (next !== out) {
      strippedAny = true
      out = next
    }
  }
  if (strippedAny && out.length > 0 && /^[a-z]/.test(out)) {
    out = out.charAt(0).toUpperCase() + out.slice(1)
  }
  return out
}

function sanitizeEmotionForModeration(value?: string | null): string | undefined {
  const raw = (value ?? '').trim()
  if (!raw) return undefined
  return raw.replace(/\bsuffocating\b/gi, 'oppressive')
}

const ACTIVE_SURFACE_WRITING_RE =
  /\b(?:writes?|writing|inscribes?|inscribing|scrawls?|scrawling|spells?\s+out|draws?\s+(?:the\s+)?(?:words|letters|formula|equation|symbols))\b/i

/**
 * When a beat's action does NOT involve physically writing text onto a board or wall,
 * strip literal quoted inscriptions (e.g. `the crisp chalk inscription 'RESONANCE FLUX = 0'`)
 * so Reference-to-Video models do not hallucinate ghost text popping onto the background surface.
 */
export function sanitizeUnactuatedSurfaceInscriptions(
  value?: string | null,
  clipAction?: string | null
): string | undefined {
  const raw = (value ?? '').trim()
  if (!raw) return undefined
  if (ACTIVE_SURFACE_WRITING_RE.test(clipAction || '')) {
    return raw
  }
  return raw
    .replace(
      /\b(the\s+)?((?:(?:crisp|clean|neat|faint|smudged|fresh|existing|raw|bold|handwritten|drafted|scrawled)\s+)*)(chalk(?:ed)?\s+|white\s+|painted\s+|carved\s+)?(inscription|formula|equation|writing|words|text)\s+(?:reading\s+|titled\s+)?'[^'\n]{2,80}'/gi,
      (_match, det?: string, adj?: string, medium?: string, noun?: string, offset?: number, fullStr?: string) => {
        const before = typeof offset === 'number' && typeof fullStr === 'string' ? fullStr.slice(0, offset) : ''
        const alreadyHasArticle = /\b(?:the|a|an)\s+(?:[a-z-]+\s+){0,2}$/i.test(before)
        const prefix = det ? det : alreadyHasArticle ? '' : 'the '
        const adjectives = adj || ''
        const med = medium ? medium : 'chalked '
        const kind = (noun || 'formula').toLowerCase()
        return `${prefix}${adjectives}${med}${kind}`
      }
    )
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * Prevent Reference-mode `endFrame` descriptions from asserting static board/wall text
 * states that were not physically created by `clipAction`, which otherwise triggers
 * late ghost changes in the final 2 seconds of an Omni R2V clip.
 */
export function sanitizeReferenceEndFrame(
  endFrame?: string | null,
  clipAction?: string | null
): string | undefined {
  const sanitized = sanitizeUnactuatedSurfaceInscriptions(endFrame, clipAction)
  if (!sanitized) return undefined
  if (ACTIVE_SURFACE_WRITING_RE.test(clipAction || '')) {
    return sanitized
  }
  const sentences = splitSentencesPreservingTitles(sanitized)
  if (sentences.length <= 1) {
    return sanitized
  }
  const filtered = sentences.filter(
    (s) =>
      !/^On\s+the\s+(?:damp\s+|dark\s+|wet\s+|subterranean\s+)?(?:slate\s+|stone\s+|brick\s+)?(?:wall|board|chalkboard|blackboard|surface)\b[\s\S]*\b(?:formula|inscription|equation|writing|text)\b/i.test(
        s
      )
  )
  return (filtered.length > 0 ? filtered : sentences).join(' ').trim()
}

/**
 * Resolve explicit or derived 10s Clip direction facets (`startFrame`, `clipAction`,
 * `emotion`, `endFrame`) for a beat so both the Shot Director UI and the video
 * prompt compiler have complete 10s clip guidance.
 */
export function resolveBeatClipDirection(
  beat: SceneBeat,
  sceneDirection?: DetailedSceneDirection | null,
  options?: { musicCue?: SceneMusicCue }
): ResolvedBeatClipDirection {
  const direction = beat.beatDirection
  const singleCast = isSingleCastBeat(beat)
  const cleanSingle = (value?: string): string | undefined => {
    const trimmed = stripLeadingTimeLabel(value)
    if (!trimmed) return undefined
    return singleCast ? sanitizeSingleCastListenerPhrasing(trimmed) || undefined : trimmed
  }

  const rawClipAction = cleanSingle(
    direction?.clipAction ||
      (beat.kind === 'action'
        ? beat.actionDescription
        : beat.actionDescription || direction?.blocking)
  )

  let startFrame = cleanSingle(direction?.startFrame)
  if (!startFrame) {
    const actionText = beat.kind === 'action' ? beat.actionDescription?.trim() : undefined
    const sentences = actionText ? splitSentencesPreservingTitles(actionText) : []
    const frozen = stripLeadingTimeLabel(direction?.frozenMoment)
    if (
      sentences.length > 1 &&
      frozen &&
      sentences[0].toLowerCase() !== frozen.toLowerCase()
    ) {
      startFrame = cleanSingle(sentences[0])
    } else {
      startFrame = cleanSingle(frozen)
    }
  }
  if (startFrame) {
    startFrame = sanitizeUnactuatedSurfaceInscriptions(
      affirmativeStartFrameState(startFrame),
      rawClipAction
    )
  }

  const clipAction = sanitizeUnactuatedSurfaceInscriptions(rawClipAction, rawClipAction)

  const emotion = sanitizeEmotionForModeration(
    direction?.emotion?.trim() ||
      resolveBeatDirectedEmotion({
        beatLine: beat.line,
        beatAction: beat.actionDescription,
      }) ||
      options?.musicCue?.intent?.trim() ||
      sceneDirection?.talent?.emotionalBeat?.trim() ||
      undefined
  )

  const rawEndFrameCandidate = direction?.endFrame?.trim()
    ? direction.endFrame
    : direction?.frozenMoment &&
        (!startFrame ||
          stripLeadingTimeLabel(direction.frozenMoment).toLowerCase() !==
            stripLeadingTimeLabel(startFrame).toLowerCase())
      ? direction.frozenMoment
      : undefined
  const endFrame = sanitizeReferenceEndFrame(
    cleanSingle(rawEndFrameCandidate),
    rawClipAction
  )

  return {
    ...(startFrame ? { startFrame } : {}),
    ...(clipAction ? { clipAction } : {}),
    ...(emotion ? { emotion } : {}),
    ...(endFrame ? { endFrame } : {}),
  }
}

function hasExplicitTimedClipDirection(beat: SceneBeat): boolean {
  const d = beat.beatDirection
  if (Boolean(d?.startFrame?.trim() || d?.clipAction?.trim() || d?.endFrame?.trim())) {
    return true
  }
  if (beat.kind === 'action') {
    const resolved = resolveBeatClipDirection(beat)
    if (
      resolved.startFrame &&
      resolved.endFrame &&
      resolved.startFrame.toLowerCase() !== resolved.endFrame.toLowerCase()
    ) {
      return true
    }
  }
  return false
}

/**
 * Build a chronological timed sequence scaled to the clip's duration (`0s–2s` start frame →
 * action / dialogue progression → terminal end frame) so video models hold the initial state
 * before executing the transition and settling cleanly without inventing filler actions.
 */
export function buildTimedClipSequence(
  beat: SceneBeat,
  options?: Pick<CompileBeatVideoPromptOptions, 'durationSeconds' | 'excerpt' | 'language'>
): string | undefined {
  if (!hasExplicitTimedClipDirection(beat)) return undefined
  const resolved = resolveBeatClipDirection(beat)
  const spoken = hasSpokenDialogue(beat, options?.excerpt)
    ? spokenLineOf(beat, options?.excerpt)
    : undefined
  const env = computeShotTemporalEnvelope(options?.durationSeconds, {
    hasDialogue: Boolean(spoken),
    spokenLine: spoken,
    language: options?.language,
  })
  const parts: string[] = []

  if (resolved.startFrame) {
    parts.push(`0s–${env.startEndSec}s (Start frame): ${resolved.startFrame.replace(/\.+$/, '')}`)
  }

  if (resolved.clipAction) {
    const cleanedAction = resolved.clipAction.replace(/\.+$/, '').trim()
    if (/\b2\s*s?\s*[–-]\s*(?:5|6|7|8|9|10|11|12)\s*s\b/i.test(cleanedAction)) {
      parts.push(cleanedAction)
    } else {
      const sentences = splitSentencesPreservingTitles(cleanedAction)
        .map((s) => stripLeadingTimeLabel(s).replace(/\.+$/, '').trim())
        .filter(Boolean)
      if (env.speechAnchored) {
        const joined = sentences.join('. ')
        if (joined) {
          parts.push(`${env.startEndSec}s–${env.actionEndSec}s (Dialogue & Action): ${joined}`)
        }
      } else if (sentences.length >= 2) {
        parts.push(`${env.startEndSec}s–${env.actionMidSec}s (Action): ${sentences[0]}`)
        parts.push(
          `${env.actionMidSec}s–${env.actionEndSec}s (Action progression): ${sentences.slice(1).join('. ')}`
        )
      } else if (sentences.length === 1) {
        parts.push(`${env.startEndSec}s–${env.actionEndSec}s (Action): ${sentences[0]}`)
      }
    }
  }

  if (resolved.endFrame) {
    parts.push(
      `${env.actionEndSec}s–${env.totalSec}s (End frame): End on: ${resolved.endFrame.replace(/\.+$/, '')}`
    )
  }

  return parts.length > 0 ? normalizePromptJoin(...parts) : undefined
}

/** Shot, movement, blocking, and the rest, as clauses of one direction. */
function directionClauses(
  beat: SceneBeat,
  existing: string,
  options?: Pick<CompileBeatVideoPromptOptions, 'durationSeconds' | 'excerpt' | 'language'>
): string[] {
  const direction = beat.beatDirection
  if (!direction) return []
  const singleCast = isSingleCastBeat(beat)
  const cleanSingle = (value?: string): string | undefined =>
    singleCast ? sanitizeSingleCastListenerPhrasing(value) || undefined : value
  const cleanTimed = (value?: string): string | undefined => {
    const stripped = stripLeadingTimeLabel(value)
    if (!stripped) return undefined
    return cleanSingle(stripped)
  }
  const hasTimedLead =
    /\b0s[–-]2s\s*\(Start frame\):/i.test(existing) ||
    /\b2s[–-]\d+s\s*\((?:Action|Dialogue[^)]*)\):/i.test(existing) ||
    /\b\d+s[–-]\d+s\s*\(End frame\):/i.test(existing)
  const hasTimedDirection =
    hasTimedLead ||
    Boolean(
      direction.startFrame?.trim() ||
        direction.clipAction?.trim() ||
        direction.endFrame?.trim()
    )
  const clauses: string[] = []
  if (!hasTimedLead && hasTimedDirection) {
    const timedSeq = buildTimedClipSequence(beat, options)
    if (timedSeq && !tokenAlreadyInPrompt(timedSeq, existing)) {
      clauses.push(timedSeq)
    }
  }
  if (!hasTimedDirection) {
    pushClause(clauses, existing, 'Coverage', direction.coveragePurpose)
    pushClause(clauses, existing, 'Lens', direction.lensEnergy)
    pushClause(clauses, existing, 'Space', cleanSingle(direction.spatialRelationship))
  }
  pushClause(clauses, existing, 'Shot', normalizeSingleCastShotType(direction.shotType, singleCast))
  pushClause(clauses, existing, 'Angle', direction.cameraAngle)
  pushClause(clauses, existing, 'Camera', direction.cameraMovement)
  pushClause(clauses, existing, 'Blocking', cleanSingle(direction.blocking))
  pushClause(clauses, existing, 'Emotion', sanitizeEmotionForModeration(direction.emotion))
  if (!hasTimedDirection) {
    pushClause(clauses, existing, 'Gaze', cleanSingle(direction.gaze))
    pushClause(clauses, existing, 'Prop interaction', direction.propInteraction)
  }
  const props = direction.keyProps?.map((name) => name.trim()).filter(Boolean) ?? []
  if (props.length > 0) pushClause(clauses, existing, 'Props', props.join(', '))
  pushClause(clauses, existing, 'Lighting', direction.lightingAccent)
  if (!hasTimedLead && !hasTimedDirection) {
    const endText = cleanTimed(direction.endFrame || direction.frozenMoment)
    if (endText && !tokenAlreadyInPrompt(endText, existing)) {
      pushClause(clauses, existing, 'End on', endText)
    }
  }
  pushClause(clauses, existing, 'Sound', direction.audioCue)
  return clauses
}

function spokenLineOf(beat: SceneBeat, excerpt?: string): string {
  const raw = excerpt ?? beat.line ?? ''
  return parsePerformanceCue(raw).spokenText.replace(/"/g, "'").trim()
}

function summarizeStatedActionForGuardrail(
  statedAction: string,
  coreText?: string
): string {
  const trimmed = statedAction.trim()
  if (!trimmed) return ''
  if (coreText && tokenAlreadyInPrompt(trimmed, coreText) && trimmed.length > 100) {
    const firstSentence = splitSentencesPreservingTitles(trimmed)[0]?.trim()
    if (firstSentence && firstSentence.length >= 16) {
      return firstSentence
    }
  }
  return trimmed
}

/**
 * Who may appear, which objects exist, and whether anyone speaks.
 * Built only from fields this beat actually has.
 */
/**
 * Synthesize a grounded, beat-specific emotional follow-through phrase for the
 * silent post-speech tail of extended (12s–15s) dialogue clips so the video model
 * uses non-talking space for authentic subtext & subtle physical follow-through
 * rather than freezing rigidly or hallucinating extra speech.
 */
function buildEmotionalTailActionPhrase(beat: SceneBeat): string {
  const emotion = resolveBeatDirectedEmotion({
    beatDirectionEmotion: beat.beatDirection?.emotion,
    beatLine: beat.line,
    voiceDirection: beat.voiceDirection,
  })
    ?.trim()
    .replace(/\.+$/, '')
  const rawGaze = beat.beatDirection?.gaze?.trim().replace(/\.+$/, '') || ''
  const usableGaze =
    rawGaze && !/\bno (?:characters|people|one|person)\b/i.test(rawGaze)
      ? rawGaze.slice(0, 80)
      : ''

  if (emotion && usableGaze) {
    return `letting the emotional beat (${emotion}) land through subtle breath, micro-expression, and quiet gaze follow-through (${usableGaze}) while holding anchored posture and ambient stillness`
  }
  if (emotion) {
    return `letting the emotional beat (${emotion}) land through subtle breath, micro-expression, and natural physical follow-through while holding anchored posture and ambient stillness`
  }
  if (usableGaze) {
    return `letting the moment land through subtle breath, micro-expression, and quiet gaze follow-through (${usableGaze}) while holding anchored posture and ambient stillness`
  }
  return 'letting the moment land through subtle breath, authentic micro-expression, and natural physical follow-through while holding anchored posture and ambient stillness'
}

export function beatVideoFidelityClose(
  beat: SceneBeat,
  options?: {
    spokenLine?: string
    coreText?: string
    targetMethod?: 'reference' | 'frame'
    hasEndFrame?: boolean
    durationSeconds?: number
    omniMultiShot?: boolean
    language?: string
  }
): string {
  const parts: string[] = []
  const isFrameMode = options?.targetMethod === 'frame'
  const cast = beat.beatDirection?.castInFrame
  const singleCast = isSingleCastBeat(beat)
  const effectiveLine =
    beat.kind === 'dialogue' || beat.kind === 'narration'
      ? (options?.spokenLine ?? spokenLineOf(beat)).trim()
      : ''
  const env = computeShotTemporalEnvelope(options?.durationSeconds, {
    hasDialogue: Boolean(effectiveLine),
    spokenLine: effectiveLine || undefined,
    language: options?.language,
  })

  // In Frame mode (FTV/I2V), Start/End frame pixels already lock cast and visible props.
  // Repeating REF-style negative-presence inventories ("No other people, no foreground
  // silhouette...", "Do not add other objects") causes token leakage and crowds out motion.
  if (!isFrameMode) {
    if (Array.isArray(cast)) {
      const names = cast.map((name) => name.trim()).filter(Boolean)
      parts.push(
        names.length === 0
          ? 'No people in frame'
          : names.length === 1
            ? `Only these people are visible: ${names[0]}. No other people, no foreground silhouette or back of another person's head (any listener is off-camera out of frame)`
            : `Only these people are visible: ${names.join(', ')}. No other people`
      )
    }

    const props = beat.beatDirection?.keyProps
    if (Array.isArray(props)) {
      const names = props.map((name) => name.trim()).filter(Boolean)
      parts.push(
        names.length === 0
          ? 'Do not add objects'
          : `Only these objects: ${names.join(', ')}. Do not add other objects`
      )
    }
  }

  const rawStatedAction = stripLeadingTimeLabel(
    beat.kind === 'action'
      ? beat.beatDirection?.clipAction || beat.actionDescription
      : beat.beatDirection?.blocking || beat.actionDescription
  )
  const statedAction = singleCast
    ? sanitizeSingleCastListenerPhrasing(rawStatedAction)
    : rawStatedAction
  const isTimedClip = hasExplicitTimedClipDirection(beat)
  if (isFrameMode) {
    parts.push(
      options?.hasEndFrame === false
        ? 'Animate smoothly and continuously out of the start frame with natural weight and expression while preserving framing, identity, and lighting'
        : 'Transition smoothly and continuously across the full shot duration from start frame to end frame with natural weight and expression, without holding the opening pose or jumping at the end'
    )
  } else if (isTimedClip) {
    parts.push(
      `Hold the 0s–${env.startEndSec}s start state before initiating the ${env.startEndSec}s–${env.actionEndSec}s progression, and settle cleanly into the ${env.actionEndSec}s–${env.totalSec}s end frame without inventing unstated events or extra cuts`
    )
  } else if (statedAction) {
    const guardrailAction = summarizeStatedActionForGuardrail(statedAction, options?.coreText)
    if (guardrailAction) {
      parts.push(`The only action is: ${guardrailAction.replace(/\.+$/, '')}`)
    }
  }

  if (beat.kind === 'dialogue' || beat.kind === 'narration') {
    const line = effectiveLine
    if (line) {
      parts.push(`The only spoken line is: "${line}"`)
      if (env.isExtended && beat.kind === 'dialogue') {
        const emotionalTail = buildEmotionalTailActionPhrase(beat)
        parts.push(
          `Immediately after the final word, speaker's mouth closes completely and stays silent for the remainder of the clip, ${emotionalTail}`
        )
      }
    } else if (beat.kind === 'narration') {
      parts.push(isFrameMode ? 'Mouths remain closed; no spoken dialogue' : 'No spoken dialogue')
    }
  } else {
    parts.push(isFrameMode ? 'Mouths remain closed; no spoken dialogue' : 'No spoken dialogue')
  }

  if (env.isExtended && options?.omniMultiShot !== true) {
    parts.push(
      `Single continuous unbroken shot from 0s to ${env.totalSec}s — no editorial cuts, no angle switches, no sudden scene changes`
    )
  }

  return parts.join('. ')
}

function hasSpokenDialogue(beat: SceneBeat, excerpt?: string): boolean {
  if (beat.kind === 'dialogue') return true
  if (beat.kind === 'narration') return Boolean(spokenLineOf(beat, excerpt).trim())
  return false
}

function videoNegatives(beat: SceneBeat, styleNegative: string): string {
  const silent = hasSpokenDialogue(beat) ? '' : `, ${SILENT_NEGATIVES}`
  const singleCastNegatives = isSingleCastBeat(beat)
    ? ', over-the-shoulder foreground person, back of second person head, unreferenced listener in frame'
    : ''
  const realismNegatives =
    beat.beatDirection?.physicalRealism === true
      ? `, ${PHYSICAL_REALISM_VIDEO_NEGATIVES}`
      : ''
  return `${BASE_NEGATIVES}, ${styleNegative}${silent}${singleCastNegatives}${realismNegatives}`
}

function leadForBeat(beat: SceneBeat, options?: CompileBeatVideoPromptOptions): string {
  if (beat.kind === 'action') {
    const timed = buildTimedClipSequence(beat, options)
    if (timed) return timed
    return (
      stripLeadingTimeLabel(beat.beatDirection?.clipAction) ||
      beat.actionDescription?.trim() ||
      'Scene action'
    )
  }
  if (beat.kind === 'narration') {
    const parsed = parsePerformanceCue(options?.excerpt ?? beat.line ?? '')
    let cleanLine = parsed.spokenText.replace(/"/g, "'").trim()
    const rawSpeaker = beat.character?.trim()
    const hasCustomSpeaker = Boolean(
      rawSpeaker &&
        rawSpeaker.toUpperCase() !== 'NARRATOR' &&
        rawSpeaker.toUpperCase() !== 'VOICEOVER'
    )
    if (cleanLine && options?.characterGender) {
      cleanLine = correctPronounsToGender(cleanLine, options.characterGender, {
        characterName: options.characterName ?? (rawSpeaker || 'Narrator'),
      })
    }
    const delivery = parsed.deliveryProse ? ` Delivery: ${parsed.deliveryProse}` : ''
    const performance = formatPerformanceClause(beat.voiceDirection)
    const customAction =
      beat.actionDescription?.trim() &&
      beat.actionDescription.trim() !== 'Promo trailer voice-over'
        ? beat.actionDescription.trim()
        : undefined
    const baseVisual =
      customAction ||
      'Atmospheric visual scene supporting voiceover mood. Subtle environmental motion. No on-screen text'
    if (!cleanLine) {
      return baseVisual
    }
    if (hasCustomSpeaker && rawSpeaker) {
      const cleanSpeaker = rawSpeaker
        .replace(/\s*\((?:V\.?O\.?|O\.?S\.?|O\.?C\.?|OFF[- ]?SCREEN|VOICEOVER)\)\s*/gi, '')
        .trim()
      const speakerAlias = toCharacterPromptAlias(cleanSpeaker || rawSpeaker)
      return `${baseVisual}. Off-screen voiceover narration by ${speakerAlias} (mouths closed on camera, no lip-sync): "${cleanLine}".${delivery}${performance}`
    }
    return `${baseVisual}. Voiceover narration: "${cleanLine}".${delivery}${performance}`
  }

  const rawCharacter = beat.character ?? 'Character'
  const isExplicitOffScreenSpeaker =
    /\((?:V\.?O\.?|O\.?S\.?|O\.?C\.?|OFF[- ]?SCREEN|VOICEOVER)\)/i.test(rawCharacter)
  const cleanCharacter = rawCharacter
    .replace(/\s*\((?:V\.?O\.?|O\.?S\.?|O\.?C\.?|OFF[- ]?SCREEN|VOICEOVER)\)\s*/gi, '')
    .trim() || 'Character'
  const statedCast = beat.beatDirection?.castInFrame
  const speakerOmittedFromStatedCast =
    Array.isArray(statedCast) &&
    statedCast.length > 0 &&
    !statedCast.some((inFrame) => {
      const a = inFrame.trim().toLowerCase()
      const b = cleanCharacter.toLowerCase()
      return a === b || a.includes(b) || b.includes(a)
    })
  const speakerAlias = toCharacterPromptAlias(cleanCharacter)
  const parsed = parsePerformanceCue(options?.excerpt ?? beat.line ?? '')
  let cleanLine = parsed.spokenText.replace(/"/g, "'")
  if (options?.characterGender) {
    cleanLine = correctPronounsToGender(cleanLine, options.characterGender, {
      characterName: options.characterName ?? cleanCharacter,
    })
  }
  const delivery = parsed.deliveryProse ? ` Delivery: ${parsed.deliveryProse}` : ''
  const performance = formatPerformanceClause(beat.voiceDirection)
  if (isExplicitOffScreenSpeaker || speakerOmittedFromStatedCast) {
    return `Off-screen voice of ${speakerAlias} (audio from off-camera; visible characters listen and react without lip-sync): "${cleanLine}".${delivery}${performance}`
  }
  return `${speakerAlias} speaks naturally: "${cleanLine}".${delivery}${performance}`
}

function incomingContinuityClause(
  options?: CompileBeatVideoPromptOptions,
  currentBeat?: SceneBeat
): string {
  if (options?.continuesSameLine) {
    return 'Continues the same spoken line and eyeline from the previous shot without resetting blocking'
  }
  const ledgerClause = compileSceneStateContinuityClause(options?.sceneState)
  const prev = options?.previousBeat
  if (!prev) return ledgerClause
  const parts: string[] = []
  const prevShot = prev.beatDirection?.shotType?.trim()
  const prevAngle = prev.beatDirection?.cameraAngle?.trim()
  if (prevShot) {
    parts.push(
      prevAngle && !prevShot.toLowerCase().includes(prevAngle.toLowerCase())
        ? `Incoming continuity from ${prevShot} (${prevAngle})`
        : `Incoming continuity from ${prevShot}`
    )
  }
  const currentCast = currentBeat?.beatDirection?.castInFrame
  const prevCast = Array.isArray(prev.beatDirection?.castInFrame)
    ? prev.beatDirection.castInFrame.map((name) => name.trim()).filter(Boolean)
    : []
  const sharedCast = Array.isArray(currentCast)
    ? prevCast.filter((name) =>
        currentCast.some((curr) => curr.trim().toLowerCase() === name.toLowerCase())
      )
    : prevCast
  if (sharedCast.length) parts.push(`same people already in frame: ${sharedCast.join(', ')}`)
  const currentProps = currentBeat?.beatDirection?.keyProps
  const prevProps = Array.isArray(prev.beatDirection?.keyProps)
    ? prev.beatDirection.keyProps.map((name) => name.trim()).filter(Boolean)
    : []
  const sharedProps = Array.isArray(currentProps)
    ? prevProps.filter((name) =>
        currentProps.some((curr) => curr.trim().toLowerCase() === name.toLowerCase())
      )
    : prevProps
  if (sharedProps.length) parts.push(`props remain: ${sharedProps.join(', ')}`)
  const prevGaze = prev.beatDirection?.gaze?.trim()
  if (prevGaze && sharedCast.length > 0 && !/\bno (?:characters|people|one|person)\b/i.test(prevGaze)) {
    parts.push(`match eyeline from prior shot (${prevGaze.replace(/\.+$/, '').slice(0, 90)})`)
  }
  if (ledgerClause) parts.push(ledgerClause)
  return parts.join('. ')
}

function withMotionWhenUnstated(beat: SceneBeat, core: string): string {
  if (beat.kind === 'dialogue') return core
  if (beat.beatDirection?.cameraMovement?.trim()) return core
  if (/cinematic motion/i.test(core)) return core
  return normalizePromptJoin(core, 'Natural cinematic motion')
}

function finishVideoPrompt(args: {
  core: string
  beat: SceneBeat
  steer: string
  styleSuffix: string
  styleNegative: string
  spokenLine?: string
  continuity?: string
  targetMethod?: 'reference' | 'frame'
  hasEndFrame?: boolean
  continuesSameLine?: boolean
  artStyleId?: string
  durationSeconds?: number
  omniMultiShot?: boolean
  language?: string
}): BeatVideoPromptResult {
  const isFrameMode = args.targetMethod === 'frame'
  let core = args.core.trim()
  if (args.steer && !tokenAlreadyInPrompt(args.steer, core)) {
    core = normalizePromptJoin(core, args.steer)
  }
  // Frame mode already anchors composition, cast, props, and lighting in pixels;
  // only carry cross-shot continuity when continuing the exact same spoken line.
  if (
    args.continuity &&
    (!isFrameMode || args.continuesSameLine === true) &&
    !tokenAlreadyInPrompt(args.continuity, core)
  ) {
    core = normalizePromptJoin(core, args.continuity)
  }
  const fidelity = beatVideoFidelityClose(args.beat, {
    spokenLine: args.spokenLine,
    coreText: core,
    targetMethod: args.targetMethod,
    hasEndFrame: args.hasEndFrame,
    durationSeconds: args.durationSeconds,
    omniMultiShot: args.omniMultiShot,
    language: args.language,
  })
  if (fidelity && !tokenAlreadyInPrompt(fidelity, core)) {
    core = normalizePromptJoin(core, fidelity)
  }
  const performance = formatPerformanceClause(args.beat.voiceDirection).trim()
  if (performance && !/performance:/i.test(core)) {
    core = normalizePromptJoin(core, performance)
  }
  if (args.beat.beatDirection?.physicalRealism === true && !hasPhysicalRealismClause(core)) {
    const emptyCast =
      Array.isArray(args.beat.beatDirection?.castInFrame) &&
      args.beat.beatDirection.castInFrame.map((n) => n.trim()).filter(Boolean).length === 0
    core = normalizePromptJoin(core, resolveClipPhysicalRealismDirective({ emptyCast }))
  }
  const beatProductionLane = args.beat.beatDirection?.productionLane
  const isKlingBeat = isKlingProductionLane(beatProductionLane)
  const isKlingActionBeat = beatProductionLane === 'kling_action'
  const isWideLandscapeShot = /\b(?:wide|establish|aerial|long\s+shot|master)\b/i.test(
    args.beat.beatDirection?.shotType || ''
  )
  const isKineticWideAction =
    isKlingActionBeat ||
    /\b(?:chase|chasing|fight|fighting|brawl|combat|sprint\w*|explod\w*|crash\w*|stunt|whip[- ]?pan|high[- ]?speed)\b/i.test(
      `${args.beat.actionDescription || ''} ${args.beat.beatDirection?.clipAction || ''} ${args.beat.beatDirection?.cameraMovement || ''}`
    )
  const hasEmptyCast =
    Array.isArray(args.beat.beatDirection?.castInFrame) &&
    args.beat.beatDirection.castInFrame.map((n) => n.trim()).filter(Boolean).length === 0
  const wideStabilityClause = buildWideShotVideoStabilityClause({
    shotType: args.beat.beatDirection?.shotType,
    cameraMovement: args.beat.beatDirection?.cameraMovement,
    actionText: args.beat.actionDescription || args.beat.beatDirection?.clipAction,
    isKineticAction: isKineticWideAction,
    hasCharacters: !hasEmptyCast,
  })
  if (wideStabilityClause && !/Wide-shot stability:/i.test(core)) {
    core = normalizePromptJoin(core, wideStabilityClause)
  }
  if (
    isKlingBeat &&
    !/no\s+(?:background\s+)?music|no\s+musical\s+score|no\s+score\b/i.test(core)
  ) {
    core = normalizePromptJoin(core, KLING_V45_SEPARATE_SCORE_AUDIO_GUARDRAIL)
  }
  // In Frame mode, keyframes already lock photorealistic lighting and DoF; only keep
  // explicit non-photorealistic art-style tags so stylized animation stays on-model.
  const includeStyleSuffix =
    !isFrameMode || Boolean(args.artStyleId && !isPhotorealisticArtStyle(args.artStyleId))
  const rawStyle = includeStyleSuffix ? args.styleSuffix.trim() : ''
  const style = isWideLandscapeShot
    ? rawStyle.replace(/\bshallow depth of field\b/gi, 'deep depth of field')
    : rawStyle
  const rawPrompt =
    style && !tokenAlreadyInPrompt(style, core) ? normalizePromptJoin(core, style) : core
  const lintedPrompt = lintShotPromptConsistency({
    prompt: rawPrompt,
    assetKind: 'clip',
    durationSec: args.durationSeconds,
    omniMultiShot: args.omniMultiShot,
    hasDialogue: Boolean(args.spokenLine?.trim()),
  }).sanitizedPrompt
  // Kling 4.5 Action / Creative beats intentionally bypass Google Vertex safety softening.
  const prompt =
    args.beat.beatDirection?.policyCompliance === true && !isKlingBeat
      ? applyBeatVideoPolicyCompliance(lintedPrompt, args.beat)
      : lintedPrompt
  return {
    prompt,
    negativePrompt: videoNegatives(args.beat, args.styleNegative),
  }
}

export function applyBeatVideoPolicyCompliance(prompt: string, beat: SceneBeat): string {
  if (!prompt?.trim()) return prompt
  const castNames = [
    ...(Array.isArray(beat.beatDirection?.castInFrame) ? beat.beatDirection.castInFrame : []),
    ...(beat.character && !/^narrator$/i.test(beat.character.trim()) ? [beat.character] : []),
  ]
    .map((name) => name.trim())
    .filter(Boolean)
  const softened = softenVideoSafetyTriggerClusters(
    softenStillPhrasingForPolicy(prompt).text
  ).prompt
  return deidentifyPromptForProminentPersonPolicy(softened, {
    characterNames: castNames,
    softenPhotorealistic: true,
  }).prompt
}

function applySceneHints(
  core: string,
  beat: SceneBeat,
  sceneDirection?: DetailedSceneDirection | null
): string {
  const hints = sceneDirectionMotionHints(sceneDirection, core, beatDirectsCamera(beat))
  return hints ? normalizePromptJoin(core, hints) : core
}

/**
 * Strip embedded time-bucket prefixes (`2s–5s (Action):`, `5s–8s (Action progression):`,
 * `2s–8s (Action):`, `From two to five seconds,`) from an action string so Frame-to-Video
 * prompts distribute motion smoothly across the entire 0s–10s keyframe bridge.
 */
function flattenActionForContinuousFrameBridge(actionText: string): string {
  return splitSentencesPreservingTitles(actionText)
    .map((sentence) => stripLeadingTimeLabel(sentence).replace(/\.+$/, '').trim())
    .filter(Boolean)
    .join('. ')
}

const DYNAMIC_GAZE_TRANSITION_RE =
  /\b(?:shift|shifts|shifting|turn|turns|turning|glance|glances|glancing|look|looks|looking|lift|lifts|lifting|drop|drops|dropping|narrow|narrows|narrowing|widen|widens|widening|soften|softens|softening|avoid|avoids|avoiding|meet|meets|meeting|flick|flicks|flicking|dart|darts|darting|track|tracks|tracking)\b/i

/**
 * Dedicated Frame-to-Video (`targetMethod === 'frame'`) prompt compiler.
 *
 * Unlike Reference-to-Video (which must describe `0s–2s` start hold, static framing/props,
 * cast/prop occupancy inventories, lighting, and `8s–10s` end state from scratch), Frame mode
 * receives the Start Frame (and optional End Frame) as pixel boundary conditions.
 * This compiler emits lean choreography focused strictly on:
 * 1. Continuous physical motion bridging Start Frame → End Frame (no hardcoded `(0s–10s)`),
 * 2. Foregrounded emotional & facial expression evolution (acting state, gaze shift, breath),
 * 3. Smooth arrival at the closing keyframe (when End Frame is present),
 * 4. Dynamic camera trajectory only (omitting static Shot/Angle/Props/lighting/style essays),
 * 5. Natural lip-sync dialogue or explicit closed-mouth silent cue.
 */
export function compileBeatFrameVideoPrompt(
  beat: SceneBeat,
  sceneDirection?: DetailedSceneDirection | null,
  options?: CompileBeatVideoPromptOptions
): BeatVideoPromptResult {
  const artStyleId = options?.artStyleId ?? 'photorealistic'
  const styleSuffix = getArtStyleVideoPromptSuffix(artStyleId)
  const styleNegative = getArtStyleNegativeTerms(artStyleId)
  const steer = formatMusicCueSteer(options?.musicCue)
  const spokenLine = hasSpokenDialogue(beat, options?.excerpt)
    ? spokenLineOf(beat, options?.excerpt)
    : undefined
  const hasEndFrame = options?.hasEndFrame !== false

  const resolved = resolveBeatClipDirection(beat, sceneDirection, {
    musicCue: options?.musicCue,
  })
  const direction = beat.beatDirection

  const segments: string[] = []
  if (beat.kind === 'dialogue' || beat.kind === 'narration') {
    segments.push(leadForBeat(beat, options))
  }

  const continuousAction = resolved.clipAction
    ? flattenActionForContinuousFrameBridge(resolved.clipAction)
    : stripLeadingTimeLabel(beat.actionDescription || direction?.blocking)
  if (continuousAction) {
    segments.push(
      hasEndFrame
        ? `Smooth continuous motion from start frame to end frame: ${continuousAction.replace(/\.+$/, '')}`
        : `Smooth continuous motion from the start frame: ${continuousAction.replace(/\.+$/, '')}`
    )
  }

  // Foreground emotional & facial expression evolution between keyframes
  const emotionText = (
    resolved.emotion ||
    sanitizeEmotionForModeration(direction?.emotion) ||
    ''
  ).trim()
  const rawGaze = direction?.gaze?.trim() || ''
  const dynamicGaze =
    rawGaze &&
    DYNAMIC_GAZE_TRANSITION_RE.test(rawGaze) &&
    !/\bno (?:characters|people|one|person)\b/i.test(rawGaze)
      ? rawGaze.replace(/\.+$/, '')
      : ''
  const emotionParts = [
    emotionText ? emotionText.replace(/\.+$/, '') : '',
    dynamicGaze && !tokenAlreadyInPrompt(dynamicGaze, `${continuousAction || ''} ${emotionText}`)
      ? dynamicGaze
      : '',
  ].filter(Boolean)
  if (emotionParts.length > 0) {
    segments.push(`Emotion & expression: ${emotionParts.join('; ')}`)
  }

  const env = computeShotTemporalEnvelope(options?.durationSeconds, {
    hasDialogue: Boolean(spokenLine),
    spokenLine,
    language: options?.language,
  })

  if (
    resolved.endFrame &&
    (!continuousAction || !tokenAlreadyInPrompt(resolved.endFrame.slice(0, 40), continuousAction))
  ) {
    if (hasEndFrame) {
      segments.push(`Arrive naturally at the end frame: ${resolved.endFrame.replace(/\.+$/, '')}`)
    } else {
      // Start-Frame-Only I2V (including 15s Dialogue Close-Ups): preserve textual end-state
      // choreography so seconds 3–15 stay anchored instead of drifting into an action vacuum.
      segments.push(
        `Settle naturally into the closing state: ${resolved.endFrame.replace(/\.+$/, '')}`
      )
    }
  }

  // Zero-Vacuum temporal envelope for extended Start-Frame-Only I2V clips (>10s):
  // Direct both the opening breath and post-speech silent space toward genuine emotional
  // subtext and subtle physical follow-through instead of dead air or hallucinated speech.
  if (!hasEndFrame && env.isExtended) {
    if (env.speechAnchored) {
      const reactionDetail = emotionText
        ? `subtle ${emotionText.replace(/\.+$/, '')} micro-expression, natural breathing, and quiet gaze hold`
        : 'subtle emotional resonance, natural breathing, micro-expression, and quiet listening stillness'
      segments.push(
        `0s–${env.startEndSec}s (Opening): natural pre-speech breath, settling gaze, and subtle anticipation holding start-frame framing. ${env.startEndSec}s–${env.actionEndSec}s (Dialogue & Action): unhurried spoken delivery with anchored posture and organic facial expression. ${env.actionEndSec}s–${env.totalSec}s (Silent reaction): mouth closed, ${reactionDetail} without inventing new off-script actions`
      )
    } else {
      segments.push(
        `0s–${env.startEndSec}s (Opening): ease naturally out of the start frame with grounded posture. ${env.startEndSec}s–${env.actionEndSec}s (Action): complete the single directed motion smoothly with natural weight. ${env.actionEndSec}s–${env.totalSec}s (Reaction & Settle): let the moment breathe with settled posture, subtle emotional presence, and ambient stillness without inventing extra actions`
      )
    }
  }

  let core = normalizePromptJoin(...segments)
  const frameClauses: string[] = []
  pushClause(frameClauses, core, 'Camera', direction?.cameraMovement)
  pushClause(frameClauses, `${frameClauses.join('. ')} ${core}`, 'Sound', direction?.audioCue)

  if (frameClauses.length > 0) {
    core = normalizePromptJoin(core, frameClauses.join('. '))
  }
  core = withMotionWhenUnstated(beat, core)

  return finishVideoPrompt({
    core,
    beat,
    steer,
    styleSuffix,
    styleNegative,
    spokenLine,
    continuity: incomingContinuityClause(options, beat),
    targetMethod: 'frame',
    hasEndFrame,
    continuesSameLine: options?.continuesSameLine,
    artStyleId,
    durationSeconds: options?.durationSeconds,
    omniMultiShot: options?.omniMultiShot,
    language: options?.language,
  })
}

export function compileBeatVideoPrompt(
  beat: SceneBeat,
  options?: CompileBeatVideoPromptOptions
): BeatVideoPromptResult {
  if (options?.targetMethod === 'frame') {
    return compileBeatFrameVideoPrompt(beat, null, options)
  }
  const artStyleId = options?.artStyleId ?? 'photorealistic'
  const styleSuffix = getArtStyleVideoPromptSuffix(artStyleId)
  const styleNegative = getArtStyleNegativeTerms(artStyleId)
  const steer = formatMusicCueSteer(options?.musicCue)
  const spokenLine = hasSpokenDialogue(beat, options?.excerpt)
    ? spokenLineOf(beat, options?.excerpt)
    : undefined
  const core = withMotionWhenUnstated(beat, leadForBeat(beat, options))
  return finishVideoPrompt({
    core,
    beat,
    steer,
    styleSuffix,
    styleNegative,
    spokenLine,
    continuity: incomingContinuityClause(options, beat),
    durationSeconds: options?.durationSeconds,
    omniMultiShot: options?.omniMultiShot,
    language: options?.language,
  })
}

const DIRECTION_OWNED_SOURCES = new Set(['user', 'planner', 'director'])

/**
 * A Frame Direction save, the beat editor, and the planner write `generatedBy`.
 * Those records are the clip's source. An older scene-bundle video prompt is
 * only the core when direction was not written for this beat.
 */
export function beatDirectionOwnsVideoPrompt(beat: SceneBeat): boolean {
  const source = beat.beatDirection?.generatedBy
  return !!source && DIRECTION_OWNED_SOURCES.has(source)
}

/**
 * Detect when a cached compiler-generated `beatDirection.videoPrompt` is out of sync
 * with the beat's current Shot Director / 10s Clip direction fields.
 * Genuine manual overrides (which lack compiler fidelity guardrails) are preserved.
 */
export function isStaleSavedVideoPrompt(
  beat: SceneBeat,
  stored: string,
  spokenLine?: string,
  targetMethod?: 'reference' | 'frame'
): boolean {
  const trimmed = stored.trim()
  if (!trimmed) return true

  if (
    beat.kind === 'narration' &&
    Boolean(spokenLine?.trim()) &&
    (/no spoken dialogue/i.test(trimmed) ||
      !trimmed.includes(spokenLine!.trim().slice(0, Math.min(24, spokenLine!.trim().length))))
  ) {
    return true
  }

  const d = beat.beatDirection
  if (
    Array.isArray(d?.castInFrame) &&
    d.castInFrame.length === 0 &&
    /same people already in frame:/i.test(trimmed)
  ) {
    return true
  }

  const isCompilerGenerated =
    /\b(?:No spoken dialogue|Mouths remain closed; no spoken dialogue|The only spoken line is:|The only action is:|End on:|Continuous motion from start frame to end frame|Smooth continuous motion from (?:the )?start frame|photorealistic,\s*cinematic motion|cinematic 35mm live-action,\s*cinematic motion)/i.test(
      trimmed
    )
  if (!isCompilerGenerated) {
    return false
  }

  if (/\bbrushed-stage\s+prop\b/i.test(trimmed)) {
    return true
  }

  if (splitSentencesPreservingTitles(trimmed).some((s) => isMultiSceneStyleBibleArc(s))) {
    return true
  }

  if (
    d?.policyCompliance === true &&
    (/\bChar_[A-Za-z0-9_]+\b/.test(trimmed) ||
      /\bphotorealistic\b/i.test(trimmed) ||
      softenVideoSafetyTriggerClusters(trimmed).wasModified)
  ) {
    return true
  }

  if (d?.physicalRealism === true && !hasPhysicalRealismClause(trimmed)) {
    return true
  }
  if (!d?.physicalRealism && hasPhysicalRealismClause(trimmed)) {
    return true
  }

  if (
    targetMethod === 'frame' &&
    (/\b0s[–-]2s\s*\(Start frame\):/i.test(trimmed) ||
      /\b8s[–-]10s\s*\(End frame\):/i.test(trimmed) ||
      /\bHold the 0s[–-]2s start state\b/i.test(trimmed) ||
      /\bOnly these people are visible:/i.test(trimmed) ||
      /\bOnly these objects:/i.test(trimmed) ||
      /\bContinuous motion from start frame to end frame \(0s[–-]10s\):/i.test(trimmed))
  ) {
    return true
  }

  if (
    targetMethod !== 'frame' &&
    (/\bContinuous motion from start frame to end frame\b/i.test(trimmed) ||
      /\bSmooth continuous motion from (?:the )?start frame\b/i.test(trimmed) ||
      /\bProgress smoothly and continuously from the start frame\b/i.test(trimmed) ||
      /\bTransition smoothly and continuously across the full shot duration\b/i.test(trimmed) ||
      /\bAnimate smoothly and continuously out of the start frame\b/i.test(trimmed))
  ) {
    return true
  }

  if (
    /\b(?:wide|establish|aerial|long\s+shot|master)\b/i.test(d?.shotType || '') &&
    /\bshallow depth of field\b/i.test(trimmed)
  ) {
    return true
  }

  const resolved = resolveBeatClipDirection(beat)
  const cleanStart = resolved.startFrame
  const cleanClipAction = resolved.clipAction
  const cleanEnd = resolved.endFrame
  const cleanFrozen = stripLeadingTimeLabel(d?.frozenMoment)

  if (
    targetMethod !== 'frame' &&
    hasExplicitTimedClipDirection(beat) &&
    !/0s[–-]2s\s*\(Start frame\):/i.test(trimmed) &&
    !/2s[–-]\d+s\s*\((?:Action|Dialogue[^)]*)\):/i.test(trimmed)
  ) {
    return true
  }

  // Invalidate previously compiled timed prompts that contained duplicate phase
  // clauses, unstripped word-number time headers, negated light nouns, static
  // Prop interaction/Coverage/Gaze mid-sequence, unactuated quoted surface inscriptions,
  // or a contradictory "The only action is:" suffix alongside 0s–2s start holds.
  if (
    (/\b2s[–-]5s\s*\(Action\):/i.test(trimmed) && /\b2s[–-]8s\s*\(Action\):/i.test(trimmed)) ||
    (trimmed.match(/\b8s[–-]10s\s*\(End frame\):/gi)?.length ?? 0) > 1 ||
    (trimmed.match(/\bIncoming continuity from\b/gi)?.length ?? 0) > 1 ||
    (/\b0s[–-]2s\s*\(Start frame\):/i.test(trimmed) && /\bThe only action is:/i.test(trimmed)) ||
    (/\b0s[–-]2s\s*\(Start frame\):/i.test(trimmed) &&
      /\b(?:Coverage|Lens|Space|Prop interaction|Gaze):/i.test(trimmed)) ||
    (!ACTIVE_SURFACE_WRITING_RE.test(d?.clipAction || '') &&
      /\b(?:inscription|formula|equation)\s+'[^'\n]{2,80}'/i.test(trimmed)) ||
    /\b(?:without\s+a\s+single\s+electric(?:al)?\s+light|with\s+zero\s+electric(?:al)?\s+light)/i.test(
      trimmed
    ) ||
    /\bFrom\s+(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+to\s+(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+seconds,/i.test(
      trimmed
    ) ||
    /\bsuffocating\b/i.test(trimmed)
  ) {
    return true
  }

  const checkExpectedSnippet = (rawSnippet?: string | null): boolean => {
    if (!rawSnippet?.trim()) return true
    const snippet =
      d?.policyCompliance === true
        ? applyBeatVideoPolicyCompliance(rawSnippet, beat)
        : rawSnippet
    return tokenAlreadyInPrompt(snippet.slice(0, 48), trimmed)
  }

  if (targetMethod !== 'frame' && cleanStart && !checkExpectedSnippet(cleanStart)) {
    return true
  }
  if (cleanClipAction && !checkExpectedSnippet(cleanClipAction)) {
    return true
  }
  if (cleanEnd && !checkExpectedSnippet(cleanEnd)) {
    return true
  }
  if (
    targetMethod !== 'frame' &&
    !cleanEnd &&
    cleanFrozen &&
    !checkExpectedSnippet(cleanFrozen)
  ) {
    return true
  }
  if (
    beat.kind !== 'dialogue' &&
    !cleanClipAction &&
    beat.actionDescription?.trim() &&
    !checkExpectedSnippet(beat.actionDescription)
  ) {
    return true
  }
  if (d?.cameraMovement?.trim() && !tokenAlreadyInPrompt(d.cameraMovement, trimmed)) {
    return true
  }
  if (targetMethod !== 'frame' && d?.blocking?.trim() && !checkExpectedSnippet(d.blocking)) {
    return true
  }
  if (d?.emotion?.trim() && !checkExpectedSnippet(d.emotion)) {
    return true
  }

  return false
}

/**
 * Motion prompt for a beat whose direction is the source of truth.
 * Still generation keeps its own frozen-frame composer.
 */
function compileOwnedBeatVideoPrompt(
  beat: SceneBeat,
  sceneDirection: DetailedSceneDirection | null | undefined,
  options: CompileBeatVideoPromptOptions | undefined,
  styleSuffix: string,
  styleNegative: string,
  steer: string
): BeatVideoPromptResult {
  const spokenLine = hasSpokenDialogue(beat, options?.excerpt)
    ? spokenLineOf(beat, options?.excerpt)
    : undefined
  const lead = leadForBeat(beat, options)
  const clauses = directionClauses(beat, lead, options)
  let core = clauses.length > 0 ? normalizePromptJoin(lead, clauses.join('. ')) : lead
  core = withMotionWhenUnstated(beat, core)
  core = applySceneHints(core, beat, sceneDirection)
  return finishVideoPrompt({
    core,
    beat,
    steer,
    styleSuffix,
    styleNegative,
    spokenLine,
    continuity: incomingContinuityClause(options, beat),
    durationSeconds: options?.durationSeconds,
    omniMultiShot: options?.omniMultiShot,
    language: options?.language,
  })
}

/**
 * Clip prompt from the current beat.
 *
 * A saved `beatDirection.videoPrompt` is the clip text unless it is a stale
 * auto-compiled prompt. Otherwise user, planner, and director writes compile
 * one motion direction from the beat. A scene-bundle videoPrompt is the core
 * only when this beat has no such write.
 */
export function compileBeatVideoPromptFromDirection(
  beat: SceneBeat,
  sceneDirection?: DetailedSceneDirection | null,
  options?: CompileBeatVideoPromptOptions
): BeatVideoPromptResult {
  if (options?.targetMethod === 'frame') {
    return compileBeatFrameVideoPrompt(beat, sceneDirection, options)
  }
  const artStyleId = options?.artStyleId ?? 'photorealistic'
  const styleSuffix = getArtStyleVideoPromptSuffix(artStyleId)
  const styleNegative = getArtStyleNegativeTerms(artStyleId)
  const steer = formatMusicCueSteer(options?.musicCue)
  const spokenLine = hasSpokenDialogue(beat, options?.excerpt)
    ? spokenLineOf(beat, options?.excerpt)
    : undefined
  const stored = beat.beatDirection?.videoPrompt?.trim()
  if (
    stored &&
    !isStaleSavedVideoPrompt(beat, stored, spokenLine, options?.targetMethod)
  ) {
    const continuity = incomingContinuityClause(options, beat)
    let prompt =
      continuity &&
      !tokenAlreadyInPrompt(continuity, stored) &&
      !/\bIncoming continuity from\b/i.test(stored)
        ? normalizePromptJoin(stored, continuity)
        : stored
    const performance = formatPerformanceClause(beat.voiceDirection).trim()
    if (performance && !/performance:/i.test(prompt)) {
      prompt = normalizePromptJoin(prompt, performance)
    }
    if (beat.beatDirection?.physicalRealism === true && !hasPhysicalRealismClause(prompt)) {
      const emptyCast =
        Array.isArray(beat.beatDirection?.castInFrame) &&
        beat.beatDirection.castInFrame.map((n) => n.trim()).filter(Boolean).length === 0
      prompt = normalizePromptJoin(prompt, resolveClipPhysicalRealismDirective({ emptyCast }))
    }
    if (
      !isPhotorealisticArtStyle(artStyleId) &&
      styleSuffix &&
      !tokenAlreadyInPrompt(styleSuffix.slice(0, 40), prompt)
    ) {
      prompt = normalizePromptJoin(prompt, styleSuffix)
    }
    return {
      prompt:
        beat.beatDirection?.policyCompliance === true
          ? applyBeatVideoPolicyCompliance(prompt, beat)
          : prompt,
      negativePrompt: videoNegatives(beat, styleNegative),
    }
  }

  if (beatDirectionOwnsVideoPrompt(beat)) {
    return compileOwnedBeatVideoPrompt(
      beat,
      sceneDirection,
      options,
      styleSuffix,
      styleNegative,
      steer
    )
  }

  const entry = findBundleEntryForBeat(beat, sceneDirection?.segmentPromptBundle)

  if (entry?.videoPrompt?.trim()) {
    let core = entry.videoPrompt.trim()
    const summary = entry.segmentDirectionSummary?.trim()
    if (summary && !isRedundantSummary(summary, core)) {
      core = normalizePromptJoin(summary, core)
    }
    const clauses = directionClauses(beat, core, options)
    if (clauses.length > 0) core = normalizePromptJoin(core, clauses.join('. '))
    core = withMotionWhenUnstated(beat, core)
    core = applySceneHints(core, beat, sceneDirection)
    return finishVideoPrompt({
      core,
      beat,
      steer,
      styleSuffix,
      styleNegative,
      spokenLine,
      continuity: incomingContinuityClause(options, beat),
      durationSeconds: options?.durationSeconds,
      omniMultiShot: options?.omniMultiShot,
      language: options?.language,
    })
  }

  const lead = leadForBeat(beat, options)
  const clauses = directionClauses(beat, lead, options)
  let core = clauses.length > 0 ? normalizePromptJoin(lead, clauses.join('. ')) : lead
  core = withMotionWhenUnstated(beat, core)
  core = applySceneHints(core, beat, sceneDirection)
  return finishVideoPrompt({
    core,
    beat,
    steer,
    styleSuffix,
    styleNegative,
    spokenLine,
    continuity: incomingContinuityClause(options, beat),
    durationSeconds: options?.durationSeconds,
    omniMultiShot: options?.omniMultiShot,
    language: options?.language,
  })
}

const CROSS_SHOT_CONTINUITY_PATTERNS: RegExp[] = [
  /\bIncoming continuity from [^.]+\.?\s*/gi,
  /\bsame people already in frame:\s*[^.]+\.?\s*/gi,
  /\bprops remain:\s*[^.]+\.?\s*/gi,
  /\bmatch eyeline from prior shot \([^)]+\)\.?\s*/gi,
  /\bShot continuity from preceding [^.]+\.?\s*/gi,
  /\bMaintain 180-degree axis:\s*[^.]+\.?\s*/gi,
  /\bConsistent scene lighting:\s*[^.]+\.?\s*/gi,
  /\bCarryover state:\s*[^.]+\.?\s*/gi,
  /\bEnvironment state:\s*[^.]+\.?\s*/gi,
]

/**
 * Strip cross-shot continuity clauses (`previousBeat` and `sceneState` carryover)
 * so two prompts for the same beat can be compared on that beat's own content alone.
 */
export function stripCrossShotContinuityClauses(prompt: string): string {
  let out = prompt.trim()
  if (!out) return ''
  for (const pattern of CROSS_SHOT_CONTINUITY_PATTERNS) {
    out = out.replace(pattern, ' ')
  }
  return out
    .replace(/\s*\.\s*\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .trim()
}

/**
 * True when two compiled video prompts differ only in cross-shot continuity
 * (`previousBeat` / `sceneState`) and have identical beat-own content.
 */
export function sameBeatOwnVideoPrompt(
  promptA: string | undefined | null,
  promptB: string | undefined | null
): boolean {
  const a = stripCrossShotContinuityClauses(promptA ?? '')
  const b = stripCrossShotContinuityClauses(promptB ?? '')
  return Boolean(a && b && a === b)
}

/**
 * Deterministic fingerprint of a single beat's own video-prompt inputs,
 * deliberately excluding cross-shot `previousBeat` and `sceneState` so
 * editing Shot 1 never invalidates the stored prompt keys of Shots 2..N.
 */
export function beatOwnVideoPromptFingerprint(
  beat: SceneBeat,
  options?: {
    excerpt?: string
    continuesSameLine?: boolean
    artStyleId?: string
    musicCue?: SceneMusicCue
  }
): string {
  return [
    `kind=${beat.kind ?? ''}`,
    `char=${(beat.character ?? '').trim()}`,
    `line=${(options?.excerpt ?? beat.line ?? '').trim()}`,
    `cont=${options?.continuesSameLine ? '1' : '0'}`,
    `voice=${(beat.voiceDirection ?? '').trim()}`,
    `action=${(beat.actionDescription ?? '').trim()}`,
    `dir=${beatDirectionFingerprint(beat.beatDirection)}`,
    `vp=${(beat.beatDirection?.videoPrompt ?? '').trim()}`,
    `style=${(options?.artStyleId ?? 'photorealistic').trim()}`,
    `cue=${(options?.musicCue?.intent ?? options?.musicCue?.description ?? '').trim()}`,
  ].join('|')
}

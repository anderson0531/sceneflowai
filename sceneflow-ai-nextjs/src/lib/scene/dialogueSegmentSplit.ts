/**
 * Dialogue timing + text splitting for Veo 3.1 segment boundaries.
 * Dialogue lip-sync clips are capped at ~10s effective; absolute Veo max is 12s.
 */
import { stripDirectionBracketsForTiming } from '@/lib/tts/textOptimizer'
import { snapToVeoDuration, allocateVeoSplitDurations } from '@/lib/scene/veoDuration'
import type { SceneBeat } from '@/lib/script/segmentTypes'

/** Effective max for on-screen dialogue in a single Omni 1.2 15s clip (~13s spoken + ~2s lead/reaction). */
export const VEO_DIALOGUE_CLIP_MAX_SEC = 13

/** Spoken dialogue budget before auto extension chain kicks in (initial 15s clip). */
export const VEO_DIALOGUE_EXTENSION_SPLIT_SEC = 12

/** Hard Omni 1.2 clip ceiling (action-only / narration backdrop / dialogue envelope). */
export const VEO_ABSOLUTE_CLIP_MAX_SEC = 15

/**
 * Benchmarked natural podcast pacing targets when rendering 10s clips (Google Flow UI cap,
 * FTV clips, or SceneFlow's current 10s default — NOT an inherent Avatar model limit, as
 * Vertex Omni non-FTV already supports 15s and scales to 30s via planHostAvatarDialogueSplits).
 * Calibrated from the Flow Avatar T1/T6 benchmark: <= 17 spoken words / <= 38 syllables
 * prevents subtle speech acceleration on technical terms and leaves natural breath room.
 */
export const AVATAR_10S_MAX_SPOKEN_WORDS = 17
export const AVATAR_10S_MAX_SYLLABLES = 38
export const AVATAR_10S_TARGET_SPOKEN_SEC = 8.5
export const TWO_HOST_10S_MAX_SPOKEN_WORDS = 18

export const SPOKEN_WORDS_PER_SECOND = 2.0

/** Natural broadcast podcast syllable rate (~4.5–4.6 syllables/sec unhurried cadence). */
export const SPOKEN_SYLLABLES_PER_SECOND = 4.6

/** Safety margin applied to spoken duration estimates (TTS + word-count). */
export const SPOKEN_DURATION_SAFETY_MARGIN = 1.15

/**
 * Expansion multipliers for Romance/Germanic/Indic/Arabic scripts that run longer
 * than equivalent English phrasing (prevents localized speech speed-up inside 10s clips).
 */
const LOCALE_DURATION_MULTIPLIER: Record<string, number> = {
  en: 1.0,
  es: 1.22,
  pt: 1.2,
  fr: 1.18,
  de: 1.25,
  it: 1.2,
  ar: 1.15,
  hi: 1.15,
}

/** Average spoken characters/second for non-space-delimited / syllabic scripts. */
const NON_LATIN_CHARS_PER_SECOND: Record<string, number> = {
  ja: 5.5,
  zh: 4.2,
  ko: 4.8,
  th: 11.0,
}

const DIGIT_SPOKEN_WORDS: Record<string, string> = {
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
}

function normalizeLocaleBase(language?: string): string {
  return (language || 'en').trim().toLowerCase().split(/[-_]/)[0] || 'en'
}

/**
 * Expand decimals ("1.3" -> "one point three"), alphanumeric tags ("4K" -> "four K",
 * "10s" -> "ten seconds"), short uppercase acronyms ("API" -> "A P I"), and hyphenated
 * compounds ("ten-second" -> "ten second") so spoken-length estimates reflect real vocal time.
 */
export function normalizeTextForSpokenTiming(text: string): string {
  let out = stripDirectionBracketsForTiming(text || '').trim()
  if (!out) return ''

  // Decimal numbers like 1.3 or 2.5 -> "one point three"
  out = out.replace(/\b(\d+)\.(\d+)\b/g, (_m, whole: string, frac: string) => {
    const wholeWords = whole
      .split('')
      .map((d) => DIGIT_SPOKEN_WORDS[d] ?? d)
      .join(' ')
    const fracWords = frac
      .split('')
      .map((d) => DIGIT_SPOKEN_WORDS[d] ?? d)
      .join(' ')
    return `${wholeWords} point ${fracWords}`
  })

  // Aspect ratios like 16:9 or 9:16 -> "16 by 9"
  out = out.replace(/\b(\d{1,2}):(\d{1,2})\b/g, '$1 by $2')

  // Duration shorthand like 10s, 30s -> "10 seconds"
  out = out.replace(/\b(\d+)s\b/g, '$1 seconds')

  // Resolution/scale tags like 4K, 2K, 8K -> "4 K"
  out = out.replace(/\b(\d+)([KMB])\b/g, '$1 $2')

  // Percentages and currency multipliers like 80%, $250K
  out = out.replace(/(\d+)%/g, '$1 percent')
  out = out.replace(/\$(\d[\d,]*)/g, '$1 dollars')

  // All-caps acronyms (2-5 letters, e.g., API, ROI, GPU, VLM, AI) -> letter-by-letter
  out = out.replace(/\b([A-Z]{2,5})\b/g, (acr) => acr.split('').join(' '))

  // Split hyphenated compounds ("ten-second", "multi-cam") into separate spoken words
  out = out.replace(/([a-zA-Z0-9])-([a-zA-Z0-9])/g, '$1 $2')

  return out.replace(/\s+/g, ' ').trim()
}

function countWordSyllables(rawWord: string): number {
  const clean = rawWord.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!clean) return 0
  if (clean.length <= 2) return 1
  if (/^\d+$/.test(clean)) {
    // Rough spoken syllable count for plain numbers (e.g. "10"->1, "30"->2, "2027"->4)
    return Math.max(1, Math.min(4, clean.length))
  }
  // Standard vowel-group English syllable heuristic
  const stripped = clean
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '')
    .replace(/^y/, '')
  const vowelGroups = stripped.match(/[aeiouy]{1,2}/g)
  let count = vowelGroups ? vowelGroups.length : 1
  // Words ending in consonant + "le" (e.g., "table", "simple") add a syllable
  if (/[^aeiouy]le$/.test(clean)) count += 1
  return Math.max(1, count)
}

/** Count approximate spoken syllables after expanding numbers, acronyms, and compounds. */
export function countSpokenSyllables(text: string): number {
  const normalized = normalizeTextForSpokenTiming(text)
  if (!normalized) return 0
  const words = normalized.split(/\s+/).filter(Boolean)
  return words.reduce((total, w) => total + countWordSyllables(w), 0)
}

export interface SpokenPacingMetrics {
  writtenWords: number
  spokenWords: number
  syllables: number
  estimatedSeconds: number
  /** True when spoken density exceeds the unhurried 10s Avatar/Reference ceiling (<= 17 words / <= 38 syllables). */
  exceedsAvatar10sBudget: boolean
}

export function estimateSpokenMetrics(
  text: string,
  language: string = 'en'
): SpokenPacingMetrics {
  const rawCleaned = stripDirectionBracketsForTiming(text || '').trim()
  if (!rawCleaned) {
    return {
      writtenWords: 0,
      spokenWords: 0,
      syllables: 0,
      estimatedSeconds: 0,
      exceedsAvatar10sBudget: false,
    }
  }

  const locale = normalizeLocaleBase(language)
  const writtenWords = rawCleaned.split(/\s+/).filter(Boolean).length

  // Non-Latin / non-space-delimited scripts (CJK, Thai): estimate via character rate
  const nonLatinCps = NON_LATIN_CHARS_PER_SECOND[locale]
  if (nonLatinCps) {
    const compactChars = rawCleaned.replace(/[\s.,!?;:()'"“”‘’—–-]/g, '').length
    const estimatedSeconds = Math.max(1, Math.round((compactChars / nonLatinCps) * 10) / 10)
    return {
      writtenWords,
      spokenWords: writtenWords,
      syllables: compactChars,
      estimatedSeconds,
      exceedsAvatar10sBudget: estimatedSeconds > AVATAR_10S_TARGET_SPOKEN_SEC,
    }
  }

  const normalized = normalizeTextForSpokenTiming(rawCleaned)
  const spokenTokens = normalized.split(/\s+/).filter(Boolean)
  const spokenWords = spokenTokens.length
  const syllables = spokenTokens.reduce((total, w) => total + countWordSyllables(w), 0)

  const localeMult = LOCALE_DURATION_MULTIPLIER[locale] ?? 1.0
  const wordSec = spokenWords / SPOKEN_WORDS_PER_SECOND
  const syllableSec = (syllables / SPOKEN_SYLLABLES_PER_SECOND) * localeMult
  const baseSec = Math.max(wordSec, syllableSec)
  const estimatedSeconds = Math.max(1, Math.round(baseSec * 10) / 10)

  const exceedsAvatar10sBudget =
    spokenWords > AVATAR_10S_MAX_SPOKEN_WORDS ||
    syllables * localeMult > AVATAR_10S_MAX_SYLLABLES ||
    estimatedSeconds > AVATAR_10S_TARGET_SPOKEN_SEC

  return {
    writtenWords,
    spokenWords,
    syllables,
    estimatedSeconds,
    exceedsAvatar10sBudget,
  }
}

export function applySpokenDurationMargin(seconds: number): number {
  if (seconds <= 0) return 0
  return Math.round(seconds * SPOKEN_DURATION_SAFETY_MARGIN * 10) / 10
}

export function estimateSpokenDurationSeconds(
  text: string,
  language: string = 'en'
): number {
  return estimateSpokenMetrics(text, language).estimatedSeconds
}

function getDialogueAudioEntriesForLanguage(
  scene: Record<string, unknown>,
  language: string
): Array<{ lineId?: string; dialogueIndex?: number; duration?: number }> {
  const da = scene.dialogueAudio
  if (!da) return []
  if (Array.isArray(da)) {
    return language === 'en' ? da : []
  }
  if (typeof da === 'object') {
    const arr = (da as Record<string, unknown>)[language]
    return Array.isArray(arr) ? arr : []
  }
  return []
}

function resolveDialogueIndexForBeat(
  beat: SceneBeat,
  scene: Record<string, unknown>
): number {
  const dialogue = Array.isArray(scene.dialogue) ? scene.dialogue : []
  if (beat.lineId?.trim()) {
    const idx = dialogue.findIndex(
      (entry: { lineId?: string }) => entry?.lineId === beat.lineId
    )
    if (idx >= 0) return idx
  }
  return -1
}

/**
 * Resolve spoken duration for a beat: prefer TTS duration for the active language,
 * then beat.durationSeconds, then word-count estimate.
 */
export function resolveBeatSpokenDuration(
  beat: SceneBeat,
  scene: Record<string, unknown>,
  language: string = 'en'
): number {
  const entries = getDialogueAudioEntriesForLanguage(scene, language)

  if (beat.lineId?.trim()) {
    const byLineId = entries.find((entry) => entry.lineId === beat.lineId)
    if (typeof byLineId?.duration === 'number' && byLineId.duration > 0) {
      return applySpokenDurationMargin(byLineId.duration)
    }
  }

  const dialogueIdx = resolveDialogueIndexForBeat(beat, scene)
  if (dialogueIdx >= 0) {
    const byIdx = entries.find((entry) => entry.dialogueIndex === dialogueIdx)
    if (typeof byIdx?.duration === 'number' && byIdx.duration > 0) {
      return applySpokenDurationMargin(byIdx.duration)
    }
  }

  if (beat.kind === 'narration') {
    const narrationAudio = scene.narrationAudio as
      | Record<string, { duration?: number }>
      | undefined
    const langNarration = narrationAudio?.[language]
    if (typeof langNarration?.duration === 'number' && langNarration.duration > 0) {
      return applySpokenDurationMargin(langNarration.duration)
    }
  }

  if (typeof beat.durationSeconds === 'number' && beat.durationSeconds > 0) {
    return applySpokenDurationMargin(beat.durationSeconds)
  }

  const line = beat.line?.trim() ?? ''
  return line ? applySpokenDurationMargin(estimateSpokenDurationSeconds(line, language)) : 0
}

function packUnitsIntoChunks(
  units: string[],
  maxSeconds: number,
  language: string = 'en'
): string[] {
  const chunks: string[] = []
  let current: string[] = []
  let currentDur = 0

  for (const unit of units) {
    const unitDur = estimateSpokenDurationSeconds(unit, language)
    if (currentDur + unitDur > maxSeconds && current.length > 0) {
      chunks.push(current.join(' ').trim())
      current = []
      currentDur = 0
    }
    current.push(unit)
    currentDur += unitDur
  }
  if (current.length > 0) {
    chunks.push(current.join(' ').trim())
  }
  return chunks.filter((c) => c.length > 0)
}

/**
 * Split spoken text into parts that each fit within maxSeconds using spoken-token
 * expansion + syllable/locale pacing estimates.
 */
export function splitSpokenTextAtBoundaries(
  text: string,
  maxSeconds: number,
  language: string = 'en'
): string[] {
  const cleaned = stripDirectionBracketsForTiming(text || '').trim()
  if (!cleaned) return ['']

  const totalSec = estimateSpokenDurationSeconds(cleaned, language)
  if (totalSec <= maxSeconds * SPOKEN_DURATION_SAFETY_MARGIN) return [cleaned]

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)

  if (sentences.length > 1) {
    const bySentence = packUnitsIntoChunks(sentences, maxSeconds, language)
    if (bySentence.every((p) => estimateSpokenDurationSeconds(p, language) <= maxSeconds * 1.15)) {
      return bySentence
    }
  }

  const clauses = cleaned
    .split(/(?<=[,;—–])\s*|\s+(?=and\s)/i)
    .map((c) => c.trim())
    .filter(Boolean)

  if (clauses.length > 1) {
    const byClause = packUnitsIntoChunks(clauses, maxSeconds, language)
    if (byClause.every((p) => estimateSpokenDurationSeconds(p, language) <= maxSeconds * 1.15)) {
      return byClause
    }
  }

  const words = cleaned.split(/\s+/).filter(Boolean)
  const targetParts = Math.max(2, Math.ceil(totalSec / maxSeconds))
  const wordsPerPart = Math.ceil(words.length / targetParts)
  const parts: string[] = []
  for (let i = 0; i < targetParts; i++) {
    const slice = words.slice(i * wordsPerPart, (i + 1) * wordsPerPart).join(' ')
    if (slice.trim()) parts.push(slice.trim())
  }
  return parts.length > 0 ? parts : [cleaned]
}

export function maxVeoDurationForSegment(hasDialogue: boolean): number {
  return hasDialogue ? VEO_DIALOGUE_CLIP_MAX_SEC : VEO_ABSOLUTE_CLIP_MAX_SEC
}

export interface DialogueSplitPart {
  excerpt: string
  estimatedSeconds: number
  veoDuration: number
  partIndex: number
  partCount: number
}

/**
 * Plan dialogue text splits + Veo-quantized durations for one spoken line.
 */
export function planDialogueLineSplits(
  fullText: string,
  maxSeconds: number = VEO_DIALOGUE_CLIP_MAX_SEC,
  language: string = 'en'
): DialogueSplitPart[] {
  const excerpts = splitSpokenTextAtBoundaries(fullText, maxSeconds, language)
  const spokenDurations = excerpts.map((ex) => estimateSpokenDurationSeconds(ex, language))
  const totalSpoken = spokenDurations.reduce((a, b) => a + b, 0)
  const veoDurations =
    excerpts.length === 1
      ? [snapToVeoDuration(Math.max(spokenDurations[0], 4))]
      : allocateVeoSplitDurations(totalSpoken, maxSeconds)

  return excerpts.map((excerpt, i) => ({
    excerpt,
    estimatedSeconds: spokenDurations[i] ?? maxSeconds,
    veoDuration: veoDurations[i] ?? snapToVeoDuration(maxSeconds),
    partIndex: i,
    partCount: excerpts.length,
  }))
}

/**
 * Plan natural podcast host dialogue splits calibrated to the active clip duration ceiling
 * (note: 10s is a Google Flow UI / FTV cap, NOT an Avatar use limit — Vertex Omni non-FTV
 * already supports 15s and upcoming releases scale to 30s):
 * - 10s clip: <= 17 spoken words / ~38 syllables (~8.0–8.5s spoken target, T1/T6 benchmark)
 * - 10s two-host banter: ~7.5s spoken target (~18 words split across turn-taking, T12)
 * - 15s / 30s API clips: scales cleanly without changing caller contracts.
 */
export function planHostAvatarDialogueSplits(
  fullText: string,
  options?: {
    clipDurationSec?: 10 | 15 | 30
    language?: string
    isTwoHostBanter?: boolean
  }
): DialogueSplitPart[] {
  const clipDurationSec = options?.clipDurationSec ?? 10
  const language = options?.language ?? 'en'
  const isTwoHostBanter = options?.isTwoHostBanter === true

  const spokenTargetSec =
    clipDurationSec === 30
      ? 26.5
      : clipDurationSec === 15
        ? 12.5
        : isTwoHostBanter
          ? 7.5
          : AVATAR_10S_TARGET_SPOKEN_SEC

  // For strict 10s Avatar/Reference pacing, evaluate directly against spokenTargetSec
  // (no extra 1.15 overhang so 20-word / 47-syllable tech lines like T6 split cleanly).
  const cleaned = stripDirectionBracketsForTiming(fullText || '').trim()
  if (!cleaned) return []

  const singleMetrics = estimateSpokenMetrics(cleaned, language)
  const fitsSingle10s =
    clipDurationSec === 10
      ? isTwoHostBanter
        ? singleMetrics.spokenWords <= TWO_HOST_10S_MAX_SPOKEN_WORDS &&
          singleMetrics.estimatedSeconds <= spokenTargetSec
        : !singleMetrics.exceedsAvatar10sBudget
      : singleMetrics.estimatedSeconds <= spokenTargetSec

  if (fitsSingle10s) {
    return [
      {
        excerpt: cleaned,
        estimatedSeconds: singleMetrics.estimatedSeconds,
        veoDuration:
          clipDurationSec === 30
            ? 30
            : Math.min(clipDurationSec, snapToVeoDuration(Math.max(singleMetrics.estimatedSeconds + 1.5, 6))),
        partIndex: 0,
        partCount: 1,
      },
    ]
  }

  // Pack tightly into unhurried chunks capped below spokenTargetSec
  const strictCap = clipDurationSec === 10 ? spokenTargetSec / SPOKEN_DURATION_SAFETY_MARGIN : spokenTargetSec
  const excerpts = splitSpokenTextAtBoundaries(cleaned, strictCap, language)
  return excerpts.map((excerpt, i) => {
    const est = estimateSpokenDurationSeconds(excerpt, language)
    return {
      excerpt,
      estimatedSeconds: est,
      veoDuration:
        clipDurationSec === 30
          ? 30
          : Math.min(clipDurationSec, snapToVeoDuration(Math.max(est + 1.5, 6))),
      partIndex: i,
      partCount: excerpts.length,
    }
  })
}

export function segmentHasDialogueAssignment(seg: {
  assigned_dialogue_indices?: number[]
}): boolean {
  return Array.isArray(seg.assigned_dialogue_indices) && seg.assigned_dialogue_indices.length > 0
}

export function segmentHasActionContent(seg: {
  action?: string | null
  actionPrompt?: string | null
  trigger_reason?: string
  video_prompt_elements?: { action?: string } | null
  segmentDirection?: { talentAction?: string } | null
}): boolean {
  const action =
    seg.action?.trim() ||
    seg.actionPrompt?.trim() ||
    seg.video_prompt_elements?.action?.trim() ||
    seg.segmentDirection?.talentAction?.trim() ||
    ''
  return action.length > 0
}

export function outputSegmentHasContent(seg: {
  dialogueLineIds?: string[]
  dialogueLines?: unknown[]
  action?: string | null
  actionPrompt?: string | null
  triggerReason?: string
  segmentDirection?: { talentAction?: string } | null
}): boolean {
  const hasDialogue =
    (Array.isArray(seg.dialogueLineIds) && seg.dialogueLineIds.length > 0) ||
    (Array.isArray(seg.dialogueLines) && seg.dialogueLines.length > 0)
  if (hasDialogue) return true
  return segmentHasActionContent({
    action: seg.action,
    actionPrompt: seg.actionPrompt,
    segmentDirection: seg.segmentDirection,
  })
}

const MIN_PHASE1_ACTION_CHARS = 12

/** Visible action / keyframe text on a Phase 1 LLM direction row (not trigger_reason alone). */
export function phase1RawDirectionHasContent(dir: {
  assigned_dialogue_indices?: unknown
  dialogue_indices?: unknown
  veoTimelineContinuation?: boolean
  talent_action?: string
  keyframe_start_description?: string
  keyframe_end_description?: string
  start_frame_description?: string
  end_frame_description?: string
}): boolean {
  const idxs = dir.assigned_dialogue_indices ?? dir.dialogue_indices
  if (Array.isArray(idxs) && idxs.length > 0) return true
  if (dir.veoTimelineContinuation === true) return true
  const fields = [
    dir.talent_action,
    dir.keyframe_start_description,
    dir.keyframe_end_description,
    dir.start_frame_description,
    dir.end_frame_description,
  ]
  return fields.some((f) => typeof f === 'string' && f.trim().length >= MIN_PHASE1_ACTION_CHARS)
}

export function prunePhase1RawDirections<T extends { sequence?: number }>(directions: T[]): T[] {
  const filtered = directions.filter((d) => phase1RawDirectionHasContent(d as Parameters<typeof phase1RawDirectionHasContent>[0]))
  return filtered.map((d, i) => ({ ...d, sequence: i + 1 }))
}

export type FtvMotionDirectionFields = {
  segmentDirectionSummary?: string
  talentAction?: string
  keyframeStartDescription?: string
  keyframeEndDescription?: string
  startFrameDescription?: string
  endFrameDescription?: string
}

/** Segment-specific motion prompt for F2V — never scene-wide director notes. */
export function composeFtvMotionFromDirection(dir: FtvMotionDirectionFields): string {
  const summary = dir.segmentDirectionSummary?.trim() || dir.talentAction?.trim() || ''
  if (summary) return summary

  const start = (
    dir.keyframeStartDescription ||
    dir.startFrameDescription ||
    ''
  ).trim()
  const end = (
    dir.keyframeEndDescription ||
    dir.endFrameDescription ||
    ''
  ).trim()

  if (start && end) {
    const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s)
    return (
      `Animate from the start keyframe to the end keyframe. Opening: ${clip(start, 140)} ` +
      `Closing: ${clip(end, 140)}`
    )
  }
  return start || end
}

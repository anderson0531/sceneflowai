/**
 * Frame-to-video (FTV / F2V) prompt narrowing for Veo.
 *
 * Start/end images already fix appearance, wardrobe, and environment; rich text
 * duplicates or contradicts pixels and increases false-positive safety filters.
 */

import type { SceneSegment } from '@/components/vision/scene-production/types'
import { formatPerformanceClause, parsePerformanceCue } from '@/lib/scene/performanceCues'

/**
 * Prompt compilation strategy for Start-Frame-Only Image-to-Video (`I2V`) clips:
 * - `'presenter_lock'`: Minimal Presenter / Headshot Lock — locks static studio camera &
 *   existing Start Frame objects, strips unseen prop/blocking/mood prose, and preserves only
 *   spoken dialogue + Acoustic Voice DNA.
 * - `'directed'`: Full Directed Action — preserves directed blocking, camera motion, and
 *   action progression while still neutralizing leaked REF/scene-direction blocks.
 */
export type I2VPromptMode = 'presenter_lock' | 'directed'

export const PRESENTER_LOCK_I2V_DIALOGUE_HEADER =
  'Static locked-off studio camera, single uninterrupted take with zero camera cuts, zero zoom, and zero pan. Preserve the exact Start Frame setting, lighting, wardrobe, and existing objects—do not introduce any new objects or props into the frame. The seated subject remains facing the camera lens with subtle natural head nods, authentic micro-expressions, and restrained hand gestures while speaking.'

export const PRESENTER_LOCK_I2V_SILENT_HEADER =
  'Static locked-off studio camera, single uninterrupted take with zero camera cuts, zero zoom, and zero pan. Preserve the exact Start Frame setting, lighting, wardrobe, and existing objects—do not introduce any new objects or props into the frame. Subtle natural breathing, steady eye contact, and authentic micro-expressions only; mouths remain closed with no spoken dialogue.'

/**
 * Normalize ellipsis and repeated-dot patterns before sending text to Vertex Veo.
 *
 * Ellipsis (`...`), unicode …, and runs like `..` are ordinary in prose but occasionally
 * correlate with false positives when layered safety / input guardrails use broad regexes
 * or treat punctuation-heavy spans as anomalous (e.g. Model Armor–style input inspection).
 * Two-dot ellipsis (`..`) is rewritten as a comma pause so we never emit a stray `.` before
 * the next word (e.g. `more like.. a` → `more like, a`), which reads cleaner and avoids odd punctuation runs.
 */
export function normalizeVeoSuspiciousPunctuation(text: string): string {
  if (!text.trim()) return ''
  let s = text.replace(/\r\n/g, '\n')
  s = s.replace(/\u2026/g, '. ')
  s = s.replace(/\.{3,}/g, '. ')
  s = s.replace(/\.{2}/g, ', ')
  s = s.replace(/\s*,\s*,/g, ', ')
  s = s.replace(/ {2,}/g, ' ')
  s = s.replace(/\s+\./g, '.')
  return s.trim()
}

/** Section heading patterns (first line of a chunk) — drop entire block. */
const FTV_DROP_HEADING_REGEX =
  /^(#{1,6}\s*)?(?:\*\*)?\s*(scene(?:\s+direction)?|visual(?:\s+description|\s+style)?|character(?:\s+description)?|environment|set(?:ting)?|location|wardrobe|costume|props?|keyframe|background|palette|lighting(?:\s+mood)?)\b/i

/** Paragraph starts that usually introduce blocking/set copy (not motion). */
const FTV_DROP_PARAGRAPH_START_REGEX =
  /^(?:#{1,6}\s*)?(?:scene|visual|character|environment|set |location|wardrobe|interior|exterior)\b/i

const SEGMENT_BEAT_LINE = /^\s*segment beat\s+\d+[^\n]*$/i

export function stripFtvSegmentBeatLines(text: string): string {
  return text
    .split('\n')
    .filter((line) => !SEGMENT_BEAT_LINE.test(line.trim()))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Split on --- or === divider lines; drop chunks whose opening line matches drop headings.
 */
export function stripFtvDelimitedSections(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').trim()
  if (!normalized) return ''

  const blocks = normalized.split(/\n(?:-{3,}|={3,})\s*\n/)
  const kept = blocks
    .map((b) => b.trim())
    .filter((b) => {
      if (!b) return false
      const firstLine = b.split('\n')[0]?.trim() ?? ''
      return !FTV_DROP_HEADING_REGEX.test(firstLine.replace(/^#{1,6}\s*/, ''))
    })

  return kept.join('\n\n').trim()
}

/**
 * Drop paragraph blocks (double-newline separated) that open with set/scene/visual labels.
 */
export function stripFtvLabeledParagraphs(raw: string): string {
  const paras = raw.split(/\n\n+/).map((p) => p.trim()).filter(Boolean)
  const kept = paras.filter((p) => {
    const head = (p.split('\n')[0] ?? '').trim()
    if (SEGMENT_BEAT_LINE.test(head)) return false
    if (FTV_DROP_PARAGRAPH_START_REGEX.test(head)) return false
    return true
  })
  return kept.join('\n\n').trim()
}

/** Prefer canonical bundle F2V line; strip delimiter sections + noise. */
export function narrowPromptForFtvFrameLock(raw: string): string {
  let s = stripFtvDelimitedSections(raw)
  s = stripFtvLabeledParagraphs(s)
  s = stripFtvSegmentBeatLines(s)
  return normalizeVeoSuspiciousPunctuation(s.trim())
}

/**
 * Replace named-speaker boilerplate so dialogue stays without repeating identity copy.
 */
export function neutralizeFtvGuidePrompt(guide: string): string {
  let g = guide.replace(/\r\n/g, '\n').trim()
  if (!g) return ''

  g = g.replace(
    /^([^\n]*?\bspeaks the following line\b)(\s*\([^)]+\))?\s*:/gim,
    (_match, prefix: string, deliveryPart?: string) => {
      const deliveryHint = deliveryPart?.trim() ? ` ${deliveryPart.trim()}` : ''
      return `Deliver with natural lip sync${deliveryHint}:`
    }
  )
  g = g.replace(/(?:^|\n)\[Scene Direction\][\s\S]*?(?=\n\[|$)/gi, '\n')
  g = stripFtvDelimitedSections(g)
  g = stripFtvLabeledParagraphs(g)

  return normalizeVeoSuspiciousPunctuation(g.trim())
}

/** Short native-audio hint — avoids long policy-sensitive wording. */
export const FTV_MINIMAL_NATIVE_AUDIO_HINT =
  'Synchronized dialogue for the quoted speech; subtle room tone only.'

/** One-line hint when FTV has no spoken line (silent interpolation). */
export const FTV_SILENT_MOTION_HINT =
  'Subtle motion between keyframes to match the end pose; static camera.'

export function buildFtvSilentMotionHint(
  cameraMovement?: string | null,
  promptText?: string | null
): string {
  const combined = `${cameraMovement || ''} ${promptText || ''}`.toLowerCase()
  const hasDynamicCamera =
    /\b(dolly|push[- ]?in|pull[- ]?back|pull[- ]?out|pan|tilt|track|tracking|crane|orbit|arc|boom|zoom|handheld|drift|sweep|glide)\b/.test(
      combined
    ) && !/^\s*(?:static|locked[- ]?off|fixed)\s*$/i.test(cameraMovement || '')
  if (hasDynamicCamera) {
    return 'Subtle motion between keyframes to match the end pose with smooth camera movement.'
  }
  return FTV_SILENT_MOTION_HINT
}

function escapeDialogueForDoubleQuotes(line: string): string {
  return line.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

/**
 * Extract trailing perform cue: `Name speaks, "dialogue"` (straight or curly quotes).
 * Returns the last match when multiple appear (blocking prose often precedes dialogue).
 */
export function extractSpeaksQuotedPerformCue(text: string): string | null {
  const n = text.replace(/\r\n/g, '\n').replace(/[""]/g, '"').replace(/['']/g, "'")
  const re =
    /\b([A-Z][a-zA-Z0-9]*(?:\s+[A-Z][a-zA-Z0-9]*)*)\s+speaks,\s*"((?:[^"\\]|\\.)*)"/g
  let m: RegExpExecArray | null
  let last: string | null = null
  while ((m = re.exec(n)) !== null) {
    const name = m[1].trim()
    const line = normalizeVeoSuspiciousPunctuation(m[2].trim().replace(/\s+/g, ' '))
    last = `${name} speaks, "${escapeDialogueForDoubleQuotes(line)}"`
  }
  return last
}

/**
 * Prefer dialogue-only text for FTV: frames encode blocking; only lipsync/audio cue stays.
 */
export function buildMinimalFtvPerformPrompt(
  segment: SceneSegment,
  narrowedFallbackText: string
): string | null {
  const dls = segment.dialogueLines
  if (Array.isArray(dls) && dls.length > 0) {
    const parts = dls
      .filter((d) => d?.line?.trim())
      .map((d) => {
        const name = (d.character || 'Speaker').trim()
        const parsed = parsePerformanceCue(d.line.trim())
        const spoken = parsed.spokenText.replace(/^["'\u201c\u201d]+|["'\u201c\u201d]+$/g, '')
        const raw = normalizeVeoSuspiciousPunctuation(spoken)
        const delivery = parsed.deliveryProse ? ` Delivery: ${parsed.deliveryProse}.` : ''
        const performance = formatPerformanceClause(d.voiceDirection)
        return `${name} speaks, "${escapeDialogueForDoubleQuotes(raw)}".${delivery}${performance}`
      })
    if (parts.length > 0) return normalizeVeoSuspiciousPunctuation(parts.join('\n'))
  }

  return extractSpeaksQuotedPerformCue(narrowedFallbackText)
}

export interface CompileFtvTransitionPromptOptions {
  /** True when both startFrame and endFrame are attached (FTV). False for start-frame-only (I2V). Defaults to true. */
  hasEndFrame?: boolean
}

/**
 * Compile a Frame-mode (FTV / I2V) transition prompt that preserves physical transition
 * motion, emotional/facial performance, camera movement, and spoken dialogue while
 * stripping Reference-mode static setup blocks (`0s–2s` start holds, `Shot`/`Angle`/`Props`,
 * cast/prop negative inventories, cross-shot REF recaps, and static lighting/style suffixes).
 */
export function compileFtvTransitionPrompt(
  raw: string,
  options?: CompileFtvTransitionPromptOptions
): string {
  if (!raw?.trim()) return ''
  const hasEndFrame = options?.hasEndFrame !== false
  let narrowed = narrowPromptForFtvFrameLock(raw)
  // Drop static 0s–2s start-frame hold and REF-only static metadata / inventory clauses
  narrowed = narrowed
    .replace(
      /\s*\b0s[–-]2s\s*\(Start frame\):\s*[\s\S]*?(?=\s+(?:\d+s[–-]\d+s\s*\([^)]+\)|Smooth continuous motion|Continuous motion|Coverage|Lens|Space|Shot|Angle|Camera|Blocking|Emotion|Gaze|Prop interaction|Props|Lighting|End on|Arrive naturally|Sound|Only these people|No people in frame):|$)/gi,
      ''
    )
    .replace(
      /\b2s[–-]\d+s\s*\((?:Action|Dialogue[^)]*)\):\s*/gi,
      hasEndFrame
        ? 'Smooth continuous motion from start frame to end frame: '
        : 'Smooth continuous motion from the start frame: '
    )
    .replace(/\b\d+s[–-]\d+s\s*\(Action progression\):\s*/gi, '')
    .replace(
      /\b\d+s[–-]\d+s\s*\((?:End frame|Silent reaction|Reaction & Settle)\):\s*(?:End on:\s*)?/gi,
      hasEndFrame
        ? 'Arrive naturally at the end frame: '
        : 'Settle naturally into the closing state: '
    )
    .replace(
      /\b(?:Coverage|Lens|Space|Shot|Angle|Gaze|Prop\s+interaction|Key\s+props?|Props?\s+in\s+scene|Props?|Background\s+objects?|Set\s+dressing|Lighting):\s*[^.!?]+[.!?]\s*/gi,
      ''
    )
    .replace(
      /\s*\bBlocking:\s*[\s\S]*?(?=\s+(?:Emotion|Gaze|Prop interaction|Props|Lighting|\d+s[–-]\d+s\s*\([^)]+\)|Smoothly reach|Arrive naturally|End on|Sound|Only these people|No people in frame|Only these objects):|$)/gi,
      ''
    )
    .replace(
      /\s*\bOnly these people are visible:[^.]+\.(?:\s*No other people[^.]*\.)?/gi,
      ''
    )
    .replace(/\s*\bNo people in frame\.?/gi, '')
    .replace(
      /\s*\bOnly these objects:[^.]+\.(?:\s*Do not add other objects\.?)?/gi,
      ''
    )
    .replace(/\s*\bDo not add objects\.?/gi, '')
    .replace(/\s*\bIncoming continuity from [^.]+\.?/gi, '')
    .replace(/\s*\bsame people already in frame:\s*[^.]+\.?/gi, '')
    .replace(/\s*\bprops remain:\s*[^.]+\.?/gi, '')
    .replace(/\s*\bmatch eyeline from prior shot \([^)]+\)\.?/gi, '')
    .replace(/\s*\bConsistent scene lighting:\s*[^.]+\.?/gi, '')
    .replace(/\s*\bCarryover state:\s*[^.]+\.?/gi, '')
    .replace(/\s*\bEnvironment state:\s*[^.]+\.?/gi, '')
    .replace(
      /\s*\bphotorealistic,\s*cinematic motion,\s*professional cinematography,\s*natural lighting,\s*(?:shallow|deep) depth of field\.?/gi,
      ''
    )
    .replace(
      /\bHold the 0s[–-]2s start state before initiating the 2s[–-]\d+s progression,\s*and settle cleanly into the \d+s[–-]\d+s end frame without inventing unstated events or extra cuts\b/gi,
      hasEndFrame
        ? 'Transition smoothly and continuously across the full shot duration from start frame to end frame with natural weight and expression, without holding the opening pose or jumping at the end'
        : 'Animate smoothly and continuously out of the start frame with natural weight and expression while preserving framing, identity, and lighting'
    )
    .replace(/\s*\.\s*\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[.\s]+/, '')
    .trim()

  const performCue = extractSpeaksQuotedPerformCue(raw)
  if (!narrowed) {
    return performCue ?? ''
  }
  if (performCue && !narrowed.includes(performCue) && !/\bspeaks,\s*"/i.test(narrowed)) {
    return normalizeVeoSuspiciousPunctuation(`${narrowed} ${performCue}`.trim())
  }
  return normalizeVeoSuspiciousPunctuation(narrowed)
}

/**
 * Strip leaked unseen-object / static set-dressing clauses that frequently trigger object
 * hallucinations in Start-Frame-Only `I2V` generations while keeping directed action intact.
 */
export function stripI2VUnseenObjectClutter(raw: string): string {
  if (!raw?.trim()) return ''
  let s = raw.replace(/\r\n/g, '\n')
  s = s.replace(/\n?\[Scene Direction\][\s\S]*?(?=\n\[|$)/gi, '\n')
  s = s.replace(
    /\b(?:Key\s+props?|Props?\s+in\s+scene|Background\s+objects?|Set\s+dressing|Objects?\s+visible|Environment\s+details?):\s*[^\n.!?]+[.!?]?\s*/gi,
    ''
  )
  s = stripFtvDelimitedSections(s)
  s = stripFtvLabeledParagraphs(s)
  return normalizeVeoSuspiciousPunctuation(s.replace(/\n{3,}/g, '\n\n').trim())
}

/**
 * Extract all spoken dialogue perform cues (with optional Delivery / Voice direction clauses)
 * from a segment prompt or guide prompt for Minimal Presenter Lock `I2V`.
 */
export function extractSpokenDialogueCuesForPresenter(text?: string | null): string[] {
  if (!text?.trim()) return []
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")

  const cues: string[] = []
  const seenNormalizedLines = new Set<string>()

  const pushCue = (speaker: string, spoken: string, trailing?: string) => {
    const cleanSpoken = normalizeVeoSuspiciousPunctuation(spoken.trim().replace(/\s+/g, ' '))
    if (!cleanSpoken) return
    const dedupeKey = cleanSpoken.toLowerCase()
    if (seenNormalizedLines.has(dedupeKey)) return
    seenNormalizedLines.add(dedupeKey)
    const cleanSpeaker = speaker.trim() || 'Speaker'
    const cleanTrailing = trailing?.trim() ? ` ${normalizeVeoSuspiciousPunctuation(trailing.trim())}` : ''
    cues.push(`${cleanSpeaker} speaks, "${escapeDialogueForDoubleQuotes(cleanSpoken)}".${cleanTrailing}`)
  }

  // Pattern 1: `Name speaks, "..."` (+ optional Delivery: ... / Voice direction: ...)
  const speaksRe =
    /\b([A-Z][a-zA-Z0-9'-]*(?:\s+[A-Z][a-zA-Z0-9'-]*){0,3})\s+(?:speaks(?:\s+(?:naturally|with\s+natural\s+lip\s+sync))?|says)\s*,?\s*(?::\s*)?(?:"((?:[^"\\]|\\.)+)"|'((?:[^'\\]|\\.)+)')\.?((?:\s+(?:Delivery|Voice direction):\s*[^.\n]+\.?)*)/g
  let m: RegExpExecArray | null
  while ((m = speaksRe.exec(normalized)) !== null) {
    pushCue(m[1], m[2] ?? m[3] ?? '', m[4])
  }

  // Pattern 2: `Name speaks the following line (tone): "..."` or `Deliver with natural lip sync: "..."`
  const guideLineRe =
    /(?:^|\n)\s*([A-Z][a-zA-Z0-9'-]*(?:\s+[A-Z][a-zA-Z0-9'-]*){0,3})?\s*(?:speaks the following line|Deliver with natural lip sync|The only spoken line is)(?:\s*\(([^)]+)\))?\s*:\s*(?:"((?:[^"\\]|\\.)+)"|'((?:[^'\\]|\\.)+)')/gi
  while ((m = guideLineRe.exec(normalized)) !== null) {
    const speaker = (m[1] || 'Subject').trim()
    const tone = m[2]?.trim() ? `Delivery: ${m[2].trim()}.` : undefined
    pushCue(speaker, m[3] ?? m[4] ?? '', tone)
  }

  return cues
}

/**
 * Compile a Minimal Presenter Lock prompt for Start-Frame-Only `I2V` (podcast host / headshot).
 * Strips all unseen object, prop, wardrobe, blocking, and dynamic camera prose—sending ONLY
 * the locked-tripod frame-preservation lock + extracted spoken dialogue cues (or silent lock).
 */
export function compileMinimalPresenterI2VPrompt(
  raw: string,
  options?: { guidePrompt?: string | null }
): string {
  const fromPrompt = extractSpokenDialogueCuesForPresenter(raw)
  const fromGuide =
    fromPrompt.length > 0 ? [] : extractSpokenDialogueCuesForPresenter(options?.guidePrompt)
  const dialogueCues = [...fromPrompt, ...fromGuide]

  if (dialogueCues.length > 0) {
    return normalizeVeoSuspiciousPunctuation(
      `${PRESENTER_LOCK_I2V_DIALOGUE_HEADER}\n\n${dialogueCues.join('\n')}`
    )
  }

  return PRESENTER_LOCK_I2V_SILENT_HEADER
}

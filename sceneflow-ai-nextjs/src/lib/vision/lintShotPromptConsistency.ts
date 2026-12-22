/**
 * Pre-Flight Prompt Consistency & Physics Linter
 *
 * Deterministic (<5ms) validation & optional auto-repair for Still and 10s Video Clip prompts
 * prior to spending generation credits. Catches the most common self-imposed prompt defects:
 * 1. Object state-transition paradoxes (e.g., "picks up the open jar, then opens the jar").
 * 2. Prop inclusion vs. exclusion contradictions ("props remain: X" + "Only these objects: Y").
 * 3. Identical Start/End frame timestamps in 10s clips (causes stalled or snap-back motion).
 * 4. Action overload in 10s clips (>3 chained sequential actions causing physics/morphing decay).
 * 5. Multi-character pronoun corruption ("The subject's ... The subject's ..." in two-shots).
 * 6. Celebrity / movie-star casting buzzwords that trigger Google Prominent People RAI blocks.
 */

export type PromptConsistencyIssueCode =
  | 'state_transition_paradox'
  | 'prop_exclusion_contradiction'
  | 'identical_start_end_frame'
  | 'ten_second_action_overload'
  | 'multi_subject_pronoun_corruption'
  | 'celebrity_casting_buzzword'
  | 'still_temporal_sequence'
  | 'missing_single_shot_lock'
  | 'missing_post_speech_closure'
  | 'open_ended_action_verb'
  | 'temporal_vacuum_risk'
  | 'unbounded_camera_motion'

export interface PromptConsistencyIssue {
  code: PromptConsistencyIssueCode
  severity: 'error' | 'warning'
  message: string
  matchedText?: string
  suggestedFix: string
}

export interface PromptConsistencyLintResult {
  ok: boolean
  issues: PromptConsistencyIssue[]
  /** Automatically sanitized version of the prompt when safe deterministic fixes apply. */
  sanitizedPrompt: string
  changed: boolean
}

const STATE_PARADOX_RULES: Array<{
  id: string
  regex: RegExp
  description: string
  fix: (prompt: string) => string
}> = [
  {
    id: 'open-then-open',
    regex:
      /\b(?:an?|the)\s+(?:already\s+)?open(?:ed)?\s+([a-z][a-z\s]{1,24}?)\b[\s\S]{0,120}\b(?:opens?|unscrews?|uncaps?|unlatches?)\s+(?:the\s+\1|it)\b/i,
    description: 'Object is described as already open before the action opens it.',
    fix: (p) =>
      p.replace(
        /\b((?:an?|the)\s+)(?:already\s+)?open(?:ed)?\s+([a-z][a-z\s]{1,24}?\b[\s\S]{0,120}\b(?:opens?|unscrews?|uncaps?|unlatches?)\s+(?:the\s+\2|it)\b)/i,
        '$1closed $2'
      ),
  },
  {
    id: 'closed-then-close',
    regex:
      /\b(?:an?|the)\s+(?:already\s+)?closed\s+([a-z][a-z\s]{1,24}?)\b[\s\S]{0,120}\b(?:closes?|shuts?|slams?\s+shut)\s+(?:the\s+\1|it)\b/i,
    description: 'Object is described as already closed before the action closes it.',
    fix: (p) =>
      p.replace(
        /\b((?:an?|the)\s+)(?:already\s+)?closed\s+([a-z][a-z\s]{1,24}?\b[\s\S]{0,120}\b(?:closes?|shuts?|slams?\s+shut)\s+(?:the\s+\2|it)\b)/i,
        '$1open $2'
      ),
  },
  {
    id: 'holding-then-picks-up',
    regex:
      /\b(?:already\s+)?holding\s+(?:an?|the)\s+([a-z][a-z\s]{1,24}?)\b[\s\S]{0,120}\bpicks?\s+up\s+(?:the\s+\1|it)\b/i,
    description: 'Subject is already holding the object before picking it up.',
    fix: (p) =>
      p.replace(
        /\b(?:already\s+)?holding\s+((?:an?|the)\s+[a-z][a-z\s]{1,24}?\b[\s\S]{0,120}\bpicks?\s+up\b)/i,
        'reaching toward $1'
      ),
  },
  {
    id: 'standing-then-stands-up',
    regex:
      /\b(?:already\s+)?standing\b[^.!?]{0,80}\b(?:stands?\s+up|rises?\s+to\s+(?:his|her|their)\s+feet)\b/i,
    description: 'Subject is already standing before standing up.',
    fix: (p) =>
      p.replace(
        /\b(?:already\s+)?standing\b([^.!?]{0,80}\b(?:stands?\s+up|rises?\s+to\s+(?:his|her|their)\s+feet)\b)/i,
        'seated$1'
      ),
  },
]

const CELEBRITY_CASTING_BUZZWORD_RE =
  /\b(?:hollywood\s+(?:star|actor|actress|leading\s+(?:man|lady))|movie\s+star\s+(?:looks?|face|charisma)|celebrity\s+(?:looks?|likeness|vibe)|a-list\s+(?:actor|actress|star)|looks?\s+like\s+[A-Z][a-z]+\s+[A-Z][a-z]+)\b/gi

const OPEN_ENDED_IMPROV_VERB_RE =
  /\b(?:looks?\s+around|various\s+gestures?|interacts?\s+with\s+(?:things|objects|the\s+room|surroundings)|continues?\s+(?:talking|moving|speaking)|moves?\s+about|reacts?\s+naturally|gestures?\s+expressively)\b/i

const DYNAMIC_CAMERA_DIRECTIVE_RE =
  /\bCamera:\s*([^.!?]+)(?=[.!?]|$)/i

const CAMERA_MOTION_ACTIVE_RE =
  /\b(?:dolly|push[- ]?in|pull[- ]?back|track(?:ing|s)?|orbit|pan(?:ning|s)?|tilt(?:ing|s)?|crane|zoom|handheld\s+follow|steadicam|arc(?:ing|s)?)\b/i

const CAMERA_PACE_SETTLE_RE =
  /\b(?:slow|steady|gentle|smooth|gradual|decelerat|settl|easing|subtle|locked[- ]?off|static)\b/i

export function lintShotPromptConsistency(input: {
  prompt: string
  assetKind: 'still' | 'clip'
  durationSec?: number
  omniMultiShot?: boolean
  hasDialogue?: boolean
}): PromptConsistencyLintResult {
  const original = (input.prompt || '').trim()
  if (!original) {
    return { ok: true, issues: [], sanitizedPrompt: original, changed: false }
  }

  const issues: PromptConsistencyIssue[] = []
  let sanitized = original

  // 1. Object / posture state-transition paradoxes
  for (const rule of STATE_PARADOX_RULES) {
    const match = sanitized.match(rule.regex)
    if (match) {
      issues.push({
        code: 'state_transition_paradox',
        severity: 'error',
        message: rule.description,
        matchedText: match[0].slice(0, 120),
        suggestedFix: 'Align the opening state with the physical transition so the action does not contradict the starting pose.',
      })
      sanitized = rule.fix(sanitized)
    }
  }

  // 2. Prop inclusion ("props remain: X") contradicting strict exclusion ("Only these objects: Y")
  const remainMatch = sanitized.match(/\bprops remain:\s*([^.]+)\./i)
  const onlyObjectsMatch = sanitized.match(/\bOnly these objects:\s*([^.]+)\./i)
  if (remainMatch?.[1] && onlyObjectsMatch?.[1]) {
    const remainProps = remainMatch[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const allowedSet = new Set(
      onlyObjectsMatch[1]
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    )
    const conflicting = remainProps.filter((p) => !allowedSet.has(p.toLowerCase()))
    if (conflicting.length > 0) {
      issues.push({
        code: 'prop_exclusion_contradiction',
        severity: 'error',
        message: `Incoming continuity keeps "${conflicting.join(', ')}" while fidelity close restricts objects to "${onlyObjectsMatch[1].trim()}".`,
        matchedText: remainMatch[0],
        suggestedFix: 'Intersect incoming props with the current beat keyProps so continuity never contradicts object guardrails.',
      })
      const kept = remainProps.filter((p) => allowedSet.has(p.toLowerCase()))
      sanitized =
        kept.length > 0
          ? sanitized.replace(remainMatch[0], `props remain: ${kept.join(', ')}.`)
          : sanitized.replace(remainMatch[0], '')
    }
  }

  // 3. Identical Start frame and End frame on timed clips (10s / 12s / 15s)
  if (input.assetKind === 'clip') {
    const startMatch = sanitized.match(/\b0s[–-]2s\s*\(Start frame\):\s*([^.]+)\./i)
    const endMatch = sanitized.match(/\b\d+s[–-]\d+s\s*\(End frame\):\s*(?:End on:\s*)?([^.]+)\./i)
    if (
      startMatch?.[1] &&
      endMatch?.[1] &&
      startMatch[1].trim().toLowerCase() === endMatch[1].trim().toLowerCase()
    ) {
      issues.push({
        code: 'identical_start_end_frame',
        severity: 'error',
        message: 'Start frame (0s–2s) and End frame describe the exact same frozen instant, causing clip freeze or snap-back.',
        matchedText: endMatch[0],
        suggestedFix: 'Remove the duplicated End frame clause or specify the distinct resting state after the primary action completes.',
      })
      sanitized = sanitized.replace(endMatch[0], '')
    }

    // 4. Action overload in clip (>3 chained temporal transitions)
    const chainMarkers = sanitized.match(/\b(?:and then|then\s+(?:he|she|they|it|person)|next,|afterward[s]?,|finally,)\b/gi)
    if ((chainMarkers?.length ?? 0) >= 3) {
      issues.push({
        code: 'ten_second_action_overload',
        severity: 'warning',
        message: `Clip chains ${chainMarkers!.length + 1} sequential actions, which degrades physics permanence and increases hallucinations.`,
        suggestedFix: 'Focus the clip on 1 primary physical action + 1 continuous camera movement + subtle ambient motion.',
      })
    }

    // 5. Multi-character pronoun corruption ("The subject's" appearing mid-sentence with person [2]+)
    if (/\bperson\s*\[[2-9]\]/i.test(sanitized) && /\bthe subject's\b/i.test(sanitized)) {
      issues.push({
        code: 'multi_subject_pronoun_corruption',
        severity: 'error',
        message: 'Two-shot prompt contains generic "the subject\'s" pronoun replacement alongside person [2], obscuring who performs each action.',
        suggestedFix: 'Preserve character-specific pronouns (his/her) or explicit person [1]/person [2] tokens in multi-character shots.',
      })
    }

    // 5b. Open-ended improv verbs that invite Omni to hallucinate invented actions
    const openVerbMatch = sanitized.match(OPEN_ENDED_IMPROV_VERB_RE)
    if (openVerbMatch) {
      issues.push({
        code: 'open_ended_action_verb',
        severity: 'warning',
        message: `Prompt uses vague improv-inviting phrase ("${openVerbMatch[0]}"), which increases model action hallucinations.`,
        matchedText: openVerbMatch[0],
        suggestedFix: 'Replace vague verbs with concrete micro-choreography (specific gaze target, hand contact, posture, and breath).',
      })
    }

    const durationSec = input.durationSec ?? 10
    const isExtendedClip = durationSec > 10
    const hasSpokenDialogue =
      input.hasDialogue === true ||
      /\b(?:speaks\b[^"]*"|The only spoken line is:\s*")/i.test(sanitized)

    // 5c. Extended (>10s) single-shot anti-cut lock (suppresses Omni 1.2's multi-shot cut prior)
    if (
      isExtendedClip &&
      input.omniMultiShot !== true &&
      !/\bsingle continuous unbroken shot\b|\bno editorial cuts\b/i.test(sanitized)
    ) {
      const targetSec = Math.round(durationSec)
      issues.push({
        code: 'missing_single_shot_lock',
        severity: 'warning',
        message: `${targetSec}s single-shot clip lacks an explicit anti-cut lock, risking spontaneous mid-clip cuts.`,
        suggestedFix: `Append single continuous unbroken shot lock for 0s to ${targetSec}s.`,
      })
      sanitized = `${sanitized.replace(/\.+$/, '')}. Single continuous unbroken shot from 0s to ${targetSec}s — no editorial cuts, no angle switches, no sudden scene changes.`
    }

    // 5d. Extended (>10s) dialogue post-speech mouth-closed closure (prevents ghost speech / mumbling)
    if (
      isExtendedClip &&
      hasSpokenDialogue &&
      !/\bmouth(?:s)?\s+closes?\s+completely\b|\bstays?\s+silent\s+for\s+the\s+remainder\b/i.test(sanitized)
    ) {
      issues.push({
        code: 'missing_post_speech_closure',
        severity: 'warning',
        message: 'Extended dialogue clip lacks explicit post-speech mouth-closed closure, risking ghost talking in the tail.',
        suggestedFix: 'Append explicit post-speech mouth-closed silent reaction hold.',
      })
      sanitized = `${sanitized.replace(/\.+$/, '')}. Immediately after the final word, speaker's mouth closes completely and stays silent for the remainder of the clip while holding anchored posture and ambient stillness.`
    }

    // 5e. Temporal vacuum risk on extended (>10s) clips with sparse action or no closing settle state
    if (isExtendedClip) {
      const wordCount = original.split(/\s+/).filter(Boolean).length
      const hasTerminalAnchor =
        /\b(?:End frame|End on|Settle naturally|Arrive naturally|closing state|Silent reaction|anchored posture)\b/i.test(
          original
        )
      if (wordCount < 25 || !hasTerminalAnchor) {
        issues.push({
          code: 'temporal_vacuum_risk',
          severity: 'warning',
          message: `${Math.round(durationSec)}s clip prompt is sparse (${wordCount} words) or lacks a closing settle state, increasing action-vacuum hallucinations in seconds 9–${Math.round(durationSec)}.`,
          suggestedFix: 'Specify concrete opening state, single primary action/delivery, and settled closing posture + ambient stillness.',
        })
      }

      // 5f. Unbounded camera motion on extended clips (prevents overshoot / geometry clipping by second 12)
      const camMatch = sanitized.match(DYNAMIC_CAMERA_DIRECTIVE_RE)
      if (
        camMatch?.[1] &&
        CAMERA_MOTION_ACTIVE_RE.test(camMatch[1]) &&
        !CAMERA_PACE_SETTLE_RE.test(camMatch[1])
      ) {
        issues.push({
          code: 'unbounded_camera_motion',
          severity: 'warning',
          message: `Extended clip camera directive ("${camMatch[1].trim()}") lacks pace/deceleration bounds.`,
          matchedText: camMatch[0],
          suggestedFix: 'Add slow, steady pace and smooth deceleration into the closing framing.',
        })
        sanitized = sanitized.replace(
          camMatch[0],
          `Camera: slow, steady ${camMatch[1].trim()}, decelerating smoothly into the closing framing`
        )
      }
    }
  }

  // 6. Celebrity / movie-star casting buzzwords (RAI false-positive trigger)
  const celebMatches = sanitized.match(CELEBRITY_CASTING_BUZZWORD_RE)
  if (celebMatches?.length) {
    issues.push({
      code: 'celebrity_casting_buzzword',
      severity: 'warning',
      message: `Prompt contains celebrity/movie-star casting phrasing ("${celebMatches[0]}"), which increases Google Prominent People RAI false positives.`,
      matchedText: celebMatches[0],
      suggestedFix: 'Replace glamour/celebrity descriptors with ordinary, authentic documentary casting cues.',
    })
    sanitized = sanitized.replace(CELEBRITY_CASTING_BUZZWORD_RE, 'ordinary everyday non-celebrity person')
  }

  // 7. Still prompt containing multi-step video sequence ("first ... then ...")
  if (input.assetKind === 'still' && /\b(?:first|begins by)\b[^.]{5,80}\bthen\b/i.test(sanitized)) {
    issues.push({
      code: 'still_temporal_sequence',
      severity: 'warning',
      message: 'Still image prompt describes a multi-step temporal sequence instead of a single frozen instant.',
      suggestedFix: 'Describe only the single frozen t=0s physical pose and contact geometry.',
    })
  }

  if (issues.length > 0) {
    sanitized = sanitized.replace(/\s{2,}/g, ' ').replace(/\.\s*\./g, '.').trim()
  }
  const hasErrors = issues.some((i) => i.severity === 'error')
  return {
    ok: !hasErrors,
    issues,
    sanitizedPrompt: sanitized,
    changed: issues.length > 0 && sanitized !== original,
  }
}

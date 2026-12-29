/**
 * Phase 2A: Automated 720p Draft ASR + VLM Continuity QA Gate
 *
 * Benchmarked Motivation (Flow Avatar T2, T4, T6, T7):
 * - Even with 5/5 Avatar + Voice fidelity, single-take video generations occasionally produce
 *   stochastic repeated-word stutters (T7 Take 1 -> resolved cleanly on Take 2), rushed endings
 *   (T6), bright-wall contrast seams (T2), or dropped studio backdrops (T4).
 * - Running a fast multimodal `gemini-3.8-flash` audio+visual inspection on `720p` drafts
 *   BEFORE committing credits to stateful `1080p`/`4K` upscale catches stutters and drift early
 *   and enables a controlled 1x auto-retry at draft cost.
 */

import { generateWithVision, type VisionPart } from '@/lib/vertexai/gemini'
import { getGeminiTextModel } from '@/lib/config/modelConfig'
import { stripDirectionBracketsForTiming } from '@/lib/tts/textOptimizer'
import { normalizeTextForSpokenTiming } from '@/lib/scene/dialogueSegmentSplit'

export type DraftClipQaFlag =
  | 'ASR_REPEATED_WORDS'
  | 'ASR_TRUNCATED_ENDING'
  | 'ASR_HIGH_WER'
  | 'ASR_RUSHED_CADENCE'
  | 'AUDIO_MUSIC_BLEED'
  | 'VISUAL_BG_DRIFT'
  | 'VISUAL_HIGH_CONTRAST_SEAM'
  | 'VISUAL_HAND_OCCLUSION'

export const BLOCKING_DRAFT_QA_FLAGS: ReadonlySet<DraftClipQaFlag> = new Set([
  'ASR_REPEATED_WORDS',
  'ASR_TRUNCATED_ENDING',
  'ASR_HIGH_WER',
  'AUDIO_MUSIC_BLEED',
  'VISUAL_BG_DRIFT',
  'VISUAL_HAND_OCCLUSION',
])

export const DEFAULT_MAX_DRAFT_QA_WER = 0.22
export const DEFAULT_MAX_DRAFT_WORDS_PER_SEC = 2.95
export const DEFAULT_MAX_DRAFT_QA_AUTO_RETRIES = 1
const MAX_INLINE_QA_VIDEO_BYTES = 18 * 1024 * 1024

export interface DraftClipVisualInspection {
  observedTranscript: string
  hasBackgroundMusic: boolean
  backgroundMatchesStudio: boolean
  hasHighContrastBackdropSeam: boolean
  hasMouthOrFaceOcclusion: boolean
  visualNotes?: string
}

export interface DraftClipQaResult {
  passed: boolean
  shouldAutoRetry: boolean
  upscaleRecommended: boolean
  observedTranscript: string
  targetTranscript: string
  /** Normalized Word Error Rate vs. target spoken script (0.0 = verbatim match, 1.0 = complete mismatch). */
  wordErrorRate: number
  repeatedPhrases: string[]
  missingEndingWords: string[]
  observedWordsPerSecond: number | null
  flags: DraftClipQaFlag[]
  visualNotes?: string
  summary: string
  evaluatedAt: string
  modelUsed: string
  qaSkippedReason?: string
}

/**
 * Normalize text for deterministic ASR word comparison (lowercase, strip direction brackets
 * and punctuation, expand common contractions & spoken numbers/acronyms).
 */
export function normalizeTranscriptForQa(text: string): string[] {
  const expanded = normalizeTextForSpokenTiming(stripDirectionBracketsForTiming(text || ''))
  if (!expanded) return []
  return expanded
    .toLowerCase()
    .replace(/['’]s\b/g, 's')
    .replace(/['’](?:re|ve|ll|d|m|t)\b/g, (m) => m.slice(1))
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

/**
 * Classic word-level Levenshtein Word Error Rate (WER), clamped to [0, 1].
 */
export function computeWordErrorRate(referenceText: string, hypothesisText: string): number {
  const ref = normalizeTranscriptForQa(referenceText)
  const hyp = normalizeTranscriptForQa(hypothesisText)
  if (ref.length === 0) return hyp.length === 0 ? 0 : 1
  if (hyp.length === 0) return 1

  const rows = ref.length + 1
  const cols = hyp.length + 1
  const dp: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0))

  for (let i = 0; i < rows; i++) dp[i][0] = i
  for (let j = 0; j < cols; j++) dp[0][j] = j

  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
    }
  }

  const rawWer = dp[ref.length][hyp.length] / ref.length
  return Math.round(Math.min(1, Math.max(0, rawWer)) * 1000) / 1000
}

/**
 * Detect unprompted consecutive 1-, 2-, or 3-word stutters/repeats in ASR output
 * (catches T7 Take 1 repeated-word glitches while ignoring deliberate repeats in the script).
 */
export function detectConsecutiveRepeatedPhrases(
  observedText: string,
  targetText?: string
): string[] {
  const obsTokens = normalizeTranscriptForQa(observedText)
  if (obsTokens.length < 2) return []

  const targetNormalized = targetText ? normalizeTranscriptForQa(targetText).join(' ') : ''
  const found = new Set<string>()

  for (const n of [3, 2, 1]) {
    for (let i = 0; i <= obsTokens.length - n * 2; i++) {
      const first = obsTokens.slice(i, i + n).join(' ')
      const second = obsTokens.slice(i + n, i + n * 2).join(' ')
      if (first && first === second) {
        const doubled = `${first} ${second}`
        // Skip if the exact consecutive repetition was intentionally scripted in targetText
        if (targetNormalized && targetNormalized.includes(doubled)) continue
        found.add(first)
      }
    }
  }

  return Array.from(found)
}

/**
 * Detect whether the final 1–3 spoken words of `targetText` were clipped/dropped at the end
 * of the `10s` clip (checks whether tail target tokens appear in the final window of `observedText`).
 */
export function detectTruncatedEnding(targetText: string, observedText: string): string[] {
  const ref = normalizeTranscriptForQa(targetText)
  const hyp = normalizeTranscriptForQa(observedText)
  if (ref.length < 4) return []
  if (hyp.length === 0) return ref.slice(-3)

  const tailWindowSize = Math.min(3, ref.length)
  const targetTail = ref.slice(-tailWindowSize)
  const observedTailWindow = new Set(hyp.slice(-Math.min(6, hyp.length)))

  const missing: string[] = []
  for (let i = targetTail.length - 1; i >= 0; i--) {
    const word = targetTail[i]
    if (!observedTailWindow.has(word)) {
      missing.unshift(word)
    } else {
      break
    }
  }
  return missing
}

export interface EvaluateDraftClipQaInput {
  targetTranscript: string
  inspection: DraftClipVisualInspection
  /** Actual or spoken clip duration in seconds for words-per-second pacing check */
  spokenDurationSeconds?: number | null
  clipDurationSeconds?: number | null
  resolution?: '360p' | '720p' | '1080p' | '4k' | '4K'
  attemptIndex?: number
  maxAutoRetries?: number
  modelUsed?: string
}

/**
 * Pure deterministic QA gate evaluator combining ASR transcript diff + VLM visual flags.
 */
export function evaluateDraftClipQaMetrics(input: EvaluateDraftClipQaInput): DraftClipQaResult {
  const {
    targetTranscript,
    inspection,
    spokenDurationSeconds,
    clipDurationSeconds,
    resolution = '720p',
    attemptIndex = 0,
    maxAutoRetries = DEFAULT_MAX_DRAFT_QA_AUTO_RETRIES,
    modelUsed = getGeminiTextModel('flash'),
  } = input

  const flags: DraftClipQaFlag[] = []
  const targetClean = stripDirectionBracketsForTiming(targetTranscript || '').trim()
  const observedClean = (inspection.observedTranscript || '').trim()

  const hasTargetDialogue = normalizeTranscriptForQa(targetClean).length > 0
  const wordErrorRate = hasTargetDialogue ? computeWordErrorRate(targetClean, observedClean) : 0
  const repeatedPhrases = detectConsecutiveRepeatedPhrases(observedClean, targetClean)
  const missingEndingWords = hasTargetDialogue
    ? detectTruncatedEnding(targetClean, observedClean)
    : []

  if (repeatedPhrases.length > 0) {
    flags.push('ASR_REPEATED_WORDS')
  }
  if (missingEndingWords.length >= 2 || (missingEndingWords.length === 1 && wordErrorRate > 0.14)) {
    flags.push('ASR_TRUNCATED_ENDING')
  }
  if (hasTargetDialogue && wordErrorRate > DEFAULT_MAX_DRAFT_QA_WER) {
    flags.push('ASR_HIGH_WER')
  }

  const obsWords = normalizeTranscriptForQa(observedClean).length
  const effectiveDur =
    typeof spokenDurationSeconds === 'number' && spokenDurationSeconds > 0.5
      ? spokenDurationSeconds
      : typeof clipDurationSeconds === 'number' && clipDurationSeconds > 0.5
        ? clipDurationSeconds
        : null
  const observedWordsPerSecond =
    obsWords > 0 && effectiveDur ? Math.round((obsWords / effectiveDur) * 100) / 100 : null

  if (
    observedWordsPerSecond !== null &&
    obsWords >= 12 &&
    observedWordsPerSecond > DEFAULT_MAX_DRAFT_WORDS_PER_SEC
  ) {
    flags.push('ASR_RUSHED_CADENCE')
  }

  if (inspection.hasBackgroundMusic) {
    flags.push('AUDIO_MUSIC_BLEED')
  }
  if (inspection.backgroundMatchesStudio === false) {
    flags.push('VISUAL_BG_DRIFT')
  }
  if (inspection.hasHighContrastBackdropSeam) {
    flags.push('VISUAL_HIGH_CONTRAST_SEAM')
  }
  if (inspection.hasMouthOrFaceOcclusion) {
    flags.push('VISUAL_HAND_OCCLUSION')
  }

  const hasBlockingFlag = flags.some((f) => BLOCKING_DRAFT_QA_FLAGS.has(f))
  const passed = !hasBlockingFlag
  const shouldAutoRetry = hasBlockingFlag && attemptIndex < maxAutoRetries
  const isDraftRes = resolution === '720p' || resolution === '360p'
  const upscaleRecommended = passed && isDraftRes

  const summaryParts: string[] = []
  if (passed) {
    if (flags.includes('VISUAL_HIGH_CONTRAST_SEAM')) {
      summaryParts.push(
        'Audio & script verified, with a minor bright-wall contrast note—consider a darker acoustic studio backdrop.'
      )
    } else if (flags.includes('ASR_RUSHED_CADENCE')) {
      summaryParts.push(
        `Script matched (WER ${(wordErrorRate * 100).toFixed(0)}%) but pacing ran brisk (${observedWordsPerSecond} wps)—consider trimming 2–3 words for a more relaxed cadence.`
      )
    } else {
      summaryParts.push(
        `Draft QA passed (WER ${(wordErrorRate * 100).toFixed(0)}%, clean speech & studio continuity). Ready for 1080p/4K upscale.`
      )
    }
  } else {
    if (flags.includes('ASR_REPEATED_WORDS')) {
      summaryParts.push(`Detected repeated phrase(s): "${repeatedPhrases.join('", "')}".`)
    }
    if (flags.includes('ASR_TRUNCATED_ENDING')) {
      summaryParts.push(
        `Ending clipped ("${missingEndingWords.join(' ')}"). Trim 2–3 words or split across 2 Multi-Cam angles.`
      )
    }
    if (flags.includes('ASR_HIGH_WER')) {
      summaryParts.push(`Transcript mismatch (WER ${(wordErrorRate * 100).toFixed(0)}%).`)
    }
    if (flags.includes('AUDIO_MUSIC_BLEED')) {
      summaryParts.push('Unwanted background music bleed detected.')
    }
    if (flags.includes('VISUAL_BG_DRIFT')) {
      summaryParts.push('Studio backdrop drifted from expected setting.')
    }
    if (flags.includes('VISUAL_HAND_OCCLUSION')) {
      summaryParts.push('Foreground hand or mic occluded mouth/face sync.')
    }
    if (shouldAutoRetry) {
      summaryParts.push('Auto-retrying 720p draft before upscale.')
    }
  }

  return {
    passed,
    shouldAutoRetry,
    upscaleRecommended,
    observedTranscript: observedClean,
    targetTranscript: targetClean,
    wordErrorRate,
    repeatedPhrases,
    missingEndingWords,
    observedWordsPerSecond,
    flags,
    visualNotes: inspection.visualNotes,
    summary: summaryParts.join(' '),
    evaluatedAt: new Date().toISOString(),
    modelUsed,
  }
}

export function shouldAutoRetryDraftClip(
  qaResult: Pick<DraftClipQaResult, 'passed' | 'shouldAutoRetry' | 'flags'> | null | undefined,
  attemptIndex: number,
  maxAutoRetries: number = DEFAULT_MAX_DRAFT_QA_AUTO_RETRIES
): boolean {
  if (!qaResult || qaResult.passed) return false
  if (attemptIndex >= maxAutoRetries) return false
  return qaResult.shouldAutoRetry || qaResult.flags.some((f) => BLOCKING_DRAFT_QA_FLAGS.has(f))
}

/**
 * Extract the quoted spoken dialogue line from a compiled segment prompt when an explicit
 * `expectedDialogue` string was not passed separately.
 */
export function extractExpectedDialogueFromPrompt(prompt: string): string {
  if (!prompt?.trim()) return ''
  const matches = Array.from(prompt.matchAll(/"([^"]{4,400})"/g))
    .map((m) => m[1].trim())
    .filter(Boolean)
  return matches.join(' ').trim()
}

export interface InspectDraftClipParams {
  /** Playable HTTP/HTTPS video URL (e.g. Vercel Blob URL) */
  videoUrl?: string
  /** Optional GCS URI (`gs://...`) passed directly to Vertex without downloading */
  gcsVideoUri?: string
  /** Optional pre-loaded video bytes to avoid redundant network fetch */
  videoBuffer?: Buffer
  targetDialogue: string
  expectedStudioDescription?: string
  spokenDurationSeconds?: number | null
  clipDurationSeconds?: number | null
  resolution?: '360p' | '720p' | '1080p' | '4k' | '4K'
  attemptIndex?: number
  maxAutoRetries?: number
  timeoutMs?: number
}

const DRAFT_QA_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    observedTranscript: {
      type: 'STRING',
      description:
        'Exact verbatim transcript of every spoken word heard in the video audio, INCLUDING any stutters, repeated words, or cut-off syllables. Do NOT auto-correct stutters.',
    },
    hasBackgroundMusic: {
      type: 'BOOLEAN',
      description: 'True if background music, score, or musical beat is audible behind the voice.',
    },
    backgroundMatchesStudio: {
      type: 'BOOLEAN',
      description:
        'True if the visible background matches the expected studio setting (or is a coherent studio backdrop when none specified).',
    },
    hasHighContrastBackdropSeam: {
      type: 'BOOLEAN',
      description:
        'True if a bright white/high-key wall creates an unnatural cutout contrast seam around the host.',
    },
    hasMouthOrFaceOcclusion: {
      type: 'BOOLEAN',
      description:
        'True if a microphone, hand, or prop warps or blocks the speaker mouth, lips, or facial sync.',
    },
    visualNotes: {
      type: 'STRING',
      description: 'One concise sentence summarizing visual continuity and audio clarity.',
    },
  },
  required: [
    'observedTranscript',
    'hasBackgroundMusic',
    'backgroundMatchesStudio',
    'hasHighContrastBackdropSeam',
    'hasMouthOrFaceOcclusion',
  ],
}

/**
 * Inspect a 720p draft video clip with `gemini-3.8-flash` multimodal audio+video analysis
 * and run deterministic ASR stutter/WER/truncation QA before committing to 1080p/4K upscale.
 *
 * Fails open safely (returns `passed: true` with `qaSkippedReason`) if transport or Vertex
 * fails so QA never blocks a creator from receiving their rendered video.
 */
export async function inspectDraftClipWithGemini(
  params: InspectDraftClipParams
): Promise<DraftClipQaResult> {
  const model = getGeminiTextModel('flash')
  const targetClean = stripDirectionBracketsForTiming(params.targetDialogue || '').trim()

  const failOpen = (reason: string): DraftClipQaResult => ({
    passed: true,
    shouldAutoRetry: false,
    upscaleRecommended: params.resolution === '720p' || params.resolution === '360p',
    observedTranscript: '',
    targetTranscript: targetClean,
    wordErrorRate: 0,
    repeatedPhrases: [],
    missingEndingWords: [],
    observedWordsPerSecond: null,
    flags: [],
    summary: `Draft QA skipped (${reason}).`,
    evaluatedAt: new Date().toISOString(),
    modelUsed: model,
    qaSkippedReason: reason,
  })

  try {
    let mediaPart: VisionPart | null = null

    if (params.gcsVideoUri?.startsWith('gs://')) {
      mediaPart = {
        fileData: {
          mimeType: 'video/mp4',
          fileUri: params.gcsVideoUri,
        },
        videoMetadata: { fps: 1 },
      }
    } else {
      let buf = params.videoBuffer
      if (!buf && params.videoUrl?.trim()) {
        const res = await fetch(params.videoUrl.trim(), {
          signal: AbortSignal.timeout(Math.min(25_000, params.timeoutMs ?? 25_000)),
        })
        if (!res.ok) {
          return failOpen(`video fetch HTTP ${res.status}`)
        }
        const arrayBuf = await res.arrayBuffer()
        buf = Buffer.from(arrayBuf)
      }
      if (!buf || buf.length === 0) {
        return failOpen('no video bytes provided')
      }
      if (buf.length > MAX_INLINE_QA_VIDEO_BYTES) {
        return failOpen(`video exceeds inline QA cap (${Math.round(buf.length / (1024 * 1024))}MB)`)
      }
      mediaPart = {
        inlineData: {
          mimeType: 'video/mp4',
          data: buf.toString('base64'),
        },
        videoMetadata: { fps: 1 },
      }
    }

    const studioExpectation = params.expectedStudioDescription?.trim()
      ? `Expected studio background: ${params.expectedStudioDescription.trim()}`
      : 'Expected studio background: coherent dark-toned or clean indoor podcast studio.'

    const instruction = [
      'You are an automated broadcast QA engineer inspecting a 720p AI podcast draft video before 1080p/4K upscale.',
      '1. Transcribe the EXACT spoken audio verbatim in `observedTranscript`—CRITICAL: preserve any repeated words, stutters, filler hallucinations, or clipped final syllables literally. Do NOT silently fix mistakes using the expected script.',
      `Expected script (for context only, transcribe what is ACTUALLY spoken): "${targetClean}"`,
      `2. ${studioExpectation}`,
      '3. Check for audible background music bleed, studio backdrop mismatch, harsh bright-wall contrast seams around the speaker, or microphone/hand warping across the mouth/jaw.',
      'Return strict JSON matching the schema.',
    ].join('\n')

    const response = await generateWithVision([mediaPart, { text: instruction }], {
      model,
      temperature: 0,
      maxOutputTokens: 512,
      responseMimeType: 'application/json',
      responseSchema: DRAFT_QA_RESPONSE_SCHEMA,
      mediaResolution: 'MEDIA_RESOLUTION_MEDIUM',
      timeoutMs: params.timeoutMs ?? 35_000,
    })

    const parsed = JSON.parse(response.text || '{}') as Partial<DraftClipVisualInspection>
    const inspection: DraftClipVisualInspection = {
      observedTranscript:
        typeof parsed.observedTranscript === 'string' ? parsed.observedTranscript : '',
      hasBackgroundMusic: parsed.hasBackgroundMusic === true,
      backgroundMatchesStudio: parsed.backgroundMatchesStudio !== false,
      hasHighContrastBackdropSeam: parsed.hasHighContrastBackdropSeam === true,
      hasMouthOrFaceOcclusion: parsed.hasMouthOrFaceOcclusion === true,
      visualNotes: typeof parsed.visualNotes === 'string' ? parsed.visualNotes : undefined,
    }

    return evaluateDraftClipQaMetrics({
      targetTranscript: targetClean,
      inspection,
      spokenDurationSeconds: params.spokenDurationSeconds,
      clipDurationSeconds: params.clipDurationSeconds,
      resolution: params.resolution ?? '720p',
      attemptIndex: params.attemptIndex ?? 0,
      maxAutoRetries: params.maxAutoRetries ?? DEFAULT_MAX_DRAFT_QA_AUTO_RETRIES,
      modelUsed: model,
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'unexpected QA error'
    return failOpen(msg.slice(0, 120))
  }
}

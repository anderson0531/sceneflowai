import { generateText } from '@/lib/vertexai/gemini'
import { translateWithVertexAI } from '@/lib/vertexai/translate'
import { GEMINI_PRODUCT_MODELS } from '@/lib/config/modelConfig'
import { getLanguageName } from '@/constants/languages'
import { normalizeStreamLanguage } from '@/lib/scene/languageClipVersions'
import {
  TIMED_DIALOGUE_ADAPTATION_SYSTEM_INSTRUCTION,
  analyzeDialogueCadence,
  buildTimedDialogueUserPrompt,
  computeTargetSyllableWindow,
  estimateSyllables,
  extractLeadingPerformanceCue,
  isStoredTranslationTimedForShot,
  isTruncatedTimedTranslation,
  preserveLeadingPerformanceCue,
  type DialogueCadenceAnalysis,
  type DialogueCadenceKind,
  type TargetSyllableWindow,
} from './timedDialogueMetrics'

export {
  TIMED_DIALOGUE_ADAPTATION_SYSTEM_INSTRUCTION,
  analyzeDialogueCadence,
  buildTimedDialogueUserPrompt,
  computeTargetSyllableWindow,
  estimateSyllables,
  extractLeadingPerformanceCue,
  isStoredTranslationTimedForShot,
  isTruncatedTimedTranslation,
  preserveLeadingPerformanceCue,
  type DialogueCadenceAnalysis,
  type DialogueCadenceKind,
  type TargetSyllableWindow,
}

export type AdaptationStrategy = 'passthrough' | 'llm-rewrite' | 'fallback'

export interface AdaptScriptOptions {
  sourceText: string
  targetLanguage: string
  targetSyllableBudget?: number
  tolerancePercent?: number
  mode?: 'llm'
}

export interface AdaptationDiagnostics {
  enabled: boolean
  strategy: AdaptationStrategy
  usedFallback: boolean
  sourceSyllables: number
  adaptedSyllables: number
  targetSyllableBudget: number
  tolerancePercent: number
  withinTolerance: boolean
  error?: string
}

export interface AdaptationResult {
  adaptedText: string
  diagnostics: AdaptationDiagnostics
}

export interface TimedDialogueTranslationOptions {
  sourceText: string
  targetLanguage: string
  sourceLanguage?: string
  targetDurationSeconds?: number
  sourceDurationSeconds?: number
  maxTargetSyllables?: number
}

export interface TimedDialogueTranslationResult {
  translatedText: string
  diagnostics: AdaptationDiagnostics
}

const DEFAULT_TOLERANCE_PERCENT = 0.18

function isWithinTolerance(value: number, target: number, tolerancePercent: number): boolean {
  if (target <= 0) return true
  const delta = Math.abs(value - target)
  return delta <= Math.max(1, Math.round(target * tolerancePercent))
}

function cleanLlmLine(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:output|translated\s+dialogue|finalized\s+line)\s*:\s*/i, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

async function rewriteEnglishForTiming(
  sourceText: string,
  targetLanguage: string,
  targetSyllableBudget: number
): Promise<string> {
  const prompt = [
    'Rewrite the following English line so it is easier to translate while preserving original meaning, tone, and intent.',
    `Target language for upcoming translation: ${targetLanguage}.`,
    `Target syllable budget: about ${targetSyllableBudget} English syllables.`,
    'Rules:',
    '- Keep it in English.',
    '- Prefer concise synonyms and shorter phrasing when possible.',
    '- Keep names, facts, and scene intent unchanged.',
    '- Return exactly one rewritten line and no commentary.',
    '',
    `Original line: ${sourceText}`,
  ].join('\n')

  const result = await generateText(prompt, {
    model: 'gemini-2.5-flash',
    temperature: 0.2,
    maxOutputTokens: 2048,
    responseMimeType: 'text/plain',
    thinkingBudget: 256,
    timeoutMs: 12000,
    maxRetries: 1,
  })

  return cleanLlmLine(result.text || '')
}

export async function adaptScriptForTranslationTiming(
  options: AdaptScriptOptions
): Promise<AdaptationResult> {
  const {
    sourceText,
    targetLanguage,
    targetSyllableBudget,
    tolerancePercent = DEFAULT_TOLERANCE_PERCENT,
  } = options

  const enabled = process.env.ENABLE_PRETRANSLATION_ADAPTATION !== 'false'
  const source = sourceText?.trim() || ''
  const sourceSyllables = estimateSyllables(source, 'en')
  const budget = Math.max(1, targetSyllableBudget ?? sourceSyllables)

  if (!enabled || !source || targetLanguage === 'en') {
    return {
      adaptedText: sourceText,
      diagnostics: {
        enabled,
        strategy: 'passthrough',
        usedFallback: false,
        sourceSyllables,
        adaptedSyllables: sourceSyllables,
        targetSyllableBudget: budget,
        tolerancePercent,
        withinTolerance: true,
      },
    }
  }

  if (isWithinTolerance(sourceSyllables, budget, tolerancePercent)) {
    return {
      adaptedText: source,
      diagnostics: {
        enabled,
        strategy: 'passthrough',
        usedFallback: false,
        sourceSyllables,
        adaptedSyllables: sourceSyllables,
        targetSyllableBudget: budget,
        tolerancePercent,
        withinTolerance: true,
      },
    }
  }

  try {
    const rewritten = await rewriteEnglishForTiming(source, targetLanguage, budget)
    if (!rewritten) {
      return {
        adaptedText: source,
        diagnostics: {
          enabled,
          strategy: 'fallback',
          usedFallback: true,
          sourceSyllables,
          adaptedSyllables: sourceSyllables,
          targetSyllableBudget: budget,
          tolerancePercent,
          withinTolerance: isWithinTolerance(sourceSyllables, budget, tolerancePercent),
          error: 'LLM rewrite returned empty text',
        },
      }
    }

    const adaptedSyllables = estimateSyllables(rewritten, 'en')
    return {
      adaptedText: rewritten,
      diagnostics: {
        enabled,
        strategy: 'llm-rewrite',
        usedFallback: false,
        sourceSyllables,
        adaptedSyllables,
        targetSyllableBudget: budget,
        tolerancePercent,
        withinTolerance: isWithinTolerance(adaptedSyllables, budget, tolerancePercent),
      },
    }
  } catch (error: any) {
    return {
      adaptedText: source,
      diagnostics: {
        enabled,
        strategy: 'fallback',
        usedFallback: true,
        sourceSyllables,
        adaptedSyllables: sourceSyllables,
        targetSyllableBudget: budget,
        tolerancePercent,
        withinTolerance: isWithinTolerance(sourceSyllables, budget, tolerancePercent),
        error: error?.message || 'Unknown adaptation error',
      },
    }
  }
}

/**
 * Translate and adapt a spoken dialogue line into `targetLanguage` using
 * Timed Dialogue Adaptation & Translation (semantic condensation + emotional
 * & subtext fidelity + performance cue preservation within the shot's duration).
 */
export async function translateAndAdaptTimedDialogue(
  options: TimedDialogueTranslationOptions
): Promise<TimedDialogueTranslationResult> {
  const {
    sourceText,
    targetLanguage,
    sourceLanguage = 'en',
    targetDurationSeconds = 10.0,
    sourceDurationSeconds,
    maxTargetSyllables,
  } = options

  const source = sourceText?.trim() || ''
  const targetLang = targetLanguage?.trim() || 'en'
  const sourceSyllables = estimateSyllables(source, sourceLanguage)
  const { prompt, window, languageName } = buildTimedDialogueUserPrompt({
    sourceText: source,
    targetLanguage: targetLang,
    targetDurationSeconds,
    sourceDurationSeconds,
    maxTargetSyllables,
  })

  if (!source || targetLang.toLowerCase() === sourceLanguage.toLowerCase()) {
    return {
      translatedText: sourceText,
      diagnostics: {
        enabled: true,
        strategy: 'passthrough',
        usedFallback: false,
        sourceSyllables,
        adaptedSyllables: sourceSyllables,
        targetSyllableBudget: window.maxSyllables,
        tolerancePercent: DEFAULT_TOLERANCE_PERCENT,
        withinTolerance: true,
      },
    }
  }

  try {
    // IMPORTANT: In Vertex AI Gemini 2.5, `max_output_tokens` caps `thoughtsTokenCount + candidatesTokenCount`
    // combined, and `gemini.ts` omits `thinking_config` when `thinkingBudget: 0` (triggering default dynamic
    // thinking). Always pass a generous `maxOutputTokens` (4096) with an explicit non-zero `thinkingBudget`
    // (512) so internal thinking never starves the visible translation output.
    const firstPass = await generateText(prompt, {
      model: 'gemini-2.5-flash',
      systemInstruction: TIMED_DIALOGUE_ADAPTATION_SYSTEM_INSTRUCTION,
      temperature: 0.25,
      maxOutputTokens: 4096,
      responseMimeType: 'text/plain',
      thinkingBudget: 512,
      timeoutMs: 15000,
      maxRetries: 1,
    })

    let adapted = cleanLlmLine(firstPass.text || '')
    if (adapted) {
      adapted = preserveLeadingPerformanceCue(source, adapted)
      let adaptedSyllables = estimateSyllables(adapted, targetLang)
      const firstPassTruncated =
        firstPass.finishReason === 'MAX_TOKENS' ||
        isTruncatedTimedTranslation(source, adapted, targetLang)

      // If the first pass was truncated OR significantly exceeds the syllable ceiling, run a second pass
      if (
        firstPassTruncated ||
        (sourceSyllables >= 12 && adaptedSyllables > window.maxSyllables + 4)
      ) {
        try {
          const secondPassPrompt = firstPassTruncated
            ? [
                prompt,
                '',
                `Previous draft was incomplete/cut off: "${adapted}"`,
                `Translate and adapt the ENTIRE source line from start to finish into ${languageName} within ${window.minSyllables}–${window.maxSyllables} syllables. Keep all emotional beats, metaphors, ellipses, and bracketed performance cues intact. Never stop after the first word or clause. Return only the finalized line.`,
              ].join('\n')
            : [
                prompt,
                '',
                `Draft translation (${adaptedSyllables} syllables — exceeds maximum of ${window.maxSyllables} syllables):`,
                `"${adapted}"`,
                '',
                `Condense the entire line in ${languageName} to ${window.minSyllables}–${window.maxSyllables} syllables maximum while keeping all emotional beats, metaphors, ellipses, and bracketed performance cues intact. Never drop the second half of the thought. Return only the finalized line.`,
              ].join('\n')

          const secondPass = await generateText(secondPassPrompt, {
            model: 'gemini-2.5-flash',
            systemInstruction: TIMED_DIALOGUE_ADAPTATION_SYSTEM_INSTRUCTION,
            temperature: 0.2,
            maxOutputTokens: 4096,
            responseMimeType: 'text/plain',
            thinkingBudget: 256,
            timeoutMs: 12000,
            maxRetries: 0,
          })
          const tightened = cleanLlmLine(secondPass.text || '')
          if (tightened) {
            const candidate = preserveLeadingPerformanceCue(source, tightened)
            const candidateSyllables = estimateSyllables(candidate, targetLang)
            const candidateTruncated =
              secondPass.finishReason === 'MAX_TOKENS' ||
              isTruncatedTimedTranslation(source, candidate, targetLang)
            if (
              !candidateTruncated &&
              candidateSyllables > 0 &&
              (firstPassTruncated || candidateSyllables < adaptedSyllables)
            ) {
              adapted = candidate
              adaptedSyllables = candidateSyllables
            }
          }
        } catch {
          // Handled by completeness validation below
        }
      }

      // Only return the LLM adaptation if it is complete (never return a truncated 1-word fragment like "Ella")
      if (!isTruncatedTimedTranslation(source, adapted, targetLang)) {
        return {
          translatedText: adapted,
          diagnostics: {
            enabled: true,
            strategy: 'llm-rewrite',
            usedFallback: false,
            sourceSyllables,
            adaptedSyllables,
            targetSyllableBudget: window.maxSyllables,
            tolerancePercent: DEFAULT_TOLERANCE_PERCENT,
            withinTolerance: adaptedSyllables <= window.maxSyllables + 2,
          },
        }
      }

      console.warn(
        `[Timed Dialogue Adaptation] Rejecting truncated LLM output for ${targetLang} ("${adapted.slice(0, 40)}"), falling back to Vertex translation.`
      )
    }
  } catch (llmError: any) {
    console.warn(
      `[Timed Dialogue Adaptation] LLM adaptation failed for ${targetLang}, falling back to Vertex translation:`,
      llmError?.message || llmError
    )
  }

  // Fallback: translate spoken body via Vertex AI and preserve leading performance cue
  const { body: sourceBody } = extractLeadingPerformanceCue(source)
  const fallbackResult = await translateWithVertexAI({
    text: sourceBody || source,
    targetLanguage: targetLang,
    sourceLanguage,
  })
  const fallbackText = preserveLeadingPerformanceCue(
    source,
    cleanLlmLine(fallbackResult.translatedText || sourceBody || source)
  )
  const fallbackSyllables = estimateSyllables(fallbackText, targetLang)

  return {
    translatedText: fallbackText,
    diagnostics: {
      enabled: true,
      strategy: 'fallback',
      usedFallback: true,
      sourceSyllables,
      adaptedSyllables: fallbackSyllables,
      targetSyllableBudget: window.maxSyllables,
      tolerancePercent: DEFAULT_TOLERANCE_PERCENT,
      withinTolerance: fallbackSyllables <= window.maxSyllables + 2,
    },
  }
}

export interface SceneLocalizationBatchLine {
  id: string
  character?: string
  text: string
  /** `'regenerate'` gets full 15s native prosody headroom; `'double'` respects the dub timing handle. */
  method?: 'regenerate' | 'double'
  targetDurationSeconds?: number
}

export interface SceneLocalizationBatchInput {
  sourceLanguage?: string
  targetLanguage: string
  heading?: string
  description?: string
  action?: string
  narration?: string
  dialogueLines: SceneLocalizationBatchLine[]
  signageTexts?: string[]
}

export interface SceneLocalizationBatchResult {
  heading?: string
  description?: string
  action?: string
  narration?: string
  dialogueById: Record<string, string>
  signageByText: Record<string, string>
  modelUsed: string
  usedFallback: boolean
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return fenced ? fenced[1].trim() : trimmed
}

/**
 * Translate & time-adapt an entire scene (dialogue, narration, heading, action,
 * and detected on-screen signage) in ONE structured JSON LLM call per `(scene, language)`.
 *
 * Uses `GEMINI_PRODUCT_MODELS.gen4Fast` (`gemini-4-hydrogen`) with automatic failover
 * to `GEMINI_PRODUCT_MODELS.workhorse` (`gemini-3.8-flash`), preserving leading
 * `[emotion, delivery]` performance cues and scene-wide character tone/pronouns.
 */
export async function translateSceneLocalizationBatch(
  input: SceneLocalizationBatchInput
): Promise<SceneLocalizationBatchResult | null> {
  const sourceLang = normalizeStreamLanguage(input.sourceLanguage || 'en')
  const targetLang = normalizeStreamLanguage(input.targetLanguage)
  if (sourceLang === targetLang) {
    const dialogueById: Record<string, string> = {}
    for (const line of input.dialogueLines) {
      if (line.id && line.text.trim()) dialogueById[line.id] = line.text.trim()
    }
    const signageByText: Record<string, string> = {}
    for (const s of input.signageTexts ?? []) {
      if (s.trim()) signageByText[s.trim()] = s.trim()
    }
    return {
      heading: input.heading?.trim() || undefined,
      description: input.description?.trim() || undefined,
      action: input.action?.trim() || undefined,
      narration: input.narration?.trim() || undefined,
      dialogueById,
      signageByText,
      modelUsed: 'passthrough',
      usedFallback: false,
    }
  }

  const sourceName = getLanguageName(sourceLang)
  const targetName = getLanguageName(targetLang)
  const nonEmptyLines = input.dialogueLines.filter((l) => l.id && l.text.trim().length > 0)
  const signageList = Array.from(
    new Set((input.signageTexts ?? []).map((s) => s.trim()).filter(Boolean))
  )

  const dialoguePayload = nonEmptyLines.map((line) => {
    const targetSec = Math.min(14, Math.max(3, line.targetDurationSeconds ?? 13.5))
    const win = computeTargetSyllableWindow(line.text, targetSec, targetLang)
    return {
      id: line.id,
      ...(line.character ? { character: line.character } : {}),
      method: line.method === 'regenerate' ? 'regenerate_15s_native' : 'dub_15s_handle',
      targetDurationSeconds: Math.round(targetSec * 10) / 10,
      targetSyllableRange: `${win.minSyllables}-${win.maxSyllables}`,
      text: line.text.trim(),
    }
  })

  const promptPayload = {
    sourceLanguage: sourceName,
    targetLanguage: targetName,
    ...(input.heading?.trim() ? { heading: input.heading.trim() } : {}),
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    ...(input.action?.trim() ? { action: input.action.trim() } : {}),
    ...(input.narration?.trim() ? { narration: input.narration.trim() } : {}),
    dialogue: dialoguePayload,
    ...(signageList.length > 0 ? { signage: signageList } : {}),
  }

  const systemInstruction = [
    `You are an elite film & streaming localization director adapting a complete screenplay scene from ${sourceName} into natural, idiomatic ${targetName}.`,
    'Maintain consistent character voice, register (formal/informal pronouns), recurring names, and dramatic subtext across every line in the scene.',
    'Rules:',
    '1. Preserve any leading bracketed performance cue like `[softly, hesitant]` in English at the start of the translated line, followed by the localized spoken dialogue.',
    '2. Keep each dialogue line naturally speakable within its `targetSyllableRange` and `targetDurationSeconds` without losing emotional punch, ellipses, or meaning.',
    '3. Never truncate or drop the second half of a thought.',
    '4. For `signage`, translate visible signs/titles concisely and preserve ALL-CAPS or mathematical/formula notation.',
    '5. Return STRICT JSON ONLY matching this exact schema:',
    '{"heading"?: string, "description"?: string, "action"?: string, "narration"?: string, "dialogue": { [id: string]: string }, "signage": { [sourceText: string]: string }}',
  ].join('\n')

  const userPrompt = `Localize this scene JSON into ${targetName} and return strict JSON only:\n${JSON.stringify(promptPayload, null, 2)}`

  const candidateModels = [GEMINI_PRODUCT_MODELS.gen4Fast, GEMINI_PRODUCT_MODELS.workhorse]
  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i]!
    try {
      const res = await generateText(userPrompt, {
        model,
        systemInstruction,
        temperature: 0.25,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
        thinkingBudget: 256,
        timeoutMs: 25000,
        maxRetries: 1,
      })

      const rawText = stripJsonCodeFences(res.text || '')
      if (!rawText) continue
      const parsed = JSON.parse(rawText) as {
        heading?: unknown
        description?: unknown
        action?: unknown
        narration?: unknown
        dialogue?: Record<string, unknown>
        signage?: Record<string, unknown>
      }

      const dialogueById: Record<string, string> = {}
      const parsedDialogue =
        parsed && typeof parsed.dialogue === 'object' && parsed.dialogue ? parsed.dialogue : {}
      for (const line of nonEmptyLines) {
        const rawOut = parsedDialogue[line.id]
        if (typeof rawOut !== 'string' || !rawOut.trim()) continue
        const cleaned = preserveLeadingPerformanceCue(line.text, cleanLlmLine(rawOut))
        if (cleaned && !isTruncatedTimedTranslation(line.text, cleaned, targetLang)) {
          dialogueById[line.id] = cleaned
        }
      }

      const signageByText: Record<string, string> = {}
      const parsedSignage =
        parsed && typeof parsed.signage === 'object' && parsed.signage ? parsed.signage : {}
      for (const src of signageList) {
        const rawSign = parsedSignage[src]
        if (typeof rawSign === 'string' && rawSign.trim()) {
          signageByText[src] = cleanLlmLine(rawSign)
        }
      }

      return {
        heading: typeof parsed.heading === 'string' && parsed.heading.trim() ? parsed.heading.trim() : undefined,
        description:
          typeof parsed.description === 'string' && parsed.description.trim()
            ? parsed.description.trim()
            : undefined,
        action: typeof parsed.action === 'string' && parsed.action.trim() ? parsed.action.trim() : undefined,
        narration:
          typeof parsed.narration === 'string' && parsed.narration.trim()
            ? preserveLeadingPerformanceCue(input.narration || '', cleanLlmLine(parsed.narration))
            : undefined,
        dialogueById,
        signageByText,
        modelUsed: model,
        usedFallback: i > 0,
      }
    } catch (err) {
      console.warn(
        `[SceneLocalizationBatch] ${model} failed for ${sourceLang}->${targetLang}:`,
        err instanceof Error ? err.message : err
      )
    }
  }

  return null
}

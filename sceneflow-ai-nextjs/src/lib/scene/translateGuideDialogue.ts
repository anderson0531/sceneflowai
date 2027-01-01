import { toGoogleTranslateCode } from '@/constants/veoLanguages'
import {
  MASTER_STREAM_LANGUAGE,
  normalizeStreamLanguage,
} from '@/lib/scene/languageClipVersions'
import { preserveLeadingPerformanceCue } from '@/lib/translation/timedDialogueMetrics'

export interface TranslateGuideDialogueOptions {
  /** Target shot duration in seconds (default 13.5s for 15s Omni dialogue shots). */
  targetDurationSeconds?: number
  sourceDurationSeconds?: number
  maxTargetSyllables?: number
  /** Master/source language code (defaults to 'en'). */
  sourceLanguage?: string
  /**
   * When true (default), uses Timed Dialogue Adaptation & Translation so expanded
   * languages (e.g. Spanish) are rewritten to fit the shot duration while preserving
   * emotion, subtext, ellipses, and bracketed performance cues.
   * Set false for literal translation of on-screen signage or title cards.
   */
  adaptForTiming?: boolean
}

/**
 * Split leading [emotion, tags] from dialogue body.
 * Example: "[urgent, direct] Hello world" → emotion + body
 */
export function splitEmotionPrefix(text: string): { emotion: string | null; body: string } {
  const trimmed = text.trim()
  const match = trimmed.match(/^\[([^\]]+)\]\s*([\s\S]*)$/)
  if (!match) {
    return { emotion: null, body: trimmed }
  }
  return { emotion: match[1].trim(), body: match[2].trim() }
}

export async function translatePlainText(
  text: string,
  targetLanguage: string,
  sourceLanguage = MASTER_STREAM_LANGUAGE,
  options?: TranslateGuideDialogueOptions
): Promise<string> {
  const trimmed = text.trim()
  if (!trimmed) return text
  const normTarget = normalizeStreamLanguage(targetLanguage)
  const normSource = normalizeStreamLanguage(options?.sourceLanguage ?? sourceLanguage)
  if (normTarget === normSource) {
    return text
  }

  const target = toGoogleTranslateCode(normTarget)
  const source = toGoogleTranslateCode(normSource)

  const response = await fetch('/api/translate/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: trimmed,
      targetLanguage: target,
      sourceLanguage: source,
      ...(options?.adaptForTiming
        ? {
            adaptForTiming: true,
            targetDurationSeconds: options.targetDurationSeconds ?? 13.5,
            ...(options.sourceDurationSeconds
              ? { sourceDurationSeconds: options.sourceDurationSeconds }
              : {}),
            ...(options.maxTargetSyllables
              ? { maxTargetSyllables: options.maxTargetSyllables }
              : {}),
          }
        : {}),
    }),
  })

  if (!response.ok) {
    const err = await response.json().catch(() => ({}))
    throw new Error(err.error || 'Translation failed')
  }

  const data = await response.json()
  return data.translatedText as string
}

/**
 * Translate and adapt dialogue/narration for 15s Omni / Veo shots while preserving
 * leading `[emotion, delivery]` performance cues and fitting the shot's target
 * duration (default 13.5s).
 */
export async function translateGuideDialogueLine(
  sourceText: string,
  targetLanguage: string,
  options?: TranslateGuideDialogueOptions
): Promise<string> {
  const trimmed = sourceText.trim()
  const normSource = normalizeStreamLanguage(options?.sourceLanguage ?? MASTER_STREAM_LANGUAGE)
  const normTarget = normalizeStreamLanguage(targetLanguage)
  if (!trimmed || normTarget === normSource) {
    return sourceText
  }

  const { emotion, body } = splitEmotionPrefix(trimmed)

  if (emotion && !body) {
    return `[${emotion}]`
  }

  const adaptForTiming = options?.adaptForTiming !== false

  if (adaptForTiming) {
    const adapted = await translatePlainText(trimmed, normTarget, normSource, {
      ...options,
      sourceLanguage: normSource,
      adaptForTiming: true,
      targetDurationSeconds: options?.targetDurationSeconds ?? 13.5,
    })
    return preserveLeadingPerformanceCue(trimmed, adapted)
  }

  const translatedBody = await translatePlainText(body || trimmed, normTarget, normSource, {
    sourceLanguage: normSource,
    adaptForTiming: false,
  })
  return emotion ? `[${emotion}] ${translatedBody}` : translatedBody
}

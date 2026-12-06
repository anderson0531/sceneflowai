/**
 * Server-only conversational advisor script polish + Gemini-TTS synthesis
 * for Production Stage Audience Resonance narrations (both Studio modal and
 * listen-only shared AR reports).
 */

import { generateText } from '@/lib/vertexai/gemini'
import { getAudienceResonanceModel } from '@/lib/config/modelConfig'
import { chunkNarrationText } from '@/lib/blueprint/narrationChunks'
import { translateBlueprintNarration } from '@/lib/blueprint/translateBlueprintNarration'
import {
  DEFAULT_GEMINI_TTS_MODEL,
  NARRATION_CHUNK_BYTES,
  normalizeBlueprintGeminiVoiceId,
} from '@/lib/tts/blueprintTtsConstants'
import { synthesizeGeminiFlashMp3 } from '@/lib/tts/geminiFlashTts'
import { resolveGeminiTtsLanguageCode } from '@/lib/tts/googleTtsLocale'
import {
  buildAssistantSceneDirection,
  buildAssistantSystemInstruction,
  resolveAssistant,
  type AdvisorBriefingSection,
  type ProductionAssistant,
} from '@/lib/tts/productionAssistants'
import {
  buildAdvisorNarrationScript,
  buildAdvisorRewritePrompt,
  sanitizeAdvisorSpokenOutput,
  type AdvisorNarrationReviewInput,
} from './advisorNarration'

export const ADVISOR_NARRATION_STYLE_VERSION = 'v1-conversational-advisor'

export interface GenerateAdvisorSpokenScriptParams {
  section: Exclude<AdvisorBriefingSection, 'preview'>
  assistant: ProductionAssistant
  review: AdvisorNarrationReviewInput
  rawText?: string
  language?: string
  directorName?: string
  scriptTitle?: string
  /** Skip LLM conversational polish and return deterministic fallback only. */
  skipLlmPolish?: boolean
}

export interface AdvisorSpokenScriptResult {
  spokenText: string
  polishedByLlm: boolean
}

/**
 * Turn structured AR analysis data or raw section copy into realistic,
 * conversational spoken advice in the chosen assistant's voice and language.
 *
 * Uses a fast, tightly-bounded Gemini pass (`thinkingLevel: 'minimal'`, 12s
 * timeout, 0 retries) and falls back immediately to the deterministic spoken
 * advisor formatter so audio playback is always fast and reliable.
 */
export async function generateAdvisorSpokenScript(
  params: GenerateAdvisorSpokenScriptParams
): Promise<AdvisorSpokenScriptResult> {
  const language = params.language?.trim() || 'en'
  const fallbackEnglish = buildAdvisorNarrationScript(params.review, params.section, {
    assistant: params.assistant,
    directorName: params.directorName,
    scriptTitle: params.scriptTitle,
    language,
  })

  if (!fallbackEnglish && !params.rawText?.trim()) {
    return { spokenText: '', polishedByLlm: false }
  }

  if (!params.skipLlmPolish) {
    try {
      const prompt = buildAdvisorRewritePrompt({
        section: params.section,
        assistant: params.assistant,
        review: params.review,
        rawText: params.rawText,
        language,
        directorName: params.directorName,
        scriptTitle: params.scriptTitle,
      })

      const result = await generateText(prompt, {
        model: getAudienceResonanceModel(),
        temperature: 0.55,
        maxOutputTokens: 1200,
        thinkingLevel: 'minimal',
        timeoutMs: 12_000,
        maxRetries: 0,
      })

      const cleaned = sanitizeAdvisorSpokenOutput(result.text || '')
      if (cleaned.length >= 24) {
        return { spokenText: cleaned, polishedByLlm: true }
      }
    } catch (err) {
      console.warn(
        '[AR Advisor Narration] LLM polish failed; using deterministic advisor script:',
        err instanceof Error ? err.message : err
      )
    }
  }

  let fallbackText = fallbackEnglish || sanitizeAdvisorSpokenOutput(params.rawText || '')
  if (language !== 'en' && fallbackText) {
    try {
      fallbackText = await translateBlueprintNarration(fallbackText, language)
    } catch (translateErr) {
      console.warn(
        '[AR Advisor Narration] Fallback translation failed; keeping English:',
        translateErr instanceof Error ? translateErr.message : translateErr
      )
    }
  }

  return { spokenText: fallbackText, polishedByLlm: false }
}

export interface SynthesizeAdvisorAudioParams {
  spokenText: string
  section: AdvisorBriefingSection
  assistantIdOrVoiceId?: string | null
  language?: string
  directorName?: string
  scriptTitle?: string
  overallScore?: number
  signal?: AbortSignal
}

export async function synthesizeAdvisorAudio(params: SynthesizeAdvisorAudioParams): Promise<{
  buffer: Buffer
  voiceId: string
  languageCode: string
  model: string
  assistant: ProductionAssistant
  systemInstruction: string
  sceneDirection: string
}> {
  const assistant = resolveAssistant(params.assistantIdOrVoiceId)
  const voiceId = normalizeBlueprintGeminiVoiceId(assistant.voiceId)
  const languageCode = resolveGeminiTtsLanguageCode(params.language || 'en')
  const model = process.env.GEMINI_TTS_MODEL?.trim() || DEFAULT_GEMINI_TTS_MODEL

  const systemInstruction = buildAssistantSystemInstruction(assistant, {
    directorName: params.directorName,
  })
  const sceneDirection = buildAssistantSceneDirection(params.section, {
    directorName: params.directorName,
    scriptTitle: params.scriptTitle,
    overallScore: params.overallScore,
  })

  const chunks = chunkNarrationText(params.spokenText, NARRATION_CHUNK_BYTES)
  if (chunks.length === 0) {
    return {
      buffer: Buffer.alloc(0),
      voiceId,
      languageCode,
      model,
      assistant,
      systemInstruction,
      sceneDirection,
    }
  }

  const buffers: Buffer[] = []
  for (const chunk of chunks) {
    if (params.signal?.aborted) {
      const abortErr = new Error('Advisor TTS aborted by caller')
      abortErr.name = 'AbortError'
      throw abortErr
    }
    const buf = await synthesizeGeminiFlashMp3({
      text: chunk,
      voiceId,
      // Use 'dialogue' so even if safety prompt simplification ever falls back to level 2,
      // Gemini-TTS uses conversational PROSODY rather than audiobook NARRATION_PROSODY.
      audioType: 'dialogue',
      directorNotes: systemInstruction,
      sceneDirection,
      languageCode,
      modelName: model,
      signal: params.signal,
    })
    if (buf.length > 0) buffers.push(buf)
  }

  return {
    buffer: buffers.length === 1 ? buffers[0]! : Buffer.concat(buffers),
    voiceId,
    languageCode,
    model,
    assistant,
    systemInstruction,
    sceneDirection,
  }
}

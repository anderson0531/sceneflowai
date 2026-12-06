import { put } from '@vercel/blob'
import CollabSession from '@/models/CollabSession'
import {
  DEFAULT_BLUEPRINT_GEMINI_VOICE,
  isGeminiTtsConfigured,
  normalizeBlueprintGeminiVoiceId,
} from '@/lib/tts/geminiFlashTts'
import { resolveAssistant } from '@/lib/tts/productionAssistants'
import {
  DEFAULT_SHARE_AUDIO_LANGUAGE,
  hashForLanguage,
} from '@/lib/blueprint/shareAudioPayload'
import { hashShareAudioContent } from '@/lib/blueprint/generateShareSectionAudio'
import { getScriptARPayload, isScriptARPayload } from './shareSession'
import {
  SCRIPT_AR_SECTION_ORDER,
  buildScriptARNarrationText,
} from './scriptARNarrationText'
import {
  ADVISOR_NARRATION_STYLE_VERSION,
  generateAdvisorSpokenScript,
  synthesizeAdvisorAudio,
} from './advisorAudioServer'
import type {
  ScriptARSectionAudioMap,
  ScriptARSectionTranslationsMap,
  ScriptARSessionPayload,
} from './shareTypes'

export async function runScriptARShareAudioGeneration(
  sessionId: string,
  options?: { language?: string; voiceId?: string }
) {
  if (!isGeminiTtsConfigured()) {
    return { skipped: true as const, status: 'skipped' as const }
  }

  const session = await CollabSession.findByPk(sessionId)
  if (!session || !isScriptARPayload(session.payload)) {
    return { skipped: true as const }
  }

  const payload = getScriptARPayload(session)!
  const language = options?.language || payload.sectionAudioLanguage || DEFAULT_SHARE_AUDIO_LANGUAGE
  const voiceId = normalizeBlueprintGeminiVoiceId(
    options?.voiceId || payload.sectionAudioVoiceId || DEFAULT_BLUEPRINT_GEMINI_VOICE
  )
  const assistant = resolveAssistant(voiceId)

  const sectionAudio: ScriptARSectionAudioMap = {
    ...(payload.sectionAudioByLanguage?.[language] || {}),
  }
  const sectionTranslations: ScriptARSectionTranslationsMap = {
    ...(payload.sectionTranslations?.[language] || {}),
  }

  for (const section of SCRIPT_AR_SECTION_ORDER) {
    const baseText = buildScriptARNarrationText(payload.review, section, {
      assistant,
      scriptTitle: payload.projectTitle,
    })
    if (!baseText.trim()) continue

    const sourceHash = hashForLanguage(
      hashShareAudioContent(`${ADVISOR_NARRATION_STYLE_VERSION}:${section}:${baseText}`, voiceId),
      language
    )
    const existing = sectionAudio[section]
    if (existing?.url && existing.textHash === sourceHash) continue

    const { spokenText } = await generateAdvisorSpokenScript({
      section,
      assistant,
      review: {
        overallScore: payload.review.overallScore,
        categories: payload.review.categories,
        analysis: section === 'analysis' ? payload.review.analysis : undefined,
        strengths: section === 'analysis' ? payload.review.strengths : undefined,
        improvements: section === 'analysis' ? payload.review.improvements : undefined,
        recommendations: section === 'recommendations' ? payload.review.recommendations : undefined,
        sceneAnalysis:
          section === 'recommendations' ? payload.review.sceneAnalysis.slice(0, 12) : undefined,
        targetDemographic: payload.review.targetDemographic,
        emotionalImpact: payload.review.emotionalImpact,
        scriptTitle: payload.projectTitle,
      },
      language,
      scriptTitle: payload.projectTitle,
    })

    if (!spokenText.trim()) continue
    sectionTranslations[section] = spokenText

    const synthesis = await synthesizeAdvisorAudio({
      spokenText,
      section,
      assistantIdOrVoiceId: assistant.id,
      language,
      scriptTitle: payload.projectTitle,
      overallScore: payload.review.overallScore,
    })
    if (!synthesis.buffer.length) continue

    const filename = `audio/script-resonance-share/${payload.projectId}/${sessionId}/${language}/${section}.mp3`
    const blob = await put(filename, synthesis.buffer, {
      access: 'public',
      contentType: 'audio/mpeg',
      addRandomSuffix: false,
      allowOverwrite: true,
    })
    sectionAudio[section] = { url: blob.url, textHash: sourceHash }
  }

  const next: ScriptARSessionPayload = {
    ...payload,
    sectionAudioLanguage: language,
    sectionAudioVoiceId: voiceId,
    sectionAudioByLanguage: {
      ...(payload.sectionAudioByLanguage || {}),
      [language]: sectionAudio,
    },
    sectionTranslations: {
      ...(payload.sectionTranslations || {}),
      [language]: sectionTranslations,
    },
    sectionAudioStatus: 'ready',
    sectionAudioGeneratedAt: new Date().toISOString(),
  }
  await session.update({ payload: next })
  return { skipped: false as const, status: 'ready' as const, language }
}

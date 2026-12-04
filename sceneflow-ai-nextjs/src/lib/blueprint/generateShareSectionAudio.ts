import { put } from '@vercel/blob'
import CollabSession from '@/models/CollabSession'
import {
  DEFAULT_BLUEPRINT_GEMINI_VOICE,
  DEFAULT_GEMINI_TTS_MODEL,
  isGeminiTtsConfigured,
  normalizeBlueprintGeminiVoiceId,
  synthesizeGeminiFlashMp3,
} from '@/lib/tts/geminiFlashTts'
import { resolveGeminiTtsLanguageCode } from '@/lib/tts/googleTtsLocale'
import type { BlueprintFixSection } from '@/lib/types/audienceResonance'
import type {
  BlueprintBeatAudioMap,
  BlueprintSectionAudioEntry,
  BlueprintSectionAudioMap,
  BlueprintSectionAudioStatus,
  BlueprintSectionTranslationsMap,
  BlueprintSessionPayload,
} from './shareTypes'
import {
  BLUEPRINT_SECTION_ORDER,
  buildBlueprintSectionNarrationText,
  chunkNarrationText,
  hashSectionNarrationText,
} from './sectionNarrationText'
import { getPayload, isBlueprintPayload } from './shareSession'
import { translateBlueprintNarration } from './translateBlueprintNarration'
import { buildBlueprintARNarrationText } from './arNarrationText'
import { stripLeadingChapterNumber } from './beatFormatting'
import {
  DEFAULT_SHARE_AUDIO_LANGUAGE,
  PHANTOM_PENDING_MS,
  getSectionAudioForLanguage,
  hashForLanguage,
} from './shareAudioPayload'

/** Mark in-flight jobs older than this as failed (serverless cutoff). */
export const STALE_PENDING_MS = 15 * 60 * 1000

export type SectionNarrationPlanItem = {
  section: BlueprintFixSection
  text: string
  textHash: string
}

export function computeSectionNarrationPlan(
  treatment: Record<string, unknown>
): SectionNarrationPlanItem[] {
  const plan: SectionNarrationPlanItem[] = []
  for (const section of BLUEPRINT_SECTION_ORDER) {
    const text = buildBlueprintSectionNarrationText(treatment, section)
    if (!text.trim()) continue
    plan.push({ section, text, textHash: hashSectionNarrationText(text) })
  }
  return plan
}

/** Hash input for share audio cache (text + voice + director notes). */
export function hashShareAudioContent(
  speakableText: string,
  voiceId: string,
  directorNotes?: string
): string {
  const notes = (directorNotes ?? '').trim()
  return hashSectionNarrationText(`${speakableText}|${voiceId}|${notes}`)
}

export function planWithLanguageHashes(
  plan: SectionNarrationPlanItem[],
  language: string,
  voiceId?: string,
  directorNotes?: string
): SectionNarrationPlanItem[] {
  if (!voiceId) {
    return plan.map((item) => ({
      ...item,
      textHash: hashForLanguage(item.textHash, language),
    }))
  }
  return plan.map((item) => ({
    ...item,
    textHash: hashForLanguage(
      hashShareAudioContent(item.text, voiceId, directorNotes),
      language
    ),
  }))
}

export function isShareSectionAudioCurrent(
  existing: BlueprintSectionAudioMap | undefined,
  status: BlueprintSectionAudioStatus | undefined,
  plan: SectionNarrationPlanItem[]
): boolean {
  if (status !== 'ready' && status !== 'partial') return false
  if (plan.length === 0) return true
  for (const { section, textHash } of plan) {
    const entry = existing?.[section]
    if (!entry?.url || entry.textHash !== textHash) return false
  }
  return true
}

export function isShareAudioStaleForTreatment(
  payload: BlueprintSessionPayload,
  language: string
): boolean {
  const voiceId = normalizeBlueprintGeminiVoiceId(payload.sectionAudioVoiceId)
  const plan = planWithLanguageHashes(
    computeSectionNarrationPlan(payload.treatment),
    language,
    voiceId,
    payload.sectionAudioDirectorNotes
  )
  const audio = getSectionAudioForLanguage(payload, language)
  const status = payload.sectionAudioStatus
  if (!status || status === 'idle' || status === 'failed' || status === 'skipped') {
    return false
  }
  return !isShareSectionAudioCurrent(audio, status, plan)
}

export async function recoverStaleSectionAudioIfNeeded(
  sessionId: string,
  payload: BlueprintSessionPayload
): Promise<BlueprintSessionPayload> {
  if (payload.sectionAudioStatus !== 'pending') return payload

  const startedAt = payload.sectionAudioStartedAt
  const ageMs = startedAt
    ? Date.now() - new Date(startedAt).getTime()
    : PHANTOM_PENDING_MS + 1

  const threshold = startedAt ? STALE_PENDING_MS : PHANTOM_PENDING_MS
  if (ageMs < threshold) return payload

  const readyCount = Object.values(payload.sectionAudioByLanguage || {}).reduce(
    (n, m) => n + Object.keys(m || {}).filter((k) => m?.[k as BlueprintFixSection]?.url).length,
    0
  )
  console.warn(
    `[generateShareSectionAudio] stale pending session=${sessionId} ageMs=${ageMs} startedAt=${startedAt ?? 'none'} readySections=${readyCount}`
  )
  await patchSessionSectionAudio(sessionId, { sectionAudioStatus: 'failed' })
  return { ...payload, sectionAudioStatus: 'failed' }
}

async function synthesizeSectionMp3(
  text: string,
  voiceId: string,
  directorNotes?: string,
  language?: string
): Promise<Buffer> {
  const chunks = chunkNarrationText(text)
  if (chunks.length === 0) return Buffer.alloc(0)
  const languageCode = resolveGeminiTtsLanguageCode(language || DEFAULT_SHARE_AUDIO_LANGUAGE)
  const buffers: Buffer[] = []
  for (let i = 0; i < chunks.length; i++) {
    const t0 = Date.now()
    const buf = await synthesizeGeminiFlashMp3({
      text: chunks[i]!,
      voiceId: normalizeBlueprintGeminiVoiceId(voiceId),
      directorNotes,
      languageCode,
    })
    console.info(
      `[generateShareSectionAudio] gemini chunk ${i + 1}/${chunks.length} voice=${normalizeBlueprintGeminiVoiceId(voiceId)} model=${DEFAULT_GEMINI_TTS_MODEL} lang=${languageCode} ms=${Date.now() - t0}`
    )
    buffers.push(buf)
  }
  return buffers.length === 1 ? buffers[0]! : Buffer.concat(buffers)
}

export type GenerateShareSectionAudioParams = {
  sessionId: string
  projectId: string
  treatment: Record<string, unknown>
  language?: string
  voiceId?: string
  directorNotes?: string
  existingAudio?: BlueprintSectionAudioMap
  onSectionSaved?: (
    sectionAudio: BlueprintSectionAudioMap,
    translations: BlueprintSectionTranslationsMap
  ) => Promise<void>
}

export type GenerateShareSectionAudioResult = {
  sectionAudio: BlueprintSectionAudioMap
  sectionTranslations: BlueprintSectionTranslationsMap
  status: BlueprintSectionAudioStatus
  attempted: number
  succeeded: number
  language: string
}

export async function generateShareSectionAudio(
  params: GenerateShareSectionAudioParams
): Promise<GenerateShareSectionAudioResult> {
  const language = params.language || DEFAULT_SHARE_AUDIO_LANGUAGE
  const voiceId = normalizeBlueprintGeminiVoiceId(params.voiceId)
  const directorNotes = params.directorNotes
  const plan = computeSectionNarrationPlan(params.treatment)
  const sectionAudio: BlueprintSectionAudioMap = { ...(params.existingAudio || {}) }
  const sectionTranslations: BlueprintSectionTranslationsMap = {}
  let attempted = 0
  let succeeded = 0

  for (const { section, text } of plan) {
    attempted++
    let speakableText = text
    try {
      speakableText = await translateBlueprintNarration(text, language)
    } catch (err) {
      console.error(`[generateShareSectionAudio] translate ${section}:`, err)
      if (language !== DEFAULT_SHARE_AUDIO_LANGUAGE) continue
      speakableText = text
    }

    sectionTranslations[section] = speakableText
    const textHash = hashForLanguage(
      hashShareAudioContent(speakableText, voiceId, directorNotes),
      language
    )

    const existing = sectionAudio[section]
    if (existing?.url && existing.textHash === textHash) {
      succeeded++
      continue
    }

    const t0 = Date.now()
    console.info(
      `[generateShareSectionAudio] start section=${section} lang=${language} session=${params.sessionId}`
    )

    try {
      const buffer = await synthesizeSectionMp3(speakableText, voiceId, directorNotes, language)
      if (!buffer.length) continue

      const filename = `audio/blueprint-share/${params.projectId}/${params.sessionId}/${language}/${section}.mp3`
      const blob = await put(filename, buffer, {
        access: 'public',
        contentType: 'audio/mpeg',
        addRandomSuffix: false,
      })
      console.info(
        `[generateShareSectionAudio] done section=${section} lang=${language} ms=${Date.now() - t0}`
      )

      sectionAudio[section] = {
        url: blob.url,
        textHash,
        durationMs: undefined,
      }
      succeeded++

      if (params.onSectionSaved) {
        await params.onSectionSaved({ ...sectionAudio }, { ...sectionTranslations })
      }
    } catch (err) {
      console.error(`[generateShareSectionAudio] ${section} failed:`, err)
    }
  }

  const status: BlueprintSectionAudioStatus =
    attempted === 0
      ? 'skipped'
      : succeeded === 0
        ? 'failed'
        : succeeded < attempted
          ? 'partial'
          : 'ready'

  return {
    sectionAudio,
    sectionTranslations,
    status,
    attempted,
    succeeded,
    language,
  }
}

export async function patchSessionSectionAudio(
  sessionId: string,
  patch: Partial<
    Pick<
      BlueprintSessionPayload,
      | 'sectionAudio'
      | 'sectionAudioByLanguage'
      | 'sectionTranslations'
      | 'beatAudioByLanguage'
      | 'beatTranslations'
      | 'sectionAudioLanguage'
      | 'sectionAudioStatus'
      | 'sectionAudioVoiceId'
      | 'sectionAudioDirectorNotes'
      | 'sectionAudioGeneratedAt'
      | 'sectionAudioStartedAt'
      | 'resonanceAudioByLanguage'
      | 'resonanceTranslations'
    >
  >,
  options?: { mergeSectionAudio?: boolean; language?: string }
): Promise<void> {
  const session = await CollabSession.findByPk(sessionId)
  if (!session) return
  const raw = session.payload
  if (!isBlueprintPayload(raw)) return

  const lang = options?.language || patch.sectionAudioLanguage || raw.sectionAudioLanguage || DEFAULT_SHARE_AUDIO_LANGUAGE
  let sectionAudio = patch.sectionAudio
  let byLang = { ...(raw.sectionAudioByLanguage || {}) }

  if (options?.mergeSectionAudio && patch.sectionAudio) {
    sectionAudio = { ...(byLang[lang] || {}), ...patch.sectionAudio }
    byLang[lang] = sectionAudio
  } else if (patch.sectionAudio) {
    byLang[lang] = patch.sectionAudio
  }

  let translations = { ...(raw.sectionTranslations || {}) }
  if (patch.sectionTranslations) {
    translations = { ...translations, ...patch.sectionTranslations }
  }

  const mergedByLang = patch.sectionAudioByLanguage
    ? { ...byLang, ...patch.sectionAudioByLanguage }
    : byLang

  const next: BlueprintSessionPayload = {
    ...raw,
    ...patch,
    sectionAudioLanguage: patch.sectionAudioLanguage ?? lang,
    sectionAudioByLanguage: mergedByLang,
    sectionTranslations: patch.sectionTranslations ? translations : raw.sectionTranslations,
    ...(sectionAudio && !options?.mergeSectionAudio ? { sectionAudio } : {}),
  }
  await session.update({ payload: next })
}

export type RunShareSectionAudioResult = {
  skipped: boolean
  status?: BlueprintSectionAudioStatus
  sectionAudio?: BlueprintSectionAudioMap
  language?: string
}

export type RunShareSectionAudioOptions = {
  language?: string
  voiceId?: string
  directorNotes?: string
}

async function generateResonanceShareAudio(params: {
  sessionId: string
  projectId: string
  language: string
  voiceId: string
  directorNotes?: string
  payload: BlueprintSessionPayload
}): Promise<{
  resonanceAudioByLanguage: Record<string, { url: string; textHash: string }>
  resonanceTranslations: Record<string, string>
} | null> {
  const analysis = params.payload.blueprintAudienceResonance?.analysis
  if (!analysis) return null

  const text = buildBlueprintARNarrationText({
    analysis: analysis as never,
    treatment: params.payload.treatment,
    appliedRecommendationIds:
      params.payload.blueprintAudienceResonance?.appliedRecommendationIds || [],
  })
  if (!text.trim()) return null

  let speakableText = text
  try {
    speakableText = await translateBlueprintNarration(text, params.language)
  } catch (err) {
    console.error('[generateResonanceShareAudio] translate:', err)
    if (params.language !== DEFAULT_SHARE_AUDIO_LANGUAGE) return null
  }

  const textHash = hashForLanguage(
    hashShareAudioContent(speakableText, params.voiceId, params.directorNotes),
    params.language
  )
  const existing = params.payload.resonanceAudioByLanguage?.[params.language]
  const translations = { ...(params.payload.resonanceTranslations || {}) }
  translations[params.language] = speakableText

  if (existing?.url && existing.textHash === textHash) {
    return {
      resonanceAudioByLanguage: {
        ...(params.payload.resonanceAudioByLanguage || {}),
        [params.language]: existing,
      },
      resonanceTranslations: translations,
    }
  }

  try {
    const buffer = await synthesizeSectionMp3(
      speakableText,
      params.voiceId,
      params.directorNotes,
      params.language
    )
    if (!buffer.length) return null
    const filename = `audio/blueprint-share/${params.projectId}/${params.sessionId}/${params.language}/resonance.mp3`
    const blob = await put(filename, buffer, {
      access: 'public',
      contentType: 'audio/mpeg',
      addRandomSuffix: false,
    })
    return {
      resonanceAudioByLanguage: {
        ...(params.payload.resonanceAudioByLanguage || {}),
        [params.language]: { url: blob.url, textHash },
      },
      resonanceTranslations: translations,
    }
  } catch (err) {
    console.error('[generateResonanceShareAudio]', err)
    return null
  }
}

export function buildSingleBeatNarrationText(
  beat: Record<string, unknown>,
  beatIndex: number
): string {
  const rawTitle = typeof beat.title === 'string' ? beat.title.trim() : ''
  const title = stripLeadingChapterNumber(rawTitle)
  const era = typeof beat.eraOrAge === 'string' ? beat.eraOrAge.trim() : ''
  const synopsis =
    typeof beat.synopsis === 'string' && beat.synopsis.trim()
      ? beat.synopsis.trim()
      : typeof beat.intent === 'string'
        ? beat.intent.trim()
        : ''
  const impact = typeof beat.impact === 'string' ? beat.impact.trim() : ''

  return [
    title ? `Chapter ${beatIndex + 1}: ${title}.` : `Chapter ${beatIndex + 1}.`,
    era ? `${era}.` : '',
    synopsis,
    impact ? `Impact: ${impact}` : '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim()
}

async function generateShareBeatAudio(params: {
  sessionId: string
  projectId: string
  language: string
  voiceId: string
  directorNotes?: string
  payload: BlueprintSessionPayload
}): Promise<{
  beatAudioByLanguage: Record<string, BlueprintBeatAudioMap>
  beatTranslations: Record<string, Record<string, string>>
} | null> {
  const rawBeats = Array.isArray(params.payload.treatment?.beats)
    ? (params.payload.treatment.beats as Array<Record<string, unknown>>)
    : []
  if (rawBeats.length === 0) return null

  const beats = rawBeats.slice(0, 16)
  const existingForLang: BlueprintBeatAudioMap = {
    ...(params.payload.beatAudioByLanguage?.[params.language] || {}),
  }
  const transForLang: Record<string, string> = {
    ...(params.payload.beatTranslations?.[params.language] || {}),
  }

  for (let i = 0; i < beats.length; i++) {
    const key = String(i)
    const rawText = buildSingleBeatNarrationText(beats[i]!, i)
    if (!rawText) continue

    let speakableText = rawText
    try {
      speakableText = await translateBlueprintNarration(rawText, params.language)
    } catch (err) {
      console.error(`[generateShareBeatAudio] translate beat ${i}:`, err)
      if (params.language !== DEFAULT_SHARE_AUDIO_LANGUAGE) continue
    }

    transForLang[key] = speakableText
    const textHash = hashForLanguage(
      hashShareAudioContent(speakableText, params.voiceId, params.directorNotes),
      params.language
    )

    const existing = existingForLang[key]
    if (existing?.url && existing.textHash === textHash) {
      continue
    }

    try {
      const buffer = await synthesizeSectionMp3(
        speakableText,
        params.voiceId,
        params.directorNotes,
        params.language
      )
      if (!buffer.length) continue
      const filename = `audio/blueprint-share/${params.projectId}/${params.sessionId}/${params.language}/beat-${i}.mp3`
      const blob = await put(filename, buffer, {
        access: 'public',
        contentType: 'audio/mpeg',
        addRandomSuffix: false,
      })
      existingForLang[key] = {
        url: blob.url,
        textHash,
      }
    } catch (err) {
      console.error(`[generateShareBeatAudio] beat ${i} failed:`, err)
    }
  }

  return {
    beatAudioByLanguage: {
      ...(params.payload.beatAudioByLanguage || {}),
      [params.language]: existingForLang,
    },
    beatTranslations: {
      ...(params.payload.beatTranslations || {}),
      [params.language]: transForLang,
    },
  }
}

export async function runShareSectionAudioGeneration(
  sessionId: string,
  options?: RunShareSectionAudioOptions
): Promise<RunShareSectionAudioResult> {
  if (!isGeminiTtsConfigured()) {
    await patchSessionSectionAudio(sessionId, { sectionAudioStatus: 'skipped' })
    return { skipped: true, status: 'skipped' }
  }

  const session = await CollabSession.findByPk(sessionId)
  if (!session) return { skipped: true }

  let payload = getPayload(session)
  if (!payload) return { skipped: true }

  payload = await recoverStaleSectionAudioIfNeeded(sessionId, payload)

  if (payload.shareSettings?.allowTts === false) {
    await patchSessionSectionAudio(sessionId, { sectionAudioStatus: 'skipped' })
    return { skipped: true, status: 'skipped' }
  }

  const language =
    options?.language || payload.sectionAudioLanguage || DEFAULT_SHARE_AUDIO_LANGUAGE
  const voiceId = normalizeBlueprintGeminiVoiceId(
    options?.voiceId || payload.sectionAudioVoiceId
  )
  const directorNotes =
    options?.directorNotes !== undefined
      ? options.directorNotes
      : payload.sectionAudioDirectorNotes

  if (options?.voiceId || options?.directorNotes !== undefined) {
    await patchSessionSectionAudio(sessionId, {
      sectionAudioVoiceId: voiceId,
      sectionAudioDirectorNotes: directorNotes,
    })
    payload = {
      ...payload,
      sectionAudioVoiceId: voiceId,
      sectionAudioDirectorNotes: directorNotes,
    }
  }

  const plan = planWithLanguageHashes(
    computeSectionNarrationPlan(payload.treatment),
    language,
    voiceId,
    directorNotes
  )
  const existingAudio = getSectionAudioForLanguage(payload, language)

  if (isShareSectionAudioCurrent(existingAudio, payload.sectionAudioStatus, plan)) {
    const resonance = await generateResonanceShareAudio({
      sessionId,
      projectId: payload.projectId,
      language,
      voiceId,
      directorNotes,
      payload,
    })
    const beatAudio = await generateShareBeatAudio({
      sessionId,
      projectId: payload.projectId,
      language,
      voiceId,
      directorNotes,
      payload,
    })
    if (resonance || beatAudio) {
      await patchSessionSectionAudio(sessionId, {
        ...(resonance
          ? {
              resonanceAudioByLanguage: resonance.resonanceAudioByLanguage,
              resonanceTranslations: resonance.resonanceTranslations,
            }
          : {}),
        ...(beatAudio
          ? {
              beatAudioByLanguage: beatAudio.beatAudioByLanguage,
              beatTranslations: beatAudio.beatTranslations,
            }
          : {}),
      })
    }
    console.info(`[runShareSectionAudioGeneration] up-to-date session=${sessionId} lang=${language}`)
    return {
      skipped: true,
      status: payload.sectionAudioStatus,
      sectionAudio: existingAudio,
      language,
    }
  }

  const startedAt = new Date().toISOString()

  await patchSessionSectionAudio(
    sessionId,
    {
      sectionAudioStatus: 'pending',
      sectionAudioStartedAt: startedAt,
      sectionAudioLanguage: language,
    },
    { language }
  )

  try {
    const { sectionAudio, sectionTranslations, status } = await generateShareSectionAudio({
      sessionId,
      projectId: payload.projectId,
      treatment: payload.treatment,
      language,
      voiceId,
      directorNotes,
      existingAudio,
      onSectionSaved: async (partial, partialTranslations) => {
        const prevByLang = payload!.sectionAudioByLanguage || {}
        const prevTrans = payload!.sectionTranslations || {}
        await patchSessionSectionAudio(
          sessionId,
          {
            sectionAudio: partial,
            sectionAudioStatus: 'pending',
            sectionAudioStartedAt: startedAt,
            sectionAudioByLanguage: { ...prevByLang, [language]: partial },
            sectionTranslations: {
              ...prevTrans,
              [language]: { ...(prevTrans[language] || {}), ...partialTranslations },
            },
          },
          { mergeSectionAudio: true, language }
        )
      },
    })

    const prevByLang = payload.sectionAudioByLanguage || {}
    const prevTrans = payload.sectionTranslations || {}

    const resonance = await generateResonanceShareAudio({
      sessionId,
      projectId: payload.projectId,
      language,
      voiceId,
      directorNotes,
      payload,
    })

    const beatAudio = await generateShareBeatAudio({
      sessionId,
      projectId: payload.projectId,
      language,
      voiceId,
      directorNotes,
      payload,
    })

    await patchSessionSectionAudio(sessionId, {
      sectionAudio: sectionAudio,
      sectionAudioByLanguage: { ...prevByLang, [language]: sectionAudio },
      sectionTranslations: {
        ...prevTrans,
        [language]: sectionTranslations,
      },
      sectionAudioStatus: status,
      sectionAudioVoiceId: voiceId,
      sectionAudioDirectorNotes: directorNotes,
      sectionAudioLanguage: language,
      sectionAudioGeneratedAt: new Date().toISOString(),
      ...(resonance
        ? {
            resonanceAudioByLanguage: resonance.resonanceAudioByLanguage,
            resonanceTranslations: resonance.resonanceTranslations,
          }
        : {}),
      ...(beatAudio
        ? {
            beatAudioByLanguage: beatAudio.beatAudioByLanguage,
            beatTranslations: beatAudio.beatTranslations,
          }
        : {}),
    })

    return { skipped: false, status, sectionAudio, language }
  } catch (err) {
    console.error('[runShareSectionAudioGeneration]', err)
    await patchSessionSectionAudio(sessionId, { sectionAudioStatus: 'failed' })
    return { skipped: false, status: 'failed', language }
  }
}

/** Alias for manual refresh routes. */
export const scheduleShareSectionAudioGeneration = runShareSectionAudioGeneration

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
import {
  translateBlueprintNarration,
  translateBlueprintNarrationBatch,
} from './translateBlueprintNarration'
import { buildBlueprintARNarrationText } from './arNarrationText'
import { stripLeadingChapterNumber } from './beatFormatting'
import {
  DEFAULT_SHARE_AUDIO_LANGUAGE,
  PHANTOM_PENDING_MS,
  getSectionAudioForLanguage,
  hashForLanguage,
  sanitizeBeatAudioMapForLanguage,
  sanitizeResonanceAudioEntryForLanguage,
  sanitizeSectionAudioMapForLanguage,
} from './shareAudioPayload'
import {
  BLUEPRINT_NARRATION_STYLE_VERSION,
  findCachedNarrationAudio,
  hashNarrationAudio,
  narrationAudioPathname,
  storeNarrationAudio,
} from './narrationAudioCache'
import { buildBlueprintNarrationPromptParts } from './blueprintEmotionalDirection'
import {
  createSequentialAudioPacer,
  isTtsRateLimitError,
  SHARE_AUDIO_INTER_ITEM_DELAY_MS,
  SHARE_AUDIO_RATE_LIMIT_COOLDOWN_MS,
  SHARE_AUDIO_RATE_LIMIT_PACE_MS,
  SHARE_AUDIO_TIME_BUDGET_MS,
  type SequentialAudioPacer,
} from './blueprintAudioPacer'
import { buildBlueprintChapterMusicPrompt } from './chapterBackgroundMusic'
import {
  buildLyria3Prompt,
  callLyria3,
  LYRIA_3_CLIP_MODEL,
  LYRIA_3_PRO_MODEL,
  lyriaBlobMeta,
} from '@/lib/audio/lyriaClient'
import { getVertexAIAuthToken } from '@/lib/vertexai/client'

/**
 * Mark in-flight jobs with no heartbeat update older than this as failed.
 * Because `sectionAudioStartedAt` refreshes on every section attempt/save,
 * before Audience Resonance synthesis, and on beat checkpoints, an active run
 * never hits this ceiling while a killed serverless function recovers in ~4m
 * instead of locking out the creator for 15 minutes.
 */
export const STALE_PENDING_MS = 4 * 60 * 1000

/**
 * Smaller UTF-8 byte chunk budget for share section narration.
 * Splitting long sections (e.g. `story`, `beats`, `characters`) into ~1,600-byte
 * (~250-word) chunks keeps each Gemini-TTS call around 8-18s instead of 40-60s,
 * preventing single-chunk HTTP timeouts.
 */
export const SHARE_SECTION_CHUNK_BYTES = 1600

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

/** Hash input for share audio cache (style version + text + voice + director notes + optional scene direction). */
export function hashShareAudioContent(
  speakableText: string,
  voiceId: string,
  directorNotes?: string,
  sceneDirection?: string
): string {
  const notes = (directorNotes ?? '').trim()
  const scene = (sceneDirection ?? '').trim()
  const base = `${BLUEPRINT_NARRATION_STYLE_VERSION}|${speakableText}|${voiceId}|${notes}`
  return hashSectionNarrationText(scene ? `${base}|${scene}` : base)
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

function resolveSharedNarrationCachePathname(
  text: string,
  voiceId: string,
  directorNotes?: string,
  language?: string,
  sceneDirection?: string
): string {
  const normalizedVoice = normalizeBlueprintGeminiVoiceId(voiceId)
  const languageCode = resolveGeminiTtsLanguageCode(language || DEFAULT_SHARE_AUDIO_LANGUAGE)
  const model = process.env.GEMINI_TTS_MODEL?.trim() || DEFAULT_GEMINI_TTS_MODEL
  return narrationAudioPathname(
    hashNarrationAudio({
      text,
      voiceId: normalizedVoice,
      directorNotes,
      sceneDirection,
      languageCode,
      model,
    })
  )
}

async function lookupSharedNarrationCache(
  text: string,
  voiceId: string,
  directorNotes?: string,
  language?: string,
  sceneDirection?: string
): Promise<string | null> {
  const pathname = resolveSharedNarrationCachePathname(
    text,
    voiceId,
    directorNotes,
    language,
    sceneDirection
  )
  return findCachedNarrationAudio(pathname)
}

async function saveSharedNarrationCache(
  buffer: Buffer,
  text: string,
  voiceId: string,
  directorNotes?: string,
  language?: string,
  sceneDirection?: string
): Promise<void> {
  if (!buffer.length) return
  try {
    const pathname = resolveSharedNarrationCachePathname(
      text,
      voiceId,
      directorNotes,
      language,
      sceneDirection
    )
    await storeNarrationAudio(pathname, buffer)
  } catch {
    // Best-effort shared cache population; never fail share publishing
  }
}

async function synthesizeSectionMp3(
  text: string,
  voiceId: string,
  directorNotes?: string,
  language?: string,
  pacer?: SequentialAudioPacer,
  options?: { sceneDirection?: string; deliveryCues?: string[]; deadlineAt?: number }
): Promise<Buffer> {
  const chunks = chunkNarrationText(text, SHARE_SECTION_CHUNK_BYTES)
  if (chunks.length === 0) return Buffer.alloc(0)
  const normalizedVoice = normalizeBlueprintGeminiVoiceId(voiceId)
  const languageCode = resolveGeminiTtsLanguageCode(language || DEFAULT_SHARE_AUDIO_LANGUAGE)
  const activePacer =
    pacer ??
    createSequentialAudioPacer({
      baseDelayMs: SHARE_AUDIO_INTER_ITEM_DELAY_MS,
      throttledDelayMs: SHARE_AUDIO_RATE_LIMIT_PACE_MS,
      rateLimitCooldownMs: SHARE_AUDIO_RATE_LIMIT_COOLDOWN_MS,
    })
  const buffers: Buffer[] = []
  for (let i = 0; i < chunks.length; i++) {
    if (options?.deadlineAt && Date.now() >= options.deadlineAt) {
      throw new Error('Share audio time budget reached before chunk synthesis')
    }
    let buf: Buffer | null = null
    for (let attempt = 0; attempt < 2; attempt++) {
      await activePacer.waitBeforeNext()
      const t0 = Date.now()
      const remainingMs = options?.deadlineAt ? options.deadlineAt - Date.now() : 65_000
      const chunkTimeoutMs = Math.max(20_000, Math.min(65_000, remainingMs))
      try {
        buf = await synthesizeGeminiFlashMp3({
          text: chunks[i]!,
          voiceId: normalizedVoice,
          audioType: 'narration',
          directorNotes,
          sceneDirection: options?.sceneDirection,
          deliveryCues: options?.deliveryCues,
          languageCode,
          timeoutMs: chunkTimeoutMs,
          maxRetries: 1,
        })
        console.info(
          `[generateShareSectionAudio] gemini chunk ${i + 1}/${chunks.length} voice=${normalizedVoice} model=${DEFAULT_GEMINI_TTS_MODEL} lang=${languageCode} ms=${Date.now() - t0}`
        )
        break
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        const isTimeout = /timed out|timeout/i.test(msg)
        if (attempt === 0 && isTtsRateLimitError(err)) {
          const cooldownMs = activePacer.noteRateLimit()
          console.warn(
            `[generateShareSectionAudio] 429 on chunk ${i + 1}/${chunks.length} — cooling down ${cooldownMs}ms before retry`
          )
          continue
        }
        if (attempt === 0 && isTimeout && (!options?.deadlineAt || options.deadlineAt - Date.now() > 35_000)) {
          console.warn(
            `[generateShareSectionAudio] timeout on chunk ${i + 1}/${chunks.length} (${chunkTimeoutMs}ms) — retrying once`
          )
          continue
        }
        throw err
      }
    }
    if (buf) buffers.push(buf)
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
  pacer?: SequentialAudioPacer
  deadlineAt?: number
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
  failedCount: number
  lastError?: string
  language: string
  hasRemaining?: boolean
}

export async function generateShareSectionAudio(
  params: GenerateShareSectionAudioParams
): Promise<GenerateShareSectionAudioResult> {
  const language = params.language || DEFAULT_SHARE_AUDIO_LANGUAGE
  const voiceId = normalizeBlueprintGeminiVoiceId(params.voiceId)
  const directorNotes = params.directorNotes
  const plan = computeSectionNarrationPlan(params.treatment)
  const sectionAudio: BlueprintSectionAudioMap = sanitizeSectionAudioMapForLanguage(
    params.existingAudio,
    language
  )
  const sectionTranslations: BlueprintSectionTranslationsMap = {}
  const pacer =
    params.pacer ??
    createSequentialAudioPacer({
      baseDelayMs: SHARE_AUDIO_INTER_ITEM_DELAY_MS,
      throttledDelayMs: SHARE_AUDIO_RATE_LIMIT_PACE_MS,
      rateLimitCooldownMs: SHARE_AUDIO_RATE_LIMIT_COOLDOWN_MS,
    })
  let attempted = 0
  let succeeded = 0
  let failedCount = 0
  let lastError: string | undefined
  let hasRemaining = false

  // Translate all Blueprint sections in ONE batched request (uses cached Vertex
  // service-account path first, avoiding per-section Google Translate v2 403s).
  let translatedPlanTexts: string[] | null = null
  if (language === DEFAULT_SHARE_AUDIO_LANGUAGE) {
    translatedPlanTexts = plan.map((p) => p.text)
  } else {
    try {
      translatedPlanTexts = await translateBlueprintNarrationBatch(
        plan.map((p) => p.text),
        language
      )
    } catch (err) {
      console.error('[generateShareSectionAudio] batch translate failed:', err)
      translatedPlanTexts = null
    }
  }

  for (let planIdx = 0; planIdx < plan.length; planIdx++) {
    const { section, text } = plan[planIdx]!
    attempted++
    let speakableText = translatedPlanTexts?.[planIdx] ?? text
    if (language !== DEFAULT_SHARE_AUDIO_LANGUAGE && !translatedPlanTexts) {
      try {
        speakableText = await translateBlueprintNarration(text, language)
      } catch (err) {
        console.error(`[generateShareSectionAudio] translate ${section}:`, err)
        continue
      }
    }

    sectionTranslations[section] = speakableText
    // Hash English source text with language prefix so it matches planWithLanguageHashes()
    // across all languages (avoiding spurious non-English cache misses), while also accepting
    // legacy translated-text hashes already stored in existing share payloads.
    const sourceTextHash = hashForLanguage(
      hashShareAudioContent(text, voiceId, directorNotes),
      language
    )
    const translatedTextHash =
      speakableText === text
        ? sourceTextHash
        : hashForLanguage(hashShareAudioContent(speakableText, voiceId, directorNotes), language)

    const existing = sectionAudio[section]
    if (
      existing?.url &&
      (existing.textHash === sourceTextHash || existing.textHash === translatedTextHash)
    ) {
      if (existing.textHash !== sourceTextHash) {
        sectionAudio[section] = { ...existing, textHash: sourceTextHash }
      }
      succeeded++
      continue
    }

    if (params.deadlineAt && Date.now() >= params.deadlineAt) {
      hasRemaining = true
      continue
    }

    const t0 = Date.now()
    console.info(
      `[generateShareSectionAudio] start section=${section} lang=${language} session=${params.sessionId}`
    )

    try {
      const sectionDirection = buildBlueprintNarrationPromptParts({
        text,
        section,
        treatment: params.treatment,
        userDirectorNotes: directorNotes,
      })

      // Reuse shared narration Blob cache if Studio or a prior run already synthesized this clip.
      const cachedUrl = await lookupSharedNarrationCache(
        speakableText,
        voiceId,
        sectionDirection.directorNotes,
        language,
        sectionDirection.sceneDirection
      )
      let audioUrl = cachedUrl

      if (!audioUrl) {
        const buffer = await synthesizeSectionMp3(
          speakableText,
          voiceId,
          sectionDirection.directorNotes,
          language,
          pacer,
          {
            sceneDirection: sectionDirection.sceneDirection,
            deliveryCues: sectionDirection.deliveryCues,
            deadlineAt: params.deadlineAt,
          }
        )
        if (!buffer.length) continue

        const filename = `audio/blueprint-share/${params.projectId}/${params.sessionId}/${language}/${section}.mp3`
        const blob = await put(filename, buffer, {
          access: 'public',
          contentType: 'audio/mpeg',
          addRandomSuffix: false,
          allowOverwrite: true,
        })
        audioUrl = blob.url
        void saveSharedNarrationCache(
          buffer,
          speakableText,
          voiceId,
          sectionDirection.directorNotes,
          language,
          sectionDirection.sceneDirection
        )
      }

      console.info(
        `[generateShareSectionAudio] done section=${section} lang=${language} cached=${Boolean(cachedUrl)} ms=${Date.now() - t0}`
      )

      sectionAudio[section] = {
        url: audioUrl,
        textHash: sourceTextHash,
        durationMs: undefined,
      }
      succeeded++

      if (params.onSectionSaved) {
        await params.onSectionSaved({ ...sectionAudio }, { ...sectionTranslations })
      }
    } catch (err) {
      failedCount++
      lastError = err instanceof Error ? err.message : String(err)
      if (isTtsRateLimitError(err)) {
        pacer.noteRateLimit()
        hasRemaining = true
      }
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
    failedCount,
    lastError,
    language,
    hasRemaining,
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
      | 'chapterMusicUrl'
      | 'chapterMusicMood'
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
    ? sanitizeSectionAudioMapForLanguage(patch.sectionAudio, lang)
    : undefined
  const byLang: Record<string, BlueprintSectionAudioMap> = { ...(raw.sectionAudioByLanguage || {}) }

  if (patch.sectionAudioByLanguage) {
    for (const [code, map] of Object.entries(patch.sectionAudioByLanguage)) {
      const cleanIncoming = sanitizeSectionAudioMapForLanguage(map, code)
      byLang[code] = options?.mergeSectionAudio
        ? { ...sanitizeSectionAudioMapForLanguage(byLang[code], code), ...cleanIncoming }
        : cleanIncoming
    }
  }

  if (sectionAudio) {
    const existingForLang = sanitizeSectionAudioMapForLanguage(byLang[lang], lang)
    sectionAudio = options?.mergeSectionAudio
      ? { ...existingForLang, ...sectionAudio }
      : sectionAudio
    byLang[lang] = sectionAudio
  }

  const translations: Record<string, BlueprintSectionTranslationsMap> = {
    ...(raw.sectionTranslations || {}),
  }
  if (patch.sectionTranslations) {
    for (const [code, map] of Object.entries(patch.sectionTranslations)) {
      translations[code] = { ...(translations[code] || {}), ...(map || {}) }
    }
  }

  const beatAudioByLang = { ...(raw.beatAudioByLanguage || {}) }
  if (patch.beatAudioByLanguage) {
    for (const [code, map] of Object.entries(patch.beatAudioByLanguage)) {
      const cleanIncoming = sanitizeBeatAudioMapForLanguage(map, code)
      beatAudioByLang[code] = {
        ...sanitizeBeatAudioMapForLanguage(beatAudioByLang[code], code),
        ...cleanIncoming,
      }
    }
  }

  const beatTranslations = { ...(raw.beatTranslations || {}) }
  if (patch.beatTranslations) {
    for (const [code, map] of Object.entries(patch.beatTranslations)) {
      beatTranslations[code] = { ...(beatTranslations[code] || {}), ...(map || {}) }
    }
  }

  const resonanceAudioByLang = { ...(raw.resonanceAudioByLanguage || {}) }
  if (patch.resonanceAudioByLanguage) {
    for (const [code, entry] of Object.entries(patch.resonanceAudioByLanguage)) {
      const cleanEntry = sanitizeResonanceAudioEntryForLanguage(entry, code)
      if (cleanEntry) resonanceAudioByLang[code] = cleanEntry
    }
  }

  const resonanceTranslations = { ...(raw.resonanceTranslations || {}) }
  if (patch.resonanceTranslations) {
    Object.assign(resonanceTranslations, patch.resonanceTranslations)
  }

  // Only mirror into the legacy flat `sectionAudio` slot for the default language ('en'),
  // so generating Spanish or other languages never contaminates legacy English fallback reads.
  const nextLegacySectionAudio =
    lang === DEFAULT_SHARE_AUDIO_LANGUAGE && sectionAudio
      ? sectionAudio
      : raw.sectionAudio
        ? sanitizeSectionAudioMapForLanguage(raw.sectionAudio, DEFAULT_SHARE_AUDIO_LANGUAGE)
        : undefined

  const next: BlueprintSessionPayload = {
    ...raw,
    ...patch,
    sectionAudioLanguage: patch.sectionAudioLanguage ?? lang,
    sectionAudioByLanguage: byLang,
    sectionTranslations: patch.sectionTranslations ? translations : raw.sectionTranslations,
    ...(patch.beatAudioByLanguage ? { beatAudioByLanguage: beatAudioByLang } : {}),
    ...(patch.beatTranslations ? { beatTranslations } : {}),
    ...(patch.resonanceAudioByLanguage ? { resonanceAudioByLanguage: resonanceAudioByLang } : {}),
    ...(patch.resonanceTranslations ? { resonanceTranslations } : {}),
    ...(nextLegacySectionAudio ? { sectionAudio: nextLegacySectionAudio } : {}),
  }
  await session.update({ payload: next })
}

export type ShareAudioGenerationScope = 'sections' | 'beats' | 'all'

export type RunShareSectionAudioResult = {
  skipped: boolean
  status?: BlueprintSectionAudioStatus
  sectionAudio?: BlueprintSectionAudioMap
  language?: string
  hasRemaining?: boolean
  rateLimited?: boolean
  failedCount?: number
  lastError?: string
}

export type RunShareSectionAudioOptions = {
  language?: string
  voiceId?: string
  directorNotes?: string
  /** Optional phased execution: 'sections' (overview/premise/tone/beats/chars/world + resonance), 'beats' (chapters), or 'all' (default). */
  scope?: ShareAudioGenerationScope
}

async function generateResonanceShareAudio(params: {
  sessionId: string
  projectId: string
  language: string
  voiceId: string
  directorNotes?: string
  payload: BlueprintSessionPayload
  pacer?: SequentialAudioPacer
  deadlineAt?: number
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

  if (params.deadlineAt && Date.now() >= params.deadlineAt) {
    return null
  }

  try {
    const resonanceDirection = buildBlueprintNarrationPromptParts({
      text,
      section: 'resonance',
      treatment: params.payload.treatment,
      userDirectorNotes: params.directorNotes,
    })
    const cachedUrl = await lookupSharedNarrationCache(
      speakableText,
      params.voiceId,
      resonanceDirection.directorNotes,
      params.language,
      resonanceDirection.sceneDirection
    )
    let audioUrl = cachedUrl
    if (!audioUrl) {
      const buffer = await synthesizeSectionMp3(
        speakableText,
        params.voiceId,
        resonanceDirection.directorNotes,
        params.language,
        params.pacer,
        {
          sceneDirection: resonanceDirection.sceneDirection,
          deliveryCues: resonanceDirection.deliveryCues,
          deadlineAt: params.deadlineAt,
        }
      )
      if (!buffer.length) return null
      const filename = `audio/blueprint-share/${params.projectId}/${params.sessionId}/${params.language}/resonance.mp3`
      const blob = await put(filename, buffer, {
        access: 'public',
        contentType: 'audio/mpeg',
        addRandomSuffix: false,
        allowOverwrite: true,
      })
      audioUrl = blob.url
      void saveSharedNarrationCache(
        buffer,
        speakableText,
        params.voiceId,
        resonanceDirection.directorNotes,
        params.language,
        resonanceDirection.sceneDirection
      )
    }
    return {
      resonanceAudioByLanguage: {
        ...(params.payload.resonanceAudioByLanguage || {}),
        [params.language]: { url: audioUrl, textHash },
      },
      resonanceTranslations: translations,
    }
  } catch (err) {
    if (isTtsRateLimitError(err)) {
      params.pacer?.noteRateLimit()
    }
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
  pacer?: SequentialAudioPacer
  deadlineAt?: number
  onBeatSaved?: (
    beatAudioByLanguage: Record<string, BlueprintBeatAudioMap>,
    beatTranslations: Record<string, Record<string, string>>
  ) => Promise<void>
}): Promise<{
  beatAudioByLanguage: Record<string, BlueprintBeatAudioMap>
  beatTranslations: Record<string, Record<string, string>>
  hasRemaining: boolean
  failedCount: number
  lastError?: string
} | null> {
  const rawBeats = Array.isArray(params.payload.treatment?.beats)
    ? (params.payload.treatment.beats as Array<Record<string, unknown>>)
    : []
  if (rawBeats.length === 0) return null

  const beats = rawBeats.slice(0, 24)
  const existingForLang: BlueprintBeatAudioMap = sanitizeBeatAudioMapForLanguage(
    params.payload.beatAudioByLanguage?.[params.language],
    params.language
  )
  const transForLang: Record<string, string> = {
    ...(params.payload.beatTranslations?.[params.language] || {}),
  }
  const pacer =
    params.pacer ??
    createSequentialAudioPacer({
      baseDelayMs: SHARE_AUDIO_INTER_ITEM_DELAY_MS,
      throttledDelayMs: SHARE_AUDIO_RATE_LIMIT_PACE_MS,
      rateLimitCooldownMs: SHARE_AUDIO_RATE_LIMIT_COOLDOWN_MS,
    })

  let hasRemaining = false
  let failedCount = 0
  let lastError: string | undefined
  let savedBeatCount = 0
  let unsavedBeatWrites = 0

  // Build all raw chapter scripts upfront and translate all missing beats in ONE
  // batched call (reusing cached Vertex/DB translations and avoiding 15+ individual
  // v2 REST calls that hit 403 User Rate Limit Exceeded).
  const rawBeatTexts = beats.map((beat, i) => buildSingleBeatNarrationText(beat, i))
  const indicesNeedingTranslation: number[] = []
  const textsNeedingTranslation: string[] = []
  const resolvedBeatTexts: Array<string | null> = rawBeatTexts.map((rawText, i) => {
    if (!rawText) return null
    if (params.language === DEFAULT_SHARE_AUDIO_LANGUAGE) return rawText
    const key = String(i)
    const cachedTrans = transForLang[key]?.trim()
    const cachedAudio = existingForLang[key]
    if (cachedTrans && cachedAudio?.url) {
      return cachedTrans
    }
    indicesNeedingTranslation.push(i)
    textsNeedingTranslation.push(rawText)
    return null
  })

  if (textsNeedingTranslation.length > 0) {
    try {
      const batchTranslated = await translateBlueprintNarrationBatch(
        textsNeedingTranslation,
        params.language
      )
      indicesNeedingTranslation.forEach((beatIdx, pos) => {
        resolvedBeatTexts[beatIdx] = batchTranslated[pos] ?? rawBeatTexts[beatIdx] ?? null
      })
    } catch (err) {
      console.error('[generateShareBeatAudio] batch translate failed:', err)
    }
  }

  for (let i = 0; i < beats.length; i++) {
    const key = String(i)
    const rawBeat = beats[i]!
    const rawText = rawBeatTexts[i]
    if (!rawText) continue

    let speakableText = resolvedBeatTexts[i]
    if (!speakableText) {
      try {
        speakableText = await translateBlueprintNarration(rawText, params.language)
      } catch (err) {
        console.error(`[generateShareBeatAudio] translate beat ${i}:`, err)
        if (params.language !== DEFAULT_SHARE_AUDIO_LANGUAGE) continue
        speakableText = rawText
      }
    }

    const beatDirection = buildBlueprintNarrationPromptParts({
      text: rawText,
      beatContext: {
        title: typeof rawBeat.title === 'string' ? stripLeadingChapterNumber(rawBeat.title.trim()) : undefined,
        synopsis:
          typeof rawBeat.synopsis === 'string' && rawBeat.synopsis.trim()
            ? rawBeat.synopsis.trim()
            : typeof rawBeat.intent === 'string'
              ? rawBeat.intent.trim()
              : undefined,
        intent: typeof rawBeat.intent === 'string' ? rawBeat.intent.trim() : undefined,
        impact: typeof rawBeat.impact === 'string' ? rawBeat.impact.trim() : undefined,
        eraOrAge: typeof rawBeat.eraOrAge === 'string' ? rawBeat.eraOrAge.trim() : undefined,
        settingHint: typeof rawBeat.settingHint === 'string' ? rawBeat.settingHint.trim() : undefined,
        index: i,
        totalBeats: beats.length,
      },
      treatment: params.payload.treatment,
      userDirectorNotes: params.directorNotes,
    })

    transForLang[key] = speakableText
    const sourceTextHash = hashForLanguage(
      hashShareAudioContent(
        rawText,
        params.voiceId,
        beatDirection.directorNotes,
        beatDirection.sceneDirection
      ),
      params.language
    )
    const translatedTextHash =
      speakableText === rawText
        ? sourceTextHash
        : hashForLanguage(
            hashShareAudioContent(
              speakableText,
              params.voiceId,
              beatDirection.directorNotes,
              beatDirection.sceneDirection
            ),
            params.language
          )

    const existing = existingForLang[key]
    if (
      existing?.url &&
      (existing.textHash === sourceTextHash || existing.textHash === translatedTextHash)
    ) {
      if (existing.textHash !== sourceTextHash) {
        existingForLang[key] = { ...existing, textHash: sourceTextHash }
      }
      continue
    }

    if (params.deadlineAt && Date.now() >= params.deadlineAt) {
      hasRemaining = true
      continue
    }

    try {
      const cachedUrl = await lookupSharedNarrationCache(
        speakableText,
        params.voiceId,
        beatDirection.directorNotes,
        params.language,
        beatDirection.sceneDirection
      )
      let audioUrl = cachedUrl
      if (!audioUrl) {
        const buffer = await synthesizeSectionMp3(
          speakableText,
          params.voiceId,
          beatDirection.directorNotes,
          params.language,
          pacer,
          {
            sceneDirection: beatDirection.sceneDirection,
            deliveryCues: beatDirection.deliveryCues,
            deadlineAt: params.deadlineAt,
          }
        )
        if (!buffer.length) continue
        const filename = `audio/blueprint-share/${params.projectId}/${params.sessionId}/${params.language}/beat-${i}.mp3`
        const blob = await put(filename, buffer, {
          access: 'public',
          contentType: 'audio/mpeg',
          addRandomSuffix: false,
          allowOverwrite: true,
        })
        audioUrl = blob.url
        void saveSharedNarrationCache(
          buffer,
          speakableText,
          params.voiceId,
          beatDirection.directorNotes,
          params.language,
          beatDirection.sceneDirection
        )
      }
      existingForLang[key] = {
        url: audioUrl,
        textHash: sourceTextHash,
      }
      savedBeatCount += 1
      unsavedBeatWrites += 1

      // Persist incrementally on the first beat, every 2 beats, and the final beat
      // so chapters turn playable live while cutting JSONB write amplification in half.
      const isLastBeat = i === beats.length - 1
      if (params.onBeatSaved && (savedBeatCount === 1 || unsavedBeatWrites >= 2 || isLastBeat)) {
        unsavedBeatWrites = 0
        await params.onBeatSaved(
          {
            [params.language]: { ...existingForLang },
          },
          {
            [params.language]: { ...transForLang },
          }
        )
      }
    } catch (err) {
      failedCount += 1
      lastError = err instanceof Error ? err.message : String(err)
      if (isTtsRateLimitError(err)) {
        pacer.noteRateLimit()
        hasRemaining = true
      }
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
    hasRemaining,
    failedCount,
    lastError,
  }
}

/**
 * Zero-cost cache hydration for Blueprint Storyboard Player chapters.
 * Checks the shared Vercel Blob narration cache (populated when the creator
 * previews chapters in Studio) without invoking any TTS or translation APIs.
 */
export async function hydrateCachedShareBeatAudio(params: {
  treatment: Record<string, unknown> | undefined
  language?: string
  voiceId?: string
  directorNotes?: string
  existingBeatAudioByLanguage?: Record<string, BlueprintBeatAudioMap>
}): Promise<{
  beatAudioByLanguage: Record<string, BlueprintBeatAudioMap>
  hydratedCount: number
}> {
  const language = params.language || DEFAULT_SHARE_AUDIO_LANGUAGE
  const voiceId = normalizeBlueprintGeminiVoiceId(params.voiceId)
  const existingByLang = params.existingBeatAudioByLanguage || {}
  const existingForLang: BlueprintBeatAudioMap = { ...(existingByLang[language] || {}) }

  const rawBeats = Array.isArray(params.treatment?.beats)
    ? (params.treatment.beats as Array<Record<string, unknown>>).slice(0, 24)
    : []
  if (rawBeats.length === 0 || language !== DEFAULT_SHARE_AUDIO_LANGUAGE) {
    return { beatAudioByLanguage: existingByLang, hydratedCount: 0 }
  }

  let hydratedCount = 0
  await Promise.all(
    rawBeats.map(async (beat, i) => {
      const key = String(i)
      const speakableText = buildSingleBeatNarrationText(beat, i)
      if (!speakableText) return
      const beatDirection = buildBlueprintNarrationPromptParts({
        text: speakableText,
        beatContext: {
          title: typeof beat.title === 'string' ? stripLeadingChapterNumber(beat.title.trim()) : undefined,
          synopsis:
            typeof beat.synopsis === 'string' && beat.synopsis.trim()
              ? beat.synopsis.trim()
              : typeof beat.intent === 'string'
                ? beat.intent.trim()
                : undefined,
          intent: typeof beat.intent === 'string' ? beat.intent.trim() : undefined,
          impact: typeof beat.impact === 'string' ? beat.impact.trim() : undefined,
          eraOrAge: typeof beat.eraOrAge === 'string' ? beat.eraOrAge.trim() : undefined,
          settingHint: typeof beat.settingHint === 'string' ? beat.settingHint.trim() : undefined,
          index: i,
          totalBeats: rawBeats.length,
        },
        treatment: params.treatment,
        userDirectorNotes: params.directorNotes,
      })
      const textHash = hashForLanguage(
        hashShareAudioContent(
          speakableText,
          voiceId,
          beatDirection.directorNotes,
          beatDirection.sceneDirection
        ),
        language
      )
      if (existingForLang[key]?.url && existingForLang[key]?.textHash === textHash) {
        return
      }
      try {
        const cachedUrl = await lookupSharedNarrationCache(
          speakableText,
          voiceId,
          beatDirection.directorNotes,
          language,
          beatDirection.sceneDirection
        )
        if (cachedUrl) {
          existingForLang[key] = { url: cachedUrl, textHash }
          hydratedCount += 1
        }
      } catch {
        // Non-blocking best-effort cache probe
      }
    })
  )

  if (hydratedCount === 0) {
    return { beatAudioByLanguage: existingByLang, hydratedCount: 0 }
  }

  return {
    beatAudioByLanguage: {
      ...existingByLang,
      [language]: existingForLang,
    },
    hydratedCount,
  }
}

/**
 * Generate a single instrumental film underscore track for chapter narrations
 * (once per Blueprint share, creator-triggered only, shared across all languages).
 * Best-effort: if Vertex Lyria is unavailable or busy, returns the resolved mood
 * so the share viewer seamlessly plays the genre-matched underscore fallback.
 */
async function generateShareChapterMusic(params: {
  sessionId: string
  projectId: string
  payload: BlueprintSessionPayload
  deadlineAt?: number
}): Promise<{ chapterMusicUrl?: string; chapterMusicMood: string }> {
  const { mood, prompt: briefPrompt } = buildBlueprintChapterMusicPrompt(params.payload.treatment)
  if (params.payload.chapterMusicUrl) {
    return {
      chapterMusicUrl: params.payload.chapterMusicUrl,
      chapterMusicMood: params.payload.chapterMusicMood || mood,
    }
  }

  // Only attempt Lyria if we have at least 40s left in the serverless time budget
  if (params.deadlineAt && params.deadlineAt - Date.now() < 40_000) {
    return { chapterMusicMood: mood }
  }

  const gcpProjectId = (process.env.VERTEX_PROJECT_ID || process.env.GCP_PROJECT_ID || '').trim()
  if (!gcpProjectId) {
    return { chapterMusicMood: mood }
  }

  try {
    const accessToken = await getVertexAIAuthToken()
    if (!accessToken) return { chapterMusicMood: mood }

    const prompt45 = buildLyria3Prompt(briefPrompt, 45)
    let result = await callLyria3({
      prompt: prompt45,
      model: LYRIA_3_PRO_MODEL,
      projectId: gcpProjectId,
      accessToken,
      timeoutMs: 20_000,
    })

    if (!result.ok) {
      const prompt30 = buildLyria3Prompt(briefPrompt, 30)
      result = await callLyria3({
        prompt: prompt30,
        model: LYRIA_3_CLIP_MODEL,
        projectId: gcpProjectId,
        accessToken,
        timeoutMs: 15_000,
      })
    }

    if (!result.ok) {
      console.warn(
        `[generateShareChapterMusic] Lyria skipped/failed (status=${result.status}) — using client underscore fallback for mood=${mood}`
      )
      return { chapterMusicMood: mood }
    }

    const { extension, contentType } = lyriaBlobMeta(result.mimeType)
    const buffer = Buffer.from(result.base64Data, 'base64')
    if (!buffer.length) return { chapterMusicMood: mood }

    const filename = `audio/blueprint-share/${params.projectId}/${params.sessionId}/chapter-underscore.${extension}`
    const blob = await put(filename, buffer, {
      access: 'public',
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
    })
    console.info(`[generateShareChapterMusic] saved underscore mood=${mood} url=${blob.url}`)
    return { chapterMusicUrl: blob.url, chapterMusicMood: mood }
  } catch (err) {
    console.warn('[generateShareChapterMusic] non-blocking warning:', err)
    return { chapterMusicMood: mood }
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

  const scope: ShareAudioGenerationScope = options?.scope ?? 'all'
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

  const pacer = createSequentialAudioPacer({
    baseDelayMs: SHARE_AUDIO_INTER_ITEM_DELAY_MS,
    throttledDelayMs: SHARE_AUDIO_RATE_LIMIT_PACE_MS,
    rateLimitCooldownMs: SHARE_AUDIO_RATE_LIMIT_COOLDOWN_MS,
  })
  const deadlineAt = Date.now() + SHARE_AUDIO_TIME_BUDGET_MS

  const plan = planWithLanguageHashes(
    computeSectionNarrationPlan(payload.treatment),
    language,
    voiceId,
    directorNotes
  )
  const existingAudio = getSectionAudioForLanguage(payload, language)

  const saveBeatIncremental = async (
    beatAudioByLanguage: Record<string, BlueprintBeatAudioMap>,
    beatTranslations: Record<string, Record<string, string>>
  ) => {
    await patchSessionSectionAudio(sessionId, {
      beatAudioByLanguage,
      beatTranslations,
      sectionAudioStartedAt: new Date().toISOString(),
    })
  }

  // Beat-only sequential background pass (Phase 2 after sections are already playable)
  if (scope === 'beats') {
    const beatAudio = await generateShareBeatAudio({
      sessionId,
      projectId: payload.projectId,
      language,
      voiceId,
      directorNotes,
      payload,
      pacer,
      deadlineAt,
      onBeatSaved: saveBeatIncremental,
    })
    // Only spend time on optional Lyria underscore once chapter narrations are complete
    // so multi-pass beat generation is never delayed by up to 35-57s of music synthesis.
    const chapterMusic = beatAudio?.hasRemaining
      ? null
      : await generateShareChapterMusic({
          sessionId,
          projectId: payload.projectId,
          payload,
          deadlineAt,
        })
    if (beatAudio || chapterMusic) {
      await patchSessionSectionAudio(
        sessionId,
        {
          ...(beatAudio
            ? {
                beatAudioByLanguage: { [language]: beatAudio.beatAudioByLanguage[language] || {} },
                beatTranslations: { [language]: beatAudio.beatTranslations[language] || {} },
              }
            : {}),
          ...(chapterMusic?.chapterMusicUrl ? { chapterMusicUrl: chapterMusic.chapterMusicUrl } : {}),
          ...(chapterMusic?.chapterMusicMood ? { chapterMusicMood: chapterMusic.chapterMusicMood } : {}),
        },
        { language }
      )
    }
    return {
      skipped: false,
      status: payload.sectionAudioStatus,
      sectionAudio: existingAudio,
      language,
      hasRemaining: Boolean(beatAudio?.hasRemaining),
      rateLimited: pacer.isThrottled(),
      failedCount: beatAudio?.failedCount ?? 0,
      lastError: beatAudio?.lastError,
    }
  }

  if (isShareSectionAudioCurrent(existingAudio, payload.sectionAudioStatus, plan)) {
    const resonance = await generateResonanceShareAudio({
      sessionId,
      projectId: payload.projectId,
      language,
      voiceId,
      directorNotes,
      payload,
      pacer,
      deadlineAt,
    })
    const beatAudio =
      scope === 'all'
        ? await generateShareBeatAudio({
            sessionId,
            projectId: payload.projectId,
            language,
            voiceId,
            directorNotes,
            payload,
            pacer,
            deadlineAt,
            onBeatSaved: saveBeatIncremental,
          })
        : null
    if (resonance || beatAudio) {
      await patchSessionSectionAudio(
        sessionId,
        {
          ...(resonance
            ? {
                resonanceAudioByLanguage: {
                  [language]: resonance.resonanceAudioByLanguage[language]!,
                },
                resonanceTranslations: {
                  [language]: resonance.resonanceTranslations[language]!,
                },
              }
            : {}),
          ...(beatAudio
            ? {
                beatAudioByLanguage: { [language]: beatAudio.beatAudioByLanguage[language] || {} },
                beatTranslations: { [language]: beatAudio.beatTranslations[language] || {} },
              }
            : {}),
        },
        { language }
      )
    }
    console.info(`[runShareSectionAudioGeneration] up-to-date session=${sessionId} lang=${language}`)
    return {
      skipped: true,
      status: payload.sectionAudioStatus,
      sectionAudio: existingAudio,
      language,
      hasRemaining: Boolean(beatAudio?.hasRemaining),
      rateLimited: pacer.isThrottled(),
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
    const {
      sectionAudio,
      sectionTranslations,
      status,
      failedCount: sectionFailedCount,
      lastError: sectionLastError,
      hasRemaining: sectionsRemaining,
    } = await generateShareSectionAudio({
      sessionId,
      projectId: payload.projectId,
      treatment: payload.treatment,
      language,
      voiceId,
      directorNotes,
      existingAudio,
      pacer,
      deadlineAt,
      onSectionSaved: async (partial, partialTranslations) => {
        await patchSessionSectionAudio(
          sessionId,
          {
            ...(language === DEFAULT_SHARE_AUDIO_LANGUAGE ? { sectionAudio: partial } : {}),
            sectionAudioStatus: 'pending',
            sectionAudioStartedAt: new Date().toISOString(),
            sectionAudioByLanguage: { [language]: partial },
            sectionTranslations: {
              [language]: partialTranslations,
            },
          },
          { mergeSectionAudio: true, language }
        )
      },
    })

    // Refresh heartbeat before Audience Resonance synthesis so the poller never
    // mistakes an active long section + resonance run for a stale pending job.
    await patchSessionSectionAudio(
      sessionId,
      {
        sectionAudioStatus: 'pending',
        sectionAudioStartedAt: new Date().toISOString(),
      },
      { language }
    )

    const resonance = await generateResonanceShareAudio({
      sessionId,
      projectId: payload.projectId,
      language,
      voiceId,
      directorNotes,
      payload,
      pacer,
      deadlineAt,
    })

    const beatAudio =
      scope === 'all'
        ? await generateShareBeatAudio({
            sessionId,
            projectId: payload.projectId,
            language,
            voiceId,
            directorNotes,
            payload,
            pacer,
            deadlineAt,
            onBeatSaved: saveBeatIncremental,
          })
        : null

    const chapterMusic =
      scope === 'all'
        ? await generateShareChapterMusic({
            sessionId,
            projectId: payload.projectId,
            payload,
            deadlineAt,
          })
        : null

    await patchSessionSectionAudio(
      sessionId,
      {
        ...(language === DEFAULT_SHARE_AUDIO_LANGUAGE ? { sectionAudio } : {}),
        sectionAudioByLanguage: { [language]: sectionAudio },
        sectionTranslations: {
          [language]: sectionTranslations,
        },
        sectionAudioStatus: status,
        sectionAudioVoiceId: voiceId,
        sectionAudioDirectorNotes: directorNotes,
        sectionAudioLanguage: language,
        sectionAudioGeneratedAt: new Date().toISOString(),
        ...(resonance
          ? {
              resonanceAudioByLanguage: {
                [language]: resonance.resonanceAudioByLanguage[language]!,
              },
              resonanceTranslations: {
                [language]: resonance.resonanceTranslations[language]!,
              },
            }
          : {}),
        ...(beatAudio
          ? {
              beatAudioByLanguage: {
                [language]: beatAudio.beatAudioByLanguage[language] || {},
              },
              beatTranslations: {
                [language]: beatAudio.beatTranslations[language] || {},
              },
            }
          : {}),
        ...(chapterMusic
          ? {
              ...(chapterMusic.chapterMusicUrl
                ? { chapterMusicUrl: chapterMusic.chapterMusicUrl }
                : {}),
              chapterMusicMood: chapterMusic.chapterMusicMood,
            }
          : {}),
      },
      { language }
    )

    return {
      skipped: false,
      status,
      sectionAudio,
      language,
      hasRemaining: Boolean(sectionsRemaining || beatAudio?.hasRemaining),
      rateLimited: pacer.isThrottled(),
      failedCount: sectionFailedCount + (beatAudio?.failedCount ?? 0),
      lastError: beatAudio?.lastError || sectionLastError,
    }
  } catch (err) {
    console.error('[runShareSectionAudioGeneration]', err)
    await patchSessionSectionAudio(sessionId, { sectionAudioStatus: 'failed' })
    return {
      skipped: false,
      status: 'failed',
      language,
      rateLimited: pacer.isThrottled(),
    }
  }
}

/** Alias for manual refresh routes. */
export const scheduleShareSectionAudioGeneration = runShareSectionAudioGeneration

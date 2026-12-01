import { getLanguageName } from '@/constants/languages'
import { SCENEFLOW_CTA, appendSceneFlowCta } from '@/lib/premiere/distributionMetadata'
import type { PublishUnitKind } from '@/lib/publish/publishUnits'
import {
  sanitizeYouTubeDescription,
  sanitizeYouTubeTags,
  sanitizeYouTubeTitle,
} from '@/lib/publish/youtubeClient'
import { generateText } from '@/lib/vertexai/gemini'
import { translateWithVertexAI } from '@/lib/vertexai/translate'
import type {
  SeriesChapterTimestamp,
  SeriesMetadataContext,
} from '@/types/seriesPublishing'

export interface LocalizedYouTubeMetadata {
  language: string
  title: string
  description: string
  tags: string[]
  socialPostCopy?: string
  tiktokCaption?: string
}

export interface GenerateYouTubeMetadataInput {
  projectTitle?: string
  synopsis?: string
  genre?: string
  unitKind?: PublishUnitKind | string
  unitLabel?: string
  sceneHeadings?: string[]
  locale?: string
  platform?: string
  includeSceneFlowCta?: boolean
  targetLanguages?: string[]
  seriesContext?: SeriesMetadataContext
}

export interface TranslateYouTubeMetadataInput {
  sourceLanguage: string
  sourceTitle: string
  sourceDescription: string
  sourceTags?: string[]
  targetLanguages: string[]
  includeSceneFlowCta?: boolean
}

const KNOWN_CTA_LINES = Object.values(SCENEFLOW_CTA)
const SERIES_BLOCK_DIVIDER = '────────────────────'

export function stripKnownSceneFlowCta(description: string): string {
  let cleaned = (description || '').trim()
  for (const cta of KNOWN_CTA_LINES) {
    if (cleaned.endsWith(cta)) {
      cleaned = cleaned.slice(0, cleaned.length - cta.length).trimEnd()
    }
  }
  return cleaned
}

export function stripSeriesManagedBlock(description: string): string {
  const withoutCta = stripKnownSceneFlowCta(description)
  const dividerIdx = withoutCta.indexOf(`\n\n${SERIES_BLOCK_DIVIDER}`)
  if (dividerIdx >= 0) {
    return withoutCta.slice(0, dividerIdx).trimEnd()
  }
  if (withoutCta.startsWith(SERIES_BLOCK_DIVIDER)) {
    return ''
  }
  return withoutCta
}

function formatChapterSeconds(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  const pad2 = (n: number) => String(n).padStart(2, '0')
  if (hours > 0) {
    return `${hours}:${pad2(minutes)}:${pad2(seconds)}`
  }
  return `${pad2(minutes)}:${pad2(seconds)}`
}

/**
 * Format deterministic YouTube Chapter Timestamps following YouTube's official rules:
 * - First chapter must start at `00:00`
 * - At least 3 chapters required
 * - Minimum 10-second spacing between consecutive chapters
 * - Strips `<` / `>` characters
 */
export function formatYouTubeChapters(
  rawChapters?: SeriesChapterTimestamp[]
): string[] {
  if (!Array.isArray(rawChapters) || rawChapters.length < 3) return []

  const sorted = [...rawChapters]
    .filter((c) => Number.isFinite(c.startSec) && c.startSec >= 0 && Boolean(c.label?.trim()))
    .sort((a, b) => a.startSec - b.startSec)

  if (sorted.length < 3) return []

  const valid: Array<{ startSec: number; label: string }> = []
  for (let i = 0; i < sorted.length; i++) {
    const startSec = i === 0 ? 0 : Math.floor(sorted[i].startSec)
    const label = sorted[i].label
      .replace(/</g, '‹')
      .replace(/>/g, '›')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 80)

    if (!label) continue
    if (valid.length === 0) {
      valid.push({ startSec: 0, label })
      continue
    }
    const prev = valid[valid.length - 1]
    if (startSec - prev.startSec >= 10) {
      valid.push({ startSec, label })
    }
  }

  if (valid.length < 3) return []
  return valid.map((item) => `${formatChapterSeconds(item.startSec)} ${item.label}`)
}

/**
 * Deterministically assemble the Series Chapters + Episode Navigation + Join Code block
 * so URLs, codes, and timestamps are never hallucinated or mangled by an LLM.
 */
export function assembleSeriesDescriptionBlock(
  ctx?: SeriesMetadataContext
): string {
  if (!ctx) return ''
  const sections: string[] = []

  const chapterLines = formatYouTubeChapters(ctx.chapters)
  if (chapterLines.length > 0) {
    sections.push(`Chapters:\n${chapterLines.join('\n')}`)
  }

  const navLines: string[] = []
  const episodeCounter =
    ctx.totalEpisodes && ctx.totalEpisodes > 0
      ? `Episode ${ctx.episodeNumber} of ${ctx.totalEpisodes}`
      : `Episode ${ctx.episodeNumber}`
  navLines.push(`${ctx.seriesTitle} — ${episodeCounter}`)

  if (ctx.playlists && ctx.playlists.length > 0) {
    for (const pl of ctx.playlists) {
      navLines.push(`Playlist (${pl.label}): ${pl.url}`)
    }
  }
  if (ctx.previousEpisode) {
    navLines.push(
      `Previous Episode (Ep. ${ctx.previousEpisode.episodeNumber} — ${ctx.previousEpisode.title}): ${ctx.previousEpisode.url}`
    )
  }
  if (ctx.nextEpisode) {
    navLines.push(
      `Next Episode (Ep. ${ctx.nextEpisode.episodeNumber} — ${ctx.nextEpisode.title}): ${ctx.nextEpisode.url}`
    )
  }
  if (ctx.premiereHubUrl) {
    const label =
      ctx.publishingMode === 'family_legacy'
        ? 'Follow the Series & Get New Chapter Alerts'
        : 'Series Premiere Hub & Episode Alerts'
    navLines.push(`${label}: ${ctx.premiereHubUrl}`)
  }
  if (navLines.length > 0) {
    sections.push(navLines.join('\n'))
  }

  if (ctx.joinCode && ctx.joinUrl) {
    const ctaHeadline =
      ctx.joinCtaText?.trim() ||
      (ctx.publishingMode === 'family_legacy'
        ? `Want to add another family member's chapter to ${ctx.seriesTitle}?`
        : `Join or contribute to ${ctx.seriesTitle}:`)
    sections.push(
      `${ctaHeadline}\n${ctx.joinUrl}\nSeries Code: ${ctx.joinCode}`
    )
  }

  if (ctx.dedicationFooter?.trim()) {
    sections.push(ctx.dedicationFooter.trim())
  }

  if (sections.length === 0) return ''
  return `${SERIES_BLOCK_DIVIDER}\n${sections.join('\n\n')}`
}

export function attachSeriesBlockAndCta(
  body: string,
  locale: string,
  includeCta: boolean,
  seriesContext?: SeriesMetadataContext
): string {
  const cleanBody = stripSeriesManagedBlock(body)
  const seriesBlock = assembleSeriesDescriptionBlock(seriesContext)
  const combined = [cleanBody, seriesBlock].filter(Boolean).join('\n\n')
  const allowCta =
    includeCta && seriesContext?.publishingMode !== 'family_legacy'
  return sanitizeYouTubeDescription(appendSceneFlowCta(combined, locale, allowCta))
}

export function refreshSeriesDescriptionBlock(
  existingDescription: string,
  seriesContext: SeriesMetadataContext,
  locale = 'en',
  includeSceneFlowCta = true
): string {
  return attachSeriesBlockAndCta(
    existingDescription,
    locale,
    includeSceneFlowCta,
    seriesContext
  )
}

export function buildSocialPostCopy(args: {
  title: string
  synopsis?: string
  watchUrl?: string
  seriesContext?: SeriesMetadataContext
}): string {
  const ctx = args.seriesContext
  const summary = (args.synopsis || '').trim().split(/\n+/)[0]?.slice(0, 220)
  const link = args.watchUrl || ctx?.premiereHubUrl || ctx?.playlists?.[0]?.url

  if (ctx?.publishingMode === 'family_legacy') {
    const lines = [
      `New chapter in ${ctx.seriesTitle}: ${args.title}`,
      summary || undefined,
      link ? `Watch here: ${link}` : undefined,
      ctx.joinCode && ctx.joinUrl
        ? `Want to add another family story? Use code ${ctx.joinCode} at ${ctx.joinUrl}`
        : undefined,
    ].filter(Boolean)
    return lines.join('\n\n')
  }

  const lines = [
    ctx
      ? `${ctx.seriesTitle} — Episode ${ctx.episodeNumber}: ${args.title}`
      : args.title,
    summary || undefined,
    link ? `Watch now: ${link}` : undefined,
  ].filter(Boolean)
  return lines.join('\n\n')
}

export function buildTikTokCaption(args: {
  title: string
  genre?: string
  seriesContext?: SeriesMetadataContext
}): string {
  const ctx = args.seriesContext
  if (ctx?.publishingMode === 'family_legacy') {
    return `${ctx.seriesTitle} — ${args.title} #FamilyStories #LegacyFilm`.slice(0, 220)
  }
  const genreTag = args.genre
    ? args.genre
        .split(/[,/]/)
        .map((g) => g.replace(/[^a-zA-Z0-9]/g, ''))
        .filter(Boolean)
        .slice(0, 2)
        .map((g) => `#${g}`)
        .join(' ')
    : ''
  const epPrefix = ctx ? `Ep. ${ctx.episodeNumber} — ` : ''
  return `${epPrefix}${args.title} ${genreTag} #Series #ShortFilm`.replace(/\s+/g, ' ').trim().slice(0, 220)
}

function unitKindDisplayLabel(kind?: string): string {
  switch (kind) {
    case 'previs':
      return 'Pre-Vis Animatic'
    case 'scene':
      return 'Scene Clip'
    case 'chapter':
      return 'Chapter'
    case 'promo':
      return 'Official Promo Trailer'
    case 'master':
      return 'Full Film'
    default:
      return ''
  }
}

export function buildFallbackMetadata(input: {
  projectTitle?: string
  synopsis?: string
  genre?: string
  unitKind?: string
  unitLabel?: string
  locale?: string
  platform?: string
  includeSceneFlowCta?: boolean
  seriesContext?: SeriesMetadataContext
}): LocalizedYouTubeMetadata {
  const locale = (input.locale || 'en').trim() || 'en'
  const platform = (input.platform || 'YouTube').trim() || 'YouTube'
  const baseTitle = (input.projectTitle || 'Untitled Project').trim()
  const kindLabel = unitKindDisplayLabel(input.unitKind)
  const suffix = input.unitLabel?.trim() || kindLabel || platform
  const ctx = input.seriesContext

  const rawTitle = ctx
    ? `${ctx.seriesTitle} · Ep. ${ctx.episodeNumber}: ${baseTitle}`
    : suffix && !baseTitle.toLowerCase().includes(suffix.toLowerCase())
      ? `${baseTitle} — ${suffix}`
      : baseTitle

  const bodyLines: string[] = []
  if (input.synopsis?.trim()) {
    bodyLines.push(input.synopsis.trim())
  } else {
    bodyLines.push(`${baseTitle}${kindLabel ? ` (${kindLabel})` : ''}.`)
  }
  if (input.genre?.trim() && ctx?.publishingMode !== 'family_legacy') {
    bodyLines.push(`Genre: ${input.genre.trim()}`)
  }

  const description = attachSeriesBlockAndCta(
    bodyLines.join('\n\n'),
    locale,
    input.includeSceneFlowCta !== false,
    ctx
  )

  const rawTags =
    ctx?.publishingMode === 'family_legacy'
      ? [
          ctx.seriesTitle,
          baseTitle,
          'Family Story',
          'Family Memoir',
          ...(ctx.studioName ? [ctx.studioName] : []),
          locale,
        ]
      : [
          ...(ctx ? [ctx.seriesTitle, `Episode ${ctx.episodeNumber}`] : []),
          baseTitle,
          ...(input.genre ? input.genre.split(/[,/]/).map((g) => g.trim()) : []),
          ...(kindLabel ? [kindLabel] : []),
          'SceneFlow',
          'AI Filmmaking',
          platform,
          locale,
        ]

  const finalTitle = sanitizeYouTubeTitle(rawTitle, baseTitle)
  return {
    language: locale,
    title: finalTitle,
    description,
    tags: sanitizeYouTubeTags(rawTags) || ['SceneFlow', locale],
    socialPostCopy: buildSocialPostCopy({
      title: finalTitle,
      synopsis: input.synopsis,
      seriesContext: ctx,
    }),
    tiktokCaption: buildTikTokCaption({
      title: finalTitle,
      genre: input.genre,
      seriesContext: ctx,
    }),
  }
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = (raw || '').trim()
  if (!trimmed) return null
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    const parsed = JSON.parse(withoutFence) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    const firstBrace = withoutFence.indexOf('{')
    const lastBrace = withoutFence.lastIndexOf('}')
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(withoutFence.slice(firstBrace, lastBrace + 1)) as unknown
        if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
          return sliced as Record<string, unknown>
        }
      } catch {
        return null
      }
    }
  }
  return null
}

function normalizeParsedMetadata(
  obj: Record<string, unknown>,
  language: string,
  fallbackTitle: string,
  includeSceneFlowCta: boolean,
  seriesContext?: SeriesMetadataContext,
  genre?: string
): LocalizedYouTubeMetadata {
  const rawTitle = typeof obj.title === 'string' ? obj.title : fallbackTitle
  const rawDesc = typeof obj.description === 'string' ? stripSeriesManagedBlock(obj.description) : ''
  const rawTags = Array.isArray(obj.tags)
    ? obj.tags.filter((t): t is string => typeof t === 'string')
    : []

  const finalTitle = sanitizeYouTubeTitle(rawTitle, fallbackTitle)
  const finalDesc = attachSeriesBlockAndCta(
    rawDesc,
    language,
    includeSceneFlowCta,
    seriesContext
  )
  const defaultTags =
    seriesContext?.publishingMode === 'family_legacy'
      ? rawTags
      : [...rawTags, 'SceneFlow']

  const socialPostCopy =
    typeof obj.socialPostCopy === 'string' && obj.socialPostCopy.trim()
      ? obj.socialPostCopy.trim()
      : buildSocialPostCopy({
          title: finalTitle,
          synopsis: rawDesc,
          seriesContext,
        })
  const tiktokCaption =
    typeof obj.tiktokCaption === 'string' && obj.tiktokCaption.trim()
      ? obj.tiktokCaption.trim()
      : buildTikTokCaption({
          title: finalTitle,
          genre,
          seriesContext,
        })

  return {
    language,
    title: finalTitle,
    description: finalDesc,
    tags: sanitizeYouTubeTags(defaultTags) || ['SceneFlow', language],
    socialPostCopy,
    tiktokCaption,
  }
}

export async function generateYouTubeMetadata(
  input: GenerateYouTubeMetadataInput
): Promise<{
  primary: LocalizedYouTubeMetadata
  translations: Record<string, LocalizedYouTubeMetadata>
  usedAi: boolean
}> {
  const locale = (input.locale || 'en').trim() || 'en'
  const includeCta = input.includeSceneFlowCta !== false
  const fallback = buildFallbackMetadata({ ...input, locale, includeSceneFlowCta: includeCta })

  const extraTargets = Array.from(
    new Set((input.targetLanguages || []).map((l) => l.trim()).filter((l) => l && l !== locale))
  )

  const languageLabel = getLanguageName(locale)
  const kindLabel = unitKindDisplayLabel(input.unitKind)
  const headingsSnippet = (input.sceneHeadings || []).slice(0, 8).join('; ')
  const ctx = input.seriesContext
  const isFamilyLegacy = ctx?.publishingMode === 'family_legacy'

  const personaLine = isFamilyLegacy
    ? `You are a warm, heartfelt family legacy storyteller preparing private episode notes for family members and loved ones.`
    : `You are an expert YouTube creative strategist and film distributor.`
  const toneLine = isFamilyLegacy
    ? `Generate warm, personal, dignified ${input.platform || 'YouTube'} episode metadata in ${languageLabel} (${locale}). Avoid clickbait, hype, or promotional phrasing.`
    : `Generate compelling, high-CTR, SEO-optimized ${input.platform || 'YouTube'} publishing metadata in ${languageLabel} (${locale}).`

  const prompt = [
    personaLine,
    toneLine,
    ``,
    `PROJECT CONTEXT:`,
    ctx ? `- Series Title: ${ctx.seriesTitle}` : '',
    ctx
      ? `- Episode: Episode ${ctx.episodeNumber}${ctx.totalEpisodes ? ` of ${ctx.totalEpisodes}` : ''}`
      : '',
    `- Episode / Project Title: ${input.projectTitle || 'Untitled Project'}`,
    kindLabel ? `- Deliverable Type: ${kindLabel}` : '',
    input.unitLabel ? `- Specific Unit: ${input.unitLabel}` : '',
    input.genre ? `- Genre: ${input.genre}` : '',
    input.synopsis ? `- Synopsis / Logline: ${input.synopsis}` : '',
    headingsSnippet ? `- Featured Scenes: ${headingsSnippet}` : '',
    ``,
    `RULES:`,
    `1. Title MUST be <= 92 characters, natural in ${languageLabel}, and MUST NOT contain '<' or '>' characters.`,
    `2. Description MUST be 2 to 3 concise paragraphs in ${languageLabel}. Do NOT include '<' or '>' characters, chapter timestamps, playlist URLs, join codes, or SceneFlow footers (those are attached deterministically).`,
    isFamilyLegacy
      ? `3. Tags MUST be an array of 4 to 6 simple, personal memory keywords in ${languageLabel} (no hype tags, no '#' prefixes).`
      : `3. Tags MUST be an array of 8 to 12 relevant discovery keywords in ${languageLabel} (without '#' prefixes or '<'/'>' characters).`,
    extraTargets.length > 0
      ? `4. Also localize the metadata natively into these additional languages: ${extraTargets
          .map((code) => `${getLanguageName(code)} (${code})`)
          .join(', ')}.`
      : '',
    ``,
    `Return ONLY valid JSON matching this exact structure:`,
    extraTargets.length > 0
      ? `{"title":"...","description":"...","tags":["..."],"translations":{"es":{"title":"...","description":"...","tags":["..."]}}}`
      : `{"title":"...","description":"...","tags":["..."]}`,
  ]
    .filter(Boolean)
    .join('\n')

  try {
    const llmResult = await generateText(prompt, {
      temperature: isFamilyLegacy ? 0.45 : 0.6,
      maxOutputTokens: 4096,
      thinkingLevel: 'low',
      responseMimeType: 'application/json',
    })
    const parsed = extractJsonObject(llmResult.text)
    if (!parsed || typeof parsed.title !== 'string') {
      throw new Error('Structured metadata JSON missing title')
    }

    const primary = normalizeParsedMetadata(
      parsed,
      locale,
      fallback.title,
      includeCta,
      ctx,
      input.genre
    )

    const translations: Record<string, LocalizedYouTubeMetadata> = {
      [locale]: primary,
    }

    const rawTranslations =
      parsed.translations && typeof parsed.translations === 'object'
        ? (parsed.translations as Record<string, unknown>)
        : {}

    const missingTargets: string[] = []
    for (const target of extraTargets) {
      const entry = rawTranslations[target]
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        translations[target] = normalizeParsedMetadata(
          entry as Record<string, unknown>,
          target,
          primary.title,
          includeCta,
          ctx,
          input.genre
        )
      } else {
        missingTargets.push(target)
      }
    }

    if (missingTargets.length > 0) {
      const backfilled = await translateYouTubeMetadata({
        sourceLanguage: locale,
        sourceTitle: primary.title,
        sourceDescription: stripSeriesManagedBlock(primary.description),
        sourceTags: primary.tags,
        targetLanguages: missingTargets,
        includeSceneFlowCta: includeCta && !isFamilyLegacy,
      })
      for (const target of missingTargets) {
        const entry = backfilled.translations[target]
        if (entry) {
          translations[target] = {
            ...entry,
            description: attachSeriesBlockAndCta(
              entry.description,
              target,
              includeCta,
              ctx
            ),
            socialPostCopy: buildSocialPostCopy({
              title: entry.title,
              synopsis: stripSeriesManagedBlock(entry.description),
              seriesContext: ctx,
            }),
            tiktokCaption: buildTikTokCaption({
              title: entry.title,
              genre: input.genre,
              seriesContext: ctx,
            }),
          }
        }
      }
    }

    return { primary, translations, usedAi: true }
  } catch (err) {
    console.warn('[YouTube Metadata] Falling back from Gemini generation:', err)
    const translations: Record<string, LocalizedYouTubeMetadata> = {
      [locale]: fallback,
    }
    if (extraTargets.length > 0) {
      const translated = await translateYouTubeMetadata({
        sourceLanguage: locale,
        sourceTitle: fallback.title,
        sourceDescription: stripSeriesManagedBlock(fallback.description),
        sourceTags: fallback.tags,
        targetLanguages: extraTargets,
        includeSceneFlowCta: includeCta && !isFamilyLegacy,
      })
      for (const target of extraTargets) {
        const entry = translated.translations[target]
        if (entry) {
          translations[target] = {
            ...entry,
            description: attachSeriesBlockAndCta(
              entry.description,
              target,
              includeCta,
              ctx
            ),
            socialPostCopy: buildSocialPostCopy({
              title: entry.title,
              synopsis: stripSeriesManagedBlock(entry.description),
              seriesContext: ctx,
            }),
            tiktokCaption: buildTikTokCaption({
              title: entry.title,
              genre: input.genre,
              seriesContext: ctx,
            }),
          }
        }
      }
    }
    return { primary: fallback, translations, usedAi: false }
  }
}

export async function translateYouTubeMetadata(
  input: TranslateYouTubeMetadataInput
): Promise<{
  translations: Record<string, LocalizedYouTubeMetadata>
  usedAi: boolean
}> {
  const sourceLang = (input.sourceLanguage || 'en').trim() || 'en'
  const includeCta = input.includeSceneFlowCta !== false
  const cleanSourceTitle = sanitizeYouTubeTitle(input.sourceTitle)
  const cleanSourceBody = stripKnownSceneFlowCta(input.sourceDescription || '')
  const cleanSourceTags = sanitizeYouTubeTags(input.sourceTags) || ['SceneFlow']

  const uniqueTargets = Array.from(
    new Set((input.targetLanguages || []).map((l) => l.trim()).filter(Boolean))
  )

  const translations: Record<string, LocalizedYouTubeMetadata> = {
    [sourceLang]: {
      language: sourceLang,
      title: cleanSourceTitle,
      description: sanitizeYouTubeDescription(
        appendSceneFlowCta(cleanSourceBody, sourceLang, includeCta)
      ),
      tags: cleanSourceTags,
    },
  }

  const targetsToTranslate = uniqueTargets.filter((lang) => lang !== sourceLang)
  if (targetsToTranslate.length === 0) {
    return { translations, usedAi: false }
  }

  const prompt = [
    `Translate and culturally adapt the following YouTube video publishing metadata from ${getLanguageName(sourceLang)} (${sourceLang}) into: ${targetsToTranslate
      .map((code) => `${getLanguageName(code)} (${code})`)
      .join(', ')}.`,
    ``,
    `SOURCE METADATA:`,
    `- Title: ${JSON.stringify(cleanSourceTitle)}`,
    `- Description: ${JSON.stringify(cleanSourceBody)}`,
    `- Tags: ${JSON.stringify(cleanSourceTags)}`,
    ``,
    `RULES:`,
    `1. Preserve character names, proper nouns, and brand names ('SceneFlow').`,
    `2. Each translated title MUST be <= 95 characters and MUST NOT contain '<' or '>'.`,
    `3. Each translated description MUST preserve paragraph breaks and MUST NOT contain '<' or '>'.`,
    `4. Localize tags into natural search keywords for viewers in each target language.`,
    `5. Return ONLY valid JSON in the shape: {"translations":{"<langCode>":{"title":"...","description":"...","tags":["..."]}}}`,
  ].join('\n')

  try {
    const llmResult = await generateText(prompt, {
      temperature: 0.3,
      maxOutputTokens: 6144,
      thinkingLevel: 'low',
      responseMimeType: 'application/json',
    })
    const parsed = extractJsonObject(llmResult.text)
    const rawMap =
      parsed?.translations && typeof parsed.translations === 'object'
        ? (parsed.translations as Record<string, unknown>)
        : parsed || {}

    let anySucceeded = false
    for (const lang of targetsToTranslate) {
      const item = rawMap[lang]
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        translations[lang] = normalizeParsedMetadata(
          item as Record<string, unknown>,
          lang,
          cleanSourceTitle,
          includeCta
        )
        anySucceeded = true
      }
    }

    const stillMissing = targetsToTranslate.filter((lang) => !translations[lang])
    if (stillMissing.length > 0) {
      await Promise.all(
        stillMissing.map(async (lang) => {
          translations[lang] = await fallbackTranslateSingleLanguage({
            sourceLang,
            targetLang: lang,
            title: cleanSourceTitle,
            body: cleanSourceBody,
            tags: cleanSourceTags,
            includeCta,
          })
        })
      )
    }

    return { translations, usedAi: anySucceeded }
  } catch (err) {
    console.warn('[YouTube Metadata Translate] Gemini batch failed, trying Vertex NMT:', err)
    await Promise.all(
      targetsToTranslate.map(async (lang) => {
        translations[lang] = await fallbackTranslateSingleLanguage({
          sourceLang,
          targetLang: lang,
          title: cleanSourceTitle,
          body: cleanSourceBody,
          tags: cleanSourceTags,
          includeCta,
        })
      })
    )
    return { translations, usedAi: false }
  }
}

async function fallbackTranslateSingleLanguage(args: {
  sourceLang: string
  targetLang: string
  title: string
  body: string
  tags: string[]
  includeCta: boolean
}): Promise<LocalizedYouTubeMetadata> {
  const { sourceLang, targetLang, title, body, tags, includeCta } = args
  try {
    const [tTitle, tBody] = await Promise.all([
      translateWithVertexAI({
        text: title,
        sourceLanguage: sourceLang,
        targetLanguage: targetLang,
      }),
      body
        ? translateWithVertexAI({
            text: body,
            sourceLanguage: sourceLang,
            targetLanguage: targetLang,
          })
        : Promise.resolve({ translatedText: '' }),
    ])

    const finalDesc = appendSceneFlowCta(tBody.translatedText, targetLang, includeCta)
    return {
      language: targetLang,
      title: sanitizeYouTubeTitle(tTitle.translatedText, title),
      description: sanitizeYouTubeDescription(finalDesc),
      tags: sanitizeYouTubeTags([...tags, targetLang]) || ['SceneFlow', targetLang],
    }
  } catch {
    const finalDesc = appendSceneFlowCta(body, targetLang, includeCta)
    return {
      language: targetLang,
      title: sanitizeYouTubeTitle(title),
      description: sanitizeYouTubeDescription(finalDesc),
      tags: sanitizeYouTubeTags([...tags, targetLang]) || ['SceneFlow', targetLang],
    }
  }
}

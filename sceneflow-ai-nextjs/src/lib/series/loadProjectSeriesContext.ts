import Project from '@/models/Project'
import { Series, type SeriesEpisodeBlueprint } from '@/models/Series'
import { loadSeriesContinuityContext } from '@/lib/series/continuityContext'
import type { SeriesProductionBible } from '@/types/series'

export interface ProjectSeriesBlueprintContext {
  seriesId: string
  seriesTitle: string
  episodeNumber?: number
  seriesGenre?: string
  seriesTone?: string
  seriesFormat?: string
  promptBlock: string
}

function clean(value: unknown, max = 500): string {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  if (!trimmed) return ''
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max)}…`
}

/**
 * Pure formatter that builds a concise, authoritative Series Canon & Tone Lock
 * prompt block for Blueprint AR analysis, Guided Revise, and Section Refine.
 */
export function formatApprovedSeriesBlueprintLock(input: {
  seriesTitle: string
  seriesGenre?: string | null
  seriesFormat?: string | null
  seriesLogline?: string | null
  seriesSynopsis?: string | null
  seriesSetting?: string | null
  toneGuidelines?: string | null
  visualGuidelines?: string | null
  audioGuidelines?: string | null
  consistencyRules?: string[]
  episodeNumber?: number
  episodeTitle?: string | null
  episodeLogline?: string | null
  episodeSynopsis?: string | null
  episodeHook?: string | null
  continuityPromptBlock?: string | null
}): string {
  const lines: string[] = [
    'APPROVED SERIES CANON & TONE LOCK (NON-NEGOTIABLE):',
    `This Blueprint is an episode inside the approved Series "${clean(input.seriesTitle, 160)}".`,
  ]

  const metaParts = [
    input.seriesGenre ? `Series Genre: ${clean(input.seriesGenre, 120)}` : '',
    input.seriesFormat ? `Series Format: ${clean(input.seriesFormat, 80)}` : '',
    typeof input.episodeNumber === 'number' ? `Episode #: ${input.episodeNumber}` : '',
  ].filter(Boolean)
  if (metaParts.length > 0) lines.push(metaParts.join(' | '))

  if (clean(input.seriesLogline, 400)) {
    lines.push(`Approved Series Logline: ${clean(input.seriesLogline, 400)}`)
  }
  if (clean(input.seriesSynopsis, 700)) {
    lines.push(`Approved Series Premise: ${clean(input.seriesSynopsis, 700)}`)
  }
  if (clean(input.seriesSetting, 300)) {
    lines.push(`Canonical Series Setting: ${clean(input.seriesSetting, 300)}`)
  }
  if (clean(input.toneGuidelines, 400)) {
    lines.push(`Locked Tone Guidelines: ${clean(input.toneGuidelines, 400)}`)
  }
  if (clean(input.visualGuidelines, 400)) {
    lines.push(`Locked Visual Guidelines: ${clean(input.visualGuidelines, 400)}`)
  }
  if (clean(input.audioGuidelines, 300)) {
    lines.push(`Locked Audio Guidelines: ${clean(input.audioGuidelines, 300)}`)
  }

  const epParts = [
    clean(input.episodeTitle, 160) ? `Title: "${clean(input.episodeTitle, 160)}"` : '',
    clean(input.episodeLogline, 350) ? `Logline: ${clean(input.episodeLogline, 350)}` : '',
    clean(input.episodeSynopsis, 700) ? `Approved Episode Synopsis: ${clean(input.episodeSynopsis, 700)}` : '',
    clean(input.episodeHook, 250) ? `Approved Episode Hook: ${clean(input.episodeHook, 250)}` : '',
  ].filter(Boolean)
  if (epParts.length > 0) {
    lines.push('Approved Episode Blueprint:')
    for (const part of epParts) lines.push(`- ${part}`)
  }

  if (Array.isArray(input.consistencyRules) && input.consistencyRules.length > 0) {
    const rules = input.consistencyRules.map((r) => clean(r, 180)).filter(Boolean).slice(0, 8)
    if (rules.length > 0) {
      lines.push(`Series Consistency Rules: ${rules.join(' | ')}`)
    }
  }

  lines.push(
    'MANDATORY SERIES FIDELITY RULES:',
    '- Preserve the approved Series genre, comedic/supportive/instructional or dramatic tone, visual atmosphere, and episode storyline.',
    '- NEVER refactor a comedy, comedic coaching, satire, educational, or uplifting series episode into a grim, brooding, rain-soaked noir or prestige drama.',
    '- All recommendations and revisions MUST elevate resonance strictly WITHIN the approved Series canon and tone—never rewrite the show into a different genre or darker setting.'
  )

  if (clean(input.continuityPromptBlock, 1800)) {
    lines.push('', clean(input.continuityPromptBlock, 1800))
  }

  return lines.join('\n')
}

/**
 * Load canonical Series context for a Project (when the project is an episode
 * belonging to a Series). Returns null safely for standalone non-series projects.
 */
export async function loadProjectSeriesBlueprintContext(
  projectId?: string | null
): Promise<ProjectSeriesBlueprintContext | null> {
  if (!projectId || typeof projectId !== 'string' || projectId.startsWith('new-project')) {
    return null
  }

  try {
    const project = await Project.findByPk(projectId, {
      attributes: ['id', 'series_id', 'episode_number', 'metadata'],
    })
    if (!project) return null

    const meta = (project.metadata || {}) as Record<string, any>
    const seriesCtxMeta = (meta.seriesContext || {}) as Record<string, any>
    const seriesId: string | undefined =
      (project as any).series_id || meta.seriesId || seriesCtxMeta.seriesId
    if (!seriesId || typeof seriesId !== 'string') return null

    const rawEpisodeNum =
      (project as any).episode_number ?? meta.episodeNumber ?? seriesCtxMeta.episodeNumber
    const episodeNumber =
      typeof rawEpisodeNum === 'number' && Number.isFinite(rawEpisodeNum)
        ? rawEpisodeNum
        : undefined

    const series = await Series.findByPk(seriesId)
    if (!series) {
      // Fall back to embedded seriesContext snapshot on project metadata if Series row unavailable
      if (!seriesCtxMeta.seriesTitle && !seriesCtxMeta.logline) return null
      const promptBlock = formatApprovedSeriesBlueprintLock({
        seriesTitle: String(seriesCtxMeta.seriesTitle || 'Series'),
        seriesGenre: seriesCtxMeta.genre,
        seriesFormat: seriesCtxMeta.format,
        seriesLogline: seriesCtxMeta.logline,
        seriesSynopsis: seriesCtxMeta.synopsis,
        seriesSetting: seriesCtxMeta.setting,
        toneGuidelines: seriesCtxMeta.toneGuidelines,
        visualGuidelines: seriesCtxMeta.visualGuidelines,
        episodeNumber,
        episodeTitle: seriesCtxMeta.episodeTitle,
        episodeLogline: seriesCtxMeta.episodeLogline,
        episodeSynopsis: seriesCtxMeta.episodeSynopsis,
      })
      return {
        seriesId,
        seriesTitle: String(seriesCtxMeta.seriesTitle || 'Series'),
        episodeNumber,
        seriesGenre: typeof seriesCtxMeta.genre === 'string' ? seriesCtxMeta.genre : undefined,
        seriesTone:
          typeof seriesCtxMeta.toneGuidelines === 'string'
            ? seriesCtxMeta.toneGuidelines
            : undefined,
        seriesFormat: typeof seriesCtxMeta.format === 'string' ? seriesCtxMeta.format : undefined,
        promptBlock,
      }
    }

    const bible = ((series.production_bible || {}) as unknown) as SeriesProductionBible
    const blueprints = (Array.isArray(series.episode_blueprints)
      ? series.episode_blueprints
      : []) as SeriesEpisodeBlueprint[]
    const matchedEp =
      typeof episodeNumber === 'number'
        ? blueprints.find((ep) => ep.episodeNumber === episodeNumber)
        : undefined

    let continuityPromptBlock: string | undefined
    if (typeof episodeNumber === 'number') {
      try {
        const continuity = await loadSeriesContinuityContext(seriesId, episodeNumber)
        continuityPromptBlock = continuity?.continuityPromptBlock
      } catch {
        /* non-fatal; Series Bible fields below still anchor canon */
      }
    }

    const seriesMeta = (series.metadata || {}) as Record<string, any>
    const seriesFormat =
      typeof seriesMeta.format === 'string'
        ? seriesMeta.format
        : typeof seriesCtxMeta.format === 'string'
          ? seriesCtxMeta.format
          : undefined

    const promptBlock = formatApprovedSeriesBlueprintLock({
      seriesTitle: series.title,
      seriesGenre: series.genre,
      seriesFormat,
      seriesLogline: series.logline || bible.logline,
      seriesSynopsis: bible.synopsis,
      seriesSetting: bible.setting,
      toneGuidelines: bible.toneGuidelines,
      visualGuidelines: bible.visualGuidelines,
      audioGuidelines: bible.audioGuidelines,
      consistencyRules: bible.consistencyRules,
      episodeNumber,
      episodeTitle: matchedEp?.title,
      episodeLogline: matchedEp?.logline,
      episodeSynopsis: matchedEp?.synopsis,
      episodeHook: matchedEp?.episodeHook,
      continuityPromptBlock,
    })

    return {
      seriesId,
      seriesTitle: series.title,
      episodeNumber,
      seriesGenre: series.genre || undefined,
      seriesTone: bible.toneGuidelines || undefined,
      seriesFormat,
      promptBlock,
    }
  } catch (err) {
    console.warn('[loadProjectSeriesBlueprintContext] Non-fatal lookup warning:', err)
    return null
  }
}

import type { FieldTranslation } from '@/i18n/content/useContentTranslation'
import type {
  EpisodeBlueprintResponse,
  SeriesProductionBible,
  SeriesResponse,
} from '@/types/series'

function pickStr(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed || undefined
}

/**
 * Collect display-safe Series Room text fields for `useContentTranslation`.
 *
 * Uses exact `fieldRegistry.ts` paths so `machine` prompt tokens and `opaque`
 * names/IDs/URLs are never sent for translation. Limits detailed beat/synopsis
 * extraction to the active episode (while keeping all episode titles & loglines)
 * so even 20+ episode series stay well under `/api/i18n/content`'s 200-item cap.
 */
export function buildSeriesDisplayFields(
  series: SeriesResponse | null | undefined,
  selectedEpisodeId?: string | null
): Record<string, string | undefined> {
  if (!series) return {}
  const fields: Record<string, string | undefined> = {}

  const add = (path: string, value: unknown) => {
    const clean = pickStr(value)
    if (clean) fields[path] = clean
  }

  add('title', series.title)
  add('logline', series.logline)
  add('genre', series.genre)

  const bible = series.productionBible
  if (bible) {
    add('production_bible.logline', bible.logline)
    add('production_bible.synopsis', bible.synopsis)
    add('production_bible.setting', bible.setting)
    add('production_bible.timeframe', bible.timeframe)
    add('production_bible.protagonist.goal', bible.protagonist?.goal)
    add('production_bible.protagonist.flaw', bible.protagonist?.flaw)
    add('production_bible.antagonistConflict.description', bible.antagonistConflict?.description)
    add('production_bible.toneGuidelines', bible.toneGuidelines)
    add('production_bible.visualGuidelines', bible.visualGuidelines)
    add('production_bible.audioGuidelines', bible.audioGuidelines)

    ;(bible.consistencyRules || []).forEach((rule, i) => {
      add(`production_bible.consistencyRules.${i}`, rule)
    })
    ;(bible.worldBuildingNotes || []).forEach((note, i) => {
      add(`production_bible.worldBuildingNotes.${i}`, note)
    })
    ;(bible.characters || []).forEach((ch, i) => {
      add(`production_bible.characters.${i}.description`, ch.description)
      add(`production_bible.characters.${i}.appearance`, ch.appearance)
      add(`production_bible.characters.${i}.backstory`, ch.backstory)
      add(`production_bible.characters.${i}.personality`, ch.personality)
    })
    ;(bible.locations || []).forEach((loc, i) => {
      add(`production_bible.locations.${i}.description`, loc.description)
    })
    ;(bible.props || []).forEach((prop, i) => {
      add(`production_bible.props.${i}.description`, prop.description)
    })
    ;(bible.keyEvents || []).forEach((ev, i) => {
      add(`keyEvents.${i}.description`, ev.description)
    })
    ;(bible.storyThreads || []).forEach((thread, i) => {
      add(`storyThreads.${i}.name`, thread.name)
      add(`storyThreads.${i}.description`, thread.description)
    })
  }

  const episodes = series.episodeBlueprints || []
  const activeEpisodeId = selectedEpisodeId || episodes[0]?.id
  episodes.forEach((ep, i) => {
    add(`episode_blueprints.${i}.title`, ep.title)
    add(`episode_blueprints.${i}.logline`, ep.logline)
    if (ep.id === activeEpisodeId) {
      add(`episode_blueprints.${i}.synopsis`, ep.synopsis)
      add(`episode_blueprints.${i}.episodeHook`, ep.episodeHook)
      add(`episode_blueprints.${i}.previousEpisodeRecap`, ep.previousEpisodeRecap)
      ;(ep.plotDevelopments || []).forEach((dev, j) => {
        add(`episode_blueprints.${i}.plotDevelopments.${j}`, dev)
      })
      ;(ep.beats || []).forEach((beat, j) => {
        add(`episode_blueprints.${i}.beats.${j}.title`, beat.title)
        add(`episode_blueprints.${i}.beats.${j}.description`, beat.description)
      })
    }
  })

  return fields
}

function resolveText<T extends string | undefined>(
  resolve: (path: string) => FieldTranslation,
  path: string,
  fallback: T
): T {
  if (!fallback) return fallback
  return (resolve(path).text || fallback) as T
}

/**
 * Produce a display-localized shallow copy of `SeriesResponse` for read surfaces
 * without mutating the canonical source object used for edits and generation.
 */
export function applySeriesTranslations(
  series: SeriesResponse,
  resolve: (path: string) => FieldTranslation
): SeriesResponse {
  const bible = series.productionBible
  const localizedBible: SeriesProductionBible = bible
    ? {
        ...bible,
        logline: resolveText(resolve, 'production_bible.logline', bible.logline),
        synopsis: resolveText(resolve, 'production_bible.synopsis', bible.synopsis),
        setting: resolveText(resolve, 'production_bible.setting', bible.setting),
        timeframe: resolveText(resolve, 'production_bible.timeframe', bible.timeframe),
        protagonist: bible.protagonist
          ? {
              ...bible.protagonist,
              goal: resolveText(resolve, 'production_bible.protagonist.goal', bible.protagonist.goal),
              flaw: resolveText(resolve, 'production_bible.protagonist.flaw', bible.protagonist.flaw),
            }
          : bible.protagonist,
        antagonistConflict: bible.antagonistConflict
          ? {
              ...bible.antagonistConflict,
              description: resolveText(
                resolve,
                'production_bible.antagonistConflict.description',
                bible.antagonistConflict.description
              ),
            }
          : bible.antagonistConflict,
        toneGuidelines: resolveText(
          resolve,
          'production_bible.toneGuidelines',
          bible.toneGuidelines
        ),
        visualGuidelines: resolveText(
          resolve,
          'production_bible.visualGuidelines',
          bible.visualGuidelines
        ),
        audioGuidelines: resolveText(
          resolve,
          'production_bible.audioGuidelines',
          bible.audioGuidelines
        ),
        consistencyRules: bible.consistencyRules
          ? bible.consistencyRules.map((rule, i) =>
              resolveText(resolve, `production_bible.consistencyRules.${i}`, rule)
            )
          : bible.consistencyRules,
        worldBuildingNotes: bible.worldBuildingNotes
          ? bible.worldBuildingNotes.map((note, i) =>
              resolveText(resolve, `production_bible.worldBuildingNotes.${i}`, note)
            )
          : bible.worldBuildingNotes,
        characters: (bible.characters || []).map((ch, i) => ({
          ...ch,
          description: resolveText(
            resolve,
            `production_bible.characters.${i}.description`,
            ch.description
          ),
          appearance: resolveText(
            resolve,
            `production_bible.characters.${i}.appearance`,
            ch.appearance
          ),
          backstory: resolveText(
            resolve,
            `production_bible.characters.${i}.backstory`,
            ch.backstory
          ),
          personality: resolveText(
            resolve,
            `production_bible.characters.${i}.personality`,
            ch.personality
          ),
        })),
        locations: (bible.locations || []).map((loc, i) => ({
          ...loc,
          description: resolveText(
            resolve,
            `production_bible.locations.${i}.description`,
            loc.description
          ),
        })),
        props: bible.props
          ? bible.props.map((prop, i) => ({
              ...prop,
              description: resolveText(
                resolve,
                `production_bible.props.${i}.description`,
                prop.description
              ),
            }))
          : bible.props,
        keyEvents: bible.keyEvents
          ? bible.keyEvents.map((ev, i) => ({
              ...ev,
              description: resolveText(resolve, `keyEvents.${i}.description`, ev.description),
            }))
          : bible.keyEvents,
        storyThreads: bible.storyThreads
          ? bible.storyThreads.map((thread, i) => ({
              ...thread,
              name: resolveText(resolve, `storyThreads.${i}.name`, thread.name),
              description: resolveText(
                resolve,
                `storyThreads.${i}.description`,
                thread.description
              ),
            }))
          : bible.storyThreads,
      }
    : bible

  const localizedEpisodes: EpisodeBlueprintResponse[] = (series.episodeBlueprints || []).map(
    (ep, i) => ({
      ...ep,
      title: resolveText(resolve, `episode_blueprints.${i}.title`, ep.title) || ep.title,
      logline: resolveText(resolve, `episode_blueprints.${i}.logline`, ep.logline) || ep.logline,
      synopsis:
        resolveText(resolve, `episode_blueprints.${i}.synopsis`, ep.synopsis) || ep.synopsis,
      episodeHook: resolveText(
        resolve,
        `episode_blueprints.${i}.episodeHook`,
        ep.episodeHook
      ),
      previousEpisodeRecap: resolveText(
        resolve,
        `episode_blueprints.${i}.previousEpisodeRecap`,
        ep.previousEpisodeRecap
      ),
      plotDevelopments: ep.plotDevelopments
        ? ep.plotDevelopments.map(
            (dev, j) =>
              resolveText(resolve, `episode_blueprints.${i}.plotDevelopments.${j}`, dev) || dev
          )
        : ep.plotDevelopments,
      beats: (ep.beats || []).map((beat, j) => ({
        ...beat,
        title:
          resolveText(resolve, `episode_blueprints.${i}.beats.${j}.title`, beat.title) ||
          beat.title,
        description:
          resolveText(
            resolve,
            `episode_blueprints.${i}.beats.${j}.description`,
            beat.description
          ) || beat.description,
      })),
    })
  )

  return {
    ...series,
    title: resolveText(resolve, 'title', series.title) || series.title,
    logline: resolveText(resolve, 'logline', series.logline) ?? series.logline,
    genre: resolveText(resolve, 'genre', series.genre) ?? series.genre,
    productionBible: localizedBible,
    episodeBlueprints: localizedEpisodes,
  }
}

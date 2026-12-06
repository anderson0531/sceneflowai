/**
 * Series Continuity Context Builder
 * 
 * Gathers story threads, key events, episode summaries, and consistency rules
 * from a series' Reference Library and assembles them into a prompt-ready block
 * for injection into AI generation and editing endpoints.
 * 
 * This is the single source of truth for cross-episode continuity context.
 * Used by: script generation, treatment optimization, scene expansion,
 * scene optimization, script optimization, and direction optimization.
 * 
 * @see /src/types/series.ts for type definitions
 */

import type {
  SeriesProductionBible,
  SeriesEpisodeBlueprint,
  SeriesSeason,
  SeriesStorylineMode,
  StoryThread,
  KeyEvent,
  EpisodeSummary,
  SeriesContinuityContext,
} from '@/types/series'
import type { ReferenceCatalog } from '@/types/referenceLibrary'
import { formatReferenceCatalogForPrompt, MAX_ROSTER_ENTRIES } from '@/lib/referenceLibrary/projection'
import {
  type ContentIntent,
  resolveContentIntentFromMetadata,
} from '@/lib/content/contentIntent'
import type { SeriesLibraryLock } from '@/lib/series/bindLibraryAssets'
import {
  ensureSeasons,
  getSeasonEpisodeNeighbors,
  resolveSeriesStorylineMode,
} from '@/lib/series/seasons'

// Maximum tokens (approximate) to keep the continuity block within budget.
// Full detail for the last 3 episodes, one-line summaries for older ones.
export type SeriesContinuityResult = SeriesContinuityContext & {
  lockedLibrary: SeriesLibraryLock
}

const MAX_RECENT_EPISODES_FULL = 3
const MAX_KEY_EVENTS_IN_PROMPT = 30
const MAX_STORY_THREADS_IN_PROMPT = 15

/**
 * Build a SeriesContinuityContext from raw series data.
 * This is a pure function — no DB calls. The caller loads the series first.
 * 
 * @param bible         The series reference library
 * @param blueprints    All episode blueprints (for fallback summaries/threads)
 * @param seriesTitle   Series title
 * @param seriesLogline Series logline
 * @param currentEpisodeNumber  The episode being generated/edited
 * @param totalEpisodes Total planned episodes
 */
export function buildContinuityContext(
  bible: SeriesProductionBible,
  blueprints: SeriesEpisodeBlueprint[],
  seriesTitle: string,
  seriesLogline: string,
  currentEpisodeNumber: number,
  totalEpisodes: number,
  format?: string,
  genre?: string,
  referenceCatalog?: ReferenceCatalog,
  seriesMetadata?: Record<string, unknown>
): SeriesContinuityResult {
  const contentIntent = resolveContentIntentFromMetadata({ format, genre })
  const seasons = ensureSeasons(bible, blueprints, seriesMetadata)
  const neighbors = getSeasonEpisodeNeighbors(blueprints, seasons, currentEpisodeNumber)
  const activeSeason = neighbors.season
  const storylineMode = resolveSeriesStorylineMode(bible, seriesMetadata, activeSeason)
  const currentEpisode = blueprints.find((bp) => bp.episodeNumber === currentEpisodeNumber)

  // 1. Gather episode summaries from bible (canonical) or fall back to blueprint synopses.
  // In serialized seasons, include prior episodes even if still in 'blueprint' status so Episode 2+
  // always inherits Episode 1's storyline and ending cliffhanger.
  const episodeSummaries = gatherEpisodeSummaries(
    bible,
    blueprints,
    currentEpisodeNumber,
    storylineMode,
    activeSeason
  )

  // 2. Gather active (unresolved) story threads
  const activeStoryThreads = gatherActiveStoryThreads(bible, blueprints, currentEpisodeNumber)

  // 3. Gather key events from previous episodes
  const keyEvents = gatherKeyEvents(bible, currentEpisodeNumber)

  // 4. Derive current character statuses from key events
  const characterStatuses = deriveCharacterStatuses(bible, keyEvents)

  // 5. Merge bible unresolved hooks with the immediately preceding episode's cliffhanger in serialized mode
  const unresolvedHooks = [...(bible.unresolvedHooks || [])]
  if (storylineMode === 'serialized' && neighbors.previousEpisode?.episodeHook?.trim()) {
    const prevHook = `From Ep ${neighbors.previousEpisode.episodeNumber} ("${neighbors.previousEpisode.title}"): ${neighbors.previousEpisode.episodeHook.trim()}`
    if (!unresolvedHooks.some((h) => h.includes(neighbors.previousEpisode!.episodeHook!.trim()))) {
      unresolvedHooks.unshift(prevHook)
    }
  }

  // 6. Build the pre-formatted prompt block
  const episodeCharacterIds = episodeLibraryCharacterIds(blueprints, currentEpisodeNumber)
  const lockedLibrary = lockedLibraryFromBible(bible, episodeCharacterIds)
  const referenceRoster = buildReferenceRosterFromBible(
    bible,
    referenceCatalog,
    episodeCharacterIds
  )

  const continuityPromptBlock = formatContinuityPromptBlock({
    seriesTitle,
    seriesLogline,
    seriesSynopsis: bible.synopsis || '',
    currentEpisodeNumber,
    totalEpisodes,
    setting: bible.setting || '',
    protagonist: bible.protagonist || { name: '', goal: '' },
    antagonistConflict: bible.antagonistConflict || { type: 'self', description: '' },
    episodeSummaries,
    activeStoryThreads,
    keyEvents,
    characterStatuses,
    consistencyRules: bible.consistencyRules || [],
    worldBuildingNotes: bible.worldBuildingNotes || [],
    toneGuidelines: bible.toneGuidelines,
    visualGuidelines: bible.visualGuidelines,
    audioGuidelines: bible.audioGuidelines,
    unresolvedHooks,
    contentIntent,
    referenceRoster,
    season: activeSeason,
    episodeInSeason: neighbors.episodeInSeason,
    totalInSeason: neighbors.totalInSeason,
    storylineMode,
    previousEpisodeRecap: currentEpisode?.previousEpisodeRecap,
    seasonArcRole: currentEpisode?.seasonArcRole,
    nextEpisodeTitle: neighbors.nextEpisode?.title,
    nextEpisodeLogline: neighbors.nextEpisode?.logline,
  })

  return {
    seriesTitle,
    seriesLogline,
    currentEpisodeNumber,
    totalEpisodes,
    setting: bible.setting || '',
    protagonist: bible.protagonist || { name: '', goal: '' },
    antagonistConflict: bible.antagonistConflict || { type: 'self', description: '' },
    episodeSummaries,
    activeStoryThreads,
    keyEvents,
    characterStatuses,
    consistencyRules: bible.consistencyRules || [],
    worldBuildingNotes: bible.worldBuildingNotes || [],
    toneGuidelines: bible.toneGuidelines,
    visualGuidelines: bible.visualGuidelines,
    audioGuidelines: bible.audioGuidelines,
    continuityPromptBlock,
    lockedLibrary,
  }
}

// ─── Internal helpers ────────────────────────────────────────────────────────

function gatherEpisodeSummaries(
  bible: SeriesProductionBible,
  blueprints: SeriesEpisodeBlueprint[],
  currentEpisodeNumber: number,
  storylineMode: SeriesStorylineMode = 'episodic',
  activeSeason?: SeriesSeason
): EpisodeSummary[] {
  const summaries: EpisodeSummary[] = []

  // Canonical summaries from bible (preferred — these are human-approved)
  const bibleSummaries = bible.episodeSummaries || []

  for (const bp of blueprints) {
    if (bp.episodeNumber >= currentEpisodeNumber) continue // Only previous episodes
    const inActiveSeason =
      !activeSeason || activeSeason.episodeNumbers.includes(bp.episodeNumber)
    // In episodic mode, skip unstarted blueprint-only episodes (legacy behavior).
    // In serialized mode, always include prior episodes in the same season so Part X picks up Part X-1's arc & cliffhanger.
    if (bp.status === 'blueprint' && !(storylineMode === 'serialized' && inActiveSeason)) continue

    const canonical = bibleSummaries.find(s => s.episodeNumber === bp.episodeNumber)
    if (canonical) {
      summaries.push(canonical)
    } else {
      // Fallback: use blueprint synopsis + ending hook as a summary
      const baseSummary = bp.synopsis || bp.logline || `Episode ${bp.episodeNumber}`
      const hookSuffix =
        storylineMode === 'serialized' && bp.episodeHook?.trim()
          ? ` Ending cliffhanger: ${bp.episodeHook.trim()}`
          : ''
      summaries.push({
        episodeNumber: bp.episodeNumber,
        title: bp.title,
        summary: `${baseSummary}${hookSuffix}`,
        keyEventIds: [],
        createdAt: new Date().toISOString(),
      })
    }
  }

  return summaries.sort((a, b) => a.episodeNumber - b.episodeNumber)
}

function gatherActiveStoryThreads(
  bible: SeriesProductionBible,
  blueprints: SeriesEpisodeBlueprint[],
  currentEpisodeNumber: number
): StoryThread[] {
  // Priority: use bible-level aggregated threads if they exist
  if (bible.storyThreads && bible.storyThreads.length > 0) {
    return bible.storyThreads
      .filter(t => t.status !== 'resolved')
      .slice(0, MAX_STORY_THREADS_IN_PROMPT)
  }

  // Fallback: aggregate from episode blueprints (the seriesGenerationService pattern)
  const threadMap = new Map<string, StoryThread>()

  for (const ep of blueprints) {
    if (ep.episodeNumber >= currentEpisodeNumber) continue
    if (!ep.storyThreads) continue

    for (const thread of ep.storyThreads) {
      const key = thread.id || thread.name
      const existing = threadMap.get(key)
      if (existing) {
        // Update status to the latest episode's status
        existing.status = thread.status
        if (thread.description) existing.description = thread.description
      } else if (thread.status !== 'resolved') {
        threadMap.set(key, { ...thread })
      }
    }
  }

  return Array.from(threadMap.values()).slice(0, MAX_STORY_THREADS_IN_PROMPT)
}

function gatherKeyEvents(
  bible: SeriesProductionBible,
  currentEpisodeNumber: number
): KeyEvent[] {
  if (!bible.keyEvents) return []

  return bible.keyEvents
    .filter(e => e.episodeNumber < currentEpisodeNumber)
    .sort((a, b) => a.episodeNumber - b.episodeNumber)
    .slice(-MAX_KEY_EVENTS_IN_PROMPT)
}

function deriveCharacterStatuses(
  bible: SeriesProductionBible,
  keyEvents: KeyEvent[]
): Record<string, string> {
  const statuses: Record<string, string> = {}

  // Build character name lookup
  const charNameMap = new Map<string, string>()
  for (const c of bible.characters || []) {
    charNameMap.set(c.id, c.name)
  }

  // Process key events chronologically to build current status
  for (const event of keyEvents) {
    for (const charId of event.affectedCharacterIds) {
      const charName = charNameMap.get(charId) || charId
      switch (event.type) {
        case 'death':
          statuses[charName] = 'DECEASED (cannot appear in future episodes)'
          break
        case 'departure':
          statuses[charName] = `Departed / left the story (Ep ${event.episodeNumber})`
          break
        case 'relocation':
          statuses[charName] = `Relocated: ${event.description}`
          break
        case 'injury':
          statuses[charName] = `Injured: ${event.description}`
          break
        case 'transformation':
          statuses[charName] = `Transformed: ${event.description}`
          break
        case 'relationship_change':
          statuses[charName] = `Relationship changed: ${event.description}`
          break
        default:
          statuses[charName] = event.description
      }
    }
  }

  // Also incorporate bible-level episode summaries' characterStatuses
  const bibleSummaries = bible.episodeSummaries || []
  for (const summary of bibleSummaries) {
    if (summary.characterStatuses) {
      for (const [name, status] of Object.entries(summary.characterStatuses)) {
        statuses[name] = status
      }
    }
  }

  return statuses
}

function episodeLibraryCharacterIds(
  blueprints: SeriesEpisodeBlueprint[],
  currentEpisodeNumber: number
): string[] {
  const episode = blueprints.find((entry) => entry.episodeNumber === currentEpisodeNumber)
  return (episode?.characters || []).map((character) => character.characterId).filter(Boolean)
}

export function lockedLibraryFromBible(
  bible: SeriesProductionBible,
  episodeCharacterIds: string[] = []
): SeriesLibraryLock {
  const characters = bible.characters || []
  const featured = episodeCharacterIds.length
    ? characters.filter((character) => episodeCharacterIds.includes(character.id))
    : characters
  const cast = featured.length > 0 ? featured : characters
  return {
    characters: cast.map((character) => {
      const refImage = character.referenceImageUrl || (character as any).referenceImage
      const standingAppearance = character.appearanceDescription || character.appearance
      return {
        id: character.id,
        name: character.name,
        role: character.role,
        description: character.description || standingAppearance || '',
        ...(standingAppearance ? { appearance: standingAppearance } : {}),
        ...(character.age !== undefined ? { age: String(character.age) } : {}),
        ...(character.gender ? { gender: character.gender } : {}),
        ...(character.ethnicity ? { ethnicity: character.ethnicity } : {}),
        ...(character.build ? { build: character.build } : {}),
        ...(character.hairStyle ? { hairStyle: character.hairStyle } : {}),
        ...(character.hairColor ? { hairColor: character.hairColor } : {}),
        ...(character.eyeColor ? { eyeColor: character.eyeColor } : {}),
        ...(character.keyFeature ? { keyFeature: character.keyFeature } : {}),
        ...(character.expression ? { expression: character.expression } : {}),
        ...(character.defaultWardrobe ? { defaultWardrobe: character.defaultWardrobe } : {}),
        ...(character.wardrobeAccessories ? { wardrobeAccessories: character.wardrobeAccessories } : {}),
        ...(character.familyRelationships ? { familyRelationships: character.familyRelationships } : {}),
        ...(refImage ? { referenceImage: refImage } : {}),
      }
    }),
    locations: (bible.locations || []).map((location) => {
      const locRefImage = location.referenceImageUrl || (location as any).referenceImage
      return {
        id: location.id,
        name: location.name,
        description: location.description || location.visualDescription || '',
        ...(locRefImage ? { referenceImage: locRefImage } : {}),
      }
    }),
    props: (bible.props || []).map((prop) => {
      const propRefImage = prop.referenceImageUrl || (prop as any).referenceImage
      const propAny = prop as any
      return {
        id: prop.id,
        name: prop.name,
        description: prop.description || '',
        ...(propAny.category ? { category: propAny.category } : {}),
        ...(propAny.significance ? { significance: propAny.significance } : {}),
        ...(propAny.importance ? { importance: propAny.importance } : {}),
        ...(propRefImage ? { referenceImage: propRefImage } : {}),
      }
    }),
  }
}

function buildReferenceRosterFromBible(
  bible: SeriesProductionBible,
  referenceCatalog: ReferenceCatalog | undefined,
  episodeCharacterIds: string[]
): string {
  const library = lockedLibraryFromBible(bible, episodeCharacterIds)
  const hasBibleAssets =
    library.characters.length + library.locations.length + library.props.length > 0
  if (!hasBibleAssets && referenceCatalog) {
    return formatReferenceCatalogForPrompt(referenceCatalog, MAX_ROSTER_ENTRIES)
  }

  const lines: string[] = [
    'REFERENCE ROSTER (locked series library — reuse these names, roles, and descriptions verbatim):',
  ]
  for (const character of library.characters) {
    const metaParts: string[] = []
    if (character.age !== undefined && String(character.age).trim()) {
      metaParts.push(`age="${String(character.age).trim()}"`)
    }
    if (character.ethnicity) {
      metaParts.push(`ethnicity="${character.ethnicity}"`)
    }
    if (character.appearance) {
      metaParts.push(`appearance="${character.appearance}"`)
    }
    if (character.familyRelationships && character.familyRelationships.length > 0) {
      const relStr = character.familyRelationships
        .map((r) => `${r.relation}${r.biological === false ? '(non-bio)' : ''}->${r.relatedCharacterName}`)
        .join(', ')
      metaParts.push(`family="${relStr}"`)
    }
    lines.push(
      `  [CHARACTER] id=${character.id} name="${character.name}" role="${character.role}"${metaParts.length ? ` ${metaParts.join(' ')}` : ''} description="${character.description}"`
    )
  }
  for (const location of library.locations) {
    lines.push(
      `  [LOCATION] id=${location.id} name="${location.name}" description="${location.description}"`
    )
  }
  for (const prop of library.props) {
    lines.push(`  [PROP] id=${prop.id} name="${prop.name}" description="${prop.description}"`)
  }
  if (lines.length === 1) return ''
  lines.push('')
  return lines.join('\n')
}

function formatContinuityPromptBlock(ctx: {
  seriesTitle: string
  seriesLogline: string
  seriesSynopsis?: string
  currentEpisodeNumber: number
  totalEpisodes: number
  setting: string
  protagonist: { name: string; goal: string; flaw?: string }
  antagonistConflict: { type: string; description: string }
  episodeSummaries: EpisodeSummary[]
  activeStoryThreads: StoryThread[]
  keyEvents: KeyEvent[]
  characterStatuses: Record<string, string>
  consistencyRules: string[]
  worldBuildingNotes: string[]
  toneGuidelines?: string
  visualGuidelines?: string
  audioGuidelines?: string
  unresolvedHooks: string[]
  contentIntent?: ContentIntent
  referenceRoster?: string
  season?: SeriesSeason
  episodeInSeason?: number
  totalInSeason?: number
  storylineMode?: SeriesStorylineMode
  previousEpisodeRecap?: string
  seasonArcRole?: string
  nextEpisodeTitle?: string
  nextEpisodeLogline?: string
}): string {
  const intent = ctx.contentIntent ?? 'fiction'
  const leadLabel =
    intent === 'informational' ? 'Host/Subject' : intent === 'commercial' ? 'Presenter' : intent === 'conversational' ? 'Host' : 'Protagonist'
  const oppositionLabel =
    intent === 'informational' ? 'Core Challenge' : intent === 'commercial' ? 'Pain Point' : intent === 'conversational' ? 'Tension Topic' : 'Conflict'
  const threadsLabel =
    intent === 'fiction' ? 'ACTIVE STORY THREADS' : intent === 'informational' ? 'ACTIVE THEMES / OBJECTIVES' : intent === 'commercial' ? 'VALUE PILLARS / CAMPAIGN THREADS' : 'RECURRING TOPICS / SEGMENTS'
  const eventsLabel = intent === 'fiction' ? 'KEY STORY EVENTS' : 'KEY DEVELOPMENTS'
  const canonLabel = intent === 'fiction' ? 'IRREVERSIBLE CANON EVENTS' : 'ESTABLISHED FACTS (DO NOT CONTRADICT)'
  const participantLabel = intent === 'fiction' ? 'CHARACTER CURRENT STATUS' : 'PARTICIPANT CURRENT STATUS'
  const lines: string[] = []

  lines.push('=== SERIES CONTINUITY CONTEXT (MUST FOLLOW) ===')
  lines.push(`Series: "${ctx.seriesTitle}"`)
  if (ctx.seriesLogline) lines.push(`Series logline: ${ctx.seriesLogline}`)
  if (ctx.seriesSynopsis) lines.push(`Series synopsis: ${ctx.seriesSynopsis}`)
  lines.push(`Episode: ${ctx.currentEpisodeNumber} of ${ctx.totalEpisodes}`)
  if (ctx.season && (ctx.storylineMode === 'serialized' || ctx.season.number > 1 || ctx.season.seasonArc)) {
    const partLabel =
      ctx.episodeInSeason && ctx.totalInSeason
        ? ` — S${ctx.season.number}E${String(ctx.episodeInSeason).padStart(2, '0')} (Part ${ctx.episodeInSeason} of ${ctx.totalInSeason})`
        : ''
    lines.push(`Season: ${ctx.season.title}${partLabel}`)
  }
  if (ctx.storylineMode === 'serialized') {
    lines.push(
      `Storyline structure: SERIALIZED SEASON-LONG STORYLINE (this episode is one continuous chapter of Season ${ctx.season?.number ?? 1}, NOT a standalone story)`
    )
    if (ctx.season?.seasonArc) {
      lines.push(`Season ${ctx.season.number} Master Arc: ${ctx.season.seasonArc}`)
    }
    if (ctx.seasonArcRole) {
      lines.push(`This episode's role in the season arc: ${ctx.seasonArcRole}`)
    }
    if (ctx.previousEpisodeRecap) {
      lines.push(`Direct pickup from previous episode: ${ctx.previousEpisodeRecap}`)
    }
    if (ctx.nextEpisodeTitle && ctx.episodeInSeason && ctx.totalInSeason && ctx.episodeInSeason < ctx.totalInSeason) {
      lines.push(
        `Next episode handoff: Do NOT resolve the overarching season conflict yet — end by setting up Ep ${ctx.currentEpisodeNumber + 1} ("${ctx.nextEpisodeTitle}"${ctx.nextEpisodeLogline ? `: ${ctx.nextEpisodeLogline}` : ''}).`
      )
    } else if (ctx.episodeInSeason && ctx.totalInSeason && ctx.episodeInSeason === ctx.totalInSeason) {
      lines.push(
        `Season Finale mandate: Deliver the culminating climax and payoff for Season ${ctx.season?.number ?? 1}'s overarching storyline.`
      )
    }
  }
  if (ctx.setting) lines.push(`Setting: ${ctx.setting}`)
  if (ctx.protagonist?.name) {
    lines.push(`${leadLabel}: ${ctx.protagonist.name} — Goal/Role: ${ctx.protagonist.goal}${ctx.protagonist.flaw ? `, Trait: ${ctx.protagonist.flaw}` : ''}`)
  }
  if (ctx.antagonistConflict?.description) {
    lines.push(`${oppositionLabel}: ${ctx.antagonistConflict.description}${ctx.antagonistConflict.type ? ` (${ctx.antagonistConflict.type})` : ''}`)
  }
  lines.push('')

  if (ctx.referenceRoster) {
    lines.push(ctx.referenceRoster)
  }

  // Previous episode summaries — full for recent, one-line for older
  if (ctx.episodeSummaries.length > 0) {
    lines.push('PREVIOUS EPISODES:')
    for (const summary of ctx.episodeSummaries) {
      const isRecent = summary.episodeNumber > ctx.currentEpisodeNumber - MAX_RECENT_EPISODES_FULL - 1
      if (isRecent) {
        lines.push(`  Ep ${summary.episodeNumber} "${summary.title}": ${summary.summary}`)
      } else {
        // One-line summary for older episodes to save tokens
        const brief = summary.summary.length > 120 
          ? summary.summary.substring(0, 120) + '...'
          : summary.summary
        lines.push(`  Ep ${summary.episodeNumber}: ${brief}`)
      }
    }
    lines.push('')
  }

  // Active story threads
  if (ctx.activeStoryThreads.length > 0) {
    lines.push(`${threadsLabel} (continue or resolve these):`)
    for (const thread of ctx.activeStoryThreads) {
      lines.push(`  - ${thread.name} (${thread.type}, ${thread.status}): ${thread.description || 'No description'}`)
    }
    lines.push('')
  }

  // Key events / canon constraints
  const irreversibleEvents = ctx.keyEvents.filter(e => e.irreversible)
  if (irreversibleEvents.length > 0) {
    lines.push(`${canonLabel} (DO NOT CONTRADICT):`)
    for (const event of irreversibleEvents) {
      lines.push(`  - [Ep ${event.episodeNumber}] ${event.type.toUpperCase()}: ${event.description}`)
    }
    lines.push('')
  }

  // Non-irreversible key events (context)
  const contextEvents = ctx.keyEvents.filter(e => !e.irreversible)
  if (contextEvents.length > 0) {
    lines.push(`${eventsLabel} (for context):`)
    for (const event of contextEvents) {
      lines.push(`  - [Ep ${event.episodeNumber}] ${event.description}`)
    }
    lines.push('')
  }

  // Character current statuses
  const statusEntries = Object.entries(ctx.characterStatuses)
  if (statusEntries.length > 0) {
    lines.push(`${participantLabel}:`)
    for (const [name, status] of statusEntries) {
      lines.push(`  - ${name}: ${status}`)
    }
    lines.push('')
  }

  // Unresolved hooks/cliffhangers
  if (ctx.unresolvedHooks.length > 0) {
    lines.push('UNRESOLVED HOOKS (address or continue):')
    for (const hook of ctx.unresolvedHooks) {
      lines.push(`  - ${hook}`)
    }
    lines.push('')
  }

  // Consistency rules
  if (ctx.consistencyRules.length > 0) {
    lines.push('CONSISTENCY RULES:')
    for (const rule of ctx.consistencyRules) {
      lines.push(`  - ${rule}`)
    }
    lines.push('')
  }

  // Guidelines
  if (ctx.toneGuidelines) lines.push(`Tone: ${ctx.toneGuidelines}`)
  if (ctx.visualGuidelines) lines.push(`Visual: ${ctx.visualGuidelines}`)
  if (ctx.audioGuidelines) lines.push(`Audio: ${ctx.audioGuidelines}`)

  lines.push(
    'Follow the consistency rules, active story threads, canon events, and previous episodes. Do not contradict them.'
  )
  lines.push('=== END SERIES CONTINUITY ===')
  lines.push('')

  return lines.join('\n')
}

// ─── Server-side helper (loads series from DB) ───────────────────────────────

/**
 * Load a series from the database and build its continuity context.
 * Use this in API routes where you have a seriesId but not the full series object.
 * 
 * @param seriesId The series UUID
 * @param currentEpisodeNumber The episode being worked on
 * @returns SeriesContinuityContext or null if series not found
 */
export async function loadSeriesContinuityContext(
  seriesId: string,
  currentEpisodeNumber: number
): Promise<SeriesContinuityResult | null> {
  try {
    // Dynamic import to avoid bundling Sequelize models in client code
    const { Series } = await import('@/models/Series')
    
    const series = await Series.findByPk(seriesId)
    if (!series) return null

    const bible = series.production_bible || {} as SeriesProductionBible
    const blueprints = series.episode_blueprints || []
    const meta = (series as any).metadata || {}

    return buildContinuityContext(
      bible,
      blueprints,
      series.title,
      series.logline || '',
      currentEpisodeNumber,
      series.max_episodes || blueprints.length,
      meta.format,
      series.genre,
      undefined,
      meta
    )
  } catch (error) {
    console.error('[ContinuityContext] Failed to load series context:', error)
    return null
  }
}

/**
 * Given a project (loaded from DB), determine if it belongs to a series
 * and return the continuity context if so.
 * 
 * @param project The Project model instance
 * @returns SeriesContinuityContext or null if not a series episode
 */
export async function loadContinuityContextForProject(
  project: any
): Promise<SeriesContinuityResult | null> {
  const seriesId = project.series_id
  if (!seriesId) return null

  const episodeNumber = project.episode_number || project.metadata?.episodeNumber || 1
  return loadSeriesContinuityContext(seriesId, episodeNumber)
}

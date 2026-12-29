/**
 * Shared episode batch prompt builder for series generation.
 * Ensures format/intent-aware prompts across generate and episodes/add routes.
 */

import type { ContentIntent } from '@/lib/content/contentIntent'
import { resolveContentIntentFromMetadata } from '@/lib/content/contentIntent'
import {
  getSeriesProductionProfile,
  type SeriesProductionEngine,
} from '@/config/series/productionFormats'
import { SERIES_CHARACTER_NAMING_BLOCK } from '@/lib/character/characterNamingPrompt'
import { buildProperNounGlossary, localeDirective } from '@/lib/prompts/localeDirective'
import { buildArtStylePromptBlock } from '@/lib/treatment/blueprintFoundation'
import type { ArtStyleSpec } from '@/lib/artStyle/globalArtStyle'
import type { SeriesSeasonArcBeat, SeriesStorylineMode } from '@/types/series'
import { computeSerializedArcPhase } from '@/lib/series/seasons'

export interface PreviousEpisodeDetail {
  episodeNumber: number
  episodeInSeason?: number
  title: string
  synopsis?: string
  finalBeat?: string
  episodeHook?: string
  plotDevelopments?: string[]
}

export interface EpisodeBatchPromptInput {
  seriesTitle: string
  logline?: string
  synopsis?: string
  genre?: string
  tone?: string
  format?: string
  contentIntent?: ContentIntent
  storylineMode?: SeriesStorylineMode
  seasonNumber?: number
  seasonTitle?: string
  seasonArc?: string
  /** 1-based episode index within the season for the first episode in this batch */
  seasonEpisodeStart?: number
  /** Total planned episodes in this season (e.g. 10) */
  seasonPlannedEpisodes?: number
  /** Episode-by-episode season arc roadmap */
  seasonArcRoadmap?: SeriesSeasonArcBeat[]
  /** Immediate previous episode details so serialized batches pick up directly from its ending */
  previousEpisodeDetail?: PreviousEpisodeDetail
  artStyle?: string
  artStyleSpec?: Partial<ArtStyleSpec> | null
  characters?: Array<{ name?: string; role?: string; description?: string }>
  protagonist?: { name?: string; goal?: string; flaw?: string; characterId?: string }
  antagonistConflict?: { description?: string; type?: string }
  episodeSummaries: string
  activeThreads: Array<{ name: string; type: string; status: string; description?: string }>
  totalPlannedEpisodes: number
  startEpisodeNumber: number
  count: number
  /** Language episode prose should be authored in. Defaults to English. */
  storyLocale?: string
  /** Location and prop names from the series bible, kept verbatim. */
  locations?: Array<{ name?: string | null } | null>
  props?: Array<{ name?: string | null } | null>
}

export function resolveSeriesContentIntent(format?: string, genre?: string): ContentIntent {
  return resolveContentIntentFromMetadata({ format, genre })
}

export interface SeriesFormatMapping {
  personaInstruction: string
  mappingInstruction: string
  leadLabel: string
  oppositionLabel: string
  threadsLabel: string
  nonFiction: boolean
}

const NONFICTION_BAN =
  'Do NOT invent a fictional plot, cast, antagonist, or fatal flaw.'

function engineMapping(engine: SeriesProductionEngine): Omit<SeriesFormatMapping, 'nonFiction'> {
  if (engine === 'educational') {
    return {
      personaInstruction: 'You are an expert curriculum designer and educational video producer.',
      leadLabel: 'HOST/INSTRUCTOR',
      oppositionLabel: 'LEARNING CHALLENGE',
      threadsLabel: 'LEARNING OBJECTIVES / THEMES',
      mappingInstruction: `
CRITICAL SCHEMA MAPPING FOR EDUCATIONAL CONTENT:
- Ensure the curriculum is structured and builds on prior knowledge.
- "protagonist": Host, Lead Instructor, or Guide. This is a presenter, not a fictional hero.
- "antagonistConflict": Core learning challenge or misconception, not a fictional villain.
- "storyThreads": Learning objectives or recurring themes.
- "episodes": Individual lessons or training modules, sequenced from foundational to advanced.
- episode "beats": Lesson segments (Intro, Core Concept, Demonstration, Review).
- ${NONFICTION_BAN}`,
    }
  }

  if (engine === 'podcast') {
    return {
      personaInstruction: 'You are an expert podcast producer and showrunner.',
      leadLabel: 'HOST',
      oppositionLabel: 'TOPIC TENSION',
      threadsLabel: 'RECURRING SEGMENTS / THEMES',
      mappingInstruction: `
CRITICAL SCHEMA MAPPING FOR PODCAST CONTENT:
- "protagonist": Main host. This is a presenter, not a fictional hero.
- "characters": Co-hosts or guests from the creator's subject.
- "antagonistConflict": The question, debate, or subject tension. Not a fictional villain.
- "storyThreads": Recurring segments or season themes.
- episode "beats": Show segments (Intro, Main conversation, Outro).
- ${NONFICTION_BAN} If the creator explicitly describes fiction audio, follow that premise instead.`,
    }
  }

  if (engine === 'documentary') {
    return {
      personaInstruction: 'You are an expert documentary filmmaker and docuseries producer.',
      leadLabel: 'NARRATOR/HOST',
      oppositionLabel: 'REAL SUBJECT',
      threadsLabel: 'SUBJECT ANGLES / TIMELINES',
      mappingInstruction: `
CRITICAL SCHEMA MAPPING FOR DOCUMENTARY CONTENT:
- Hosts and narrators present the creator's stated subject. Pictures and scenes illustrate those events.
- "protagonist": Narrator, host, or the real subject being followed. Not a fictional hero, and not a fatal flaw.
- "characters": Narrators, interviewees, or real people from the stated subject. Do not invent a fictional cast.
- "antagonistConflict": The real issue, event, or question being examined. Do NOT invent a fictional antagonist.
- "storyThreads": Angles, timelines, or questions about the stated subject.
- "episodes": Installments that move through the real subject.
- episode "beats": Narration segments (Introduce the event, illustrate what happened, explain what it means).
- ${NONFICTION_BAN} Do not fill missing facts with invented drama.`,
    }
  }

  if (engine === 'demo') {
    return {
      personaInstruction: 'You are an expert product marketer and technical evangelist.',
      leadLabel: 'PRESENTER',
      oppositionLabel: 'PAIN POINT',
      threadsLabel: 'VALUE PILLARS',
      mappingInstruction: `
CRITICAL SCHEMA MAPPING FOR COMMERCIAL CONTENT:
- "protagonist": Presenter, product specialist, or customer in the real use case.
- "antagonistConflict": Customer pain point or the problem the product addresses. Not a fictional villain.
- "storyThreads": Features, workflows, or proof points.
- episode "beats": Problem, demonstration, result.
- ${NONFICTION_BAN} Do NOT convert this into a fictional screenplay.`,
    }
  }

  if (engine === 'sales') {
    return {
      personaInstruction: 'You are an expert sales director and persuasive content producer.',
      leadLabel: 'PRESENTER',
      oppositionLabel: 'OBJECTION',
      threadsLabel: 'OFFER / CAMPAIGN',
      mappingInstruction: `
CRITICAL SCHEMA MAPPING FOR SALES CONTENT:
- "protagonist": Presenter, brand voice, or the customer in the offer.
- "antagonistConflict": The objection, cost of inaction, or problem the offer addresses. Not a fictional villain.
- "storyThreads": Benefits, proof, and the offer.
- episode "beats": Hook, value, objection, call to action.
- ${NONFICTION_BAN} Do NOT convert this into a fictional screenplay.`,
    }
  }

  if (engine === 'news') {
    return {
      personaInstruction: 'You are an expert journalist and news producer.',
      leadLabel: 'ANCHOR/REPORTER',
      oppositionLabel: 'STORY BEING REPORTED',
      threadsLabel: 'DEVELOPMENTS',
      mappingInstruction: `
CRITICAL SCHEMA MAPPING FOR NEWS CONTENT:
- "protagonist": Anchor, reporter, or the real person at the center of the report.
- "characters": Sources, experts, or public figures from the stated story. Do not invent a fictional cast.
- "antagonistConflict": The controversy, crisis, or question being reported. Not a fictional villain.
- "storyThreads": Developments, perspectives, or context from the stated story.
- episode "beats": Lead, reporting, context.
- Maintain factual framing. ${NONFICTION_BAN}`,
    }
  }

  return {
    personaInstruction: 'You are an expert TV series showrunner creating episodic narrative content.',
    leadLabel: 'PROTAGONIST',
    oppositionLabel: 'ANTAGONIST/CONFLICT',
    threadsLabel: 'ACTIVE STORY THREADS',
    mappingInstruction: `
CRITICAL: Each episode must advance the overall series arc. Include "storyThreads" to track ongoing plots.`,
  }
}

export const SOLO_PLUS_AI_COHOST_GRAMMAR_BLOCK = `
SOLO HOST + RECURRING AI CO-HOST VIDEO PODCAST RULES (Benchmarked Creator Spec):
- "protagonist": The primary human Creator Host (cloned Avatar / real presenter).
- "characters": Define EXACTLY ONE primary recurring AI Co-Host with a contrasting vocal register/timbre from the main host so two-shot banter keeps crisp zero-bleed speaker separation.
- Set every episode inside ONE consistent dark-toned / low-key acoustic podcast studio (warm practical rim light) so host compositing stays broadcast-grade.
- Pace spoken beats cleanly for 10-second multi-cam video takes:
  * Single-speaker beats (Cam A 50mm MCU, Cam C 45° Host B-Cam, Cam D 45° Co-Host Single, Cam B 85mm ECU punchline): keep each beat <= 17 spoken words for natural, unhurried cadence.
  * Two-shot table banter beats (35mm Wide Two-Shot): keep combined turn-taking <= 18 words total (~8–10 words per speaker) for crisp Q&A ping-pong.
- Alternate camera angles intentionally across consecutive host beats (never back-to-back identical static angles).
`.trim()

export function getSeriesFormatMapping(format: string): SeriesFormatMapping {
  const profile = getSeriesProductionProfile(format)
  const engine = profile?.engine ?? 'narrative'
  const base = engineMapping(engine)
  const craft = profile?.craft ? `\nCRAFT: ${profile.craft}` : ''
  const coHostAddon =
    format.trim().toLowerCase() === 'solo_plus_ai_cohost'
      ? `\n\n${SOLO_PLUS_AI_COHOST_GRAMMAR_BLOCK}`
      : ''
  const nonFiction = profile ? profile.intent !== 'fiction' : false
  return {
    ...base,
    nonFiction,
    mappingInstruction: `${base.mappingInstruction}${craft}${coHostAddon}`,
  }
}

/** Variable bible instructions. Fiction keeps a dramatic arc; non-fiction narrates the subject. */
export function seriesBibleTaskBlock(
  format: string,
  episodeCount: number,
  storylineMode: SeriesStorylineMode = 'episodic',
  seasonNumber: number = 1
): string {
  const mapping = getSeriesFormatMapping(format)
  const isSerialized = storylineMode === 'serialized'

  if (!mapping.nonFiction) {
    if (isSerialized) {
      return `Create a serialized TV series bible designed for ONE continuous, detailed Season ${seasonNumber} storyline spanning all ${episodeCount} episodes (like a prestige ${episodeCount}-episode serialized drama/thriller/sci-fi season where each episode is one chapter of a single overarching story — NOT standalone episodic plots).

Generate:
1. Series title (memorable, evocative)
2. Logline (1-2 sentences, hooks the audience)
3. Setting (vivid, specific), Protagonist (name, goal, fatal flaw), Antagonist/Conflict
4. Synopsis (2 paragraphs covering the full series premise and overarching conflict)
5. Comprehensive characters and locations arrays
6. Season ${seasonNumber} Master Arc ("seasonArc"): a rich 1-2 paragraph overview of how the single continuous storyline unfolds across all ${episodeCount} episodes from Season Premiere to Season Finale
7. Season ${seasonNumber} Arc Roadmap ("seasonArcRoadmap"): an array with EXACTLY ${episodeCount} entries (seasonEpisodeNumber 1 through ${episodeCount}), assigning each episode its arcPhase and concrete narrative milestone so the central conflict escalates episode by episode and is NOT resolved until Episode ${episodeCount} (the Season Finale).`
    }

    return `Create a series bible that can sustain ${episodeCount} episodic episodes/installments with compelling arcs (each episode resolves its own focused story while sharing the same world, cast, and ongoing series threads).

Generate:
1. Series title (memorable, evocative)
2. Logline (1-2 sentences, hooks the audience)
3. Setting (vivid, specific), Protagonist (name, goal, fatal flaw), Antagonist/Conflict
4. Synopsis (2 paragraphs covering the full series arc)
5. Comprehensive characters and locations arrays.`
  }

  if (isSerialized) {
    return `Create a series bible for a continuous, ${episodeCount}-part Season ${seasonNumber} narrative arc about the creator's stated subject where each installment builds directly on the prior chapter toward a culminating Season ${seasonNumber} conclusion.
${NONFICTION_BAN} Hosts and narrators present that subject, and illustrations depict those events.

Generate:
1. Series title
2. Logline that states the real subject
3. Setting, narrator or host (name and role), and the real issue or question. Do NOT invent a protagonist fatal flaw or a fictional antagonist.
4. Synopsis covering how the stated subject unfolds across the season
5. Narrators, real subjects, and locations. Do not invent a fictional cast.
6. Season ${seasonNumber} Master Arc ("seasonArc") and a ${episodeCount}-entry "seasonArcRoadmap" (seasonEpisodeNumber 1..${episodeCount}) mapping how the single continuous season investigation/curriculum progresses chapter by chapter.`
  }

  return `Create a series bible that can sustain ${episodeCount} installments about the creator's stated subject.
${NONFICTION_BAN} Hosts and narrators present that subject, and illustrations depict those events.

Generate:
1. Series title
2. Logline that states the real subject
3. Setting, narrator or host (name and role), and the real issue or question. Do NOT invent a protagonist fatal flaw or a fictional antagonist.
4. Synopsis covering how the stated subject unfolds across the installments
5. Narrators, real subjects, and locations. Do not invent a fictional cast.`
}

export function seriesBibleSchemaBlock(
  format: string,
  storylineMode: SeriesStorylineMode = 'episodic',
  episodeCount: number = 5
): string {
  const mapping = getSeriesFormatMapping(format)
  const isSerialized = storylineMode === 'serialized'
  const serializedFieldsBlock = isSerialized
    ? `,
    "seasonArc": "1-2 paragraph overview of the single continuous Season 1 storyline spanning all ${episodeCount} episodes",
    "seasonCliffhanger": "Optional final turn or lingering question that can launch Season 2 after Season 1 climaxes",
    "seasonArcRoadmap": [
      {"seasonEpisodeNumber": 1, "arcPhase": "Season Premiere & Catalyst", "milestone": "Concrete turning point that launches the season-long storyline"},
      {"seasonEpisodeNumber": ${episodeCount}, "arcPhase": "Season Finale: Climax & Resolution", "milestone": "Culminating showdown/payoff that resolves the Season 1 central arc"}
    ]`
    : ''

  if (!mapping.nonFiction) {
    return `{
  "title": "Series Title",
  "logline": "Hook that sells the series",
  "genre": "Genre",
  "productionBible": {
    "logline": "Hook",
    "synopsis": "Full series arc synopsis...",
    "setting": "Where and when",
    "timeframe": "Time period",
    "protagonist": {"characterId": "char_1", "name": "Name", "goal": "What they want", "flaw": "Fatal flaw"},
    "antagonistConflict": {"type": "character|nature|society|self|technology", "description": "Central conflict", "characterId": "char_2"},
    "characters": [
      {
        "id": "char_1",
        "name": "Culturally authentic full name",
        "role": "protagonist",
        "age": "Concrete age or narrow band in English, e.g. '36' or 'mid-30s'",
        "gender": "male | female | non-binary",
        "ethnicity": "Specific ethnicity grounded in setting/family in English (or 'Mixed X and Y heritage' if parents differ)",
        "build": "Standing height + physique in English",
        "hairStyle": "Specific style/texture in English",
        "hairColor": "Specific color in English",
        "eyeColor": "Specific eye color in English",
        "keyFeature": "Distinctive physical trait in English",
        "defaultWardrobe": "Signature baseline outfit matching setting/locations in English",
        "description": "Engaging narrative role, playable contradiction, and relationship dynamic",
        "appearance": "2-3 vivid English sentences of standing physical appearance (no clothing)",
        "personality": "Playable traits and vocal cadence",
        "familyRelationships": [
          {"relatedCharacterName": "Exact relative name in cast", "relation": "parent_of | child_of | sibling_of | grandparent_of | grandchild_of | spouse_of", "biological": true}
        ]
      },
      {
        "id": "char_2",
        "name": "Full name",
        "role": "antagonist",
        "age": "early 40s",
        "gender": "male | female | non-binary",
        "ethnicity": "Specific ethnicity in English",
        "description": "Motivation, contradiction, and collision with protagonist",
        "appearance": "2-3 vivid English sentences of standing physical appearance (no clothing)",
        "defaultWardrobe": "Signature baseline outfit in English",
        "personality": "Traits",
        "familyRelationships": []
      }
    ],
    "locations": [
      {"id": "loc_1", "name": "Name", "description": "Significance", "visualDescription": "Visual style"}
    ],
    "toneGuidelines": "Emotional tone and style",
    "visualGuidelines": "Cinematography and visual approach",
    "seriesArcs": ["Main arc description", "Subplot arc description"]${serializedFieldsBlock}
  },
  "episodeBlueprints": []
}`
  }

  return `{
  "title": "Series Title",
  "logline": "What this non-fiction series is about",
  "genre": "Genre",
  "productionBible": {
    "logline": "The stated subject",
    "synopsis": "How the subject unfolds across the installments...",
    "setting": "Where and when the subject takes place",
    "timeframe": "Time period",
    "protagonist": {"characterId": "char_1", "name": "Narrator or host", "goal": "What they present", "flaw": "Real obstacle only. Do not invent a fatal flaw."},
    "antagonistConflict": {"type": "society|nature|issue", "description": "The real issue or question. Not a fictional antagonist."},
    "characters": [
      {"id": "char_1", "name": "Name", "role": "narrator", "description": "How they present the subject", "appearance": "Visual look", "personality": "On-screen manner"}
    ],
    "locations": [
      {"id": "loc_1", "name": "Name", "description": "Why this place matters to the subject", "visualDescription": "What the illustration should show"}
    ],
    "toneGuidelines": "Editorial tone",
    "visualGuidelines": "How illustrations depict the events being narrated",
    "seriesArcs": ["How understanding of the subject develops"]${serializedFieldsBlock}
  },
  "episodeBlueprints": []
}`
}

export interface SeasonRoadmapPromptInput {
  seriesTitle: string
  logline?: string
  synopsis?: string
  genre?: string
  tone?: string
  format?: string
  seasonNumber: number
  seasonTitle?: string
  seasonArcDirection?: string
  episodeCount: number
  storylineMode: SeriesStorylineMode
  previousSeasonSummary?: string
  previousFinaleHook?: string
  activeThreads: Array<{ name: string; type: string; status: string; description?: string }>
  characters?: Array<{ name?: string; role?: string; description?: string }>
  storyLocale?: string
}

/**
 * Prompt to plan a cohesive Season Master Arc and episode-by-episode roadmap
 * when launching Season 2+ (or planning a new serialized season).
 */
export function buildSeasonRoadmapPrompt(input: SeasonRoadmapPromptInput): string {
  const format = input.format || 'narrative'
  const mapping = getSeriesFormatMapping(format)
  const characterList =
    input.characters
      ?.map((c) => `- ${c.name} (${c.role}): ${c.description}`)
      .join('\n') || 'Not specified'
  const threadList =
    input.activeThreads
      .map((t) => `- ${t.name} (${t.type}, ${t.status}): ${t.description || ''}`)
      .join('\n') || 'None tracked'
  const languageBlock = localeDirective(input.storyLocale, {
    properNouns: buildProperNounGlossary({ characters: input.characters }, [input.seriesTitle]),
    keepEnglishFields: ['seasonEpisodeNumber'],
  })

  return `${mapping.personaInstruction}

You are planning **Season ${input.seasonNumber}**${input.seasonTitle ? ` ("${input.seasonTitle}")` : ''} of "${input.seriesTitle}" as a ${input.storylineMode === 'serialized' ? `SINGLE CONTINUOUS, ${input.episodeCount}-EPISODE SERIALIZED STORYLINE` : `${input.episodeCount}-episode episodic season`}.

SERIES LOGLINE: ${input.logline || 'Not specified'}
SERIES SYNOPSIS: ${input.synopsis || 'Not specified'}
FORMAT: ${format} | GENRE: ${input.genre || 'Unspecified'} | TONE: ${input.tone || 'Not specified'}

CAST / SUBJECTS:
${characterList}

PRIOR SEASON CONTEXT:
${input.previousSeasonSummary || 'First expansion season.'}
${input.previousFinaleHook ? `PRIOR SEASON FINALE HOOK / CLIFFHANGER: ${input.previousFinaleHook}` : ''}

ACTIVE THREADS CARRYING FORWARD:
${threadList}

${input.seasonArcDirection ? `CREATOR DIRECTION FOR SEASON ${input.seasonNumber}:\n${input.seasonArcDirection}\n` : ''}
TASK:
Plan Season ${input.seasonNumber} across EXACTLY ${input.episodeCount} episodes (seasonEpisodeNumber 1 to ${input.episodeCount}).
${input.storylineMode === 'serialized' ? `CRITICAL: This is ONE deep, continuous storyline unfolding across all ${input.episodeCount} episodes. Do NOT resolve the central Season ${input.seasonNumber} conflict before Episode ${input.episodeCount}. Build escalating turns, a mid-season reversal, a penultimate crisis, and a definitive Season ${input.seasonNumber} climax.` : `Each episode should have a distinct focus while progressing the season's recurring threads.`}
${mapping.nonFiction ? NONFICTION_BAN : ''}
${languageBlock}
Return ONLY valid JSON:
{
  "seasonTitle": "${input.seasonTitle || `Season ${input.seasonNumber}`}",
  "seasonArc": "1-2 paragraph overview of Season ${input.seasonNumber}'s overarching storyline",
  "seasonCliffhanger": "Optional lingering question or hook for Season ${input.seasonNumber + 1}",
  "arcRoadmap": [
    {"seasonEpisodeNumber": 1, "arcPhase": "Season Premiere & Catalyst", "milestone": "Concrete narrative milestone for Episode 1"},
    {"seasonEpisodeNumber": ${input.episodeCount}, "arcPhase": "Season Finale: Climax & Resolution", "milestone": "Concrete climax milestone for Episode ${input.episodeCount}"}
  ]
}`
}

export function buildEpisodeBatchPrompt(input: EpisodeBatchPromptInput): string {
  const format = input.format || 'narrative'
  const mapping = getSeriesFormatMapping(format)
  const intent = input.contentIntent ?? resolveSeriesContentIntent(format, input.genre)
  const storylineMode: SeriesStorylineMode = input.storylineMode ?? 'episodic'
  const isSerialized = storylineMode === 'serialized'
  const seasonNumber = input.seasonNumber ?? 1
  const seasonTitle = input.seasonTitle?.trim() || `Season ${seasonNumber}`
  const seasonStart = input.seasonEpisodeStart ?? input.startEpisodeNumber
  const seasonTotal = Math.max(
    input.seasonPlannedEpisodes ?? input.totalPlannedEpisodes,
    seasonStart + input.count - 1
  )

  const characterList =
    input.characters
      ?.map((c) => `- ${c.name} (${c.role}): ${c.description}`)
      .join('\n') || 'Not specified'

  const threadBlock =
    input.activeThreads
      .map((t) => `- ${t.name} (${t.type}): ${t.status} - ${t.description || ''}`)
      .join('\n') || 'None tracked'

  // Build season arc roadmap guidance for this exact batch (plus the next episode's milestone as handoff target)
  const roadmapLines: string[] = []
  const roadmapByEp = new Map<number, SeriesSeasonArcBeat>()
  for (const beat of input.seasonArcRoadmap || []) {
    roadmapByEp.set(beat.seasonEpisodeNumber, beat)
  }

  for (let i = 0; i < input.count; i++) {
    const epInSeason = seasonStart + i
    const globalEp = input.startEpisodeNumber + i
    const planned = roadmapByEp.get(epInSeason)
    const phase = planned?.arcPhase || computeSerializedArcPhase(epInSeason, seasonTotal)
    const milestone = planned?.milestone
      ? planned.milestone
      : isSerialized
        ? `Advance the continuous Season ${seasonNumber} storyline through ${phase.toLowerCase()}.`
        : `Standalone episode advancing shared world and recurring threads.`
    roadmapLines.push(
      `  - S${seasonNumber}E${String(epInSeason).padStart(2, '0')} (Global Ep ${globalEp}, Part ${epInSeason} of ${seasonTotal}) [${phase}]: ${milestone}`
    )
  }

  const nextEpisodeInSeason = seasonStart + input.count
  const nextMilestone =
    nextEpisodeInSeason <= seasonTotal ? roadmapByEp.get(nextEpisodeInSeason) : undefined
  if (nextMilestone) {
    roadmapLines.push(
      `  -> NEXT EPISODE HANDOFF TARGET (S${seasonNumber}E${String(nextEpisodeInSeason).padStart(2, '0')} — do NOT resolve this yet; set it up in the final episodeHook): [${nextMilestone.arcPhase}] ${nextMilestone.milestone}`
    )
  }

  const seasonContextBlock = [
    `SEASON STRUCTURE:`,
    `- Season: ${seasonTitle} (Season ${seasonNumber})`,
    `- Storyline Mode: ${isSerialized ? 'SERIALIZED SEASON-LONG STORYLINE (one continuous story unfolding across the entire season)' : 'EPISODIC (standalone episode stories sharing world, cast, and recurring threads)'}`,
    `- Season Span: Generating Part ${seasonStart} to Part ${seasonStart + input.count - 1} of ${seasonTotal} in Season ${seasonNumber}`,
    ...(input.seasonArc ? [`- Season ${seasonNumber} Master Arc: ${input.seasonArc}`] : []),
    `BATCH EPISODE ROADMAP:`,
    ...roadmapLines,
  ].join('\n')

  const previousPickupBlock =
    input.previousEpisodeDetail
      ? [
          `IMMEDIATE PREVIOUS EPISODE ENDING (${isSerialized ? 'MUST PICK UP DIRECTLY FROM THIS MOMENT' : 'PRIOR CONTINUITY'}):`,
          `- Episode: Ep ${input.previousEpisodeDetail.episodeNumber}${input.previousEpisodeDetail.episodeInSeason ? ` (S${seasonNumber}E${String(input.previousEpisodeDetail.episodeInSeason).padStart(2, '0')})` : ''} "${input.previousEpisodeDetail.title}"`,
          ...(input.previousEpisodeDetail.synopsis ? [`- Synopsis: ${input.previousEpisodeDetail.synopsis}`] : []),
          ...(input.previousEpisodeDetail.finalBeat ? [`- Final Beat: ${input.previousEpisodeDetail.finalBeat}`] : []),
          ...(input.previousEpisodeDetail.episodeHook ? [`- Ending Cliffhanger / Hook: ${input.previousEpisodeDetail.episodeHook}`] : []),
          ...(input.previousEpisodeDetail.plotDevelopments?.length
            ? [`- Fallout / Developments: ${input.previousEpisodeDetail.plotDevelopments.join('; ')}`]
            : []),
        ].join('\n')
      : ''

  const continuationRules = isSerialized
    ? intent === 'fiction'
      ? `SERIALIZED SEASON-LONG STORYLINE RULES (STRICT — DO NOT WRITE STANDALONE EPISODES):
1. Treat every episode as ONE continuous chapter (Part X of ${seasonTotal}) of a SINGLE Season ${seasonNumber} storyline. Do NOT reset the status quo between episodes.
2. NEVER resolve the overarching Season ${seasonNumber} central conflict before the Season Finale (Part ${seasonTotal} of ${seasonTotal}). Every episode before the finale must deepen the mystery/conflict, raise personal stakes, and create irreversible consequences.
3. For every episode after Part 1, Act 1 Beat 1 MUST pick up directly from the prior episode's ending cliffhanger ("episodeHook") and immediate fallout. Populate "previousEpisodeRecap" with a crisp 1-2 sentence bridge explaining the direct pickup.
4. Execute each episode's assigned milestone from BATCH EPISODE ROADMAP and populate "seasonArcRole" with its arc phase label.
5. Act 3's final beat MUST end on a sharp dramatic turn, revelation, or cliffhanger ("episodeHook") that propels directly into the next episode (except on Part ${seasonTotal} of ${seasonTotal}, which delivers the Season ${seasonNumber} climax/resolution and optional Season ${seasonNumber + 1} tease).`
      : `SERIALIZED MULTI-PART SEASON RULES (NON-FICTION):
1. Treat every installment as ONE continuous chapter (Part X of ${seasonTotal}) of a single Season ${seasonNumber} investigation, chronicle, or curriculum.
2. Each chapter after Part 1 must pick up directly from the prior installment's unanswered question or takeaway (populate "previousEpisodeRecap").
3. Execute the assigned milestone in BATCH EPISODE ROADMAP (populate "seasonArcRole") and maintain factual/non-fiction framing — ${NONFICTION_BAN}
4. End every chapter before Part ${seasonTotal} with a compelling narrative bridge/hook ("episodeHook") directly into Part X+1.`
    : intent === 'fiction'
      ? `EPISODIC SERIES RULES:
1. Give each episode a satisfying, self-contained episode A-plot that reaches resolution within the episode while keeping the shared world, cast, and tone consistent.
2. Advance or weave in active recurring series threads where natural.
3. End with a forward-looking teaser or hook for the next episode (except season finale).
4. Respect season position (early=setup, middle=complications, late=payoff).`
      : intent === 'informational'
        ? `Each installment must:
1. Build logically on prior learning or documentary progression
2. Advance active themes/objectives
3. Maintain factual/instructional framing — do NOT invent fictional plot
4. End with preview of next installment (except finale)`
        : intent === 'commercial'
          ? `Each installment must:
1. Continue the campaign or product narrative logically
2. Advance value pillars or proof points
3. Maintain persuasive structure — do NOT convert into fiction
4. End with CTA or preview of next installment (except finale)`
          : `Each episode must:
1. Continue conversational topic flow from prior episode
2. Advance recurring segments or themes
3. Maintain authentic host/guest framing
4. End with hook for next episode (except finale)`

  // Names already established in the series bible must survive verbatim, or the
  // new episodes will silently drift away from existing reference images and
  // locked prompt tokens.
  const languageBlock = localeDirective(input.storyLocale, {
    properNouns: buildProperNounGlossary(
      {
        characters: input.characters,
        locations: input.locations,
        props: input.props,
      },
      [input.seriesTitle, input.protagonist?.name]
    ),
    keepEnglishFields: ['act', 'status', 'type'],
    note: 'Episode numbering, season numbering, act numbers, and status values stay as specified in the schema.',
  })

  return `${mapping.personaInstruction}

SERIES: ${input.seriesTitle}
LOGLINE: ${input.logline || 'Not specified'}
SYNOPSIS: ${input.synopsis || 'Not specified'}
FORMAT: ${format}
GENRE: ${input.genre || 'Unspecified'}
TONE: ${input.tone || 'Not specified'}
CONTENT INTENT: ${intent}

${seasonContextBlock}

CHARACTERS/SUBJECTS:
${characterList}

${SERIES_CHARACTER_NAMING_BLOCK}

${mapping.leadLabel}: ${input.protagonist?.name || 'Not specified'} - Goal/Role: ${input.protagonist?.goal || ''}${input.protagonist?.flaw ? `, Trait: ${input.protagonist.flaw}` : ''}

${mapping.oppositionLabel}: ${input.antagonistConflict?.description || 'Not specified'}

PREVIOUS INSTALLMENTS (recent):
${input.episodeSummaries || 'None yet'}
${previousPickupBlock ? `\n${previousPickupBlock}\n` : ''}
${mapping.threadsLabel}:
${threadBlock}

SERIES LENGTH: ${input.totalPlannedEpisodes} total installments
CURRENT POSITION: Global Episodes ${input.startEpisodeNumber} to ${input.startEpisodeNumber + input.count - 1} (Season ${seasonNumber}, Parts ${seasonStart}–${seasonStart + input.count - 1} of ${seasonTotal})

Generate ${input.count} NEW episodes starting from Episode ${input.startEpisodeNumber} (S${seasonNumber}E${String(seasonStart).padStart(2, '0')}).

${continuationRules}

${mapping.mappingInstruction}
${input.artStyle || input.artStyleSpec ? `${buildArtStylePromptBlock(input.artStyle, input.artStyleSpec)}\nKeep every installment strictly in this locked series art style.\n` : ''}${languageBlock}
Return ONLY valid JSON array:
[
  {
    "episodeNumber": ${input.startEpisodeNumber},
    "seasonNumber": ${seasonNumber},
    "episodeInSeason": ${seasonStart},
    "seasonArcRole": "${roadmapByEp.get(seasonStart)?.arcPhase || computeSerializedArcPhase(seasonStart, seasonTotal)}",
    "previousEpisodeRecap": "${seasonStart === 1 ? 'Season premiere opening — establishes the core inciting event' : 'Direct pickup from the prior episode ending hook and immediate fallout'}",
    "title": "Episode Title",
    "logline": "One sentence hook",
    "synopsis": "Full episode summary",
    "beats": [
      {"beatNumber": 1, "title": "Opening", "description": "${isSerialized ? 'Direct pickup from prior episode cliffhanger / immediate stakes' : 'Opening hook'}", "act": 1},
      {"beatNumber": 2, "title": "Middle", "description": "${isSerialized ? 'Major season-arc escalation, revelation, or complication' : 'Core content'}", "act": 2},
      {"beatNumber": 3, "title": "End", "description": "${isSerialized ? 'Climactic turn and cliffhanger handoff to the next episode' : 'Conclusion/hook'}", "act": 3}
    ],
    "characters": [{"characterId": "${input.protagonist?.characterId || 'char_1'}", "role": "protagonist"}],
    "storyThreads": [{"id": "thread_1", "name": "Thread Name", "type": "main|subplot|objective|segment", "status": "developing|climax|resolved", "description": "Progress in this episode"}],
    "plotDevelopments": ["Key development in this episode"],
    "episodeHook": "Concrete cliffhanger or setup leading directly into the next episode",
    "status": "blueprint"
  }
]`
}

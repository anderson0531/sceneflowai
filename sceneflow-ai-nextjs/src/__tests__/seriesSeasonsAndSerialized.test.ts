import { describe, expect, it } from 'vitest'
import {
  assignEpisodesToSeason,
  computeSerializedArcPhase,
  ensureSeasons,
  formatSeasonEpisodeCode,
  getSeasonEpisodeNeighbors,
  normalizeSeasonArcRoadmap,
  resolveSeriesStorylineMode,
} from '@/lib/series/seasons'
import {
  buildEpisodeBatchPrompt,
  buildSeasonRoadmapPrompt,
  seriesBibleSchemaBlock,
  seriesBibleTaskBlock,
} from '@/lib/series/episodeBatchPrompt'
import { buildEpisodeBlueprintBrief } from '@/lib/series/episodeBlueprintBrief'
import { buildContinuityContext } from '@/lib/series/continuityContext'
import { buildClarifySynopsisPrompt } from '@/lib/series/clarifySynopsis'
import { readSeriesIdeationSeed } from '@/lib/series/seriesIdeation'
import type {
  SeriesEpisodeBlueprint,
  SeriesProductionBible,
  SeriesSeason,
} from '@/types/series'

function makeEpisode(
  episodeNumber: number,
  overrides: Partial<SeriesEpisodeBlueprint> = {}
): SeriesEpisodeBlueprint {
  return {
    id: `ep-${episodeNumber}`,
    episodeNumber,
    title: `Chapter ${episodeNumber}`,
    logline: `Logline for episode ${episodeNumber}`,
    synopsis: `Synopsis for episode ${episodeNumber}`,
    beats: [
      { beatNumber: 1, title: 'Opening', description: 'Opening beat', act: 1 },
      { beatNumber: 2, title: 'Turn', description: 'Mid beat', act: 2 },
      { beatNumber: 3, title: 'Cliffhanger', description: 'Ending beat', act: 3 },
    ],
    characters: [{ characterId: 'char-1', role: 'protagonist' }],
    episodeHook: `Cliffhanger at end of episode ${episodeNumber}`,
    status: 'blueprint',
    ...overrides,
  }
}

function makeSerializedBible(seasons?: SeriesSeason[]): SeriesProductionBible {
  return {
    version: '1.0.0',
    lastUpdated: new Date().toISOString(),
    logline: 'A ten-part conspiracy unfolds beneath a flooded hydroelectric city.',
    synopsis: 'Chief engineer Nadia uncovers sabotage across a 10-episode countdown.',
    setting: 'Flooded 1920s hydroelectric metropolis',
    protagonist: { characterId: 'char-1', name: 'Nadia Vance', goal: 'Prevent the dam collapse' },
    antagonistConflict: { type: 'society', description: 'The Syndicate board covering up the fracture' },
    aesthetic: {},
    characters: [
      {
        id: 'char-1',
        name: 'Nadia Vance',
        role: 'protagonist',
        description: 'Lead turbine engineer.',
        appearance: 'Weathered canvas coat.',
        createdAt: '',
        updatedAt: '',
      },
    ],
    locations: [],
    storylineMode: 'serialized',
    seasons,
  }
}

describe('seasons structure & helpers', () => {
  it('migrates a flat legacy episode list into Season 1 and reconciles orphaned episodes', () => {
    const episodes = [makeEpisode(1), makeEpisode(2), makeEpisode(3)]
    const migrated = ensureSeasons({ ...makeSerializedBible(undefined), storylineMode: undefined }, episodes)

    expect(migrated).toHaveLength(1)
    expect(migrated[0].number).toBe(1)
    expect(migrated[0].episodeNumbers).toEqual([1, 2, 3])
    expect(migrated[0].storylineMode).toBe('episodic')

    // Reconciles unmapped episode 4 & 5 into Season 1
    const existingBible = makeSerializedBible([
      {
        id: 'season-1',
        number: 1,
        title: 'Season 1',
        episodeNumbers: [1, 2, 3],
        storylineMode: 'serialized',
      },
    ])
    const reconciled = ensureSeasons(existingBible, [
      ...episodes,
      makeEpisode(4),
      makeEpisode(5),
    ])
    expect(reconciled[0].episodeNumbers).toEqual([1, 2, 3, 4, 5])
    expect(reconciled[0].plannedEpisodeCount).toBe(5)
  })

  it('appends episodes to an existing season or creates Season 2 cleanly', () => {
    const s1: SeriesSeason = {
      id: 'season-1',
      number: 1,
      title: 'Season 1',
      episodeNumbers: [1, 2, 3, 4, 5],
      storylineMode: 'serialized',
      plannedEpisodeCount: 5,
    }

    const extended = assignEpisodesToSeason([s1], {
      newEpisodeNumbers: [6, 7, 8, 9, 10],
      targetSeasonNumber: 1,
      plannedEpisodeCount: 10,
    })
    expect(extended.seasons).toHaveLength(1)
    expect(extended.targetSeason.episodeNumbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(extended.targetSeason.plannedEpisodeCount).toBe(10)

    const withS2 = assignEpisodesToSeason(extended.seasons, {
      newEpisodeNumbers: [11, 12, 13, 14, 15],
      newSeason: true,
      seasonTitle: 'Season 2: Aftermath',
      seasonArc: 'Rebuilding after the breach reveals a deeper betrayal.',
      storylineMode: 'serialized',
      plannedEpisodeCount: 10,
    })
    expect(withS2.seasons).toHaveLength(2)
    expect(withS2.targetSeason.number).toBe(2)
    expect(withS2.targetSeason.title).toBe('Season 2: Aftermath')
    expect(withS2.targetSeason.episodeNumbers).toEqual([11, 12, 13, 14, 15])
    expect(formatSeasonEpisodeCode(makeEpisode(12, { seasonNumber: 2, episodeInSeason: 2 }), withS2.seasons)).toBe('S2E02')
  })

  it('computes dramaturgical serialized arc phases across a 10-episode season', () => {
    expect(computeSerializedArcPhase(1, 10)).toContain('Premiere')
    expect(computeSerializedArcPhase(5, 10)).toContain('Mid-Season')
    expect(computeSerializedArcPhase(9, 10)).toContain('Penultimate')
    expect(computeSerializedArcPhase(10, 10)).toContain('Season Finale')

    const roadmap = normalizeSeasonArcRoadmap(
      [
        { seasonEpisodeNumber: 1, arcPhase: 'Premiere', milestone: 'The fracture is discovered.' },
        { seasonEpisodeNumber: 10, arcPhase: 'Finale', milestone: 'Nadia confronts the board.' },
      ],
      10
    )
    expect(roadmap).toHaveLength(10)
    expect(roadmap[0].milestone).toBe('The fracture is discovered.')
    expect(roadmap[9].milestone).toBe('Nadia confronts the board.')
  })

  it('resolves storyline mode priority (season > bible > metadata > episodic)', () => {
    const season: SeriesSeason = {
      id: 'season-2',
      number: 2,
      title: 'Season 2',
      episodeNumbers: [11, 12],
      storylineMode: 'episodic',
    }
    const bible = makeSerializedBible([season])
    expect(resolveSeriesStorylineMode(bible, { storylineMode: 'serialized' }, season)).toBe('episodic')
    expect(resolveSeriesStorylineMode(bible, undefined, undefined)).toBe('serialized')
    expect(resolveSeriesStorylineMode(null, { storylineMode: 'serialized' })).toBe('serialized')
    expect(resolveSeriesStorylineMode(null, null)).toBe('episodic')
  })

  it('computes in-season previous/next neighbors without crossing season boundaries', () => {
    const seasons: SeriesSeason[] = [
      { id: 'season-1', number: 1, title: 'Season 1', episodeNumbers: [1, 2], storylineMode: 'serialized' },
      { id: 'season-2', number: 2, title: 'Season 2', episodeNumbers: [3, 4], storylineMode: 'serialized' },
    ]
    const episodes = [1, 2, 3, 4].map((n) => makeEpisode(n))
    const s2e1 = getSeasonEpisodeNeighbors(episodes, seasons, 3)
    expect(s2e1.seasonNumber).toBe(2)
    expect(s2e1.episodeInSeason).toBe(1)
    expect(s2e1.previousEpisode).toBeUndefined()
    expect(s2e1.previousSeriesEpisode?.episodeNumber).toBe(2)
    expect(s2e1.nextEpisode?.episodeNumber).toBe(4)
  })
})

describe('serialized season-long prompting', () => {
  it('requires seasonArc and seasonArcRoadmap in Phase 1 bible prompts when serialized', () => {
    const task = seriesBibleTaskBlock('narrative', 10, 'serialized', 1)
    const schema = seriesBibleSchemaBlock('narrative', 'serialized', 10)

    expect(task).toContain('ONE continuous, detailed Season 1 storyline spanning all 10 episodes')
    expect(task).toContain('seasonArcRoadmap')
    expect(schema).toContain('"seasonArc"')
    expect(schema).toContain('"seasonArcRoadmap"')

    const episodicSchema = seriesBibleSchemaBlock('narrative', 'episodic', 10)
    expect(episodicSchema).not.toContain('"seasonArcRoadmap"')
  })

  it('injects season roadmap, direct pickup, and no-early-resolution rules into serialized batch prompts', () => {
    const prompt = buildEpisodeBatchPrompt({
      seriesTitle: 'Turbine Nine',
      synopsis: 'Ten-part conspiracy inside a flooded dam.',
      format: 'narrative',
      storylineMode: 'serialized',
      seasonNumber: 1,
      seasonTitle: 'Season 1',
      seasonArc: 'Nadia uncovers the structural sabotage across ten escalating chapters.',
      seasonEpisodeStart: 3,
      seasonPlannedEpisodes: 10,
      seasonArcRoadmap: [
        { seasonEpisodeNumber: 3, arcPhase: 'Rising Complications', milestone: 'The vault ledger vanishes.' },
        { seasonEpisodeNumber: 4, arcPhase: 'Rising Complications', milestone: 'A whistleblower goes missing.' },
        { seasonEpisodeNumber: 5, arcPhase: 'Mid-Season Turning Point', milestone: 'Nadia discovers her mentor signed the order.' },
      ],
      previousEpisodeDetail: {
        episodeNumber: 2,
        episodeInSeason: 2,
        title: 'Phase Drift',
        synopsis: 'Nadia traces the cracked rotor.',
        finalBeat: 'Blackout: The main synchroscope shatters.',
        episodeHook: 'An unknown hand pulls the auxiliary floodgate lever.',
      },
      episodeSummaries: 'S1E02: Phase Drift',
      activeThreads: [{ name: 'The Sabotaged Rotor', type: 'mystery', status: 'developing' }],
      totalPlannedEpisodes: 10,
      startEpisodeNumber: 3,
      count: 2,
    })

    expect(prompt).toContain('SERIALIZED SEASON-LONG STORYLINE RULES')
    expect(prompt).toContain('NEVER resolve the overarching Season 1 central conflict before the Season Finale (Part 10 of 10)')
    expect(prompt).toContain('IMMEDIATE PREVIOUS EPISODE ENDING (MUST PICK UP DIRECTLY FROM THIS MOMENT)')
    expect(prompt).toContain('An unknown hand pulls the auxiliary floodgate lever.')
    expect(prompt).toContain('S1E03 (Global Ep 3, Part 3 of 10)')
    expect(prompt).toContain('NEXT EPISODE HANDOFF TARGET (S1E05')
    expect(prompt).toContain('"previousEpisodeRecap"')
    expect(prompt).toContain('"seasonArcRole"')
  })

  it('builds a dedicated Season 2 roadmap prompt anchored to prior finale hook', () => {
    const prompt = buildSeasonRoadmapPrompt({
      seriesTitle: 'Turbine Nine',
      seasonNumber: 2,
      seasonTitle: 'Season 2: High Water',
      episodeCount: 10,
      storylineMode: 'serialized',
      previousSeasonSummary: 'Season 1 (10 episodes)',
      previousFinaleHook: 'The secondary levee cracks at midnight.',
      activeThreads: [{ name: 'Syndicate Cover-Up', type: 'main', status: 'developing' }],
    })

    expect(prompt).toContain('Season 2')
    expect(prompt).toContain('SINGLE CONTINUOUS, 10-EPISODE SERIALIZED STORYLINE')
    expect(prompt).toContain('The secondary levee cracks at midnight.')
  })

  it('includes storyline structure guidance in clarify-synopsis prompts and reads seed mode', () => {
    const prompt = buildClarifySynopsisPrompt({
      productionFormat: 'narrative',
      episodeCount: 10,
      storylineMode: 'serialized',
      messages: [{ role: 'user', content: 'A 10-part thriller in a flooded dam.' }],
    })
    expect(prompt).toContain('Season-Long Serialized Storyline')
    expect(prompt).toContain('all 10 episodes of Season 1')

    const seed = readSeriesIdeationSeed({
      maxEpisodes: 10,
      metadata: { storylineMode: 'serialized', episodeCount: 10 },
    })
    expect(seed.storylineMode).toBe('serialized')
    expect(seed.episodeCount).toBe(10)
  })
})

describe('serialized continuity & blueprint brief', () => {
  it('includes prior blueprint-status episodes and cliffhangers when starting Episode 2 of a serialized season', () => {
    const season1: SeriesSeason = {
      id: 'season-1',
      number: 1,
      title: 'Season 1',
      episodeNumbers: [1, 2, 3],
      storylineMode: 'serialized',
      seasonArc: 'Nadia races to expose the dam conspiracy before the spring thaw.',
      plannedEpisodeCount: 10,
    }
    const bible = makeSerializedBible([season1])
    const ep1 = makeEpisode(1, {
      seasonNumber: 1,
      episodeInSeason: 1,
      title: 'The Hairline Crack',
      synopsis: 'Nadia finds an intentional hairline fracture in Turbine Nine.',
      episodeHook: 'The inspection log disappears and the lights cut out.',
      status: 'blueprint',
    })
    const ep2 = makeEpisode(2, {
      seasonNumber: 1,
      episodeInSeason: 2,
      title: 'In the Dark',
      seasonArcRole: 'Rising Complications & Stakes',
      previousEpisodeRecap: 'Seconds after the lights cut out, Nadia scrambles to secure the rotor.',
      episodeHook: 'Marcus admits he forged the safety certificate.',
      status: 'blueprint',
    })
    const ep3 = makeEpisode(3, {
      seasonNumber: 1,
      episodeInSeason: 3,
      title: 'False Witness',
      status: 'blueprint',
    })

    const continuity = buildContinuityContext(
      bible,
      [ep1, ep2, ep3],
      'Turbine Nine',
      bible.logline,
      2,
      10,
      'narrative',
      'Thriller'
    )

    // Prior Episode 1 (still in 'blueprint' status!) MUST be included in serialized mode
    expect(continuity.episodeSummaries).toHaveLength(1)
    expect(continuity.episodeSummaries[0].title).toBe('The Hairline Crack')
    expect(continuity.continuityPromptBlock).toContain('SERIALIZED SEASON-LONG STORYLINE')
    expect(continuity.continuityPromptBlock).toContain('S1E02 (Part 2 of 10)')
    expect(continuity.continuityPromptBlock).toContain('The inspection log disappears and the lights cut out.')
    expect(continuity.continuityPromptBlock).toContain('Next episode handoff: Do NOT resolve the overarching season conflict yet')

    const brief = buildEpisodeBlueprintBrief(
      ep2,
      bible,
      { title: 'Turbine Nine', logline: bible.logline },
      { allEpisodes: [ep1, ep2, ep3], season: season1, storylineMode: 'serialized' }
    )
    expect(brief).toContain('Season: Season 1 (S1E02, Part 2 of 10)')
    expect(brief).toContain('Serialized season-long storyline')
    expect(brief).toContain('Season arc role: Rising Complications & Stakes')
    expect(brief).toContain('Continues from previous episode: Seconds after the lights cut out')
    expect(brief).toContain('Next episode handoff: Do not resolve the overarching season conflict here')
  })
})

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  analyzeScriptShotGeography,
  buildFilmingStyleARPromptBlock,
  buildFilmingStyleRevisionPromptBlock,
  buildFilmingStyleStillDirectorBlock,
  buildFilmingStyleSynthesisBlock,
  createFilmingStyleFromPreset,
  defaultFilmingStyleForProfile,
  normalizeFilmingStyle,
  parseSceneHeading,
  readFilmingStyleFromMetadata,
  summarizeFilmingStyleBadge,
} from '@/lib/script/filmingStyle'
import { buildFilmingStyleRevisionGroups } from '@/lib/vision/prepareScenesForPreVis'
import { buildAnalysisContext } from '@/lib/script/audienceResonance/runner'
import { buildStillDirectorUserPrompt } from '@/lib/intelligence/beat-still-director-fallback'

const ROOT = process.cwd()
const readSource = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

describe('Global Filming Style — presets, normalization, and metadata persistence', () => {
  it('maps production profiles to domain-appropriate filming style defaults', () => {
    expect(defaultFilmingStyleForProfile('cinematic_drama').presetId).toBe('cinematic_coverage')
    expect(defaultFilmingStyleForProfile('training_education').presetId).toBe('training_explainer')
    expect(defaultFilmingStyleForProfile('video_memoir').presetId).toBe('documentary_memoir')
    expect(defaultFilmingStyleForProfile('real_estate_tour').presetId).toBe('property_showcase')
  })

  it('normalizes persisted metadata from visionPhase.filmingStyle safely', () => {
    const raw = {
      visionPhase: {
        filmingStyle: {
          presetId: 'intimate_drama',
          establishingShots: 'first_visit_only',
          cameraMovement: 'handheld_intimate',
          coveragePattern: 'close_intimate',
          visualPunctuation: ['reaction_shots', 'invalid_rule', 'breathing_beats'],
          lensGrammar: 'telephoto_compressed',
          customNotes: '  Keep exteriors overcast.  ',
        },
      },
    }

    const parsed = readFilmingStyleFromMetadata(raw)
    expect(parsed).toEqual({
      presetId: 'intimate_drama',
      establishingShots: 'first_visit_only',
      cameraMovement: 'handheld_intimate',
      coveragePattern: 'close_intimate',
      visualPunctuation: ['reaction_shots', 'breathing_beats'],
      lensGrammar: 'telephoto_compressed',
      customNotes: 'Keep exteriors overcast.',
    })
    expect(summarizeFilmingStyleBadge(parsed)).toBe('Intimate · Est. First Visit')
    expect(normalizeFilmingStyle(null)).toBeNull()
  })
})

describe('Deterministic Cross-Scene Shot Geography Audit', () => {
  const sampleScenes = [
    {
      heading: 'EXT. COASTAL OBSERVATORY - DAWN',
      action: 'Wide establishing shot of the fog-wrapped observatory perched above the cliffs.',
      beats: [{ beatDirection: { shotType: 'Wide Establishing Shot' }, action: 'Fog rolls over the dome.' }],
    },
    {
      heading: 'INT. CONTROL ROOM - CONTINUOUS',
      action: 'Elena leans over the glowing telemetry console.',
      beats: [{ beatDirection: { shotType: 'Close-Up' }, action: 'Her eyes scan the red spike.' }],
    },
    {
      heading: 'EXT. HARBOR SUBSTATION - DAY',
      action: 'Marcus unhooks the padlock on the chain-link gate.',
      beats: [{ beatDirection: { shotType: 'Medium Close-Up' }, action: 'Marcus pushes the gate open.' }],
    },
    {
      heading: 'EXT. HARBOR SUBSTATION - NIGHT',
      action: 'Floodlights flicker across the wet concrete.',
      beats: [{ beatDirection: { shotType: 'Medium Shot' }, action: 'Elena sprints toward the fence.' }],
    },
    {
      heading: 'EXT. HARBOR SUBSTATION - CONTINUOUS',
      action: 'She drops beside the main breaker.',
      beats: [{ beatDirection: { shotType: 'Close-Up' }, action: 'Her gloved hand grabs the lever.' }],
    },
  ]

  it('parses scene headings into normalized location and time tokens', () => {
    expect(parseSceneHeading('EXT. HARBOR SUBSTATION - NIGHT')).toMatchObject({
      intExt: 'EXT',
      locationKey: 'harbor substation',
      timeOfDay: 'NIGHT',
      isContinuousTime: false,
    })
    expect(parseSceneHeading('INT. CONTROL ROOM - CONTINUOUS')).toMatchObject({
      intExt: 'INT',
      locationKey: 'control room',
      isContinuousTime: true,
    })
  })

  it('flags missing establishing shots on location/time changes while skipping CONTINUOUS scenes', () => {
    const style = createFilmingStyleFromPreset('cinematic_coverage') // on_location_change
    const geo = analyzeScriptShotGeography(sampleScenes, style)

    // Scene 1: already opens with Wide Establishing Shot
    expect(geo[0]!.opensWithEstablishingShot).toBe(true)
    expect(geo[0]!.missingEstablishingShot).toBe(false)

    // Scene 2: CONTINUOUS — must NOT require establishing shot
    expect(geo[1]!.isContinuationScene).toBe(true)
    expect(geo[1]!.missingEstablishingShot).toBe(false)
    expect(geo[1]!.auditSignal).toContain('do NOT insert a redundant establishing shot')

    // Scene 3: New location (HARBOR SUBSTATION) without establishing shot -> FLAGGED
    expect(geo[2]!.locationChangedFromPrev).toBe(true)
    expect(geo[2]!.isFirstVisitToLocation).toBe(true)
    expect(geo[2]!.missingEstablishingShot).toBe(true)
    expect(geo[2]!.auditSignal).toContain('Needs opening Establishing Wide Shot')

    // Scene 4: Same location, DAY -> NIGHT time shift without establishing shot -> FLAGGED
    expect(geo[3]!.timeShiftFromPrev).toBe(true)
    expect(geo[3]!.isFirstVisitToLocation).toBe(false)
    expect(geo[3]!.missingEstablishingShot).toBe(true)

    // Scene 5: CONTINUOUS at HARBOR SUBSTATION -> NOT flagged
    expect(geo[4]!.isContinuationScene).toBe(true)
    expect(geo[4]!.missingEstablishingShot).toBe(false)
  })

  it('only flags first visits under first_visit_only policy', () => {
    const style = createFilmingStyleFromPreset('intimate_drama') // first_visit_only
    const geo = analyzeScriptShotGeography(sampleScenes, style)

    expect(geo[2]!.missingEstablishingShot).toBe(true) // First visit to HARBOR SUBSTATION
    expect(geo[3]!.missingEstablishingShot).toBe(false) // Return visit to HARBOR SUBSTATION
  })

  it('flags conventional establishing shots under minimal_in_media_res policy', () => {
    const style = {
      ...createFilmingStyleFromPreset('cinematic_coverage'),
      presetId: 'custom' as const,
      establishingShots: 'minimal_in_media_res' as const,
    }
    const geo = analyzeScriptShotGeography(sampleScenes, style)
    expect(geo[0]!.hasUnwantedEstablishingShot).toBe(true)
    expect(geo[2]!.missingEstablishingShot).toBe(false)
  })

  it('builds one-click Scene Director revision groups for flagged scenes only', () => {
    const style = createFilmingStyleFromPreset('cinematic_coverage')
    const flaggedGroups = buildFilmingStyleRevisionGroups(sampleScenes, style, 'flagged')
    expect(flaggedGroups.map((g) => g.sceneNumber)).toEqual([3, 4])
    expect(flaggedGroups[0]!.selectedRecommendations[0]!.text).toContain('[Filming Style]')

    const allGroups = buildFilmingStyleRevisionGroups(sampleScenes, style, 'all')
    expect(allGroups).toHaveLength(5)
  })
})

describe('End-to-end Phase 1 & Phase 2 Pipeline Integration', () => {
  it('threads filmingStyle and shotGeography into buildAnalysisContext and AR prompt blocks', () => {
    const style = createFilmingStyleFromPreset('cinematic_coverage', 'Use moody rain reflections.')
    const ctx = buildAnalysisContext({
      script: {
        title: 'Gridlock',
        scenes: [
          { heading: 'INT. LAB - DAY', action: 'Elena checks sensors.', beats: [] },
          { heading: 'EXT. DOCKS - NIGHT', action: 'Marcus runs past crates.', beats: [] },
        ],
      },
      filmingStyle: style,
    })

    expect(ctx.filmingStyle?.presetId).toBe('cinematic_coverage')
    expect(ctx.shotGeography).toHaveLength(2)

    const arBlock = buildFilmingStyleARPromptBlock(ctx.filmingStyle, ctx.shotGeography)
    expect(arBlock).toContain('GLOBAL FILMING STYLE & SHOT GRAMMAR')
    expect(arBlock).toContain('Scene 2 (EXT. DOCKS - NIGHT)')
    expect(arBlock).toContain('Use moody rain reflections.')

    const synthBlock = buildFilmingStyleSynthesisBlock(ctx.filmingStyle, ctx.shotGeography)
    expect(synthBlock).toContain('Script-Wide Establishing Coverage')

    const revBlock = buildFilmingStyleRevisionPromptBlock(ctx.filmingStyle, ctx.shotGeography![1])
    expect(revBlock).toContain('Wide Establishing Shot')
  })

  it('embeds filming style contract into Still Director user prompt', () => {
    const style = createFilmingStyleFromPreset('property_showcase')
    const prompt = buildStillDirectorUserPrompt({
      mode: 'optimize',
      filmingStyle: style,
      beats: [
        {
          beatIndex: 0,
          beat: {
            beatId: 'b1',
            action: 'Slow glide through the sunlit courtyard.',
          } as any,
        },
      ],
    })

    expect(prompt).toContain('GLOBAL FILMING STYLE CONTRACT')
    expect(prompt).toContain('Architectural & Property Showcase')
    expect(prompt).toContain(buildFilmingStyleStillDirectorBlock(style))
  })

  it('wires FilmingStylePopover into ScriptReviewModal and persists through vision page + all downstream routes', () => {
    expect(readSource('src/components/vision/ScriptReviewModal.tsx')).toContain('<FilmingStylePopover')
    expect(readSource('src/components/vision/ScriptReviewModal.tsx')).toContain('Apply Filming Style')
    expect(readSource('src/app/dashboard/workflow/vision/[projectId]/page.tsx')).toContain(
      'handleSaveFilmingStyle'
    )
    expect(readSource('src/app/api/vision/review-script/start/route.ts')).toContain('filmingStyle')
    expect(readSource('src/app/api/vision/revise-scene/route.ts')).toContain(
      'buildFilmingStyleRevisionPromptBlock'
    )
    expect(readSource('src/lib/sceneGeneration/generateDirection.ts')).toContain(
      'buildFilmingStyleRevisionPromptBlock'
    )
    expect(readSource('src/app/api/vision/direct-scene-shots/route.ts')).toContain(
      'readFilmingStyleFromMetadata'
    )
  })
})

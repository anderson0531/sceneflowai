import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import { getIntentRevisionGuardrail } from '@/lib/content/contentIntent'
import { formatApprovedSeriesBlueprintLock } from '@/lib/series/loadProjectSeriesContext'
import {
  buildPlannerPrompt,
  buildRewriterPrompt,
} from '@/lib/treatment/blueprintRevisionPrompts'
import {
  buildGuidedRevisePayload,
  payloadFromJobRecord,
} from '@/lib/treatment/runGuidedRevise'

const ROOT = path.resolve(__dirname, '../..')

describe('Blueprint AR & Guided Revise Series Context & Genre/Tone Fidelity', () => {
  it('formats an explicit APPROVED SERIES CANON & TONE LOCK for comedic coaching episodes', () => {
    const lock = formatApprovedSeriesBlueprintLock({
      seriesTitle: 'The Callahan Matrix',
      seriesGenre: 'Comedic Life Coaching / Dramedy',
      seriesFormat: 'narrative',
      seriesLogline:
        'Late-fifties mentor Ray Callahan freezes chaotic moments of early-adulthood crisis to map trade-offs with dry humor and practical frameworks.',
      toneGuidelines: 'Warm, witty, supportive life-coaching comedy with crisp visual diagrams',
      visualGuidelines: 'Bright workshop whiteboard, energetic freeze-frames, approachable realism',
      episodeNumber: 1,
      episodeTitle: 'The Prestige Trap',
      episodeLogline: 'Ray walks Tariq and Nate through lifestyle-creep traps with supportive comedic examples.',
    })

    expect(lock).toContain('APPROVED SERIES CANON & TONE LOCK')
    expect(lock).toContain('The Callahan Matrix')
    expect(lock).toContain('Comedic Life Coaching / Dramedy')
    expect(lock).toContain('Warm, witty, supportive life-coaching comedy')
    expect(lock).toContain('NEVER refactor a comedy, comedic coaching')
  })

  it('enforces genre/tone preservation even when contentIntent is fiction', () => {
    const guard = getIntentRevisionGuardrail('fiction')
    expect(guard).toContain('GENRE, TONE & STORYLINE PRESERVATION')
    expect(guard).toContain('NEVER convert a comedy, comedic coaching episode')
  })

  it('injects seriesContextBlock into planner, rewriter, and rehydrated job payloads', () => {
    const seriesLock = formatApprovedSeriesBlueprintLock({
      seriesTitle: 'The Callahan Matrix',
      seriesGenre: 'Comedy / Life Coaching',
      toneGuidelines: 'Upbeat, dryly comedic mentoring',
      episodeNumber: 1,
    })

    const variant = {
      title: 'Episode 1: The Trap',
      genre: 'Comedy / Life Coaching',
      tone_description: 'Witty, supportive mentoring',
      synopsis: 'Ray diagrams everyday career traps on a whiteboard.',
      beats: [{ title: 'Freeze Frame', intent: 'Show trap', minutes: 2, synopsis: 'Ray pauses the dinner.' }],
    }

    const payload = buildGuidedRevisePayload({
      incomingVariant: variant,
      userIntent: 'Tighten the coaching examples for Gen Z viewers',
      seriesContextBlock: seriesLock,
    })
    expect(payload.seriesContextBlock).toContain('The Callahan Matrix')

    const rehydrated = payloadFromJobRecord({
      rawVariant: payload.rawVariant,
      preservedCharacterAssets: payload.preservedCharacterAssets,
      userIntent: payload.intentText,
      contentIntent: payload.contentIntent,
      seriesContextBlock: payload.seriesContextBlock,
    })
    expect(rehydrated.seriesContextBlock).toContain('The Callahan Matrix')

    const plannerPrompt = buildPlannerPrompt(
      variant,
      payload.intentText,
      [],
      'all',
      'fiction',
      seriesLock
    )
    expect(plannerPrompt).toContain('APPROVED SERIES CANON & TONE LOCK')
    expect(plannerPrompt).toContain('GENRE, TONE & STORYLINE PRESERVATION')

    const rewriterPrompt = buildRewriterPrompt(
      variant,
      {
        primaryGoal: 'Tighten examples',
        sectionsToUpdate: ['story', 'beats'],
        crossSectionDependencies: [],
        preserveConstraints: [],
        coherenceActions: [],
      },
      payload.intentText,
      [],
      'fiction',
      { seriesContextBlock: seriesLock }
    )
    expect(rewriterPrompt).toContain('APPROVED SERIES CANON & TONE LOCK')
    expect(rewriterPrompt).toContain('GENRE, TONE & STORYLINE PRESERVATION')
  })

  it('stops AudienceResonancePanelV3 from sending hardcoded drama / dark-gritty defaults and wires series lock on server routes', () => {
    const panelSrc = readFileSync(
      path.join(ROOT, 'src/components/blueprint/AudienceResonancePanelV3.tsx'),
      'utf8'
    )
    expect(panelSrc).not.toContain('legacyIntent || normalizeAudienceIntent()')
    expect(panelSrc).toContain('treatmentGenre || legacyIntent?.primaryGenre')
    expect(panelSrc).toContain('treatmentTone || legacyIntent?.toneProfile')

    const arRouteSrc = readFileSync(
      path.join(ROOT, 'src/app/api/treatment/audience-resonance/route.ts'),
      'utf8'
    )
    expect(arRouteSrc).toContain('loadProjectSeriesBlueprintContext')
    expect(arRouteSrc).toContain('PRESERVE CREATOR GENRE, TONE & APPROVED STORYLINE')

    const startRouteSrc = readFileSync(
      path.join(ROOT, 'src/app/api/treatment/guided-revise/start/route.ts'),
      'utf8'
    )
    expect(startRouteSrc).toContain('loadProjectSeriesBlueprintContext')
    expect(startRouteSrc).toContain('seriesContextBlock: payload.seriesContextBlock')

    const refineRouteSrc = readFileSync(
      path.join(ROOT, 'src/app/api/treatment/refine/route.ts'),
      'utf8'
    )
    expect(refineRouteSrc).toContain('loadProjectSeriesBlueprintContext')
  })
})

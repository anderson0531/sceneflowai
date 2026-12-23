import { readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import {
  computeGuidedReviseProgressPct,
  describeGuidedReviseActivity,
  estimateGuidedReviseOutputChars,
  formatGuidedReviseTiming,
  inspectGuidedReviseJsonStream,
  orderBlueprintSections,
  readGuidedReviseTelemetry,
  selectLatestGuidedReviseTelemetry,
  type GuidedReviseProgressTelemetry,
} from '@/lib/treatment/guidedReviseProgress'
import {
  STEP_HEARTBEAT_STALE_MS,
  STEP_LEASE_MS,
  isStepLeaseHeld,
  type BlueprintGuidedReviseWorkerState,
} from '@/lib/jobs/blueprintGuidedReviseWorkerState'
import { buildBlueprintDirectorViewModel } from '@/components/blueprint/BlueprintDirectorProgressCard'
import type { BlueprintChangePlan } from '@/lib/treatment/blueprintRevisionTypes'

const ROOT = path.resolve(__dirname, '../..')

function readSource(relativePath: string): string {
  return readFileSync(path.join(ROOT, relativePath), 'utf8')
}

const samplePlan: BlueprintChangePlan = {
  primaryGoal: 'Balance story and beats',
  sectionsToUpdate: ['core', 'story', 'characters', 'beats', 'tone'],
  crossSectionDependencies: [],
  preserveConstraints: [],
  coherenceActions: [],
}

describe('guidedReviseProgress stream inspection', () => {
  it('tracks completed sections, active section, and live beats count as JSON streams', () => {
    const planned = orderBlueprintSections(['tone', 'beats', 'core', 'story', 'characters'])
    expect(planned).toEqual(['core', 'story', 'characters', 'beats', 'tone'])

    const early = '{"title": "Midnight Harbor", "logline": "A harbor pilot'
    const earlyRes = inspectGuidedReviseJsonStream(early, planned)
    expect(earlyRes.completedSections).toEqual([])
    expect(earlyRes.activeSection).toBe('core')
    expect(earlyRes.beatsDrafted).toBe(0)

    const midBeats =
      '{"title":"Midnight Harbor","synopsis":"Act 1...","character_descriptions":[{"name":"Mara"}],"beats":[{"title":"Beat 1","synopsis":"A"},{"title":"Beat 2","synopsis":"B"},{"title":"Beat 3","synopsis":"C"'
    const midRes = inspectGuidedReviseJsonStream(midBeats, planned)
    expect(midRes.completedSections).toEqual(['core', 'story', 'characters'])
    expect(midRes.activeSection).toBe('beats')
    expect(midRes.beatsDrafted).toBe(3)
    expect(midRes.hasReasoning).toBe(false)

    const nearEnd =
      midBeats +
      '}],"tone_description":"Neo-noir","narrative_reasoning":"Balanced act two stakes."'
    const endRes = inspectGuidedReviseJsonStream(nearEnd, planned)
    expect(endRes.completedSections).toEqual(['core', 'story', 'characters', 'beats', 'tone'])
    expect(endRes.activeSection).toBeNull()
    expect(endRes.beatsDrafted).toBe(3)
    expect(endRes.hasReasoning).toBe(true)
  })
})

describe('guidedReviseProgress monotonic percentages & timing', () => {
  const baseStart = '2026-01-01T00:00:00.000Z'

  it('never jumps prematurely to 50% during reasoning and increases monotonically across stages', () => {
    const planned = orderBlueprintSections(['core', 'story', 'characters', 'beats', 'tone'])
    const queued: GuidedReviseProgressTelemetry = {
      stage: 'queued',
      detail: 'Queued',
      plannedSections: planned,
      completedSections: [],
      startedAt: baseStart,
      stageStartedAt: baseStart,
      updatedAt: baseStart,
    }
    const pQueued = computeGuidedReviseProgressPct(queued, 0, Date.parse(baseStart))
    expect(pQueued).toBeLessThan(10)

    const reasoning: GuidedReviseProgressTelemetry = {
      ...queued,
      stage: 'reasoning',
      stageStartedAt: baseStart,
    }
    const pReason5s = computeGuidedReviseProgressPct(
      reasoning,
      pQueued,
      Date.parse(baseStart) + 5_000
    )
    const pReason30s = computeGuidedReviseProgressPct(
      reasoning,
      pReason5s,
      Date.parse(baseStart) + 30_000
    )
    expect(pReason5s).toBeGreaterThanOrEqual(10)
    expect(pReason30s).toBeGreaterThan(pReason5s)
    expect(pReason30s).toBeLessThanOrEqual(26)

    const draftingMid: GuidedReviseProgressTelemetry = {
      ...reasoning,
      stage: 'drafting',
      completedSections: ['core', 'story'],
      activeSection: 'characters',
      charsStreamed: 4500,
      estimatedTotalChars: 9000,
      stageStartedAt: '2026-01-01T00:00:15.000Z',
    }
    const pDraftMid = computeGuidedReviseProgressPct(
      draftingMid,
      pReason30s,
      Date.parse(baseStart) + 25_000
    )
    expect(pDraftMid).toBeGreaterThan(45)
    expect(pDraftMid).toBeLessThan(85)

    // Fallback pass must never jump backwards even if a consolidated run failed after partial output.
    const fallbackPass1: GuidedReviseProgressTelemetry = {
      ...draftingMid,
      stage: 'fallback_section',
      fallbackMode: true,
      passIndex: 1,
      totalPasses: 5,
      charsStreamed: 0,
    }
    const pFallback = computeGuidedReviseProgressPct(
      fallbackPass1,
      pDraftMid,
      Date.parse(baseStart) + 40_000
    )
    expect(pFallback).toBeGreaterThanOrEqual(pDraftMid)

    const finalizing: GuidedReviseProgressTelemetry = {
      ...fallbackPass1,
      stage: 'finalizing',
      completedSections: planned,
      activeSection: null,
    }
    const pFinal = computeGuidedReviseProgressPct(finalizing, pFallback)
    expect(pFinal).toBe(94)

    const done: GuidedReviseProgressTelemetry = {
      ...finalizing,
      stage: 'completed',
      changedFieldCount: 7,
    }
    expect(computeGuidedReviseProgressPct(done, pFinal)).toBe(100)
  })

  it('computes real streaming-rate ETA and human-readable activity without leaking model codenames', () => {
    const startMs = Date.parse(baseStart)
    const drafting: GuidedReviseProgressTelemetry = {
      stage: 'drafting',
      detail: 'Drafting Story Beats',
      plannedSections: ['core', 'story', 'characters', 'beats', 'tone'],
      completedSections: ['core', 'story', 'characters'],
      activeSection: 'beats',
      beatsDrafted: 4,
      targetBeats: 8,
      charsStreamed: 4000,
      estimatedTotalChars: 8000,
      startedAt: baseStart,
      stageStartedAt: new Date(startMs + 10_000).toISOString(),
      updatedAt: new Date(startMs + 20_000).toISOString(),
    }

    expect(describeGuidedReviseActivity(drafting)).toBe('Drafting Story Beats (4/8)…')

    // 4000 chars over 10s = 400 chars/s -> 4000 remaining = 10s + 3s finalize = ~13s remaining
    const timing = formatGuidedReviseTiming(drafting, baseStart, startMs + 20_000)
    expect(timing.elapsedLabel).toBe('0:20 elapsed')
    expect(timing.throughputLabel).toBe('4.0k chars drafted')
    expect(timing.etaLabel).toBe('~13s remaining')

    // Failover text must stay user-facing (never expose raw model codenames).
    const failover: GuidedReviseProgressTelemetry = {
      ...drafting,
      stage: 'reasoning',
      failoverActive: true,
    }
    const failoverTiming = formatGuidedReviseTiming(failover, baseStart, startMs + 50_000)
    expect(failoverTiming.etaLabel.toLowerCase()).not.toContain('gemini')
    expect(describeGuidedReviseActivity(failover).toLowerCase()).not.toContain('gemini')
  })

  it('estimates output characters proportionally to baseline blueprint size', () => {
    const small = estimateGuidedReviseOutputChars(
      { beats: [{ title: '1' }, { title: '2' }], character_descriptions: [{ name: 'A' }] },
      ['core', 'story']
    )
    const full = estimateGuidedReviseOutputChars(
      {
        beats: Array.from({ length: 12 }, (_, i) => ({ title: `Beat ${i + 1}` })),
        character_descriptions: Array.from({ length: 6 }, (_, i) => ({ name: `Char ${i}` })),
        scene_descriptions: Array.from({ length: 5 }, (_, i) => ({ name: `Loc ${i}` })),
      },
      ['core', 'story', 'characters', 'beats', 'tone']
    )
    expect(full.estimatedTotalChars).toBeGreaterThan(small.estimatedTotalChars)
    expect(full.targetBeats).toBe(12)
  })

  it('reads telemetry from _worker or _telemetry and selects the fresher snapshot', () => {
    const older: GuidedReviseProgressTelemetry = {
      stage: 'reasoning',
      detail: 'Analyzing',
      plannedSections: ['core', 'story'],
      completedSections: [],
      startedAt: baseStart,
      stageStartedAt: baseStart,
      updatedAt: '2026-01-01T00:00:05.000Z',
    }
    const newer: GuidedReviseProgressTelemetry = {
      ...older,
      stage: 'drafting',
      activeSection: 'story',
      completedSections: ['core'],
      charsStreamed: 1200,
      updatedAt: '2026-01-01T00:00:12.000Z',
    }

    expect(readGuidedReviseTelemetry({ _worker: { telemetry: newer } })).toEqual(newer)
    expect(readGuidedReviseTelemetry({ _telemetry: older })).toEqual(older)
    expect(selectLatestGuidedReviseTelemetry(older, newer)).toEqual(newer)
    expect(selectLatestGuidedReviseTelemetry(newer, older)).toEqual(newer)
  })
})

describe('heartbeat-aware worker step lease', () => {
  const baseState: BlueprintGuidedReviseWorkerState = {
    phase: 'rewrite-all',
    plan: samplePlan,
    sections: ['core', 'story', 'characters', 'beats', 'tone'],
    sectionIndex: 0,
    mergedPatch: {},
  }

  it('holds the lease while heartbeats are fresh', () => {
    const now = Date.parse('2026-01-01T00:05:00.000Z')
    const state: BlueprintGuidedReviseWorkerState = {
      ...baseState,
      inFlightAt: new Date(now - 90_000).toISOString(),
      heartbeatAt: new Date(now - 10_000).toISOString(),
    }
    expect(isStepLeaseHeld(state, now)).toBe(true)
  })

  it('releases the lease quickly when heartbeats stop after a worker crash', () => {
    const now = Date.parse('2026-01-01T00:05:00.000Z')
    const state: BlueprintGuidedReviseWorkerState = {
      ...baseState,
      inFlightAt: new Date(now - (STEP_HEARTBEAT_STALE_MS + 10_000)).toISOString(),
      heartbeatAt: new Date(now - (STEP_HEARTBEAT_STALE_MS + 5_000)).toISOString(),
    }
    expect(STEP_HEARTBEAT_STALE_MS).toBeLessThan(STEP_LEASE_MS)
    expect(isStepLeaseHeld(state, now)).toBe(false)
  })

  it('still honours STEP_LEASE_MS for legacy states without heartbeatAt', () => {
    const now = Date.parse('2026-01-01T00:05:00.000Z')
    const state: BlueprintGuidedReviseWorkerState = {
      ...baseState,
      inFlightAt: new Date(now - 90_000).toISOString(),
    }
    expect(isStepLeaseHeld(state, now)).toBe(true)
  })
})

describe('BlueprintDirectorProgressCard presenter & dialog integration', () => {
  it('builds consistent phases, section items, and ready-to-review state for dialog and dock', () => {
    const startMs = Date.parse('2026-01-01T00:00:00.000Z')
    const telemetry: GuidedReviseProgressTelemetry = {
      stage: 'drafting',
      detail: 'Drafting Beats',
      plannedSections: ['core', 'story', 'characters', 'beats', 'tone'],
      completedSections: ['core', 'story', 'characters'],
      activeSection: 'beats',
      beatsDrafted: 5,
      targetBeats: 10,
      charsStreamed: 5200,
      estimatedTotalChars: 9600,
      startedAt: new Date(startMs).toISOString(),
      stageStartedAt: new Date(startMs + 8_000).toISOString(),
      updatedAt: new Date(startMs + 18_000).toISOString(),
    }

    const runningVm = buildBlueprintDirectorViewModel({
      telemetry,
      reportedProgress: 52,
      status: 'processing',
      nowMs: startMs + 18_000,
    })

    expect(runningVm.tone).toBe('running')
    expect(runningVm.sectionsDone).toBe(3)
    expect(runningVm.sectionsTotal).toBe(5)
    expect(runningVm.phases.map((p) => `${p.key}:${p.status}`)).toEqual([
      'plan:done',
      'draft:running',
      'finalize:pending',
    ])
    const beatsItem = runningVm.items.find((i) => i.key === 'beats')
    expect(beatsItem?.status).toBe('running')
    expect(beatsItem?.label).toBe('Beats (5/10)')

    const readyVm = buildBlueprintDirectorViewModel({
      telemetry,
      reportedProgress: 100,
      status: 'ready',
      changedFieldCount: 6,
      nowMs: startMs + 28_000,
    })
    expect(readyVm.tone).toBe('success')
    expect(readyVm.progressPct).toBe(100)
    expect(readyVm.title).toContain('Ready to Review')
    expect(readyVm.subtitle).toContain('6 fields updated')
    expect(readyVm.items.every((i) => i.status === 'done')).toBe(true)
  })

  it('keeps BlueprintRefineDialog polling & step-driving active in background with AgentRunDock', () => {
    const dialog = readSource('src/components/blueprint/BlueprintRefineDialog.tsx')
    const studio = readSource('src/app/dashboard/studio/[projectId]/StudioPageClient.tsx')

    // Must not kill useBackgroundJob when the dialog closes.
    expect(dialog).toContain('enabled: !!projectId')
    expect(dialog).not.toContain('enabled: open && !!projectId')
    expect(dialog).toContain('pollIntervalMs: 2000')

    // Must chain fast phases immediately instead of idling 5 seconds.
    expect(dialog).toContain('data.inFlight === false')
    expect(dialog).toContain('schedule(150)')

    // Renders both the live dialog progress card and the floating background dock.
    expect(dialog).toContain('<BlueprintDirectorProgressCard')
    expect(dialog).toContain('<AgentDockStack>')
    expect(dialog).toContain('<AgentRunDock')
    expect(dialog).toContain('Review Changes')
    expect(dialog).toContain('Open Progress')

    // Studio wires minimize & reopen so backgrounded runs keep apply hooks intact.
    expect(studio).toContain('onMinimize={() => setBlueprintRefineOpen(false)}')
    expect(studio).toContain('onRequestOpen={() => setBlueprintRefineOpen(true)}')
  })
})

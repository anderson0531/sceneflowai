import { readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import {
  buildCompletedSceneDirectorToast,
  computeSceneDirectorProgress,
  estimateSceneDirectorDurationMs,
  formatElapsedClock,
  sceneDirectorDockRunId,
} from '@/lib/vision/sceneDirectorProgress'

function readSource(relativePath: string): string {
  return readFileSync(path.join(process.cwd(), relativePath), 'utf8')
}

describe('sceneDirectorProgress', () => {
  it('formats elapsed clocks cleanly as m:ss', () => {
    expect(formatElapsedClock(0)).toBe('0:00')
    expect(formatElapsedClock(9_400)).toBe('0:09')
    expect(formatElapsedClock(65_000)).toBe('1:05')
    expect(formatElapsedClock(150_000)).toBe('2:30')
  })

  it('produces stable per-scene dock run IDs', () => {
    expect(sceneDirectorDockRunId(0)).toBe('scene-director-scene-0')
    expect(sceneDirectorDockRunId(11)).toBe('scene-director-scene-11')
  })

  it('scales duration estimate with beat count, depth, and preserveBeatDirection', () => {
    const lightSmall = estimateSceneDirectorDurationMs({
      currentBeatCount: 6,
      revisionDepth: 'light',
      consolidateFor15s: false,
      preserveBeatDirection: true,
    })
    const heavyConsolidation = estimateSceneDirectorDurationMs({
      currentBeatCount: 23,
      revisionDepth: 'moderate',
      consolidateFor15s: true,
      preserveBeatDirection: false,
    })
    expect(heavyConsolidation).toBeGreaterThan(lightSmall)
    expect(heavyConsolidation).toBeLessThanOrEqual(125_000)
  })

  it('advances phases, action items, and smooth asymptotic progress without hitting 100% early', () => {
    const base = {
      sceneNumber: 3,
      currentBeatCount: 23,
      targetBeatCount: 15,
      revisionDepth: 'moderate' as const,
      consolidateFor15s: true,
      preserveBeatDirection: false,
    }

    const t0 = computeSceneDirectorProgress({ ...base, elapsedMs: 0 })
    expect(t0.progressPct).toBe(8)
    expect(t0.phases.map((p) => p.status)).toEqual(['running', 'pending', 'pending', 'pending'])
    expect(t0.items[1].label).toContain('23 → ~15 shots')
    expect(t0.meta).toContain('0:00')
    expect(t0.meta).toContain('15s Consolidation')

    const t20 = computeSceneDirectorProgress({ ...base, elapsedMs: 20_000 })
    expect(t20.progressPct).toBeGreaterThan(t0.progressPct)
    expect(t20.phases[0].status).toBe('done')
    expect(t20.phases[1].status).toBe('running')

    const t100 = computeSceneDirectorProgress({ ...base, elapsedMs: 100_000 })
    expect(t100.progressPct).toBeLessThanOrEqual(95)
    expect(t100.subtitle).toContain('faster model')
    expect(t100.phases[3].status).toBe('running')
  })

  it('builds a completed toast summary with shot delta and continuation count', () => {
    const completed = buildCompletedSceneDirectorToast({
      input: {
        sceneNumber: 3,
        currentBeatCount: 23,
        targetBeatCount: 15,
        revisionDepth: 'moderate',
        consolidateFor15s: true,
        preserveBeatDirection: false,
      },
      elapsedMs: 36_000,
      outputBeatCount: 15,
      changeCount: 11,
      continuationSceneCount: 0,
    })
    expect(completed.subtitle).toBe('23 → 15 shots · 11 changes ready to review')
    expect(completed.meta).toBe('Completed in 0:36 · 100%')
    expect(completed.phases.every((p) => p.status === 'done')).toBe(true)
    expect(completed.items.every((i) => i.status === 'done')).toBe(true)
  })

  it('wires progress toast, backgrounding, cancel abort, and Gen-4 fast routing end-to-end', () => {
    const modal = readSource('src/components/vision/SceneEditorModalV2.tsx')
    expect(modal).toContain('startAgentRun(')
    expect(modal).toContain('patchAgentRun(')
    expect(modal).toContain('finishAgentRun(')
    expect(modal).toContain('new AbortController()')
    expect(modal).toContain('signal: controller.signal')
    expect(modal).toContain('Keep Editing')
    expect(modal).toContain('Review Preview')
    expect(modal).toContain('Preserve Direction & Retry')
    expect(modal).toContain('[data-agent-dock="true"]')

    const dock = readSource('src/components/vision/AgentRunDock.tsx')
    expect(dock).toContain('data-agent-dock="true"')

    const simpleDock = readSource('src/components/vision/SimpleAgentRunDock.tsx')
    expect(simpleDock).toContain('phases={run.phases}')
    expect(simpleDock).toContain('run.onSecondaryAction')

    const page = readSource('src/app/dashboard/workflow/vision/[projectId]/page.tsx')
    expect(page).toContain('onMinimize={() => {')
    expect(page).toContain('onRestore={() => {')

    const route = readSource('src/app/api/vision/revise-scene/route.ts')
    expect(route).toContain('GEMINI_PRODUCT_MODELS.gen4Fast')
    expect(route).toContain('signal: req.signal')
  })
})

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  SCENE_MACRO_STAGES,
  getMacroStageForTab,
  getSubTabsForMacroStage,
  resolveTabForMacroStage,
  type SceneWorkflowTabId,
} from '@/lib/vision/sceneWorkflowStages'

const ALL_TABS: readonly SceneWorkflowTabId[] = [
  'direction',
  'beats',
  'narration',
  'music',
  'references',
  'previs',
  'video',
  'review',
  'mixer',
  'streams',
]

describe('Scene Workflow 5-Macro-Stage Clustering', () => {
  it('groups all 10 scene workflow tabs cleanly into 5 ordered macro stages with zero omissions or duplicates', () => {
    expect(SCENE_MACRO_STAGES.map((s) => s.id)).toEqual([
      'prep',
      'sound',
      'visuals',
      'review',
      'deliver',
    ])
    expect(SCENE_MACRO_STAGES.map((s) => s.label)).toEqual([
      'Prep',
      'Sound',
      'Visuals',
      'Review',
      'Deliver',
    ])

    const flattened = SCENE_MACRO_STAGES.flatMap((s) => s.tabs)
    expect(flattened).toHaveLength(10)
    expect(new Set(flattened)).toEqual(new Set(ALL_TABS))

    // Every tab resolves to its exact macro stage
    expect(getMacroStageForTab('direction')).toBe('prep')
    expect(getMacroStageForTab('references')).toBe('prep')
    expect(getMacroStageForTab('beats')).toBe('sound')
    expect(getMacroStageForTab('narration')).toBe('sound')
    expect(getMacroStageForTab('music')).toBe('sound')
    expect(getMacroStageForTab('previs')).toBe('visuals')
    expect(getMacroStageForTab('video')).toBe('visuals')
    expect(getMacroStageForTab('review')).toBe('review')
    expect(getMacroStageForTab('mixer')).toBe('deliver')
    expect(getMacroStageForTab('streams')).toBe('deliver')
  })

  it('remembers last visited sub-tab per macro stage and falls back safely to default tab', () => {
    expect(resolveTabForMacroStage('prep')).toBe('direction')
    expect(resolveTabForMacroStage('sound')).toBe('beats')
    expect(resolveTabForMacroStage('visuals')).toBe('previs')
    expect(resolveTabForMacroStage('review')).toBe('review')
    expect(resolveTabForMacroStage('deliver')).toBe('mixer')

    // Remembers last visited sub-tab inside a stage
    expect(
      resolveTabForMacroStage('visuals', { visuals: 'video', sound: 'music' })
    ).toBe('video')
    expect(
      resolveTabForMacroStage('sound', { visuals: 'video', sound: 'music' })
    ).toBe('music')

    // Ignores stale cross-stage tab value and falls back to stage default
    expect(
      resolveTabForMacroStage('prep', { prep: 'video' })
    ).toBe('direction')

    // Sub-tabs list matches stage membership
    expect(getSubTabsForMacroStage('review')).toEqual(['review'])
    expect(getSubTabsForMacroStage('sound')).toEqual(['beats', 'narration', 'music'])
  })

  it('wires the 5-stage macro bar and contextual sub-tab strip cleanly inside ScriptPanel.tsx', () => {
    const panel = readFileSync(
      join(process.cwd(), 'src/components/vision/ScriptPanel.tsx'),
      'utf8'
    )
    expect(panel).toContain('data-testid="scene-macro-stage-bar"')
    expect(panel).toContain('SCENE_MACRO_STAGES.map')
    expect(panel).toContain('handleSelectMacroStage')
    expect(panel).toContain('Dialogue &amp; SFX')
    expect(panel).toContain("activeMacroStage === 'review' ? 'hidden' : 'block'")
  })
})

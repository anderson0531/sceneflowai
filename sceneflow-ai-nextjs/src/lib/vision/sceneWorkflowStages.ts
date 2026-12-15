/**
 * Pure stage-clustering model for the Production Scene Workflow bar.
 *
 * Groups the 10 granular scene workflow tabs into 5 intuitive macro stages
 * (Prep -> Sound -> Visuals -> Review -> Deliver) while preserving 100%
 * compatibility with existing `ProductionWorkflowTab` IDs and deep links.
 */

export type SceneWorkflowTabId =
  | 'direction'
  | 'beats'
  | 'narration'
  | 'music'
  | 'references'
  | 'previs'
  | 'video'
  | 'review'
  | 'mixer'
  | 'streams'

export type SceneMacroStageId = 'prep' | 'sound' | 'visuals' | 'review' | 'deliver'

export interface SceneMacroStageDef {
  id: SceneMacroStageId
  stepNumber: number
  label: string
  description: string
  defaultTab: SceneWorkflowTabId
  tabs: readonly SceneWorkflowTabId[]
}

export const SCENE_MACRO_STAGES: readonly SceneMacroStageDef[] = [
  {
    id: 'prep',
    stepNumber: 1,
    label: 'Prep',
    description: 'Shot Direction & Continuity references',
    defaultTab: 'direction',
    tabs: ['direction', 'references'],
  },
  {
    id: 'sound',
    stepNumber: 2,
    label: 'Sound',
    description: 'Dialogue, SFX, Narration & Music score',
    defaultTab: 'beats',
    tabs: ['beats', 'narration', 'music'],
  },
  {
    id: 'visuals',
    stepNumber: 3,
    label: 'Visuals',
    description: 'Shot Stills (keyframes) & Video Clips',
    defaultTab: 'previs',
    tabs: ['previs', 'video'],
  },
  {
    id: 'review',
    stepNumber: 4,
    label: 'Review',
    description: 'FlowDirector visual QA & targeted pickups',
    defaultTab: 'review',
    tabs: ['review'],
  },
  {
    id: 'deliver',
    stepNumber: 5,
    label: 'Deliver',
    description: 'Audio/Video Mixer & Rendered Streams',
    defaultTab: 'mixer',
    tabs: ['mixer', 'streams'],
  },
] as const

const TAB_TO_STAGE: Record<SceneWorkflowTabId, SceneMacroStageId> = {
  direction: 'prep',
  references: 'prep',
  beats: 'sound',
  narration: 'sound',
  music: 'sound',
  previs: 'visuals',
  video: 'visuals',
  review: 'review',
  mixer: 'deliver',
  streams: 'deliver',
}

export function getMacroStageForTab(tab: SceneWorkflowTabId): SceneMacroStageId {
  return TAB_TO_STAGE[tab] ?? 'prep'
}

export function getMacroStageDef(stageId: SceneMacroStageId): SceneMacroStageDef {
  return SCENE_MACRO_STAGES.find((s) => s.id === stageId) ?? SCENE_MACRO_STAGES[0]
}

export function getSubTabsForMacroStage(stageId: SceneMacroStageId): readonly SceneWorkflowTabId[] {
  return getMacroStageDef(stageId).tabs
}

export function resolveTabForMacroStage(
  stageId: SceneMacroStageId,
  lastVisitedByStage?: Partial<Record<SceneMacroStageId, SceneWorkflowTabId>>,
  availableTabs?: readonly SceneWorkflowTabId[]
): SceneWorkflowTabId {
  const def = getMacroStageDef(stageId)
  const remembered = lastVisitedByStage?.[stageId]
  const isAllowed = (tab: SceneWorkflowTabId) =>
    !availableTabs || availableTabs.length === 0 || availableTabs.includes(tab)

  if (remembered && def.tabs.includes(remembered) && isAllowed(remembered)) {
    return remembered
  }
  if (isAllowed(def.defaultTab)) {
    return def.defaultTab
  }
  return def.tabs.find(isAllowed) ?? def.defaultTab
}

/**
 * Canonical Studio Terminology Registry across Series Room, Blueprint Room,
 * and Production Stage.
 *
 * Keeps room names, Story Consistency vs. Visual Continuity separation,
 * interactive Directors, batch Agents, and QA labels aligned everywhere.
 *
 * NOTE: String-only module — do not import icon libraries here so API routes
 * and server modules can import constants without pulling client bundles.
 */

import { STUDIO_DISPLAY_NAMES } from './studioDisplayNames'

export { STUDIO_DISPLAY_NAMES }

/**
 * Distinct continuity concepts across Series, Blueprint, and Production:
 * - Story Consistency: storyline/canon consistency across episodes (style rules,
 *   key events, story threads, episode sync).
 * - Visual Continuity: reference image continuity (shared Cast, Locations,
 *   and Props visual reference locks).
 */
export const CONTINUITY_TERMINOLOGY = {
  storyConsistency: 'Story Consistency',
  storyConsistencySubtitle:
    'Storyline consistency across episodes — visual style rules, key events, story threads, and episode sync.',
  visualContinuity: 'Visual Continuity',
  visualContinuitySubtitle:
    'Reference image continuity — shared Cast, Locations, and Props locked across episodes and scenes.',
  propsLabel: 'Props',
  episodeStorySync: 'Episode Story Sync',
} as const

/**
 * Interactive AI Creative Directors (human-in-the-loop scoped editing).
 * Styled uniformly with cyan director accent (`Button variant="director"`).
 */
export const STUDIO_DIRECTORS = {
  series: 'Series Director',
  blueprint: 'Blueprint Director',
  scene: 'Scene Director',
  shot: 'Shot Director',
  voice: 'Voice Director',
  score: 'Score Director',
  reference: 'Reference Director',
} as const

/**
 * Autonomous Batch Agents (multi-step / bulk execution).
 * Styled uniformly with indigo agent accent (`Button variant="agent"`).
 */
export const STUDIO_AGENTS = {
  production: 'Production Agent',
  languages: 'Multi-Language Agent',
  sceneDirectorAgent: 'Scene Director Agent',
  scene: 'Scene Agent',
  continuity: 'Continuity Agent',
  audio: 'Audio Agent',
  stills: 'Stills Agent',
  clips: 'Clips Agent',
  library: 'Library Agent',
  cast: 'Cast Agent',
  location: 'Location Agent',
  prop: 'Prop Agent',
} as const

/**
 * Quality Assurance & Readiness standards shared across all three rooms.
 */
export const STUDIO_QA = {
  audienceResonance: 'Audience Resonance',
  flowDirector: 'FlowDirector',
  readyThreshold: 80,
  warningThreshold: 60,
} as const

/**
 * Canonical room navigation & handoff labels.
 */
export const STUDIO_HANDOFF_LABELS = {
  openSeriesRoom: `Open ${STUDIO_DISPLAY_NAMES.series}`,
  openBlueprintRoom: `Open ${STUDIO_DISPLAY_NAMES.blueprint}`,
  continueBlueprintRoom: `Continue in ${STUDIO_DISPLAY_NAMES.blueprint}`,
  backToBlueprintRoom: `Back to ${STUDIO_DISPLAY_NAMES.blueprint}`,
  goToProductionStage: `Go to ${STUDIO_DISPLAY_NAMES.production}`,
  backToStage: 'Back to Stage',
  regenerateBlueprint: 'Regenerate Blueprint',
} as const

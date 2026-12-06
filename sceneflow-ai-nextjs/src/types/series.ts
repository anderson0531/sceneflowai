/**
 * Series Types for Client-Side Usage
 * 
 * This file provides TypeScript interfaces for the Series feature,
 * designed to work with the API responses and UI components.
 * 
 * IMPORTANT: This file must NOT import from server-side modules (models, database, etc.)
 * to ensure it can be used in client-side code without bundling Node.js dependencies.
 */

import type { ArtStyleSpec } from '@/lib/artStyle/globalArtStyle'

// Episode limits - soft limit allows flexibility, hard limit enforces UI constraints
export const DEFAULT_MAX_EPISODES = 40
export const ABSOLUTE_MAX_EPISODES = 40

// Series status type
export type SeriesStatus = 'draft' | 'active' | 'completed' | 'archived'

/**
 * Narrative structure across episodes within a series or season:
 * - 'serialized': One continuous, season-long storyline unfolding across episodes (e.g., 10-episode season arc).
 * - 'episodic': Standalone episode storylines connected by shared world, cast, and recurring threads.
 */
export type SeriesStorylineMode = 'serialized' | 'episodic'

/**
 * Planned narrative milestone for one episode in a serialized season arc roadmap.
 */
export interface SeriesSeasonArcBeat {
  seasonEpisodeNumber: number
  arcPhase: string
  milestone: string
}

/**
 * Series Episode Beat
 */
export interface SeriesEpisodeBeat {
  beatNumber: number
  title: string
  description: string
  act: number  // 1, 2, or 3
}

/**
 * Series Episode Character Reference
 */
export interface SeriesEpisodeCharacter {
  characterId: string
  role: 'protagonist' | 'antagonist' | 'supporting' | 'guest'
  episodeArc?: string
}

/**
 * Story Arc/Thread for tracking narrative continuity
 */
export interface StoryThread {
  id: string
  name: string
  type: 'main' | 'subplot' | 'character' | 'mystery' | 'romance'
  status: 'introduced' | 'developing' | 'climax' | 'resolved'
  description?: string
  /** Episode where this thread was first introduced */
  introducedInEpisode?: number
  /** Episode where this thread was resolved (if resolved) */
  resolvedInEpisode?: number
}

/**
 * Key Event — canonical story event that constrains future episodes
 * Examples: character death, relocation, reveal, relationship change, acquisition
 */
export type KeyEventType = 'death' | 'relocation' | 'reveal' | 'relationship_change' | 'acquisition' | 'injury' | 'transformation' | 'departure' | 'arrival' | 'conflict_resolution' | 'betrayal' | 'other'

export interface KeyEvent {
  id: string
  episodeNumber: number
  type: KeyEventType
  description: string
  /** Characters affected by this event */
  affectedCharacterIds: string[]
  /** Locations affected (e.g., a location destroyed, or character moved to) */
  affectedLocationIds?: string[]
  /** If true, this event cannot be contradicted (e.g., death, permanent departure) */
  irreversible: boolean
  /** When this event was recorded */
  createdAt: string
}

/**
 * Series Prop — named objects with continuity importance across episodes
 */
export interface SeriesProp {
  id: string
  name: string
  description: string
  /** Which character typically possesses this prop */
  ownerCharacterId?: string
  referenceImageUrl?: string
  lockedPromptTokens?: string[]
  createdAt: string
  updatedAt: string
}

/**
 * Episode Summary — canonical one-paragraph summary of a completed episode
 * Used for building continuity context for future episodes
 */
export interface EpisodeSummary {
  episodeNumber: number
  title: string
  summary: string
  /** IDs of key events that occurred in this episode */
  keyEventIds: string[]
  /** Character status changes at end of episode (e.g., "in Houston", "deceased") */
  characterStatuses?: Record<string, string>
  /** When this summary was created/approved */
  createdAt: string
}

/**
 * The continuity context block assembled from series data,
 * ready to inject into AI generation/editing prompts.
 * Returned by gatherSeriesContinuityContext().
 */
export interface SeriesContinuityContext {
  seriesTitle: string
  seriesLogline: string
  currentEpisodeNumber: number
  totalEpisodes: number
  setting: string
  protagonist: { name: string; goal: string; flaw?: string }
  antagonistConflict: { type: string; description: string }
  /** One-paragraph summaries of previous episodes */
  episodeSummaries: EpisodeSummary[]
  /** Active (unresolved) story threads */
  activeStoryThreads: StoryThread[]
  /** All key events from previous episodes (sorted chronologically) */
  keyEvents: KeyEvent[]
  /** Character current statuses derived from key events */
  characterStatuses: Record<string, string>
  /** Consistency rules from the reference library */
  consistencyRules: string[]
  /** World-building notes from the reference library */
  worldBuildingNotes: string[]
  /** Tone, visual, audio guidelines */
  toneGuidelines?: string
  visualGuidelines?: string
  audioGuidelines?: string
  /** Pre-formatted prompt block ready for injection */
  continuityPromptBlock: string
}

/**
 * Series Episode Blueprint
 */
export interface SeriesEpisodeBlueprint {
  id: string
  episodeNumber: number
  title: string
  logline: string
  synopsis: string
  beats: SeriesEpisodeBeat[]
  characters: SeriesEpisodeCharacter[]
  /** Story threads/arcs active in this episode for continuity tracking */
  storyThreads?: StoryThread[]
  /** Key plot developments that affect future episodes */
  plotDevelopments?: string[]
  /** Cliffhanger or setup for next episode */
  episodeHook?: string
  /** 1-based season number this episode belongs to */
  seasonNumber?: number
  /** 1-based episode index within its season (e.g., 3 in S1E03) */
  episodeInSeason?: number
  /** Brief recap / pickup bridge from the previous episode's ending (serialized seasons) */
  previousEpisodeRecap?: string
  /** Role of this episode in the overarching season arc (e.g., "Mid-Season Reversal") */
  seasonArcRole?: string
  projectId?: string
  status: 'blueprint' | 'in_progress' | 'completed'
}

/**
 * Series Character
 */
export interface SeriesCharacterWardrobe {
  id: string
  name: string
  description?: string
  previewImageUrl?: string
  headshotUrl?: string
  fullBodyUrl?: string
  combinedCharacterRefUrl?: string
  isDefault?: boolean
  sceneNumbers?: number[]
}

export interface SeriesCharacter {
  id: string
  name: string
  role: 'protagonist' | 'antagonist' | 'supporting' | 'recurring'
  description: string
  appearance: string
  appearanceDescription?: string
  age?: string | number
  gender?: string
  ethnicity?: string
  build?: string
  hairStyle?: string
  hairColor?: string
  eyeColor?: string
  keyFeature?: string
  expression?: string
  defaultWardrobe?: string
  wardrobeAccessories?: string
  voiceDescription?: string
  familyRelationships?: import('@/lib/character/characterFamily').CharacterFamilyRelationship[]
  backstory?: string
  personality?: string
  voiceId?: string
  referenceImageUrl?: string
  lockedPromptTokens?: string[]
  wardrobes?: SeriesCharacterWardrobe[]
  createdAt: string
  updatedAt: string
}

/**
 * Series Location
 */
export interface SeriesLocation {
  id: string
  name: string
  description: string
  visualDescription?: string
  referenceImageUrl?: string
  lockedPromptTokens?: string[]
  createdAt: string
  updatedAt: string
}

/**
 * Series Aesthetic Settings
 */
export interface SeriesAesthetic {
  cinematography?: string
  colorPalette?: Record<string, string[]>
  aspectRatio?: string
  /** Global Art Style value, locked across all episodes of the series. */
  artStyle?: string
  /** Structured AI-directed Global Art Style specification for continuity, stills & clips. */
  artStyleSpec?: ArtStyleSpec
  /** True when explicitly confirmed as a series-wide consistency lock. */
  artStyleLocked?: boolean
  visualStyle?: string
  lightingStyle?: string
  lockedPromptTokens?: {
    global?: string[]
    characters?: Record<string, string[]>
    locations?: Record<string, string[]>
  }
}

/**
 * Season grouping within a series slate (stored in production_bible.seasons JSONB).
 */
export interface SeriesSeason {
  id: string
  number: number
  title: string
  episodeNumbers: number[]
  /** Narrative structure for this season ('serialized' season-long arc vs 'episodic' standalone episodes) */
  storylineMode?: SeriesStorylineMode
  /** Overarching season-long story arc summary (especially for serialized seasons) */
  seasonArc?: string
  /** Planned number of episodes in this season (e.g., 8, 10, 12) */
  plannedEpisodeCount?: number
  /** Episode-by-episode master arc roadmap generated up front for serialized continuity */
  arcRoadmap?: SeriesSeasonArcBeat[]
  /** Optional cliffhanger or bridge into the next season */
  seasonCliffhanger?: string
  createdAt?: string
}

/**
 * Series Reference Library
 */
export interface SeriesProductionBible {
  version: string
  lastUpdated: string
  lastUpdatedBy?: string
  logline: string
  synopsis: string
  setting: string
  timeframe?: string
  protagonist: {
    characterId: string
    name: string
    goal: string
    flaw?: string
  }
  antagonistConflict: {
    type: 'character' | 'nature' | 'society' | 'self' | 'technology'
    description: string
    characterId?: string
  }
  aesthetic: SeriesAesthetic
  characters: SeriesCharacter[]
  locations: SeriesLocation[]
  toneGuidelines?: string
  visualGuidelines?: string
  audioGuidelines?: string
  consistencyRules?: string[]
  worldBuildingNotes?: string[]
  
  // === Storyline Continuity (new) ===
  /** Aggregated story threads across all episodes */
  storyThreads?: StoryThread[]
  /** Canonical key events that constrain future episodes */
  keyEvents?: KeyEvent[]
  /** Named props with cross-episode continuity importance */
  props?: SeriesProp[]
  /** Canonical summaries of completed episodes */
  episodeSummaries?: EpisodeSummary[]
  /** Open questions or cliffhangers that need resolution */
  unresolvedHooks?: string[]
  /** Default storyline structure across the series ('serialized' vs 'episodic') */
  storylineMode?: SeriesStorylineMode
  /** Season groupings for multi-season slates */
  seasons?: SeriesSeason[]
}

/** Audit log entry when Production pushes/pulls bible sync (stored in series.metadata.series_bible_events). */
export interface SeriesBibleEvent {
  id: string
  direction: 'push_to_series' | 'pull_from_series'
  projectId: string
  episodeNumber?: number
  syncFields: string[]
  bibleVersion: string
  status: 'pending_review' | 'applied'
  createdAt: string
}

/**
 * Series API Response shape
 */
export interface SeriesResponse {
  id: string
  userId: string
  title: string
  logline?: string
  genre?: string
  targetAudience?: string
  status: 'draft' | 'active' | 'completed' | 'archived'
  maxEpisodes: number
  episodeCount: number
  startedCount: number
  completedCount: number
  productionBible: SeriesProductionBible
  episodeBlueprints: SeriesEpisodeBlueprint[]
  metadata: Record<string, any>
  createdAt: string
  updatedAt: string
}

// Type aliases for API responses (same structure, different naming convention)
export type SeriesProductionBibleResponse = SeriesProductionBible
export type SeriesCharacterResponse = SeriesCharacter
export type SeriesLocationResponse = SeriesLocation
export type EpisodeBlueprintResponse = SeriesEpisodeBlueprint

/**
 * Extended episode blueprint with linked project data (returned when includeEpisodes=true)
 */
export interface EpisodeBlueprintWithProject extends SeriesEpisodeBlueprint {
  project?: {
    id: string
    title: string
    status: string
    currentStep: string
    stepProgress: Record<string, number>
    updatedAt: string
  }
}

/**
 * Series Creation Request
 */
export interface CreateSeriesRequest {
  userId: string
  title: string
  logline?: string
  genre?: string
  targetAudience?: string
  maxEpisodes?: number
  productionBible?: Partial<SeriesProductionBibleResponse>
  episodeBlueprints?: Partial<EpisodeBlueprintResponse>[]
  metadata?: Record<string, unknown>
}

/**
 * Series Update Request
 */
export interface UpdateSeriesRequest {
  title?: string
  logline?: string
  genre?: string
  targetAudience?: string
  status?: 'draft' | 'active' | 'completed' | 'archived'
  maxEpisodes?: number
  productionBible?: Partial<SeriesProductionBibleResponse>
  episodeBlueprints?: EpisodeBlueprintResponse[]
  metadata?: Record<string, any>
}

/**
 * Series Generation Request
 */
export interface GenerateSeriesRequest {
  topic: string
  episodeCount?: number
  format?: string
  genre?: string
  tone?: string
  /** Narrative structure: 'serialized' (season-long continuous storyline) or 'episodic' (standalone episodes). */
  storylineMode?: SeriesStorylineMode
  /** Optional custom title for Season 1 (defaults to "Season 1"). */
  seasonTitle?: string
  /** Optional overarching Season 1 arc guidance. */
  seasonArc?: string
  /** Art style preset id locked at series inception. */
  artStyle?: string
  regenerateField?: 'title' | 'logline' | 'synopsis' | 'protagonist' | 'antagonist' | 'setting' | 'episodes' | 'characters'
  preserveExisting?: boolean
}

/**
 * Add Episodes / New Season Request
 */
export interface AddEpisodesRequest {
  count?: number
  /** Target an existing season number (defaults to the latest season). */
  seasonNumber?: number
  /** When true, creates and generates a brand-new season (Season N+1). */
  newSeason?: boolean
  /** Custom title for a new season (e.g., "Season 2: Fallout"). */
  seasonTitle?: string
  /** Optional overarching story arc direction for the new season. */
  seasonArc?: string
  /** Narrative mode for the new season (inherits series mode if omitted). */
  storylineMode?: SeriesStorylineMode
}

/**
 * Bible Sync Request
 */
export interface BibleSyncRequest {
  projectId: string
  syncFields: Array<'characters' | 'locations' | 'aesthetic' | 'storyline' | 'all'>
  preview?: boolean
  mergeStrategy?: 'replace' | 'merge' | 'add_new_only'
}

/**
 * Bible Sync Diff Response
 */
export interface BibleSyncDiff {
  characters: {
    added: SeriesCharacterResponse[]
    updated: Array<{ id: string; fields: string[] }>
    removed: string[]
  }
  locations: {
    added: SeriesLocationResponse[]
    updated: Array<{ id: string; fields: string[] }>
    removed: string[]
  }
  props?: {
    added: SeriesProp[]
    updated: Array<{ id: string; fields: string[] }>
    removed: string[]
  }
  aesthetic?: {
    before: any
    after: any
  }
  summary?: {
    addedCount: number
    updatedCount: number
    skippedCount: number
  }
}

export type ReferenceTransferDirection = 'project_to_series' | 'series_to_project'
export type ReferenceTransferMergeStrategy = 'add_new_only' | 'merge' | 'replace'

export interface ReferenceAssetSelection {
  characterIds?: string[]
  locationIds?: string[]
  propIds?: string[]
  wardrobeKeys?: string[]
  includeSettings?: boolean
}

export interface ReferenceTransferRequest {
  projectId: string
  direction: ReferenceTransferDirection
  selection: ReferenceAssetSelection
  mergeStrategy?: ReferenceTransferMergeStrategy
  preview?: boolean
}

/**
 * Episode Start Response
 */
export interface StartEpisodeResponse {
  success: boolean
  project: {
    id: string
    title: string
    seriesId: string
    episodeNumber: number
    status: string
    currentStep: string
  }
  episode: {
    id: string
    episodeNumber: number
    title: string
    status: 'in_progress'
  }
}

/**
 * UI State for Series Studio
 */
export interface SeriesStudioState {
  series: SeriesResponse | null
  isLoading: boolean
  isGenerating: boolean
  selectedEpisodeId: string | null
  editMode: 'view' | 'edit' | 'generate'
  unsavedChanges: boolean
  bibleSyncStatus: {
    lastSynced?: string
    hasChanges: boolean
    pendingDiff?: BibleSyncDiff
  }
}

/**
 * Series Card Props for dashboard display
 */
export interface SeriesCardProps {
  series: SeriesResponse
  onOpen?: (seriesId: string) => void
  onStartEpisode?: (seriesId: string, episodeId: string) => void
  onDelete?: (seriesId: string) => void
  showEpisodeList?: boolean
}

/**
 * Episode Card Props
 */
export interface EpisodeCardProps {
  episode: EpisodeBlueprintResponse
  seriesId: string
  seriesTitle: string
  onStart?: () => void
  onEdit?: () => void
  onView?: () => void
  isStarting?: boolean
}

/**
 * Reference Library Panel Props
 */
export interface ProductionBiblePanelProps {
  bible: SeriesProductionBibleResponse
  seriesId: string
  currentProjectId?: string
  onSaveToBible?: (request: BibleSyncRequest) => Promise<void>
  onPullFromBible?: () => Promise<void>
  readOnly?: boolean
}

// =============================================================================
// Series Resonance Analysis Types
// =============================================================================

/**
 * Resonance scoring axis for radar chart
 */
export interface SeriesResonanceAxis {
  id: 'concept-originality' | 'character-depth' | 'episode-engagement' | 'story-arc-coherence' | 'commercial-viability'
  label: string
  score: number // 0-100
  weight: number // Weight for overall score calculation
  description: string
}

/**
 * Per-episode engagement metrics
 */
export interface EpisodeEngagementScore {
  episodeId: string
  episodeNumber: number
  title: string
  /** Hook strength - how compelling is the episode's premise (1-10) */
  hookStrength: number
  /** Cliffhanger effectiveness - does it make you want more? (1-10) */
  cliffhangerScore: number
  /** Story thread continuity - how well it connects to overall arc (1-10) */
  continuityScore: number
  /** Character development moments in this episode (1-10) */
  characterMoments: number
  /** Tension level throughout episode: low/medium/high */
  tensionLevel: 'low' | 'medium' | 'high'
  /** Pacing assessment */
  pacing: 'slow' | 'moderate' | 'fast'
  /** Overall episode score (weighted average) */
  overallScore: number
  /** Specific notes about this episode */
  notes: string
  /** Recommended improvements */
  improvements: string[]
}

/**
 * Greenlight score tier (matching Blueprint pattern)
 */
export type SeriesGreenlightTier = 'market-ready' | 'strong-potential' | 'needs-refinement'

/**
 * Greenlight score for series
 */
export interface SeriesGreenlightScore {
  score: number // 0-100
  tier: SeriesGreenlightTier
  label: string // "Market Ready", "Strong Potential", "Needs Refinement"
  color: string // Hex color for UI
  confidence: number // 0-1 confidence in analysis
}

/**
 * Insight category for series analysis
 */
export type SeriesInsightCategory = 
  | 'concept' 
  | 'characters' 
  | 'episodes' 
  | 'story-arc' 
  | 'pacing' 
  | 'engagement' 
  | 'commercial'

export type SeriesInsightSeverity = 'high' | 'medium' | 'low'
export type SeriesInsightImpactLabel = 'High' | 'Medium' | 'Low'

export interface SeriesAppliedFixDetail {
  insightId: string
  fixSuggestion: string
  targetSection: string
  targetId?: string
  appliedAt: string
  category?: SeriesInsightCategory
  title?: string
  axisId?: SeriesResonanceAxis['id']
  estimatedImpact?: number
}

/**
 * Individual insight with fix suggestion
 */
export interface SeriesResonanceInsight {
  id: string
  category: SeriesInsightCategory
  status: 'strength' | 'weakness' | 'neutral'
  title: string
  insight: string
  /** Target section for fix: which part of series to update */
  targetSection?: 'bible' | 'episode' | 'character' | 'location' | 'visual-style'
  /** Specific target ID (episode ID, character ID, etc.) */
  targetId?: string
  /** Can this be auto-fixed? */
  actionable: boolean
  /** AI-generated fix suggestion */
  fixSuggestion?: string
  /** Which axis this affects */
  axisId?: SeriesResonanceAxis['id']
  /** Calibrated overall-score points if this fix is applied */
  estimatedImpact?: number
  /** LLM or inferred severity */
  severity?: SeriesInsightSeverity
  /** High / Medium / Low for ranking UI */
  impactLabel?: SeriesInsightImpactLabel
  /** Ranking score (axis weight × severity × axis gap) */
  impactScore?: number
}

/**
 * Character analysis for resonance
 */
export interface CharacterAnalysis {
  characterId: string
  name: string
  role: string
  /** Character arc clarity (1-10) */
  arcClarity: number
  /** Character distinctiveness (1-10) */
  distinctiveness: number
  /** Audience connection potential (1-10) */
  relatability: number
  /** Visual description quality (1-10) */
  visualClarity: number
  strengths: string[]
  weaknesses: string[]
}

/**
 * Location analysis for resonance
 */
export interface LocationAnalysis {
  locationId: string
  name: string
  /** Visual distinctiveness (1-10) */
  visualImpact: number
  /** Narrative importance (1-10) */
  narrativeRole: number
  /** World-building contribution (1-10) */
  worldBuilding: number
  notes: string
}

/**
 * Audience Engagement Driver - key factor that drives viewer engagement
 */
export interface AudienceEngagementDriver {
  driver: string
  description: string
  episodeExamples: number[]
  impactLevel: 'high' | 'medium' | 'low'
}

/**
 * Full Series Resonance Analysis result
 */
export interface SeriesMarketAnalysis {
  primaryMarkets: string[]
  demandOutlook: string
  competitiveLandscape: string
  culturalAdaptationNotes: string[]
}

export interface SeriesResonanceAnalysis {
  seriesId: string
  /** Overall greenlight score */
  greenlightScore: SeriesGreenlightScore
  /** 5-axis radar chart scores */
  axes: SeriesResonanceAxis[]
  /** Per-episode engagement analysis */
  episodeEngagement: EpisodeEngagementScore[]
  /** Character-level analysis */
  characterAnalysis: CharacterAnalysis[]
  /** Location-level analysis */
  locationAnalysis: LocationAnalysis[]
  /** Strengths and weaknesses with fixes */
  insights: SeriesResonanceInsight[]
  /** Summary narrative */
  summary: {
    overallAssessment: string
    bingeWorthiness: string // "High", "Medium", "Low" with explanation
    targetAudience: string
    comparableSeries: string[] // Similar successful series
    keyStrengths: string[]
    criticalWeaknesses: string[]
    /** Key factors driving audience engagement */
    audienceEngagementDrivers?: AudienceEngagementDriver[]
    /** Market positioning analysis */
    marketPositioning?: string
    /** Potential for renewal/additional seasons */
    renewalPotential?: string
    /** Detailed market outlook analysis */
    marketAnalysis?: SeriesMarketAnalysis
  }
  /** Analysis metadata */
  analysisVersion: string
  generatedAt: string
  /** Credits used for this analysis */
  creditsUsed: number
  /** IDs of insights that have had fixes applied */
  appliedFixes?: string[]
  /** Closed-issue ledger for re-analyze merge */
  appliedFixDetails?: SeriesAppliedFixDetail[]
  /** Number of analysis iterations performed */
  iterationCount?: number
  /** Previous score before this analysis */
  previousScore?: number
  /** Whether the series is ready for production */
  isProductionReady?: boolean
  /** Suggested next action based on score and iterations */
  suggestedAction?: 'proceed-to-production' | 'apply-fixes' | 'major-rework' | 'continue-iterating'
  /** Score trend direction */
  scoreTrend?: 'improving' | 'stable' | 'declining'
}

/**
 * Persisted resonance state for caching
 */
export interface PersistedSeriesResonance {
  seriesId: string
  analysis: SeriesResonanceAnalysis | null
  iterationCount: number
  appliedFixes: string[]
  appliedFixDetails: SeriesAppliedFixDetail[]
  isReadyForProduction: boolean
  lastAnalyzedAt: string | null
  lastSavedAt: string
}

/**
 * Apply fix request
 */
export interface ApplySeriesFixRequest {
  insightId: string
  fixSuggestion: string
  targetSection: 'bible' | 'episode' | 'character' | 'location' | 'visual-style'
  targetId?: string
  title?: string
  category?: SeriesInsightCategory
  axisId?: SeriesResonanceAxis['id']
  estimatedImpact?: number
}

/**
 * Apply fix response
 */
export interface ApplySeriesFixResponse {
  success: boolean
  updatedSeries: SeriesResponse
  fixApplied: {
    insightId: string
    targetSection: string
    targetId?: string
    changesSummary: string
  }
  /** Estimated new score (before re-analysis) */
  estimatedScore?: number
}

/**
 * Helper to get greenlight tier from score
 */
export function getSeriesGreenlightTier(score: number): SeriesGreenlightScore {
  if (score >= 90) {
    return {
      score,
      tier: 'market-ready',
      label: 'Market Ready',
      color: '#22c55e',
      confidence: 0.85
    }
  } else if (score >= 70) {
    return {
      score,
      tier: 'strong-potential',
      label: 'Strong Potential',
      color: '#f59e0b',
      confidence: 0.80
    }
  } else {
    return {
      score,
      tier: 'needs-refinement',
      label: 'Needs Refinement',
      color: '#ef4444',
      confidence: 0.75
    }
  }
}

/**
 * Default scoring weights for series resonance
 */
export const SERIES_RESONANCE_WEIGHTS = {
  'concept-originality': 20,
  'character-depth': 25,
  'episode-engagement': 25,
  'story-arc-coherence': 15,
  'commercial-viability': 15
} as const

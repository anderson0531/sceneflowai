import { DataTypes, Model, Optional } from 'sequelize'
import { sequelize } from '../config/database'

/**
 * Series Model
 * 
 * Represents a multi-episode video series with shared reference library,
 * characters, locations, and visual consistency settings.
 * 
 * Design Decisions:
 * - Episode limit: Soft cap at 40 (DEFAULT_MAX_EPISODES), hard cap at 40 (ABSOLUTE_MAX_EPISODES)
 * - Bible sync: Explicit "Save to Series Bible" action with diff preview (not auto-sync)
 * - Migration: Supports both "Create Series" and "Convert Project to Series" flows
 */

export const DEFAULT_MAX_EPISODES = 40
export const ABSOLUTE_MAX_EPISODES = 40

export type SeriesStatus = 'draft' | 'active' | 'completed' | 'archived'

/**
 * Story Thread for tracking narrative continuity across episodes
 */
export interface StoryThread {
  id: string
  name: string
  type: 'main' | 'subplot' | 'character' | 'mystery' | 'romance'
  status: 'introduced' | 'developing' | 'climax' | 'resolved'
  description?: string
}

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
  /** 1-based episode index within its season */
  episodeInSeason?: number
  /** Brief recap / pickup bridge from the previous episode's ending */
  previousEpisodeRecap?: string
  /** Role of this episode in the overarching season arc */
  seasonArcRole?: string
  projectId?: string // Linked when episode is started
  status: 'blueprint' | 'in_progress' | 'completed'
}

export interface SeriesEpisodeBeat {
  beatNumber: number
  title: string
  description: string
  act: number
}

export interface SeriesEpisodeCharacter {
  characterId: string // Reference to series-level character
  role: 'protagonist' | 'antagonist' | 'supporting' | 'guest'
  episodeArc?: string // Character's arc in this specific episode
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
  voiceId?: string // ElevenLabs voice ID for consistency
  referenceImageUrl?: string // GCS-stored reference image
  lockedPromptTokens?: string[] // Visual DNA tokens for image generation
  wardrobes?: import('@/types/series').SeriesCharacterWardrobe[]
  createdAt: string
  updatedAt: string
}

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

export interface SeriesAesthetic {
  cinematography?: string
  colorPalette?: Record<string, string[]>
  aspectRatio?: string
  artStyle?: string
  artStyleSpec?: import('@/lib/artStyle/globalArtStyle').ArtStyleSpec
  artStyleLocked?: boolean
  visualStyle?: string
  lightingStyle?: string
  lockedPromptTokens?: {
    global?: string[]
    characters?: Record<string, string[]>
    locations?: Record<string, string[]>
  }
}

/** Canonical shape lives in @/types/series (includes props, continuity fields). */
import type { SeriesProductionBible } from '@/types/series'
export type { SeriesProductionBible }

export interface SeriesAttributes {
  id: string
  user_id: string
  title: string
  logline?: string
  genre?: string
  target_audience?: string
  status: SeriesStatus
  max_episodes: number
  production_bible: SeriesProductionBible
  episode_blueprints: SeriesEpisodeBlueprint[]
  resonance_analysis?: Record<string, any> // Cached resonance analysis results
  metadata: Record<string, any>
  created_at: Date
  updated_at: Date
}

export interface SeriesCreationAttributes extends Optional<
  SeriesAttributes,
  'id' | 'created_at' | 'updated_at' | 'status' | 'max_episodes' | 'metadata' | 'episode_blueprints' | 'resonance_analysis'
> {}

export class Series extends Model<SeriesAttributes, SeriesCreationAttributes> implements SeriesAttributes {
  declare id: string
  declare user_id: string
  declare title: string
  declare logline: string | undefined
  declare genre: string | undefined
  declare target_audience: string | undefined
  declare status: SeriesStatus
  declare max_episodes: number
  declare production_bible: SeriesProductionBible
  declare episode_blueprints: SeriesEpisodeBlueprint[]
  declare resonance_analysis: Record<string, any> | undefined
  declare metadata: Record<string, any>
  declare created_at: Date
  declare updated_at: Date
  declare readonly createdAt: Date
  declare readonly updatedAt: Date

  public getEpisodeCount(): number {
    return this.episode_blueprints?.length || 0
  }

  public getStartedEpisodeCount(): number {
    return this.episode_blueprints?.filter(ep => ep.projectId).length || 0
  }

  public getCompletedEpisodeCount(): number {
    return this.episode_blueprints?.filter(ep => ep.status === 'completed').length || 0
  }

  public canAddEpisode(): boolean {
    return this.getEpisodeCount() < this.max_episodes
  }

  public getNextEpisodeNumber(): number {
    if (!this.episode_blueprints?.length) return 1
    return Math.max(...this.episode_blueprints.map(ep => ep.episodeNumber)) + 1
  }
}

Series.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: 'users',
        key: 'id',
      },
    },
    title: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    logline: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    genre: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    target_audience: {
      // TEXT (not VARCHAR) so free-text audience descriptions are not truncated
      type: DataTypes.TEXT,
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM('draft', 'active', 'completed', 'archived'),
      allowNull: false,
      defaultValue: 'draft',
    },
    max_episodes: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: DEFAULT_MAX_EPISODES,
      validate: {
        min: 1,
      },
      comment: 'Planned episode count. There is no maximum.',
    },
    production_bible: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: {
        version: '1.0.0',
        lastUpdated: new Date().toISOString(),
        logline: '',
        synopsis: '',
        setting: '',
        protagonist: { characterId: '', name: '', goal: '' },
        antagonistConflict: { type: 'character', description: '' },
        aesthetic: {},
        characters: [],
        locations: [],
      },
      comment: 'Shared reference library with characters, locations, and visual settings',
    },
    episode_blueprints: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: [],
      comment: 'Array of episode blueprints with beats and characters',
    },
    resonance_analysis: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: null,
      comment: 'Cached resonance analysis with scores and insights',
    },
    metadata: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: {},
      comment: 'Additional series metadata (AI generation history, etc.)',
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    updated_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    tableName: 'series',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
      {
        fields: ['user_id'],
        name: 'idx_series_user_id',
      },
      {
        fields: ['status'],
        name: 'idx_series_status',
      },
      {
        fields: ['created_at'],
        name: 'idx_series_created_at',
      },
    ],
  }
)

export default Series

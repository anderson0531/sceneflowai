export type VisualReferenceType = 'scene' | 'object'

export type BackdropModeType = 'atmospheric' | 'portrait' | 'master' | 'animatic'

/** Object category for organization and prompt optimization */
export type ObjectCategory = 'prop' | 'vehicle' | 'set-piece' | 'costume' | 'technology' | 'other'

/** Importance level for prioritizing object references */
export type ObjectImportance = 'critical' | 'important' | 'background'

/**
 * First beat at which a prop variation's physical state is visible.
 * Sticky-forward: later beats referencing this prop keep this variation until a
 * newer variation starts.
 */
export interface PropVersionAppliesFrom {
  /** 1-based scene number */
  sceneNumber: number
  /** 0-based beat index within the scene */
  beatIndex: number
  beatId?: string
}

/**
 * A lasting physical state variation of a prop (cracked lens, shattered casing,
 * open lid, activated/glowing, bloodstained, etc.).
 * Nested under the parent prop the same way set versions hang off a location.
 * Generated from the parent's base prop still (or preceding variation still) so
 * object identity, materials, and proportions stay locked.
 */
export interface PropVersion {
  id: string
  /** Short label shown in chips and beat selectors ("Shattered Glass", "Activated Glow") */
  name: string
  /** Visible physical change from the base prop (prompt delta) */
  stateNotes: string
  /** 1-based scene numbers this variation covers */
  sceneNumbers?: number[]
  /** Beat-granular start; takes precedence over sceneNumbers when present */
  appliesFrom?: PropVersionAppliesFrom
  /** Generated or uploaded reference still for this prop state */
  imageUrl?: string
  /** Prompt used to generate this variation still */
  generationPrompt?: string
  /** Set when script sync or base/upstream image changes require regeneration */
  needsImageRegen?: boolean
  /** Script evidence explaining why this variation exists */
  reason?: string
  createdAt: string
}

export interface VisualReference {
  id: string
  /** User-scoped global reference library asset id */
  libraryAssetId?: string
  type: VisualReferenceType
  name: string
  description?: string
  imageUrl?: string
  createdAt?: string
  /** Source scene number for generated backdrops */
  sourceSceneNumber?: number
  /** Backdrop mode used for generation */
  backdropMode?: BackdropModeType
  /** Object category for organization (objects only) */
  category?: ObjectCategory
  /** Importance level for production (objects only) */
  importance?: ObjectImportance
  /** Explicit physical dimensions / real-world scale (e.g., "12-inch tall handheld canister", "6-foot wide workbench at 3-foot height") */
  dimensions?: string
  /** The prompt used to generate the reference image */
  generationPrompt?: string
  /** URL of the source reference image used for generation (if any) */
  sourceReferenceUrl?: string
  /** Whether the image was AI-generated vs uploaded */
  aiGenerated?: boolean
  /** Cached Kling element_list ID */
  klingElementId?: string
  /** 1-based scene numbers where this object appears (objects only) */
  sceneNumbers?: number[]
  /**
   * Lasting physical state variations of this prop (cracked, opened, burned,
   * glowing, etc.) anchored to the base prop still for cross-scene consistency.
   */
  versions?: PropVersion[]
  /**
   * Transient — set when an object reference has been resolved to a specific
   * PropVersion for frame or video generation. Not persisted on the library entry.
   */
  boundVersionId?: string
  /** 
   * When true, this prop is ALWAYS included in scene generation if mentioned,
   * regardless of budget constraints. Use for signature items like hero vehicles,
   * iconic props, or brand-critical objects.
   */
  alwaysInclude?: boolean
}

/** Where in the script a suggested object is handled */
export interface ObjectBeatReference {
  sceneNumber: number
  /** 0-based index of the beat within its scene */
  beatIndex: number
  beatId?: string
  /** True when the beat tags this object in `beatDirection.keyProps` */
  tagged: boolean
}

/** Suggested object from script analysis */
export interface ObjectSuggestion {
  id: string
  name: string
  description: string
  category: ObjectCategory
  importance: ObjectImportance
  /** Explicit physical dimensions / scale */
  dimensions?: string
  suggestedPrompt: string
  /** Scene numbers where this object appears */
  sceneNumbers: number[]
  /** Confidence score 0-1 */
  confidence: number
  /** Beats that reference this object, counted from the script itself */
  beatRefs?: ObjectBeatReference[]
  /** Number of distinct beats referencing this object */
  beatCount?: number
}

/**
 * First beat at which a location version's set state is visible.
 * Sticky-forward: later beats at the same location keep this version until a
 * newer version starts.
 */
export interface LocationVersionAppliesFrom {
  /** 1-based scene number */
  sceneNumber: number
  /** 0-based beat index within the scene */
  beatIndex: number
  beatId?: string
}

/**
 * A lasting set-state look of a location (exploded door, flooded room, etc.).
 * Nested under the parent location the same way wardrobes hang off a character.
 * Generated from the parent's base establishing shot so architecture stays locked.
 */
export interface LocationVersion {
  id: string
  name: string
  /** Full post-change set state for image gen — accumulated from base, not a delta-only patch. */
  stateNotes: string
  sceneNumbers?: number[]
  appliesFrom?: LocationVersionAppliesFrom
  imageUrl?: string
  generationPrompt?: string
  /** Script sync marked set state changed — regenerate version image from the base. */
  needsImageRegen?: boolean
  reason?: string
  createdAt: string
}

/**
 * Location reference for maintaining visual consistency across scenes at the same location.
 * Locations are intelligently extracted from script scene headings and deduplicated.
 * Users can generate, upload, or edit reference images for each location.
 */
export interface LocationReference {
  /** Unique identifier */
  id: string
  /** User-scoped global reference library asset id */
  libraryAssetId?: string
  /** Normalized location name (e.g., "LIVING ROOM", "BEACH") */
  location: string
  /** Original location display from scene heading (e.g., "INT. LIVING ROOM - DAY") */
  locationDisplay: string
  /** URL of the reference image (generated, uploaded, or pinned) */
  imageUrl: string
  /** Scene index where the image was pinned from (legacy: pin-from-storyboard) */
  sourceSceneIndex: number
  /** Full scene heading for reference */
  sourceSceneHeading: string
  /** ISO timestamp when this was pinned/created */
  pinnedAt: string
  /** INT/EXT indicator extracted from scene heading */
  intExt?: 'INT' | 'EXT' | 'INT/EXT' | 'EXT/INT'
  /** Time of day from scene heading (e.g., "DAY", "NIGHT") */
  timeOfDay?: string
  /** AI-generated or user-edited description of the location */
  description?: string
  /** Explicit architectural scale; parsed from description when omitted. */
  canonicalScale?: {
    figureHeightFt?: number
    doorHeightFt?: number
    ceilingHeightFt?: number
    /** Mounted fixture heights & spatial proportions (e.g. "chalkboard mounted at a height of 6-foot") */
    fixtureHeights?: string
  }
  /** Scene numbers (1-based) where this location appears */
  sceneNumbers?: number[]
  /** Whether this location was auto-extracted from script (vs manually pinned) */
  autoExtracted?: boolean
  /** Cached Kling element_list ID */
  klingElementId?: string
  /** The generation prompt used for the reference image */
  generationPrompt?: string
  /** Lasting set-state variants generated from this location's base image. */
  versions?: LocationVersion[]
  /**
   * Transient generation-time marker: `imageUrl` is a version still.
   * Not a substitute for persisting `versions[]`.
   */
  boundVersionId?: string
}

export interface VisionReferencesPayload {
  sceneReferences: VisualReference[]
  objectReferences: VisualReference[]
  /** Location references for environment/setting consistency */
  locationReferences?: LocationReference[]
  /**
   * Sorted `idA::idB` pairs the user marked not-a-duplicate. Cluster review
   * skips these edges so false positives stay in the library without regrouping.
   */
  objectDuplicateIgnores?: string[]
  /**
   * Object ids dropped by merge/delete. Stored as tombstones so a later PUT
   * of a smaller catalog cannot resurrect those rows. New library rows use
   * new ids and are not blocked.
   */
  droppedObjectReferenceIds?: string[]
  /**
   * PUT-only: incoming objectReferences is the full library. Not stored.
   */
  replaceObjectReferences?: boolean
}


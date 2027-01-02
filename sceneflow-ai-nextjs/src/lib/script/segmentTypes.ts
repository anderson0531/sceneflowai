/**
 * Segmented script types.
 *
 * This is the creative source of truth for a scene: each scene is composed of
 * Veo-quantized segments (4 / 6 / 8 / 10 / 12 seconds). Each segment owns its
 * own direction, dialogue lines (one sentence per line), SFX, and frame
 * description hints. Narration is folded into dialogue as a reserved character
 * called NARRATOR with kind: 'narration'.
 *
 * Production state (assets, takes, prompts, generated URLs) lives in
 * production.scenes[sceneId].segments[] under the same `segmentId`.
 */

export const NARRATOR_CHARACTER = 'NARRATOR'
export const NARRATOR_CHARACTER_ID = 'narrator'

export type DialogueKind = 'narration' | 'dialogue'
export type BeatKind = 'dialogue' | 'action' | 'narration'
export type BeatOverlayType = 'title' | 'signage' | 'lower_third'
export type StoryboardStatus = 'none' | 'pending_review' | 'approved'
export type SegmentTransitionType = 'CUT' | 'CONTINUE' | 'DISSOLVE' | 'FADE'

/** Recommended split for dialogue beats exceeding Veo clip budget. */
export interface BeatSplitRecommendation {
  partCount: number
  excerpts: string[]
}

/** User-verified reference images for beat storyboard generation. */
export interface BeatReferenceSelection {
  characterIds: string[]
  locationRefId?: string | null
  /** Nested set-state version of `locationRefId`. Null/absent = base establishing shot. */
  locationVersionId?: string | null
  objectRefIds: string[]
  characterWardrobes?: Array<{ characterId: string; wardrobeId: string }>
  resolvedAt?: string
  /** `user` = Direct/prompt dialog; `auto` = Express auto-resolve (do not lock). */
  source?: 'auto' | 'user'
}

export type BeatDirectionTransition = 'CUT' | 'CONTINUE' | 'DISSOLVE' | 'FADE' | 'MATCH_CUT'
export type BeatDirectionSource = 'llm' | 'planner' | 'derived' | 'user' | 'director'
export type SceneMovementSource = 'llm' | 'derived' | 'user'
export type SceneMusicCueSource = 'llm' | 'derived' | 'user'
export type SceneNarrationCueSource = 'ai-director' | 'migrated' | 'user'

/**
 * Alignment preset governing how underlying shots adapt when narration audio
 * duration differs from the visual span of `beatStart..beatEnd`.
 */
export type NarrationAlignmentMode =
  | 'flow'
  | 'intro-freeze'
  | 'outro-freeze'
  | 'slow-mo-fit'
  | 'manual'

export interface NarrationCueLanguageAudio {
  /** Source text (EN) or localized/syllable-adapted script for this language. */
  text: string
  /** Cached Vercel Blob MP3/WAV URL. */
  audioUrl?: string
  /** Probed audio duration in seconds. */
  durationSec?: number
  /** Synthesized voice ID (Gemini or ElevenLabs). */
  voiceId?: string
  provider?: 'google' | 'elevenlabs'
  generatedAt?: string
  /** Fingerprint of text + voice + delivery at generation time for staleness detection. */
  sourceFingerprint?: string
}

/**
 * One shot-aligned narration overlay cue spanning `beatStart..beatEnd` (inclusive).
 *
 * Parallel to `SceneMusicCue`, narration cues allow continuous voiceover to span
 * 1 or multiple shots (Promo cuts, Video Memoirs, Documentaries, Narrative V.O.)
 * without mutating underlying source script beats or polluting Veo clip prompts.
 */
export interface SceneNarrationCue {
  cueId: string
  /** Inclusive zero-based first beat index covered by this narration cue. */
  beatStart: number
  /** Inclusive zero-based last beat index covered by this narration cue. */
  beatEnd: number
  /** Stable beatId anchors so reordering or excluding shots preserves cue spans. */
  anchorBeatIds?: string[]
  /** Optional origin `lineId` when migrated or synced with a script narration beat. */
  originLineId?: string
  /** Whether spoken by the scene/project Narrator or a specific Cast Character. */
  speakerType: 'narrator' | 'character'
  characterId?: string
  characterName?: string
  /** Optional vocal performance brief (e.g., "Warm, reflective, unhurried"). */
  deliveryCue?: string
  /** Alignment mode governing how shots adapt when VO duration != visual span. */
  alignmentMode: NarrationAlignmentMode
  /** Seconds of opening speech to play over frozen Frame 0 when `alignmentMode === 'intro-freeze'`. */
  introNarrationSec?: number
  /** Offset relative to `beatStart` start time in seconds (supports J-cut lead-in or delayed entry). */
  startOffsetSec?: number
  /** Per-cue gain multiplier (0..1.5, default 1.0). */
  volume?: number
  /** Multi-language scripts & synthesized audio keyed by ISO language code ('en', 'es', ...). */
  byLanguage: Record<string, NarrationCueLanguageAudio>
  generatedBy?: SceneNarrationCueSource
  updatedAt?: string
}

/** How a cue arrives. */
export type MusicCueEntry = 'fade' | 'hard' | 'swell'
/** How a cue leaves. */
export type MusicCueExit = 'fade' | 'hard' | 'tail'

/**
 * One dramatic movement inside a scene, covering a contiguous run of beats.
 *
 * A scene of up to `MAX_BEATS_PER_SCENE` beats reads as a single continuous
 * story only when each beat knows which part of the scene it illustrates.
 * Movements carry that mapping: `summary` is the sentence of the scene
 * description this run of beats dramatizes, and `beatStart`/`beatEnd` are
 * inclusive indices into `scene.beats`.
 */
export interface SceneMovement {
  /** Position in the scene, 0-based. */
  index: number
  /** One sentence of the scene description that this run of beats dramatizes. */
  summary: string
  /** What changes dramatically across this movement (optional, LLM-authored). */
  intent?: string
  /** Inclusive first beat index covered by this movement. */
  beatStart: number
  /** Inclusive last beat index covered by this movement. */
  beatEnd: number
  /** Provenance of this movement record. */
  generatedBy?: SceneMovementSource
}

/**
 * One stretch of a scene that plays scored, and the emotion it is scored for.
 *
 * A scene used to hold a single music file looped end to end, which cannot
 * follow a scene that swings from dread to violence to revelation. A cue names
 * the contiguous run of beats it underscores, so a scene can carry a few
 * distinct pieces of music — and, just as deliberately, stretches with none.
 * Cues are placed by the script LLM when available and derived from the
 * scene's movements otherwise.
 */
export interface SceneMusicCue {
  cueId: string
  /** Inclusive first beat index this cue scores. */
  beatStart: number
  /** Inclusive last beat index this cue scores. */
  beatEnd: number
  /** Lyria brief: genre, mood, instruments, tempo. Obeys LYRIA_MUSIC_PROMPT_RULES. */
  description: string
  /** The viewer emotion this cue exists to trigger; drives the video-prompt steer. */
  intent: string
  entry?: MusicCueEntry
  exit?: MusicCueExit
  /** Optional named leitmotif from the film's Score Bible anchored to this cue. */
  motif?: string
  /** Optional internal musical phase progression for Lyria 3 Pro `[mm:ss]` / ElevenLabs composition_plan spotting. */
  phases?: import('@/lib/audio/scoreBible').SpottedMusicPhase[]
  /** Preferred music engine ('lyria' default; 'elevenlabs_plan' for millisecond-locked composition plans). */
  engine?: 'lyria' | 'elevenlabs_plan'
  /** Optional J-cut pre-lap in seconds (music starts before beatStart). */
  preLapSec?: number
  /** Optional L-cut overhang in seconds (music rings out past beatEnd). */
  tailOverhangSec?: number
  /** Generated track. Absent until the cue is scored. */
  url?: string
  /** Timeline length the cue plays for, looping the file as needed. */
  duration?: number
  /** Real length of the generated file (Lyria 3 writes up to ~184s). */
  fileDuration?: number
  /** Provenance of this cue record. */
  generatedBy?: SceneMusicCueSource
  /** ISO timestamp of last write. */
  updatedAt?: string
  /** Mix level 0–1. Absent means unity (1). */
  volume?: number
  /** Fade in from cue start, seconds. Absent or 0 means no fade. */
  fadeInSec?: number
  /** Fade out into cue end, seconds. Absent or 0 means no fade. */
  fadeOutSec?: number
}

/**
 * Structured, per-beat direction produced during script generation.
 *
 * Persisted on `SceneBeat` so downstream prompt builders (still, video, pre-vis,
 * segment) can read structured fields directly instead of reinterpreting prose
 * from `actionDescription`/`line`. Fields are OPTIONAL: absent fields fall
 * back to the pre-existing prose/heuristic logic in each consumer.
 */
export interface BeatDirection {
  /** Named shot (e.g., "Medium Wide Shot", "Extreme Close-Up"). Optional; coverage fields lead. */
  shotType?: string
  /** Why this image exists (establish geography, isolate the reaction, pay off the prop). */
  coveragePurpose?: string
  /** How the camera behaves (hold, push-in, lock-off, drift). */
  lensEnergy?: string
  /** Who and what is where in the frame. */
  spatialRelationship?: string
  /** Camera angle (e.g., "eye-level", "low", "high", "Dutch"). */
  cameraAngle?: string
  /** Camera movement (e.g., "static", "handheld push-in", "Steadicam creep"). */
  cameraMovement?: string
  /**
   * Exactly who is on camera in this beat, by character name.
   *
   * The one statement of frame occupancy: an empty array means nobody, which is
   * different from the field being absent. Absent is a legacy record, and cast
   * for those is still guessed from prose. Guessing is what put a character in
   * an extreme close-up of a pressure gauge.
   */
  castInFrame?: string[]
  /** Per-beat blocking: where subjects are and what their bodies do. */
  blocking?: string
  /** Directed emotion / expression for each visible person, or a shared beat mood. */
  emotion?: string
  /** Who or what the subject looks at (target of gaze). */
  gaze?: string
  /** Subset of scene `Key Props` that are visible/relevant in this beat. */
  keyProps?: string[]
  /** How characters interact with props (which hand, what motion). */
  propInteraction?: string
  /** Per-beat lighting deviation from scene lighting (e.g., "teal accent on core"). */
  lightingAccent?: string
  /** One-sentence description of the frozen still moment. */
  frozenMoment?: string
  /** Opening visual state at t=0s before the 10s clip action unfolds. */
  startFrame?: string
  /** Temporal motion and action progression across the 10s clip (0s → mid-shot → 10s). */
  clipAction?: string
  /** Terminal visual state at t=10s ("End on:") after the clip's action completes. */
  endFrame?: string
  /** Per-beat diegetic audio cue (e.g., "glitching proximity timer"). */
  audioCue?: string
  /** Transition INTO the next beat. */
  transition?: BeatDirectionTransition
  /**
   * Audio direction brief for this shot (vocal delivery + diegetic sound cue
   * for spoken beats, or sound effect cue / action sound prompt for action beats).
   */
  audioDirection?: string
  /**
   * Still prompt the frame model receives. When set, generation sends this
   * text. When absent, the still composer builds it from the fields above.
   */
  framePrompt?: string
  /**
   * Clip prompt the video model receives. When set, video compile returns this
   * text instead of rebuilding from the fields above.
   */
  videoPrompt?: string
  /** Provenance of this direction record. */
  generatedBy?: BeatDirectionSource
  /**
   * True when the user intentionally ran Shot Direction in unbound mode
   * (`allowUnboundReferences: true`), allowing the shot direction to introduce
   * new continuity references beyond the previously bound references.
   */
  unboundContinuity?: boolean
  /**
   * True when Shot Director Safety compliance was enabled for this beat,
   * instructing video/still compilation to scrub prominent-person name triggers
   * and soften policy-sensitive phrasing while keeping bound references intact.
   */
  policyCompliance?: boolean
  /**
   * True when Shot Director Physical Realism was enabled for this beat,
   * grounding both Still and Clip prompts in real-world physics, accurate
   * contact shadows and weight distribution, rigid structural integrity,
   * consistent object permanence, natural anatomical proportions, and
   * physical camera capture.
   */
  physicalRealism?: boolean
  /** ISO timestamp when a Shot Director save/refinement resolved an active FlowDirector review on this beat. */
  flowDirectorAppliedAt?: string
  /**
   * Mixed-engine execution lane for this beat:
   * - `'standard_omni'` (default): Google Omni 1.2 Flash (up to 15s)
   * - `'kling_action'`: Direct Kling 4.5 kinetic action set-piece (20–30s, up to 45s; 720p default → promote to 1080p)
   * - `'kling_creative'`: Direct Kling 4.5 Creative lane for combat/weapons/policy-sensitive cinema (5–15s+)
   */
  productionLane?: import('@/lib/script/klingActionDirectives').BeatProductionLane
  /** Why this beat escalates to Direct Kling 4.5 (`kinetic_action`, `policy_creative`, `long_action_oner`). */
  klingReason?: import('@/lib/script/klingActionDirectives').BeatKlingReason
  /** Target clip duration in seconds (supports 3–45s for Kling 4.5 action/creative beats; default 30s on `kling_action`). */
  targetDurationSeconds?: number
  /** Creator filming direction (camera, lighting, mic, performance, uncapped duration) for `captureMode: 'live_studio'` beats. */
  liveDirection?: import('@/lib/production/productionStrategy').LiveShotDirection
  /** ISO timestamp of last write. */
  updatedAt?: string
}

/** How faithfully a start still used the identity and picture-prop plates sent with it. */
export type StoryboardReferenceStatus = 'pass' | 'drift' | 'miss'

/**
 * Atomic visual moment in a scene — source of truth for storyboard → segments.
 * Spoken beats (dialogue | narration) carry TTS; action beats are silent visuals.
 */
export interface SceneBeat {
  beatId: string
  sequenceIndex: number
  kind: BeatKind
  /** Spoken line (dialogue or narration). */
  character?: string
  characterId?: string
  line?: string
  /** Actor-facing Gemini TTS brief for this take (not a 1–3 word tag). */
  voiceDirection?: string
  /** Silent visual beat description. */
  actionDescription?: string
  /** Sequence role for keyframe planning (opening, title_reveal, etc.). */
  beatRole?: string
  /** Index into `scene.sceneMovements` — which part of the scene this beat tells. */
  movementIndex?: number
  storyboardImageUrl?: string
  storyboardImagePrompt?: string
  /**
   * `beatStillDirectionFingerprint` of the direction `storyboardImagePrompt`
   * was composed from. A mismatch means the still-relevant direction moved on
   * and the stored prompt must not be reused as this beat's action/framing.
   */
  storyboardImagePromptDirectionKey?: string
  /**
   * `beatStillDirectionFingerprint` of the direction the current
   * `storyboardImageUrl` was generated from. A mismatch means the frame is
   * optional-regen stale (prompt may already have been auto-updated).
   */
  storyboardImageDirectionKey?: string
  /**
   * `beatStillContentFingerprint` of the beat prose the current still was
   * generated from. Absent on older rows — missing must not look stale.
   */
  storyboardImageContentKey?: string
  storyboardImageGcsPath?: string
  /** draft = Express layout pass; final = hi-res for animatic & video */
  storyboardImageTier?: 'draft' | 'final'
  /**
   * Whether the start still used the identity and picture-prop plates that
   * were sent. Absent on older rows and on Express drafts — missing is not a miss.
   */
  storyboardImageReferenceStatus?: StoryboardReferenceStatus
  /** One sentence from the adherence check, shown when the status is not a pass. */
  storyboardImageReferenceReason?: string
  /** Structured defect category from the async VLM still continuity audit. */
  storyboardImageReferenceDefectCategory?:
    | 'none'
    | 'identity_mismatch'
    | 'wardrobe_drift'
    | 'location_mismatch'
    | 'prop_defect'
    | 'axis_violation'
    | 'gibberish_or_slop'
  /** Recommended next repair action from the async VLM still continuity audit. */
  storyboardImageReferenceRepairAction?: 'none' | 'inpaint_mask' | 'regenerate'
  /** Optional one-sentence targeted edit instruction when repairAction is inpaint_mask. */
  storyboardImageReferenceEditInstruction?: string
  /** ISO timestamp when the async VLM still continuity audit completed. */
  storyboardImageReferenceAuditedAt?: string
  /** Optional F2V start frame illustrating the starting action of the shot (t=0s). */
  storyboardStartImageUrl?: string
  storyboardStartImagePrompt?: string
  storyboardStartImageGcsPath?: string
  storyboardStartImageTier?: 'draft' | 'final'
  storyboardStartImageError?: string
  storyboardStartImageVersions?: import('@/lib/storyboard/mediaVersions').MediaVersion[]
  storyboardStartImageVersionId?: string
  /** Optional end frame for in-beat motion and FTV interpolation. */
  storyboardEndImageUrl?: string
  storyboardEndImagePrompt?: string
  storyboardEndImageGcsPath?: string
  storyboardEndImageTier?: 'draft' | 'final'
  storyboardEndImageError?: string
  storyboardEndImageVersions?: import('@/lib/storyboard/mediaVersions').MediaVersion[]
  storyboardEndImageVersionId?: string
  audioUrl?: string
  durationSeconds?: number
  needsSplit?: boolean
  splitRecommendation?: BeatSplitRecommendation
  /** Stable line id when this beat maps to a dialogue/narration line. */
  lineId?: string
  /**
   * Background music for this beat's timeline window.
   * Unset on a beat a cue covers plays the score; explicit false opts out.
   * Beats outside every cue stay off until this is true.
   */
  musicEnabled?: boolean
  /** When true, SFX linked to this beat is skipped during playback. Default: play. */
  sfxMuted?: boolean
  /** Saved character/location/prop references for storyboard generation. */
  referenceSelection?: BeatReferenceSelection
  /** Last Express/manual generation error for the start frame (cleared on success). */
  storyboardImageError?: string
  /** Last generation error for the optional end frame (cleared on success). */
  storyboardEndImageError?: string
  /**
   * When true, skip storyboard image, video/segment, and final render for this beat.
   * Dialogue/narration audio is preserved. Default: included.
   */
  excluded?: boolean
  /** English on-screen caption for signage/titles (separate from spoken line). */
  overlayText?: string
  /** Auto-positioned caption style in the Screening Room animatic. */
  overlayType?: BeatOverlayType
  /** Per-beat Ken Burns pan-from / pan-to for Pre-Vis frames and animatic export. */
  kenBurns?: import('@/lib/storyboard/kenBurnsFrame').BeatKenBurnsSettings
  /** Structured cinematographer/director direction for this specific beat.
   * Populated by the script LLM (or derived/planner backfill) and used as the
   * authoritative source by downstream prompt builders.
   */
  beatDirection?: BeatDirection
  /**
   * How this beat is captured/produced:
   *  - 'live_studio': Creator films live on studio or desktop camera (NO 15s cap, preserves native mic audio)
   *  - 'ai_still': Smart 4K editorial still + Ken Burns motion
   *  - 'ai_motion': AI motion video clip (up to 15s)
   */
  captureMode?: import('@/lib/production/productionStrategy').ShotCaptureMode
  /** Structured live filming direction (dialogue, camera, lighting, audio, uncapped target duration) for live_studio beats. */
  liveDirection?: import('@/lib/production/productionStrategy').LiveShotDirection
  /** Optional delivery format hint ('archival_photo' | 'ai_reenactment' | 'live_studio' | 'live_subject_intro'). */
  deliveryFormatHint?: string
  /** Append-only still history for the start frame. Current pointer is storyboardImageUrl. */
  storyboardImageVersions?: import('@/lib/storyboard/mediaVersions').MediaVersion[]
  storyboardImageVersionId?: string
  /** Append-only still history for the optional end frame. */
  storyboardEndImageVersions?: import('@/lib/storyboard/mediaVersions').MediaVersion[]
  storyboardEndImageVersionId?: string
}

/**
 * A single sentence of dialogue (or narration). One sentence per DialogueLine
 * is enforced by the splitter; multi-sentence lines are split on save.
 */
export interface DialogueLine {
  /** Stable id, e.g. "ln_<nanoid>" — survives reorders, edits, regenerations. */
  lineId: string
  /** Display name (e.g. "ASHLEY", "NARRATOR"). */
  character: string
  /** Resolved character id when known. NARRATOR resolves to "narrator". */
  characterId?: string
  /** The single-sentence line text. */
  line: string
  /** "narration" for narrator lines, "dialogue" otherwise. */
  kind: DialogueKind
  /** Actor-facing Gemini TTS brief for this take (not a 1–3 word tag). */
  voiceDirection?: string
  /** Per-line storyboard frame (speaker-focused cut). */
  storyboardImageUrl?: string
  storyboardImagePrompt?: string
  storyboardImageGcsPath?: string
  storyboardImageVersions?: import('@/lib/storyboard/mediaVersions').MediaVersion[]
  storyboardImageVersionId?: string
  /** draft = Express layout pass; final = hi-res for animatic & video */
  storyboardImageTier?: 'draft' | 'final'
}

/**
 * A SFX cue assigned to a specific segment.
 */
export interface SegmentSFX {
  /** Stable id, e.g. "sfx_<nanoid>". */
  sfxId: string
  /** Plain-text description of the effect. */
  description: string
  /** Optional offset in seconds within the segment. */
  time?: number
  /** Optional dialogue lineId this SFX is anchored to (e.g. for ducking). */
  sourceLineId?: string
  /** Optional storyboard beat this SFX is anchored to (beat-first pipeline). */
  sourceBeatId?: string
  /**
   * Position of this cue in the legacy positional `scene.sfx[]` /
   * `scene.sfxAudio[]` arrays. Maintained during the back-compat window so
   * existing per-index audio handlers keep working.
   */
  legacyIndex?: number
}

export interface ScriptSegmentReferences {
  /** Visual description of the segment's start frame (for image generation). */
  startFrameDescription?: string | null
  /** Visual description of the segment's end frame (lookahead for next seg). */
  endFrameDescription?: string | null
  /** Character ids present in this segment. */
  characterIds?: string[]
}

/**
 * A creative segment of a scene. Veo timing is captured as `endTime - startTime`
 * which must always be one of the VEO_VALID_DURATIONS values for new content.
 */
export interface ScriptSegment {
  /** Stable id, e.g. "seg_<nanoid>" — survives edits and timing changes. */
  segmentId: string
  /** Source beatId when derived from beat-first scenes. */
  beatId?: string
  /** True when this segment represents a scene-opening establishing shot. */
  isEstablishingShot?: boolean
  /** Position within the scene. 0-based. */
  sequenceIndex: number
  /** Cumulative seconds within the scene (relative to scene start). */
  startTime: number
  endTime: number
  /** Performance/transition direction for this ~10s beat. */
  segmentDirection: string
  /** Transition into this segment from the previous one. */
  transitionType?: SegmentTransitionType
  /** Ordered dialogue + narrator lines. One sentence per element. */
  dialogue: DialogueLine[]
  /** SFX cues assigned to this segment. */
  sfx: SegmentSFX[]
  /** Optional frame-description hints. */
  references?: ScriptSegmentReferences
  /** Optional emotional beat label. */
  emotionalBeat?: string
  /** Canonical start frame prompt for this segment. */
  startFramePrompt?: string | null
  /** Canonical end frame prompt for this segment. */
  endFramePrompt?: string | null
  /** Canonical F2V/video prompt for this segment. */
  videoPrompt?: string | null
  videoPromptElements?: {
    camera?: string
    character?: string
    action?: string
    dialogue?: string
    camera_movement?: string
    lighting?: string
    visual_style?: string
  } | null
}

/**
 * Scene-level fields that remain at the scene (not segment) level.
 * Music, wardrobe, and visual description stay scene-scoped.
 */
export interface SegmentedSceneFields {
  segments: ScriptSegment[]
}

// ---------------------------------------------------------------------------
// Audio storage shapes (back-compat aware)
// ---------------------------------------------------------------------------

/**
 * One persisted dialogue audio entry. Both `lineId` and `dialogueIndex` are
 * stored during the migration window so legacy consumers keep working.
 */
export interface DialogueAudioEntry {
  /** Preferred lookup key. */
  lineId?: string
  /** Legacy positional key (index into the flat scene.dialogue list). */
  dialogueIndex?: number
  character: string
  characterId?: string
  kind?: DialogueKind
  audioUrl: string
  duration?: number
  voiceId?: string
  voiceProvider?: string
  generatedAt?: string
  /** beatContentFingerprint of the line at generation time. */
  sourceFingerprint?: string
  /** True when the script prompt changed after this clip was generated. */
  audioStale?: boolean
  /** Set when entry is no longer referenced by any segment. */
  orphan?: boolean
}

/**
 * One persisted SFX audio entry, keyed by sfxId.
 */
export interface SfxAudioEntry {
  sfxId: string
  audioUrl: string
  duration?: number
  generatedAt?: string
  sourceFingerprint?: string
  audioStale?: boolean
}

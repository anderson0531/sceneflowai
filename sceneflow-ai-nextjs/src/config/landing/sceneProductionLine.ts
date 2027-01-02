export type ProductionStationId =
  | 'direction'
  | 'continuity'
  | 'audio'
  | 'narration'
  | 'music'
  | 'stills'
  | 'clips'
  | 'flowdirector'
  | 'mixer'
  | 'streams'

export type ProductionStageId = 'prep' | 'sound' | 'visuals' | 'review' | 'deliver'

/** Legacy alias preserved for backward-compatible imports. */
export type ProductionStationPhase = ProductionStageId

export interface ProductionPipelineStage {
  id: ProductionStageId
  stepNumber: number
  step: string
  label: string
  range: string
  summary: string
  accent: 'cyan' | 'emerald' | 'violet' | 'teal' | 'amber'
  stationIds: readonly ProductionStationId[]
}

export interface ProductionStation {
  id: ProductionStationId
  step: string
  label: string
  shortLabel: string
  stageId: ProductionStageId
  phase: ProductionStageId
  phaseLabel: string
  accent:
    | 'cyan'
    | 'emerald'
    | 'amber'
    | 'violet'
    | 'sky'
    | 'fuchsia'
    | 'indigo'
    | 'teal'
    | 'rose'
    | 'blue'
  tagline: string
  headline: string
  baselineTitle: string
  baselineSummary: string
  directorCommand: string
  directedOutcome: string
  deliverable: string
  nextStationLabel: string
  badges: readonly string[]
}

/**
 * Canonical 5-Stage Production Pipeline — matches in-app `SCENE_MACRO_STAGES`
 * (`src/lib/vision/sceneWorkflowStages.ts`) 1:1.
 */
export const SCENE_PIPELINE_STAGES: readonly ProductionPipelineStage[] = [
  {
    id: 'prep',
    stepNumber: 1,
    step: '01',
    label: 'Prep',
    range: '1. Prep',
    summary: 'Shot Direction & Continuity locks',
    accent: 'cyan',
    stationIds: ['direction', 'continuity'],
  },
  {
    id: 'sound',
    stepNumber: 2,
    step: '02',
    label: 'Sound',
    range: '2. Sound',
    summary: 'Dialogue & SFX, Narration & Score',
    accent: 'emerald',
    stationIds: ['audio', 'narration', 'music'],
  },
  {
    id: 'visuals',
    stepNumber: 3,
    step: '03',
    label: 'Visuals',
    range: '3. Visuals',
    summary: '4K Stills, 15s Clips, Clip Director & Draft → 4K',
    accent: 'violet',
    stationIds: ['stills', 'clips'],
  },
  {
    id: 'review',
    stepNumber: 4,
    step: '04',
    label: 'Review',
    range: '4. Review',
    summary: 'FlowDirector QA, 0-Credit Mixer Fixes & Pickups',
    accent: 'teal',
    stationIds: ['flowdirector'],
  },
  {
    id: 'deliver',
    stepNumber: 5,
    step: '05',
    label: 'Deliver',
    range: '5. Deliver',
    summary: 'Multi-Track Mixer & Global Streams',
    accent: 'amber',
    stationIds: ['mixer', 'streams'],
  },
] as const

/** Backward-compatible phase list mapped 1:1 to the 5 production stages. */
export const SCENE_PRODUCTION_LINE_PHASES = SCENE_PIPELINE_STAGES

export const SCENE_PRODUCTION_STATIONS: readonly ProductionStation[] = [
  {
    id: 'direction',
    step: '01',
    label: 'Direction',
    shortLabel: 'Direction',
    stageId: 'prep',
    phase: 'prep',
    phaseLabel: '1. Prep',
    accent: 'cyan',
    tagline: 'Every shot planned before a single frame renders.',
    headline: 'Start from a solid cinema baseline—then direct every shot.',
    baselineTitle: 'Complete Shot-by-Shot Baseline',
    baselineSummary:
      'SceneFlow drafts camera framing, lens, blocking, pacing, audio cues, music beats, stills, and motion intent for every shot automatically.',
    directorCommand:
      'Make shot 3 a tight handheld over-the-shoulder, hold two seconds on the trembling hand before the cut, and shift the light to cold sodium vapor.',
    directedOutcome:
      'Shot 3 updates framing, lens (35mm → 85mm), hold duration, and lighting mood across audio, stills, and clip prompts—leaving shots 1, 2, and 4 untouched.',
    deliverable: 'Structured Shot Direction Pack (Camera · Audio · Music · Stills · Clips)',
    nextStationLabel: '1. Prep · Continuity',
    badges: ['Every Shot Covered', 'Speech or Text', 'Zero Prompt Syntax'],
  },
  {
    id: 'continuity',
    step: '02',
    label: 'Continuity',
    shortLabel: 'Continuity',
    stageId: 'prep',
    phase: 'prep',
    phaseLabel: '1. Prep',
    accent: 'sky',
    tagline: '8K Master-to-Ref extraction, RGBA cutouts & JIT locks.',
    headline: 'Lock what stays constant. Zoom into 8K masters for zero-drift refs.',
    baselineTitle: 'Scene-Scoped Reference Matrix (Vertex AI)',
    baselineSummary:
      'Combine pre-rendered cast, wardrobe, location, and prop locks with Vertex AI Gemini 8K master zoom-to-reference crops and transparent RGBA cutouts—extracting pixel-exact detail plates from one master instead of separate drifting generations.',
    directorCommand:
      'Upscale our approved vault establishing shot to 8K, crop the scorched control panel as a locked prop plate, and isolate Marcus’s snow-soaked orange coveralls as an RGBA cutout.',
    directedOutcome:
      'Core identity stays locked while the 8K master yields pixel-exact prop and wardrobe reference plates at $0 extra generation cost—with zero overwrite of earlier scenes.',
    deliverable: 'Verified Cast, 8K-Cropped Prop/Set Plates & RGBA Cutouts',
    nextStationLabel: '2. Sound · Dialogue & SFX',
    badges: ['8K Zoom-to-Ref', 'RGBA Cutouts (NB3)', '1:1 Identity Lock'],
  },
  {
    id: 'audio',
    step: '03',
    label: 'Dialogue & SFX',
    shortLabel: 'Dialogue & SFX',
    stageId: 'sound',
    phase: 'sound',
    phaseLabel: '2. Sound',
    accent: 'emerald',
    tagline: 'Shot-by-shot dialogue & SFX in 70+ languages.',
    headline: 'Direct character dialogue and motivated SFX on every shot.',
    baselineTitle: 'Cast-Matched Voices & Timed SFX',
    baselineSummary:
      'Every line is voiced by your cast’s locked vocal profile and paired with beat-timed environmental SFX—ready to localize across 70+ languages.',
    directorCommand:
      'Deliver Marcus’s line quieter—almost under his breath—and layer a heavy metallic transformer hum plus distant snow-wind under the pause.',
    directedOutcome:
      'Vocal delivery shifts to hushed tension while two discrete SFX stems lock to the beat markers, synced for all target language tracks.',
    deliverable: 'Per-Shot Dialogue & SFX Stems (70+ Languages Ready)',
    nextStationLabel: '2. Sound · Narration',
    badges: ['70+ Languages', 'Cast Voice Lock', 'Per-Shot SFX'],
  },
  {
    id: 'narration',
    step: '04',
    label: 'Narration',
    shortLabel: 'Narration',
    stageId: 'sound',
    phase: 'sound',
    phaseLabel: '2. Sound',
    accent: 'amber',
    tagline: 'Multi-shot voiceover that carries the story forward.',
    headline: 'Weave custom narration overlays across multiple shots.',
    baselineTitle: 'Storyteller Overlay Track',
    baselineSummary:
      'Add bespoke narration tracks that span seamlessly across multiple shots—purpose-built for training modules, memoirs, documentaries, and property tours.',
    directorCommand:
      'Add a warm, reflective narrator bridge across shots 2 through 4 explaining why this substation mattered to the city, landing just before the arc flash.',
    directedOutcome:
      'A continuous multi-shot narration ribbon spans cuts 2–4 with natural breathing pauses and automatic music ducking.',
    deliverable: 'Continuous Multi-Shot Narration Overlay',
    nextStationLabel: '2. Sound · Music',
    badges: ['Spans Multiple Shots', 'Training & Memoirs', 'Auto-Ducked'],
  },
  {
    id: 'music',
    step: '05',
    label: 'Music',
    shortLabel: 'Music',
    stageId: 'sound',
    phase: 'sound',
    phaseLabel: '2. Sound',
    accent: 'violet',
    tagline: 'Bespoke cinematic score directed to the emotional arc.',
    headline: 'Generate and direct original scores that advance the scene.',
    baselineTitle: 'Genre-Matched Underscore Cue',
    baselineSummary:
      'SceneFlow scores the scene’s emotional beats with cinema-grade instrumentation that leaves clean headroom for dialogue and narration.',
    directorCommand:
      'Hold the strings sparse through the stairwell descent, then swell low brass and pulsing percussion the moment the copper busbars ignite.',
    directedOutcome:
      'Dynamic tension curve reshapes to sparse strings → brass swell → percussive peak, hitting the exact ignition beat on frame.',
    deliverable: 'Directed Original Score Stem',
    nextStationLabel: '3. Visuals · Stills',
    badges: ['Custom Score Cues', 'Tension-Curve Sync', 'Dialogue Headroom'],
  },
  {
    id: 'stills',
    step: '06',
    label: 'Stills',
    shortLabel: 'Stills',
    stageId: 'visuals',
    phase: 'visuals',
    phaseLabel: '3. Visuals',
    accent: 'fuchsia',
    tagline: 'Vertex AI keyframes, hard-mask fixes & 8K upscale.',
    headline: 'Stage 4K/8K action keyframes—and fix any detail with pixel-locked masks.',
    baselineTitle: 'Continuity-Locked Keyframes & Hard-Mask Studio',
    baselineSummary:
      'Generate crisp action stills ready for 4K Cinema Cuts or exact motion keyframes, then paint a Vertex AI Gemini hard mask to repair a single prop, sign, or hand while locking all unmasked pixels untouched.',
    directorCommand:
      'Mask just the overhead telemetry display to crisp green phosphor text and push corona reflections across the wet floor—keep all three actors and camera framing pixel-locked.',
    directedOutcome:
      'Vertex AI Gemini regenerates only the masked display region while keeping cast faces, wardrobe, and background architecture 100% intact, ready for 4K/8K mastering.',
    deliverable: 'Approved 4K/8K Action Stills (Mask-Refined & Master Ready)',
    nextStationLabel: '3. Visuals · Clips',
    badges: ['Pixel-Locked Masks', '4K & 8K Upscale', 'Start/End Keyframes'],
  },
  {
    id: 'clips',
    step: '07',
    label: 'Clips',
    shortLabel: 'Clips',
    stageId: 'visuals',
    phase: 'visuals',
    phaseLabel: '3. Visuals',
    accent: 'indigo',
    tagline: 'Draft fast at 360p/720p, revise in Clip Director & upscale to 4K.',
    headline: 'Draft motion fast, polish with Clip Director, and upscale hero takes to 4K.',
    baselineTitle: 'Fast 360p/720p Draft Clips (Up to 15s & Frame-Chained)',
    baselineSummary:
      'Animate approved keyframes into fast, low-credit 360p or 720p draft clips up to 15 seconds long—with 1-click Beat Consolidation, Start/End bookends, and previous-clip end-frame chaining—so you lock acting and pacing before spending 4K render credits.',
    directorCommand:
      'Open Clip Director on Shot 4: warm the overhead arc flicker and remove the extra safety cone while keeping Mateo’s footwork and dolly identical—then upscale this approved take to 4K.',
    directedOutcome:
      'Clip Director applies the lighting and prop revision in place without re-rolling the cast or camera, then upscales the locked hero take cleanly from 720p to 4K with SynthID provenance.',
    deliverable: 'Clip-Directed 4K Hero Takes → Scene, Chapter & Master Videos',
    nextStationLabel: '4. Review · FlowDirector',
    badges: ['Clip Director', 'Draft Fast → 4K Upscale', 'Up to 15s · Frame Chain'],
  },
  {
    id: 'flowdirector',
    step: '08',
    label: 'FlowDirector',
    shortLabel: 'FlowDirector',
    stageId: 'review',
    phase: 'review',
    phaseLabel: '4. Review',
    accent: 'teal',
    tagline: 'AI visual QA, 0-credit Mixer auto-edits & 1-click Undo.',
    headline: 'Audit stills, clips & scenes—apply 0-credit Mixer fixes or 1-click pickups.',
    baselineTitle: 'Automated Visual Resonance QA & 0-Credit Mixer Patches',
    baselineSummary:
      'FlowDirector inspects every still, motion clip, and assembled scene—calibrated for Social, Creator, or Cinema standards—offering 0-credit non-destructive Mixer auto-edits (trims, rate, audio balance) with 1-click Undo alongside targeted shot pickups.',
    directorCommand:
      'Audit shots 1 through 6: apply the 0-credit Mixer tail trim on shot 2, rebalance score headroom, and tighten the eye-line framing on shot 4.',
    directedOutcome:
      'FlowDirector trims shot 2’s tail at 0 credits with snapshot Undo, fixes shot 4’s eye-line pickup in one click, and raises scene readiness from 86% to 98%.',
    deliverable: 'QC-Verified Stills, Clips & 0-Credit Mixer-Polished Cut',
    nextStationLabel: '5. Deliver · Mixer',
    badges: ['0-Credit Mixer Fixes', 'Social / Creator / Cinema Bar', '1-Click Undo & Apply'],
  },
  {
    id: 'mixer',
    step: '09',
    label: 'Mixer',
    shortLabel: 'Mixer',
    stageId: 'deliver',
    phase: 'deliver',
    phaseLabel: '5. Deliver',
    accent: 'rose',
    tagline: 'Full editorial control over the full-motion scene.',
    headline: 'Fine-tune every cut, stem, and fade in one broadcast timeline.',
    baselineTitle: 'Pre-Synced Multi-Track Scene Assembly',
    baselineSummary:
      'Full-motion clips, dialogue, narration, SFX, and original score arrive pre-assembled on a multi-track timeline for complete editorial precision.',
    directorCommand:
      'Trim half a second off the head of shot 2, bring the narration up 2 dB over the transformer hum, and extend the music tail into black.',
    directedOutcome:
      'Shot 2 tightens cleanly, the narration automation curve lifts +2 dB across the hum, and the score tail resolves smoothly into the fade-out.',
    deliverable: 'Broadcast-Mixed Full-Motion Scene Master',
    nextStationLabel: '5. Deliver · Streams',
    badges: ['Multi-Track NLE', 'Full Edit Control', 'Broadcast Levels'],
  },
  {
    id: 'streams',
    step: '10',
    label: 'Streams',
    shortLabel: 'Streams',
    stageId: 'deliver',
    phase: 'deliver',
    phaseLabel: '5. Deliver',
    accent: 'blue',
    tagline: 'One directed scene. Every global language stream.',
    headline: 'Manage and ship synchronized multi-language streams from one cut.',
    baselineTitle: 'Master Cut + Localized Stream Hub',
    baselineSummary:
      'Lock your visual edit, SFX, and score once—then manage multiple synchronized language streams without re-editing or drifting out of phase.',
    directorCommand:
      'Publish Spanish, Japanese, and Portuguese streams from this locked cut, keeping the original SFX and score mix intact.',
    directedOutcome:
      'Three localized vocal streams snap into frame-accurate phase with the master video, SFX, and score—ready for global screening and export.',
    deliverable: 'Multi-Language Global Master Streams',
    nextStationLabel: '1. Prep · Direction (Next Scene)',
    badges: ['Multi-Language Streams', 'Locked SFX & Score', 'Global Delivery'],
  },
] as const

export function getStageForStation(stationId: ProductionStationId): ProductionPipelineStage {
  const station = SCENE_PRODUCTION_STATIONS.find((s) => s.id === stationId)
  return (
    SCENE_PIPELINE_STAGES.find((stage) => stage.id === station?.stageId) ?? SCENE_PIPELINE_STAGES[0]
  )
}

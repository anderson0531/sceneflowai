/**
 * End-to-End Walkthrough Production Spec:
 *   Series Concept -> Series Room -> Blueprint Room -> Production Stage -> Promo Master
 *
 * Single source of truth for:
 *  1. Marketable YouTube Series example ("The Meridian Protocol")
 *  2. 11-chapter live feature walkthrough narration script & choreography cues
 *  3. YouTube Multi-Language Audio (MLA) 7-locale configuration (en, es, pt, hi, zh, ar, th)
 *  4. Pure timeline, chapter-timestamp, and SRT subtitle builders for zero-drift MLA sync
 */

import {
  CONTINUITY_TERMINOLOGY,
  STUDIO_AGENTS,
  STUDIO_DIRECTORS,
  STUDIO_DISPLAY_NAMES,
  STUDIO_QA,
} from '@/constants/studioTerminology'

export type WalkthroughMlaLocaleId = 'en' | 'es' | 'pt' | 'hi' | 'zh' | 'ar' | 'th'

export const WALKTHROUGH_MLA_LOCALES: readonly WalkthroughMlaLocaleId[] = [
  'en',
  'es',
  'pt',
  'hi',
  'zh',
  'ar',
  'th',
] as const

export interface WalkthroughLocaleMeta {
  code: WalkthroughMlaLocaleId
  label: string
  nativeLabel: string
  bcp47: string
  geminiVoiceId: string
  chirp3VoiceName: string
  youtubeLanguageName: string
}

export const WALKTHROUGH_LOCALE_META: Record<WalkthroughMlaLocaleId, WalkthroughLocaleMeta> = {
  en: {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    bcp47: 'en-US',
    geminiVoiceId: 'gemini-Algenib',
    chirp3VoiceName: 'en-US-Chirp3-HD-Charon',
    youtubeLanguageName: 'English (United States)',
  },
  es: {
    code: 'es',
    label: 'Spanish',
    nativeLabel: 'Español',
    bcp47: 'es-US',
    geminiVoiceId: 'gemini-Algenib',
    chirp3VoiceName: 'es-US-Chirp3-HD-Charon',
    youtubeLanguageName: 'Spanish (Latin America)',
  },
  pt: {
    code: 'pt',
    label: 'Portuguese',
    nativeLabel: 'Português (Brasil)',
    bcp47: 'pt-BR',
    geminiVoiceId: 'gemini-Algenib',
    chirp3VoiceName: 'pt-BR-Chirp3-HD-Charon',
    youtubeLanguageName: 'Portuguese (Brazil)',
  },
  hi: {
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    bcp47: 'hi-IN',
    geminiVoiceId: 'gemini-Algenib',
    chirp3VoiceName: 'hi-IN-Chirp3-HD-Charon',
    youtubeLanguageName: 'Hindi',
  },
  zh: {
    code: 'zh',
    label: 'Mandarin Chinese',
    nativeLabel: '中文（简体）',
    bcp47: 'cmn-CN',
    geminiVoiceId: 'gemini-Algenib',
    chirp3VoiceName: 'cmn-CN-Chirp3-HD-Charon',
    youtubeLanguageName: 'Chinese (Simplified)',
  },
  ar: {
    code: 'ar',
    label: 'Arabic',
    nativeLabel: 'العربية',
    bcp47: 'ar-EG',
    geminiVoiceId: 'gemini-Algenib',
    chirp3VoiceName: 'ar-XA-Chirp3-HD-Charon',
    youtubeLanguageName: 'Arabic',
  },
  th: {
    code: 'th',
    label: 'Thai',
    nativeLabel: 'ภาษาไทย',
    bcp47: 'th-TH',
    geminiVoiceId: 'gemini-Algenib',
    chirp3VoiceName: 'th-TH-Chirp3-HD-Charon',
    youtubeLanguageName: 'Thai',
  },
}

/**
 * Marketable 5-episode YouTube Prestige Mini-Series used throughout the live walkthrough.
 * Matches Series Room's `5 eps` one-click season length chip and produces high-contrast
 * neo-noir sci-fi visuals with clear Cast, Locations, and Props continuity.
 */
export const WALKTHROUGH_SERIES_CONCEPT = {
  title: 'The Meridian Protocol',
  episodeCount: 5,
  storylineMode: 'serialized' as const,
  format: 'narrative-series',
  genre: 'Sci-Fi Thriller',
  tone: 'Tense, atmospheric neo-noir investigative thriller',
  artStyle: 'Photorealistic',
  targetAudience:
    'Global YouTube prestige sci-fi and investigative thriller viewers ages 22 to 48 who love grounded near-future mysteries like Severance, Black Mirror, and Dark.',
  logline:
    'When a deep-sea fiber-optic engineer intercepts an encrypted repeating signal from a research vessel lost fourteen years ago, she uncovers a private consortium manipulating global weather models for profit.',
  synopsisDraft:
    'The Meridian Protocol is a 5-episode serialized near-future investigative thriller. Maya Lin, a veteran subsea fiber-optic engineer stationed in a remote Atlantic cable hub, intercepts an encrypted repeating transmission originating from the RV Halcyon — a climate research vessel that vanished fourteen years ago with her mentor aboard. Teaming up with disgraced maritime journalist Tomas Vega while hunted by slick corporate fixer Elena Vance, Maya decodes a glowing titanium relay core and a cracked waterproof field notebook that point to a private consortium subtly steering oceanic weather models to move global commodities markets. Episode 1 opens inside the storm-battered Atlantic cable station as Maya catches the first anomaly and pulls the titanium relay core from an emergency retrieval canister.',
  signatureContinuity: {
    cast: ['Maya Lin (Subsea Fiber Engineer)', 'Tomas Vega (Investigative Journalist)', 'Elena Vance (Consortium Fixer)'],
    locations: ['Atlantic Subsea Cable Station', 'Rain-Slicked Lisbon Harbor Archive', 'High-Altitude Glass Command Deck'],
    props: ['Encrypted Titanium Relay Core', 'Cracked Waterproof Field Notebook'],
  },
} as const

export type WalkthroughRoomTag =
  | 'cold-open'
  | 'series'
  | 'blueprint'
  | 'production'
  | 'promo'
  | 'finale'

export type WalkthroughChapterKind =
  | 'promo-tease'
  | 'screen-capture'
  | 'promo-finale'

export interface WalkthroughChapterSpec {
  id: string
  order: number
  slug: string
  room: WalkthroughRoomTag
  kind: WalkthroughChapterKind
  youtubeChapterTitle: string
  lowerThirdTitle: string
  lowerThirdSubtitle: string
  /** Uncut promo trailer clip duration spliced BEFORE/DURING narration for tease/finale chapters. */
  uncutPromoPreviewSec?: number
  /** Broadcast English narration script read over this chapter. */
  narrationScript: string
  /** Concrete live UI actions performed by the automated Chrome driver (or human presenter). */
  visualCues: readonly string[]
}

export const WALKTHROUGH_CHAPTERS: readonly WalkthroughChapterSpec[] = [
  {
    id: 'ch01-cold-open',
    order: 1,
    slug: '01-cold-open',
    room: 'cold-open',
    kind: 'promo-tease',
    youtubeChapterTitle: 'Cold Open & What We Are Building',
    lowerThirdTitle: 'SceneFlow AI Studio',
    lowerThirdSubtitle: 'From Two-Sentence Series Concept to Broadcast Promo Master',
    uncutPromoPreviewSec: 10,
    narrationScript:
      'What you just watched started as a single paragraph inside SceneFlow AI — no camera crew, no studio rental, and no patchwork of disconnected tools. In the next ten minutes, I am going to walk you end-to-end through the entire commercial production pipeline: starting from a brand-new five-episode YouTube thriller concept in the Series Room, developing Episode One inside the Blueprint Room, generating a full multi-scene script on the Production Stage, and cutting a broadcast-ready Promo Master without having to render twenty full scenes first. To keep this tour focused on every feature, we are running straight through on first-take results — and along the way, I will show you exactly where creators pause to iterate and raise Audience Resonance and FlowDirector scores before shipping a real release.',
    visualCues: [
      'Play 10-second uncut highlight clip from the rendered "The Meridian Protocol" Promo Master (full cinema audio).',
      'Cut cleanly to live https://sceneflowai.studio Dashboard / Series Room overview.',
      'Smoothly glide cursor across left navigation rail showing Series Room, Blueprint Room, and Production Stage.',
    ],
  },
  {
    id: 'ch02-series-concept',
    order: 2,
    slug: '02-series-concept-to-bible',
    room: 'series',
    kind: 'screen-capture',
    youtubeChapterTitle: `${STUDIO_DISPLAY_NAMES.series}: Concept to 5-Episode Bible`,
    lowerThirdTitle: STUDIO_DISPLAY_NAMES.series,
    lowerThirdSubtitle: 'Clarify Synopsis, Season Arc & Series Bible',
    narrationScript:
      'Everything begins in the Series Room. Clicking New Series opens the ideation studio where we lock a season once so every episode stays aligned. We select five episodes for Season One, choose Serialized mode so plot threads carry across the arc, define our global sci-fi thriller target audience, and drop in our working premise for The Meridian Protocol. Instead of forcing you to write a polished pitch upfront, Clarify Synopsis tightens the logline, genre, and visual tone in one pass. Once we confirm the synopsis and click Generate Series, SceneFlow builds the full Series Bible and all five episode outlines automatically — giving us our macro narrative roadmap before we write a single line of screenplay.',
    visualCues: [
      'On /dashboard/series, click "New Series".',
      'Select "5 eps", choose "Serialized", fill Target Audience and Synopsis draft for "The Meridian Protocol".',
      'Click "Clarify Synopsis" -> review proposed synopsis -> click "Confirm synopsis".',
      'Click "Generate Series" -> pause capture during generation spinner -> resume on populated Series Bible & Episodes tabs.',
    ],
  },
  {
    id: 'ch03-story-vs-visual-continuity',
    order: 3,
    slug: '03-story-consistency-vs-visual-continuity',
    room: 'series',
    kind: 'screen-capture',
    youtubeChapterTitle: `${CONTINUITY_TERMINOLOGY.storyConsistency} vs. ${CONTINUITY_TERMINOLOGY.visualContinuity}`,
    lowerThirdTitle: `${CONTINUITY_TERMINOLOGY.storyConsistency} & ${CONTINUITY_TERMINOLOGY.visualContinuity}`,
    lowerThirdSubtitle: 'Two Separate Pillars: Plot Canon & Locked Visual References',
    narrationScript:
      'A major reason AI series usually fall apart by episode two is confusing plot memory with visual reference locking. SceneFlow separates them cleanly into two dedicated workspaces. First, Story Consistency tracks narrative canon across the entire season — aesthetics rules, recurring characters, key events, open story threads, and Episode Sync so plot changes in one episode never contradict another. Second, Visual Continuity manages your shared reference image library across Cast, Locations, and Props. Using autonomous batch agents like Cast Agent, Location Agent, and Prop Agent, you lock visual reference plates once at the series level — so Maya Lin, the Atlantic cable station, and the titanium relay core look unmistakably consistent from Episode One through the season finale.',
    visualCues: [
      'Click the "Story Consistency" tab and scroll smoothly across Aesthetics, Key Events, Story Threads, and Episode Sync.',
      'Click the "Visual Continuity" tab to display shared Cast, Locations, and Props reference slots.',
      'Trigger/highlight batch reference generation (Cast/Location/Prop visual plates) so viewers see locked shared references.',
    ],
  },
  {
    id: 'ch04-series-resonance-handoff',
    order: 4,
    slug: '04-series-resonance-and-launch-episode',
    room: 'series',
    kind: 'screen-capture',
    youtubeChapterTitle: `Series ${STUDIO_QA.audienceResonance} & Launch Episode 1`,
    lowerThirdTitle: `Series ${STUDIO_QA.audienceResonance}`,
    lowerThirdSubtitle: 'Validate Season Arc, Check Publishing Readiness & Launch Episode 1',
    narrationScript:
      'Before committing to production, you can stress-test the entire season using Series Audience Resonance right from the header — scoring narrative momentum, hook strength, and binge retention against your target viewer profile. Need a macro rewrite? Series Director reshapes specific episodes or escalates stakes across the whole arc while keeping canon intact. You can also preview your multi-episode publishing pipeline under Publish and Distribute. Everything is ready, so let us open the Episodes tab and launch Episode One straight into the Blueprint Room, carrying over our series bible, art style, and continuity locks automatically.',
    visualCues: [
      'Open "Audience Resonance" drawer in Series Room to display series-level scoring & recommendations, then close.',
      'Briefly highlight "Series Director" button and click "Publish & Distribute" tab for a quick glance.',
      'Switch to "Episodes" tab, locate Episode 1, and click "Start Episode" / "Open in Blueprint Room".',
    ],
  },
  {
    id: 'ch05-blueprint-treatment',
    order: 5,
    slug: '05-blueprint-treatment-and-art-style',
    room: 'blueprint',
    kind: 'screen-capture',
    youtubeChapterTitle: `${STUDIO_DISPLAY_NAMES.blueprint}: Treatment, Art Style & Audio`,
    lowerThirdTitle: STUDIO_DISPLAY_NAMES.blueprint,
    lowerThirdSubtitle: '5-Tab Film Treatment, Art Style Lock & Narration Preview',
    narrationScript:
      'Welcome to the Blueprint Room — where an episode outline becomes an actionable film treatment. Across five structured tabs — Core, Story, Tone, Beats, and Continuity — SceneFlow lays out the logline, character dynamics, beat-by-beat runtime pacing, and inherited cast, location, and prop locks. Notice the Art Style Director locks our cinematic neo-noir look directly from the series bible, and the Hero Visual gives us an immediate tonal anchor for Episode One. You can even hit Listen in the toolbar to hear a narrated read-through of the synopsis, full treatment, or individual beats using studio voices before writing a single scene.',
    visualCues: [
      'Land on /dashboard/studio/[projectId] with Episode 1 Blueprint generated.',
      'Click through the 5 Blueprint tabs: Core -> Story -> Tone -> Beats -> Continuity.',
      'Hover over Hero Visual, Art Style Director badge, and the Listen narration control in the toolbar.',
    ],
  },
  {
    id: 'ch06-blueprint-ar-director',
    order: 6,
    slug: '06-blueprint-audience-resonance-and-director',
    room: 'blueprint',
    kind: 'screen-capture',
    youtubeChapterTitle: `Blueprint ${STUDIO_QA.audienceResonance} & ${STUDIO_DIRECTORS.blueprint}`,
    lowerThirdTitle: `${STUDIO_QA.audienceResonance} (${STUDIO_QA.readyThreshold}+ Greenlight)`,
    lowerThirdSubtitle: `Iterate with ${STUDIO_DIRECTORS.blueprint} Before Production`,
    narrationScript:
      'Now comes the highest-leverage quality gate in the studio: Blueprint Audience Resonance. Running an analysis evaluates our treatment across hook clarity, emotional escalation, pacing, and market positioning, returning a clear Greenlight score and prioritized fixes. In a live commercial production, creators run one or two targeted passes with the Blueprint Director right here — applying specific structural revisions until the Greenlight score crosses eighty-plus, long before spending image or video generation credits. For today’s walkthrough, we will accept our first-take treatment and click Go to Production Stage, where SceneFlow expands this blueprint into a full multi-scene screenplay.',
    visualCues: [
      'Open the Audience Resonance side panel and trigger 1st-take Blueprint AR analysis (pause during spinner, resume on score card).',
      'Scroll smoothly over the Greenlight score, dimension bars, and prioritized recommendations.',
      'Highlight the cyan Blueprint Director button to illustrate targeted revision workflow.',
      'Click "Go to Production Stage" to transition into /dashboard/workflow/vision/[projectId].',
    ],
  },
  {
    id: 'ch07-production-script-continuity',
    order: 7,
    slug: '07-production-stage-script-and-continuity',
    room: 'production',
    kind: 'screen-capture',
    youtubeChapterTitle: `${STUDIO_DISPLAY_NAMES.production}: Script, Audit & ${CONTINUITY_TERMINOLOGY.visualContinuity}`,
    lowerThirdTitle: STUDIO_DISPLAY_NAMES.production,
    lowerThirdSubtitle: 'Full Multi-Scene Script, Polish Audit & Continuity Library',
    narrationScript:
      'Inside the Production Stage, Episode One is now broken down into a complete multi-scene shooting script — complete with scene headings, visual action, character dialogue, and audio cues. Across the top workspace bar, every tool follows one consistent grammar: cyan Directors handle interactive creative edits on a single scene or shot, while indigo Agents execute autonomous batch workflows across the whole project. You can run script-level Audience Resonance in the Writers Room, run a Polish continuity audit to flag shot-to-shot prop or framing drift, and open the Continuity drawer anytime to inspect or generate wardrobe looks, locations, and prop reference sheets inherited straight from your series.',
    visualCues: [
      'Arrive on /dashboard/workflow/vision/[projectId] once Episode 1 script finishes generating.',
      'Pan across the top Production Stage workspace bar (Stage | Screening Room | Streams, Continuity, Promo, Publish, Audience Resonance, Multi-Language Agent).',
      'Scroll smoothly down the Scene list showing full multi-scene screenplay structure.',
      'Open the Continuity drawer to showcase Visual Continuity cast, locations, and props, then close.',
    ],
  },
  {
    id: 'ch08-scene-shots-audio-multilang',
    order: 8,
    slug: '08-scene-pipeline-5-stages',
    room: 'production',
    kind: 'screen-capture',
    youtubeChapterTitle: 'The 5-Stage Scene Pipeline: Prep, Sound, Visuals, Review & Deliver',
    lowerThirdTitle: '5-Stage Scene Pipeline (26 Scenes + Promo)',
    lowerThirdSubtitle: 'Prep · Sound · Visuals · Review · Deliver — Direct, Scene Agent, or Production Agent',
    narrationScript:
      'Now let us look at the engine powering every single scene on the Production Stage — all twenty-six scenes of Episode One, plus the Promo itself, which runs as a scene on this exact same five-stage pipeline. Step one, Prep, locks shot direction, framing, and visual continuity requirements across cast, locations, and props. Step two, Sound, orchestrates dialogue voices, narration cues, sound effects, custom Score Director music, and Multi-Language Agent dubbing. Step three, Visuals, drives Stills Agent and Clips Agent keyframes and video takes guided by FlowDirector scoring. Step four, Review, brings together take selection, Polish continuity checks, and Audience Resonance feedback so creators can iterate any hero beat to cinema grade. And step five, Deliver, opens the Production Mixer and cloud renderer for broadcast MP4 streams. Best of all, you choose your level of automation across all twenty-six scenes: hand-direct any hero scene beat-by-beat with cyan Directors, batch-automate one scene with Scene Agent, or let Production Agent orchestrate the entire episode end-to-end.',
    visualCues: [
      'Open the populated Promo Scene in Studio (zero new generation) to demonstrate that the Promo IS a Scene using the identical 5-stage pipeline.',
      'Highlight the 26-scene navigator and click cleanly across all 5 macro stages on data-testid="scene-macro-stage-bar": 1. Prep -> 2. Sound -> 3. Visuals -> 4. Review -> 5. Deliver.',
      'Highlight cyan Scene Director & Shot Director (manual craft), indigo Scene Agent (single-scene batch), and indigo Production Agent (full 26-scene episode batch).',
    ],
  },
  {
    id: 'ch09-promo-builder',
    order: 9,
    slug: '09-promo-builder-trailer-workflow',
    room: 'promo',
    kind: 'screen-capture',
    youtubeChapterTitle: 'Promo Builder: Cut a Broadcast Trailer Without Rendering 20 Scenes',
    lowerThirdTitle: 'Promo Builder & Promo Agent',
    lowerThirdSubtitle: 'Curate High-Impact Shots, Auto-Plan Trailer Narration & Score',
    narrationScript:
      'Now here is the smart production shortcut for showcasing, pitching, or marketing an episode long before rendering twenty-plus full scenes: Promo Builder. Clicking Promo opens a dedicated trailer studio linked directly to your episode. Choose a campaign preset, confirm your target audience, and click Build Promo Shots. SceneFlow selects the highest-impact story moments across the episode, blends in bespoke promo hero shots, auto-plans punchy trailer narration cues, and drafts a tailored campaign music prompt. Next, clicking Run Promo Agent autonomously generates the missing visual stills, video clips, voiceover cues, and custom score in one hands-free pass — turning a written episode into a complete trailer timeline in minutes.',
    visualCues: [
      'Click "Promo" in the Production Stage toolbar to open PromoStudioDialog ("Promo Builder").',
      'Click "Build Promo Shots" (pause during planning spinner -> resume showing populated promo shot timeline, narration cues, and campaign score prompt).',
      'Highlight Promo Director, Draw Continuity, and multi-language campaign chips (EN, ES, AR, FR, DE).',
      'Click "Run Promo Agent" (pause during generation -> resume showing populated first-take stills, motion clips, narration cues, and music ready).',
    ],
  },
  {
    id: 'ch10-screening-mixer-render',
    order: 10,
    slug: '10-screening-room-mixer-and-cloud-render',
    room: 'promo',
    kind: 'screen-capture',
    youtubeChapterTitle: 'Screening Room, Production Mixer & Cloud MP4 Render',
    lowerThirdTitle: 'Screening Room & Cloud Render',
    lowerThirdSubtitle: 'Render Broadcast Promo MP4, Inspect Streams & Multi-Language Delivery',
    narrationScript:
      'With every promo shot, narration cue, and music stem assembled on the timeline, one click on Render Promo MP4 sends the cut to SceneFlow’s cloud FFmpeg renderer — outputting a clean, broadcast-ready H.264 master with frame-accurate audio mixing. Switch over to Streams and Screening Room, and click Promo in the player bar to watch it right inside the cinema monitor. Because we generated this Promo before producing all twenty-six episode scenes, it serves as a powerful additional preview and greenlight tool — letting you, your collaborators, or your client experience the tone, cast, and pacing up front before committing full production credits. Now let us step back and watch our complete, uncut first-take Promo Master for The Meridian Protocol.',
    visualCues: [
      'Show rendered Promo Master inside Streams view.',
      'Switch to Screening Room and click "Promo" in the playback bar so the rendered Promo video frame loads live on screen (never blank!).',
      'Position cursor over the play button for seamless handoff into Chapter 11 full-screen Promo playback.',
    ],
  },
  {
    id: 'ch11-promo-finale-outro',
    order: 11,
    slug: '11-full-promo-master-and-outro',
    room: 'finale',
    kind: 'promo-finale',
    youtubeChapterTitle: 'Full Uncut Promo Master — The Meridian Protocol + Outro',
    lowerThirdTitle: 'The Meridian Protocol — Official First-Take Promo',
    lowerThirdSubtitle: 'Built End-to-End in SceneFlow AI · sceneflowai.studio',
    uncutPromoPreviewSec: 35,
    narrationScript:
      'That entire trailer — story arc, continuity references, script, voiceover, original score, and rendered cinema master — came straight out of one unified workspace on its very first take. Imagine what happens when you add two quick Audience Resonance and FlowDirector refinement passes for your own YouTube series. And because this walkthrough itself is published with YouTube Multi-Language Audio, you can switch audio tracks in the player settings to hear it in seven languages. Ready to build your own series from concept to promo? Start creating today at sceneflowai.studio.',
    visualCues: [
      'Play the ENTIRE uncut rendered Promo MP4 ("The Meridian Protocol") full-screen at 100% cinema audio volume (zero narration overlap!).',
      'Fade smoothly into crisp SceneFlow Obsidian Outro End Card with URL (sceneflowai.studio) while delivering closing narration.',
    ],
  },
] as const

export type WalkthroughSegmentId =
  | 'cold-open'
  | 'series-room'
  | 'blueprint-room'
  | 'scene-pipeline'
  | 'promo-master'

export interface WalkthroughSegmentSpec {
  id: WalkthroughSegmentId
  label: string
  shortLabel: string
  description: string
  accent: 'cyan' | 'amber' | 'sky' | 'indigo' | 'fuchsia'
  chapterIds: readonly string[]
}

/**
 * 5 Macro Workflow Segments for Landing Page Segment + Chapter navigation controls.
 */
export const WALKTHROUGH_SEGMENTS: readonly WalkthroughSegmentSpec[] = [
  {
    id: 'cold-open',
    label: 'Cold Open',
    shortLabel: 'Overview',
    description: '10-second uncut Promo highlight and end-to-end roadmap',
    accent: 'cyan',
    chapterIds: ['ch01-cold-open'],
  },
  {
    id: 'series-room',
    label: 'Series Room',
    shortLabel: 'Series',
    description: 'Concept to 5-episode bible, Story Consistency vs. Visual Continuity, and Series Resonance',
    accent: 'amber',
    chapterIds: [
      'ch02-series-concept',
      'ch03-story-vs-visual-continuity',
      'ch04-series-resonance-handoff',
    ],
  },
  {
    id: 'blueprint-room',
    label: 'Blueprint Room',
    shortLabel: 'Blueprint',
    description: '5-tab Film Treatment, Art Style lock, Audience Resonance (80+), and Blueprint Director',
    accent: 'sky',
    chapterIds: ['ch05-blueprint-treatment', 'ch06-blueprint-ar-director'],
  },
  {
    id: 'scene-pipeline',
    label: 'Scene Pipeline (5 Stages)',
    shortLabel: 'Scene Pipeline',
    description: '26-scene script plus Prep · Sound · Visuals · Review · Deliver, Scene Agent, and Production Agent',
    accent: 'indigo',
    chapterIds: ['ch07-production-script-continuity', 'ch08-scene-shots-audio-multilang'],
  },
  {
    id: 'promo-master',
    label: 'Promo Builder & 60s Master',
    shortLabel: 'Promo Master',
    description: 'Build a broadcast trailer scene, cloud-render MP4, and watch the uncut 60-second master',
    accent: 'fuchsia',
    chapterIds: [
      'ch09-promo-builder',
      'ch10-screening-mixer-render',
      'ch11-promo-finale-outro',
    ],
  },
] as const

export interface ChapterTimelineSlot {
  id: string
  order: number
  youtubeChapterTitle: string
  kind: WalkthroughChapterKind
  startSec: number
  endSec: number
  durationSec: number
  /** For promo-tease / promo-finale, seconds reserved for uncut full-volume Promo Master playback. */
  promoSegmentSec: number
  /** Seconds reserved for narrated UI / end-card segment inside this chapter slot. */
  narrationSegmentSec: number
  /** Exact offset inside this chapter where narrated VO begins. */
  voOffsetWithinChapterSec: number
}

/**
 * Computes pitch-preserving FFmpeg `atempo` factor so a localized dub fits cleanly
 * inside the English-anchored chapter slot with zero cutoff and zero 25s dead-air lag.
 */
export function computeLocaleTempoRatio(
  rawVoDurSec: number,
  availableSpokenSec: number
): number {
  if (!Number.isFinite(rawVoDurSec) || rawVoDurSec <= 0 || availableSpokenSec <= 0.5) {
    return 1.0
  }
  if (rawVoDurSec <= availableSpokenSec) {
    return 1.0
  }
  return Math.min(1.65, Math.max(1.0, rawVoDurSec / availableSpokenSec))
}

/**
 * Pure deterministic timeline solver for YouTube Multi-Language Audio (MLA).
 *
 * Anchors every chapter tightly to the primary English narration plus a clean
 * `postNarrationLagSec` breather (default 5.0s) so viewers never sit through
 * long music tails after narration finishes, while preserving 0ms chapter drift
 * across all 7 MLA audio tracks via pitch-preserving tempo matching.
 */
export function buildUnifiedMlaTimeline(args: {
  chapters: readonly WalkthroughChapterSpec[]
  /** Decoded spoken VO duration per chapter -> per locale (seconds). */
  voDurationsByChapter: Record<string, Partial<Record<WalkthroughMlaLocaleId, number>>>
  /** Raw screen capture duration per chapter (seconds), if available. */
  rawVideoDurationsByChapter?: Record<string, number>
  /** Actual duration of rendered promo-master.mp4 (seconds). */
  promoMasterDurationSec: number
  leadInSec?: number
  /** Breathing lag after English narration finishes before transitioning to the next chapter. */
  postNarrationLagSec?: number
}): {
  slots: ChapterTimelineSlot[]
  totalDurationSec: number
} {
  const {
    chapters,
    voDurationsByChapter,
    rawVideoDurationsByChapter = {},
    promoMasterDurationSec,
    leadInSec = 0.5,
    postNarrationLagSec = 5.0,
  } = args

  const slots: ChapterTimelineSlot[] = []
  let cursor = 0

  for (const ch of chapters) {
    const chDurs = voDurationsByChapter[ch.id] ?? {}
    const enVoSec =
      typeof chDurs.en === 'number' && Number.isFinite(chDurs.en) && chDurs.en > 0
        ? chDurs.en
        : Object.values(chDurs).find((n): n is number => typeof n === 'number' && n > 0) ?? 20
    const rawVidSec = rawVideoDurationsByChapter[ch.id] ?? 0

    let promoSegmentSec = 0
    if (ch.kind === 'promo-tease') {
      promoSegmentSec = Math.min(ch.uncutPromoPreviewSec ?? 10, Math.max(4, promoMasterDurationSec))
    } else if (ch.kind === 'promo-finale') {
      promoSegmentSec = Math.max(8, promoMasterDurationSec)
    }

    const baseNarratedSec = enVoSec + leadInSec + postNarrationLagSec
    // Never let a raw capture extend more than 2s past the crisp 5s post-narration lag
    const narrationSegmentSec =
      ch.kind === 'screen-capture'
        ? Math.max(baseNarratedSec, Math.min(rawVidSec, baseNarratedSec + 2))
        : baseNarratedSec

    const durationSec = round2(promoSegmentSec + narrationSegmentSec)
    const voOffsetWithinChapterSec = round2(promoSegmentSec + leadInSec)

    slots.push({
      id: ch.id,
      order: ch.order,
      youtubeChapterTitle: ch.youtubeChapterTitle,
      kind: ch.kind,
      startSec: round2(cursor),
      endSec: round2(cursor + durationSec),
      durationSec,
      promoSegmentSec: round2(promoSegmentSec),
      narrationSegmentSec: round2(narrationSegmentSec),
      voOffsetWithinChapterSec,
    })

    cursor = round2(cursor + durationSec)
  }

  return {
    slots,
    totalDurationSec: round2(cursor),
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/** Format seconds into YouTube chapter timestamp (`0:00`, `10:24`, or `1:02:15`). */
export function formatYoutubeChapterTimestamp(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(sec / 3600)
  const mins = Math.floor((sec % 3600) / 60)
  const rem = sec % 60
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
  }
  return `${mins}:${String(rem).padStart(2, '0')}`
}

/** Format seconds into SRT cue timestamp (`HH:MM:SS,mmm`). */
export function formatSrtTimestamp(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds)
  const totalMs = Math.round(clamped * 1000)
  const hours = Math.floor(totalMs / 3_600_000)
  const mins = Math.floor((totalMs % 3_600_000) / 60_000)
  const secs = Math.floor((totalMs % 60_000) / 1000)
  const ms = totalMs % 1000
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`
}

/**
 * Split a chapter narration text into crisp subtitle chunks (1–2 readable lines per cue)
 * and distribute timings proportionally by character length across the spoken VO span.
 */
export function buildChapterSrtCues(args: {
  text: string
  voStartSec: number
  voDurationSec: number
  maxCharsPerCue?: number
}): Array<{ startSec: number; endSec: number; text: string }> {
  const { text, voStartSec, voDurationSec, maxCharsPerCue = 84 } = args
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean || voDurationSec <= 0.2) return []

  // Split by sentence punctuation across Latin, Devanagari (।), CJK (。！？), Arabic (؟), etc.
  const sentences = clean
    .split(/(?<=[.!?।。！？؟])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)

  const chunks: string[] = []
  for (const sentence of sentences) {
    if (sentence.length <= maxCharsPerCue) {
      chunks.push(sentence)
      continue
    }
    const words = sentence.split(/\s+/)
    if (words.length <= 1) {
      // CJK/Thai without spaces: slice cleanly by character count
      for (let i = 0; i < sentence.length; i += Math.floor(maxCharsPerCue * 0.55)) {
        chunks.push(sentence.slice(i, i + Math.floor(maxCharsPerCue * 0.55)))
      }
      continue
    }
    let current = ''
    for (const word of words) {
      if (!current) {
        current = word
      } else if (current.length + 1 + word.length <= maxCharsPerCue) {
        current += ` ${word}`
      } else {
        chunks.push(current)
        current = word
      }
    }
    if (current) chunks.push(current)
  }

  const totalWeight = chunks.reduce((sum, c) => sum + Math.max(8, c.length), 0)
  const cues: Array<{ startSec: number; endSec: number; text: string }> = []
  let cursor = voStartSec

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]
    const weight = Math.max(8, chunk.length)
    const span =
      i === chunks.length - 1
        ? Math.max(0.4, voStartSec + voDurationSec - cursor)
        : (weight / totalWeight) * voDurationSec
    const end = Math.min(voStartSec + voDurationSec, cursor + span)
    cues.push({
      startSec: round2(cursor),
      endSec: round2(Math.max(cursor + 0.35, end)),
      text: chunk,
    })
    cursor = end
  }

  return cues
}

/** Format seconds into WebVTT cue timestamp (`HH:MM:SS.mmm`). */
export function formatVttTimestamp(totalSeconds: number): string {
  return formatSrtTimestamp(totalSeconds).replace(',', '.')
}

/** Serialize an ordered list of cues into a valid UTF-8 SubRip (.srt) document. */
export function renderSrtDocument(
  cues: readonly { startSec: number; endSec: number; text: string }[]
): string {
  return (
    cues
      .map(
        (cue, idx) =>
          `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}\n${cue.text}\n`
      )
      .join('\n')
      .trim() + '\n'
  )
}

/** Serialize an ordered list of cues into a valid UTF-8 WebVTT (.vtt) document for HTML5 video. */
export function renderVttDocument(
  cues: readonly { startSec: number; endSec: number; text: string }[]
): string {
  const body = cues
    .map(
      (cue) =>
        `${formatVttTimestamp(cue.startSec)} --> ${formatVttTimestamp(cue.endSec)}\n${cue.text}\n`
    )
    .join('\n')
    .trim()
  return `WEBVTT\n\n${body}\n`
}

export const WALKTHROUGH_YOUTUBE_BASE_META = {
  title: 'SceneFlow AI Full Walkthrough: From Series Concept to Broadcast Promo Master',
  descriptionIntro:
    'Watch a complete end-to-end AI filmmaking workflow inside SceneFlow AI — taking a five-episode YouTube sci-fi thriller ("The Meridian Protocol") from a rough two-sentence concept through Series Room, Blueprint Room, the 5-stage Scene Pipeline (Prep, Sound, Visuals, Review, Deliver), and Promo Builder to a cloud-rendered 60-second Broadcast Promo Master.\n\nTry SceneFlow AI free: https://sceneflowai.studio\n\nIn this walkthrough we run straight through on first-take results to demonstrate every room, Director, and Agent — and explain how creators iterate on Audience Resonance (80+ Greenlight) and FlowDirector scores before shipping a real production.\n\nSwitch audio languages anytime using YouTube Multi-Language Audio (Gear icon -> Audio track): English, Español, Português, हिन्दी, 中文, العربية, ภาษาไทย.',
  tags: [
    'SceneFlow AI',
    'AI Filmmaking',
    'AI Video Production',
    'YouTube Series Workflow',
    'Story Consistency',
    'Visual Continuity',
    'AI Script Writing',
    'Promo Trailer AI',
    'Audience Resonance',
    'FlowDirector',
    'Multi-Language Video Dubbing',
    'AI Movie Trailer',
  ],
  categoryId: '28', // Science & Technology
} as const

export function buildYoutubeDescription(args: {
  intro: string
  slots: readonly ChapterTimelineSlot[]
  chapterTitleOverrides?: Record<string, string>
}): string {
  const { intro, slots, chapterTitleOverrides = {} } = args
  const chaptersBlock = slots
    .map((slot) => {
      const title = chapterTitleOverrides[slot.id] || slot.youtubeChapterTitle
      return `${formatYoutubeChapterTimestamp(slot.startSec)} ${title}`
    })
    .join('\n')

  return `${intro.trim()}\n\nCHAPTERS:\n${chaptersBlock}\n`
}

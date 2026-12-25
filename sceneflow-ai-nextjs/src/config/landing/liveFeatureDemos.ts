/**
 * Live In-App Walkthrough Demos for the Landing Page Features section (`#key-features`).
 *
 * Each chapter pairs:
 *  - An authentic, silent screen capture recorded directly inside SceneFlow Studio
 *  - An automated studio voiceover (Gemini TTS) + ducked background score produced by
 *    `scripts/produce-live-feature-demos.ts`
 *  - Timestamped proof cues that let visitors jump directly to live UI moments
 *
 * Public narration rule: keep copy grounded, verifiable, and free of third-party
 * model/vendor names so every claim is visible directly on screen.
 */

export type LiveFeatureDemoId =
  | 'series-bible'
  | 'blueprint-lock'
  | 'continuity-library'
  | 'beat-first-production'
  | 'clips-flowdirector'
  | 'mixer-screening'
  | 'producer-ops'
  | 'studio-academy'
  | 'global-localization'

export interface LiveDemoProofCue {
  /** Timestamp (in seconds) within the produced clip where this live UI moment occurs */
  atSec: number
  /** Short clickable chapter label shown below the player */
  label: string
  /** Exact on-screen action for the screen capture recording checklist */
  captureAction: string
  /** Concrete proof point shown to the landing page visitor */
  proofDetail: string
}

export interface LiveFeatureDemoChapter {
  id: LiveFeatureDemoId
  order: number
  roomLabel: string
  badge: string
  title: string
  subtitle: string
  /** Target recording duration in seconds (silent screen capture) */
  targetDurationSec: number
  /** Exact starting route/area inside the live app for recording */
  recordingStartPath: string
  /** Filename expected in `scripts/raw-feature-captures/` (any of .mov, .mp4, .webm) */
  rawCaptureStem: string
  /** Accent gradient matching the corresponding Studio Room */
  gradient: string
  /** Accent border/text tokens */
  accentClass: string
  /** Related capability icon key in KeyFeaturesSection for deep-linking */
  relatedFeatureIcon: string
  /** Full automated studio voiceover narration script */
  narrationScript: string
  /** Timestamped live UI proof beats */
  cues: readonly LiveDemoProofCue[]
}

export const LIVE_FEATURE_DEMOS: readonly LiveFeatureDemoChapter[] = [
  {
    id: 'series-bible',
    order: 1,
    roomLabel: 'Series Room',
    badge: 'Showrunner Bible',
    title: 'One Series Bible. Every Episode Locked.',
    subtitle:
      'Watch a multi-episode season share canonical cast, voice profiles, locations, and props—then launch any episode straight into Blueprint with one click.',
    targetDurationSec: 50,
    recordingStartPath: '/dashboard/series (open an active multi-episode series)',
    rawCaptureStem: 'series-bible',
    gradient: 'from-indigo-500 to-violet-600',
    accentClass: 'text-indigo-300 border-indigo-400/40 bg-indigo-500/15',
    relatedFeatureIcon: 'seriesReview',
    narrationScript:
      'Every multi-episode production in SceneFlow starts in the Series Room. Here is a live season slate with an overarching story bible, episode-by-episode arcs, and a shared Continuity Library. Open the bible and you see the exact cast portraits, assigned voices, recurring locations, and signature props that stay locked across the entire season. Run Series Audience Resonance to inspect retention and pacing scores before a single script is written—or open the Series Director to refine the tone across all episodes at once. When an episode is ready, one click launches it into the Blueprint Room with its synopsis, beats, and shared cast already wired in.',
    cues: [
      {
        atSec: 0,
        label: 'Live Season Slate & Overview',
        captureAction: 'Show the Series Room dashboard with season overview and episode cards; scroll slowly across episodes.',
        proofDetail: 'Structured multi-episode season arcs managed from one workspace.',
      },
      {
        atSec: 13,
        label: 'Shared Cast, Locations & Props Bible',
        captureAction: 'Switch to the Series Continuity / Bible tab showing locked cast portraits, voices, locations, and props.',
        proofDetail: 'Canonical characters, voices, sets, and props inherited automatically.',
      },
      {
        atSec: 27,
        label: 'Series Resonance & Director',
        captureAction: 'Open Audience Resonance scores briefly, then hover/open Series Director panel.',
        proofDetail: 'Score retention and direct multi-episode revisions before scripting.',
      },
      {
        atSec: 40,
        label: 'One-Click Episode Launch',
        captureAction: 'Click an episode card and hover/click "Start Episode" / "Open in Blueprint".',
        proofDetail: 'Zero re-entry: episode outline and locked cast transfer immediately.',
      },
    ],
  },
  {
    id: 'blueprint-lock',
    order: 2,
    roomLabel: 'Blueprint Room',
    badge: 'Story & Look Lock',
    title: 'Lock the Script Beats, Cast & Margin First.',
    subtitle:
      'See a live Film Treatment turn an idea into structured story beats, multi-age cast sheets, audience resonance diagnostics, and a one-click Production handoff.',
    targetDurationSec: 49,
    recordingStartPath: '/dashboard/studio/[projectId] (open a completed Blueprint)',
    rawCaptureStem: 'blueprint-lock',
    gradient: 'from-violet-500 to-fuchsia-600',
    accentClass: 'text-fuchsia-300 border-fuchsia-400/40 bg-fuchsia-500/15',
    relatedFeatureIcon: 'treatment',
    narrationScript:
      'Inside the Blueprint Room, SceneFlow turns a premise into a production-ready film treatment before you spend frame credits. Scroll the structured beat sheet—every act, turn, and duration is editable in plain language. Switch to Cast, Locations, and Props to lock exact physical appearances, wardrobe baselines, and global art style. On the right, Audience Resonance scores clarity, pacing, and emotional arc—surfacing actionable notes you choose whether to apply. Want a sharper midpoint or warmer tone? Open the Blueprint Director, review the exact diff, and when the story locks, send the entire package straight to the Production Stage.',
    cues: [
      {
        atSec: 0,
        label: 'Structured Treatment & Beat Sheet',
        captureAction: 'Scroll smoothly through the Film Treatment overview and act-by-act beat cards.',
        proofDetail: 'Complete beat sheet, logline, runtime estimate, and tone locked up front.',
      },
      {
        atSec: 14,
        label: 'Cast, Locations & Art Style Lock',
        captureAction: 'Click through the Cast / Locations / Props preview tabs and show the Global Art Style badge.',
        proofDetail: 'Visual style and character descriptions established before rendering.',
      },
      {
        atSec: 27,
        label: 'Audience Resonance & Blueprint Director',
        captureAction: 'Open Audience Resonance panel to show real scores/recommendations, then open Blueprint Director.',
        proofDetail: 'Director-controlled AI critiques with previewed surgical diffs.',
      },
      {
        atSec: 39,
        label: 'Production Stage Handoff',
        captureAction: 'Click "Go to Production Stage" (or show the transition into the Vision workflow).',
        proofDetail: 'Every beat, character, location, and prop carries straight into Production.',
      },
    ],
  },
  {
    id: 'continuity-library',
    order: 3,
    roomLabel: 'Production Stage',
    badge: 'Continuity Engine',
    title: 'Cast, Locations & Prop Variations—All Stoplight Verified.',
    subtitle:
      'See the real Continuity Library in action: green/amber/red readiness stoplights, connected Location Set Versions, chronological Prop Variations, and one-click Character Spelling Unification.',
    targetDurationSec: 68,
    recordingStartPath: '/dashboard/workflow/vision/[projectId] → open Continuity Library dialog',
    rawCaptureStem: 'continuity-library',
    gradient: 'from-emerald-500 to-teal-600',
    accentClass: 'text-emerald-300 border-emerald-400/40 bg-emerald-500/15',
    relatedFeatureIcon: 'continuity',
    narrationScript:
      'Continuity is where AI film tools usually fall apart—so SceneFlow puts an entire visual continuity engine front and center. Open the Continuity Library and every asset is tracked with live stoplight readiness: green when ready, amber when changed, red when missing. In Cast, identity portraits, assigned voices, and scene wardrobes stay linked—and if a script ever introduces spelling drift like Marcus versus Marcus Thorne, one click unifies every scene and dialogue line automatically. Switch to Locations to inspect connected set versions—from an intact room to a damaged aftermath—anchored step by step from the base still. Now open Props: collapsible scene-tagged cards track dimensions, stoplights, and chronological prop variations—like a compass intact in Scene One and cracked from Scene Three onward—so every downstream still and video clip stays physically consistent.',
    cues: [
      {
        atSec: 0,
        label: 'Cast Portraits, Wardrobes & Voices',
        captureAction: 'Open Continuity Library on the Cast tab; expand one character to show portrait, voice badge, and wardrobe.',
        proofDetail: 'Identity, voice, and scene-level wardrobe bound per character.',
      },
      {
        atSec: 17,
        label: 'One-Click Character Spelling Unifier',
        captureAction: 'Show/open "Unify character names" (if visible) or hover the Cast toolbar and Library Agent stoplight.',
        proofDetail: 'Detects and repairs character name drift across scenes, dialogue, and beats.',
      },
      {
        atSec: 32,
        label: 'Locations & Connected Set Versions',
        captureAction: 'Click Locations tab; show stoplight camera icons and expand a location with Set Versions (Base → Step 1).',
        proofDetail: 'Chronological set-state versions anchored directly to the base establishing shot.',
      },
      {
        atSec: 47,
        label: 'Props Tab, Scene Badges & Prop Variations',
        captureAction: 'Click Props tab; show Hide/Show list, stoplight cameras, expand a prop to show Scene badges, dimensions, and Prop Variations (+ Add variation).',
        proofDetail: 'Props track scene usage, physical scale, and lasting state changes across scenes.',
      },
    ],
  },
  {
    id: 'beat-first-production',
    order: 4,
    roomLabel: 'Production Stage',
    badge: 'Beat-First Directing',
    title: 'Direct Every Beat. Lock Every Keyframe.',
    subtitle:
      'Watch a real screenplay break into directed visual beats where cast, wardrobe, set version, and prop variation auto-bind into every keyframe—plus instant Animatic playback.',
    targetDurationSec: 57,
    recordingStartPath: '/dashboard/workflow/vision/[projectId] → Scene Script & Beat Storyboard',
    rawCaptureStem: 'beat-first-production',
    gradient: 'from-cyan-500 to-emerald-600',
    accentClass: 'text-cyan-300 border-cyan-400/40 bg-cyan-500/15',
    relatedFeatureIcon: 'directShot',
    narrationScript:
      'On the Production Stage, your script is organized scene by scene and beat by beat. Open any scene to inspect the screenplay alongside its beat breakdown—every shot carries camera framing, blocking, lighting, and dialogue timing. Click Direct Shot and you see exactly which continuity references are bound to that frame: the characters in shot, their active wardrobe, the active location state, and the exact prop variation for that moment in the story. Edit any framing note or click to generate a high-resolution start and end keyframe anchored to those locked assets. Once keyframes land, press play on the Animatic to preview your cut with synchronized dialogue, SFX, and score before rendering video.',
    cues: [
      {
        atSec: 0,
        label: 'Live Screenplay & Beat Breakdown',
        captureAction: 'Show an expanded Scene in the Production Stage with screenplay text and beat storyboard cards.',
        proofDetail: 'Every scene decomposes cleanly into directed, reorderable visual beats.',
      },
      {
        atSec: 15,
        label: 'Direct Shot & Auto-Bound References',
        captureAction: 'Open Direct Shot on a beat; highlight the auto-bound cast, wardrobe, location, and prop chips.',
        proofDetail: 'Explicit visual proof of which locked references feed every frame.',
      },
      {
        atSec: 32,
        label: 'Keyframe Stills Generation & Inspection',
        captureAction: 'Show a crisp generated beat Start/End keyframe pair (click fullscreen or toggle Start/End).',
        proofDetail: 'Start and end keyframes preserve faces, outfits, sets, and props.',
      },
      {
        atSec: 45,
        label: 'Instant Narrated Animatic Preview',
        captureAction: 'Click Play on the Scene Animatic / Storyboard preview for 8–10 seconds of live playback.',
        proofDetail: 'Verify pacing, dialogue timing, and framing before spending video credits.',
      },
    ],
  },
  {
    id: 'clips-flowdirector',
    order: 5,
    roomLabel: 'Production Stage',
    badge: 'Video & Quality Control',
    title: 'Clip Director, Draft-to-4K Clips & FlowDirector Review.',
    subtitle:
      'Draft motion fast at 360p/720p, direct targeted in-place revisions with Clip Director, upscale approved hero takes to 4K, run Production Agent batches, and audit continuity with FlowDirector.',
    targetDurationSec: 50,
    recordingStartPath: '/dashboard/workflow/vision/[projectId] → Scene with rendered video clips',
    rawCaptureStem: 'clips-flowdirector',
    gradient: 'from-teal-500 to-sky-600',
    accentClass: 'text-sky-300 border-sky-400/40 bg-sky-500/15',
    relatedFeatureIcon: 'clipsWorkbench',
    narrationScript:
      'When your keyframes look right, SceneFlow turns them into reference-locked motion clips right inside the same beat timeline. Watch the rendered clip play back directly in the card—keeping the exact character likeness, wardrobe, and set architecture from your keyframes. Need an alternate performance or camera move? Generate an additional take and switch between takes without losing your previous render. For full scenes, the Production Agent coordinates audio, stills, and video automatically with adaptive rate-limit pacing so large batches finish cleanly. Before moving to final mix, FlowDirector reviews the cut for visual continuity and pacing anomalies—giving you studio-grade quality control on every scene.',
    cues: [
      {
        atSec: 0,
        label: 'Play Rendered Beat Video Clip',
        captureAction: 'Play a rendered video clip directly inside a beat card (or expanded clip preview) for 10 seconds.',
        proofDetail: 'Real motion video generated directly from locked beat keyframes.',
      },
      {
        atSec: 15,
        label: 'Multi-Take Selector & Comparison',
        captureAction: 'Show the Take selector pills (Take 1 / Take 2) or clip controls and switch takes.',
        proofDetail: 'Non-destructive multi-take workflow inside every single shot.',
      },
      {
        atSec: 27,
        label: 'Production Agent & Live Progress Dock',
        captureAction: 'Open the Production Agent modal (or show the Agent Run Dock) with scene audio/stills/video pipeline status.',
        proofDetail: 'Automated end-to-end scene orchestration with live per-item tracking.',
      },
      {
        atSec: 39,
        label: 'FlowDirector Continuity Audit',
        captureAction: 'Open FlowDirector / Scene Review panel showing continuity & pacing feedback.',
        proofDetail: 'Automated AI script supervisor catches continuity drift before export.',
      },
    ],
  },
  {
    id: 'mixer-screening',
    order: 6,
    roomLabel: 'Screening Room',
    badge: 'Mix, Dub & Premiere',
    title: 'Broadcast Mix, 70+ Languages & Zero-Login Screening.',
    subtitle:
      'See the multi-track audio mixer, instant multilingual stream generation, and a real shareable Screening Room player with timestamped stakeholder feedback.',
    targetDurationSec: 56,
    recordingStartPath: '/dashboard/workflow/vision/[projectId] → Audio Mixer / Language Streams → Screening Room',
    rawCaptureStem: 'mixer-screening',
    gradient: 'from-amber-500 to-orange-600',
    accentClass: 'text-amber-300 border-amber-400/40 bg-amber-500/15',
    relatedFeatureIcon: 'screeningPlayer',
    narrationScript:
      'Finally, SceneFlow finishes your film from mix to premiere in one workspace. Open the Broadcast Mixer to balance dialogue, narration, sound effects, and underscore on separate tracks with instant playback. Need global reach? Generate dubbed language streams—translating dialogue, voice performances, and subtitles across more than seventy languages while preserving your scene timing. When your cut is locked, publish straight to the Screening Room. Clients, executives, or collaborators open a clean, zero-login screening link on any device, switch audio languages on the fly, and leave frame-accurate review notes—or export your final master ready for YouTube, festivals, and broadcast.',
    cues: [
      {
        atSec: 0,
        label: 'Multi-Track Audio Mixer',
        captureAction: 'Open the Audio Mixer / Timeline showing Dialogue, SFX, Narration, and Music tracks; nudge a track slider or play.',
        proofDetail: 'Real multi-track mixing with stem-level volume and timing control.',
      },
      {
        atSec: 15,
        label: 'Multilingual Dubbing & Streams',
        captureAction: 'Open Language Streams selector showing multiple active languages/dubs.',
        proofDetail: 'Generate and manage synchronized dubbed streams across 70+ languages.',
      },
      {
        atSec: 31,
        label: 'Zero-Login Screening Room Player',
        captureAction: 'Open the Screening Room player (or share link preview) and play the assembled cut for 10 seconds.',
        proofDetail: 'Instant cinema-grade playback with language switching and zero login friction.',
      },
      {
        atSec: 44,
        label: 'Stakeholder Notes & Master Export',
        captureAction: 'Show the Review/Notes drawer or Export / Publish controls.',
        proofDetail: 'Collect timestamped approvals and ship finished masters directly.',
      },
    ],
  },
  {
    id: 'producer-ops',
    order: 7,
    roomLabel: 'Producer & Client Ops',
    badge: 'White-Label Agency OS',
    title: 'White-Label Producer Hub, Team Seats & Client Ops CRM.',
    subtitle:
      'See how studios and Video Service Providers operate 20+ client orders under their own brand—with Team RBAC, 14-language Locale Routing, Quarantine Promotion, and Clients & Agency Ops.',
    targetDurationSec: 55,
    recordingStartPath: '/dashboard/producer → then /dashboard/clients',
    rawCaptureStem: 'producer-ops',
    gradient: 'from-cyan-500 to-indigo-600',
    accentClass: 'text-cyan-300 border-cyan-400/40 bg-cyan-500/15',
    relatedFeatureIcon: 'producerStudio',
    narrationScript:
      'For agencies and video service providers, SceneFlow includes a complete operational command center right inside the Studio Sidebar. Open Producer and Team to configure your white-label brand identity, preview your client portal header, and lock your Commercial Producer Addendum. In Team and Seats, invite Workspace Admins, Project Managers with hard monthly credit caps, and zero-credit QA Reviewers—delegating individual projects or entire multi-episode series and auto-routing client intakes across fourteen languages. Switch to Continuity and Quarantine to review EXIF-stripped client photo uploads and promote verified references in one click. Then jump into Clients and Agency Ops to monitor your Client CRM, Kanban SLA alerts, Blueprint conversion funnel, PM margin scorecard, and one-click vault draft cleanup.',
    cues: [
      {
        atSec: 0,
        label: 'Producer & Team Studio Telemetry',
        captureAction: 'Open /dashboard/producer showing the Studio Telemetry Strip and folder tabs.',
        proofDetail: 'Production-stage operational console for white-label studios and teams.',
      },
      {
        atSec: 13,
        label: 'Team RBAC, Series Delegation & Locale Routing',
        captureAction: 'Show the Team & Seats tab: active roster, role selector, project/series delegation pills, and Locale Auto-Routing.',
        proofDetail: 'Granular seat governance with monthly credit caps and 14-language PM routing.',
      },
      {
        atSec: 28,
        label: 'Client Intake & Quarantine Vault',
        captureAction: 'Click Client Intake tab briefly, then Continuity & Quarantine showing EXIF-stripped staging review.',
        proofDetail: 'Zero-login branded client links with isolated quarantine and 1-click promote.',
      },
      {
        atSec: 41,
        label: 'Clients & Agency Ops Command Center',
        captureAction: 'Click "Clients & Agency Ops" to open /dashboard/clients showing Client CRM, Funnel, PM Scorecard, and Storage Hygiene.',
        proofDetail: 'Live CRM, SLA tracking, margin scorecards, and 1-click Vault draft purge.',
      },
    ],
  },
  {
    id: 'studio-academy',
    order: 8,
    roomLabel: 'Studio Academy',
    badge: 'Intelligent Chat · Visual Maps · Playbooks',
    title: 'SceneFlow Studio Academy: Intelligent Chat, Visual Screen Maps & Playbooks.',
    subtitle:
      'See how solo creators and white-label agency PMs ramp up on Day 1—asking the Intelligent Chat Assistant anything from how-to steps to production strategy, exploring Visual Screen Maps and 6 interactive tutorials, launching VSP playbooks, and modeling budgets in the Unified Credit Calculator.',
    targetDurationSec: 45,
    recordingStartPath: '/dashboard/help → then press ? inside any Studio room',
    rawCaptureStem: 'studio-academy',
    gradient: 'from-teal-500 to-emerald-600',
    accentClass: 'text-teal-300 border-teal-400/40 bg-teal-500/15',
    relatedFeatureIcon: 'studioAcademy',
    narrationScript:
      'Great production software should never leave you staring at a blank workspace or guessing your next creative move. SceneFlow Studio Academy brings everything into one clean five-tab hub—plus contextual help inside every room. Ask the Intelligent Chat Assistant any platform or production question—from quick how-to steps to pacing, hybrid budgeting, and agency strategy—or search thirteen reference guides instantly. Press question mark on any screen to open a Visual Screen Map with seven-language room video tours and a sixty-second workflow checklist. Work through six interactive tutorials covering Smart 4K Express, White-Label Agency Ops, and 360-degree Property Tours, launch Creator and VSP Playbooks directly into Studio tools, and model exact compute and profit margins inside the Unified Credit Calculator.',
    cues: [
      {
        atSec: 0,
        label: 'Intelligent Chat Assistant & Instant Guides',
        captureAction: 'Open /dashboard/help (Studio Academy) and ask the Intelligent Chat Assistant any how-to or production strategy question.',
        proofDetail: 'Grounded multi-turn answers across workflows, production strategy, VSP tools, plans, and 13 guides.',
      },
      {
        atSec: 12,
        label: 'Visual Screen Maps & Press ? Room Help',
        captureAction: 'Explore Visual Screen Maps by workflow group or press ? inside any Studio room to open contextual help.',
        proofDetail: 'Numbered control pins, 7-language room video tours, and 60-second checklists.',
      },
      {
        atSec: 24,
        label: '6 Interactive Tutorials (Smart 4K, VSP & 360°)',
        captureAction: 'Browse the 6 hands-on Academy tutorials covering First Film, Continuity, Smart 4K, Series, VSP Ops, and 360° Tours.',
        proofDetail: 'Updated interactive curriculum for creators, showrunners, and newly onboarded PMs.',
      },
      {
        atSec: 35,
        label: 'Creator/VSP Playbooks & Credit Calculator',
        captureAction: 'Launch a Creator or White-Label VSP Playbook into Studio tools or prefill the Unified Credit & 360° Tour Calculator.',
        proofDetail: 'Role-based playbooks wired straight to VSP management consoles and live margin math.',
      },
    ],
  },
  {
    id: 'global-localization',
    order: 9,
    roomLabel: 'Global Studio',
    badge: '14-Language UI · 70+ Dubs',
    title: '14-Language Native Studio UI & 70+ Language Audio Dubs.',
    subtitle:
      'Watch the entire SceneFlow Studio workspace switch instantaneously across 14 native interface languages—including full RTL Arabic—while keeping your story language and multi-language audio dubs cleanly separated.',
    targetDurationSec: 52,
    recordingStartPath: 'Studio Header Locale Switcher → Language Settings & Multi-Language Dubs',
    rawCaptureStem: 'global-localization',
    gradient: 'from-sky-500 to-indigo-600',
    accentClass: 'text-sky-300 border-sky-400/40 bg-sky-500/15',
    relatedFeatureIcon: 'multilanguageUi',
    narrationScript:
      'Filmmaking and client studios operate across borders—so SceneFlow is natively localized from top to bottom. Click the language selector in the studio header and the entire workspace translates instantaneously across fourteen native languages, including Spanish, Japanese, Thai, Hindi, French, German, and full right-to-left Arabic—complete with localized navigation, tooltips, and production controls. Best of all, your interface language stays completely independent from your story language. A Tokyo or Madrid producer can direct in their native studio UI while generating scripts, character voiceovers, and synchronized audio dubs across more than seventy languages—then let global clients switch dubbed tracks live inside the Screening Room.',
    cues: [
      {
        atSec: 0,
        label: '14-Language Studio Header Switcher',
        captureAction: 'Open the top-bar Interface Language picker inside Studio showing all 14 native languages.',
        proofDetail: 'Instant one-click localization across 14 studio UI languages worldwide.',
      },
      {
        atSec: 13,
        label: 'Live UI Translation & RTL Mirroring',
        captureAction: 'Switch live across Spanish, Japanese, and full right-to-left Arabic (then return to English) showing real-time UI & layout adaptation.',
        proofDetail: 'True native localization with full RTL layout mirroring—zero reload lag.',
      },
      {
        atSec: 28,
        label: 'UI Language vs. Story Language Separation',
        captureAction: 'Show Language Settings / Story Locale control proving workspace UI and script language operate independently.',
        proofDetail: 'Global teams work in their own language while authoring films in any target language.',
      },
      {
        atSec: 40,
        label: 'Multiple Synchronized Audio Dubs (70+ Languages)',
        captureAction: 'Open Language Streams / Audio Dubs switcher showing multiple active dubbed voice tracks ready for Screening Room playback.',
        proofDetail: 'One production ships dozens of voice-matched dubbed streams simultaneously.',
      },
    ],
  },
] as const

export const LIVE_DEMO_DUB_LOCALE_IDS = [
  'en',
  'es',
  'pt',
  'hi',
  'zh',
  'ar',
  'th',
] as const

export type LiveDemoDubLocaleId = (typeof LIVE_DEMO_DUB_LOCALE_IDS)[number]

/** Cache-bust version for mastered live walkthrough MP4/WebM and localized audio mixes. */
export const LIVE_FEATURE_DEMO_MEDIA_VERSION = '20261207b'

export function isLiveDemoDubLocale(locale: string | undefined | null): locale is LiveDemoDubLocaleId {
  if (!locale) return false
  const base = locale.toLowerCase().split('-')[0]
  return (LIVE_DEMO_DUB_LOCALE_IDS as readonly string[]).includes(base)
}

export function resolveLiveDemoDubLocale(locale: string | undefined | null): LiveDemoDubLocaleId {
  if (!locale) return 'en'
  const base = locale.toLowerCase().split('-')[0]
  return isLiveDemoDubLocale(base) ? base : 'en'
}

export function getLiveDemoMp4Path(id: LiveFeatureDemoId): string {
  return `/landing/live-demos/${id}.mp4?v=${LIVE_FEATURE_DEMO_MEDIA_VERSION}`
}

export function getLiveDemoWebmPath(id: LiveFeatureDemoId): string {
  return `/landing/live-demos/${id}.webm?v=${LIVE_FEATURE_DEMO_MEDIA_VERSION}`
}

export function getLiveDemoPosterPath(id: LiveFeatureDemoId): string {
  return `/landing/live-demos/${id}-poster.webp?v=${LIVE_FEATURE_DEMO_MEDIA_VERSION}`
}

export function getLiveDemoAudioMixPath(id: LiveFeatureDemoId): string {
  return `/landing/live-demos/audio/${id}-mix.mp3?v=${LIVE_FEATURE_DEMO_MEDIA_VERSION}`
}

export function getLiveDemoLocalizedAudioMixPath(
  id: LiveFeatureDemoId,
  locale: LiveDemoDubLocaleId
): string {
  if (locale === 'en') {
    return getLiveDemoAudioMixPath(id)
  }
  return `/landing/live-demos/audio/${id}-${locale}-mix.mp3?v=${LIVE_FEATURE_DEMO_MEDIA_VERSION}`
}

export function getLiveDemoVoiceoverPath(id: LiveFeatureDemoId): string {
  return `/landing/live-demos/audio/${id}-vo.mp3?v=${LIVE_FEATURE_DEMO_MEDIA_VERSION}`
}

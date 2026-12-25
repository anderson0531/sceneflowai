/**
 * SceneFlow AI Studio — Unified Help Academy, Interactive Tutorial & Contextual Room Help Configuration
 *
 * Powers:
 * 1. Global Contextual Help & Studio Coach Drawer (`JitHelpDrawer`)
 * 2. Interactive Annotated Studio Screenshot Viewer (`AnnotatedStudioScreenshot`)
 * 3. SceneFlow Studio Academy (`/dashboard/help`)
 */

import { TIER_CATALOG, type BillingTierName } from '@/lib/billing/tierCatalog'
import {
  ADDON_CREDIT_SHELF_LIFE_DAYS,
  EXPLORER_CREDIT_SHELF_LIFE_DAYS,
} from '@/lib/credits/creditLots'
import type {
  ShotPacingPresetId,
  UnifiedPipelineMode,
} from '@/lib/credits/unifiedBudgetEngine'
import type { TourPricingPresetId } from '@/lib/propertyTours/tourPricingCalculator'
import type { FeatureRoomId } from '@/config/landing/featureRoomMedia'

export type JitContextId =
  | 'dashboard'
  | 'series'
  | 'blueprint'
  | 'production'
  | 'final-cut'
  | 'premiere'
  | 'agency-ops'
  | 'producer'
  | 'property-tours'
  | 'billing'

export const SCREEN_MAP_GROUPS: ReadonlyArray<{
  id: 'studio' | 'vsp' | 'account'
  label: string
  contextIds: readonly JitContextId[]
}> = [
  {
    id: 'studio',
    label: 'Core Studio Workflow',
    contextIds: ['dashboard', 'series', 'blueprint', 'production', 'final-cut', 'premiere'],
  },
  {
    id: 'vsp',
    label: 'White-Label VSP & Tours',
    contextIds: ['producer', 'agency-ops', 'property-tours'],
  },
  {
    id: 'account',
    label: 'Plans, Credits & BYOK',
    contextIds: ['billing'],
  },
]

/** Maps studio JIT contexts to their 7-language narrated overview video room ID. */
export const JIT_CONTEXT_TO_FEATURE_ROOM: Partial<Record<JitContextId, FeatureRoomId>> = {
  series: 'series-desk',
  blueprint: 'blueprint-board',
  production: 'production-stage',
  'final-cut': 'screening-room',
  premiere: 'screening-room',
}

export interface ScreenshotHotspot {
  id: string
  number: number
  /** Percentage from left (0-100) for the numbered pin */
  x: number
  /** Percentage from top (0-100) for the numbered pin */
  y: number
  /** Spotlight rectangle (in % of 1200x675 canvas) */
  spotlight: {
    left: number
    top: number
    width: number
    height: number
  }
  label: string
  locationTag: string
  summary: string
  proTip?: string
  creditNote?: string
  actionLabel?: string
  actionEvent?: string
  actionHref?: string
}

export interface JitQuickStep {
  id: string
  stepNumber: number
  title: string
  description: string
  creditBadge?: string
  actionLabel?: string
  /** Dispatches `window.dispatchEvent(new CustomEvent(actionEvent))` */
  actionEvent?: string
  /** Navigates to URL if provided */
  actionHref?: string
}

export interface JitTroubleshootingItem {
  question: string
  answer: string
  fixActionLabel?: string
  fixActionEvent?: string
  fixActionHref?: string
}

export interface JitContextGuide {
  id: JitContextId
  title: string
  shortTitle: string
  subtitle: string
  badge: string
  estimatedTime: string
  screenshotSrc: string
  screenshotAlt: string
  summary: string
  hotspots: ScreenshotHotspot[]
  quickSteps: JitQuickStep[]
  creditGuardrail: {
    title: string
    typicalCost: string
    proSavingsRule: string
  }
  troubleshooting: JitTroubleshootingItem[]
}

export interface InteractiveTutorialStep {
  id: string
  stepNumber: number
  title: string
  duration: string
  contextId: JitContextId
  screenshotSrc: string
  focusHotspotNumber: number
  objective: string
  instructions: string[]
  keyTakeaway: string
  tryActionLabel: string
  tryActionEvent?: string
  tryActionHref?: string
}

export interface InteractiveTutorialCourse {
  id: string
  title: string
  subtitle: string
  level: 'Beginner' | 'Essential' | 'Pro Strategy' | 'Showrunner' | 'Agency Scale'
  totalDuration: string
  badgeColor: 'cyan' | 'purple' | 'emerald' | 'amber'
  outcome: string
  steps: InteractiveTutorialStep[]
}

export interface PlaybookCalculatorPreset {
  mode: 'production' | 'property-tour'
  durationMinutes?: number
  pipeline?: UnifiedPipelineMode
  pacingPreset?: ShotPacingPresetId
  languages?: number
  tierName?: BillingTierName
  byok?: boolean
  clientRetailUsd?: number
  includedRevisions?: number
  tourPresetId?: TourPricingPresetId
}

export interface CreatorPlaybook {
  id: string
  track: 'creator' | 'vsp'
  persona: string
  tagline: string
  recommendedPlan: string
  recommendedPlanHref: string
  launchHref: string
  launchLabel: string
  iconName: 'BookOpen' | 'Film' | 'Layers' | 'Building2' | 'Compass'
  workflowSummary: string
  managementTools?: Array<{
    label: string
    href: string
  }>
  calculatorPreset: PlaybookCalculatorPreset
  milestones: {
    phase: string
    action: string
    creditTip: string
  }[]
}

export interface AcademyUnifiedPreset {
  id: string
  label: string
  track: 'creator' | 'vsp'
  runtimeLabel: string
  durationMinutes: number
  pipeline: UnifiedPipelineMode
  pacingPreset: ShotPacingPresetId
  languages: number
  tierName: BillingTierName
  clientRetailUsd?: number
  includedRevisions?: number
  description: string
}

export interface CreditEstimatorPreset {
  id: string
  label: string
  runtimeLabel: string
  sceneCount: number
  keyframePairsPerScene: number
  videoClipsPerScene: number
  languagesCount: number
  description: string
}

export interface HelpKnowledgeArticle {
  id: string
  category: JitContextId
  title: string
  summary: string
  readTime: string
  tags: string[]
  bullets: string[]
  proTip: string
}

// =============================================================================
// 1. ROUTE-AWARE JUST-IN-TIME (JIT) CONTEXT GUIDES
// =============================================================================

export const JIT_CONTEXT_GUIDES: Record<JitContextId, JitContextGuide> = {
  dashboard: {
    id: 'dashboard',
    title: 'Command Center & Project Launchpad',
    shortTitle: 'Dashboard',
    subtitle: 'Choose between a standalone Film Blueprint or a multi-episode Series Story Bible.',
    badge: 'Stage 0 • Launchpad',
    estimatedTime: '1 min setup',
    screenshotSrc: '/images/help/dashboard-command-screenshot.svg',
    screenshotAlt: 'SceneFlow Studio Command Center Dashboard with Start Project, Series Room, and Active Productions',
    summary:
      'The Command Center is where you start new films, manage multi-episode Series Bibles, monitor your credit vault, and resume in-flight productions.',
    hotspots: [
      {
        id: 'dash-start-project',
        number: 1,
        x: 32,
        y: 32,
        spotlight: { left: 22.5, top: 28.5, width: 18.5, height: 8.5 },
        label: 'Start New Film Project',
        locationTag: 'Hero Launchpad • Primary CTA',
        summary:
          'Launches the Blueprint Room where you can type a 1-sentence concept, paste a chapter from your book, or import a full screenplay.',
        proTip: 'You only need a rough idea to start—SceneFlow expands it into a 3-act film treatment automatically.',
        creditNote: '~25 credits for full treatment',
        actionLabel: 'Start New Project',
        actionHref: '/dashboard/studio/new-project',
      },
      {
        id: 'dash-series-studio',
        number: 2,
        x: 51,
        y: 32,
        spotlight: { left: 41.5, top: 28.5, width: 18.5, height: 8.5 },
        label: 'Open Series Room',
        locationTag: 'Hero Launchpad • Secondary CTA',
        summary:
          'Building a multi-episode story or chapter-by-chapter book adaptation? Start in Series Room so all episodes share one locked cast and location bible.',
        proTip: 'Creating a Series Bible first prevents you from having to recreate characters in Episode 2, 3, and beyond.',
        actionLabel: 'Open Series Room',
        actionHref: '/dashboard/series',
      },
      {
        id: 'dash-credits-badge',
        number: 3,
        x: 84,
        y: 4,
        spotlight: { left: 77.5, top: 1, width: 12, height: 5.5 },
        label: 'Live Credit Vault Meter',
        locationTag: 'Top Global Header',
        summary:
          'Displays your combined Monthly Subscription + Top-Up Vault balance. Credits expiring soonest are always spent first (FEFO)—typically your monthly subscription allotment, or an older pack nearing expiry so you never waste expiring credits.',
        proTip: 'Click the credit badge anytime to inspect per-feature usage or top up credits without leaving your workflow.',
        actionLabel: 'View Plans & Credits',
        actionHref: '/dashboard/settings/billing',
      },
      {
        id: 'dash-resume-card',
        number: 4,
        x: 38,
        y: 66,
        spotlight: { left: 20.5, top: 47, width: 38, height: 48 },
        label: 'Active Project Cards',
        locationTag: 'Recent Productions Grid',
        summary:
          'Each card shows the current workflow phase, Audience Resonance score, and scene count so you can jump straight back into production.',
        proTip: 'Duplicate a project before making radical experimental cuts if you want to compare two versions.',
        actionLabel: 'Browse All Projects',
        actionHref: '/dashboard/projects',
      },
    ],
    quickSteps: [
      {
        id: 'dash-step-1',
        stepNumber: 1,
        title: 'Pick Standalone Film vs. Multi-Episode Series',
        description:
          'Creating one standalone short film or trailer? Click "Start Project". Adapting multiple chapters or episodes? Start in "Series Room".',
        creditBadge: 'Free to browse',
        actionLabel: 'Start Standalone Film',
        actionHref: '/dashboard/studio/new-project',
      },
      {
        id: 'dash-step-2',
        stepNumber: 2,
        title: 'Take the 10-Minute Interactive Tour',
        description:
          'New to AI filmmaking? Run the interactive walkthrough to see how Blueprint, Continuity Vault, and Animatics fit together.',
        creditBadge: '0 credits',
        actionLabel: 'Open Interactive Academy',
        actionHref: '/dashboard/help?tab=tutorials',
      },
      {
        id: 'dash-step-3',
        stepNumber: 3,
        title: 'Verify Your Credit & BYOK Setup',
        description:
          'Check your available credits in Billing, or connect your optional Google Vertex AI key in Settings → BYOK Settings.',
        actionLabel: 'Open Billing & Credits',
        actionHref: '/dashboard/settings/billing',
      },
    ],
    creditGuardrail: {
      title: 'Start Small, Scale Smoothly',
      typicalCost: '25–45 credits to develop & greenlight a full story Blueprint',
      proSavingsRule:
        'Spend your first 5% of credits in the Blueprint Room perfecting the script before generating images or video.',
    },
    troubleshooting: [
      {
        question: 'Should I start in "Start Project" or "Series Room"?',
        answer:
          'If your story is a single self-contained video (under 15 minutes), use Start Project. If your characters will return across multiple chapters or episodes, start in Series Room so their faces and voices stay locked across episodes.',
        fixActionLabel: 'Go to Series Room',
        fixActionHref: '/dashboard/series',
      },
      {
        question: 'Why does the app ask for an active subscription on studio routes?',
        answer:
          'SceneFlow provisions dedicated cloud GPU pipelines for image, video, and voice synthesis plus Continuity Vault storage per subscriber. You can start with the $9 Explorer trial or any monthly plan.',
        fixActionLabel: 'View Plans & Explorer ($9)',
        fixActionHref: '/dashboard/settings/billing',
      },
    ],
  },

  series: {
    id: 'series',
    title: 'Series Room & Shared Story Bible',
    shortTitle: 'Series Room',
    subtitle: 'Build multi-episode shows or chapter-by-chapter adaptations with one shared cast & location vault.',
    badge: 'Series Architecture',
    estimatedTime: '3–5 mins',
    screenshotSrc: '/images/help/series-studio-screenshot.svg',
    screenshotAlt: 'Series Room showing shared Season Story Bible, locked cast, locations, and Episode Pipeline',
    summary:
      'Series Room lets you define your show universe once—protagonists, antagonists, voices, locations, and visual aesthetic—and automatically injects that Continuity Vault into every episode you generate.',
    hotspots: [
      {
        id: 'series-bible-header',
        number: 1,
        x: 34,
        y: 18,
        spotlight: { left: 2, top: 10.5, width: 96, height: 23.5 },
        label: 'Shared Story Bible & Continuity Vault',
        locationTag: 'Top Series Banner',
        summary:
          'Stores canonical character portraits, wardrobe descriptions, neural voice assignments, and master locations for the entire season.',
        proTip: 'Lock your main cast portraits in the Series Bible before launching Episode 2 so every episode shares identical character DNA.',
      },
      {
        id: 'series-cast-pills',
        number: 2,
        x: 15,
        y: 28,
        spotlight: { left: 3.5, top: 24, width: 43, height: 7.5 },
        label: 'Canonical Cast & Master Locations',
        locationTag: 'Bible Asset Pills',
        summary:
          'Every character and location approved here is automatically synced into each episode project without re-prompting.',
        proTip: 'Include specific lens and lighting notes in your Series Aesthetic so Episode 1 and Episode 10 look like the same film.',
      },
      {
        id: 'series-ep-cards',
        number: 3,
        x: 50,
        y: 62,
        spotlight: { left: 34.5, top: 41, width: 31, height: 55 },
        label: 'Episode Production Pipeline Cards',
        locationTag: 'Episode Grid',
        summary:
          'Track each episode from Outline → Blueprint Room → Production Stage → Completed Master. Click any episode card to open its studio workspace.',
        proTip: 'Produce Episode 1 all the way through Animatic first to validate your show pacing before batch-producing Episodes 2–5.',
      },
      {
        id: 'series-generate-next',
        number: 4,
        x: 88,
        y: 4,
        spotlight: { left: 80, top: 1.5, width: 18, height: 5.5 },
        label: 'Generate Next Episode Blueprint',
        locationTag: 'Top Right Action',
        summary:
          'Spins up the next episode project pre-populated with your Series Bible characters, locations, and story arc continuity.',
        creditNote: '~25 credits per episode blueprint',
      },
    ],
    quickSteps: [
      {
        id: 'series-step-1',
        stepNumber: 1,
        title: 'Create or Select Your Series Bible',
        description:
          'Enter your series logline, genre, and target episode count to generate a multi-episode story arc and shared cast.',
        creditBadge: '~30 credits',
        actionLabel: 'Browse Series Room',
        actionHref: '/dashboard/series',
      },
      {
        id: 'series-step-2',
        stepNumber: 2,
        title: 'Lock Recurring Characters & Locations',
        description:
          'Approve the reference portraits and voice assignments in the Series Bible so every episode inherits them automatically.',
        creditBadge: '10–15 cr / portrait',
      },
      {
        id: 'series-step-3',
        stepNumber: 3,
        title: 'Launch Episode 1 into Blueprint Room',
        description:
          'Click "Launch Episode Blueprint" on Episode 1 to refine its 3-act treatment and start Production Stage.',
      },
    ],
    creditGuardrail: {
      title: 'Zero Duplicate Asset Cost Across Episodes',
      typicalCost: 'Define cast once; reuse across 10–40 episodes for 0 extra character credits',
      proSavingsRule:
        'Never recreate recurring characters inside individual episodes—always add them to the Series Bible so they sync free of charge.',
    },
    troubleshooting: [
      {
        question: 'What if a character changes wardrobe in Episode 4?',
        answer:
          'You can add wardrobe outfits to the character inside Production Stage while keeping their core facial reference portrait and voice locked.',
      },
      {
        question: 'Can I adapt a book chapter-by-chapter in Series Room?',
        answer:
          'Yes! Treat each chapter as an Episode in Series Room. Your book characters and world locations stay locked while you produce one chapter at a time.',
      },
    ],
  },

  blueprint: {
    id: 'blueprint',
    title: 'The Blueprint Room & Audience Resonance™',
    shortTitle: 'Blueprint Room',
    subtitle: 'Transform your raw concept into a greenlit, 80+ Resonance film treatment before spending production credits.',
    badge: 'Phase 1 • Blueprint',
    estimatedTime: '3–5 mins',
    screenshotSrc: '/images/help/blueprint-room-screenshot.svg',
    screenshotAlt: 'SceneFlow Blueprint Room showing Concept Input, Hero Key Art, 3-Act Story Beats, and 86/100 Audience Resonance Score',
    summary:
      'The Blueprint Room is your AI Writer’s Room and Executive Producer. Generate your film treatment, inspect act-by-act story beats, and use Audience Resonance™ to fix pacing or character flaws while changes cost pennies.',
    hotspots: [
      {
        id: 'bp-concept-bar',
        number: 1,
        x: 48,
        y: 15,
        spotlight: { left: 21, top: 10, width: 48.5, height: 9.5 },
        label: 'Concept Prompt & Script Input',
        locationTag: 'Top Center Input',
        summary:
          'Enter a 1-sentence logline, a detailed synopsis, or paste an existing script/chapter. Click Regenerate to explore alternative narrative takes.',
        proTip: 'Include genre, protagonist flaw, and visual setting in your prompt for the sharpest initial treatment.',
        creditNote: '25 credits',
        actionLabel: 'Generate / Edit Concept',
        actionEvent: 'blueprint:enter-concept',
      },
      {
        id: 'bp-story-beats',
        number: 2,
        x: 48,
        y: 68,
        spotlight: { left: 21, top: 54.5, width: 48.5, height: 42 },
        label: 'Interactive 3-Act Beat Sheet',
        locationTag: 'Center Treatment Card',
        summary:
          'Review and edit the logline, protagonist stakes, and Act I / II / III scene breakdown directly or with AI co-writing.',
        proTip: 'Keep your first film between 5 and 8 scenes—tighter scripts have higher pacing scores and cost far fewer credits to render.',
        actionLabel: 'Refine Treatment Beats',
        actionEvent: 'blueprint:edit-sections',
      },
      {
        id: 'bp-resonance-radar',
        number: 3,
        x: 84,
        y: 35,
        spotlight: { left: 70.5, top: 10, width: 28, height: 75 },
        label: 'Audience Resonance™ Score & 1-Click Fixes',
        locationTag: 'Right Analysis Panel',
        summary:
          'Simulates audience and critic reception across Emotional Hook, Pacing, Character Stakes, and Visual Potential. Aim for 80/100+ before advancing.',
        proTip: 'Click "Apply Recommended Fix" to automatically weave the AI critic’s improvements into your treatment.',
        creditNote: '20 credits per analysis',
        actionLabel: 'Run Audience Resonance',
        actionEvent: 'blueprint:analyze-resonance',
      },
      {
        id: 'bp-start-production',
        number: 4,
        x: 88,
        y: 90,
        spotlight: { left: 72, top: 87, width: 25, height: 7 },
        label: 'Blueprint Cost Estimator & Start Production',
        locationTag: 'Bottom Right Greenlight & Budget CTA',
        summary:
          'Forecast exact Production credits via the built-in Blueprint Cost Estimator (Smart 4K Express, Hybrid, or Full-Motion Omni + VSP client margin), share a zero-login Blueprint Pass for sign-off, then convert your treatment into a scene-by-scene script.',
        proTip: 'Lock your Audience Resonance score at 80+ and save your target credit budget before clicking Start Production.',
        actionLabel: 'Start Production Phase',
        actionEvent: 'blueprint:start-production',
      },
    ],
    quickSteps: [
      {
        id: 'bp-step-1',
        stepNumber: 1,
        title: 'Generate Your Film Treatment',
        description:
          'Enter your story concept or script and generate a complete 3-act Film Treatment with hero key art.',
        creditBadge: '~25 credits',
        actionLabel: 'Generate Treatment',
        actionEvent: 'blueprint:generate-treatment',
      },
      {
        id: 'bp-step-2',
        stepNumber: 2,
        title: 'Run Audience Resonance™ Analysis',
        description:
          'Evaluate your story against your target demographic across 5 narrative axes and identify weak beats.',
        creditBadge: '~20 credits',
        actionLabel: 'Analyze Resonance',
        actionEvent: 'blueprint:analyze-resonance',
      },
      {
        id: 'bp-step-3',
        stepNumber: 3,
        title: 'Apply 1-Click Fixes to Reach 80+ Score',
        description:
          'Apply the AI script doctor recommendations until your Resonance score reaches 80/100 or higher.',
        creditBadge: '~15 credits',
        actionLabel: 'Apply Resonance Fixes',
        actionEvent: 'blueprint:apply-fixes',
      },
      {
        id: 'bp-step-4',
        stepNumber: 4,
        title: 'Greenlight into Production Stage',
        description:
          'Lock the Blueprint and generate your scene-by-scene screenplay, cast list, and visual breakdown.',
        creditBadge: '~30 credits',
        actionLabel: 'Start Production →',
        actionEvent: 'blueprint:start-production',
      },
    ],
    creditGuardrail: {
      title: 'The 80+ Greenlight Rule Saves 70% of Credits',
      typicalCost: '45–75 credits total to write, test, and greenlight a complete Blueprint',
      proSavingsRule:
        'Fixing a weak Act II in the Blueprint Room costs 15 credits. Fixing it after rendering 20 motion video clips costs 1,500+ credits.',
    },
    troubleshooting: [
      {
        question: 'My Audience Resonance score is stuck around 72. How do I break 80?',
        answer:
          'Check the lowest-scoring axis in the Resonance panel (usually Pacing or Character Stakes) and click "Apply Recommended Fix". Tightening scene count from 12 to 8 often jumps Pacing by +10 points.',
        fixActionLabel: 'Analyze Resonance Now',
        fixActionEvent: 'blueprint:analyze-resonance',
      },
      {
        question: 'Can I change the Hero Key Art image?',
        answer:
          'Yes! Hover over the Hero image on your Treatment card and click Regenerate to create a new poster concept.',
        fixActionLabel: 'Regenerate Hero Image',
        fixActionEvent: 'blueprint:regenerate-hero',
      },
    ],
  },

  production: {
    id: 'production',
    title: 'Production Stage, Continuity Vault & Timeline',
    shortTitle: 'Production Stage',
    subtitle: 'Lock character faces & voices in the Continuity Vault, render start/end keyframes, and animate motion video clips.',
    badge: 'Phase 2 • Production Stage',
    estimatedTime: '5–15 mins',
    screenshotSrc: '/images/help/virtual-production-screenshot.svg',
    screenshotAlt: 'Production Stage workspace showing Continuity Vault on left, Start/End Keyframes and AI Video Motion in center, and Multitrack Audio Timeline at bottom',
    summary:
      'Production Stage is your digital soundstage. Lock your cast portraits, wardrobe, and voices on the left; generate reference-locked Start & End Keyframes in the center; mix Dialogue, SFX, and Score on the timeline; and animate hero shots into full motion video.',
    hotspots: [
      {
        id: 'prod-continuity-vault',
        number: 1,
        x: 13,
        y: 35,
        spotlight: { left: 1.5, top: 10, width: 24.5, height: 78 },
        label: 'Continuity Vault™ (Cast, Wardrobe & Locations)',
        locationTag: 'Left Reference Panel',
        summary:
          'Approve each character’s portrait, wardrobe, and neural voice here FIRST. SceneFlow automatically injects these visual references into every scene frame.',
        proTip: 'Never generate scene keyframes before locking your main character portraits—this is the secret to 100% facial consistency.',
        creditNote: '10–15 cr per portrait',
        actionLabel: 'Open Cast References',
        actionEvent: 'vision:characters',
      },
      {
        id: 'prod-keyframes-pair',
        number: 2,
        x: 51,
        y: 31,
        spotlight: { left: 28.5, top: 19, width: 45.5, height: 24 },
        label: 'Smart 4K Express & Start/End Keyframes (Nano Banana 3)',
        locationTag: 'Main Stage • Left & Center Frames',
        summary:
          'Generate Nano Banana 3 stills (1K Draft retakes, 2K Final, or Native 4K hero frames) anchored to your Continuity Vault. Deliver Same-Day Smart 4K Express masters (~$1/min wholesale) or feed pairs into AI motion video.',
        proTip: 'Iterate composition at 1K Draft (~5–7 cr), then commit final shots at 2K/4K—or track live spend & schedule in the Production Budget Manager.',
        creditNote: '5–11 cr (1K/2K) · 16–23 cr (4K)',
        actionLabel: 'Open Scene Gallery',
        actionEvent: 'production:scene-gallery',
      },
      {
        id: 'prod-video-motion',
        number: 3,
        x: 86,
        y: 31,
        spotlight: { left: 74.5, top: 19, width: 22, height: 24 },
        label: 'Gemini Omni 1.2 Flash Motion, Upscale & Production Agent',
        locationTag: 'Main Stage • Right Video Monitor',
        summary:
          'Animate hero shots with Gemini Omni 1.2 Flash (up to 15s shots; Draft 360p/720p then 1-click upscale to 1080p/4K), Veo 3.1, or Kling Creative fallback—or run Walk-Away Production Agent with FlowDirector QA.',
        proTip: 'Documentary Hybrid mixes 15%–20% motion clips with 80%–85% Smart 4K Express stills (plus live-action A-roll uploads) for dramatic savings.',
        creditNote: 'Draft 360p/720p → Upscale saves 50%+',
        actionLabel: 'Open Production Agent',
        actionEvent: 'sceneflow:open-production-builder',
      },
      {
        id: 'prod-multitrack-timeline',
        number: 4,
        x: 62,
        y: 82,
        spotlight: { left: 27, top: 65.5, width: 71.5, height: 32 },
        label: 'Multitrack Audio & Visual Timeline',
        locationTag: 'Bottom Studio Dock',
        summary:
          'Synchronizes visual segments with Character Dialogue, Narration, Foley SFX, and auto-ducked Cinematic Music.',
        proTip: 'Generate Dialogue audio before finalizing video clip durations so every shot matches the spoken line length.',
        creditNote: '5–15 cr per scene audio',
        actionLabel: 'Jump to Scene Audio',
        actionEvent: 'vision:scenes',
      },
    ],
    quickSteps: [
      {
        id: 'prod-step-1',
        stepNumber: 1,
        title: 'Lock Cast Portraits, Voices & Locations First',
        description:
          'Generate and approve character portraits, neural voices, and location references in the Reference Library.',
        creditBadge: '10–15 cr / ref',
        actionLabel: 'Open Cast References',
        actionEvent: 'vision:characters',
      },
      {
        id: 'prod-step-2',
        stepNumber: 2,
        title: 'Synthesize Dialogue, SFX & Musical Score',
        description:
          'Assign voices to each character and generate scene dialogue and atmosphere so your timeline timing is locked.',
        creditBadge: '5–15 cr / scene',
        actionLabel: 'Assign Voices & Audio',
        actionEvent: 'production:assign-voices',
      },
      {
        id: 'prod-step-3',
        stepNumber: 3,
        title: 'Render Start/End Keyframes & Preview Animatic',
        description:
          'Generate reference-locked keyframes for each segment and watch the full film in the Screening Room as an Animatic.',
        creditBadge: '10–15 cr / frame',
        actionLabel: 'Jump to Scene Keyframes',
        actionEvent: 'vision:scenes',
      },
      {
        id: 'prod-step-4',
        stepNumber: 4,
        title: 'Animate Hero Shots or Launch Production Agent',
        description:
          'Convert key shots into motion video manually, or launch the autonomous Production Agent to build Pre-Vis, Clips, Master, and Promo while you walk away.',
        creditBadge: 'Walk-Away Mode',
        actionLabel: 'Launch Production Agent',
        actionEvent: 'sceneflow:open-production-builder',
      },
    ],
    creditGuardrail: {
      title: 'The "Animatic First" Secret of Pro Directors',
      typicalCost: '~120 credits for an entire 6-scene Animatic vs. ~900 credits for full video',
      proSavingsRule:
        'Always watch your film in the Screening Room as a voiced Keyframe Animatic first. Only animate video clips on shots that pass your Animatic check.',
    },
    troubleshooting: [
      {
        question: 'Can SceneFlow build all my scenes, clips, and master while I walk away?',
        answer:
          'Yes! Click "Production Agent" in the Production Stage header to choose your scene scope (All Scenes, Chapter, or Custom), stages (Pre-Vis, Clips, Scenes, Master, Promo), Director Checkpoints, and notification frequency. It automatically optimizes shot direction and switches persistent policy blocks to Creative Clips.',
        fixActionLabel: 'Open Production Agent',
        fixActionEvent: 'sceneflow:open-production-builder',
      },
      {
        question: 'Why does my character look slightly different in Scene 4?',
        answer:
          'Make sure the character has an approved reference portrait in the Reference Library AND is tagged in Scene 4’s character list before generating the keyframe.',
        fixActionLabel: 'Check Cast References',
        fixActionEvent: 'vision:characters',
      },
      {
        question: 'A dialogue line is longer than the visual segment. How do I fix it?',
        answer:
          'SceneFlow automatically extends segment duration to match dialogue in Animatic mode, or you can split a long segment into two shots (Wide + Close-up) in Production Streams & Mixer.',
        fixActionLabel: 'Open Production Streams',
        fixActionEvent: 'production:streams',
      },
    ],
  },

  'final-cut': {
    id: 'final-cut',
    title: 'Final Cut Assembly & Screening Room',
    shortTitle: 'Final Cut & Screening',
    subtitle: 'Blend Animatic & Video streams, switch across 70+ dubbed languages, and share /s/ review links.',
    badge: 'Phase 3 • Final Cut',
    estimatedTime: '2–5 mins',
    screenshotSrc: '/images/help/final-cut-screening-screenshot.svg',
    screenshotAlt: 'Final Cut and Screening Room showing Master Video Player, 70+ Language Audio Switcher, and Reviewer Screening Link panel',
    summary:
      'Final Cut & Screening Room is your post-production suite and private screening theater. Seamlessly mix Animatic keyframes and motion video clips, preview dubbed audio tracks in 70+ languages, and share a /s/ link for timestamped feedback.',
    hotspots: [
      {
        id: 'fc-stream-selector',
        number: 1,
        x: 53,
        y: 4,
        spotlight: { left: 40.5, top: 1.5, width: 26.5, height: 5.5 },
        label: 'Master Video vs. Animatic Stream Toggle',
        locationTag: 'Top Center Toolbar',
        summary:
          'Switch between your pure Animatic cut, full Video cut, or Hybrid Smart Assembly (which uses motion video where rendered and smooth Ken Burns keyframes everywhere else).',
        proTip: 'Hybrid Smart Assembly lets you export a complete, watchable film at any stage of production!',
        actionLabel: 'Preview Screening Room',
        actionEvent: 'screening-room:preview',
      },
      {
        id: 'fc-multilingual-bar',
        number: 2,
        x: 34,
        y: 83,
        spotlight: { left: 2, top: 73, width: 65, height: 23.5 },
        label: '70+ Language Audio & Subtitle Switcher',
        locationTag: 'Below Screening Player',
        summary:
          'Generate and preview localized dialogue tracks and synced captions in Spanish, Portuguese, Mandarin, Hindi, Arabic, Thai, Japanese, French, German, and 70+ languages.',
        proTip: 'SceneFlow preserves each character’s vocal timbre across languages while keeping your SFX and musical score intact.',
        creditNote: '~15–30 cr per language track',
      },
      {
        id: 'fc-share-screening',
        number: 3,
        x: 83,
        y: 26,
        spotlight: { left: 68.5, top: 10, width: 29.5, height: 54 },
        label: 'Private /s/ Screening Link & Viewer Notes',
        locationTag: 'Right Collaboration Panel',
        summary:
          'Generate a password-optional /s/ watch link for co-creators, clients, or test audiences. Viewers can leave time-coded notes without needing a SceneFlow account.',
        proTip: 'Send an Animatic /s/ link to clients for sign-off BEFORE spending credits on final 4K video renders.',
        actionLabel: 'Create Screening Link',
        actionEvent: 'screening-room:create-screening',
      },
      {
        id: 'fc-export-master',
        number: 4,
        x: 83,
        y: 78,
        spotlight: { left: 70, top: 64.5, width: 26.5, height: 29 },
        label: 'MP4 Master Export & Premiere Kit',
        locationTag: 'Bottom Right Export Card',
        summary:
          'Renders your final normalized MP4 film (-14 LUFS broadcast audio) along with theatrical posters, thumbnails, and SRT caption bundles.',
        actionLabel: 'Assemble Final Cut',
        actionEvent: 'screening-room:assemble',
      },
    ],
    quickSteps: [
      {
        id: 'fc-step-1',
        stepNumber: 1,
        title: 'Watch Full-Screen in the Screening Room',
        description:
          'Play your assembled scenes back-to-back with transitions, dialogue, SFX, and auto-ducked score.',
        creditBadge: '0 credits',
        actionLabel: 'Preview Full Film',
        actionEvent: 'screening-room:preview',
      },
      {
        id: 'fc-step-2',
        stepNumber: 2,
        title: 'Share a /s/ Review Link for Feedback',
        description:
          'Generate a shareable screening link to collect timestamped notes from collaborators or clients.',
        creditBadge: '0 credits',
        actionLabel: 'Create Review Link',
        actionEvent: 'screening-room:create-screening',
      },
      {
        id: 'fc-step-3',
        stepNumber: 3,
        title: 'Export MP4 Master & Multi-Language Dubs',
        description:
          'Render your final 1080p/4K MP4 master and optional localized audio/subtitle streams.',
        creditBadge: '20–50 cr render',
        actionLabel: 'Assemble & Export',
        actionEvent: 'screening-room:assemble',
      },
    ],
    creditGuardrail: {
      title: 'Client Sign-Off Before Final Render',
      typicalCost: 'Sharing /s/ Screening Room links is 100% free (0 credits)',
      proSavingsRule:
        'Use free /s/ screening links to get stakeholder approval on pacing and dialogue before running final 4K renders.',
    },
    troubleshooting: [
      {
        question: 'What happens if some scenes have video and others only have keyframes?',
        answer:
          'Final Cut automatically plays motion video clips for scenes that have them and uses smooth cinematic pan-and-zoom (Ken Burns) keyframes for the rest so your movie plays without gaps.',
      },
      {
        question: 'How do I adjust music volume so it doesn’t overpower dialogue?',
        answer:
          'SceneFlow automatically ducks background music under dialogue lines during Screening Room playback and MP4 export.',
      },
    ],
  },

  premiere: {
    id: 'premiere',
    title: 'Premiere, Distribution & Launch Kit',
    shortTitle: 'Premiere',
    subtitle: 'Package your finished film with theatrical key art, festival synopses, and multi-language masters.',
    badge: 'Phase 4 • Premiere',
    estimatedTime: '2 mins',
    screenshotSrc: '/images/help/final-cut-screening-screenshot.svg',
    screenshotAlt: 'Premiere Launch Kit showing MP4 export, multi-language caption bundles, and promotional assets',
    summary:
      'Premiere prepares your finished master for YouTube, TikTok, film festivals, or client delivery with automated key art thumbnails, SEO metadata, and multi-language subtitle packages.',
    hotspots: [
      {
        id: 'prem-stream-check',
        number: 1,
        x: 53,
        y: 4,
        spotlight: { left: 40.5, top: 1.5, width: 26.5, height: 5.5 },
        label: 'Master Quality Verification',
        locationTag: 'Top Toolbar',
        summary: 'Verify your final 1080p/4K video master and audio loudness normalization before publishing.',
        proTip: 'Check both desktop and mobile framing if you plan to cut vertical 9:16 teasers.',
      },
      {
        id: 'prem-dub-export',
        number: 2,
        x: 34,
        y: 83,
        spotlight: { left: 2, top: 73, width: 65, height: 23.5 },
        label: 'Multi-Language Track & SRT Export',
        locationTag: 'Language Bar',
        summary: 'Download individual localized audio masters or multi-language `.srt` / `.vtt` subtitle files for YouTube multi-track audio.',
        proTip: 'Adding Spanish, Japanese, and Portuguese audio tracks to YouTube can 3x global watch time.',
      },
      {
        id: 'prem-screening-url',
        number: 3,
        x: 83,
        y: 26,
        spotlight: { left: 68.5, top: 10, width: 29.5, height: 54 },
        label: 'Hosted Screening Room Premiere Page',
        locationTag: 'Right Panel',
        summary: 'Publish a branded `/s/` screening page to showcase your film to investors, festivals, or audiences.',
        actionLabel: 'Create Screening Page',
        actionEvent: 'screening-room:create-screening',
      },
      {
        id: 'prem-promo-kit',
        number: 4,
        x: 83,
        y: 78,
        spotlight: { left: 70, top: 64.5, width: 26.5, height: 29 },
        label: '1-Click Premiere Launch Kit',
        locationTag: 'Bottom Right Promo Card',
        summary: 'Generate high-CTR 16:9 thumbnails, theatrical posters, loglines, and chapter markers directly from your film’s visual vault.',
        actionLabel: 'Open Promo Studio',
        actionEvent: 'studio:open-promo',
      },
    ],
    quickSteps: [
      {
        id: 'prem-step-1',
        stepNumber: 1,
        title: 'Download Your MP4 Master & SRT Captions',
        description: 'Export your final video file and subtitle bundle for YouTube, Vimeo, or festival submission.',
        actionLabel: 'Publish & Export',
        actionEvent: 'screening-room:publish',
      },
      {
        id: 'prem-step-2',
        stepNumber: 2,
        title: 'Generate Posters & High-CTR Thumbnails',
        description: 'Create promotional key art using your locked character and location references.',
        actionLabel: 'Open Promo Kit',
        actionEvent: 'studio:open-promo',
      },
      {
        id: 'prem-step-3',
        stepNumber: 3,
        title: 'Share Your Hosted Premiere Link',
        description: 'Send your `/s/` screening link to audiences or collaborators.',
        actionLabel: 'Create Screening Link',
        actionEvent: 'screening-room:create-screening',
      },
    ],
    creditGuardrail: {
      title: 'Multiply Reach with Multilingual Dubs',
      typicalCost: '15–30 credits to dub an existing film into a new language',
      proSavingsRule:
        'Once your visuals are rendered, dubbing into additional languages only re-synthesizes the dialogue track—visuals cost 0 extra credits!',
    },
    troubleshooting: [
      {
        question: 'Do I own commercial rights to my exported films?',
        answer:
          'Yes! All paid tiers (Creator Starter PAYG, Creator Express, Creator Studio, Operator Pro, and Agency Scale) include full commercial usage rights for YouTube monetization, client work, and streaming distribution with 0% revenue share.',
      },
    ],
  },

  'agency-ops': {
    id: 'agency-ops',
    title: 'Clients & Agency Operations (VSP Command Center)',
    shortTitle: 'Agency Ops',
    subtitle: 'Manage Client CRM, Blueprint Funnel conversions, Live Production Queue, PM Margin Scorecards, and Continuity Vault hygiene.',
    badge: 'White-Label VSP Ops',
    estimatedTime: '3 mins',
    screenshotSrc: '/images/help/dashboard-command-screenshot.svg',
    screenshotAlt: 'SceneFlow Agency Ops & Client CRM dashboard showing active client accounts, Blueprint Funnel, Live Production Queue, PM scorecards, and Vault storage hygiene',
    summary:
      'Clients & Agency Ops (/dashboard/clients) unifies five VSP management tabs—Client CRM Directory, Blueprint Funnel (with 1-click follow-up nudges & +3 iteration grants), Live Production Queue (Production Agent checkpoints & QA flags), PM Workload & Margin Scorecard, and Storage Hygiene with 1-Click Draft Purge.',
    hotspots: [
      {
        id: 'agency-client-crm',
        number: 1,
        x: 32,
        y: 32,
        spotlight: { left: 22.5, top: 28.5, width: 18.5, height: 8.5 },
        label: 'Client CRM Directory & Blueprint Funnel',
        locationTag: 'Clients & Funnel Tabs',
        summary:
          'Group projects by client company, filter by locale or vertical, and convert self-serve Blueprint Pass leads with 1-click follow-up reminders or +3 Blueprint iteration packs.',
        actionLabel: 'Open Agency Ops',
        actionHref: '/dashboard/clients',
      },
      {
        id: 'agency-pm-scorecard',
        number: 2,
        x: 51,
        y: 32,
        spotlight: { left: 41.5, top: 28.5, width: 18.5, height: 8.5 },
        label: 'Live Production Queue & PM Margin Scorecard',
        locationTag: 'Queue & Scorecard Tabs',
        summary:
          'Monitor autonomous Production Agent jobs awaiting Director Checkpoints or QA flags, spot overdue SLAs early, and compare client revenue vs. credit burn per PM.',
        actionLabel: 'Manage Team & Roles',
        actionHref: '/dashboard/producer',
      },
      {
        id: 'agency-vault-hygiene',
        number: 3,
        x: 84,
        y: 4,
        spotlight: { left: 77.5, top: 1, width: 12, height: 5.5 },
        label: 'Continuity Vault Storage Hygiene & 1-Click Purge',
        locationTag: 'Storage Hygiene Tab',
        summary:
          'Inspect per-project storage consumption across your Continuity Vault and purge unused draft takes or raw client uploads in 1 click without touching locked masters or cast anchors.',
        actionLabel: 'View Vault Quotas',
        actionHref: '/dashboard/settings/billing',
      },
      {
        id: 'agency-kanban-scale',
        number: 4,
        x: 38,
        y: 66,
        spotlight: { left: 20.5, top: 47, width: 38, height: 48 },
        label: '6-Column Projects Kanban & SLA Aging',
        locationTag: 'Projects Pipeline',
        summary:
          'Switch to Kanban view in Projects (/dashboard/projects) for drag-and-drop stage progression, vertical & locale filters, bulk PM assignment, and 0-credit QA Reviewer sign-off.',
        actionLabel: 'Open Projects Pipeline',
        actionHref: '/dashboard/projects',
      },
    ],
    quickSteps: [
      {
        id: 'agency-step-1',
        stepNumber: 1,
        title: 'Assign PMs & 0-Credit QA Reviewers',
        description:
          'Invite Project Managers with monthly credit caps and 0-credit QA Reviewers in Producer & Team (/dashboard/producer).',
        actionLabel: 'Configure Team & Seats',
        actionHref: '/dashboard/producer',
      },
      {
        id: 'agency-step-2',
        stepNumber: 2,
        title: 'Track Orders on 6-Column Kanban & Live Queue',
        description:
          'Monitor client orders on /dashboard/projects Kanban and clear paused Production Agent checkpoints in Agency Ops → Production Queue.',
        actionLabel: 'Open Projects Kanban',
        actionHref: '/dashboard/projects',
      },
      {
        id: 'agency-step-3',
        stepNumber: 3,
        title: 'Nudge Blueprint Leads & Run Vault Draft Purge',
        description:
          'Send follow-up nudges in Blueprint Funnel and purge superseded draft takes on delivered projects to stay inside your included Vault GB.',
        actionLabel: 'Open Agency Ops',
        actionHref: '/dashboard/clients',
      },
    ],
    creditGuardrail: {
      title: 'Protect VSP Margins with Hard Caps & QA Roles',
      typicalCost: 'QA Reviewers & Blueprint Funnel nudges cost 0 credits',
      proSavingsRule:
        'Enforce a per-project credit ceiling via the Client Quote & Margin calculator, cap monthly PM spend, and run 1-Click Draft Purge on delivered orders.',
    },
    troubleshooting: [
      {
        question: 'How do team members switch between their personal workspace and our agency?',
        answer:
          'Invited PMs and QA Reviewers use the Workspace Switcher in the global header to toggle seamlessly between their personal account and any agency workspace they belong to.',
        fixActionLabel: 'Manage Team Access',
        fixActionHref: '/dashboard/producer',
      },
    ],
  },

  producer: {
    id: 'producer',
    title: 'Producer & Team Hub (White-Label VSP Studio)',
    shortTitle: 'Producer Hub',
    subtitle: 'Run the 4-Step Launchpad & Service-in-a-Box Playbooks, mint branded intake & continuity links, set delivery policies, and manage PM seats.',
    badge: 'White-Label VSP Setup',
    estimatedTime: '3 mins',
    screenshotSrc: '/images/help/credits-byok-screenshot.svg',
    screenshotAlt: 'SceneFlow Producer Hub showing 4-Step Launchpad, white-label brand identity, client intake links, continuity quarantine, and team seats',
    summary: `Producer & Team (/dashboard/producer) powers Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo) and Agency Scale ($${TIER_CATALOG.studio.priceUsd}/mo) studios with the 4-Step Service-in-a-Box Launchpad, white-label Client Intake & iframe embeds, EXIF-stripped Continuity Quarantine, Storyboard MP4 add-on policies, reusable Workflow Templates, and Multi-PM RBAC.`,
    hotspots: [
      {
        id: 'prodhub-brand',
        number: 1,
        x: 45,
        y: 21,
        spotlight: { left: 2, top: 10.5, width: 96, height: 21.5 },
        label: 'Brand Identity, Storyboard MP4 Policy & Workflow Templates',
        locationTag: 'Brand & Policy Tab',
        summary:
          'Configure studio logo, brand color, support email, custom domain (Agency Scale), sample showcase videos, Storyboard MP4 add-on pricing/checkout URL, and reusable Production Agent templates.',
        actionLabel: 'Open Producer Hub',
        actionHref: '/dashboard/producer',
      },
      {
        id: 'prodhub-intake',
        number: 2,
        x: 26,
        y: 52,
        spotlight: { left: 2, top: 34.5, width: 47, height: 36 },
        label: 'Zero-Login Client Intake Links & Continuity Quarantine',
        locationTag: 'Intake & Continuity Tabs',
        summary:
          'Mint hosted links or website iframe embeds with preset client price & credit ceiling, then collect EXIF-stripped family/brand photos with digital likeness consent and 1-click promotion into your Reusable Client Reference Vault.',
      },
      {
        id: 'prodhub-team',
        number: 3,
        x: 74,
        y: 52,
        spotlight: { left: 50.5, top: 34.5, width: 47.5, height: 36 },
        label: 'Multi-PM Seats, Monthly Credit Caps & 14-Locale Routing',
        locationTag: 'Team & RBAC Tab',
        summary: `Invite up to ${TIER_CATALOG.pro.collaborationSeats} seats on Operator Pro or ${TIER_CATALOG.studio.collaborationSeats} seats on Agency Scale (Admin, Project Manager with monthly credit cap, or 0-credit QA Reviewer) plus automatic 14-language PM routing.`,
      },
      {
        id: 'prodhub-clients',
        number: 4,
        x: 60,
        y: 84,
        spotlight: { left: 2, top: 73, width: 96, height: 23.5 },
        label: '4-Step Service-in-a-Box Playbooks & Agency Ops',
        locationTag: 'Launchpad & Operations',
        summary:
          'Apply proven rate cards and 20% referral partner pitch scripts for Video Memoirs, Real Estate Tours, Corporate SOPs, or Brand Stories, then manage fulfillment in Agency Ops.',
        actionLabel: 'Open Agency Ops',
        actionHref: '/dashboard/clients',
      },
    ],
    quickSteps: [
      {
        id: 'prodhub-step-1',
        stepNumber: 1,
        title: 'Complete the 4-Step Producer Launchpad',
        description:
          'Accept the Producer Addendum, configure your brand logo/colors, pick a Service-in-a-Box vertical rate card, and copy your 20% referral partner outreach script.',
        actionLabel: 'Open Producer Launchpad',
        actionHref: '/dashboard/producer',
      },
      {
        id: 'prodhub-step-2',
        stepNumber: 2,
        title: 'Mint Branded Client Intake & Continuity Portals',
        description:
          'Share zero-login onboarding links (or embed on your site) and promote EXIF-stripped client uploads into locked Continuity Vault references.',
      },
      {
        id: 'prodhub-step-3',
        stepNumber: 3,
        title: 'Invite PMs & Track Margins in Agency Ops',
        description:
          'Set monthly PM credit caps, assign projects or entire Series, and track revenue vs. credit burn on /dashboard/clients.',
        actionLabel: 'Open Agency Ops',
        actionHref: '/dashboard/clients',
      },
    ],
    creditGuardrail: {
      title: 'Zero-Login Client Approvals Protect Your Compute',
      typicalCost: 'Client intake, Blueprint Pass, Continuity Quarantine & Screening Room links cost 0 credits',
      proSavingsRule:
        'Lock client story approval via Blueprint Pass and set a hard credit budget cap before rendering motion clips so revision rounds never erode margin.',
    },
    troubleshooting: [
      {
        question: 'Which plans include White-Label Client Portals and Team Seats?',
        answer: `Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo · 1.35× wholesale) includes 100% white-label portals, 25 active client portals, and ${TIER_CATALOG.pro.collaborationSeats} team seats; Agency Scale ($${TIER_CATALOG.studio.priceUsd}/mo · 1.30× wholesale) adds custom domains, unlimited portals, 15% BYOK fee, and ${TIER_CATALOG.studio.collaborationSeats} team seats.`,
        fixActionLabel: 'Compare Plans',
        fixActionHref: '/dashboard/settings/billing',
      },
    ],
  },

  'property-tours': {
    id: 'property-tours',
    title: 'True-Space 360° Property Tours Studio',
    shortTitle: '360° Property Tours',
    subtitle: 'Turn MLS listing photos into interactive N/E/S/W 360° walkthroughs with Virtual Declutter, Designer Staging, Cloned Agent Voice/Video PiP, and buyer lead capture.',
    badge: 'Real Estate & Hospitality',
    estimatedTime: '5–10 mins',
    screenshotSrc: '/images/help/virtual-production-screenshot.svg',
    screenshotAlt: 'SceneFlow True-Space 360° Property Tours Studio showing N/E/S/W room blueprints, virtual staging variants, agent narration, and embeddable tour links',
    summary:
      'Property Tours (/dashboard/property-tours) lets real estate photographers, brokers, and VSPs build interactive N/E/S/W 360° property tours from existing listing photos—complete with Virtual Declutter, up to 3 Designer Staging styles, multilingual Studio or Cloned Agent narration (plus Video PiP), responsive iframe embeds, and buyer lead tracking.',
    hotspots: [
      {
        id: 'tour-blueprint',
        number: 1,
        x: 13,
        y: 35,
        spotlight: { left: 1.5, top: 10, width: 24.5, height: 78 },
        label: 'N/E/S/W Room Blueprint & Anchor Photos',
        locationTag: 'Left Room Navigator',
        summary:
          'Upload existing MLS stills per room to establish compass-aligned North, East, South, and West perspectives with spatial hotspot links between rooms.',
        proTip: 'Launch the 1-click Malibu Demo Residence to inspect a finished luxury N/E/S/W blueprint before building your first listing.',
        actionLabel: 'Open Property Tours Hub',
        actionHref: '/dashboard/property-tours',
      },
      {
        id: 'tour-staging',
        number: 2,
        x: 51,
        y: 31,
        spotlight: { left: 28.5, top: 19, width: 45.5, height: 24 },
        label: 'Virtual Declutter & Designer Staging Layers',
        locationTag: 'Center Stage • Style Variants',
        summary:
          'Generate toggleable As-Is Reality, Virtual Declutter, and up to 3 Designer Interior Styles per room while preserving architectural walls, windows, and sightlines.',
        proTip: 'Buyers can flip live between As-Is and Staged inside the published 360° viewer—turning vacant or cluttered listings into showroom tours.',
      },
      {
        id: 'tour-agent-pip',
        number: 3,
        x: 86,
        y: 31,
        spotlight: { left: 74.5, top: 19, width: 22, height: 24 },
        label: 'Multilingual Narration, Cloned Agent Voice & Video PiP',
        locationTag: 'Right Narration & Motion Panel',
        summary:
          'Add guided room narration with Studio voices, a Cloned Broker Voice, or Cloned Agent Video Picture-in-Picture on hero rooms—localized for international buyers.',
        proTip: 'Pair Spanish, Mandarin, Arabic, or Portuguese audio tracks to close cross-border luxury listings faster.',
      },
      {
        id: 'tour-embed-leads',
        number: 4,
        x: 62,
        y: 82,
        spotlight: { left: 27, top: 65.5, width: 71.5, height: 32 },
        label: 'Tour Pricing Calculator, Responsive Embed & Buyer Leads',
        locationTag: 'Publish & Client Delivery',
        summary:
          'Estimate exact credits & VSP profit margin with the Tour Pricing Calculator, copy a responsive <iframe> for MLS/broker sites, and capture buyer inquiries directly in your dashboard.',
        actionLabel: 'Estimate Tour Credits',
        actionHref: '/dashboard/help?tab=calculator',
      },
    ],
    quickSteps: [
      {
        id: 'tour-step-1',
        stepNumber: 1,
        title: 'Scope Your Listing with the Tour Pricing Calculator',
        description:
          'Pick a Condo, Suburban Home, or Luxury Estate preset to forecast credits, turnaround time, and VSP client profit margin before generating.',
        creditBadge: '0 credits to scope',
        actionLabel: 'Open Tour Calculator',
        actionHref: '/dashboard/help?tab=calculator',
      },
      {
        id: 'tour-step-2',
        stepNumber: 2,
        title: 'Build Rooms, Virtual Declutter & Staging Variants',
        description:
          'Upload MLS photos per room (or start from Client Intake), generate N/E/S/W views, and toggle designer decor layers.',
        actionLabel: 'Open Property Tours',
        actionHref: '/dashboard/property-tours',
      },
      {
        id: 'tour-step-3',
        stepNumber: 3,
        title: 'Publish, Copy Responsive <iframe> & Track Leads',
        description:
          'Publish your hosted /tour/[slug] page, embed it on the broker website, and monitor views and buyer inquiries.',
      },
    ],
    creditGuardrail: {
      title: 'High-Margin Repeat Retainers for Real Estate VSPs',
      typicalCost: 'From ~$15–$45 wholesale compute for $149–$549 client listing packages',
      proSavingsRule:
        'Use Virtual Declutter + 1–2 Designer Styles on key living areas first, and reserve Cloned Agent Video PiP for featured rooms.',
    },
    troubleshooting: [
      {
        question: 'Can brokers embed the 360° tour on their own website or MLS portal?',
        answer:
          'Yes! Click "Copy Embed" on any published tour in /dashboard/property-tours to get a responsive <iframe> snippet plus a standalone hosted /tour/[slug] link with zero viewer login required.',
        fixActionLabel: 'Open Property Tours',
        fixActionHref: '/dashboard/property-tours',
      },
    ],
  },

  billing: {
    id: 'billing',
    title: 'Plans, Wholesale Compute, Credit Vault & BYOK',
    shortTitle: 'Credits & BYOK',
    subtitle: 'Understand Unbundled Wholesale Tiers (1.30×–1.40×), 12-Month Add-On Packs, Vault Storage, and Google Vertex AI BYOK.',
    badge: 'Studio Economics',
    estimatedTime: '2 mins',
    screenshotSrc: '/images/help/credits-byok-screenshot.svg',
    screenshotAlt: 'SceneFlow Billing, Plans (Explorer, Creator Starter PAYG, Creator Express, Creator Studio, Operator Pro, Agency Scale), Credit Pool breakdown, and Vertex AI BYOK',
    summary: `SceneFlow uses an unbundled SaaS + wholesale compute model with FEFO (First-Expiring, First-Out) credit spending: credits expiring soonest are always spent first. Active monthly subscribers unlock 1.30×–1.40× wholesale compute and $0.01/cr 12-month Add-On packs (${ADDON_CREDIT_SHELF_LIFE_DAYS} days; Explorer trial credits last ${EXPLORER_CREDIT_SHELF_LIFE_DAYS} days). Operator Pro (20% fee) and Agency Scale (15% fee) also support Google Vertex AI BYOK.`,
    hotspots: [
      {
        id: 'bill-dual-pool',
        number: 1,
        x: 45,
        y: 21,
        spotlight: { left: 2, top: 10.5, width: 96, height: 21.5 },
        label: 'FEFO Credit Vault (Monthly Starter + 12-Month Wholesale Add-Ons)',
        locationTag: 'Top Credit Vault Banner',
        summary:
          'Credits expiring soonest are spent first (FEFO)—so monthly starter credits are used before 12-month wholesale Add-On packs ($25 / 2,500 cr · $100 / 10,000 cr · $250 / 25,000 cr at $0.01/cr).',
        proTip: 'Need a slow-month pause without losing your Continuity Vault or live client Screening Room links? Switch to Pause-to-Vault for $19/mo.',
      },
      {
        id: 'bill-explorer-starter',
        number: 2,
        x: 26,
        y: 52,
        spotlight: { left: 2, top: 34.5, width: 47, height: 36 },
        label: `Track 1 Creators: Explorer ($${TIER_CATALOG.explorer.priceUsd}), PAYG ($${TIER_CATALOG.hobbyist.priceUsd}), Express ($${TIER_CATALOG.express.priceUsd}/mo) & Studio ($${TIER_CATALOG.starter.priceUsd}/mo)`,
        locationTag: 'Left Plan Cards',
        summary: `Explorer ($${TIER_CATALOG.explorer.priceUsd} one-time · ${TIER_CATALOG.explorer.credits.toLocaleString()} cr · 2.0×) and Creator Starter ($${TIER_CATALOG.hobbyist.priceUsd} PAYG · ${TIER_CATALOG.hobbyist.credits.toLocaleString()} cr · 1.8×) need no subscription. Creator Express ($${TIER_CATALOG.express.priceUsd}/mo · ${TIER_CATALOG.express.credits.toLocaleString()} cr · 1.40×) and Creator Studio ($${TIER_CATALOG.starter.priceUsd}/mo · ${TIER_CATALOG.starter.credits.toLocaleString()} cr · 1.35×) unlock Smart 4K Express wholesale compute.`,
        proTip: 'Unbundled monthly subscriptions drop per-episode compute by 30%–35% via 1.35×–1.40× wholesale pricing (~$21 per 15-min Smart 4K episode).',
      },
      {
        id: 'bill-pro-studio',
        number: 3,
        x: 74,
        y: 52,
        spotlight: { left: 50.5, top: 34.5, width: 47.5, height: 36 },
        label: `Track 2 VSP: Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo) & Agency Scale ($${TIER_CATALOG.studio.priceUsd}/mo)`,
        locationTag: 'Right Plan Cards',
        summary: `Operator Pro (${TIER_CATALOG.pro.credits.toLocaleString()} cr/mo · 1.35× · ${TIER_CATALOG.pro.storageGb} GB · ${TIER_CATALOG.pro.collaborationSeats} seats) and Agency Scale (${TIER_CATALOG.studio.credits.toLocaleString()} cr/mo · 1.30× · ${TIER_CATALOG.studio.storageGb} GB · ${TIER_CATALOG.studio.collaborationSeats} seats) unlock White-Label Client Portals, 4K Veo 3.1/Omni, custom voice clones, and Vertex AI BYOK.`,
        proTip: 'Annual billing gives 2 months free (10 months charged for 12 months of access).',
      },
      {
        id: 'bill-byok',
        number: 4,
        x: 60,
        y: 84,
        spotlight: { left: 2, top: 73, width: 96, height: 23.5 },
        label: 'Google Vertex AI BYOK (20% Pro / 15% Agency Scale Fee)',
        locationTag: 'Bottom Hybrid Architecture Card',
        summary:
          'Connect your own Google Vertex AI key in Settings → BYOK Settings (/dashboard/settings/byok) for direct-billed studio compute while paying only the 20% (Pro) or 15% (Agency Scale) orchestration fee.',
        actionLabel: 'Configure BYOK Key',
        actionHref: '/dashboard/settings/byok',
      },
    ],
    quickSteps: [
      {
        id: 'bill-step-1',
        stepNumber: 1,
        title: 'Match Your Plan to Your Production Track',
        description: `Pick Explorer ($${TIER_CATALOG.explorer.priceUsd}) or Creator Starter ($${TIER_CATALOG.hobbyist.priceUsd} PAYG) to start, Creator Express ($${TIER_CATALOG.express.priceUsd}/mo) or Creator Studio ($${TIER_CATALOG.starter.priceUsd}/mo) for wholesale creator compute, or Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo) / Agency Scale ($${TIER_CATALOG.studio.priceUsd}/mo) for White-Label VSP operations.`,
        actionLabel: 'Manage Subscription',
        actionHref: '/dashboard/settings/billing',
      },
      {
        id: 'bill-step-2',
        stepNumber: 2,
        title: 'Connect Optional Google Vertex AI BYOK Key',
        description:
          'Operator Pro (20% fee) and Agency Scale (15% fee) subscribers can connect a Vertex AI key under Settings → BYOK Settings.',
        actionLabel: 'Open BYOK Settings',
        actionHref: '/dashboard/settings/byok',
      },
      {
        id: 'bill-step-3',
        stepNumber: 3,
        title: 'Forecast Budgets in the Unified Credit Calculator',
        description:
          'Compare Smart 4K Express, Documentary Hybrid, Full-Motion Omni, VSP Client Margins, and 360° Property Tours before starting production.',
        actionLabel: 'Open Credit Calculator',
        actionHref: '/dashboard/help?tab=calculator',
      },
    ],
    creditGuardrail: {
      title: 'Wholesale Compute + Smart 4K Express Maximizes Every Dollar',
      typicalCost: 'Smart 4K Express (~$1/min wholesale) • Documentary Hybrid (~$2–$3/min) • Full-Motion Omni (Draft 360p/720p → Upscale)',
      proSavingsRule:
        'Test pacing in Blueprint & 1K Draft stills first, use Smart 4K Express for editorial shots, and reserve motion video for hero beats.',
    },
    troubleshooting: [
      {
        question: 'What happens if a cloud render fails or times out?',
        answer:
          'SceneFlow automatically refunds credits if an upstream AI provider fails to return a valid image, audio track, or video clip (0 credits charged).',
      },
      {
        question: 'How long do Add-On credit packs and Explorer credits last?',
        answer: `Credits expiring soonest are always spent first (FEFO). Monthly starter credits refresh each billing cycle, Subscriber Wholesale Add-On packs remain valid for 12 months (${ADDON_CREDIT_SHELF_LIFE_DAYS} days) from purchase, and one-time Explorer trial credits are valid for ${EXPLORER_CREDIT_SHELF_LIFE_DAYS} days.`,
        fixActionLabel: 'Open Billing & Credit Vault',
        fixActionHref: '/dashboard/settings/billing',
      },
    ],
  },
}

/**
 * Automatically resolves the active `JitContextId` from any Next.js pathname
 * (and optional query string / URLSearchParams for `?view=streams|screening`).
 */
export function getJitContextIdForPath(
  pathname: string | null | undefined,
  search?: string | URLSearchParams | null
): JitContextId {
  const clean = (pathname || '/dashboard').toLowerCase()
  if (clean.includes('/dashboard/property-tours')) return 'property-tours'
  if (clean.includes('/dashboard/clients')) return 'agency-ops'
  if (clean.includes('/dashboard/producer') || clean.includes('/dashboard/settings/producer')) return 'producer'
  if (clean.includes('/dashboard/series')) return 'series'
  if (clean.includes('/dashboard/studio')) return 'blueprint'
  if (clean.includes('/dashboard/workflow/vision')) {
    let viewParam: string | null = null
    if (search instanceof URLSearchParams) {
      viewParam = search.get('view')
    } else if (typeof search === 'string' && search) {
      const normalized = search.startsWith('?') ? search.slice(1) : search
      viewParam = new URLSearchParams(normalized).get('view')
    } else if (clean.includes('?')) {
      viewParam = new URLSearchParams(clean.split('?')[1]).get('view')
    }
    if (viewParam === 'streams') return 'final-cut'
    if (viewParam === 'screening') return 'premiere'
    return 'production'
  }
  if (clean.includes('/dashboard/workflow/final-cut')) return 'final-cut'
  if (clean.includes('/dashboard/workflow/premiere')) return 'premiere'
  if (clean.includes('/dashboard/settings')) return 'billing'
  return 'dashboard'
}

export function getJitContextForPath(
  pathname: string | null | undefined,
  search?: string | URLSearchParams | null
): JitContextGuide {
  return JIT_CONTEXT_GUIDES[getJitContextIdForPath(pathname, search)]
}

/**
 * Fallback route when a user clicks a room-scoped action button while on another page
 * (e.g., `/dashboard/help` or `/dashboard`) where room event listeners are not mounted.
 */
export function getFallbackHrefForContext(contextId: JitContextId): string {
  switch (contextId) {
    case 'series':
      return '/dashboard/series'
    case 'blueprint':
      return '/dashboard/studio/new-project'
    case 'production':
    case 'final-cut':
    case 'premiere':
      return '/dashboard/projects'
    case 'agency-ops':
      return '/dashboard/clients'
    case 'producer':
      return '/dashboard/producer'
    case 'property-tours':
      return '/dashboard/property-tours'
    case 'billing':
      return '/dashboard/settings/billing'
    case 'dashboard':
    default:
      return '/dashboard'
  }
}

// =============================================================================
// 2. INTERACTIVE GUIDED TUTORIAL COURSES
// =============================================================================

export const INTERACTIVE_TUTORIALS: InteractiveTutorialCourse[] = [
  {
    id: 'first-film-10m',
    title: 'Your First Film in 10 Minutes',
    subtitle: 'Go from a 1-sentence idea to a voiced Smart 4K Express or Full-Motion film using the modern SceneFlow pipeline.',
    level: 'Beginner',
    totalDuration: '10 mins',
    badgeColor: 'cyan',
    outcome: 'Master Blueprint Room, Continuity Vault, Smart 4K Express / Omni motion, and Screening Room delivery.',
    steps: [
      {
        id: 'ff-1',
        stepNumber: 1,
        title: 'Create a Blueprint & Scope Your Budget',
        duration: '2 mins',
        contextId: 'blueprint',
        screenshotSrc: '/images/help/blueprint-room-screenshot.svg',
        focusHotspotNumber: 1,
        objective: 'Turn a short premise or imported script into a 3-act Treatment and check your production cost estimate.',
        instructions: [
          'Click "Start Project" from the Dashboard or sidebar to enter Blueprint Room (or import an existing script/chapter).',
          'Enter your premise, genre, and target duration, then click "Generate Treatment" (~25 credits) to generate beats and hero key art.',
          'Open the Blueprint Cost Estimator panel to compare Smart 4K Express, Documentary Hybrid, or Full-Motion Omni budgets before spending production credits.',
        ],
        keyTakeaway:
          'Scoping in the Blueprint Cost Estimator locks your delivery mode and credit ceiling before a single frame renders.',
        tryActionLabel: 'Open Blueprint Room',
        tryActionHref: '/dashboard/studio/new-project',
      },
      {
        id: 'ff-2',
        stepNumber: 2,
        title: 'Hit 80+ on Audience Resonance™ Before Greenlighting',
        duration: '2 mins',
        contextId: 'blueprint',
        screenshotSrc: '/images/help/blueprint-room-screenshot.svg',
        focusHotspotNumber: 3,
        objective: 'Validate pacing, emotional hook, and stakes with AI audience analysis and optional zero-login Blueprint Pass.',
        instructions: [
          'In the Audience Resonance panel, click "Analyze Resonance" (~25 credits) to inspect all 5 narrative axes.',
          'Click "Apply Recommended Fix" or run Guided Revision (~15 credits) until your score hits 80/100+.',
          'Working with a collaborator or client? Share a zero-login Blueprint Pass for written approval before clicking Start Production.',
        ],
        keyTakeaway:
          'Fixing story pacing in Blueprint Room costs ~15 credits; fixing it after full-motion video rendering costs 10×–50× more.',
        tryActionLabel: 'Trigger Resonance Analysis',
        tryActionEvent: 'blueprint:analyze-resonance',
      },
      {
        id: 'ff-3',
        stepNumber: 3,
        title: 'Lock Cast, Voices & Locations in Continuity Vault',
        duration: '2 mins',
        contextId: 'production',
        screenshotSrc: '/images/help/virtual-production-screenshot.svg',
        focusHotspotNumber: 1,
        objective: 'Anchor character faces, wardrobes, neural voices, and sets so every shot stays visually consistent.',
        instructions: [
          'Inside Production Stage, open the Reference Library / Continuity Vault before generating scene frames.',
          'Generate and lock Nano Banana 3 reference portraits for each character and recurring location.',
          'Assign Gemini TTS (~10 cr/min), ElevenLabs, or Custom Cloned voices to every speaker and narrator.',
        ],
        keyTakeaway:
          'Locked Continuity Vault references are injected automatically into every Nano Banana 3 still and Omni video clip.',
        tryActionLabel: 'Open Cast References',
        tryActionEvent: 'vision:characters',
      },
      {
        id: 'ff-4',
        stepNumber: 4,
        title: 'Build Smart 4K Express Stills & Multitrack Audio',
        duration: '2 mins',
        contextId: 'production',
        screenshotSrc: '/images/help/virtual-production-screenshot.svg',
        focusHotspotNumber: 2,
        objective: 'Produce a complete voiced film with Nano Banana 3 keyframes, dialogue, SFX, and Lyria music.',
        instructions: [
          'Generate scene dialogue and Lyria background score first so segment pacing matches spoken timing.',
          'Iterate draft shots with Nano Banana 3 1K Draft (~5–7 cr), then commit final shots at 2K or Native 4K.',
          'Preview your full Smart 4K Express cut live in Screening Room (0 credits to preview) and verify timing.',
        ],
        keyTakeaway:
          'Smart 4K Express delivers broadcast 4K Ken Burns masters for ~$1/min wholesale—ideal for same-day review or final delivery.',
        tryActionLabel: 'Jump to Scene Keyframes',
        tryActionEvent: 'vision:scenes',
      },
      {
        id: 'ff-5',
        stepNumber: 5,
        title: 'Animate Hero Shots, Run Production Agent & Export',
        duration: '2 mins',
        contextId: 'final-cut',
        screenshotSrc: '/images/help/final-cut-screening-screenshot.svg',
        focusHotspotNumber: 1,
        objective: 'Upgrade key beats with Gemini Omni 1.2 Flash or Walk-Away Production Agent, then share or export.',
        instructions: [
          'Animate hero moments using Gemini Omni 1.2 Flash (Draft 360p/720p → 1-click Upscale to 1080p/4K), or launch Production Agent with Director Checkpoints.',
          'In Production Streams & Screening Room, blend motion clips, Smart 4K stills, and optional live-action uploads seamlessly.',
          'Share a free zero-login `/s/` screening link for timestamped comments, dub into 70+ languages, or export your normalized MP4 master.',
        ],
        keyTakeaway:
          'FlowDirector QA scores clips automatically and Production Streams blend stills and video so you can ship at any budget.',
        tryActionLabel: 'Preview in Screening Room',
        tryActionEvent: 'screening-room:preview',
      },
    ],
  },

  {
    id: 'continuity-mastery',
    title: 'Character & World Continuity Mastery',
    subtitle: 'Keep faces, multi-era outfits, locations, and props identical across 20+ scenes, multi-episode series, or client orders.',
    level: 'Essential',
    totalDuration: '6 mins',
    badgeColor: 'purple',
    outcome: 'Eliminate AI "face drift" using Nano Banana 3 anchors, Start/End keyframe locking, and Reusable Client Vaults.',
    steps: [
      {
        id: 'cm-1',
        stepNumber: 1,
        title: 'Approve Clean Nano Banana 3 Canonical Portraits',
        duration: '2 mins',
        contextId: 'production',
        screenshotSrc: '/images/help/virtual-production-screenshot.svg',
        focusHotspotNumber: 1,
        objective: 'Create rock-solid facial and wardrobe reference anchors in the Continuity Vault.',
        instructions: [
          'Open Character References in Production Stage (or Series Room for recurring casts).',
          'Specify age, distinct facial markers, hair, and signature wardrobe (or promote EXIF-stripped client photos from Continuity Quarantine).',
          'Lock canonical portraits before generating any scene frames—add separate era/wardrobe looks without losing face identity.',
        ],
        keyTakeaway: 'Specific silhouette and wardrobe cues ("cobalt dive suit with brass collar") lock diffusion models far more reliably than vague adjectives.',
        tryActionLabel: 'Open Character References',
        tryActionEvent: 'vision:characters',
      },
      {
        id: 'cm-2',
        stepNumber: 2,
        title: 'Lock Master Locations, Hero Props & Client Vaults',
        duration: '2 mins',
        contextId: 'production',
        screenshotSrc: '/images/help/virtual-production-screenshot.svg',
        focusHotspotNumber: 1,
        objective: 'Maintain consistent architectural layouts, lighting palettes, and recurring props.',
        instructions: [
          'Generate Location References for any room, exterior, or vehicle appearing across multiple scenes.',
          'Create Object References for hero props so scale, material, and details never morph between cuts.',
          'For repeat client work, save promoted references to your Reusable Client Reference Vault in Producer Hub.',
        ],
        keyTakeaway: 'Binding a Location Reference injects consistent architecture, lens geometry, and lighting color temperature across every beat.',
        tryActionLabel: 'Open Location References',
        tryActionEvent: 'vision:locations',
      },
      {
        id: 'cm-3',
        stepNumber: 3,
        title: 'Anchor Motion Clips with Start/End Frames & Self-Healing QA',
        duration: '2 mins',
        contextId: 'production',
        screenshotSrc: '/images/help/virtual-production-screenshot.svg',
        focusHotspotNumber: 3,
        objective: 'Prevent character morphing during Omni 1.2 Flash or Kling video clips and recover blocked takes instantly.',
        instructions: [
          'Inspect both Start and End Keyframes at 1K Draft before committing final 2K/4K anchors.',
          'Generate Gemini Omni 1.2 Flash motion clips (up to 10s FTV bookends or 15s REF ingredient shots) between locked anchors.',
          'If a dramatic shot triggers a safety filter, click "Investigate" for 1-click self-healing fixes or Creative Clips fallback (0 credits charged on failed upstream runs).',
        ],
        keyTakeaway: 'Start + End keyframe anchoring constrains motion trajectories so faces and wardrobes never drift mid-shot.',
        tryActionLabel: 'Open Keyframe Stage',
        tryActionEvent: 'production:scene-gallery',
      },
    ],
  },

  {
    id: 'animatic-first-savings',
    title: 'Smart 4K Express, Hybrid Mixing & Budget Control',
    subtitle: 'Cut per-episode compute by 50%–75% using Smart 4K Express, Documentary Hybrid mixing, Draft → Upscale, and Production Budget Manager.',
    level: 'Pro Strategy',
    totalDuration: '6 mins',
    badgeColor: 'emerald',
    outcome: 'Master wholesale compute economics (1.30×–1.40×), hybrid A-roll/still/motion blending, and live budget tracking.',
    steps: [
      {
        id: 'af-1',
        stepNumber: 1,
        title: 'Match Your Pipeline to Your Budget & Turnaround',
        duration: '2 mins',
        contextId: 'billing',
        screenshotSrc: '/images/help/credits-byok-screenshot.svg',
        focusHotspotNumber: 2,
        objective: 'Compare Smart 4K Express, Documentary Hybrid, and Full-Motion Omni unit economics.',
        instructions: [
          `Active monthly plans unlock unbundled wholesale compute: Creator Express ($${TIER_CATALOG.express.priceUsd}/mo · 1.40×), Creator Studio ($${TIER_CATALOG.starter.priceUsd}/mo · 1.35×), Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo · 1.35×), and Agency Scale ($${TIER_CATALOG.studio.priceUsd}/mo · 1.30×) plus $0.01/cr 12-month top-ups.`,
          'Smart 4K Express (80% NB3 2K + 20% Native 4K stills + Cloud Run 4K Ken Burns) runs ~$21 for a 15-min episode or ~$65 for a 50-min documentary.',
          'Documentary Hybrid (15%–20% Omni motion clips + 80%–85% Smart 4K stills + optional live-action A-roll footage) delivers prestige pacing at a fraction of 100% full-motion cost.',
        ],
        keyTakeaway: 'Open the Academy Credit Calculator before production to model exact credits across pipelines, pacing presets, and BYOK.',
        tryActionLabel: 'Open Credit Calculator',
        tryActionHref: '/dashboard/help?tab=calculator',
      },
      {
        id: 'af-2',
        stepNumber: 2,
        title: 'Use Draft Fast → 1-Click Upscale & 1K Draft Retakes',
        duration: '2 mins',
        contextId: 'production',
        screenshotSrc: '/images/help/virtual-production-screenshot.svg',
        focusHotspotNumber: 2,
        objective: 'Never pay 4K or 1080p full-motion rates on rejected drafts or creative explorations.',
        instructions: [
          'Keep retake drafts on Nano Banana 3 1K Draft (~5–7 cr) until framing and expressions are approved, then upgrade winners to 2K or Native 4K.',
          'For motion clips, generate fast 360p/720p Omni drafts first—then 1-click upscale only approved hero takes to 1080p or 4K.',
          'Use Gemini TTS (~10 cr/1k chars) for rapid narration drafts and reserve ElevenLabs or Custom Cloned Voices for final locked scripts.',
        ],
        keyTakeaway: 'Drafting low-res and upscaling only approved takes cuts rejected-take waste by more than 50%.',
        tryActionLabel: 'Jump to Production Stage',
        tryActionEvent: 'vision:scenes',
      },
      {
        id: 'af-3',
        stepNumber: 3,
        title: 'Track Live Spend & Schedule in Production Budget Manager',
        duration: '2 mins',
        contextId: 'production',
        screenshotSrc: '/images/help/virtual-production-screenshot.svg',
        focusHotspotNumber: 4,
        objective: 'Set hard project credit budgets, plan scene schedules, and monitor live variance against actuals.',
        instructions: [
          'Open the Production Budget Manager inside Production Stage to pick a method (Animatic First, Draft Production, Final Delivery, or Express Sprint).',
          'Save your credit budget cap and review the Schedule calendar to pace multi-scene deliveries across workdays.',
          'Check the Savings & BYOK panel anytime—or run Walk-Away Production Agent with "Pause After Pre-Vis" so you approve before video spend.',
        ],
        keyTakeaway: 'Budget Manager reconciles live actuals against your remaining scenes so projects never surprise your balance.',
        tryActionLabel: 'Open Production Agent',
        tryActionEvent: 'sceneflow:open-production-builder',
      },
    ],
  },

  {
    id: 'series-and-global-dubbing',
    title: 'Multi-Episode Series & 70+ Language Global Release',
    subtitle: 'Scale a recurring show universe with PM Series Delegation and publish simultaneously across 70+ dubbed languages.',
    level: 'Showrunner',
    totalDuration: '6 mins',
    badgeColor: 'amber',
    outcome: 'Build a reusable Series Bible, delegate episodes to PMs, and multiply global viewership with stem-separated dubbing.',
    steps: [
      {
        id: 'sg-1',
        stepNumber: 1,
        title: 'Architect Your Season & Delegate Series in Series Room',
        duration: '3 mins',
        contextId: 'series',
        screenshotSrc: '/images/help/series-studio-screenshot.svg',
        focusHotspotNumber: 1,
        objective: 'Create a shared Story Bible that feeds 10–40 episodes with zero duplicate character setup.',
        instructions: [
          'Open Series Room (/dashboard/series) and generate your multi-episode season arc and shared cast.',
          'Lock canonical cast portraits, custom/neural voices, and master locations in the Series Bible so Episode 2+ inherits them for 0 extra setup credits.',
          'Running an agency? Delegate the entire Series to a dedicated Project Manager inside Producer & Team so they see every episode automatically.',
        ],
        keyTakeaway: 'Every episode inherits your locked Series Bible cast and locations with zero duplicate reference generation.',
        tryActionLabel: 'Open Series Room',
        tryActionHref: '/dashboard/series',
      },
      {
        id: 'sg-2',
        stepNumber: 2,
        title: 'Stem-Separated 70+ Language Dubbing & Cloud Run 4K Export',
        duration: '3 mins',
        contextId: 'final-cut',
        screenshotSrc: '/images/help/final-cut-screening-screenshot.svg',
        focusHotspotNumber: 2,
        objective: 'Localize dialogue and synced SRT/VTT captions without re-rendering any visual frames.',
        instructions: [
          'In Production Streams / Screening Room, open the Language switcher below the master player.',
          'Select target languages (Spanish, Portuguese, Mandarin, Hindi, Arabic, Thai, Japanese, Korean, German, French, and 70+ total).',
          'SceneFlow translates timing-matched dialogue, preserves each character’s voice identity, keeps SFX & Lyria music untouched, and renders normalized Cloud Run 4K/1080p MP4 masters.',
        ],
        keyTakeaway: 'Dubbing reuses 100% of your rendered visuals—adding international tracks costs pennies per finished minute.',
        tryActionLabel: 'Preview Screening Room',
        tryActionEvent: 'screening-room:preview',
      },
    ],
  },

  {
    id: 'white-label-agency-scale',
    title: 'White-Label VSP Studio & Multi-PM Agency Operations',
    subtitle: 'Launch a high-margin Video Service Provider business with Service-in-a-Box Playbooks, Continuity Quarantine, Blueprint Funnel, Live Queue, and Kanban SLA.',
    level: 'Agency Scale',
    totalDuration: '8 mins',
    badgeColor: 'emerald',
    outcome: 'Operate branded client portals, price orders with margin guardrails, manage PM teams, and maintain Vault storage hygiene.',
    steps: [
      {
        id: 'wl-1',
        stepNumber: 1,
        title: 'Run the 4-Step Producer Launchpad & Branded Portals',
        duration: '2 mins',
        contextId: 'producer',
        screenshotSrc: '/images/help/credits-byok-screenshot.svg',
        focusHotspotNumber: 1,
        objective: 'Brand your white-label studio, apply a Service-in-a-Box vertical rate card, and configure Delivery Policies.',
        instructions: [
          'Open Producer & Team (/dashboard/producer) and complete the 4-Step Producer Launchpad: accept the Producer Addendum, upload your logo & palette, and pick a flagship vertical (Video Memoirs, Real Estate, Corporate SOPs, or Brand Stories).',
          'Configure Storyboard MP4 delivery policy (watermarked preview vs paid add-on checkout URL), sample showcase videos, and reusable Production Agent Workflow Templates.',
          'Copy the ready-to-send 20% referral partner pitch email and rate card tailored to your studio brand.',
        ],
        keyTakeaway: 'Every client touchpoint—Intake, Blueprint Pass, Continuity Upload, and Screening Room—runs 100% under your brand with zero client login.',
        tryActionLabel: 'Open Producer & Team',
        tryActionHref: '/dashboard/producer',
      },
      {
        id: 'wl-2',
        stepNumber: 2,
        title: 'Collect Client Stories, Quarantine Photos & Set Credit Ceilings',
        duration: '2 mins',
        contextId: 'producer',
        screenshotSrc: '/images/help/credits-byok-screenshot.svg',
        focusHotspotNumber: 2,
        objective: 'Mint branded intake links with hard credit ceilings and promote EXIF-stripped photos safely.',
        instructions: [
          'In Producer Hub → Client Intake, generate a hosted link or website <iframe> embed pre-configured with client retail price, max revision rounds, and hard credit cap.',
          'Use the Credit Calculator’s VSP Client Quote & Margin panel to confirm 65%–85%+ net margin before locking the order ceiling.',
          'Review uploaded client family/brand photos in Continuity Quarantine (EXIF GPS automatically stripped + digital likeness consent logged) and promote winners into the Reusable Client Vault.',
        ],
        keyTakeaway: 'Hard credit ceilings and signed Blueprint Passes stop revision creep before motion video credits are ever spent.',
        tryActionLabel: 'Open VSP Margin Calculator',
        tryActionHref: '/dashboard/help?tab=calculator',
      },
      {
        id: 'wl-3',
        stepNumber: 3,
        title: 'Scale Multi-PM Delivery with Kanban SLA & Live Queue',
        duration: '2 mins',
        contextId: 'agency-ops',
        screenshotSrc: '/images/help/dashboard-command-screenshot.svg',
        focusHotspotNumber: 4,
        objective: 'Coordinate multiple PMs, 0-credit QA Reviewers, and autonomous Production Agent runs.',
        instructions: [
          `Invite up to ${TIER_CATALOG.pro.collaborationSeats} seats (Operator Pro) or ${TIER_CATALOG.studio.collaborationSeats} seats (Agency Scale) with monthly PM credit caps and 14-locale auto-routing.`,
          'Track every client order on the 6-Column Kanban Board (/dashboard/projects) with SLA aging alerts, vertical/locale filters, and bulk PM assignment.',
          'Open Agency Ops (/dashboard/clients) → Production Queue to approve paused Production Agent Director Checkpoints and resolve QA flags.',
        ],
        keyTakeaway: 'Team members toggle between personal and agency workspaces cleanly via the header Workspace Switcher.',
        tryActionLabel: 'Open Projects Kanban',
        tryActionHref: '/dashboard/projects',
      },
      {
        id: 'wl-4',
        stepNumber: 4,
        title: 'Convert Blueprint Funnel Leads & Run 1-Click Vault Purge',
        duration: '2 mins',
        contextId: 'agency-ops',
        screenshotSrc: '/images/help/dashboard-command-screenshot.svg',
        focusHotspotNumber: 3,
        objective: 'Close pending client Blueprints and keep Vault storage lean across hundreds of deliveries.',
        instructions: [
          'In Agency Ops (/dashboard/clients) → Blueprint Funnel, send 1-click follow-up nudges or grant +3 Blueprint iterations to stalled prospects.',
          'Inspect PM Workload & Margin Scorecard to compare client revenue, credit burn, and SLA health per Project Manager.',
          'Switch to Storage Hygiene and click 1-Click Draft Purge on delivered orders to reclaim Vault GB while preserving final masters and locked cast references.',
        ],
        keyTakeaway: 'Routine Draft Purges keep high-volume studios comfortably inside their 150 GB (Pro) or 750 GB (Agency Scale) Vault.',
        tryActionLabel: 'Open Agency Ops',
        tryActionHref: '/dashboard/clients',
      },
    ],
  },

  {
    id: 'property-tours-360',
    title: 'True-Space 360° Property Tours for Real Estate',
    subtitle: 'Convert MLS listing photos into interactive N/E/S/W 360° tours with Virtual Declutter, Designer Staging, Cloned Agent Voice/Video PiP, and buyer leads.',
    level: 'Pro Strategy',
    totalDuration: '5 mins',
    badgeColor: 'cyan',
    outcome: 'Scope, build, embed, and monetize interactive 360° real estate & hospitality property tours.',
    steps: [
      {
        id: 'pt-1',
        stepNumber: 1,
        title: 'Scope Listing Credits & Margins with Tour Pricing Calculator',
        duration: '1 min',
        contextId: 'property-tours',
        screenshotSrc: '/images/help/virtual-production-screenshot.svg',
        focusHotspotNumber: 4,
        objective: 'Pick room count, staging layers, agent narration mode, and languages before generating.',
        instructions: [
          'Open Property Tours (/dashboard/property-tours) or the 360° Property Tour mode inside the Academy Credit Calculator.',
          'Choose a preset (Condo Starter, Family Home, Architectural Residence, or Luxury Estate) to preview exact credit cost and VSP client margin.',
          'Optional: click "Launch Malibu Demo" on /dashboard/property-tours to explore a complete interactive N/E/S/W luxury tour.',
        ],
        keyTakeaway: 'You know exact compute cost and turnaround time up front—turning single MLS shoots into repeat monthly broker retainers.',
        tryActionLabel: 'Open Property Tours Hub',
        tryActionHref: '/dashboard/property-tours',
      },
      {
        id: 'pt-2',
        stepNumber: 2,
        title: 'Generate N/E/S/W Rooms, Virtual Declutter & Designer Staging',
        duration: '2 mins',
        contextId: 'property-tours',
        screenshotSrc: '/images/help/virtual-production-screenshot.svg',
        focusHotspotNumber: 2,
        objective: 'Turn cluttered or vacant listing photos into navigable 360° rooms with live style toggles.',
        instructions: [
          'Create a new Property Tour with address, price, beds/baths, and square footage, then upload anchor listing photos per room.',
          'Generate North, East, South, and West compass views linked by spatial navigation hotspots.',
          'Add Virtual Declutter plus up to 3 toggleable Designer Staging styles so buyers compare As-Is vs. Staged live.',
        ],
        keyTakeaway: 'Architectural windows, floors, and room geometry remain anchored across every compass angle and staging style.',
        tryActionLabel: 'Build a Property Tour',
        tryActionHref: '/dashboard/property-tours',
      },
      {
        id: 'pt-3',
        stepNumber: 3,
        title: 'Add Multilingual Agent Voice / PiP, Embed & Capture Leads',
        duration: '2 mins',
        contextId: 'property-tours',
        screenshotSrc: '/images/help/virtual-production-screenshot.svg',
        focusHotspotNumber: 3,
        objective: 'Publish a hosted /tour/[slug] walkthrough, embed on broker sites, and capture buyer inquiries.',
        instructions: [
          'Choose Studio Voiceover, Cloned Agent Voice, or Cloned Agent Video PiP on hero rooms—and localize for international buyers.',
          'Publish the tour and click "Copy Embed" to paste a responsive <iframe> onto any broker website or property microsite.',
          'Track total tour views and buyer lead submissions directly from your Property Tours Hub.',
        ],
        keyTakeaway: 'Responsive iframe embeds and multilingual narration differentiate your real estate VSP offering from standard photo slideshows.',
        tryActionLabel: 'Estimate Tour Pricing',
        tryActionHref: '/dashboard/help?tab=calculator',
      },
    ],
  },
]

// =============================================================================
// 3. ROLE-BASED CREATOR & VSP PLAYBOOKS
// =============================================================================

export const CREATOR_PLAYBOOKS: CreatorPlaybook[] = [
  {
    id: 'storyteller-author',
    track: 'creator',
    persona: 'First-Time Storyteller & Author',
    tagline: 'I have a book, script, or vivid story in my head—and zero filmmaking or editing experience.',
    recommendedPlan: `Explorer ($${TIER_CATALOG.explorer.priceUsd}) → Creator Starter ($${TIER_CATALOG.hobbyist.priceUsd} PAYG)`,
    recommendedPlanHref: '/dashboard/settings/billing',
    launchHref: '/dashboard/studio/new-project',
    launchLabel: 'Start Film Blueprint',
    iconName: 'BookOpen',
    workflowSummary:
      'Let SceneFlow act as your screenwriter, storyboard artist, voice cast, and sound designer. Start with Smart 4K Express so 100% of your focus stays on story emotion.',
    managementTools: [
      { label: 'Blueprint Room', href: '/dashboard/studio/new-project' },
      { label: 'Billing & PAYG Packs', href: '/dashboard/settings/billing' },
    ],
    calculatorPreset: {
      mode: 'production',
      durationMinutes: 5,
      pipeline: 'smart_4k_express',
      pacingPreset: 'standard_doc',
      languages: 1,
      tierName: 'hobbyist',
    },
    milestones: [
      {
        phase: '1. Blueprint Room & Cost Scope',
        action: 'Paste a book chapter or 2-sentence premise, check the Blueprint Cost Estimator, and apply Audience Resonance™ 1-Click Fixes until your score hits 82+.',
        creditTip: 'Spend ~45 credits perfecting story beats before generating visuals.',
      },
      {
        phase: '2. Continuity Vault & Voices',
        action: 'Lock canonical Nano Banana 3 character portraits and assign Gemini TTS (~10 cr/min) or expressive neural voices.',
        creditTip: '1K Draft retakes let you explore looks for ~5–7 cr per frame.',
      },
      {
        phase: '3. Smart 4K Express Master',
        action: 'Render your voiced Smart 4K Express cut and watch it in Screening Room—then selectively animate hero moments later if desired.',
        creditTip: 'Zero monthly commitment with 12-month Creator Starter PAYG credits.',
      },
    ],
  },
  {
    id: 'indie-chapter-creator',
    track: 'creator',
    persona: 'Weekly YouTube & Documentary Hybrid Creator',
    tagline: 'I release serialized chapters, mysteries, or video essays and want predictable wholesale compute.',
    recommendedPlan: `Creator Express ($${TIER_CATALOG.express.priceUsd}/mo · 1.40×) or Creator Studio ($${TIER_CATALOG.starter.priceUsd}/mo · 1.35×)`,
    recommendedPlanHref: '/dashboard/settings/billing',
    launchHref: '/dashboard/series',
    launchLabel: 'Open Series Room',
    iconName: 'Film',
    workflowSummary:
      'Lock your recurring host, cast, and locations once in Series Room, blend live-action A-roll with Smart 4K Express & 15% Documentary Hybrid Omni clips, and track budgets in Production Budget Manager.',
    managementTools: [
      { label: 'Series Room', href: '/dashboard/series' },
      { label: 'Projects Pipeline', href: '/dashboard/projects' },
      { label: 'Plans & Wholesale Top-Ups', href: '/dashboard/settings/billing' },
    ],
    calculatorPreset: {
      mode: 'production',
      durationMinutes: 15,
      pipeline: 'doc_hybrid_15',
      pacingPreset: 'standard_doc',
      languages: 2,
      tierName: 'starter',
    },
    milestones: [
      {
        phase: '1. Shared Series Bible',
        action: 'Define recurring cast, custom voice clones, and master sets once in Series Room so Episode 2+ costs 0 credits for character setup.',
        creditTip: 'Shared Series Vault eliminates duplicate reference generation across episodes.',
      },
      {
        phase: '2. Smart 4K Express + 15% Omni Hybrid',
        action: 'Use Smart 4K Express (~$21/15-min ep wholesale) or Documentary Hybrid (15% Gemini Omni 1.2 Flash 360p/720p Draft → Upscale + 85% Smart 4K stills + live A-roll).',
        creditTip: '1.35×–1.40× wholesale compute + $0.01/cr 12-month top-ups cut compute 30%–35%.',
      },
      {
        phase: '3. Budget Manager & Global Dubs',
        action: 'Track scene actuals and delivery dates in Production Budget Manager, share free `/s/` links with patrons, and add dubbed tracks in Screening Room.',
        creditTip: 'Stem-separated dubbing reuses 100% of visuals at 0 extra video cost.',
      },
    ],
  },
  {
    id: 'series-showrunner',
    track: 'vsp',
    persona: 'Solo White-Label VSP: Memoirs, Brand Films & SOPs',
    tagline: 'I deliver client films (family memoirs, founder brand stories, corporate training) under my own brand with 75%–85% gross margins.',
    recommendedPlan: `Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo · ${TIER_CATALOG.pro.credits.toLocaleString()} cr · 1.35× wholesale)`,
    recommendedPlanHref: '/dashboard/settings/billing',
    launchHref: '/dashboard/producer',
    launchLabel: 'Open Producer Launchpad',
    iconName: 'Layers',
    workflowSummary:
      'Run the 4-Step Producer Launchpad & Service-in-a-Box Playbooks: mint branded client intake links with hard credit caps, collect EXIF-stripped photos in Continuity Quarantine, and deliver via white-label Screening Room portals.',
    managementTools: [
      { label: 'Producer Launchpad & Intake', href: '/dashboard/producer' },
      { label: 'Client CRM & Blueprint Funnel', href: '/dashboard/clients' },
      { label: 'Projects Kanban', href: '/dashboard/projects' },
    ],
    calculatorPreset: {
      mode: 'production',
      durationMinutes: 30,
      pipeline: 'smart_4k_express',
      pacingPreset: 'archival_memoir',
      languages: 1,
      tierName: 'pro',
      clientRetailUsd: 349,
      includedRevisions: 2,
    },
    milestones: [
      {
        phase: '1. Producer Launchpad & Branded Intake',
        action: 'Set studio logo/colors in Producer Hub (/dashboard/producer), apply a Service-in-a-Box rate card ($149–$950+), and send a zero-login Intake Link (or website iframe embed) + 20% partner pitch.',
        creditTip: 'Zero-login Client Intake, Blueprint Pass & Screening Room cost 0 credits.',
      },
      {
        phase: '2. Continuity Quarantine & Hard Credit Ceiling',
        action: 'Clients upload family/brand photos (EXIF GPS auto-stripped + digital likeness consent signed). Promote winners to Reusable Client Vault and lock a hard credit ceiling from the VSP Margin Calculator.',
        creditTip: '30-min Express 4K Memoir compute is ~$32–$51 vs. $299–$399 client fee.',
      },
      {
        phase: '3. Storyboard MP4 Policy, Blueprint Funnel & Delivery',
        action: 'Close pending leads in Agency Ops → Blueprint Funnel with 1-click nudges, configure optional Storyboard MP4 add-on upsells, and deliver 4K masters + 70+ language dubs.',
        creditTip: 'Unlocks $250 Bulk Add-On packs ($0.01/cr) + Vertex AI BYOK (20% fee).',
      },
    ],
  },
  {
    id: 'vsp-real-estate-tours',
    track: 'vsp',
    persona: 'Real Estate & Hospitality 360° Tour Studio',
    tagline: 'I partner with brokers, MLS photographers, and boutique hotels to turn listing stills into interactive 360° tours & narrated walkthroughs.',
    recommendedPlan: `Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo · 25 Client Portals + 360° Tours)`,
    recommendedPlanHref: '/dashboard/settings/billing',
    launchHref: '/dashboard/property-tours',
    launchLabel: 'Open 360° Property Tours',
    iconName: 'Compass',
    workflowSummary:
      'Combine True-Space 360° Property Tours (N/E/S/W room blueprints, Virtual Declutter, Designer Staging, Cloned Agent Voice/Video PiP) with branded iframe embeds and monthly broker retainers.',
    managementTools: [
      { label: '360° Property Tours Hub', href: '/dashboard/property-tours' },
      { label: 'Producer Brand & Partner Pitch', href: '/dashboard/producer' },
      { label: 'Client CRM & Billing', href: '/dashboard/clients' },
    ],
    calculatorPreset: {
      mode: 'property-tour',
      tourPresetId: 'family_home',
    },
    milestones: [
      {
        phase: '1. Scope & Price with Tour Pricing Calculator',
        action: 'Pick a Condo Starter, Family Home, Architectural Residence, or Luxury Estate preset to forecast exact room credits, staging layers, agent narration, and broker retail margin before starting.',
        creditTip: 'Load the 360° Property Tour Calculator tab directly from this playbook.',
      },
      {
        phase: '2. Build N/E/S/W Rooms & Designer Staging',
        action: 'Upload MLS stills in /dashboard/property-tours, generate compass-linked rooms, and add toggleable Virtual Declutter + up to 3 Designer Interior Styles.',
        creditTip: 'Zero extra on-site shoot time—turn existing MLS stills into 24h deliverables.',
      },
      {
        phase: '3. Cloned Agent Voice/PiP, Embed & Buyer Leads',
        action: 'Add Studio Voiceover, Cloned Broker Voice, or Agent Video PiP in multiple buyer languages, copy the responsive <iframe> for the broker site, and capture buyer leads.',
        creditTip: 'Pitch real estate photography partners on a 20% wholesale referral margin.',
      },
    ],
  },
  {
    id: 'hybrid-agency-studio',
    track: 'vsp',
    persona: 'Multi-PM White-Label Agency & Production House',
    tagline: 'We run 25–200+ client productions across multiple Project Managers with custom domains, SLA Kanban, Live Queue, and 15% BYOK.',
    recommendedPlan: `Agency Scale Studio ($${TIER_CATALOG.studio.priceUsd}/mo · ${TIER_CATALOG.studio.credits.toLocaleString()} cr · 1.30× + 15% BYOK)`,
    recommendedPlanHref: '/dashboard/settings/billing',
    launchHref: '/dashboard/clients',
    launchLabel: 'Open Agency Ops',
    iconName: 'Building2',
    workflowSummary:
      'Coordinate 10 PM & 0-credit QA seats with 14-locale auto-routing, 6-Column Projects Kanban, Agency Ops 5-tab command center, reusable Production Agent templates, 750 GB Client Vault, and lowest 1.30× wholesale / 15% BYOK economics.',
    managementTools: [
      { label: 'Clients & Agency Ops', href: '/dashboard/clients' },
      { label: 'Projects 6-Column Kanban', href: '/dashboard/projects' },
      { label: 'Producer & Team RBAC', href: '/dashboard/producer' },
      { label: 'Vertex AI BYOK Settings', href: '/dashboard/settings/byok' },
    ],
    calculatorPreset: {
      mode: 'production',
      durationMinutes: 50,
      pipeline: 'doc_hybrid_15',
      pacingPreset: 'standard_doc',
      languages: 3,
      tierName: 'studio',
      byok: false,
      clientRetailUsd: 1200,
      includedRevisions: 2,
    },
    milestones: [
      {
        phase: '1. Multi-PM RBAC, Locale Auto-Routing & Workflow Templates',
        action: 'Invite PMs with monthly credit caps and 0-credit QA Reviewers in /dashboard/producer, configure 14-locale auto-routing, save Production Agent Workflow Templates, and connect your Custom Domain.',
        creditTip: 'Staff toggle between personal and agency workspaces via the header Workspace Switcher.',
      },
      {
        phase: '2. 6-Column Kanban SLA, Series Delegation & Live Queue',
        action: 'Manage all client orders on /dashboard/projects Kanban, delegate full seasons in Series Room, and clear paused Production Agent checkpoints in Agency Ops → Production Queue.',
        creditTip: 'QA Reviewers verify continuity and Screening Room cuts with 0 credit spend.',
      },
      {
        phase: '3. PM Margin Scorecard, 15% BYOK & 1-Click Vault Purge',
        action: 'Connect corporate Google Vertex AI BYOK (15% Agency Scale fee), audit client margins in PM Scorecard, and run 1-Click Draft Purge in Storage Hygiene to reclaim Vault GB.',
        creditTip: '1.30× agency wholesale rate + $250 Bulk Packs ($0.01/cr) maximize agency gross margin.',
      },
    ],
  },
]

// =============================================================================
// 4. INTERACTIVE CREDIT & PRODUCTION ESTIMATOR PRESETS
// =============================================================================

export const ACADEMY_UNIFIED_PRESETS: AcademyUnifiedPreset[] = [
  {
    id: 'teaser-express',
    label: '2-Min Trailer / Concept Teaser',
    track: 'creator',
    runtimeLabel: '2 min · Smart 4K Express',
    durationMinutes: 2,
    pipeline: 'smart_4k_express',
    pacingPreset: 'fast_youtube',
    languages: 1,
    tierName: 'hobbyist',
    description: `Fast concept validation on Explorer ($${TIER_CATALOG.explorer.priceUsd}) or Creator Starter ($${TIER_CATALOG.hobbyist.priceUsd} PAYG).`,
  },
  {
    id: 'youtube-ep-15m',
    label: '15-Min YouTube Smart 4K Episode',
    track: 'creator',
    runtimeLabel: '15 min · Smart 4K Express',
    durationMinutes: 15,
    pipeline: 'smart_4k_express',
    pacingPreset: 'standard_doc',
    languages: 1,
    tierName: 'express',
    description: `Same-Day 4K storytelling sweet spot on Creator Express ($${TIER_CATALOG.express.priceUsd}/mo · 1.40× wholesale).`,
  },
  {
    id: 'doc-hybrid-50m',
    label: '50-Min Documentary Hybrid',
    track: 'creator',
    runtimeLabel: '50 min · 15% Omni + 85% Smart 4K',
    durationMinutes: 50,
    pipeline: 'doc_hybrid_15',
    pacingPreset: 'standard_doc',
    languages: 2,
    tierName: 'starter',
    description: `Feature documentary pacing on Creator Studio ($${TIER_CATALOG.starter.priceUsd}/mo · 1.35× wholesale) with 2 languages.`,
  },
  {
    id: 'vsp-memoir-30m',
    label: '30-Min VSP Family Memoir',
    track: 'vsp',
    runtimeLabel: '30 min · Archival Express · $349 Retail',
    durationMinutes: 30,
    pipeline: 'smart_4k_express',
    pacingPreset: 'archival_memoir',
    languages: 1,
    tierName: 'pro',
    clientRetailUsd: 349,
    includedRevisions: 2,
    description: `Flagship Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo) Service-in-a-Box client memoir with 80%+ gross margin.`,
  },
  {
    id: 'vsp-training-10m',
    label: '10-Min Multilingual Corporate SOP',
    track: 'vsp',
    runtimeLabel: '10 min · Hybrid Pro · 3 Langs · $950 Retail',
    durationMinutes: 10,
    pipeline: 'doc_hybrid_20',
    pacingPreset: 'standard_doc',
    languages: 3,
    tierName: 'pro',
    clientRetailUsd: 950,
    includedRevisions: 2,
    description: 'High-margin B2B workforce training module localized in 3 languages with locked presenter continuity.',
  },
  {
    id: 'agency-full-motion-10m',
    label: '10-Min Full-Motion Omni Master',
    track: 'vsp',
    runtimeLabel: '10 min · 100% Omni 1080p · Agency Scale',
    durationMinutes: 10,
    pipeline: 'full_motion_1080p',
    pacingPreset: 'cinematic_omni',
    languages: 3,
    tierName: 'studio',
    clientRetailUsd: 1500,
    includedRevisions: 2,
    description: `Prestige full-motion production on Agency Scale ($${TIER_CATALOG.studio.priceUsd}/mo · 1.30× wholesale).`,
  },
]

export const CREDIT_ESTIMATOR_PRESETS: CreditEstimatorPreset[] = [
  {
    id: 'short-teaser',
    label: '90-Sec Concept Teaser / Trailer',
    runtimeLabel: '~1.5 mins (5 scenes)',
    sceneCount: 5,
    keyframePairsPerScene: 2,
    videoClipsPerScene: 1,
    languagesCount: 1,
    description: `Ideal for testing a new story concept on the $${TIER_CATALOG.explorer.priceUsd} Explorer trial or Creator Starter ($${TIER_CATALOG.hobbyist.priceUsd} PAYG).`,
  },
  {
    id: 'indie-chapter',
    label: '4-Min Serialized Chapter (Hybrid Cut)',
    runtimeLabel: '~4 mins (8 scenes)',
    sceneCount: 8,
    keyframePairsPerScene: 3,
    videoClipsPerScene: 1,
    languagesCount: 2,
    description: `The sweet spot for Creator Studio ($${TIER_CATALOG.starter.priceUsd}/mo) creators combining rich keyframes with hero motion video shots.`,
  },
  {
    id: 'cinema-episode',
    label: '8-Min Full-Motion Episode',
    runtimeLabel: '~8 mins (12 scenes)',
    sceneCount: 12,
    keyframePairsPerScene: 3,
    videoClipsPerScene: 3,
    languagesCount: 4,
    description: `Designed for Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo) studios producing full motion video episodes with 4-language dubbing.`,
  },
  {
    id: 'season-production',
    label: '10-Episode Season Arc (Agency Scale)',
    runtimeLabel: '~60 mins total (80 scenes)',
    sceneCount: 80,
    keyframePairsPerScene: 3,
    videoClipsPerScene: 2,
    languagesCount: 6,
    description: `Full season production on Agency Scale Studio ($${TIER_CATALOG.studio.priceUsd}/mo) with shared Series Bible continuity and global localization.`,
  },
]

export function calculateEstimatedCredits(params: {
  sceneCount: number
  keyframePairsPerScene: number
  videoClipsPerScene: number
  languagesCount: number
}) {
  const blueprintAndResonance = 65 // Treatment (25) + Resonance (20) + Breakdown (20)
  const continuityRefs = 75 // ~5 character & location references
  const keyframesCost = params.sceneCount * params.keyframePairsPerScene * 2 * 12 // 12 cr per keyframe
  const audioAndScoreCost = params.sceneCount * 14 // Dialogue + SFX + Music per scene
  const videoMotionCost = params.sceneCount * params.videoClipsPerScene * 110 // Avg 110 cr per motion video clip
  const dubbingCost = Math.max(0, params.languagesCount - 1) * params.sceneCount * 4
  const exportCost = 25

  const animaticTotal = blueprintAndResonance + continuityRefs + keyframesCost + audioAndScoreCost
  const fullProductionTotal = animaticTotal + videoMotionCost + dubbingCost + exportCost

  let recommendedTier = `Explorer ($${TIER_CATALOG.explorer.priceUsd} Trial • ${TIER_CATALOG.explorer.credits.toLocaleString()} cr)`
  let recommendedTierHref = '/dashboard/settings/billing?checkoutTier=explorer'
  if (fullProductionTotal > TIER_CATALOG.pro.credits) {
    recommendedTier = `Studio — Agency Scale ($${TIER_CATALOG.studio.priceUsd}/mo • ${TIER_CATALOG.studio.credits.toLocaleString()} cr)`
    recommendedTierHref = '/dashboard/settings/billing?checkoutTier=studio'
  } else if (fullProductionTotal > TIER_CATALOG.hobbyist.credits) {
    recommendedTier = `Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo • ${TIER_CATALOG.pro.credits.toLocaleString()} cr)`
    recommendedTierHref = '/dashboard/settings/billing?checkoutTier=pro'
  } else if (fullProductionTotal > TIER_CATALOG.starter.credits) {
    recommendedTier = `Creator Starter PAYG ($${TIER_CATALOG.hobbyist.priceUsd} PAYG • ${TIER_CATALOG.hobbyist.credits.toLocaleString()} cr)`
    recommendedTierHref = '/dashboard/settings/billing?checkoutTier=hobbyist'
  } else if (fullProductionTotal > TIER_CATALOG.express.credits) {
    recommendedTier = `Creator Studio ($${TIER_CATALOG.starter.priceUsd}/mo • ${TIER_CATALOG.starter.credits.toLocaleString()} cr)`
    recommendedTierHref = '/dashboard/settings/billing?checkoutTier=starter'
  } else if (fullProductionTotal > TIER_CATALOG.explorer.credits) {
    recommendedTier = `Creator Express ($${TIER_CATALOG.express.priceUsd}/mo • ${TIER_CATALOG.express.credits.toLocaleString()} cr)`
    recommendedTierHref = '/dashboard/settings/billing?checkoutTier=express'
  }

  return {
    blueprintAndResonance,
    continuityRefs,
    keyframesCost,
    audioAndScoreCost,
    videoMotionCost,
    dubbingCost,
    exportCost,
    animaticTotal,
    fullProductionTotal,
    recommendedTier,
    recommendedTierHref,
  }
}

// =============================================================================
// 5. SEARCHABLE KNOWLEDGE BASE ARTICLES
// =============================================================================

export const HELP_KNOWLEDGE_ARTICLES: HelpKnowledgeArticle[] = [
  {
    id: 'kb-blueprint-80',
    category: 'blueprint',
    title: 'How Audience Resonance™ & Blueprint Cost Estimator Work Together',
    summary: 'Validate story structure to 80/100+, lock your delivery budget, and collect zero-login Blueprint Pass approval before production.',
    readTime: '3 min read',
    tags: ['blueprint', 'audience resonance', 'score', 'script', 'pacing', 'greenlight', 'cost estimator', 'blueprint pass'],
    bullets: [
      'Audience Resonance simulates viewer reception across Emotional Hook, Pacing, Character Stakes, Originality, and Visual Cinema Potential, generating 1-click fixes and Guided Revisions.',
      'The built-in Blueprint Cost Estimator forecasts exact production credits for Smart 4K Express, Hybrid, or Full-Motion Omni—plus VSP Client Quote & Profit Margin ceilings.',
      'Share a zero-login Blueprint Pass link with collaborators or clients for written sign-off before converting to a scene-by-scene production script.',
    ],
    proTip: 'Run Audience Resonance once after your initial treatment, apply recommended fixes to reach 80+, and save your budget cap before clicking Start Production.',
  },
  {
    id: 'kb-smart-4k-budget-engine',
    category: 'billing',
    title: 'Smart 4K Express, Wholesale Compute & Unified Credit Calculator',
    summary: 'Understand unbundled wholesale multipliers (1.30×–1.40×), Nano Banana 3 stills, Draft→Upscale video, and Production Budget Manager.',
    readTime: '4 min read',
    tags: ['smart 4k express', 'credit calculator', 'wholesale', 'budget manager', 'nano banana', 'omni', 'upscale', 'hybrid', 'margin'],
    bullets: [
      'Smart 4K Express combines 80% Nano Banana 3 2K + 20% Native 4K hero stills with 1K draft retakes and Cloud Run 4K Ken Burns mastering (~$1/min wholesale; ~$21 per 15-min episode).',
      'Documentary Hybrid blends 15%–20% Gemini Omni 1.2 Flash motion clips (Draft 360p/720p → 1-click Upscale to 1080p/4K) with 80%–85% Smart 4K stills and optional live-action A-roll.',
      'Production Budget Manager inside Production Stage tracks live spend actuals, scene schedules, and hard credit caps—synced to the same unified engine powering the Academy Credit Calculator.',
    ],
    proTip: 'Active monthly plans unlock 1.40× (Express), 1.35× (Creator Studio / Operator Pro), and 1.30× (Agency Scale) wholesale compute plus $0.01/cr 12-month top-ups.',
  },
  {
    id: 'kb-production-agent',
    category: 'production',
    title: 'Walk-Away Production Agent, Checkpoints & Workflow Templates',
    summary: 'Automate Pre-Vis, Clips, Scenes, Master, and Promo with Director Checkpoints, reusable VSP templates, and Creative fallback.',
    readTime: '4 min read',
    tags: ['production agent', 'automation', 'walk away', 'creative clips', 'policy', 'checkpoints', 'workflow templates', 'production queue'],
    bullets: [
      'Launch Production Agent to run All Scenes, a Chapter, or Custom Scenes across Pre-Vis, Clips, Scenes, Master, Localize, and Promo stages—or reuse saved VSP Workflow Templates.',
      'If a dramatic shot triggers a standard safety filter, the agent softens Shot Direction and seamlessly falls back to frame-anchored Creative Clips so batches never stall.',
      'Set Director Checkpoints (Pause After Pre-Vis or Pause After Each Scene) and monitor every client job centrally from Agency Ops → Live Production Queue.',
    ],
    proTip: 'Use "Pause After Pre-Vis" on new scripts to review the voiced Smart 4K animatic in Screening Room before spending motion video credits.',
  },
  {
    id: 'kb-continuity-lock',
    category: 'production',
    title: 'Preventing Character Drift with Continuity Vault™ & Client Vaults',
    summary: 'Lock faces, multi-era wardrobes, voices, and recurring locations across episodes and repeat client orders.',
    readTime: '4 min read',
    tags: ['continuity', 'characters', 'wardrobe', 'locations', 'reference library', 'keyframes', 'quarantine', 'exif'],
    bullets: [
      'Generate and approve Nano Banana 3 Character Portraits and Location References BEFORE rendering scene shots.',
      'Every tagged character automatically binds their locked facial anchor and wardrobe notes into Nano Banana 3 stills and Gemini Omni 1.2 Flash video prompts.',
      'For multi-episode shows, lock recurring cast in Series Room; for VSP clients, promote EXIF-stripped uploads from Continuity Quarantine into your Reusable Client Reference Vault.',
    ],
    proTip: 'Give characters a distinct silhouette and color signature (e.g., "crimson bomber jacket, silver glasses") for rock-solid recall across scenes.',
  },
  {
    id: 'kb-keyframes-vs-video',
    category: 'production',
    title: 'Nano Banana 3 Stills vs. Gemini Omni 1.2 Flash & Veo/Kling Motion',
    summary: 'Pair 1K/2K/4K Nano Banana 3 anchors with Draft→Upscale motion video for maximum cinema quality per credit.',
    readTime: '4 min read',
    tags: ['video', 'motion', 'keyframes', 'animatic', 'omni', 'veo', 'kling', 'nano banana', 'upscale'],
    bullets: [
      'Draft framing with Nano Banana 3 1K (~5–7 cr), then commit final shots at 2K (~7–11 cr) or Native 4K (~16–23 cr).',
      'Gemini Omni 1.2 Flash supports continuous shots up to 15s (T2V/REF/I2V) and 10s Start/End bookends (FTV/EXT)—draft at 360p/720p and upscale only approved takes to 1080p/4K.',
      'Kling 3.0 Omni (direct/lipsync & Creative fallback) and Veo 3.1 (Fast / Quality 4K) remain selectable anytime for specialized shots.',
    ],
    proTip: 'Mix motion clips and Smart 4K Express keyframes in the same scene—animating the top 15%–30% hero beats delivers huge impact at a fraction of full-motion cost.',
  },
  {
    id: 'kb-multitrack-audio',
    category: 'production',
    title: 'Multitrack Audio: Gemini TTS, Voice Clones, Lyria Score & 70+ Languages',
    summary: 'Cast expressive neural or cloned voices, generate Lyria music beds, and dub finished films into 70+ languages.',
    readTime: '3 min read',
    tags: ['audio', 'voices', 'voice clone', 'music', 'lyria', 'sfx', 'dubbing', 'languages', 'gemini tts', 'elevenlabs'],
    bullets: [
      'Choose Gemini TTS (~10 cr per 1k chars / ~1 min) for ultra-economical narration, ElevenLabs TTS (80 cr/1k chars), or Custom Voice Clones (1–25 slots by plan).',
      'Generate Dialogue before locking visuals so segment durations adapt automatically to spoken delivery, paired with Lyria music and optional Veo Lite SFX.',
      'In Production Streams / Screening Room, generate stem-separated dubs across 70+ languages without re-rendering a single frame of video.',
    ],
    proTip: 'SceneFlow automatically ducks background music during spoken dialogue lines and exports broadcast-normalized (-14 LUFS) Cloud Run MP4 masters.',
  },
  {
    id: 'kb-screening-links',
    category: 'final-cut',
    title: 'Sharing `/s/` Screening Room Links & Collecting Timestamped Notes',
    summary: 'Share Smart 4K Express, Hybrid, or Full-Motion cuts with collaborators or clients for 0 credits.',
    readTime: '2 min read',
    tags: ['screening room', 'share link', 'review', 'collaboration', 'final cut', 'export', 'white-label'],
    bullets: [
      'Click "Share /s/ Review Link" in Final Cut or Screening Room to mint a hosted watch URL (`/s/[token]`)—100% white-labeled on Operator Pro & Agency Scale.',
      'Reviewers watch on desktop or mobile with zero login required and leave frame-accurate timestamped feedback.',
      'Switch between Animatic, Hybrid, and Full-Motion Video streams per scene and export 1080p/4K MP4 masters with multi-language SRT/VTT captions.',
    ],
    proTip: 'Sharing `/s/` links costs 0 credits—lock stakeholder approval on your Express cut before spending credits on 4K upscales or extra language masters.',
  },
  {
    id: 'kb-credits-byok',
    category: 'billing',
    title: 'Unbundled Plans, Wholesale Top-Ups, FEFO Expiry & Vertex AI BYOK',
    summary: 'Live guide to all 6 SceneFlow plans, 12-month wholesale Add-On packs, Pause-to-Vault, and Google Vertex AI BYOK.',
    readTime: '3 min read',
    tags: ['credits', 'billing', 'plans', 'byok', 'vertex ai', 'top up', 'expiry', 'pause', 'wholesale', 'express'],
    bullets: [
      `FEFO Spending & Expiry: Credits expiring soonest are always spent first. Monthly starter credits refresh each cycle, Wholesale Add-On packs ($25 / 2,500 cr · $100 / 10,000 cr · $250 / 25,000 cr at $0.01/cr) last 12 months (${ADDON_CREDIT_SHELF_LIFE_DAYS} days), and Explorer trial credits last ${EXPLORER_CREDIT_SHELF_LIFE_DAYS} days.`,
      `Live Plans: Explorer ($${TIER_CATALOG.explorer.priceUsd} one-time · ${TIER_CATALOG.explorer.credits.toLocaleString()} cr · 2.0×), Creator Starter ($${TIER_CATALOG.hobbyist.priceUsd} PAYG · ${TIER_CATALOG.hobbyist.credits.toLocaleString()} cr · 1.8×), Creator Express ($${TIER_CATALOG.express.priceUsd}/mo · ${TIER_CATALOG.express.credits.toLocaleString()} cr · 1.40×), Creator Studio ($${TIER_CATALOG.starter.priceUsd}/mo · ${TIER_CATALOG.starter.credits.toLocaleString()} cr · 1.35×), Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo · ${TIER_CATALOG.pro.credits.toLocaleString()} cr · 1.35×), Agency Scale ($${TIER_CATALOG.studio.priceUsd}/mo · ${TIER_CATALOG.studio.credits.toLocaleString()} cr · 1.30×).`,
      'Vertex AI BYOK (/dashboard/settings/byok) bills media directly to your GCP project with only a 20% platform fee on Operator Pro or 15% on Agency Scale. Pause-to-Vault keeps client links & Vault live for $19/mo during slow months.',
    ],
    proTip: 'Annual billing saves 2 months (~16.7%), and failed upstream AI provider calls automatically refund credits (0 credits charged).',
  },
  {
    id: 'kb-agency-scale-ops',
    category: 'agency-ops',
    title: 'VSP & Agency Ops: Client CRM, Blueprint Funnel, Live Queue & Kanban SLA',
    summary: 'Operate dozens or hundreds of client orders with 5 Agency Ops tabs, 6-Column Kanban, PM credit caps, and 1-Click Draft Purge.',
    readTime: '4 min read',
    tags: ['agency', 'vsp', 'clients', 'crm', 'kanban', 'sla', 'pm', 'qa reviewer', 'workspace switcher', 'storage', 'purge', 'series delegation', 'blueprint funnel', 'production queue'],
    bullets: [
      'Agency Ops (/dashboard/clients) includes 5 command tabs: Client CRM Directory, Blueprint Funnel (1-click follow-up nudges & +3 iteration grants), Live Production Queue (Production Agent checkpoints & QA alerts), PM Workload & Margin Scorecard, and Storage Hygiene with 1-Click Draft Purge.',
      'Projects (/dashboard/projects) provides unlimited server-side search, vertical & locale filters, and a 6-Column Kanban Board with SLA aging badges and bulk PM assignment.',
      `Invite ${TIER_CATALOG.pro.collaborationSeats} seats on Operator Pro or ${TIER_CATALOG.studio.collaborationSeats} seats on Agency Scale (Admin, PM with monthly credit cap, 0-credit QA Reviewer) plus 14-locale PM auto-routing and full Series Delegation.`,
    ],
    proTip: 'Invited team members switch between personal and agency workspaces cleanly via the global header Workspace Switcher.',
  },
  {
    id: 'kb-white-label-portals',
    category: 'producer',
    title: 'Producer Hub: Service-in-a-Box Playbooks, Intake, Quarantine & Delivery Policy',
    summary: 'Launch a white-label VSP studio in 3 minutes with vertical rate cards, EXIF-stripped client uploads, and custom branding.',
    readTime: '3 min read',
    tags: ['white-label', 'producer', 'vsp', 'intake', 'custom domain', 'consent', 'exif', 'quarantine', 'client portal', 'memoir', 'service in a box', 'storyboard mp4'],
    bullets: [
      'Complete the 4-Step Producer Launchpad (/dashboard/producer) to brand your portals, apply Service-in-a-Box rate cards (Video Memoirs, Real Estate, Corporate SOPs, Brand Stories), and copy 20% referral partner pitch emails.',
      'Mint hosted zero-login Client Intake links or website <iframe> embeds with preset retail price, max turns, and hard credit ceiling; configure Storyboard MP4 watermarked previews or paid add-on checkout URLs.',
      'Continuity Quarantine automatically strips EXIF GPS metadata from uploaded client photos, logs digital likeness/voice consent, and lets you promote approved photos into your Reusable Client Reference Vault.',
    ],
    proTip: 'Combine a hard credit ceiling with Blueprint Pass sign-off so every client project stays firmly above your target profit margin.',
  },
  {
    id: 'kb-property-tours-360',
    category: 'property-tours',
    title: 'True-Space 360° Property Tours: Virtual Staging, Agent PiP & Lead Capture',
    summary: 'Build interactive N/E/S/W real estate & hospitality tours from existing MLS photos with live decor layers and responsive embeds.',
    readTime: '3 min read',
    tags: ['property tours', 'real estate', '360', 'virtual staging', 'declutter', 'mls', 'broker', 'iframe', 'agent pip', 'leads', 'vsp'],
    bullets: [
      'Create a N/E/S/W compass-linked room blueprint from standard listing photos in /dashboard/property-tours (or launch the 1-click Malibu Demo Residence to inspect a complete tour).',
      'Add Virtual Declutter and up to 3 toggleable Designer Interior Styles per room while preserving architectural structure, plus Studio Voiceover, Cloned Agent Voice, or Cloned Agent Video PiP.',
      'Scope credits & VSP profit margin in the Tour Pricing Calculator, publish a hosted /tour/[slug] page, copy a responsive <iframe> embed for broker websites, and capture buyer leads.',
    ],
    proTip: 'Offer real estate photography studios a 20% wholesale referral margin to turn their existing MLS photo packages into same-day 360° narrated tours.',
  },
  {
    id: 'kb-flowdirector-qa',
    category: 'production',
    title: 'FlowDirector Scene Video QA & Self-Healing Shot Error Investigator',
    summary: 'Automatically score rendered clips, diagnose blocked or failed shots, and recover with 1-click self-healing fixes.',
    readTime: '3 min read',
    tags: ['flowdirector', 'qa', 'error', 'investigate', 'policy', 'creative clips', 'kling', 'veo', 'omni', 'troubleshooting'],
    bullets: [
      'FlowDirector QA scores rendered clips on Audience Resonance and Director Compliance, offering 1-click targeted remakes for weak beats.',
      'When a still or video hits a provider timeout, likeness flag, or safety filter, click "Investigate" on the error card for ranked 1-click self-healing fixes (prompt soften, non-celebrity reference lock, or Creative Clips fallback).',
      'Failed upstream provider calls automatically refund credits (0 credits charged) and support direct ticket escalation with redacted diagnostics.',
    ],
    proTip: 'Always run the 1-click "Investigate" diagnostic before re-running an identical blocked prompt manually.',
  },
  {
    id: 'kb-mobile-companion-pwa',
    category: 'dashboard',
    title: 'Mobile Companion PWA: On-the-Go Monitoring, Voice Intake & Push Alerts',
    summary: 'Install SceneFlow on iOS or Android to monitor walk-away renders, approve client notes, and dictate new concepts by voice.',
    readTime: '2 min read',
    tags: ['mobile', 'pwa', 'phone', 'iphone', 'android', 'notifications', 'push', 'voice', 'companion'],
    bullets: [
      'Open sceneflowai.studio on iOS or Android and tap "Add to Home Screen" / Install to launch the Mobile Companion PWA.',
      'Enable push alerts to get notified when walk-away Production Agent jobs hit a checkpoint or clients leave Screening Room feedback.',
      'Tap "Initiate Project" to dictate a new concept by voice—or collect zero-login client photo uploads and voice interviews on the go.',
    ],
    proTip: 'Keep heavy timeline editing on desktop or tablet while using your phone Companion for rapid reviews, approvals, and voice capture.',
  },
]

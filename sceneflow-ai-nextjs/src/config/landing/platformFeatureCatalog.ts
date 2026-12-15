/**
 * Inclusive Platform Feature Catalog for the Landing Page `#key-features` section.
 *
 * Augments the 4 core production rooms from `messages/*.json` with:
 *  1. A 6-pillar Complete Studio Suite overview strip (clickable jump-to-room controls)
 *  2. The 5th Studio Room: "Producer, Ops & Academy" (Producer & Team Studio, Clients & Agency Ops,
 *     Studio Academy & JIT Coach, Continuity Quarantine Vault, and BYOK + Mobile Companion + IP Safeguard)
 *  3. Fresh English copy enhancements for recently shipped capabilities (Multi-Season Serialized
 *     Storylines, Prop Variations + Stoplight Continuity, Character Spelling Unifier, and Adaptive
 *     429 Concurrency Step-Down) without breaking localized message catalog parity tests.
 */

export interface PlatformFeatureLearnMoreItem {
  title: string
  description: string
}

export interface PlatformFeatureEntry {
  icon: string
  title: string
  description: string
  screenshot: string
  learnMore?: {
    items: PlatformFeatureLearnMoreItem[]
  }
}

export interface PlatformRoomEntry {
  id: string
  label: string
  headline: string
  promise: string
  features: PlatformFeatureEntry[]
}

export interface PlatformSuitePillar {
  id: string
  title: string
  tagline: string
  badge: string
  accentClass: string
  targetRoomId: string
  targetFeatureIcon?: string
}

/**
 * 6-pillar at-a-glance map of the full SceneFlow Studio platform.
 * Displayed inside `#key-features` so creators, agencies, and enterprise/partner reviewers
 * immediately see the complete end-to-end operational footprint.
 */
export const PLATFORM_SUITE_PILLARS: readonly PlatformSuitePillar[] = [
  {
    id: 'series',
    title: 'Series Room',
    tagline: 'Multi-season slates, 10-episode serialized arcs & shared showrunner bibles',
    badge: 'Seasons & IP',
    accentClass: 'border-indigo-500/35 bg-indigo-500/10 text-indigo-200 hover:border-indigo-400/60',
    targetRoomId: 'series-desk',
    targetFeatureIcon: 'newSeries',
  },
  {
    id: 'blueprint',
    title: 'Blueprint Room',
    tagline: 'Client intake portals, beat sheets, Audience Resonance & net margin lock',
    badge: 'Pre-Production',
    accentClass: 'border-fuchsia-500/35 bg-fuchsia-500/10 text-fuchsia-200 hover:border-fuchsia-400/60',
    targetRoomId: 'blueprint-board',
    targetFeatureIcon: 'treatment',
  },
  {
    id: 'production',
    title: 'Production Stage',
    tagline: 'Nano Banana 3 8K Master-to-Ref, pixel-locked mask edits, Stoplight Continuity & Unified Agent',
    badge: 'Direct & Build',
    accentClass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400/60',
    targetRoomId: 'production-stage',
    targetFeatureIcon: 'continuity',
  },
  {
    id: 'screening',
    title: 'Screening, Dubs & 14-Lang UI',
    tagline: '6-track Broadcast Mixer, 14-language native Studio UI, 70+ audio dubs & zero-login review',
    badge: 'Global & Ship',
    accentClass: 'border-amber-500/35 bg-amber-500/10 text-amber-200 hover:border-amber-400/60',
    targetRoomId: 'screening-room',
    targetFeatureIcon: 'multilanguageUi',
  },
  {
    id: 'producer-ops',
    title: 'Producer Hub & Client Ops',
    tagline: 'White-label portals, multi-PM RBAC seats, Client CRM, SLA Kanban & Vault hygiene',
    badge: 'Agency OS',
    accentClass: 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200 hover:border-cyan-400/60',
    targetRoomId: 'producer-ops',
    targetFeatureIcon: 'producerStudio',
  },
  {
    id: 'academy',
    title: 'Studio Academy & JIT',
    tagline: 'Press ? on any screen for live Screen Maps, 60-second checklists & guided courses',
    badge: 'Zero Curve',
    accentClass: 'border-teal-500/35 bg-teal-500/10 text-teal-200 hover:border-teal-400/60',
    targetRoomId: 'producer-ops',
    targetFeatureIcon: 'studioAcademy',
  },
] as const

/**
 * 5th Studio Room added to Key Features ("Browse by Studio Room") so Producer Hub,
 * Clients & Agency Ops, Studio Academy, Quarantine Vault, and BYOK/Security stand as
 * first-class operational capabilities alongside the 4 creative rooms.
 */
export const PRODUCER_OPS_ACADEMY_ROOM: PlatformRoomEntry = {
  id: 'producer-ops',
  label: 'Producer, Ops & Academy',
  headline: 'Run a white-label studio, manage clients & teams, and onboard in minutes.',
  promise:
    'Beyond creative production, SceneFlow ships a complete operational backbone for Video Service Providers, agencies, and teams: Producer & Team Studio, Clients & Agency Ops CRM, Continuity Quarantine Vault, BYOK orchestration, Mobile Companion PWA, and built-in Studio Academy with Press-? Just-In-Time coaching.',
  features: [
    {
      icon: 'producerStudio',
      title: 'Producer & Team Studio (Producer Hub)',
      description:
        'A dedicated top-level studio console for Operator Pro and Agency Scale plans. Configure 100% white-label client portal branding with a live header preview, sign the Zero-Privity Commercial Producer Addendum, invite Admins, Project Managers, and zero-credit QA Reviewers with project or full-series delegation and hard monthly credit caps, and configure 14-language Locale Auto-Routing so incoming client orders assign automatically to the right-language PM.',
      screenshot:
        'Producer & Team Studio — Studio telemetry strip, Team & Seats RBAC, Client Intake, Continuity Quarantine, and White-Label Brand Preview',
      learnMore: {
        items: [
          {
            title: '100% White-Label Brand Identity & Live Portal Preview',
            description:
              'Set studio name, logo URL, brand accent color, support email, custom client terms, default revision rounds, and hide SceneFlow branding across Intake, Blueprint, Continuity, and Screening Room links.',
          },
          {
            title: 'Universal Team Seats, RBAC & Series Delegation',
            description:
              'Invite Workspace Admins, Customer Project Managers (delete-protected with monthly credit caps), and read-only QA Reviewers (0 credit spend) with signed invite links and granular standalone Project or full Series delegation.',
          },
          {
            title: '14-Language Locale Auto-Routing',
            description:
              'Map each client intake language (English, Spanish, Portuguese, Hindi, Chinese, Arabic, Thai, Japanese, Korean, German, French, Italian, Dutch, Russian) to a designated PM so multilingual orders route automatically.',
          },
          {
            title: 'Commercial Producer Addendum & Zero-Privity Legal Shield',
            description:
              'Clear merchant-of-record governance confirming 100% commercial ownership, zero revenue share, mandatory clickwrap likeness consent, and isolated client upload quarantine.',
          },
        ],
      },
    },
    {
      icon: 'clientOps',
      title: 'Clients & Agency Ops (CRM, SLA & Vault Hygiene)',
      description:
        'Manage 20+ concurrent client productions from one real-time agency command center. Track every customer relationship in the Client CRM Directory, monitor SLA aging alerts across the Kanban Triage Board, convert stalled proposals in the Blueprint Conversion Funnel with 1-click follow-up nudges, audit revenue and credit margin per PM in the Scorecard, and reclaim Continuity Vault storage with 1-click Draft Purge.',
      screenshot:
        'Clients & Agency Ops — Client CRM Directory, Blueprint Conversion Funnel, PM Margin Scorecard, SLA aging alerts, and Storage Hygiene',
      learnMore: {
        items: [
          {
            title: 'Client CRM Directory & Multi-Order History',
            description:
              'Unified client ledger grouping orders, package pricing, active production stages, assigned PMs, and delivery status across every active workspace.',
          },
          {
            title: 'Kanban SLA Triage & Blueprint Conversion Funnel',
            description:
              'Surface overdue milestones, due-soon deliverables, and stale waiting-on-client Blueprints—with 1-click branded follow-up nudges to keep approvals moving.',
          },
          {
            title: 'PM Workload & Net Margin Scorecard',
            description:
              'Compare active project load, on-time delivery rate, client billings, and actual credit spend per Project Manager to protect 65%–85% studio margins.',
          },
          {
            title: 'Continuity Vault Storage Hygiene & 1-Click Draft Purge',
            description:
              'Monitor storage utilization against your tier cap and safely purge superseded draft frames and intermediate renders after delivery without touching locked finals.',
          },
        ],
      },
    },
    {
      icon: 'studioAcademy',
      title: 'Studio Academy & Just-In-Time (JIT) Coach',
      description:
        'Zero-learning-curve onboarding built into every room of SceneFlow Studio. Press `?` on any screen to open an instant context-aware Screen Map with a 60-second checklist and one-click studio actions—or follow structured Studio Academy courses that guide solo creators and newly hired PMs from first concept to published 70-language master.',
      screenshot:
        'Studio Academy & Just-In-Time Coach — Press ? Screen Maps, 60-second room checklists, and interactive production courses',
      learnMore: {
        items: [
          {
            title: 'Press ? Anywhere for Instant Context-Aware Screen Maps',
            description:
              'The JIT Coach automatically detects whether you are in Dashboard, Series Room, Blueprint Room, Production Stage, Mixer, Screening Room, Producer Studio, or Client Ops and shows the exact next step.',
          },
          {
            title: '60-Second Checklists with 1-Click Studio Actions',
            description:
              'Every guide pairs concise workflow bullets with direct action buttons so creators never burn credits guessing what button to click next.',
          },
          {
            title: 'Interactive Studio Academy Courses',
            description:
              'Self-paced curriculum covering Multi-Season Series Bibles, Continuity Library Mastery, Beat-First Directing, Multi-Language Streams, and White-Label Agency Launch.',
          },
          {
            title: 'Rapid PM & Collaborator Onboarding',
            description:
              'Newly invited agency Project Managers and QA Reviewers ramp up on Day 1 using built-in room guides instead of external SOP wikis.',
          },
        ],
      },
    },
    {
      icon: 'continuityQuarantine',
      title: 'Client Continuity Portal & Quarantine Vault',
      description:
        'Collect real family photos, property shots, or brand assets from clients without creating accounts or risking account safety. Every client upload enters an isolated Quarantine Staging grid with automatic EXIF GPS metadata stripping; producers inspect each image and click once to promote verified photos directly into Project Continuity and Reusable Client Vaults, then purge raw uploads post-delivery.',
      screenshot:
        'Client Continuity Portal & Quarantine Vault — Zero-login photo upload links, EXIF GPS stripping, Quarantine Review grid, and 1-click Promote to Continuity',
      learnMore: {
        items: [
          {
            title: 'Zero-Login Branded Upload Portals',
            description:
              'Send a localized upload link tied to exact Blueprint cast, location, and prop slots—with configurable revision round caps and reusable client vault slugs.',
          },
          {
            title: 'Isolated Quarantine & Automatic EXIF GPS Stripping',
            description:
              'Strips sensitive GPS coordinates automatically on upload and isolates raw client media in staging so unexpected files never jeopardize your studio account.',
          },
          {
            title: '1-Click Promote to Continuity & Reusable Client Vaults',
            description:
              'Verify and promote approved photos directly into your project Continuity Library and save recurring family or brand references into reusable client vaults for repeat orders.',
          },
          {
            title: 'Post-Delivery 1-Click Raw Upload Purge',
            description:
              'Clean up raw client staging uploads in a single click once final deliverables are approved to uphold client privacy and vault hygiene.',
          },
        ],
      },
    },
    {
      icon: 'byokSecurity',
      title: 'BYOK Orchestration, Mobile Companion & IP Safeguard',
      description:
        'Enterprise-grade infrastructure and flexible economics built for professional creators and studios. Connect Bring Your Own Key (BYOK) credentials on Pro & Agency plans, capture client voice interviews and photo approvals on the zero-login Mobile Companion PWA, keep credits valid for 12 months with Pause-to-Vault hosting during quiet months, and retain 100% commercial IP ownership with zero shared AI model training.',
      screenshot:
        'BYOK Orchestration, Mobile Companion & IP Safeguard — Direct provider keys, zero-login mobile companion, and 100% commercial IP ownership',
      learnMore: {
        items: [
          {
            title: 'Bring Your Own Key (BYOK) Provider Orchestration',
            description:
              'Connect your own cloud AI video and image provider keys on Operator Pro and Agency Scale plans for direct billing—or run seamlessly on SceneFlow volume-discounted credits.',
          },
          {
            title: 'Zero-Login Mobile Companion PWA',
            description:
              'Clients and collaborators upload reference photos, record voice interviews, and submit timestamped Screening Room approvals straight from their phone with zero app-store friction.',
          },
          {
            title: '12-Month Add-On Credits & $19/mo Pause-to-Vault Hosting',
            description:
              'Add-On packs carry a 12-month shelf life, elastic vault storage scales cleanly per 100 GB, and Pause-to-Vault keeps every delivered client Screening Room link live during off-seasons.',
          },
          {
            title: '100% Commercial Ownership & Zero Model Training',
            description:
              'Your scripts, cast likenesses, client family archives, and rendered 4K masters are never used to train shared AI models—and you keep 100% of your commercial and client revenue.',
          },
        ],
      },
    },
  ],
}

/**
 * English copy enhancements for existing room cards so recently shipped capabilities
 * (Multi-Season Serialized Storylines, Prop Variations + Stoplight Continuity + Character
 * Spelling Unifier, and Adaptive 429 Concurrency Step-Down) are accurately reflected
 * without altering the translated message keys checked by `landingLocaleCopy.test.ts`.
 */
export const EN_FEATURE_FRESHNESS_OVERRIDES: Record<
  string,
  Partial<Pick<PlatformFeatureEntry, 'title' | 'description' | 'learnMore'>>
> = {
  newSeries: {
    title: 'Multi-Season Slates & Serialized Storylines',
    description:
      'Pitch your series in plain language and choose Season-Long Storyline (one continuous, detailed 3–12+ episode narrative arc with a Phase 1 master roadmap and direct cliffhanger pickups) or Episodic mode. Launch Season 1 immediately and spin up Season 2+ anytime from the same living universe.',
    learnMore: {
      items: [
        {
          title: 'Season-Long Serialized vs. Episodic Mode',
          description:
            'Choose between a continuous multi-episode season storyline (e.g., 10 connected chapters building to a Season Finale) or standalone episodic stories sharing the same world and cast.',
        },
        {
          title: 'Phase 1 Season Master Arc & Episode Roadmap',
          description:
            'Serialized seasons plan every episode milestone up front (Premiere, Mid-Season Reversal, Penultimate Crisis, Finale) so Act 1 picks up directly from the prior cliffhanger without resolving the season conflict early.',
        },
        {
          title: 'Multi-Season Expansion (Season 1, 2, 3…)',
          description:
            'Organize episodes under Season tabs (S1E01, S2E01) and launch new seasons anchored directly to the previous season finale hook and active story threads.',
        },
        {
          title: 'Interactive Clarify & Confirm + World Lock',
          description:
            'Refine your premise, target audience, visual art style, and tone interactively before generating the Series Bible and full season blueprint slate.',
        },
      ],
    },
  },
  continuity: {
    title: 'The Continuity Library (Nano Banana 3 · 8K Master-to-Ref & Cutouts)',
    description:
      'Absolute visual and vocal consistency across your entire film or multi-season series. Track every asset with live green/amber/red readiness stoplights—combining locked Cast portraits, wardrobes & 1-click Character Spelling Unification, connected Location Set Versions, chronological Prop Variations, and Nano Banana 3 8K Master-to-Ref extraction (upscale one approved establishing plate to 8K and crop pixel-exact prop, wardrobe, or face plates at $0 extra AI cost, plus native RGBA cutouts).',
    learnMore: {
      items: [
        {
          title: '8K Master Plate → Zoom & Crop Continuity References (Nano Banana 3)',
          description:
            'Upscale a single approved establishing shot to 4K or 8K via Nano Banana 3, then drag-select and crop crisp 1080p–2K reference plates for props, signage, set corners, or faces—delivering 100% pixel-exact continuity instead of separate generations that drift.',
        },
        {
          title: 'Native Transparent RGBA Cutouts for Props & Wardrobe',
          description:
            'Isolate any approved hero prop, garment, or subject onto a clean transparent RGBA PNG in one click so downstream shots lock exact textures and proportions across scenes.',
        },
        {
          title: 'Live Stoplight Readiness, Set Versions & Prop Variations',
          description:
            'Green/amber/red stoplights track asset readiness across every scene, pairing sequential set states (Intact → Storm Damage → Aftermath), chronological prop variations, and 1-click Character Spelling Unification.',
        },
        {
          title: 'Facial Identity, PiP Wardrobes & Hybrid Uploads',
          description:
            'Pair discrete facial portraits, PiP full-body wardrobe composites, cloned voices, and uploaded live-action or vintage reference photos in one canonical vault.',
        },
      ],
    },
  },
  stillsWorkbench: {
    title: 'Fullscreen Stills & Nano Banana 3 Edit Studio',
    description:
      'Direct, refine, and upscale production keyframes without re-rolling the entire frame. Powered by Google Vertex AI Nano Banana 3, combine natural-language directing with pixel-locked Hard-Mask Inpainting (paint over a single prop, sign, hand, or wardrobe fix while locking all unmasked pixels), 8K direct upscaling with drag-to-crop reference extraction, and native RGBA cutouts.',
    learnMore: {
      items: [
        {
          title: 'Pixel-Locked Hard-Mask Inpainting (Nano Banana 3)',
          description:
            'Paint directly over any localized continuity defect—a wrong prop, garbled monitor text, hand artifact, or wardrobe tweak—while Nano Banana 3 strictly locks all unmasked pixels, camera perspective, and lighting.',
        },
        {
          title: 'Direct 4K / 8K Upscaling & Drag-to-Crop References',
          description:
            'Upscale an approved still directly to 4K or 8K without generative redraw, then crop unlimited high-resolution detail plates from the cached master at zero additional AI cost.',
        },
        {
          title: 'Native RGBA Transparent Cutout Extraction',
          description:
            'Extract clean foreground subjects, props, or wardrobe elements onto transparent RGBA PNG canvases straight from any storyboard or production frame.',
        },
        {
          title: 'Selectable Spatial Thinking & Reference Correction',
          description:
            'Leverage Nano Banana 3 spatial reasoning for complex multi-character blocking, straight architectural verticals, and 1-click per-character, prop, or location reference correction.',
        },
      ],
    },
  },
  scriptSupervisor: {
    title: 'FlowDirector — Visual Resonance QA & Audience Bar Scoring',
    description:
      'Automated visual QA inside Stage 4 (Review) of the 5-Stage Pipeline across Stills, Clips, and full Scenes. Calibrate grading with the Audience Quality Bar (Social, Creator, or Cinema) or flip to Verdict Only, inspect 5 explained Visual Resonance dimensions, track independent per-stage scores with live media currency, and dispatch 1-click Shot Director pickups.',
    learnMore: {
      items: [
        {
          title: 'Audience Quality Bar (Social · Creator · Cinema) & Verdict Toggle',
          description:
            'Calibrate pass thresholds to your audience—Social (72+), Creator (80+), or Cinema (88+)—or toggle Scores Off to view clear Ready to Ship / Polish Recommended verdicts without score anxiety.',
        },
        {
          title: '5 Explained Visual Resonance Dimensions',
          description:
            'Inspect weighted rubrics tailored to each stage (Script & Beat Fidelity, Character & World Continuity, Framing & Composition, Lighting & Visual Style, and Emotional Storytelling) with inline explanations.',
        },
        {
          title: 'Independent Per-Stage Scores (Stills · Clips · Scene)',
          description:
            'Each stage stores its own score and currency state independently—so regenerating a still or clip marks only that stage stale while keeping other passes clearly labeled.',
        },
        {
          title: 'Shot-by-Shot Compliance & 1-Click Shot Director Pickups',
          description:
            'Click any shot card to inspect its start/end still or clip alongside auto-populated Shot Fix Direction, then apply selected pickups in one click.',
        },
      ],
    },
  },
  productionAgent: {
    title: 'The Unified Production Agent (Adaptive & Resumable)',
    description:
      'One context-aware autonomous studio builder orchestrates Pre-Vis Audio, Keyframe Stills (in parallel), Motion Clips, Stage 3 MP4 Scene Renders, Master Cut, and Promo Trailer from a single dialog. Built with adaptive rate-limit concurrency step-down (eliminating 429 retry stalls), resumable checkpoints across browser refreshes, and inline Needs Attention [Investigate] self-healing.',
    learnMore: {
      items: [
        {
          title: 'Adaptive Rate-Limit Concurrency Step-Down',
          description:
            'Automatically detects upstream API throttling (429s) and steps down concurrency smoothly so multi-scene batch runs complete reliably without long backoff stalls.',
        },
        {
          title: 'Parallel Pre-Vis Audio & Keyframe Stills',
          description:
            'Launch pre-scoped to the active scene or entire film with granular stage toggles that build audio and keyframes in parallel before committing motion compute.',
        },
        {
          title: 'Resumable Checkpoints & Inline [Investigate] Self-Healing',
          description:
            'Progress persists across reloads with 1-click Resume, while any policy or render anomaly surfaces in the Needs Attention tray with 1-click automated remediation.',
        },
        {
          title: 'End-to-End Stage 3 MP4 Renders & Screening Room Links',
          description:
            'Compiles per-scene multitrack MP4s, stitches the Master Cut, and notifies you with a private zero-login Screening Room review link.',
        },
      ],
    },
  },
  multilanguageUi: {
    title: '14-Language Native Studio UI & Independent Story Locale',
    description:
      'Switch the entire SceneFlow Studio workspace instantaneously across 14 native languages—English, Spanish, Portuguese, Hindi, Simplified Chinese, Arabic (full RTL), Thai, Japanese, Korean, German, French, Italian, Dutch, and Russian—while keeping your script/story language and 70+ dubbed audio streams completely independent.',
    learnMore: {
      items: [
        {
          title: 'Instant 14-Language Studio Interface + Full RTL Arabic',
          description:
            'One click in the studio header translates navigation, production controls, review rubrics, and client portals natively—including mirrored right-to-left layout for Arabic.',
        },
        {
          title: 'Independent UI Locale vs. Story Language',
          description:
            'Global directors and agency PMs work in their own native Studio UI while authoring scripts, voiceovers, and deliverables in any target client language.',
        },
        {
          title: 'Multiple Synchronized Audio Dubs (70+ Languages)',
          description:
            'Generate voice-matched dubbed dialogue, narration, and subtitles across 70+ languages—each preserving exact scene pacing and selectable live in the Screening Room.',
        },
        {
          title: '14-Language Client Intake & Auto-Routing',
          description:
            'Pair native client intake forms with Producer Hub Locale Auto-Routing so Spanish, Japanese, Arabic, or French orders automatically assign to matching PMs.',
        },
      ],
    },
  },
}

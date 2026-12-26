/**
 * Inclusive Platform Feature Catalog for the Landing Page `#key-features` section.
 *
 * Augments the 4 core production rooms from `messages/*.json` with:
 *  1. A 6-pillar Complete Studio Suite overview strip (clickable jump-to-room controls)
 *  2. The 5th Studio Room: "Producer, Ops & Academy" (Producer & Team Studio, Clients & Agency Ops,
 *     Studio Academy & Intelligent Chat Assistant, Continuity Quarantine Vault, and BYOK + Mobile Companion + IP Safeguard)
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
    tagline: 'Cinematic MP3 scores, Art Style sync, 0-waste multilingual translation & margin lock',
    badge: 'Pre-Production',
    accentClass: 'border-fuchsia-500/35 bg-fuchsia-500/10 text-fuchsia-200 hover:border-fuchsia-400/60',
    targetRoomId: 'blueprint-board',
    targetFeatureIcon: 'treatment',
  },
  {
    id: 'production',
    title: 'Production Stage & Creator Studio',
    tagline: '1080p WebGL Recording, 2K Host Studio (3-Cam), Retention Director, Rough-Cut Polish & Clip Director',
    badge: 'Direct & Record',
    accentClass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400/60',
    targetRoomId: 'production-stage',
    targetFeatureIcon: 'continuity',
  },
  {
    id: 'screening',
    title: 'Creator Growth, Packaging & Global Dubs',
    tagline: 'Anti-Slop 2K Packaging Lab, 9:16 Viral Shorts, Kinetic Captions, -16 LUFS & 10-Lang Autopilot',
    badge: 'Grow & Ship',
    accentClass: 'border-amber-500/35 bg-amber-500/10 text-amber-200 hover:border-amber-400/60',
    targetRoomId: 'screening-room',
    targetFeatureIcon: 'multilanguageUi',
  },
  {
    id: 'producer-ops',
    title: 'Producer Hub, Client Ops & 360°',
    tagline: 'White-label portals, True-Space 360° real estate tours, multi-PM RBAC & Client CRM',
    badge: 'Agency OS',
    accentClass: 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200 hover:border-cyan-400/60',
    targetRoomId: 'producer-ops',
    targetFeatureIcon: 'producerStudio',
  },
  {
    id: 'academy',
    title: 'Studio Academy',
    tagline: 'Intelligent Chat Assistant, 6 interactive tutorials, Visual Screen Maps, VSP playbooks & Credit Calculator',
    badge: 'Chat & Guides',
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
    'Beyond creative production, SceneFlow ships a complete operational backbone for Video Service Providers, agencies, and teams: Producer & Team Studio, Clients & Agency Ops CRM, Continuity Quarantine Vault, BYOK orchestration, Mobile Companion PWA, and SceneFlow Studio Academy with an Intelligent Chat Assistant, Visual Screen Maps, VSP Playbooks, and Unified Credit Calculator.',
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
      title: 'SceneFlow Studio Academy & Intelligent Chat Assistant',
      description:
        'A streamlined, 5-tab learning and guidance hub built right into SceneFlow Studio—plus contextual ? room help on every screen. Ask the Intelligent Chat Assistant any platform or production question—from step-by-step how-to guidance to production strategy, pricing, and VSP operations—alongside 13 searchable reference guides, 6 updated interactive tutorials, numbered Visual Screen Maps with 7-language room video tours, Creator & White-Label VSP Playbooks, and a Unified Credit & 360° Tour Calculator.',
      screenshot:
        'SceneFlow Studio Academy — Intelligent Chat Assistant & Reference Guides, 6 Interactive Tutorials, Visual Screen Maps, Creator & VSP Playbooks, and Unified Credit Calculator',
      learnMore: {
        items: [
          {
            title: 'Intelligent Chat Assistant for Any Platform or Production Question',
            description:
              'Have multi-turn conversations grounded in live Studio workflows, plans, VSP tools, and production strategy—from quick how-to steps to pacing, hybrid budgeting, and agency delivery—plus 13 instant searchable guides and FAQs.',
          },
          {
            title: '6 Interactive Tutorials & 7-Language Visual Screen Maps',
            description:
              'Complete hands-on walkthroughs covering First Film in 10 Minutes, Continuity Mastery, Smart 4K Express, Multi-Episode Series & Dubbing, White-Label VSP Operations, and True-Space 360° Property Tours—plus numbered Visual Screen Maps and press-? contextual help in any room.',
          },
          {
            title: 'Creator & White-Label VSP Playbooks Linked to Studio Tools',
            description:
              'Follow role-based playbooks for solo Creators and White-Label VSPs/Agencies with direct launch buttons into Producer Launchpad, Clients & Agency Ops CRM, Projects Kanban, and 360° Property Tours.',
          },
          {
            title: 'Unified Credit, Margin & 360° Property Tour Calculator',
            description:
              'Model wholesale compute costs across Smart 4K Express, Hybrid, Full-Motion, and BYOK—plus VSP client quote margins and modular condo-to-estate 360° tour pricing—with 1-click presets from any playbook.',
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
            title: '100% Commercial Ownership, SynthID Provenance & Zero Model Training',
            description:
              'Your scripts, cast likenesses, client family archives, and rendered 4K masters are never used to train shared AI models—while rendered, Clip-Directed, and 4K-upscaled video takes carry embedded Google SynthID digital provenance badges for transparent commercial and platform compliance.',
          },
        ],
      },
    },
  ],
}

/**
 * First-class Studio capabilities injected alongside existing room features in
 * `#key-features` without disrupting translated `messages/*.json` key parity:
 *  1. Clip Director (targeted in-place revisions on rendered video clips)
 *  2. Draft Fast & Upscale to 4K (fast 360p/720p iteration -> hero take 1080p/4K upscale)
 *  3. 0-Credit FlowDirector Mixer Auto-Edits & Undo
 *  4. 15s Extended Shots, Beat Consolidation & End-Frame Chaining
 *  5. True-Space 360° Interactive Tours & Global AI Real Estate
 *  6. Cinematic Storyboard Scores, Art Style Sync & Smart Translation
 */
export const PRODUCTION_STAGE_EXTRA_FEATURES: readonly PlatformFeatureEntry[] = [
  {
    icon: 'desktopCameraStudio',
    title: 'Desktop Camera, Floating PiP & 2K Host Studio',
    description:
      'Built for podcast hosts, commentators, educators, and hybrid showrunners. Record zero-lag 1080p/30fps GPU WebGL Camera, Screen, or Floating PiP takes with off-thread AI segmentation, sharp Continuity Location sets, Adaptive Close-Up Unsharp Clarity, and 48 kHz Broadcast Voice DSP—or skip camera retakes altogether by animating 1 real 2K host photo across 3 Virtual Studio Camera Angles using Kling Avatar (2s–300s) or 10s Bookend F2V + Lip-Sync with any AI, Cloned, Dubbed, or Voice-Only Mic track.',
    screenshot:
      'Desktop Camera, Floating PiP & 2K Host Studio — 1080p GPU WebGL capture, Always-On-Top Floating PiP Dock, 3-Cam Virtual Studio, All 4 Voice Modes & Kling Avatar',
    learnMore: {
      items: [
        {
          title: 'GPU WebGL 1080p/30fps, Off-Thread AI Segmentation & Floating PiP Dock',
          description:
            'Single-pass GPU WebGL compositor with dedicated off-thread MediaPipe AI segmentation, sharp 0px Continuity backdrops, Adaptive Unsharp-Mask close-up clarity, and an Always-On-Top Document PiP control dock to switch Screen + Cam, Screen Only, or Full Cam live while presenting other apps.',
        },
        {
          title: 'Zero-Retake 2K Host Studio & Multi-Cam Virtual Studio (3 Angles)',
          description:
            'Upload one real 2K photo, relight it cleanly inside any Continuity Studio Set via Nano Banana 3, or shoot a matched 3-Angle Virtual Studio Pack (Cam A Wide Desk 35mm, Cam B Tight Close-Up 85mm, Cam C 45° Side 50mm)—locked to identical lighting and wardrobe.',
        },
        {
          title: 'All 4 Voice Modes (AI · Cloned · Dubbed · 48 kHz Voice-Only Mic)',
          description:
            'Drive Kling Avatar (720p/1080p, 2s–300s), 10s Bookend F2V + Lip-Sync, or Existing Clip Re-Sync from Gemini AI Studio Voices, ElevenLabs/Google Cloned Voices, translated scene dubs, or a zero-camera 48 kHz Broadcast Mic recorder.',
        },
        {
          title: 'Text-Based Rough-Cut Editor (1-Click Broadcast Polish)',
          description:
            'Transcribe recorded voice takes with Gemini timestamps, click words to cut, or run 1-Click Broadcast Polish to remove dead pauses, “um/uh” fillers, and repeated false starts—splicing lossless 12ms crossfaded 48 kHz WAV audio straight into your shot.',
        },
      ],
    },
  },
  {
    icon: 'creatorAutomationSuite',
    title: '8-Pillar Creator Automation Suite (Packaging · Retention · Shorts · Global)',
    description:
      'Automates the 80% of creator work that happens after filming—without cartoonish AI slop. Includes our Anti-Slop 2K Editorial Packaging Lab (text-free 2K real-face photography + crisp vector typography + YouTube mobile glance simulator + Gemini Vision CTR Audit), Retention Pacing Director (0-credit 112% FFmpeg punch-ins), Viral Kinetic Captions + -14/-16 LUFS Sidechain Mastering, 1-Click 9:16 Viral Shorts Engine, Global Channel Autopilot across 10+ languages, and persistent Show Brand Kits with 1-click Show Notes & social release packs.',
    screenshot:
      '8-Pillar Creator Automation Suite — Anti-Slop 2K Editorial Packaging Lab, Retention Director, Kinetic Captions, -16 LUFS Sidechain Mastering, 9:16 Viral Shorts & Global Channel Autopilot',
    learnMore: {
      items: [
        {
          title: 'Anti-Slop 2K Packaging Lab & Real YouTube Feed Simulator',
          description:
            'Separates Nano Banana 3 real-camera 2K photography (zero AI text, zero cartoon glow) from razor-sharp vector typography, complete with live Desktop & 148px Mobile YouTube Feed glance previews and Gemini Vision CTR + First-15s Hook grading.',
        },
        {
          title: 'Retention Pacing Director, Kinetic Captions & -14 / -16 LUFS Mastering',
          description:
            'Flags static talking-head stretches and schedules zero-credit 112% FFmpeg punch-ins, angle switches, and callouts—paired with 5 safe-zone kinetic caption presets (.SRT/.ASS), YouTube -14 LUFS / Podcast -16 LUFS leveling, and real-time FFmpeg sidechain music ducking.',
        },
        {
          title: '1-Click Long-Form → 9:16 Viral Shorts, Reels & TikTok Engine',
          description:
            'Gemini Viral Clip Hunter extracts 25–60s hooks and renders real 1080×1920 vertical MP4s on Cloud Run GPU FFmpeg using Smart Vertical Crop, Split-Screen (Demo + Host), or Cinema Blur-Pillar—so every shot works vertically with zero black bars.',
        },
        {
          title: 'Global Channel Autopilot & Show Brand Kit Automation',
          description:
            'Batch-transcreate titles, chapters, tags, and native-script vector thumbnails across 10+ languages alongside lip-synced host dubs—and persist 3-angle plates, voice, loudness, captions, and 1-click Show Notes/LinkedIn/X/Newsletter packs across every episode.',
        },
      ],
    },
  },
  {
    icon: 'clipDirector',
    title: 'Clip Director — Targeted In-Place Video Revisions',
    description:
      'Direct surgical revisions on any rendered clip using plain language or voice dictation—without regenerating the shot from scratch. Fix visual anomalies, shift lighting or time of day, restyle interior decor, or refine props and wardrobe via Linked Take or Source Clip mode while preserving facial identity, blocking, dialogue timing, and camera motion—with embedded Google SynthID provenance.',
    screenshot:
      'Clip Director — Natural-language & voice clip revisions, Quick Presets (Fix Anomaly, Relight, Restyle Decor, Refine Prop), Linked Take & Source Clip modes',
    learnMore: {
      items: [
        {
          title: 'Targeted Plain-Language & Voice Clip Directing',
          description:
            'Speak or type exact clip adjustments—like removing an unwanted prop or warming overhead light—directly onto an approved video take without starting over.',
        },
        {
          title: '1-Click Studio Presets (Fix Anomaly · Relight · Restyle · Refine Prop)',
          description:
            'Seed precision edits in one click for Fix Anomaly, Relight / Time of Day, Restyle Decor / Staging, or Refine Prop / Wardrobe with live upfront credit estimates.',
        },
        {
          title: 'Linked Take & Source Clip Non-Destructive Revisions',
          description:
            'Revise stateful Linked Takes or any existing Source Clip at 360p, 720p, or 1080p while preserving earlier takes untouched inside your Multi-Take Vault.',
        },
        {
          title: 'Locks Identity, Blocking, Camera Physics & SynthID Provenance',
          description:
            'Apply localized visual fixes while keeping character faces, acting performance, dialogue timing, and camera trajectories intact—with SynthID provenance tracked automatically.',
        },
      ],
    },
  },
  {
    icon: 'draftFastUpscale',
    title: 'Draft Fast & Upscale to 4K',
    description:
      'Stop burning 4K render credits on exploratory takes. Draft fast at economical 360p or 720p resolution to lock acting, pacing, dialogue timing, and camera blocking across every shot—then upscale only your approved hero takes cleanly to 1080p or native 4K with zero re-rolling and zero continuity drift.',
    screenshot:
      'Draft Fast & Upscale to 4K — Rapid 360p/720p draft iteration, 1-click hero take upscale (720p -> 1080p/4K, 1080p -> 4K), and non-destructive versioned take history',
    learnMore: {
      items: [
        {
          title: 'Rapid 360p & 720p Draft Iteration Across Every Shot',
          description:
            'Audition blocking, camera moves, dialogue sync, and scene cut rhythm at fast, low-credit draft resolution before committing mastering compute.',
        },
        {
          title: '1-Click Hero Take Upscale to 1080p & 4K',
          description:
            'Promote approved drafts along verified upscale paths (360p → 720p/1080p, 720p → 1080p or 4K, 1080p → 4K) right from the Clips gallery.',
        },
        {
          title: 'Zero Re-Rolling & Locked Continuity',
          description:
            'Upscaling sharpens your exact approved performance, camera path, and lighting rather than rolling a brand-new generation that drifts from your cut.',
        },
        {
          title: 'Smarter Credit Economics & Versioned Take Vault',
          description:
            'Spend mastering credits exclusively on final hero takes—saving significantly versus regenerating directly at 4K while keeping every draft version archived.',
        },
      ],
    },
  },
  {
    icon: 'zeroCreditMixerEdits',
    title: '0-Credit FlowDirector Mixer Auto-Edits & Undo',
    description:
      'Why spend credits regenerating a shot when a clean editorial trim solves the issue? FlowDirector detects fixable pacing, tail-drift, opening-jitter, and audio balance issues—offering 0-credit non-destructive Mixer auto-edits alongside optional clip pickups so you choose the most economical fix and can revert anytime with 1-click Undo.',
    screenshot:
      '0-Credit FlowDirector Mixer Auto-Edits — Non-destructive head/tail trims, speed nudges, clip-audio muting, music gain fixes, user choice & 1-click Undo',
    learnMore: {
      items: [
        {
          title: 'Economical 0-Credit Editorial Fixes (Trim · Rate · Audio)',
          description:
            'Automatically trims opening jitter or tail morphing, adjusts playback rate, mutes stray clip audio, shifts audio lead-in, and rebalances music volume directly in the Mixer at 0 credits.',
        },
        {
          title: 'Explicit User Choice: Free Mixer Fix vs. Regenerate Shot',
          description:
            'Review exact proposed Mixer patches before applying so you decide when a free editorial cut is sufficient versus when to re-shoot via Shot Director or Clip Director.',
        },
        {
          title: 'Non-Destructive Snapshots with 1-Click Undo',
          description:
            'Every applied FlowDirector Mixer edit saves a full pre-edit snapshot so you can audition the tightened cut and revert to your prior timeline state in one click.',
        },
        {
          title: 'Seamless Stage 4 (Review) → Stage 5 (Mixer) Handoff',
          description:
            'Applied trims and audio tweaks persist directly into the 5-track Scene Production Mixer and carry straight into your cloud MP4 render.',
        },
      ],
    },
  },
  {
    icon: 'extended15sShots',
    title: '15s Extended Shots, Beat Consolidation & Frame Chaining',
    description:
      'Escape choppy 4-second clip montages with continuous up to 15-second motion shots. Combine 1-click dialogue-safe 15s Beat Consolidation (tightening legacy or dense scripts into cinematic rhythm), Start + End Keyframe Bookend anchoring, and Previous-Clip End-Frame Chaining so consecutive shots flow seamlessly across cuts.',
    screenshot:
      '15s Extended Shots & Frame Chaining — 15-second motion shots, 1-click Beat Consolidation, Start/End keyframe bookends & previous-clip end-frame continuity',
    learnMore: {
      items: [
        {
          title: 'Continuous Shots Up to 15 Seconds',
          description:
            'Generate sustained 3–15 second scenes with natural pacing, grounded motion, and clean dialogue breathing room instead of fragmented micro-clips.',
        },
        {
          title: '1-Click 15s Beat Consolidation (Dialogue-Safe)',
          description:
            'Automatically merge overly fragmented beats into cohesive 15-second shot blocks while protecting alternating speaker turns and spoken word pacing across single scenes or entire films.',
        },
        {
          title: 'Previous-Clip End-Frame Continuity Chaining',
          description:
            'Extract the exact last rendered frame of Shot N and lock it as the Start Frame of Shot N+1 so lighting, wardrobe, and camera position flow seamlessly across cuts.',
        },
        {
          title: 'Start + End Keyframe Bookend Anchoring',
          description:
            'Anchor both opening and closing keyframes on Frame-to-Video shots so complex camera moves and staging land on your exact planned end composition.',
        },
      ],
    },
  },
  {
    icon: 'trueSpace360Tours',
    title: 'True-Space 360° Interactive Property Tours & Global AI Real Estate',
    description:
      'Turn everyday smartphone room photos into zero-seam 8K WebGL 360° interactive property tours with 0px-aligned Virtual Declutter & Decor Switching, Living Experience motion vignettes inside rooms, AI Property Concierge, interactive Buyer “Design My Room”, Floor Plan & Neighborhood Intelligence, 9:16 Social Reel Factory, Buyer Analytics, 11 languages + RTL, and MLS Unbranded Compliance Mode.',
    screenshot:
      'True-Space 360° Interactive Property Tours — 8K WebGL room orbiters, 0px decor switcher, Living Experience clips, AI Concierge, 11 languages + RTL & MLS unbranded mode',
    learnMore: {
      items: [
        {
          title: '8K Zero-Seam 360° Rooms, 0px Decor Switcher & Living Vignettes',
          description:
            'Synthesize straight-vertical 360° panoramas from smartphone captures, toggle pixel-aligned Virtual Declutter or staging styles live, and trigger active Living Experience motion clips inside rooms.',
        },
        {
          title: 'AI Property Concierge, Buyer “Design My Room” & Floor Plans',
          description:
            'Answer buyer questions 24/7 with a grounded AI Property Concierge, let buyers restyle rooms interactively, and include generated 2D/3D Floor Plans plus Neighborhood Intelligence.',
        },
        {
          title: '11-Language Global Player + RTL & MLS Unbranded Mode',
          description:
            'Localize HUD controls, room narration, unit conversions (sq ft / m²), and localized currency across 11 languages including RTL Arabic—with 1-click MLS Unbranded Mode and buyer analytics.',
        },
        {
          title: 'Automated MLS Intake Wizard, 9:16 Social Reels & 15-Min Films',
          description:
            'Import listings automatically via the MLS Intake Wizard, estimate condo-to-estate quotes with the composable pricing calculator, export 9:16 social reels, and hand off directly into 15-minute multilingual property films.',
        },
      ],
    },
  },
  {
    icon: 'blueprintStudioSync',
    title: 'Cinematic Storyboard Scores, Art Style Sync & Smart Translation',
    description:
      'Turn every 30-minute Blueprint and Series Bible into a polished presentation deck before rendering video. Pair illustrated 16:9 chapters with studio cinematic MP3 scores and a live mood selector, lock Art Style end-to-end from Blueprint into Production Stage, run Smart 0-Waste Illustration Translation (redrawing only frames with visible text), and share Series Bibles with multilingual text and expressive narration.',
    screenshot:
      'Blueprint Storyboard Studio — Studio cinematic MP3 scores, live mood selector, direct Art Style sync & smart 0-waste multilingual illustration translation',
    learnMore: {
      items: [
        {
          title: 'Studio Cinematic MP3 Scores & Live Mood Selector',
          description:
            'Score your interactive Blueprint storyboard with studio-recorded cinematic tracks across commercial, documentary, memoir, real estate, and thriller moods—switchable live during client review.',
        },
        {
          title: 'Direct Blueprint Art Style Sync → Production Stage',
          description:
            'Lock visual style, aspect ratio, palette, and cinematography once in Blueprint so beat illustrations, Continuity references, and Production Stage renders stay visually cohesive.',
        },
        {
          title: 'Smart Zero-Waste Multilingual Illustration Translation',
          description:
            'Automatically scans storyboard frames for visible on-screen text (signs, headlines, overlays) and translates only text-bearing images—sharing text-free frames across languages at 0 extra credits.',
        },
        {
          title: 'Multilingual Series Bible Share & Expressive Audio Narration',
          description:
            'Share Series Room bibles with live language switching across text and expressive studio narration so international collaborators and clients review in their native language.',
        },
      ],
    },
  },
] as const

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
  treatment: {
    title: 'Illustrated 16:9 Storyboard, Cinematic MP3 Scores & Smart Translation',
    description:
      'Turn your narrative outline into a playable 16:9 illustrated chapter storyboard in under 30 minutes—scored with studio cinematic MP3 tracks and a live mood selector, synced end-to-end via Direct Blueprint Art Style Sync into Production Stage, and localized with Smart Zero-Waste Illustration Translation that only redraws frames containing visible text.',
    learnMore: {
      items: [
        {
          title: 'Studio Cinematic MP3 Scores & Live Mood Selector',
          description:
            'Score your Blueprint Storyboard Player with studio-recorded cinematic music cues across drama, thriller, documentary, memoir, commercial, and real estate moods—switchable live during client review.',
        },
        {
          title: 'Direct Blueprint Art Style Sync → Production Stage',
          description:
            'Lock your visual style, aspect ratio, color palette, and cinematography once in Blueprint so storyboard illustrations, Continuity Vault references, and Production Stage scenes stay visually unified.',
        },
        {
          title: 'Smart Zero-Waste Multilingual Illustration Translation',
          description:
            'Automatically detects visible on-screen text (signs, headlines, overlays) and translates only text-bearing frames while sharing text-free chapters across languages at 0 extra credits.',
        },
        {
          title: 'Multilingual Series Bible & Blueprint Sharing',
          description:
            'Publish read-only or reviewable Blueprint and Series Bible links with creator-controlled multi-language text and expressive studio audio narration.',
        },
      ],
    },
  },
  clipsWorkbench: {
    title: 'Multi-Take Clips, Clip Director, 15s Shots & Draft-to-4K Studio',
    description:
      'Direct, revise, and master every motion shot inside the Fullscreen Clips workbench. Generate continuous shots up to 15 seconds with 1-click Beat Consolidation and Previous-Clip End-Frame Chaining, draft fast at 360p or 720p, open Clip Director for surgical in-place revisions (Fix Anomaly, Relight, Restyle Decor, Refine Prop), and upscale approved hero takes cleanly to 1080p or 4K—with embedded SynthID provenance.',
    learnMore: {
      items: [
        {
          title: 'Clip Director — In-Place Targeted Video Revisions',
          description:
            'Direct plain-language or voice edits on any rendered take (Linked Take or Source Clip) to fix artifacts, shift lighting, or refine props while keeping identity and camera motion locked.',
        },
        {
          title: 'Draft Fast (360p/720p) & Upscale Approved Takes to 4K',
          description:
            'Iterate economically at fast draft resolution across every shot, then upscale only winning hero takes (720p → 1080p/4K or 1080p → 4K) with zero re-rolling.',
        },
        {
          title: 'Up to 15s Extended Shots, Beat Consolidation & Frame Chaining',
          description:
            'Consolidate choppy beats into natural up to 15-second continuous shots, anchor Start + End keyframe bookends, and chain Shot N’s last rendered frame into Shot N+1.',
        },
        {
          title: 'Multi-Take Vault, SynthID Provenance & Self-Healing [Investigate]',
          description:
            'Compare unlimited takes and localized lip-sync versions side-by-side, inspect SynthID digital provenance badges, and resolve render issues in one click.',
        },
      ],
    },
  },
  scriptSupervisor: {
    title: 'FlowDirector — Visual Resonance QA, Audience Bar & 0-Credit Mixer Fixes',
    description:
      'Automated visual QA inside Stage 4 (Review) of the 5-Stage Pipeline across Stills, Clips, and full Scenes. Calibrate grading with the Audience Quality Bar (Social, Creator, or Cinema) or flip to Verdict Only, inspect 5 explained Visual Resonance dimensions, apply 0-credit non-destructive Mixer Auto-Edits with User Choice & 1-Click Undo, or dispatch 1-click Shot Director pickups.',
    learnMore: {
      items: [
        {
          title: '0-Credit FlowDirector Mixer Auto-Edits & 1-Click Undo',
          description:
            'Resolve opening jitter, tail drift, pacing gaps, stray clip audio, or music balance directly in the Mixer at 0 credits—with explicit user choice before applying and full snapshot 1-click Undo.',
        },
        {
          title: 'Audience Quality Bar (Social · Creator · Cinema) & Verdict Toggle',
          description:
            'Calibrate pass thresholds to your audience—Social (72+), Creator (80+), or Cinema (88+)—or toggle Scores Off to view clear Ready to Ship / Polish Recommended verdicts without score anxiety.',
        },
        {
          title: '5 Explained Visual Resonance Dimensions & Per-Stage Scores',
          description:
            'Inspect weighted rubrics tailored independently to Stills, Clips, and full Scenes—so regenerating one asset marks only that stage stale while keeping other passes clearly labeled.',
        },
        {
          title: 'Shot-by-Shot Compliance & 1-Click Shot Director Pickups',
          description:
            'Click any shot card to inspect its start/end still or clip alongside auto-populated Shot Fix Direction, then apply selected pickups in one click when a re-shoot is needed.',
        },
      ],
    },
  },
  productionAgent: {
    title: 'The Unified Production Agent (Adaptive, Resumable & Live Agent Dock)',
    description:
      'One context-aware autonomous studio builder orchestrates Pre-Vis Audio, Keyframe Stills (in parallel), Motion Clips, Stage 3 MP4 Scene Renders, Master Cut, and Promo Trailer from a single dialog. Built with adaptive rate-limit concurrency step-down (eliminating 429 retry stalls), interactive cancelable & backgroundable Agent Dock progress toasts, resumable checkpoints across reloads, and inline [Investigate] self-healing.',
    learnMore: {
      items: [
        {
          title: 'Interactive Cancelable & Backgroundable Agent Dock',
          description:
            'Minimize long batch runs into the floating Agent Dock with live progress toasts, background execution, safe cancellation, and pause/resume controls while you keep editing other scenes.',
        },
        {
          title: 'Adaptive Rate-Limit Concurrency Step-Down',
          description:
            'Automatically detects upstream API throttling (429s) and steps down concurrency smoothly so multi-scene batch runs complete reliably without long backoff stalls.',
        },
        {
          title: 'Resumable Checkpoints & Inline [Investigate] Self-Healing',
          description:
            'Progress persists across browser refreshes with 1-click Resume, while any policy or render anomaly surfaces in the Needs Attention tray with 1-click automated remediation.',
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

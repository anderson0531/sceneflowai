/**
 * Canonical English copy for all landing page Acts, Menus, and Spotlight sections
 * previously rendered with inline English strings.
 *
 * Wired into `src/i18n/buildEnMessages.ts` (`messages/en.json`) and translated
 * across all 13 non-English landing UI locales via `scripts/sync-landing-locale-messages.ts`.
 */

import {
  SCENE_PIPELINE_STAGES,
  SCENE_PRODUCTION_STATIONS,
} from '@/config/landing/sceneProductionLine'
import {
  WALKTHROUGH_CHAPTERS,
  WALKTHROUGH_SEGMENTS,
  WALKTHROUGH_SERIES_CONCEPT,
} from '@/config/walkthrough/seriesToPromoWalkthrough'
import { DEEP_DIVE_TRACKS } from '@/config/walkthrough/deepDiveWalkthroughs'

export const NAV_EXTRAS_COPY = {
  whatItIs: 'What It Is',
  howItWorks: 'How It Works',
  howToMonetize: 'How to Monetize',
  longformBlueprint: 'Longform Blueprint',
  twoPerspectives: 'Creators & White-Label Studios',
  overviewWhatItIs: 'Overview · What SceneFlow Is',
  threeStepWorkflow: '3-Step Workflow (Autopilot + Control)',
  blueprint30Min: '30-Min Blueprint Storyboard',
  productionLine10: '5-Stage Scene Pipeline',
  studioAtlasAndFeatures: 'Interactive Studio Atlas & Features',
  overviewMonetize: 'Overview · Two Perspectives',
  socialSmartTvSub: 'Creators · Films, Series, Docs & Podcasts',
  whiteLabelSub: 'White-Label Video Service Providers',
  immersiveTourSub: 'Immersive Tour™ (8K 360° Panoramas)',
  immersiveTourShort: 'Immersive Tour™',
  immersiveTourFull: 'SceneFlow Immersive Tour™ (8K 360°)',
  mobileAct1: '01 · What SceneFlow Is',
  mobileAct2: '02 · How SceneFlow Works',
  mobileAct3: '03 · How to Monetize SceneFlow',
  mobileAct4: '04 · Pricing & Trust',
  footerWhatItIs: 'What SceneFlow Is',
  footerHowItWorks: 'How SceneFlow Works',
  footerStudioAtlas: 'Interactive Studio Atlas',
  footerSocialSmartTv: 'Creators · Films, Series & Podcasts',
  footerAboutLeadership: 'About & Leadership',
  vspSolutionNav: 'Video Agencies (VSP)',
  creatorsSolutionNav: 'Social Creators',
  filmmakersSolutionNav: 'Filmmakers',
  solutionsByUseCase: 'Solutions by Use Case',
  platformAndPricing: 'Platform & Pricing',
  realEstate360Sub: 'Real Estate 360° & Living Tours',
  footerLiveCondoTour: 'Live 360° Property Tour Demo',
} as const

export const PERSPECTIVE_ANCHOR_COPY = {
  ariaLabel: 'One AI Production Platform, Two Perspectives',
  badge: 'One Platform · Two Perspectives',
  headlineLead: 'Built for',
  headlineAccent: 'Creators & White-Label Video Service Providers.',
  definition:
    'SceneFlow is a cloud AI film and video production studio engineered for long-form continuity—used directly by Creators to publish original films and series, or white-labeled by Video Service Providers as their invisible client production engine.',
  creator: {
    eyebrow: 'Perspective 1 · Direct Studio Use',
    title: 'Independent Creators & Filmmakers',
    badge: 'Own 100% IP',
    summary:
      'You are the director and publisher. Turn a concept or script into continuity-locked series, documentaries, movies, and video podcasts—without juggling fragmented prompt tools.',
    bullets: [
      'Produce 1-hour+ films, episodic series, documentaries & automated video podcasts',
      'Lock characters, voices & sets once in your Series Bible and Continuity Vault',
      'Monetize across YouTube Smart TV, sponsorships, memberships & FAST licensing (100% IP)',
    ],
    ctaPrimary: 'Explore Creator Path',
    ctaSecondary: 'Watch 6 Genre Examples',
  },
  provider: {
    eyebrow: 'Perspective 2 · B2B Studio Backend',
    title: 'White-Label Video Service Providers',
    badge: '0% Rev Share',
    summary:
      'Your clients see your brand, domain, and pricing—never SceneFlow. Automate client intake and storyboard approvals, quote production on your terms, and scale delivery with built-in budget guardrails.',
    bullets: [
      'Automated branded client intake, narrated storyboards, photo-likeness & optional 1080p MP4s',
      'Quote-gated Production Stage with hard credit caps so you control pricing and margins',
      'Deliver client memoirs, brand films, training & specialty verticals with 0% SceneFlow rev share',
    ],
    ctaPrimary: 'Explore White-Label Studio Path',
    ctaSecondary: 'Compare Platform Plans',
  },
  pillars: [
    {
      label: 'Locked Cast & Aging',
      detail: 'Same faces & wardrobes from scene 1 to 100',
    },
    {
      label: 'Consistent Sets & Props',
      detail: 'Reuse rooms, worlds & objects across episodes',
    },
    {
      label: '70+ Language Dubbing',
      detail: 'Native voices, lip-sync & score from one master',
    },
    {
      label: 'Autopilot + Shot Control',
      detail: 'Agents run production; override any frame anytime',
    },
  ],
} as const

export const HERO_EXTRAS_COPY = {
  supportingCreditsLine:
    'Usage-based credits · No agency revenue share · 14 interface languages & 70+ audio tracks',
  pricingShort: 'Pricing',
  renderedViaCredits: 'Rendered via SceneFlow Credits',
  scrollToSolutions: 'See who SceneFlow is built for',
} as const

export const LANDING_ACTS_COPY = {
  whatIs: {
    actNumber: 'Act 01',
    eyebrow: 'What SceneFlow Is',
    headline: 'One AI Film & Video Production Studio — Built for Long-Form Continuity.',
    summary:
      'Not a 10-second prompt clip app. Lock characters, locations, props, and 70+ language voices across entire films and series—used directly by Creators or white-labeled by Video Service Providers.',
    quickLinks: {
      perspectives: '2 Perspectives',
      formats: '6 Playable Formats',
      continuity: 'Longform Continuity Craft',
      howItWorks: 'Jump to How It Works',
      monetize: 'Jump to How to Monetize',
    },
  },
  howItWorks: {
    actNumber: 'Act 02',
    eyebrow: 'Longform Production Orchestration & Automation',
    headline: 'Orchestrate 200–300 Shots Automatically — With Shot-by-Shot Director Control.',
    summary:
      'Move beyond one-off clip prompting. Manage full series, optimize concepts in Blueprint, validate pacing with Audience Resonance, run concurrent Production Agent waves, audit continuity in Flow Director, and review in Screening Room.',
    quickLinks: {
      longformOrchestration: '200–300 Shot Orchestration',
      fullWalkthrough: 'Live Concept → Promo Proof',
      threeSteps: '3-Step Workflow',
      recordingStudio: 'Recording & 2K Host',
      hostAvatars: 'Founder Avatar Podcast (15m)',
      creatorAutomation: 'Creator Automation',
      creditPricing: 'Credit Pricing',
      storyboard: '30-Min Storyboard',
      studioTour: '4-Room Studio Tour',
      productionLine: '5-Stage Pipeline',
      studioAtlas: 'Interactive Studio Atlas',
    },
  },
} as const

export const PRODUCTION_EXAMPLES_EXTRAS_COPY = {
  genreTabs: {
    drama: 'Cinematic Drama',
    animation: 'Animated Series',
    documentary: 'Documentary',
    training: 'Training Series',
    podcast: 'Video Podcast',
    memoir: 'Life Memoir',
  },
  recipePills: {
    drama: '100% Full-Motion Cinema · 360p Draft → 1080p/4K',
    animation: '100% Full-Motion Series · Locked Cast & Style',
    documentary: 'Express 4K + Selective Motion · ~$1.27–$1.70/min',
    training: 'Express 4K + Motion Explainers · 70+ Languages',
    podcast: 'Hybrid Podcast · Built-In Desktop Studio + 4K Art + Motion',
    memoir: 'Smart 4K Express Cinema · ~$17–$51 / film',
  },
  liveBadge: 'Live',
  liveBannerLead: 'Interactive 15-Chapter Blueprint Storyboard Player & Screening Room',
  liveBannerTail:
    'Inspect real multi-language storyboards and trailers below; full-motion 4K masters scale on signoff.',
  founderPodcastProofBadge: 'Live Founder Avatar Proof',
  founderPodcastProofTitle: 'Watch Brian Anderson’s 15-Min AI Avatar Podcast + 50s Vertical Short',
  founderPodcastProofCta: 'Watch 15-Min Episode',
} as const

export const BLUEPRINT_SPOTLIGHT_COPY = {
  badge: 'Shared Blueprint & 15-Chapter Storyboard Player',
  titleLead: 'Bring Your Vision to Life in',
  titleAccent: 'Under 30 Minutes',
  titleTail: '— Then Share It.',
  subtitleLead: 'Every Blueprint now ships with an interactive',
  subtitleHighlight: '16:9 Narrated Storyboard Player',
  subtitleMid:
    '—complete with up to 15 illustrated chapters, cinematic voiceover, genre-matched background score, and creator-published multi-language audio. Share one link for instant alignment or client signoff',
  subtitleBefore: 'before',
  subtitleTail: 'committing to full 4K motion production.',
  stage1: {
    pill: 'Stage 1 · Under 30 Minutes',
    subPill: 'Automated Self-Service',
    title: 'Shared Blueprint & 15-Chapter Storyboard Player',
    desc: 'A complete, playable visual pitch you can generate and share immediately—ideal for validating story beats, gathering family memories, or winning client approval before production spend.',
    bullets: [
      {
        lead: '16:9 Cinema Storyboard Player:',
        body: 'Play/Pause, chapter filmstrip navigation, scrubber, captions, and fullscreen right from the top of the Blueprint.',
      },
      {
        lead: 'Cinematic Narration + Background Score:',
        body: 'Default prestige storyteller voice paired with genre-matched underscore that ducks cleanly beneath every chapter.',
      },
      {
        lead: 'Creator-Controlled Multi-Language Audio:',
        body: 'Publish intentional audio languages from Studio—viewers switch languages cleanly with zero unauthorized generation or credit drain.',
      },
      {
        lead: 'Instant Share Link & Signoff:',
        body: 'Send one link to family, investors, or clients to watch, listen, comment, and approve.',
      },
    ],
    tags: [
      'Up to 15 Narrated Chapters',
      'Genre-Matched Score',
      'Protected Read-Only Link',
    ],
  },
  stage2: {
    pill: 'Stage 2 · On Blueprint Approval',
    subPill: 'Full Cinema Upgrade',
    title: 'Full 4K Motion Production & Screening Room',
    desc: 'Once the 15-chapter Blueprint is locked and signed off, upgrade seamlessly into scene-by-scene 4K production with zero rework—preserving every character, wardrobe, and story beat.',
    bullets: [
      {
        lead: 'Full Production Script & Continuity Vault:',
        body: 'Expand approved chapters into shot-level scripts with locked character faces, wardrobes, locations, and props.',
      },
      {
        lead: 'Multi-Voice Dialogue, SFX & Score Mixing:',
        body: 'Cast individual character voices, layer custom sound effects and bespoke music cues, and preview in the Screening Room.',
      },
      {
        lead: '4K Stills, Full-Motion Veo/Omni Clips & 70+ Language Dubs:',
        body: 'Ship a Same-Day 4K Cinema Cut or render full-motion episodic masters only after everyone agrees on the story.',
      },
    ],
    tags: ['Zero Wasted Render Spend', '4K Cinema & Full-Motion Ready'],
  },
  scenarios: [
    {
      title: 'Creators & Filmmakers',
      body: 'Turn a pitch into a playable 15-chapter narrated storyboard in under 30 minutes—test story resonance with collaborators or backers before investing in 4K motion renders.',
    },
    {
      title: 'Self-Service Family & Memoir',
      body: 'Generate an automated Blueprint and immediately share the Storyboard Player link with family and friends—everyone watches, listens, and adds memories before final film production.',
    },
    {
      title: 'White-Label Video Service Providers',
      body: 'Deliver automated branded storyboards—with optional customer photo-likeness iterations and downloadable 1080p Storyboard MP4s—then stop at Quote Requested before committing full production spend.',
    },
  ],
  ctaPrimary: 'Experience a Live Shared Blueprint Player',
  ctaSecondary: 'Explore Live Production Examples',
} as const

export const SCENE_PRODUCTION_LINE_COPY = {
  badge: 'Inside the Production Stage · 5-Stage Scene Pipeline',
  titleLead: 'Start With an Expert Baseline.',
  titleAccent: 'Direct Every Detail in Plain Language.',
  subtitle:
    'Never wrestle with a blank prompt box—and never settle for black-box AI output you can’t refine. SceneFlow builds a cinema-grade baseline across all 5 production stages (Prep, Sound, Visuals, Review, Deliver), then gives you the director’s mic to speak or type natural instructions over every shot, track, and frame.',
  modeBaseline: '1. Expert Baseline',
  modeDirected: '2. Speak or Type to Direct',
  stagePrefix: 'Stage',
  stageToolsLabel: 'Tools',
  stationPrefix: 'Stage',
  overrideActive: 'Director Override Active · View Baseline',
  viewingBaseline: 'Viewing Baseline · Preview Directed',
  stationOutput: 'Stage Output:',
  nextPrefix: 'Next:',
  step1Label: 'Step 1 · Expert Baseline',
  autoBuilt: 'AUTO-BUILT',
  step2Label: 'Step 2 · Speak or Type Direction',
  appliedLabel: 'Applied ✓',
  clickToPreview: 'Click to Preview',
  resultLabel: 'Result:',
  bottomNote:
    'Direct a single shot manually by voice or text—or let SceneFlow’s Production Agents execute across all 5 stages while you keep final cut.',
  ctaExamples: 'See Playable Examples',
  ctaStartDirecting: 'Start Directing in Studio',
  phases: Object.fromEntries(SCENE_PIPELINE_STAGES.map((p) => [p.id, p.label])),
  stageSummaries: Object.fromEntries(SCENE_PIPELINE_STAGES.map((p) => [p.id, p.summary])),
  stations: Object.fromEntries(
    SCENE_PRODUCTION_STATIONS.map((s) => [
      s.id,
      {
        label: s.label,
        phaseLabel: s.phaseLabel,
        tagline: s.tagline,
        headline: s.headline,
        baselineTitle: s.baselineTitle,
        baselineSummary: s.baselineSummary,
        directorCommand: s.directorCommand,
        directedOutcome: s.directedOutcome,
        deliverable: s.deliverable,
        nextStationLabel: s.nextStationLabel,
        badges: [...s.badges],
      },
    ])
  ),
} as const

export const KEY_FEATURES_EXTRAS_COPY = {
  subtitleUnified:
    'Inspect every screen and control in the Interactive Studio Atlas, watch unedited live captures, or browse by use case.',
  tabStudioAtlas: 'Studio Atlas',
  tabStudioAtlasTitle:
    'Inspect all 7 studio screens, 40 workspaces, and 7-language guided narration',
  tabLiveWalkthroughs: 'Live Walkthroughs',
  tabLiveWalkthroughsTitle: 'Watch real unedited in-app video walkthroughs of SceneFlow Studio',
  atlasStatsSuffix: 'Core Screens · Workspaces · Controls · 7-Lang Studio Voice',
  atlasHeadline: 'Explore every screen, tab, and control right here',
  atlasDescription:
    'Pick any workspace below to expand the Interactive Studio Atlas inline with Spotlight X-Ray pins, instant control search, and 7-language guided narration—no new window required.',
  showAtlasCta: 'Show Interactive Studio Atlas',
  tourBadge30s: '30s Tour',
  atlasScreens: {
    dashboard: { title: 'Dashboard', badge: 'Command Center' },
    projects: { title: 'Projects', badge: 'Kanban & Catalog' },
    'series-room': { title: 'Series Room', badge: 'Shared Bible & Canon' },
    'producer-team': { title: 'Producer & Team', badge: 'Agency & White-Label' },
    'blueprint-room': { title: 'Blueprint Room', badge: 'Script & Resonance QA' },
    'production-stage': { title: 'Production Stage', badge: '5-Stage Scene Pipeline' },
    'screening-room': { title: 'Screening Room', badge: 'Review & Global Export' },
  },
} as const

export const MONETIZE_HUB_COPY = {
  eyebrow: 'Act 03 · How to Monetize SceneFlow · One Credit Engine · Two Ways to Build',
  titleLead: 'Turn One Production Engine Into',
  titleAccent: 'Two Automated Revenue Models.',
  subtitle:
    'Produce recurring Cinematic, Documentary & Podcast series as an independent Creator — or operate a 100% White-Label Video Service Provider studio delivering client films, memoirs, training, brand stories, and specialty vertical packages with zero SceneFlow revenue share.',
  mobileTabSocial: 'Creators',
  mobileTabWhiteLabel: 'White-Label Studios',
  social: {
    eyebrow: 'Path 1 · Creators · Social Media & Smart TV Monetization',
    title: 'Cinematic, Documentary & Podcast Series',
    badge: 'With Automation',
    formats: [
      'Cinematic Series & Movies',
      'Documentary Series',
      'Automated Podcast Series',
      '70+ Language Dubbing',
    ],
    description:
      'Lock one universe in your Continuity Vault and automate recurring episodes across Cinematic Series, Documentaries, and Video Podcasts. Stack YouTube Smart TV mid-roll AdSense ($4–$10+ RPM), automated Shorts/Reels clip packs, 70+ language dubbing reach, brand sponsorships, Patreon & Tubi/FAST licensing.',
    bullets: [
      {
        lead: 'Under 30 min:',
        body: 'Share an illustrated 15-chapter Narrated Storyboard Player with score before full 4K production',
      },
      {
        lead: 'Automated Series Pipeline:',
        body: 'Batch episode direction, 70+ language dubbed audio tracks & Hour-1 YouTube Hype launch alerts',
      },
      {
        lead: '',
        body: 'Audience Resonance™ story QA built to protect YPP monetization & Ad RPM',
      },
    ],
    ctaPrimary: 'Explore Creator Path',
    ctaSecondary: 'View Credit Pricing',
  },
  whitelabel: {
    eyebrow: 'Path 2 · White-Label Video Service Providers',
    title: 'Branded Client Production Studio',
    badge: '0% Rev Share',
    formats: [
      'Video Memoirs',
      'Brand & Promo Films',
      'Training & SOPs',
      'Property & Event Tours',
    ],
    description:
      'Use SceneFlow as your invisible backend with bulk credit tiers, 80%–88% net margins, and 100% branded client portals across Video Memoirs, Brand Films, Training/SOPs, and specialty verticals.',
    bullets: [
      {
        lead: 'Automated Client Blueprints & Photo Likeness:',
        body: 'Clients generate a narrated 15-chapter storyboard, optionally upload real photos or buy a 1080p Storyboard MP4, and stop cleanly at Quote Requested',
      },
      {
        lead: 'Quote-Gated, Budget-Capped Production:',
        body: 'Review scope, set your client price and credit caps, then run parallel Production Agents across Memoirs, Brand, Training, or optional Real Estate 8K 360° playbooks',
      },
      {
        lead: '',
        body: '100% white-label intake, custom domains, multi-PM RBAC & BYOK Enterprise scaling',
      },
    ],
    ctaPrimary: 'Explore White-Label Studios',
    ctaSecondary: 'Preview Branded Storefront',
  },
  filterLabel: 'Show Below:',
  filterAll: 'Both Paths',
  filterSocial: 'Path 1: Creators',
  filterWhiteLabel: 'Path 2: White-Label Studios',
} as const

export const INDIE_MONETIZATION_COPY = {
  eyebrow: 'Social Media & Smart TV Monetization · With Automation',
  titleLead: 'Automate Cinematic, Documentary & Podcast Series.',
  titleAccent: 'Own Smart TV & Social Reach.',
  subtitle:
    'Audiences increasingly watch more YouTube documentaries, indie cinema features, and video podcast series on living-room Smart TVs than legacy streaming apps. Lock one Series Bible, automate repeatable episode production and 70+ language dubbing, and stack five compounding social & streaming revenue layers.',
  smartTvCaption: '30–60 Min Living-Room Smart TV Format',
  smartTvBadge: 'High-RPM Long-Form',
  mobileTabs: {
    scifi: 'Cinematic',
    docs: 'Documentary',
    podcast: 'Podcasts',
  },
  lanes: {
    scifi: {
      badge: 'Lane 1 · Cinematic Series',
      metric: '7-Day Hype IP',
      title: 'Shared-Universe Sci-Fi / Drama Series & (Full Movie) Features',
      body: 'Lock cast, locations, and tone in Series Room, automate recurring episodes, then package 45–60 minute (Full Movie) cuts for TV movie night. Render continuity-locked dialogue and kinetic action on Google Cloud Vertex AI (Omni 1.2 Flash)—then trigger Hour-1 YouTube Hype alerts.',
    },
    docs: {
      badge: 'Lane 2 · Documentary Series',
      metric: '$4–$10+ Tier-1 RPM',
      title: 'Documentaries, Science Deep-Dives & Historical Docudramas',
      body: 'Living-room viewers actively binge 30–60 minute deep dives on space, physics, ancient civilizations, engineering marvels, and business history. Combine Express 4K Cinema with automated historical reenactments for ultra-low compute cost, high retention, and advertiser-friendly RPMs.',
    },
    podcast: {
      badge: 'Lane 3 · Podcast Series',
      metric: 'Automated Cadence',
      title: 'Automated Video Podcast & Visual-Essay Series',
      body: 'Run weekly multi-host shows, investigative explainers, or commentary networks with consistent studio sets and cloned/licensed voices. Automatically generate full 16:9 YouTube & Spotify Video episodes, 70+ language audio dubs, and vertical Shorts/Reels highlight clips for omnichannel sponsorship revenue.',
    },
  },
  stackTitle: 'The 5-Layer Indie AI Studio Revenue Stack',
  stackSubtitle:
    'AdSense ($1.50–$10+ RPM) · 70+ Dubs · $15–$35 CPM Sponsors · Patreon · Tubi/FAST (100% IP)',
  stackNote: 'One continuity-locked IP catalog · Five compounding income streams',
  layers: [
    {
      tag: '$1.50–$10+ RPM',
      title: 'Smart TV Mid-Roll AdSense',
      detail:
        '30–60 min lean-back documentaries, science deep-dives, and indie movies unlock 4–6+ mid-roll slots and premium living-room TV CPMs—dramatically higher than short-form feed RPMs.',
    },
    {
      tag: '2x–4x Global Reach',
      title: '70+ Language Dubbing Multiplier',
      detail:
        'Attach native Spanish, Portuguese, Hindi, Arabic, Japanese, and Thai audio tracks inside the same YouTube video via Multi-Language Audio without re-editing visuals.',
    },
    {
      tag: '$15–$35 CPM',
      title: 'Mid-Roll Brand Sponsorships',
      detail:
        'Tech, gaming, VPN, education, and AI sponsors buy on average view velocity—not raw subscriber count—turning breakout releases into $5K–$15K+ sponsored episodes.',
    },
    {
      tag: '$1K–$10K+/mo',
      title: 'Patreon, Memberships & Paid Hype',
      detail:
        'Convert superfans into recurring members with early access, Series Bibles, behind-the-scenes workflows, story voting, and YouTube Paid Hype during launch week.',
    },
    {
      tag: 'Retain 100% IP',
      title: 'Tubi & FAST Catalog Licensing',
      detail:
        'Package completed 45–90 minute features and multi-episode seasons for non-exclusive FAST streaming deals on Tubi, Freevee, and Filmhub while keeping full IP ownership.',
    },
  ],
  safeguardBadge: 'Built to Pass YouTube’s Inauthentic Content Policy & Protect Ad RPM',
  safeguardBody:
    'YouTube demonetizes generic prompt-spammed clips—but actively rewards original, human-directed narrative films. SceneFlow replaces 6 disconnected subscriptions with Audience Resonance™ story QA, Continuity Vault locks, Hybrid 4K Express + Omni 1.2 Flash motion, 70+ language audio dubbing, and Hour-1 Hype Launch Alerts.',
  safeguardBullets: [
    'Real storyline retention (not random clips)',
    'Built-in 7-Day YouTube Hype email triggers',
    'Synthetic Media disclosure & RPM guardrails',
  ],
  ctaPrelaunch: 'Request Pre-Launch Access',
  ctaLaunch: 'Launch Your Indie Studio ($9)',
  ctaCompare: 'Compare Creator & Studio Plans',
} as const

export const HOW_IT_WORKS_SIMPLE_COPY = {
  autopilotLabel: 'Autopilot',
  controlLabel: 'Director Control',
  step1: {
    stepLabel: 'Step 01',
    title: 'Blueprint & Continuity Lock',
    timing: '~30 min',
    summary:
      'Turn a 1-sentence concept or script into a scored 16:9 storyboard with locked Art Style, cast faces, wardrobes, locations, and props before spending render credits.',
    autopilot:
      'Auto-generates treatment, script, studio MP3 storyboard score, visual reference vault & shareable player.',
    control:
      'Revise any scene, sync Art Style directly to Production, and translate only text-bearing frames at 0 waste.',
  },
  step2: {
    stepLabel: 'Step 02',
    title: 'Automated Scene Production',
    timing: 'Autopilot + Override',
    summary:
      'Produce voice-acted dialogue, narration, music, SFX, start/end stills, and fast up-to-15s draft clips automatically—then polish takes in Clip Director and upscale approved hero clips to 4K.',
    autopilot:
      'Run the Production Agent to batch-generate audio, keyframes, and fast 360p/720p draft clips (up to 15s) in continuity order.',
    control:
      'Direct in-place revisions with Clip Director, chain end-frames seamlessly, and upscale only approved hero takes to 4K.',
  },
  step3: {
    stepLabel: 'Step 03',
    title: 'Review, Dub & Deliver 4K Masters',
    timing: '70+ Languages',
    summary:
      'Audit visual continuity with FlowDirector, apply 0-credit Mixer auto-edits with 1-click Undo, mix multi-track sound, dub natively into 70+ languages, and publish or hand off to clients.',
    autopilot:
      '1-click FlowDirector visual QA (Social, Creator, or Cinema bar), 0-credit Mixer fixes, native dubbing & 4K export.',
    control:
      'Choose free non-destructive Mixer trims with Undo or targeted shot pickups, then share branded client portals.',
  },
  pipeline5: {
    eyebrow: 'Inside Every Scene · 5-Stage Production Pipeline',
    title: '1. Prep → 2. Sound → 3. Visuals → 4. Review → 5. Deliver',
    subtitle: 'Autopilot runs all 5 stages end-to-end — click any stage to inspect live controls.',
    stages: {
      prep: {
        label: 'Prep',
        summary: 'Plan camera framing & lock cast/set refs',
        tools: ['Direction', 'Continuity'],
      },
      sound: {
        label: 'Sound',
        summary: 'Cast voices, voiceover & bespoke score',
        tools: ['Dialogue & SFX', 'Narration', 'Music'],
      },
      visuals: {
        label: 'Visuals',
        summary: '4K stills, 15s clips, Clip Director & Draft → 4K',
        tools: ['Stills', 'Clips'],
      },
      review: {
        label: 'Review',
        summary: 'AI visual QA, 0-credit Mixer fixes & 1-click pickups',
        tools: ['FlowDirector'],
      },
      deliver: {
        label: 'Deliver',
        summary: 'Multi-track cut & 70+ language dubs',
        tools: ['Mixer', 'Streams'],
      },
    },
  },
  deepDiveTitle: 'Want to inspect every room, agent, and control under the hood?',
  deepDiveSubtitle:
    'Explore the full 7-screen Interactive Studio Atlas or expand the 4-room tour & 5-stage pipeline breakdown right here.',
  openAtlasCta: 'Explore Full Studio Walkthrough',
  expandBreakdownCta: 'Inspect 4-Room Tour & 5-Stage Pipeline',
  hideBreakdownCta: 'Hide Full Breakdown',
} as const

export const VIDEO_SERVICES_EXTRAS_COPY = {
  realEstateHubEyebrow:
    'Dedicated White-Label Verticals · Real Estate True-Space 360° & Living Tours',
  realEstateHubTitle:
    'Launch a White-Label Real Estate 360° & Living Tour Studio, Memoir Service, or Agency',
  realEstateHubDesc:
    'Turn raw, unprepped smartphone photos into zero-seam True-Space 360° rooms, Virtual Declutter & Decor, active Living Experience motion vignettes, and 15-minute multilingual social tours (EN / ES / JA / TH) from $150K condos to $10M estates.',
  realEstateHubCta: 'Real Estate 360° & Living Tours',
  condoLiveCta: 'Try $185K Condo 360°',
  memoirHubCta: 'Video Memoirs',
  indieStudiosHubCta: 'Indie & Brand Studios',
  pathBadge: 'White-Label Client Studios',
  mobileStrip: {
    blueprint: 'Blueprint',
    express4k: '10–15m Express 4K',
    fullMotion: 'Hybrid 4K Feature',
    netSuffix: 'net',
  },
  ladderDisclosureTitle: 'Example Client Offer Ladder ($29 / $149 / $699 You Set) & Margin Math',
  ladderDisclosureSubtitle:
    '83%–89% pre-labor margin · 0% SceneFlow rev share · vs. $149/mo Pro & $499/mo Scale platform cost',
  ladderEyebrow: 'Example Client Fees You Set ($29 / $149 / $699) · Separate From SceneFlow SaaS Pricing',
  ladderTitle:
    'Keep 83%–89% Pre-Labor Margin From Automated Blueprints to Quote-Gated 4K Productions',
  zeroRevShare: '0% SceneFlow Revenue Share',
  creditTiersLink: 'SceneFlow Platform Plans ($149 Pro · $499 Scale) →',
  tiers: [
    {
      price: '$29',
      offer: 'Automated Blueprint + Photo-Likeness Pass',
      badge: 'Example Client Fee · Self-Funding Intake',
      compute: '~$5 compute',
      pm: '0 min PM ($0)',
      profit: '+$24 net profit',
      margin: '~83% margin',
      detail:
        'Automated client intake, 15-chapter narrated storyboard, optional real photo likeness iteration & AR check. Stops cleanly at Quote Requested before you commit render budget.',
    },
    {
      price: '$149',
      offer: 'Express 4K Milestone Tribute (10–15 min)',
      badge: 'Example Client Fee · Same-Day Deliverable',
      compute: '~$17 compute',
      pm: '~1 hr PM (~$35)',
      profit: '+$97 net profit',
      margin: '~89% pre-labor',
      detail:
        'Same-Day 10–15 min Express 4K Tribute (~110 directed frames), cloned voiceover & score ready in 2–4 hours — or step up to a 30–60 min Feature Memoir ($299–$399 · $32–$51 compute).',
    },
    {
      price: '$699',
      offer: 'Hybrid Full-Motion 4K Documentary (30–50 min)',
      badge: 'Example Client Fee · Flagship Package',
      compute: '~$98 compute',
      pm: '~3 hrs PM (~$105)',
      profit: '+$496 net profit',
      margin: '~86% pre-labor',
      detail:
        '15% Full-Motion Omni hero scenes + 85% Smart 4K Express, client credit caps, FlowDirector QA, Screening Room signoff & 70+ language dubs.',
    },
  ],
  previewStorefrontDemo: 'Preview a Sample White-Label Client Storefront →',
  previewStorefrontShort: 'Preview a Sample White-Label Client Storefront →',
  longformCraftDisclosureTitle:
    'Inspect Client Deliverable Proof · 68-Min Life Story & Real Estate Remodel Craft',
  proMath: {
    title: 'Platform Cost: $149/mo Operator Pro · 3,500 cr/mo',
    badge: '1.35× Wholesale Compute + $0.01/cr Top-Ups',
    item1Lead: '10–15 Min Tribute ($149) · 30–60 Min Feature ($299–$399):',
    item1Body:
      '~$17 compute on a $149 10–15 min Tribute (~89% pre-labor margin) or $32–$51 compute on a $299–$399 30–60 min Feature (~87%–89% pre-labor margin).',
    item2Lead: 'Hybrid Full-Motion 4K Documentary ($699):',
    item2Body:
      '~$98 compute (15% Omni + 85% Smart 4K) + ~3 hrs PM → $699 example client fee = +$496 net (~86% pre-labor margin). Order #1 covers Operator Pro 3× over.',
  },
  scaleMath: {
    title: 'Platform Cost: $499/mo Agency Scale · 12,000 cr/mo',
    badge: '1.30× Wholesale · 10 PM Seats · 15% BYOK',
    item1Lead: 'High-Volume Express 4K Slate:',
    item1Body:
      '12,000 starter cr/mo + lowest 1.30× wholesale compute fuels 7+ 10–15 min Tributes ($149) or 3 full 60-min Features ($349) included before $0.01/cr bulk top-ups — 0% rev share.',
    item2Lead: 'Mixed Agency & Brokerage Slate:',
    item2Body:
      'Hybrid Full-Motion 4K Features (~$98 compute @ $699 retail) + 30–60 min Express Features (~$42 compute @ $349) fuel $5K–$10K+/mo gross before $250 / 25,000 cr ($0.0100/cr) bulk top-ups.',
  },
  modularAddons: {
    disclosureTitle: 'Modular White-Label Add-Ons (Extra Tours, Vault & Seats)',
    disclosureSubtitle:
      '150 cr/mo tour slots · +$15/100 GB storage · $19/mo pause · +$29/PM seat',
    eyebrow: 'Modular White-Label Add-Ons · VSP Input Pricing',
    heading: 'Scale Hosted Portals, Continuity Vaults & Operator Seats on Demand',
    pricingNote: 'VSPs set client pricing & bundles independently',
    items: [
      {
        title: 'Active Immersive Tour Slots',
        price: '150 cr/mo (~$1.50)',
        detail:
          'Per extra published property/client tour above included tier slots (15 in Pro · 60 in Scale). 0 cr playback.',
      },
      {
        title: 'Extra Continuity Vault Storage',
        price: '+$15/mo per 100 GB',
        detail:
          'Expand active client asset & cast retention beyond included storage (150 GB Pro · 750 GB Scale).',
      },
      {
        title: 'Vault Hosting Pause Mode',
        price: '$19/mo',
        detail:
          'Keep client Screening Room links and Continuity Vaults hosted read-only during seasonal lulls.',
      },
      {
        title: 'Custom Domain & Extra PM Seats',
        price: 'Included in Scale · +$29/seat',
        detail:
          '3 seats in Operator Pro, 10 PM seats + Custom Domain & RBAC credit guardrails in Agency Scale.',
      },
    ],
  },
  trustStrip: {
    zeroLoginWhiteLabel: 'Zero-Login White-Label',
    expressMotionFirewall: 'Express 4K Motion Firewall',
    photosNeverTrainAi: 'Client Photos Never Train AI',
  },
  expand: 'Expand',
  collapse: 'Collapse',
} as const

export const IMMERSIVE_TOUR_COPY = {
  eyebrowPrimary: 'Optional Real Estate Add-On · SceneFlow Immersive Tour™',
  eyebrowSecondary: 'Powered by Vertex AI · 8K 360° & 3D Depth',
  titleLead: 'Elevate Real Estate Packages With',
  titleAccent: 'SceneFlow Immersive Tour™',
  subtitle:
    'An optional high-margin addition for Real Estate offerings that delivers a unique interactive 360° buyer experience in addition to the listing’s promotional reels and Master Walkthrough Video. Produce once inside SceneFlow Blueprint & Production and deliver in Stills + Audio Only (lower cost & faster same-day delivery) or Full Motion Video (PM-directed 4K flythroughs, before/after remodels, live events & multilingual agent sync) — 100% white-label and embeddable on any brokerage site.',
  ctaExperienceDemo: 'Experience Live Tour (/tour/flagship)',
  ctaStudio: 'White-Label Tour Studio',
  tab360: '8K 360° Room Panorama',
  tabAerial: '4K Aerial Flythrough',
  roomGreatRoom: 'Oceanfront Great Room',
  roomGreatRoomShort: 'Great Room 360°',
  roomKitchen: 'Chef’s Kitchen Remodel',
  roomKitchenShort: 'Chef’s Kitchen 360°',
  aerialLocationBadge: 'Malibu, CA · Golden Hour Flythrough',
  viewerHint360: 'Drag to look around 360° · Vertex AI 8K · Use + / − to zoom',
  panoCaptionEyebrow: '742 Oceanfront Terrace · Malibu, CA · 8K 360° Equirectangular Orbiter',
  panoCaptionDesc:
    'Grounded in N/E/S/W listing plates via Vertex AI — zero LiDAR rig required.',
  openFullTour: 'Open Full Tour',
  openPlayer: 'Open Player',
  portalBadge: 'Live Portal · 9 Spaces · 27 Deep-Dives · EN / ES / JA / TH',
  aerialHeadline: 'Explore 8K 360°, N/E/S/W, Compare Remodels, Events & Additions',
  audioHearSample: 'Hear Agent Narration Sample:',
  audioPlayingPrefix: 'Playing Agent Narration:',
  miniCards: {
    orbiterLive: 'Live',
    orbiterBadge: '8K 360° Orbiter',
    orbiterLabel: 'Switch 360° Room',
    remodelBadge: 'Redesign',
    remodelLabel: 'Before / After Remodel',
    eventsBadge: 'Live Events',
    eventsLabel: 'Sunset Cocktail Party',
    additionsBadge: 'Additions',
    additionsLabel: '+ Guest Casita ADU',
  },
  packageDisclosureTitle: 'What’s Included: 3-Part Package & 4 Interactive Modes',
  packageDisclosureSubtitle:
    'Promo Reels + Master Walkthrough + Optional 360° Tour · Redesigns · Events · Agent Sync',
  packageDisclosureBadge: '4 Modes',
  pillars: [
    {
      title: '8K 360° Room Panoramas & 3D Depth Views (Vertex AI)',
      desc: 'Interactive WebGL 360° equirectangular room orbiters upscaled to 4K/8K, paired with metric depth maps for 3D parallax and cross-angle N/E/S/W grounding — no LiDAR rig required.',
    },
    {
      title: 'Pixel-Locked Mask Staging, Redesigns & Additions',
      desc: 'Swap furniture, cabinetry, or finishes using Vertex AI Gemini hard-mask editing while locking walls, windows, and 360° seams untouched — with Before/After Compare and structural add-ons (+Wine Bar, +Pool, +ADU).',
    },
    {
      title: 'Live Events & Buyer Lifestyle Matching',
      desc: 'Buyers envision Sunday family gatherings, twilight cocktail parties, and personalized recommendations matched to how they live.',
    },
    {
      title: 'In-Scene Agent Sync & EN / ES / JA / TH Narration',
      desc: '60+ minutes of agent-directed consultative sales commentary and native localization across English, Spanish, Japanese, and Thai (ภาษาไทย).',
    },
  ],
  vspCallout: {
    title: 'Built for Video Service Providers (VSPs)',
    badge: '100% White-Label',
    body: 'SceneFlow bills strictly on VSP inputs: monthly VSP subscription & white-label hosting tier (active listing slots) plus Vertex AI / AI Gateway production credits — with zero marginal AI playback cost. VSPs set their own downstream brokerage packages and client pricing independently.',
    chips: [
      '8K 360° Room Panoramas',
      'Master Walkthrough + Social Reels',
      'Lifestyle Matching',
      'Add-On Simulator',
      'EN · ES · JA · TH (ไทย)',
    ],
  },
  mobileHookLead: 'Not just $8M estates:',
  mobileHookTail: 'scales proportionally from a 2-BR Condo (~10–15 min) to a 60-min estate.',
  mobileHookBadge: '10 Min Condo → 60 Min Estate',
  sizingDisclosureTitle: 'Right-Sized Pricing: 2-BR Condo (10 Min) → Luxury Estate (60 Min)',
  sizingDisclosureSubtitle:
    'Proportional credit cost · Plus complete 3-part Promo + Master + Tour bundle stack',
  sizingDisclosureBadge: '3 Tiers',
  stackCards: [
    {
      title: 'Promotional Video & Social Reels',
      desc: 'High-impact 1–3 min listing trailer & vertical reels built to capture MLS, Instagram & YouTube buyers.',
    },
    {
      title: 'Master Property Walkthrough Video',
      desc: 'Continuity-locked Motion Video Master (or automated 4K master) telling the full property & neighborhood story.',
    },
    {
      title: 'Optional Add-On: SceneFlow Immersive Tour™',
      desc: 'Interactive 8K 360° & 3D depth buyer microsite with pixel-locked masked staging, Before/After Remodels, Live Events, Additions & EN/ES/JA/TH Agent Sync.',
    },
  ],
  tiersEyebrow: 'Right-Sized for Every Property · Cost Scales Directly With Spaces & Runtime',
  tiersIntro:
    'Our demo features an $8.45M Malibu estate to showcase full range — yet SceneFlow automation makes SceneFlow Immersive Tour™ accessible for everyday listings like a 2-bedroom condo (~10–15 min vs. 60 min = proportional cost).',
  tiers: [
    {
      tier: '2-Bedroom Condo / Townhome',
      scope: '3–4 Spaces · ~10–15 Min',
      costHint: 'Proportional (~20–25% of full estate)',
      detail:
        '8K 360° room panoramas for living & kitchen, primary suite, condo building amenities (rooftop pool, gym, concierge) & walkable neighborhood/transit.',
    },
    {
      tier: 'Single-Family Suburban Home',
      scope: '5–6 Spaces · ~25–30 Min',
      costHint: 'Proportional (~50% of full estate)',
      detail:
        'Curb appeal, 8K 360° great room & kitchen remodel concept, primary bedroom, backyard patio, plus local schools & parks.',
    },
    {
      tier: 'Luxury / Architectural Estate',
      scope: '8–9+ Spaces · 45–60+ Min',
      costHint: 'Full Multi-Space Showcase',
      detail:
        'Aerial approach, full 8K 360° room suite, Before/After remodels, ADU/pool additions, live events & EN/ES/JA/TH Agent Sync.',
    },
  ],
  disclaimerLead: 'AI Visualization & Property Accuracy Notice:',
  disclaimerBody:
    'SceneFlow Immersive Tour™ scenes are AI-enhanced for buyer visualization and lifestyle inspiration, grounded directly in actual property photos, structural dimensions, and existing architectural features. Buyers can toggle Original (As-Is) or Compare Original at any time to inspect unaltered listing photography.',
} as const

export const PRICING_EXTRAS_COPY = {
  prelaunchBannerLead: 'Pre-Launch Invite Access:',
  prelaunchBannerBody:
    'Self-serve checkout is paused. Select any tier below to request early Studio access and admin-allocated credits — no payment collected today.',
  prelaunchInviteBanner:
    'Pre-launch invites open — request early access on any tier below to lock in launch pricing starting at $9 Explorer (no charge today).',
  prelaunchTrustBadge: 'No credit card required for invite',
  expandAllDetailsTitle: 'Compare all tiers, wholesale top-ups & BYOK',
  expandAllDetailsSubtitle:
    'Side-by-side plan matrix · 4 production perspectives · 12-month top-ups · Google Cloud Vertex AI BYOK',
  showAllDetailsCta: 'Compare',
  hideAllDetailsCta: 'Hide',
  explorerRateLine: 'one-time · 2.0× retail · 90 days',
  mobileFilterAll: 'All Plans (5)',
  mobileFilterCreators: 'Creators ($29–$49)',
  mobileFilterVsps: 'VSPs ($149–$499)',
  track1Header: 'Track 1 · Creators & Indie Filmmakers',
  track1Sub: '$29 PAYG · $29/mo Express · $49/mo Studio',
  track2Header: 'Track 2 · White-Label Video Studios (VSPs)',
  track2Sub: '0% Agency Rev Share · $149–$499/mo',
  track1Pill: 'Track 1 · Creators',
  track2Pill: 'Track 2 · White-Label VSP',
  oneTimePayg: 'one-time · PAYG',
  noMonthlyBill: 'No monthly bill · 12-month credit shelf life',
  annualSaveSuffix: '/yr · 2 months free',
  creditsPayg: 'Credits (PAYG)',
  vspExampleLabel: 'Wholesale Compute vs. Example Client Fees You Set',
  vspExamplePro:
    '1.35× wholesale compute + 3,500 starter cr/mo → ~$17 compute on a $149 10–15 min Tribute (~89% pre-labor) or $32–$51 on a $299–$399 30–60 min Feature.',
  vspExampleScale:
    '1.30× lowest agency compute + 12,000 cr/mo + 15% BYOK → fuels 7+ Tributes ($149) or 3 full 60-min Features ($349) included before $0.01/cr top-ups.',
  showFewer: 'Show fewer',
  moreIncluded: '+{count} more included',
  byokDisclosureTitleSuffix: 'Wholesale Top-Up Packs ($25–$250) & BYOK',
  byokDisclosureSubtitle:
    'Continuity Vault hosting, $0.01/cr top-up packs & 15%–20% BYOK orchestration',
  compareDisclosureTitle: 'Compare All 6 Credit Tiers Side-by-Side',
  compareDisclosureSubtitle: 'Included credits, wholesale compute multipliers, Vault storage & VSP math',
  compareDisclosureBadge: 'Table',
  tableEyebrow: 'Two-Track Unbundled Pricing · Creators & White-Label Video Studios',
  tableTitle: 'Compare Wholesale Compute Multipliers, Continuity Vault Storage & White-Label Rights',
  seeVspMargins: 'See Example Client Fees & Margins →',
  previewStorefront: 'Preview a Sample White-Label Client Storefront →',
  tableCols: {
    tier: 'Tier',
    track: 'Track',
    price: 'Price & Billing',
    credits: 'Included Credits & Rate',
    vault: 'Continuity Vault',
    capabilities: 'Capabilities & Wholesale Compute vs. Client-Fee Math',
  },
  tableRows: [
    {
      tier: '$9 Explorer',
      track: 'Test Flight',
      price: '$9 one-time',
      credits: '750 cr (2.0× retail · 90d)',
      vault: '5 GB (30-day trial)',
      bestFor: 'Full 4-Room studio test drive, Blueprint AR & Smart 4K Express preview',
    },
    {
      tier: '$29 Creator Starter PAYG',
      track: 'Track 1 · Creators',
      price: '$29 Pay-As-You-Go',
      credits: '2,000 cr (1.8× retail · 12 mo)',
      vault: '25 GB · 1 voice clone',
      bestFor: 'Smart 4K Express unlocked with zero monthly commitment',
    },
    {
      tier: '$29/mo Creator Express',
      track: 'Track 1 · Creators',
      price: '$29/mo ($290/yr)',
      credits: '1,000 cr/mo · 1.40× wholesale',
      vault: '50 GB · 2 voice clones',
      bestFor:
        'Weekly YouTube storytellers & hybrids (~$61/hr 50/45/5 Growing Hybrid · ~$76/hr All-Digital 4K Doc · ~$21 / 15-min ep)',
    },
    {
      tier: '$49/mo Creator Studio',
      track: 'Track 1 · Creators',
      price: '$49/mo ($490/yr)',
      credits: '1,500 cr/mo · 1.35× wholesale',
      vault: '100 GB · 5 clones · 2 seats',
      bestFor:
        'All 4K Express, Hybrid & Full-Motion models, Priority Queue (~$102/hr 50/35/15 Showrunner Cut · ~$122 / 15-min Full Motion)',
    },
    {
      tier: '$149/mo Operator Pro',
      track: 'Track 2 · White-Label VSP',
      price: '$149/mo ($1,490/yr)',
      credits: '3,500 cr/mo · 1.35× wholesale',
      vault: '150 GB · 25 client portals',
      bestFor:
        'White-label portals, Mobile PWA, 3 seats, BYOK (20%), 0% rev share · Example: ~$17 compute (10–15 min Tribute @ $149) · $32–$51 compute (30–60 min Feature @ $299–$399)',
    },
    {
      tier: '$499/mo Agency Scale',
      track: 'Track 2 · White-Label VSP',
      price: '$499/mo ($4,990/yr)',
      credits: '12,000 cr/mo · 1.30× wholesale',
      vault: '750 GB · Unlimited portals',
      bestFor:
        'Custom Domain, 10 PM/QA seats with credit caps, 4K+ priority queue, 15% BYOK fee · Lowest agency compute + $250 Bulk Pack ($0.0100/cr)',
    },
  ],
  creditGuideEyebrow: 'Plain-English Credit Guide · Know Exact Cost Before You Render',
  creditGuideNote:
    'Subscriber Top-Ups: $0.0100/cr ($25 / $100 / $250 Bulk) · Wholesale: 1.30×–1.40× COGS · BYOK: 20% Pro / 15% Scale',
  creditGuideItems: [
    {
      label: 'Blueprint & Story Bible',
      cost: '~25–60 cr',
      note: 'Iterate scripts, Audience Resonance scores & beats before rendering frames.',
    },
    {
      label: 'Express 4K Editorial Art',
      cost: '~$1.00 / min (~5–23 cr/frame)',
      note: 'Smart 4K Express stills (~$61/hr in 50/45/5 Hybrid · ~$76/hr all-digital doc) at 1.30×–1.40× wholesale.',
    },
    {
      label: 'Selective & Full-Motion Clips',
      cost: '~$7.88 / min (360p → 1080p)',
      note: 'Draft fast at 360p & upscale winners only (~$102/hr 50/35/15 Showrunner Cut · ~$122 / 15-min Full Motion).',
    },
    {
      label: 'Global Audio & Tour Playback',
      cost: 'Low-compute · 0 cr playback',
      note: 'Swap 70+ voiceover tracks without re-rendering video · 0 cr viewer views.',
    },
  ],
} as const

export const TRUST_EXTRAS_COPY = {
  disclosureSubtitle:
    'Client photos, voices & stories never train shared AI · EXIF GPS stripped · 1-click purge',
  infraLabel: 'Built on Google Cloud & Vertex AI:',
  requestPreLaunchAccess: 'Request Pre-Launch Access',
} as const

export const FOUNDER_SECTION_COPY = {
  badge: 'Leadership',
  titleLead: 'Built by an',
  titleAccent: 'Enterprise Cloud Veteran',
  subtitle:
    '30+ years of technology leadership, now focused on putting a complete film & series studio in every creator’s hands',
  role: 'Founder & CEO',
  bio1: 'Brian is a veteran technology leader with 30+ years of experience specializing in IT transformation and large-scale systems architecture. Most recently, he spent 6 years at Amazon Web Services (AWS) as a Services Business Development Leader and Practice Manager, where he led national consulting practices for State and Local Government, driving cloud adoption and digital transformation strategies for enterprise-level customers.',
  bio2: 'Prior to AWS, Brian served as a Principal Consultant for the City of Houston, where he designed and directed the implementation of the world’s largest municipal wireless broadband network—a project recognized as the 2010 Community Broadband Wireless Network of the Year.',
  bio3: 'He holds a Master of Science in Organizational Dynamics from the University of Pennsylvania and a BS in IT from Drexel University. With SceneFlow Studio, Brian is leveraging his deep expertise in cloud-native architecture and AI-powered productivity to deliver studio-grade film and series production at cloud scale.',
  highlights: [
    {
      title: '6 Years at AWS',
      description: 'Services Business Development Leader & Practice Manager',
    },
    {
      title: 'Enterprise Scale',
      description: 'Led national consulting practices for State & Local Government',
    },
    {
      title: 'Award-Winning',
      description: '2010 Community Broadband Wireless Network of the Year',
    },
    {
      title: 'Advanced Education',
      description: 'MS Organizational Dynamics (Penn) • BS IT (Drexel)',
    },
  ],
  quote:
    '“SceneFlow Studio is the commercial showcase for Google Cloud’s generative AI video capabilities—combining Omni 1.2 Flash, Imagen, and Gemini into one production-ready studio.”',
  attribution: '— Brian Anderson, Founder',
  podcastProofBadge: 'Live Founder Avatar Proof · Episode 01',
  podcastProofTitle: 'Watch Brian’s Digital Avatar Host the 15-Minute SceneFlow Podcast',
  podcastProofBody:
    'See a consistent match of Brian’s likeness and voice across 90 modular 10-second cuts (native studio Avatar shots + Vertex AI B-roll + cloned narration) alongside its 50-second YouTube Shorts promo.',
  podcastProofCta: 'Watch 15-Min Episode & 50s Short',
  podcastYoutubeCta: 'SceneFlow YouTube Channel',
} as const

export const PROOF_WALKTHROUGH_COPY = {
  tracks: {
    overview: {
      shortTabLabel: 'End-to-End Proof',
      cardSubtitle: 'Series Concept → 60-Second Promo Master',
      badge: 'Live End-to-End Proof · Real First-Take Production',
      heading: 'From Series Concept to 60-Second Broadcast Promo — Uncut.',
      tagline: `Watch ${WALKTHROUGH_SERIES_CONCEPT.title} built live across Series Room, Blueprint Room, the 5-Stage Scene Pipeline (Prep · Sound · Visuals · Review · Deliver), and Promo Builder — finishing with the cloud-rendered 60-second Theatrical Promo Master.`,
      personaHighlight:
        'One studio balancing Social Creator speed (automated baselines + 4× agents) with Cinematic Creator precision (Shot Director + Production Mixer).',
    },
    automation: {
      shortTabLabel: DEEP_DIVE_TRACKS[0].shortTabLabel,
      cardSubtitle: 'Baselines + 4× Agents (75% Faster)',
      badge: 'Deep Dive 01 · Automation',
      heading: DEEP_DIVE_TRACKS[0].title,
      tagline: DEEP_DIVE_TRACKS[0].tagline,
      personaHighlight: DEEP_DIVE_TRACKS[0].personaHighlight,
    },
    review: {
      shortTabLabel: DEEP_DIVE_TRACKS[1].shortTabLabel,
      cardSubtitle: 'Audience Resonance · FlowDirector · Share',
      badge: 'Deep Dive 02 · Quality & Collaboration',
      heading: DEEP_DIVE_TRACKS[1].title,
      tagline: DEEP_DIVE_TRACKS[1].tagline,
      personaHighlight: DEEP_DIVE_TRACKS[1].personaHighlight,
    },
    director: {
      shortTabLabel: DEEP_DIVE_TRACKS[2].shortTabLabel,
      cardSubtitle: 'Voice/Text Directors · Production Mixer',
      badge: 'Deep Dive 03 · Cinematic Craft',
      heading: DEEP_DIVE_TRACKS[2].title,
      tagline: DEEP_DIVE_TRACKS[2].tagline,
      personaHighlight: DEEP_DIVE_TRACKS[2].personaHighlight,
    },
  },
  segments: Object.fromEntries(
    WALKTHROUGH_SEGMENTS.map((seg) => [
      seg.id,
      {
        label: seg.label.replace(/\b60s\b/g, '60-Second'),
        description: seg.description.replace(/\b60s\b/g, '60-Second'),
      },
    ])
  ) as Record<string, { label: string; description: string }>,
  chapters: Object.fromEntries(
    [...WALKTHROUGH_CHAPTERS, ...DEEP_DIVE_TRACKS.flatMap((t) => [...t.chapters])].map((ch) => [
      ch.id,
      {
        title: ch.youtubeChapterTitle.replace(/\b60s\b/g, '60-Second'),
        lowerThirdTitle: ch.lowerThirdTitle.replace(/\b60s\b/g, '60-Second'),
        lowerThirdSubtitle: ch.lowerThirdSubtitle.replace(/\b60s\b/g, '60-Second'),
      },
    ])
  ) as Record<string, { title: string; lowerThirdTitle: string; lowerThirdSubtitle: string }>,
  ui: {
    switchAudioHint: 'Switch audio tracks live in 7 languages.',
    exampleSeriesLabel: 'Example Series: {title}',
    watchPromoMasterCta: 'Watch Uncut 60-Second Promo Master ({timestamp})',
    allChaptersTab: 'All Chapters ({count})',
    chaptersUnit: '{count} ch',
    playTrackCta: 'Play {track} · {duration} · 7 Languages',
    chapterOf: 'Chapter {current} of {total}',
    prev: 'Prev',
    next: 'Next',
    allWalkthroughChapters: 'All Walkthrough Chapters',
    trackChaptersHeading: '{track} Chapters',
    showAll: 'Show all ({count})',
    play: 'Play',
    pause: 'Pause',
    previousChapter: 'Previous Chapter',
    nextChapter: 'Next Chapter',
    mute: 'Mute',
    unmute: 'Unmute',
    toggleCaptions: 'Toggle Closed Captions (7 Languages)',
    ccLabel: 'CC',
    enterFullscreen: 'Enter fullscreen',
    exitFullscreen: 'Exit fullscreen',
    tracksAriaLabel: 'Live Studio Proof Walkthrough Tracks',
    segmentsAriaLabel: 'Walkthrough workflow segments',
    scrubberAriaLabel: 'Chapter timeline scrubber',
  },
} as const

export const AUDIENCE_SOLUTIONS_COPY = {
  ariaLabel: 'Choose Your SceneFlow Solution',
  eyebrow: 'Intelligent Automated Video Production Platform · Concept to Publishing',
  headlineLead: 'Engineered to Power',
  headlineAccent: 'Video Agencies, Social Creators & Independent Filmmakers.',
  subtitle:
    'Deliver studio-grade video at scale with automated script generation and optimization, fast end-to-end production, automated visual review and editing, and automated publishing—select your focus below to explore your workflow.',
  cards: {
    vsp: {
      badge: 'White-Label Client Studio · 0% Rev Share',
      title: 'Video Service Providers (VSPs)',
      subtitle:
        'Turn one-project clients (memoirs, training, brand commercials, real estate) into a recurring high-margin white-label studio with 0% SceneFlow rev share.',
      proofMetric: '80%–94%',
      proofLabel: 'Pre-labor margin on $149–$1,499 client jobs',
      bullets: [
        'Sell $149 Express 4K Tributes (~$17 compute) & $699 Full-Motion Signature films ($43–$128 compute)',
        '100% white-label client intake, quote gate, credit caps & zero-login Screening Rooms',
        'Concurrent Production Agent + Flow Director QA keeps PM labor under 1.5–2 hrs/job',
      ],
      ctaLabel: 'Explore VSP Solution',
      recommendedPlans: 'Operator Pro ($149/mo) · Agency Scale ($499/mo)',
    },
    creators: {
      badge: 'YouTube, Podcasts, Docs & Short-Form',
      title: 'Social Media Creators',
      subtitle:
        'Balance cost and audience resonance on one timeline—dialing from Express 4K stills to Live Studio + 4K Hybrids (like our Video Podcast) to 100% Full Motion.',
      proofMetric: '$61–$102/hr',
      proofLabel: '1-hr Hybrid Episode (50% Live A-Roll + 4K Art + Motion)',
      spectrumBar: {
        label: 'Example 60-Min Showrunner Cut',
        live: '50% Live ($0)',
        express: '35% 4K Art',
        motion: '15% Motion',
      },
      bullets: [
        'Record uncut host & podcast A-roll right inside SceneFlow’s built-in Desktop Camera & Teleprompter Studio—no 15s cap, $0 AI visual compute',
        'Lock Continuity Location virtual sets, Pro-Mist appearance filters & Broadcast Voice EQ, then blend with 4K art & selective motion hooks',
        'Audience Resonance™ QA protects YPP & Smart TV RPM + 1-click 70+ language dubs & Shorts',
      ],
      ctaLabel: 'Explore Social Creator Solution',
      recommendedPlans: 'Creator Express ($29/mo) · Creator Studio ($49/mo)',
    },
    filmmakers: {
      badge: 'Hollywood Hybrid Live-Action + AI',
      title: 'Independent Filmmakers',
      subtitle:
        'Bring Hollywood’s hybrid AI + live-action pipeline to indie cinema—cutting location, action-unit, period-set, VFX & reshoot costs by up to 75%.',
      proofMetric: 'Up to 75%',
      proofLabel: 'Savings on location, action, VFX & reshoots',
      bullets: [
        'Upload real actor headshots & on-set plates to generate continuity-locked AI scenes & pickups',
        'Draft fast at 360p ($0.0232/s) → verify with Flow Director QA → upscale winners to 1080p/4K',
        'Export clean plates for DaVinci Resolve / Premiere Pro or assemble pitch sizzles & festival dubs',
      ],
      ctaLabel: 'Explore Filmmaker Solution',
      recommendedPlans: 'Creator Studio ($49/mo) · Agency Scale ($499/mo)',
    },
  },
} as const

export const SOLUTION_PAGES_COPY = {
  vsp: {
    eyebrow: 'White-Label Video Service Providers (VSPs) · 0% Revenue Share',
    headlineLead: 'Turn One-Project Clients Into a',
    headlineAccent: 'High-Margin Video Production Business.',
    subtitle:
      'Families commissioning milestone memoirs, businesses ordering training modules, brands launching 5-minute commercials, and real estate brokerages happily pay $149–$1,499+ instead of $3,500–$25,000 film crews. SceneFlow automates intake, continuity, concurrent generation, and Flow Director QA under your brand—so you deliver in hours and keep 100% of client revenue.',
    ctaPrelaunch: 'Request Operator Pro Access ($149/mo)',
    ctaLive: 'Launch Operator Pro ($149/mo)',
    ctaStorefront: 'Preview White-Label Client Storefront',
    stats: [
      { val: '0%', label: 'SceneFlow Rev Share', sub: 'Invoice clients directly' },
      { val: '+$501–$603', label: 'Net Profit / $699 Job', sub: '5–15m Full-Motion after PM' },
      { val: '10–29 min', label: 'Concurrent Agent Speed', sub: 'Parallel waves + visual QA' },
      { val: '1.30×–1.35×', label: 'Wholesale Compute', sub: 'Locked on Pro & Agency Scale' },
    ],
    rateEyebrow: 'Express 4K + Full-Motion Draft-and-Upscale · Operator Pro (1.35× Wholesale)',
    rateTitle: 'Example Client Rate Card ($149 → $1,499) & Net Cash Profit Per Project',
    charterLink: 'Founding Operator 90-Day Charter ($299) →',
    signatureBadge: 'Signature',
    colPackage: 'Client Package',
    colPipeline: 'Pipeline',
    colClientFee: 'Client Fee',
    colCompute: 'SceneFlow Compute',
    colPmLabor: 'PM Labor ($35/hr)',
    colNetProfit: 'VSP Net Profit',
    mobileClientFee: 'Client Fee',
    mobileCompute: 'Compute',
    mobilePmLabor: 'PM Labor',
    packages: [
      {
        name: '10–15 Min Same-Day Express 4K Tribute',
        mode: 'Smart 4K Express',
        clientFee: '$149',
        compute: '~$17',
        pmTime: '1 hr ($35)',
        netProfit: '+$97',
        margin: '89% pre-labor',
      },
      {
        name: '30–60 Min Express 4K Feature Memoir',
        mode: 'Smart 4K Express',
        clientFee: '$349',
        compute: '$32–$51',
        pmTime: '2 hrs ($70)',
        netProfit: '+$238',
        margin: '88% pre-labor',
      },
      {
        name: '5–15 Min Full-Motion Commercial / Module / Tribute',
        mode: '360p Draft → 1080p Upscale',
        clientFee: '$699',
        compute: '$43–$128',
        pmTime: '1.5–2 hrs ($53–$70)',
        netProfit: '+$501 to +$603',
        margin: '82%–94% pre-labor',
      },
      {
        name: '50 Min Full-Motion Cinematic Feature / Heirloom',
        mode: '360p Draft → 1080p Upscale',
        clientFee: '$999–$1,499',
        compute: '$311–$425',
        pmTime: '3–4 hrs ($105–$140)',
        netProfit: '+$434 to +$950+',
        margin: '58%–79% pre-labor',
      },
    ],
    pillars: [
      {
        title: 'Draft Fast at 360p → Upscale Winners Only',
        body: 'Iterate shots at $0.0232/s (78% cheaper than 1080p) and pay wholesale 1.30×–1.35× upscales strictly on client-approved takes—cutting full-motion compute up to 55% vs. DIY prompt-and-pray tools.',
      },
      {
        title: 'Flow Director Visual QA + Credit Caps',
        body: 'Multimodal visual review audits 11 defect categories (identity drift, wardrobe, 180° axis, audio sync) before upscale while hard per-project credit caps guarantee every client order stays profitable.',
      },
      {
        title: 'Concurrent Production Agent Waves',
        body: 'Run independent beat clips concurrently in parallel waves—delivering 5-min commercials in ~10 min, 15-min training/memoirs in ~29 min, and 50-min features in ~98 min unattended.',
      },
    ],
    crossLinkPrompt: 'Also exploring direct creation or hybrid cinema?',
    crossLinkCreators: 'Social Creators Solution',
    crossLinkFilmmakers: 'Independent Filmmakers Solution',
  },
  creators: {
    eyebrow: 'Social Media & YouTube Creators · Long-Form Turnaround Engine',
    headlineLead: 'Balance Cost & Audience Resonance —',
    headlineAccent: 'From Express 4K to 60-Min Hybrid & Full Motion.',
    headlineEnd: '',
    subtitle:
      'Record uncut host & podcast A-roll directly inside SceneFlow’s built-in Desktop Camera & Teleprompter Studio (no 15s cap, $0 visual compute)—or upload studio clips—and blend with stylized Express 4K editorial art and selective Full-Motion hooks on one timeline with Audience Resonance™ QA and 70+ language dubs.',
    ctaPrelaunch: 'Request Creator Express Access ($29/mo)',
    ctaLive: 'Start Creator Express ($29/mo)',
    ctaCompare: 'Compare $29 PAYG · $29 Express · $49 Studio',
    heroShowcase: {
      badge: 'Creator Showcase Video · 7 Dubbed Languages',
      title: 'The Midnight Frequency — Film on Desktop Studio or Upload. Generate the Cinematic World.',
      caption:
        'Watch how one Creator & Podcast workflow blends live host footage (filmed directly in SceneFlow’s Desktop Camera Studio or uploaded), Express 4K editorial art, and selective Full-Motion reconstructions — click the Globe icon to preview 7 dubbed languages.',
      recipePill: 'Hybrid Showrunner Mix · Desktop Studio Host + 4K Editorial Art + Selective Motion',
      playerLabel: 'The Midnight Frequency — Creator & Podcast Hybrid Example',
    },
    stats: [
      { val: '~$61 / hr', label: '50/45/5 Growing Hybrid', sub: '~12K views break-even @ $5 RPM' },
      { val: '~$102 / hr', label: '50/35/15 Showrunner Cut', sub: '3%–8% of ad rev @ 300K views' },
      { val: '2–6 hrs', label: 'Visual Post-Production', sub: 'Replaces 5–10 days of editing' },
      { val: '70+ Langs', label: 'Global Dubs & Shorts', sub: '1-click multi-language reach' },
    ],
    pillars: [
      {
        title: 'Built-In Desktop Camera, Teleprompter & Continuity Sets.',
        body: 'Skip OBS, external teleprompters, and separate editors. Record uncut live host segments directly into script beats with Continuity Location virtual sets, Pro-Mist filters & live Broadcast Voice EQ at $0 visual compute—then automate 4K B-roll and mastering in one afternoon.',
      },
      {
        title: 'Dial Cost vs. Retention as Your Channel Scales',
        body: 'Start at 50% Live / 45% Express 4K / 5% Motion (~$61/hr) to stay profitable at 10K–50K views, then dial up to 50/35/15 Showrunner Cut (~$102/hr) or 100% Full Motion as sponsors and Smart TV RPM grow.',
      },
      {
        title: 'Editorial Illustration Built for YPP & Smart TV',
        body: 'Combine human on-camera authority with stylized 4K maps, timelines, and visual metaphors—pre-audited by Audience Resonance™ to protect YouTube Partner Program originality and maximize mid-roll watch sessions.',
      },
    ],
    productionStudio: {
      eyebrow: 'Interactive Production Spectrum · Cost Per Finished Hour',
      titleLead: 'The 60-Minute Showrunner Cut &',
      titleAccent: 'View-Tier Mix Dial.',
      subtitle:
        'Stop budgeting in confusing per-second AI credits. Select your channel view tier—or drag the mix sliders—to balance Live Studio A-roll ($0), Express 4K editorial illustrations (~$1/min), and Selective Full-Motion clips (~$7.88/min via 360p Draft → 1080p Upscale).',
      presetLabel: '1. Choose a Channel View-Tier Preset (or customize below):',
      runtimeLabel: 'Episode Runtime:',
      presets: {
        growing_hybrid: {
          title: 'Growing Channel',
          split: '50 / 45 / 5',
          views: '10K–50K views/ep',
          summary: 'Half live studio host, 45% Express 4K art, 5% Full-Motion cold open — maximizes margin while building weekly cadence.',
        },
        showrunner_cut: {
          title: 'Showrunner Cut',
          split: '50 / 35 / 15',
          views: '100K–300K+ views/ep',
          summary: 'Flagship investigative commentary ratio: 30m real host + 21m Express 4K illustrations + 9m Full Motion cold open & chapter turns.',
        },
        all_digital_4k: {
          title: 'All-Digital 4K Doc',
          split: '0 / 100 / 0',
          views: 'Faceless Docs & Essays',
          summary: '100% Smart 4K Express with studio narration and locked visual universe — ultra-low break-even for deep-dive storytelling.',
        },
        flagship_hybrid: {
          title: 'Flagship Special',
          split: '50 / 25 / 25',
          views: 'Sponsor-Backed + Dubs',
          summary: 'Expanded 25% Full-Motion sequences paired with 70+ language dubs to multiply ROI across global Smart TV audiences.',
        },
        full_motion: {
          title: '100% Full Motion',
          split: '0 / 0 / 100',
          views: 'Prestige Series / TV',
          summary: 'Every beat drafted fast at 360p, verified with Flow Director QA, and upscaled to 1080p/4K for scripted series & animated shows.',
        },
      },
      sliders: {
        liveLabel: 'Live Studio / Host A-Roll',
        liveRate: '$0 / min compute',
        expressLabel: 'Express 4K Editorial Art',
        expressRate: '~$1.00 / min (Smart 4K)',
        motionLabel: 'Selective Full-Motion Clips',
        motionRate: '~$7.88 / min (360p → 1080p)',
      },
      kpis: {
        episodeCostLabel: 'Est. SceneFlow Visual Cost',
        costPerMinSuffix: '/ finished min',
        turnaroundLabel: 'Visual Post-Production Time',
        turnaroundSub: 'After your script & studio A-roll',
        breakEvenLabel: 'AdSense Break-Even Views',
        breakEvenSub: 'At $5 Smart TV long-form RPM (before sponsors)',
        traditionalLabel: 'vs. Freelance Visual Team',
        traditionalSub: 'Editor + stock licensing + motion graphics',
      },
      ctaPrefix: 'Start with',
      ctaExpressName: 'Creator Express ($29/mo)',
      ctaStudioName: 'Creator Studio ($49/mo)',
      podcastProofLink: 'Watch the Video Podcast Hybrid Example →',
      timeline: {
        eyebrow: 'Visual Blueprint · How a 60-Minute Showrunner Episode Cuts Together',
        title: 'Anatomy of the “50 / 35 / 15” One-Hour Timeline',
        subtitle:
          'Alternate real studio credibility, structured Express 4K illustrations, and kinetic motion hooks right before YouTube mid-roll breaks to eliminate talking-head fatigue across 60 minutes.',
        blocks: [
          {
            time: '0:00–1:30',
            type: 'motion',
            label: 'Full-Motion Cold Open',
            role: 'Cinema hook & visual stakes to spike first-90s AVD',
          },
          {
            time: '1:30–14:00',
            type: 'live',
            label: 'Live Host & Interviews',
            role: 'Human authority & parasocial trust ($0 compute)',
          },
          {
            time: '14:00–24:00',
            type: 'express',
            label: 'Express 4K Context',
            role: 'Maps, timelines, stats & visual metaphors ($1/min)',
          },
          {
            time: '24:00–27:30',
            type: 'motion',
            label: 'Chapter Turn Motion',
            role: 'Dramatized transition anchoring Mid-Roll Ad #2',
          },
          {
            time: '27:30–45:00',
            type: 'live',
            label: 'Deep-Dive Studio A-Roll',
            role: 'Real reporting, debate & commentary ($0 compute)',
          },
          {
            time: '45:00–56:00',
            type: 'express',
            label: 'Express 4K Breakdown',
            role: 'Historical context & stylized case-study art',
          },
          {
            time: '56:00–60:00',
            type: 'motion',
            label: 'Motion Climax & Dubs',
            role: 'High-impact closer + 70+ language export & Shorts',
          },
        ],
        roles: [
          {
            share: '50% (~30 min)',
            title: 'Live Host / Studio / Interviews',
            source: 'Creator’s real camera footage (A-roll)',
            body: 'Anchors human credibility, emotional connection, and journalistic authority at zero generation cost.',
          },
          {
            share: '35% (~21 min)',
            title: 'Express 4K Editorial Art',
            source: 'SceneFlow Smart 4K Ken Burns plates',
            body: 'Breaks talking-head fatigue during exposition, statistics, maps, timelines, and historical backstory at minimal credit burn.',
          },
          {
            share: '15% (~9 min)',
            title: 'Selective Full Motion 4K/1080p',
            source: 'SceneFlow Draft-Fast → Upscale clips',
            body: 'Concentrated on the cold open, chapter turns, and dramatic story beats right before mid-roll breaks to spike retention.',
          },
        ],
      },
      trust: {
        eyebrow: 'Built for Serious Creators · Zero “AI Slop” Shortcuts',
        title: 'Editorial Illustration — Not Fake Footage.',
        cards: [
          {
            badge: 'Audience Credibility',
            title: 'Stylized 4K Editorial Art Where Real Cameras Can’t Shoot',
            body: 'Top investigative and commentary channels win on authentic real-world voices. Use SceneFlow’s 50% visual layer for historical context, cultural explainers, economic metaphors, and anonymized stories—matching your studio tone cleanly without deceptive photorealistic “fake street footage.”',
          },
          {
            badge: 'YouTube Monetization & QA',
            title: '50% Real Host + Audience Resonance™ Protects YPP',
            body: 'YouTube’s inauthentic content policy targets low-effort automated slideshows. Keeping a real human host on camera for half the runtime—backed by Audience Resonance™ script QA and Flow Director visual review—reinforces original editorial value and unlocks high-RPM Smart TV watch sessions.',
          },
        ],
      },
      comparison: {
        eyebrow: 'Cost Per Hour of Watchable Video',
        title: 'Building the 30-Minute Visual Layer for One 60-Minute Hybrid Episode',
        subtitle:
          'You bring the research, script, and 30 minutes of real studio A-roll. Compare assembling the other 30 minutes of visual storytelling traditionally vs. inside SceneFlow in one afternoon.',
        colStage: 'Post-Production Component',
        colTraditional: 'Traditional Freelance Pipeline',
        colSceneflow: 'SceneFlow Automated Pipeline',
        colAdvantage: 'Result',
        rows: [
          {
            stage: '21 Min Editorial Illustrations, Maps & Contextual B-Roll',
            traditional: '$800–$1,800 (stock licenses + graphic designer · 3–5 days)',
            sceneflow: '~$21 (Smart 4K Express plates locked to your art style)',
            advantage: '97% cheaper · Same afternoon',
          },
          {
            stage: '9 Min Cold Open, Chapter Turns & Motion Dramatizations',
            traditional: '$700–$1,800 (motion graphics editor · 2–4 days)',
            sceneflow: '~$71 (360p Draft → Flow Director QA → 1080p Upscale)',
            advantage: '90%+ cheaper · Concurrent waves',
          },
          {
            stage: 'Pacing Review, Music Mix & 4K Master Assembly',
            traditional: '$300–$600 (revision rounds · 1–2 days)',
            sceneflow: '~$10 (Audience Resonance™ + auto-ducked 4K Cloud Run render)',
            advantage: 'Zero revision bottlenecks',
          },
          {
            stage: 'International Audio Dubs (70+ Langs) & Vertical Shorts Cuts',
            traditional: '$1,500–$4,000+ (voice translators + separate editor)',
            sceneflow: 'Low-compute 1-click dubbing + automated Shorts extraction',
            advantage: '2×–4× global Smart TV reach',
          },
        ],
        totalTraditional: '$3,300–$8,200+ · 5–10 Days',
        totalSceneflow: '~$102 (Showrunner Cut) · 2–6 Hours',
      },
    },
    crossLinkPrompt: 'Ready to monetize client productions or blend AI with live-action film?',
    crossLinkVsp: 'White-Label VSP Solution',
    crossLinkFilmmakers: 'Independent Filmmakers Solution',
  },
  filmmakers: {
    eyebrow: 'Independent Filmmakers · Hybrid Live-Action + AI Studio',
    headlineLead: 'Hollywood’s Hybrid AI + Live-Action Pipeline —',
    headlineAccent: 'Cut Production Costs by Up to 75%.',
    subtitle:
      'Major studios already combine principal photography with AI-generated locations, second-unit action, VFX plates, and rapid pre-vis. SceneFlow puts that exact hybrid workflow in the hands of independent directors—locking your real actors, wardrobe, and sets in a Continuity Vault so filmed scenes and AI shots cut together seamlessly.',
    ctaPrelaunch: 'Request Creator Studio Access ($49/mo)',
    ctaLive: 'Start Creator Studio ($49/mo)',
    ctaSeed: 'Apply to Originals Seed Program',
    stats: [
      { val: 'Up to 75%', label: 'Lower Total Shoot Cost', sub: 'Replace locations, action & reshoots' },
      { val: '$43 / 5m', label: 'AI Action / VFX Unit', sub: '360p Draft → 1080p Upscale' },
      { val: '11 Checks', label: 'Flow Director Visual QA', sub: 'Face, wardrobe, 180° axis & lighting' },
      { val: '100% IP', label: 'You Own Every Frame', sub: 'Export clean 1080p/4K to your NLE' },
    ],
    workflowEyebrow: 'How Indie Directors Blend Principal Photography + SceneFlow AI',
    workflowTitle: 'Shoot Your Hero Performances on Camera. Automate the Expensive World Around Them.',
    stepPrefix: 'STEP',
    steps: [
      {
        title: 'Lock Real Cast & Set Plates',
        body: 'Upload actor headshots, costume photos, and principal-photography stills from your real shoot into SceneFlow’s Continuity Vault so every AI shot matches your camera package.',
      },
      {
        title: 'Draft Expensive Scenes Fast (360p)',
        body: 'Run Audience Resonance™ script optimization, then draft aerials, sci-fi/period worlds, crowd scenes, stunts, and pickup inserts concurrently at $0.0232/s—78% cheaper than native 1080p.',
      },
      {
        title: 'Flow Director Continuity Audit',
        body: 'Multimodal visual review flags identity drift, wardrobe mismatches, lighting jumps, and 180° axis violations at the 360p draft stage before you spend upscale credits.',
      },
      {
        title: 'Upscale & Cut Into Your NLE',
        body: 'Upscale locked takes to 1080p or 4K and drop clean clips directly into DaVinci Resolve, Premiere Pro, or Avid—plus ship 70+ language international festival dubs from 1 timeline.',
      },
    ],
    tableTitle: 'Illustrative Micro-Budget Feature Comparison: Traditional Crew vs. SceneFlow Hybrid',
    tableSubtitle:
      'Keep principal cast dialogue live-action while offloading locations, second-unit action, VFX, reshoots & pre-vis to SceneFlow AI.',
    tableTotalBadge: 'Total Budget: $140K–$310K → $36K–$61K (~75% Reduction)',
    colLineItem: 'Production Line Item',
    colTraditional: 'Traditional Indie Shoot',
    colHybrid: 'SceneFlow Hybrid Pipeline',
    colImpact: 'Impact',
    mobileTraditional: 'Traditional Shoot',
    mobileHybrid: 'SceneFlow Hybrid',
    costRows: [
      {
        lineItem: 'Exotic / Period Locations, Permits & Travel Units',
        traditional: '$35,000–$80,000',
        sceneflow: '$45–$180 (AI Location Plates & Scenes)',
        savings: 'Up to 95%',
      },
      {
        lineItem: 'Second-Unit Action, Stunts, Aerials & VFX Sequences (5–10 min)',
        traditional: '$40,000–$100,000',
        sceneflow: '$43–$86 (360p Draft → 1080p/4K Upscale)',
        savings: 'Up to 95%',
      },
      {
        lineItem: 'Pickups, Reshoots & Continuity Patch Inserts',
        traditional: '$15,000–$35,000',
        sceneflow: '$15–$40 (Cast-Locked AI Inserts)',
        savings: 'Up to 95%',
      },
      {
        lineItem: 'Pre-Vis Animatic, Financing Pitch Sizzle & Festival Dubs (70+ Langs)',
        traditional: '$15,000–$35,000',
        sceneflow: '$26–$95 (Same-Day Pitch & Dubs)',
        savings: 'Up to 95%',
      },
      {
        lineItem: 'Principal Cast Live-Action Photography (Kept On Camera)',
        traditional: '$35,000–$60,000',
        sceneflow: '$35,000–$60,000 (Focused Hero Dialogue Days)',
        savings: 'Concentrated Quality',
      },
    ],
    crossLinkPrompt: 'Also offering white-label client video services or recurring social series?',
    crossLinkVsp: 'White-Label VSP Solution',
    crossLinkCreators: 'Social Creators Solution',
  },
} as const

export const DESKTOP_STUDIO_SPOTLIGHT_COPY = {
  ariaLabel: 'Built-In Desktop Recording & 2K Host Studio',
  badge: 'Built-In Recording & 2K Host Studio',
  noCapBadge: '1080p Live Capture · No 15s Cap · Zero Retakes',
  headlineLead: 'Record Crisp Studio Video —',
  headlineAccent: 'Or Skip the Camera Altogether.',
  subtitle:
    'Built for YouTube creators, video podcasts, and educators. Film smooth 1080p Camera, Screen, or Floating PiP takes straight into your script beats with sharp Continuity backgrounds and broadcast mic EQ—or upload 1 real 2K photo and animate it with AI Voice, Cloned Voice, Dubbed Audio, or Voice-Only Mic.',
  workflowSteps: [
    'Script Live Shot Direction',
    'Record 1080p / Floating PiP OR Upload 1 Real 2K Photo',
    'Attach AI, Cloned, Dubbed, or Broadcast Mic Voice',
    'Mix & Master Globally',
  ],
  workflowStrip:
    'Script Live Shot Direction · Record 1080p / Floating PiP OR Animate 1 Real 2K Photo · AI, Cloned, Dubbed, or Voice-Only Mic · Mix & Ship Globally',
  cards: [
    {
      id: 'capture',
      title: 'Smooth 1080p Capture & Floating PiP Dock',
      description:
        'Zero-lag 1080p/30fps camera, screen, and circular PiP recording with an always-on-top floating control dock—switch Screen + Cam, Screen Only, or Full Cam live without OBS or Riverside.',
    },
    {
      id: 'backgrounds',
      title: 'Sharp Continuity Studio Sets & Close-Up Clarity',
      description:
        'Step into your project’s Continuity Locations or 2K AI studio sets with crisp real-time background cutouts, adaptive close-up lens sharpening, f/1.8 Bokeh, or Chroma Key.',
    },
    {
      id: 'teleprompter',
      title: '1 Real Photo → Zero-Retake 2K Host Video',
      description:
        'Skip camera fatigue: relight 1 real 2K photo in your studio set and drive long-form AI Host Video or 4–15s Bookend F2V + Lip-Sync using AI Voice, Cloned Voice, Dubs, or Voice-Only Mic.',
    },
    {
      id: 'filters',
      title: 'Broadcast Mic EQ & Lens-Aligned Teleprompter',
      description:
        'Studio 48 kHz voice capture with rumble filter, vocal EQ & leveling, 6 cinema color looks, Pro-Mist skin diffusion, and a lens-aligned auto-scroll teleprompter.',
    },
  ],
  ctaCreators: 'Explore Podcast & Creator Workflow',
  ctaAutomation: 'Explore All 8 Post-Filming Automations',
  ctaStart: 'Launch Studio ({price})',
  ctaPrelaunch: 'Request Pre-Launch Access',
} as const

export const CREATOR_AUTOMATION_SPOTLIGHT_COPY = {
  ariaLabel: '8-Pillar Creator Automation Suite',
  badge: '8-Pillar Creator Automation Suite',
  antiSlopBadge: 'Real-Camera Craft · Zero Plastic AI Look',
  headlineLead: 'Automate the 80% of Creator Work After Filming —',
  headlineAccent: 'Without Looking Like AI.',
  subtitle:
    'Filming is only 15% of growing a channel. SceneFlow automates click-worthy YouTube thumbnails, 3-camera studio angles, retention pacing, rough-cut silence removal, kinetic captions, -14/-16 LUFS audio mastering, 9:16 Shorts, and 70+ language dubs—crafted to look like a real production team.',
  workflowSteps: [
    '1 Real 2K Photo or Live Take',
    'Auto Rough-Cut & 3-Cam Pacing',
    'Kinetic Captions & -14/-16 LUFS Audio',
    '2K Thumbnails, 9:16 Shorts & Global Launch',
  ],
  workflowStrip:
    '1 Real 2K Photo or Live Take · Auto Rough-Cut & 3-Cam Pacing · Kinetic Captions & Broadcast Audio · 2K Thumbnails, 9:16 Shorts & Multi-Language Launch',
  visualProof: {
    eyebrow: 'See the Difference in 2 Seconds',
    badLabel: 'Typical AI Thumbnail Tools',
    badMockMeta: 'Neon Glow · Waxy Face · Clutter',
    badCaption: 'Plastic skin, neon cutout glow & garbled AI letters that kill YouTube trust.',
    goodLabel: 'SceneFlow 2K Editorial Lab',
    goodPhotoBadge: '2K REAL PHOTO',
    goodCaption: 'Real 2K host photography + razor-sharp vector typography + mobile feed glance check.',
    goodThumbHeadline: 'ZERO RETAKES.',
    goodVideoTitle: 'Why 1 Real Photo Beats a Studio Camera Rig',
    multicamLabel: '3-Camera Podcast Look from 1 Photo',
    camA: 'Cam A · Wide Desk (35mm)',
    camB: 'Cam B · Close-Up (85mm)',
    camC: 'Cam C · 45° Side (50mm)',
    shortsLabel: '16:9 → 9:16 Smart Reframe (0 AI Credits)',
    shortsSub: 'Smart Crop · Split-Screen · Blur-Pillar + Safe-Zone Captions',
  },
  showMorePillars: 'Show All 8 Automations',
  showFewerPillars: 'Show Top 4',
  filters: {
    all: 'All 8 Pillars',
    capture: 'Studio & Cameras',
    edit: 'Editing & Audio',
    growth: 'Thumbnails & Growth',
  },
  pillars: [
    {
      id: 'packaging',
      number: '01',
      category: 'growth',
      title: 'Pro 2K YouTube Thumbnail & Title Lab',
      tag: 'No Cartoon AI Look',
      description:
        'Separates real-camera 2K host photography from razor-sharp vector typography, paired with a live YouTube Desktop & Mobile Feed Simulator and AI CTR + First-15s Hook Audit.',
    },
    {
      id: 'multicam',
      number: '02',
      category: 'capture',
      title: '1 Photo → 3-Camera Podcast Studio',
      tag: 'Wide · Close-Up · 45°',
      description:
        'Shoot matched Wide Desk (35mm), Tight Close-Up (85mm), and 45° Documentary Side (50mm) angles locked inside the exact same Continuity Studio Set—zero multi-cam gear needed.',
    },
    {
      id: 'retention',
      number: '03',
      category: 'edit',
      title: 'Auto-Cut Retention & Pacing Director',
      tag: '0-Credit Smart Punch-Ins',
      description:
        'Flags static talking-head stretches and schedules zero-credit 112% FFmpeg zoom punch-ins, virtual camera switches, animated stat callouts, and targeted B-roll cutaways.',
    },
    {
      id: 'roughCut',
      number: '04',
      category: 'edit',
      title: 'Auto-Cut Pauses, “Ums” & Bad Takes',
      tag: 'Text-Based Rough Cut',
      description:
        'Click words in the transcript to cut, or run 1-Click Broadcast Polish to strip dead pauses, filler words, and repeated false starts with smooth 12ms crossfaded 48 kHz audio.',
    },
    {
      id: 'captionsMastering',
      number: '05',
      category: 'edit',
      title: 'Viral Kinetic Captions & Broadcast Audio',
      tag: '-14 / -16 LUFS + Ducking',
      description:
        'Add word-timed captions in 5 safe-zone presets (.SRT & karaoke .ASS export) alongside YouTube -14 LUFS / Podcast -16 LUFS leveling and automatic voice-ducked background music.',
    },
    {
      id: 'shortsEngine',
      number: '06',
      category: 'growth',
      title: '1 Video → 6 Viral 9:16 Shorts & Reels',
      tag: 'Every Shot Reframed',
      description:
        'AI Viral Clip Hunter finds your strongest 25–60s hooks and exports crisp 1080×1920 vertical MP4s via Smart Vertical Crop, Split-Screen (Demo + Host), or Cinema Blur-Pillar.',
    },
    {
      id: 'globalAutopilot',
      number: '07',
      category: 'growth',
      title: 'Multi-Language Global Channel Autopilot',
      tag: 'Native-Script Thumbnails',
      description:
        'Batch-adapt titles, timestamped chapters, tags, and native-script vector thumbnails across global markets (Spanish, Japanese, Hindi, Arabic, French & more with zero garbled letters) plus 70+ language host dubs.',
    },
    {
      id: 'brandKit',
      number: '08',
      category: 'capture',
      title: 'Show Brand Kit & 1-Click Release Pack',
      tag: 'Episode 2 in 10 Mins',
      description:
        'Save your 3-angle host plates, Continuity set, voice, loudness & caption presets across episodes—then generate YouTube Chapters, Show Notes, LinkedIn, X Threads & Newsletters in 1 click.',
    },
  ],
  ctaCreators: 'Explore Creator Studio',
  ctaStart: 'Launch Creator Suite ({price})',
  ctaPrelaunch: 'Request Pre-Launch Access',
} as const

export const HOST_AVATAR_SPOTLIGHT_COPY = {
  ariaLabel: 'Groom Once, Film Forever Digital Host and Agent Avatar Continuity',
  liveBadge: 'Verified Cast & Host Avatars · 15-Min Founder Proof',
  comingSoonBadge: '4–15s Full-Scene Cinema · Wardrobe Swaps & Multi-Host',
  headlineLead: 'Groom Once. Film an Entire Season —',
  headlineAccent: 'With Your Exact Face & Voice.',
  subtitle:
    'Built into SceneFlow Studio: enroll yourself, co-hosts, or clients via high-res mobile QR right inside your shared Continuity Library alongside your Cast. SceneFlow’s Scene Direction and Shot Direction automatically bind your verified face angles, voice, and outfit changes across 4–15s full-scene cinema—no manual prompt writing required. Watch Founder Brian Anderson host a full 15-minute episode + 50-second vertical Short below.',
  liveTierTitle: 'QR Verified Cast & Avatar Enrollment',
  liveTierItems: [
    'QR-verified mobile capture (≥720p front 0°, ±45° face angles, neutral full-body wardrobe & 15–30s voice) stored directly as reusable Cast Avatars in your shared Continuity Library',
    'Modular 10s–15s Avatar Podcast & 2K Multi-Cam Virtual Studio workflow proven above—plus OBS/StreamYard Split & PiP support and automated 9:16 Shorts',
  ],
  comingSoonTierTitle: 'Automatic Scene & Shot Direction Continuity',
  comingSoonTierItems: [
    'Select your Cast Avatars once—Scene Direction and Shot Direction automatically bind 3-angle face plates, swap outfits without fighting the neutral wardrobe, and apply clean subtitle & music guardrails across 4–15s full-scene clips',
    'Reusable multi-host (Host + Co-Host) Cast continuity across every project and series inside one private Continuity Library—built on first-party Google Cloud Vertex AI',
  ],
  podcastProof: {
    badge: 'Live Founder Proof · Ep. 01',
    episodeHeader: 'SceneFlow Podcast: Top 10 AI Milestones of 2026 & 2027 Outlook',
    youtubeCta: 'Watch on SceneFlow YouTube',
    youtubeShortsCta: 'Watch Vertical Promo on YouTube',
    formatSwitcherAria: 'Choose video format',
    mobilePromoTab: '50s Vertical Promo (9:16)',
    mobileFullTab: 'Full Episode ({duration})',
    companionTabsAria: 'Episode companion panel',
    railPromoTab: '50s Promo (9:16)',
    railChaptersTab: 'Chapters ({count})',
    playEpisodeAria: 'Play full 15-minute Founder Avatar Podcast episode',
    playFullCta: 'Watch Full Founder Avatar Episode ({duration})',
    hostCaption: 'Hosted by Brian Anderson (Founder) · Consistent Face & Voice · 10s Cuts',
    xrayAvatarLabel: '10s AVATAR · Native Studio Audio',
    xrayBrollLabel: '10s VERTEX B-ROLL · Matched Cloned Voice',
    scrubberAria: 'Podcast chapter timeline scrubber',
    prevChapter: 'Previous chapter',
    nextChapter: 'Next chapter',
    toggleCaptions: 'Toggle closed captions (7 languages)',
    multiLanguageBadge: '{count} Languages · Cloned Voice',
    proofJumpsHeading: 'Verify in 1 Click · Curated Avatar Proof Moments',
    inspectClipRecipe: 'Inspect Active 10s Clip Prompt',
    hideClipRecipe: 'Hide Clip Prompt',
    recipeVisualLabel: 'Direction:',
    promoTitle: '50-Second Vertical Promo (9:16)',
    promoSubtitle:
      'Short on time? Watch the 50s YouTube Shorts / Reels hook first, then dive into the full 15-minute episode.',
    promoVideoAria: '50-second vertical promo for SceneFlow Podcast Episode 1',
    playPromoAria: 'Play 50-second vertical podcast promo',
    playPromoCta: 'Play 50s Promo',
    switchToFullCta: 'Watch Full Episode ({duration})',
    statAvatarCuts: '{count} × 10s Native Avatar Cuts',
    statBrollCuts: '{count} × 10s Vertex AI B-Roll + Cloned VO',
    statMusicBed: '4 Unified 108 BPM Stems (D minor / F major)',
    formatDeliveryNote: '7-Language Cloned Voice · WebM (VP9) + MP4 · CDN',
  },
  personas: [
    {
      id: 'creators',
      tag: 'Zero Retakes · Multi-Cam',
      title: 'Podcast Hosts & Social Creators',
      description:
        'Prep once for the whole season. Direct pauses, chuckles, and 45° B-cam cuts from script—or upload live StreamYard/OBS split & PiP clips and wrap them with cloned hooks and 9:16 Shorts.',
    },
    {
      id: 'realEstate',
      tag: '1 Scan → 50 Listings',
      title: 'Real Estate Agents & VSPs',
      description:
        'Scan an agent or broker once via QR and deliver dozens of listing walkthrough intros, market updates, and 70-language buyer tours in their exact face and voice—without scheduling repeat shoots.',
    },
    {
      id: 'memoirs',
      tag: 'Consent-Verified Legacy',
      title: 'Video Memoirs & Family Stories',
      description:
        'With explicit spoken consent, capture a family member’s authentic voice and presence once to weave warm personal introductions and narrated chapters into heirloom documentary keepsakes.',
    },
  ],
  safeguardTitle: 'Consent-Verified & Permanently Deletable by Design:',
  safeguardBody:
    'Every Cast Avatar requires mandatory randomized spoken liveness & likeness consent, automatically blocks minors and public figures, stays isolated in your private Continuity Library, and lets you permanently erase stored face and voice biometrics on demand.',
  ctaStart: 'Launch Studio ({price})',
  ctaPrelaunch: 'Request Pre-Launch Access',
  ctaVsp: 'Explore VSP Solutions',
  ctaCreators: 'Explore Creator Studio',
} as const

export const LONGFORM_ORCHESTRATION_COPY = {
  ariaLabel: 'Longform Video Production Orchestration and Automation for 200 to 300 Shot Productions',
  eyebrow: 'Beyond Standalone Clip Generators · Built for 200–300+ Shot Productions',
  headlineLead: 'Clip Generators Solve 1 Shot.',
  headlineAccent: 'SceneFlow Orchestrates 200–300.',
  subtitle:
    'Anyone can draft a script with AI and prompt a few clips one by one. On a real 200–300 shot series, documentary, or client film, manual prompting breaks down into drift, retakes, and spreadsheet chaos. SceneFlow is the longform production orchestration and automation platform that turns generative video into an end-to-end studio.',
  manualTitle: 'Standalone AI Script + Clip Generators',
  manualBadge: 'Unsustainable Past ~20 Shots',
  manualPoints: [
    'Manual copy-paste prompting across 200–300 shots with no persistent Series Bible or cast lock',
    'Drifting faces, wardrobes, sets, and flat pacing discovered only after burning render credits',
    'Disconnected audio stems, blind retakes, and chaotic file links instead of structured review',
  ],
  platformTitle: 'SceneFlow Longform Production Platform',
  platformBadge: 'Automated 200–300+ Shot Studio',
  platformPoints: [
    'Series Management & Continuity Vault keep cast, locations, wardrobes, and canon locked across every episode',
    'Blueprint concept optimization + production-stage Audience Resonance validate story and pacing before 4K spend',
    'Production Agent, Flow Director, and Screening Room automate batch waves, shot-by-shot QA, and client delivery',
  ],
  chainTitle: 'One Connected 6-Pillar Orchestration Stack',
  pillars: [
    {
      id: 'series',
      step: '01',
      title: 'Series Management',
      description: 'Multi-episode Series Bible, canon arcs & shared Continuity Vault across entire seasons.',
    },
    {
      id: 'blueprint',
      step: '02',
      title: 'Blueprint Optimization',
      description: 'Turn rough concepts into structured scripts, scored treatments & 16:9 storyboards fast.',
    },
    {
      id: 'resonance',
      step: '03',
      title: 'Audience Resonance',
      description: 'Production-stage pacing, emotional arc & retention scoring built into every scene.',
    },
    {
      id: 'agent',
      step: '04',
      title: 'Production Agent',
      description: 'Concurrent batch waves generating dialogue, VO, SFX, score, stills & 720p drafts in order.',
    },
    {
      id: 'flowDirector',
      step: '05',
      title: 'Flow Director',
      description: 'Shot-by-shot visual continuity QA, targeted pickups & zero-credit Mixer fixes before 4K.',
    },
    {
      id: 'screeningRoom',
      step: '06',
      title: 'Screening Room',
      description: 'Timestamped team & white-label client review, 70+ language dubbing & 4K master export.',
    },
  ],
  thesisLead: 'Generative models are the camera and film stock —',
  thesisBody:
    'SceneFlow is the automated production studio that orchestrates 200–300 shots from first concept to final 4K master.',
  ctaStart: 'Launch Studio ({price})',
  ctaPrelaunch: 'Request Pre-Launch Access',
  ctaWalkthrough: 'Watch Concept → Master Proof',
} as const

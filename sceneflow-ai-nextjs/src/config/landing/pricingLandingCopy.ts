/** Pricing section — display strings for landing i18n. */

export const PRICING_LANDING_COPY = {
  badge: 'Two-Track Usage Credit Pricing · Creators & White-Label Studios',
  title: 'Transparent Credit Tiers — Start with $9 Explorer',
  subtitle:
    'Start your first production for $9 (750 credits). Scale on Track 1 for Creators ($29 PAYG or $49/mo Creator Studio) or Track 2 for White-Label Video Studios ($149/mo Operator Pro or $599/mo Agency Scale).',
  explorerHighlight:
    'One automated long-form AI video production engine powered by usage credits—with zero agency revenue share and 12-month add-on packs.',
  trustBadges: [
    'Secure payments via Whop',
    '$9 Explorer to try the studio',
    'No agency revenue share on VSP tiers',
    'Cancel monthly plans anytime',
  ],
  valueAnchor: {
    traditionalCost: '$5,000–$50,000+',
    traditionalLabel: 'Traditional pre-vis & production',
    vs: 'vs',
    sceneFlowCost: '$9 Explorer · $29 PAYG · $49–$599/mo',
    sceneFlowLabel: 'SceneFlow Studio Usage Credits & Vault',
    saveBadge: 'Save 90%+ per production',
  },
  filmmakerPerspectives: {
    heading: 'One Studio Platform. Built for White-Label Operators & Creators.',
    subheading:
      'Whether you are launching a high-margin White-Label Video Service Business, publishing episodic chapters, pitching financiers, or scaling a multi-PM agency, your monthly base covers platform access and Continuity Vault hosting while Add-On packs scale on demand.',
    recommendedPathLabel: 'Recommended path:',
    cards: [
      {
        id: 'hybrid',
        badge: 'Flagship • White-Label Video Business • $149/mo',
        title: 'White-Label Video Service Providers',
        description:
          'Launch a solo Life Memoir, Real Estate Tour, or Corporate Training business under your own brand on Operator Pro ($149/mo — self-funding $29 Blueprint Pass & $19 Iteration Packs at 83% margin, Same-Day $149 Express 4K Cinema Films at ~88% margin with auto-rendered 4K masters, Family Comment Triage, Deferred PM Routing, 150 GB Client Vault & 10,000 credits/mo). Pays for itself 3x on Client Order #1.',
        recommendedPlan: 'Operator Pro ($149/mo · $1,490/yr)',
      },
      {
        id: 'series',
        badge: 'Multi-PM Agencies & Production Slates • $599/mo',
        title: 'Multi-PM Agencies & Corporate L&D Teams',
        description:
          'Run 100s of concurrent client slates on Agency Scale ($599/mo — 750 GB Client Vault, unlimited white-label portals, Blueprint Conversion Funnel with 1-click stale nudges & automated pass revenue tracking, 10 PM/QA seats with Deferred PM Routing, Kanban SLA, Client CRM & PM Margin Scorecard, 1-Click Draft Purge & 45,000 credits/mo).',
        recommendedPlan: 'Agency Scale ($599/mo · $5,990/yr)',
      },
      {
        id: 'chapter',
        badge: 'Track 1 · Creator Studio • $49/mo',
        title: 'Creator Studio — Chapters, Channels & Pre-Vis',
        description:
          'Publish 5–15 minute episodic chapters, intercut live studio podcast clips, or deliver voiced Pre-Vis pitch packages with 50 GB Continuity Vault hosting and 4,500 monthly credits.',
        recommendedPlan: 'Creator Studio ($49/mo · $490/yr)',
      },
      {
        id: 'hobbyist',
        badge: 'Track 1 · Pay-As-You-Go • $29',
        title: 'Creator Starter (PAYG) — Zero Monthly Bill',
        description:
          'Produce solo stories, trailers, or real estate showcases on demand with 2,000 usage credits (12-month shelf life) and a 25 GB Continuity Vault — no recurring subscription required.',
        recommendedPlan: 'Creator Starter PAYG ($29 one-time · 2,000 cr)',
      },
    ],
  },
  membershipModel: {
    badge: 'Predictable Platform & Vault Hosting + On-Demand Compute',
    title: 'Monthly Platform & Client Vault Hosting. Scale Compute With Add-Ons.',
    description:
      'SceneFlow separates predictable recurring platform access, white-label client portal hosting, and media storage from burst video generation—protecting your margins and keeping client Screening Room links live year-round.',
    pillars: [
      {
        title: '1. Flexible Entry ($9 Explorer · $29 PAYG) & Monthly Studios ($49–$599/mo)',
        description:
          'Test drive with $9 Explorer or pay as you go with $29 Creator Starter (2,000 credits, 12-month shelf life). Monthly Studio plans ($49, $149, $599/mo) add recurring credits, 50–750 GB Continuity Vaults, and white-label client portals.',
      },
      {
        title: '2. Finish Client Slates on Demand With 12-Month Add-On Packs',
        description:
          'Active monthly subscribers purchase $25 (2,000 cr) or $100 (9,000 cr) packs anytime—and Operator Pro & Agency Scale unlock the $250 Bulk Pack (25,000 cr at $0.010/cr). Add-On packs last 12 months from purchase.',
      },
      {
        title: '3. Elastic Vault Expansion (+$15/mo per 100 GB) & $19/mo Pause-to-Vault',
        description:
          'Growing client archives expand smoothly at +$15/mo per extra 100 GB. Need a quiet month? Switch to $19/mo Pause-to-Vault Hosting so every existing client Screening Room link and Continuity Vault stays online with zero broken deliveries.',
      },
    ],
  },
  teamCta: {
    title: 'In-house team or institution?',
    description: 'Book a workflow walkthrough for comms, L&D, and marketing teams',
    button: 'Book Walkthrough',
  },
  agencyCta: {
    title: 'Agency or production shop?',
    description: 'Custom credits, SLA, and dedicated support at scale',
    button: 'Contact Sales',
  },
  byok: {
    title: 'Bring Your Own Key',
    badge: 'Pro & Studio Plans',
    description:
      "Connect your own Google Vertex AI or Kling API keys on Pro & Studio plans for direct provider billing (with a 20% platform orchestration fee)—or use SceneFlow's hosted credits to take advantage of our volume-discounted model rates.",
    savingsHighlight: '20% orchestration fee',
    benefits: [
      {
        title: 'References, stills, and clips',
        description: 'BYOK applies only when your key actually runs those generations',
      },
      {
        title: 'Hosted rates can be lower',
        description: 'SceneFlow platform pricing can undercut a personal Vertex or Kling account',
      },
      {
        title: 'Full Control',
        description: 'Your keys, your provider bill, plus a platform orchestration fee',
      },
    ],
    supportedProviders: 'Supported Providers',
    vertexName: 'Google Vertex AI',
    vertexDetail: 'References, stills, and Omni clips',
    elevenLabsName: 'Kling',
    elevenLabsDetail: 'Clip generation when your key is used',
    savingsLabel: '20% fee',
    onImagesVideo: 'on references, stills, and clips',
    onVoiceover: 'when your key runs the job',
    note:
      'The 20% fee is a SceneFlow orchestration charge. Provider usage bills to your account. SceneFlow-hosted generation can cost less than bringing a personal key.',
  },
  creditTopUps: {
    title: 'Subscriber Pay-As-You-Produce Add-On Packs',
    subtitle:
      'Exclusively for active monthly members. Buy $25, $100, or $250 add-ons as often as you need. Each pack lasts 12 months.',
    packs: [
      {
        label: '$25 Add-on',
        credits: '2,000 credits',
        description: '2,000 credits ($0.0125/cr) — ideal for finishing a 5–15 min chapter or Promo Trailer.',
      },
      {
        label: '$100 Add-on',
        credits: '9,000 credits',
        description: '9,000 credits ($0.0111/cr) — ideal for multi-chapter series bursts or Pre-Vis pitch packages.',
      },
      {
        label: '$250 Operator Bulk',
        credits: '25,000 credits',
        description: '25,000 credits ($0.0100/cr) — exclusive to Operator Pro & Agency Scale for client slates.',
      },
    ],
    subscriberNote:
      'Requires an active monthly membership (Creator Studio, Operator Pro, or Agency Scale) to purchase Add-On packs and retain Client & Continuity Vault storage.',
    creditsUnit: 'credits',
  },
  calculator: {
    sectionTitle: 'Estimate Your Project',
    sectionSubtitle: 'Know exactly what you\'ll pay before you commit',
    title: 'Production Planner',
    subtitle: 'Plan shot iterations and a dated schedule, then check pace and spend on your phone.',
    customize: 'Customize parameters',
    imagesLabel: 'Images to generate',
    videoClipsLabel: 'Video clips',
    voiceoverLabel: 'Voiceover (minutes)',
    byokTitle: 'Bring Your Own Key (BYOK)',
    byokBadge: 'Pro & Studio',
    byokDescription:
      'Use your own key for references, stills, and clips. SceneFlow charges a 20% orchestration fee, and hosted rates can be lower than a personal API account.',
    vertexToggle: 'Vertex AI (references, stills, and clips)',
    elevenLabsToggle: 'ElevenLabs (Voiceover)',
    imageGeneration: 'Image Generation',
    videoGeneration: 'Video Generation',
    voiceover: 'Voiceover',
    byokTag: '(BYOK)',
    totalEstimate: 'Total Estimate',
    withTopUps: 'with top-ups',
    creditSavings: 'SceneFlow credit savings',
    savePercent: 'You save {percent}% on SceneFlow credits',
    transparency:
      'Full transparency: You\'ll see real-time credit usage as you work. No surprises—adjust your project scope anytime.',
    transparencyHighlight: 'Full transparency:',
    byokDisclaimer:
      'BYOK Note: The platform fee applies only to reference, still, and clip generations that run on your key. SceneFlow-hosted model rates can be lower than an individual account.',
    byokDisclaimerHighlight: 'BYOK Note:',
    presets: [
      { id: 'commercial', name: '30-sec Commercial' },
      { id: 'short', name: '2-min Short Film' },
      { id: 'episode', name: '10-min Episode' },
      { id: 'feature', name: '90-min Feature' },
    ],
    minSuffix: 'min',
  },
  tierGrid: {
    productionTestFlight: '30-Day Studio Test Flight',
    getStarted: 'Get Started',
    startTestFlight: 'Start Test Flight',
    requestPreLaunchAccess: 'Request Pre-Launch Access',
    loading: 'Loading...',
    mostPopular: 'Most Popular',
    creditsPerMonth: 'Credits/mo',
    storage: 'Continuity Vault',
    perMonth: '/month',
  },
  trust: {
    cancelAnytime: 'Cancel anytime',
    moneyBack: '$9 Explorer to try the studio',
    creditsNeverExpire: 'Explorer credits last 90 days',
  },
} as const


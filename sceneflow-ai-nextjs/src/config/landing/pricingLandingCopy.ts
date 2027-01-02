/** Pricing section — display strings for landing i18n. */

export const PRICING_LANDING_COPY = {
  badge: 'Unbundled SaaS + Wholesale Compute · Creators & White-Label Studios',
  title: 'Transparent Unbundled Pricing — Start with $9 Explorer',
  subtitle:
    'Start your first production for $9 (750 credits). Unlock wholesale compute on Track 1 for Creators ($29 PAYG, $29/mo Creator Express @ 1.40×, or $49/mo Creator Studio @ 1.35×) or Track 2 for White-Label VSPs ($149/mo Operator Pro @ 1.35× or $499/mo Agency Scale @ 1.30×).',
  explorerHighlight:
    'One automated long-form AI video production engine pairing predictable monthly SaaS with wholesale compute (1.30×–1.40× COGS) and $0.01/cr 12-month top-ups.',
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
    sceneFlowCost: '$9 Explorer · $29–$49/mo Creators · $149–$499/mo VSPs',
    sceneFlowLabel: 'SceneFlow SaaS + Wholesale Compute ($21/15m · $65/50m Smart 4K)',
    saveBadge: 'Save 90%+ per production',
  },
  filmmakerPerspectives: {
    heading: 'One Studio Platform. Built for White-Label Operators & 4K Express Creators.',
    subheading:
      'Your monthly base covers platform software, Continuity Vault hosting, and white-label portals—while active subscribers unlock wholesale compute (1.30×–1.40× COGS) and $0.01/cr 12-month top-up packs.',
    recommendedPathLabel: 'Recommended path:',
    cards: [
      {
        id: 'hybrid',
        badge: 'Flagship • White-Label Video Business • $149/mo',
        title: 'White-Label Video Service Providers',
        description:
          'Launch a solo Memoir, Documentary, Real Estate, or Training studio on Operator Pro ($149/mo — 3,500 starter cr/mo + 1.35× wholesale compute, self-funding $29 Blueprint Pass, $149 10–15 min Express 4K Tributes at ~$17 compute, $299–$399 30–60 min Features at $32–$51 compute, 150 GB Client Vault & 25 white-label portals).',
        recommendedPlan: 'Operator Pro ($149/mo · $1,490/yr)',
      },
      {
        id: 'series',
        badge: 'Multi-PM Agencies & Production Slates • $499/mo',
        title: 'Multi-PM Agencies & Corporate L&D Teams',
        description:
          'Run concurrent client slates on Agency Scale ($499/mo — 12,000 starter cr/mo + lowest 1.30× wholesale compute, 15% BYOK fee, 750 GB Client Vault, unlimited white-label portals, custom domains, 10 PM/QA seats with credit caps & Client CRM Scorecard).',
        recommendedPlan: 'Agency Scale ($499/mo · $4,990/yr)',
      },
      {
        id: 'chapter',
        badge: 'Track 1 · 4K Express Creators • $29–$49/mo',
        title: 'Creator Express & Studio — Weekly YouTube & Documentaries',
        description:
          'Publish weekly 15-min Smart 4K episodes (~$21 compute) or 50-min longform documentaries (~$65–$68 compute) in 2–4 hours with Creator Express ($29/mo · 1,000 cr · 1.40×) or Creator Studio ($49/mo · 1,500 cr · 1.35× · 100 GB Vault · all 4K models).',
        recommendedPlan: 'Creator Express ($29/mo) or Creator Studio ($49/mo)',
      },
      {
        id: 'hobbyist',
        badge: 'Track 1 · Pay-As-You-Go • $29',
        title: 'Creator Starter (PAYG) — Zero Monthly Bill',
        description:
          'Produce solo Smart 4K Express stories, trailers, or showcases on demand with 2,000 usage credits (12-month shelf life · 1.8× retail compute) and a 25 GB Continuity Vault — no recurring subscription required.',
        recommendedPlan: 'Creator Starter PAYG ($29 one-time · 2,000 cr)',
      },
    ],
  },
  membershipModel: {
    badge: 'Unbundled SaaS Platform + Wholesale Compute Top-Ups',
    title: 'Monthly Platform & Vault Hosting. Wholesale Compute on Demand.',
    description:
      'SceneFlow separates predictable recurring SaaS software, Continuity Vault hosting, and white-label client portals from AI compute—giving active subscribers 1.30×–1.40× wholesale compute rates and undiscounted $0.01/cr top-up packs.',
    pillars: [
      {
        title: '1. Flexible Entry ($9 Explorer · $29 PAYG) & Unbundled Plans ($29–$499/mo)',
        description:
          'Test drive with $9 Explorer (2.0× retail) or pay as you go with $29 Creator Starter (1.8× retail). Monthly subscriptions ($29 Express, $49 Studio, $149 Pro, $499 Scale) include starter credits and immediately unlock 1.30×–1.40× wholesale compute.',
      },
      {
        title: '2. Undiscounted Face-Value Wholesale Top-Ups ($0.01/cr · 12-Month Shelf Life)',
        description:
          'Active monthly subscribers purchase $25 (2,500 cr), $100 (10,000 cr), or $250 Bulk (25,000 cr, Pro & Scale) top-up packs anytime at clean $0.01/cr face value. Top-up packs last 12 months from purchase.',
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
    badge: 'Operator Pro & Agency Scale',
    description:
      "Connect your own Google Cloud Vertex AI credentials on Operator Pro (20% orchestration fee) or Agency Scale (15% orchestration fee) for direct cloud billing—or use SceneFlow's hosted wholesale compute.",
    savingsHighlight: '15%–20% orchestration fee',
    benefits: [
      {
        title: 'References, stills, and clips',
        description: 'BYOK applies only when your Google Cloud project executes those generations',
      },
      {
        title: 'Hosted rates can be lower',
        description: 'SceneFlow wholesale compute (1.30×–1.35×) is often simpler and cheaper than self-managed quotas',
      },
      {
        title: 'Full Control',
        description: 'Your Google Cloud billing and quotas, plus SceneFlow orchestration',
      },
    ],
    supportedProviders: 'Supported Cloud Infrastructure',
    vertexName: 'Google Cloud Vertex AI',
    vertexDetail: 'Gemini, Imagen & Omni 1.2 Flash generations',
    elevenLabsName: 'Google Cloud TTS & Voice',
    elevenLabsDetail: '70+ language neural voice & dubbing paths',
    savingsLabel: '15%–20% fee',
    onImagesVideo: 'on references, stills, and clips',
    onVoiceover: 'when your credentials run the job',
    note:
      'The 20% (Operator Pro) or 15% (Agency Scale) fee is a SceneFlow orchestration charge. Provider usage bills directly to your cloud account.',
  },
  creditTopUps: {
    title: 'Subscriber Wholesale Compute Top-Up Packs ($0.01/cr)',
    subtitle:
      'Exclusively for active monthly members. Clean $0.01/cr face value paired with your 1.30×–1.40× wholesale compute rate. Each pack lasts 12 months.',
    packs: [
      {
        label: '$25 Wholesale Top-Up',
        credits: '2,500 credits',
        description: '2,500 credits ($0.0100/cr) — covers a 15-min Smart 4K episode (~$21) or 10–15 min client tribute (~$17).',
      },
      {
        label: '$100 Wholesale Top-Up',
        credits: '10,000 credits',
        description: '10,000 credits ($0.0100/cr) — powers 4–5 weekly 15-min episodes or a 50-min Smart 4K doc + Hybrid hero clips.',
      },
      {
        label: '$250 Operator Bulk',
        credits: '25,000 credits',
        description: '25,000 credits ($0.0100/cr) — exclusive to Operator Pro & Agency Scale for multi-client slates.',
      },
    ],
    subscriberNote:
      'Requires an active monthly membership (Creator Express, Creator Studio, Operator Pro, or Agency Scale) to purchase Wholesale Top-Up packs and retain Continuity Vault storage.',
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


import type { NurtureVerticalId } from '@/lib/marketing/nurtureTemplates'

export interface YouTubeAdScript {
  id: string
  vertical: NurtureVerticalId
  format: '15s_hook' | '30s_proof' | '6s_bumper'
  title: string
  hook0to5s: string
  body5to25s: string
  cta: string
  landingPath: string
  visualAssetHint: string
}

export interface SearchKeywordCluster {
  vertical: NurtureVerticalId
  adGroup: string
  landingPath: string
  exactAndPhraseKeywords: readonly string[]
  headlines: readonly string[]
  descriptions: readonly string[]
}

export interface DirectOutboundTouch {
  touch: 1 | 2 | 3 | 4
  dayOffset: number
  channel: 'email' | 'direct_mail_qr' | 'linkedin_or_email'
  subject: string
  body: string
}

export const DAY_ONE_NEGATIVE_KEYWORDS: readonly string[] = [
  'free',
  'free online',
  'crack',
  'apk',
  'mod',
  'watermark remover',
  'tiktok meme',
  'capcut template',
  'jobs',
  'salary',
  'internship',
  'funeral home near me',
  'obituary search',
  'homes for sale near me',
  'zillow',
  'redfin',
  'realtor login',
]

export const YOUTUBE_AD_SCRIPTS: readonly YouTubeAdScript[] = [
  // REAL ESTATE (3 cuts)
  {
    id: 'yt-re-15s-hook',
    vertical: 'real-estate',
    format: '15s_hook',
    title: 'Real Estate · 15s No-Fisheye Remodel Hook',
    hook0to5s: 'Stop losing luxury and everyday listings to silent, fisheye Matterport scans.',
    body5to25s:
      'Watch buyers drag a live Before/After kitchen remodel slider, trigger sunset entertaining, and hear your listing narrated in English, Spanish, Japanese, and Thai—from one SceneFlow production run.',
    cta: 'Test the live Malibu Interactive Tour at sceneflowai.studio/for/real-estate.',
    landingPath: '/for/real-estate?utm_source=youtube&utm_medium=paid_video&utm_campaign=re_tour_feb27&utm_content=15s_hook',
    visualAssetHint: 'clip-aerial-approach-golden.mp4 -> kitchen-n-remodel.jpg compare -> agent-sync-great-room-en.mp4',
  },
  {
    id: 'yt-re-30s-proof',
    vertical: 'real-estate',
    format: '30s_proof',
    title: 'Real Estate VSP · 30s 1-Run 3-Deliverable Proof',
    hook0to5s: 'What if one real estate shoot delivered Social Reels, a 4K Walkthrough, AND an interactive 360° buyer microsite?',
    body5to25s:
      'SceneFlow Immersive Tour scales proportionally from a 10-minute 2-bedroom condo to a 60-minute coastal estate. Keep 100% white-label branding and 0% revenue share—delivering $149 Express or $599+ Full-Motion packages at 80–88% net margin.',
    cta: 'Experience the live player and claim Founding VSP pricing today.',
    landingPath: '/for/real-estate?utm_source=youtube&utm_medium=paid_video&utm_campaign=re_tour_feb27&utm_content=30s_proof',
    visualAssetHint: 'clip-aerial-approach-golden.mp4 + great-room-event-party.jpg + addition-adu-cabana.jpg + portal-poster.webp',
  },
  {
    id: 'yt-re-6s-bumper',
    vertical: 'real-estate',
    format: '6s_bumper',
    title: 'Real Estate · 6s Retargeting Bumper',
    hook0to5s: 'Before/After remodels + 4-language agent sync in 1 interactive listing tour.',
    body5to25s: '10-minute condos to 60-minute estates. 100% white-label.',
    cta: 'Open the live demo now.',
    landingPath: '/for/real-estate?utm_source=youtube&utm_medium=retargeting&utm_campaign=re_retarget_feb27&utm_content=6s_bumper',
    visualAssetHint: 'kitchen-n-remodel.jpg split wipe + SceneFlow Immersive Tour end card',
  },

  // FUNERAL HOMES / MEMORIALS (3 cuts)
  {
    id: 'yt-fh-15s-hook',
    vertical: 'funeral-homes',
    format: '15s_hook',
    title: 'Funeral Homes · 15s Beyond Basic Slideshows',
    hook0to5s: 'Families deserve more than a 3-minute photo slideshow with generic piano music.',
    body5to25s:
      'Offer white-label Family Tribute Cinema under your funeral home’s brand—turning family photographs into an heirloom 4K tribute film and QR-linked printed keepsake, delivered same-day with zero shared AI training.',
    cta: 'Watch a private tribute sample at sceneflowai.studio/for/funeral-homes.',
    landingPath: '/for/funeral-homes?utm_source=youtube&utm_medium=paid_video&utm_campaign=fh_tribute_feb27&utm_content=15s_hook',
    visualAssetHint: 'chapter2-fullmotion-en.mp4 + life-ch5-family-table.jpg + life-ch6-80th-reunion.jpg',
  },
  {
    id: 'yt-fh-30s-proof',
    vertical: 'funeral-homes',
    format: '30s_proof',
    title: 'Funeral Homes · 30s Turnkey Dignity & Margin Proof',
    hook0to5s: 'How independent funeral homes add a deeply meaningful $149 to $599 keepsake tribute with just 15 minutes of staff review.',
    body5to25s:
      'Families upload photos through your branded portal, review chapters in a calm zero-login Screening Room, and approve every scene before the service. Client photos never train shared AI, EXIF metadata is stripped, and you keep 100% of the client relationship.',
    cta: 'Preview the live Family Tribute Showcase and request a director walkthrough.',
    landingPath: '/for/funeral-homes?utm_source=youtube&utm_medium=paid_video&utm_campaign=fh_tribute_feb27&utm_content=30s_proof',
    visualAssetHint: 'chapter2-fullmotion-en.mp4 + continuity-age-lock-proof.jpg + portal-en.mp4 excerpt',
  },
  {
    id: 'yt-fh-6s-bumper',
    vertical: 'funeral-homes',
    format: '6s_bumper',
    title: 'Funeral Homes · 6s Retargeting Bumper',
    hook0to5s: 'Same-day 4K Family Tribute Cinema under your funeral home’s brand.',
    body5to25s: 'Private family approval · Zero AI training · QR keepsake companion.',
    cta: 'Watch the tribute sample.',
    landingPath: '/for/funeral-homes?utm_source=youtube&utm_medium=retargeting&utm_campaign=fh_retarget_feb27&utm_content=6s_bumper',
    visualAssetHint: 'life-ch6-80th-reunion.jpg warm fade + Keepsake Tribute end card',
  },

  // INDIE STUDIOS / CREATORS (3 cuts)
  {
    id: 'yt-indie-15s-hook',
    vertical: 'indie-studios',
    format: '15s_hook',
    title: 'Indie Studios · 15s 60-Min Continuity vs 15s Drift',
    hook0to5s: 'Your AI clip generator loses the actor’s face and wardrobe after 15 seconds. Watch 60 minutes stay locked.',
    body5to25s:
      'SceneFlow locks your Series Bible, characters, and sets across 360+ shots, adds 70+ language YouTube audio tracks, and passes YouTube monetization for high-RPM living-room Smart TV audiences.',
    cta: 'Test drive all 4 Studio Rooms from $9 at sceneflowai.studio/for/indie-studios.',
    landingPath: '/for/indie-studios?utm_source=youtube&utm_medium=paid_video&utm_campaign=indie_tv_feb27&utm_content=15s_hook',
    visualAssetHint: 'cinematic-drama-trailer.mp4 + indie-smart-tv-studio.jpg',
  },
  {
    id: 'yt-indie-30s-proof',
    vertical: 'indie-studios',
    format: '30s_proof',
    title: 'Indie Studios · 30s Smart TV RPM & 5-Layer Revenue Stack',
    hook0to5s: 'Shorts pay $0.03 per thousand views. Living-room Smart TV documentaries and indie movies pay $4 to $10+ RPM.',
    body5to25s:
      'SceneFlow replaces 6 duct-taped AI tools with Audience Resonance story QA, Continuity Vault character locks, Hybrid Veo 3.1 and Kling motion, and 70+ language MLA dubbing—so a solo creator can build a global film catalog and keep 100% IP.',
    cta: 'Launch your solo AI film studio from $9 today.',
    landingPath: '/for/indie-studios?utm_source=youtube&utm_medium=paid_video&utm_campaign=indie_tv_feb27&utm_content=30s_proof',
    visualAssetHint: 'cinematic-drama-trailer.mp4 + animated-series-trailer.mp4 + indie-smart-tv-studio.jpg',
  },
  {
    id: 'yt-indie-6s-bumper',
    vertical: 'indie-studios',
    format: '6s_bumper',
    title: 'Indie Studios · 6s Retargeting Bumper',
    hook0to5s: 'Lock 1 universe. Ship 60-minute Smart TV films in 70+ languages.',
    body5to25s: 'Continuity Vault · Hybrid Veo + Kling · 100% IP ownership.',
    cta: 'Start with $9 Explorer.',
    landingPath: '/for/indie-studios?utm_source=youtube&utm_medium=retargeting&utm_campaign=indie_retarget_feb27&utm_content=6s_bumper',
    visualAssetHint: 'indie-smart-tv-studio.jpg + $9 Explorer end card',
  },
]

export const SEARCH_KEYWORD_CLUSTERS: readonly SearchKeywordCluster[] = [
  {
    vertical: 'real-estate',
    adGroup: 'Real Estate Virtual Tour & Matterport Alternative',
    landingPath: '/for/real-estate?utm_source=google&utm_medium=cpc&utm_campaign=search_re_feb27',
    exactAndPhraseKeywords: [
      '"matterport alternative"',
      '"360 real estate virtual tour software"',
      '"virtual staging video tour"',
      '"white label real estate video platform"',
      '"interactive property tour software"',
      '"ai real estate walkthrough video"',
    ],
    headlines: [
      'No-Fisheye Interactive Property Tours',
      '10-Min Condos to 60-Min Estates',
      'Before/After Remodels + 4-Lang Sync',
      '100% White-Label · 0% Rev Share',
    ],
    descriptions: [
      'Turn 1 shoot into Social Reels, Master Walkthrough & Interactive 360° Tour. Try live demo.',
      'Built for Real Estate VSPs & Brokers. Proportional credit cost & instant View Original toggle.',
    ],
  },
  {
    vertical: 'funeral-homes',
    adGroup: 'Funeral Home Tribute Video & Memorial Cinema',
    landingPath: '/for/funeral-homes?utm_source=google&utm_medium=cpc&utm_campaign=search_fh_feb27',
    exactAndPhraseKeywords: [
      '"funeral tribute video software"',
      '"memorial video service for funeral homes"',
      '"white label funeral tribute film"',
      '"life story video for funeral directors"',
      '"celebration of life video production"',
    ],
    headlines: [
      'White-Label Family Tribute Cinema',
      'Same-Day 4K Memorial Tribute Films',
      'Zero AI Training on Family Photos',
      '80–88% Margin · 15-Min Staff Review',
    ],
    descriptions: [
      'Move beyond 3-minute slideshows. Offer heirloom 4K tribute films & QR keepsake books under your brand.',
      'Private zero-login family approval, EXIF metadata stripped & 1-click purge. Preview live sample.',
    ],
  },
  {
    vertical: 'indie-studios',
    adGroup: 'Longform AI Film & Documentary Studio',
    landingPath: '/for/indie-studios?utm_source=google&utm_medium=cpc&utm_campaign=search_indie_feb27',
    exactAndPhraseKeywords: [
      '"long form ai video generator"',
      '"ai movie maker consistent characters"',
      '"ai documentary production software"',
      '"multi language youtube dubbing studio"',
      '"ai series continuity tool"',
    ],
    headlines: [
      'Lock Character Continuity for 60+ Min',
      'Build a Smart TV Indie Film Studio',
      'Hybrid Veo 3.1 + Kling · 70+ Lang MLA',
      'Start Directing From $9 (750 Credits)',
    ],
    descriptions: [
      'Stop fighting 15-second clip drift. Lock Series Bibles, cast & sets across 360+ 4K shots.',
      'Audience Resonance story QA built to clear YouTube monetization & keep 100% IP ownership.',
    ],
  },
]

export const YOUTUBE_MANAGED_PLACEMENT_CATEGORIES: Record<NurtureVerticalId, readonly string[]> = {
  'real-estate': [
    'Real estate photography & Matterport tutorial channels',
    'Drone / Part 107 real estate cinematography channels',
    'Luxury real estate marketing & broker coaching channels',
    'Short-term rental & property staging business channels',
  ],
  'funeral-homes': [
    'Funeral director association & deathcare business management channels',
    'Family biography, genealogy & oral history storytelling channels',
    'Local video production agency & memorial videography channels',
  ],
  'indie-studios': [
    'AI filmmaking workflow channels (Veo 3, Kling, Runway, ComfyUI)',
    'YouTube documentary, history & science essay creator education channels',
    'Indie screenwriting, storyboarding & micro-budget cinema channels',
  ],
}

export const FUNERAL_HOME_QR_POSTCARD_SPEC = {
  format: '6x9 inch heavy matte postcard (Lob / PostGrid compatible)',
  frontHeadline: 'What if every family could keep an heirloom 4K tribute film—delivered the same day?',
  frontSubline: 'White-label Family Tribute Cinema · Under Your Funeral Home’s Brand',
  backBullets: [
    'Move beyond basic 3-minute slideshows with era-authentic 4K storytelling & music',
    'Same-day Express 4K delivery with ~15 minutes of staff review and zero-login family sign-off',
    'Strict family privacy: client photos never train shared AI · EXIF GPS stripped · 1-click purge',
    '80%–88% net margin · 0% platform revenue share · Optional QR-linked printed keepsake book',
  ],
  qrTargetUrl: 'https://sceneflowai.studio/for/funeral-homes?utm_source=direct_mail&utm_medium=postcard&utm_campaign=fh_postcard_feb27',
  qrCaption: 'Scan to watch a 60-second Family Tribute sample privately on your phone.',
  returnAddress: 'SceneFlow LLC (SceneFlow Studio) · 2900 W Anderson Ln, Ste C200 #3134, Austin, TX 78757',
} as const

export const DIRECT_OUTBOUND_SEQUENCES: Record<NurtureVerticalId, readonly DirectOutboundTouch[]> = {
  'real-estate': [
    {
      touch: 1,
      dayOffset: 0,
      channel: 'email',
      subject: 'Quick demo for {{company}}: Before/After remodels + 4-lang listing tours',
      body:
        'Hi {{firstName}},\n\nSaw the listing media work {{company}} is producing in {{city}}. Quick question: are your brokers asking for interactive tours that don’t look like fisheye Matterport dollhouses?\n\nWe built SceneFlow Immersive Tour™ so media studios produce Social Reels, a 4K Master Walkthrough, AND an interactive 360° buyer microsite (with live Before/After remodel sliders and EN/ES/JA/TH agent narration) from a single run—100% white-label with 0% revenue share.\n\nHere’s a 30-second live example: https://sceneflowai.studio/for/real-estate?utm_source=outbound&utm_campaign=re_vsp_jan27\n\nOpen to testing it on one active listing with a complimentary $29 Blueprint Pass credit?',
    },
    {
      touch: 2,
      dayOffset: 4,
      channel: 'email',
      subject: 'Re: Quick demo for {{company}} (works on 2-BR condos too)',
      body:
        'Hi {{firstName}},\n\nOne note in case the Malibu estate demo looked luxury-only: SceneFlow scales proportionally by rooms and runtime—so a 2-bedroom condo (~10–15 min) runs at ~20–25% of full estate cost (~$6–$9 in credits for Express 4K).\n\nHappy to share a 2-minute VSP margin breakdown or set up a Founding Operator slot for January.',
    },
    {
      touch: 3,
      dayOffset: 9,
      channel: 'linkedin_or_email',
      subject: 'Before/After kitchen slider for dated listings',
      body:
        'Hi {{firstName}} — brokers love showing buyers a 1-tap View Original vs. Remodel toggle on dated homes that sit on market. If you have a listing that could use a fresh pitch angle this month, reply with the address and I’ll walk you through how fast it builds.',
    },
    {
      touch: 4,
      dayOffset: 15,
      channel: 'email',
      subject: 'Closing the loop — January Founding VSP cohort',
      body:
        'Hi {{firstName}},\n\nLast note here so I don’t crowd your inbox. We’re wrapping up our January Founding Real Estate VSP cohort—feel free to bookmark https://sceneflowai.studio/tour/demo whenever a broker asks for multilingual or remodel-ready tours.\n\nBest,\nBrian · SceneFlow Studio',
    },
  ],
  'funeral-homes': [
    {
      touch: 1,
      dayOffset: 0,
      channel: 'email',
      subject: 'Heirloom 4K Family Tribute Cinema for {{company}} families',
      body:
        'Dear {{firstName}},\n\nIndependent funeral homes like {{company}} build lifelong trust through how thoughtfully a loved one’s story is honored.\n\nWe built a white-label Family Tribute Cinema service that turns a family’s existing photographs into an era-authentic 4K Tribute Film, a 2-minute memorial service trailer, and a QR-linked printed keepsake—delivered same-day with ~15 minutes of staff review and a private zero-login family approval link.\n\nAll family media stays strictly private (never trains shared AI, EXIF GPS stripped, 1-click purge). You can preview a respectful sample privately here: https://sceneflowai.studio/for/funeral-homes?utm_source=outbound&utm_campaign=fh_jan27\n\nWould you be open to a brief 10-minute private director preview?',
    },
    {
      touch: 2,
      dayOffset: 5,
      channel: 'direct_mail_qr',
      subject: 'Physical 6x9 QR Keepsake Postcard (Lob/PostGrid)',
      body: FUNERAL_HOME_QR_POSTCARD_SPEC.frontHeadline,
    },
    {
      touch: 3,
      dayOffset: 10,
      channel: 'email',
      subject: 'Re: Family Tribute sample card sent to {{company}}',
      body:
        'Dear {{firstName}},\n\nWe recently sent a printed keepsake sample card to {{company}} with a QR code to our Family Tribute Cinema preview. If you’d like to see how your directors can offer a $149–$599 heirloom tribute under your own brand at ~85% margin, I’d be glad to send a 2-minute walkthrough link.',
    },
    {
      touch: 4,
      dayOffset: 17,
      channel: 'email',
      subject: 'Private demo link for your staff anytime',
      body:
        'Dear {{firstName}},\n\nI’ll keep this brief—here is the direct link to our live Family Tribute Showcase if your directors ever want to evaluate an upgrade beyond basic photo slideshows: https://sceneflowai.studio/showcase\n\nWarm regards,\nBrian · SceneFlow Studio',
    },
  ],
  'indie-studios': [
    {
      touch: 1,
      dayOffset: 0,
      channel: 'email',
      subject: 'Loved your recent upload on {{company}} — 60-min Smart TV continuity + 70+ MLA',
      body:
        'Hi {{firstName}},\n\nBeen following {{company}}—your pacing on long-form storytelling is exactly what living-room Smart TV viewers are bingeing right now.\n\nWe built SceneFlow Studio so solo filmmakers can lock character/set continuity across 360+ 4K shots, combine Veo 3.1 dialogue with Kling action, and export 70+ language YouTube Multi-Language Audio tracks without re-editing visuals.\n\nTake a look at the 6-genre showcase here: https://sceneflowai.studio/for/indie-studios?utm_source=outbound&utm_campaign=indie_jan27\n\nWe’re onboarding Founding Creators in January (and selecting 5–10 Originals Seed titles for funded teaser ads). Interested in an early pass?',
    },
    {
      touch: 2,
      dayOffset: 4,
      channel: 'email',
      subject: 'Re: 70+ Language YouTube MLA without re-editing visuals',
      body:
        'Hi {{firstName}},\n\nQuick follow-up: the biggest unlock for channels like {{company}} is attaching native Spanish, Portuguese, Hindi, Arabic, Japanese, and Thai audio tracks inside the same YouTube video to multiply global Smart TV watch time 2x–4x while keeping 100% IP.\n\nHappy to set you up with an early Explorer test flight ($9 / 750 credits) when January soft launch opens.',
    },
    {
      touch: 3,
      dayOffset: 10,
      channel: 'linkedin_or_email',
      subject: 'Originals Seed cohort — funded teaser ads for 5–10 founding titles',
      body:
        'Hi {{firstName}} — if you have a 30–60 min doc or sci-fi pilot planned for Q1, we’re hand-picking 5–10 founding creator titles for funded teaser-ad distribution support. Details are at the bottom of sceneflowai.studio.',
    },
    {
      touch: 4,
      dayOffset: 16,
      channel: 'email',
      subject: 'Leaving the studio door open for {{company}}',
      body:
        'Hi {{firstName}},\n\nLast ping—bookmark https://sceneflowai.studio/for/indie-studios whenever you want to cut production time on a 45–60 min Smart TV release. Wishing you a breakout 2027 on the channel!',
    },
  ],
}

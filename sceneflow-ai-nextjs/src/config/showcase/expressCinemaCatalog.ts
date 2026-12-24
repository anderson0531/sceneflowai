import type { IntakeVerticalId } from '@/lib/intake/intakePlaybooks'
import type { BrandProfileSnapshot } from '@/lib/producer/producerProfileService'

export type ShowcaseCategoryId = 'milestones' | 'commercial'

export type ShowcaseOfferId =
  | 'family_legacy'
  | 'wedding_love'
  | 'graduation_milestone'
  | 'retirement_tribute'
  | 'real_estate_express'
  | 'brand_express'
  | 'training_express'

export type ShowcaseVideoSlug = 'memoir' | 'realestate' | 'brand' | 'training'

export interface ExpressShowcaseOffer {
  id: ShowcaseOfferId
  category: ShowcaseCategoryId
  vertical: IntakeVerticalId
  videoSlug: ShowcaseVideoSlug
  badge: string
  title: string
  subtitle: string
  idealFor: string
  runtimeLabel: string
  turnaroundLabel: string
  blueprintPassUsd: number
  totalPriceUsd: number
  balanceDueUsd: number
  posterImage: string
  sampleVideoUrl: string
  sampleVideoPoster: string
  sampleTitle: string
  sampleCaption: string
  deliverables: readonly string[]
  /** Prompt hint carried into the guided story intake so the AI interviewer tailors questions to the occasion */
  occasionPromptContext: string
  titlePlaceholder: string
}

export const SHOWCASE_BRAND_SNAPSHOT: BrandProfileSnapshot = {
  brandName: 'Vantage Video Studio',
  primaryColor: '#06B6D4',
  logoUrl: null,
  supportEmail: 'support@sceneflowai.studio',
  hideSceneFlowBranding: false,
}

export const EXPRESS_BLUEPRINT_PASS_USD = 29

export const EXPRESS_SHOWCASE_OFFERS: readonly ExpressShowcaseOffer[] = [
  {
    id: 'family_legacy',
    category: 'milestones',
    vertical: 'video_memoir',
    videoSlug: 'memoir',
    badge: 'Most Popular · Life & Milestones',
    title: 'Life Stories & Family Memoirs, Weddings, Graduations, and more',
    subtitle:
      'Turn cherished family stories into a cinema-grade 4K film recreating defining chapters with authentic people, locations, culture, and historical context. Your $149 package delivers a 10–15 min Express 4K Milestone Tribute (~110 directed frames + 1–2 min trailer), with seamless upgrades to a 30–60 min Express 4K Feature Memoir ($299–$399 · 180–360 frames).',
    idealFor:
      '70th/80th birthdays, family legacies, multi-episode life series, weddings & anniversaries, graduations, retirements & celebrations of life',
    runtimeLabel: '10–15 min Tribute + 1–2 min Trailer (30–60 min Feature: $299–$399)',
    turnaroundLabel: 'Same-Day (2–4 hrs after photo lock)',
    blueprintPassUsd: 29,
    totalPriceUsd: 149,
    balanceDueUsd: 120,
    posterImage: '/images/trailers/video-memoir-poster.webp',
    sampleVideoUrl: '/videos/video-memoir-trailer-4k.mp4',
    sampleVideoPoster: '/images/trailers/video-memoir-poster.webp',
    sampleTitle: 'Harbor Books: Fifty Years on Pike Street',
    sampleCaption:
      '2-min preview example — $149 package delivers a 10–15 min (~110-frame) 4K Milestone Tribute + trailer (upgradeable to 30–60 min Feature Memoir at $299–$399).',
    deliverables: [
      '10–15 min Express 4K Milestone Tribute (~110 directed frames; upgrade to 30–60 min Feature for $299–$399)',
      '1–2 min Shareable Theatrical Trailer included for family & event invites',
      'Period reenactments: age-28 de-aging, relative matching, era locations & heirlooms',
      'Includes automatic regional & decade-specific cultural/economic context + staged family gatherings & traditions across 70+ languages',
    ],
    occasionPromptContext:
      'Family Legacy / Life Story Memoir honoring a loved one’s key chapters, influential people, cherished traditions, and lasting impact.',
    titlePlaceholder: 'e.g., Grandpa Mateo’s 80th Birthday Story',
  },
  {
    id: 'wedding_love',
    category: 'milestones',
    vertical: 'video_memoir',
    videoSlug: 'memoir',
    badge: 'Weddings & Anniversaries',
    title: 'Love Stories, Weddings & Vow Renewals',
    subtitle:
      'Turn how you met, favorite trips, proposals, and family blessings into a theater-worthy 10–15 min Express 4K film ready to screen at the rehearsal dinner, reception, or 25th/50th anniversary (expandable to 30–60 min Feature at $299–$399).',
    idealFor: 'Rehearsal dinners, wedding receptions, 25th & 50th anniversaries, engagement films',
    runtimeLabel: '10–15 min Tribute + 1–2 min Trailer (30–60 min Feature: $299–$399)',
    turnaroundLabel: 'Same-Day (2–4 hrs after photo lock)',
    blueprintPassUsd: 29,
    totalPriceUsd: 149,
    balanceDueUsd: 120,
    posterImage: '/landing/video-services/memoir-2.webp',
    sampleVideoUrl: '/videos/video-memoir-trailer-4k.mp4',
    sampleVideoPoster: '/images/trailers/video-memoir-poster.webp',
    sampleTitle: 'Anniversary & Milestone Tribute Sample',
    sampleCaption:
      'Heartfelt narrated chapter progression crafted from couple photos, romantic locations, and multi-language family editions.',
    deliverables: [
      'Story Blueprint + family/wedding-party comment triage link',
      'Upload favorite couple & proposal photos right from your phone',
      'Warm narration, ambient soundscapes & cinematic score',
      'Downloadable 4K MP4 ready for venue projectors & TVs',
    ],
    occasionPromptContext:
      'Wedding / Anniversary Love Story celebrating how the couple met, defining moments together, family & friends, and their next chapter.',
    titlePlaceholder: 'e.g., Claire & Daniel — From Lisbon to Forever',
  },
  {
    id: 'graduation_milestone',
    category: 'milestones',
    vertical: 'video_memoir',
    videoSlug: 'memoir',
    badge: 'Graduations & Coming-of-Age',
    title: 'Graduation & Coming-of-Age Tributes',
    subtitle:
      'Celebrate high school, college, or medical/law school graduation with a moving 10–15 min Express 4K story—from first steps and sports wins to late-night study sessions and cap-and-gown pride (30–60 min Feature upgrade: $299–$399).',
    idealFor: 'High school & university graduations, scholarship banquets, senior night & send-offs',
    runtimeLabel: '10–15 min Tribute + 1–2 min Trailer (30–60 min Feature: $299–$399)',
    turnaroundLabel: 'Same-Day (ready for the weekend party)',
    blueprintPassUsd: 29,
    totalPriceUsd: 149,
    balanceDueUsd: 120,
    posterImage: '/landing/video-services/memoir-1.webp',
    sampleVideoUrl: '/videos/video-memoir-trailer-4k.mp4',
    sampleVideoPoster: '/images/trailers/video-memoir-poster.webp',
    sampleTitle: 'Coming-of-Age & Milestone Cinema Sample',
    sampleCaption:
      'Childhood keepsake photos paired with bespoke illustrated beats, upbeat narrative pacing, and uplifting score.',
    deliverables: [
      'Fast 5-minute guided intake with milestone memory-jogger chips',
      'Gather notes from parents, coaches & siblings via guest link',
      'Phone photo uploads + name/school pronunciation guide',
      'Crisp 4K MP4 ready for graduation parties & family sharing',
    ],
    occasionPromptContext:
      'Graduation & Coming-of-Age Tribute highlighting childhood roots, school/sports/arts achievements, mentors, and dreams ahead.',
    titlePlaceholder: 'e.g., Maya’s Class of 2026 Journey',
  },
  {
    id: 'retirement_tribute',
    category: 'milestones',
    vertical: 'video_memoir',
    videoSlug: 'brand',
    badge: 'Retirements & Career Legacy',
    title: 'Retirement & Career Milestone Films',
    subtitle:
      'Honor 20–40 years of leadership, mentorship, and unforgettable workplace moments in a polished 10–15 min Express 4K tribute film—complete with colleague anecdotes gathered via one private link (30–60 min Feature upgrade: $299–$399).',
    idealFor: 'Retirement dinners, executive farewells, military/first-responder honors, founder tributes',
    runtimeLabel: '10–15 min Tribute + 1–2 min Trailer (30–60 min Feature: $299–$399)',
    turnaroundLabel: 'Same-Day (2–4 hrs after photo lock)',
    blueprintPassUsd: 29,
    totalPriceUsd: 149,
    balanceDueUsd: 120,
    posterImage: '/landing/video-services/brand-2.webp',
    sampleVideoUrl: '/landing/video-services/videos/express-brand-en.mp4',
    sampleVideoPoster: '/landing/video-services/videos/brand-poster.webp',
    sampleTitle: 'Career & Founder Tribute Sample',
    sampleCaption:
      'Executive-grade documentary pacing honoring decades of work, team milestones, and family next chapters.',
    deliverables: [
      'Share a guest comment link so teammates can add stories easily',
      'Upload career photos, team shots & workplace milestones',
      'Studio narration + 10-second name/company pronunciation guide',
      '4K MP4 master ready for banquet screens & Zoom farewells',
    ],
    occasionPromptContext:
      'Retirement & Career Legacy Tribute honoring decades of service, signature projects, colleagues mentored, and life after retirement.',
    titlePlaceholder: 'e.g., 35 Years of Leadership — Captain Robert Hayes',
  },
  {
    id: 'real_estate_express',
    category: 'commercial',
    vertical: 'real_estate_tour',
    videoSlug: 'realestate',
    badge: 'Flagship · Real Estate 360° & 4K Vision',
    title: 'Real Estate 4K Vision Film & True-Space 360° Suite',
    subtitle:
      'Turn 4 raw smartphone room photos into pixel-locked 360° rooms, AI-prepped MLS stills, Veo 3.1 Living Motion clips, an interactive 2D floor plan, 24/7 AI Property Concierge, 9:16 social reels, and a 4-chapter 4K Remodel or Pre-Construction vision film — with dual Branded + Unbranded MLS (?unbranded=1) links.',
    idealFor:
      'Everyday condos ($150K+), luxury listings, fixer-uppers, pre-construction developers, brokerages & international buyers',
    runtimeLabel: 'True-Space 360° Portal + 10–60 min 4K Vision Film & 9:16 Reels',
    turnaroundLabel: 'Same-Day (2–3 hrs)',
    blueprintPassUsd: 29,
    totalPriceUsd: 149,
    balanceDueUsd: 120,
    posterImage: '/landing/video-services/realestate-1.webp',
    sampleVideoUrl: '/landing/video-services/videos/express-realestate-en.mp4',
    sampleVideoPoster: '/landing/video-services/videos/realestate-poster.webp',
    sampleTitle: 'Real Estate 360°, Living Motion & 4K Vision Sample',
    sampleCaption:
      '2-min preview example — pairs True-Space 360° + Living Motion + MLS Unbranded mode with 10–60 min 4K property vision films.',
    deliverables: [
      '4-Photo True-Space 360° Rooms (As-Is Reality, Virtual Declutter & Decor) + 1-Click Veo Living Motion & 2D Floor Plan',
      'AI Auto-Prep Raw Photos (HDR, Blue Sky, Twilight) + 4-Chapter Remodel / Pre-Construction 4K Vision Film',
      'Dual Links: Unbranded MLS (?unbranded=1 for Zillow/Realtor.com/Redfin) + Branded Portal (24/7 AI Concierge, Design My Room & Analytics)',
      'Includes virtual furniture updates, active neighborhood lifestyle staging, 9:16 social reels & 11 global buyer languages (incl. Arabic RTL)',
    ],
    occasionPromptContext:
      'Real Estate Express 4K Listing Film showcasing architectural highlights, lifestyle appeal, and neighborhood amenities.',
    titlePlaceholder: 'e.g., 420 Harbor Crest Oceanview Residence',
  },
  {
    id: 'brand_express',
    category: 'commercial',
    vertical: 'brand_story',
    videoSlug: 'brand',
    badge: 'Brand Story & Clinics · Same-Day 4K',
    title: 'Express 4K Founder & Practice Film',
    subtitle:
      'Tell the compelling documentary story behind your clinic, firm, or flagship brand—founder origin, client transformations, facility walkthrough, and team philosophy—15–20 min Express 4K (~150 directed frames) plus a 1–2 min homepage trailer (30–60 min Feature: $299–$399).',
    idealFor: 'Medical/dental clinics, law firms, craft founders, local businesses & nonprofits',
    runtimeLabel: '15–20 min Brand Doc + 1–2 min Trailer (30–60 min: $299–$399)',
    turnaroundLabel: 'Same-Day (2–4 hrs)',
    blueprintPassUsd: 29,
    totalPriceUsd: 199,
    balanceDueUsd: 170,
    posterImage: '/landing/video-services/brand-1.webp',
    sampleVideoUrl: '/landing/video-services/videos/express-brand-en.mp4',
    sampleVideoPoster: '/landing/video-services/videos/brand-poster.webp',
    sampleTitle: 'Founder & Practice Brand Film Sample',
    sampleCaption:
      '2-min preview example — package delivers a 15–20 min Express 4K brand documentary + homepage trailer (expandable to 30–60 min at $299–$399).',
    deliverables: [
      '15–20 min Express 4K founder & brand documentary (~150 directed frames; 30–60 min upgrade available)',
      '1–2 min homepage & social trailer included to convert visitors fast',
      'Lock founder, clinic/office, signature products & pronunciation lock',
      'Includes local founding-era historical context & active patient/client care scene staging',
    ],
    occasionPromptContext:
      'Founder & Practice Brand Film communicating origin story, client trust, core outcomes, and call to action.',
    titlePlaceholder: 'e.g., Pacific Coast Family Dental — Our Story',
  },
  {
    id: 'training_express',
    category: 'commercial',
    vertical: 'education_module',
    videoSlug: 'training',
    badge: 'Training & SOPs · Same-Day 4K',
    title: 'Express 4K Narrated Training & SOP Film',
    subtitle:
      'Convert manuals, onboarding playbooks, or compliance protocols into a crisp 20–30 min Express 4K training course (~200 directed frames; 30–60 min full curriculum upgrade: $349–$399) with locked instructors, real equipment visuals & a 1–2 min overview trailer.',
    idealFor: 'Employee onboarding, workplace safety, clinic SOPs, franchise playbooks & certification courses',
    runtimeLabel: '20–30 min Course + 1–2 min Overview (30–60 min: $349–$399)',
    turnaroundLabel: 'Same-Day (2–4 hrs)',
    blueprintPassUsd: 29,
    totalPriceUsd: 249,
    balanceDueUsd: 220,
    posterImage: '/landing/video-services/training-1.webp',
    sampleVideoUrl: '/landing/video-services/videos/express-training-en.mp4',
    sampleVideoPoster: '/landing/video-services/videos/training-poster.webp',
    sampleTitle: 'Narrated 4K Training Module Sample',
    sampleCaption:
      '2-min preview example — package delivers a 20–30 min Express 4K training course (expandable to 60-min curricula at $349–$399).',
    deliverables: [
      '20–30 min Express 4K training course (~200 directed frames; extendable to 60 min)',
      '1–2 min executive & new-hire overview trailer included',
      'Locked instructor, uniform, workplace & safety equipment visuals',
      'Includes localized workplace safety/equipment scenario staging adapted to regional compliance & 70+ workforce languages',
    ],
    occasionPromptContext:
      'Narrated Corporate Training / SOP Film transforming operational guidelines into clear visual chapters.',
    titlePlaceholder: 'e.g., New Hire Safety & Equipment Onboarding',
  },
] as const

/**
 * The 4 non-redundant featured storefront cards — one unique video example per vertical
 * (Life & Milestones, Real Estate, Brand Story, and Training & SOP).
 * Occasion-specific IDs (`wedding_love`, `graduation_milestone`, `retirement_tribute`)
 * remain in `EXPRESS_SHOWCASE_OFFERS` for tailored intake prompts and checkout compatibility.
 */
export const FEATURED_STOREFRONT_OFFER_IDS: readonly ShowcaseOfferId[] = [
  'real_estate_express',
  'family_legacy',
  'brand_express',
  'training_express',
] as const

export const FEATURED_STOREFRONT_OFFERS: readonly ExpressShowcaseOffer[] =
  FEATURED_STOREFRONT_OFFER_IDS.map(
    (id) => EXPRESS_SHOWCASE_OFFERS.find((o) => o.id === id)!
  )

export function getShowcaseOfferById(id?: string | null): ExpressShowcaseOffer {
  const found = EXPRESS_SHOWCASE_OFFERS.find((o) => o.id === id)
  return found ?? EXPRESS_SHOWCASE_OFFERS[0]
}

export function getShowcaseOfferByVertical(vertical?: string | null): ExpressShowcaseOffer {
  const found = EXPRESS_SHOWCASE_OFFERS.find((o) => o.vertical === vertical)
  return found ?? EXPRESS_SHOWCASE_OFFERS[0]
}

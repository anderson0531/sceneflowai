'use client'

import React from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Building2,
  Compass,
  ExternalLink,
  Globe,
  Hammer,
  HeartHandshake,
  PartyPopper,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react'

const PILLARS = [
  {
    icon: Compass,
    title: 'Licensed Aerials, Curb Appeal & N/E/S/W Grounding',
    desc: 'Combines VSP/broker-captured aerial & exterior photos, compliant map/neighborhood context, and 4-wall room captures for straight-vertical cinema — zero fisheye distortion.',
    accent: 'text-cyan-400',
  },
  {
    icon: Sparkles,
    title: 'AI Redesigns, Virtual Staging & Additions',
    desc: 'Instant Before/After Compare slider and 1-tap View Original toggle for remodels (est. $85K–$110K Kitchen concept) and structural add-ons (+Wine Bar, +Pool, +Guest Casita ADU).',
    accent: 'text-emerald-400',
  },
  {
    icon: PartyPopper,
    title: 'Live Events & Buyer Lifestyle Matching',
    desc: 'Buyers envision Sunday family gatherings, twilight cocktail parties, and personalized recommendations matched to how they live.',
    accent: 'text-amber-400',
  },
  {
    icon: UserCheck,
    title: 'In-Scene Agent Sync & EN / ES / JA / TH Narration',
    desc: '60+ minutes of agent-directed consultative sales commentary and native localization across English, Spanish, Japanese, and Thai (ภาษาไทย).',
    accent: 'text-violet-400',
  },
]

export function ImmersiveTourSpotlightSection() {
  return (
    <section
      id="immersive-tour"
      className="relative scroll-mt-24 md:scroll-mt-28 border-t border-white/10 bg-gradient-to-b from-slate-950 via-slate-900/95 to-slate-950 pt-16 pb-16 sm:py-24 px-4 sm:px-6 overflow-x-clip"
    >
      <div className="mx-auto max-w-7xl space-y-10">
        {/* Header Row */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                <Compass className="h-3.5 w-3.5" />
                Optional Real Estate Add-On · SceneFlow Immersive Tour™
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                In Addition to Promo &amp; Master Videos
              </span>
            </div>

            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white">
              Elevate Real Estate Packages With{' '}
              <span className="bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 bg-clip-text text-transparent">
                SceneFlow Immersive Tour™
              </span>
            </h2>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              An optional high-margin addition for Real Estate offerings that delivers a unique{' '}
              <strong className="text-white">interactive 360° buyer experience</strong>{' '}
              <em>in addition to</em> the listing&apos;s promotional reels and Master Walkthrough
              Video. Produce once inside SceneFlow Blueprint &amp; Production and deliver in{' '}
              <strong className="text-emerald-300">Stills + Audio Only</strong> (lower cost &amp;
              faster same-day delivery) or{' '}
              <strong className="text-cyan-300">Full Motion Video</strong> (PM-directed 4K
              flythroughs, before/after remodels, live events &amp; multilingual agent sync) — 100%
              white-label and embeddable on any brokerage site.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              href="/tour/demo"
              target="_blank"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-teal-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/20 hover:opacity-95 transition-opacity"
            >
              <Compass className="h-4 w-4" />
              Experience Live Tour (/tour/demo)
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/property-tours"
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-colors"
            >
              <ExternalLink className="h-4 w-4 text-cyan-400" />
              White-Label Tour Studio
            </Link>
          </div>
        </div>

        {/* Complete Real Estate Offering Stack: Promo + Master + Optional Immersive Tour™ */}
        <div
          data-testid="landing-immersive-tour-stack"
          className="grid grid-cols-1 md:grid-cols-3 gap-3"
        >
          <div className="rounded-xl border border-white/10 bg-slate-900/70 px-4 py-3.5 flex items-start gap-3">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-slate-200">
              1
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">Promotional Video &amp; Social Reels</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                High-impact 1–3 min listing trailer &amp; vertical reels built to capture MLS, Instagram &amp; YouTube buyers.
              </p>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-900/70 px-4 py-3.5 flex items-start gap-3">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">
              2
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">Master Property Walkthrough Video</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                Continuity-locked Motion Video Master (or automated 4K master) telling the full property &amp; neighborhood story.
              </p>
            </div>
          </div>
          <div className="rounded-xl border border-cyan-400/40 bg-cyan-950/35 px-4 py-3.5 flex items-start gap-3">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cyan-400 text-xs font-bold text-slate-950">
              +
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-cyan-200">
                Optional Add-On: SceneFlow Immersive Tour™
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-cyan-100/80">
                Interactive 360° buyer microsite with Before/After Remodels, Live Events, Additions &amp; EN/ES/JA/TH Agent Sync.
              </p>
            </div>
          </div>
        </div>

        {/* Visual Showcase + Feature Pillars */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Visual Mosaic (Malibu Estate Live Preview) */}
          <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-white/15 bg-slate-950/90 p-3 sm:p-4 shadow-2xl space-y-3">
            <Link
              href="/property-tours"
              className="group relative block overflow-hidden rounded-xl border border-white/10 aspect-[4/3] sm:aspect-video bg-black"
            >
              <img
                src="/images/property-tours/demo/aerial-coastal-approach.jpg"
                alt="SceneFlow Immersive Tour — 742 Oceanfront Terrace Malibu Aerial Approach"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/35" />
              <div className="absolute inset-0 flex flex-col justify-between p-3 sm:p-4">
                <div className="self-start inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/20 bg-black/75 px-2.5 py-1 text-[10px] sm:text-[11px] font-semibold text-white backdrop-blur-md">
                  <Sparkles className="h-3 w-3 shrink-0 text-cyan-400" />
                  <span className="truncate">Live Portal · 9 Spaces · 27 Deep-Dives · EN / ES / JA / TH</span>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                      742 Oceanfront Terrace · Malibu, CA
                    </p>
                    <p className="text-xs sm:text-base font-bold text-white leading-snug">
                      Explore N/E/S/W, Compare Remodels, Events &amp; Additions
                    </p>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-cyan-500 px-3 py-1 text-[11px] sm:text-xs font-bold text-slate-950">
                    Open Player
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </Link>

            {/* 3 Mini Mode Previews (swipeable strip on narrow mobile, 3-col grid on sm+) */}
            <div className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-3 sm:overflow-visible sm:pb-0">
              {[
                {
                  src: '/images/property-tours/demo/kitchen-n-remodel.jpg',
                  label: 'Before / After Remodel',
                  badge: 'Redesign',
                },
                {
                  src: '/images/property-tours/demo/great-room-event-party.jpg',
                  label: 'Sunset Cocktail Party',
                  badge: 'Live Events',
                },
                {
                  src: '/images/property-tours/demo/addition-adu-cabana.jpg',
                  label: '+ Guest Casita ADU',
                  badge: 'Additions',
                },
              ].map((card) => (
                <Link
                  key={card.label}
                  href="/property-tours"
                  className="group relative w-[64%] shrink-0 sm:w-auto overflow-hidden rounded-lg border border-white/10 aspect-video bg-slate-900"
                >
                  <img
                    src={card.src}
                    alt={card.label}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
                  <div className="absolute bottom-1.5 left-2 right-2">
                    <span className="block text-[9px] font-bold uppercase tracking-wider text-cyan-300">
                      {card.badge}
                    </span>
                    <span className="block truncate text-[11px] font-semibold text-white">
                      {card.label}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          {/* Right Feature Pillars + VSP SaaS Economics */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
              {PILLARS.map(({ icon: Icon, title, desc, accent }) => (
                <div
                  key={title}
                  className="rounded-xl border border-white/10 bg-slate-900/75 p-4 hover:border-white/20 transition-colors"
                >
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <Icon className={`h-4 w-4 shrink-0 ${accent}`} />
                    <span>{title}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{desc}</p>
                </div>
              ))}
            </div>

            {/* VSP Recurring Revenue Callout */}
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/25 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-200">
                  <Building2 className="h-4 w-4 text-cyan-400" />
                  Built for Video Service Providers (VSPs)
                </span>
                <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                  100% White-Label
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                SceneFlow bills strictly on <strong className="text-white">VSP inputs</strong>:
                monthly VSP subscription &amp; white-label hosting tier (active listing slots) plus
                Vertex AI / AI Gateway production credits — with zero marginal AI playback cost.
                VSPs set their own downstream brokerage packages and client pricing independently.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  Master Walkthrough + Social Reels
                </span>
                <span className="inline-flex items-center gap-1">
                  <HeartHandshake className="h-3.5 w-3.5 text-violet-400" />
                  Lifestyle Matching
                </span>
                <span className="inline-flex items-center gap-1">
                  <Hammer className="h-3.5 w-3.5 text-emerald-400" />
                  Add-On Simulator
                </span>
                <span className="inline-flex items-center gap-1">
                  <Globe className="h-3.5 w-3.5 text-cyan-400" />
                  EN · ES · JA · TH (ไทย)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Proportional Scope & Everyday Property Accessibility Strip (Not Just $8M Estates!) */}
        <div
          data-testid="landing-immersive-tour-proportional-tiers"
          className="rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-slate-900/90 via-emerald-950/20 to-slate-900/90 p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                Right-Sized for Every Property · Cost Scales Directly With Spaces &amp; Runtime
              </p>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-300">
                Our demo features an $8.45M Malibu estate to showcase full range — yet SceneFlow
                automation makes <strong className="text-white">SceneFlow Immersive Tour™</strong>{' '}
                accessible for everyday listings like a{' '}
                <strong className="text-emerald-200">2-bedroom condo</strong> (~10–15 min vs. 60
                min = proportional cost).
              </p>
            </div>
            <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-200 shrink-0">
              10 Min Condo → 60 Min Estate
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              {
                tier: '2-Bedroom Condo / Townhome',
                scope: '3–4 Spaces · ~10–15 Min',
                costHint: 'Proportional (~20–25% of full estate)',
                detail:
                  'Living & kitchen, primary suite, condo building amenities (rooftop pool, gym, concierge) & walkable neighborhood/transit.',
                border: 'border-emerald-400/35 bg-emerald-500/[0.06]',
                badge: 'text-emerald-300',
              },
              {
                tier: 'Single-Family Suburban Home',
                scope: '5–6 Spaces · ~25–30 Min',
                costHint: 'Proportional (~50% of full estate)',
                detail:
                  'Curb appeal, great room, kitchen remodel concept, primary bedroom, backyard patio, plus local schools & parks.',
                border: 'border-cyan-400/30 bg-cyan-500/[0.05]',
                badge: 'text-cyan-300',
              },
              {
                tier: 'Luxury / Architectural Estate',
                scope: '8–9+ Spaces · 45–60+ Min',
                costHint: 'Full Multi-Space Showcase',
                detail:
                  'Aerial approach, full room suite, Before/After remodels, ADU/pool additions, live events & EN/ES/JA/TH Agent Sync.',
                border: 'border-white/15 bg-slate-950/60',
                badge: 'text-amber-300',
              },
            ].map((item) => (
              <div
                key={item.tier}
                className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2 ${item.border}`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{item.tier}</span>
                  </div>
                  <div className={`mt-0.5 text-[11px] font-semibold ${item.badge}`}>
                    {item.scope}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">{item.detail}</p>
                </div>
                <div className="pt-2 border-t border-white/10 text-[10px] font-semibold text-slate-400">
                  {item.costHint}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Explicit AI Visualization & Architectural Accuracy Disclaimer */}
        <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-slate-900/60 px-4 py-3 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-slate-200">AI Visualization &amp; Property Accuracy Notice:</strong>{' '}
            SceneFlow Immersive Tour™ scenes are AI-enhanced for buyer visualization and lifestyle
            inspiration, grounded directly in actual property photos, structural dimensions, and
            existing architectural features. Buyers can toggle{' '}
            <strong className="text-white">Original (As-Is)</strong> or{' '}
            <strong className="text-white">Compare Original</strong> at any time to inspect
            unaltered listing photography.
          </p>
        </div>
      </div>
    </section>
  )
}

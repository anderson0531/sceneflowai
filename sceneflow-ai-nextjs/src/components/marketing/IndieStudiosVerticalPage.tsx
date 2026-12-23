'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  CheckCircle2,
  Clapperboard,
  Flame,
  Globe,
  Layers,
  Play,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Tv,
} from 'lucide-react'
import { VerticalLandingShell } from '@/components/marketing/VerticalLandingShell'
import { CINEMATIC_DRAMA_TRAILER_MP4 } from '@/config/landing/productionPipelineDemo'
import { trackMarketingEvent } from '@/lib/marketing/attribution'

export function IndieStudiosVerticalPage() {
  const [playing, setPlaying] = useState(false)

  return (
    <VerticalLandingShell
      vertical="indie-studios"
      headerCtaLabel="Claim January Creator Pass"
      leadForm={{
        vertical: 'indie-studios',
        defaultTier: 'explorer',
        defaultUseCase: 'Solo AI Film Studio / YouTube Smart TV Longform Channel',
        heading: 'Claim Your January 2027 Solo AI Film Studio Pass',
        subheading:
          'Start with the $9 Explorer test flight (750 credits) or $29 Creator Starter PAYG when January soft launch opens—and optionally pitch your pilot for our Originals Seed teaser-ad cohort.',
        companyPlaceholder: 'Your YouTube Channel or Indie Studio Name',
        detailsPlaceholder: 'e.g., 45-min sci-fi anthology or science documentary series for YouTube Smart TVs',
        submitLabel: 'Reserve Solo Studio Access',
        accent: 'indigo',
      }}
    >
      {/* Hero */}
      <section className="relative py-10 sm:py-16 px-4 sm:px-6">
        <div className="mx-auto max-w-7xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-indigo-300">
              <Tv className="h-3.5 w-3.5" aria-hidden />
              Solo AI Film Studios · Living-Room Smart TV Longform
            </p>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12]">
              Stop Fighting 15-Second Clip Drift.{' '}
              <span className="bg-gradient-to-r from-indigo-300 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
                Ship 60-Minute Smart TV Films in 70+ Languages.
              </span>
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Shorts pay <strong className="text-slate-200">$0.03 RPM</strong>. Living-room Smart TV
              documentaries, science deep-dives, and indie full movies earn{' '}
              <strong className="text-emerald-300">$1.50–$10+ RPM</strong>. Lock one cast and
              universe across 360+ shots in your <strong className="text-white">Continuity Vault</strong>,
              route dialogue to <strong className="text-white">Veo 3.1</strong> + action to{' '}
              <strong className="text-white">Kling</strong>, and keep{' '}
              <strong className="text-white">100% IP ownership</strong>.
            </p>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <a
                href="#request-access"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-400 via-cyan-400 to-emerald-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-indigo-500/20 hover:opacity-95 transition-opacity"
              >
                <Clapperboard className="h-4 w-4 shrink-0" aria-hidden />
                <span>Reserve January Pass (From $9)</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </a>
              <Link
                href="/#production-examples"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-colors"
              >
                <span>Watch 6-Genre Showcase</span>
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2">
              {[
                { val: '$4–$10+', label: 'Smart TV RPM' },
                { val: '70+ MLA', label: 'Audio Tracks' },
                { val: '100% IP', label: 'You Own Rights' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2.5 text-center"
                >
                  <div className="text-sm sm:text-base font-extrabold text-indigo-300">{stat.val}</div>
                  <div className="text-[10px] sm:text-[11px] text-slate-400">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-3">
            <div className="relative overflow-hidden rounded-2xl border border-indigo-400/30 bg-black aspect-video shadow-2xl">
              {playing ? (
                <video
                  src={CINEMATIC_DRAMA_TRAILER_MP4}
                  poster="/images/trailers/cinematic-drama-poster.webp"
                  controls
                  autoPlay
                  playsInline
                  className="h-full w-full object-cover"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(true)
                    trackMarketingEvent('demo_played', {
                      vertical: 'indie-studios',
                      label: 'cinematic_drama_trailer',
                    })
                  }}
                  aria-label="Play Cinematic Drama continuity trailer"
                  className="group relative block h-full w-full cursor-pointer text-left"
                >
                  <img
                    src="/images/trailers/cinematic-drama-poster.webp"
                    alt="The White City Current — SceneFlow continuity-locked cinematic drama"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/30" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-cyan-300/70 bg-slate-950/80 text-cyan-300 shadow-xl backdrop-blur-md transition-transform group-hover:scale-105">
                      <Play className="h-6 w-6 fill-current ms-0.5" aria-hidden />
                    </span>
                  </div>
                  <div className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-white">
                      The White City Current · Continuity-Locked Drama
                    </span>
                    <span className="rounded-md border border-indigo-400/40 bg-black/75 px-2 py-0.5 text-[10px] font-bold text-indigo-200">
                      7-Language Dubbed
                    </span>
                  </div>
                </button>
              )}
            </div>

            <div className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/80 grid grid-cols-1 sm:grid-cols-2 items-center">
              <img
                src="/images/landing/indie-smart-tv-studio.jpg"
                alt="Living-room 4K Smart TV playing a SceneFlow indie cinema feature"
                loading="lazy"
                className="aspect-video sm:h-full w-full object-cover"
              />
              <div className="p-4 space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                  Built to Clear YouTube Monetization
                </p>
                <p className="text-xs leading-relaxed text-slate-300">
                  Audience Resonance™ story QA + Continuity Vault locks + Hybrid Veo 3.1 / Kling
                  motion ensure original human-directed storytelling that passes YouTube&apos;s
                  Inauthentic Content Policy.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5-Layer Revenue Stack & Creator Pricing */}
      <section className="border-t border-white/10 bg-slate-900/40 py-12 sm:py-16 px-4 sm:px-6">
        <div className="mx-auto max-w-7xl space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {[
              { icon: Tv, tag: '$1.50–$10+ RPM', title: 'Smart TV AdSense', accent: 'text-indigo-300' },
              { icon: Globe, tag: '2x–4x Reach', title: '70+ Language MLA', accent: 'text-cyan-300' },
              { icon: TrendingUp, tag: '$15–$35 CPM', title: 'Brand Sponsors', accent: 'text-emerald-300' },
              { icon: Flame, tag: 'Hour-1 Hype', title: 'Patreon & Launch Alerts', accent: 'text-amber-300' },
              { icon: Sparkles, tag: '100% IP', title: 'Tubi & FAST Catalog', accent: 'text-fuchsia-300' },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-white/10 bg-slate-950/80 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Icon className={`h-4 w-4 ${item.accent}`} aria-hidden />
                    <span className="text-[10px] font-bold text-slate-200">{item.tag}</span>
                  </div>
                  <h3 className="text-sm font-bold text-white">{item.title}</h3>
                </div>
              )
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                price: '$9 one-time',
                name: 'Explorer Test Flight',
                credits: '750 credits · 90 days · 5 GB vault',
                desc: 'Test drive all 4 Studio Rooms, run Audience Resonance QA, and render your first voiced scene.',
              },
              {
                price: '$29 PAYG',
                name: 'Creator Starter',
                credits: '2,000 credits · 12-mo shelf life · 25 GB vault',
                desc: 'Zero monthly commitment. Perfect for trailers, pilot scenes, and solo documentary chapters.',
              },
              {
                price: '$49/mo',
                name: 'Creator Studio',
                credits: '4,500 credits/mo · 50 GB vault · 2 voice clones',
                desc: 'Ship monthly episodic series, podcasts, live-action hybrid cuts, and 70+ language MLA dubs.',
              },
            ].map((tier) => (
              <div
                key={tier.name}
                className="rounded-2xl border border-indigo-400/25 bg-slate-950/85 p-5 space-y-2"
              >
                <div className="text-xl font-extrabold text-white">{tier.price}</div>
                <div className="text-sm font-bold text-indigo-200">{tier.name}</div>
                <div className="text-xs font-mono text-emerald-300">{tier.credits}</div>
                <p className="text-xs leading-relaxed text-slate-300">{tier.desc}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-indigo-400/25 bg-indigo-950/20 p-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-indigo-300 shrink-0" aria-hidden />
              <span>
                <strong>Have a 30–60 min pilot planned for Q1 2027?</strong> Mention your logline
                below to be considered for our <strong>Originals Seed</strong> funded teaser-ad
                cohort.
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
              <span>0% Revenue Share on Creator Channels</span>
            </span>
          </div>
        </div>
      </section>
    </VerticalLandingShell>
  )
}

export default IndieStudiosVerticalPage

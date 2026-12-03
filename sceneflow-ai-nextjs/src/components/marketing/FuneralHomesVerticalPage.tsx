'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Film,
  Heart,
  Lock,
  Play,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { VerticalLandingShell } from '@/components/marketing/VerticalLandingShell'
import { trackMarketingEvent } from '@/lib/marketing/attribution'

export function FuneralHomesVerticalPage() {
  const [playbackMode, setPlaybackMode] = useState<'fullmotion' | 'express'>('fullmotion')
  const [playing, setPlaying] = useState(false)

  const videoSrc =
    playbackMode === 'fullmotion'
      ? '/videos/chapter2-fullmotion-en.mp4'
      : '/videos/chapter2-express-en.mp4'

  return (
    <VerticalLandingShell
      vertical="funeral-homes"
      headerCtaLabel="Request Director Walkthrough"
      leadForm={{
        vertical: 'funeral-homes',
        defaultTier: 'pro',
        defaultUseCase: 'White-Label Family Tribute Cinema (Funeral Home / Memorials)',
        heading: 'Schedule a Private 10-Minute Family Tribute Walkthrough',
        subheading:
          'Review the branded family intake portal, zero-login Screening Room approval flow, and QR-linked printed keepsake book privately with your directors before offering it to families.',
        companyPlaceholder: 'Oakridge Family Funeral Home & Memorial Chapel',
        detailsPlaceholder: 'e.g., 2 chapel locations · interested in same-day $149 Express Tribute Films & QR keepsakes',
        submitLabel: 'Request Private Director Walkthrough',
        accent: 'amber',
      }}
    >
      {/* Hero: Respectful, Empathy-First Tribute Cinema */}
      <section className="relative py-10 sm:py-16 px-4 sm:px-6">
        <div className="mx-auto max-w-7xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-200">
              <Heart className="h-3.5 w-3.5 text-amber-300" aria-hidden />
              White-Label Family Tribute Cinema · For Independent Funeral Homes
            </p>
            <h1 className="font-serif text-3xl sm:text-5xl font-semibold tracking-tight text-white leading-[1.14]">
              Honor Every Life With an{' '}
              <span className="bg-gradient-to-r from-[#F5D6A3] via-[#DFB473] to-[#C48E44] bg-clip-text text-transparent">
                Heirloom 4K Tribute Film—Delivered Same-Day.
              </span>
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Move beyond basic 3-minute photo slideshows. Under your funeral home&apos;s own brand,
              turn cherished family photographs and memories into a warm, era-authentic{' '}
              <strong className="text-white">4K Tribute Film</strong>, a{' '}
              <strong className="text-white">2-minute memorial service trailer</strong>, and a{' '}
              <strong className="text-white">QR-linked printed keepsake book</strong>—with calm
              zero-login family sign-off before the service.
            </p>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Link
                href="/showcase"
                onClick={() =>
                  trackMarketingEvent('showcase_opened', {
                    vertical: 'funeral-homes',
                    label: 'hero_keepsake_showcase',
                  })
                }
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#E6BE7E] to-[#C9974F] px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 hover:opacity-95 transition-opacity"
              >
                <Film className="h-4 w-4 shrink-0" aria-hidden />
                <span>Preview Live Family Storefront</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </Link>
              <a
                href="#request-access"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-5 py-3 text-sm font-semibold text-amber-100 hover:bg-amber-500/20 transition-colors"
              >
                <span>Request Private Director Demo</span>
              </a>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2">
              {[
                { val: 'Same-Day', label: 'Express 4K Ready' },
                { val: '~15 Min', label: 'Staff Review Time' },
                { val: '0% AI Train', label: 'Strict Family Privacy' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2.5 text-center"
                >
                  <div className="text-sm sm:text-base font-bold text-[#F0CB92]">{stat.val}</div>
                  <div className="text-[10px] sm:text-[11px] text-slate-400">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Chapter 2 Tribute Sample Player */}
          <div className="lg:col-span-6 space-y-3">
            <div className="relative overflow-hidden rounded-2xl border border-[#DFB473]/30 bg-black aspect-video shadow-2xl">
              {playing ? (
                <video
                  key={videoSrc}
                  src={videoSrc}
                  poster="/videos/chapter2-poster.webp"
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
                      vertical: 'funeral-homes',
                      label: `chapter2_${playbackMode}`,
                    })
                  }}
                  aria-label="Play Family Tribute Chapter 2 sample"
                  className="group relative block h-full w-full cursor-pointer text-left"
                >
                  <img
                    src="/videos/chapter2-poster.webp"
                    alt="Sample Life Story Tribute Film — Chapter 2"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/30" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-[#DFB473]/70 bg-slate-950/80 text-[#F0CB92] shadow-xl backdrop-blur-md transition-transform group-hover:scale-105">
                      <Play className="h-6 w-6 fill-current ms-0.5" aria-hidden />
                    </span>
                  </div>
                  <div className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-white">
                      Sample Tribute Chapter · 1966 Ocean Crossing
                    </span>
                    <span className="rounded-md border border-[#DFB473]/40 bg-black/75 px-2 py-0.5 text-[10px] font-bold text-[#F0CB92]">
                      Watch Sample
                    </span>
                  </div>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-900/90 px-3.5 py-2">
              <span className="text-xs font-semibold text-slate-300">Compare Production Tier:</span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPlaybackMode('fullmotion')
                    setPlaying(true)
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    playbackMode === 'fullmotion'
                      ? 'bg-[#DFB473] text-slate-950'
                      : 'border border-white/15 bg-slate-950 text-slate-300 hover:text-white'
                  }`}
                >
                  Heirloom Full Motion
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaybackMode('express')
                    setPlaying(true)
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    playbackMode === 'express'
                      ? 'bg-[#DFB473] text-slate-950'
                      : 'border border-white/15 bg-slate-950 text-slate-300 hover:text-white'
                  }`}
                >
                  Same-Day Express 4K
                </button>
              </div>
            </div>

            {/* Authentic Era Continuity Strip */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { src: '/images/landing/longform/life-ch1-1958-childhood.jpg', tag: '1958 Childhood' },
                { src: '/images/landing/continuity-age-lock-proof.jpg', tag: 'Age 28 → 80 Lock' },
                { src: '/images/landing/longform/life-ch6-80th-reunion.jpg', tag: 'Family Legacy' },
              ].map((still) => (
                <div
                  key={still.tag}
                  className="relative overflow-hidden rounded-xl border border-white/10 aspect-video bg-slate-900"
                >
                  <img
                    src={still.src}
                    alt={still.tag}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                  <span className="absolute bottom-1.5 left-2 text-[10px] font-bold text-[#F0CB92]">
                    {still.tag}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Dignity, Privacy & Memorial Home Economics */}
      <section
        id="economics"
        className="border-t border-white/10 bg-slate-900/40 py-12 sm:py-16 px-4 sm:px-6"
      >
        <div className="mx-auto max-w-7xl space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                price: '$29',
                title: 'Story Blueprint Preview',
                margin: '~86% Margin',
                detail:
                  'Guided family intake & narrated storyboard preview before full production—zero staff editing required.',
              },
              {
                price: '$149',
                title: 'Same-Day Express 4K Tribute',
                margin: '~88% Margin',
                detail:
                  'Complete 4K Tribute Film, warm narration & orchestral score ready for the visitation (~15 min staff review).',
              },
              {
                price: '$599',
                title: 'Heirloom Full-Motion Feature + QR Book',
                margin: '~80% Margin',
                detail:
                  'Multi-chapter cinema feature with era-matched staging, multilingual family tracks & QR-linked print companion.',
              },
            ].map((tier) => (
              <div
                key={tier.title}
                className="rounded-2xl border border-[#DFB473]/25 bg-slate-950/85 p-5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-2xl font-extrabold text-white">{tier.price}</span>
                  <span className="rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                    {tier.margin}
                  </span>
                </div>
                <h3 className="font-serif text-base font-semibold text-[#F0CB92]">{tier.title}</h3>
                <p className="text-xs leading-relaxed text-slate-300">{tier.detail}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-cyan-500/25 bg-slate-950/80 p-5 space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
                <Lock className="h-4 w-4" aria-hidden />
                Family Privacy &amp; Likeness Safeguard
              </div>
              <ul className="space-y-1.5 text-xs text-slate-300">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden />
                  <span>Family photos, voices &amp; stories never train shared AI models.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden />
                  <span>EXIF GPS metadata automatically stripped · 1-click post-service purge.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden />
                  <span>Zero-login private Screening Room for family review before the memorial.</span>
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-[#DFB473]/25 bg-slate-950/80 p-5 space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F0CB92]">
                <BookOpen className="h-4 w-4" aria-hidden />
                Built for Funeral Directors &amp; Local Media Partners
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                Operate 100% white-label under your funeral home&apos;s logo and domain, or partner
                with a local Video Service Provider using SceneFlow behind the scenes. SceneFlow
                charges strictly on transparent usage credits with{' '}
                <strong className="text-white">0% revenue share</strong>.
              </p>
              <div className="pt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
                <span>Includes multilingual family tracks (EN · ES · ZH · JA · HI · AR · TH)</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </VerticalLandingShell>
  )
}

export default FuneralHomesVerticalPage

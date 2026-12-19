'use client'

import React, { useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Compass,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { VerticalLandingShell } from '@/components/marketing/VerticalLandingShell'
import { Room360Viewer } from '@/components/property-tours/Room360Viewer'
import { trackMarketingEvent } from '@/lib/marketing/attribution'
import { getDemoMediaUrl } from '@/lib/propertyTours/demoMediaUrls'

const DEMO_360_PANORAMAS = [
  {
    id: 'great-room',
    label: 'Oceanfront Great Room · 8K 360°',
    url: getDemoMediaUrl('pano-great-room-coastal-360.webp'),
  },
  {
    id: 'kitchen',
    label: "Chef's Kitchen Remodel · 8K 360°",
    url: getDemoMediaUrl('pano-kitchen-remodel-360.webp'),
  },
] as const

const AUDIO_TRACKS = [
  { code: 'en', label: 'EN', src: getDemoMediaUrl('narration-neighborhood-en.mp3') },
  { code: 'es', label: 'ES', src: getDemoMediaUrl('narration-neighborhood-es.mp3') },
  { code: 'ja', label: 'JA', src: getDemoMediaUrl('narration-neighborhood-ja.mp3') },
  { code: 'th', label: 'TH', src: getDemoMediaUrl('narration-neighborhood-th.mp3') },
] as const

export function RealEstateVerticalPage() {
  const [videoPlaying, setVideoPlaying] = useState(false)
  const [activePanoId, setActivePanoId] =
    useState<(typeof DEMO_360_PANORAMAS)[number]['id']>('great-room')
  const [audioLang, setAudioLang] = useState<(typeof AUDIO_TRACKS)[number]['code']>('en')
  const [audioPlaying, setAudioPlaying] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const activePano =
    DEMO_360_PANORAMAS.find((p) => p.id === activePanoId) ?? DEMO_360_PANORAMAS[0]

  const toggleVideo = () => {
    const el = videoRef.current
    if (!el) return
    if (el.paused) {
      setVideoPlaying(true)
      trackMarketingEvent('demo_played', { vertical: 'real-estate', label: 'aerial_approach' })
      void el.play().catch(() => undefined)
    } else {
      el.pause()
      setVideoPlaying(false)
    }
  }

  const playAudio = (code: (typeof AUDIO_TRACKS)[number]['code']) => {
    const el = audioRef.current
    const sample = AUDIO_TRACKS.find((t) => t.code === code) ?? AUDIO_TRACKS[0]
    if (!el) return
    if (audioPlaying && audioLang === code) {
      el.pause()
      setAudioPlaying(false)
      return
    }
    setAudioLang(code)
    el.src = sample.src
    el.currentTime = 0
    trackMarketingEvent('audio_sample_played', { vertical: 'real-estate', label: code })
    void el
      .play()
      .then(() => setAudioPlaying(true))
      .catch(() => setAudioPlaying(false))
  }

  return (
    <VerticalLandingShell
      vertical="real-estate"
      headerCtaLabel="Claim Founding VSP Access"
      leadForm={{
        vertical: 'real-estate',
        defaultTier: 'pro',
        defaultUseCase: 'White-Label Real Estate Video & Immersive Tours',
        heading: 'Bring 1 Active Listing — Launch Your White-Label Real Estate Studio',
        subheading:
          'Reserve your January 2027 Soft Launch Founding VSP slot. Receive priority onboarding, branded client portal setup, and complimentary test-flight Blueprint guidance.',
        companyPlaceholder: 'Pacific Coast Property Media / Sotheby’s Team',
        detailsPlaceholder: 'e.g., 15 listings/mo in Miami — interested in Immersive Tours + Before/After Remodels',
        submitLabel: 'Reserve Founding Real Estate Access',
        accent: 'cyan',
      }}
    >
      <audio
        ref={audioRef}
        preload="none"
        onEnded={() => setAudioPlaying(false)}
        onPause={() => setAudioPlaying(false)}
      />

      {/* Hero: Visual-First Above the Fold */}
      <section className="relative py-10 sm:py-16 px-4 sm:px-6">
        <div className="mx-auto max-w-7xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-cyan-300">
              <Compass className="h-3.5 w-3.5" aria-hidden />
              SceneFlow Immersive Tour™ · For Real Estate Brokers &amp; Media VSPs
            </p>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12]">
              No Fisheye Scans.{' '}
              <span className="bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 bg-clip-text text-transparent">
                Turn 1 Shoot Into Reels, a 4K Walkthrough &amp; an Interactive 360° Tour.
              </span>
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Let buyers toggle <strong className="text-white">Before/After Remodels</strong>,
              preview <strong className="text-white">+Pool / +Guest Casita additions</strong>, and
              listen to <strong className="text-white">EN / ES / JA / TH agent narration</strong>—100%
              white-label under your brand with <strong className="text-emerald-300">0% revenue share</strong>.
            </p>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Link
                href="/tour/demo"
                target="_blank"
                onClick={() =>
                  trackMarketingEvent('tour_opened', {
                    vertical: 'real-estate',
                    label: 'hero_live_tour',
                  })
                }
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/20 hover:opacity-95 transition-opacity"
              >
                <Compass className="h-4 w-4 shrink-0" aria-hidden />
                <span>Experience Live Malibu Tour</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </Link>
              <a
                href="#request-access"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-colors"
              >
                <span>Claim Founding VSP Slot</span>
              </a>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2">
              {[
                { val: '10 → 60m', label: 'Condo to Estate' },
                { val: '80–88%', label: 'VSP Net Margin' },
                { val: '0% Fee', label: 'Rev Share / Views' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2.5 text-center"
                >
                  <div className="text-sm sm:text-base font-extrabold text-cyan-300">{stat.val}</div>
                  <div className="text-[10px] sm:text-[11px] text-slate-400">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-3">
            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black aspect-video shadow-2xl">
              <video
                ref={videoRef}
                src={getDemoMediaUrl('clip-aerial-approach-golden.mp4')}
                poster="/images/property-tours/demo/aerial-coastal-approach.jpg"
                muted
                loop
                playsInline
                preload="metadata"
                onPlay={() => setVideoPlaying(true)}
                onPause={() => setVideoPlaying(false)}
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30" />
              <button
                type="button"
                onClick={toggleVideo}
                aria-label={videoPlaying ? 'Pause aerial tour clip' : 'Play aerial tour clip'}
                className="absolute inset-0 flex items-center justify-center cursor-pointer"
              >
                {!videoPlaying ? (
                  <span className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-cyan-300/70 bg-slate-950/80 text-cyan-300 shadow-xl backdrop-blur-md">
                    <Play className="h-6 w-6 fill-current ms-0.5" aria-hidden />
                  </span>
                ) : (
                  <span className="absolute top-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/75 text-white">
                    <Pause className="h-4 w-4" aria-hidden />
                  </span>
                )}
              </button>
              <div className="pointer-events-none absolute bottom-3 inset-x-3 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-white">742 Oceanfront Terrace · Malibu Demo</span>
                <span className="rounded-md bg-cyan-500/20 border border-cyan-400/40 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                  9 Spaces · 4 Languages
                </span>
              </div>
            </div>

            {/* 1-Tap Multilingual Narration Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/25 bg-slate-900/90 px-3.5 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-200">
                {audioPlaying ? (
                  <Volume2 className="h-4 w-4 text-emerald-400 animate-pulse" aria-hidden />
                ) : (
                  <VolumeX className="h-4 w-4 text-cyan-300" aria-hidden />
                )}
                <span>Hear Native Agent Sync:</span>
              </span>
              <div className="flex items-center gap-1.5">
                {AUDIO_TRACKS.map((track) => {
                  const active = audioPlaying && audioLang === track.code
                  return (
                    <button
                      key={track.code}
                      type="button"
                      onClick={() => playAudio(track.code)}
                      className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : 'border-white/15 bg-slate-950 text-slate-300 hover:border-cyan-400/50 hover:text-white'
                      }`}
                    >
                      {active ? <Pause className="h-3 w-3" aria-hidden /> : <Play className="h-3 w-3 fill-current" aria-hidden />}
                      <span>{track.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { src: '/images/property-tours/demo/kitchen-n-remodel.jpg', tag: 'Before / After' },
                { src: '/images/property-tours/demo/great-room-event-party.jpg', tag: 'Live Events' },
                { src: '/images/property-tours/demo/addition-adu-cabana.jpg', tag: '+ Guest ADU' },
              ].map((still) => (
                <Link
                  key={still.tag}
                  href="/tour/demo"
                  target="_blank"
                  className="relative overflow-hidden rounded-xl border border-white/10 aspect-video bg-slate-900 group"
                >
                  <img
                    src={still.src}
                    alt={still.tag}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                  <span className="absolute bottom-1.5 left-2 text-[10px] font-bold text-cyan-200">
                    {still.tag}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 8K 360° Room Orbiter Showcase */}
      <section
        id="immersive-tour"
        data-testid="real-estate-360-orbiter-section"
        className="border-t border-cyan-500/20 bg-slate-950 py-12 sm:py-16 px-4 sm:px-6"
      >
        <div className="mx-auto max-w-7xl space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-300">
                <Compass className="h-3.5 w-3.5" aria-hidden />
                Interactive WebGL 8K 360° Room Orbiter · No LiDAR Rig Required
              </p>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold text-white">
                Drag to Explore Pixel-Locked 360° Rooms &amp; Remodels
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {DEMO_360_PANORAMAS.map((pano) => {
                const selected = pano.id === activePano.id
                return (
                  <button
                    key={pano.id}
                    type="button"
                    onClick={() => setActivePanoId(pano.id)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                        : 'border-white/15 bg-slate-900 text-slate-300 hover:border-white/30 hover:text-white'
                    }`}
                  >
                    {pano.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-cyan-500/30 bg-black shadow-2xl h-[340px] sm:h-[460px]">
            <Room360Viewer
              panoramaUrl={activePano.url}
              roomName={activePano.label}
              enableWheelZoom={false}
              hintText="Drag to look around 360° · Nano Banana 3 True-Space · Use + / − to zoom"
              className="h-full w-full"
            />
          </div>
        </div>
      </section>

      {/* Proportional Condo -> Estate Sizing + VSP Unit Economics */}
      <section className="border-t border-white/10 bg-slate-900/40 py-12 sm:py-16 px-4 sm:px-6">
        <div className="mx-auto max-w-7xl space-y-8">
          <div className="max-w-3xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300">
              Right-Sized for Every Listing · Not Just $8M Estates
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-white">
              Proportional Credit Cost From a 2-Bedroom Condo to a Coastal Estate
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                title: '2-Bedroom Condo / Townhome',
                meta: '3–4 Spaces · ~10–15 Min · ~20–25% of Estate Cost',
                desc: 'Living/kitchen, primary suite, condo amenities (rooftop, gym, concierge) & walkable neighborhood context. Ideal for $149 Express packages.',
              },
              {
                title: 'Single-Family Suburban Home',
                meta: '5–6 Spaces · ~25–30 Min · ~50% of Estate Cost',
                desc: 'Curb appeal, great room, kitchen remodel concept, backyard entertaining & local school district highlights.',
              },
              {
                title: 'Luxury & International Estate',
                meta: '8–9+ Spaces · 45–60+ Min · Full Showcase',
                desc: 'Aerial approach, Before/After architectural remodels, +ADU/+Pool simulator, live twilight events & EN/ES/JA/TH Agent Sync.',
              },
            ].map((tier) => (
              <div
                key={tier.title}
                className="rounded-2xl border border-white/10 bg-slate-950/80 p-5 space-y-2"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Building2 className="h-4 w-4 text-cyan-400 shrink-0" aria-hidden />
                  <span>{tier.title}</span>
                </div>
                <p className="text-xs font-semibold text-emerald-300">{tier.meta}</p>
                <p className="text-xs leading-relaxed text-slate-300">{tier.desc}</p>
              </div>
            ))}
          </div>

          {/* Transparent VSP Economics + Accuracy Notice */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-5 space-y-2.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
                <Sparkles className="h-4 w-4" aria-hidden />
                White-Label VSP Margin Math (Operator Pro · $149/mo)
              </div>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-200">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden />
                  <span>
                    <strong>Express 4K / Stills+Audio Tour:</strong> ~600 cr (~$6–$9) + 15 min PM →
                    $149 client fee = <strong>~88% net margin</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden />
                  <span>
                    <strong>Full-Motion 4K Interactive Tour:</strong> ~3,400 cr (~$34) + 90 min PM →
                    $599+ client fee = <strong>~80% net margin</strong> (0 cr buyer playback).
                  </span>
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-white/10 bg-slate-950/80 p-5 flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-cyan-400 shrink-0 mt-0.5" aria-hidden />
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                  Architectural Accuracy &amp; Compliance Built In
                </p>
                <p className="text-xs leading-relaxed text-slate-300">
                  Every visualization is grounded in actual listing photos and existing room
                  geometry. Buyers can tap <strong className="text-white">Original (As-Is)</strong>{' '}
                  or <strong className="text-white">Compare Original</strong> at any time to inspect
                  unaltered listing photography—keeping brokers 100% MLS compliant.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </VerticalLandingShell>
  )
}

export default RealEstateVerticalPage

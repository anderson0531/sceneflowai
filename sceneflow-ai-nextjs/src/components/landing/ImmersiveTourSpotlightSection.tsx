'use client'

import React, { useRef, useState } from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import {
  ArrowRight,
  Building2,
  Compass,
  ExternalLink,
  Globe,
  Hammer,
  HeartHandshake,
  PartyPopper,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { MobileDisclosure } from '@/components/landing/MobileDisclosure'
import { Room360Viewer } from '@/components/property-tours/Room360Viewer'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'
import { getDemoMediaUrl } from '@/lib/propertyTours/demoMediaUrls'

const DEMO_360_PANORAMAS = [
  {
    id: 'great-room',
    label: 'Oceanfront Great Room',
    shortLabel: 'Great Room 360°',
    url: getDemoMediaUrl('pano-great-room-coastal-360.webp'),
    thumb: '/images/property-tours/demo/great-room-n-coastal.jpg',
  },
  {
    id: 'kitchen',
    label: "Chef's Kitchen Remodel",
    shortLabel: "Chef's Kitchen 360°",
    url: getDemoMediaUrl('pano-kitchen-remodel-360.webp'),
    thumb: '/images/property-tours/demo/kitchen-n-remodel.jpg',
  },
] as const

const TOUR_AUDIO_SAMPLES = [
  { code: 'en', label: 'EN', src: getDemoMediaUrl('narration-neighborhood-en.mp3') },
  { code: 'es', label: 'ES', src: getDemoMediaUrl('narration-neighborhood-es.mp3') },
  { code: 'ja', label: 'JA', src: getDemoMediaUrl('narration-neighborhood-ja.mp3') },
  { code: 'th', label: 'TH', src: getDemoMediaUrl('narration-neighborhood-th.mp3') },
] as const

const PILLARS = [
  {
    icon: Compass,
    title: '8K 360° Room Panoramas & 3D Depth Views (Nano Banana 3)',
    desc: 'Interactive WebGL 360° equirectangular room orbiters upscaled to 4K/8K, paired with metric depth maps for 3D parallax and cross-angle N/E/S/W grounding — no LiDAR rig required.',
    accent: 'text-cyan-400',
  },
  {
    icon: Sparkles,
    title: 'Pixel-Locked Mask Staging, Redesigns & Additions',
    desc: 'Swap furniture, cabinetry, or finishes using Nano Banana 3 hard-mask editing while locking walls, windows, and 360° seams untouched — with Before/After Compare and structural add-ons (+Wine Bar, +Pool, +ADU).',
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
  const locale = useLocale()
  const [showcaseMode, setShowcaseMode] = useState<'360' | 'aerial'>('360')
  const [activePanoId, setActivePanoId] =
    useState<(typeof DEMO_360_PANORAMAS)[number]['id']>('great-room')
  const [previewPlaying, setPreviewPlaying] = useState(false)
  const [audioLang, setAudioLang] = useState<(typeof TOUR_AUDIO_SAMPLES)[number]['code']>('en')
  const [audioPlaying, setAudioPlaying] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const activePano =
    DEMO_360_PANORAMAS.find((p) => p.id === activePanoId) ?? DEMO_360_PANORAMAS[0]

  const activeSample =
    TOUR_AUDIO_SAMPLES.find((s) => s.code === audioLang) ?? TOUR_AUDIO_SAMPLES[0]

  const selectShowcaseMode = (mode: '360' | 'aerial') => {
    if (mode === '360' && videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause()
      setPreviewPlaying(false)
    }
    setShowcaseMode(mode)
  }

  const toggleVideoPreview = () => {
    const vid = videoRef.current
    if (!vid) {
      setPreviewPlaying((prev) => !prev)
      return
    }
    if (vid.paused) {
      setPreviewPlaying(true)
      void vid.play().catch(() => undefined)
    } else {
      vid.pause()
      setPreviewPlaying(false)
    }
  }

  const handlePlayAudioLang = (code: (typeof TOUR_AUDIO_SAMPLES)[number]['code']) => {
    const sample = TOUR_AUDIO_SAMPLES.find((s) => s.code === code) ?? TOUR_AUDIO_SAMPLES[0]
    const el = audioRef.current
    if (!el) return
    if (audioPlaying && audioLang === code) {
      el.pause()
      setAudioPlaying(false)
      return
    }
    setAudioLang(code)
    el.src = sample.src
    el.currentTime = 0
    void el
      .play()
      .then(() => setAudioPlaying(true))
      .catch(() => setAudioPlaying(false))
  }

  return (
    <section
      id="immersive-tour"
      className="relative scroll-mt-24 md:scroll-mt-28 border-t border-white/10 bg-gradient-to-b from-slate-950 via-slate-900/95 to-slate-950 pt-14 pb-14 sm:py-24 px-4 sm:px-6 overflow-x-clip"
    >
      <audio
        ref={audioRef}
        preload="none"
        onEnded={() => setAudioPlaying(false)}
        onPause={() => setAudioPlaying(false)}
      />

      <div className="mx-auto max-w-7xl space-y-6 sm:space-y-10">
        {/* Header Row */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 sm:gap-6">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                <Compass className="h-3.5 w-3.5" />
                Optional Real Estate Add-On · SceneFlow Immersive Tour™
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                Powered by Nano Banana 3 · 8K 360° &amp; 3D Depth
              </span>
            </div>

            <h2 className="text-2xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white">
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

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
            <Link
              href="/tour/demo"
              target="_blank"
              className="inline-flex flex-1 sm:flex-initial min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-teal-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/20 hover:opacity-95 transition-opacity"
            >
              <Compass className="h-4 w-4 shrink-0" />
              <span>Experience Live Tour (/tour/demo)</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
            <Link
              href="/property-tours"
              className="inline-flex flex-1 sm:flex-initial min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-colors"
            >
              <ExternalLink className="h-4 w-4 shrink-0 text-cyan-400" />
              <span>White-Label Tour Studio</span>
            </Link>
          </div>
        </div>

        {/* Visual Showcase + Feature Pillars */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
          {/* Left Visual Mosaic: Interactive 8K 360° Room Orbiter + Aerial Video + EN/ES/JA/TH Agent Audio */}
          <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-white/15 bg-slate-950/90 p-3 sm:p-4 shadow-2xl space-y-3">
            {/* Showcase Mode & 360° Room Switcher Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Immersive Tour showcase mode"
                className="inline-flex items-center rounded-xl border border-white/10 bg-slate-900/90 p-1 gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={showcaseMode === '360'}
                  onClick={() => selectShowcaseMode('360')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                    showcaseMode === '360'
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45 shadow-sm'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  <Compass className="h-3.5 w-3.5 text-cyan-400 shrink-0" aria-hidden />
                  <span>8K 360° Room Panorama</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={showcaseMode === 'aerial'}
                  onClick={() => selectShowcaseMode('aerial')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                    showcaseMode === 'aerial'
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45 shadow-sm'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  <Video className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden />
                  <span>4K Aerial Flythrough</span>
                </button>
              </div>

              {showcaseMode === '360' ? (
                <div className="flex items-center gap-1.5" role="group" aria-label="Select 360 room panorama">
                  {DEMO_360_PANORAMAS.map((pano) => {
                    const isSelected = activePanoId === pano.id
                    return (
                      <button
                        key={pano.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setActivePanoId(pano.id)}
                        className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                            : 'border-white/10 bg-slate-900/70 text-slate-400 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {pano.shortLabel}
                      </button>
                    )
                  })}
                </div>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-slate-900/80 px-2.5 py-1 text-[10px] sm:text-[11px] font-semibold text-slate-300">
                  <Sparkles className="h-3 w-3 text-cyan-400 shrink-0" aria-hidden />
                  <span>Malibu, CA · Golden Hour Flythrough</span>
                </span>
              )}
            </div>

            {showcaseMode === '360' ? (
              <div className="space-y-2">
                <div
                  data-testid="landing-immersive-tour-360-viewer"
                  className="relative overflow-hidden rounded-xl border border-cyan-400/30 aspect-[4/3] sm:aspect-video bg-slate-950 shadow-inner"
                >
                  <Room360Viewer
                    panoramaUrl={activePano.url}
                    roomName={activePano.label}
                    enableWheelZoom={false}
                    hintText="Drag to look around 360° · Nano Banana 3 · Use + / − to zoom"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="min-w-0">
                    <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                      742 Oceanfront Terrace · Malibu, CA · 8K 360° Equirectangular Orbiter
                    </p>
                    <p className="text-xs text-slate-300 leading-snug">
                      Grounded in N/E/S/W listing plates via Nano Banana 3 — zero LiDAR rig required.
                    </p>
                  </div>
                  <Link
                    href="/tour/demo"
                    target="_blank"
                    className="shrink-0 inline-flex items-center gap-1 rounded-full bg-cyan-500 px-3 py-1.5 text-[11px] sm:text-xs font-bold text-slate-950 hover:bg-cyan-400 transition-colors"
                  >
                    <span>Open Full Tour</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ) : (
              <div className="group relative block overflow-hidden rounded-xl border border-white/10 aspect-[4/3] sm:aspect-video bg-black">
                <video
                  ref={videoRef}
                  src={getDemoMediaUrl('clip-aerial-approach-golden.mp4')}
                  poster="/images/property-tours/demo/aerial-coastal-approach.jpg"
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  onPlay={() => setPreviewPlaying(true)}
                  onPause={() => setPreviewPlaying(false)}
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/35" />
                <div className="absolute inset-0 flex flex-col justify-between p-3 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/20 bg-black/75 px-2.5 py-1 text-[10px] sm:text-[11px] font-semibold text-white backdrop-blur-md">
                      <Sparkles className="h-3 w-3 shrink-0 text-cyan-400" />
                      <span className="truncate">Live Portal · 9 Spaces · 27 Deep-Dives · EN / ES / JA / TH</span>
                    </div>
                    <button
                      type="button"
                      onClick={toggleVideoPreview}
                      title={previewPlaying ? 'Pause aerial flythrough preview' : 'Play aerial flythrough preview'}
                      aria-label={previewPlaying ? 'Pause aerial flythrough preview' : 'Play aerial flythrough preview'}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cyan-400/50 bg-black/75 text-cyan-300 backdrop-blur-md hover:bg-cyan-500/20 cursor-pointer"
                    >
                      {previewPlaying ? (
                        <Pause className="h-4 w-4" aria-hidden />
                      ) : (
                        <Play className="h-4 w-4 fill-current ms-0.5" aria-hidden />
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                        742 Oceanfront Terrace · Malibu, CA
                      </p>
                      <p className="text-xs sm:text-base font-bold text-white leading-snug">
                        Explore 8K 360°, N/E/S/W, Compare Remodels, Events &amp; Additions
                      </p>
                    </div>
                    <Link
                      href="/tour/demo"
                      target="_blank"
                      className="shrink-0 inline-flex items-center gap-1 rounded-full bg-cyan-500 px-3 py-1.5 text-[11px] sm:text-xs font-bold text-slate-950 hover:bg-cyan-400 transition-colors"
                    >
                      <span>Open Player</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* 1-Tap Native Agent Narration Audio Sample Bar (EN / ES / JA / TH) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/20 bg-slate-900/85 px-3 py-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-200">
                {audioPlaying ? (
                  <Volume2 className="h-3.5 w-3.5 text-emerald-400 animate-pulse" aria-hidden />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-cyan-300" aria-hidden />
                )}
                <span>
                  {audioPlaying
                    ? `Playing ${activeSample.label} Agent Narration…`
                    : 'Hear Agent Narration Sample:'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {TOUR_AUDIO_SAMPLES.map((sample) => {
                  const isActive = audioPlaying && audioLang === sample.code
                  return (
                    <button
                      key={sample.code}
                      type="button"
                      title={`Play ${sample.label} agent narration sample`}
                      aria-pressed={isActive}
                      onClick={() => handlePlayAudioLang(sample.code)}
                      className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                        isActive
                          ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                          : 'border-white/15 bg-slate-950/80 text-slate-300 hover:border-cyan-400/50 hover:text-white'
                      }`}
                    >
                      {isActive ? <Pause className="h-2.5 w-2.5" aria-hidden /> : <Play className="h-2.5 w-2.5 fill-current" aria-hidden />}
                      <span>{sample.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 4 Mini Mode Previews (swipeable strip on narrow mobile, 4-col grid on sm+) */}
            <div className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-4 sm:overflow-visible sm:pb-0">
              <button
                type="button"
                onClick={() => {
                  selectShowcaseMode('360')
                  setActivePanoId((prev) => (prev === 'great-room' ? 'kitchen' : 'great-room'))
                }}
                className={`group relative w-[64%] shrink-0 sm:w-auto overflow-hidden rounded-lg border aspect-video bg-slate-900 text-left cursor-pointer transition-all ${
                  showcaseMode === '360'
                    ? 'border-cyan-400/80 ring-1 ring-cyan-400/40'
                    : 'border-white/10 hover:border-cyan-400/40'
                }`}
              >
                <img
                  src={activePano.thumb}
                  alt="8K 360° Room Panorama"
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                <div className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 rounded-full bg-cyan-500/90 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-slate-950">
                  <Compass className="h-2.5 w-2.5" aria-hidden />
                  <span>Live</span>
                </div>
                <div className="absolute bottom-1.5 left-2 right-2">
                  <span className="block text-[9px] font-bold uppercase tracking-wider text-cyan-300">
                    8K 360° Orbiter
                  </span>
                  <span className="block truncate text-[11px] font-semibold text-white">
                    Switch 360° Room
                  </span>
                </div>
              </button>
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
                  href="/tour/demo"
                  target="_blank"
                  className="group relative w-[64%] shrink-0 sm:w-auto overflow-hidden rounded-lg border border-white/10 aspect-video bg-slate-900"
                >
                  <img
                    src={card.src}
                    alt={card.label}
                    loading="lazy"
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

          {/* Right Feature Pillars + Offering Stack (Collapsed on mobile into high-signal MobileDisclosure; always visible on md+) */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4">
            <MobileDisclosure
              title="What’s Included: 3-Part Package & 4 Interactive Modes"
              subtitle="Promo Reels + Master Walkthrough + Optional 360° Tour · Redesigns · Events · Agent Sync"
              badge="4 Modes"
              icon={<Sparkles className="h-4 w-4 text-cyan-300" aria-hidden />}
              locale={locale}
              accent="cyan"
              testId="immersive-tour-package-disclosure"
            >
              <div className="flex flex-col gap-3">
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
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">
                        {localizeUsdText(desc, locale)}
                      </p>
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
                    monthly VSP subscription &amp; white-label hosting tier (active listing slots)
                    plus Vertex AI / AI Gateway production credits — with zero marginal AI playback
                    cost. VSPs set their own downstream brokerage packages and client pricing
                    independently.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-300">
                    <span className="inline-flex items-center gap-1">
                      <Compass className="h-3.5 w-3.5 text-cyan-400" />
                      8K 360° Room Panoramas
                    </span>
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
            </MobileDisclosure>
          </div>
        </div>

        {/* Always-Visible Mobile Hook Banner: "10 Min Condo -> 60 Min Estate" so everyday realtors never miss proportional pricing */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/25 px-3.5 py-2.5 md:hidden">
          <div className="text-xs text-slate-200">
            <strong className="text-emerald-200">
              {localizeUsdText('Not just $8M estates:', locale)}
            </strong>{' '}
            scales proportionally from a <strong className="text-white">2-BR Condo (~10–15 min)</strong> to a 60-min estate.
          </div>
          <span className="rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
            10 Min Condo → 60 Min Estate
          </span>
        </div>

        {/* Offering Stack + Proportional Scope Tiers (Collapsed on mobile into MobileDisclosure #2; full grid on md+) */}
        <MobileDisclosure
          title="Right-Sized Pricing: 2-BR Condo (10 Min) → Luxury Estate (60 Min)"
          subtitle="Proportional credit cost · Plus complete 3-part Promo + Master + Tour bundle stack"
          badge="3 Tiers"
          icon={<Building2 className="h-4 w-4 text-emerald-300" aria-hidden />}
          locale={locale}
          accent="emerald"
          testId="immersive-tour-sizing-disclosure"
        >
          <div className="space-y-5">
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
                    Interactive 8K 360° &amp; 3D depth buyer microsite with pixel-locked masked staging, Before/After Remodels, Live Events, Additions &amp; EN/ES/JA/TH Agent Sync.
                  </p>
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
                    {localizeUsdText(
                      'Our demo features an $8.45M Malibu estate to showcase full range — yet SceneFlow automation makes',
                      locale
                    )}{' '}
                    <strong className="text-white">SceneFlow Immersive Tour™</strong>{' '}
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
                      '8K 360° room panoramas for living & kitchen, primary suite, condo building amenities (rooftop pool, gym, concierge) & walkable neighborhood/transit.',
                    border: 'border-emerald-400/35 bg-emerald-500/[0.06]',
                    badge: 'text-emerald-300',
                  },
                  {
                    tier: 'Single-Family Suburban Home',
                    scope: '5–6 Spaces · ~25–30 Min',
                    costHint: 'Proportional (~50% of full estate)',
                    detail:
                      'Curb appeal, 8K 360° great room & kitchen remodel concept, primary bedroom, backyard patio, plus local schools & parks.',
                    border: 'border-cyan-400/30 bg-cyan-500/[0.05]',
                    badge: 'text-cyan-300',
                  },
                  {
                    tier: 'Luxury / Architectural Estate',
                    scope: '8–9+ Spaces · 45–60+ Min',
                    costHint: 'Full Multi-Space Showcase',
                    detail:
                      'Aerial approach, full 8K 360° room suite, Before/After remodels, ADU/pool additions, live events & EN/ES/JA/TH Agent Sync.',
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
          </div>
        </MobileDisclosure>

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

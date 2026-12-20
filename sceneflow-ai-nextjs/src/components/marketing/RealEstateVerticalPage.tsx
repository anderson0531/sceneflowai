'use client'

import React, { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  BarChart3,
  Camera,
  Columns2,
  Compass,
  Film,
  Globe,
  Layers,
  Map,
  MapPin,
  MessageSquare,
  Palette,
  Pause,
  Play,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react'
import { VerticalLandingShell } from '@/components/marketing/VerticalLandingShell'
import { Room360Viewer } from '@/components/property-tours/Room360Viewer'
import { TourPricingCalculator } from '@/components/property-tours/TourPricingCalculator'
import { trackMarketingEvent } from '@/lib/marketing/attribution'
import { getDemoMediaUrl } from '@/lib/propertyTours/demoMediaUrls'
import { CONDO_SHOWCASE_MANIFEST } from '@/lib/propertyTours/condoMediaManifest'
import { FLAGSHIP_SHOWCASE_MANIFEST } from '@/lib/propertyTours/flagshipMediaManifest'
import { GLOBAL_PORTAL_COMPATIBILITY_MATRIX } from '@/lib/propertyTours/hostingPolicy'
import type { CompassDirection } from '@/lib/propertyTours/types'

const SOURCE_PHOTO_META: ReadonlyArray<{ dir: CompassDirection; label: string }> = [
  { dir: 'N', label: '0° Front' },
  { dir: 'E', label: '+90° Right' },
  { dir: 'S', label: '180° Rear' },
  { dir: 'W', label: '-90° Left' },
]

export function RealEstateVerticalPage() {
  const condoRooms = useMemo(() => Object.values(CONDO_SHOWCASE_MANIFEST.rooms), [])
  const flagshipRooms = useMemo(() => Object.values(FLAGSHIP_SHOWCASE_MANIFEST.rooms), [])

  const [showcaseMode, setShowcaseMode] = useState<'condo' | 'flagship'>(
    () => (condoRooms.length > 0 ? 'condo' : 'flagship')
  )
  const activeShowcaseRooms = showcaseMode === 'condo' && condoRooms.length > 0 ? condoRooms : flagshipRooms
  const fallbackRoom = activeShowcaseRooms[0] ?? flagshipRooms[0]

  const [videoPlaying, setVideoPlaying] = useState(false)
  const [activeRoomId, setActiveRoomId] = useState<string>(fallbackRoom?.id ?? 'condo-living')
  const [selectedStyleByRoom, setSelectedStyleByRoom] = useState<Record<string, string>>({})
  const [compareActive, setCompareActive] = useState(false)
  const [audioLang, setAudioLang] = useState<'en' | 'es' | 'ja' | 'th'>('en')
  const [audioPlaying, setAudioPlaying] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const activeRoom = useMemo(
    () => activeShowcaseRooms.find((r) => r.id === activeRoomId) ?? fallbackRoom,
    [activeShowcaseRooms, activeRoomId, fallbackRoom]
  )

  const switchShowcaseProperty = (mode: 'condo' | 'flagship') => {
    setShowcaseMode(mode)
    setCompareActive(false)
    const nextList = mode === 'condo' && condoRooms.length > 0 ? condoRooms : flagshipRooms
    if (nextList[0]) setActiveRoomId(nextList[0].id)
    trackMarketingEvent('demo_played', {
      vertical: 'real-estate',
      label: `switch_360_showcase_${mode}`,
    })
  }

  const activeDecorLayers = activeRoom?.decorLayers ?? []
  const selectedStyle = selectedStyleByRoom[activeRoom?.id ?? ''] ?? 'as_is'
  const activeLayer =
    activeDecorLayers.find((l) => l.style === selectedStyle) ?? activeDecorLayers[0]

  const activePanoramaUrl =
    activeLayer?.panoramaUrl ||
    activeRoom?.asIsMasterUrl ||
    getDemoMediaUrl('pano-great-room-coastal-360.webp')
  const activeAsIsUrl =
    activeRoom?.asIsMasterUrl || getDemoMediaUrl('pano-great-room-coastal-360.webp')
  const isShowingModified = Boolean(activeLayer && activeLayer.style !== 'as_is')
  const effectiveCompareActive = compareActive && isShowingModified

  const audioTracks = useMemo(() => {
    const livingAudio = FLAGSHIP_SHOWCASE_MANIFEST.rooms['flagship-living']?.narrationAudio
    return [
      {
        code: 'en' as const,
        label: 'EN',
        src: livingAudio?.en || getDemoMediaUrl('narration-neighborhood-en.mp3'),
      },
      {
        code: 'es' as const,
        label: 'ES',
        src: livingAudio?.es || getDemoMediaUrl('narration-neighborhood-es.mp3'),
      },
      {
        code: 'ja' as const,
        label: 'JA',
        src: livingAudio?.ja || getDemoMediaUrl('narration-neighborhood-ja.mp3'),
      },
      {
        code: 'th' as const,
        label: 'TH',
        src: livingAudio?.th || getDemoMediaUrl('narration-neighborhood-th.mp3'),
      },
    ]
  }, [])

  const selectDecorLayer = (style: string) => {
    if (!activeRoom) return
    setSelectedStyleByRoom((prev) => ({ ...prev, [activeRoom.id]: style }))
    if (style === 'as_is') {
      setCompareActive(false)
    }
    trackMarketingEvent('demo_played', {
      vertical: 'real-estate',
      label: `flagship_360_${activeRoom.id}_${style}`,
    })
  }

  const selectRoom = (roomId: string) => {
    setActiveRoomId(roomId)
    setCompareActive(false)
  }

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

  const playAudio = (code: 'en' | 'es' | 'ja' | 'th') => {
    const el = audioRef.current
    const sample = audioTracks.find((t) => t.code === code) ?? audioTracks[0]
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

  const livingPhotoN =
    FLAGSHIP_SHOWCASE_MANIFEST.rooms['flagship-living']?.sourcePhotos?.N ||
    '/images/property-tours/demo/great-room-n-original.jpg'
  const kitchenPhotoN =
    FLAGSHIP_SHOWCASE_MANIFEST.rooms['flagship-kitchen']?.sourcePhotos?.N ||
    '/images/property-tours/demo/kitchen-n-remodel.jpg'
  const primaryPhotoN =
    FLAGSHIP_SHOWCASE_MANIFEST.rooms['flagship-primary-suite']?.sourcePhotos?.N ||
    '/images/property-tours/demo/primary-suite-ocean.jpg'

  return (
    <VerticalLandingShell
      vertical="real-estate"
      headerCtaLabel="Claim Founding VSP Access"
      leadForm={{
        vertical: 'real-estate',
        defaultTier: 'pro',
        defaultUseCase: 'White-Label Real Estate Video & True-Space 360° Tours',
        heading: 'Bring 1 Active Listing — Launch Your White-Label Real Estate Studio',
        subheading:
          'Reserve your January 2027 Soft Launch Founding VSP slot. Receive priority onboarding, branded client portal setup, and complimentary test-flight Blueprint guidance.',
        companyPlaceholder: 'Pacific Coast Property Media / Sotheby’s Team',
        detailsPlaceholder:
          'e.g., 15 listings/mo in Miami — interested in True-Space 360° Tours + Virtual Declutter & Staging',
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
              True-Space 360° · Powered by Nano Banana 3 · MLS &amp; AB 723 Ready
            </p>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12]">
              4 Room Photos. Zero LiDAR Rig.{' '}
              <span className="bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 bg-clip-text text-transparent">
                Pixel-Locked 360° Rooms &amp; Live Decor Switching.
              </span>
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Even when agents shoot <strong className="text-white">unprepped, cluttered rooms</strong>,
              4 raw smartphone photos become a <strong className="text-white">zero-seam 360° room</strong>{' '}
              with <strong className="text-white">Virtual Declutter &amp; Decor</strong>, active{' '}
              <strong className="text-white">Living Experience motion vignettes</strong> (family, parties,
              private enjoyment), <strong className="text-white">deep-dive &amp; community features</strong>,
              and a Blueprint → Production <strong className="text-white">15-minute multilingual social video</strong>{' '}
              — 100% white-label with <strong className="text-emerald-300">0% revenue share</strong>.
            </p>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Link
                href="/tour/condo"
                target="_blank"
                onClick={() =>
                  trackMarketingEvent('tour_opened', {
                    vertical: 'real-estate',
                    label: 'hero_condo_185k_true_space_360',
                  })
                }
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:opacity-95 transition-opacity"
              >
                <Compass className="h-4 w-4 shrink-0" aria-hidden />
                <span>Explore $185K Condo (360° + Living Motion)</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </Link>
              <Link
                href="/tour/flagship"
                target="_blank"
                onClick={() =>
                  trackMarketingEvent('tour_opened', {
                    vertical: 'real-estate',
                    label: 'hero_flagship_true_space_360',
                  })
                }
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-5 py-3 text-sm font-semibold text-cyan-100 hover:bg-cyan-500/20 transition-colors"
              >
                <Layers className="h-4 w-4 text-cyan-300 shrink-0" aria-hidden />
                <span>Explore $2.45M Residence (Full Stack)</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                Opens on Verified As-Is Reality · 1-Click MLS Unbranded (?unbranded=1) · 11 Global Languages (incl. Arabic RTL)
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2">
              {[
                { val: '4 Photos', label: 'To Seamless 4K 360°' },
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
                poster={livingPhotoN}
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
                aria-label={videoPlaying ? 'Pause property tour clip' : 'Play property tour clip'}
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
                <span className="font-semibold text-white">
                  2840 Willow Creek Terrace · Santa Barbara Flagship
                </span>
                <span className="rounded-md bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                  4 True-Space 360° Rooms · 11 Global Languages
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
                <span>Hear Flagship Studio Narration:</span>
              </span>
              <div className="flex items-center gap-1.5">
                {audioTracks.map((track) => {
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
                      {active ? (
                        <Pause className="h-3 w-3" aria-hidden />
                      ) : (
                        <Play className="h-3 w-3 fill-current" aria-hidden />
                      )}
                      <span>{track.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { src: livingPhotoN, tag: '4-Photo → 360° As-Is', href: '/tour/flagship?room=flagship-living' },
                { src: kitchenPhotoN, tag: 'Virtual Declutter', href: '/tour/flagship?room=flagship-kitchen' },
                { src: primaryPhotoN, tag: 'Live 360° Staging', href: '/tour/flagship?room=flagship-primary-suite' },
              ].map((still) => (
                <Link
                  key={still.tag}
                  href={still.href}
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

      {/* Interactive True-Space 360° Room Orbiter & Live Decor Switcher */}
      <section
        id="immersive-tour"
        data-testid="real-estate-360-orbiter-section"
        className="border-t border-cyan-500/20 bg-slate-950 py-12 sm:py-16 px-4 sm:px-6"
      >
        <div className="mx-auto max-w-7xl space-y-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <button
                  type="button"
                  data-testid="showcase-toggle-condo"
                  onClick={() => switchShowcaseProperty('condo')}
                  className={`rounded-full border px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                    showcaseMode === 'condo'
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/15 bg-slate-900 text-slate-300 hover:text-white'
                  }`}
                >
                  $185K 2BR Condo · ~$5.20 Compute
                </button>
                <button
                  type="button"
                  data-testid="showcase-toggle-flagship"
                  onClick={() => switchShowcaseProperty('flagship')}
                  className={`rounded-full border px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                    showcaseMode === 'flagship'
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-white/15 bg-slate-900 text-slate-300 hover:text-white'
                  }`}
                >
                  $2.45M Santa Barbara Residence
                </button>
              </div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                {showcaseMode === 'condo'
                  ? '412 Maple Grove Ave #304 (Columbus, OH) · $185K 4-Room Condo True-Space 360°'
                  : '2840 Willow Creek Terrace · Flagship Real-Location True-Space 360° Showcase'}
              </p>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold text-white">
                Drag 360° &amp; Switch Decor Live — Architecture Stays 100% Pixel-Locked
              </h2>
              <p className="mt-1.5 text-xs sm:text-sm text-slate-400">
                Starts on the verified As-Is 360° capture reconstructed from 4 clockwise eye-level
                room photos. Click any style below for a GPU crossfade or toggle the live 360°
                Before/After curtain.
              </p>
            </div>

            {/* Room Switcher across active showcase rooms */}
            <div className="flex flex-wrap items-center gap-2">
              {activeShowcaseRooms.map((room) => {
                const selected = room.id === activeRoom?.id
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => selectRoom(room.id)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'border-cyan-400/80 bg-cyan-500/20 text-cyan-100'
                        : 'border-white/15 bg-slate-900 text-slate-300 hover:border-white/30 hover:text-white'
                    }`}
                  >
                    {room.name}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Live 360° Decor Switcher + Before/After Split Curtain Toolbar */}
          <div
            data-testid="real-estate-flagship-decor-bar"
            className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-slate-900/80 px-3.5 py-2.5"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 pr-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Layers className="h-3.5 w-3.5 text-cyan-400" aria-hidden />
                360° Decor:
              </span>
              {activeDecorLayers.map((layer) => {
                const isSelected = layer.style === (activeLayer?.style ?? 'as_is')
                const isAsIs = layer.style === 'as_is'
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => selectDecorLayer(layer.style)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? isAsIs
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                          : 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                        : 'border-white/10 bg-slate-950/70 text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {layer.label}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-2">
              {isShowingModified && (
                <button
                  type="button"
                  data-testid="real-estate-flagship-compare-btn"
                  onClick={() => setCompareActive((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    effectiveCompareActive
                      ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                      : 'border-white/15 bg-slate-950 text-slate-200 hover:border-cyan-400/60'
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" aria-hidden />
                  <span>{effectiveCompareActive ? 'Exit 360° Compare' : 'Compare As-Is Curtain'}</span>
                </button>
              )}
              <Link
                href={
                  showcaseMode === 'condo'
                    ? `/tour/condo?room=${encodeURIComponent(activeRoom?.id ?? 'condo-living')}`
                    : `/tour/flagship?room=${encodeURIComponent(activeRoom?.id ?? 'flagship-living')}`
                }
                target="_blank"
                onClick={() =>
                  trackMarketingEvent('tour_opened', {
                    vertical: 'real-estate',
                    label: `orbiter_open_full_${showcaseMode}`,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-300 transition-colors"
              >
                <span>
                  {showcaseMode === 'condo' ? 'Open Full $185K Condo Tour' : 'Open Full 4-Room Tour'}
                </span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-cyan-500/30 bg-black shadow-2xl h-[400px] sm:h-[540px] lg:h-[600px]">
            <Room360Viewer
              panoramaUrl={activePanoramaUrl}
              comparePanoramaUrl={isShowingModified ? activeAsIsUrl : null}
              compareMode={effectiveCompareActive}
              compareLeftLabel="Real Capture (As-Is)"
              compareRightLabel={activeLayer?.label || 'Virtual Staging'}
              preloadUrls={activeDecorLayers.map((l) => l.panoramaUrl)}
              roomName={`${activeRoom?.name ?? 'Great Room & Hearth'} · ${activeLayer?.label ?? 'Real Room (As-Is)'}`}
              enableWheelZoom={false}
              hintText="Drag 360° · Switch decor above for GPU crossfade · Architecture locked 1:1 to 4 source photos"
              className="h-full w-full"
            />
          </div>

          {/* 4 Source Photos Provenance Strip (AB 723 / MLS Reality Anchor) */}
          {activeRoom?.sourcePhotos && (
            <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                  <Camera className="h-3.5 w-3.5 text-emerald-400" aria-hidden />
                  <span>
                    The 4 Clockwise Source Photos That Built{' '}
                    <strong className="text-white">{activeRoom.name}</strong> (Zero LiDAR · Zero
                    Invented Geometry)
                  </span>
                </span>
                <span className="text-[11px] text-emerald-300 font-medium">
                  {activeLayer?.disclosureLabel || 'Verified Real Capture · Unaltered Property Geometry'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {SOURCE_PHOTO_META.map(({ dir, label }) => {
                  const src = activeRoom.sourcePhotos[dir]
                  if (!src) return null
                  return (
                    <div
                      key={dir}
                      className="relative overflow-hidden rounded-xl border border-white/10 aspect-[4/3] bg-slate-950"
                    >
                      <img
                        src={src}
                        alt={`${activeRoom.name} source capture ${label}`}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2.5 py-1.5 flex items-center justify-between text-[10px]">
                        <span className="font-bold text-white">{label}</span>
                        <span className="text-emerald-300 font-semibold">Unedited</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Complete 10-Capability Global AI Real Estate Suite */}
      <section
        id="global-ai-capabilities"
        data-testid="real-estate-10-feature-suite"
        className="border-t border-white/10 bg-slate-950/90 py-12 sm:py-16 px-4 sm:px-6"
      >
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                10 Production AI Capabilities · One White-Label Studio
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-white">
                Replace 5 Separate Real Estate Vendors With One AI Pipeline
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                From raw smartphone cleanup and pixel-locked 360° reconstruction to 11-language audio,
                grounded 24/7 AI concierge, 9:16 social reels, and buyer-intent seller analytics —
                built so local Video Service Providers can command $299–$2,499 per listing at 80%+ margin.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/tour/condo?unbranded=1"
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/20"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                <span>Test ?unbranded=1 MLS Mode</span>
              </Link>
              <Link
                href="/tour/flagship?lang=ar"
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/20"
              >
                <Globe className="h-3.5 w-3.5" aria-hidden />
                <span>Test Arabic RTL (AED)</span>
              </Link>
              <Link
                href="/property-tours"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/15"
              >
                <span>Open Interactive Sandbox</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            {[
              {
                icon: ShieldCheck,
                tier: 'MLS Ready',
                title: '1-Click MLS Unbranded Mode',
                body: 'Auto-generates dual links: ?unbranded=1 strips logos, agent phone & lead forms for clean MLS → Zillow / Realtor.com / Redfin syndication.',
              },
              {
                icon: Wand2,
                tier: 'Nano Banana 3',
                title: 'AI Auto-Prep Raw Photos',
                body: '1-click Auto-HDR, Blue Sky, Day-to-Dusk Twilight & 2D Declutter — exported straight into your AB 723 Compliance ZIP alongside unaltered originals.',
              },
              {
                icon: Film,
                tier: 'Veo 3.1 I2V',
                title: '1-Click Living Motion Clips',
                body: 'Turn any 360° room into an 8-second photorealistic lifestyle loop (Family Gathering, Sunset Cocktails, Private Dinner, Morning Coffee).',
              },
              {
                icon: Map,
                tier: 'Synced Minimap',
                title: 'Interactive 2D Floor Plan',
                body: 'Clickable schematic floor plan synced live with 360° room jumps, sq ft / m² dimensions, and doorway pathways — zero LiDAR scanner required.',
              },
              {
                icon: MessageSquare,
                tier: 'Zero Hallucination',
                title: '24/7 AI Property Concierge',
                body: 'Grounded strictly in verified listing specs, HOA, taxes, rooms & neighborhood facts with inline citations in the buyer’s native language.',
              },
              {
                icon: Smartphone,
                tier: '0 Extra API Cost',
                title: '9:16 Social Reel Factory',
                body: 'Export vertical 9:16 WebM reels + .srt captions + localized TikTok, IG Reels & YouTube Shorts copy directly in the browser.',
              },
              {
                icon: BarChart3,
                tier: 'Seller Proof',
                title: 'Buyer-Intent Analytics',
                body: 'Track top-viewed rooms, decor preferences, buyer languages, concierge questions, and copy a 1-click Weekly Seller Activity Report.',
              },
              {
                icon: Globe,
                tier: '11 Languages + RTL',
                title: 'Global Buyer Localization',
                body: 'EN · ES · JA · TH · ZH · AR (Full RTL) · FR · DE · KO · PT · RU with Chirp 3 HD voices, native currencies (USD/EUR/AED/CNY/JPY/THB) & m².',
              },
              {
                icon: MapPin,
                tier: 'Location Intel',
                title: 'Neighborhood Intelligence',
                body: 'Auto-enriched Walk/Transit/Schools scores, verified dining, parks, commuter hubs & lifestyle pitch cards for out-of-market relocators.',
              },
              {
                icon: Palette,
                tier: 'High-Intent Leads',
                title: 'Buyer “Design My Room”',
                body: 'Lead-gated interactive staging where buyers restyle the active room, receive an instant budget estimate, and drop verified contact details.',
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-white/10 bg-slate-900/75 p-4 flex flex-col gap-2 hover:border-cyan-400/40 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-400/25">
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="rounded-full border border-white/10 bg-slate-950 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      {item.tier}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-white leading-snug">{item.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.body}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Global Portal & MLS Compatibility Matrix */}
      <section
        id="global-portal-compatibility"
        data-testid="global-portal-compatibility-matrix"
        className="border-t border-white/10 bg-slate-900/50 py-12 sm:py-16 px-4 sm:px-6"
      >
        <div className="mx-auto max-w-7xl space-y-5">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300">
              <Globe className="h-3.5 w-3.5" aria-hidden />
              Zillow · US/CA MLS · Rightmove · PropertyGuru · realestate.com.au · Global Social
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-white">
              Built for Every Global Listing Portal — With Dual Unbranded + Branded Links
            </h2>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Every SceneFlow tour automatically outputs an <strong className="text-emerald-300">Unbranded MLS URL (?unbranded=1)</strong>{' '}
              for strict MLS → Zillow / Realtor.com / Redfin syndication alongside a{' '}
              <strong className="text-cyan-300">Branded White-Label URL</strong> with 24/7 AI Concierge and Lead Capture for YouTube, WhatsApp, LINE, and brokerage websites.
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/85">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-slate-900/80 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">Platform &amp; Region</th>
                  <th className="py-3 px-4">360° Interactive Tour</th>
                  <th className="py-3 px-4">15-Min Video &amp; 9:16 Reels</th>
                  <th className="py-3 px-4">Recommended Link</th>
                  <th className="py-3 px-4">Syndication &amp; Distribution Playbook</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {GLOBAL_PORTAL_COMPATIBILITY_MATRIX.map((row) => (
                  <tr key={row.platform} className="align-top hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <div className="font-bold text-white">{row.platform}</div>
                      <div className="text-[11px] text-slate-400">{row.region}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-200 font-medium">{row.tour360Badge}</td>
                    <td className="py-3 px-4 text-slate-300">{row.video15MinBadge}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          row.recommendedLinkMode === 'unbranded'
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/35'
                            : 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                        }`}
                      >
                        {row.recommendedLinkMode === 'unbranded'
                          ? 'Unbranded (?unbranded=1)'
                          : 'Branded White-Label'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-400 leading-relaxed max-w-md">
                      {row.notes}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Interactive Modular Tour Pricing Calculator ($150K Condo -> $10M Estate) */}
      <section
        id="tour-pricing-calculator"
        className="border-t border-white/10 bg-slate-900/40 py-12 sm:py-16 px-4 sm:px-6"
      >
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="max-w-3xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300">
              Accessible for Every Seller · $150K Condo to $10M Estate
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-white">
              Priced by Rooms, Deep Dives &amp; Languages — Not a Luxury Camera Crew
            </h2>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Because True-Space 360° is image-first rather than heavy multi-clip video, a 4-room
              condo tour starts around <strong className="text-white">$5 in compute</strong>—making
              360° interactive tours accessible for every listing, while scaling cleanly with
              feature deep-dives, multilingual audio, and cloned agent walkthroughs for $10M estates.
            </p>
          </div>

          <TourPricingCalculator
            variant="marketing"
            defaultPresetId="condo_starter"
            primaryCtaHref="/dashboard/property-tours/intake"
            primaryCtaLabel="Start Automated 360° Intake"
            secondaryCtaHref="/tour/flagship"
            secondaryCtaLabel="Open Flagship 360° Tour"
            onPrimaryCtaClick={(q) =>
              trackMarketingEvent('tour_opened', {
                vertical: 'real-estate',
                label: `pricing_calc_${q.config.roomCount}rm_${q.totalCredits}cr`,
              })
            }
          />
        </div>
      </section>
    </VerticalLandingShell>
  )
}

export default RealEstateVerticalPage

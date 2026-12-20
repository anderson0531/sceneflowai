'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  ExternalLink,
  Film,
  Globe,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Send,
  SkipForward,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react'
import {
  WORKFLOW_DECK_UI_STRINGS,
  WORKFLOW_PRESENTATION_SLIDES,
  getOptionalWorkflowSlideAudioUrl,
  getWorkflowCurrencyForLang,
  getWorkflowSlideImageUrl,
} from '@/lib/propertyTours/workflowPresentationData'
import { PROPERTY_LANGUAGE_PRESETS, type PropertyLanguageCode } from '@/lib/propertyTours/types'

export interface RealEstateWorkflowPresentationProps {
  initialLanguage?: PropertyLanguageCode
}

export function RealEstateWorkflowPresentation({
  initialLanguage = 'en',
}: RealEstateWorkflowPresentationProps) {
  const [lang, setLang] = useState<PropertyLanguageCode>(initialLanguage)
  const [slideIdx, setSlideIdx] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [autoAdvance, setAutoAdvance] = useState(true)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [audioDurationSec, setAudioDurationSec] = useState<number | null>(null)
  const [lightboxOpen, setLightboxOpen] = useState(false)

  // Control Group Feedback form state (reuses /api/showcase/inquiry with zero DB schema changes)
  const [fbName, setFbName] = useState('')
  const [fbEmail, setFbEmail] = useState('')
  const [fbMarket, setFbMarket] = useState('2-Bedroom Condos & Everyday Residential')
  const [fbNotes, setFbNotes] = useState('')
  const [fbSubmitting, setFbSubmitting] = useState(false)
  const [fbSubmitted, setFbSubmitted] = useState(false)
  const [fbError, setFbError] = useState<string | null>(null)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const silentTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const ui = WORKFLOW_DECK_UI_STRINGS[lang] ?? WORKFLOW_DECK_UI_STRINGS.en
  const currency = useMemo(() => getWorkflowCurrencyForLang(lang), [lang])
  const slide = WORKFLOW_PRESENTATION_SLIDES[slideIdx] ?? WORKFLOW_PRESENTATION_SLIDES[0]
  const slideCopy = slide.locales[lang] ?? slide.locales.en
  const activeSlideImageUrl = useMemo(
    () => getWorkflowSlideImageUrl(slide, lang),
    [slide, lang]
  )
  const withLangQuery = useCallback(
    (href: string) => {
      if (lang === 'en') return href
      if (href === '/tour/demo' || href === '/showcase') {
        return `${href}?lang=${lang}`
      }
      return href
    },
    [lang]
  )
  const studioAudioUrl = useMemo(
    () => getOptionalWorkflowSlideAudioUrl(slide.stepNumber, lang),
    [slide.stepNumber, lang]
  )
  const effectiveDurationSec =
    studioAudioUrl && audioDurationSec && audioDurationSec >= 3
      ? audioDurationSec
      : slide.defaultDurationSec

  const clearSilentTimer = useCallback(() => {
    if (silentTimerRef.current) {
      clearInterval(silentTimerRef.current)
      silentTimerRef.current = null
    }
  }, [])

  const goToSlide = useCallback(
    (nextIdx: number) => {
      const clamped =
        ((nextIdx % WORKFLOW_PRESENTATION_SLIDES.length) + WORKFLOW_PRESENTATION_SLIDES.length) %
        WORKFLOW_PRESENTATION_SLIDES.length
      clearSilentTimer()
      if (audioRef.current) {
        audioRef.current.pause()
        try {
          audioRef.current.currentTime = 0
        } catch {}
      }
      setElapsedSec(0)
      setAudioDurationSec(null)
      setSlideIdx(clamped)
    },
    [clearSilentTimer]
  )

  const handleNext = useCallback(() => goToSlide(slideIdx + 1), [goToSlide, slideIdx])
  const handlePrev = useCallback(() => goToSlide(slideIdx - 1), [goToSlide, slideIdx])

  // Keyboard shortcuts (Left/Right arrows, Space to play/pause, Escape to close 4K lightbox)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'Escape' && lightboxOpen) {
        setLightboxOpen(false)
        return
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        handleNext()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        handlePrev()
      } else if (e.key === ' ') {
        e.preventDefault()
        setIsPlaying((p) => !p)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleNext, handlePrev, lightboxOpen])

  // Synchronized Studio Audio OR Silent Captions Auto-Advance playback engine
  useEffect(() => {
    clearSilentTimer()
    const audioEl = audioRef.current

    if (!isPlaying) {
      audioEl?.pause()
      return
    }

    if (studioAudioUrl && audioEl) {
      if (audioEl.getAttribute('data-slide-url') !== studioAudioUrl) {
        audioEl.src = studioAudioUrl
        audioEl.setAttribute('data-slide-url', studioAudioUrl)
      }
      audioEl.play().catch(() => {
        setIsPlaying(false)
      })
      return
    }

    // Silent Captions presentation timer (clean timed progression until studio audio is dropped in)
    const startedAt = Date.now() - elapsedSec * 1000
    silentTimerRef.current = setInterval(() => {
      const nextElapsed = (Date.now() - startedAt) / 1000
      if (nextElapsed >= slide.defaultDurationSec) {
        clearSilentTimer()
        if (autoAdvance && slideIdx < WORKFLOW_PRESENTATION_SLIDES.length - 1) {
          setElapsedSec(0)
          setSlideIdx((i) => i + 1)
        } else {
          setElapsedSec(slide.defaultDurationSec)
          setIsPlaying(false)
        }
      } else {
        setElapsedSec(nextElapsed)
      }
    }, 150)

    return () => {
      clearSilentTimer()
    }
  }, [isPlaying, studioAudioUrl, slide.defaultDurationSec, slideIdx, autoAdvance, clearSilentTimer])

  const handleLanguageSwitch = (nextLang: PropertyLanguageCode) => {
    clearSilentTimer()
    if (audioRef.current) {
      audioRef.current.pause()
      try {
        audioRef.current.currentTime = 0
      } catch {}
    }
    setElapsedSec(0)
    setAudioDurationSec(null)
    setLang(nextLang)
  }

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!fbName.trim() || !fbEmail.trim()) return
    setFbSubmitting(true)
    setFbError(null)
    try {
      const res = await fetch('/api/showcase/inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inquiryType: 'operator_walkthrough',
          name: fbName.trim(),
          email: fbEmail.trim(),
          referenceOrBrand: `Real Estate Control Group (${lang.toUpperCase()})`,
          nicheOrScope: fbMarket,
          notes: `[4K Workflow Deck Feedback · Slide ${slide.stepNumber}/8]\n${fbNotes.trim()}`,
          locale: lang,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not submit feedback. Please try again.')
      }
      setFbSubmitted(true)
    } catch (err) {
      setFbError(err instanceof Error ? err.message : 'Network error — please try again.')
    } finally {
      setFbSubmitting(false)
    }
  }

  const progressPct = Math.max(0, Math.min(100, (elapsedSec / effectiveDurationSec) * 100))

  return (
    <div
      data-testid="realestate-workflow-presentation"
      className="min-h-screen overflow-x-clip bg-slate-950 text-slate-100"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-950/95 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-3 py-2.5 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/property-tours"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 hover:text-white transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Tour Studio</span>
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-bold text-white truncate">
                  SceneFlow · 4K Real Estate Workflow Deck
                </span>
                <span className="hidden md:inline-flex items-center rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                  {ui.zeroSpendBadge}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* 4-Language Presenter Switcher */}
            <div
              role="group"
              aria-label="Presentation language"
              data-testid="workflow-lang-switcher"
              className="inline-flex items-center rounded-xl border border-cyan-400/30 bg-slate-900 p-0.5 gap-0.5"
            >
              <Globe className="h-3.5 w-3.5 text-cyan-400 mx-1.5 shrink-0 hidden sm:block" />
              {PROPERTY_LANGUAGE_PRESETS.filter((p) =>
                (['en', 'es', 'ja', 'th'] as const).includes(p.code as 'en' | 'es' | 'ja' | 'th')
              ).map((preset) => {
                const active = preset.code === lang
                return (
                  <button
                    key={preset.code}
                    type="button"
                    data-testid={`workflow-lang-${preset.code}`}
                    onClick={() => handleLanguageSwitch(preset.code)}
                    aria-pressed={active}
                    className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                      active
                        ? 'bg-cyan-400 text-slate-950 shadow-sm'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {preset.code === 'th' ? 'ไทย' : preset.code.toUpperCase()}
                  </button>
                )
              })}
            </div>

            <span
              data-testid="workflow-currency-badge"
              className="hidden md:inline-flex items-center rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-200 whitespace-nowrap"
            >
              {currency.badgeLabel}
            </span>

            <a
              href="/docs/SceneFlow-Immersive-Tour-Real-Estate-Guide-EN-TH.pdf"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="workflow-download-pdf"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#DFB473]/40 bg-[#DFB473]/15 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold text-[#F0CB92] hover:bg-[#DFB473]/25 transition whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">PDF (EN / ไทย)</span>
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-3 py-6 sm:px-6 sm:py-8 space-y-6">
        {/* Compact Editorial Hero */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-300">
              {ui.pageEyebrow}
            </p>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white">
              {ui.pageTitle}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{ui.pageSubtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href={withLangQuery('/tour/demo')}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-teal-300 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-md hover:opacity-95 transition"
            >
              <Compass className="h-3.5 w-3.5" />
              <span>{ui.openLiveTour}</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
            <Link
              href="/property-tours"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/10 transition"
            >
              <span>{ui.openCustomizer}</span>
            </Link>
          </div>
        </div>

        {/* Main 4K Cinema Stage + Synchronized Presenter Panel */}
        <div className="rounded-3xl border border-white/15 bg-slate-900/90 overflow-hidden shadow-2xl">
          {/* 4K Visual Viewport */}
          <div className="relative aspect-video w-full bg-black overflow-hidden">
            <img
              key={activeSlideImageUrl}
              data-testid="workflow-slide-ken-burns"
              src={activeSlideImageUrl}
              alt={`Stage ${slide.stepNumber}: ${slideCopy.title}`}
              style={{
                transform:
                  isPlaying || elapsedSec > 0.05
                    ? `scale(${(1 + (progressPct / 100) * 0.036).toFixed(4)}) translate3d(${(((progressPct / 100) - 0.5) * -0.9).toFixed(3)}%, 0, 0)`
                    : 'scale(1) translate3d(0, 0, 0)',
              }}
              className="h-full w-full object-contain transition-transform duration-300 ease-linear will-change-transform"
            />

            {/* Left / Right Slide Steppers on Stage */}
            <button
              type="button"
              onClick={handlePrev}
              aria-label={ui.prevSlide}
              className="absolute left-3 top-1/2 -translate-y-1/2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/70 text-white backdrop-blur-md hover:bg-black/90 transition"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label={ui.nextSlide}
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/70 text-white backdrop-blur-md hover:bg-black/90 transition"
            >
              <ChevronRight className="h-5 w-5" />
            </button>

            {/* Progress Bar along bottom edge of 4K Slide */}
            <div className="absolute inset-x-0 bottom-0 h-1 bg-white/15">
              <div
                className="h-full transition-all duration-150"
                style={{ width: `${progressPct}%`, backgroundColor: slide.accentHex }}
              />
            </div>
          </div>

          {/* Hidden Studio Presenter Audio Element (auto-activates whenever studio MP3 is registered in DEMO_MEDIA_URLS) */}
          <audio
            ref={audioRef}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration
              if (Number.isFinite(d) && d >= 2) setAudioDurationSec(d)
            }}
            onTimeUpdate={(e) => setElapsedSec(e.currentTarget.currentTime)}
            onEnded={() => {
              if (autoAdvance && slideIdx < WORKFLOW_PRESENTATION_SLIDES.length - 1) {
                setElapsedSec(0)
                setSlideIdx((i) => i + 1)
              } else {
                setIsPlaying(false)
              }
            }}
            className="hidden"
          />

          {/* Synchronized Presenter Caption + Playback Dock */}
          <div className="border-t border-white/10 bg-slate-950/95 p-4 sm:p-6 space-y-5">
            {/* Controls Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/images/property-tours/demo/agent-elena-presenter.jpg"
                  alt="Elena Vance"
                  className="h-11 w-11 rounded-xl object-cover border border-cyan-400/40 shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-white">{ui.presenterLabel}</span>
                    <span
                      data-testid="workflow-audio-mode-badge"
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        studioAudioUrl
                          ? 'border border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                          : 'border border-cyan-400/35 bg-cyan-500/15 text-cyan-200'
                      }`}
                    >
                      <Volume2 className="h-3 w-3" />
                      <span>{studioAudioUrl ? ui.studioAudioBadge : ui.captionsModeBadge}</span>
                    </span>
                  </div>
                  <p className="text-[11px] font-semibold mt-0.5" style={{ color: slide.accentHex }}>
                    {slideCopy.stageTag} · {slide.stepNumber}/{WORKFLOW_PRESENTATION_SLIDES.length}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="workflow-play-pause-btn"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-teal-300 px-4 py-2 text-xs font-bold text-slate-950 shadow-md hover:opacity-95 transition"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{isPlaying ? ui.pause : ui.play}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAutoAdvance((a) => !a)}
                  aria-pressed={autoAdvance}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    autoAdvance
                      ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  <span>{ui.autoPlay}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 hover:text-white transition"
                >
                  <Maximize2 className="h-3.5 w-3.5 text-cyan-300" />
                  <span>{ui.inspect4k}</span>
                </button>
                {slide.liveDemoHref && slide.liveDemoLabelByLang && (
                  <Link
                    href={withLangQuery(slide.liveDemoHref)}
                    target="_blank"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#DFB473]/40 bg-[#DFB473]/15 px-3 py-2 text-xs font-semibold text-[#F0CB92] hover:bg-[#DFB473]/25 transition"
                  >
                    <span>{slide.liveDemoLabelByLang[lang]}</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                )}
              </div>
            </div>

            {/* Localized Presenter Transcript & Stage Highlights */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-slate-900/80 p-4 sm:p-5 space-y-2.5">
                <h2 className="text-lg sm:text-xl font-bold text-white">{slideCopy.title}</h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {slideCopy.subtitle}
                </p>
                <div className="pt-2 border-t border-white/10">
                  <p
                    data-testid="workflow-active-transcript"
                    className="text-xs sm:text-sm text-cyan-50/95 leading-relaxed italic"
                  >
                    &ldquo;{slideCopy.script}&rdquo;
                  </p>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-slate-900/80 p-4 sm:p-5 space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  {ui.keyTakeaways}
                </p>
                <ul className="space-y-2.5">
                  {slideCopy.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2 text-xs text-slate-200 leading-relaxed">
                      <Check className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* 8-Stage Interactive Timeline Rail */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {WORKFLOW_PRESENTATION_SLIDES.map((s, idx) => {
                const active = idx === slideIdx
                const label = s.locales[lang]?.stageTag || s.locales.en.stageTag
                return (
                  <button
                    key={s.id}
                    type="button"
                    data-testid={`workflow-stage-btn-${s.stepNumber}`}
                    onClick={() => goToSlide(idx)}
                    aria-pressed={active}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      active
                        ? 'border-cyan-400 bg-cyan-500/20 text-white shadow-sm'
                        : 'border-white/10 bg-slate-900/60 text-slate-400 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="font-mono text-[10px] font-bold"
                        style={{ color: active ? s.accentHex : undefined }}
                      >
                        0{s.stepNumber}
                      </span>
                      {active && <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 animate-pulse" />}
                    </div>
                    <p className="mt-1 text-[10px] font-semibold leading-snug line-clamp-2">
                      {label.replace(/^[^·]+·\s*/, '')}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Proportional Cost Banner + Bilingual PDF Download */}
        <div className="rounded-2xl border border-emerald-400/30 bg-gradient-to-r from-slate-900 via-emerald-950/25 to-slate-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{ui.proportionalBannerTitle}</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {ui.proportionalBannerBody}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/docs/SceneFlow-Immersive-Tour-Real-Estate-Guide-EN-TH.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-[#DFB473] px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-[#F0CB92] transition"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{ui.downloadPdf}</span>
            </a>
            <Link
              href={withLangQuery('/showcase')}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-white/10 transition"
            >
              <Film className="h-3.5 w-3.5 text-[#DFB473]" />
              <span>{ui.openStorefront}</span>
            </Link>
          </div>
        </div>

        {/* Built-in Agent Control Group Feedback Card */}
        <section
          data-testid="workflow-control-group-feedback"
          className="rounded-3xl border border-white/15 bg-slate-900/80 p-5 sm:p-8"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                Real Estate Agent Control Group
              </span>
              <h2 className="text-xl sm:text-2xl font-bold text-white">{ui.feedbackTitle}</h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {ui.feedbackSubtitle}
              </p>
            </div>

            <div className="lg:col-span-7">
              {fbSubmitted ? (
                <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-6 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                    <CheckCircle2 className="h-5 w-5" />
                    <span>{ui.feedbackSuccessTitle}</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-200">{ui.feedbackSuccessBody}</p>
                </div>
              ) : (
                <form onSubmit={handleFeedbackSubmit} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        {ui.feedbackNameLabel} *
                      </label>
                      <input
                        type="text"
                        required
                        value={fbName}
                        onChange={(e) => setFbName(e.target.value)}
                        className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        {ui.feedbackEmailLabel} *
                      </label>
                      <input
                        type="email"
                        required
                        value={fbEmail}
                        onChange={(e) => setFbEmail(e.target.value)}
                        className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      {ui.feedbackRoleLabel}
                    </label>
                    <select
                      value={fbMarket}
                      onChange={(e) => setFbMarket(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    >
                      <option value="2-Bedroom Condos & Everyday Residential">
                        2-Bedroom Condos &amp; Everyday Residential
                      </option>
                      <option value="Single-Family Suburban Homes">
                        Single-Family Suburban Homes
                      </option>
                      <option value="Luxury Estates & Resort Villas">
                        Luxury Estates &amp; Resort Villas
                      </option>
                      <option value="Brokerage / White-Label Video Studio (VSP)">
                        Brokerage / White-Label Video Studio (VSP)
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      {ui.feedbackNotesLabel}
                    </label>
                    <textarea
                      rows={3}
                      value={fbNotes}
                      onChange={(e) => setFbNotes(e.target.value)}
                      placeholder={ui.feedbackNotesPlaceholder}
                      className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  {fbError && (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                      {fbError}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={fbSubmitting}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-teal-300 px-5 py-2.5 text-xs sm:text-sm font-bold text-slate-950 hover:opacity-95 disabled:opacity-60 transition"
                  >
                    {fbSubmitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span>{ui.feedbackSubmitBtn}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Fullscreen 4K Lightbox */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-4"
          onClick={() => setLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="4K Slide Inspection"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="absolute top-4 right-4 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/80 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15"
          >
            <X className="h-4 w-4" />
            <span>{ui.closeLightbox}</span>
          </button>
          <img
            src={activeSlideImageUrl}
            alt={slideCopy.title}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] max-w-[96vw] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  )
}

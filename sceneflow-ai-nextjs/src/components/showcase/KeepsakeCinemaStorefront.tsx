'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Award,
  Check,
  ChevronDown,
  Clock,
  Film,
  Globe,
  Heart,
  Layers,
  Lock,
  Mic,
  Play,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  Volume2,
  X,
} from 'lucide-react'
import {
  EXPRESS_BLUEPRINT_PASS_USD,
  EXPRESS_SHOWCASE_OFFERS,
  FEATURED_STOREFRONT_OFFERS,
  SHOWCASE_BRAND_SNAPSHOT,
  getShowcaseOfferById,
  type ExpressShowcaseOffer,
  type ShowcaseCategoryId,
  type ShowcaseOfferId,
  type ShowcaseVideoSlug,
} from '@/config/showcase/expressCinemaCatalog'
import {
  SHOWCASE_LOCALE_COPY,
  getLocalizedShowcaseVideoUrl,
  getShowcaseVideoPosterUrl,
  type ShowcaseDemoFormat,
} from '@/config/showcase/showcaseLocaleCopy'
import { SHOWCASE_CONVERSION_COPY } from '@/config/showcase/showcaseConversionCopy'
import { LongformCinemaCraftShowcase } from '@/components/showcase/LongformCinemaCraftShowcase'
import {
  SUPPORTED_CLIENT_PORTAL_LOCALES,
  resolveClientPortalLocale,
  type ClientPortalLocale,
} from '@/lib/intake/clientPortalCopy'
import {
  formatLandingCurrency,
  getLandingCurrencyConfig,
  localizeUsdText,
} from '@/lib/i18n/landingCurrency'
import { getLocaleDirection } from '@/i18n/locale'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'

const LOCALE_STORAGE_KEY = 'keepsake_showcase_locale'

export interface KeepsakeCinemaStorefrontProps {
  initialLocale?: ClientPortalLocale
  hasExplicitLocaleParam?: boolean
}

export function KeepsakeCinemaStorefront({
  initialLocale = 'en',
  hasExplicitLocaleParam = false,
}: KeepsakeCinemaStorefrontProps = {}) {
  const [uiLocale, setUiLocale] = useState<ClientPortalLocale>(initialLocale)
  const [showOperatorBanner, setShowOperatorBanner] = useState(true)
  const [deliveryEtaText, setDeliveryEtaText] = useState<string | null>(null)
  const [langMenuOpen, setLangMenuOpen] = useState(false)
  const [activeCategory, setActiveCategory] = useState<'all' | ShowcaseCategoryId>('all')
  const [activeReelIdx, setActiveReelIdx] = useState(0)
  const [demoFormat, setDemoFormat] = useState<ShowcaseDemoFormat>('express4k')
  const [cardFormatOverrides, setCardFormatOverrides] = useState<
    Partial<Record<ShowcaseOfferId, ShowcaseDemoFormat>>
  >({})
  const [isPlayingReel, setIsPlayingReel] = useState(false)
  const [playingCardId, setPlayingCardId] = useState<ShowcaseOfferId | null>(null)
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0)

  // Checkout modal state
  const [checkoutOffer, setCheckoutOffer] = useState<ExpressShowcaseOffer | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')
  const [honoreeOrTitle, setHonoreeOrTitle] = useState('')
  const [checkoutLocale, setCheckoutLocale] = useState<ClientPortalLocale>(initialLocale)
  const [submittingCheckout, setSubmittingCheckout] = useState(false)
  const [checkoutError, setCheckoutError] = useState<string | null>(null)

  // Distinct inquiry modal state (PM Full-Motion Upgrade vs. Operator Walkthrough)
  const [inquiryModalType, setInquiryModalType] = useState<
    'pm_full_motion_upgrade' | 'operator_walkthrough' | null
  >(null)
  const [inquiryName, setInquiryName] = useState('')
  const [inquiryEmail, setInquiryEmail] = useState('')
  const [inquiryRefOrBrand, setInquiryRefOrBrand] = useState('')
  const [inquiryScope, setInquiryScope] = useState('')
  const [inquiryNotes, setInquiryNotes] = useState('')
  const [submittingInquiry, setSubmittingInquiry] = useState(false)
  const [inquiryError, setInquiryError] = useState<string | null>(null)
  const [inquirySubmitted, setInquirySubmitted] = useState(false)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const cardVideoRefs = useRef<Partial<Record<ShowcaseOfferId, HTMLVideoElement | null>>>({})
  const langMenuRef = useRef<HTMLDivElement | null>(null)

  // Hydrate locale from localStorage / browser language only if server didn't receive explicit ?lang=
  useEffect(() => {
    if (hasExplicitLocaleParam) {
      setUiLocale(initialLocale)
      setCheckoutLocale(initialLocale)
      return
    }
    try {
      const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY)
      if (saved) {
        const resolved = resolveClientPortalLocale(saved)
        setUiLocale(resolved)
        setCheckoutLocale(resolved)
        return
      }
      if (typeof navigator !== 'undefined' && navigator.language) {
        const detected = resolveClientPortalLocale(navigator.language)
        setUiLocale(detected)
        setCheckoutLocale(detected)
      }
    } catch {
      // Ignore storage access errors
    }
  }, [initialLocale, hasExplicitLocaleParam])

  // Compute live local same-day delivery window client-side after SSR hydration (zero mismatch)
  useEffect(() => {
    const conv = SHOWCASE_CONVERSION_COPY[uiLocale] ?? SHOWCASE_CONVERSION_COPY.en
    const now = new Date()
    const hour = now.getHours()
    if (hour < 18) {
      const etaDate = new Date(now.getTime() + 3.5 * 60 * 60 * 1000)
      const etaStr = etaDate.toLocaleTimeString(uiLocale === 'zh-CN' ? 'zh-CN' : uiLocale, {
        hour: 'numeric',
        minute: '2-digit',
      })
      setDeliveryEtaText(conv.deliveryWindow.sameDayToday.replace('{eta}', etaStr))
    } else {
      setDeliveryEtaText(conv.deliveryWindow.nextMorning)
    }
  }, [uiLocale])

  // Close language dropdown on outside click
  useEffect(() => {
    if (!langMenuOpen) return
    const handleOutside = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [langMenuOpen])

  const copy = SHOWCASE_LOCALE_COPY[uiLocale] ?? SHOWCASE_LOCALE_COPY.en
  const convCopy = SHOWCASE_CONVERSION_COPY[uiLocale] ?? SHOWCASE_CONVERSION_COPY.en
  const currencyCfg = getLandingCurrencyConfig(uiLocale)
  const direction = getLocaleDirection(uiLocale)
  const fmt = (usd: number) => formatLandingCurrency(usd, uiLocale)
  const txt = (str: string) => localizeUsdText(str, uiLocale)

  const activeReel = copy.theater.tabs[activeReelIdx] ?? copy.theater.tabs[0]
  const activeReelVideoUrl = getLocalizedShowcaseVideoUrl(activeReel.videoSlug, uiLocale, demoFormat)
  const activeReelPosterUrl = getShowcaseVideoPosterUrl(activeReel.videoSlug)
  const activeReelAnchor =
    convCopy.reelAnchors[activeReel.videoSlug as ShowcaseVideoSlug] ?? convCopy.reelAnchors.memoir
  const activeReelOffer = getShowcaseOfferById(activeReel.id)
  const fmtToggle = copy.theater.formatToggle

  const visibleOffers = useMemo(
    () =>
      activeCategory === 'all'
        ? FEATURED_STOREFRONT_OFFERS
        : FEATURED_STOREFRONT_OFFERS.filter((o) => o.category === activeCategory),
    [activeCategory]
  )

  const pauseAllCardVideos = (exceptOfferId?: ShowcaseOfferId) => {
    for (const [id, el] of Object.entries(cardVideoRefs.current)) {
      if (id !== exceptOfferId && el) {
        el.pause()
      }
    }
    if (!exceptOfferId) {
      setPlayingCardId(null)
    }
  }

  const handleGlobalFormatChange = (nextFormat: ShowcaseDemoFormat) => {
    setDemoFormat(nextFormat)
    setCardFormatOverrides({})
    setIsPlayingReel(false)
    pauseAllCardVideos()
    if (videoRef.current) {
      videoRef.current.pause()
      videoRef.current.load()
    }
  }

  const handleCardFormatChange = (offerId: ShowcaseOfferId, nextFormat: ShowcaseDemoFormat) => {
    setCardFormatOverrides((prev) => ({ ...prev, [offerId]: nextFormat }))
    if (playingCardId === offerId) {
      setPlayingCardId(null)
    }
    const cardEl = cardVideoRefs.current[offerId]
    if (cardEl) {
      cardEl.pause()
      cardEl.load()
    }
  }

  const handlePlayCardVideo = (offerId: ShowcaseOfferId) => {
    if (videoRef.current) {
      videoRef.current.pause()
    }
    setIsPlayingReel(false)
    pauseAllCardVideos(offerId)
    setPlayingCardId(offerId)
    const cardEl = cardVideoRefs.current[offerId]
    if (cardEl) {
      void cardEl.play().catch(() => {})
    }
  }

  const handleLocaleChange = (nextLocale: ClientPortalLocale) => {
    setUiLocale(nextLocale)
    setCheckoutLocale(nextLocale)
    setLangMenuOpen(false)
    setIsPlayingReel(false)
    pauseAllCardVideos()
    if (videoRef.current) {
      videoRef.current.pause()
      videoRef.current.load()
    }
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, nextLocale)
      const url = new URL(window.location.href)
      url.searchParams.set('lang', nextLocale)
      window.history.replaceState({}, '', url.toString())
    } catch {
      // Ignore history/storage errors
    }
  }

  const openOrderModal = (offer: ExpressShowcaseOffer) => {
    setCheckoutOffer(offer)
    setCheckoutLocale(uiLocale)
    setCheckoutError(null)
  }

  const handleSelectReel = (idx: number) => {
    setActiveReelIdx(idx)
    setIsPlayingReel(false)
    if (videoRef.current) {
      videoRef.current.pause()
      videoRef.current.load()
    }
  }

  const handlePlayReel = () => {
    pauseAllCardVideos()
    setIsPlayingReel(true)
    if (videoRef.current) {
      void videoRef.current.play().catch(() => {})
    }
  }

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!checkoutOffer) return
    setSubmittingCheckout(true)
    setCheckoutError(null)

    try {
      const res = await fetch('/api/showcase/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderKind: 'express_blueprint_pass',
          offerId: checkoutOffer.id,
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          honoreeOrTitle: honoreeOrTitle.trim() || undefined,
          locale: checkoutLocale,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success || !data.purchaseUrl) {
        setCheckoutError(data.error || copy.modal.errorFallback)
        setSubmittingCheckout(false)
        return
      }
      window.location.href = data.purchaseUrl
    } catch {
      setCheckoutError(copy.modal.errorNetwork)
      setSubmittingCheckout(false)
    }
  }

  const openInquiryModal = (type: 'pm_full_motion_upgrade' | 'operator_walkthrough') => {
    setInquiryModalType(type)
    setInquiryError(null)
    setInquirySubmitted(false)
    setInquiryScope(
      type === 'operator_walkthrough'
        ? 'All 4 Verticals (Turnkey Multi-Niche)'
        : 'Key Chapters + Live-Action Integration'
    )
  }

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!inquiryModalType) return
    setSubmittingInquiry(true)
    setInquiryError(null)

    try {
      const res = await fetch('/api/showcase/inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inquiryType: inquiryModalType,
          name: inquiryName.trim(),
          email: inquiryEmail.trim(),
          referenceOrBrand: inquiryRefOrBrand.trim() || undefined,
          nicheOrScope: inquiryScope.trim() || undefined,
          notes: inquiryNotes.trim() || undefined,
          locale: uiLocale,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) {
        setInquiryError(data.error || 'Please check your name and email and try again.')
        setSubmittingInquiry(false)
        return
      }
      setInquirySubmitted(true)
      setSubmittingInquiry(false)
    } catch {
      setInquiryError('Network error — please try again or email support@sceneflowai.studio.')
      setSubmittingInquiry(false)
    }
  }

  return (
    <div
      dir={direction}
      lang={uiLocale}
      className="min-h-screen overflow-x-clip bg-[#06080E] text-[#F5F2EB] selection:bg-[#DFB473]/30 selection:text-white"
    >
      {/* Dismissible Platform Demo Mode Operator Ribbon — separates SaaS demo context from the 100% consumer-facing Keepsake Cinema storefront */}
      {showOperatorBanner && (
        <div
          data-testid="operator-demo-bar"
          role="region"
          aria-label="SceneFlow Studio white-label demo notice"
          className="border-b border-emerald-400/20 bg-gradient-to-r from-[#071117] via-[#0B1520] to-[#071117] text-[11px] sm:text-xs"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300 shrink-0">
                <span className="inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>{convCopy.operatorBar.badge}</span>
              </span>
              <span className="hidden md:inline text-slate-400">—</span>
              <span className="hidden md:inline text-slate-300">{convCopy.operatorBar.body}</span>
              <Link
                href="/#white-label-studios"
                className="inline-flex items-center gap-1 font-semibold text-[#F0CB92] hover:text-white transition whitespace-nowrap"
              >
                <span>{convCopy.operatorBar.cta}</span>
                <ArrowRight className="w-3 h-3 shrink-0 rtl:rotate-180" />
              </Link>
            </div>
            <button
              type="button"
              onClick={() => setShowOperatorBanner(false)}
              aria-label={convCopy.operatorBar.dismissLabel}
              className="inline-flex items-center justify-center w-6 h-6 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Editorial Navigation — Keepsake Cinema consumer storefront header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#06080E]/92 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 sm:py-0 sm:h-16 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4">
          {/* Row 1 (full width on mobile): Brand Logo & Name */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl bg-gradient-to-br from-[#E6BE7E] via-[#C9974F] to-[#8C6126] flex items-center justify-center shadow-lg shadow-[#C9974F]/20">
              <Film className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-[#090B12]" />
            </div>
            <div className="min-w-0">
              <span className="font-serif text-lg sm:text-xl font-semibold tracking-tight text-white block leading-tight">
                {SHOWCASE_BRAND_SNAPSHOT.brandName}
              </span>
              <span className="block sm:hidden text-[10px] tracking-wide text-[#DFB473]/90 leading-tight">
                {copy.brandSubtitleMobile}
              </span>
              <span className="hidden sm:block text-[10px] uppercase tracking-[0.16em] text-[#DFB473]/90 leading-tight">
                {copy.brandSubtitleDesktop}
              </span>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-5 text-sm text-slate-300 shrink-0">
            <a href="#occasions" className="hover:text-white transition">
              {copy.nav.occasions}
            </a>
            <a href="#studio-craft" className="text-[#F0CB92] hover:text-white font-medium transition">
              Longform Blueprint
            </a>
            <a href="#how-it-works" className="hover:text-white transition">
              {copy.nav.howItWorks}
            </a>
            <a href="#express-4k" className="hover:text-white transition">
              {copy.nav.expressQuality}
            </a>
            <a href="#faq" className="hover:text-white transition">
              {copy.nav.faq}
            </a>
          </nav>

          {/* Row 2 on mobile (separate line below brand): Language Switcher + Blueprint Price CTA */}
          <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-2 sm:gap-2.5 border-t border-white/[0.07] pt-2 sm:border-t-0 sm:pt-0 shrink-0">
            {/* Compact 14-Language & Currency Switcher */}
            <div ref={langMenuRef} className="relative">
              <button
                type="button"
                aria-label="Select language and currency"
                aria-expanded={langMenuOpen}
                onClick={() => setLangMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-lg sm:rounded-full border border-white/15 bg-white/[0.04] hover:border-[#DFB473]/50 hover:bg-white/[0.08] px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-medium text-slate-200 transition whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5 text-[#DFB473] shrink-0" />
                <span>{copy.shortCode}</span>
                <span className="text-slate-400">· {currencyCfg.code}</span>
                <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
              </button>

              {langMenuOpen && (
                <div
                  role="menu"
                  className="absolute start-0 sm:start-auto sm:end-0 mt-2 w-52 max-h-[340px] overflow-y-auto rounded-2xl border border-white/15 bg-[#0D111C] p-1.5 shadow-2xl shadow-black/80 z-50"
                >
                  {SUPPORTED_CLIENT_PORTAL_LOCALES.map((loc) => {
                    const locCopy = SHOWCASE_LOCALE_COPY[loc.code]
                    const locCurr = getLandingCurrencyConfig(loc.code)
                    const active = loc.code === uiLocale
                    return (
                      <button
                        key={loc.code}
                        type="button"
                        role="menuitem"
                        onClick={() => handleLocaleChange(loc.code)}
                        className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition ${
                          active
                            ? 'bg-[#DFB473]/20 text-[#F0CB92] font-semibold'
                            : 'text-slate-200 hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="truncate">{locCopy.nativeLabel}</span>
                        <span className="text-[10px] uppercase tracking-wider text-slate-400 shrink-0">
                          {locCurr.code} ({locCurr.symbol})
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => openOrderModal(EXPRESS_SHOWCASE_OFFERS[0])}
              className="inline-flex items-center gap-1.5 sm:gap-2 shrink-0 whitespace-nowrap rounded-lg sm:rounded-full bg-gradient-to-r from-[#E6BE7E] to-[#C9974F] hover:from-[#F0CB92] hover:to-[#D8A75E] px-3 sm:px-5 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold !text-[#090B12] shadow-lg shadow-[#C9974F]/20 transition"
            >
              <span className="sm:hidden !text-[#090B12] font-semibold">{txt(copy.nav.ctaMobile)}</span>
              <span className="hidden sm:inline !text-[#090B12] font-semibold">{txt(copy.nav.ctaDesktop)}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0 !text-[#090B12] rtl:rotate-180" />
            </button>
          </div>
        </div>
        {/* Slim Mobile Quick-Jump Strip for Storefront Sections (< lg) */}
        <nav
          aria-label="Storefront section quick navigation"
          className="lg:hidden flex items-center gap-1.5 overflow-x-auto border-t border-white/[0.07] px-4 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <a
            href="#occasions"
            className="shrink-0 whitespace-nowrap rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:text-white"
          >
            {copy.nav.occasions}
          </a>
          <a
            href="#studio-craft"
            className="shrink-0 whitespace-nowrap rounded-lg border border-[#DFB473]/40 bg-[#DFB473]/12 px-2.5 py-1 text-[11px] font-semibold text-[#F0CB92] hover:text-white"
          >
            Longform Blueprint
          </a>
          <a
            href="#how-it-works"
            className="shrink-0 whitespace-nowrap rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:text-white"
          >
            {copy.nav.howItWorks}
          </a>
          <a
            href="#express-4k"
            className="shrink-0 whitespace-nowrap rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:text-white"
          >
            {copy.nav.expressQuality}
          </a>
          <a
            href="#faq"
            className="shrink-0 whitespace-nowrap rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:text-white"
          >
            {copy.nav.faq}
          </a>
        </nav>
      </header>

      {/* Hero Section with Real 16:9 Localized Cinema Theater */}
      <section className="relative overflow-hidden pt-8 pb-14 sm:pt-16 sm:pb-24">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[900px] h-[440px] rounded-full bg-[#DFB473]/10 blur-[120px]"
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Editorial Copy Column */}
            <div className="lg:col-span-6 space-y-5 sm:space-y-6">
              <div className="inline-flex items-center gap-1.5 rounded-lg sm:rounded-full border border-[#DFB473]/30 bg-[#DFB473]/10 px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium text-[#F0CB92]">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{copy.hero.eyebrow}</span>
              </div>

              <h1 className="font-serif text-3xl sm:text-5xl lg:text-[54px] font-semibold tracking-tight text-white leading-[1.15] sm:leading-[1.1]">
                {copy.hero.titlePrefix}
                <span className="bg-gradient-to-r from-[#F5D6A3] via-[#DFB473] to-[#C48E44] bg-clip-text text-transparent">
                  {copy.hero.titleAccent}
                </span>
                {copy.hero.titleSuffix}
              </h1>

              <p className="text-sm sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                {copy.hero.subtitleLead}
                <span className="text-white font-medium">{copy.hero.subtitleHighlight1}</span>
                {copy.hero.subtitleMid}
                <span className="text-white font-medium">{copy.hero.subtitleHighlight2}</span>
                {txt(copy.hero.subtitleEnd)}
              </p>

              {/* Artisan Craft Superpower Framing (Resolves Brand vs. AI Tension) */}
              <div className="inline-flex items-start gap-2 rounded-xl border border-[#DFB473]/25 bg-[#DFB473]/[0.06] px-3.5 py-2 text-xs sm:text-sm text-[#F5DFB8] max-w-xl">
                <Film className="w-4 h-4 text-[#DFB473] shrink-0 mt-0.5" />
                <span>{convCopy.artisanSuperpower}</span>
              </div>

              {/* Price & Guarantee Callout */}
              <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-1 max-w-lg">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 sm:px-3.5 sm:py-3">
                  <div className="text-base sm:text-2xl font-bold text-[#F0CB92] truncate">
                    {fmt(EXPRESS_BLUEPRINT_PASS_USD)}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-slate-400 leading-snug mt-0.5">
                    {copy.hero.metric1Sub}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 sm:px-3.5 sm:py-3">
                  <div className="text-base sm:text-2xl font-bold text-white truncate">
                    {fmt(149)}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-slate-400 leading-snug mt-0.5">
                    {copy.hero.metric2Sub}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 sm:px-3.5 sm:py-3">
                  <div className="text-base sm:text-2xl font-bold text-emerald-300 truncate">
                    {copy.hero.metric3Val}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-slate-400 leading-snug mt-0.5">
                    {copy.hero.metric3Sub}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => openOrderModal(EXPRESS_SHOWCASE_OFFERS[0])}
                  className="inline-flex items-center justify-center gap-2 rounded-xl sm:rounded-full bg-gradient-to-r from-[#E6BE7E] to-[#C9974F] hover:from-[#F2D098] hover:to-[#D8A75E] px-4 py-2.5 sm:px-6 sm:py-3.5 text-xs sm:text-base font-semibold !text-[#090B12] shadow-xl shadow-[#C9974F]/25 transition"
                >
                  {txt(copy.hero.primaryCta)}
                  <ArrowRight className="w-4 h-4 shrink-0 !text-[#090B12] rtl:rotate-180" />
                </button>
                <a
                  href="#studio-craft"
                  className="inline-flex items-center justify-center gap-2 rounded-xl sm:rounded-full border border-[#DFB473]/35 bg-[#DFB473]/10 hover:bg-[#DFB473]/20 px-4 py-2.5 sm:px-5 sm:py-3.5 text-xs sm:text-sm font-semibold text-[#F0CB92] hover:text-white transition"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>{copy.hero.secondaryCta}</span>
                </a>
              </div>

              {/* Operationalized Same-Day Delivery Window Indicator */}
              <div
                data-testid="same-day-delivery-window"
                className="rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.06] px-4 py-3 space-y-1 max-w-xl"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
                  <span>{convCopy.deliveryWindow.badge}</span>
                </div>
                <p className="text-xs sm:text-[13px] text-white font-medium leading-snug">
                  {txt(deliveryEtaText || convCopy.deliveryWindow.ssrDefault)}
                </p>
                <p className="text-[11px] text-slate-300 leading-snug">
                  {convCopy.deliveryWindow.requirements}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400 pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#DFB473] shrink-0" />
                  {txt(copy.hero.trustWhop)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#DFB473] shrink-0" />
                  {copy.hero.trustPrivacy}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-[#DFB473] shrink-0" />
                  {copy.hero.trustLanguages}
                </span>
              </div>
            </div>

            {/* Interactive 16:9 Cinema Sample Theater (Toggle 4K Cinema vs. Full-Motion in Matching Language!) */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl border border-[#DFB473]/25 bg-[#0C101B] p-2.5 sm:p-3 shadow-2xl shadow-black/60">
                <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`inline-flex h-2 w-2 shrink-0 rounded-full ${
                        demoFormat === 'express4k' ? 'bg-[#DFB473]' : 'bg-emerald-400'
                      }`}
                    />
                    <span
                      className={`text-xs font-semibold uppercase tracking-wider truncate ${
                        demoFormat === 'express4k' ? 'text-[#F0CB92]' : 'text-emerald-300'
                      }`}
                    >
                      {demoFormat === 'express4k'
                        ? copy.theater.eyebrow
                        : fmtToggle.fullMotionEyebrow}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {demoFormat === 'express4k'
                      ? `${fmt(activeReel.priceUsd)} · ${copy.theater.sameDayTagSuffix}`
                      : fmtToggle.fullMotionTagSuffix}
                  </span>
                </div>

                {/* Tiered Studio Ladder Switcher inside the Theater Card: Automated 4K vs PM-Directed Full Motion */}
                <div
                  data-testid="hero-format-toggle"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#070A12] p-1 mb-2"
                >
                  <button
                    type="button"
                    aria-pressed={demoFormat === 'express4k'}
                    onClick={() => handleGlobalFormatChange('express4k')}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition flex items-center justify-center text-center leading-tight ${
                      demoFormat === 'express4k'
                        ? 'bg-[#DFB473] !text-[#090B12] shadow-sm'
                        : '!text-slate-300 hover:!text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className={demoFormat === 'express4k' ? '!text-[#090B12] font-semibold' : '!text-slate-200'}>
                      {txt(convCopy.studioLadder.expressTabLabel)}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={demoFormat === 'fullMotion'}
                    onClick={() => handleGlobalFormatChange('fullMotion')}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition flex items-center justify-center text-center leading-tight ${
                      demoFormat === 'fullMotion'
                        ? 'bg-emerald-400 !text-[#090B12] shadow-sm'
                        : '!text-slate-300 hover:!text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className={demoFormat === 'fullMotion' ? '!text-[#090B12] font-semibold' : '!text-slate-200'}>
                      {convCopy.studioLadder.fullMotionTabLabel}
                    </span>
                  </button>
                </div>

                {/* Tiered Studio Ladder Helper Microcopy directly below toggle */}
                <p
                  data-testid="studio-ladder-helper"
                  className={`px-2 pb-2.5 text-[11px] leading-relaxed ${
                    demoFormat === 'express4k' ? 'text-[#F0CB92]/90' : 'text-emerald-300/95'
                  }`}
                >
                  {demoFormat === 'express4k'
                    ? convCopy.studioLadder.expressHelper
                    : convCopy.studioLadder.fullMotionHelper}
                </p>

                <div className="relative aspect-video rounded-xl overflow-hidden bg-black border border-white/10">
                  <video
                    ref={videoRef}
                    key={activeReelVideoUrl}
                    src={activeReelVideoUrl}
                    poster={activeReelPosterUrl}
                    controls={isPlayingReel}
                    playsInline
                    preload="metadata"
                    onPlay={() => {
                      pauseAllCardVideos()
                      setIsPlayingReel(true)
                    }}
                    className="w-full h-full object-cover"
                  />
                  {!isPlayingReel && (
                    <>
                      {/* Static poster frame rendered directly in initial SSR HTML for instant LCP */}
                      <img
                        src={activeReelPosterUrl}
                        alt={activeReel.label}
                        loading="eager"
                        fetchPriority="high"
                        className="pointer-events-none absolute inset-0 w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={handlePlayReel}
                        aria-label={`${copy.theater.watchSamplePrefix} ${activeReel.label}`}
                        className="group absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-t from-black/75 via-black/30 to-black/20 hover:bg-black/45 transition"
                      >
                        <span
                          className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full group-hover:scale-105 !text-[#090B12] flex items-center justify-center shadow-2xl transition ${
                            demoFormat === 'express4k'
                              ? 'bg-[#DFB473]/95 group-hover:bg-[#F0CB92] shadow-[#DFB473]/40'
                              : 'bg-emerald-400/95 group-hover:bg-emerald-300 shadow-emerald-400/40'
                          }`}
                        >
                          <Play className="w-7 h-7 sm:w-8 sm:h-8 ms-1 fill-current !text-[#090B12]" />
                        </span>
                        <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-black/75 border border-white/15 px-3.5 py-1 text-xs font-medium !text-white backdrop-blur">
                          <Volume2
                            className={`w-3.5 h-3.5 ${
                              demoFormat === 'express4k' ? 'text-[#DFB473]' : 'text-emerald-400'
                            }`}
                          />
                          {demoFormat === 'express4k'
                            ? fmtToggle.watchExpressPrefix
                            : fmtToggle.watchFullMotionPrefix}{' '}
                          · {activeReel.label}
                        </span>
                      </button>
                    </>
                  )}
                </div>

                {/* 3 Direct Conversion Anchors tied to the active Hero Showcase Reel */}
                <div
                  data-testid="hero-reel-conversion-bar"
                  className="mt-2.5 rounded-xl border border-white/10 bg-[#070A12] px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                      <span className="font-semibold text-[#F0CB92]">
                        {convCopy.occasionLabel}:
                      </span>
                      <span className="text-white font-medium">{activeReelAnchor.occasion}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                      <Upload className="w-3 h-3 text-[#DFB473] shrink-0" />
                      <span>{activeReelAnchor.inputRequired}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openOrderModal(activeReelOffer)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl sm:rounded-full bg-gradient-to-r from-[#E6BE7E] to-[#C9974F] hover:from-[#F2D098] hover:to-[#D8A75E] px-3.5 py-2 text-xs font-semibold !text-[#090B12] shadow-md shadow-[#C9974F]/20 transition shrink-0 whitespace-nowrap"
                  >
                    <span className="!text-[#090B12] font-semibold">
                      {convCopy.startLikeThisCta}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 !text-[#090B12] rtl:rotate-180" />
                  </button>
                </div>

                <div className="px-2 pt-2 pb-1">
                  <p className="text-xs text-slate-200 font-medium">{activeReel.caption}</p>
                </div>

                {/* Film Switcher Pills with full non-truncated labels + rich tooltips */}
                <div className="grid grid-cols-2 gap-2 pt-2">
                  {copy.theater.tabs.map((tab, idx) => {
                    const fullTooltip = `${tab.label} (${fmt(tab.priceUsd)}) — ${tab.caption}`
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        title={fullTooltip}
                        aria-label={fullTooltip}
                        onClick={() => handleSelectReel(idx)}
                        className={`group relative rounded-lg px-3 py-2 text-start text-xs leading-snug transition border ${
                          idx === activeReelIdx
                            ? 'border-[#DFB473]/60 bg-[#DFB473]/15 text-white font-semibold'
                            : 'border-white/10 bg-white/[0.02] text-slate-300 hover:text-white hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="leading-snug">{tab.label}</span>
                          <span className="text-[10px] text-[#DFB473]/90 font-medium shrink-0">
                            {fmt(tab.priceUsd)}
                          </span>
                        </div>
                        {/* Styled hover/focus tooltip showing complete title & caption */}
                        <span
                          role="tooltip"
                          className="pointer-events-none absolute bottom-full start-1/2 -translate-x-1/2 rtl:translate-x-1/2 mb-2 z-40 w-56 rounded-xl border border-[#DFB473]/35 bg-[#0A0E18]/95 px-3 py-2 text-[11px] leading-snug text-slate-200 shadow-2xl opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150"
                        >
                          <span className="block font-semibold text-[#F0CB92] mb-0.5">
                            {tab.label} · {fmt(tab.priceUsd)}
                          </span>
                          <span className="block text-slate-300 font-normal">{tab.caption}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Occasions & Packages Section */}
      <section id="occasions" className="py-16 sm:py-24 border-t border-white/[0.07] bg-[#090C14]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#DFB473] mb-2">
                {copy.occasions.eyebrow}
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-white">
                {copy.occasions.heading}
              </h2>
              <p className="text-slate-300 mt-3 text-sm sm:text-base">
                {txt(copy.occasions.subtitle)}
              </p>
            </div>

            {/* Storefront Niche Presets Callout + Category & Format Switchers */}
            <div className="flex flex-col items-start md:items-end gap-2.5 w-full md:w-auto">
              <p
                data-testid="niche-preset-callout"
                className="text-[11px] sm:text-xs text-slate-400 md:text-end max-w-xl leading-relaxed"
              >
                {convCopy.nichePresetCallout}
              </p>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full md:w-auto">
                <div
                  role="group"
                  aria-label="Preview format for milestone cards"
                  className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-xl sm:rounded-full border border-white/15 bg-[#0E1320] p-1 gap-1"
                >
                  <button
                    type="button"
                    aria-pressed={demoFormat === 'express4k'}
                    onClick={() => handleGlobalFormatChange('express4k')}
                    className={`rounded-lg sm:rounded-full px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold transition text-center whitespace-nowrap ${
                      demoFormat === 'express4k'
                        ? 'bg-[#DFB473] !text-[#090B12]'
                        : '!text-slate-300 hover:!text-white'
                    }`}
                  >
                    {convCopy.studioLadder.expressCardToggle}
                  </button>
                  <button
                    type="button"
                    aria-pressed={demoFormat === 'fullMotion'}
                    onClick={() => handleGlobalFormatChange('fullMotion')}
                    className={`rounded-lg sm:rounded-full px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold transition text-center whitespace-nowrap ${
                      demoFormat === 'fullMotion'
                        ? 'bg-emerald-400 !text-[#090B12]'
                        : '!text-slate-300 hover:!text-white'
                    }`}
                  >
                    {convCopy.studioLadder.fullMotionCardToggle}
                  </button>
                </div>

                <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-xl sm:rounded-full border border-white/15 bg-[#0E1320] p-1 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    pauseAllCardVideos()
                    setActiveCategory('all')
                  }}
                  className={`rounded-lg sm:rounded-full px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-sm font-semibold transition text-center whitespace-nowrap ${
                    activeCategory === 'all'
                      ? 'bg-[#DFB473] !text-[#090B12]'
                      : '!text-slate-300 hover:!text-white'
                  }`}
                >
                  {copy.occasions.tabAll}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pauseAllCardVideos()
                    setActiveCategory('milestones')
                  }}
                  className={`rounded-lg sm:rounded-full px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-sm font-semibold transition text-center whitespace-nowrap ${
                    activeCategory === 'milestones'
                      ? 'bg-[#DFB473] !text-[#090B12]'
                      : '!text-slate-300 hover:!text-white'
                  }`}
                >
                  {copy.occasions.tabMilestones}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pauseAllCardVideos()
                    setActiveCategory('commercial')
                  }}
                  className={`rounded-lg sm:rounded-full px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-sm font-semibold transition text-center whitespace-nowrap ${
                    activeCategory === 'commercial'
                      ? 'bg-[#DFB473] !text-[#090B12]'
                      : '!text-slate-300 hover:!text-white'
                  }`}
                >
                  {copy.occasions.tabCommercial}
                </button>
              </div>
              </div>
            </div>
          </div>

          {(() => {
            const renderOfferCard = (offer: ExpressShowcaseOffer) => {
              const offerCopy = copy.occasions.offers[offer.id]
              const cardFormat = cardFormatOverrides[offer.id] ?? demoFormat
              const cardVideoUrl = getLocalizedShowcaseVideoUrl(
                offer.videoSlug,
                uiLocale,
                cardFormat
              )
              const isCardPlaying = playingCardId === offer.id
              return (
                <div
                  key={offer.id}
                  data-testid={`offer-card-${offer.id}`}
                  className="group rounded-2xl border border-white/10 hover:border-[#DFB473]/45 bg-[#0D111C] overflow-hidden flex flex-col transition shadow-lg shadow-black/40"
                >
                  <div className="relative aspect-[16/9] overflow-hidden bg-black">
                    <video
                      ref={(el) => {
                        cardVideoRefs.current[offer.id] = el
                      }}
                      key={cardVideoUrl}
                      src={cardVideoUrl}
                      poster={offer.posterImage}
                      controls={isCardPlaying}
                      playsInline
                      preload="none"
                      onPlay={() => {
                        if (videoRef.current) videoRef.current.pause()
                        setIsPlayingReel(false)
                        pauseAllCardVideos(offer.id)
                        setPlayingCardId(offer.id)
                      }}
                      onEnded={() => setPlayingCardId(null)}
                      className="w-full h-full object-cover"
                    />
                    {!isCardPlaying && (
                      <>
                        <img
                          src={offer.posterImage}
                          alt={offerCopy.title}
                          loading="lazy"
                          decoding="async"
                          className="pointer-events-none absolute inset-0 w-full h-full object-cover"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D111C]/90 via-black/25 to-black/30" />
                        <div className="pointer-events-none absolute top-3 start-3 max-w-[calc(100%-1.5rem)] inline-flex items-center rounded-full bg-black/75 border border-[#DFB473]/40 px-3 py-1 text-[11px] font-medium !text-[#F0CB92] backdrop-blur truncate">
                          {offerCopy.badge}
                        </div>
                        <button
                          type="button"
                          onClick={() => handlePlayCardVideo(offer.id)}
                          aria-label={`${
                            cardFormat === 'express4k'
                              ? fmtToggle.watchExpressPrefix
                              : fmtToggle.watchFullMotionPrefix
                          } — ${offerCopy.title}`}
                          className="absolute inset-0 flex flex-col items-center justify-center hover:bg-black/20 transition"
                        >
                          <span
                            className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full group-hover:scale-105 !text-[#090B12] flex items-center justify-center shadow-xl transition ${
                              cardFormat === 'express4k'
                                ? 'bg-[#DFB473]/95 group-hover:bg-[#F0CB92] shadow-[#DFB473]/35'
                                : 'bg-emerald-400/95 group-hover:bg-emerald-300 shadow-emerald-400/35'
                            }`}
                          >
                            <Play className="w-5 h-5 sm:w-6 sm:h-6 ms-0.5 fill-current !text-[#090B12]" />
                          </span>
                          <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-black/75 border border-white/15 px-3 py-0.5 text-[11px] font-medium !text-white backdrop-blur">
                            <Volume2
                              className={`w-3 h-3 ${
                                cardFormat === 'express4k' ? 'text-[#DFB473]' : 'text-emerald-400'
                              }`}
                            />
                            {cardFormat === 'express4k'
                              ? fmtToggle.watchExpressPrefix
                              : fmtToggle.watchFullMotionPrefix}
                          </span>
                        </button>
                      </>
                    )}
                  </div>

                  {/* Per-Card Automated 4K vs PM-Directed Full-Motion Format Switcher */}
                  <div className="border-b border-white/[0.08] bg-[#080C15] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                    <div
                      role="group"
                      aria-label={`Format switcher for ${offerCopy.title}`}
                      className="inline-flex items-center rounded-full border border-white/10 bg-[#0D1220] p-0.5 gap-0.5"
                    >
                      <button
                        type="button"
                        aria-pressed={cardFormat === 'express4k'}
                        onClick={() => handleCardFormatChange(offer.id, 'express4k')}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                          cardFormat === 'express4k'
                            ? 'bg-[#DFB473] !text-[#090B12]'
                            : '!text-slate-300 hover:!text-white'
                        }`}
                      >
                        {convCopy.studioLadder.expressCardToggle}
                      </button>
                      <button
                        type="button"
                        aria-pressed={cardFormat === 'fullMotion'}
                        onClick={() => handleCardFormatChange(offer.id, 'fullMotion')}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                          cardFormat === 'fullMotion'
                            ? 'bg-emerald-400 !text-[#090B12]'
                            : '!text-slate-300 hover:!text-white'
                        }`}
                      >
                        {convCopy.studioLadder.fullMotionCardToggle}
                      </button>
                    </div>
                    <span
                      className={`text-[11px] font-medium ${
                        cardFormat === 'express4k' ? 'text-[#F0CB92]' : 'text-emerald-300'
                      }`}
                    >
                      {cardFormat === 'express4k'
                        ? convCopy.studioLadder.expressCardBadge
                        : convCopy.studioLadder.fullMotionCardBadge}
                    </span>
                  </div>

                  {/* Per-Card Conversion Anchors: Occasion + Exact Input Required */}
                  {(() => {
                    const cardAnchor =
                      convCopy.reelAnchors[offer.videoSlug] ?? convCopy.reelAnchors.memoir
                    return (
                      <div className="border-b border-white/[0.06] bg-[#0A0F1A] px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px]">
                        <span className="text-slate-200">
                          <strong className="text-[#F0CB92] font-semibold">
                            {convCopy.occasionLabel}:
                          </strong>{' '}
                          {cardAnchor.occasion}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          <Upload className="w-3 h-3 text-[#DFB473] shrink-0" />
                          <span>{cardAnchor.inputRequired}</span>
                        </span>
                      </div>
                    )
                  })()}

                  <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-serif text-xl sm:text-2xl font-semibold text-white leading-snug">
                            {offerCopy.title}
                          </h3>
                          <p className="text-xs text-slate-400 mt-1">{offerCopy.runtimeLabel}</p>
                        </div>
                        <div className="text-end shrink-0">
                          <div className="text-xl sm:text-2xl font-bold text-[#F0CB92] leading-none">
                            {fmt(offer.totalPriceUsd)}
                          </div>
                          <div className="text-[10px] tracking-wider text-slate-400 mt-1 whitespace-nowrap">
                            {fmt(offer.blueprintPassUsd)} + {fmt(offer.balanceDueUsd)}
                          </div>
                        </div>
                      </div>

                      <p className="text-sm text-slate-300 leading-relaxed">
                        {txt(offerCopy.subtitle)}
                      </p>

                      <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-3.5 py-2.5 text-xs text-slate-300">
                        <span className="text-[#DFB473] font-semibold">
                          {copy.occasions.idealForLabel}{' '}
                        </span>
                        {offerCopy.idealFor}
                      </div>

                      <ul className="space-y-2">
                        {offerCopy.deliverables.map((item, idx) => {
                          const isLocalizedEdge = idx === offerCopy.deliverables.length - 1
                          return (
                            <li
                              key={item}
                              className={
                                isLocalizedEdge
                                  ? 'flex items-start gap-2 rounded-lg border border-[#DFB473]/25 bg-[#DFB473]/[0.07] px-2.5 py-2 text-xs sm:text-sm text-[#F7DFB8] font-medium'
                                  : 'flex items-start gap-2 text-xs sm:text-sm text-slate-200'
                              }
                            >
                              {isLocalizedEdge ? (
                                <Globe className="w-4 h-4 text-[#DFB473] shrink-0 mt-0.5" />
                              ) : (
                                <Check className="w-4 h-4 text-[#DFB473] shrink-0 mt-0.5" />
                              )}
                              <span>{txt(item)}</span>
                            </li>
                          )
                        })}
                      </ul>
                    </div>

                    <div className="pt-3 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5 text-xs text-emerald-300">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{offerCopy.turnaroundLabel}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openOrderModal(offer)}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl sm:rounded-full bg-gradient-to-r from-[#E6BE7E] to-[#C9974F] hover:from-[#F2D098] hover:to-[#D8A75E] !text-[#090B12] px-4 py-2 text-xs sm:text-sm font-semibold shadow-md shadow-[#C9974F]/20 transition shrink-0"
                      >
                        <span className="!text-[#090B12] font-semibold">
                          {convCopy.startLikeThisCta} · {fmt(offer.blueprintPassUsd)}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 !text-[#090B12] rtl:rotate-180" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            }

            return (
              <div
                className={`grid grid-cols-1 gap-6 ${
                  visibleOffers.length === 1
                    ? 'max-w-2xl mx-auto'
                    : visibleOffers.length === 3
                      ? 'md:grid-cols-3'
                      : 'md:grid-cols-2'
                }`}
              >
                {visibleOffers.map(renderOfferCard)}
              </div>
            )
          })()}
        </div>
      </section>

      {/* Longform 4K Cinema Craft & Continuity Showcase (Zero AI Slop + Feature Film & Trailer) */}
      <LongformCinemaCraftShowcase
        variant="storefront"
        locale={uiLocale}
        onPrimaryCta={() => openOrderModal(EXPRESS_SHOWCASE_OFFERS[0])}
      />

      {/* 3-Step Self-Serve Workflow */}
      <section id="how-it-works" className="py-16 sm:py-24 border-t border-white/[0.07]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#DFB473] mb-2">
              {copy.steps.eyebrow}
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-white">
              {copy.steps.heading}
            </h2>
            <p className="text-slate-300 mt-3 text-sm sm:text-base">{copy.steps.subtitle}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {copy.steps.items.map((step, idx) => {
              const Icon = idx === 0 ? Mic : idx === 1 ? Users : Award
              return (
                <div
                  key={step.tag}
                  className="rounded-2xl border border-white/10 bg-[#0C101B] p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#DFB473]/15 text-[#DFB473] border border-[#DFB473]/30 shrink-0">
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      {txt(step.tag)}
                    </span>
                  </div>
                  <h3 className="font-serif text-xl font-semibold text-white">{step.title}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">{txt(step.body)}</p>
                  <div
                    className={`text-xs font-medium ${
                      idx === 1 ? 'text-emerald-300' : 'text-[#F0CB92]'
                    }`}
                  >
                    {txt(step.highlight)}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Tiered Studio Ladder + Upgraded Automated-to-PM Full-Motion Callout */}
      <section id="express-4k" className="py-16 border-t border-white/[0.07] bg-[#090C14]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-[#DFB473]/25 bg-gradient-to-br from-[#121625] via-[#0C101B] to-[#090C14] p-6 sm:p-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-6 space-y-4">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#DFB473]/30 bg-[#DFB473]/10 px-3 py-1 text-xs font-medium text-[#F0CB92]">
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  {copy.clarity.badge}
                </div>
                <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-white">
                  {copy.clarity.heading}
                </h2>

                {/* 2-Tier Studio Ladder Comparison Cards */}
                <div data-testid="studio-ladder-tiers" className="space-y-3 pt-1">
                  <div className="rounded-2xl border border-[#DFB473]/35 bg-[#DFB473]/[0.06] p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#F0CB92]">
                      <span className="inline-flex h-2 w-2 rounded-full bg-[#DFB473] shrink-0" />
                      <span>{txt(convCopy.studioLadder.tier1Title)}</span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {convCopy.studioLadder.tier1Desc}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/[0.06] p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-emerald-300">
                      <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                      <span>{convCopy.studioLadder.tier2Title}</span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {convCopy.studioLadder.tier2Desc}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs sm:text-sm">
                  {copy.clarity.bullets.map((bullet) => (
                    <div key={bullet} className="flex items-center gap-2 text-slate-200">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{bullet}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div
                data-testid="full-motion-upgrade-callout"
                className="lg:col-span-6 rounded-2xl border border-white/15 bg-black/45 p-5 sm:p-7 space-y-4 shadow-xl shadow-black/40"
              >
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  <Heart className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>{convCopy.studioLadder.fullMotionCardBadge}</span>
                </div>
                <h3 className="font-serif text-xl sm:text-2xl font-semibold text-white leading-snug">
                  {convCopy.fullMotionUpgrade.heading}
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {txt(convCopy.fullMotionUpgrade.body)}
                </p>
                <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => openOrderModal(EXPRESS_SHOWCASE_OFFERS[0])}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#E6BE7E] to-[#C9974F] hover:from-[#F2D098] hover:to-[#D8A75E] px-4 py-2.5 text-xs font-semibold !text-[#090B12] shadow-md shadow-[#C9974F]/20 transition"
                  >
                    <span className="!text-[#090B12] font-semibold">
                      {txt(convCopy.fullMotionUpgrade.primaryCta)}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 !text-[#090B12] rtl:rotate-180" />
                  </button>
                  <button
                    type="button"
                    data-testid="cta-request-pm-upgrade"
                    onClick={() => openInquiryModal('pm_full_motion_upgrade')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-4 py-2.5 text-xs font-semibold text-emerald-200 hover:text-white transition"
                  >
                    <span>{convCopy.fullMotionUpgrade.secondaryCta}</span>
                    <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="py-16 sm:py-24 border-t border-white/[0.07]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-10">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#DFB473] mb-2">
              {copy.faq.eyebrow}
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-white">
              {copy.faq.heading}
            </h2>
          </div>

          <div className="space-y-3">
            {copy.faq.items.map((item, idx) => {
              const isOpen = openFaqIdx === idx
              return (
                <div
                  key={item.q}
                  className="rounded-2xl border border-white/10 bg-[#0C101B] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-start"
                  >
                    <span className="text-sm sm:text-base font-medium text-white">
                      {txt(item.q)}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#DFB473] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 text-sm text-slate-300 leading-relaxed border-t border-white/[0.06] pt-3">
                      {txt(item.a)}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Clean Visual Divider + Upgraded White-Label Operator Conversion Block */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <hr className="border-t border-white/15" />
      </div>

      <section
        data-testid="white-label-operator-block"
        className="py-14 sm:py-20 bg-gradient-to-b from-[#06080E] via-[#09111B] to-[#05070C]"
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-[#0D1824] via-[#0A101B] to-[#070B12] p-6 sm:p-10 shadow-2xl shadow-black/50 space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{convCopy.operatorFooter.eyebrow}</span>
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-semibold text-white leading-tight">
              {convCopy.operatorFooter.heading}
            </h2>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-3xl">
              {convCopy.operatorFooter.body}
            </p>
            <div className="pt-2 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
              <Link
                href={getSignupUrlForTier('pro')}
                data-testid="cta-launch-branded-studio"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 hover:from-emerald-300 hover:to-teal-200 px-6 py-3 text-xs sm:text-sm font-semibold !text-[#090B12] shadow-lg shadow-emerald-500/20 transition"
              >
                <span className="!text-[#090B12] font-semibold">
                  {convCopy.operatorFooter.primaryCta}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0 !text-[#090B12] rtl:rotate-180" />
              </Link>
              <button
                type="button"
                data-testid="cta-book-operator-walkthrough"
                onClick={() => openInquiryModal('operator_walkthrough')}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-white/20 hover:border-[#DFB473]/60 bg-white/[0.03] hover:bg-white/[0.07] px-6 py-3 text-xs sm:text-sm font-semibold text-slate-100 hover:text-white transition"
              >
                <span>{convCopy.operatorFooter.secondaryCta}</span>
                <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Keepsake Cinema Consumer Footer (crisp & uncluttered) */}
      <footer className="border-t border-white/10 bg-[#05070C]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Film className="w-4 h-4 text-[#DFB473] shrink-0" />
              <span className="font-serif text-lg font-semibold text-white">
                {SHOWCASE_BRAND_SNAPSHOT.brandName}
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-[#DFB473] shrink-0" />
              <span>{copy.modal.whopRefBadge}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => openOrderModal(EXPRESS_SHOWCASE_OFFERS[0])}
              className="rounded-full bg-[#DFB473] hover:bg-[#F0CB92] px-5 py-2.5 text-xs sm:text-sm font-semibold !text-[#090B12] transition"
            >
              <span className="!text-[#090B12] font-semibold">{txt(copy.footer.primaryCta)}</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Whop MoR Blueprint Pass Checkout Modal */}
      {checkoutOffer && (() => {
        const selectedOfferCopy = copy.occasions.offers[checkoutOffer.id]
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-modal-title"
          >
            <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-[#DFB473]/30 bg-[#0B0F1A] shadow-2xl my-4 sm:my-8">
              <button
                type="button"
                onClick={() => setCheckoutOffer(null)}
                aria-label="Close order modal"
                className="absolute top-4 end-4 z-10 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="grid grid-cols-1 md:grid-cols-12">
                {/* Order Summary Sidebar */}
                <div className="md:col-span-5 bg-gradient-to-b from-[#151B2D] to-[#0B0F1A] p-6 pe-14 md:pe-6 border-b md:border-b-0 md:border-e border-white/10 flex flex-col justify-between gap-5">
                  <div className="space-y-3">
                    <span className="inline-flex items-center rounded-full bg-[#DFB473]/15 border border-[#DFB473]/35 px-2.5 py-0.5 text-[11px] font-semibold text-[#F0CB92]">
                      {copy.modal.stepBadge}
                    </span>
                    <h3
                      id="checkout-modal-title"
                      className="font-serif text-xl font-semibold text-white"
                    >
                      {selectedOfferCopy.title}
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {selectedOfferCopy.runtimeLabel} · {selectedOfferCopy.turnaroundLabel}
                    </p>
                  </div>

                  <div className="space-y-2.5 rounded-2xl border border-white/10 bg-black/30 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2 text-slate-200">
                      <span>{copy.modal.linePass}</span>
                      <span className="font-bold text-[#F0CB92] shrink-0">
                        {fmt(EXPRESS_BLUEPRINT_PASS_USD)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-slate-400">
                      <span>{copy.modal.lineBalance}</span>
                      <span className="shrink-0">{fmt(checkoutOffer.balanceDueUsd)}</span>
                    </div>
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-white font-semibold">
                      <span>{copy.modal.lineTotal}</span>
                      <span className="shrink-0">{fmt(checkoutOffer.totalPriceUsd)}</span>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-400 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-slate-300">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#DFB473] shrink-0" />
                      <span>{copy.modal.whopNotice}</span>
                    </div>
                    {currencyCfg.code !== 'USD' && (
                      <p className="text-[#F0CB92]/80">{copy.modal.currencyNote}</p>
                    )}
                    <p>{copy.modal.instantLinkNote}</p>
                  </div>
                </div>

                {/* Customer Form */}
                <form onSubmit={handleCheckoutSubmit} className="md:col-span-7 p-6 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {copy.modal.fieldOccasion}
                    </label>
                    <select
                      value={checkoutOffer.id}
                      onChange={(e) => {
                        const next = EXPRESS_SHOWCASE_OFFERS.find((o) => o.id === e.target.value)
                        if (next) setCheckoutOffer(next)
                      }}
                      className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-[#DFB473] focus:outline-none"
                    >
                      {EXPRESS_SHOWCASE_OFFERS.map((o) => {
                        const oCopy = copy.occasions.offers[o.id]
                        return (
                          <option key={o.id} value={o.id}>
                            {oCopy.title} ({fmt(o.totalPriceUsd)} {copy.modal.totalOptionSuffix} ·{' '}
                            {fmt(o.blueprintPassUsd)} {copy.modal.todayOptionSuffix})
                          </option>
                        )
                      })}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {copy.modal.fieldTitle}
                    </label>
                    <input
                      type="text"
                      value={honoreeOrTitle}
                      onChange={(e) => setHonoreeOrTitle(e.target.value)}
                      placeholder={selectedOfferCopy.titlePlaceholder}
                      className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#DFB473] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        {copy.modal.fieldName}
                      </label>
                      <input
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder={copy.modal.fieldNamePlaceholder}
                        className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#DFB473] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        {copy.modal.fieldLanguage}
                      </label>
                      <select
                        value={checkoutLocale}
                        onChange={(e) =>
                          setCheckoutLocale(resolveClientPortalLocale(e.target.value))
                        }
                        className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-[#DFB473] focus:outline-none"
                      >
                        {SUPPORTED_CLIENT_PORTAL_LOCALES.map((loc) => (
                          <option key={loc.code} value={loc.code}>
                            {loc.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 -mt-1.5 leading-relaxed">
                    {copy.modal.fieldLanguageHint}
                  </p>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {copy.modal.fieldEmail}
                    </label>
                    <input
                      type="email"
                      required
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder={copy.modal.fieldEmailPlaceholder}
                      className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#DFB473] focus:outline-none"
                    />
                  </div>

                  {checkoutError && (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                      {checkoutError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submittingCheckout}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#E6BE7E] to-[#C9974F] hover:from-[#F2D098] hover:to-[#D8A75E] disabled:opacity-60 px-5 py-3.5 text-sm font-semibold !text-[#090B12] shadow-lg shadow-[#C9974F]/25 transition"
                  >
                    {submittingCheckout
                      ? copy.modal.submitBusy
                      : `${copy.modal.submitIdlePrefix} ${fmt(EXPRESS_BLUEPRINT_PASS_USD)}`}
                    {!submittingCheckout && (
                      <ArrowRight className="w-4 h-4 shrink-0 !text-[#090B12] rtl:rotate-180" />
                    )}
                  </button>
                  <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#DFB473] shrink-0" />
                    <span>{copy.modal.whopRefBadge}</span>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Dedicated PM Full-Motion Upgrade & Operator Walkthrough Inquiry Modal */}
      {inquiryModalType && (() => {
        const isWalkthrough = inquiryModalType === 'operator_walkthrough'
        return (
          <div
            data-testid={isWalkthrough ? 'operator-walkthrough-modal' : 'pm-upgrade-modal'}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="showcase-inquiry-title"
          >
            <div className="relative w-full max-w-lg rounded-3xl border border-emerald-400/30 bg-[#0B0F1A] p-6 sm:p-7 shadow-2xl my-4">
              <button
                type="button"
                onClick={() => setInquiryModalType(null)}
                aria-label="Close inquiry modal"
                className="absolute top-4 end-4 z-10 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="space-y-2 pe-10">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>
                    {isWalkthrough
                      ? 'White-Label Operator Walkthrough'
                      : 'Studio Director Tier · PM Full-Motion Upgrade'}
                  </span>
                </span>
                <h3
                  id="showcase-inquiry-title"
                  className="font-serif text-xl sm:text-2xl font-semibold text-white leading-snug"
                >
                  {isWalkthrough
                    ? 'Book a SceneFlow White-Label Walkthrough'
                    : 'Request PM-Directed Full-Motion Upgrade'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {isWalkthrough
                    ? 'Walk through custom domain deployment, Whop MoR margin payouts, niche locking, and PM handoff workflows with our operator team.'
                    : 'Share your Blueprint or Express 4K reference—a dedicated Studio Production Manager will scope your Full-Motion AI scenes and live-action integration with zero rework.'}
                </p>
              </div>

              {inquirySubmitted ? (
                <div
                  data-testid="inquiry-confirmation"
                  className="mt-5 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-5 space-y-3"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>
                      {isWalkthrough
                        ? 'Walkthrough Request Received'
                        : 'PM Full-Motion Upgrade Request Received'}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                    {isWalkthrough
                      ? `Thanks, ${inquiryName}! Our SceneFlow Studio operator team will reach out to ${inquiryEmail} within 1 business day with live walkthrough times.`
                      : `Thanks, ${inquiryName}! A SceneFlow Studio Production Manager will review your request and follow up at ${inquiryEmail} with custom Full-Motion options.`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setInquiryModalType(null)}
                    className="inline-flex items-center justify-center rounded-full bg-emerald-400 hover:bg-emerald-300 px-5 py-2 text-xs font-semibold !text-[#090B12] transition"
                  >
                    <span className="!text-[#090B12] font-semibold">Back to Storefront</span>
                  </button>
                </div>
              ) : (
                <form onSubmit={handleInquirySubmit} className="mt-5 space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Your Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={inquiryName}
                        onChange={(e) => setInquiryName(e.target.value)}
                        placeholder="Alex Rivera"
                        className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        value={inquiryEmail}
                        onChange={(e) => setInquiryEmail(e.target.value)}
                        placeholder="you@studio.com"
                        className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      {isWalkthrough
                        ? 'Your Brand or Custom Domain (optional)'
                        : 'Blueprint / Order Reference or Film Title (optional)'}
                    </label>
                    <input
                      type="text"
                      value={inquiryRefOrBrand}
                      onChange={(e) => setInquiryRefOrBrand(e.target.value)}
                      placeholder={
                        isWalkthrough
                          ? 'e.g. legacyfilms.co or Apex Real Estate Media'
                          : 'e.g. Harbor Books 50th Anniversary or Order #KC-...'
                      }
                      className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      {isWalkthrough ? 'Target Storefront Niche Preset' : 'Full-Motion Scope'}
                    </label>
                    <select
                      value={inquiryScope}
                      onChange={(e) => setInquiryScope(e.target.value)}
                      className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                    >
                      {isWalkthrough ? (
                        <>
                          <option value="All 4 Verticals (Turnkey Multi-Niche)">
                            All 4 Verticals (Turnkey Multi-Niche)
                          </option>
                          <option value="Weddings, Memoirs & Life Milestones">
                            Weddings, Memoirs &amp; Life Milestones
                          </option>
                          <option value="Luxury Real Estate & Brokerages">
                            Luxury Real Estate &amp; Brokerages
                          </option>
                          <option value="Clinics, Founders & Brand Stories">
                            Clinics, Founders &amp; Brand Stories
                          </option>
                          <option value="Corporate Training & SOPs">
                            Corporate Training &amp; SOPs
                          </option>
                        </>
                      ) : (
                        <>
                          <option value="Key Chapters + Live-Action Integration">
                            Upgrade Key Chapters to Full-Motion AI Video
                          </option>
                          <option value="Full-Motion Feature + Live-Filmed Interviews">
                            Full-Motion Feature + Live-Filmed Interviews
                          </option>
                          <option value="Custom Commercial / Broadcast Finish">
                            Custom Commercial / Broadcast Finish
                          </option>
                        </>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      {isWalkthrough
                        ? 'Monthly Volume & Preferred Timeframe (optional)'
                        : 'Chapters, Event Date, or Creative Notes (optional)'}
                    </label>
                    <textarea
                      rows={3}
                      value={inquiryNotes}
                      onChange={(e) => setInquiryNotes(e.target.value)}
                      placeholder={
                        isWalkthrough
                          ? 'Tell us your target launch date or questions about custom domains & Whop payouts...'
                          : 'Share your screening date or which moments you want animated in Full Motion...'
                      }
                      className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>

                  {inquiryError && (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                      {inquiryError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submittingInquiry}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 hover:from-emerald-300 hover:to-teal-200 disabled:opacity-60 px-5 py-3 text-sm font-semibold !text-[#090B12] shadow-lg shadow-emerald-500/20 transition"
                  >
                    <span className="!text-[#090B12] font-semibold">
                      {submittingInquiry
                        ? 'Submitting Request...'
                        : isWalkthrough
                          ? 'Request Operator Walkthrough'
                          : 'Send PM Upgrade Request'}
                    </span>
                    {!submittingInquiry && (
                      <ArrowRight className="w-4 h-4 shrink-0 !text-[#090B12] rtl:rotate-180" />
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        )
      })()}
    </div>
  )
}

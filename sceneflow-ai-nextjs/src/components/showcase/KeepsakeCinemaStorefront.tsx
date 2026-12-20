'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Award,
  BarChart3,
  Check,
  ChevronDown,
  Clock,
  Columns2,
  Compass,
  ExternalLink,
  Film,
  Globe,
  Layers,
  Lock,
  Map,
  MapPin,
  MessageSquare,
  Mic,
  Palette,
  Play,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  Users,
  Volume2,
  Wand2,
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
import { Room360Viewer } from '@/components/property-tours/Room360Viewer'
import { CONDO_SHOWCASE_MANIFEST } from '@/lib/propertyTours/condoMediaManifest'
import { FLAGSHIP_SHOWCASE_MANIFEST } from '@/lib/propertyTours/flagshipMediaManifest'
import { getDemoMediaUrl } from '@/lib/propertyTours/demoMediaUrls'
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

const LOCALE_STORAGE_KEY = 'vantage_showcase_locale'

export interface KeepsakeCinemaStorefrontProps {
  initialLocale?: ClientPortalLocale
  hasExplicitLocaleParam?: boolean
}

const REAL_ESTATE_10_CAPABILITIES = [
  {
    icon: ShieldCheck,
    tag: 'MLS Safe',
    title: '1-Click MLS Unbranded (?unbranded=1)',
    desc: 'Dual links: strips agent logos & CTAs for Zillow/Realtor.com/Redfin MLS feeds while keeping branded links for YouTube & social.',
  },
  {
    icon: Wand2,
    tag: 'Nano Banana 3',
    title: 'AI Auto-Prep Raw Agent Photos',
    desc: 'Auto-HDR, Blue Sky, Day-to-Dusk Twilight & 2D Declutter exported straight into your AB 723 Compliance ZIP.',
  },
  {
    icon: Film,
    tag: 'Veo 3.1 I2V',
    title: '1-Click Living Motion Clips',
    desc: '8-second photorealistic lifestyle loops (Family Gathering, Sunset Cocktails, Weekend Living) anchored to each room.',
  },
  {
    icon: Map,
    tag: 'Synced SVG',
    title: 'Interactive 2D Floor Plan',
    desc: 'Clickable room schematic synced live with 360° room jumps & sq ft / m² dimensions — zero LiDAR rig required.',
  },
  {
    icon: MessageSquare,
    tag: 'Zero Hallucination',
    title: '24/7 AI Property Concierge',
    desc: 'Answers HOA, taxes, parking & school questions strictly from verified listing specs with inline citations.',
  },
  {
    icon: Smartphone,
    tag: '0 Extra API Cost',
    title: '9:16 Social Reel Factory',
    desc: 'In-browser vertical WebM reel + .srt caption & localized hashtag generator for TikTok, Reels & Shorts.',
  },
  {
    icon: Globe,
    tag: '11 Languages + RTL',
    title: 'Global Buyer Localization',
    desc: 'EN · ES · JA · TH · ZH · AR (RTL) · FR · DE · KO · PT · RU with Chirp 3 HD voices, native currencies & m².',
  },
  {
    icon: BarChart3,
    tag: 'Seller Proof',
    title: 'Buyer-Intent Analytics',
    desc: 'Room dwell heatmaps, top Virtual Staging styles, language mix & 1-click Copy Seller Activity Report.',
  },
  {
    icon: MapPin,
    tag: 'Location Intel',
    title: 'Neighborhood Intelligence',
    desc: 'Walkability, transit, dining & school scores with nearby lifestyle cards for relocating buyers.',
  },
  {
    icon: Palette,
    tag: 'Lead Capture',
    title: 'Buyer “Design My Room”',
    desc: 'Lead-gated custom room staging with localized budget estimates that delivers verified buyer contact info.',
  },
] as const

export function VantageVideoStorefront({
  initialLocale = 'en',
  hasExplicitLocaleParam = false,
}: KeepsakeCinemaStorefrontProps = {}) {
  const [uiLocale, setUiLocale] = useState<ClientPortalLocale>(initialLocale)
  const [showOperatorBanner, setShowOperatorBanner] = useState(true)
  const [deliveryEtaText, setDeliveryEtaText] = useState<string | null>(null)
  const [langMenuOpen, setLangMenuOpen] = useState(false)
  const [activeCategory, setActiveCategory] = useState<'all' | ShowcaseCategoryId>('all')
  const [activeReelIdx, setActiveReelIdx] = useState(0)
  // Default to flagship Motion Video Master; toggle anytime to 4K Visual Review / Automated Master ($149-$249)
  const [demoFormat, setDemoFormat] = useState<ShowcaseDemoFormat>('fullMotion')
  const [cardFormatOverrides, setCardFormatOverrides] = useState<
    Partial<Record<ShowcaseOfferId, ShowcaseDemoFormat>>
  >({})
  const [isPlayingReel, setIsPlayingReel] = useState(false)
  const [playingCardId, setPlayingCardId] = useState<ShowcaseOfferId | null>(null)
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0)

  // Embedded Live True-Space 360° Real Estate Orbiter state ($185K Condo <-> $2.45M Residence)
  const condoRooms = useMemo(() => Object.values(CONDO_SHOWCASE_MANIFEST.rooms), [])
  const flagshipRooms = useMemo(() => Object.values(FLAGSHIP_SHOWCASE_MANIFEST.rooms), [])
  const [showcase360Mode, setShowcase360Mode] = useState<'condo' | 'flagship'>(
    () => (flagshipRooms.length > 0 ? 'flagship' : 'condo')
  )
  const active360Rooms =
    showcase360Mode === 'condo' && condoRooms.length > 0 ? condoRooms : flagshipRooms
  const [active360RoomId, setActive360RoomId] = useState<string>(
    flagshipRooms[0]?.id ?? condoRooms[0]?.id ?? 'flagship-living'
  )
  const [selected360StyleByRoom, setSelected360StyleByRoom] = useState<Record<string, string>>({})
  const [compare360Active, setCompare360Active] = useState(false)

  const active360Room = useMemo(
    () => active360Rooms.find((r) => r.id === active360RoomId) ?? active360Rooms[0],
    [active360Rooms, active360RoomId]
  )
  const active360DecorLayers = active360Room?.decorLayers ?? []
  const selected360Style = selected360StyleByRoom[active360Room?.id ?? ''] ?? 'as_is'
  const active360Layer =
    active360DecorLayers.find((l) => l.style === selected360Style) ?? active360DecorLayers[0]
  const active360PanoramaUrl =
    active360Layer?.panoramaUrl ||
    active360Room?.asIsMasterUrl ||
    getDemoMediaUrl('pano-great-room-coastal-360.webp')
  const active360AsIsUrl =
    active360Room?.asIsMasterUrl || getDemoMediaUrl('pano-great-room-coastal-360.webp')
  const isShowingModified360 = Boolean(active360Layer && active360Layer.style !== 'as_is')
  const effectiveCompare360 = compare360Active && isShowingModified360

  const handleSwitch360Property = (mode: 'condo' | 'flagship') => {
    setShowcase360Mode(mode)
    setCompare360Active(false)
    const nextList = mode === 'condo' && condoRooms.length > 0 ? condoRooms : flagshipRooms
    if (nextList[0]) setActive360RoomId(nextList[0].id)
  }

  // Checkout modal state
  const [checkoutOffer, setCheckoutOffer] = useState<ExpressShowcaseOffer | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')
  const [honoreeOrTitle, setHonoreeOrTitle] = useState('')
  const [checkoutLocale, setCheckoutLocale] = useState<ClientPortalLocale>(initialLocale)
  const [submittingCheckout, setSubmittingCheckout] = useState(false)
  const [checkoutError, setCheckoutError] = useState<string | null>(null)

  // Inquiry modal state (PM Full-Motion Upgrade vs. Operator Walkthrough)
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

  // Compute live local same-day delivery window client-side after SSR hydration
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
    convCopy.reelAnchors[activeReel.videoSlug as ShowcaseVideoSlug] ?? convCopy.reelAnchors.realestate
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

  const openInquiryModal = (
    type: 'pm_full_motion_upgrade' | 'operator_walkthrough',
    presetScope?: string
  ) => {
    setInquiryModalType(type)
    setInquiryError(null)
    setInquirySubmitted(false)
    setInquiryScope(
      presetScope ||
        (type === 'operator_walkthrough'
          ? 'All 4 Verticals (Turnkey Multi-Niche)'
          : 'Key Chapters + Live-Action Integration')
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
      className="landing-surface min-h-screen overflow-x-clip bg-[#05080F] text-slate-100 antialiased selection:bg-cyan-400/25 selection:text-white"
    >
      {/* Dismissible White-Label Operator Demo Ribbon */}
      {showOperatorBanner && (
        <div
          data-testid="operator-demo-bar"
          role="region"
          aria-label="SceneFlow Studio white-label demo notice"
          className="border-b border-white/[0.08] bg-slate-950/95 text-[11px] sm:text-xs"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300 shrink-0">
                <span className="inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>{convCopy.operatorBar.badge}</span>
              </span>
              <span className="hidden lg:inline text-slate-600">·</span>
              <span className="hidden lg:inline text-slate-400 truncate">
                {convCopy.operatorBar.body}
              </span>
              <Link
                href="/#white-label-studios"
                className="inline-flex items-center gap-1 font-semibold text-cyan-300 hover:text-white transition whitespace-nowrap"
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

      {/* Refined Modern Agency Header — Vantage Video Studio */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#05080F]/85 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 sm:py-0 sm:h-16 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4">
          {/* Brand Emblem & Name */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 shrink-0 rounded-xl bg-gradient-to-br from-cyan-400 via-teal-400 to-emerald-400 flex items-center justify-center shadow-lg shadow-cyan-500/20 ring-1 ring-white/20">
              <Film className="w-4.5 h-4.5 text-[#05080F]" />
            </div>
            <div className="min-w-0">
              <span className="text-base sm:text-lg font-bold tracking-tight text-white block leading-tight">
                {SHOWCASE_BRAND_SNAPSHOT.brandName}
              </span>
              <span className="block sm:hidden text-[10px] font-medium text-slate-400 leading-tight">
                {copy.brandSubtitleMobile}
              </span>
              <span className="hidden sm:block text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400 leading-tight">
                {copy.brandSubtitleDesktop}
              </span>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-[13px] font-medium shrink-0">
            <a href="#occasions" className="text-slate-300 hover:text-white transition whitespace-nowrap">
              {copy.nav.occasions}
            </a>
            <a
              href="#immersive-tour-addon"
              className="inline-flex items-center gap-1.5 text-cyan-300 hover:text-white transition whitespace-nowrap"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
              <span>360° Real Estate</span>
            </a>
            <a
              href="#studio-craft"
              className="text-slate-300 hover:text-white transition whitespace-nowrap"
            >
              4K Blueprints
            </a>
            <a href="#how-it-works" className="text-slate-300 hover:text-white transition whitespace-nowrap">
              {copy.nav.howItWorks}
            </a>
            <a href="#express-4k" className="text-slate-300 hover:text-white transition whitespace-nowrap">
              {copy.nav.expressQuality}
            </a>
            <a href="#faq" className="text-slate-300 hover:text-white transition whitespace-nowrap">
              {copy.nav.faq}
            </a>
          </nav>

          {/* Language Switcher + Primary Action */}
          <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-2.5 border-t border-white/[0.06] pt-2 sm:border-t-0 sm:pt-0 shrink-0">
            <div ref={langMenuRef} className="relative">
              <button
                type="button"
                aria-label="Select language and currency"
                aria-expanded={langMenuOpen}
                onClick={() => setLangMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.08] px-3 py-1.5 text-xs font-medium text-slate-200 transition whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>{copy.shortCode}</span>
                <span className="text-slate-400">· {currencyCfg.code}</span>
                <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
              </button>

              {langMenuOpen && (
                <div
                  role="menu"
                  className="absolute start-0 sm:start-auto sm:end-0 mt-2 w-52 max-h-[340px] overflow-y-auto rounded-2xl border border-white/15 bg-[#0A0F1C] p-1.5 shadow-2xl shadow-black/80 z-50"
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
                            ? 'bg-cyan-500/15 text-cyan-200 font-semibold'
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
              onClick={() => openOrderModal(activeReelOffer)}
              className="inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap rounded-full bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 hover:opacity-95 px-4 sm:px-5 py-2 text-xs sm:text-[13px] font-bold !text-[#05080F] shadow-lg shadow-cyan-500/20 transition"
            >
              <span className="sm:hidden !text-[#05080F] font-bold">{txt(copy.nav.ctaMobile)}</span>
              <span className="hidden sm:inline !text-[#05080F] font-bold">{txt(copy.nav.ctaDesktop)}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0 !text-[#05080F] rtl:rotate-180" />
            </button>
          </div>
        </div>

        {/* Mobile Quick-Jump Strip (< lg) */}
        <nav
          aria-label="Storefront section quick navigation"
          className="lg:hidden flex items-center gap-1.5 overflow-x-auto border-t border-white/[0.06] px-4 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <a
            href="#occasions"
            className="shrink-0 whitespace-nowrap rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-slate-200"
          >
            {copy.nav.occasions}
          </a>
          <a
            href="#immersive-tour-addon"
            className="shrink-0 whitespace-nowrap rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-200"
          >
            360° Real Estate
          </a>
          <a
            href="#studio-craft"
            className="shrink-0 whitespace-nowrap rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-slate-200"
          >
            4K Blueprints
          </a>
          <a
            href="#how-it-works"
            className="shrink-0 whitespace-nowrap rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-slate-200"
          >
            {copy.nav.howItWorks}
          </a>
          <a
            href="#faq"
            className="shrink-0 whitespace-nowrap rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-slate-200"
          >
            {copy.nav.faq}
          </a>
        </nav>
      </header>

      {/* =====================================================================
          HERO: Clean, Spacious, Dual-Vertical (Real Estate 360° + 4K Cinema)
         ===================================================================== */}
      <section className="relative overflow-hidden pt-10 pb-14 sm:pt-16 sm:pb-20">
        {/* Ambient Studio Mesh Lighting */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-32 start-1/4 w-[680px] h-[380px] rounded-full bg-cyan-500/[0.09] blur-[130px]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute top-12 end-1/4 w-[520px] h-[340px] rounded-full bg-[#DFB473]/[0.07] blur-[130px]"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left 6 Cols: Crisp Editorial Hierarchy (Zero Clutter) */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-3.5 py-1.5 text-[11px] font-semibold tracking-wide text-cyan-200 backdrop-blur-sm">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>{copy.hero.eyebrow}</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[52px] font-bold tracking-[-0.03em] text-white leading-[1.08]">
                {copy.hero.titlePrefix}
                <span className="bg-gradient-to-r from-cyan-300 via-teal-200 to-[#F2CD8E] bg-clip-text text-transparent">
                  {copy.hero.titleAccent}
                </span>
                {copy.hero.titleSuffix}
              </h1>

              <p className="text-base sm:text-[17px] text-slate-300 leading-relaxed max-w-xl">
                {copy.hero.subtitleLead}
                <span className="text-white font-semibold">{copy.hero.subtitleHighlight1}</span>
                {copy.hero.subtitleMid}
                <span className="text-white font-semibold">{copy.hero.subtitleHighlight2}</span>
                {txt(copy.hero.subtitleEnd)}
              </p>

              {/* Sleek Single-Surface 3-Stat Hairline Strip */}
              <div className="grid grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/[0.09] bg-white/[0.025] backdrop-blur-md">
                <div className="p-3.5 sm:p-4">
                  <div className="text-xl sm:text-2xl font-bold tracking-tight text-cyan-300">
                    {fmt(EXPRESS_BLUEPRINT_PASS_USD)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    {copy.hero.metric1Sub}
                  </div>
                </div>
                <div className="p-3.5 sm:p-4">
                  <div className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                    {fmt(149)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    {copy.hero.metric2Sub}
                  </div>
                </div>
                <div className="p-3.5 sm:p-4">
                  <div className="text-xl sm:text-2xl font-bold tracking-tight text-emerald-300">
                    {copy.hero.metric3Val}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    {copy.hero.metric3Sub}
                  </div>
                </div>
              </div>

              {/* Dual-Flagship Primary Actions */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <button
                  type="button"
                  onClick={() => openOrderModal(activeReelOffer)}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 hover:opacity-95 px-6 py-3.5 text-sm font-bold !text-[#05080F] shadow-xl shadow-cyan-500/20 transition"
                >
                  <span className="!text-[#05080F] font-bold">{txt(copy.hero.primaryCta)}</span>
                  <ArrowRight className="w-4 h-4 shrink-0 !text-[#05080F] rtl:rotate-180" />
                </button>
                <a
                  href="#immersive-tour-addon"
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] hover:border-cyan-400/50 px-5 py-3.5 text-sm font-semibold text-white transition"
                >
                  <Compass className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span>{copy.hero.secondaryCta}</span>
                </a>
              </div>

              {/* Compact Delivery Window + Privacy/Language Trust Footer */}
              <div className="space-y-3 pt-1">
                <div
                  data-testid="same-day-delivery-window"
                  className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.05] px-4 py-2.5 flex flex-col gap-0.5"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                    <span className="inline-flex h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
                    <span>{convCopy.deliveryWindow.badge}</span>
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-200 font-normal truncate">
                      {txt(deliveryEtaText || convCopy.deliveryWindow.ssrDefault)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {convCopy.deliveryWindow.requirements}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    {txt(copy.hero.trustWhop)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    {copy.hero.trustPrivacy}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    {copy.hero.trustLanguages}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  {convCopy.artisanSuperpower}
                </p>
              </div>
            </div>

            {/* Right 6 Cols: Sleek Cinema Monitor + 4-Vertical Switcher + Quick 360° Strip */}
            <div className="lg:col-span-6 space-y-3">
              <div className="rounded-3xl border border-white/[0.11] bg-[#0A0F1C]/90 backdrop-blur-xl p-3.5 sm:p-4 shadow-[0_28px_90px_rgba(0,0,0,0.65)] ring-1 ring-inset ring-white/[0.04] space-y-3">
                {/* Segmented Studio Ladder Format Switcher */}
                <div
                  data-testid="hero-format-toggle"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-[#05080F] p-1"
                >
                  <button
                    type="button"
                    aria-pressed={demoFormat === 'fullMotion'}
                    onClick={() => handleGlobalFormatChange('fullMotion')}
                    className={`rounded-lg px-3 py-2 text-[11px] font-semibold transition flex items-center justify-center text-center leading-tight ${
                      demoFormat === 'fullMotion'
                        ? 'bg-emerald-400 !text-[#05080F] shadow-sm'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className={demoFormat === 'fullMotion' ? '!text-[#05080F] font-semibold' : ''}>
                      {convCopy.studioLadder.fullMotionTabLabel}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={demoFormat === 'express4k'}
                    onClick={() => handleGlobalFormatChange('express4k')}
                    className={`rounded-lg px-3 py-2 text-[11px] font-semibold transition flex items-center justify-center text-center leading-tight ${
                      demoFormat === 'express4k'
                        ? 'bg-[#DFB473] !text-[#05080F] shadow-sm'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className={demoFormat === 'express4k' ? '!text-[#05080F] font-semibold' : ''}>
                      {txt(convCopy.studioLadder.expressTabLabel)}
                    </span>
                  </button>
                </div>

                <p
                  data-testid="studio-ladder-helper"
                  className="px-1 text-[11px] text-slate-400 leading-relaxed"
                >
                  {demoFormat === 'fullMotion'
                    ? convCopy.studioLadder.fullMotionHelper
                    : convCopy.studioLadder.expressHelper}
                </p>

                {/* 16:9 Cinema Preview Frame */}
                <div className="relative aspect-video rounded-2xl overflow-hidden bg-black border border-white/[0.08]">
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
                        className="group absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-t from-black/75 via-black/20 to-black/25 hover:bg-black/40 transition"
                      >
                        <span
                          className={`w-16 h-16 rounded-full group-hover:scale-105 flex items-center justify-center shadow-2xl transition backdrop-blur-md ${
                            demoFormat === 'fullMotion'
                              ? 'bg-emerald-400/95 group-hover:bg-emerald-300 shadow-emerald-500/35'
                              : 'bg-[#E5BA73]/95 group-hover:bg-[#F2CD8E] shadow-[#DFB473]/35'
                          }`}
                        >
                          <Play className="w-7 h-7 ms-0.5 fill-current !text-[#05080F]" />
                        </span>
                        <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-black/70 border border-white/15 px-3.5 py-1 text-xs font-medium text-white backdrop-blur-md">
                          <Volume2
                            className={`w-3.5 h-3.5 ${
                              demoFormat === 'fullMotion' ? 'text-emerald-400' : 'text-[#E5BA73]'
                            }`}
                          />
                          {demoFormat === 'fullMotion'
                            ? fmtToggle.watchFullMotionPrefix
                            : fmtToggle.watchExpressPrefix}{' '}
                          · {activeReel.label}
                        </span>
                      </button>
                    </>
                  )}
                </div>

                {/* 4-Vertical Reel Selector (Real Estate + Life Stories + Brand + Training) */}
                <div className="grid grid-cols-2 gap-2">
                  {copy.theater.tabs.map((tab, idx) => {
                    const isSelected = idx === activeReelIdx
                    const isRe = tab.videoSlug === 'realestate'
                    const fullTooltip = `${tab.label} (${fmt(tab.priceUsd)}) — ${tab.caption}`
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        title={fullTooltip}
                        aria-label={fullTooltip}
                        onClick={() => handleSelectReel(idx)}
                        className={`rounded-xl px-3 py-2 text-start text-xs transition border flex items-center justify-between gap-2 ${
                          isSelected
                            ? isRe
                              ? 'border-cyan-400/60 bg-cyan-500/12 text-white font-semibold'
                              : 'border-[#DFB473]/60 bg-[#DFB473]/12 text-white font-semibold'
                            : 'border-white/[0.08] bg-white/[0.02] text-slate-300 hover:text-white hover:border-white/20'
                        }`}
                      >
                        <span className="truncate">{tab.label}</span>
                        <span
                          className={`text-[10px] font-semibold shrink-0 ${
                            isRe ? 'text-cyan-300' : 'text-[#F0CB92]'
                          }`}
                        >
                          {fmt(tab.priceUsd)}
                        </span>
                      </button>
                    )
                  })}
                </div>

                {/* Compact Conversion Anchor Bar */}
                <div
                  data-testid="hero-reel-conversion-bar"
                  className="rounded-xl border border-white/[0.08] bg-[#060A13] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-1.5 text-[11px]">
                      <span className="font-semibold text-cyan-300">{convCopy.occasionLabel}:</span>
                      <span className="text-white font-medium truncate">{activeReelAnchor.occasion}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Upload className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">{activeReelAnchor.inputRequired}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openOrderModal(activeReelOffer)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-full bg-white hover:bg-slate-100 px-3.5 py-1.5 text-xs font-bold !text-[#05080F] transition shrink-0 whitespace-nowrap"
                  >
                    <span className="!text-[#05080F] font-bold">{convCopy.startLikeThisCta}</span>
                    <ArrowRight className="w-3.5 h-3.5 !text-[#05080F] rtl:rotate-180" />
                  </button>
                </div>
              </div>

              {/* Instant Live True-Space 360° Property Tour Launch Strip */}
              <div className="rounded-2xl border border-cyan-500/20 bg-cyan-950/20 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-200">
                  <Compass className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>Live 360° Real Estate Demos:</span>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href="/tour/condo"
                    target="_blank"
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 transition"
                  >
                    <span>$185K Condo</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                  <Link
                    href="/tour/flagship"
                    target="_blank"
                    className="inline-flex items-center gap-1 rounded-full border border-cyan-400/35 bg-cyan-500/10 hover:bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 transition"
                  >
                    <span>$2.45M Residence</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                  <Link
                    href="/tour/condo?unbranded=1"
                    target="_blank"
                    className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.04] hover:bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition"
                  >
                    <span>MLS ?unbranded=1</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          LIVE INTERACTIVE TRUE-SPACE 360° REAL ESTATE SHOWCASE
          Replaces stale static Malibu image with live draggable Room360Viewer
          + 10-Capability Global Real Estate AI Suite!
         ===================================================================== */}
      <section
        id="immersive-tour-addon"
        data-testid="storefront-immersive-tour-addon"
        className="scroll-mt-20 py-16 sm:py-22 border-t border-white/[0.07] bg-gradient-to-b from-[#070C17] via-[#060A14] to-[#05080F]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-3xl space-y-3">
              <div className="inline-flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  <span>Flagship Real Estate Vertical · True-Space 360° &amp; Property Cinema</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                  In Addition to Promo &amp; Master Videos
                </span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight">
                4 Raw Room Photos to{' '}
                <span className="bg-gradient-to-r from-cyan-300 via-teal-200 to-emerald-300 bg-clip-text text-transparent">
                  Interactive 360° Rooms, Living Motion &amp; MLS-Safe Portals
                </span>
              </h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                Drag 360° live below and switch Virtual Declutter &amp; Decor layers with 0px
                architectural shift. Every listing ships with an{' '}
                <strong className="text-emerald-300">Unbranded MLS URL (?unbranded=1)</strong> for
                Zillow/Realtor.com/Redfin alongside a Branded Portal with 2D Floor Plan, 24/7 AI
                Concierge, 9:16 Social Reels, and 11 global buyer languages (including Arabic RTL).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                href="/tour/flagship"
                target="_blank"
                data-testid="storefront-immersive-tour-demo-link"
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 hover:opacity-95 px-5 py-2.5 text-xs sm:text-sm font-bold !text-[#05080F] shadow-lg shadow-cyan-500/20 transition"
              >
                <Compass className="w-4 h-4 !text-[#05080F]" />
                <span className="!text-[#05080F] font-bold">Launch Live Tour Demo</span>
                <ExternalLink className="w-3.5 h-3.5 !text-[#05080F]" />
              </Link>
              <button
                type="button"
                data-testid="storefront-immersive-tour-quote-btn"
                onClick={() =>
                  openInquiryModal(
                    'pm_full_motion_upgrade',
                    'Real Estate Master Video + SceneFlow Immersive Tour™ Add-On'
                  )
                }
                className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] hover:border-cyan-400/50 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white transition"
              >
                <span>Add to Real Estate Quote</span>
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            </div>
          </div>

          {/* Embedded Live Draggable 360° Stage Card */}
          <div className="rounded-3xl border border-white/[0.1] bg-[#0A0F1C]/90 p-3.5 sm:p-5 shadow-2xl space-y-3.5">
            {/* Top Property & Room Controls */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="storefront-360-toggle-flagship"
                  onClick={() => handleSwitch360Property('flagship')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition border ${
                    showcase360Mode === 'flagship'
                      ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:text-white'
                  }`}
                >
                  $2.45M Santa Barbara Residence
                </button>
                <button
                  type="button"
                  data-testid="storefront-360-toggle-condo"
                  onClick={() => handleSwitch360Property('condo')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition border ${
                    showcase360Mode === 'condo'
                      ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:text-white'
                  }`}
                >
                  $185K 2BR Urban Condo
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {active360Rooms.map((room) => (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => {
                      setActive360RoomId(room.id)
                      setCompare360Active(false)
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition border ${
                      room.id === active360Room?.id
                        ? 'border-white/30 bg-white/12 text-white'
                        : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:text-white'
                    }`}
                  >
                    {room.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Decor Switcher + Compare Curtain + Deep-Links */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/[0.08] bg-[#060A13] px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 pe-1">
                  <Layers className="w-3.5 h-3.5 text-cyan-400" />
                  360° Decor:
                </span>
                {active360DecorLayers.map((layer) => {
                  const selected = layer.style === (active360Layer?.style ?? 'as_is')
                  const isAsIs = layer.style === 'as_is'
                  return (
                    <button
                      key={layer.id}
                      type="button"
                      onClick={() => {
                        if (!active360Room) return
                        setSelected360StyleByRoom((prev) => ({
                          ...prev,
                          [active360Room.id]: layer.style,
                        }))
                        if (isAsIs) setCompare360Active(false)
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                        selected
                          ? isAsIs
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                            : 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                          : 'border-white/10 bg-white/[0.02] text-slate-300 hover:text-white'
                      }`}
                    >
                      {layer.label}
                    </button>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isShowingModified360 && (
                  <button
                    type="button"
                    onClick={() => setCompare360Active((prev) => !prev)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      effectiveCompare360
                        ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                        : 'border-white/15 bg-white/[0.04] text-slate-200 hover:border-cyan-400/50'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    <span>{effectiveCompare360 ? 'Exit Compare' : 'Compare As-Is'}</span>
                  </button>
                )}
                <Link
                  href="/tour/condo?unbranded=1"
                  target="_blank"
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 transition"
                >
                  <ShieldCheck className="w-3 h-3" />
                  <span>MLS ?unbranded=1</span>
                </Link>
                <Link
                  href="/tour/flagship?lang=ar"
                  target="_blank"
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/10 hover:bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 transition"
                >
                  <Globe className="w-3 h-3" />
                  <span>Arabic RTL (AED)</span>
                </Link>
              </div>
            </div>

            {/* Interactive 360° Canvas */}
            <div className="overflow-hidden rounded-2xl border border-white/[0.1] bg-black h-[340px] sm:h-[440px]">
              <Room360Viewer
                panoramaUrl={active360PanoramaUrl}
                comparePanoramaUrl={isShowingModified360 ? active360AsIsUrl : null}
                compareMode={effectiveCompare360}
                compareLeftLabel="Real Capture (As-Is)"
                compareRightLabel={active360Layer?.label || 'Virtual Staging'}
                preloadUrls={active360DecorLayers.map((l) => l.panoramaUrl)}
                roomName={`${active360Room?.name ?? 'Great Room'} · ${active360Layer?.label ?? 'Real Room (As-Is)'}`}
                enableWheelZoom={false}
                hintText="Drag 360° · Switch decor above · Architecture locked 1:1 to 4 real room photos"
                className="h-full w-full"
              />
            </div>
          </div>

          {/* Complete 10-Capability Real Estate AI Suite Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {REAL_ESTATE_10_CAPABILITIES.map((cap) => {
              const CapIcon = cap.icon
              return (
                <div
                  key={cap.title}
                  className="rounded-2xl border border-white/[0.08] bg-white/[0.025] hover:border-cyan-400/35 p-4 flex flex-col gap-2 transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/12 text-cyan-300 border border-cyan-400/25">
                      <CapIcon className="w-4 h-4" />
                    </span>
                    <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      {cap.tag}
                    </span>
                  </div>
                  <h3 className="text-[13px] font-bold text-white leading-snug">{cap.title}</h3>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{cap.desc}</p>
                </div>
              )
            })}
          </div>

          {/* Everyday Property Accessibility Strip ($150K Condo -> Single-Family -> Luxury Estate) */}
          <div
            data-testid="storefront-immersive-tour-proportional-tiers"
            className="rounded-2xl border border-white/[0.09] bg-white/[0.025] p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-white">
                Built for Every Listing Tier — From $150K Condos to $10M Estates
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <Link
                  href="/for/real-estate"
                  className="font-semibold text-cyan-300 hover:text-white transition"
                >
                  Full Real Estate VSP Suite →
                </Link>
                <Link
                  href="/property-tours"
                  className="font-semibold text-emerald-300 hover:text-white transition"
                >
                  Open Tour Studio Sandbox →
                </Link>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.05] p-3.5 space-y-1">
                <div className="font-bold text-white">2-Bedroom Condo · 4 Rooms (~10–15 min)</div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Living, kitchen, primary suite, balcony + 2D floor plan, MLS ?unbranded=1 link &amp;
                  Weekend Living Motion — accessible for everyday sellers.
                </p>
              </div>
              <div className="rounded-xl border border-cyan-400/20 bg-cyan-500/[0.05] p-3.5 space-y-1">
                <div className="font-bold text-white">Single-Family Home · 5–6 Rooms (~25–30 min)</div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Auto-prepped MLS stills, Before/After kitchen &amp; yard remodel staging, 9:16 social
                  reels, and Neighborhood Schools &amp; Parks cards.
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-1">
                <div className="font-bold text-white">Luxury Estate · 8+ Spaces (45–60 min)</div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Full architectural showcase with Veo Living Events, 11-language Chirp 3 HD narration
                  (incl. Arabic RTL), 24/7 AI Concierge &amp; Buyer Analytics.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          BALANCED MULTI-VERTICAL SERVICES GRID (Real Estate + Memoirs + Brand + Training)
         ===================================================================== */}
      <section
        id="occasions"
        className="scroll-mt-20 py-16 sm:py-22 border-t border-white/[0.07] bg-[#060912]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="space-y-6 mb-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
              <div className="lg:col-span-7 space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-cyan-400">
                  {copy.occasions.eyebrow}
                </p>
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
                  {copy.occasions.heading}
                </h2>
                <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
                  {txt(copy.occasions.subtitle)}
                </p>
              </div>

              <div className="lg:col-span-5">
                <div
                  data-testid="niche-preset-callout"
                  className="rounded-2xl border border-white/[0.08] bg-white/[0.025] px-4 py-3.5 text-xs text-slate-300 leading-relaxed"
                >
                  {convCopy.nichePresetCallout}
                </div>
              </div>
            </div>

            {/* Clean Unified Filter + Format Bar */}
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-2 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
              <div className="grid grid-cols-3 sm:inline-flex w-full md:w-auto rounded-xl bg-[#05080F] p-1 gap-1 border border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => {
                    pauseAllCardVideos()
                    setActiveCategory('all')
                  }}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition text-center whitespace-nowrap ${
                    activeCategory === 'all'
                      ? 'bg-white !text-[#05080F]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {copy.occasions.tabAll}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pauseAllCardVideos()
                    setActiveCategory('commercial')
                  }}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition text-center whitespace-nowrap ${
                    activeCategory === 'commercial'
                      ? 'bg-cyan-400 !text-[#05080F]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {copy.occasions.tabCommercial}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pauseAllCardVideos()
                    setActiveCategory('milestones')
                  }}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition text-center whitespace-nowrap ${
                    activeCategory === 'milestones'
                      ? 'bg-[#E5BA73] !text-[#05080F]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {copy.occasions.tabMilestones}
                </button>
              </div>

              <div
                role="group"
                aria-label="Preview format for service cards"
                className="grid grid-cols-2 sm:inline-flex w-full md:w-auto rounded-xl bg-[#05080F] p-1 gap-1 border border-white/[0.06]"
              >
                <button
                  type="button"
                  aria-pressed={demoFormat === 'fullMotion'}
                  onClick={() => handleGlobalFormatChange('fullMotion')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition text-center whitespace-nowrap ${
                    demoFormat === 'fullMotion'
                      ? 'bg-emerald-400 !text-[#05080F]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {convCopy.studioLadder.fullMotionCardToggle}
                </button>
                <button
                  type="button"
                  aria-pressed={demoFormat === 'express4k'}
                  onClick={() => handleGlobalFormatChange('express4k')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition text-center whitespace-nowrap ${
                    demoFormat === 'express4k'
                      ? 'bg-[#E5BA73] !text-[#05080F]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {convCopy.studioLadder.expressCardToggle}
                </button>
              </div>
            </div>
          </div>

          <div
            className={`grid grid-cols-1 gap-6 items-stretch ${
              visibleOffers.length === 1
                ? 'max-w-2xl mx-auto'
                : visibleOffers.length === 3
                  ? 'md:grid-cols-2 lg:grid-cols-3'
                  : 'md:grid-cols-2'
            }`}
          >
            {visibleOffers.map((offer) => {
              const offerCopy = copy.occasions.offers[offer.id]
              const cardFormat = cardFormatOverrides[offer.id] ?? demoFormat
              const cardVideoUrl = getLocalizedShowcaseVideoUrl(
                offer.videoSlug,
                uiLocale,
                cardFormat
              )
              const isCardPlaying = playingCardId === offer.id
              const cardAnchor =
                convCopy.reelAnchors[offer.videoSlug] ?? convCopy.reelAnchors.realestate
              const isRealEstateCard = offer.id === 'real_estate_express'
              return (
                <div
                  key={offer.id}
                  data-testid={`offer-card-${offer.id}`}
                  className={`group h-full rounded-3xl border overflow-hidden flex flex-col transition-all duration-200 bg-[#0A0F1C]/85 shadow-xl shadow-black/40 ${
                    isRealEstateCard
                      ? 'border-cyan-400/30 hover:border-cyan-400/60'
                      : 'border-white/[0.09] hover:border-white/25'
                  }`}
                >
                  <div className="relative aspect-[16/9] overflow-hidden bg-black shrink-0">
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
                          className="pointer-events-none absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0F1C]/90 via-black/20 to-black/30" />
                        <div
                          className={`pointer-events-none absolute top-3.5 start-3.5 max-w-[calc(100%-1.75rem)] inline-flex items-center rounded-full bg-black/70 border px-3 py-1 text-[11px] font-semibold backdrop-blur-md truncate ${
                            isRealEstateCard
                              ? 'border-cyan-400/45 text-cyan-200'
                              : 'border-[#DFB473]/40 text-[#F0CB92]'
                          }`}
                        >
                          {offerCopy.badge}
                        </div>
                        <button
                          type="button"
                          onClick={() => handlePlayCardVideo(offer.id)}
                          aria-label={`${
                            cardFormat === 'fullMotion'
                              ? fmtToggle.watchFullMotionPrefix
                              : fmtToggle.watchExpressPrefix
                          } — ${offerCopy.title}`}
                          className="absolute inset-0 flex flex-col items-center justify-center hover:bg-black/20 transition"
                        >
                          <span
                            className={`w-13 h-13 sm:w-14 sm:h-14 rounded-full group-hover:scale-105 flex items-center justify-center shadow-2xl transition ${
                              cardFormat === 'fullMotion'
                                ? 'bg-emerald-400/95 group-hover:bg-emerald-300 shadow-emerald-500/35'
                                : 'bg-[#E5BA73]/95 group-hover:bg-[#F2CD8E] shadow-[#DFB473]/35'
                            }`}
                          >
                            <Play className="w-5 h-5 sm:w-6 sm:h-6 ms-0.5 fill-current !text-[#05080F]" />
                          </span>
                          <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-black/70 border border-white/15 px-3 py-0.5 text-[11px] font-medium text-white backdrop-blur-md">
                            <Volume2
                              className={`w-3 h-3 ${
                                cardFormat === 'fullMotion' ? 'text-emerald-400' : 'text-[#E5BA73]'
                              }`}
                            />
                            {cardFormat === 'fullMotion'
                              ? fmtToggle.watchFullMotionPrefix
                              : fmtToggle.watchExpressPrefix}
                          </span>
                        </button>
                      </>
                    )}
                  </div>

                  {/* Per-Card Format Switcher + Input Anchor */}
                  <div className="border-b border-white/[0.07] bg-[#060A13] px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
                    <div
                      role="group"
                      aria-label={`Format switcher for ${offerCopy.title}`}
                      className="inline-flex items-center rounded-full border border-white/10 bg-[#0B101D] p-0.5 gap-0.5"
                    >
                      <button
                        type="button"
                        aria-pressed={cardFormat === 'fullMotion'}
                        onClick={() => handleCardFormatChange(offer.id, 'fullMotion')}
                        className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
                          cardFormat === 'fullMotion'
                            ? 'bg-emerald-400 !text-[#05080F]'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {convCopy.studioLadder.fullMotionCardToggle}
                      </button>
                      <button
                        type="button"
                        aria-pressed={cardFormat === 'express4k'}
                        onClick={() => handleCardFormatChange(offer.id, 'express4k')}
                        className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
                          cardFormat === 'express4k'
                            ? 'bg-[#E5BA73] !text-[#05080F]'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {convCopy.studioLadder.expressCardToggle}
                      </button>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 truncate max-w-[60%]">
                      <Upload className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">{cardAnchor.inputRequired}</span>
                    </span>
                  </div>

                  <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-3.5 flex-1 flex flex-col">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-lg sm:text-xl font-bold tracking-tight text-white leading-snug">
                            {offerCopy.title}
                          </h3>
                          <p className="text-xs text-slate-400 mt-1">{offerCopy.runtimeLabel}</p>
                        </div>
                        <div className="text-end shrink-0">
                          <div className="text-xl sm:text-2xl font-bold tracking-tight text-white leading-none">
                            {fmt(offer.totalPriceUsd)}
                          </div>
                          <div className="text-[10px] font-medium text-slate-400 mt-1 whitespace-nowrap">
                            {fmt(offer.blueprintPassUsd)} + {fmt(offer.balanceDueUsd)}
                          </div>
                        </div>
                      </div>

                      <p className="text-sm text-slate-300 leading-relaxed">
                        {txt(offerCopy.subtitle)}
                      </p>

                      <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2 text-xs text-slate-300">
                        <span className="text-slate-400 font-semibold">
                          {copy.occasions.idealForLabel}{' '}
                        </span>
                        {offerCopy.idealFor}
                      </div>

                      <ul className="space-y-2 flex-1">
                        {offerCopy.deliverables.map((item, idx) => {
                          const isLast = idx === offerCopy.deliverables.length - 1
                          return (
                            <li
                              key={item}
                              className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-200 leading-snug"
                            >
                              {isLast ? (
                                <Globe
                                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                                    isRealEstateCard ? 'text-cyan-400' : 'text-[#E5BA73]'
                                  }`}
                                />
                              ) : (
                                <Check
                                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                                    isRealEstateCard ? 'text-emerald-400' : 'text-[#E5BA73]'
                                  }`}
                                />
                              )}
                              <span>{txt(item)}</span>
                            </li>
                          )
                        })}
                      </ul>

                      {isRealEstateCard && (
                        <div className="rounded-xl border border-cyan-400/25 bg-cyan-500/[0.07] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 text-cyan-100 font-semibold">
                            <Compass className="w-4 h-4 text-cyan-300 shrink-0" />
                            <span>Live True-Space 360° Portals:</span>
                          </span>
                          <div className="flex items-center gap-3 text-[11px] font-semibold">
                            <Link
                              href="/tour/condo"
                              target="_blank"
                              className="inline-flex items-center gap-1 text-emerald-300 hover:text-white"
                            >
                              <span>$185K Condo</span>
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                            <Link
                              href="/tour/flagship"
                              target="_blank"
                              className="inline-flex items-center gap-1 text-cyan-300 hover:text-white"
                            >
                              <span>$2.45M Residence</span>
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-auto pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5 text-xs text-emerald-300 font-medium">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{offerCopy.turnaroundLabel}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openOrderModal(offer)}
                        className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs sm:text-[13px] font-bold !text-[#05080F] shadow-md transition shrink-0 whitespace-nowrap ${
                          isRealEstateCard
                            ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 hover:opacity-95 shadow-cyan-500/20'
                            : 'bg-gradient-to-r from-[#E6BE7E] to-[#C9974F] hover:from-[#F2D098] hover:to-[#D8A75E] shadow-[#C9974F]/20'
                        }`}
                      >
                        <span className="!text-[#05080F] font-bold">
                          {convCopy.startLikeThisCta} · {fmt(offer.blueprintPassUsd)}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 !text-[#05080F] rtl:rotate-180" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Longform 4K Cinema Craft & Blueprint Anatomy (Real Estate + Life Stories) */}
      <LongformCinemaCraftShowcase
        variant="storefront"
        locale={uiLocale}
        onPrimaryCta={() => openOrderModal(activeReelOffer)}
      />

      {/* 3-Step Self-Serve Workflow */}
      <section id="how-it-works" className="scroll-mt-20 py-16 sm:py-22 border-t border-white/[0.07]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-cyan-400">
              {copy.steps.eyebrow}
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
              {copy.steps.heading}
            </h2>
            <p className="text-slate-300 text-sm sm:text-base">{copy.steps.subtitle}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {copy.steps.items.map((step, idx) => {
              const Icon = idx === 0 ? Mic : idx === 1 ? Users : Award
              return (
                <div
                  key={step.tag}
                  className="h-full rounded-3xl border border-white/[0.08] bg-white/[0.025] p-6 sm:p-7 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-cyan-500/12 text-cyan-300 border border-cyan-400/25 shrink-0">
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {txt(step.tag)}
                      </span>
                    </div>
                    <h3 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                      {step.title}
                    </h3>
                    <p className="text-sm text-slate-300 leading-relaxed">{txt(step.body)}</p>
                  </div>
                  <div
                    className={`mt-auto pt-4 border-t border-white/[0.07] text-xs font-semibold ${
                      idx === 1 ? 'text-emerald-300' : 'text-cyan-300'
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

      {/* Tiered Studio Ladder: Motion Video Target Output vs. Automated 4K Master */}
      <section
        id="express-4k"
        className="scroll-mt-20 py-16 sm:py-22 border-t border-white/[0.07] bg-[#060912]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#0C1222] via-[#090E1B] to-[#060912] p-6 sm:p-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-[11px] font-semibold text-cyan-200">
                    <Layers className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    {copy.clarity.badge}
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    {copy.clarity.heading}
                  </h2>

                  <div data-testid="studio-ladder-tiers" className="space-y-3 pt-1">
                    <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/[0.06] p-4 space-y-1.5">
                      <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-emerald-300">
                        <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                        <span>{txt(convCopy.studioLadder.tier1Title)}</span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                        {convCopy.studioLadder.tier1Desc}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-white/[0.12] bg-white/[0.03] p-4 space-y-1.5">
                      <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#F0CB92]">
                        <span className="inline-flex h-2 w-2 rounded-full bg-[#DFB473] shrink-0" />
                        <span>{txt(convCopy.studioLadder.tier2Title)}</span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                        {convCopy.studioLadder.tier2Desc}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-white/10 text-xs sm:text-sm">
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
                className="lg:col-span-6 rounded-2xl border border-white/[0.1] bg-[#05080F]/80 p-5 sm:p-7 flex flex-col justify-between gap-5 shadow-xl"
              >
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span>{convCopy.studioLadder.fullMotionCardBadge}</span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white leading-snug">
                    {convCopy.fullMotionUpgrade.heading}
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    {txt(convCopy.fullMotionUpgrade.body)}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    {[
                      {
                        step: '01',
                        title: 'Upload Continuity Photos',
                        desc: 'Upload 4 room photos per space, listing stills, or family keepsakes.',
                      },
                      {
                        step: '02',
                        title: '4K Visual Review + AR',
                        desc: 'Automated 4K cut & 360° preview render fast with Audience Resonance™ score.',
                      },
                      {
                        step: '03',
                        title: 'Iterate via AR Link',
                        desc: 'Apply Scene Director refinements right through the client review link.',
                      },
                      {
                        step: '04',
                        title: 'Motion Master or 4K Auto',
                        desc: 'PM directs final Motion Video—or deliver the 4K master directly at $149.',
                      },
                    ].map((stage) => (
                      <div
                        key={stage.step}
                        className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 space-y-1"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold text-cyan-300">
                            {stage.step}
                          </span>
                          <span className="text-xs font-bold text-white">{stage.title}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">{stage.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => openOrderModal(activeReelOffer)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 hover:opacity-95 px-4 py-2.5 text-xs font-bold !text-[#05080F] shadow-md transition whitespace-nowrap"
                  >
                    <span className="!text-[#05080F] font-bold">
                      {txt(convCopy.fullMotionUpgrade.primaryCta)}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 !text-[#05080F] rtl:rotate-180" />
                  </button>
                  <button
                    type="button"
                    data-testid="cta-request-pm-upgrade"
                    onClick={() => openInquiryModal('pm_full_motion_upgrade')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] px-4 py-2.5 text-xs font-semibold text-white transition whitespace-nowrap"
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
      <section id="faq" className="scroll-mt-20 py-16 sm:py-22 border-t border-white/[0.07]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-10 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-cyan-400">
              {copy.faq.eyebrow}
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
              {copy.faq.heading}
            </h2>
          </div>

          <div className="space-y-3">
            {copy.faq.items.map((item, idx) => {
              const isOpen = openFaqIdx === idx
              return (
                <div
                  key={item.q}
                  className="rounded-2xl border border-white/[0.08] bg-white/[0.025] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-start"
                  >
                    <span className="text-sm sm:text-base font-semibold text-white">
                      {txt(item.q)}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-cyan-400 shrink-0 transition-transform ${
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

      {/* White-Label Operator Conversion Block */}
      <section
        data-testid="white-label-operator-block"
        className="py-16 sm:py-22 border-t border-white/[0.07] bg-gradient-to-b from-[#05080F] via-[#08101C] to-[#04060B]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-[#0B1724] via-[#090E1B] to-[#060912] p-6 sm:p-10 shadow-2xl">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-5">
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-300">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{convCopy.operatorFooter.eyebrow}</span>
                </div>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight">
                  {convCopy.operatorFooter.heading}
                </h2>
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                  {convCopy.operatorFooter.body}
                </p>
                <div className="pt-1 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
                  <Link
                    href={getSignupUrlForTier('pro')}
                    data-testid="cta-launch-branded-studio"
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 hover:opacity-95 px-6 py-3 text-xs sm:text-sm font-bold !text-[#05080F] shadow-lg shadow-emerald-500/20 transition"
                  >
                    <span className="!text-[#05080F] font-bold">
                      {convCopy.operatorFooter.primaryCta}
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0 !text-[#05080F] rtl:rotate-180" />
                  </Link>
                  <button
                    type="button"
                    data-testid="cta-book-operator-walkthrough"
                    onClick={() => openInquiryModal('operator_walkthrough')}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-white/20 hover:border-cyan-400/60 bg-white/[0.04] hover:bg-white/[0.08] px-6 py-3 text-xs sm:text-sm font-semibold text-white transition"
                  >
                    <span>{convCopy.operatorFooter.secondaryCta}</span>
                    <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 grid grid-cols-2 gap-3">
                {[
                  {
                    value: '14 Portals',
                    label: 'Native Client UIs',
                    sub: 'Automatic locale currency & Arabic RTL',
                    accent: 'text-emerald-300',
                  },
                  {
                    value: '70+ Langs',
                    label: 'Localized Masters',
                    sub: '11 Real Estate + 70+ cinema languages',
                    accent: 'text-[#F0CB92]',
                  },
                  {
                    value: '4K → Motion',
                    label: 'AR Review Ladder',
                    sub: 'Self-serve 4K or PM Motion Master',
                    accent: 'text-white',
                  },
                  {
                    value: '360° + MLS',
                    label: '10-Feature RE Engine',
                    sub: '?unbranded=1, 2D Plan, AI Concierge & Reels',
                    accent: 'text-cyan-300',
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-white/[0.09] bg-black/35 p-4 flex flex-col justify-between gap-1.5"
                  >
                    <div className={`text-lg sm:text-xl font-bold tracking-tight ${stat.accent}`}>
                      {stat.value}
                    </div>
                    <div className="text-xs font-bold text-white">{stat.label}</div>
                    <p className="text-[11px] text-slate-400 leading-snug">{stat.sub}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Minimal Agency Footer */}
      <footer className="border-t border-white/[0.08] bg-[#04060B]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-400 to-emerald-400 flex items-center justify-center">
                <Film className="w-3.5 h-3.5 text-[#05080F]" />
              </div>
              <span className="text-base font-bold tracking-tight text-white">
                {SHOWCASE_BRAND_SNAPSHOT.brandName}
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>{copy.modal.whopRefBadge}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => openOrderModal(activeReelOffer)}
              className="rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 hover:opacity-95 px-5 py-2.5 text-xs sm:text-sm font-bold !text-[#05080F] transition"
            >
              <span className="!text-[#05080F] font-bold">{txt(copy.footer.primaryCta)}</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Whop MoR Blueprint Pass Checkout Modal */}
      {checkoutOffer &&
        (() => {
          const selectedOfferCopy = copy.occasions.offers[checkoutOffer.id]
          return (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
              role="dialog"
              aria-modal="true"
              aria-labelledby="checkout-modal-title"
            >
              <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-white/15 bg-[#0A0F1C] shadow-2xl my-4">
                <button
                  type="button"
                  onClick={() => setCheckoutOffer(null)}
                  aria-label="Close checkout modal"
                  className="absolute top-4 end-4 z-10 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="grid grid-cols-1 md:grid-cols-12">
                  {/* Offer Summary */}
                  <div className="md:col-span-5 bg-gradient-to-b from-[#0E1629] to-[#070B14] p-6 border-b md:border-b-0 md:border-e border-white/10 flex flex-col justify-between gap-5">
                    <div className="space-y-3">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200">
                        {copy.modal.stepBadge}
                      </span>
                      <h3
                        id="checkout-modal-title"
                        className="text-xl font-bold tracking-tight text-white"
                      >
                        {selectedOfferCopy.title}
                      </h3>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {txt(selectedOfferCopy.subtitle)}
                      </p>

                      <div className="rounded-2xl border border-white/10 bg-black/40 p-3.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between text-slate-300">
                          <span>{copy.modal.linePass}</span>
                          <span className="font-bold text-cyan-300">
                            {fmt(checkoutOffer.blueprintPassUsd)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-400">
                          <span>{copy.modal.lineBalance}</span>
                          <span>{fmt(checkoutOffer.balanceDueUsd)}</span>
                        </div>
                        <div className="pt-2 border-t border-white/10 flex items-center justify-between text-white font-bold">
                          <span>{copy.modal.lineTotal}</span>
                          <span>{fmt(checkoutOffer.totalPriceUsd)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-400 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-slate-300">
                        <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span>{copy.modal.whopNotice}</span>
                      </div>
                      {currencyCfg.code !== 'USD' && (
                        <p className="text-cyan-200/80">{copy.modal.currencyNote}</p>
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
                        className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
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
                        className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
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
                          className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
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
                          className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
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
                        className="w-full rounded-xl bg-slate-950 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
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
                      className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 hover:opacity-95 disabled:opacity-60 px-5 py-3.5 text-sm font-bold !text-[#05080F] shadow-lg shadow-cyan-500/20 transition"
                    >
                      {submittingCheckout
                        ? copy.modal.submitBusy
                        : `${copy.modal.submitIdlePrefix} ${fmt(EXPRESS_BLUEPRINT_PASS_USD)}`}
                      {!submittingCheckout && (
                        <ArrowRight className="w-4 h-4 shrink-0 !text-[#05080F] rtl:rotate-180" />
                      )}
                    </button>
                    <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                      <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>{copy.modal.whopRefBadge}</span>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          )
        })()}

      {/* Dedicated PM Full-Motion Upgrade & Operator Walkthrough Inquiry Modal */}
      {inquiryModalType &&
        (() => {
          const isWalkthrough = inquiryModalType === 'operator_walkthrough'
          return (
            <div
              data-testid={isWalkthrough ? 'operator-walkthrough-modal' : 'pm-upgrade-modal'}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
              role="dialog"
              aria-modal="true"
              aria-labelledby="showcase-inquiry-title"
            >
              <div className="relative w-full max-w-lg rounded-3xl border border-emerald-400/30 bg-[#0A0F1C] p-6 sm:p-7 shadow-2xl my-4">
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
                    className="text-xl sm:text-2xl font-bold tracking-tight text-white leading-snug"
                  >
                    {isWalkthrough
                      ? 'Book a SceneFlow White-Label Walkthrough'
                      : 'Request PM-Directed Full-Motion Upgrade'}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {isWalkthrough
                      ? 'Walk through custom domain deployment, Whop MoR margin payouts, True-Space 360° real estate packages, and PM handoff workflows.'
                      : 'Share your Blueprint or 360° reference—a dedicated Studio Production Manager will scope your Full-Motion AI scenes and live-action integration with zero rework.'}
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
                      className="inline-flex items-center justify-center rounded-full bg-emerald-400 hover:bg-emerald-300 px-5 py-2 text-xs font-bold !text-[#05080F] transition"
                    >
                      <span className="!text-[#05080F] font-bold">Back to Storefront</span>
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
                          : 'Blueprint / Order Reference or Project Title (optional)'}
                      </label>
                      <input
                        type="text"
                        value={inquiryRefOrBrand}
                        onChange={(e) => setInquiryRefOrBrand(e.target.value)}
                        placeholder={
                          isWalkthrough
                            ? 'e.g. vantagevideo.co or Pacific Coast Property Media'
                            : 'e.g. 2840 Willow Creek 360° or Harbor Books 50th'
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
                            <option value="Real Estate 360° & Property Cinema">
                              Real Estate 360° &amp; Property Cinema
                            </option>
                            <option value="Weddings, Memoirs & Life Milestones">
                              Weddings, Memoirs &amp; Life Milestones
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
                              Upgrade Key Chapters to Motion Video Master
                            </option>
                            <option value="Real Estate Master Video + SceneFlow Immersive Tour™ Add-On">
                              Real Estate Master Video + SceneFlow Immersive Tour™ Add-On
                            </option>
                            <option value="Full-Motion Feature + Live-Filmed Interviews">
                              Motion Video Feature + Live-Filmed Interviews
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
                          : 'Chapters, Listing Address, or Creative Notes (optional)'}
                      </label>
                      <textarea
                        rows={3}
                        value={inquiryNotes}
                        onChange={(e) => setInquiryNotes(e.target.value)}
                        placeholder={
                          isWalkthrough
                            ? 'Tell us your target launch date or questions about custom domains & Whop payouts...'
                            : 'Share your screening date, listing link, or which moments you want in Full Motion...'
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
                      className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 hover:opacity-95 disabled:opacity-60 px-5 py-3 text-sm font-bold !text-[#05080F] shadow-lg shadow-emerald-500/20 transition"
                    >
                      <span className="!text-[#05080F] font-bold">
                        {submittingInquiry
                          ? 'Submitting Request...'
                          : isWalkthrough
                            ? 'Request Operator Walkthrough'
                            : 'Send PM Upgrade Request'}
                      </span>
                      {!submittingInquiry && (
                        <ArrowRight className="w-4 h-4 shrink-0 !text-[#05080F] rtl:rotate-180" />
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

export const KeepsakeCinemaStorefront = VantageVideoStorefront
export default VantageVideoStorefront

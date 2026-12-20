'use client'

import { Button } from '@/components/ui/Button'
import { trackCta } from '@/lib/analytics'
import { motion } from 'framer-motion'
import { Menu, X, User, LogOut, Shield, Sparkles, ChevronDown, LayoutDashboard, Clapperboard, Compass, CreditCard, Briefcase, Layers, Film, TrendingUp, Tv, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSession, signOut } from 'next-auth/react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

import {
  getDashboardUrl,
  getLoginUrl,
  getLoginUrlFromLegacySearch,
  navigateToDashboard,
} from '@/lib/auth/postLoginRedirect'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'
import { LanguageSelector } from './LanguageSelector'
import { SceneFlowStudioBrand } from '@/components/layout/SceneFlowStudioBrand'
import { useTranslations } from 'next-intl'
import { useLocale } from 'next-intl'
import { getLandingLocalePath } from '@/i18n/locale'

export function Header() {
  const t = useTranslations('nav')
  const locale = useLocale()
  const homeHref = getLandingLocalePath(locale)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [scrollProgress, setScrollProgress] = useState(0)
  const [isScrolled, setIsScrolled] = useState(false)
  const [activeSectionId, setActiveSectionId] = useState<string>('what-is-sceneflow')
  const { data: session } = useSession()
  const isAuthenticated = !!session?.user
  const user = session?.user

  const tr = (key: string, fallback: string) => (t.has(key) ? t(key) : fallback)
  const whatItIsLabel = tr('whatItIs', 'What It Is')
  const howItWorksLabel = tr('howItWorks', 'How It Works')
  const monetizeLabel = tr('howToMonetize', 'How to Monetize')
  const perspectivesNavLabel = tr('twoPerspectives', 'Creators & White-Label Studios')
  const whiteLabelStudiosLabel = tr(
    'whiteLabelStudios',
    tr('videoServices', 'White-Label Studios')
  )
  const creditPricingLabel = tr('creditPricing', tr('plansPricing', 'Credit Pricing'))
  const mobileQuickSections = [
    { id: 'what-is-sceneflow', label: whatItIsLabel },
    { id: 'how-it-works', label: howItWorksLabel },
    { id: 'monetize', label: monetizeLabel },
    { id: 'credit-pricing', label: creditPricingLabel },
    { id: 'trust-safety', label: t('trustSafety') },
  ] as const

  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const loginUrl = getLoginUrl({ returnUrl: getDashboardUrl(), mode: 'login' })
  const signupUrl = getSignupUrlForTier('explorer')
  const primaryGuestCtaLabel = prelaunchOnly
    ? (t.has('requestAccess') ? t('requestAccess') : 'Request Access')
    : t('startProject')

  // Scroll progress tracking + active section highlight for mobile quick-jump rail
  useEffect(() => {
    const handleScroll = () => {
      const totalHeight = document.documentElement.scrollHeight - window.innerHeight
      const progress = totalHeight > 0 ? (window.scrollY / totalHeight) * 100 : 0
      setScrollProgress(progress)
      setIsScrolled(window.scrollY > 50)
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll() // Check initial state
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return
    const sectionPairs: Array<{ elId: string; navId: string }> = [
      { elId: 'what-is-sceneflow', navId: 'what-is-sceneflow' },
      { elId: 'perspective-anchor', navId: 'what-is-sceneflow' },
      { elId: 'production-examples', navId: 'what-is-sceneflow' },
      { elId: 'how-it-works', navId: 'how-it-works' },
      { elId: 'how-it-works-steps', navId: 'how-it-works' },
      { elId: 'shared-blueprint-player', navId: 'how-it-works' },
      { elId: 'studio-tour', navId: 'how-it-works' },
      { elId: 'scene-production-line', navId: 'how-it-works' },
      { elId: 'key-features', navId: 'how-it-works' },
      { elId: 'monetize', navId: 'monetize' },
      { elId: 'indie-creator-monetization', navId: 'monetize' },
      { elId: 'white-label-studios', navId: 'monetize' },
      { elId: 'longform-differentiation', navId: 'monetize' },
      { elId: 'immersive-tour', navId: 'monetize' },
      { elId: 'pricing', navId: 'credit-pricing' },
      { elId: 'credit-pricing', navId: 'credit-pricing' },
      { elId: 'trust-safety', navId: 'trust-safety' },
    ]
    const navIdByEl = new Map<Element, string>()
    const elements: HTMLElement[] = []
    for (const pair of sectionPairs) {
      const el = document.getElementById(pair.elId)
      if (el) {
        navIdByEl.set(el, pair.navId)
        elements.push(el)
      }
    }
    if (elements.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)
        if (visible[0]?.target) {
          const mappedId = navIdByEl.get(visible[0].target) || visible[0].target.id
          if (mappedId) setActiveSectionId(mappedId)
        }
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: [0.05, 0.2, 0.5] }
    )
    for (const el of elements) observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const [isAdmin, setIsAdmin] = useState(false)
  useEffect(() => {
    if (!isAuthenticated) {
      setIsAdmin(false)
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch('/api/admin/is-admin', { cache: 'no-store' })
        const json = await res.json().catch(()=>({})) as any
        if (!cancelled) setIsAdmin(Boolean(json?.isAdmin))
      } catch { if (!cancelled) setIsAdmin(false) }
    })()
    return () => { cancelled = true }
  }, [isAuthenticated, user?.email])

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    setIsMobileMenuOpen(false)
  }

  const scrollToSection = (sectionId: string) => {
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${sectionId}`)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    }
    requestAnimationFrame(() => {
      const element = document.getElementById(sectionId)
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' })
      }
    })
    setIsMobileMenuOpen(false)
  }

  const goToLogin = () => {
    window.location.href = loginUrl
    setIsMobileMenuOpen(false)
  }

  const goToSignup = () => {
    setIsMobileMenuOpen(false)
    if (prelaunchOnly && openPrelaunchAccessModal({ tier: 'explorer', source: 'header' })) {
      return
    }
    window.location.href = signupUrl
  }

  // Redirect legacy auth query params on landing to dedicated /login page
  useEffect(() => {
    if (typeof window === 'undefined' || isAuthenticated) return
    const legacyLoginUrl = getLoginUrlFromLegacySearch(window.location.search)
    if (legacyLoginUrl) {
      window.location.replace(legacyLoginUrl)
    }
  }, [isAuthenticated])

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } catch {
      // ignore
    }
    signOut()
    setIsMobileMenuOpen(false)
  }

  return (
    <>
      <motion.header 
        className={`landing-header fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
          isScrolled || isMobileMenuOpen
            ? 'bg-sf-brand-navy/95 backdrop-blur-md shadow-lg shadow-black/20' 
            : 'bg-transparent backdrop-blur-sm'
        }`}
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        {/* Progress bar */}
        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-800/50">
          <motion.div 
            className="h-full bg-gradient-to-r from-cyan-400 via-teal-400 to-cyan-500"
            style={{ width: `${scrollProgress}%` }}
            transition={{ duration: 0.1 }}
          />
        </div>
        
        <div className="mx-auto max-w-7xl xl:max-w-[90rem] 2xl:max-w-[96rem] px-3 sm:px-6 xl:px-6 2xl:px-8">
          {/* Desktop Header (xl+ single-row flex layout; nav clips/scrolls cleanly in center track so CTAs never overlap) */}
          <div className="hidden xl:flex items-center justify-between gap-2.5 2xl:gap-4 h-20">
            <div className="shrink-0">
              <SceneFlowStudioBrand
                href={homeHref}
                variant="app"
                nameClassName="text-white"
              />
            </div>
            
            {/* Navigation Links - Center: Exact 5-Act Page Flow (What It Is -> How It Works -> How to Monetize -> Pricing -> Trust) */}
            <nav
              aria-label={t.has('primaryNavigation') ? t('primaryNavigation') : 'Primary navigation'}
              className="flex flex-1 min-w-0 items-center gap-1 2xl:gap-2 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*:first-child]:ml-auto [&>*:last-child]:mr-auto"
            >
              {/* Act 1: What It Is */}
              <div className="inline-flex shrink-0 items-center rounded-lg">
                <button
                  type="button"
                  title={whatItIsLabel}
                  onClick={() => scrollToSection('what-is-sceneflow')}
                  className={`flex shrink-0 items-center whitespace-nowrap ps-2.5 pe-1 2xl:ps-3 py-1.5 text-xs 2xl:text-[13px] transition-colors cursor-pointer font-medium rounded-s-lg hover:bg-slate-800/50 ${
                    activeSectionId === 'what-is-sceneflow'
                      ? 'text-cyan-300'
                      : 'text-gray-200 hover:text-white'
                  }`}
                >
                  <span>{whatItIsLabel}</span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="What SceneFlow Is submenu"
                      className="flex h-7 w-6 items-center justify-center rounded-e-lg text-gray-400 hover:bg-slate-800/60 hover:text-white transition-colors cursor-pointer"
                    >
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="landing-surface w-60 bg-slate-950/95 border-white/15 text-slate-100 backdrop-blur-xl">
                    <DropdownMenuItem onClick={() => scrollToSection('what-is-sceneflow')} className="cursor-pointer">
                      <Sparkles className="w-4 h-4 mr-2 text-cyan-400" />
                      <span>{tr('overviewWhatItIs', 'Overview · What SceneFlow Is')}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => scrollToSection('perspective-anchor')} className="cursor-pointer">
                      <Film className="w-4 h-4 mr-2 text-emerald-400" />
                      <span>{perspectivesNavLabel}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => scrollToSection('production-examples')} className="cursor-pointer">
                      <Clapperboard className="w-4 h-4 mr-2 text-cyan-400" />
                      <span>{t('productionExamples')}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Act 2: How It Works */}
              <div className="inline-flex shrink-0 items-center rounded-lg">
                <button
                  type="button"
                  title={howItWorksLabel}
                  onClick={() => scrollToSection('how-it-works')}
                  className={`flex shrink-0 items-center whitespace-nowrap ps-2.5 pe-1 2xl:ps-3 py-1.5 text-xs 2xl:text-[13px] transition-colors cursor-pointer font-medium rounded-s-lg hover:bg-slate-800/50 ${
                    activeSectionId === 'how-it-works'
                      ? 'text-violet-300'
                      : 'text-gray-200 hover:text-white'
                  }`}
                >
                  <span>{howItWorksLabel}</span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="How SceneFlow Works submenu"
                      className="flex h-7 w-6 items-center justify-center rounded-e-lg text-gray-400 hover:bg-slate-800/60 hover:text-white transition-colors cursor-pointer"
                    >
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="landing-surface w-64 bg-slate-950/95 border-white/15 text-slate-100 backdrop-blur-xl">
                    <DropdownMenuItem onClick={() => scrollToSection('how-it-works-steps')} className="cursor-pointer">
                      <Sparkles className="w-4 h-4 mr-2 text-violet-400" />
                      <span>{tr('threeStepWorkflow', '3-Step Workflow (Autopilot + Control)')}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => scrollToSection('scene-production-line')} className="cursor-pointer">
                      <Clapperboard className="w-4 h-4 mr-2 text-cyan-400" />
                      <span>{tr('productionLine10', '5-Stage Scene Pipeline')}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => scrollToSection('shared-blueprint-player')} className="cursor-pointer">
                      <Play className="w-4 h-4 mr-2 text-emerald-400" />
                      <span>{tr('blueprint30Min', '30-Min Blueprint Storyboard')}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => scrollToSection('studio-tour')} className="cursor-pointer">
                      <Layers className="w-4 h-4 mr-2 text-cyan-400" />
                      <span>{tr('studioTour', 'Studio Tour')}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => { window.location.href = '/walkthrough' }} className="cursor-pointer">
                      <Compass className="w-4 h-4 mr-2 text-cyan-300" />
                      <span>{tr('studioAtlasAndFeatures', 'Interactive Studio Atlas & Features')}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Act 3: How to Monetize */}
              <div className="inline-flex shrink-0 items-center rounded-lg">
                <button
                  type="button"
                  title={monetizeLabel}
                  onClick={() => scrollToSection('monetize')}
                  className={`flex shrink-0 items-center whitespace-nowrap ps-2.5 pe-1 2xl:ps-3 py-1.5 text-xs 2xl:text-[13px] transition-colors cursor-pointer font-semibold rounded-s-lg hover:bg-emerald-500/10 ${
                    activeSectionId === 'monetize'
                      ? 'text-emerald-200 bg-emerald-500/15'
                      : 'text-emerald-300 hover:text-emerald-200'
                  }`}
                >
                  <span>{monetizeLabel}</span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="How to Monetize submenu"
                      className="flex h-7 w-6 items-center justify-center rounded-e-lg text-emerald-300/80 hover:bg-emerald-500/15 hover:text-emerald-200 transition-colors cursor-pointer"
                    >
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="landing-surface w-72 bg-slate-950/95 border-white/15 text-slate-100 backdrop-blur-xl">
                    <DropdownMenuItem onClick={() => scrollToSection('monetize')} className="cursor-pointer">
                      <TrendingUp className="w-4 h-4 mr-2 text-emerald-400" />
                      <span>{tr('overviewMonetize', 'Overview · Two Perspectives')}</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator className="bg-white/10" />
                    <DropdownMenuItem onClick={() => scrollToSection('white-label-studios')} className="cursor-pointer">
                      <Briefcase className="w-4 h-4 mr-2 text-emerald-400" />
                      <span>{tr('whiteLabelSub', 'White-Label Video Service Providers')}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => {
                        window.location.href = '/for/real-estate'
                      }}
                      className="cursor-pointer"
                    >
                      <Compass className="w-4 h-4 mr-2 text-cyan-400" />
                      <span>{tr('realEstate360Sub', 'Real Estate 360° & Living Tours')}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => scrollToSection('indie-creator-monetization')} className="cursor-pointer">
                      <Tv className="w-4 h-4 mr-2 text-indigo-400" />
                      <span>{tr('socialSmartTvSub', 'Creators · Films, Series, Docs & Podcasts')}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Act 4: Credit Pricing */}
              <button
                type="button"
                title={creditPricingLabel}
                onClick={() => scrollToSection('credit-pricing')}
                className={`flex shrink-0 items-center whitespace-nowrap px-2.5 2xl:px-3 py-1.5 text-xs 2xl:text-[13px] transition-colors cursor-pointer font-semibold rounded-lg hover:bg-cyan-500/10 ${
                  activeSectionId === 'credit-pricing'
                    ? 'text-white bg-cyan-500/15'
                    : 'text-cyan-200 hover:text-white'
                }`}
              >
                <span>{creditPricingLabel}</span>
              </button>

              {/* Act 5: Trust & Safety */}
              <button
                type="button"
                title={t('trustSafety')}
                onClick={() => scrollToSection('trust-safety')}
                className={`flex shrink-0 items-center whitespace-nowrap px-2.5 2xl:px-3 py-1.5 text-xs 2xl:text-[13px] transition-colors cursor-pointer font-medium rounded-lg hover:bg-slate-800/50 ${
                  activeSectionId === 'trust-safety'
                    ? 'text-cyan-300'
                    : 'text-gray-300 hover:text-white'
                }`}
              >
                <span>{t('trustSafety')}</span>
              </button>
            </nav>
            
            {/* CTA Buttons - Right (isolated & shrink-0 so Sign In / Start a Project never collide with nav) */}
            <div className="relative z-10 flex shrink-0 items-center gap-1.5 2xl:gap-2 pl-1">
              <LanguageSelector variant="icon" />
              {isAuthenticated ? (
                <>
                  {/* User Dropdown - Consolidates all auth controls */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        title={user?.name || t('userFallback')}
                        className="flex items-center gap-2 px-2.5 2xl:px-3 py-1.5 2xl:py-2 rounded-lg hover:bg-slate-800/50 transition-colors"
                      >
                        <div className="w-8 h-8 bg-sf-primary rounded-full flex items-center justify-center">
                          <User className="w-4 h-4 text-sf-background" />
                        </div>
                        <span className="text-xs 2xl:text-sm font-medium text-white max-w-[100px] truncate">{user?.name || t('userFallback')}</span>
                        <ChevronDown className="w-4 h-4 text-gray-400" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      <div className="px-2 py-1.5 text-sm text-gray-400">
                        {user?.email}
                      </div>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => navigateToDashboard()}>
                        <LayoutDashboard className="w-4 h-4 mr-2" />
                        {t('dashboard')}
                      </DropdownMenuItem>
                      {isAdmin && (
                        <DropdownMenuItem onClick={() => window.location.href = '/admin'}>
                          <Shield className="w-4 h-4 mr-2 text-amber-400" />
                          {t('adminPanel')}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={handleLogout} className="text-red-400 focus:text-red-400">
                        <LogOut className="w-4 h-4 mr-2" />
                        {t('signOut')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  
                  {/* Primary CTA */}
                  <Button 
                    title={t('goToDashboard')}
                    onClick={() => navigateToDashboard()}
                    className="whitespace-nowrap bg-sf-primary hover:bg-sf-accent text-sf-background shadow-lg hover:shadow-xl transition-all duration-200 px-3 2xl:px-3.5 py-1.5 2xl:py-2 text-xs 2xl:text-sm font-medium"
                  >
                    {t('goToDashboard')}
                  </Button>
                </>
              ) : (
                <>
                  <Button 
                    title={t('signIn')}
                    onClick={goToLogin}
                    variant="outline"
                    className="whitespace-nowrap border-sf-primary text-sf-primary hover:bg-sf-primary hover:text-sf-background transition-all duration-200 px-2.5 2xl:px-3 py-1.5 2xl:py-2 text-xs 2xl:text-sm"
                  >
                    {t('signIn')}
                  </Button>
                  <Button 
                    title={primaryGuestCtaLabel}
                    onClick={goToSignup}
                    className="whitespace-nowrap bg-sf-primary hover:bg-sf-accent text-sf-background shadow-lg hover:shadow-xl transition-all duration-200 px-3 2xl:px-3.5 py-1.5 2xl:py-2 text-xs 2xl:text-sm font-medium"
                  >
                    {primaryGuestCtaLabel}
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Mobile & Tablet Header (< xl) */}
          <div className="xl:hidden">
            {/* Top Line - Logo, language globe, and menu button */}
            <div className="flex justify-between items-center h-14 sm:h-16 gap-2">
              <div className="min-w-0 shrink">
                <SceneFlowStudioBrand
                  href={homeHref}
                  variant="app"
                  nameClassName="text-white"
                />
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <LanguageSelector variant="icon" />
                {!isAuthenticated ? (
                  <Button
                    onClick={goToSignup}
                    className="hidden md:inline-flex px-3.5 py-1.5 text-xs bg-sf-primary hover:bg-sf-accent text-sf-background font-semibold rounded-lg"
                  >
                    {primaryGuestCtaLabel}
                  </Button>
                ) : (
                  <Button
                    onClick={() => navigateToDashboard()}
                    className="hidden md:inline-flex px-3.5 py-1.5 text-xs bg-sf-primary hover:bg-sf-accent text-sf-background font-semibold rounded-lg"
                  >
                    {t('goToDashboard')}
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                  className="min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center text-gray-300 hover:text-white transition-colors rounded-lg"
                  aria-label={
                    isMobileMenuOpen
                      ? (t.has('closeMenu') ? t('closeMenu') : 'Close menu')
                      : (t.has('openMenu') ? t('openMenu') : 'Open menu')
                  }
                >
                  {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
                </button>
              </div>
            </div>
            
            {/* Slim Sticky Tablet Section Quick-Jump Rail (hidden on < md phones to preserve reading window; visible md..lg once scrolled past hero) */}
            {isScrolled && !isMobileMenuOpen && (
              <nav
                aria-label="Mobile section quick navigation"
                data-testid="mobile-section-quick-nav"
                className="hidden md:flex items-center gap-1.5 overflow-x-auto border-t border-white/10 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {mobileQuickSections.map((item) => {
                  const isActive = activeSectionId === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.label}
                      aria-current={isActive ? 'location' : undefined}
                      onClick={() => scrollToSection(item.id)}
                      className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                        isActive
                          ? item.id === 'monetize'
                            ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                            : 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                          : 'border-white/10 bg-slate-900/75 text-gray-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  )
                })}
              </nav>
            )}

            {/* Mobile Menu Dropdown */}
            {isMobileMenuOpen && (
              <div className="xl:hidden max-h-[calc(100dvh-4rem)] overflow-y-auto pb-5 border-t border-gray-800/70 bg-sf-brand-navy/95">
                <nav className="flex flex-col space-y-1 pt-3">
                  <p className="px-3 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-300/80">
                    {tr('mobileAct1', '01 · What SceneFlow Is')}
                  </p>
                  <button type="button" onClick={() => scrollToSection('what-is-sceneflow')} className="flex items-center gap-2 text-gray-200 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg">
                    <Sparkles className="w-4 h-4 text-cyan-400" />
                    {whatItIsLabel}
                  </button>
                  <button type="button" onClick={() => scrollToSection('perspective-anchor')} className="flex items-center gap-2 text-emerald-200 hover:text-white hover:bg-emerald-500/15 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg">
                    <Film className="w-4 h-4 text-emerald-400" />
                    {perspectivesNavLabel}
                  </button>
                  <button type="button" onClick={() => scrollToSection('production-examples')} className="flex items-center gap-2 text-gray-200 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg">
                    <Clapperboard className="w-4 h-4 text-sf-primary" />
                    {t('productionExamples')}
                  </button>

                  <p className="px-3 pt-2.5 pb-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-violet-300/80">
                    {tr('mobileAct2', '02 · How SceneFlow Works')}
                  </p>
                  <button type="button" onClick={() => scrollToSection('how-it-works-steps')} className="flex items-center gap-2 text-gray-200 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg">
                    <Sparkles className="w-4 h-4 text-violet-400" />
                    {tr('threeStepWorkflow', '3-Step Workflow (Autopilot + Control)')}
                  </button>
                  <button type="button" onClick={() => scrollToSection('scene-production-line')} className="flex items-center gap-2 text-gray-200 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg">
                    <Clapperboard className="w-4 h-4 text-cyan-400" />
                    {tr('productionLine10', '5-Stage Scene Pipeline')}
                  </button>
                  <button type="button" onClick={() => scrollToSection('shared-blueprint-player')} className="flex items-center gap-2 text-gray-200 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg">
                    <Play className="w-4 h-4 text-emerald-400" />
                    {tr('blueprint30Min', '30-Min Blueprint Storyboard')}
                  </button>
                  <button type="button" onClick={() => { setIsMobileMenuOpen(false); window.location.href = '/walkthrough' }} className="flex items-center gap-2 text-gray-200 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg">
                    <Compass className="w-4 h-4 text-cyan-400" />
                    {tr('studioAtlasAndFeatures', 'Interactive Studio Atlas & Features')}
                  </button>

                  <p className="px-3 pt-2.5 pb-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-300/80">
                    {tr('mobileAct3', '03 · How to Monetize SceneFlow')}
                  </p>
                  <button type="button" onClick={() => scrollToSection('monetize')} className="flex items-center gap-2 text-emerald-200 hover:text-white hover:bg-emerald-500/15 transition-colors cursor-pointer font-semibold text-sm text-left py-2 px-3 rounded-lg">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    {monetizeLabel}
                  </button>
                  <button type="button" onClick={() => scrollToSection('white-label-studios')} className="flex items-center gap-2 text-emerald-200 hover:text-white hover:bg-emerald-500/15 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg">
                    <Briefcase className="w-4 h-4 text-emerald-400" />
                    {whiteLabelStudiosLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false)
                      window.location.href = '/for/real-estate'
                    }}
                    className="flex items-center gap-2 text-cyan-200 hover:text-white hover:bg-cyan-500/15 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg"
                  >
                    <Compass className="w-4 h-4 text-cyan-400" />
                    {tr('realEstate360Sub', 'Real Estate 360° & Living Tours')}
                  </button>
                  <button type="button" onClick={() => scrollToSection('indie-creator-monetization')} className="flex items-center gap-2 text-indigo-200 hover:text-white hover:bg-indigo-500/15 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg">
                    <Tv className="w-4 h-4 text-indigo-400" />
                    {tr('socialSmartTvSub', 'Creators · Films, Series, Docs & Podcasts')}
                  </button>

                  <p className="px-3 pt-2.5 pb-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
                    {tr('mobileAct4', '04 · Pricing & Trust')}
                  </p>
                  <button type="button" onClick={() => scrollToSection('credit-pricing')} className="flex items-center gap-2 text-cyan-200 hover:text-white hover:bg-cyan-500/15 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg">
                    <CreditCard className="w-4 h-4 text-cyan-400" />
                    {creditPricingLabel}
                  </button>
                  <button type="button" onClick={() => scrollToSection('trust-safety')} className="flex items-center gap-2 text-gray-200 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg">
                    <Shield className="w-4 h-4 text-sf-primary" />
                    {t('trustSafety')}
                  </button>
                  
                  {/* Divider */}
                  <div className="border-t border-gray-800/50 my-2" />
                  
                  {/* Auth Section */}
                  <div className="flex flex-col space-y-2 pt-2">
                    {isAuthenticated ? (
                      <>
                        {/* User Info */}
                        <div className="flex items-center space-x-3 text-white py-2 px-3">
                          <div className="w-10 h-10 bg-sf-primary rounded-full flex items-center justify-center">
                            <User className="w-5 h-5 text-sf-background" />
                          </div>
                          <div className="flex flex-col">
                            <span className="text-sm font-medium">{user?.name}</span>
                            <span className="text-xs text-gray-400">{user?.email}</span>
                          </div>
                        </div>
                        
                        <Button 
                          onClick={() => navigateToDashboard()}
                          className="w-full bg-sf-primary hover:bg-sf-accent text-sf-background py-3 text-base font-medium"
                        >
                          <LayoutDashboard className="w-4 h-4 mr-2" />
                          {t('goToDashboard')}
                        </Button>
                        
                        {isAdmin && (
                          <Button 
                            onClick={() => { window.location.href = '/admin' }}
                            variant="outline"
                            className="w-full border-amber-500/50 text-amber-400 hover:bg-amber-500/10 py-3 text-base font-medium"
                          >
                            <Shield className="w-4 h-4 mr-2" />
                            {t('adminPanel')}
                          </Button>
                        )}
                        
                        <Button 
                          variant="outline" 
                          onClick={handleLogout}
                          className="w-full border-gray-700 text-gray-400 hover:text-red-400 hover:border-red-500/50 py-3 text-base font-medium"
                        >
                          <LogOut className="w-4 h-4 mr-2" />
                          {t('signOut')}
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button 
                          variant="outline" 
                          onClick={goToLogin}
                          className="w-full px-4 border-sf-primary text-sf-primary hover:bg-sf-primary hover:text-sf-background py-3 text-base font-medium"
                        >
                          {t('signIn')}
                        </Button>
                        <Button 
                          onClick={goToSignup} 
                          className="w-full px-4 bg-sf-primary hover:bg-sf-accent text-sf-background py-3 text-base font-medium"
                        >
                          {primaryGuestCtaLabel}
                        </Button>
                      </>
                    )}
                  </div>
                </nav>
              </div>
            )}
          </div>
        </div>
      </motion.header>
    </>
  )
}

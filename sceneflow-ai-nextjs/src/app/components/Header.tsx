'use client'

import { Button } from '@/components/ui/Button'
import { trackCta } from '@/lib/analytics'
import { motion } from 'framer-motion'
import { Menu, X, User, LogOut, Shield, Sparkles, ChevronDown, LayoutDashboard, Clapperboard, CreditCard, Briefcase, Tv } from 'lucide-react'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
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
  const pathname = usePathname()
  const homeHref = getLandingLocalePath(locale)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [scrollProgress, setScrollProgress] = useState(0)
  const [isScrolled, setIsScrolled] = useState(false)
  const [activeSectionId, setActiveSectionId] = useState<string>('what-is-sceneflow')
  const { data: session } = useSession()
  const isAuthenticated = !!session?.user
  const user = session?.user

  const tr = (key: string, fallback: string) => (t.has(key) ? t(key) : fallback)
  const howItWorksLabel = tr('howItWorks', 'How It Works')
  const creditPricingLabel = tr('creditPricing', tr('plansPricing', 'Pricing'))
  const isVspPage = Boolean(pathname?.startsWith('/for/vsp'))
  const isCreatorsPage = Boolean(pathname?.startsWith('/for/creators'))
  const isFilmmakersPage = Boolean(pathname?.startsWith('/for/filmmakers'))

  const personaNavLinks = [
    {
      id: 'vsp',
      href: '/for/vsp',
      label: tr('vspSolutionNav', 'Video Agencies (VSP)'),
      shortLabel: 'VSPs',
      active: isVspPage,
    },
    {
      id: 'creators',
      href: '/for/creators',
      label: tr('creatorsSolutionNav', 'Social Creators'),
      shortLabel: 'Creators',
      active: isCreatorsPage,
    },
    {
      id: 'filmmakers',
      href: '/for/filmmakers',
      label: tr('filmmakersSolutionNav', 'Filmmakers'),
      shortLabel: 'Filmmakers',
      active: isFilmmakersPage,
    },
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
    setIsMobileMenuOpen(false)
    if (typeof window === 'undefined') return
    const element = document.getElementById(sectionId)
    if (element) {
      window.history.replaceState(null, '', `#${sectionId}`)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
      requestAnimationFrame(() => {
        element.scrollIntoView({ behavior: 'smooth' })
      })
      return
    }
    const base = homeHref === '/' ? '' : homeHref
    window.location.href = `${base}/#${sectionId}`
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
            
            {/* Navigation Links - Center: 3 Focused Audience Solution Buttons + How It Works + Pricing */}
            <nav
              aria-label={t.has('primaryNavigation') ? t('primaryNavigation') : 'Primary navigation'}
              className="flex flex-1 min-w-0 items-center gap-1.5 2xl:gap-2 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*:first-child]:ml-auto [&>*:last-child]:mr-auto"
            >
              {/* Primary Persona Button 1: White-Label Video Agencies (VSP) */}
              <Link
                href="/for/vsp"
                data-testid="nav-btn-vsp"
                aria-current={isVspPage ? 'page' : undefined}
                onClick={() => trackCta({ event: 'nav_solution_vsp', label: 'Video Agencies (VSP)' })}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs 2xl:text-[13px] font-semibold transition-all ${
                  isVspPage
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100 shadow-sm shadow-emerald-500/20'
                    : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200 hover:border-emerald-300/60 hover:bg-emerald-500/20 hover:text-white'
                }`}
              >
                <Briefcase className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden />
                <span>{personaNavLinks[0].label}</span>
              </Link>

              {/* Persona Button 2: Social Media & YouTube Creators */}
              <Link
                href="/for/creators"
                data-testid="nav-btn-creators"
                aria-current={isCreatorsPage ? 'page' : undefined}
                onClick={() => trackCta({ event: 'nav_solution_creators', label: 'Social Creators' })}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs 2xl:text-[13px] font-semibold transition-all ${
                  isCreatorsPage
                    ? 'border-indigo-400/70 bg-indigo-500/25 text-white shadow-sm shadow-indigo-500/20'
                    : 'border-white/15 bg-slate-900/60 text-slate-200 hover:border-indigo-400/50 hover:bg-indigo-500/15 hover:text-white'
                }`}
              >
                <Tv className="h-3.5 w-3.5 shrink-0 text-indigo-300" aria-hidden />
                <span>{personaNavLinks[1].label}</span>
              </Link>

              {/* Persona Button 3: Independent Filmmakers */}
              <Link
                href="/for/filmmakers"
                data-testid="nav-btn-filmmakers"
                aria-current={isFilmmakersPage ? 'page' : undefined}
                onClick={() => trackCta({ event: 'nav_solution_filmmakers', label: 'Filmmakers' })}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs 2xl:text-[13px] font-semibold transition-all ${
                  isFilmmakersPage
                    ? 'border-amber-400/70 bg-amber-500/20 text-amber-100 shadow-sm shadow-amber-500/20'
                    : 'border-white/15 bg-slate-900/60 text-slate-200 hover:border-amber-400/50 hover:bg-amber-500/15 hover:text-white'
                }`}
              >
                <Clapperboard className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden />
                <span>{personaNavLinks[2].label}</span>
              </Link>

              <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-white/15" />

              {/* How It Works */}
              <button
                type="button"
                title={howItWorksLabel}
                onClick={() => scrollToSection('how-it-works')}
                className={`flex shrink-0 items-center whitespace-nowrap px-2.5 2xl:px-3 py-1.5 text-xs 2xl:text-[13px] transition-colors cursor-pointer font-medium rounded-lg hover:bg-slate-800/50 ${
                  activeSectionId === 'how-it-works' && !isVspPage && !isCreatorsPage && !isFilmmakersPage
                    ? 'text-cyan-300'
                    : 'text-gray-300 hover:text-white'
                }`}
              >
                <span>{howItWorksLabel}</span>
              </button>

              {/* Credit Pricing */}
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
            
            {/* Slim Sticky Tablet Solution Quick-Nav Rail (hidden on < md phones to preserve reading window; visible md..lg) */}
            {!isMobileMenuOpen && (
              <nav
                aria-label="Tablet solutions navigation"
                data-testid="mobile-section-quick-nav"
                className="hidden md:flex items-center gap-1.5 overflow-x-auto border-t border-white/10 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {personaNavLinks.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    aria-current={item.active ? 'page' : undefined}
                    className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      item.active
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                        : item.id === 'vsp'
                          ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200 hover:text-white'
                          : 'border-white/10 bg-slate-900/75 text-gray-200 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
                <button
                  type="button"
                  onClick={() => scrollToSection('credit-pricing')}
                  className="shrink-0 whitespace-nowrap rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:text-white cursor-pointer"
                >
                  {creditPricingLabel}
                </button>
              </nav>
            )}

            {/* Mobile Menu Dropdown */}
            {isMobileMenuOpen && (
              <div className="xl:hidden max-h-[calc(100dvh-4rem)] overflow-y-auto pb-5 border-t border-gray-800/70 bg-sf-brand-navy/95">
                <nav className="flex flex-col space-y-1 pt-3">
                  <p className="px-3 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-300/90">
                    Solutions by Use Case
                  </p>
                  <Link
                    href="/for/vsp"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex items-center justify-between gap-2 text-emerald-200 hover:text-white hover:bg-emerald-500/15 transition-colors font-semibold text-sm py-2.5 px-3 rounded-lg"
                  >
                    <span className="flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-emerald-400" />
                      {personaNavLinks[0].label}
                    </span>
                    <span className="rounded bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                      Primary
                    </span>
                  </Link>
                  <Link
                    href="/for/creators"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex items-center gap-2 text-indigo-200 hover:text-white hover:bg-indigo-500/15 transition-colors font-semibold text-sm py-2.5 px-3 rounded-lg"
                  >
                    <Tv className="w-4 h-4 text-indigo-400" />
                    {personaNavLinks[1].label}
                  </Link>
                  <Link
                    href="/for/filmmakers"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex items-center gap-2 text-amber-200 hover:text-white hover:bg-amber-500/15 transition-colors font-semibold text-sm py-2.5 px-3 rounded-lg"
                  >
                    <Clapperboard className="w-4 h-4 text-amber-400" />
                    {personaNavLinks[2].label}
                  </Link>

                  <p className="px-3 pt-2.5 pb-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
                    Platform &amp; Pricing
                  </p>
                  <button type="button" onClick={() => scrollToSection('how-it-works')} className="flex items-center gap-2 text-gray-200 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer font-medium text-sm text-left py-2 px-3 rounded-lg">
                    <Sparkles className="w-4 h-4 text-cyan-400" />
                    {howItWorksLabel}
                  </button>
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

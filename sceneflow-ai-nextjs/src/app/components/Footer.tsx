'use client'

import { Mail, Youtube } from 'lucide-react'
import Link from 'next/link'
import { SceneFlowStudioBrand } from '@/components/layout/SceneFlowStudioBrand'
import { useTranslations } from 'next-intl'
import { useLocale } from 'next-intl'
import { getLandingLocalePath } from '@/i18n/locale'
import { LEGAL_SUPPORT_EMAIL } from '@/config/legal/legalCopy'
import {
  NVIDIA_INCEPTION_TRADEMARK_NOTICE,
  NvidiaInceptionBadge,
} from '@/components/landing/NvidiaInceptionBadge'

export function Footer() {
  const t = useTranslations('footer')
  const tNav = useTranslations('nav')
  const locale = useLocale()
  const homeHref = getLandingLocalePath(locale)

  const trNav = (key: string, fallback: string) => (tNav.has(key) ? tNav(key) : fallback)
  const footerLinks = {
    product: [
      { name: trNav('footerWhatItIs', 'What SceneFlow Is'), href: '#what-is-sceneflow' },
      { name: trNav('footerHowItWorks', 'How SceneFlow Works'), href: '#how-it-works' },
      { name: trNav('footerStudioAtlas', 'Interactive Studio Atlas'), href: '#key-features' },
      { name: trNav('creditPricing', t('links.pricing')), href: '#credit-pricing' },
    ],
    resources: [
      {
        name: trNav('vspSolutionNav', 'Video Agencies (VSP)'),
        href: '/for/vsp',
      },
      {
        name: trNav('creatorsSolutionNav', 'Social Creators'),
        href: '/for/creators',
      },
      {
        name: trNav('filmmakersSolutionNav', 'Independent Filmmakers'),
        href: '/for/filmmakers',
      },
      { name: trNav('realEstate360Sub', 'Real Estate 360° & Living Tours'), href: '/for/real-estate' },
      { name: trNav('footerLiveCondoTour', 'Live 360° Property Tour Demo'), href: '/tour/condo' },
      { name: tNav('trustSafety'), href: '#trust-safety' },
    ],
    legal: [
      { name: trNav('footerAboutLeadership', 'About & Leadership'), href: '/about' },
      { name: t('links.privacy'), href: '/privacy' },
      { name: t('links.terms'), href: '/terms' },
      { name: t('links.trustSafety'), href: '/trust-safety' },
      { name: t('links.refunds'), href: '/refunds' },
      { name: t('links.contact'), href: '/contact' },
    ],
  }

  const socialLinks = [
    { name: 'Email', icon: Mail, href: `mailto:${LEGAL_SUPPORT_EMAIL}` },
    {
      name: 'YouTube',
      icon: Youtube,
      href: 'https://www.youtube.com/channel/UCSXGf2gMfCRtktBCrFBDc0g/',
    },
  ]

  const scrollToSection = (sectionId: string) => {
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

  return (
    <footer className="border-t border-gray-800 py-16 bg-gray-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          <div className="lg:col-span-2">
            <div className="mb-5">
              <SceneFlowStudioBrand
                href={getLandingLocalePath(locale)}
                variant="landing"
                nameClassName="text-white"
              />
            </div>
            <p className="text-gray-400 max-w-md mb-5 text-sm sm:text-base">{t('description')}</p>

            <div className="flex space-x-4">
              {socialLinks.map((social) => {
                const Icon = social.icon
                return (
                  <a
                    key={social.name}
                    href={social.href}
                    aria-label={social.name}
                    className="w-11 h-11 bg-gray-800 rounded-lg flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-700 transition-all duration-200"
                    target={social.href.startsWith('http') ? '_blank' : undefined}
                    rel={social.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                  >
                    <Icon className="w-5 h-5" aria-hidden />
                  </a>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:col-span-3 gap-6 sm:gap-8">
            <div>
              <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">{t('product')}</h3>
              <ul className="space-y-1">
                {footerLinks.product.map((link) => (
                  <li key={link.name} className="!mb-0">
                    <a
                      href={link.href}
                      onClick={(e) => {
                        e.preventDefault()
                        scrollToSection(link.href.slice(1))
                      }}
                      className="inline-block py-1.5 text-gray-400 hover:text-white transition-colors text-sm"
                    >
                      {link.name}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">{t('resources')}</h3>
              <ul className="space-y-1">
                {footerLinks.resources.map((link) => (
                  <li key={link.name} className="!mb-0">
                    {link.href.startsWith('#') ? (
                      <a
                        href={link.href}
                        onClick={(e) => {
                          e.preventDefault()
                          scrollToSection(link.href.slice(1))
                        }}
                        className="inline-block py-1.5 text-gray-400 hover:text-white transition-colors text-sm"
                      >
                        {link.name}
                      </a>
                    ) : (
                      <Link
                        href={link.href}
                        className="inline-block py-1.5 text-cyan-300/90 hover:text-cyan-200 transition-colors text-sm font-medium"
                      >
                        {link.name}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">{t('legal')}</h3>
              <ul className="grid grid-cols-2 sm:grid-cols-1 gap-x-4 space-y-0 sm:space-y-1">
                {footerLinks.legal.map((link) => (
                  <li key={link.name} className="!mb-0">
                    <Link href={link.href} className="inline-block py-1.5 text-gray-400 hover:text-white transition-colors text-sm">
                      {link.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="border-t border-gray-800 mt-12 pt-10">
          <div className="text-center mb-8">
            <p className="text-2xl md:text-3xl font-semibold bg-gradient-to-r from-cyan-400 via-purple-400 to-amber-400 bg-clip-text text-transparent">
              {t('tagline')}
            </p>
            <p className="text-gray-500 mt-2">{t('taglineSub')}</p>
          </div>

          <div className="flex flex-col items-center gap-3 pt-6 border-t border-gray-800/50 mb-6">
            <NvidiaInceptionBadge variant="footer" className="mb-1" />
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 text-green-500" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M2.166 4.999A11.954 11.954 0 0010 1.944 11.954 11.954 0 0017.834 5c.11.65.166 1.32.166 2.001 0 5.225-3.34 9.67-8 11.317C5.34 16.67 2 12.225 2 7c0-.682.057-1.35.166-2.001zm11.541 3.708a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                  clipRule="evenodd"
                />
              </svg>
              <span className="text-xs text-gray-400">{t('securePayments')}</span>
            </div>
            <p className="text-xs text-gray-500 text-center max-w-lg">{t('morLine')}</p>
          </div>

          <div className="flex flex-col md:flex-row justify-between items-center pt-6 border-t border-gray-800/50">
            <div className="text-center md:text-left">
              <p className="text-slate-400 text-sm">{t('copyright')}</p>
              <p className="text-slate-400 text-xs mt-1">{t('address')}</p>
              <p className="text-slate-400 text-[11px] mt-1.5">{NVIDIA_INCEPTION_TRADEMARK_NOTICE}</p>
            </div>
          </div>
        </div>
      </div>
    </footer>
  )
}

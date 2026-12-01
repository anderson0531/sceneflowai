'use client'

import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { useLocale, useTranslations } from 'next-intl'
import { Clapperboard, Target } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import {
  ProductionStyleCard,
  type ProductionStyleCardData,
} from '@/components/landing/ProductionStyleCard'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'
import { isPhoneHandset } from '@/lib/landing/phoneVideoFullscreen'

function exampleLabels(
  t: ReturnType<typeof useTranslations<'productionShowcase'>>,
  locale: string
) {
  return {
    ctaLabel: localizeUsdText(t('startProduction'), locale),
    screeningRoomInstruction: t('screeningRoomInstruction'),
    trailerLabel: t('trailerLabel'),
    watchLongformLabel: t('watchLongform'),
    seriesDoorLabel: t('seriesDoor'),
    blueprintDoorLabel: t('blueprintDoor'),
    scriptArDoorLabel: t('scriptArDoor'),
    screeningDoorLabel: t('screeningDoor'),
    enterFullscreenLabel: t('enterFullscreen'),
    exitFullscreenLabel: t('exitFullscreen'),
    explorerHandoff: localizeUsdText(t('explorerHandoff'), locale),
    showDetailLabel: t.has('showDetail') ? t('showDetail') : 'Show more detail',
    hideDetailLabel: t.has('hideDetail') ? t('hideDetail') : 'Hide detail',
    featuredPlayerLabel: t.has('featuredPlayer') ? t('featuredPlayer') : 'Featured Player',
    openPlayerLabel: t.has('openPlayer') ? t('openPlayer') : 'Open Player',
    featureModes: t.has('featureModes') ? (t.raw('featureModes') as string[]) : undefined,
  }
}

export const PRODUCTION_EXAMPLES_SECTION_ID = 'production-examples'

function TabbedGenreShowcase({
  cards,
  t,
  locale,
  isMobileView,
}: {
  cards: ProductionStyleCardData[]
  t: ReturnType<typeof useTranslations<'productionShowcase'>>
  locale: string
  isMobileView: boolean
}) {
  const [activeId, setActiveId] = useState<string>(cards[0]?.id ?? 'drama')
  const activeIndex = Math.max(
    0,
    cards.findIndex((c) => c.id === activeId)
  )
  const activeCard = cards[activeIndex] ?? cards[0]

  if (!activeCard) return null

  return (
    <div className="mb-10 sm:mb-12 space-y-4 sm:space-y-5">
      {/* Compact Horizontal Scrollable 6-Genre Pill Rail on Mobile, Wrapped Centered Bar on Desktop */}
      <div className="relative">
        <div
          role="tablist"
          aria-label="Production format examples"
          className="flex flex-nowrap sm:flex-wrap items-center justify-start sm:justify-center gap-2 overflow-x-auto sm:overflow-visible rounded-2xl border border-white/10 bg-slate-900/75 p-2 backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {cards.map((card) => {
            const isSelected = card.id === activeCard.id
            return (
              <button
                key={card.id}
                type="button"
                role="tab"
                title={card.title}
                aria-selected={isSelected}
                onClick={() => setActiveId(card.id)}
                className={`shrink-0 whitespace-nowrap inline-flex items-center gap-2 rounded-xl px-3.5 py-2 sm:px-4 sm:py-2.5 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-gradient-to-r from-cyan-500/25 to-violet-500/25 text-white border border-cyan-400/60 shadow-lg shadow-cyan-500/10'
                    : 'border border-transparent text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span>{card.title}</span>
              </button>
            )
          })}
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-2xl bg-gradient-to-l from-slate-950/90 to-transparent sm:hidden"
        />
      </div>

      {/* Single Mounted Screening Room + 4-Room Doors Panel */}
      <ProductionStyleCard
        key={activeCard.id}
        card={activeCard}
        index={activeIndex}
        layout={isMobileView ? 'vertical' : 'horizontal'}
        {...exampleLabels(t, locale)}
      />
    </div>
  )
}

export default function ProductionExamplesSection() {
  const locale = useLocale()
  const t = useTranslations('productionShowcase')
  const cards = useMemo(() => t.raw('cards') as ProductionStyleCardData[], [t])
  const [isMobileView, setIsMobileView] = useState(false)

  useEffect(() => {
    const syncLayout = () => {
      if (document.fullscreenElement) return
      const narrow =
        typeof window.matchMedia === 'function' &&
        Boolean(window.matchMedia('(max-width: 767px)')?.matches)
      setIsMobileView(isPhoneHandset() || narrow)
    }
    syncLayout()
    window.addEventListener('resize', syncLayout)
    window.addEventListener('orientationchange', syncLayout)
    document.addEventListener('fullscreenchange', syncLayout)
    return () => {
      window.removeEventListener('resize', syncLayout)
      window.removeEventListener('orientationchange', syncLayout)
      document.removeEventListener('fullscreenchange', syncLayout)
    }
  }, [])

  return (
    <section
      id={PRODUCTION_EXAMPLES_SECTION_ID}
      className="scroll-mt-24 md:scroll-mt-28 overflow-hidden bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 pt-16 pb-16 sm:pt-24 md:py-28"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <motion.div
          className="mb-8 md:mb-12 text-center"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
        >
          <p className="mb-3 text-[11px] sm:text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
            <Clapperboard className="me-1.5 inline h-3.5 w-3.5 align-[-2px] text-cyan-400" />
            <span>{t('badge')}</span>
          </p>

          <h2 className="mx-auto mb-4 max-w-4xl text-balance text-3xl font-bold text-white md:text-4xl lg:text-5xl">
            {t('title')}{' '}
            <span className="bg-gradient-to-r from-cyan-400 to-violet-400 bg-clip-text text-transparent">
              {t('titleAccent')}
            </span>
          </h2>

          <p className="mx-auto max-w-3xl text-base sm:text-lg text-gray-300">{t('subtitle')}</p>
          <p className="mx-auto mt-2.5 max-w-2xl text-xs sm:text-sm font-medium text-cyan-200/90">
            {t('subtitleTagline')} · {t('languagesBanner')}
          </p>
        </motion.div>

        {/* Single unified genre pill rail + mounted player across mobile & desktop (eliminates 6-row mobile accordion chrome & duplicate videos) */}
        <TabbedGenreShowcase cards={cards} t={t} locale={locale} isMobileView={isMobileView} />

        <motion.div
          className="text-center"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6, delay: 0.4 }}
        >
          <div className="inline-flex flex-wrap items-center justify-center gap-4 rounded-xl border border-gray-700/50 bg-gray-800/50 p-4 md:gap-6">
            <div className="flex items-center gap-2">
              <Clapperboard className="h-5 w-5 shrink-0 text-purple-400" />
              <span className="text-sm text-gray-300">{t('continuityNote')}</span>
            </div>
            <div className="hidden h-6 w-px bg-gray-700 md:block" />
            <div className="flex items-center gap-2">
              <Target className="h-5 w-5 shrink-0 text-cyan-400" />
              <span className="text-sm text-gray-300">{t('resonanceNote')}</span>
            </div>
            <div className="hidden h-6 w-px bg-gray-700 md:block" />
            <Button
              variant="outline"
              onClick={() => {
                window.location.href = getSignupUrlForTier('explorer')
              }}
              className="border-purple-500/50 text-purple-400 hover:bg-purple-500/10"
            >
              {localizeUsdText(t('cta'), locale)}
            </Button>
          </div>
        </motion.div>
      </div>
    </section>
  )
}

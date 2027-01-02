'use client'

import React, { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { useLocale, useTranslations } from 'next-intl'
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Film,
  GraduationCap,
  Heart,
  Mic,
  Palette,
  Play,
  Sparkles,
  Target,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { getLoginUrl } from '@/lib/auth/postLoginRedirect'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'
import {
  PRODUCTION_TRAILER_POSTERS,
  getProductionExampleMedia,
  resolveTrailerDubLocale,
  type ProductionWalkId,
  type ReviewerMilestoneId,
  type TrailerDubLocaleId,
} from '@/config/landing/productionPipelineDemo'
import { TrailerPlayer } from '@/components/landing/TrailerPlayer'
import { VideoControlTooltip } from '@/components/landing/VideoControlTooltip'
import { PipelineReviewDialog } from '@/components/landing/PipelineReviewDialog'
import { LiveReviewLinksPreviewModal } from '@/components/landing/LiveReviewLinksPreviewModal'
import { SeriesInputPanel } from '@/components/landing/SeriesInputPanel'
import { normalizeWalkthroughDubLocale } from '@/config/landing/doorWalkthroughCopy'
import { LIVE_REVIEW_PREVIEW_COPY } from '@/config/landing/liveReviewPreviewCopy'
import { PRODUCTION_EXAMPLES_EXTRAS_COPY } from '@/config/landing/landingSectionsI18nCopy'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'

export type SolutionPillar = {
  title: string
  frictionHeadline: string
  friction: string
  solutionHeadline: string
  solution: string
}

export type ProductionStyleCardData = {
  id: string
  title: string
  subtitle: string
  badge: string
  workflow?: string[]
  solutionPillars?: SolutionPillar[]
  benefit?: string
  screeningRoomPreview: string
}

type CardStyle = {
  icon: React.ElementType
  surface: string
  border: string
  accent: string
  badge: string
  ctaGradient: string
}

const CARD_STYLES: Record<string, CardStyle> = {
  drama: {
    icon: Clapperboard,
    surface: 'from-purple-500/10 to-cyan-500/5',
    border: 'border-purple-500/30',
    accent: 'text-purple-400',
    badge: 'bg-purple-500/20 text-purple-400',
    ctaGradient: 'from-purple-500 to-cyan-500',
  },
  animation: {
    icon: Palette,
    surface: 'from-amber-500/10 to-orange-500/5',
    border: 'border-amber-500/30',
    accent: 'text-amber-400',
    badge: 'bg-amber-500/20 text-amber-400',
    ctaGradient: 'from-amber-500 to-orange-500',
  },
  documentary: {
    icon: Film,
    surface: 'from-rose-500/10 to-amber-500/5',
    border: 'border-rose-500/30',
    accent: 'text-rose-400',
    badge: 'bg-rose-500/20 text-rose-400',
    ctaGradient: 'from-rose-500 to-amber-500',
  },
  training: {
    icon: GraduationCap,
    surface: 'from-emerald-500/10 to-teal-500/5',
    border: 'border-emerald-500/30',
    accent: 'text-emerald-400',
    badge: 'bg-emerald-500/20 text-emerald-400',
    ctaGradient: 'from-emerald-500 to-teal-500',
  },
  podcast: {
    icon: Mic,
    surface: 'from-cyan-500/10 to-indigo-500/5',
    border: 'border-cyan-500/30',
    accent: 'text-cyan-400',
    badge: 'bg-cyan-500/20 text-cyan-400',
    ctaGradient: 'from-cyan-500 to-indigo-500',
  },
  memoir: {
    icon: Heart,
    surface: 'from-amber-500/10 to-rose-500/5',
    border: 'border-amber-500/30',
    accent: 'text-amber-300',
    badge: 'bg-amber-500/20 text-amber-300',
    ctaGradient: 'from-amber-500 to-rose-500',
  },
}

const FALLBACK_STYLE: CardStyle = {
  icon: Clapperboard,
  surface: 'from-slate-500/10 to-slate-500/5',
  border: 'border-slate-500/30',
  accent: 'text-slate-300',
  badge: 'bg-slate-500/20 text-slate-300',
  ctaGradient: 'from-slate-500 to-slate-600',
}

export const SCREENING_ROOM_FEATURE_MODES = [
  'Pre-Vis',
  'Clips',
  'Scenes',
  'Chapters',
  'Master',
  'Promo',
] as const

export function ProductionStyleCard({
  card,
  index,
  ctaLabel,
  screeningRoomInstruction,
  trailerLabel,
  watchLongformLabel,
  seriesDoorLabel,
  blueprintDoorLabel,
  scriptArDoorLabel,
  screeningDoorLabel,
  enterFullscreenLabel,
  exitFullscreenLabel,
  explorerHandoff,
  showDetailLabel = 'Show more detail',
  hideDetailLabel = 'Hide detail',
  layout = 'vertical',
}: {
  card: ProductionStyleCardData
  index: number
  ctaLabel: string
  screeningRoomInstruction?: string
  trailerLabel: string
  watchLongformLabel: string
  seriesDoorLabel: string
  blueprintDoorLabel: string
  scriptArDoorLabel: string
  screeningDoorLabel: string
  enterFullscreenLabel: string
  exitFullscreenLabel: string
  explorerHandoff: string
  showDetailLabel?: string
  hideDetailLabel?: string
  featuredPlayerLabel?: string
  openPlayerLabel?: string
  featureModes?: readonly string[]
  layout?: 'vertical' | 'horizontal'
}) {
  const locale = useLocale()
  const tShowcase = useTranslations('productionShowcase')
  const tExtras = useTranslations('productionExamplesExtras')
  const recipeKey = `recipePills.${card.id}`
  const fallbackRecipe =
    PRODUCTION_EXAMPLES_EXTRAS_COPY.recipePills[
      card.id as keyof typeof PRODUCTION_EXAMPLES_EXTRAS_COPY.recipePills
    ]
  const productionRecipeLabel = fallbackRecipe
    ? localizeUsdText(tExtras.has(recipeKey) ? tExtras(recipeKey) : fallbackRecipe, locale)
    : null
  const [videoLocale, setVideoLocale] = useState<TrailerDubLocaleId>(() =>
    resolveTrailerDubLocale(locale)
  )
  useEffect(() => {
    setVideoLocale(resolveTrailerDubLocale(locale))
  }, [locale])

  const style = CARD_STYLES[card.id] ?? FALLBACK_STYLE
  const Icon = style.icon
  const media = getProductionExampleMedia(card.id, videoLocale)
  const watchLabel = media.longformRuntimeLabel
    ? `${watchLongformLabel} · ${media.longformRuntimeLabel}`
    : watchLongformLabel
  const milestoneLabels: Record<ReviewerMilestoneId, string> = {
    series: seriesDoorLabel,
    blueprint: blueprintDoorLabel,
    'script-ar': scriptArDoorLabel,
    screening: screeningDoorLabel,
  }
  const [reviewOpen, setReviewOpen] = useState(false)
  const [livePreviewOpen, setLivePreviewOpen] = useState(false)
  const [showDetail, setShowDetail] = useState(false)
  const [activeMilestone, setActiveMilestone] = useState<ReviewerMilestoneId>('blueprint')
  const isMilestoneLive = (m?: { placeholder: boolean; href: string }) =>
    Boolean(m && !m.placeholder && m.href && !m.href.includes('example-'))
  const blueprintMilestone = media.milestones.find((milestone) => milestone.id === 'blueprint')
  const screeningMilestone = media.milestones.find((milestone) => milestone.id === 'screening')
  const primaryMilestones = [blueprintMilestone, screeningMilestone].filter(
    (m): m is NonNullable<typeof m> => Boolean(m)
  )
  const hasLiveProof = primaryMilestones.some((m) => isMilestoneLive(m))
  const livePreviewCopy =
    LIVE_REVIEW_PREVIEW_COPY[normalizeWalkthroughDubLocale(videoLocale)] ??
    LIVE_REVIEW_PREVIEW_COPY.en

  const startProduction = () => {
    if (
      isPrelaunchAccessModeEnabled() &&
      openPrelaunchAccessModal({ tier: 'explorer', source: `production-card-${card.id}` })
    ) {
      return
    }
    window.location.href = getLoginUrl({
      mode: 'signup',
      checkoutTier: 'explorer',
      extra: { production: card.id },
    })
  }

  const openReviewDoor = (id: ReviewerMilestoneId) => {
    setActiveMilestone(id)
    const targetMilestone = media.milestones.find((m) => m.id === id)
    const hasLiveShareLink = Boolean(
      targetMilestone &&
        !targetMilestone.placeholder &&
        targetMilestone.href &&
        !targetMilestone.href.includes('example-')
    )
    if (hasLiveShareLink) {
      setReviewOpen(true)
    } else {
      setLivePreviewOpen(true)
    }
  }

  const isHorizontal = layout === 'horizontal'

  return (
    <motion.div
      id={`production-showcase-${card.id}`}
      className={`group relative min-w-0 scroll-mt-24 overflow-hidden rounded-2xl border bg-slate-950 transition-transform duration-300 ${
        isHorizontal
          ? 'grid grid-cols-1 lg:grid-cols-12 shadow-2xl'
          : 'flex flex-col md:hover:scale-[1.01]'
      } ${style.border}`}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
    >
      <div
        className={`relative aspect-video w-full shrink-0 overflow-hidden bg-slate-950 ${
          isHorizontal
            ? 'lg:col-span-7 lg:aspect-auto lg:min-h-[380px] border-b lg:border-b-0 lg:border-r border-white/10'
            : 'border-b border-white/10'
        }`}
      >
        <TrailerPlayer
          mode="background"
          webmSrc={media.trailerSrc}
          mp4Src={media.trailerMp4Src}
          posterSrc={PRODUCTION_TRAILER_POSTERS[card.id as ProductionWalkId]}
          label={trailerLabel}
          enterFullscreenLabel={enterFullscreenLabel}
          exitFullscreenLabel={exitFullscreenLabel}
          activeLocale={videoLocale}
          onSelectLocale={setVideoLocale}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-transparent to-black/35" />
        <div
          className={`pointer-events-none absolute top-3 right-3 z-20 hidden sm:flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold backdrop-blur-md ${style.badge}`}
        >
          <Sparkles className="h-3 w-3" />
          {card.badge}
        </div>
        {isHorizontal && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-3 py-1 text-[11px] font-semibold text-cyan-200 backdrop-blur-md">
            <span
              className={`h-1.5 w-1.5 rounded-full ${hasLiveProof ? 'bg-emerald-400 animate-pulse' : 'bg-cyan-400'}`}
              aria-hidden
            />
            <span>
              {media.longformRuntimeLabel
                ? `Example Output · ${media.longformRuntimeLabel} · Live Screening Room`
                : hasLiveProof
                  ? 'Pre-Vis + 7-Language Trailer · Interactive Rooms Ready'
                  : '7-Language Motion Trailer · Blueprint & Screening Preview'}
            </span>
          </div>
        )}
      </div>

      <div
        className={`pointer-events-none relative z-10 flex flex-1 flex-col bg-gradient-to-b from-slate-950/95 via-slate-950 to-slate-950 p-4 sm:p-6 ${
          isHorizontal ? 'lg:col-span-5 justify-between' : ''
        }`}
      >
        {/* Card Title & Subtitle first so visitors immediately grasp the genre pitch above the review doors */}
        <div className="mb-3.5 flex items-start gap-3 sm:gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-900/60 ring-1 ring-white/10 sm:h-11 sm:w-11">
            <Icon className={`h-5 w-5 ${style.accent}`} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="mb-1 whitespace-normal break-words text-base font-bold leading-snug tracking-tight text-white sm:text-lg">
              {card.title}
            </h3>
            <p className="whitespace-normal break-words text-sm leading-relaxed text-gray-300">
              {card.subtitle}
            </p>
            {productionRecipeLabel ? (
              <div
                data-testid={`production-recipe-pill-${card.id}`}
                className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-lg border border-white/10 bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold text-cyan-200"
              >
                <Sparkles className={`h-3 w-3 shrink-0 ${style.accent}`} aria-hidden />
                <span className="whitespace-normal break-words leading-snug">
                  {productionRecipeLabel}
                </span>
              </div>
            ) : null}
          </div>
        </div>

        {/* Shareable Review Link Doors (promotes Screening Room + Blueprint Room as primary proof) */}
        <nav
          aria-label={tShowcase.has('productionReviewAria') ? tShowcase('productionReviewAria') : 'Production review'}
          title={screeningRoomInstruction}
          className="pointer-events-auto mb-3.5 space-y-2"
        >
          {primaryMilestones.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {primaryMilestones.map((milestone) => {
                const live = isMilestoneLive(milestone)
                const isScreening = milestone.id === 'screening'
                const doorTitle = `${milestoneLabels[milestone.id]} · ${live ? 'Open live interactive share link' : livePreviewCopy.doorButtonHint}`
                return (
                  <VideoControlTooltip key={milestone.id} label={doorTitle}>
                    <button
                      type="button"
                      title={doorTitle}
                      onClick={() => openReviewDoor(milestone.id)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-semibold text-white transition-all shadow-sm ${
                        isScreening
                          ? 'border-cyan-400/45 bg-cyan-500/15 hover:border-cyan-400/80 hover:bg-cyan-500/20'
                          : 'border-purple-400/45 bg-purple-500/15 hover:border-purple-400/80 hover:bg-purple-500/20'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <Play
                          className={`h-3.5 w-3.5 shrink-0 fill-current ${
                            isScreening ? 'text-cyan-300' : 'text-purple-300'
                          }`}
                        />
                        <span className="truncate">{milestoneLabels[milestone.id]}</span>
                      </span>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          live
                            ? 'border border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                            : 'border border-slate-600/70 bg-slate-800/80 text-slate-300'
                        }`}
                      >
                        {live && (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse"
                            aria-hidden
                          />
                        )}
                        {live ? 'Live' : 'Preview'}
                      </span>
                    </button>
                  </VideoControlTooltip>
                )
              })}
            </div>
          ) : null}
        </nav>

        {media.longformHref ? (
          <a
            href={media.longformHref}
            className={`pointer-events-auto mb-3 inline-flex w-full items-center justify-center rounded-xl bg-gradient-to-r px-4 py-3 text-sm font-semibold text-white ${style.ctaGradient}`}
          >
            {watchLabel}
          </a>
        ) : null}

        {card.id === 'podcast' ? (
          <a
            href="/#host-avatar-continuity"
            data-testid="podcast-card-founder-proof-link"
            onClick={(e) => {
              const target = document.getElementById('host-avatar-continuity')
              if (target) {
                e.preventDefault()
                target.scrollIntoView({ behavior: 'smooth' })
              }
            }}
            className="pointer-events-auto mb-3 flex items-center justify-between gap-3 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3.5 py-2.5 text-start transition hover:border-emerald-300/70 hover:bg-emerald-500/20"
          >
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden />
                {tExtras.has('founderPodcastProofBadge')
                  ? tExtras('founderPodcastProofBadge')
                  : PRODUCTION_EXAMPLES_EXTRAS_COPY.founderPodcastProofBadge}
              </span>
              <p className="mt-0.5 text-xs font-semibold leading-snug text-white">
                {tExtras.has('founderPodcastProofTitle')
                  ? tExtras('founderPodcastProofTitle')
                  : PRODUCTION_EXAMPLES_EXTRAS_COPY.founderPodcastProofTitle}
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-400/20 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200">
              <span>
                {tExtras.has('founderPodcastProofCta')
                  ? tExtras('founderPodcastProofCta')
                  : PRODUCTION_EXAMPLES_EXTRAS_COPY.founderPodcastProofCta}
              </span>
              <ArrowRight className="h-3 w-3 shrink-0 rtl:rotate-180" aria-hidden />
            </span>
          </a>
        ) : null}

        <div className="pointer-events-auto mt-auto flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => setShowDetail((prev) => !prev)}
            aria-expanded={showDetail}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition hover:border-cyan-400/40 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <span>{showDetail ? hideDetailLabel : showDetailLabel}</span>
            {showDetail ? (
              <ChevronUp className="h-3.5 w-3.5 text-cyan-300" aria-hidden />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-cyan-300" aria-hidden />
            )}
          </button>
          <button
            type="button"
            onClick={startProduction}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r px-3.5 py-1.5 text-xs font-bold text-white shadow-sm transition-opacity hover:opacity-95 cursor-pointer ${style.ctaGradient}`}
          >
            <span>{ctaLabel}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          </button>
        </div>

        {showDetail && (
          <div className="mt-4 flex flex-1 flex-col border-t border-white/10 pt-4">
            <SeriesInputPanel cardId={card.id} />

            {card.benefit ? (
              <div className="mt-auto border-t border-white/10 pt-4">
                <div className="flex items-center gap-2">
                  <Target className={`h-4 w-4 shrink-0 ${style.accent}`} />
                  <p className={`text-sm font-medium ${style.accent}`}>{card.benefit}</p>
                </div>
              </div>
            ) : (
              <div className="mt-auto" />
            )}

            <p className="text-xs leading-relaxed text-gray-300">{explorerHandoff}</p>

            <Button
              onClick={startProduction}
              className={`pointer-events-auto mt-4 w-full bg-gradient-to-r text-white ${style.ctaGradient}`}
            >
              {ctaLabel}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      <LiveReviewLinksPreviewModal
        open={livePreviewOpen}
        onClose={() => setLivePreviewOpen(false)}
        productionId={card.id}
        productionTitle={card.title}
        productionBadge={card.badge}
        initialDoor={activeMilestone}
        locale={videoLocale}
      />

      <PipelineReviewDialog
        open={reviewOpen}
        title={card.title}
        href={
          media.milestones.find((milestone) => milestone.id === activeMilestone)?.href ??
          media.milestones[0]?.href ??
          ''
        }
        onClose={() => setReviewOpen(false)}
        closeLabel={exitFullscreenLabel}
      />
    </motion.div>
  )
}

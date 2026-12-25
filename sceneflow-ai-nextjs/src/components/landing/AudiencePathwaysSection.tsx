'use client'

import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clapperboard,
  Sparkles,
  Tv,
} from 'lucide-react'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'
import { AUDIENCE_SOLUTIONS_COPY } from '@/config/landing/landingSectionsI18nCopy'

export const AUDIENCE_PATHWAYS_SECTION_ID = 'choose-your-path'

type PathwayId = 'vsp' | 'creators' | 'filmmakers'

interface PathwayCardMeta {
  id: PathwayId
  href: string
  accent: 'emerald' | 'indigo' | 'amber'
}

const PATHWAY_CARDS_META: readonly PathwayCardMeta[] = [
  { id: 'vsp', href: '/for/vsp', accent: 'emerald' },
  { id: 'creators', href: '/for/creators', accent: 'indigo' },
  { id: 'filmmakers', href: '/for/filmmakers', accent: 'amber' },
] as const

const ACCENT_STYLES = {
  emerald: {
    card: 'border-emerald-400/40 bg-gradient-to-b from-emerald-950/30 via-slate-900/95 to-slate-950 hover:border-emerald-400/65 shadow-lg shadow-emerald-950/20',
    badge: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
    metric: 'text-emerald-300',
    icon: 'text-emerald-400',
    cta: 'border border-emerald-400/50 bg-emerald-500/20 text-white hover:bg-emerald-500/35 hover:border-emerald-300/70',
  },
  indigo: {
    card: 'border-indigo-400/40 bg-gradient-to-b from-indigo-950/30 via-slate-900/95 to-slate-950 hover:border-indigo-400/65 shadow-lg shadow-indigo-950/20',
    badge: 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200',
    metric: 'text-cyan-300',
    icon: 'text-indigo-400',
    cta: 'border border-indigo-400/50 bg-indigo-500/20 text-white hover:bg-indigo-500/35 hover:border-indigo-300/70',
  },
  amber: {
    card: 'border-amber-400/40 bg-gradient-to-b from-amber-950/25 via-slate-900/95 to-slate-950 hover:border-amber-400/65 shadow-lg shadow-amber-950/20',
    badge: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
    metric: 'text-amber-300',
    icon: 'text-amber-400',
    cta: 'border border-amber-400/50 bg-amber-500/20 text-white hover:bg-amber-500/35 hover:border-amber-300/70',
  },
} as const

function CardIcon({ id, className }: { id: PathwayId; className: string }) {
  if (id === 'vsp') return <Briefcase className={className} aria-hidden />
  if (id === 'creators') return <Tv className={className} aria-hidden />
  return <Clapperboard className={className} aria-hidden />
}

export function AudiencePathwaysSection() {
  const locale = useLocale()
  const t = useTranslations('audienceSolutions')
  const tr = (key: string, fallback: string) =>
    localizeUsdText(t.has(key) ? t(key) : fallback, locale)

  return (
    <section
      id={AUDIENCE_PATHWAYS_SECTION_ID}
      data-testid="audience-pathways-section"
      aria-label={tr('ariaLabel', AUDIENCE_SOLUTIONS_COPY.ariaLabel)}
      className="relative scroll-mt-24 md:scroll-mt-28 border-y border-white/10 bg-gradient-to-b from-slate-950 via-[#09111F] to-slate-950 py-14 sm:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl text-center">
          <div className="inline-flex items-center justify-center gap-2 rounded-2xl sm:rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-1.5 text-[10px] sm:text-[11px] font-bold uppercase leading-snug tracking-[0.14em] sm:tracking-[0.16em] text-cyan-200">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden />
            <span>{tr('eyebrow', AUDIENCE_SOLUTIONS_COPY.eyebrow)}</span>
          </div>
          <h2 className="mt-3 text-balance text-2xl font-bold tracking-tight text-white sm:text-4xl">
            {tr('headlineLead', AUDIENCE_SOLUTIONS_COPY.headlineLead)}{' '}
            <span className="bg-gradient-to-r from-emerald-300 via-cyan-300 to-amber-300 bg-clip-text text-transparent">
              {tr('headlineAccent', AUDIENCE_SOLUTIONS_COPY.headlineAccent)}
            </span>
          </h2>
          <p className="mt-3 mx-auto max-w-3xl text-sm sm:text-base text-slate-300 leading-relaxed">
            {tr('subtitle', AUDIENCE_SOLUTIONS_COPY.subtitle)}
          </p>
        </div>

        <div className="mt-9 mx-auto max-w-2xl lg:max-w-none grid grid-cols-1 gap-6 lg:grid-cols-3">
          {PATHWAY_CARDS_META.map((meta) => {
            const styles = ACCENT_STYLES[meta.accent]
            const fallback = AUDIENCE_SOLUTIONS_COPY.cards[meta.id]
            const rawBullets = t.has(`cards.${meta.id}.bullets`)
              ? (t.raw(`cards.${meta.id}.bullets`) as unknown)
              : null
            const bullets =
              Array.isArray(rawBullets) && rawBullets.length > 0
                ? rawBullets.map((b) => localizeUsdText(String(b), locale))
                : fallback.bullets.map((b) => localizeUsdText(b, locale))

            return (
              <div
                key={meta.id}
                data-testid={`pathway-card-${meta.id}`}
                className={`relative flex flex-col justify-between rounded-2xl border p-5 sm:p-6 transition-all ${styles.card}`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${styles.badge}`}
                    >
                      <CardIcon id={meta.id} className="h-3 w-3 shrink-0" />
                      <span>{tr(`cards.${meta.id}.badge`, fallback.badge)}</span>
                    </span>
                  </div>

                  <h3 className="mt-4 text-xl font-bold tracking-tight text-white">
                    {tr(`cards.${meta.id}.title`, fallback.title)}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    {tr(`cards.${meta.id}.subtitle`, fallback.subtitle)}
                  </p>

                  {/* Headline Proof Metric */}
                  <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/80 px-3.5 py-3 flex items-baseline justify-between gap-3">
                    <span className={`shrink-0 whitespace-nowrap text-xl sm:text-2xl font-extrabold tabular-nums ${styles.metric}`}>
                      {tr(`cards.${meta.id}.proofMetric`, fallback.proofMetric)}
                    </span>
                    <span className="min-w-0 text-right text-[11px] font-medium leading-snug text-slate-300">
                      {tr(`cards.${meta.id}.proofLabel`, fallback.proofLabel)}
                    </span>
                  </div>

                  {/* Lightweight 3-Segment Production Mix Spectrum Bar for Creators */}
                  {meta.id === 'creators' ? (
                    <div
                      data-testid="creators-spectrum-bar"
                      className="mt-3 rounded-xl border border-indigo-400/20 bg-slate-950/75 px-3 py-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        <span>
                          {tr(
                            'cards.creators.spectrumBar.label',
                            AUDIENCE_SOLUTIONS_COPY.cards.creators.spectrumBar.label
                          )}
                        </span>
                      </div>
                      <div className="mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-900 ring-1 ring-white/10">
                        <div className="h-full w-1/2 bg-emerald-400/80" />
                        <div className="h-full w-[35%] bg-cyan-400/80 border-x border-slate-950/70" />
                        <div className="h-full w-[15%] bg-amber-400/85" />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] font-semibold">
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden />
                          {tr(
                            'cards.creators.spectrumBar.live',
                            AUDIENCE_SOLUTIONS_COPY.cards.creators.spectrumBar.live
                          )}
                        </span>
                        <span className="inline-flex items-center gap-1 text-cyan-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" aria-hidden />
                          {tr(
                            'cards.creators.spectrumBar.express',
                            AUDIENCE_SOLUTIONS_COPY.cards.creators.spectrumBar.express
                          )}
                        </span>
                        <span className="inline-flex items-center gap-1 text-amber-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden />
                          {tr(
                            'cards.creators.spectrumBar.motion',
                            AUDIENCE_SOLUTIONS_COPY.cards.creators.spectrumBar.motion
                          )}
                        </span>
                      </div>
                    </div>
                  ) : null}

                  <ul className="mt-4 space-y-2.5">
                    {bullets.map((bullet, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed text-slate-200">
                        <CheckCircle2 className={`mt-0.5 h-4 w-4 shrink-0 ${styles.icon}`} aria-hidden />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-4 border-t border-white/10 space-y-2.5">
                  <p className="text-[11px] font-mono text-slate-400">
                    {tr(`cards.${meta.id}.recommendedPlans`, fallback.recommendedPlans)}
                  </p>
                  <Link
                    href={meta.href}
                    data-testid={`pathway-cta-${meta.id}`}
                    className={`inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all ${styles.cta}`}
                  >
                    <span>{tr(`cards.${meta.id}.ctaLabel`, fallback.ctaLabel)}</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

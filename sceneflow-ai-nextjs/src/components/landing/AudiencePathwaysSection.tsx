'use client'

import Link from 'next/link'
import { useLocale } from 'next-intl'
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clapperboard,
  Sparkles,
  Tv,
} from 'lucide-react'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'

export const AUDIENCE_PATHWAYS_SECTION_ID = 'choose-your-path'

interface PathwayCard {
  id: 'vsp' | 'creators' | 'filmmakers'
  href: string
  badge: string
  primaryTag?: string
  title: string
  subtitle: string
  proofMetric: string
  proofLabel: string
  bullets: readonly string[]
  ctaLabel: string
  recommendedPlans: string
  accent: 'emerald' | 'indigo' | 'amber'
}

const PATHWAY_CARDS: readonly PathwayCard[] = [
  {
    id: 'vsp',
    href: '/for/vsp',
    badge: 'Primary Focus · B2B White-Label Studio',
    primaryTag: '★ Flagship Business Model',
    title: 'Video Service Providers (VSPs)',
    subtitle:
      'Turn one-project clients (memoirs, training, brand commercials, real estate) into a recurring high-margin white-label studio with 0% SceneFlow rev share.',
    proofMetric: '80%–94%',
    proofLabel: 'Pre-labor margin on $149–$1,499 client jobs',
    bullets: [
      'Sell $149 Express 4K Tributes (~$17 compute) & $699 Full-Motion Signature films ($43–$128 compute)',
      '100% white-label client intake, quote gate, credit caps & zero-login Screening Rooms',
      'Concurrent Production Agent + Flow Director QA keeps PM labor under 1.5–2 hrs/job',
    ],
    ctaLabel: 'Explore VSP Solution',
    recommendedPlans: 'Operator Pro ($149/mo) · Agency Scale ($499/mo)',
    accent: 'emerald',
  },
  {
    id: 'creators',
    href: '/for/creators',
    badge: 'YouTube, Podcasts, Docs & Short-Form',
    title: 'Social Media Creators',
    subtitle:
      'Automate a sustainable, high-retention multi-platform publishing cadence—compressing 40-hour episodes down to 2–4 hours with locked cast & 70+ language reach.',
    proofMetric: '$21 / $66',
    proofLabel: 'All-in Smart 4K (15-min ep / 50-min doc)',
    bullets: [
      'Lock one Series Bible & Continuity Vault across recurring episodes, podcasts & docuseries',
      'Audience Resonance™ story QA built to protect YouTube Partner Program & Smart TV RPM',
      '1-click 70+ language dubbing + automated Shorts/Reels highlight packs from 1 master',
    ],
    ctaLabel: 'Explore Social Creator Solution',
    recommendedPlans: 'Creator Express ($29/mo) · Creator Studio ($49/mo)',
    accent: 'indigo',
  },
  {
    id: 'filmmakers',
    href: '/for/filmmakers',
    badge: 'Hollywood Hybrid Live-Action + AI',
    title: 'Independent Filmmakers',
    subtitle:
      'Bring Hollywood’s hybrid AI + live-action pipeline to indie cinema—cutting location, action-unit, period-set, VFX & reshoot costs by up to 75%.',
    proofMetric: 'Up to 75%',
    proofLabel: 'Savings on location, action, VFX & reshoots',
    bullets: [
      'Upload real actor headshots & on-set plates to generate continuity-locked AI scenes & pickups',
      'Draft fast at 360p ($0.0232/s) → verify with Flow Director QA → upscale winners to 1080p/4K',
      'Export clean plates for DaVinci Resolve / Premiere Pro or assemble pitch sizzles & festival dubs',
    ],
    ctaLabel: 'Explore Filmmaker Solution',
    recommendedPlans: 'Creator Studio ($49/mo) · Agency Scale ($499/mo)',
    accent: 'amber',
  },
] as const

const ACCENT_STYLES = {
  emerald: {
    card: 'border-emerald-400/50 bg-gradient-to-b from-emerald-950/35 via-slate-900/95 to-slate-950 shadow-xl shadow-emerald-950/30 ring-1 ring-emerald-400/20',
    badge: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
    metric: 'text-emerald-300',
    icon: 'text-emerald-400',
    cta: 'bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 text-slate-950 hover:brightness-110 shadow-lg shadow-emerald-500/20',
  },
  indigo: {
    card: 'border-indigo-400/35 bg-gradient-to-b from-indigo-950/30 via-slate-900/95 to-slate-950 hover:border-indigo-400/55',
    badge: 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200',
    metric: 'text-cyan-300',
    icon: 'text-indigo-400',
    cta: 'border border-indigo-400/50 bg-indigo-500/20 text-white hover:bg-indigo-500/35',
  },
  amber: {
    card: 'border-amber-400/35 bg-gradient-to-b from-amber-950/25 via-slate-900/95 to-slate-950 hover:border-amber-400/55',
    badge: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
    metric: 'text-amber-300',
    icon: 'text-amber-400',
    cta: 'border border-amber-400/50 bg-amber-500/20 text-white hover:bg-amber-500/35',
  },
} as const

function CardIcon({ id, className }: { id: PathwayCard['id']; className: string }) {
  if (id === 'vsp') return <Briefcase className={className} aria-hidden />
  if (id === 'creators') return <Tv className={className} aria-hidden />
  return <Clapperboard className={className} aria-hidden />
}

export function AudiencePathwaysSection() {
  const locale = useLocale()
  const money = (text: string) => localizeUsdText(text, locale)

  return (
    <section
      id={AUDIENCE_PATHWAYS_SECTION_ID}
      data-testid="audience-pathways-section"
      aria-label="Choose Your SceneFlow Solution"
      className="relative scroll-mt-24 md:scroll-mt-28 border-y border-white/10 bg-gradient-to-b from-slate-950 via-[#09111F] to-slate-950 py-14 sm:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-200">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden />
            <span>One Automated Production Studio · Three Focused Solutions</span>
          </div>
          <h2 className="mt-3 text-balance text-2xl font-bold tracking-tight text-white sm:text-4xl">
            Built First for{' '}
            <span className="bg-gradient-to-r from-emerald-300 via-cyan-300 to-indigo-300 bg-clip-text text-transparent">
              White-Label Video Studios
            </span>{' '}
            — Tailored for Creators &amp; Indie Film.
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
            Pick your path below to see the exact workflow, cost math, and deliverables engineered for your business.
          </p>
        </div>

        <div className="mt-9 mx-auto max-w-2xl lg:max-w-none grid grid-cols-1 gap-6 lg:grid-cols-3">
          {PATHWAY_CARDS.map((card) => {
            const styles = ACCENT_STYLES[card.accent]
            return (
              <div
                key={card.id}
                data-testid={`pathway-card-${card.id}`}
                className={`relative flex flex-col justify-between rounded-2xl border p-5 sm:p-6 transition-all ${styles.card}`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${styles.badge}`}
                    >
                      <CardIcon id={card.id} className="h-3 w-3 shrink-0" />
                      <span>{card.badge}</span>
                    </span>
                    {card.primaryTag ? (
                      <span className="rounded-full bg-emerald-400 px-2.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                        {card.primaryTag}
                      </span>
                    ) : null}
                  </div>

                  <h3 className="mt-4 text-xl font-bold tracking-tight text-white">
                    {card.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    {money(card.subtitle)}
                  </p>

                  {/* Headline Proof Metric */}
                  <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/80 px-3.5 py-3 flex items-baseline justify-between gap-3">
                    <span className={`shrink-0 whitespace-nowrap text-xl sm:text-2xl font-extrabold tabular-nums ${styles.metric}`}>
                      {money(card.proofMetric)}
                    </span>
                    <span className="min-w-0 text-right text-[11px] font-medium leading-snug text-slate-300">
                      {money(card.proofLabel)}
                    </span>
                  </div>

                  <ul className="mt-4 space-y-2.5">
                    {card.bullets.map((bullet, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed text-slate-200">
                        <CheckCircle2 className={`mt-0.5 h-4 w-4 shrink-0 ${styles.icon}`} aria-hidden />
                        <span>{money(bullet)}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-4 border-t border-white/10 space-y-2.5">
                  <p className="text-[11px] font-mono text-slate-400">
                    {money(card.recommendedPlans)}
                  </p>
                  <Link
                    href={card.href}
                    data-testid={`pathway-cta-${card.id}`}
                    className={`inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all ${styles.cta}`}
                  >
                    <span>{card.ctaLabel}</span>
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

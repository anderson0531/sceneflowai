'use client'

import Link from 'next/link'
import {
  ArrowRight,
  Clapperboard,
  Flame,
  Globe,
  Layers,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Tv,
  Users,
} from 'lucide-react'

const MONETIZATION_LAYERS = [
  {
    icon: Tv,
    accent: 'text-indigo-300',
    tag: '$1.50–$10+ RPM',
    title: 'Smart TV Mid-Roll AdSense',
    detail:
      '30–60 min lean-back documentaries, science deep-dives, and indie movies unlock 4–6+ mid-roll slots and premium living-room TV CPMs—100x stronger than $0.03 Shorts RPM.',
  },
  {
    icon: Globe,
    accent: 'text-cyan-300',
    tag: '2x–4x Global Reach',
    title: '70+ Language MLA Multiplier',
    detail:
      'Attach native Spanish, Portuguese, Hindi, Arabic, Japanese, and Thai audio tracks inside the same YouTube video via Multi-Language Audio without re-editing visuals.',
  },
  {
    icon: TrendingUp,
    accent: 'text-emerald-300',
    tag: '$15–$35 CPM',
    title: 'Mid-Roll Brand Sponsorships',
    detail:
      'Tech, gaming, VPN, education, and AI sponsors buy on average view velocity—not raw subscriber count—turning breakout releases into $5K–$15K+ sponsored episodes.',
  },
  {
    icon: Users,
    accent: 'text-amber-300',
    tag: '$1K–$10K+/mo',
    title: 'Patreon, Memberships & Paid Hype',
    detail:
      'Convert superfans into recurring members with early access, Series Bibles, behind-the-scenes workflows, story voting, and YouTube Paid Hype during launch week.',
  },
  {
    icon: Sparkles,
    accent: 'text-fuchsia-300',
    tag: 'Retain 100% IP',
    title: 'Tubi & FAST Catalog Licensing',
    detail:
      'Package completed 45–90 minute features and multi-episode seasons for non-exclusive FAST streaming deals on Tubi, Freevee, and Filmhub while keeping full IP ownership.',
  },
] as const

export function IndieCreatorMonetizationSection() {
  const scrollTo = (id: string, fallbackId?: string) => {
    const el =
      document.getElementById(id) ?? (fallbackId ? document.getElementById(fallbackId) : null)
    el?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <section
      id="indie-creator-monetization"
      className="relative scroll-mt-24 border-t border-white/10 bg-gradient-to-b from-slate-950 via-indigo-950/20 to-gray-950 py-16 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/35 bg-indigo-500/15 px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-indigo-200">
            <Tv className="h-3.5 w-3.5 text-indigo-300" aria-hidden />
            Solo AI Film Studios &amp; Indie Channels · Wide-Open Market
          </div>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
            Own the Living-Room Smart TV Shift.{' '}
            <span className="bg-gradient-to-r from-indigo-300 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
              Build a Monetized Indie Studio.
            </span>
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
            Audiences increasingly watch more{' '}
            <strong className="text-white">
              YouTube documentaries, science deep-dives, and indie full movies on living-room Smart
              TVs
            </strong>{' '}
            than legacy streaming apps offering only a handful of 10-episode seasons. Solo AI
            studios with under 25K subscribers are already hitting 500K–1M+ views in 24 hours—and
            SceneFlow gives you the narrative depth, continuity, and distribution stack to win.
          </p>
        </div>

        {/* Two Winning Solo Studio Lanes */}
        <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-cyan-500/25 bg-slate-900/80 p-6">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-3 py-0.5 text-[11px] font-semibold text-cyan-200">
                Lane 1 · High-RPM Smart TV Binge
              </span>
              <span className="text-xs font-semibold text-emerald-300">$4–$10+ Tier-1 RPM</span>
            </div>
            <h3 className="mt-3 text-xl font-bold text-white">
              Documentaries, Science Deep-Dives &amp; Historical Docudramas
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Living-room viewers actively search for 30–60 minute deep dives on space, physics,
              ancient civilizations, engineering marvels, and true business history. Combine
              Express 4K Cinema with selective Full-Motion historical reenactments for ultra-low
              compute cost, high retention, and zero graphic-violence ad restrictions.
            </p>
          </div>

          <div className="rounded-2xl border border-indigo-500/30 bg-slate-900/80 p-6">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/35 bg-indigo-500/15 px-3 py-0.5 text-[11px] font-semibold text-indigo-200">
                Lane 2 · Viral Breakout &amp; Fandom IP
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
                <Flame className="h-3.5 w-3.5" aria-hidden />
                7-Day YouTube Hype Multiplier
              </span>
            </div>
            <h3 className="mt-3 text-xl font-bold text-white">
              Shared-Universe Sci-Fi / Thriller Series &amp; (Full Movie) Features
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Lock one original universe in Series Room, ship monthly episodes, then package
              45–60 minute <strong className="text-white">(Full Movie)</strong> cuts for TV movie
              night. Route dialogue &amp; character continuity to{' '}
              <strong className="text-white">Veo 3.1</strong> and kinetic action choreography to{' '}
              <strong className="text-white">Kling</strong>—then mobilize subscribers in Hour 1 to
              hit YouTube&rsquo;s Hype Leaderboard.
            </p>
          </div>
        </div>

        {/* 5-Layer Monetization Stack */}
        <div className="mt-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-400">
              The 5-Layer Indie AI Studio Revenue Stack
            </h3>
            <span className="text-xs text-slate-400">
              One continuity-locked IP catalog · Five compounding income streams
            </span>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {MONETIZATION_LAYERS.map((layer) => {
              const Icon = layer.icon
              return (
                <div
                  key={layer.title}
                  className="flex flex-col rounded-2xl border border-white/10 bg-slate-900/70 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Icon className={`h-5 w-5 ${layer.accent}`} aria-hidden />
                    <span className="rounded-md border border-white/10 bg-slate-950/80 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                      {layer.tag}
                    </span>
                  </div>
                  <h4 className="mt-3 text-sm font-bold text-white">{layer.title}</h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{layer.detail}</p>
                </div>
              )
            })}
          </div>
        </div>

        {/* Why SceneFlow Clears YouTube Monetization & Beats Duct-Taped Tools */}
        <div className="mt-8 rounded-2xl border border-indigo-400/25 bg-gradient-to-r from-indigo-950/40 via-slate-900/90 to-cyan-950/30 p-6">
          <div className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-center">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <ShieldCheck className="h-4 w-4" aria-hidden />
                Built to Pass YouTube&rsquo;s Inauthentic Content Policy &amp; Protect Ad RPM
              </div>
              <p className="text-sm leading-relaxed text-slate-200">
                YouTube demonetizes generic prompt-spammed clips—but actively rewards original,
                human-directed narrative films. SceneFlow replaces 6 disconnected subscriptions with{' '}
                <strong className="text-white">
                  Audience Resonance™ story QA, Continuity Vault character/set locks, Hybrid
                  Veo/Kling motion, YouTube Multi-Playlist &amp; MLA sync, and Hour-1 Hype Launch
                  Subscriber Alerts
                </strong>
                .
              </p>
              <div className="flex flex-wrap gap-3 pt-1 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-indigo-300" aria-hidden />
                  Real storyline retention (not random clips)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Flame className="h-3.5 w-3.5 text-amber-300" aria-hidden />
                  Built-in 7-Day YouTube Hype email triggers
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clapperboard className="h-3.5 w-3.5 text-cyan-300" aria-hidden />
                  Synthetic Media disclosure &amp; RPM guardrails
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 lg:flex-col">
              <Link
                href="/login?intent=creator"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 transition-opacity hover:opacity-95"
              >
                <span>Launch Your Indie Studio ($9)</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </Link>
              <button
                type="button"
                onClick={() => scrollTo('credit-pricing', 'pricing')}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
              >
                <span>Compare Creator &amp; Studio Plans</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

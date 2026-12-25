'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useLocale } from 'next-intl'
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clapperboard,
  Eye,
  Film,
  Layers,
  Sparkles,
  Wand2,
} from 'lucide-react'
import { Header } from '@/app/components/Header'
import { FinalCTA } from '@/app/components/FinalCTA'
import { Footer } from '@/app/components/Footer'
import { ForFilmmakersSection } from '@/components/landing/ForFilmmakersSection'
import ProductionExamplesSection from '@/components/landing/ProductionExamplesSection'
import PricingCredits from '@/components/landing/PricingCredits'
import { TrustSafeguardSection } from '@/components/landing/TrustSafeguardSection'
import { AttributionCapture } from '@/components/marketing/AttributionCapture'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'

const PrelaunchAccessModal = dynamic(
  () => import('@/components/landing/PrelaunchAccessModal'),
  { ssr: false }
)

const HYBRID_COST_ROWS = [
  {
    lineItem: 'Exotic / Period Locations, Permits & Travel Units',
    traditional: '$35,000–$80,000',
    sceneflow: '$45–$180 (AI Location Plates & Scenes)',
    savings: 'Up to 95%',
  },
  {
    lineItem: 'Second-Unit Action, Stunts, Aerials & VFX Sequences (5–10 min)',
    traditional: '$40,000–$100,000',
    sceneflow: '$43–$86 (360p Draft → 1080p/4K Upscale)',
    savings: 'Up to 95%',
  },
  {
    lineItem: 'Pickups, Reshoots & Continuity Patch Inserts',
    traditional: '$15,000–$35,000',
    sceneflow: '$15–$40 (Cast-Locked AI Inserts)',
    savings: 'Up to 95%',
  },
  {
    lineItem: 'Pre-Vis Animatic, Financing Pitch Sizzle & Festival Dubs (70+ Langs)',
    traditional: '$15,000–$35,000',
    sceneflow: '$26–$95 (Same-Day Pitch & Dubs)',
    savings: 'Up to 95%',
  },
  {
    lineItem: 'Principal Cast Live-Action Photography (Kept On Camera)',
    traditional: '$35,000–$60,000',
    sceneflow: '$35,000–$60,000 (Focused Hero Dialogue Days)',
    savings: 'Concentrated Quality',
  },
] as const

export function FilmmakersSolutionPage() {
  const locale = useLocale()
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const money = (text: string) => localizeUsdText(text, locale)

  const handleStartFilmmaker = () => {
    if (prelaunchOnly && openPrelaunchAccessModal({ tier: 'starter', source: 'filmmakers-solution-hero' })) {
      return
    }
    window.location.href = getSignupUrlForTier('starter')
  }

  return (
    <div className="landing-surface min-h-screen bg-gray-950 text-white overflow-x-clip">
      <AttributionCapture vertical="indie-studios" />
      <Header />
      {prelaunchOnly ? <PrelaunchAccessModal /> : null}

      {/* Focused Filmmaker Hero */}
      <section className="relative pt-24 pb-14 md:pt-36 xl:pt-32 sm:pb-20 border-b border-white/10 bg-gradient-to-b from-amber-950/30 via-slate-950 to-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-4xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/15 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-amber-200">
              <Clapperboard className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden />
              <span>Independent Filmmakers · Hybrid Live-Action + AI Studio</span>
            </div>

            <h1 className="mt-5 text-balance text-3xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl leading-[1.1]">
              Hollywood’s Hybrid AI + Live-Action Pipeline —{' '}
              <span className="bg-gradient-to-r from-amber-300 via-orange-200 to-cyan-300 bg-clip-text text-transparent">
                Cut Production Costs by Up to 75%.
              </span>
            </h1>

            <p className="mx-auto mt-4 max-w-3xl text-sm sm:text-lg text-slate-300 leading-relaxed">
              Major studios already combine principal photography with AI-generated locations, second-unit action, VFX plates, and rapid pre-vis. SceneFlow puts that exact hybrid workflow in the hands of independent directors—locking your real actors, wardrobe, and sets in a Continuity Vault so filmed scenes and AI shots cut together seamlessly.
            </p>

            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartFilmmaker}
                className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 px-6 py-3 text-sm sm:text-base font-bold text-slate-950 shadow-lg shadow-amber-500/25 hover:brightness-110 transition-all cursor-pointer"
              >
                <span>
                  {prelaunchOnly
                    ? 'Request Creator Studio Access ($49/mo)'
                    : money('Start Creator Studio ($49/mo)')}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <a
                href="#for-filmmakers"
                className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-5 py-3 text-sm sm:text-base font-semibold text-amber-100 hover:bg-amber-500/20 transition-colors"
              >
                <Sparkles className="h-4 w-4 shrink-0 text-amber-300" aria-hidden />
                <span>Apply to Originals Seed Program</span>
              </a>
            </div>

            {/* 4-Card Filmmaker Proof Strip */}
            <div className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                { val: 'Up to 75%', label: 'Lower Total Shoot Cost', sub: 'Replace locations, action & reshoots' },
                { val: '$43 / 5m', label: 'AI Action / VFX Unit', sub: '360p Draft → 1080p Upscale' },
                { val: '11 Checks', label: 'Flow Director Visual QA', sub: 'Face, wardrobe, 180° axis & lighting' },
                { val: '100% IP', label: 'You Own Every Frame', sub: 'Export clean 1080p/4K to your NLE' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-amber-400/25 bg-slate-900/80 p-4 text-center"
                >
                  <div className="text-xl sm:text-2xl font-extrabold text-amber-300 tabular-nums">
                    {money(stat.val)}
                  </div>
                  <div className="mt-1 text-xs font-bold text-white">{stat.label}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{money(stat.sub)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4-Step Hybrid Live-Action + AI Workflow */}
      <section className="py-14 sm:py-20 border-b border-white/10 bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center mb-10">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">
              How Indie Directors Blend Principal Photography + SceneFlow AI
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-white">
              Shoot Your Hero Performances on Camera. Automate the Expensive World Around Them.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: '01',
                icon: Camera,
                title: 'Lock Real Cast & Set Plates',
                body: 'Upload actor headshots, costume photos, and principal-photography stills from your real shoot into SceneFlow’s Continuity Vault so every AI shot matches your camera package.',
              },
              {
                step: '02',
                icon: Wand2,
                title: 'Draft Expensive Scenes Fast (360p)',
                body: 'Run Audience Resonance™ script optimization, then draft aerials, sci-fi/period worlds, crowd scenes, stunts, and pickup inserts concurrently at $0.0232/s—78% cheaper than native 1080p.',
              },
              {
                step: '03',
                icon: Eye,
                title: 'Flow Director Continuity Audit',
                body: 'Multimodal visual review flags identity drift, wardrobe mismatches, lighting jumps, and 180° axis violations at the 360p draft stage before you spend upscale credits.',
              },
              {
                step: '04',
                icon: Film,
                title: 'Upscale & Cut Into Your NLE',
                body: 'Upscale locked takes to 1080p or 4K and drop clean clips directly into DaVinci Resolve, Premiere Pro, or Avid—plus ship 70+ language international festival dubs from 1 timeline.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-white/10 bg-slate-900/75 p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="rounded-md border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-200">
                      STEP {item.step}
                    </span>
                    <item.icon className="h-5 w-5 text-amber-300" aria-hidden />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-white">{item.title}</h3>
                  <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-300">
                    {money(item.body)}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Indie Hybrid Cost Comparison Table */}
          <div className="mt-12 rounded-2xl border border-amber-400/25 bg-slate-900/75 overflow-hidden">
            <div className="border-b border-white/10 bg-slate-950/80 px-5 py-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white">
                  Illustrative Micro-Budget Feature Comparison: Traditional Crew vs. SceneFlow Hybrid
                </h3>
                <p className="text-xs text-slate-400">
                  Keep principal cast dialogue live-action while offloading locations, second-unit action, VFX, reshoots &amp; pre-vis to SceneFlow AI.
                </p>
              </div>
              <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3 py-1 text-xs font-bold text-emerald-200">
                Total Budget: $140K–$310K → $36K–$61K (~75% Reduction)
              </span>
            </div>
            {/* Mobile Stacked Comparison Cards (< md) so 75% savings are readable without blind horizontal scroll */}
            <div className="divide-y divide-white/10 md:hidden" data-testid="filmmaker-cost-cards-mobile">
              {HYBRID_COST_ROWS.map((row) => (
                <div key={row.lineItem} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-bold text-white leading-snug">{row.lineItem}</h4>
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                      <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden />
                      {row.savings}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-lg border border-white/10 bg-slate-950/70 p-2.5">
                      <span className="block text-slate-400">Traditional Shoot</span>
                      <span className="mt-0.5 block font-semibold text-slate-300 tabular-nums">
                        {money(row.traditional)}
                      </span>
                    </div>
                    <div className="rounded-lg border border-cyan-400/20 bg-cyan-950/20 p-2.5">
                      <span className="block text-cyan-300/90">SceneFlow Hybrid</span>
                      <span className="mt-0.5 block font-semibold text-cyan-100 tabular-nums">
                        {money(row.sceneflow)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop & Tablet Comparison Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-white/10 bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-5">Production Line Item</th>
                    <th className="py-3 px-4 text-right">Traditional Indie Shoot</th>
                    <th className="py-3 px-4 text-right">SceneFlow Hybrid Pipeline</th>
                    <th className="py-3 px-5 text-right">Impact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {HYBRID_COST_ROWS.map((row) => (
                    <tr key={row.lineItem} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5 font-semibold text-white">{row.lineItem}</td>
                      <td className="py-3.5 px-4 text-right text-slate-400 tabular-nums">
                        {money(row.traditional)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-cyan-200 tabular-nums">
                        {money(row.sceneflow)}
                      </td>
                      <td className="py-3.5 px-5 text-right font-bold text-emerald-300">
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          {row.savings}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Refocused Existing Originals Seed + Playable Genre Proof */}
      <ForFilmmakersSection />
      <ProductionExamplesSection />

      {/* Cross-Link Strip */}
      <section className="border-y border-white/10 bg-slate-900/50 py-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <Layers className="h-4 w-4 text-amber-400 shrink-0" aria-hidden />
            <span>Also offering white-label client video services or recurring social series?</span>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/for/vsp"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 hover:text-white"
            >
              <span>White-Label VSP Solution</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
            <Link
              href="/for/creators"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 hover:text-white"
            >
              <span>Social Creators Solution</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      <PricingCredits />
      <TrustSafeguardSection />
      <FinalCTA />
      <Footer />
    </div>
  )
}

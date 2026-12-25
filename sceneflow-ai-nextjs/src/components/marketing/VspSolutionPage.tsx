'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useLocale } from 'next-intl'
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Cpu,
  DollarSign,
  ExternalLink,
  Layers,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react'
import { Header } from '@/app/components/Header'
import { FinalCTA } from '@/app/components/FinalCTA'
import { Footer } from '@/app/components/Footer'
import { VideoServicesSpotlightSection } from '@/components/landing/VideoServicesSpotlightSection'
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

const VSP_PACKAGES = [
  {
    name: '10–15 Min Same-Day Express 4K Tribute',
    mode: 'Smart 4K Express',
    clientFee: '$149',
    compute: '~$17',
    pmTime: '1 hr ($35)',
    netProfit: '+$97',
    margin: '89% pre-labor',
    highlight: false,
  },
  {
    name: '30–60 Min Express 4K Feature Memoir',
    mode: 'Smart 4K Express',
    clientFee: '$349',
    compute: '$32–$51',
    pmTime: '2 hrs ($70)',
    netProfit: '+$238',
    margin: '88% pre-labor',
    highlight: false,
  },
  {
    name: '5–15 Min Full-Motion Commercial / Module / Tribute',
    mode: '360p Draft → 1080p Upscale',
    clientFee: '$699',
    compute: '$43–$128',
    pmTime: '1.5–2 hrs ($53–$70)',
    netProfit: '+$501 to +$603',
    margin: '82%–94% pre-labor',
    highlight: true,
  },
  {
    name: '50 Min Full-Motion Cinematic Feature / Heirloom',
    mode: '360p Draft → 1080p Upscale',
    clientFee: '$999–$1,499',
    compute: '$311–$425',
    pmTime: '3–4 hrs ($105–$140)',
    netProfit: '+$434 to +$950+',
    margin: '58%–79% pre-labor',
    highlight: false,
  },
] as const

export function VspSolutionPage() {
  const locale = useLocale()
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const money = (text: string) => localizeUsdText(text, locale)

  const handleStartVsp = () => {
    if (prelaunchOnly && openPrelaunchAccessModal({ tier: 'pro', source: 'vsp-solution-hero' })) {
      return
    }
    window.location.href = getSignupUrlForTier('pro')
  }

  return (
    <div className="landing-surface min-h-screen bg-gray-950 text-white overflow-x-clip">
      <AttributionCapture vertical="general" />
      <Header />
      {prelaunchOnly ? <PrelaunchAccessModal /> : null}

      {/* Focused VSP Hero */}
      <section className="relative pt-24 pb-14 md:pt-36 xl:pt-32 sm:pb-20 border-b border-white/10 bg-gradient-to-b from-emerald-950/30 via-slate-950 to-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-4xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-emerald-200">
              <Briefcase className="h-3.5 w-3.5 text-emerald-300 shrink-0" aria-hidden />
              <span>White-Label Video Service Providers (VSPs) · 0% Revenue Share</span>
            </div>

            <h1 className="mt-5 text-balance text-3xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl leading-[1.1]">
              Turn One-Project Clients Into a{' '}
              <span className="bg-gradient-to-r from-emerald-300 via-teal-200 to-cyan-300 bg-clip-text text-transparent">
                High-Margin Video Production Business.
              </span>
            </h1>

            <p className="mx-auto mt-4 max-w-3xl text-sm sm:text-lg text-slate-300 leading-relaxed">
              {money(
                'Families commissioning milestone memoirs, businesses ordering training modules, brands launching 5-minute commercials, and real estate brokerages happily pay $149–$1,499+ instead of $3,500–$25,000 film crews. SceneFlow automates intake, continuity, concurrent generation, and Flow Director QA under your brand—so you deliver in hours and keep 100% of client revenue.'
              )}
            </p>

            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartVsp}
                className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 px-6 py-3 text-sm sm:text-base font-bold text-slate-950 shadow-lg shadow-emerald-500/25 hover:brightness-110 transition-all cursor-pointer"
              >
                <span>
                  {prelaunchOnly
                    ? 'Request Operator Pro Access ($149/mo)'
                    : money('Launch Operator Pro ($149/mo)')}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <Link
                href="/showcase"
                className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/15 px-5 py-3 text-sm sm:text-base font-bold text-amber-200 hover:bg-amber-500/25 hover:text-white transition-colors"
              >
                <Sparkles className="h-4 w-4 shrink-0 text-amber-300" aria-hidden />
                <span>Preview White-Label Client Storefront</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </Link>
            </div>

            {/* 4-Card VSP Proof Strip */}
            <div className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                { val: '0%', label: 'SceneFlow Rev Share', sub: 'Invoice clients directly' },
                { val: '+$501–$603', label: 'Net Profit / $699 Job', sub: '5–15m Full-Motion after PM' },
                { val: '10–29 min', label: 'Concurrent Agent Speed', sub: 'DAG waves + Flow Director QA' },
                { val: '1.30×–1.35×', label: 'Wholesale Compute', sub: 'Locked on Pro & Agency Scale' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-emerald-400/25 bg-slate-900/80 p-4 text-center"
                >
                  <div className="text-xl sm:text-2xl font-extrabold text-emerald-300 tabular-nums">
                    {money(stat.val)}
                  </div>
                  <div className="mt-1 text-xs font-bold text-white">{money(stat.label)}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{money(stat.sub)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* VSP Full-Motion + Express Client Rate Card & Margin Table */}
      <section className="py-14 sm:py-20 border-b border-white/10 bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">
                Express 4K + Full-Motion Draft-and-Upscale · Operator Pro (1.35× Wholesale)
              </p>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold text-white">
                {money('Example Client Rate Card ($149 → $1,499) & Net Cash Profit Per Project')}
              </h2>
            </div>
            <Link
              href="/founding-operators"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25 hover:text-white transition-colors"
            >
              <DollarSign className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{money('Founding Operator 90-Day Charter ($299) →')}</span>
            </Link>
          </div>

          {/* Mobile Stacked Rate Cards (< md) so Net Profit is visible immediately without horizontal scrolling */}
          <div className="grid grid-cols-1 gap-3 md:hidden" data-testid="vsp-rate-cards-mobile">
            {VSP_PACKAGES.map((pkg) => (
              <div
                key={pkg.name}
                className={`rounded-2xl border p-4 ${
                  pkg.highlight
                    ? 'border-emerald-400/50 bg-emerald-950/35 shadow-lg shadow-emerald-950/30'
                    : 'border-white/10 bg-slate-900/75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-bold text-white">{money(pkg.name)}</h3>
                      {pkg.highlight ? (
                        <span className="rounded bg-emerald-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                          Signature
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">{pkg.mode}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-base font-extrabold text-emerald-300 tabular-nums">
                      {money(pkg.netProfit)}
                    </div>
                    <div className="text-[10px] font-medium text-emerald-200/80">{pkg.margin}</div>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-2.5 text-[11px]">
                  <div>
                    <span className="block text-slate-400">Client Fee</span>
                    <span className="font-bold text-white tabular-nums">{money(pkg.clientFee)}</span>
                  </div>
                  <div>
                    <span className="block text-slate-400">Compute</span>
                    <span className="font-mono text-cyan-300 tabular-nums">{money(pkg.compute)}</span>
                  </div>
                  <div>
                    <span className="block text-slate-400">PM Labor</span>
                    <span className="text-slate-200 tabular-nums">{money(pkg.pmTime)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop & Tablet Comparison Table (md+) */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-white/10 bg-slate-900/75">
            <table className="w-full min-w-[680px] text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-slate-950/90 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-3.5 px-4">Client Package</th>
                  <th className="py-3.5 px-3">Pipeline</th>
                  <th className="py-3.5 px-3 text-right">Client Fee</th>
                  <th className="py-3.5 px-3 text-right">SceneFlow Compute</th>
                  <th className="py-3.5 px-3 text-right">PM Labor ($35/hr)</th>
                  <th className="py-3.5 px-4 text-right">VSP Net Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {VSP_PACKAGES.map((pkg) => (
                  <tr
                    key={pkg.name}
                    className={pkg.highlight ? 'bg-emerald-950/35' : 'hover:bg-white/[0.02]'}
                  >
                    <td className="py-3.5 px-4 font-bold text-white">
                      {money(pkg.name)}
                      {pkg.highlight ? (
                        <span className="ml-2 inline-block rounded bg-emerald-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                          Signature
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3.5 px-3 text-slate-300">{pkg.mode}</td>
                    <td className="py-3.5 px-3 text-right font-bold text-white tabular-nums">
                      {money(pkg.clientFee)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-cyan-300 tabular-nums">
                      {money(pkg.compute)}
                    </td>
                    <td className="py-3.5 px-3 text-right text-slate-300 tabular-nums">
                      {money(pkg.pmTime)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-extrabold text-emerald-300 tabular-nums">
                      {money(pkg.netProfit)}{' '}
                      <span className="block text-[10px] font-medium text-emerald-200/80">
                        {pkg.margin}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 3 VSP Automation Performance Pillars */}
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
            {[
              {
                icon: Zap,
                title: 'Draft Fast at 360p → Upscale Winners Only',
                body: 'Iterate shots at $0.0232/s (78% cheaper than 1080p) and pay wholesale 1.30×–1.35× upscales strictly on client-approved takes—cutting full-motion compute up to 55% vs. DIY prompt-and-pray tools.',
              },
              {
                icon: ShieldCheck,
                title: 'Flow Director Visual QA + Credit Caps',
                body: 'Multimodal visual review audits 11 defect categories (identity drift, wardrobe, 180° axis, audio sync) before upscale while hard per-project credit caps guarantee every client order stays profitable.',
              },
              {
                icon: Cpu,
                title: 'Concurrent Production Agent Waves',
                body: 'Run independent beat clips concurrently in parallel DAG waves—delivering 5-min commercials in ~10 min, 15-min training/memoirs in ~29 min, and 50-min features in ~98 min unattended.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-white/10 bg-slate-900/70 p-5"
              >
                <item.icon className="h-5 w-5 text-emerald-400" aria-hidden />
                <h3 className="mt-3 text-base font-bold text-white">{item.title}</h3>
                <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-300">
                  {money(item.body)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Refocused Existing Full White-Label Vertical Playbooks & Proof */}
      <VideoServicesSpotlightSection />

      {/* Switch to Other Solutions Strip */}
      <section className="border-y border-white/10 bg-slate-900/50 py-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <Layers className="h-4 w-4 text-cyan-400 shrink-0" aria-hidden />
            <span>Also exploring direct creation or hybrid cinema?</span>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/for/creators"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 hover:text-white"
            >
              <span>Social Creators Solution</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
            <Link
              href="/for/filmmakers"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 hover:text-white"
            >
              <span>Independent Filmmakers Solution</span>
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

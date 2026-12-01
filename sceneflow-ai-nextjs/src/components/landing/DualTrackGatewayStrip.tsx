'use client'

import Link from 'next/link'
import { ArrowRight, Building2, Clapperboard, Compass, Layers, ShieldCheck } from 'lucide-react'

export function DualTrackGatewayStrip() {
  const scrollTo = (id: string, fallbackId?: string) => {
    const el =
      document.getElementById(id) ?? (fallbackId ? document.getElementById(fallbackId) : null)
    el?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <section
      aria-label="Choose your SceneFlow Studio path"
      className="relative border-y border-white/10 bg-slate-950 py-10 sm:py-14"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-6 text-center sm:mb-8">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-300 sm:text-xs">
            One Credit Engine · Two Ways to Build
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
          {/* Left Card: Global Creators & Filmmakers */}
          <div className="flex flex-col justify-between rounded-2xl border border-indigo-500/25 bg-gradient-to-br from-indigo-950/25 via-slate-900/90 to-slate-950 p-5 sm:p-7">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-300">
                  <Clapperboard className="h-5 w-5" aria-hidden />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                    Solo AI Film Studios &amp; Indie Creators
                  </span>
                  <h2 className="text-lg font-bold text-white sm:text-xl">
                    Build a Monetized Indie Studio for Smart TV &amp; YouTube
                  </h2>
                </div>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-slate-300 sm:text-sm">
                Viewers now watch more{' '}
                <strong className="text-white">
                  30–60 min documentaries, science deep-dives &amp; indie movies on YouTube Smart
                  TVs
                </strong>{' '}
                than legacy streamers. Lock one universe in your{' '}
                <strong className="text-white">Continuity Vault</strong> and stack AdSense, 70+
                language MLA reach, sponsorships, Patreon &amp; FAST licensing.
              </p>

              <ul className="mt-4 space-y-1.5 text-xs text-slate-300">
                <li className="flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5 shrink-0 text-indigo-400" aria-hidden />
                  <span>Audience Resonance story QA + Hybrid Veo/Kling motion that passes YPP</span>
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-indigo-400" aria-hidden />
                  <span>YouTube Multi-Playlist sync, 70+ language MLA &amp; 7-Day Hype Launch alerts</span>
                </li>
              </ul>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2.5 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => scrollTo('indie-creator-monetization', 'credit-pricing')}
                className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-400 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 transition-opacity hover:opacity-95 cursor-pointer"
              >
                <span>Explore Indie Studio Monetization</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => scrollTo('credit-pricing', 'pricing')}
                className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-indigo-100 transition-colors hover:bg-indigo-500/30 cursor-pointer"
              >
                <span>View Credit Pricing</span>
              </button>
            </div>
          </div>

          {/* Right Card: White-Label Video Service Providers */}
          <div className="flex flex-col justify-between rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/25 via-slate-900/90 to-slate-950 p-5 sm:p-7">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                  <Building2 className="h-5 w-5" aria-hidden />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    White-Label Video Service Providers (VSPs)
                  </span>
                  <h2 className="text-lg font-bold text-white sm:text-xl">
                    Power a Turnkey White-Label Video Business
                  </h2>
                </div>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-slate-300 sm:text-sm">
                Use SceneFlow as your invisible backend with bulk credit tiers, zero agency revenue
                share, and branded client portals for{' '}
                <strong className="text-white">Real Estate Immersive Tours</strong>,{' '}
                <strong className="text-white">Life Memoirs</strong>,{' '}
                <strong className="text-white">Training/SOPs</strong>, and{' '}
                <strong className="text-white">Brand Films</strong>.
              </p>

              <ul className="mt-4 space-y-1.5 text-xs text-slate-300">
                <li className="flex items-center gap-2">
                  <Compass className="h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden />
                  <span>Deliver Interactive Tours + Master Walkthroughs + Social Reels from 1 run</span>
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
                  <span>100% white-label intake, client hosting &amp; BYOK Enterprise scaling</span>
                </li>
              </ul>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2.5 pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => scrollTo('white-label-studios', 'video-services')}
                className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 transition-opacity hover:opacity-95 cursor-pointer"
              >
                <span>Explore White-Label Studios</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <Link
                href="/property-tours"
                className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/25"
              >
                <Compass className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden />
                <span>Live Immersive Tour Demo</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

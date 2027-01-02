'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Film,
  Globe,
  HeartHandshake,
  Layers,
  Music,
  Play,
  Share2,
  ShieldCheck,
  Sparkles,
  Volume2,
} from 'lucide-react'
import { getPipelineDemoBlueprintHref } from '@/config/landing/productionPipelineDemo'

export const BLUEPRINT_STORYBOARD_SPOTLIGHT_ID = 'shared-blueprint-player'

export function BlueprintStoryboardSpotlight() {
  const t = useTranslations('blueprintSpotlight')
  const tr = (key: string, fallback: string) => (t.has(key) ? t(key) : fallback)
  const liveBlueprintHref = getPipelineDemoBlueprintHref()
  const hasLiveBlueprint = Boolean(liveBlueprintHref && !liveBlueprintHref.includes('example-'))

  const scrollToExamples = () => {
    const el = document.getElementById('production-examples')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' })
    } else if (typeof window !== 'undefined') {
      window.location.href = '/#production-examples'
    }
  }

  return (
    <section
      id={BLUEPRINT_STORYBOARD_SPOTLIGHT_ID}
      aria-label="Shared Blueprint and 15-Chapter Storyboard Player"
      className="relative scroll-mt-24 overflow-hidden border-b border-white/10 bg-gradient-to-b from-slate-950 via-[#09101E] to-slate-950 py-14 sm:py-24"
    >
      {/* Subtle theatrical ambient glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 left-1/2 h-72 w-[760px] -translate-x-1/2 rounded-full bg-emerald-500/10 blur-[120px]"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mx-auto max-w-4xl text-center">
          <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300">
            <Play className="h-3 w-3 fill-current" aria-hidden />
            <span>{tr('badge', 'Shared Blueprint & 15-Chapter Storyboard Player')}</span>
          </div>

          <h2 className="mt-4 text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
            {tr('titleLead', 'Bring Your Vision to Life in')}{' '}
            <span className="bg-gradient-to-r from-emerald-300 via-cyan-300 to-violet-300 bg-clip-text text-transparent">
              {tr('titleAccent', 'Under 30 Minutes')}
            </span>{' '}
            {tr('titleTail', '— Then Share It.')}
          </h2>

          <p className="mx-auto mt-4 max-w-3xl text-sm leading-relaxed text-slate-300 sm:text-base lg:text-lg">
            {tr('subtitleLead', 'Every Blueprint now ships with an interactive')}{' '}
            <strong className="text-white">
              {tr('subtitleHighlight', '16:9 Narrated Storyboard Player')}
            </strong>
            {tr(
              'subtitleMid',
              '—complete with up to 15 illustrated chapters, cinematic voiceover, genre-matched background score, and creator-published multi-language audio. Share one link for instant alignment or client signoff'
            )}{' '}
            <em className="text-emerald-200 not-italic font-medium">
              {tr('subtitleBefore', 'before')}
            </em>{' '}
            {tr('subtitleTail', 'committing to full 4K motion production.')}
          </p>
        </div>

        {/* Two-Stage Clear Distinction: 15-Chapter Storyboard vs Full 4K Production */}
        <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-2 lg:gap-6">
          {/* Stage 1: Self-Service Blueprint & 15-Chapter Storyboard Player */}
          <div className="flex flex-col justify-between rounded-2xl border border-emerald-400/35 bg-gradient-to-br from-emerald-950/30 via-slate-900/90 to-slate-950 p-6 sm:p-7 shadow-xl shadow-black/30">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                  <Clock className="h-3.5 w-3.5" aria-hidden />
                  {tr('stage1.pill', 'Stage 1 · Under 30 Minutes')}
                </span>
                <span className="text-xs font-semibold text-cyan-300">
                  {tr('stage1.subPill', 'Automated Self-Service')}
                </span>
              </div>

              <h3 className="mt-4 text-xl font-bold text-white sm:text-2xl">
                {tr('stage1.title', 'Shared Blueprint & 15-Chapter Storyboard Player')}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-300 sm:text-sm">
                {tr(
                  'stage1.desc',
                  'A complete, playable visual pitch you can generate and share immediately—ideal for validating story beats, gathering family memories, or winning client approval before production spend.'
                )}
              </p>

              <ul className="mt-5 space-y-2.5 text-xs text-slate-200 sm:text-sm">
                <li className="flex items-start gap-2.5">
                  <Play className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden />
                  <span>
                    <strong className="text-white">
                      {tr('stage1.bullets.0.lead', '16:9 Cinema Storyboard Player:')}
                    </strong>{' '}
                    {tr(
                      'stage1.bullets.0.body',
                      'Play/Pause, chapter filmstrip navigation, scrubber, captions, and fullscreen right from the top of the Blueprint.'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Music className="mt-0.5 h-4 w-4 shrink-0 text-purple-300" aria-hidden />
                  <span>
                    <strong className="text-white">
                      {tr('stage1.bullets.1.lead', 'Cinematic Narration + Background Score:')}
                    </strong>{' '}
                    {tr(
                      'stage1.bullets.1.body',
                      'Default prestige storyteller voice paired with genre-matched underscore that ducks cleanly beneath every chapter.'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Globe className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" aria-hidden />
                  <span>
                    <strong className="text-white">
                      {tr('stage1.bullets.2.lead', 'Creator-Controlled Multi-Language Audio:')}
                    </strong>{' '}
                    {tr(
                      'stage1.bullets.2.body',
                      'Publish intentional audio languages from Studio—viewers switch languages cleanly with zero unauthorized generation or credit drain.'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Share2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
                  <span>
                    <strong className="text-white">
                      {tr('stage1.bullets.3.lead', 'Instant Share Link & Signoff:')}
                    </strong>{' '}
                    {tr(
                      'stage1.bullets.3.body',
                      'Send one link to family, investors, or clients to watch, listen, comment, and approve.'
                    )}
                  </span>
                </li>
              </ul>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4 text-[11px] font-medium text-emerald-200/90">
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-1">
                <Volume2 className="h-3 w-3" aria-hidden />
                {tr('stage1.tags.0', 'Up to 15 Narrated Chapters')}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/25 bg-purple-500/10 px-2 py-1 text-purple-200">
                <Music className="h-3 w-3" aria-hidden />
                {tr('stage1.tags.1', 'Genre-Matched Score')}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/25 bg-cyan-500/10 px-2 py-1 text-cyan-200">
                <ShieldCheck className="h-3 w-3" aria-hidden />
                {tr('stage1.tags.2', 'Protected Read-Only Link')}
              </span>
            </div>
          </div>

          {/* Stage 2: Full 4K Motion Production */}
          <div className="flex flex-col justify-between rounded-2xl border border-indigo-400/30 bg-gradient-to-br from-indigo-950/25 via-slate-900/90 to-slate-950 p-6 sm:p-7 shadow-xl shadow-black/30">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/40 bg-indigo-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-indigo-200">
                  <Film className="h-3.5 w-3.5" aria-hidden />
                  {tr('stage2.pill', 'Stage 2 · On Blueprint Approval')}
                </span>
                <span className="text-xs font-semibold text-indigo-300">
                  {tr('stage2.subPill', 'Full Cinema Upgrade')}
                </span>
              </div>

              <h3 className="mt-4 text-xl font-bold text-white sm:text-2xl">
                {tr('stage2.title', 'Full 4K Motion Production & Screening Room')}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-300 sm:text-sm">
                {tr(
                  'stage2.desc',
                  'Once the 15-chapter Blueprint is locked and signed off, upgrade seamlessly into scene-by-scene 4K production with zero rework—preserving every character, wardrobe, and story beat.'
                )}
              </p>

              <ul className="mt-5 space-y-2.5 text-xs text-slate-200 sm:text-sm">
                <li className="flex items-start gap-2.5">
                  <Layers className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" aria-hidden />
                  <span>
                    <strong className="text-white">
                      {tr('stage2.bullets.0.lead', 'Full Production Script & Continuity Vault:')}
                    </strong>{' '}
                    {tr(
                      'stage2.bullets.0.body',
                      'Expand approved chapters into shot-level scripts with locked character faces, wardrobes, locations, and props.'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" aria-hidden />
                  <span>
                    <strong className="text-white">
                      {tr('stage2.bullets.1.lead', 'Multi-Voice Dialogue, SFX & Score Mixing:')}
                    </strong>{' '}
                    {tr(
                      'stage2.bullets.1.body',
                      'Cast individual character voices, layer custom sound effects and bespoke music cues, and preview in the Screening Room.'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" aria-hidden />
                  <span>
                    <strong className="text-white">
                      {tr(
                        'stage2.bullets.2.lead',
                        '4K Stills, Full-Motion Veo/Omni Clips & 70+ Language Dubs:'
                      )}
                    </strong>{' '}
                    {tr(
                      'stage2.bullets.2.body',
                      'Ship a Same-Day 4K Cinema Cut or render full-motion episodic masters only after everyone agrees on the story.'
                    )}
                  </span>
                </li>
              </ul>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4 text-[11px] font-medium text-indigo-200/90">
              <span className="inline-flex items-center gap-1 rounded-md border border-indigo-500/25 bg-indigo-500/10 px-2 py-1">
                {tr('stage2.tags.0', 'Zero Wasted Render Spend')}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-violet-500/25 bg-violet-500/10 px-2 py-1 text-violet-200">
                {tr('stage2.tags.1', '4K Cinema & Full-Motion Ready')}
              </span>
            </div>
          </div>
        </div>

        {/* 3 Real-World Self-Service Scenarios (Creators + White-Label Customers) */}
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4 sm:p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-300">
              <Film className="h-4 w-4 shrink-0" aria-hidden />
              <span>{tr('scenarios.0.title', 'Creators & Filmmakers')}</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-300 sm:text-sm">
              {tr(
                'scenarios.0.body',
                'Turn a pitch into a playable 15-chapter narrated storyboard in under 30 minutes—test story resonance with collaborators or backers before investing in 4K motion renders.'
              )}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4 sm:p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
              <HeartHandshake className="h-4 w-4 shrink-0" aria-hidden />
              <span>{t.has('scenarios.1.title') ? t('scenarios.1.title') : 'Self-Service Family & Memoir'}</span>
            </div>
            {/* Self-Service Family &amp; Memoir */}
            <p className="mt-2 text-xs leading-relaxed text-slate-300 sm:text-sm">
              {tr(
                'scenarios.1.body',
                'Generate an automated Blueprint and immediately share the Storyboard Player link with family and friends—everyone watches, listens, and adds memories before final film production.'
              )}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4 sm:p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
              <Building2 className="h-4 w-4 shrink-0" aria-hidden />
              <span>
                {t.has('scenarios.2.title')
                  ? t('scenarios.2.title')
                  : 'White-Label Video Service Providers'}
              </span>
            </div>
            {/* White-Label Video Service Providers */}
            <p className="mt-2 text-xs leading-relaxed text-slate-300 sm:text-sm">
              {tr(
                'scenarios.2.body',
                'Deliver automated branded storyboards—with optional customer photo-likeness iterations and downloadable 1080p Storyboard MP4s—then stop at Quote Requested before committing full production spend.'
              )}
            </p>
          </div>
        </div>

        {/* Direct Proof CTAs */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {hasLiveBlueprint && liveBlueprintHref ? (
            <Link
              href={liveBlueprintHref}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-950/50 transition"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden />
              <span>{tr('ctaPrimary', 'Experience a Live Shared Blueprint Player')}</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          ) : null}
          <button
            type="button"
            onClick={scrollToExamples}
            className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 hover:bg-cyan-500/20 px-5 py-3 text-sm font-semibold text-cyan-100 transition cursor-pointer"
          >
            <span>{tr('ctaSecondary', 'Explore Live Production Examples')}</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </section>
  )
}

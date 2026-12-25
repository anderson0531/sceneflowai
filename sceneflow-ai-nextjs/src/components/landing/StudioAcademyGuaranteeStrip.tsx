'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, CheckCircle2, GraduationCap, Play } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { TwoModesTheaterModal } from '@/components/landing/TwoModesTheaterModal'
import { VideoGlobeLanguageSelector } from '@/components/landing/VideoGlobeLanguageSelector'
import { useStudioLandingCopy } from '@/components/landing/useStudioLandingCopy'
import { getPrimaryValueMedia } from '@/config/landing/primaryValueMedia'
import {
  TRAILER_DUB_LOCALE_IDS,
  resolveTrailerDubLocale,
  type TrailerDubLocaleId,
} from '@/config/landing/productionPipelineDemo'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'

export const STUDIO_ACADEMY_STRIP_ID = 'studio-academy'

export function StudioAcademyGuaranteeStrip() {
  const locale = useLocale()
  const tCommon = useTranslations('common')
  const tKeyExtras = useTranslations('keyFeaturesExtras')
  const tTrustExtras = useTranslations('trustExtras')
  const tourBadge30s = tKeyExtras.has('tourBadge30s') ? tKeyExtras('tourBadge30s') : '30s Tour'
  const requestAccessLabel = tTrustExtras.has('requestPreLaunchAccess')
    ? tTrustExtras('requestPreLaunchAccess')
    : 'Request Pre-Launch Access'
  const copy = useStudioLandingCopy().academyStrip
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const [theaterOpen, setTheaterOpen] = useState(false)
  const [videoLocale, setVideoLocale] = useState<TrailerDubLocaleId>(() =>
    resolveTrailerDubLocale(locale)
  )

  useEffect(() => {
    setVideoLocale(resolveTrailerDubLocale(locale))
  }, [locale])

  const media = getPrimaryValueMedia('academy', videoLocale)
  const hasVideo = Boolean(media.webmUrl || media.mp4Url)

  return (
    <section
      id={STUDIO_ACADEMY_STRIP_ID}
      className="scroll-mt-20 border-t border-slate-800/80 bg-slate-950 py-14 sm:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-cyan-500/20 bg-gradient-to-br from-slate-900/90 via-slate-900/75 to-cyan-950/20 p-6 shadow-xl sm:p-8 lg:p-10">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-8">
              <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <GraduationCap className="h-4 w-4 shrink-0" aria-hidden />
                <span>{copy.badge}</span>
              </p>

              <h2 className="mt-2 text-xl font-bold leading-snug text-white sm:text-2xl lg:text-3xl">
                <span className="sm:hidden">{copy.title.replace('Press ?', 'Tap ?')}</span>
                <span className="hidden sm:inline">{copy.title}</span>
              </h2>
              <p className="mt-2.5 max-w-3xl text-sm leading-relaxed text-gray-300 sm:text-base">
                {copy.subtitle}
              </p>

              <ul className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {copy.pills.map((pill) => (
                  <li
                    key={pill}
                    className="flex items-start gap-2 rounded-xl border border-slate-800/90 bg-slate-950/60 px-3 py-2.5 text-xs font-medium leading-snug text-gray-200"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400"
                      aria-hidden
                    />
                    <span>{pill}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col gap-3 lg:col-span-4">
              {hasVideo ? (
                <button
                  type="button"
                  title={copy.watchAcademyCta}
                  onClick={() => setTheaterOpen(true)}
                  className="group relative block w-full overflow-hidden rounded-xl border border-cyan-400/40 bg-slate-950 text-left shadow-lg transition-all hover:border-cyan-300 cursor-pointer"
                >
                  {media.posterUrl ? (
                    <div className="relative aspect-video w-full overflow-hidden bg-slate-950">
                      <img
                        src={media.posterUrl}
                        alt={copy.watchAcademyCta}
                        loading="lazy"
                        className="h-full w-full object-cover opacity-85 transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent" />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-cyan-300/70 bg-slate-950/80 text-cyan-300 shadow-lg backdrop-blur-sm transition-transform group-hover:scale-110">
                          <Play className="h-5 w-5 fill-current ms-0.5" aria-hidden />
                        </span>
                      </div>
                      <span className="absolute bottom-2 inset-x-3 flex items-center justify-between gap-2 text-xs font-semibold text-cyan-100">
                        <span className="whitespace-normal leading-snug">{copy.watchAcademyCta}</span>
                        <span className="shrink-0 rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
                          {tourBadge30s}
                        </span>
                      </span>
                    </div>
                  ) : (
                    <span className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-cyan-500/15 px-4 py-3 text-sm font-semibold text-cyan-200">
                      <Play className="h-4 w-4 shrink-0 fill-current" aria-hidden />
                      <span className="whitespace-normal leading-snug">{copy.watchAcademyCta}</span>
                    </span>
                  )}
                </button>
              ) : null}

              {prelaunchOnly ? (
                <button
                  type="button"
                  title={requestAccessLabel}
                  onClick={() => {
                    if (!openPrelaunchAccessModal({ tier: 'explorer', source: 'studio-academy' })) {
                      window.location.href = getSignupUrlForTier('explorer')
                    }
                  }}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-teal-400 to-cyan-500 px-4 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition-all hover:brightness-110 cursor-pointer"
                >
                  <span>{requestAccessLabel}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                </button>
              ) : (
                <Link
                  href={getSignupUrlForTier('explorer')}
                  title={localizeUsdText(copy.startExplorerCta, locale)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-teal-400 to-cyan-500 px-4 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition-all hover:brightness-110"
                >
                  <span>{localizeUsdText(copy.startExplorerCta, locale)}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      {hasVideo ? (
        <TwoModesTheaterModal
          open={theaterOpen}
          onClose={() => setTheaterOpen(false)}
          media={media}
          caption={copy.badge}
          pauseLabel={tCommon('pause')}
          playLabel={tCommon('play')}
          muteLabel={tCommon('mute')}
          unmuteLabel={tCommon('unmute')}
          languageControl={
            <VideoGlobeLanguageSelector
              activeLocale={videoLocale}
              availableLocales={TRAILER_DUB_LOCALE_IDS}
              onSelectLocale={setVideoLocale}
              variant="theater"
              align="start"
            />
          }
        />
      ) : null}
    </section>
  )
}

export default StudioAcademyGuaranteeStrip

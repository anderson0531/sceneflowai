'use client'

import React from 'react'
import { Clock, Film, Layers, Palette, Play, Target } from 'lucide-react'
import {
  formatPortalCopy,
  type ClientPortalLocale,
} from '@/lib/intake/clientPortalCopy'
import { getStoryboardPlayerCopy } from '@/lib/blueprint/storyboardPlayerCopy'
import { BlueprintProseText } from './BlueprintProseText'

type Props = {
  title: string
  logline?: string
  heroImageUrl?: string
  genre?: string
  runtimeLabel?: string
  chapterCount?: number
  visualStyle?: string
  visionStatement?: string
  intendedImpact?: string
  accentColor?: string
  locale?: ClientPortalLocale
  /** Optional prominent CTA right on the hero poster to launch the Storyboard Player immediately. */
  onPlayStoryboard?: () => void
}

export function BlueprintReviewHero({
  title,
  logline,
  heroImageUrl,
  genre,
  runtimeLabel,
  chapterCount,
  visualStyle,
  visionStatement,
  intendedImpact,
  accentColor,
  locale = 'en',
  onPlayStoryboard,
}: Props) {
  const playerCopy = getStoryboardPlayerCopy(locale)
  const pills = [
    genre?.trim() ? { icon: Film, label: genre.trim() } : null,
    runtimeLabel?.trim() ? { icon: Clock, label: runtimeLabel.trim() } : null,
    typeof chapterCount === 'number' && chapterCount > 0
      ? {
          icon: Layers,
          label: `${chapterCount} ${chapterCount === 1 ? playerCopy.chapter : playerCopy.chapters}`,
        }
      : null,
    visualStyle?.trim() ? { icon: Palette, label: visualStyle.trim() } : null,
  ].filter(Boolean) as Array<{ icon: React.ComponentType<{ className?: string }>; label: string }>

  return (
    <div className="space-y-3">
      <div className="rounded-2xl overflow-hidden border border-gray-800/80 bg-slate-900/95 shadow-2xl shadow-black/50">
        {/* Poster Artwork — unobstructed on mobile; cinematic overlay on sm+ */}
        <div className="relative w-full aspect-[16/9] sm:min-h-[380px] md:min-h-[430px] max-h-[min(62vh,540px)] overflow-hidden bg-slate-950">
          {heroImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- blob/CDN URLs; avoids Image domain edge cases on share links
            <img
              src={heroImageUrl}
              alt={title}
              className="absolute inset-0 h-full w-full object-cover object-center"
              loading="eager"
              decoding="async"
            />
          ) : (
            <div
              className="absolute inset-0 bg-gradient-to-br from-purple-900/55 via-slate-900 to-gray-950"
              style={
                accentColor
                  ? {
                      backgroundImage: `radial-gradient(circle at 20% 20%, ${accentColor}33 0%, transparent 55%), linear-gradient(135deg, rgba(15,23,42,0.96), rgba(3,7,18,1))`,
                    }
                  : undefined
              }
              aria-hidden
            />
          )}

          {/* Desktop-only top metadata pills (kept off small mobile frames to prevent overlap) */}
          {pills.length > 0 && (
            <div className="hidden sm:flex absolute inset-x-0 top-0 p-5 flex-wrap items-center gap-2 bg-gradient-to-b from-gray-950/80 via-gray-950/35 to-transparent">
              {pills.map((pill, idx) => {
                const Icon = pill.icon
                return (
                  <span
                    key={`${pill.label}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/65 backdrop-blur-md px-3 py-1 text-xs font-medium text-gray-100 shadow-sm"
                  >
                    <Icon className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                    <span className="truncate max-w-[220px]">{pill.label}</span>
                  </span>
                )
              })}
            </div>
          )}

          {/* Desktop-only bottom legibility scrim + title/logline/CTA overlay */}
          <div
            className="hidden sm:block pointer-events-none absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-gray-950 via-gray-950/85 to-transparent"
            aria-hidden
          />
          <div className="hidden sm:flex absolute inset-x-0 bottom-0 p-6 flex-row items-end justify-between gap-5">
            <div className="min-w-0 flex-1">
              <h1 className="sf-page-title drop-shadow-lg">{title}</h1>
              {logline?.trim() ? (
                <p className="mt-2 text-base lg:text-lg text-gray-100/95 italic leading-relaxed max-w-3xl drop-shadow-md line-clamp-3">
                  {logline}
                </p>
              ) : null}
            </div>
            {onPlayStoryboard ? (
              <button
                type="button"
                onClick={onPlayStoryboard}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] px-5 py-3 text-sm sm:text-base font-semibold text-slate-950 shadow-xl shadow-emerald-950/60 ring-1 ring-emerald-300/60 transition shrink-0"
                title="Play narrated storyboard with background score, chapter navigation, and language controls"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>{playerCopy.playStoryboard}</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Mobile-only clean details body below artwork (zero text collision over image) */}
        <div
          data-mobile-hero-details="true"
          className="sm:hidden p-4 space-y-3 bg-gradient-to-b from-slate-900 to-slate-950 border-t border-gray-800/80"
        >
          {pills.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {pills.map((pill, idx) => {
                const Icon = pill.icon
                return (
                  <span
                    key={`mobile-${pill.label}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 max-w-full"
                  >
                    <Icon className="h-3 w-3 text-cyan-300 shrink-0" />
                    <span className="truncate">{pill.label}</span>
                  </span>
                )
              })}
            </div>
          )}

          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-white leading-tight break-words">
              {title}
            </h1>
            {logline?.trim() ? (
              <BlueprintProseText
                text={logline}
                size="lead"
                className="text-slate-200/95"
                paragraphClassName="italic"
              />
            ) : null}
          </div>

          {onPlayStoryboard ? (
            <button
              type="button"
              onClick={onPlayStoryboard}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] px-5 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-950/50 ring-1 ring-emerald-300/60 transition"
              title="Play narrated storyboard with background score, chapter navigation, and language controls"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{playerCopy.playStoryboard}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Confirmed Project Vision callout when captured during Client Intake */}
      {(visionStatement?.trim() || intendedImpact?.trim()) && (
        <div className="rounded-xl border border-emerald-500/25 bg-gradient-to-r from-emerald-950/40 via-slate-900/80 to-slate-900/80 px-3.5 sm:px-4 py-3.5 flex items-start gap-3">
          <div className="h-8 w-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 mt-0.5">
            <Target className="h-4 w-4 text-emerald-300" />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              {formatPortalCopy(locale, 'confirmedVisionHeading')}
            </div>
            {visionStatement?.trim() ? (
              <BlueprintProseText text={visionStatement.trim()} size="compact" className="text-gray-100" />
            ) : null}
            {intendedImpact?.trim() ? (
              <p className="text-xs sm:text-sm text-emerald-200/90 leading-relaxed">
                <span className="font-semibold">
                  {formatPortalCopy(locale, 'visionImpactLabel')}
                </span>{' '}
                {intendedImpact.trim()}
              </p>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}

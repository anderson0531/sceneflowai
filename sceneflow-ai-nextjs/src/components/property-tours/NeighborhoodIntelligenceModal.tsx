'use client'

import React from 'react'
import {
  Car,
  Compass,
  Footprints,
  GraduationCap,
  HeartPulse,
  MapPin,
  TrainFront,
  Trees,
  Utensils,
  X,
} from 'lucide-react'
import {
  getPlayerGlobalExtras,
  isRtlPropertyLanguage,
} from '@/lib/propertyTours/playerI18n'
import type {
  PropertyLanguageCode,
  PropertyNeighborhoodCategory,
  PropertyNeighborhoodProfile,
} from '@/lib/propertyTours/types'

const CATEGORY_ICON: Record<PropertyNeighborhoodCategory, React.ReactNode> = {
  schools: <GraduationCap className="h-4 w-4 text-amber-300" />,
  transit: <TrainFront className="h-4 w-4 text-cyan-300" />,
  dining: <Utensils className="h-4 w-4 text-rose-300" />,
  parks: <Trees className="h-4 w-4 text-emerald-300" />,
  healthcare: <HeartPulse className="h-4 w-4 text-sky-300" />,
  lifestyle: <Compass className="h-4 w-4 text-violet-300" />,
}

export interface NeighborhoodIntelligenceModalProps {
  open: boolean
  onClose: () => void
  profile: PropertyNeighborhoodProfile
  address?: string | null
  language: PropertyLanguageCode
  brandColor?: string
}

export function NeighborhoodIntelligenceModal({
  open,
  onClose,
  profile,
  address,
  language,
  brandColor = '#06b6d4',
}: NeighborhoodIntelligenceModalProps) {
  if (!open) return null

  const extras = getPlayerGlobalExtras(language)
  const isRtl = isRtlPropertyLanguage(language)
  const localizedSummary = profile.summaryByLanguage?.[language] || profile.summary

  const scores = [
    { label: 'Walkability', value: profile.walkScore, color: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10' },
    { label: 'Transit', value: profile.transitScore, color: 'text-cyan-300 border-cyan-500/30 bg-cyan-500/10' },
    { label: 'Dining & Cafés', value: profile.diningScore, color: 'text-amber-300 border-amber-500/30 bg-amber-500/10' },
    { label: 'Schools', value: profile.schoolsScore, color: 'text-violet-300 border-violet-500/30 bg-violet-500/10' },
  ].filter((s) => s.value != null)

  return (
    <div
      data-testid="neighborhood-intelligence-modal"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl border border-white/15 bg-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0" style={{ color: brandColor }} />
              <h3 className="truncate text-sm sm:text-base font-bold text-white">
                {extras.neighborhoodTitle}
              </h3>
            </div>
            {address && <p className="mt-0.5 truncate text-xs text-slate-400">{address}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close neighborhood view"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4">
            <h4 className="text-sm font-bold text-white">{profile.headline}</h4>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-300">
              {localizedSummary}
            </p>
          </div>

          {scores.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {scores.map((s) => (
                <div
                  key={s.label}
                  className={`rounded-xl border px-3 py-2.5 text-center ${s.color}`}
                >
                  <div className="text-xl font-extrabold tabular-nums">{s.value}</div>
                  <div className="text-[11px] font-semibold opacity-90">{s.label}</div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {profile.places.map((place) => (
              <div
                key={place.id}
                className="rounded-xl border border-white/10 bg-slate-900/80 p-3.5 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-slate-950">
                      {CATEGORY_ICON[place.category] ?? <MapPin className="h-4 w-4 text-cyan-300" />}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs sm:text-sm font-bold text-white">
                        {place.name}
                      </p>
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        {place.category} · {place.distanceLabel}
                      </p>
                    </div>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">{place.note}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-semibold">
                  {place.walkMinutes != null && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-200">
                      <Footprints className="h-3 w-3" />
                      <span>
                        {place.walkMinutes} {extras.walkMinSuffix}
                      </span>
                    </span>
                  )}
                  {place.driveMinutes != null && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-cyan-200">
                      <Car className="h-3 w-3" />
                      <span>
                        {place.driveMinutes} {extras.driveMinSuffix}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

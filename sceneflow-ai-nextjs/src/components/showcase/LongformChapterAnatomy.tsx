'use client'

import React, { useEffect, useRef, useState } from 'react'
import {
  Building2,
  Check,
  Clock,
  Film,
  Globe,
  Home,
  Languages,
  Layers,
  MapPin,
  Mic,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tv,
  Upload,
  Users,
  X,
} from 'lucide-react'
import { LONGFORM_CHAPTER_ANATOMY_COPY } from '@/config/showcase/longformChapterAnatomyCopy'
import type { AnatomyDeliveryMode } from '@/config/showcase/longformChapterAnatomyTypes'
import {
  REAL_ESTATE_ANATOMY_COPY,
  type RealEstateBlueprintMode,
} from '@/config/showcase/realEstateAnatomyCopy'
import { getLocalizedShowcaseVideoUrl } from '@/config/showcase/showcaseLocaleCopy'
import { MobileDisclosure } from '@/components/landing/MobileDisclosure'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'
import type { ClientPortalLocale } from '@/lib/intake/clientPortalCopy'

type AnatomyVertical = 'lifestory' | 'realestate'
type ChapterVideoLang = 'en' | 'es' | 'ja'
type ChapterVideoFormat = 'fullmotion' | 'express'

const CHAPTER2_VIDEO_LANGS: readonly { code: ChapterVideoLang; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'ja', label: '日本語' },
]

const ANATOMY_TIER_UI: Record<
  ClientPortalLocale,
  {
    playbackTier: string
    fullMotion4k: string
    fullMotion4kTitle: string
    express4k: string
    express4kTitle: string
    fullMotion30Clips: string
    express4kCinema: string
  }
> = {
  en: {
    playbackTier: 'Playback Tier',
    fullMotion4k: 'Full Motion 4K',
    fullMotion4kTitle: 'Full-Motion 4K Walkthrough',
    express4k: 'Express 4K',
    express4kTitle: 'Same-Day Express 4K Cut',
    fullMotion30Clips: 'Full-Motion (30 Clips)',
    express4kCinema: 'Express 4K Cinema',
  },
  es: {
    playbackTier: 'Nivel de reproducción',
    fullMotion4k: 'Movimiento completo 4K',
    fullMotion4kTitle: 'Recorrido 4K en movimiento completo',
    express4k: 'Express 4K',
    express4kTitle: 'Corte Express 4K en el mismo día',
    fullMotion30Clips: 'Movimiento completo (30 clips)',
    express4kCinema: 'Cine Express 4K',
  },
  pt: {
    playbackTier: 'Nível de reprodução',
    fullMotion4k: 'Movimento completo 4K',
    fullMotion4kTitle: 'Tour 4K em movimento completo',
    express4k: 'Express 4K',
    express4kTitle: 'Corte Express 4K no mesmo dia',
    fullMotion30Clips: 'Movimento completo (30 clipes)',
    express4kCinema: 'Cinema Express 4K',
  },
  hi: {
    playbackTier: 'प्लेबैक स्तर',
    fullMotion4k: 'फुल मोशन 4K',
    fullMotion4kTitle: 'फुल-मोशन 4K वॉकथ्रू',
    express4k: 'एक्सप्रेस 4K',
    express4kTitle: 'उसी दिन एक्सप्रेस 4K कट',
    fullMotion30Clips: 'फुल-मोशन (30 क्लिप्स)',
    express4kCinema: 'एक्सप्रेस 4K सिनेमा',
  },
  'zh-CN': {
    playbackTier: '播放版本',
    fullMotion4k: '全动态 4K',
    fullMotion4kTitle: '全动态 4K 导览',
    express4k: '极速 4K',
    express4kTitle: '当日极速 4K 剪辑版',
    fullMotion30Clips: '全动态（30 镜头）',
    express4kCinema: '极速 4K 影院版',
  },
  ar: {
    playbackTier: 'مستوى العرض',
    fullMotion4k: 'حركة كاملة 4K',
    fullMotion4kTitle: 'جولة 4K بحركة كاملة',
    express4k: '4K سريع',
    express4kTitle: 'نسخة 4K سريعة في نفس اليوم',
    fullMotion30Clips: 'حركة كاملة (30 لقطة)',
    express4kCinema: 'سينما 4K السريعة',
  },
  th: {
    playbackTier: 'ระดับการเล่นวิดีโอ',
    fullMotion4k: 'Full Motion 4K',
    fullMotion4kTitle: 'วิดีโอทัวร์ Full-Motion 4K',
    express4k: 'Express 4K',
    express4kTitle: 'เวอร์ชัน Express 4K เสร็จในวันเดียว',
    fullMotion30Clips: 'Full-Motion (30 คลิป)',
    express4kCinema: 'Express 4K ซีนีมา',
  },
  ja: {
    playbackTier: '再生ティア',
    fullMotion4k: 'フルモーション 4K',
    fullMotion4kTitle: 'フルモーション 4K ウォークスルー',
    express4k: 'エクスプレス 4K',
    express4kTitle: '即日エクスプレス 4K カット',
    fullMotion30Clips: 'フルモーション（30クリップ）',
    express4kCinema: 'エクスプレス 4K シネマ',
  },
  ko: {
    playbackTier: '재생 등급',
    fullMotion4k: '풀 모션 4K',
    fullMotion4kTitle: '풀 모션 4K 워크스루',
    express4k: '익스프레스 4K',
    express4kTitle: '당일 익스프레스 4K 컷',
    fullMotion30Clips: '풀 모션 (30클립)',
    express4kCinema: '익스프레스 4K 시네마',
  },
  de: {
    playbackTier: 'Wiedergabestufe',
    fullMotion4k: 'Full Motion 4K',
    fullMotion4kTitle: 'Full-Motion-4K-Rundgang',
    express4k: 'Express 4K',
    express4kTitle: 'Express-4K-Schnitt am selben Tag',
    fullMotion30Clips: 'Full-Motion (30 Clips)',
    express4kCinema: 'Express 4K Kino',
  },
  fr: {
    playbackTier: 'Niveau de lecture',
    fullMotion4k: 'Mouvement complet 4K',
    fullMotion4kTitle: 'Visite 4K en mouvement complet',
    express4k: 'Express 4K',
    express4kTitle: 'Montage Express 4K le jour même',
    fullMotion30Clips: 'Mouvement complet (30 plans)',
    express4kCinema: 'Cinéma Express 4K',
  },
  it: {
    playbackTier: 'Livello di riproduzione',
    fullMotion4k: 'Full Motion 4K',
    fullMotion4kTitle: 'Tour 4K in pieno movimento',
    express4k: 'Express 4K',
    express4kTitle: 'Montaggio Express 4K in giornata',
    fullMotion30Clips: 'Full-Motion (30 clip)',
    express4kCinema: 'Cinema Express 4K',
  },
  nl: {
    playbackTier: 'Afspeelniveau',
    fullMotion4k: 'Full Motion 4K',
    fullMotion4kTitle: 'Full-Motion 4K-rondleiding',
    express4k: 'Express 4K',
    express4kTitle: 'Express 4K-montage op dezelfde dag',
    fullMotion30Clips: 'Full-Motion (30 clips)',
    express4kCinema: 'Express 4K Cinema',
  },
  ru: {
    playbackTier: 'Режим воспроизведения',
    fullMotion4k: 'Полное движение 4K',
    fullMotion4kTitle: '4K-тур с полным движением',
    express4k: 'Экспресс 4K',
    express4kTitle: 'Экспресс 4K монтаж в тот же день',
    fullMotion30Clips: 'Полное движение (30 клипов)',
    express4kCinema: 'Экспресс 4K Кино',
  },
}

function resolveChapterVideoLang(locale: ClientPortalLocale): ChapterVideoLang {
  if (locale === 'es') return 'es'
  if (locale === 'ja') return 'ja'
  return 'en'
}

export interface LongformChapterAnatomyProps {
  variant: 'storefront' | 'studio'
  locale: ClientPortalLocale
}

export function LongformChapterAnatomy({ variant, locale }: LongformChapterAnatomyProps) {
  const [activeVertical, setActiveVertical] = useState<AnatomyVertical>('lifestory')
  const [deliveryMode, setDeliveryMode] = useState<AnatomyDeliveryMode>('feature')
  // Default to Chapter 2 (1966 Ocean Crossing) — live playable 30-shot featured chapter
  const [activeChapterIdx, setActiveChapterIdx] = useState(1)
  const [playingSampleChapter, setPlayingSampleChapter] = useState(false)
  const [videoLang, setVideoLang] = useState<ChapterVideoLang>(() =>
    resolveChapterVideoLang(locale)
  )
  const [videoFormat, setVideoFormat] = useState<ChapterVideoFormat>('fullmotion')
  const [reMode, setReMode] = useState<RealEstateBlueprintMode>('remodel')
  const [reChapterIdx, setReChapterIdx] = useState(0)
  const [reVideoFormat, setReVideoFormat] = useState<ChapterVideoFormat>('fullmotion')
  const [playingReSample, setPlayingReSample] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const pendingSeekRatioRef = useRef<number | null>(null)

  useEffect(() => {
    setVideoLang(resolveChapterVideoLang(locale))
  }, [locale])

  const copy = LONGFORM_CHAPTER_ANATOMY_COPY[locale] ?? LONGFORM_CHAPTER_ANATOMY_COPY.en
  const reCopy = REAL_ESTATE_ANATOMY_COPY[locale] ?? REAL_ESTATE_ANATOMY_COPY.en
  const tierUi = ANATOMY_TIER_UI[locale] ?? ANATOMY_TIER_UI.en
  const isStorefront = variant === 'storefront'
  const brandTxt = (s: string) => {
    const localized = localizeUsdText(s, locale)
    return isStorefront ? localized.replace(/SceneFlow/g, 'Vantage Video Studio') : localized
  }

  const activeChapter = copy.chapters[activeChapterIdx] ?? copy.chapters[0]
  const activeReChapter = reCopy.chapters[reChapterIdx] ?? reCopy.chapters[0]
  const reSampleVideoUrl = getLocalizedShowcaseVideoUrl(
    'realestate',
    locale,
    reVideoFormat === 'fullmotion' ? 'fullMotion' : 'express4k'
  )
  const isFeaturedChapter2 = activeChapter.id === 'ch2_crossing'
  const resolvedVideoUrl = isFeaturedChapter2
    ? `/videos/chapter2-${videoFormat}-${videoLang}.mp4`
    : activeChapter.sampleVideoUrl
  const resolvedPosterUrl = isFeaturedChapter2
    ? '/videos/chapter2-poster.webp'
    : activeChapter.posterImage

  const accentText = isStorefront ? 'text-[#F0CB92]' : 'text-emerald-300'
  const accentBorder = isStorefront ? 'border-[#DFB473]/35' : 'border-emerald-400/35'
  const accentBgSoft = isStorefront ? 'bg-[#DFB473]/12' : 'bg-emerald-500/15'
  const activeModeBtn = isStorefront
    ? 'bg-[#DFB473] !text-[#090B12] shadow-md shadow-[#DFB473]/25'
    : 'bg-emerald-400 !text-[#090B12] shadow-md shadow-emerald-500/25'
  const activeTabClasses = isStorefront
    ? 'border-[#DFB473]/70 bg-[#DFB473]/15 shadow-lg shadow-[#DFB473]/10'
    : 'border-emerald-400/70 bg-emerald-500/15 shadow-lg shadow-emerald-500/10'

  const handleSelectChapter = (idx: number) => {
    setActiveChapterIdx(idx)
    setPlayingSampleChapter(false)
    pendingSeekRatioRef.current = null
  }

  const handleSwitchChapterStream = (
    nextFormat: ChapterVideoFormat,
    nextLang: ChapterVideoLang
  ) => {
    const el = videoRef.current
    if (el && Number.isFinite(el.duration) && el.duration > 0 && el.currentTime > 0) {
      pendingSeekRatioRef.current = Math.min(0.98, el.currentTime / el.duration)
    } else {
      pendingSeekRatioRef.current = null
    }
    setVideoFormat(nextFormat)
    setVideoLang(nextLang)
    setPlayingSampleChapter(true)
  }

  const disclosureAccent = isStorefront ? 'gold' : 'emerald'

  return (
    <div
      data-testid={`longform-chapter-anatomy-${variant}`}
      className="mt-6 sm:mt-10 space-y-5 sm:space-y-6"
    >
      {/* Top Vertical Blueprint Switcher: Life Story Reenactment vs. Real Estate Underwriting */}
      <div className="flex justify-center">
        <div
          role="group"
          aria-label={copy.eyebrow}
          className="grid w-full grid-cols-1 gap-1.5 rounded-xl border border-white/15 bg-black/45 p-1 min-[420px]:grid-cols-2 sm:inline-flex sm:w-auto"
        >
          <button
            type="button"
            title={reCopy.verticalTabLifeStory}
            data-testid="anatomy-vertical-lifestory"
            aria-pressed={activeVertical === 'lifestory'}
            onClick={() => {
              setActiveVertical('lifestory')
              setPlayingReSample(false)
            }}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold leading-snug transition cursor-pointer sm:px-4 ${
              activeVertical === 'lifestory'
                ? activeModeBtn
                : 'text-slate-200 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <Film className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="whitespace-normal break-words text-center">{reCopy.verticalTabLifeStory}</span>
          </button>
          <button
            type="button"
            title={reCopy.verticalTabRealEstate}
            data-testid="anatomy-vertical-realestate"
            aria-pressed={activeVertical === 'realestate'}
            onClick={() => {
              setActiveVertical('realestate')
              setPlayingSampleChapter(false)
            }}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold leading-snug transition cursor-pointer sm:px-4 ${
              activeVertical === 'realestate'
                ? activeModeBtn
                : 'text-slate-200 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="whitespace-normal break-words text-center">{reCopy.verticalTabRealEstate}</span>
          </button>
        </div>
      </div>

      {/* Header + Mode Toggle + Chapter Timeline (Life Story OR Real Estate Underwriting) */}
      {activeVertical === 'realestate' ? (
        <div
          data-testid="realestate-underwriting-anatomy"
          className="rounded-2xl border border-white/15 bg-gradient-to-br from-[#0F1423] via-[#0B0F1A] to-[#080B13] p-4 sm:p-7 shadow-2xl shadow-black/50 space-y-4 sm:space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 sm:gap-5">
            <div className="space-y-2 max-w-3xl">
              <p
                className={`!mb-0 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] ${accentText}`}
              >
                <Home className="w-3.5 h-3.5 shrink-0" />
                <span>{brandTxt(reCopy.eyebrow)}</span>
              </p>
              <h3 className="font-bold tracking-tight text-lg sm:text-2xl lg:text-3xl font-semibold text-white leading-snug">
                {brandTxt(reCopy.heading)}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {brandTxt(reCopy.subtitle)}
              </p>
            </div>

            <div className="shrink-0 space-y-1.5 w-full lg:w-auto">
              <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {reCopy.modeLabel}
              </div>
              <div
                role="group"
                aria-label={reCopy.modeLabel}
                className="grid grid-cols-2 w-full sm:inline-flex sm:w-auto rounded-xl border border-white/15 bg-black/50 p-1 gap-1"
              >
                <button
                  type="button"
                  title={reCopy.modeRemodelLabel}
                  data-testid="re-mode-remodel"
                  aria-pressed={reMode === 'remodel'}
                  onClick={() => setReMode('remodel')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold leading-tight transition cursor-pointer ${
                    reMode === 'remodel'
                      ? activeModeBtn
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Home className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-normal break-words">{reCopy.modeRemodelLabel}</span>
                </button>
                <button
                  type="button"
                  title={reCopy.modePreconLabel}
                  data-testid="re-mode-precon"
                  aria-pressed={reMode === 'preconstruction'}
                  onClick={() => setReMode('preconstruction')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold leading-tight transition cursor-pointer ${
                    reMode === 'preconstruction'
                      ? activeModeBtn
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-normal break-words">{reCopy.modePreconLabel}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-xs">
            <div className="flex items-center gap-2 font-medium text-white">
              <Sparkles className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
              <span data-testid="re-mode-meta">
                {reMode === 'remodel' ? reCopy.modeRemodelMeta : reCopy.modePreconMeta}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-slate-200">
                <Clock className="w-3 h-3 shrink-0" />
                <span>{reCopy.totalRuntimeBadge}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md border ${accentBorder} ${accentBgSoft} px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold ${accentText}`}
              >
                <span>{brandTxt(reCopy.retainerRangeBadge)}</span>
              </span>
            </div>
          </div>

          {/* 4-Chapter Real Estate Split-Chapter Timeline */}
          <div role="tablist" aria-label={reCopy.heading} className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {reCopy.chapters.map((chapter, idx) => {
              const isSelected = idx === reChapterIdx
              const badge = reMode === 'remodel' ? chapter.remodelBadge : chapter.preconBadge
              const title = reMode === 'remodel' ? chapter.remodelTitle : chapter.preconTitle
              return (
                <button
                  key={chapter.id}
                  type="button"
                  role="tab"
                  title={`${badge} — ${title}`}
                  data-testid={`re-chapter-tab-${chapter.chapterNumber}`}
                  aria-selected={isSelected}
                  onClick={() => {
                    setReChapterIdx(idx)
                    setPlayingReSample(false)
                  }}
                  className={`text-start rounded-xl border p-2.5 sm:p-3.5 transition flex flex-col justify-between gap-1 cursor-pointer ${
                    isSelected
                      ? activeTabClasses
                      : 'border-white/10 bg-white/[0.02] hover:border-white/25 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] sm:text-[11px] font-bold uppercase tracking-wider ${
                        isSelected ? accentText : 'text-slate-400'
                      }`}
                    >
                      {badge}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                      {chapter.durationLabel}
                    </span>
                  </div>
                  <div className="text-xs sm:text-sm font-semibold text-white leading-snug line-clamp-2">
                    {title}
                  </div>
                  <div className="hidden sm:block text-[10px] text-slate-400 tabular-nums">{chapter.timecodeRange}</div>
                </button>
              )
            })}
          </div>

          {/* Active Real Estate Chapter Panel */}
          <div
            role="tabpanel"
            data-testid="re-chapter-panel"
            className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch"
          >
            <div className="lg:col-span-5 flex flex-col justify-between gap-3.5 sm:gap-4 rounded-2xl border border-white/10 bg-black/45 p-3.5 sm:p-4">
              <div className="space-y-3">
                <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-slate-950">
                  {playingReSample ? (
                    <video
                      key={reSampleVideoUrl}
                      src={reSampleVideoUrl}
                      poster={activeReChapter.posterImage}
                      controls
                      autoPlay
                      playsInline
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <>
                      <img
                        src={activeReChapter.posterImage}
                        alt={reMode === 'remodel' ? activeReChapter.remodelTitle : activeReChapter.preconTitle}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/30" />
                      <div className="hidden sm:block absolute top-2.5 start-2.5">
                        <span
                          className={`rounded-md border ${accentBorder} bg-black/75 backdrop-blur-sm px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${accentText}`}
                        >
                          {reMode === 'remodel' ? activeReChapter.remodelBadge : activeReChapter.preconBadge} ·{' '}
                          {activeReChapter.timecodeRange}
                        </span>
                      </div>
                      <button
                        type="button"
                        title={reCopy.watchSampleCta}
                        onClick={() => setPlayingReSample(true)}
                        className="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/15 transition cursor-pointer"
                      >
                        <span
                          className={`inline-flex items-center gap-1.5 sm:gap-2 rounded-full px-3 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-semibold shadow-xl ${activeModeBtn}`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>{reCopy.watchSampleCta}</span>
                        </span>
                      </button>
                      <div className="absolute bottom-2 inset-x-2.5 sm:bottom-2.5 sm:inset-x-3 flex items-center justify-between gap-2">
                        <span className="text-[11px] sm:text-xs font-semibold text-white drop-shadow line-clamp-1">
                          {reMode === 'remodel' ? activeReChapter.remodelTitle : activeReChapter.preconTitle}
                        </span>
                        <span className="rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 tabular-nums shrink-0">
                          {activeReChapter.durationLabel}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-950/75 p-1.5">
                  <span className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {tierUi.playbackTier}
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      title={tierUi.fullMotion4kTitle}
                      aria-pressed={reVideoFormat === 'fullmotion'}
                      onClick={() => {
                        setReVideoFormat('fullmotion')
                        setPlayingReSample(true)
                      }}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        reVideoFormat === 'fullmotion'
                          ? activeModeBtn
                          : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      {tierUi.fullMotion4k}
                    </button>
                    <button
                      type="button"
                      title={tierUi.express4kTitle}
                      aria-pressed={reVideoFormat === 'express'}
                      onClick={() => {
                        setReVideoFormat('express')
                        setPlayingReSample(true)
                      }}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        reVideoFormat === 'express'
                          ? activeModeBtn
                          : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      {tierUi.express4k}
                    </button>
                  </div>
                </div>

                <div>
                  <h4 className="font-bold tracking-tight text-base sm:text-xl font-semibold text-white leading-snug">
                    {reMode === 'remodel' ? activeReChapter.remodelTitle : activeReChapter.preconTitle}
                  </h4>
                  <p className="mt-1.5 text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {brandTxt(activeReChapter.narrativeSummary)}
                  </p>
                </div>
              </div>

              <div className="hidden md:block rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <Upload className="w-3.5 h-3.5 shrink-0 text-slate-300" />
                  <span>{reCopy.inputBoxHeading}</span>
                </div>
                <div className={`text-xs sm:text-sm font-semibold ${accentText}`}>
                  {activeReChapter.clientInputLabel}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {brandTxt(activeReChapter.clientInputDetail)}
                </p>
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col">
              <MobileDisclosure
                title={brandTxt(reCopy.recreatedBoxHeading)}
                subtitle={activeReChapter.clientInputLabel}
                icon={<Sparkles className={`w-4 h-4 ${accentText}`} />}
                locale={locale}
                accent={disclosureAccent}
                testId="re-chapter-details-disclosure"
                className="flex-1 flex flex-col"
                contentClassName="flex-1 md:flex md:flex-col"
              >
                <div className="flex-1 flex flex-col justify-between gap-4 rounded-2xl border border-white/15 bg-gradient-to-br from-[#12182B] via-[#0B101D] to-[#080B13] p-4 sm:p-5">
                  <div className="space-y-3.5 sm:space-y-4">
                    <div className="md:hidden rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-1">
                      <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        <Upload className="w-3.5 h-3.5 shrink-0 text-slate-300" />
                        <span>{reCopy.inputBoxHeading}</span>
                      </div>
                      <div className={`text-xs font-semibold ${accentText}`}>
                        {activeReChapter.clientInputLabel}
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {brandTxt(activeReChapter.clientInputDetail)}
                      </p>
                    </div>

                    <span
                      className={`hidden md:inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${accentText}`}
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>{brandTxt(reCopy.recreatedBoxHeading)}</span>
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white">
                          <MapPin className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
                          <span>{reCopy.labelStructure}</span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {activeReChapter.fidelityStructure}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white">
                          <Building2 className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
                          <span>{reCopy.labelArchitecture}</span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {activeReChapter.fidelityArchitecture}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white">
                          <Users className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
                          <span>{reCopy.labelLifestyle}</span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {activeReChapter.fidelityLifestyle}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white">
                          <Mic className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
                          <span>{reCopy.labelBuyerAudio}</span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {activeReChapter.fidelityBuyerAudio}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div
                    className={`rounded-xl border ${accentBorder} ${accentBgSoft} px-3.5 py-3 flex items-start gap-2.5 text-xs text-slate-200 leading-relaxed`}
                  >
                    <ShieldCheck className={`w-4 h-4 shrink-0 mt-0.5 ${accentText}`} />
                    <span>{reCopy.complianceNote}</span>
                  </div>
                </div>
              </MobileDisclosure>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-white/15 bg-gradient-to-br from-[#0F1423] via-[#0B0F1A] to-[#080B13] p-4 sm:p-7 shadow-2xl shadow-black/50 space-y-4 sm:space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 sm:gap-5">
          <div className="space-y-2 max-w-3xl">
            <p
              className={`!mb-0 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] ${accentText}`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>{copy.eyebrow}</span>
            </p>
            <h3 className="font-bold tracking-tight text-lg sm:text-2xl lg:text-3xl font-semibold text-white leading-snug">
              {brandTxt(copy.heading)}
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {brandTxt(copy.subtitle)}
            </p>
          </div>

          {/* Delivery Format Toggle: 1-Hour+ Feature Film OR Multi-Episode Series */}
          <div className="shrink-0 space-y-1.5 w-full lg:w-auto">
            <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {copy.modeLabel}
            </div>
            <div
              role="group"
              aria-label={copy.modeLabel}
              className="grid grid-cols-2 w-full sm:inline-flex sm:w-auto rounded-xl border border-white/15 bg-black/50 p-1 gap-1"
            >
              <button
                type="button"
                title={copy.modeFeatureLabel}
                data-testid="anatomy-mode-feature"
                aria-pressed={deliveryMode === 'feature'}
                onClick={() => setDeliveryMode('feature')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold leading-tight transition cursor-pointer ${
                  deliveryMode === 'feature'
                    ? activeModeBtn
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Film className="w-3.5 h-3.5 shrink-0" />
                <span className="whitespace-normal break-words">{copy.modeFeatureLabel}</span>
              </button>
              <button
                type="button"
                title={copy.modeSeriesLabel}
                data-testid="anatomy-mode-series"
                aria-pressed={deliveryMode === 'series'}
                onClick={() => setDeliveryMode('series')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold leading-tight transition cursor-pointer ${
                  deliveryMode === 'series'
                    ? activeModeBtn
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Tv className="w-3.5 h-3.5 shrink-0" />
                <span className="whitespace-normal break-words">{copy.modeSeriesLabel}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Active Format Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2 font-medium text-white">
            <Sparkles className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
            <span data-testid="anatomy-mode-meta">
              {deliveryMode === 'feature' ? copy.modeFeatureMeta : copy.modeSeriesMeta}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-slate-200">
              <Clock className="w-3 h-3 shrink-0" />
              <span>{copy.totalRuntimeBadge}</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-md border ${accentBorder} ${accentBgSoft} px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold ${accentText}`}
            >
              <span>{copy.totalFramesBadge}</span>
            </span>
          </div>
        </div>

        {/* 6-Chapter / 6-Episode Clickable Timeline Strip (compact horizontal rail on mobile <sm, full grid on sm+) */}
        <div className="relative">
          <div
            role="tablist"
            aria-label={copy.heading}
            className="flex flex-nowrap gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-3 lg:grid-cols-6 sm:overflow-visible sm:pb-0"
          >
            {copy.chapters.map((chapter, idx) => {
              const isSelected = idx === activeChapterIdx
              const unitLabel =
                deliveryMode === 'feature' ? chapter.featureLabel : chapter.seriesLabel
              return (
                <button
                  key={chapter.id}
                  type="button"
                  role="tab"
                  title={`${unitLabel} — ${chapter.title} (${chapter.durationLabel})`}
                  data-testid={`anatomy-chapter-tab-${chapter.chapterNumber}`}
                  aria-selected={isSelected}
                  onClick={() => handleSelectChapter(idx)}
                  className={`w-[152px] shrink-0 sm:w-auto text-start rounded-xl border p-2.5 sm:p-3 transition flex flex-col justify-between gap-1 cursor-pointer ${
                    isSelected
                      ? activeTabClasses
                      : 'border-white/10 bg-white/[0.02] hover:border-white/25 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] sm:text-[11px] font-bold uppercase tracking-wider ${
                        isSelected ? accentText : 'text-slate-400'
                      }`}
                    >
                      {unitLabel}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                      {chapter.durationLabel}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-white leading-snug line-clamp-2">
                    {chapter.title}
                  </div>
                  <div className="hidden sm:block text-[10px] text-slate-400 line-clamp-1">
                    {deliveryMode === 'feature' ? chapter.timecodeRange : chapter.eraBadge}
                  </div>
                </button>
              )
            })}
          </div>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[#080B13] to-transparent sm:hidden"
          />
        </div>

        {/* Selected Chapter Inspector: Poster/Player + Client Input vs. SceneFlow Reenactment */}
        <div
          role="tabpanel"
          data-testid="anatomy-chapter-panel"
          className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch"
        >
          {/* Left Visual & Chapter Context Column */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-3.5 sm:gap-4 rounded-2xl border border-white/10 bg-black/45 p-3.5 sm:p-4">
            <div className="space-y-3">
              <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-slate-950">
                {resolvedVideoUrl && playingSampleChapter ? (
                  <video
                    ref={videoRef}
                    key={resolvedVideoUrl}
                    src={resolvedVideoUrl}
                    poster={resolvedPosterUrl}
                    controls
                    autoPlay
                    playsInline
                    onLoadedMetadata={(e) => {
                      const ratio = pendingSeekRatioRef.current
                      if (ratio != null && Number.isFinite(e.currentTarget.duration)) {
                        e.currentTarget.currentTime = ratio * e.currentTarget.duration
                        pendingSeekRatioRef.current = null
                      }
                      void e.currentTarget.play().catch(() => {})
                    }}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <>
                    <img
                      src={resolvedPosterUrl}
                      alt={activeChapter.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/30" />
                    <div className="hidden sm:flex absolute top-2.5 start-2.5 flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md border ${accentBorder} bg-black/75 backdrop-blur-sm px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${accentText}`}
                      >
                        {deliveryMode === 'feature'
                          ? `${activeChapter.featureLabel} · ${activeChapter.timecodeRange}`
                          : `${activeChapter.seriesLabel} · ${activeChapter.durationLabel}`}
                      </span>
                      {activeChapter.featuredChapterBadge && (
                        <span className="rounded-md border border-cyan-400/40 bg-cyan-950/80 backdrop-blur-sm px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                          {activeChapter.featuredChapterBadge}
                        </span>
                      )}
                    </div>
                    {resolvedVideoUrl && (
                      <button
                        type="button"
                        title={copy.watchChapterCta}
                        data-testid="play-featured-chapter-btn"
                        onClick={() => setPlayingSampleChapter(true)}
                        className="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/15 transition cursor-pointer"
                      >
                        <span
                          className={`inline-flex items-center gap-1.5 sm:gap-2 rounded-full px-3 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-semibold shadow-xl ${activeModeBtn}`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>{copy.watchChapterCta}</span>
                        </span>
                      </button>
                    )}
                    <div className="absolute bottom-2 inset-x-2.5 sm:bottom-2.5 sm:inset-x-3 flex items-center justify-between gap-2">
                      <span className="text-[11px] sm:text-xs font-semibold text-white drop-shadow line-clamp-1">
                        {activeChapter.eraBadge}
                      </span>
                      <span className="rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 tabular-nums shrink-0">
                        {activeChapter.durationLabel}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Live Multi-Format (Full-Motion vs. Express 4K) & 3-Language (EN/ES/JA) Switcher for Chapter 2 */}
              {isFeaturedChapter2 && (
                <div
                  data-testid="chapter2-stream-controls"
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-2 sm:p-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex rounded-lg border border-white/10 bg-black/50 p-0.5 gap-0.5">
                    <button
                      type="button"
                      title={tierUi.fullMotion30Clips}
                      data-testid="chapter2-format-fullmotion"
                      onClick={() => handleSwitchChapterStream('fullmotion', videoLang)}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold transition cursor-pointer text-center ${
                        videoFormat === 'fullmotion'
                          ? activeModeBtn
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {tierUi.fullMotion30Clips}
                    </button>
                    <button
                      type="button"
                      title={tierUi.express4kCinema}
                      data-testid="chapter2-format-express"
                      onClick={() => handleSwitchChapterStream('express', videoLang)}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold transition cursor-pointer text-center ${
                        videoFormat === 'express'
                          ? activeModeBtn
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {tierUi.express4kCinema}
                    </button>
                  </div>

                  <div className="inline-flex items-center gap-1">
                    <Languages className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    {CHAPTER2_VIDEO_LANGS.map((item) => (
                      <button
                        key={item.code}
                        type="button"
                        title={item.label}
                        data-testid={`chapter2-lang-${item.code}`}
                        onClick={() => handleSwitchChapterStream(videoFormat, item.code)}
                        className={`rounded-md px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          videoLang === item.code
                            ? activeModeBtn
                            : 'border border-white/10 bg-black/40 text-slate-300 hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 className="font-bold tracking-tight text-base sm:text-xl font-semibold text-white leading-snug">
                  {activeChapter.title}
                </h4>
                <p className="mt-1.5 text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {brandTxt(activeChapter.narrativeSummary)}
                </p>
              </div>
            </div>

            {/* What You Provide Card (desktop visible here; on mobile tucked inside disclosure below) */}
            <div className="hidden md:block rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <Upload className="w-3.5 h-3.5 shrink-0 text-slate-300" />
                <span>{copy.inputBoxHeading}</span>
              </div>
              <div className={`text-xs sm:text-sm font-semibold ${accentText}`}>
                {activeChapter.clientInputLabel}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {activeChapter.clientInputDetail}
              </p>
            </div>
          </div>

          {/* Right Reenactment Breakdown Column (collapsible on mobile, always expanded on md+) */}
          <div className="lg:col-span-7 flex flex-col">
            <MobileDisclosure
              title={brandTxt(copy.recreatedBoxHeading)}
              subtitle={`${copy.inputBoxHeading}: ${activeChapter.clientInputLabel}`}
              icon={<Sparkles className={`w-4 h-4 ${accentText}`} />}
              locale={locale}
              accent={disclosureAccent}
              testId="chapter-details-disclosure"
              className="flex-1 flex flex-col"
              contentClassName="flex-1 md:flex md:flex-col"
            >
              <div className="flex-1 flex flex-col justify-between gap-4 rounded-2xl border border-white/15 bg-gradient-to-br from-[#12182B] via-[#0B101D] to-[#080B13] p-4 sm:p-5">
                <div className="space-y-3.5 sm:space-y-4">
                  {/* Mobile-only What You Provide card inside disclosure */}
                  <div className="md:hidden rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-1">
                    <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      <Upload className="w-3.5 h-3.5 shrink-0 text-slate-300" />
                      <span>{copy.inputBoxHeading}</span>
                    </div>
                    <div className={`text-xs font-semibold ${accentText}`}>
                      {activeChapter.clientInputLabel}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {activeChapter.clientInputDetail}
                    </p>
                  </div>

                  <div className="hidden md:flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${accentText}`}
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>{brandTxt(copy.recreatedBoxHeading)}</span>
                    </span>
                    {activeChapter.featuredChapterBadge && (
                      <span className="text-[11px] font-medium text-cyan-200/90">
                        {copy.sampleChapterReadyBadge}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white">
                        <Users className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
                        <span>{copy.labelPeople}</span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {activeChapter.reenactmentPeople}
                      </p>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white">
                        <MapPin className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
                        <span>{copy.labelLocation}</span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {activeChapter.reenactmentLocation}
                      </p>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white">
                        <Globe className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
                        <span>{copy.labelCulture}</span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {activeChapter.reenactmentCulture}
                      </p>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white">
                        <Mic className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
                        <span>{copy.labelAudioProps}</span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {activeChapter.reenactmentAudioProps}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Living Continuity Vault Episodic Callout */}
                <div
                  className={`rounded-xl border ${accentBorder} ${accentBgSoft} px-3.5 py-3 flex items-start gap-2.5 text-xs text-slate-200 leading-relaxed`}
                >
                  <RefreshCw className={`w-4 h-4 shrink-0 mt-0.5 ${accentText}`} />
                  <span>{brandTxt(copy.livingVaultNote)}</span>
                </div>
              </div>
            </MobileDisclosure>
          </div>
        </div>
        </div>
      )}

      {/* Why Short-Form AI Tools Collapse at 1-Hour+ Scale (Collapsible on Mobile, Expanded on md+) */}
      <MobileDisclosure
        title={brandTxt(copy.mathHeading)}
        subtitle={brandTxt(copy.mathSubtitle)}
        badge={`${copy.mathStats.length}`}
        icon={<Layers className={`w-4 h-4 ${accentText}`} />}
        locale={locale}
        accent={disclosureAccent}
        testId="longform-math-disclosure"
      >
        <div
          data-testid="longform-vs-shortform-math"
          className="rounded-2xl border border-white/15 bg-[#080C15]/95 p-4 sm:p-6 shadow-xl shadow-black/40 space-y-4 sm:space-y-5"
        >
          <div className="hidden md:block max-w-3xl space-y-1.5">
            <h4 className="font-bold tracking-tight text-lg sm:text-xl font-semibold text-white">
              {brandTxt(copy.mathHeading)}
            </h4>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              {brandTxt(copy.mathSubtitle)}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            {copy.mathStats.map((stat) => (
              <div
                key={stat.metric}
                className="rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent p-3.5 sm:p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className={`text-base sm:text-xl font-bold tracking-tight ${accentText}`}>
                    {stat.metric}
                  </div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mt-0.5">
                    {stat.label}
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
                  <div className="flex items-start gap-2 text-xs text-slate-400">
                    <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
                      <X className="w-3 h-3" />
                    </span>
                    <div>
                      <span className="font-semibold text-rose-300/90">
                        {copy.mathShortformLabel}:{' '}
                      </span>
                      <span>{stat.shortformReality}</span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 text-xs text-slate-100">
                    <span
                      className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                        isStorefront
                          ? 'bg-[#DFB473]/20 text-[#F0CB92]'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                    </span>
                    <div>
                      <span className={`font-semibold ${accentText}`}>
                        {brandTxt(copy.mathSceneFlowLabel)}:{' '}
                      </span>
                      <span>{brandTxt(stat.sceneFlowReality)}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </MobileDisclosure>
    </div>
  )
}

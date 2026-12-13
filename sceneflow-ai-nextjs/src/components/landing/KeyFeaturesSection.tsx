'use client'

import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useLocale, useTranslations } from 'next-intl'
import {
  Briefcase,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Compass,
  Film,
  FolderOpen,
  ImageIcon,
  LayoutDashboard,
  Library,
  MapPin,
  MonitorPlay,
  Sparkles,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { FEATURE_ICONS } from './keyFeatureIcons'
import { FeatureScreenshotFrame } from '@/components/landing/FeatureScreenshotFrame'
import { LiveFeatureDemosShowcase } from '@/components/landing/LiveFeatureDemosShowcase'
import { WalkthroughAtlasClient } from '@/components/walkthrough/WalkthroughAtlasClient'
import {
  getWalkthroughStats,
  WALKTHROUGH_SCREENS,
  type WalkthroughScreenId,
} from '@/config/walkthrough/catalog'
import type { FocusKeyFeaturePayload } from '@/components/landing/FullStudioDirectoryDrawer'
import { useStudioLandingCopy } from '@/components/landing/useStudioLandingCopy'
import {
  getKeyFeatureScreenshot,
  keyFeatureScreenshotSrcForLocale,
  type KeyFeatureScreenshotVariant,
} from '@/config/landing/keyFeatureScreenshots'
import {
  EN_FEATURE_FRESHNESS_OVERRIDES,
  PRODUCER_OPS_ACADEMY_ROOM,
} from '@/config/landing/platformFeatureCatalog'
import { LANDING_TRANSLATE_LANGUAGES } from '@/config/landingTranslateLanguages'

const SECTION_ID = 'key-features'

type FeatureLearnMoreItem = {
  title: string
  description: string
}

type FeatureLearnMore = {
  items: FeatureLearnMoreItem[]
}

type FeatureData = {
  icon: string
  title: string
  description: string
  screenshot: string
  learnMore?: FeatureLearnMore
}

type FeatureGroup = {
  id: string
  label: string
  headline?: string
  description?: string
  features: FeatureData[]
}

type SpendGroup = {
  label: string
  features: FeatureData[]
}

type RoomData = {
  id: string
  label: string
  headline?: string
  promise: string
  features?: FeatureData[]
  spend?: SpendGroup
  groups?: FeatureGroup[]
}

type FeaturePane = {
  id: string
  label: string
  headline?: string
  description?: string
  features: FeatureData[]
}

const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)'
/** Retired standalone agents unified into the Production Agent */
const RETIRED_FEATURE_ICONS = new Set(['audioAgent', 'stillsAgent', 'videoAgent'])

function readIsDesktopViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return Boolean(window.matchMedia(DESKTOP_MEDIA_QUERY)?.matches)
}

const ROOM_GRADIENTS: Record<string, string> = {
  'series-desk': 'from-indigo-500 to-violet-600',
  'blueprint-board': 'from-violet-500 to-fuchsia-600',
  'production-stage': 'from-emerald-500 to-teal-600',
  'screening-room': 'from-amber-500 to-orange-600',
  'producer-ops': 'from-cyan-500 to-indigo-600',
}

const LEGACY_ROOM_TO_ATLAS_SCREEN: Record<string, WalkthroughScreenId> = {
  'series-desk': 'series-room',
  'blueprint-board': 'blueprint-room',
  'production-stage': 'production-stage',
  'screening-room': 'screening-room',
  'producer-ops': 'producer-team',
}

const ATLAS_SCREEN_ICONS: Record<WalkthroughScreenId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  projects: FolderOpen,
  'series-room': Library,
  'producer-team': Briefcase,
  'blueprint-room': Compass,
  'production-stage': Clapperboard,
  'screening-room': Film,
}

const LANDING_UI_LANGUAGES_BY_REGION = LANDING_TRANSLATE_LANGUAGES.reduce<
  Record<string, string[]>
>((groups, language) => {
  if (!groups[language.region]) groups[language.region] = []
  groups[language.region].push(language.name)
  return groups
}, {})

function panesForRoom(room: RoomData): FeaturePane[] {
  const panes: FeaturePane[] = []
  if (room.spend) {
    panes.push({ id: 'spend', label: room.spend.label, features: room.spend.features })
  }
  for (const group of room.groups ?? []) {
    panes.push({
      id: group.id,
      label: group.label,
      headline: group.headline,
      description: group.description,
      features: group.features,
    })
  }
  return panes
}

function featuresForRoom(room: RoomData, paneId: string): FeatureData[] {
  const panes = panesForRoom(room)
  if (panes.length === 0) return room.features ?? []
  return panes.find((pane) => pane.id === paneId)?.features ?? panes[0].features
}

const REGION_KEY_MAP: Record<string, string> = {
  Americas: 'uiRegions.americas',
  Europe: 'uiRegions.europe',
  'Asia Pacific': 'uiRegions.asiaPacific',
  'Middle East & Africa': 'uiRegions.middleEastAfrica',
}

function LandingUiLanguagesBlock({ label }: { label: string }) {
  const t = useTranslations('keyFeatures')
  return (
    <div className="border-t border-slate-800 pt-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500">
        {label}
      </p>
      <div className="space-y-3">
        {Object.entries(LANDING_UI_LANGUAGES_BY_REGION).map(([region, names]) => {
          const regionKey = REGION_KEY_MAP[region]
          const localizedRegion = regionKey && t.has(regionKey) ? t(regionKey) : region
          return (
            <div key={region}>
              <p className="mb-1.5 text-[11px] font-medium text-emerald-400/90">{localizedRegion}</p>
              <div className="flex flex-wrap gap-1.5">
                {names.map((name) => (
                  <span
                    key={name}
                    className="rounded-md border border-slate-700/80 bg-slate-800/60 px-2 py-0.5 text-xs text-gray-300"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function LearnMoreRow({
  gradient,
  label,
  text,
}: {
  gradient: string
  label: string
  text: string
}) {
  return (
    <div className="flex gap-3">
      <div
        className={cn(
          'mt-1.5 h-2 w-2 shrink-0 rounded-full bg-gradient-to-br',
          gradient
        )}
      />
      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-500">
          {label}
        </div>
        <p className="text-sm leading-relaxed text-gray-300">{text}</p>
      </div>
    </div>
  )
}

function FeatureLearnMore({
  feature,
  gradient,
  expanded,
  onToggle,
  learnMoreLabel,
  showLessLabel,
  landingUiLanguagesLabel,
}: {
  feature: FeatureData
  gradient: string
  expanded: boolean
  onToggle: () => void
  learnMoreLabel: string
  showLessLabel: string
  landingUiLanguagesLabel: string
}) {
  if (!feature.learnMore) return null
  const panelId = `key-feature-panel-${feature.icon}`
  return (
    <div className="pt-4">
      <button
        type="button"
        title={expanded ? showLessLabel : learnMoreLabel}
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        className={cn(
          'inline-flex items-center gap-1.5 bg-gradient-to-r bg-clip-text text-sm font-medium text-transparent transition-opacity hover:opacity-80 cursor-pointer',
          gradient
        )}
      >
        {expanded ? showLessLabel : learnMoreLabel}
        <ChevronDown
          className={cn(
            'h-4 w-4 text-gray-400 transition-transform duration-300',
            expanded && 'rotate-180'
          )}
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            id={panelId}
            key="panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="mt-4 space-y-4 border-t border-slate-800 pt-4">
              {feature.learnMore.items.map((item) => (
                <LearnMoreRow
                  key={item.title}
                  gradient={gradient}
                  label={item.title}
                  text={item.description}
                />
              ))}
              {feature.icon === 'languageStreams' || feature.icon === 'multilanguageUi' ? (
                <LandingUiLanguagesBlock label={landingUiLanguagesLabel} />
              ) : null}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function FeatureDetail({
  feature,
  locale,
  gradient,
  expanded,
  onToggle,
  learnMoreLabel,
  showLessLabel,
  screenshotLabel,
  landingUiLanguagesLabel,
  screenshotSrc,
  screenshotVariants,
  enterFullscreenLabel,
  exitFullscreenLabel,
}: {
  feature: FeatureData
  locale: string
  gradient: string
  expanded: boolean
  onToggle: () => void
  learnMoreLabel: string
  showLessLabel: string
  screenshotLabel: string
  landingUiLanguagesLabel: string
  screenshotSrc: string
  screenshotVariants?: readonly KeyFeatureScreenshotVariant[]
  enterFullscreenLabel: string
  exitFullscreenLabel: string
}) {
  return (
    <div className="w-full rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4 shadow-xl sm:p-6">
      <h3 className="text-lg font-semibold text-white sm:text-xl">{feature.title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-gray-300">{feature.description}</p>

      {screenshotSrc ? (
        <FeatureScreenshotFrame
          src={screenshotSrc}
          variants={screenshotVariants}
          label={feature.title}
          enterFullscreenLabel={enterFullscreenLabel}
          exitFullscreenLabel={exitFullscreenLabel}
          featureIcon={feature.icon}
          locale={locale}
        />
      ) : (
        <div className="relative mt-4 aspect-video overflow-hidden rounded-xl border border-dashed border-slate-700 bg-slate-950/70">
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center">
            <ImageIcon className="h-5 w-5 text-slate-600" aria-hidden="true" />
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {screenshotLabel}
            </p>
            <p className="text-xs leading-relaxed text-slate-400">{feature.screenshot}</p>
          </div>
        </div>
      )}

      <FeatureLearnMore
        feature={feature}
        gradient={gradient}
        expanded={expanded}
        onToggle={onToggle}
        learnMoreLabel={learnMoreLabel}
        showLessLabel={showLessLabel}
        landingUiLanguagesLabel={landingUiLanguagesLabel}
      />
    </div>
  )
}

export default function KeyFeaturesSection() {
  const t = useTranslations('keyFeatures')
  const tExtras = useTranslations('keyFeaturesExtras')
  const trX = (key: string, fallback: string) => (tExtras.has(key) ? tExtras(key) : fallback)
  const locale = useLocale()
  const landingCopy = useStudioLandingCopy()
  const useCaseCopy = landingCopy.useCaseDirectory
  const rooms = useMemo(() => {
    const baseRooms = (t.raw('rooms') as RoomData[]) ?? []
    const isEnglish = !locale || locale.toLowerCase().startsWith('en')

    const applyFreshness = (feature: FeatureData): FeatureData => {
      if (!isEnglish) return feature
      const patch = EN_FEATURE_FRESHNESS_OVERRIDES[feature.icon]
      return patch ? { ...feature, ...patch } : feature
    }

    const hydratedBase: RoomData[] = baseRooms.map((room) => ({
      ...room,
      ...(room.features ? { features: room.features.map(applyFreshness) } : {}),
      ...(room.spend
        ? { spend: { ...room.spend, features: room.spend.features.map(applyFreshness) } }
        : {}),
      ...(room.groups
        ? {
            groups: room.groups.map((group) => ({
              ...group,
              features: group.features.map(applyFreshness),
            })),
          }
        : {}),
    }))

    const hasProducerOps = hydratedBase.some((r) => r.id === PRODUCER_OPS_ACADEMY_ROOM.id)
    return hasProducerOps
      ? hydratedBase
      : [...hydratedBase, PRODUCER_OPS_ACADEMY_ROOM as RoomData]
  }, [t, locale])
  const [browseMode, setBrowseMode] = useState<'atlas' | 'live-demos' | 'use-case'>('atlas')
  const [atlasScreenId, setAtlasScreenId] = useState<WalkthroughScreenId>('dashboard')
  const [atlasExpanded, setAtlasExpanded] = useState<boolean>(false)
  const atlasStats = useMemo(() => getWalkthroughStats(), [])
  const [activeTrackId, setActiveTrackId] = useState<string>('commercial-training')
  const [selectedIcon, setSelectedIcon] = useState<string | null>('producerLaunchpad')
  const [expandedFeature, setExpandedFeature] = useState<string | null>(null)
  const [isDesktop, setIsDesktop] = useState<boolean>(() => readIsDesktopViewport())
  const [desktopDetailOffsetPx, setDesktopDetailOffsetPx] = useState<number>(0)
  const [mobileCollapsed, setMobileCollapsed] = useState<boolean>(false)
  const [showAllMobileFeatures, setShowAllMobileFeatures] = useState<boolean>(false)

  const stageGridRef = useRef<HTMLDivElement | null>(null)
  const featureListRef = useRef<HTMLDivElement | null>(null)
  const detailWrapperRef = useRef<HTMLDivElement | null>(null)
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(DESKTOP_MEDIA_QUERY)
    if (!mql) return
    const syncViewport = () => {
      const matches = Boolean(mql.matches)
      setIsDesktop(matches)
      if (!matches) setDesktopDetailOffsetPx(0)
    }
    syncViewport()
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', syncViewport)
      return () => mql.removeEventListener('change', syncViewport)
    }
    mql.addListener?.(syncViewport)
    return () => mql.removeListener?.(syncViewport)
  }, [])

  useEffect(() => {
    const applyFocus = (payload?: FocusKeyFeaturePayload | null) => {
      if (!payload) return
      setBrowseMode('use-case')
      setActiveTrackId(payload.trackId)
      setSelectedIcon(payload.icon)
      setExpandedFeature(null)
    }

    if (typeof window !== 'undefined' && window.__sceneflowPendingKeyFeature) {
      applyFocus(window.__sceneflowPendingKeyFeature)
      window.__sceneflowPendingKeyFeature = null
    }

    const onFocusFeature = (event: Event) => {
      const detail = (event as CustomEvent<FocusKeyFeaturePayload>).detail
      applyFocus(detail)
      if (typeof window !== 'undefined') {
        window.__sceneflowPendingKeyFeature = null
      }
    }

    window.addEventListener('sceneflow:focus-key-feature', onFocusFeature)
    return () => window.removeEventListener('sceneflow:focus-key-feature', onFocusFeature)
  }, [])

  useEffect(() => {
    const syncRoomFromHash = () => {
      const hash = window.location.hash.replace(/^#/, '')
      const mappedScreen = LEGACY_ROOM_TO_ATLAS_SCREEN[hash]
      if (!mappedScreen) return
      setBrowseMode('atlas')
      setAtlasScreenId(mappedScreen)
      setAtlasExpanded(true)
    }
    syncRoomFromHash()
    window.addEventListener('hashchange', syncRoomFromHash)
    return () => window.removeEventListener('hashchange', syncRoomFromHash)
  }, [])

  const featureCatalogByIcon = useMemo(() => {
    const map = new Map<string, { feature: FeatureData; roomId: string; roomLabel: string }>()
    for (const room of rooms) {
      const roomPanes = panesForRoom(room)
      const allRoomFeatures =
        roomPanes.length > 0 ? roomPanes.flatMap((pane) => pane.features) : (room.features ?? [])
      for (const feature of allRoomFeatures) {
        if (!map.has(feature.icon)) {
          map.set(feature.icon, {
            feature,
            roomId: room.id,
            roomLabel: room.label,
          })
        }
      }
    }
    return map
  }, [rooms])

  const activeTrack =
    useCaseCopy.tracks.find((track) => track.id === activeTrackId) ?? useCaseCopy.tracks[0]
  const visibleFeatures = useMemo(
    () =>
      activeTrack.featureIcons
        .filter((icon) => !RETIRED_FEATURE_ICONS.has(icon))
        .map((icon) => featureCatalogByIcon.get(icon)?.feature)
        .filter((f): f is FeatureData => Boolean(f)),
    [activeTrack, featureCatalogByIcon]
  )

  const selected =
    visibleFeatures.find((feature) => feature.icon === selectedIcon) ?? visibleFeatures[0]
  const selectedRoomMeta = selected ? featureCatalogByIcon.get(selected.icon) : undefined
  const gradient =
    ROOM_GRADIENTS[selectedRoomMeta?.roomId ?? 'series-desk'] ??
    ROOM_GRADIENTS['series-desk']

  // On desktop (`lg+`), align the detail card vertically with the selected use-case feature item
  useEffect(() => {
    if (typeof window === 'undefined' || !selected || !isDesktop || browseMode !== 'use-case') {
      setDesktopDetailOffsetPx(0)
      return
    }
    const computeAlignment = () => {
      if (!readIsDesktopViewport()) {
        setDesktopDetailOffsetPx(0)
        return
      }
      const listEl = featureListRef.current ?? stageGridRef.current
      const detailEl = detailWrapperRef.current
      const btnEl = buttonRefs.current[selected.icon]
      if (!listEl || !detailEl || !btnEl) {
        setDesktopDetailOffsetPx(0)
        return
      }
      const listRect = listEl.getBoundingClientRect()
      const btnRect = btnEl.getBoundingClientRect()
      const detailHeight = detailEl.offsetHeight
      const relBtnTop = Math.max(0, btnRect.top - listRect.top)
      const maxOffset = Math.max(0, listRect.height - detailHeight)
      const desiredOffset = Math.round(Math.max(0, Math.min(maxOffset, relBtnTop)))
      setDesktopDetailOffsetPx(desiredOffset)
    }

    const raf = window.requestAnimationFrame(computeAlignment)
    window.addEventListener('resize', computeAlignment)
    return () => {
      window.cancelAnimationFrame(raf)
      window.removeEventListener('resize', computeAlignment)
    }
  }, [
    isDesktop,
    selected,
    visibleFeatures,
    browseMode,
    activeTrackId,
    expandedFeature,
  ])

  const selectTrack = (trackId: string) => {
    setActiveTrackId(trackId)
    setSelectedIcon(null)
    setExpandedFeature(null)
    setDesktopDetailOffsetPx(0)
  }

  const screenshot = selected ? getKeyFeatureScreenshot(selected.icon) : null

  const detailLabels = {
    learnMoreLabel: t('learnMoreLabel'),
    showLessLabel: t('showLessLabel'),
    screenshotLabel: t('screenshotLabel'),
    landingUiLanguagesLabel: t('landingUiLanguagesLabel'),
  }
  const toggleSelectedLearnMore = () => {
    if (!selected) return
    setExpandedFeature((current) => (current === selected.icon ? null : selected.icon))
  }

  return (
    <section
      id={SECTION_ID}
      className="scroll-mt-24 md:scroll-mt-28 overflow-x-clip bg-gradient-to-b from-gray-950 via-slate-950 to-gray-950 pt-16 pb-16 sm:pt-24 md:py-24"
    >
      <span id="production-agent" className="block h-0 w-0 scroll-mt-24" aria-hidden />
      <span id="series-desk" className="block h-0 w-0 scroll-mt-24" aria-hidden />
      <span id="blueprint-board" className="block h-0 w-0 scroll-mt-24" aria-hidden />
      <span id="production-stage" className="block h-0 w-0 scroll-mt-24" aria-hidden />
      <span id="screening-room" className="block h-0 w-0 scroll-mt-24" aria-hidden />
      <span id="producer-ops" className="block h-0 w-0 scroll-mt-24" aria-hidden />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Clean, Focused Header — Unified 3-Mode Explorer (Zero Redundant Pillar Walls) */}
        <motion.div
          className="mb-8 text-center"
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
        >
          <h2 className="text-3xl font-bold tracking-tight text-white md:text-4xl lg:text-5xl">
            {t('title')}
          </h2>
          <p className="mx-auto mt-3 max-w-3xl text-base text-gray-400 sm:text-lg">
            {trX(
              'subtitleUnified',
              'Inspect every screen and control in the Interactive Studio Atlas, watch unedited live captures, or browse by use case.'
            )}
          </p>

          {/* Unified 3-Mode Switcher: Interactive Studio Atlas (Default) | Live Video Walkthroughs | By Use Case */}
          <div className="mt-6 grid w-full grid-cols-3 items-stretch justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 p-1 sm:inline-flex sm:w-auto sm:flex-row sm:items-center sm:rounded-2xl sm:p-1.5">
            <button
              type="button"
              title={trX(
                'tabStudioAtlasTitle',
                'Inspect all 7 studio screens, 40 workspaces, and 7-language guided narration'
              )}
              onClick={() => {
                setBrowseMode('atlas')
                setDesktopDetailOffsetPx(0)
              }}
              className={cn(
                'inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-semibold transition-all sm:w-auto sm:gap-2 sm:rounded-xl sm:px-4 sm:text-sm cursor-pointer',
                browseMode === 'atlas'
                  ? 'bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow'
                  : 'text-gray-300 hover:bg-slate-800 hover:text-white'
              )}
            >
              <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden />
              <span className="whitespace-normal leading-tight">
                {trX('tabStudioAtlas', 'Studio Atlas')}
              </span>
            </button>
            <button
              type="button"
              title={trX(
                'tabLiveWalkthroughsTitle',
                'Watch real unedited in-app video walkthroughs of SceneFlow Studio'
              )}
              onClick={() => {
                setBrowseMode('live-demos')
                setDesktopDetailOffsetPx(0)
              }}
              className={cn(
                'inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-semibold transition-all sm:w-auto sm:gap-2 sm:rounded-xl sm:px-4 sm:text-sm cursor-pointer',
                browseMode === 'live-demos'
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 shadow'
                  : 'text-gray-300 hover:bg-slate-800 hover:text-white'
              )}
            >
              <MonitorPlay className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden />
              <span className="whitespace-normal leading-tight">
                {trX('tabLiveWalkthroughs', 'Live Walkthroughs')}
              </span>
            </button>
            <button
              type="button"
              title={useCaseCopy.viewByUseCaseLabel}
              onClick={() => {
                setBrowseMode('use-case')
                setSelectedIcon(null)
                setExpandedFeature(null)
                setDesktopDetailOffsetPx(0)
              }}
              className={cn(
                'inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-semibold transition-all sm:w-auto sm:gap-2 sm:rounded-xl sm:px-4 sm:text-sm cursor-pointer',
                browseMode === 'use-case'
                  ? 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 shadow'
                  : 'text-gray-300 hover:bg-slate-800 hover:text-white'
              )}
            >
              <Briefcase className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden />
              <span className="whitespace-normal leading-tight">
                {useCaseCopy.viewByUseCaseLabel}
              </span>
            </button>
          </div>
        </motion.div>

        {browseMode === 'atlas' ? (
          atlasExpanded ? (
            <WalkthroughAtlasClient
              embedded
              initialScreenId={atlasScreenId}
              onCollapse={() => setAtlasExpanded(false)}
            />
          ) : (
            <div className="rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-slate-900/95 via-slate-900/85 to-indigo-950/55 p-5 sm:p-6 text-left shadow-2xl">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                    <MapPin className="h-3 w-3" aria-hidden />
                    <span>
                      {atlasStats.screenCount} / {atlasStats.subScreenCount} /{' '}
                      {atlasStats.hotspotCount} ·{' '}
                      {trX(
                        'atlasStatsSuffix',
                        'Core Screens · Workspaces · Controls · 7-Lang Studio Voice'
                      )}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-lg font-bold text-white sm:text-xl">
                    {trX('atlasHeadline', 'Explore every screen, tab, and control right here')}
                  </h3>
                  <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-400 sm:text-sm">
                    {trX(
                      'atlasDescription',
                      'Pick any workspace below to expand the Interactive Studio Atlas inline with Spotlight X-Ray pins, instant control search, and 7-language guided narration—no new window required.'
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setAtlasExpanded(true)}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-cyan-500/15 transition-opacity hover:opacity-90 sm:text-sm cursor-pointer"
                >
                  <span>{trX('showAtlasCta', 'Show Interactive Studio Atlas')}</span>
                  <ChevronDown className="h-4 w-4" aria-hidden />
                </button>
              </div>

              {/* 7 Direct Inline-Expand Screen Pills */}
              <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {WALKTHROUGH_SCREENS.map((screen) => {
                  const Icon = ATLAS_SCREEN_ICONS[screen.id]
                  const locTitle = trX(`atlasScreens.${screen.id}.title`, screen.shortTitle)
                  const locBadge = trX(`atlasScreens.${screen.id}.badge`, screen.badge)
                  return (
                    <button
                      key={screen.id}
                      type="button"
                      onClick={() => {
                        setAtlasScreenId(screen.id)
                        setAtlasExpanded(true)
                      }}
                      className="group flex items-start gap-2.5 rounded-xl border border-slate-800/90 bg-slate-950/75 p-3 text-left transition-all hover:border-cyan-400/50 hover:bg-slate-900 cursor-pointer"
                    >
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-cyan-300 transition-colors group-hover:border-cyan-400/40 group-hover:bg-cyan-500/15">
                        <Icon className="h-4 w-4" aria-hidden />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-white group-hover:text-cyan-200 transition-colors">
                            {locTitle}
                          </span>
                          <span className="shrink-0 rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-400">
                            {screen.subScreens.length}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs leading-snug text-slate-400">
                          {locBadge}
                        </p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        ) : browseMode === 'live-demos' ? (
          <LiveFeatureDemosShowcase
            locale={locale}
            onExploreCapability={(featureIcon) => {
              const meta = featureCatalogByIcon.get(featureIcon)
              const mappedScreen = meta
                ? LEGACY_ROOM_TO_ATLAS_SCREEN[meta.roomId]
                : undefined
              if (mappedScreen) {
                setAtlasScreenId(mappedScreen)
                setBrowseMode('atlas')
                setAtlasExpanded(true)
              } else {
                setBrowseMode('use-case')
                setSelectedIcon(featureIcon)
              }
            }}
          />
        ) : selected ? (
        <>
            {/* 5 Use-Case Track Tabs — sleek horizontal scroll strip with right-edge fade cue on mobile */}
            <div className="relative mb-4 sm:mb-5">
              <div
                role="tablist"
                aria-label={useCaseCopy.viewByUseCaseLabel}
                className="flex flex-nowrap gap-1.5 overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70 p-1.5 pr-8 sm:pr-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-2 sm:overflow-visible sm:rounded-2xl lg:flex lg:flex-wrap lg:justify-center"
              >
                {useCaseCopy.tracks.map((track) => {
                  const isActive = track.id === activeTrack.id
                  return (
                    <button
                      key={track.id}
                      type="button"
                      role="tab"
                      title={`${track.tabLabel} — ${track.headline}`}
                      aria-selected={isActive}
                      onClick={() => {
                        setShowAllMobileFeatures(false)
                        selectTrack(track.id)
                      }}
                      className={cn(
                        'shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-semibold leading-snug transition-all sm:whitespace-normal sm:rounded-xl sm:px-3.5 sm:py-2.5 sm:text-sm lg:text-center cursor-pointer',
                        isActive
                          ? 'border border-emerald-400/50 bg-emerald-500/15 text-white shadow-sm'
                          : 'border border-transparent text-gray-400 hover:bg-slate-800/70 hover:text-white'
                      )}
                    >
                      <span className="sm:whitespace-normal sm:break-words">{track.tabLabel}</span>
                    </button>
                  )
                })}
              </div>
              <div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 right-0 w-9 rounded-r-xl bg-gradient-to-l from-slate-950/95 via-slate-950/60 to-transparent sm:hidden"
              />
            </div>

            {/* Clean Context Lead — No Oval Pill Badge, No Heavy Nested Card */}
            <div className="mb-6 border-l-2 border-emerald-400/60 pl-4">
              <h3 className="text-base font-semibold text-white sm:text-lg">
                {activeTrack.headline}
              </h3>
              <p className="mt-1 max-w-4xl text-xs leading-relaxed text-gray-400 sm:text-sm">
                {activeTrack.description}
              </p>
            </div>

        {/* Unified Narrated Capabilities Stage:
            - Mobile (< lg): Inline Accordion (player opens directly below tapped feature)
            - Desktop (lg+): Independent 2-column Master-Detail (tight feature stack + sticky/aligned player) */}
        {isDesktop ? (
          <div
            ref={stageGridRef}
            id="key-features-feature-stage"
            className="relative scroll-mt-24 grid grid-cols-[minmax(17rem,21rem)_minmax(0,1fr)] items-start gap-x-8"
          >
            <div ref={featureListRef} className="flex flex-col gap-1.5">
              {visibleFeatures.map((feature) => {
                const Icon = FEATURE_ICONS[feature.icon] ?? Sparkles
                const isSelected = feature.icon === selected.icon
                const itemRoomMeta = featureCatalogByIcon.get(feature.icon)
                const itemGradient =
                  ROOM_GRADIENTS[itemRoomMeta?.roomId ?? 'series-desk'] ?? gradient

                return (
                  <button
                    key={feature.icon}
                    ref={(el) => {
                      buttonRefs.current[feature.icon] = el
                    }}
                    type="button"
                    title={feature.title}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedIcon(feature.icon)
                      setExpandedFeature(null)
                    }}
                    className={cn(
                      'group flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-all cursor-pointer',
                      isSelected
                        ? 'border-emerald-400/50 bg-slate-800/95 text-white shadow-md shadow-black/30'
                        : 'border-transparent bg-slate-900/35 text-gray-400 hover:border-slate-800 hover:bg-slate-800/60 hover:text-white'
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br',
                        itemGradient
                      )}
                    >
                      <Icon className="h-4 w-4 text-white" />
                    </span>
                    <span className="min-w-0 flex-1 whitespace-normal break-words font-medium leading-snug">
                      {feature.title}
                    </span>
                    <ChevronRight
                      className={cn(
                        'h-4 w-4 shrink-0 transition-transform',
                        isSelected
                          ? 'translate-x-0.5 text-emerald-300'
                          : 'text-slate-600 group-hover:text-slate-400'
                      )}
                      aria-hidden
                    />
                  </button>
                )
              })}
            </div>

            <div
              ref={detailWrapperRef}
              className="lg:sticky lg:top-24 w-full min-w-0 self-start"
            >
              <FeatureDetail
                feature={selected}
                locale={locale}
                gradient={gradient}
                expanded={expandedFeature === selected.icon}
                onToggle={toggleSelectedLearnMore}
                screenshotSrc={
                  screenshot ? keyFeatureScreenshotSrcForLocale(screenshot, locale, true) : ''
                }
                screenshotVariants={screenshot?.variants}
                enterFullscreenLabel={t('enterFullscreenOverview')}
                exitFullscreenLabel={t('exitFullscreenOverview')}
                {...detailLabels}
              />
            </div>
          </div>
        ) : (
          <div
            ref={stageGridRef}
            id="key-features-feature-stage"
            className="relative scroll-mt-24 flex flex-col gap-1.5"
          >
            {(showAllMobileFeatures || visibleFeatures.length <= 5
              ? visibleFeatures
              : visibleFeatures.slice(0, 5)
            ).map((feature) => {
              const Icon = FEATURE_ICONS[feature.icon] ?? Sparkles
              const isSelected = feature.icon === selected.icon && !mobileCollapsed
              const itemRoomMeta = featureCatalogByIcon.get(feature.icon)
              const itemGradient =
                ROOM_GRADIENTS[itemRoomMeta?.roomId ?? 'series-desk'] ?? gradient

              return (
                <Fragment key={feature.icon}>
                  <button
                    ref={(el) => {
                      buttonRefs.current[feature.icon] = el
                    }}
                    type="button"
                    title={feature.title}
                    aria-expanded={isSelected}
                    onClick={() => {
                      if (feature.icon === selected.icon && !mobileCollapsed) {
                        setMobileCollapsed(true)
                      } else {
                        setSelectedIcon(feature.icon)
                        setMobileCollapsed(false)
                      }
                      setExpandedFeature(null)
                    }}
                    className={cn(
                      'group flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-all cursor-pointer',
                      isSelected
                        ? 'border-emerald-400/50 bg-slate-800/95 text-white shadow-md shadow-black/30'
                        : 'border-transparent bg-slate-900/35 text-gray-400 hover:border-slate-800 hover:bg-slate-800/60 hover:text-white'
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br',
                        itemGradient
                      )}
                    >
                      <Icon className="h-4 w-4 text-white" />
                    </span>
                    <span className="min-w-0 flex-1 whitespace-normal break-words font-medium leading-snug">
                      {feature.title}
                    </span>
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 shrink-0 transition-transform',
                        isSelected ? 'rotate-180 text-emerald-300' : 'text-slate-500'
                      )}
                      aria-hidden
                    />
                  </button>

                  {isSelected ? (
                    <div ref={detailWrapperRef} className="my-1 w-full min-w-0">
                      <FeatureDetail
                        feature={selected}
                        locale={locale}
                        gradient={gradient}
                        expanded={expandedFeature === selected.icon}
                        onToggle={toggleSelectedLearnMore}
                        screenshotSrc={
                          screenshot
                            ? keyFeatureScreenshotSrcForLocale(screenshot, locale, true)
                            : ''
                        }
                        screenshotVariants={screenshot?.variants}
                        enterFullscreenLabel={t('enterFullscreenOverview')}
                        exitFullscreenLabel={t('exitFullscreenOverview')}
                        {...detailLabels}
                      />
                    </div>
                  ) : null}
                </Fragment>
              )
            })}

            {visibleFeatures.length > 5 ? (
              <button
                type="button"
                title={
                  showAllMobileFeatures
                    ? 'Show fewer capabilities'
                    : `Show all ${visibleFeatures.length} capabilities`
                }
                onClick={() => setShowAllMobileFeatures((prev) => !prev)}
                className="mt-2 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/35 bg-slate-900/80 px-4 py-2 text-xs font-bold text-emerald-200 hover:border-emerald-400/60 hover:text-white transition-colors cursor-pointer"
              >
                <span>
                  {showAllMobileFeatures
                    ? 'Show fewer capabilities'
                    : `Show all ${visibleFeatures.length} capabilities (+${visibleFeatures.length - 5} more)`}
                </span>
                <ChevronDown
                  className={cn(
                    'h-4 w-4 shrink-0 transition-transform',
                    showAllMobileFeatures && 'rotate-180'
                  )}
                  aria-hidden
                />
              </button>
            ) : null}
          </div>
        )}
        </>
        ) : null}
      </div>
    </section>
  )
}

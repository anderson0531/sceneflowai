'use client'

import React from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Building2,
  Check,
  Compass,
  Film,
  Globe,
  Hammer,
  HeartHandshake,
  Layers,
  MapPin,
  Mic,
  Moon,
  Music,
  PartyPopper,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Sun,
  Sunset,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import {
  COMPASS_DIRECTIONS,
  PROPERTY_LANGUAGE_PRESETS,
  type CompassDirection,
  type PropertyAdditionId,
  type PropertyAdditionPreset,
  type PropertyEventId,
  type PropertyGuideMode,
  type PropertyLanguageCode,
  type PropertyLightingId,
  type PropertyMusicTrack,
  type PropertyOptionPreset,
  type PropertyRoom,
  type PropertyRoomHighlight,
  type PropertyStyleId,
} from '@/lib/propertyTours/types'
import {
  DISPLAY_UNIT_OPTIONS,
  formatLocalizedCostRange,
  type DisplayLocaleUnit,
  type PlayerLocalizedStrings,
} from '@/lib/propertyTours/playerI18n'
import type {
  BuyerLifestyleProfile,
  LocalizedBuyerLifestyleMatch,
} from '@/lib/propertyTours/tourNarration'

export type StructuredMenuSection = 'spaces' | 'scenes' | 'lifestyle' | 'audio'
export type SceneVisualMode = 'original' | 'redesign' | 'events' | 'additions'

export interface TourStructuredMenuProps {
  open: boolean
  activeSection: StructuredMenuSection
  onSelectSection: (section: StructuredMenuSection) => void
  onClose: () => void
  onResetView: () => void
  isDesktopViewport: boolean
  brandColor: string
  strings: PlayerLocalizedStrings

  // Spatial state
  rooms: PropertyRoom[]
  activeRoom: PropertyRoom | undefined
  direction: CompassDirection
  getLocalizedRoomName: (room: PropertyRoom) => string
  getLocalizedPerspectiveLabel: (room: PropertyRoom | undefined, dir: CompassDirection) => string
  onSelectRoom: (room: PropertyRoom) => void
  onSelectDirection: (dir: CompassDirection) => void
  activeHighlightId?: string | null
  onSelectHighlight?: (highlight: PropertyRoomHighlight) => void

  // Visual Scene Mode state
  sceneMode: SceneVisualMode
  onSelectSceneMode: (mode: SceneVisualMode) => void
  availableStylePresets: readonly PropertyOptionPreset<PropertyStyleId>[]
  availableEventPresets: readonly PropertyOptionPreset<PropertyEventId>[]
  availableAdditionPresets: readonly PropertyAdditionPreset[]
  availableLightingPresets: readonly PropertyOptionPreset<PropertyLightingId>[]
  selectedStyle: PropertyStyleId
  selectedEvent: PropertyEventId
  selectedAddition: PropertyAdditionId
  selectedLighting: PropertyLightingId
  quickViewOriginal: boolean
  onSelectStyle: (style: PropertyStyleId) => void
  onSelectEvent: (event: PropertyEventId) => void
  onSelectAddition: (addition: PropertyAdditionId) => void
  onSelectLighting: (lighting: PropertyLightingId) => void

  // Interactive Stage Tools
  canCompare: boolean
  compareMode: boolean
  onToggleCompare: () => void
  hasMotionVideo: boolean
  preferMotion: boolean
  onToggleMotion: () => void
  autoTourActive: boolean
  onToggleAutoTour: () => void

  // Lifestyle Match state
  lifestyleMatches: LocalizedBuyerLifestyleMatch[]
  buyerProfile: BuyerLifestyleProfile
  isLifestyleAudioPlaying: boolean
  onApplyLifestyle: (profileId: BuyerLifestyleProfile) => void
  onToggleLifestyleAudio: (match: LocalizedBuyerLifestyleMatch) => void
  onStartSmartIntro: () => void

  // Guide, Language & Audio state
  availableLanguages: typeof PROPERTY_LANGUAGE_PRESETS[number][]
  guideLanguage: PropertyLanguageCode
  onChangeLanguage: (lang: PropertyLanguageCode) => void
  displayUnit: DisplayLocaleUnit
  onChangeDisplayUnit: (unit: DisplayLocaleUnit) => void
  guideMode: PropertyGuideMode
  onChangeGuideMode: (mode: PropertyGuideMode) => void
  captionsEnabled: boolean
  onToggleCaptions: () => void
  musicTracks: PropertyMusicTrack[]
  activeMusicTrackId: string
  onSelectMusicTrack: (trackId: string) => void

  // Live summary strings for section sidebar
  activeSceneSummary: string
}

export function TourStructuredMenu({
  open,
  activeSection,
  onSelectSection,
  onClose,
  onResetView,
  isDesktopViewport,
  brandColor,
  strings,
  rooms,
  activeRoom,
  direction,
  getLocalizedRoomName,
  getLocalizedPerspectiveLabel,
  onSelectRoom,
  onSelectDirection,
  activeHighlightId,
  onSelectHighlight,
  sceneMode,
  onSelectSceneMode,
  availableStylePresets,
  availableEventPresets,
  availableAdditionPresets,
  availableLightingPresets,
  selectedStyle,
  selectedEvent,
  selectedAddition,
  selectedLighting,
  quickViewOriginal,
  onSelectStyle,
  onSelectEvent,
  onSelectAddition,
  onSelectLighting,
  canCompare,
  compareMode,
  onToggleCompare,
  hasMotionVideo,
  preferMotion,
  onToggleMotion,
  autoTourActive,
  onToggleAutoTour,
  lifestyleMatches,
  buyerProfile,
  isLifestyleAudioPlaying,
  onApplyLifestyle,
  onToggleLifestyleAudio,
  onStartSmartIntro,
  availableLanguages,
  guideLanguage,
  onChangeLanguage,
  displayUnit,
  onChangeDisplayUnit,
  guideMode,
  onChangeGuideMode,
  captionsEnabled,
  onToggleCaptions,
  musicTracks,
  activeMusicTrackId,
  onSelectMusicTrack,
  activeSceneSummary,
}: TourStructuredMenuProps) {
  const activePerspective = activeRoom?.perspectives?.[direction]
  const activeBuyerMatch =
    lifestyleMatches.find((m) => m.id === buyerProfile) ?? lifestyleMatches[0]

  const currentLangPreset =
    PROPERTY_LANGUAGE_PRESETS.find((l) => l.code === guideLanguage) ?? PROPERTY_LANGUAGE_PRESETS[0]
  const currentRoomName = activeRoom ? getLocalizedRoomName(activeRoom) : ''
  const guideSummary =
    guideMode === 'agent_sync'
      ? strings.menuGroups.guideAgent
      : guideMode === 'narration'
        ? strings.menuGroups.guideVoice
        : captionsEnabled
          ? strings.guideBar.silentCaptions
          : strings.menuGroups.guideOff

  const navItems: Array<{
    id: StructuredMenuSection
    icon: React.ComponentType<{ className?: string }>
    title: string
    shortTitle: string
    subtitle: string
  }> = [
    {
      id: 'spaces',
      icon: Compass,
      title: strings.menuSections.spaces.title,
      shortTitle: strings.menuSections.spaces.shortTitle,
      subtitle: `${currentRoomName} · 360° (${COMPASS_DIRECTIONS.indexOf(direction) + 1}/${COMPASS_DIRECTIONS.length})`,
    },
    {
      id: 'scenes',
      icon: Layers,
      title: strings.menuSections.scenes.title,
      shortTitle: strings.menuSections.scenes.shortTitle,
      subtitle: `${activeSceneSummary} · ${strings.lighting[selectedLighting]}`,
    },
    {
      id: 'lifestyle',
      icon: HeartHandshake,
      title: strings.menuSections.lifestyle.title,
      shortTitle: strings.menuSections.lifestyle.shortTitle,
      subtitle: activeBuyerMatch?.label || '',
    },
    {
      id: 'audio',
      icon: SlidersHorizontal,
      title: strings.menuSections.audio.title,
      shortTitle: strings.menuSections.audio.shortTitle,
      subtitle: `${currentLangPreset.nativeLabel} · ${guideSummary}`,
    },
  ]

  const renderSectionBody = () => {
    if (activeSection === 'spaces') {
      const roomHighlights = activeRoom?.highlights ?? []
      return (
        <div className="space-y-5">
          {/* Guided Overview Auto-Tour Quick Card */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-900/80 px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white">{strings.menuGroups.guidedAutoTour}</p>
              <p className="text-[11px] text-slate-400">
                {rooms.length} {strings.dock.spacesLabel} · 360°
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleAutoTour}
              aria-pressed={autoTourActive}
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-all ${
                autoTourActive
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                  : 'text-slate-950 shadow-sm hover:brightness-110'
              }`}
              style={!autoTourActive ? { backgroundColor: brandColor, borderColor: brandColor } : undefined}
            >
              {autoTourActive ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{autoTourActive ? strings.guideBar.pause : strings.intro.startBtn}</span>
            </button>
          </div>

          {/* Group 1: All Spaces (Scalable Vertical Grid — handles unlimited spaces cleanly) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {strings.menuGroups.selectSpace}
              </h4>
              <span className="text-[10px] font-semibold text-slate-400">
                {rooms.length} {strings.dock.spacesLabel}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-60 overflow-y-auto pr-0.5">
              {rooms.map((room, idx) => {
                const isSelected = room.id === activeRoom?.id
                const roomName = getLocalizedRoomName(room)
                const featureCount = room.highlights?.length ?? 0
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => onSelectRoom(room)}
                    aria-pressed={isSelected}
                    className={`flex min-h-[44px] items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all ${
                      isSelected
                        ? 'text-white shadow-sm'
                        : 'border-white/10 bg-slate-900/75 text-slate-300 hover:border-white/25 hover:bg-slate-900 hover:text-white'
                    }`}
                    style={
                      isSelected
                        ? { borderColor: brandColor, backgroundColor: `${brandColor}22` }
                        : undefined
                    }
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${
                          isSelected ? 'text-slate-950' : 'bg-white/10 text-slate-300'
                        }`}
                        style={isSelected ? { backgroundColor: brandColor } : undefined}
                      >
                        {idx + 1}
                      </span>
                      <span className="truncate text-xs font-semibold">{roomName}</span>
                    </div>
                    {featureCount > 0 && (
                      <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-cyan-200">
                        <Sparkles className="h-2.5 w-2.5" />
                        {featureCount}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Group 2: Feature Deep-Dives in Current Space (Scalable Vertical List) */}
          {activeRoom && roomHighlights.length > 0 && onSelectHighlight && (
            <div
              data-testid="tour-menu-deep-dives"
              className="space-y-2.5 border-t border-white/10 pt-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {strings.dock.deepDiveLabel} · <span className="text-white">{currentRoomName}</span>
                  </span>
                </h4>
                <span className="text-[10px] font-semibold text-slate-400">
                  {roomHighlights.length}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 max-h-56 overflow-y-auto pr-0.5">
                {roomHighlights.map((highlight) => {
                  const isSelected = activeHighlightId === highlight.id
                  const title =
                    highlight.titleByLanguage[guideLanguage] || highlight.titleByLanguage.en
                  const summary =
                    highlight.summaryByLanguage[guideLanguage] || highlight.summaryByLanguage.en
                  return (
                    <button
                      key={highlight.id}
                      type="button"
                      data-testid={`highlight-pill-${highlight.id}`}
                      onClick={() => onSelectHighlight(highlight)}
                      aria-pressed={isSelected}
                      className={`flex items-start justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-all ${
                        isSelected
                          ? 'border-cyan-400 bg-cyan-500/20 text-white shadow-sm'
                          : 'border-white/10 bg-slate-900/75 text-slate-200 hover:border-cyan-400/45 hover:bg-slate-900 hover:text-white'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span className="mt-0.5 shrink-0">
                          {isSelected && isLifestyleAudioPlaying ? (
                            <Volume2 className="h-4 w-4 text-emerald-400 animate-pulse" />
                          ) : highlight.category === 'neighborhood' ? (
                            <MapPin className="h-4 w-4 text-cyan-400" />
                          ) : highlight.category === 'school' ? (
                            <Building2 className="h-4 w-4 text-amber-400" />
                          ) : (
                            <Sparkles className="h-4 w-4 text-cyan-400" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-white">{title}</span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                                isSelected
                                  ? 'bg-cyan-400/25 text-cyan-100'
                                  : 'bg-white/10 text-slate-300'
                              }`}
                            >
                              {highlight.badge}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-400">
                            {summary}
                          </p>
                        </div>
                      </div>
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-cyan-300">
                        {isSelected && isLifestyleAudioPlaying ? (
                          <Pause className="h-3 w-3" />
                        ) : (
                          <Play className="h-3 w-3" />
                        )}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Group 3: Child 360° Room Perspectives (0° Front / +90° Right / 180° Opposite / -90° Left) */}
          {activeRoom && (
            <div className="space-y-2.5 border-t border-white/10 pt-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {strings.menuGroups.cameraAnglesIn}{' '}
                  <span className="text-white">{currentRoomName}</span>
                </h4>
                <span className="text-[10px] font-semibold text-cyan-300/90">
                  360° · {COMPASS_DIRECTIONS.indexOf(direction) + 1}/{COMPASS_DIRECTIONS.length}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {COMPASS_DIRECTIONS.map((dir, idx) => {
                  const isActive = direction === dir
                  const rawLabel = getLocalizedPerspectiveLabel(activeRoom, dir)
                  const cleanLabel = rawLabel
                    .replace(
                      /^(?:North|East|South|West|Norte|Este|Sur|Oeste|北|東|南|西|ทิศเหนือ|ทิศตะวันออก|ทิศใต้|ทิศตะวันตก|เหนือ|ออก|ใต้|ตก)\s*[—–\-:]\s*/i,
                      ''
                    )
                    .trim()
                  const angleTag = idx === 0 ? '0°' : idx === 1 ? '90° R' : idx === 2 ? '180°' : '90° L'
                  return (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => onSelectDirection(dir)}
                      aria-pressed={isActive}
                      className={`flex min-h-[44px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all ${
                        isActive
                          ? 'text-white shadow-sm'
                          : 'border-white/10 bg-slate-900/75 text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                      style={
                        isActive
                          ? { borderColor: brandColor, backgroundColor: `${brandColor}22` }
                          : undefined
                      }
                    >
                      <span
                        className={`flex h-7 min-w-[36px] px-1.5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                          isActive ? 'text-slate-950' : 'bg-white/10 text-slate-200'
                        }`}
                        style={isActive ? { backgroundColor: brandColor } : undefined}
                      >
                        {angleTag}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          360° · {idx + 1}/{COMPASS_DIRECTIONS.length}
                        </div>
                        <div className="truncate text-xs font-medium text-white">{cleanLabel}</div>
                      </div>
                      {isActive && <Check className="h-4 w-4 shrink-0" style={{ color: brandColor }} />}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )
    }

    if (activeSection === 'scenes') {
      const modeCards: Array<{
        id: SceneVisualMode
        icon: React.ComponentType<{ className?: string }>
        label: string
        desc: string
      }> = [
        {
          id: 'original',
          icon: ShieldCheck,
          label: strings.sceneModes.original.label,
          desc: strings.sceneModes.original.desc,
        },
        {
          id: 'redesign',
          icon: Sparkles,
          label: strings.sceneModes.redesign.label,
          desc: strings.sceneModes.redesign.desc,
        },
        {
          id: 'events',
          icon: PartyPopper,
          label: strings.sceneModes.events.label,
          desc: strings.sceneModes.events.desc,
        },
        {
          id: 'additions',
          icon: Hammer,
          label: strings.sceneModes.additions.label,
          desc: strings.sceneModes.additions.desc,
        },
      ]

      return (
        <div className="space-y-5">
          {/* Group 1: Mutually Exclusive Scene Mode Selector */}
          <div className="space-y-2.5">
            <div>
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {strings.menuGroups.sceneMode}
              </h4>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {strings.menuGroups.sceneModeHelper}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {modeCards.map(({ id, icon: Icon, label, desc }) => {
                const isActive = sceneMode === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectSceneMode(id)}
                    aria-pressed={isActive}
                    className={`flex min-h-[56px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-all ${
                      isActive
                        ? 'text-slate-950 shadow-md'
                        : 'border-white/10 bg-slate-900/75 text-slate-200 hover:border-white/25 hover:bg-slate-900'
                    }`}
                    style={
                      isActive
                        ? { backgroundColor: brandColor, borderColor: brandColor }
                        : undefined
                    }
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{label}</span>
                    </div>
                    <span
                      className={`mt-0.5 line-clamp-1 text-[10px] ${
                        isActive ? 'text-slate-950/80 font-medium' : 'text-slate-400'
                      }`}
                    >
                      {desc}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Child Options Panel linked directly to Active Scene Mode */}
            <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3 space-y-2.5">
              {sceneMode === 'original' && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{strings.menuGroups.inspectingOriginal}</span>
                  </div>
                  {canCompare && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!compareMode) onToggleCompare()
                      }}
                      className="shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/25"
                    >
                      {strings.menuGroups.openSplitCompare}
                    </button>
                  )}
                </div>
              )}

              {sceneMode === 'redesign' && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {availableStylePresets
                    .filter((p) => p.id !== 'as_is')
                    .map((preset) => {
                      const isActive =
                        !quickViewOriginal &&
                        selectedStyle === preset.id &&
                        selectedEvent === 'none' &&
                        selectedAddition === 'none'
                      const inCurrentRoom = Boolean(
                        activeRoom &&
                          COMPASS_DIRECTIONS.some((d) =>
                            activeRoom.perspectives?.[d]?.variants?.some(
                              (v) =>
                                v.style === preset.id &&
                                (v.event ?? 'none') === 'none' &&
                                (v.addition ?? 'none') === 'none'
                            )
                          )
                      )
                      const otherRoom = !inCurrentRoom
                        ? rooms.find((r) =>
                            COMPASS_DIRECTIONS.some((d) =>
                              r.perspectives?.[d]?.variants?.some(
                                (v) =>
                                  v.style === preset.id &&
                                  (v.event ?? 'none') === 'none' &&
                                  (v.addition ?? 'none') === 'none'
                              )
                            )
                          )
                        : undefined
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onSelectStyle(preset.id)}
                          aria-pressed={isActive}
                          className={`flex min-h-[40px] items-center justify-between gap-1.5 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-all ${
                            isActive
                              ? 'text-white shadow-sm'
                              : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-white/25 hover:text-white'
                          }`}
                          style={
                            isActive
                              ? { borderColor: brandColor, backgroundColor: `${brandColor}25` }
                              : undefined
                          }
                        >
                          <div className="min-w-0 flex-1">
                            <span className="block truncate">
                              {strings.styles[preset.id]?.label || preset.label}
                            </span>
                            {otherRoom && (
                              <span className="block truncate text-[9px] text-slate-400">
                                {getLocalizedRoomName(otherRoom)}
                              </span>
                            )}
                          </div>
                          {(inCurrentRoom || otherRoom) && (
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor: isActive ? brandColor : 'rgba(148, 163, 184, 0.7)',
                              }}
                            />
                          )}
                        </button>
                      )
                    })}
                </div>
              )}

              {sceneMode === 'events' && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {availableEventPresets.map((preset) => {
                    const isActive = !quickViewOriginal && selectedEvent === preset.id
                    const inCurrentRoom =
                      preset.id === 'none' ||
                      Boolean(
                        activeRoom &&
                          COMPASS_DIRECTIONS.some((d) =>
                            activeRoom.perspectives?.[d]?.variants?.some(
                              (v) => v.event === preset.id
                            )
                          )
                      )
                    const otherRoom =
                      preset.id !== 'none' && !inCurrentRoom
                        ? rooms.find((r) =>
                            COMPASS_DIRECTIONS.some((d) =>
                              r.perspectives?.[d]?.variants?.some((v) => v.event === preset.id)
                            )
                          )
                        : undefined
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectEvent(preset.id)}
                        aria-pressed={isActive}
                        className={`flex min-h-[42px] items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-all ${
                          isActive
                            ? 'border-amber-400 bg-amber-500/20 text-amber-100 shadow-sm'
                            : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <PartyPopper className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                          <div className="min-w-0">
                            <span className="block truncate">
                              {strings.events[preset.id]?.label || preset.label}
                            </span>
                            {otherRoom && (
                              <span className="block truncate text-[9px] text-amber-200/75">
                                {getLocalizedRoomName(otherRoom)}
                              </span>
                            )}
                          </div>
                        </div>
                        {preset.id !== 'none' && (inCurrentRoom || otherRoom) && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                        )}
                      </button>
                    )
                  })}
                </div>
              )}

              {sceneMode === 'additions' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {availableAdditionPresets.map((preset) => {
                      const isActive = !quickViewOriginal && selectedAddition === preset.id
                      const inCurrentRoom =
                        preset.id === 'none' ||
                        Boolean(
                          activeRoom &&
                            COMPASS_DIRECTIONS.some((d) =>
                              activeRoom.perspectives?.[d]?.variants?.some(
                                (v) => v.addition === preset.id
                              )
                            )
                        )
                      const otherRoom =
                        preset.id !== 'none' && !inCurrentRoom
                          ? rooms.find((r) =>
                              COMPASS_DIRECTIONS.some((d) =>
                                r.perspectives?.[d]?.variants?.some(
                                  (v) => v.addition === preset.id
                                )
                              )
                            )
                          : undefined
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onSelectAddition(preset.id)}
                          aria-pressed={isActive}
                          className={`flex min-h-[44px] items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-all ${
                            isActive
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100 shadow-sm'
                              : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <Hammer className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                              <span className="truncate font-semibold">
                                {strings.additions[preset.id]?.label || preset.label}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 pl-5 text-[10px]">
                              {(preset.estimatedCostMinUsd || preset.estimatedCostRange) && (
                                <span className="text-emerald-300/90">
                                  {formatLocalizedCostRange(
                                    preset.estimatedCostMinUsd,
                                    preset.estimatedCostMaxUsd,
                                    displayUnit,
                                    preset.estimatedCostRange
                                  )}
                                </span>
                              )}
                              {otherRoom && (
                                <span className="text-slate-400">
                                  · {getLocalizedRoomName(otherRoom)}
                                </span>
                              )}
                            </div>
                          </div>
                          {preset.id !== 'none' && (inCurrentRoom || otherRoom) && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {selectedAddition !== 'none' && (
                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/30 px-3 py-2 text-[11px] leading-relaxed text-emerald-100">
                      <strong>{strings.menuGroups.additionDisclaimerTitle}</strong>{' '}
                      {strings.menuGroups.additionDisclaimerBody}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Group 2: Subordinate Atmosphere (Lighting) & Interactive Tools */}
          <div className="space-y-3 border-t border-white/10 pt-4">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {strings.menuGroups.atmosphereAndTools}
            </h4>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {/* Time of Day / Lighting */}
              <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3 space-y-2">
                <span className="block text-[11px] font-semibold text-slate-300">
                  {strings.menuGroups.lighting}
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {availableLightingPresets.map((preset) => {
                    const isActive = selectedLighting === preset.id
                    const Icon =
                      preset.id === 'daylight' ? Sun : preset.id === 'golden_hour' ? Sunset : Moon
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectLighting(preset.id)}
                        aria-pressed={isActive}
                        className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-all ${
                          isActive
                            ? 'text-slate-950 shadow-sm'
                            : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-white/25 hover:text-white'
                        }`}
                        style={
                          isActive
                            ? { backgroundColor: brandColor, borderColor: brandColor }
                            : undefined
                        }
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{strings.lighting[preset.id]}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Interactive Stage Tools (Compare, Motion, Auto-Tour) */}
              <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3 space-y-2">
                <span className="block text-[11px] font-semibold text-slate-300">
                  {strings.menuGroups.playbackAndCompare}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {canCompare && (
                    <button
                      type="button"
                      onClick={onToggleCompare}
                      aria-pressed={compareMode}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
                        compareMode
                          ? 'text-slate-950'
                          : 'border-white/10 bg-slate-950/75 text-slate-200 hover:border-white/25'
                      }`}
                      style={
                        compareMode
                          ? { backgroundColor: brandColor, borderColor: brandColor }
                          : undefined
                      }
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      {compareMode ? strings.stage.exitCompare : strings.stage.compare}
                    </button>
                  )}

                  {hasMotionVideo && (
                    <button
                      type="button"
                      onClick={onToggleMotion}
                      aria-pressed={preferMotion}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
                        preferMotion
                          ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                          : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <Film className="h-3.5 w-3.5" />
                      {preferMotion ? strings.stage.motion : strings.stage.still}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onToggleAutoTour}
                    aria-pressed={autoTourActive}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
                      autoTourActive
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                        : 'border-white/10 bg-slate-950/75 text-slate-200 hover:border-white/25'
                    }`}
                  >
                    {autoTourActive ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {strings.menuGroups.guidedAutoTour}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )
    }

    if (activeSection === 'lifestyle') {
      return (
        <div className="space-y-4">
          <p className="text-xs text-slate-400">{strings.menuGroups.lifestyleHelper}</p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {lifestyleMatches.map((match) => {
              const isSelected = buyerProfile === match.id
              return (
                <button
                  key={match.id}
                  type="button"
                  onClick={() => onApplyLifestyle(match.id)}
                  aria-pressed={isSelected}
                  className={`flex min-h-[48px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                    isSelected
                      ? 'border-violet-400 bg-violet-500/20 text-white shadow-sm'
                      : 'border-white/10 bg-slate-900/75 text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2 text-xs font-semibold">
                    <HeartHandshake className="h-4 w-4 shrink-0 text-violet-300" />
                    <span className="truncate">{match.label}</span>
                  </span>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-violet-300" />}
                </button>
              )
            })}
          </div>

          {activeBuyerMatch && (
            <div className="rounded-xl border border-violet-500/30 bg-violet-950/25 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {activeBuyerMatch.decisionCues.map((cue) => (
                  <span
                    key={cue}
                    className="rounded-full border border-violet-400/35 bg-violet-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-violet-100"
                  >
                    ✓ {cue}
                  </span>
                ))}
              </div>
              <p className="text-xs leading-relaxed text-slate-200">
                {activeBuyerMatch.recommendation}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleLifestyleAudio(activeBuyerMatch)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-violet-400/40 bg-violet-500/20 px-3 py-1.5 text-xs font-semibold text-violet-100 hover:bg-violet-500/35"
                >
                  {isLifestyleAudioPlaying ? (
                    <Pause className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                  {isLifestyleAudioPlaying ? strings.guideBar.pause : strings.menuGroups.advisorAudio}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    buyerProfile === 'explorer'
                      ? onStartSmartIntro()
                      : onApplyLifestyle(buyerProfile)
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-violet-500/40 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-violet-500/55"
                >
                  <Play className="h-3.5 w-3.5" />
                  {activeBuyerMatch.ctaText}
                </button>
              </div>
            </div>
          )}
        </div>
      )
    }

    // activeSection === 'audio' (Guide, Language, Currency/Units & Ambient Music)
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* 1. Language */}
          <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3 space-y-2.5">
            <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
              <Globe className="h-3.5 w-3.5 text-cyan-400" />
              {strings.menuGroups.language}
            </h4>
            <div className="grid grid-cols-2 gap-1.5">
              {availableLanguages.map((lang) => {
                const isActive = guideLanguage === lang.code
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => onChangeLanguage(lang.code)}
                    aria-pressed={isActive}
                    className={`flex min-h-[40px] items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-all ${
                      isActive
                        ? 'text-slate-950 shadow-sm'
                        : 'border-white/10 bg-slate-950/75 text-slate-200 hover:border-white/25 hover:text-white'
                    }`}
                    style={
                      isActive
                        ? { backgroundColor: brandColor, borderColor: brandColor }
                        : undefined
                    }
                  >
                    <span className="truncate">{lang.nativeLabel}</span>
                    <span
                      className={`text-[10px] font-bold uppercase ${
                        isActive ? 'text-slate-950/75' : 'text-slate-400'
                      }`}
                    >
                      {lang.code}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 2. Currency & Floor Area Units */}
          <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3 space-y-2.5">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              {strings.menuGroups.currencyAndUnits}
            </h4>
            <div className="grid grid-cols-2 gap-1.5">
              {DISPLAY_UNIT_OPTIONS.map((unitOpt) => {
                const isActive = displayUnit === unitOpt.id
                return (
                  <button
                    key={unitOpt.id}
                    type="button"
                    onClick={() => onChangeDisplayUnit(unitOpt.id)}
                    aria-pressed={isActive}
                    className={`flex min-h-[40px] items-center justify-center rounded-lg border px-2.5 py-2 text-xs font-semibold transition-all ${
                      isActive
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                        : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {unitOpt.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* 3. Advisor Guide Mode & Captions */}
        <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3 space-y-2.5">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            {strings.menuGroups.guideAndCaptions}
          </h4>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => onChangeGuideMode('off')}
              aria-pressed={guideMode === 'off'}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-all ${
                guideMode === 'off'
                  ? 'border-white/30 bg-white/15 text-white'
                  : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-white/25'
              }`}
            >
              <VolumeX className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{strings.menuGroups.guideOff}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeGuideMode('narration')}
              aria-pressed={guideMode === 'narration'}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-all ${
                guideMode === 'narration'
                  ? 'text-slate-950 shadow-sm'
                  : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-white/25'
              }`}
              style={
                guideMode === 'narration'
                  ? { backgroundColor: brandColor, borderColor: brandColor }
                  : undefined
              }
            >
              <Mic className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{strings.menuGroups.guideVoice}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeGuideMode('agent_sync')}
              aria-pressed={guideMode === 'agent_sync'}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-all ${
                guideMode === 'agent_sync'
                  ? 'text-slate-950 shadow-sm'
                  : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-white/25'
              }`}
              style={
                guideMode === 'agent_sync'
                  ? { backgroundColor: brandColor, borderColor: brandColor }
                  : undefined
              }
            >
              <UserCheck className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{strings.menuGroups.guideAgent}</span>
            </button>

            <button
              type="button"
              onClick={onToggleCaptions}
              aria-pressed={captionsEnabled}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-all ${
                captionsEnabled
                  ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                  : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-white/25'
              }`}
            >
              <Subtitles className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{strings.menuGroups.closedCaptions}</span>
            </button>
          </div>
        </div>

        {/* 4. Ambient Music */}
        {musicTracks.length > 0 && (
          <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                <Music className="h-3.5 w-3.5 text-cyan-400" />
                {strings.menuGroups.ambientMusic}
              </h4>
              <span className="text-[10px] text-slate-400">{strings.menuGroups.ambientMusicHint}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => onSelectMusicTrack('off')}
                aria-pressed={activeMusicTrackId === 'off'}
                className={`flex min-h-[38px] items-center justify-center rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all ${
                  activeMusicTrackId === 'off'
                    ? 'border-white/30 bg-white/15 text-white'
                    : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-white/25'
                }`}
              >
                {strings.menuGroups.musicOff}
              </button>
              {musicTracks.map((track) => {
                const isActive = activeMusicTrackId === track.id
                const localizedLabel = strings.musicLabels[track.id] || track.label
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => onSelectMusicTrack(track.id)}
                    aria-pressed={isActive}
                    title={track.mood}
                    className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all ${
                      isActive
                        ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                        : 'border-white/10 bg-slate-950/75 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {isActive && <Volume2 className="h-3.5 w-3.5 shrink-0 text-cyan-300" />}
                    <span className="truncate">{localizedLabel}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>
    )
  }

  // DESKTOP: Structured 2-Pane Menu Panel expanding cleanly inside the dock
  if (isDesktopViewport) {
    return (
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-t border-white/10 pt-3"
          >
            <div className="flex overflow-hidden rounded-2xl border border-white/15 bg-slate-950 shadow-2xl">
              {/* Left Hierarchical Menu Sidebar */}
              <nav
                aria-label={strings.dock.tourMenu}
                className="w-60 shrink-0 border-r border-white/10 bg-slate-900/50 p-2.5 space-y-1.5"
              >
                {navItems.map((item) => {
                  const Icon = item.icon
                  const isActive = activeSection === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectSection(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all ${
                        isActive
                          ? 'bg-white/10 text-white shadow-sm'
                          : 'border-transparent text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                      style={isActive ? { borderColor: `${brandColor}88` } : undefined}
                    >
                      <div
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                          isActive ? 'text-slate-950' : 'bg-white/5 text-slate-400'
                        }`}
                        style={isActive ? { backgroundColor: brandColor } : undefined}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold">{item.title}</div>
                        <div className="mt-0.5 truncate text-[10px] text-slate-400">
                          {item.subtitle}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </nav>

              {/* Right Active Section Content Pane */}
              <div className="min-w-0 flex-1 p-4 space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-white">
                      {strings.menuSections[activeSection].title}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {strings.menuSections[activeSection].helper}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onResetView}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {strings.dock.resetView}
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label={strings.dock.closeMenu}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {renderSectionBody()}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    )
  }

  // MOBILE: Clean Native Bottom-Sheet Structured Menu (Zero Overlap, Full Touch Targets)
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/75 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={strings.dock.tourMenu}
            className="flex max-h-[85dvh] w-full flex-col rounded-t-3xl border-t border-white/15 bg-slate-950 text-white shadow-2xl"
          >
            {/* Grab Handle + Header */}
            <div className="flex flex-col items-center pt-2.5 px-4 pb-3 border-b border-white/10">
              <div className="mb-2.5 h-1 w-10 rounded-full bg-white/25" />
              <div className="flex w-full items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white">{strings.dock.tourMenu}</h3>
                  <p className="truncate text-[11px] text-slate-400">
                    {currentRoomName} · {activeSceneSummary}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onResetView}
                    aria-label={strings.dock.resetView}
                    className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-semibold text-slate-200"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label={strings.dock.closeMenu}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* 4-Column Equal-Width Category Segmented Bar (Zero Overflow / Zero Overlap) */}
              <div className="mt-3 grid w-full grid-cols-4 gap-1 rounded-xl border border-white/10 bg-slate-900 p-1">
                {navItems.map((item) => {
                  const Icon = item.icon
                  const isActive = activeSection === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectSection(item.id)}
                      aria-pressed={isActive}
                      className={`flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[10px] font-bold transition-all ${
                        isActive ? 'text-slate-950 shadow-sm' : 'text-slate-300'
                      }`}
                      style={isActive ? { backgroundColor: brandColor } : undefined}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate max-w-full">{item.shortTitle}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Scrollable Structured Section Body */}
            <div className="flex-1 overflow-y-auto px-4 py-4">
              {renderSectionBody()}
            </div>

            {/* Sticky Bottom Action Bar */}
            <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-slate-950/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{currentRoomName}</p>
                <p className="truncate text-[10px] text-slate-400">
                  {strings.compassFull[direction]} · {activeSceneSummary}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="shrink-0 inline-flex min-h-[42px] items-center justify-center rounded-xl px-5 py-2 text-xs font-bold text-slate-950 shadow-lg"
                style={{ backgroundColor: brandColor }}
              >
                {strings.dock.applyAndView}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

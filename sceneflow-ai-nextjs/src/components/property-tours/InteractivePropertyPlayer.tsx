'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BedDouble,
  Bath,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  ExternalLink,
  Globe,
  Home,
  Info,
  Layers,
  Loader2,
  Mail,
  MapPin,
  Maximize2,
  Menu,
  MessageSquare,
  Mic,
  Minimize2,
  Pause,
  Phone,
  Play,
  Send,
  Share2,
  ShieldCheck,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react'
import {
  COMPASS_DIRECTIONS,
  PROPERTY_ADDITION_PRESETS,
  PROPERTY_EVENT_PRESETS,
  PROPERTY_LANGUAGE_PRESETS,
  PROPERTY_LIFESTYLE_PRESETS,
  PROPERTY_LIGHTING_PRESETS,
  PROPERTY_STYLE_PRESETS,
  getNextClockwiseDirection,
  getPrevClockwiseDirection,
  getRoomSourcePhotos,
  resolvePerspectiveAsset,
  resolveRoom360ActiveLayer,
  type CompassDirection,
  type PropertyAdditionId,
  type PropertyComplianceMode,
  type PropertyEventId,
  type PropertyGuideMode,
  type PropertyLanguageCode,
  type PropertyLifestyleId,
  type PropertyLightingId,
  type PropertyRoom,
  type PropertyRoom360Hotspot,
  type PropertyRoomHighlight,
  type PropertyStyleId,
  type PropertyTourDTO,
} from '@/lib/propertyTours/types'
import { evaluate360Keyframes } from '@/lib/propertyTours/camera360Math'
import {
  DEFAULT_UNIT_BY_LANGUAGE,
  formatLocalizedArea,
  formatLocalizedListingPrice,
  getPlayerGlobalExtras,
  getPlayerStrings,
  isRtlPropertyLanguage,
  localize360DecorLayerLabel,
  localize360DisclosureLabel,
  localize360HotspotLabel,
  localize360LivingExperienceDisclosure,
  localize360LivingExperienceLabel,
  localize360LivingExperienceSummary,
  localizeTenureLabel,
  type DisplayLocaleUnit,
} from '@/lib/propertyTours/playerI18n'
import { resolveTourFloorPlan } from '@/lib/propertyTours/floorPlanEngine'
import {
  getLocalizedBuyerLifestyleMatches,
  resolveViewNarration,
  type BuyerLifestyleProfile,
  type LocalizedBuyerLifestyleMatch,
} from '@/lib/propertyTours/tourNarration'
import {
  TourStructuredMenu,
  type SceneVisualMode,
  type StructuredMenuSection,
} from './TourStructuredMenu'
import { Room360Viewer } from './Room360Viewer'
import { InteractiveFloorPlanOverlay } from './InteractiveFloorPlanOverlay'
import { PropertyConciergeDrawer } from './PropertyConciergeDrawer'
import { BuyerDesignMyRoomModal } from './BuyerDesignMyRoomModal'
import { NeighborhoodIntelligenceModal } from './NeighborhoodIntelligenceModal'
import {
  OVERVIEW_DEFAULT_DURATION_SEC,
  computeOverviewClipState,
  computeStageVideoPlaybackRate,
  findBestVariantLocation,
  getNextOverviewSpace,
  getRoomOverviewClips,
} from '@/lib/propertyTours/overviewChoreography'

export interface InteractivePropertyPlayerProps {
  tour: PropertyTourDTO
  isEmbed?: boolean
  isPreview?: boolean
  /** Strict MLS / Zillow / Realtor.com / Redfin unbranded mode (`?unbranded=1` or `?mls=1`): strips brokerage/agent branding, phone & lead-capture CTAs */
  unbrandedMode?: boolean
  /** When rendered inside a surrounding marketing/sandbox page (e.g. /property-tours), avoid forcing min-h-screen */
  embeddedInPage?: boolean
  /** Optional deep-linked starting language from URL (`?lang=es|ja|th|zh|ar|fr|de|ko|pt|ru|en`) */
  initialLanguage?: PropertyLanguageCode
  /** Optional deep-linked starting room ID or short slug from URL (`?room=kitchen`) */
  initialRoomParam?: string | null
}

type InquiryType = 'schedule_showing' | 'renovation_quote' | 'financing_info' | 'general'

const LANGUAGE_UNIT_HINT: Record<PropertyLanguageCode, string> = {
  en: 'USD · ft²',
  es: 'EUR · m²',
  ja: 'JPY · m²',
  th: 'THB · ตร.ม.',
  zh: 'CNY · ㎡',
  ar: 'AED · م²',
  fr: 'EUR · m²',
  de: 'EUR · m²',
  ko: 'KRW · ㎡',
  pt: 'BRL · m²',
  ru: 'RUB · м²',
}

/**
 * Removes leading cardinal prefixes (e.g. "North — ", "Norte — ", "北 — ", "ทิศเหนือ — ")
 * so buyers see clean, intuitive room feature labels alongside the Left/Right 360° arrows.
 */
function stripCompassPrefix(label: string): string {
  return label
    .replace(
      /^(?:North|East|South|West|Norte|Este|Sur|Oeste|北|東|南|西|ทิศเหนือ|ทิศตะวันออก|ทิศใต้|ทิศตะวันตก|เหนือ|ออก|ใต้|ตก)\s*[—–\-:]\s*/i,
      ''
    )
    .trim()
}

function getRotationSign(from: CompassDirection, to: CompassDirection): 1 | -1 | 0 {
  if (from === to) return 0
  if (getNextClockwiseDirection(from) === to) return 1
  if (getPrevClockwiseDirection(from) === to) return -1
  return 0
}

function pickInitialStyle(
  room: PropertyRoom | undefined,
  availableStyles: PropertyStyleId[],
  complianceMode?: PropertyComplianceMode | null
): PropertyStyleId {
  // Reality-First MLS / AB 723 rule: True-Space 360° rooms and strict MLS listings ALWAYS open on As-Is Reality
  if (complianceMode === 'mls_strict' || room?.room360?.asIsMasterUrl) {
    return 'as_is'
  }
  const styles =
    availableStyles.length > 0 ? availableStyles : (['as_is', 'modern_coastal'] as PropertyStyleId[])
  if (room) {
    const anchor = room.perspectives[room.anchorDirection] ?? room.perspectives.N
    const firstVariant = anchor?.variants?.[0]
    if (firstVariant && styles.includes(firstVariant.style)) {
      return firstVariant.style
    }
  }
  const firstModified = styles.find((s) => s !== 'as_is')
  return firstModified ?? styles[0] ?? 'as_is'
}

export function InteractivePropertyPlayer({
  tour,
  isEmbed = false,
  isPreview = false,
  unbrandedMode = false,
  embeddedInPage = false,
  initialLanguage,
  initialRoomParam,
}: InteractivePropertyPlayerProps) {
  const sortedRooms = useMemo(
    () => [...(tour.rooms || [])].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0)),
    [tour.rooms]
  )
  const resolvedDeliveryMode =
    tour.deliveryMode ?? tour.propertySpecs?.deliveryMode ?? 'full_motion_video'
  const isStillsAudioOnly = resolvedDeliveryMode === 'stills_audio'
  const complianceMode: PropertyComplianceMode | null = tour.propertySpecs?.complianceMode ?? null
  const isMlsStrictMode = complianceMode === 'mls_strict'

  const initialRoom = useMemo(() => {
    if (initialRoomParam?.trim()) {
      const needle = initialRoomParam.trim().toLowerCase()
      const matched = sortedRooms.find(
        (r) =>
          r.id.toLowerCase() === needle ||
          r.id.toLowerCase().includes(needle) ||
          r.name.toLowerCase().includes(needle)
      )
      if (matched) return matched
    }
    if (tour.defaultRoomId) {
      const found = sortedRooms.find((r) => r.id === tour.defaultRoomId)
      if (found) return found
    }
    return sortedRooms[0]
  }, [sortedRooms, tour.defaultRoomId, initialRoomParam])

  // Scan all rendered variants across the tour so Tour Menu ONLY surfaces Styles, Live Events,
  // and Additions that have a real rendered plate/video somewhere in the tour (zero dead buttons).
  const renderedVariantSets = useMemo(() => {
    const styles = new Set<PropertyStyleId>()
    const events = new Set<PropertyEventId>()
    const additions = new Set<PropertyAdditionId>()
    const lightings = new Set<PropertyLightingId>()
    for (const room of sortedRooms) {
      if (room.room360?.asIsMasterUrl) {
        styles.add('as_is')
      }
      for (const layer of room.room360?.decorLayers ?? []) {
        styles.add(layer.style)
        if (layer.lighting) lightings.add(layer.lighting)
      }
      for (const dir of COMPASS_DIRECTIONS) {
        const persp = room.perspectives?.[dir]
        if (persp?.originalImageUrl) styles.add('as_is')
        for (const v of persp?.variants ?? []) {
          if ((v.event ?? 'none') === 'none' && (v.addition ?? 'none') === 'none') {
            styles.add(v.style)
          }
          if (v.event && v.event !== 'none') events.add(v.event)
          if (v.addition && v.addition !== 'none') additions.add(v.addition)
          if (v.lighting) lightings.add(v.lighting)
        }
      }
    }
    return { styles, events, additions, lightings }
  }, [sortedRooms])

  const availableStylePresets = useMemo(() => {
    const allowed = new Set<PropertyStyleId>(
      tour.availableStyles?.length ? tour.availableStyles : ['as_is', 'modern_coastal']
    )
    const filtered = PROPERTY_STYLE_PRESETS.filter(
      (p) => allowed.has(p.id) && (p.id === 'as_is' || renderedVariantSets.styles.has(p.id))
    )
    if (filtered.length > 0) return filtered
    const fallback = PROPERTY_STYLE_PRESETS.filter((p) => allowed.has(p.id))
    return fallback.length > 0 ? fallback : PROPERTY_STYLE_PRESETS.slice(0, 2)
  }, [tour.availableStyles, renderedVariantSets.styles])

  const availableLightingPresets = useMemo(() => {
    const allowed = new Set<PropertyLightingId>(
      tour.availableLighting?.length ? tour.availableLighting : ['daylight', 'golden_hour', 'twilight']
    )
    const filtered = PROPERTY_LIGHTING_PRESETS.filter(
      (p) => allowed.has(p.id) && (renderedVariantSets.lightings.size === 0 || renderedVariantSets.lightings.has(p.id))
    )
    return filtered.length > 0 ? filtered : PROPERTY_LIGHTING_PRESETS
  }, [tour.availableLighting, renderedVariantSets.lightings])

  const availableLifestylePresets = useMemo(() => {
    const allowed = new Set<PropertyLifestyleId>(
      tour.availableLifestyles?.length
        ? tour.availableLifestyles
        : ['architectural', 'quiet_morning', 'entertaining']
    )
    const filtered = PROPERTY_LIFESTYLE_PRESETS.filter((p) => allowed.has(p.id))
    return filtered.length > 0 ? filtered : PROPERTY_LIFESTYLE_PRESETS
  }, [tour.availableLifestyles])

  const availableEventPresets = useMemo(() => {
    // MLS Strict mode gates AI-generated party people out of active residential listings
    if (isMlsStrictMode) {
      return PROPERTY_EVENT_PRESETS.slice(0, 1)
    }
    const allowed = new Set<PropertyEventId>(
      tour.availableEvents?.length
        ? tour.availableEvents
        : ['none', 'family_gathering', 'cocktail_party', 'private_dinner', 'holiday_celebration']
    )
    const filtered = PROPERTY_EVENT_PRESETS.filter(
      (p) => allowed.has(p.id) && (p.id === 'none' || renderedVariantSets.events.has(p.id))
    )
    return filtered.length > 0 ? filtered : PROPERTY_EVENT_PRESETS.slice(0, 1)
  }, [tour.availableEvents, renderedVariantSets.events, isMlsStrictMode])

  const availableAdditionPresets = useMemo(() => {
    // MLS Strict mode gates conceptual structural additions unless agency opts into renovation showcase
    if (isMlsStrictMode) {
      return PROPERTY_ADDITION_PRESETS.slice(0, 1)
    }
    const allowed = new Set<PropertyAdditionId>(
      tour.availableAdditions?.length
        ? tour.availableAdditions
        : ['none', 'wine_cellar_bar', 'outdoor_kitchen', 'infinity_pool', 'adu_casita']
    )
    const filtered = PROPERTY_ADDITION_PRESETS.filter(
      (p) => allowed.has(p.id) && (p.id === 'none' || renderedVariantSets.additions.has(p.id))
    )
    return filtered.length > 0 ? filtered : PROPERTY_ADDITION_PRESETS.slice(0, 1)
  }, [tour.availableAdditions, renderedVariantSets.additions, isMlsStrictMode])

  const availableLanguages = useMemo(() => {
    const allowed = new Set<PropertyLanguageCode>(
      tour.availableLanguages?.length ? tour.availableLanguages : ['en', 'es', 'ja', 'th']
    )
    const filtered = PROPERTY_LANGUAGE_PRESETS.filter((l) => allowed.has(l.code))
    return filtered.length > 0 ? filtered : [...PROPERTY_LANGUAGE_PRESETS]
  }, [tour.availableLanguages])

  const musicTracks = useMemo(() => tour.musicTracks || [], [tour.musicTracks])

  // Spatial & Scene state
  const [activeRoomId, setActiveRoomId] = useState<string>(initialRoom?.id ?? '')
  const [direction, setDirection] = useState<CompassDirection>(initialRoom?.anchorDirection ?? 'N')
  const [slideDir, setSlideDir] = useState<1 | -1 | 0>(0)
  const [selectedStyle, setSelectedStyle] = useState<PropertyStyleId>(() =>
    pickInitialStyle(initialRoom, tour.availableStyles || [], tour.propertySpecs?.complianceMode)
  )
  const [selectedLighting, setSelectedLighting] = useState<PropertyLightingId>(
    () => availableLightingPresets[0]?.id ?? 'daylight'
  )
  const [selectedLifestyle] = useState<PropertyLifestyleId>(
    () => availableLifestylePresets[0]?.id ?? 'architectural'
  )
  const [selectedEvent, setSelectedEvent] = useState<PropertyEventId>('none')
  const [selectedAddition, setSelectedAddition] = useState<PropertyAdditionId>('none')
  const [sceneMode, setSceneMode] = useState<SceneVisualMode>('redesign')
  const [styleExplicitlySelected, setStyleExplicitlySelected] = useState(false)
  const [quickViewOriginal, setQuickViewOriginal] = useState(false)

  // Structured Menu & Popover state
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuSection, setMenuSection] = useState<StructuredMenuSection>('spaces')
  const [langMenuOpen, setLangMenuOpen] = useState(false)
  const [shareMenuOpen, setShareMenuOpen] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)

  // Guide Mode, Language, Captions & Music
  const [guideMode, setGuideMode] = useState<PropertyGuideMode>('off')
  const [guideLanguage, setGuideLanguage] = useState<PropertyLanguageCode>(() => {
    if (initialLanguage && availableLanguages.some((l) => l.code === initialLanguage)) {
      return initialLanguage
    }
    return 'en'
  })
  const [displayUnit, setDisplayUnit] = useState<DisplayLocaleUnit>(() => {
    if (initialLanguage && DEFAULT_UNIT_BY_LANGUAGE[initialLanguage]) {
      return DEFAULT_UNIT_BY_LANGUAGE[initialLanguage]
    }
    const currency = tour.propertySpecs?.currency
    if (currency === 'THB') return 'thb_sqm'
    if (currency === 'EUR') return 'eur_sqm'
    if (currency === 'JPY') return 'jpy_sqm'
    if (!tour.propertySpecs?.sqft && tour.propertySpecs?.areaSqm) return 'eur_sqm'
    return 'usd_sqft'
  })
  const [captionsEnabled, setCaptionsEnabled] = useState(false)
  const [isGuidePlaying, setIsGuidePlaying] = useState(false)
  const [audioAutoplayBlocked, setAudioAutoplayBlocked] = useState(false)
  const [agentVideoFailedKey, setAgentVideoFailedKey] = useState<string | null>(null)
  const [activeMusicTrackId, setActiveMusicTrackId] = useState<string>('off')
  const [buyerProfile, setBuyerProfile] = useState<BuyerLifestyleProfile>('explorer')
  const [autoTourActive, setAutoTourActive] = useState(false)
  const [overviewDurationSec, setOverviewDurationSec] = useState<number>(
    OVERVIEW_DEFAULT_DURATION_SEC
  )
  const [overviewElapsedSec, setOverviewElapsedSec] = useState<number>(0)
  const [overviewClipIndex, setOverviewClipIndex] = useState<number>(0)
  const [disclosureModalOpen, setDisclosureModalOpen] = useState(false)
  const [smartIntroDismissed, setSmartIntroDismissed] = useState(false)
  const [isLifestyleAudioPlaying, setIsLifestyleAudioPlaying] = useState(false)
  const [lifestyleNarrationOverlay, setLifestyleNarrationOverlay] = useState<{
    label: string
    script: string
    prefix?: string
    badge?: string
    highlightId?: string
  } | null>(null)
  const [panTransition, setPanTransition] = useState<{
    videoUrl: string
    fromDirection: CompassDirection
    targetDirection: CompassDirection
  } | null>(null)
  const [active360LivingExpId, setActive360LivingExpId] = useState<string | null>(null)

  // Viewport breakpoints (sm = 640px for stage overlays, md = 768px for 2-pane menu vs mobile bottom sheet)
  const [isSmViewport, setIsSmViewport] = useState(true)
  const [isMdViewport, setIsMdViewport] = useState(true)

  const guideAudioRef = useRef<HTMLAudioElement | null>(null)
  const musicAudioRef = useRef<HTMLAudioElement | null>(null)
  const agentVideoRef = useRef<HTMLVideoElement | null>(null)
  const lifestyleAudioRef = useRef<HTMLAudioElement | null>(null)
  const langDropdownRef = useRef<HTMLDivElement | null>(null)
  const isGuidePlayingRef = useRef(false)
  const lastSpokenViewTimeRef = useRef<number>(Date.now())
  const overviewSpaceStartMsRef = useRef<number>(Date.now())
  const overviewDirectionRef = useRef<CompassDirection>(direction)
  const autoTourActiveRef = useRef<boolean>(autoTourActive)
  const panTransitionRef = useRef(panTransition)
  const panDeadlineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const spaceAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const advancedSpaceEpochRef = useRef<number | null>(null)
  const playbackTokenRef = useRef<number>(0)
  const mediaStartedTrackKeyRef = useRef<string | null>(null)
  const isOverlayAudioActive = Boolean(lifestyleNarrationOverlay)
  const isOverlayAudioActiveRef = useRef<boolean>(isOverlayAudioActive)
  isOverlayAudioActiveRef.current = isOverlayAudioActive

  useEffect(() => {
    isGuidePlayingRef.current = isGuidePlaying
  }, [isGuidePlaying])

  useEffect(() => {
    overviewDirectionRef.current = direction
  }, [direction])

  useEffect(() => {
    autoTourActiveRef.current = autoTourActive
  }, [autoTourActive])

  useEffect(() => {
    panTransitionRef.current = panTransition
  }, [panTransition])

  useEffect(() => {
    return () => {
      if (panDeadlineTimerRef.current) clearTimeout(panDeadlineTimerRef.current)
      if (spaceAdvanceTimerRef.current) clearTimeout(spaceAdvanceTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mqSm = window.matchMedia('(min-width: 640px)')
    const mqMd = window.matchMedia('(min-width: 768px)')
    const sync = () => {
      setIsSmViewport(mqSm.matches)
      setIsMdViewport(mqMd.matches)
    }
    sync()
    mqSm.addEventListener?.('change', sync)
    mqMd.addEventListener?.('change', sync)
    return () => {
      mqSm.removeEventListener?.('change', sync)
      mqMd.removeEventListener?.('change', sync)
    }
  }, [])

  // Close language dropdown on outside click
  useEffect(() => {
    if (!langMenuOpen) return
    const handleOutside = (e: MouseEvent) => {
      if (langDropdownRef.current && !langDropdownRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [langMenuOpen])

  const [compareMode, setCompareMode] = useState(false)
  const compareModeRef = useRef(false)
  useEffect(() => {
    compareModeRef.current = compareMode
  }, [compareMode])
  const [splitPercent, setSplitPercent] = useState(50)
  const [isDraggingSplit, setIsDraggingSplit] = useState(false)
  const [preferMotion, setPreferMotion] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showEmbedSpecs, setShowEmbedSpecs] = useState(false)

  // Lead drawer state
  const [leadDrawerOpen, setLeadDrawerOpen] = useState(false)
  const [buyerName, setBuyerName] = useState('')
  const [buyerEmail, setBuyerEmail] = useState('')
  const [buyerPhone, setBuyerPhone] = useState('')
  const [inquiryType, setInquiryType] = useState<InquiryType>('schedule_showing')
  const [buyerMessage, setBuyerMessage] = useState('')
  const [leadSubmitting, setLeadSubmitting] = useState(false)
  const [leadError, setLeadError] = useState<string | null>(null)
  const [leadSuccessMsg, setLeadSuccessMsg] = useState<string | null>(null)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const stageVideoRef = useRef<HTMLVideoElement | null>(null)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  // Tracks when a voice channel (room narration, Agent Sync, or highlight) is buffering/loading
  // so stage motion video waits until audio is truly playing (especially when switching languages).
  const [isVoiceLoading, setIsVoiceLoading] = useState(false)
  const [activeAudioDurationSec, setActiveAudioDurationSec] = useState<number | null>(null)
  const [isSilentMotionPaused, setIsSilentMotionPaused] = useState(false)

  const strings = useMemo(() => getPlayerStrings(guideLanguage), [guideLanguage])
  const lifestyleMatches = useMemo(
    () => getLocalizedBuyerLifestyleMatches(guideLanguage),
    [guideLanguage]
  )

  const getLocalizedRoomName = useCallback(
    (room: PropertyRoom) => strings.demoRoomNames[room.id] || room.name,
    [strings]
  )

  const getLocalizedPerspectiveLabel = useCallback(
    (room: PropertyRoom | undefined, dir: CompassDirection) => {
      if (!room) return strings.compassFull[dir]
      return (
        strings.demoPerspectiveLabels[room.id]?.[dir] ||
        room.perspectives?.[dir]?.label ||
        strings.compassFull[dir]
      )
    },
    [strings]
  )

  // Sync activeRoomId if tour rooms update (e.g. inside live Studio Preview)
  useEffect(() => {
    if (!sortedRooms.length) return
    if (!sortedRooms.some((r) => r.id === activeRoomId)) {
      const nextRoom =
        (tour.defaultRoomId && sortedRooms.find((r) => r.id === tour.defaultRoomId)) ||
        sortedRooms[0]
      if (nextRoom) {
        setActiveRoomId(nextRoom.id)
        setDirection(nextRoom.anchorDirection ?? 'N')
      }
    }
  }, [sortedRooms, activeRoomId, tour.defaultRoomId])

  const activeRoom = useMemo(
    () => sortedRooms.find((r) => r.id === activeRoomId) ?? sortedRooms[0],
    [sortedRooms, activeRoomId]
  )

  const activePerspective = activeRoom?.perspectives?.[direction]

  const resolved = useMemo(
    () =>
      resolvePerspectiveAsset(activePerspective, {
        style: selectedStyle,
        lighting: selectedLighting,
        lifestyle: selectedLifestyle,
        event: selectedEvent,
        addition: selectedAddition,
        showOriginal:
          quickViewOriginal ||
          (selectedStyle === 'as_is' && selectedEvent === 'none' && selectedAddition === 'none'),
      }),
    [
      activePerspective,
      selectedStyle,
      selectedLighting,
      selectedLifestyle,
      selectedEvent,
      selectedAddition,
      quickViewOriginal,
    ]
  )

  const activeRoomOverviewClips = useMemo(
    () => getRoomOverviewClips(activeRoom),
    [activeRoom]
  )
  const [activeDecor360LayerId, setActiveDecor360LayerId] = useState<string | null>(null)
  const [room360EntryYawDeg, setRoom360EntryYawDeg] = useState<number>(
    () => initialRoom?.room360?.initialYawDeg ?? 0
  )
  const [userTookOver360, setUserTookOver360] = useState(false)
  const [portalTransition, setPortalTransition] = useState<{
    videoUrl: string
    targetRoomId: string
    targetEntryYawDeg: number
    label: string
  } | null>(null)

  const room360Resolved = useMemo(
    () =>
      resolveRoom360ActiveLayer(
        activeRoom,
        {
          style: selectedStyle,
          lighting: selectedLighting,
          showOriginal: quickViewOriginal || selectedStyle === 'as_is',
          activeLayerId: activeDecor360LayerId,
        },
        resolved.variant?.panorama360Url
      ),
    [
      activeRoom,
      selectedStyle,
      selectedLighting,
      quickViewOriginal,
      activeDecor360LayerId,
      resolved.variant?.panorama360Url,
    ]
  )

  const activePanorama360Url = room360Resolved.panoramaUrl
  const hasTrueSpace360Pack = Boolean(activeRoom?.room360?.asIsMasterUrl)
  const [view360Active, setView360Active] = useState<boolean>(() =>
    Boolean(initialRoom?.room360?.asIsMasterUrl)
  )
  const activeRoomSourcePhotos = useMemo(() => getRoomSourcePhotos(activeRoom), [activeRoom])

  // Auto-open True-Space 360° rooms directly in 360° Reality-First mode; safely exit when switching to non-360° spaces
  useEffect(() => {
    setActiveDecor360LayerId(null)
    setUserTookOver360(false)
    if (activeRoom?.room360?.asIsMasterUrl) {
      setView360Active(true)
      setRoom360EntryYawDeg(activeRoom.room360.initialYawDeg ?? 0)
    } else if (!activePanorama360Url) {
      setView360Active(false)
    }
  }, [activeRoom?.id, activeRoom?.room360?.asIsMasterUrl, activeRoom?.room360?.initialYawDeg, activePanorama360Url])

  useEffect(() => {
    if (!activePanorama360Url && view360Active) {
      setView360Active(false)
    }
  }, [activePanorama360Url, view360Active])

  const guided360Camera = useMemo(() => {
    if (!autoTourActive || !view360Active || userTookOver360) return null
    const kfs = activeRoom?.room360?.tourKeyframes
    if (!kfs?.length) return null
    const evalKf = evaluate360Keyframes(kfs, overviewElapsedSec)
    if (!evalKf) return null
    return { yawDeg: evalKf.yawDeg, pitchDeg: evalKf.pitchDeg, fov: evalKf.fov }
  }, [autoTourActive, view360Active, userTookOver360, activeRoom?.room360?.tourKeyframes, overviewElapsedSec])

  const preload360Urls = useMemo(
    () => room360Resolved.allLayers.map((l) => l.panoramaUrl),
    [room360Resolved.allLayers]
  )
  const activeRoomTargetDurationSec =
    activeRoom?.overviewTargetDurationSec ?? OVERVIEW_DEFAULT_DURATION_SEC
  const activeRoomIndex = useMemo(() => {
    const idx = sortedRooms.findIndex((r) => r.id === activeRoom?.id)
    return idx >= 0 ? idx : 0
  }, [sortedRooms, activeRoom?.id])

  // Complete view-aware narration resolver (covers ALL rooms, N/E/S/W views, Original, Redesigns, Events & Additions in EN/ES/JA/TH)
  // During Guided Overview Auto-Tour, lockToRoomOverview keeps the room's continuous ~20s overview video/audio playing while panning N->E->S->W.
  const activeGuideTrack = useMemo(
    () =>
      resolveViewNarration({
        room: activeRoom,
        direction,
        style: selectedStyle,
        lighting: selectedLighting,
        event: selectedEvent,
        addition: selectedAddition,
        quickViewOriginal,
        styleExplicitlySelected,
        lockToRoomOverview: autoTourActive,
        guideMode,
        language: guideLanguage,
        captionsEnabled,
      }),
    [
      activeRoom,
      direction,
      selectedStyle,
      selectedLighting,
      selectedEvent,
      selectedAddition,
      quickViewOriginal,
      styleExplicitlySelected,
      autoTourActive,
      guideMode,
      guideLanguage,
      captionsEnabled,
    ]
  )
  const activeGuideTrackRef = useRef(activeGuideTrack)
  activeGuideTrackRef.current = activeGuideTrack
  const activeGuideTrackKey = activeGuideTrack?.trackKey ?? null

  const activeMusicTrack = useMemo(
    () => musicTracks.find((m) => m.id === activeMusicTrackId) ?? null,
    [musicTracks, activeMusicTrackId]
  )

  const clearOverviewTimers = useCallback(() => {
    if (panDeadlineTimerRef.current) {
      clearTimeout(panDeadlineTimerRef.current)
      panDeadlineTimerRef.current = null
    }
    if (spaceAdvanceTimerRef.current) {
      clearTimeout(spaceAdvanceTimerRef.current)
      spaceAdvanceTimerRef.current = null
    }
  }, [])

  const advanceToNextOverviewSpace = useCallback(() => {
    if (sortedRooms.length <= 1) return
    const nextRoom = getNextOverviewSpace(sortedRooms, activeRoom?.id)
    if (!nextRoom) return
    clearOverviewTimers()
    setPanTransition(null)
    // Immediately freeze old audio/agent/stage media before room switch so syncTick NEVER reads
    // stale currentTime/duration from the previous space.
    if (guideAudioRef.current) {
      guideAudioRef.current.pause()
      try {
        guideAudioRef.current.currentTime = 0
      } catch {}
    }
    if (agentVideoRef.current) {
      agentVideoRef.current.pause()
      try {
        agentVideoRef.current.currentTime = 0
      } catch {}
    }
    if (stageVideoRef.current) {
      stageVideoRef.current.pause()
      try {
        stageVideoRef.current.currentTime = 0
      } catch {}
    }
    setIsGuidePlaying(false)
    setIsVoiceLoading(guideMode !== 'off')
    const nextAnchor = nextRoom.anchorDirection ?? 'N'
    const nextDefaultLighting =
      nextRoom.perspectives?.[nextAnchor]?.variants?.[0]?.lighting ?? 'daylight'
    const nextStartMs = Date.now()
    overviewSpaceStartMsRef.current = nextStartMs
    lastSpokenViewTimeRef.current = nextStartMs
    advancedSpaceEpochRef.current = null
    setOverviewElapsedSec(0)
    setOverviewClipIndex(0)
    setOverviewDurationSec(nextRoom.overviewTargetDurationSec ?? OVERVIEW_DEFAULT_DURATION_SEC)
    setQuickViewOriginal(false)
    setSelectedEvent('none')
    setSelectedAddition('none')
    setSceneMode('redesign')
    setStyleExplicitlySelected(false)
    setSelectedStyle(pickInitialStyle(nextRoom, tour.availableStyles || []))
    setSelectedLighting(nextDefaultLighting)
    setSlideDir(0)
    setActiveRoomId(nextRoom.id)
    setDirection(nextAnchor)
  }, [sortedRooms, activeRoom?.id, guideMode, tour.availableStyles, clearOverviewTimers])

  const advanceToNextOverviewSpaceRef = useRef(advanceToNextOverviewSpace)
  advanceToNextOverviewSpaceRef.current = advanceToNextOverviewSpace

  const scheduleAutoAdvanceOnMediaEnd = useCallback(() => {
    if (!autoTourActiveRef.current || compareModeRef.current || sortedRooms.length <= 1) return
    const currentEpoch = overviewSpaceStartMsRef.current
    if (advancedSpaceEpochRef.current === currentEpoch) return
    advancedSpaceEpochRef.current = currentEpoch
    if (spaceAdvanceTimerRef.current) {
      clearTimeout(spaceAdvanceTimerRef.current)
    }
    spaceAdvanceTimerRef.current = setTimeout(() => {
      spaceAdvanceTimerRef.current = null
      if (autoTourActiveRef.current && !compareModeRef.current) {
        advanceToNextOverviewSpaceRef.current()
      }
    }, 450)
  }, [sortedRooms.length])

  const stopSpeechSynthesis = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {}
    }
  }, [])

  /**
   * Strict single-channel voice arbiter: guarantees tour overview audio, room narration,
   * in-scene agent sync video, lifestyle/deep-dive audio, and speech synthesis NEVER overlap.
   */
  const silenceAllVoiceChannels = useCallback(
    (except?: 'guideAudio' | 'agentVideo' | 'lifestyleAudio' | 'speech') => {
      if (except !== 'speech') {
        stopSpeechSynthesis()
      }
      if (except !== 'guideAudio') {
        const gEl = guideAudioRef.current
        if (gEl && !gEl.paused) {
          gEl.pause()
        }
      }
      if (except !== 'agentVideo') {
        const vEl = agentVideoRef.current
        if (vEl && !vEl.paused) {
          vEl.pause()
        }
      }
      if (except !== 'lifestyleAudio') {
        const lEl = lifestyleAudioRef.current
        if (lEl && !lEl.paused) {
          lEl.pause()
          lEl.currentTime = 0
        }
        setIsLifestyleAudioPlaying(false)
      }
    },
    [stopSpeechSynthesis]
  )

  const speakFallbackTranscript = useCallback(
    (script: string, langCode: PropertyLanguageCode, token?: number) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !script.trim()) return
      if (typeof token === 'number' && token !== playbackTokenRef.current) return
      try {
        silenceAllVoiceChannels('speech')
        window.speechSynthesis.cancel()
        const preset =
          PROPERTY_LANGUAGE_PRESETS.find((l) => l.code === langCode) ?? PROPERTY_LANGUAGE_PRESETS[0]
        const utter = new SpeechSynthesisUtterance(script)
        utter.lang = preset.speechLang
        utter.rate = 0.98
        utter.onstart = () => {
          setIsVoiceLoading(false)
          setIsGuidePlaying(true)
          setAudioAutoplayBlocked(false)
        }
        utter.onend = () => {
          setIsVoiceLoading(false)
          setIsGuidePlaying(false)
          scheduleAutoAdvanceOnMediaEnd()
        }
        utter.onerror = () => {
          setIsVoiceLoading(false)
          setIsGuidePlaying(false)
        }
        window.speechSynthesis.speak(utter)
      } catch {
        setIsVoiceLoading(false)
        setIsGuidePlaying(false)
      }
    },
    [scheduleAutoAdvanceOnMediaEnd, silenceAllVoiceChannels]
  )

  const activeAgentVideoUrl =
    (guideLanguage === 'en' && activeRoom?.realAgentVideoUrl) || activeGuideTrack?.videoUrl || null
  const isAgentSyncUsingNativeVideo = Boolean(
    guideMode === 'agent_sync' &&
      activeAgentVideoUrl &&
      !compareMode &&
      !isOverlayAudioActive &&
      agentVideoFailedKey !== activeGuideTrack?.trackKey
  )

  // Play or stop localized Guide Audio for view/room/mode/language changes.
  // Keyed on activeGuideTrackKey so panning across 3-10 clips during Overview Auto-Tour NEVER interrupts
  // the room's continuous 30s-60s overview video/audio — AND suppressed strictly when an overlay track
  // (Feature Deep-Dive or Buyer Lifestyle Match) owns the single voice channel.
  useEffect(() => {
    const track = activeGuideTrackRef.current
    const audioEl = guideAudioRef.current
    const vidEl = agentVideoRef.current

    // If a Feature Deep-Dive or Buyer Lifestyle audio track owns the voice channel, keep tour/room audio strictly silent!
    if (isOverlayAudioActive) {
      if (audioEl) {
        audioEl.pause()
      }
      if (vidEl) {
        vidEl.pause()
      }
      setIsGuidePlaying(false)
      return
    }

    const reqId = ++playbackTokenRef.current
    mediaStartedTrackKeyRef.current = null
    silenceAllVoiceChannels()
    setAudioAutoplayBlocked(false)
    const now = Date.now()
    lastSpokenViewTimeRef.current = now
    if (autoTourActiveRef.current) {
      overviewSpaceStartMsRef.current = now
      advancedSpaceEpochRef.current = null
      setOverviewElapsedSec(0)
      setOverviewClipIndex(0)
      setOverviewDurationSec(activeRoomTargetDurationSec)
    }

    if (audioEl) {
      audioEl.pause()
      audioEl.currentTime = 0
    }
    if (vidEl) {
      vidEl.pause()
      vidEl.currentTime = 0
    }

    if (guideMode === 'off' || !track) {
      setIsVoiceLoading(false)
      setIsGuidePlaying(false)
      setActiveAudioDurationSec(null)
      return
    }

    // Hold stage motion paused at frame 0 while the new language / room audio loads
    if (stageVideoRef.current) {
      stageVideoRef.current.pause()
      try {
        stageVideoRef.current.currentTime = 0
      } catch {
        // Ignore seek error before metadata loads
      }
    }
    setActiveAudioDurationSec(null)

    // Native lip-synced Agent Sync video drives its own audio; controlled imperatively (no raw HTML autoPlay)
    if (isAgentSyncUsingNativeVideo) {
      const vid = agentVideoRef.current
      if (vid) {
        setIsVoiceLoading(true)
        vid.setAttribute('data-track-key', track.trackKey)
        vid.muted = false
        if (Number.isFinite(vid.duration) && vid.duration >= 4) {
          setOverviewDurationSec(vid.duration)
          setActiveAudioDurationSec(vid.duration)
        }
        const playPromise = vid.play()
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              if (reqId !== playbackTokenRef.current || isOverlayAudioActiveRef.current) {
                vid.pause()
                return
              }
              silenceAllVoiceChannels('agentVideo')
              setIsGuidePlaying(true)
              setAudioAutoplayBlocked(false)
              if (vid.readyState >= 3 && Number.isFinite(vid.duration) && vid.duration >= 4) {
                setOverviewDurationSec(vid.duration)
                setActiveAudioDurationSec(vid.duration)
                setIsVoiceLoading(false)
              }
            })
            .catch((err: unknown) => {
              if (reqId !== playbackTokenRef.current || isOverlayAudioActiveRef.current) return
              const errName = err instanceof Error ? err.name : ''
              if (errName === 'AbortError') return
              setIsVoiceLoading(false)
              if (errName === 'NotAllowedError') {
                setIsGuidePlaying(false)
                setAudioAutoplayBlocked(true)
              } else {
                setAgentVideoFailedKey(track.trackKey)
              }
            })
        }
      }
      return
    }

    if (track.audioUrl && audioEl) {
      setIsVoiceLoading(true)
      audioEl.setAttribute('data-track-key', track.trackKey)
      audioEl.src = track.audioUrl
      const playPromise = audioEl.play()
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (reqId !== playbackTokenRef.current || isOverlayAudioActiveRef.current) {
              audioEl.pause()
              return
            }
            silenceAllVoiceChannels('guideAudio')
            setIsGuidePlaying(true)
            setAudioAutoplayBlocked(false)
            if (audioEl.readyState >= 3 && Number.isFinite(audioEl.duration) && audioEl.duration >= 4) {
              setOverviewDurationSec(audioEl.duration)
              setActiveAudioDurationSec(audioEl.duration)
              setIsVoiceLoading(false)
            }
          })
          .catch((err: unknown) => {
            if (reqId !== playbackTokenRef.current || isOverlayAudioActiveRef.current) return
            const errName = err instanceof Error ? err.name : ''
            if (errName === 'AbortError') return
            setIsVoiceLoading(false)
            if (errName === 'NotAllowedError') {
              // Browser blocked autoplay without gesture — show 1-tap play button instead of silent failure
              setIsGuidePlaying(false)
              setAudioAutoplayBlocked(true)
            } else {
              speakFallbackTranscript(track.script, guideLanguage, reqId)
            }
          })
      }
    } else if (track.script) {
      speakFallbackTranscript(track.script, guideLanguage, reqId)
    }

    return () => {
      stopSpeechSynthesis()
      if (audioEl) {
        audioEl.pause()
      }
      if (vidEl) {
        vidEl.pause()
      }
    }
  }, [
    guideMode,
    guideLanguage,
    activeGuideTrackKey,
    isAgentSyncUsingNativeVideo,
    isOverlayAudioActive,
    activeRoomTargetDurationSec,
    silenceAllVoiceChannels,
    stopSpeechSynthesis,
    speakFallbackTranscript,
  ])

  // Ambient Background Music playback + automatic voice ducking
  useEffect(() => {
    const musicEl = musicAudioRef.current
    if (!musicEl) return
    if (!activeMusicTrack?.audioUrl) {
      musicEl.pause()
      return
    }
    if (musicEl.getAttribute('data-track-id') !== activeMusicTrack.id) {
      musicEl.src = activeMusicTrack.audioUrl
      musicEl.setAttribute('data-track-id', activeMusicTrack.id)
    }
    musicEl.loop = true
    musicEl.volume = isGuidePlaying || isLifestyleAudioPlaying ? 0.12 : 0.34
    musicEl.play().catch(() => {})
  }, [activeMusicTrack, isGuidePlaying, isLifestyleAudioPlaying])

  const activeBuyerMatch = useMemo(
    () => lifestyleMatches.find((m) => m.id === buyerProfile) ?? lifestyleMatches[0],
    [lifestyleMatches, buyerProfile]
  )

  const stopLifestyleAudio = useCallback(() => {
    const el = lifestyleAudioRef.current
    if (el) {
      el.pause()
      el.currentTime = 0
    }
    setIsLifestyleAudioPlaying(false)
    setLifestyleNarrationOverlay(null)
  }, [])

  const playLifestyleAudio = useCallback(
    (match: LocalizedBuyerLifestyleMatch) => {
      const el = lifestyleAudioRef.current
      if (!el) return
      const reqId = ++playbackTokenRef.current
      silenceAllVoiceChannels('lifestyleAudio')
      setIsGuidePlaying(false)
      setLifestyleNarrationOverlay({ label: match.label, script: match.script })

      if (match.audioUrl) {
        setIsVoiceLoading(true)
        setActiveAudioDurationSec(null)
        if (stageVideoRef.current) {
          stageVideoRef.current.pause()
          try {
            stageVideoRef.current.currentTime = 0
          } catch {
            // Ignore seek before metadata
          }
        }
        el.src = match.audioUrl
        el.play()
          .then(() => {
            if (reqId !== playbackTokenRef.current) {
              el.pause()
              return
            }
            silenceAllVoiceChannels('lifestyleAudio')
            setIsLifestyleAudioPlaying(true)
            setAudioAutoplayBlocked(false)
            if (el.readyState >= 3) {
              setIsVoiceLoading(false)
            }
          })
          .catch((err: unknown) => {
            if (reqId !== playbackTokenRef.current) return
            const errName = err instanceof Error ? err.name : ''
            if (errName === 'AbortError') return
            setIsVoiceLoading(false)
            if (errName === 'NotAllowedError') {
              setIsLifestyleAudioPlaying(false)
              setAudioAutoplayBlocked(true)
            } else {
              speakFallbackTranscript(match.script, guideLanguage, reqId)
            }
          })
      } else {
        speakFallbackTranscript(match.script, guideLanguage, reqId)
      }
    },
    [guideLanguage, silenceAllVoiceChannels, speakFallbackTranscript]
  )

  const playHighlightChapter = useCallback(
    (highlight: PropertyRoomHighlight) => {
      // Clicking the already-playing highlight toggles pause cleanly without restarting room audio
      if (lifestyleNarrationOverlay?.highlightId === highlight.id && isLifestyleAudioPlaying) {
        lifestyleAudioRef.current?.pause()
        stopSpeechSynthesis()
        setIsLifestyleAudioPlaying(false)
        return
      }
      const reqId = ++playbackTokenRef.current
      setSmartIntroDismissed(true)
      setAutoTourActive(false)
      setPanTransition(null)
      silenceAllVoiceChannels('lifestyleAudio')
      setIsGuidePlaying(false)

      if (highlight.targetDirection && highlight.targetDirection !== direction) {
        setSlideDir(getRotationSign(direction, highlight.targetDirection))
        setDirection(highlight.targetDirection)
      }

      // Sync visual scene mode/addition/event/style/compare with the selected deep-dive highlight
      setQuickViewOriginal(false)
      if (highlight.targetAddition && highlight.targetAddition !== 'none') {
        setSelectedEvent('none')
        setSelectedAddition(highlight.targetAddition)
        setSceneMode('additions')
        setStyleExplicitlySelected(false)
        setCompareMode(false)
      } else if (highlight.targetEvent && highlight.targetEvent !== 'none') {
        setSelectedAddition('none')
        setSelectedEvent(highlight.targetEvent)
        setSceneMode('events')
        setStyleExplicitlySelected(false)
        setCompareMode(false)
      } else {
        setSelectedAddition('none')
        setSelectedEvent('none')
        setSceneMode('redesign')
        if (highlight.targetStyle) {
          setSelectedStyle(highlight.targetStyle)
          setStyleExplicitlySelected(true)
        } else {
          setStyleExplicitlySelected(false)
        }
        setCompareMode(Boolean(highlight.openCompare))
      }
      if (highlight.targetLighting) {
        setSelectedLighting(highlight.targetLighting)
      }

      const localizedTitle =
        highlight.titleByLanguage[guideLanguage] || highlight.titleByLanguage.en
      const localizedTrack =
        highlight.narrationByLanguage[guideLanguage] || highlight.narrationByLanguage.en

      setLifestyleNarrationOverlay({
        prefix: strings.dock.deepDiveLabel,
        label: localizedTitle,
        badge: highlight.badge,
        script: localizedTrack.script,
        highlightId: highlight.id,
      })

      const el = lifestyleAudioRef.current
      if (el && localizedTrack.audioUrl) {
        setIsVoiceLoading(true)
        setActiveAudioDurationSec(null)
        if (stageVideoRef.current) {
          stageVideoRef.current.pause()
          try {
            stageVideoRef.current.currentTime = 0
          } catch {
            // Ignore seek before metadata
          }
        }
        el.src = localizedTrack.audioUrl
        el.play()
          .then(() => {
            if (reqId !== playbackTokenRef.current) {
              el.pause()
              return
            }
            silenceAllVoiceChannels('lifestyleAudio')
            setIsLifestyleAudioPlaying(true)
            setAudioAutoplayBlocked(false)
            if (el.readyState >= 3) {
              setIsVoiceLoading(false)
            }
          })
          .catch((err: unknown) => {
            if (reqId !== playbackTokenRef.current) return
            const errName = err instanceof Error ? err.name : ''
            if (errName === 'AbortError') return
            setIsVoiceLoading(false)
            if (errName === 'NotAllowedError') {
              setIsLifestyleAudioPlaying(false)
              setAudioAutoplayBlocked(true)
            } else {
              speakFallbackTranscript(localizedTrack.script, guideLanguage, reqId)
            }
          })
      } else {
        speakFallbackTranscript(localizedTrack.script, guideLanguage, reqId)
      }
    },
    [
      lifestyleNarrationOverlay?.highlightId,
      isLifestyleAudioPlaying,
      stopSpeechSynthesis,
      silenceAllVoiceChannels,
      direction,
      guideLanguage,
      strings.dock.deepDiveLabel,
      speakFallbackTranscript,
    ]
  )

  const handleChangeLanguage = useCallback(
    (lang: PropertyLanguageCode) => {
      silenceAllVoiceChannels()
      stopLifestyleAudio()
      // Hold stage motion paused at frame 0 until the new language's audio finishes loading
      if (stageVideoRef.current) {
        stageVideoRef.current.pause()
        try {
          stageVideoRef.current.currentTime = 0
        } catch {
          // Ignore seek before metadata
        }
      }
      setIsVoiceLoading(guideMode !== 'off')
      setIsGuidePlaying(false)
      setActiveAudioDurationSec(null)
      setGuideLanguage(lang)
      setDisplayUnit(DEFAULT_UNIT_BY_LANGUAGE[lang])
      setLangMenuOpen(false)
      if (autoTourActiveRef.current) {
        clearOverviewTimers()
        setPanTransition(null)
        const now = Date.now()
        overviewSpaceStartMsRef.current = now
        advancedSpaceEpochRef.current = null
        setOverviewElapsedSec(0)
        setOverviewClipIndex(0)
        setOverviewDurationSec(activeRoomTargetDurationSec)
        setDirection(activeRoom?.anchorDirection ?? 'N')
      }
    },
    [
      guideMode,
      silenceAllVoiceChannels,
      stopLifestyleAudio,
      clearOverviewTimers,
      activeRoom?.anchorDirection,
      activeRoomTargetDurationSec,
    ]
  )

  const startSmartIntro = useCallback(() => {
    silenceAllVoiceChannels()
    stopLifestyleAudio()
    clearOverviewTimers()
    setPanTransition(null)
    setSmartIntroDismissed(true)
    setQuickViewOriginal(false)
    setSelectedEvent('none')
    setSelectedAddition('none')
    setSceneMode('redesign')
    setStyleExplicitlySelected(false)
    setCaptionsEnabled(true)
    setGuideMode('agent_sync')
    const aerialOrFirst =
      sortedRooms.find((r) => /aerial|arrival|great/i.test(r.name)) ?? sortedRooms[0]
    const now = Date.now()
    overviewSpaceStartMsRef.current = now
    lastSpokenViewTimeRef.current = now
    advancedSpaceEpochRef.current = null
    setOverviewElapsedSec(0)
    setOverviewClipIndex(0)
    setOverviewDurationSec(
      aerialOrFirst?.overviewTargetDurationSec ?? OVERVIEW_DEFAULT_DURATION_SEC
    )
    setAutoTourActive(true)
    if (aerialOrFirst) {
      setActiveRoomId(aerialOrFirst.id)
      setDirection(aerialOrFirst.anchorDirection ?? 'N')
    }
  }, [sortedRooms, silenceAllVoiceChannels, stopLifestyleAudio, clearOverviewTimers])

  const applyLifestyleRecommendation = useCallback(
    (profileId: BuyerLifestyleProfile) => {
      setPanTransition(null)
      setSmartIntroDismissed(true)
      setQuickViewOriginal(false)
      setBuyerProfile(profileId)
      const match = lifestyleMatches.find((m) => m.id === profileId)
      if (!match) return
      if (profileId === 'explorer') {
        stopLifestyleAudio()
        setAutoTourActive(false)
        setSelectedEvent('none')
        setSelectedAddition('none')
        setSceneMode('redesign')
        return
      }
      setAutoTourActive(false)
      const targetRoom =
        sortedRooms.find((r) => match.targetRoomMatch.test(r.name)) ?? sortedRooms[0]
      if (targetRoom) {
        setActiveRoomId(targetRoom.id)
        setDirection(targetRoom.anchorDirection ?? 'N')
      }
      setSlideDir(0)
      setSelectedEvent(match.targetEvent ?? 'none')
      setSelectedAddition(match.targetAddition ?? 'none')
      if (match.targetAddition && match.targetAddition !== 'none') {
        setSceneMode('additions')
      } else if (match.targetEvent && match.targetEvent !== 'none') {
        setSceneMode('events')
      } else {
        setSceneMode('redesign')
      }
      if (match.targetStyle) setSelectedStyle(match.targetStyle)
      if (match.targetLighting) setSelectedLighting(match.targetLighting)
      playLifestyleAudio(match)
    },
    [lifestyleMatches, sortedRooms, stopLifestyleAudio, playLifestyleAudio]
  )

  const handleSelectStyle = useCallback(
    (styleId: PropertyStyleId) => {
      stopLifestyleAudio()
      clearOverviewTimers()
      setSmartIntroDismissed(true)
      setAutoTourActive(false)
      setPanTransition(null)
      setSlideDir(0)
      setQuickViewOriginal(false)
      setSelectedEvent('none')
      setSelectedAddition('none')
      setSceneMode(styleId === 'as_is' ? 'original' : 'redesign')
      setStyleExplicitlySelected(styleId !== 'as_is')
      setSelectedStyle(styleId)

      if (styleId !== 'as_is') {
        const match = findBestVariantLocation({
          rooms: sortedRooms,
          currentRoomId: activeRoom?.id,
          currentDirection: direction,
          predicate: (v) =>
            v.style === styleId &&
            (v.event ?? 'none') === 'none' &&
            (v.addition ?? 'none') === 'none',
        })
        if (match) {
          if (match.room.id !== activeRoom?.id) setActiveRoomId(match.room.id)
          if (match.direction !== direction || match.room.id !== activeRoom?.id) {
            setDirection(match.direction)
          }
        }
      }
    },
    [stopLifestyleAudio, clearOverviewTimers, sortedRooms, activeRoom?.id, direction]
  )

  const handleSelectEvent = useCallback(
    (eventId: PropertyEventId) => {
      stopLifestyleAudio()
      clearOverviewTimers()
      setSmartIntroDismissed(true)
      setAutoTourActive(false)
      setPanTransition(null)
      setSlideDir(0)
      setQuickViewOriginal(false)
      setSelectedAddition('none')
      setStyleExplicitlySelected(false)
      setSceneMode(eventId === 'none' ? 'redesign' : 'events')
      setSelectedEvent(eventId)

      if (eventId !== 'none') {
        const match = findBestVariantLocation({
          rooms: sortedRooms,
          currentRoomId: activeRoom?.id,
          currentDirection: direction,
          predicate: (v) => v.event === eventId,
        })
        if (match) {
          if (match.room.id !== activeRoom?.id) setActiveRoomId(match.room.id)
          if (match.direction !== direction || match.room.id !== activeRoom?.id) {
            setDirection(match.direction)
          }
          const matchedVariant = match.room.perspectives?.[match.direction]?.variants?.find(
            (v) => v.event === eventId
          )
          if (matchedVariant?.lighting) {
            setSelectedLighting(matchedVariant.lighting)
          }
        }
      }
    },
    [stopLifestyleAudio, clearOverviewTimers, sortedRooms, activeRoom?.id, direction]
  )

  const handleSelectAddition = useCallback(
    (additionId: PropertyAdditionId) => {
      stopLifestyleAudio()
      clearOverviewTimers()
      setSmartIntroDismissed(true)
      setAutoTourActive(false)
      setPanTransition(null)
      setSlideDir(0)
      setQuickViewOriginal(false)
      setSelectedEvent('none')
      setStyleExplicitlySelected(false)
      setSceneMode(additionId === 'none' ? 'redesign' : 'additions')
      setSelectedAddition(additionId)

      if (additionId !== 'none') {
        const match = findBestVariantLocation({
          rooms: sortedRooms,
          currentRoomId: activeRoom?.id,
          currentDirection: direction,
          predicate: (v) => v.addition === additionId,
        })
        if (match) {
          if (match.room.id !== activeRoom?.id) setActiveRoomId(match.room.id)
          if (match.direction !== direction || match.room.id !== activeRoom?.id) {
            setDirection(match.direction)
          }
          const matchedVariant = match.room.perspectives?.[match.direction]?.variants?.find(
            (v) => v.addition === additionId
          )
          if (matchedVariant?.lighting) {
            setSelectedLighting(matchedVariant.lighting)
          }
        }
      }
    },
    [stopLifestyleAudio, clearOverviewTimers, sortedRooms, activeRoom?.id, direction]
  )

  const handleSelectLighting = useCallback(
    (lightingId: PropertyLightingId) => {
      clearOverviewTimers()
      setSmartIntroDismissed(true)
      setAutoTourActive(false)
      setPanTransition(null)
      setSlideDir(0)
      setQuickViewOriginal(false)
      setSelectedLighting(lightingId)

      // Prefer a matching lighting plate/video in the current room first, or jump cleanly if needed
      const match = findBestVariantLocation({
        rooms: sortedRooms,
        currentRoomId: activeRoom?.id,
        currentDirection: direction,
        predicate: (v) =>
          v.lighting === lightingId &&
          (selectedEvent === 'none' || v.event === selectedEvent) &&
          (selectedAddition === 'none' || v.addition === selectedAddition),
      })
      if (match && match.room.id === activeRoom?.id && match.direction !== direction) {
        setDirection(match.direction)
      }
    },
    [
      clearOverviewTimers,
      sortedRooms,
      activeRoom?.id,
      direction,
      selectedEvent,
      selectedAddition,
    ]
  )

  const handleSelectSceneMode = useCallback(
    (nextMode: SceneVisualMode) => {
      stopLifestyleAudio()
      clearOverviewTimers()
      setSmartIntroDismissed(true)
      setAutoTourActive(false)
      setPanTransition(null)
      setSceneMode(nextMode)
      if (nextMode === 'original') {
        setQuickViewOriginal(false)
        setSelectedEvent('none')
        setSelectedAddition('none')
        setStyleExplicitlySelected(false)
        setSelectedStyle('as_is')
      } else if (nextMode === 'redesign') {
        setQuickViewOriginal(false)
        setSelectedEvent('none')
        setSelectedAddition('none')
        setStyleExplicitlySelected(false)
        if (selectedStyle === 'as_is') {
          setSelectedStyle(pickInitialStyle(activeRoom, tour.availableStyles || []))
        }
      } else if (nextMode === 'events') {
        const roomEventVariant = activeRoom?.perspectives?.[activeRoom.anchorDirection ?? 'N']?.variants?.find(
          (v) => v.event && v.event !== 'none'
        )
        const targetEvent =
          selectedEvent !== 'none'
            ? selectedEvent
            : roomEventVariant?.event ?? availableEventPresets.find((e) => e.id !== 'none')?.id ?? 'none'
        if (targetEvent !== 'none') {
          handleSelectEvent(targetEvent)
        }
      } else if (nextMode === 'additions') {
        const roomAddVariant = activeRoom?.perspectives?.[activeRoom.anchorDirection ?? 'N']?.variants?.find(
          (v) => v.addition && v.addition !== 'none'
        )
        const targetAddition =
          selectedAddition !== 'none'
            ? selectedAddition
            : roomAddVariant?.addition ??
              availableAdditionPresets.find((a) => a.id !== 'none')?.id ??
              'none'
        if (targetAddition !== 'none') {
          handleSelectAddition(targetAddition)
        }
      }
    },
    [
      stopLifestyleAudio,
      clearOverviewTimers,
      selectedStyle,
      selectedEvent,
      selectedAddition,
      activeRoom,
      tour.availableStyles,
      availableEventPresets,
      availableAdditionPresets,
      handleSelectEvent,
      handleSelectAddition,
    ]
  )

  const handleResetView = useCallback(() => {
    stopLifestyleAudio()
    setAutoTourActive(false)
    setCompareMode(false)
    setQuickViewOriginal(false)
    setPanTransition(null)
    setSelectedEvent('none')
    setSelectedAddition('none')
    setBuyerProfile('explorer')
    setSceneMode('redesign')
    setStyleExplicitlySelected(false)
    setSelectedStyle(pickInitialStyle(activeRoom, tour.availableStyles || []))
    setSelectedLighting(availableLightingPresets[0]?.id ?? 'daylight')
    setDirection(activeRoom?.anchorDirection ?? 'N')
  }, [stopLifestyleAudio, activeRoom, tour.availableStyles, availableLightingPresets])

  // Synchronized 30s-60s Multi-Clip Overview Auto-Tour: sequences 3-10 room-panning clips 1:1
  // with each space's detailed overview video/narration, then auto-advances smoothly to the next space.
  useEffect(() => {
    if (!autoTourActive || compareMode) {
      clearOverviewTimers()
      return
    }

    const syncTick = () => {
      // When voice/agent audio is active, NEVER advance overview clips or progress while audio is
      // still loading/buffering (e.g. after switching languages) or paused by the user!
      if (guideMode !== 'off' && (isVoiceLoading || !isGuidePlayingRef.current)) {
        return
      }
      if (guideMode === 'off' && isSilentMotionPaused) {
        return
      }

      let elapsedSec = (Date.now() - overviewSpaceStartMsRef.current) / 1000
      let durationSec = activeRoomTargetDurationSec
      let mediaDrivingClock = false

      const vid = agentVideoRef.current
      const aud = guideAudioRef.current
      const vidMatchesTrack =
        Boolean(activeGuideTrackKey) &&
        vid?.getAttribute('data-track-key') === activeGuideTrackKey
      const audMatchesTrack =
        Boolean(activeGuideTrackKey) &&
        aud?.getAttribute('data-track-key') === activeGuideTrackKey

      if (
        isAgentSyncUsingNativeVideo &&
        vid &&
        vidMatchesTrack &&
        vid.readyState >= 2 &&
        !vid.paused &&
        !vid.ended &&
        Number.isFinite(vid.duration) &&
        vid.duration >= 4 &&
        Number.isFinite(vid.currentTime) &&
        vid.currentTime > 0
      ) {
        elapsedSec = vid.currentTime
        durationSec = vid.duration
        mediaDrivingClock = true
      } else if (
        guideMode !== 'off' &&
        !isAgentSyncUsingNativeVideo &&
        aud &&
        audMatchesTrack &&
        aud.readyState >= 2 &&
        !aud.paused &&
        !aud.ended &&
        Number.isFinite(aud.duration) &&
        aud.duration >= 4 &&
        Number.isFinite(aud.currentTime) &&
        aud.currentTime > 0
      ) {
        elapsedSec = aud.currentTime
        durationSec = aud.duration
        mediaDrivingClock = true
      } else if (guideMode !== 'off') {
        // Active voice/agent track hasn't loaded metadata & advanced past 0.0s yet — hold cleanly at clip 0
        return
      } else if (overviewDurationSec >= 4) {
        durationSec = overviewDurationSec
      }

      const clipState = computeOverviewClipState({
        elapsedSec,
        durationSec,
        clips: activeRoomOverviewClips,
        fallbackDirection: activeRoom?.anchorDirection ?? 'N',
      })

      setOverviewElapsedSec(Math.min(elapsedSec, clipState.safeDurationSec))
      setOverviewClipIndex(clipState.clipIndex)
      if (Math.abs(clipState.safeDurationSec - overviewDurationSec) > 0.25) {
        setOverviewDurationSec(clipState.safeDurationSec)
      }

      // Advance to the next space when overview reaches 100% (media onEnded also triggers immediately when media finishes)
      if (clipState.shouldAdvanceSpace && !mediaDrivingClock) {
        if (sortedRooms.length > 1) {
          advanceToNextOverviewSpace()
        } else {
          overviewSpaceStartMsRef.current = Date.now()
          setOverviewElapsedSec(0)
          setOverviewClipIndex(0)
          setPanTransition(null)
          setSlideDir(0)
          setDirection(activeRoom?.anchorDirection ?? 'N')
        }
        return
      }

      const currentDir = overviewDirectionRef.current
      if (clipState.direction !== currentDir) {
        setPanTransition(null)
        // Use gentle crossfade (slideDir=0) during Auto-Play so clips never jump sideways
        setSlideDir(0)
        setDirection(clipState.direction)
      }
    }

    syncTick()
    const timer = setInterval(syncTick, 200)
    return () => {
      clearInterval(timer)
      clearOverviewTimers()
    }
  }, [
    autoTourActive,
    compareMode,
    sortedRooms.length,
    activeRoom,
    activeRoomOverviewClips,
    activeRoomTargetDurationSec,
    activeGuideTrackKey,
    isAgentSyncUsingNativeVideo,
    guideMode,
    isVoiceLoading,
    isSilentMotionPaused,
    overviewDurationSec,
    advanceToNextOverviewSpace,
    clearOverviewTimers,
  ])

  const toggleGuidePlayPause = useCallback(() => {
    // If an overlay (Feature Deep-Dive or Buyer Lifestyle Match) is active, toggle it in sync with stage video
    if (lifestyleNarrationOverlay) {
      const overlayEl = lifestyleAudioRef.current
      if (isLifestyleAudioPlaying) {
        overlayEl?.pause()
        stageVideoRef.current?.pause()
        stopSpeechSynthesis()
        setIsVoiceLoading(false)
        setIsLifestyleAudioPlaying(false)
      } else if (overlayEl && overlayEl.src) {
        const shouldResetStage = overlayEl.ended || overlayEl.currentTime === 0
        if (overlayEl.ended) {
          overlayEl.currentTime = 0
        }
        if (shouldResetStage && stageVideoRef.current) {
          try {
            stageVideoRef.current.currentTime = 0
          } catch {
            // Ignore seek before metadata
          }
        }
        silenceAllVoiceChannels('lifestyleAudio')
        overlayEl
          .play()
          .then(() => {
            silenceAllVoiceChannels('lifestyleAudio')
            setIsLifestyleAudioPlaying(true)
            setIsVoiceLoading(false)
            setAudioAutoplayBlocked(false)
          })
          .catch(() => {
            setIsVoiceLoading(false)
          })
      } else if (lifestyleNarrationOverlay.highlightId) {
        const activeHighlight = activeRoom?.highlights?.find(
          (h) => h.id === lifestyleNarrationOverlay.highlightId
        )
        if (activeHighlight) playHighlightChapter(activeHighlight)
      } else if (activeBuyerMatch) {
        playLifestyleAudio(activeBuyerMatch)
      }
      return
    }

    if (guideMode === 'off') {
      stopLifestyleAudio()
      setIsSilentMotionPaused(false)
      setGuideMode('narration')
      setCaptionsEnabled(true)
      return
    }
    if (isAgentSyncUsingNativeVideo && agentVideoRef.current) {
      const vid = agentVideoRef.current
      if (vid.paused) {
        const shouldResetStage = vid.ended || vid.currentTime === 0
        if (vid.ended) {
          vid.currentTime = 0
        }
        if (shouldResetStage && stageVideoRef.current) {
          try {
            stageVideoRef.current.currentTime = 0
          } catch {
            // Ignore seek before metadata
          }
        }
        stopLifestyleAudio()
        silenceAllVoiceChannels('agentVideo')
        vid.muted = false
        vid
          .play()
          .then(() => {
            silenceAllVoiceChannels('agentVideo')
            setIsGuidePlaying(true)
            setIsVoiceLoading(false)
            setAudioAutoplayBlocked(false)
          })
          .catch((err: unknown) => {
            const errName = err instanceof Error ? err.name : ''
            if (errName === 'AbortError') return
            setIsVoiceLoading(false)
            if (activeGuideTrack) {
              setAgentVideoFailedKey(activeGuideTrack.trackKey)
            }
          })
      } else {
        vid.pause()
        stageVideoRef.current?.pause()
        setIsVoiceLoading(false)
        setIsGuidePlaying(false)
      }
      return
    }
    const audioEl = guideAudioRef.current
    if (isGuidePlaying) {
      audioEl?.pause()
      stageVideoRef.current?.pause()
      stopSpeechSynthesis()
      setIsVoiceLoading(false)
      setIsGuidePlaying(false)
    } else if (activeGuideTrack?.audioUrl && audioEl) {
      stopLifestyleAudio()
      silenceAllVoiceChannels('guideAudio')
      if (audioEl.src !== activeGuideTrack.audioUrl) {
        audioEl.src = activeGuideTrack.audioUrl
      }
      const shouldResetStage = audioEl.ended || audioEl.currentTime === 0
      if (audioEl.ended) {
        audioEl.currentTime = 0
      }
      if (shouldResetStage && stageVideoRef.current) {
        try {
          stageVideoRef.current.currentTime = 0
        } catch {
          // Ignore seek before metadata
        }
      }
      setIsVoiceLoading(audioEl.readyState < 3)
      audioEl
        .play()
        .then(() => {
          silenceAllVoiceChannels('guideAudio')
          setIsGuidePlaying(true)
          setIsVoiceLoading(false)
          setAudioAutoplayBlocked(false)
        })
        .catch((err: unknown) => {
          const errName = err instanceof Error ? err.name : ''
          if (errName === 'AbortError') return
          setIsVoiceLoading(false)
          if (activeGuideTrack?.script) {
            speakFallbackTranscript(activeGuideTrack.script, guideLanguage)
          }
        })
    } else if (activeGuideTrack?.script) {
      speakFallbackTranscript(activeGuideTrack.script, guideLanguage)
    }
  }, [
    lifestyleNarrationOverlay,
    isLifestyleAudioPlaying,
    activeRoom?.highlights,
    activeBuyerMatch,
    playHighlightChapter,
    playLifestyleAudio,
    guideMode,
    isAgentSyncUsingNativeVideo,
    isGuidePlaying,
    activeGuideTrack,
    guideLanguage,
    stopLifestyleAudio,
    silenceAllVoiceChannels,
    stopSpeechSynthesis,
    speakFallbackTranscript,
  ])

  const openMenuAtSection = useCallback(
    (section: StructuredMenuSection) => {
      setSmartIntroDismissed(true)
      setLangMenuOpen(false)
      if (menuOpen && menuSection === section) {
        setMenuOpen(false)
      } else {
        setMenuSection(section)
        setMenuOpen(true)
      }
    },
    [menuOpen, menuSection]
  )

  const canCompare360 = Boolean(
    view360Active &&
      room360Resolved.asIsPanoramaUrl &&
      room360Resolved.panoramaUrl &&
      room360Resolved.asIsPanoramaUrl !== room360Resolved.panoramaUrl
  )
  const canCompare2D = Boolean(
    activePerspective?.originalImageUrl &&
      !resolved.isOriginal &&
      resolved.imageUrl &&
      activePerspective.originalImageUrl !== resolved.imageUrl
  )
  const canCompare = view360Active ? canCompare360 : canCompare2D

  useEffect(() => {
    if (!canCompare && compareMode) {
      setCompareMode(false)
    }
  }, [canCompare, compareMode])

  const handleSelect360DecorLayer = useCallback(
    (layer: (typeof room360Resolved.allLayers)[number]) => {
      setSmartIntroDismissed(true)
      setActiveDecor360LayerId(layer.id)
      setActive360LivingExpId(null)
      setSelectedStyle(layer.style)
      setSelectedLighting(layer.lighting)
      setSelectedEvent('none')
      setSelectedAddition('none')
      setQuickViewOriginal(layer.tier === 'as_is' || layer.style === 'as_is')
      setSceneMode(layer.tier === 'as_is' || layer.style === 'as_is' ? 'original' : 'redesign')
      setStyleExplicitlySelected(layer.tier !== 'as_is' && layer.style !== 'as_is')
      if (layer.tier === 'as_is' || layer.style === 'as_is') {
        setCompareMode(false)
      }
    },
    []
  )

  // Clear active 360° living-experience vignette whenever switching rooms
  useEffect(() => {
    setActive360LivingExpId(null)
  }, [activeRoomId])

  const activeRoom360LivingExperiences = useMemo(
    () => (activeRoom?.room360?.livingExperiences ?? []).filter((e) => Boolean(e?.videoUrl)),
    [activeRoom]
  )
  const active360LivingExp = useMemo(
    () => activeRoom360LivingExperiences.find((e) => e.id === active360LivingExpId) ?? null,
    [activeRoom360LivingExperiences, active360LivingExpId]
  )

  const completePortalRoomJump = useCallback(
    (targetRoomId: string, entryYawDeg: number) => {
      const target = sortedRooms.find((r) => r.id === targetRoomId)
      if (!target) return
      setPortalTransition(null)
      setActiveRoomId(target.id)
      setDirection(target.anchorDirection ?? 'N')
      setRoom360EntryYawDeg(entryYawDeg)
      setActiveDecor360LayerId(null)
      setCompareMode(false)
      setSelectedStyle(pickInitialStyle(target, tour.availableStyles || [], complianceMode))
    },
    [sortedRooms, tour.availableStyles, complianceMode]
  )

  const handle360HotspotSelect = useCallback(
    (hotspot: PropertyRoom360Hotspot) => {
      setSmartIntroDismissed(true)
      setAutoTourActive(false)
      if (hotspot.type === 'portal' && hotspot.targetRoomId) {
        const entryYaw = hotspot.targetEntryYawDeg ?? 0
        if (hotspot.transitionVideoUrl && preferMotion && !isStillsAudioOnly) {
          setPortalTransition({
            videoUrl: hotspot.transitionVideoUrl,
            targetRoomId: hotspot.targetRoomId,
            targetEntryYawDeg: entryYaw,
            label: hotspot.label,
          })
          return
        }
        completePortalRoomJump(hotspot.targetRoomId, entryYaw)
        return
      }
      if (hotspot.type === 'feature' && hotspot.highlightId && activeRoom?.highlights) {
        const match = activeRoom.highlights.find((h) => h.id === hotspot.highlightId)
        if (match) {
          playHighlightChapter(match)
        }
      }
    },
    [
      preferMotion,
      isStillsAudioOnly,
      completePortalRoomJump,
      activeRoom?.highlights,
      playHighlightChapter,
    ]
  )

  const brandColor = tour.branding?.primaryColor?.trim() || '#06b6d4'
  const hideSceneFlowBranding = Boolean(tour.branding?.hideSceneFlowBranding)
  const effectiveIsOriginal = view360Active ? room360Resolved.isOriginal : resolved.isOriginal
  const effectiveIsVirtuallyModified = view360Active
    ? room360Resolved.isVirtuallyModified
    : resolved.isVirtuallyModified
  const disclosureText =
    view360Active && room360Resolved.activeLayer
      ? localize360DisclosureLabel(room360Resolved.activeLayer, guideLanguage)
      : guideLanguage === 'en'
        ? tour.branding?.disclosureText?.trim() || 'Virtually Staged · Concept Visualization'
        : strings.disclosure.modalTitle
  const ctaLabel =
    guideLanguage === 'en'
      ? tour.branding?.ctaLabel?.trim() || strings.lead.inquiryOptions.schedule_showing.label
      : strings.lead.inquiryOptions.schedule_showing.label

  const activeStylePreset = useMemo(
    () => PROPERTY_STYLE_PRESETS.find((s) => s.id === selectedStyle) ?? PROPERTY_STYLE_PRESETS[0],
    [selectedStyle]
  )

  const navigateToDirection = useCallback(
    (next: CompassDirection) => {
      setSmartIntroDismissed(true)
      setAutoTourActive(false)
      setStyleExplicitlySelected(false)
      stopLifestyleAudio()
      if (
        preferMotion &&
        !compareMode &&
        !quickViewOriginal &&
        next === getNextClockwiseDirection(direction) &&
        activePerspective?.transitionToNextVideoUrl
      ) {
        setPanTransition({
          videoUrl: activePerspective.transitionToNextVideoUrl,
          fromDirection: direction,
          targetDirection: next,
        })
        return
      }
      setPanTransition(null)
      setDirection((prev) => {
        if (prev === next) return prev
        setSlideDir(getRotationSign(prev, next))
        return next
      })
    },
    [
      stopLifestyleAudio,
      preferMotion,
      compareMode,
      quickViewOriginal,
      direction,
      activePerspective?.transitionToNextVideoUrl,
    ]
  )

  const rotateClockwise = useCallback(() => {
    setSmartIntroDismissed(true)
    setAutoTourActive(false)
    setStyleExplicitlySelected(false)
    stopLifestyleAudio()
    const next = getNextClockwiseDirection(direction)
    if (
      preferMotion &&
      !compareMode &&
      !quickViewOriginal &&
      activePerspective?.transitionToNextVideoUrl
    ) {
      setPanTransition({
        videoUrl: activePerspective.transitionToNextVideoUrl,
        fromDirection: direction,
        targetDirection: next,
      })
      return
    }
    setPanTransition(null)
    setSlideDir(1)
    setDirection(next)
  }, [
    stopLifestyleAudio,
    preferMotion,
    compareMode,
    quickViewOriginal,
    direction,
    activePerspective?.transitionToNextVideoUrl,
  ])

  const rotateCounterClockwise = useCallback(() => {
    setSmartIntroDismissed(true)
    setAutoTourActive(false)
    setStyleExplicitlySelected(false)
    stopLifestyleAudio()
    setPanTransition(null)
    setDirection((prev) => {
      setSlideDir(-1)
      return getPrevClockwiseDirection(prev)
    })
  }, [stopLifestyleAudio])

  const handleSelectRoom = useCallback(
    (room: PropertyRoom) => {
      setSmartIntroDismissed(true)
      clearOverviewTimers()
      setPanTransition(null)
      stopLifestyleAudio()
      setSlideDir(0)
      // Reset room-specific visual overrides (Events, Additions, Original) so the newly chosen
      // space NEVER inherits a stale event/addition label or mismatched narration from another room!
      const nextAnchor = room.anchorDirection ?? 'N'
      const nextDefaultLighting =
        room.perspectives?.[nextAnchor]?.variants?.[0]?.lighting ?? 'daylight'
      setQuickViewOriginal(false)
      setSelectedEvent('none')
      setSelectedAddition('none')
      setSceneMode('redesign')
      setStyleExplicitlySelected(false)
      setSelectedStyle(pickInitialStyle(room, tour.availableStyles || []))
      setSelectedLighting(nextDefaultLighting)
      setActiveRoomId(room.id)
      setDirection(nextAnchor)
      if (autoTourActiveRef.current) {
        const now = Date.now()
        overviewSpaceStartMsRef.current = now
        advancedSpaceEpochRef.current = null
        setOverviewElapsedSec(0)
        setOverviewClipIndex(0)
        setOverviewDurationSec(room.overviewTargetDurationSec ?? OVERVIEW_DEFAULT_DURATION_SEC)
      }
    },
    [clearOverviewTimers, stopLifestyleAudio, tour.availableStyles]
  )

  const toggleAutoAdvance = useCallback(() => {
    setSmartIntroDismissed(true)
    if (autoTourActiveRef.current) {
      clearOverviewTimers()
      setAutoTourActive(false)
      return
    }
    stopLifestyleAudio()
    clearOverviewTimers()
    setPanTransition(null)
    setQuickViewOriginal(false)
    setSelectedEvent('none')
    setSelectedAddition('none')
    setSceneMode('redesign')
    setStyleExplicitlySelected(false)
    if (activeRoom) {
      setSelectedStyle(pickInitialStyle(activeRoom, tour.availableStyles || []))
    }
    const now = Date.now()
    overviewSpaceStartMsRef.current = now
    advancedSpaceEpochRef.current = null
    setOverviewElapsedSec(0)
    setOverviewClipIndex(0)
    setOverviewDurationSec(activeRoomTargetDurationSec)
    setDirection(activeRoom?.anchorDirection ?? 'N')
    setAutoTourActive(true)
    if (guideMode === 'off') {
      setIsSilentMotionPaused(false)
      setGuideMode('narration')
      setCaptionsEnabled(true)
    } else if (!isGuidePlaying && !isVoiceLoading) {
      toggleGuidePlayPause()
    }
  }, [
    clearOverviewTimers,
    stopLifestyleAudio,
    activeRoom,
    tour.availableStyles,
    activeRoomTargetDurationSec,
    guideMode,
    isGuidePlaying,
    isVoiceLoading,
    toggleGuidePlayPause,
  ])

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (leadDrawerOpen) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        rotateClockwise()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        rotateCounterClockwise()
      } else if (e.key === 'Escape') {
        if (langMenuOpen) setLangMenuOpen(false)
        else if (menuOpen) setMenuOpen(false)
        else if (compareMode) setCompareMode(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [rotateClockwise, rotateCounterClockwise, leadDrawerOpen, compareMode, menuOpen, langMenuOpen])

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen()
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen()
      }
    } catch {
      // Ignore fullscreen restrictions in sandboxed iframes
    }
  }, [])

  // Compare slider pointer handling
  const updateSplitFromClientX = useCallback((clientX: number) => {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    const pct = ((clientX - rect.left) / rect.width) * 100
    setSplitPercent(Math.max(4, Math.min(96, pct)))
  }, [])

  const handleSplitPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!compareMode) return
      e.currentTarget.setPointerCapture(e.pointerId)
      setIsDraggingSplit(true)
      updateSplitFromClientX(e.clientX)
    },
    [compareMode, updateSplitFromClientX]
  )

  const handleSplitPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!compareMode || !isDraggingSplit) return
      updateSplitFromClientX(e.clientX)
    },
    [compareMode, isDraggingSplit, updateSplitFromClientX]
  )

  const handleSplitPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    setIsDraggingSplit(false)
  }, [])

  // Touch swipe left/right on stage
  const handleStageTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (compareMode || e.touches.length !== 1) return
      touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    },
    [compareMode]
  )

  const handleStageTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (compareMode || !touchStartRef.current || e.changedTouches.length !== 1) return
      const dx = e.changedTouches[0].clientX - touchStartRef.current.x
      const dy = e.changedTouches[0].clientY - touchStartRef.current.y
      touchStartRef.current = null
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0) {
          rotateClockwise()
        } else {
          rotateCounterClockwise()
        }
      }
    },
    [compareMode, rotateClockwise, rotateCounterClockwise]
  )

  const activeSceneSummary = useMemo(() => {
    if (quickViewOriginal || (selectedStyle === 'as_is' && selectedEvent === 'none' && selectedAddition === 'none')) {
      return strings.sceneModes.original.shortLabel
    }
    if (selectedAddition !== 'none') {
      return strings.additions[selectedAddition]?.shortLabel || selectedAddition
    }
    if (selectedEvent !== 'none') {
      return strings.events[selectedEvent]?.shortLabel || selectedEvent
    }
    return strings.styles[selectedStyle]?.shortLabel || activeStylePreset.shortLabel
  }, [
    quickViewOriginal,
    selectedStyle,
    selectedEvent,
    selectedAddition,
    strings,
    activeStylePreset.shortLabel,
  ])

  const activeRoomDisplayName = activeRoom ? getLocalizedRoomName(activeRoom) : ''
  const activePerspectiveDisplayLabel = getLocalizedPerspectiveLabel(activeRoom, direction)

  const buyerContextSummary = [
    activeRoomDisplayName
      ? `${activeRoomDisplayName} (${strings.compassFull[direction]})`
      : null,
    activeSceneSummary,
    buyerProfile !== 'explorer' && activeBuyerMatch ? activeBuyerMatch.label : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!buyerName.trim() || !buyerEmail.trim()) {
      setLeadError(strings.lead.requiredError)
      return
    }
    setLeadSubmitting(true)
    setLeadError(null)
    try {
      const res = await fetch(`/api/tour/${encodeURIComponent(tour.slug)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buyerName: buyerName.trim(),
          buyerEmail: buyerEmail.trim(),
          buyerPhone: buyerPhone.trim() || undefined,
          inquiryType,
          selectedRoomName: activeRoom?.name || undefined,
          selectedStyle: activeSceneSummary,
          message:
            [buyerContextSummary, buyerMessage.trim()].filter(Boolean).join('\n\n') || undefined,
          website: '',
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit inquiry. Please try again.')
      }
      setLeadSuccessMsg(
        data.message || 'Your inquiry has been sent directly to the listing specialist.'
      )
    } catch (err) {
      setLeadError(err instanceof Error ? err.message : 'Unable to send inquiry.')
    } finally {
      setLeadSubmitting(false)
    }
  }

  const resetLeadForm = () => {
    setLeadSuccessMsg(null)
    setLeadError(null)
    setBuyerMessage('')
  }

  const buildDeepShareUrl = useCallback(() => {
    const baseOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://sceneflowai.studio'
    const url = new URL(`/tour/${encodeURIComponent(tour.slug || 'demo')}`, baseOrigin)
    if (guideLanguage && guideLanguage !== 'en') {
      url.searchParams.set('lang', guideLanguage)
    }
    if (activeRoom?.id) {
      url.searchParams.set('room', activeRoom.id)
    }
    return url.toString()
  }, [tour.slug, guideLanguage, activeRoom?.id])

  const handleCopyShareLink = useCallback(async () => {
    const shareUrl = buildDeepShareUrl()
    try {
      await navigator.clipboard.writeText(shareUrl)
      setShareCopied(true)
      setTimeout(() => setShareCopied(false), 2000)
    } catch {
      // Fallback ignored in non-secure contexts
    }
  }, [buildDeepShareUrl])

  const specs = tour.propertySpecs || {}
  const formattedPrice = formatLocalizedListingPrice(specs, displayUnit)
  const formattedArea = formatLocalizedArea(specs, displayUnit)
  const listingRefCode = specs.listingRef?.trim() || specs.mlsNumber?.trim() || null
  const isNativeDisplayCurrency = Boolean(
    specs.currency &&
      ((specs.currency === 'USD' && displayUnit === 'usd_sqft') ||
        (specs.currency === 'THB' && displayUnit === 'thb_sqm') ||
        (specs.currency === 'EUR' && displayUnit === 'eur_sqm') ||
        (specs.currency === 'JPY' && displayUnit === 'jpy_sqm'))
  )
  const showApproxBadge =
    formattedPrice !== null &&
    !isNativeDisplayCurrency &&
    ((!specs.currency && displayUnit !== 'usd_sqft') || Boolean(specs.currency))
  const hasSpecsStrip = Boolean(
    formattedPrice ||
      specs.beds ||
      specs.baths ||
      formattedArea ||
      tour.propertyAddress ||
      listingRefCode ||
      specs.floorLevel ||
      specs.tenure
  )

  // Overview multi-clip playlist ONLY runs during clean default architectural overview —
  // NEVER hijacks Original photo, Live Events, Architectural Additions, or explicit Redesign Styles!
  const isDefaultOverviewVisual =
    !compareMode &&
    !quickViewOriginal &&
    selectedStyle !== 'as_is' &&
    selectedEvent === 'none' &&
    selectedAddition === 'none' &&
    !styleExplicitlySelected
  const activeOverviewClip =
    autoTourActive && isDefaultOverviewVisual
      ? activeRoomOverviewClips[overviewClipIndex] ?? null
      : null
  const stageImageUrl = activeOverviewClip?.imageUrl || resolved.imageUrl
  const stageMotionVideoUrl = activeOverviewClip
    ? activeOverviewClip.videoUrl || null
    : resolved.motionVideoUrl

  const stageKey = activeOverviewClip
    ? `overview-${activeRoom?.id ?? 'none'}-${activeOverviewClip.id}`
    : `${activeRoom?.id ?? 'none'}-${direction}-${resolved.variant?.id ?? (resolved.isOriginal ? 'orig' : 'empty')}-${selectedStyle}-${selectedLighting}-${selectedLifestyle}-${selectedEvent}-${selectedAddition}-${quickViewOriginal ? 'orig' : 'ai'}`

  const showMotionVideo = Boolean(
    !isStillsAudioOnly && stageMotionVideoUrl && preferMotion && !compareMode
  )
  const activeStageVideoKey =
    showMotionVideo && stageMotionVideoUrl ? `${stageKey}::${stageMotionVideoUrl}` : ''

  // Safe callback ref: prevents an exiting <video> inside AnimatePresence from nulling out
  // `stageVideoRef.current` after the newly entered clip's <video> has already mounted!
  const bindStageVideoRef = useCallback(
    (key: string) => (el: HTMLVideoElement | null) => {
      if (el) {
        stageVideoRef.current = el
      } else if (stageVideoRef.current?.getAttribute('data-stage-key') === key) {
        stageVideoRef.current = null
      }
    },
    []
  )

  const isCurrentGuideMediaTarget = useCallback((el: HTMLMediaElement): boolean => {
    const elTrackKey = el.getAttribute('data-track-key')
    const activeKey = activeGuideTrackRef.current?.trackKey ?? null
    return !elTrackKey || (Boolean(activeKey) && elTrackKey === activeKey)
  }, [])

  const syncOverviewClockOnMediaStart = useCallback(
    (el: HTMLMediaElement) => {
      const activeKey = el.getAttribute('data-track-key') || activeGuideTrackRef.current?.trackKey || null
      if (
        autoTourActiveRef.current &&
        activeKey &&
        mediaStartedTrackKeyRef.current !== activeKey &&
        el.currentTime < 0.5
      ) {
        mediaStartedTrackKeyRef.current = activeKey
        overviewSpaceStartMsRef.current = Date.now()
      }
    },
    []
  )

  const handleAgentVideoLoadStart = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      if (!isCurrentGuideMediaTarget(e.currentTarget)) return
      if (guideMode === 'agent_sync' && !isOverlayAudioActiveRef.current) {
        setIsVoiceLoading(true)
      }
    },
    [guideMode, isCurrentGuideMediaTarget]
  )

  const handleAgentVideoWaiting = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      if (!isCurrentGuideMediaTarget(e.currentTarget)) return
      if (guideMode === 'agent_sync' && !isOverlayAudioActiveRef.current) {
        setIsVoiceLoading(true)
      }
    },
    [guideMode, isCurrentGuideMediaTarget]
  )

  const handleAgentVideoCanPlay = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const el = e.currentTarget
      if (!isCurrentGuideMediaTarget(el)) return
      const d = el.duration
      if (Number.isFinite(d) && d >= 4) {
        setOverviewDurationSec(d)
        setActiveAudioDurationSec(d)
      }
      if (!el.paused || el.readyState >= 3) {
        setIsVoiceLoading(false)
      }
    },
    [isCurrentGuideMediaTarget]
  )

  const handleAgentVideoLoadedMetadata = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const el = e.currentTarget
      if (!isCurrentGuideMediaTarget(el)) return
      const d = el.duration
      if (Number.isFinite(d) && d >= 4) {
        setOverviewDurationSec(d)
        setActiveAudioDurationSec(d)
      }
    },
    [isCurrentGuideMediaTarget]
  )

  const handleAgentVideoPlay = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      if (!isCurrentGuideMediaTarget(e.currentTarget)) return
      silenceAllVoiceChannels('agentVideo')
      setIsGuidePlaying(true)
      setAudioAutoplayBlocked(false)
    },
    [isCurrentGuideMediaTarget, silenceAllVoiceChannels]
  )

  const handleAgentVideoPlaying = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const el = e.currentTarget
      if (!isCurrentGuideMediaTarget(el)) return
      const d = el.duration
      if (Number.isFinite(d) && d >= 4) {
        setOverviewDurationSec(d)
        setActiveAudioDurationSec(d)
      }
      syncOverviewClockOnMediaStart(el)
      silenceAllVoiceChannels('agentVideo')
      setIsVoiceLoading(false)
      setIsGuidePlaying(true)
      setAudioAutoplayBlocked(false)
    },
    [isCurrentGuideMediaTarget, silenceAllVoiceChannels, syncOverviewClockOnMediaStart]
  )

  const handleAgentVideoPause = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const el = e.currentTarget
      if (!isCurrentGuideMediaTarget(el) || isOverlayAudioActiveRef.current) return
      setIsVoiceLoading(false)
      setIsGuidePlaying(false)
    },
    [isCurrentGuideMediaTarget]
  )

  const handleAgentVideoEnded = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      if (!isCurrentGuideMediaTarget(e.currentTarget) || isOverlayAudioActiveRef.current) return
      setIsVoiceLoading(false)
      setIsGuidePlaying(false)
      scheduleAutoAdvanceOnMediaEnd()
    },
    [isCurrentGuideMediaTarget, scheduleAutoAdvanceOnMediaEnd]
  )

  const handleAgentVideoError = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const el = e.currentTarget
      if (!isCurrentGuideMediaTarget(el)) return
      const failedKey = el.getAttribute('data-track-key') || activeGuideTrackRef.current?.trackKey
      setIsVoiceLoading(false)
      if (failedKey) {
        setAgentVideoFailedKey(failedKey)
      }
    },
    [isCurrentGuideMediaTarget]
  )

  const effectiveOverviewClipCount = useMemo(() => {
    if (!activeRoomOverviewClips.length) return 1
    const state = computeOverviewClipState({
      elapsedSec: 0,
      durationSec: overviewDurationSec,
      clips: activeRoomOverviewClips,
    })
    return state.totalClips
  }, [activeRoomOverviewClips, overviewDurationSec])

  const upcomingOverviewClipUrls = useMemo(() => {
    if (!autoTourActive || !isDefaultOverviewVisual) return []
    const urls: string[] = []
    for (let offset = 1; offset <= 2; offset += 1) {
      const nextIdx = overviewClipIndex + offset
      if (nextIdx < effectiveOverviewClipCount) {
        const url = activeRoomOverviewClips[nextIdx]?.videoUrl
        if (url && !urls.includes(url)) {
          urls.push(url)
        }
      }
    }
    if (urls.length < 2) {
      const nextRoom = getNextOverviewSpace(sortedRooms, activeRoom?.id)
      if (nextRoom && nextRoom.id !== activeRoom?.id) {
        const nextRoomClips = getRoomOverviewClips(nextRoom)
        for (const clip of nextRoomClips) {
          if (urls.length >= 2) break
          if (clip?.videoUrl && !urls.includes(clip.videoUrl)) {
            urls.push(clip.videoUrl)
          }
        }
      }
    }
    return urls
  }, [
    autoTourActive,
    isDefaultOverviewVisual,
    overviewClipIndex,
    effectiveOverviewClipCount,
    activeRoomOverviewClips,
    sortedRooms,
    activeRoom?.id,
  ])

  const overviewPanSegmentSec = Math.max(
    4,
    overviewDurationSec / Math.max(1, effectiveOverviewClipCount)
  )

  const isAudioDriven = guideMode !== 'off' || Boolean(lifestyleNarrationOverlay)
  const isAnyVoicePlaying = isGuidePlaying || isLifestyleAudioPlaying
  // Motion plays ONLY when audio is loaded & actively playing (when voice is enabled) —
  // never starts ahead of a loading language/agent track and always pauses in lockstep with Pause!
  const shouldPlayStageMotion = Boolean(
    !compareMode &&
      !panTransition &&
      (isAudioDriven ? isAnyVoicePlaying && !isVoiceLoading : !isSilentMotionPaused)
  )

  const targetStageMotionDurationSec = autoTourActive
    ? overviewPanSegmentSec
    : activeAudioDurationSec && activeAudioDurationSec >= 4
      ? activeAudioDurationSec
      : activeRoomTargetDurationSec

  // Synchronize muted stage motion video strictly to audio state & timing:
  // - Never loops back to 0:00 (freezes cleanly on final frame when clip finishes)
  // - Slows down smoothly to a minimum of 70% speed (`0.7x`) to match audio duration
  // - Delays playback until audio/agent video finishes loading on language/room changes
  // - Pauses immediately in exact sync with the Pause button
  useEffect(() => {
    const vid = stageVideoRef.current
    if (!vid || !showMotionVideo) return

    if (Number.isFinite(vid.duration) && vid.duration > 0.5) {
      const rate = computeStageVideoPlaybackRate({
        videoDurationSec: vid.duration,
        targetDurationSec: targetStageMotionDurationSec,
      })
      if (Math.abs(vid.playbackRate - rate) > 0.01) {
        vid.playbackRate = rate
      }
    }

    if (shouldPlayStageMotion) {
      // Never restart a finished clip — freeze cleanly on its last frame instead of looping
      if (!vid.ended && vid.paused) {
        vid.play().catch(() => {})
      }
    } else if (!vid.paused) {
      vid.pause()
    }
  }, [
    showMotionVideo,
    activeStageVideoKey,
    stageMotionVideoUrl,
    shouldPlayStageMotion,
    targetStageMotionDurationSec,
  ])

  const stageVariants = {
    enter: (dir: number) => ({
      opacity: 0,
      x: dir === 0 ? 0 : dir > 0 ? 72 : -72,
      scale: dir === 0 ? 1.015 : 1,
    }),
    center: {
      opacity: 1,
      x: 0,
      scale: 1,
    },
    exit: (dir: number) => ({
      opacity: 0,
      x: dir === 0 ? 0 : dir > 0 ? -72 : 72,
      scale: dir === 0 ? 0.99 : 1,
    }),
  }

  const rootClasses =
    isPreview || embeddedInPage
      ? 'relative flex flex-col w-full overflow-x-clip bg-slate-950 text-white'
      : isEmbed
        ? 'relative flex flex-col w-full h-[100dvh] min-h-[500px] bg-slate-950 text-white overflow-hidden'
        : 'relative flex flex-col w-full min-h-[100dvh] overflow-x-clip bg-slate-950 text-white'

  const currentLangPreset =
    PROPERTY_LANGUAGE_PRESETS.find((l) => l.code === guideLanguage) ?? PROPERTY_LANGUAGE_PRESETS[0]
  const globalExtras = useMemo(() => getPlayerGlobalExtras(guideLanguage), [guideLanguage])
  const isRtl = isRtlPropertyLanguage(guideLanguage)
  const resolvedFloorPlan = useMemo(() => resolveTourFloorPlan(tour), [tour])
  const neighborhoodProfile = tour.propertySpecs?.neighborhoodProfile ?? null

  const [floorPlanOpen, setFloorPlanOpen] = useState(false)
  const [neighborhoodOpen, setNeighborhoodOpen] = useState(false)
  const [conciergeOpen, setConciergeOpen] = useState(false)
  const [designRoomOpen, setDesignRoomOpen] = useState(false)

  const telemetrySessionIdRef = useRef<string>(
    `sess-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`
  )
  const roomEnteredAtRef = useRef<number>(Date.now())

  const trackBuyerEvent = useCallback(
    (payload: {
      eventType: string
      roomId?: string | null
      roomName?: string | null
      styleId?: string | null
      dwellSec?: number
      meta?: Record<string, unknown>
    }) => {
      if (isPreview || typeof window === 'undefined' || !tour.slug) return
      fetch(`/api/tour/${encodeURIComponent(tour.slug)}/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          sessionId: telemetrySessionIdRef.current,
          language: guideLanguage,
          ...payload,
        }),
      }).catch(() => {})
    },
    [isPreview, tour.slug, guideLanguage]
  )

  useEffect(() => {
    trackBuyerEvent({
      eventType: 'tour_view',
      roomId: activeRoom?.id ?? null,
      roomName: activeRoom?.name ?? null,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour.slug])

  useEffect(() => {
    const enterTime = Date.now()
    roomEnteredAtRef.current = enterTime
    const rId = activeRoom?.id
    const rName = activeRoom?.name
    return () => {
      const dwell = Math.round((Date.now() - enterTime) / 1000)
      if (rId && dwell >= 2) {
        trackBuyerEvent({
          eventType: 'room_dwell',
          roomId: rId,
          roomName: rName,
          dwellSec: dwell,
        })
      }
    }
  }, [activeRoom?.id, activeRoom?.name, trackBuyerEvent])

  const localizedRoomNameMap = useMemo(() => {
    const map: Record<string, string> = {}
    for (const r of sortedRooms) {
      map[r.id] = strings.demoRoomNames[r.id] || r.name
    }
    return map
  }, [sortedRooms, strings.demoRoomNames])

  const showGuideBar = Boolean(
    (guideMode !== 'off' || captionsEnabled) && activeGuideTrack
  ) || Boolean(lifestyleNarrationOverlay)

  const inquiryOptionsList: Array<{ id: InquiryType; label: string; description: string }> = [
    {
      id: 'schedule_showing',
      label: strings.lead.inquiryOptions.schedule_showing.label,
      description: strings.lead.inquiryOptions.schedule_showing.desc,
    },
    {
      id: 'renovation_quote',
      label: strings.lead.inquiryOptions.renovation_quote.label,
      description: strings.lead.inquiryOptions.renovation_quote.desc,
    },
    {
      id: 'financing_info',
      label: strings.lead.inquiryOptions.financing_info.label,
      description: strings.lead.inquiryOptions.financing_info.desc,
    },
    {
      id: 'general',
      label: strings.lead.inquiryOptions.general.label,
      description: strings.lead.inquiryOptions.general.desc,
    },
  ]

  return (
    <div
      ref={containerRef}
      dir={isRtl ? 'rtl' : 'ltr'}
      data-unbranded-mls={unbrandedMode ? 'true' : 'false'}
      className={rootClasses}
      style={{ '--brand-color': brandColor } as React.CSSProperties}
    >
      {/* Top White-Label Agency & Agent Bar (Automatically Stripped in Unbranded MLS Mode) */}
      <header
        className={`z-20 flex items-center justify-between gap-2 border-b border-white/10 bg-slate-950/95 backdrop-blur-md ${
          isEmbed ? 'px-2.5 py-2 sm:px-3' : 'px-3 py-2.5 sm:px-6 sm:py-3'
        }`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          {!unbrandedMode && tour.branding?.logoUrl ? (
            <img
              src={tour.branding.logoUrl}
              alt={tour.branding.agencyName || tour.title}
              className="h-8 sm:h-9 w-auto max-w-[110px] sm:max-w-[140px] rounded-md object-contain bg-white/5 p-1 shrink-0"
            />
          ) : (
            <div
              className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 text-white shadow-inner"
              style={{ backgroundColor: `${brandColor}24`, borderColor: `${brandColor}55` }}
            >
              <Building2 className="h-4 w-4" style={{ color: brandColor }} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2">
              {!unbrandedMode && tour.branding?.agencyName && (
                <span
                  data-testid="tour-agency-name"
                  className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider truncate"
                  style={{ color: brandColor }}
                >
                  {tour.branding.agencyName}
                </span>
              )}
              {unbrandedMode && (
                <span
                  data-testid="unbranded-mls-badge"
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-200"
                >
                  <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-400" />
                  <span>{globalExtras.mlsUnbrandedPill}</span>
                </span>
              )}
              {isPreview && (
                <span className="shrink-0 rounded-full border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] sm:text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                  {strings.header.previewBadge}
                </span>
              )}
            </div>
            <h1 className="truncate text-xs sm:text-sm md:text-base font-semibold text-white">
              {tour.title}
            </h1>
          </div>
        </div>

        {/* Agent Contact & Primary CTA (Hidden in Unbranded MLS Mode for Zillow / Realtor.com / Redfin Compliance) */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {!unbrandedMode && (tour.branding?.agentName || tour.branding?.agentPhone) && !isEmbed && (
            <div
              data-testid="tour-agent-contact"
              className="hidden items-center gap-2.5 border-r border-white/10 pr-3 lg:flex"
            >
              {tour.branding?.agentPhotoUrl ? (
                <img
                  src={tour.branding.agentPhotoUrl}
                  alt={tour.branding.agentName || 'Listing Agent'}
                  className="h-8 w-8 rounded-full object-cover ring-1 ring-white/20"
                />
              ) : null}
              <div className="text-right leading-tight">
                {tour.branding?.agentName && (
                  <p className="text-xs font-semibold text-white">{tour.branding.agentName}</p>
                )}
                <div className="flex items-center justify-end gap-2 text-[11px] text-slate-400">
                  {tour.branding?.agentTitle && <span>{tour.branding.agentTitle}</span>}
                  {tour.branding?.agentPhone && (
                    <a
                      href={`tel:${tour.branding.agentPhone}`}
                      className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors"
                    >
                      <Phone className="h-3 w-3" />
                      {tour.branding.agentPhone}
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          {isEmbed && hasSpecsStrip && (
            <button
              type="button"
              onClick={() => setShowEmbedSpecs((s) => !s)}
              aria-label="Toggle property specifications"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors"
            >
              <Info className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{strings.header.specs}</span>
            </button>
          )}

          {!unbrandedMode && (
            <button
              type="button"
              data-testid="tour-primary-cta-btn"
              onClick={() => {
                resetLeadForm()
                setLeadDrawerOpen(true)
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-sm font-semibold text-slate-950 shadow-lg transition-transform hover:brightness-110 active:scale-[0.98] whitespace-nowrap"
              style={{ backgroundColor: brandColor }}
            >
              <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span className="sm:hidden">{strings.header.inquireShort}</span>
              <span className="hidden sm:inline">{ctaLabel}</span>
            </button>
          )}

          {/* 1-Tap Buyer Share Menu (Deep-Links Current Space & Language for Co-Buyers / WhatsApp / LINE) */}
          <div className="relative shrink-0">
            <button
              type="button"
              data-testid="tour-share-btn"
              onClick={() => setShareMenuOpen((o) => !o)}
              aria-expanded={shareMenuOpen}
              aria-label={strings.dock.shareLabel}
              title={strings.dock.shareLabel}
              className="inline-flex h-8 w-8 sm:h-9 sm:w-auto sm:px-2.5 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white transition-colors"
            >
              <Share2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span className="hidden md:inline text-xs font-medium">{strings.dock.shareLabel}</span>
            </button>
            {shareMenuOpen && (
              <div
                data-testid="tour-share-popover"
                style={{ backgroundColor: '#0f172a' }}
                className="absolute right-0 top-full mt-2 z-50 w-56 rounded-xl border border-cyan-400/35 bg-slate-900 p-1.5 shadow-2xl ring-1 ring-white/10"
              >
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-100 hover:bg-slate-800 transition-colors"
                >
                  {shareCopied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  )}
                  <span>{shareCopied ? strings.dock.linkCopied : strings.dock.copyLink}</span>
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`${tour.title} — ${buildDeepShareUrl()}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setShareMenuOpen(false)}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-emerald-200 hover:bg-slate-800 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <span>WhatsApp</span>
                </a>
                <a
                  href={`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(buildDeepShareUrl())}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setShareMenuOpen(false)}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-green-200 hover:bg-slate-800 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-green-400 shrink-0" />
                  <span>LINE</span>
                </a>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10 transition-colors shrink-0"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Property Specs Strip */}
      {hasSpecsStrip && (!isEmbed || showEmbedSpecs) && (
        <div className="z-10 flex items-center gap-4 overflow-x-auto whitespace-nowrap border-b border-white/10 bg-slate-900/80 px-3 py-2 text-[11px] sm:text-xs text-slate-300 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:justify-between sm:px-6">
          <div className="flex items-center gap-3.5 sm:gap-4 shrink-0">
            {formattedPrice && (
              <span className="text-xs sm:text-sm font-bold text-white">{formattedPrice}</span>
            )}
            {specs.beds != null && specs.beds > 0 && (
              <span className="inline-flex items-center gap-1">
                <BedDouble className="h-3.5 w-3.5 text-slate-400" />
                <strong className="text-white">{specs.beds}</strong> {strings.header.beds}
              </span>
            )}
            {specs.baths != null && specs.baths > 0 && (
              <span className="inline-flex items-center gap-1">
                <Bath className="h-3.5 w-3.5 text-slate-400" />
                <strong className="text-white">{specs.baths}</strong> {strings.header.baths}
              </span>
            )}
            {formattedArea && (
              <span className="inline-flex items-center gap-1">
                <Home className="h-3.5 w-3.5 text-slate-400" />
                <strong className="text-white">{formattedArea.value}</strong> {formattedArea.label}
              </span>
            )}
            {showApproxBadge && (
              <span className="text-[10px] text-slate-400">{strings.header.approxLocalized}</span>
            )}
            {specs.floorLevel && (
              <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                {specs.floorLevel}
              </span>
            )}
            {specs.tenure && (
              <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-cyan-200">
                {localizeTenureLabel(specs.tenure, guideLanguage)}
              </span>
            )}
            {listingRefCode && (
              <span className="text-slate-400">
                {/^MLS\b/i.test(listingRefCode)
                  ? listingRefCode
                  : `${strings.header.refPrefix}${listingRefCode}`}
              </span>
            )}
          </div>
          {tour.propertyAddress && (
            <div className="inline-flex items-center gap-1.5 text-slate-300 shrink-0">
              <MapPin className="h-3.5 w-3.5 shrink-0" style={{ color: brandColor }} />
              <span>{tour.propertyAddress}</span>
            </div>
          )}
        </div>
      )}

      {/* Main Cinema Stage Viewport */}
      <div className={`relative flex-1 bg-black ${isEmbed ? 'min-h-0' : 'w-full'}`}>
        <div
          ref={stageRef}
          onTouchStart={handleStageTouchStart}
          onTouchEnd={handleStageTouchEnd}
          onPointerDown={handleSplitPointerDown}
          onPointerMove={handleSplitPointerMove}
          onPointerUp={handleSplitPointerUp}
          onPointerCancel={handleSplitPointerUp}
          className={`relative w-full overflow-hidden bg-slate-950 select-none ${
            isEmbed
              ? 'h-full min-h-[240px]'
              : 'aspect-[4/3] sm:aspect-video min-h-[250px] sm:min-h-[380px] max-h-[74vh] mx-auto'
          } ${compareMode ? 'cursor-ew-resize touch-none' : ''}`}
        >
          {/* True-Space 360° Equirectangular Room Stage (z-10 so Authenticity HUD, Compare, and Agent PiP stay live above!) */}
          {activePanorama360Url && view360Active && (
            <div data-testid="stage-360-orbiter" className="absolute inset-0 z-10">
              <Room360Viewer
                key={activeRoom?.id || 'room-360'}
                panoramaUrl={activePanorama360Url}
                comparePanoramaUrl={room360Resolved.asIsPanoramaUrl}
                compareMode={compareMode && canCompare360}
                splitPercent={splitPercent}
                onSplitPercentChange={setSplitPercent}
                compareLeftLabel={strings.stage.realRoomAsIs}
                compareRightLabel={
                  room360Resolved.activeLayer
                    ? localize360DecorLayerLabel(room360Resolved.activeLayer, guideLanguage)
                    : activeSceneSummary || strings.stage.virtuallyStagedShort
                }
                loadingLabel={strings.stage.loading360Panorama}
                switchingLabel={strings.stage.switching360Decor}
                roomName={activeRoomDisplayName}
                initialYawDeg={room360EntryYawDeg}
                defaultAutoOrbit={!hasTrueSpace360Pack}
                guidedCamera={guided360Camera}
                onUserTakeover={() => setUserTookOver360(true)}
                hotspots={(activeRoom?.room360?.hotspots ?? []).map((hs) => ({
                  ...hs,
                  label: localize360HotspotLabel(hs, guideLanguage),
                }))}
                onSelectHotspot={handle360HotspotSelect}
                preloadUrls={preload360Urls}
                hideTopHud
                hideBottomHint
                brandColor={brandColor}
              />
            </div>
          )}

          {/* True-Space 360° Living Experience Motion Vignette Overlay (z-[18] sits cleanly above Room360Viewer z-10 while preserving WebGL context underneath for 0ms return) */}
          {view360Active && active360LivingExp && (
            <div
              data-testid="living-360-video-overlay"
              className="absolute inset-0 z-[18] bg-slate-950"
            >
              <video
                key={active360LivingExp.videoUrl}
                src={active360LivingExp.videoUrl}
                poster={active360LivingExp.posterUrl || undefined}
                autoPlay
                loop
                muted
                playsInline
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/75 via-black/30 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />
              <div className="absolute left-3 right-3 bottom-14 sm:bottom-16 z-20 flex flex-wrap items-end justify-between gap-2">
                <div className="max-w-xl rounded-xl border border-violet-400/35 bg-slate-950/80 px-3 py-2 backdrop-blur-md shadow-xl">
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-300">
                    <Sparkles className="h-3 w-3" />
                    <span>{localize360LivingExperienceDisclosure(active360LivingExp, guideLanguage)}</span>
                  </div>
                  <p className="mt-0.5 text-xs sm:text-sm font-bold text-white">
                    {localize360LivingExperienceLabel(active360LivingExp, guideLanguage)}
                  </p>
                  {localize360LivingExperienceSummary(active360LivingExp, guideLanguage) && (
                    <p className="mt-0.5 text-[11px] text-slate-300 line-clamp-2">
                      {localize360LivingExperienceSummary(active360LivingExp, guideLanguage)}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="return-to-360-orbit-btn"
                  onClick={() => setActive360LivingExpId(null)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/60 bg-slate-950/90 px-3.5 py-1.5 text-xs font-bold text-cyan-200 backdrop-blur-md shadow-lg hover:bg-cyan-500/20 hover:text-white transition-colors"
                >
                  <Compass className="h-3.5 w-3.5 text-cyan-300" />
                  <span>{strings.stage.returnTo360Orbit}</span>
                </button>
              </div>
            </div>
          )}

          {/* Spatial Doorway Portal Walkthrough Transition Bridge */}
          {portalTransition && (
            <div className="absolute inset-0 z-30 bg-black">
              <video
                key={portalTransition.videoUrl}
                src={portalTransition.videoUrl}
                autoPlay
                muted
                playsInline
                onEnded={() =>
                  completePortalRoomJump(
                    portalTransition.targetRoomId,
                    portalTransition.targetEntryYawDeg
                  )
                }
                onError={() =>
                  completePortalRoomJump(
                    portalTransition.targetRoomId,
                    portalTransition.targetEntryYawDeg
                  )
                }
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute left-1/2 top-14 -translate-x-1/2 rounded-full border border-white/20 bg-black/75 px-3.5 py-1 text-xs font-semibold text-cyan-200 backdrop-blur-md">
                {portalTransition.label}
              </div>
            </div>
          )}

          {/* Animated N/E/S/W Perspective Visual */}
          <AnimatePresence initial={false} custom={slideDir} mode="popLayout">
            <motion.div
              key={stageKey}
              custom={slideDir}
              variants={stageVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 h-full w-full"
            >
              {stageImageUrl ? (
                compareMode && activePerspective?.originalImageUrl ? (
                  <>
                    {/* Right Layer: AI Vision */}
                    <img
                      src={resolved.imageUrl || stageImageUrl}
                      alt={`${activeRoomDisplayName} — ${strings.compassFull[direction]} AI Vision`}
                      draggable={false}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    {/* Left Layer: Original Property Photo clipped at splitPercent */}
                    <div
                      className="absolute inset-0 h-full w-full overflow-hidden"
                      style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                    >
                      <img
                        src={activePerspective.originalImageUrl}
                        alt={`${activeRoomDisplayName} — ${strings.compassFull[direction]} Original Photo`}
                        draggable={false}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    </div>
                  </>
                ) : showMotionVideo && stageMotionVideoUrl ? (
                  <video
                    ref={bindStageVideoRef(activeStageVideoKey)}
                    key={activeStageVideoKey}
                    data-stage-key={activeStageVideoKey}
                    src={stageMotionVideoUrl}
                    poster={stageImageUrl}
                    muted
                    playsInline
                    preload="auto"
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget
                      const rate = computeStageVideoPlaybackRate({
                        videoDurationSec: vid.duration,
                        targetDurationSec: targetStageMotionDurationSec,
                      })
                      vid.playbackRate = rate
                      // If this overview clip finished buffering slightly after its segment started,
                      // gently seek to the matching timeline offset so visuals stay locked to audio.
                      if (
                        autoTourActive &&
                        Number.isFinite(vid.duration) &&
                        vid.duration > 1 &&
                        vid.currentTime === 0
                      ) {
                        const segStartSec = overviewClipIndex * overviewPanSegmentSec
                        const segOffsetSec = Math.max(0, overviewElapsedSec - segStartSec)
                        if (segOffsetSec > 0.35) {
                          const targetTime = Math.min(vid.duration - 0.15, segOffsetSec * rate)
                          if (targetTime > 0.25) {
                            try {
                              vid.currentTime = targetTime
                            } catch {
                              // Ignore seek errors on streaming media
                            }
                          }
                        }
                      }
                      if (shouldPlayStageMotion && vid.readyState >= 3 && !vid.ended && vid.paused) {
                        vid.play().catch(() => {})
                      } else if (!shouldPlayStageMotion) {
                        vid.pause()
                      }
                    }}
                    onCanPlay={(e) => {
                      const vid = e.currentTarget
                      if (shouldPlayStageMotion && !vid.ended && vid.paused) {
                        vid.play().catch(() => {})
                      }
                    }}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <motion.img
                    key={`still-ken-burns-${stageKey}-${autoTourActive ? 'overview' : 'still'}`}
                    data-testid="stage-still-ken-burns"
                    src={stageImageUrl}
                    alt={`${activeRoomDisplayName || 'Property'} — ${strings.compassFull[direction]}`}
                    draggable={false}
                    initial={
                      isStillsAudioOnly || autoTourActive
                        ? { scale: 1.04, x: '-1.4%' }
                        : { scale: 1.01, x: '-0.8%' }
                    }
                    animate={
                      shouldPlayStageMotion
                        ? isStillsAudioOnly || autoTourActive
                          ? { scale: 1.07, x: '1.4%' }
                          : { scale: 1.055, x: '0.8%' }
                        : { scale: 1.0, x: '0%' }
                    }
                    transition={
                      shouldPlayStageMotion
                        ? {
                            duration: Math.max(4, Math.min(24, targetStageMotionDurationSec)),
                            ease: 'linear',
                          }
                        : { duration: 0.35, ease: 'easeOut' }
                    }
                    className="h-full w-full object-cover will-change-transform"
                  />
                )
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 p-6 text-center">
                  <Compass className="mb-3 h-10 w-10 text-slate-600" />
                  <p className="text-sm font-medium text-slate-300">
                    {strings.stage.noPerspectiveTitle}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{strings.stage.noPerspectiveHint}</p>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Seamless 90° Cardinal Gimbal Pan Video Overlay */}
          {panTransition && !compareMode && (
            <div className="absolute inset-0 z-10 bg-black">
              <video
                key={panTransition.videoUrl}
                src={panTransition.videoUrl}
                autoPlay
                muted
                playsInline
                onEnded={() => {
                  const target = panTransition.targetDirection
                  setPanTransition(null)
                  setSlideDir(0)
                  setDirection(target)
                }}
                onError={() => {
                  const target = panTransition.targetDirection
                  setPanTransition(null)
                  setSlideDir(1)
                  setDirection(target)
                }}
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute left-1/2 top-14 -translate-x-1/2 rounded-full border border-white/20 bg-black/75 px-3 py-1 text-[10px] sm:text-[11px] font-semibold text-cyan-200 backdrop-blur-md">
                {strings.stage.panningPrefix} {strings.compassFull[panTransition.fromDirection]} →{' '}
                {strings.compassFull[panTransition.targetDirection]}
              </div>
            </div>
          )}

          {/* Subtle top & bottom gradient scrims */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-20 sm:h-24 bg-gradient-to-b from-black/70 via-black/25 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 sm:h-28 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />

          {/* Split-Screen Divider Handle & Single-Row Non-Overlapping Compare Labels (2D stage mode; 360° has its own live WebGL curtain) */}
          {compareMode && canCompare && !view360Active && (
            <>
              <div
                className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-white shadow-[0_0_14px_rgba(0,0,0,0.85)]"
                style={{ left: `${splitPercent}%` }}
              >
                <div
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-slate-950/90 text-white shadow-xl"
                  style={{ borderColor: brandColor }}
                >
                  <SlidersHorizontal className="h-4 w-4" style={{ color: brandColor }} />
                </div>
              </div>
              <input
                type="range"
                min={4}
                max={96}
                value={Math.round(splitPercent)}
                onChange={(e) => setSplitPercent(Number(e.target.value))}
                aria-label="Compare original photo and AI vision"
                className="sr-only"
              />
              <div className="pointer-events-none absolute inset-x-2.5 sm:inset-x-4 bottom-14 sm:bottom-20 z-20 flex items-center justify-between gap-2">
                <span className="max-w-[46%] truncate rounded-full border border-white/20 bg-black/80 px-2.5 py-1 text-[10px] sm:px-3 sm:text-xs font-semibold text-white backdrop-blur-md">
                  <span className="sm:hidden">{strings.stage.originalShort}</span>
                  <span className="hidden sm:inline">{strings.stage.originalPhotoLabel}</span>
                </span>
                <span
                  className="max-w-[46%] truncate rounded-full border px-2.5 py-1 text-[10px] sm:px-3 sm:text-xs font-semibold text-white backdrop-blur-md"
                  style={{
                    backgroundColor: 'rgba(2, 6, 23, 0.85)',
                    borderColor: `${brandColor}99`,
                  }}
                >
                  <span className="sm:hidden">{strings.stage.aiVisionLabel}</span>
                  <span className="hidden sm:inline">
                    {strings.stage.aiVisionLabel} · {activeSceneSummary}
                  </span>
                </span>
              </div>
            </>
          )}

          {/* SINGLE-ROW TOP STAGE OVERLAY BAR (Mathematically prevents top-left / top-right button overlaps on ALL screen sizes) */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 p-2.5 sm:p-4"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {/* Left: Verification / AI Disclosure Pill + AB 723 Source Photos Quick Inspector */}
            <div className="pointer-events-auto flex items-center gap-1.5 min-w-0 shrink">
              {view360Active && active360LivingExp ? (
                <button
                  type="button"
                  data-testid="living-360-top-disclosure-pill"
                  onClick={() => setDisclosureModalOpen(true)}
                  title={strings.disclosure.modalTitle}
                  className="inline-flex max-w-full items-center gap-1 sm:gap-1.5 rounded-full border border-violet-400/55 bg-slate-950/85 px-2.5 py-1 text-[10px] sm:px-3 sm:text-[11px] font-semibold text-violet-200 backdrop-blur-md shadow-md hover:bg-slate-900 transition-colors"
                >
                  <Sparkles className="h-3 w-3 shrink-0 text-violet-300" />
                  <span className="truncate max-w-[230px] sm:max-w-[360px]">
                    {localize360LivingExperienceDisclosure(active360LivingExp, guideLanguage)}
                  </span>
                  <Info className="h-3 w-3 shrink-0 text-violet-300/80" />
                </button>
              ) : !effectiveIsOriginal && effectiveIsVirtuallyModified ? (
                <button
                  type="button"
                  onClick={() => setDisclosureModalOpen(true)}
                  title={strings.disclosure.modalTitle}
                  className="inline-flex max-w-full items-center gap-1 sm:gap-1.5 rounded-full border border-white/25 bg-black/75 px-2.5 py-1 text-[10px] sm:px-3 sm:text-[11px] font-medium text-white backdrop-blur-md shadow-md hover:bg-black/90 transition-colors"
                >
                  <Sparkles className="h-3 w-3 shrink-0" style={{ color: brandColor }} />
                  <span className="sm:hidden truncate">{strings.stage.aiEnhancedShort}</span>
                  <span className="hidden sm:inline truncate max-w-[340px]">{disclosureText}</span>
                  <Info className="h-3 w-3 shrink-0 text-slate-300" />
                </button>
              ) : effectiveIsOriginal && (resolved.imageUrl || activePanorama360Url) ? (
                <button
                  type="button"
                  onClick={() => setDisclosureModalOpen(true)}
                  className="inline-flex max-w-full items-center gap-1 sm:gap-1.5 rounded-full border border-emerald-400/35 bg-black/75 px-2.5 py-1 text-[10px] sm:px-3 sm:text-[11px] font-medium text-emerald-200 backdrop-blur-md hover:bg-black/90 transition-colors"
                >
                  <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-400" />
                  <span className="sm:hidden truncate">{strings.stage.originalShort}</span>
                  <span className="hidden sm:inline truncate">
                    {view360Active ? strings.stage.verified360AsIs : strings.stage.verifiedOriginalFull}
                  </span>
                </button>
              ) : null}

              {view360Active && activeRoomSourcePhotos.length > 0 && (
                <button
                  type="button"
                  data-testid="inspect-source-photos-btn"
                  onClick={() => setDisclosureModalOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/20 bg-black/70 px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-medium text-slate-200 backdrop-blur-md hover:bg-black/90 hover:text-white transition-colors"
                >
                  <Camera className="h-3 w-3 text-emerald-400" />
                  <span className="md:hidden">
                    {strings.stage.sourcePhotosShort.replace(
                      '{count}',
                      String(activeRoomSourcePhotos.length)
                    )}
                  </span>
                  <span className="hidden md:inline">
                    {strings.stage.sourcePhotosFull.replace(
                      '{count}',
                      String(activeRoomSourcePhotos.length)
                    )}
                  </span>
                </button>
              )}
            </div>

            {/* Right: 360° / 2D Stage Switch + Primary Live Compare Action */}
            <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              {activePanorama360Url && (
                <button
                  type="button"
                  data-testid="toggle-360-mode-btn"
                  onClick={() => {
                    setSmartIntroDismissed(true)
                    setCompareMode(false)
                    if (view360Active && active360LivingExpId) {
                      setActive360LivingExpId(null)
                      return
                    }
                    setActive360LivingExpId(null)
                    setView360Active((v) => !v)
                  }}
                  aria-pressed={view360Active}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold backdrop-blur-md transition-all shadow-md ${
                    view360Active
                      ? 'border-cyan-400/70 bg-cyan-500/25 text-cyan-100 hover:bg-cyan-500/35'
                      : 'border-white/25 bg-black/75 text-white hover:bg-black/90'
                  }`}
                >
                  <Compass className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                  <span>{view360Active ? strings.stage.mode360Live : strings.stage.mode360View}</span>
                </button>
              )}
              {canCompare && (
                <button
                  type="button"
                  onClick={() => {
                    setSmartIntroDismissed(true)
                    setActive360LivingExpId(null)
                    setQuickViewOriginal(false)
                    setCompareMode((c) => !c)
                  }}
                  aria-pressed={compareMode}
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold backdrop-blur-md transition-all shadow-md"
                  style={
                    compareMode
                      ? {
                          backgroundColor: brandColor,
                          borderColor: brandColor,
                          color: '#020617',
                        }
                      : {
                          backgroundColor: 'rgba(0,0,0,0.75)',
                          borderColor: 'rgba(255,255,255,0.25)',
                          color: '#ffffff',
                        }
                  }
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                  <span>{compareMode ? strings.stage.exitCompare : strings.stage.compare}</span>
                </button>
              )}
            </div>
          </div>

          {/* Desktop In-Scene Agent Sync / Real Agent Video PiP (floats cleanly above 360° & 2D stage) */}
          {isSmViewport &&
            isAgentSyncUsingNativeVideo &&
            activeAgentVideoUrl &&
            activeGuideTrack &&
            !compareMode && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="hidden sm:block absolute right-4 bottom-20 z-20 w-64 md:w-72 overflow-hidden rounded-2xl border border-white/20 bg-slate-950/90 shadow-2xl backdrop-blur-md"
              >
                <div className="relative aspect-video bg-slate-900">
                  <video
                    ref={agentVideoRef}
                    key={`${activeGuideTrack.trackKey}::${activeAgentVideoUrl}`}
                    data-track-key={activeGuideTrack.trackKey}
                    src={activeAgentVideoUrl}
                    poster={activeGuideTrack.posterImageUrl || undefined}
                    muted={isOverlayAudioActive || guideMode !== 'agent_sync'}
                    playsInline
                    preload="auto"
                    onLoadStart={handleAgentVideoLoadStart}
                    onWaiting={handleAgentVideoWaiting}
                    onCanPlay={handleAgentVideoCanPlay}
                    onLoadedMetadata={handleAgentVideoLoadedMetadata}
                    onPlay={handleAgentVideoPlay}
                    onPlaying={handleAgentVideoPlaying}
                    onPause={handleAgentVideoPause}
                    onEnded={handleAgentVideoEnded}
                    onError={handleAgentVideoError}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent px-3 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          isGuidePlaying ? 'animate-pulse bg-emerald-400' : 'bg-slate-400'
                        }`}
                      />
                      <span className="truncate text-[11px] font-semibold text-white">
                        {tour.branding?.agentName || strings.guideBar.agentSync} (
                        {guideLanguage.toUpperCase()})
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* Hidden Audio Elements (strictly arbitrated via silenceAllVoiceChannels) */}
          <audio
            ref={guideAudioRef}
            onLoadStart={(e) => {
              if (!isCurrentGuideMediaTarget(e.currentTarget)) return
              if (guideMode !== 'off' && !isOverlayAudioActiveRef.current) {
                setIsVoiceLoading(true)
              }
            }}
            onWaiting={(e) => {
              if (!isCurrentGuideMediaTarget(e.currentTarget)) return
              if (guideMode !== 'off' && !isOverlayAudioActiveRef.current) {
                setIsVoiceLoading(true)
              }
            }}
            onCanPlay={(e) => {
              const el = e.currentTarget
              if (!isCurrentGuideMediaTarget(el)) return
              if (!el.paused || el.readyState >= 3) {
                setIsVoiceLoading(false)
              }
            }}
            onLoadedMetadata={(e) => {
              if (!isCurrentGuideMediaTarget(e.currentTarget)) return
              const d = e.currentTarget.duration
              if (Number.isFinite(d) && d >= 4) {
                setOverviewDurationSec(d)
                setActiveAudioDurationSec(d)
              }
            }}
            onPlay={(e) => {
              if (!isCurrentGuideMediaTarget(e.currentTarget)) return
              silenceAllVoiceChannels('guideAudio')
              setIsGuidePlaying(true)
              setAudioAutoplayBlocked(false)
            }}
            onPlaying={(e) => {
              const el = e.currentTarget
              if (!isCurrentGuideMediaTarget(el)) return
              const d = el.duration
              if (Number.isFinite(d) && d >= 4) {
                setOverviewDurationSec(d)
                setActiveAudioDurationSec(d)
              }
              syncOverviewClockOnMediaStart(el)
              silenceAllVoiceChannels('guideAudio')
              setIsVoiceLoading(false)
              setIsGuidePlaying(true)
              setAudioAutoplayBlocked(false)
            }}
            onPause={(e) => {
              if (!isCurrentGuideMediaTarget(e.currentTarget) || isOverlayAudioActiveRef.current) return
              setIsVoiceLoading(false)
              setIsGuidePlaying(false)
            }}
            onEnded={(e) => {
              if (!isCurrentGuideMediaTarget(e.currentTarget) || isOverlayAudioActiveRef.current) return
              setIsVoiceLoading(false)
              setIsGuidePlaying(false)
              scheduleAutoAdvanceOnMediaEnd()
            }}
            onError={(e) => {
              if (!isCurrentGuideMediaTarget(e.currentTarget)) return
              setIsVoiceLoading(false)
              const trackForError = activeGuideTrackRef.current
              if (
                guideMode !== 'off' &&
                trackForError?.script &&
                !isAgentSyncUsingNativeVideo &&
                !isOverlayAudioActiveRef.current
              ) {
                speakFallbackTranscript(
                  trackForError.script,
                  guideLanguage,
                  playbackTokenRef.current
                )
              }
            }}
            className="hidden"
          />
          <audio ref={musicAudioRef} loop className="hidden" />
          {/* Background preloader for the upcoming overview clips (including transition into the next room) */}
          {upcomingOverviewClipUrls.map((clipUrl) => (
            <video
              key={`preload::${clipUrl}`}
              src={clipUrl}
              preload="auto"
              muted
              playsInline
              className="hidden"
              aria-hidden="true"
            />
          ))}
          <audio
            ref={lifestyleAudioRef}
            onLoadStart={() => {
              if (isOverlayAudioActiveRef.current) {
                setIsVoiceLoading(true)
              }
            }}
            onWaiting={() => {
              if (isOverlayAudioActiveRef.current) {
                setIsVoiceLoading(true)
              }
            }}
            onCanPlay={(e) => {
              if (isOverlayAudioActiveRef.current && (!e.currentTarget.paused || e.currentTarget.readyState >= 3)) {
                setIsVoiceLoading(false)
              }
            }}
            onLoadedMetadata={(e) => {
              if (!isOverlayAudioActiveRef.current) return
              const d = e.currentTarget.duration
              if (Number.isFinite(d) && d >= 4) {
                setActiveAudioDurationSec(d)
              }
            }}
            onPlay={() => {
              if (!isOverlayAudioActiveRef.current) return
              silenceAllVoiceChannels('lifestyleAudio')
              setIsLifestyleAudioPlaying(true)
              setAudioAutoplayBlocked(false)
            }}
            onPlaying={() => {
              if (!isOverlayAudioActiveRef.current) return
              silenceAllVoiceChannels('lifestyleAudio')
              setIsVoiceLoading(false)
              setIsLifestyleAudioPlaying(true)
              setAudioAutoplayBlocked(false)
            }}
            onPause={() => {
              if (!isOverlayAudioActiveRef.current) return
              setIsVoiceLoading(false)
              setIsLifestyleAudioPlaying(false)
            }}
            onEnded={() => {
              if (!isOverlayAudioActiveRef.current) return
              setIsVoiceLoading(false)
              setIsLifestyleAudioPlaying(false)
            }}
            onError={() => {
              setIsVoiceLoading(false)
              if (lifestyleNarrationOverlay?.script && isOverlayAudioActiveRef.current) {
                speakFallbackTranscript(
                  lifestyleNarrationOverlay.script,
                  guideLanguage,
                  playbackTokenRef.current
                )
              }
            }}
            className="hidden"
          />

          {/* Bottom Stage Overlay: Single-Row Perspective Label + Intuitive 360° Left / Right Arrows */}
          <div
            className="absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-2 px-2.5 py-2 sm:px-5 sm:py-3.5"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="min-w-0 flex-1 pr-1">
              <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                <span className="truncate">{activeRoomDisplayName || 'Property Space'}</span>
                {activeRoom?.renovationEstimateUsd ? (
                  <span
                    className="hidden md:inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                    style={{
                      borderColor: `${brandColor}66`,
                      backgroundColor: `${brandColor}22`,
                      color: '#ffffff',
                    }}
                  >
                    {strings.stage.remodelConceptBadge}
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 truncate text-xs sm:text-base font-semibold text-white drop-shadow">
                {stripCompassPrefix(activePerspectiveDisplayLabel)}
              </p>
            </div>

            {/* Intuitive 360° Left / Right Room Perspective Controller (2D multi-wall mode; hidden when live WebGL 360° orbiter is active) */}
            {!view360Active && (
              <div
                role="group"
                data-testid="room-perspective-nav"
                aria-label="360-degree room perspective navigation"
                className="shrink-0 flex items-center gap-1 sm:gap-1.5 rounded-full border border-white/20 bg-slate-950/90 px-1.5 py-1 sm:px-2 sm:py-1.5 backdrop-blur-md shadow-xl"
              >
                <button
                  type="button"
                  data-testid="perspective-turn-left"
                  onClick={rotateCounterClockwise}
                  aria-label={strings.dock.lookLeft}
                  title={`${strings.dock.lookLeft} (←)`}
                  className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition-all hover:bg-white/20 active:scale-95"
                >
                  <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
                </button>

                <div className="flex flex-col items-center px-1 sm:px-2">
                  <span className="text-[10px] font-bold tracking-wide text-slate-200 leading-none">
                    360° · {COMPASS_DIRECTIONS.indexOf(direction) + 1}/{COMPASS_DIRECTIONS.length}
                  </span>
                  <div className="mt-1 flex items-center gap-1">
                    {COMPASS_DIRECTIONS.map((dir, idx) => {
                      const isActive = direction === dir
                      return (
                        <button
                          key={dir}
                          type="button"
                          onClick={() => navigateToDirection(dir)}
                          aria-label={`View ${idx + 1} of ${COMPASS_DIRECTIONS.length}: ${stripCompassPrefix(getLocalizedPerspectiveLabel(activeRoom, dir))}`}
                          aria-pressed={isActive}
                          className={`h-2 rounded-full transition-all ${
                            isActive ? 'w-4 shadow-sm' : 'w-2 bg-white/30 hover:bg-white/60'
                          }`}
                          style={isActive ? { backgroundColor: brandColor } : undefined}
                        />
                      )
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="perspective-turn-right"
                  onClick={rotateClockwise}
                  aria-label={strings.dock.lookRight}
                  title={`${strings.dock.lookRight} (→)`}
                  className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full text-slate-950 shadow-md transition-all hover:brightness-110 active:scale-95"
                  style={{ backgroundColor: brandColor }}
                >
                  <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* INLINE 1-TAP 360° DECOR & LIVING EXPERIENCE MOTION STRIP */}
      {view360Active &&
        (room360Resolved.allLayers.length > 1 || activeRoom360LivingExperiences.length > 0) && (
        <div
          data-testid="decor-360-strip"
          className="border-t border-white/10 bg-slate-950/95 px-3 py-2 sm:px-6 flex items-center gap-2 overflow-x-auto"
        >
          <span className="shrink-0 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 pr-1">
            <Sparkles className="h-3.5 w-3.5" style={{ color: brandColor }} />
            <span>{strings.stage.decor360Prefix}</span>
          </span>
          <div className="flex items-center gap-1.5">
            {room360Resolved.allLayers.map((layer) => {
              const isSelected = !active360LivingExp && room360Resolved.activeLayer?.id === layer.id
              const isAsIs = layer.tier === 'as_is' || layer.style === 'as_is'
              return (
                <button
                  key={layer.id}
                  type="button"
                  data-testid={`decor-360-pill-${layer.style}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    handleSelect360DecorLayer(layer)
                    trackBuyerEvent({
                      eventType: 'decor_toggle',
                      roomId: activeRoom?.id ?? null,
                      roomName: activeRoom?.name ?? null,
                      styleId: layer.style,
                    })
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                    isSelected
                      ? isAsIs
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100 shadow-sm'
                        : 'text-slate-950 shadow-sm'
                      : 'border-white/15 bg-slate-900 text-slate-300 hover:border-white/30 hover:text-white'
                  }`}
                  style={
                    isSelected && !isAsIs
                      ? { backgroundColor: brandColor, borderColor: brandColor }
                      : undefined
                  }
                >
                  {isAsIs && <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                  <span>{localize360DecorLayerLabel(layer, guideLanguage)}</span>
                  {layer.tier === 'remodel_concept' && (
                    <span className="rounded bg-black/25 px-1.5 py-0.5 text-[9px] uppercase">
                      {strings.stage.conceptBadge}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {activeRoom360LivingExperiences.length > 0 && (
            <>
              <span className="mx-1 h-4 w-px shrink-0 bg-white/15" aria-hidden />
              <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-violet-300 pr-0.5">
                <Play className="h-3 w-3 fill-current" />
                <span>{strings.stage.livingMotionPrefix}</span>
              </span>
              <div className="flex items-center gap-1.5">
                {activeRoom360LivingExperiences.map((exp) => {
                  const isActiveExp = active360LivingExp?.id === exp.id
                  return (
                    <button
                      key={exp.id}
                      type="button"
                      data-testid={`living-360-pill-${exp.id}`}
                      aria-pressed={isActiveExp}
                      onClick={() => {
                        setSmartIntroDismissed(true)
                        setCompareMode(false)
                        setActive360LivingExpId((cur) => {
                          const next = cur === exp.id ? null : exp.id
                          if (next) {
                            trackBuyerEvent({
                              eventType: 'living_clip_play',
                              roomId: activeRoom?.id ?? null,
                              roomName: activeRoom?.name ?? null,
                              meta: { livingId: exp.id, label: exp.label },
                            })
                          }
                          return next
                        })
                      }}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                        isActiveExp
                          ? 'border-violet-400 bg-violet-500/30 text-white shadow-sm shadow-violet-500/25'
                          : 'border-violet-400/30 bg-violet-950/40 text-violet-200 hover:border-violet-300/60 hover:bg-violet-900/50 hover:text-white'
                      }`}
                    >
                      <Play className="h-3 w-3 fill-current shrink-0 text-violet-300" />
                      <span>{localize360LivingExperienceLabel(exp, guideLanguage)}</span>
                    </button>
                  )
                })}
              </div>
            </>
          )}
          {canCompare360 && !active360LivingExp && (
            <button
              type="button"
              onClick={() => setCompareMode((c) => !c)}
              className={`ml-auto shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                compareMode
                  ? 'border-cyan-400 bg-cyan-500/25 text-cyan-100'
                  : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>
                {compareMode
                  ? strings.stage.exitCompare360Wipe
                  : strings.stage.compare360BeforeAfter}
              </span>
            </button>
          )}
        </div>
      )}

      {/* UNIFIED BELOW-STAGE SMART INTRO STRIP (Clean, non-overlapping on both Mobile & Desktop) */}
      {!smartIntroDismissed && !showGuideBar && !isEmbed && !autoTourActive && (
        <div className="border-t border-white/10 bg-slate-900/95 px-3 py-2.5 sm:px-6 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white">{strings.intro.title}</p>
            <p className="text-[11px] text-slate-400 line-clamp-1">{strings.intro.subtitle}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={startSmartIntro}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-950 transition-transform hover:brightness-110"
              style={{ backgroundColor: brandColor }}
            >
              <Play className="h-3 w-3" />
              {strings.intro.startBtn}
            </button>
            <button
              type="button"
              onClick={() => setSmartIntroDismissed(true)}
              aria-label={strings.intro.exploreBtn}
              className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* UNIFIED BELOW-STAGE GUIDE, AGENT SYNC & MULTILINGUAL NARRATION BAR (Never covers room photo!) */}
      {showGuideBar && (
        <div className="border-t border-white/10 bg-slate-900/95 px-3 py-2.5 sm:px-6">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              {/* Mobile Agent Sync Thumbnail / Desktop Advisor Avatar when no stage video PiP */}
              {guideMode === 'agent_sync' &&
                (activeGuideTrack?.posterImageUrl || activeGuideTrack?.videoUrl) &&
                (!isSmViewport || !isAgentSyncUsingNativeVideo) && (
                  <div className="relative h-12 w-16 sm:h-12 sm:w-20 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-slate-950">
                    {!isSmViewport && isAgentSyncUsingNativeVideo && activeGuideTrack.videoUrl ? (
                      <video
                        ref={agentVideoRef}
                        key={`${activeGuideTrack.trackKey}::${activeGuideTrack.videoUrl}`}
                        data-track-key={activeGuideTrack.trackKey}
                        src={activeGuideTrack.videoUrl}
                        poster={activeGuideTrack.posterImageUrl || undefined}
                        muted={isOverlayAudioActive || guideMode !== 'agent_sync'}
                        playsInline
                        preload="auto"
                        onLoadStart={handleAgentVideoLoadStart}
                        onWaiting={handleAgentVideoWaiting}
                        onCanPlay={handleAgentVideoCanPlay}
                        onLoadedMetadata={handleAgentVideoLoadedMetadata}
                        onPlay={handleAgentVideoPlay}
                        onPlaying={handleAgentVideoPlaying}
                        onPause={handleAgentVideoPause}
                        onEnded={handleAgentVideoEnded}
                        onError={handleAgentVideoError}
                        className="h-full w-full object-cover"
                      />
                    ) : activeGuideTrack.posterImageUrl ? (
                      <img
                        src={activeGuideTrack.posterImageUrl}
                        alt={tour.branding?.agentName || 'Advisor'}
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </div>
                )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300 mb-0.5">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      isGuidePlaying || isLifestyleAudioPlaying
                        ? 'animate-pulse bg-emerald-400'
                        : 'bg-slate-500'
                    }`}
                  />
                  <span>
                    {lifestyleNarrationOverlay
                      ? `${lifestyleNarrationOverlay.prefix || strings.menuSections.lifestyle.shortTitle} · ${lifestyleNarrationOverlay.label}`
                      : guideMode === 'agent_sync'
                        ? `${tour.branding?.agentName || strings.guideBar.agentSync} · ${currentLangPreset.nativeLabel}`
                        : guideMode === 'narration'
                          ? `${strings.guideBar.voiceGuide} · ${currentLangPreset.nativeLabel}`
                          : `${strings.guideBar.silentCaptions} · ${currentLangPreset.nativeLabel}`}
                  </span>
                  {lifestyleNarrationOverlay?.badge && (
                    <span className="rounded bg-cyan-500/20 border border-cyan-400/35 px-1.5 py-0.5 text-[9px] font-semibold normal-case text-cyan-200">
                      {lifestyleNarrationOverlay.badge}
                    </span>
                  )}
                  {activeGuideTrack?.viewContextLabel && !lifestyleNarrationOverlay && (
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-medium normal-case text-slate-200">
                      {activeGuideTrack.viewContextLabel}
                    </span>
                  )}
                  {autoTourActive && !lifestyleNarrationOverlay && (
                    <span
                      data-testid="overview-auto-tour-badge"
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[9px] font-bold normal-case text-emerald-200"
                    >
                      <span>
                        {strings.menuGroups.guidedAutoTour} · {activeRoomIndex + 1}/{sortedRooms.length}
                      </span>
                      <span className="font-mono text-emerald-300/90">
                        ({strings.dock.clipPrefix} {Math.min(overviewClipIndex + 1, effectiveOverviewClipCount)}/
                        {effectiveOverviewClipCount} · 360°)
                      </span>
                    </span>
                  )}
                </div>

                {autoTourActive && !lifestyleNarrationOverlay && activeRoomOverviewClips.length > 0 && (
                  <div
                    aria-label="Overview panning progress"
                    className="mt-1 mb-1.5 flex items-center gap-1 max-w-lg"
                  >
                    {activeRoomOverviewClips
                      .slice(0, effectiveOverviewClipCount)
                      .map((clip, idx) => {
                        const segDuration =
                          overviewDurationSec / Math.max(1, effectiveOverviewClipCount)
                        const segFillPct = Math.max(
                          0,
                          Math.min(100, ((overviewElapsedSec - idx * segDuration) / segDuration) * 100)
                        )
                        return (
                          <div key={clip.id} className="flex-1 flex items-center gap-1 min-w-0">
                            <span
                              className={`text-[9px] font-bold ${
                                overviewClipIndex === idx ? 'text-cyan-300' : 'text-slate-500'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full transition-all duration-200"
                                style={{
                                  width: `${segFillPct}%`,
                                  backgroundColor: brandColor,
                                }}
                              />
                            </div>
                          </div>
                        )
                      })}
                  </div>
                )}

                <p className="text-xs leading-relaxed text-slate-100">
                  {lifestyleNarrationOverlay?.script || activeGuideTrack?.script}
                </p>
              </div>
            </div>

            {/* Minimal Guide Bar Actions (Single synchronized Play/Pause lives in the Primary Dock below — zero duplication) */}
            <div className="flex items-center gap-1.5 shrink-0">
              {isVoiceLoading && (
                <span
                  data-testid="tour-audio-loading"
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200"
                >
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>{strings.dock.loadingAudio}</span>
                </span>
              )}

              {/* Switch quickly between Voice and Agent Sync */}
              {guideMode !== 'off' && !lifestyleNarrationOverlay && (
                <button
                  type="button"
                  onClick={() =>
                    setGuideMode((m) => (m === 'agent_sync' ? 'narration' : 'agent_sync'))
                  }
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                >
                  {guideMode === 'agent_sync' ? (
                    <>
                      <Mic className="h-3.5 w-3.5 text-cyan-400" />
                      <span>{strings.menuGroups.guideVoice}</span>
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-3.5 w-3.5 text-cyan-400" />
                      <span>{strings.menuGroups.guideAgent}</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  playbackTokenRef.current++
                  silenceAllVoiceChannels()
                  stopLifestyleAudio()
                  stageVideoRef.current?.pause()
                  setIsVoiceLoading(false)
                  setAutoTourActive(false)
                  setGuideMode('off')
                  setCaptionsEnabled(false)
                }}
                aria-label={strings.guideBar.turnOffGuide}
                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CLEAN CINEMA DOCK (2 clean non-overlapping rows on mobile, single row on desktop) */}
      <div
        className={`z-20 border-t border-white/10 bg-slate-950/95 backdrop-blur-xl ${
          isEmbed ? 'px-2.5 py-2 sm:px-3 sm:py-2.5' : 'px-3 py-2.5 sm:px-6 sm:py-3'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2">
          {/* Row 1 (Mobile) / Left (Desktop): Tour Menu Trigger + Scalable Space Stepper + Features Quick Pill */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 w-full sm:w-auto sm:flex-1">
            <button
              type="button"
              data-testid="tour-menu-trigger"
              onClick={() => {
                setSmartIntroDismissed(true)
                setLangMenuOpen(false)
                setMenuOpen((o) => !o)
              }}
              aria-expanded={menuOpen}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 sm:gap-2 rounded-xl border px-2.5 sm:px-3 py-1.5 text-xs font-bold transition-all shadow-sm whitespace-nowrap"
              style={
                menuOpen
                  ? { backgroundColor: brandColor, borderColor: brandColor, color: '#020617' }
                  : {
                      backgroundColor: 'rgba(255,255,255,0.08)',
                      borderColor: 'rgba(255,255,255,0.2)',
                      color: '#ffffff',
                    }
              }
            >
              {menuOpen ? <X className="h-4 w-4 shrink-0" /> : <Menu className="h-4 w-4 shrink-0" />}
              <span>{strings.dock.tourMenu}</span>
            </button>

            {/* Compact Space Stepper (scales cleanly to 390px mobile without overflowing or overlapping) */}
            {sortedRooms.length > 0 && (
              <div
                data-testid="tour-space-stepper"
                className="inline-flex min-w-0 flex-1 sm:flex-initial items-center rounded-xl border border-white/10 bg-slate-900/85 p-0.5 overflow-hidden"
              >
                {sortedRooms.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const prevIdx =
                        (activeRoomIndex - 1 + sortedRooms.length) % sortedRooms.length
                      const prevRoom = sortedRooms[prevIdx]
                      if (prevRoom) handleSelectRoom(prevRoom)
                    }}
                    aria-label={strings.dock.prevSpace}
                    title={strings.dock.prevSpace}
                    className="flex h-8 w-7 sm:w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openMenuAtSection('spaces')}
                  className="inline-flex min-w-0 flex-1 sm:flex-initial items-center justify-center sm:justify-start gap-1 sm:gap-1.5 rounded-lg px-1.5 sm:px-2.5 py-1.5 text-left text-xs font-semibold text-white hover:bg-white/10 transition-colors overflow-hidden"
                  title={strings.menuGroups.selectSpace}
                >
                  <span className="shrink-0 font-mono text-[10px] font-bold text-cyan-300">
                    {activeRoomIndex + 1}/{sortedRooms.length}
                  </span>
                  <span className="truncate min-w-0 sm:max-w-[220px]">
                    {activeRoomDisplayName}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>

                {sortedRooms.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextRoom = getNextOverviewSpace(sortedRooms, activeRoom?.id)
                      if (nextRoom) handleSelectRoom(nextRoom)
                    }}
                    aria-label={strings.dock.nextSpace}
                    title={strings.dock.nextSpace}
                    className="flex h-8 w-7 sm:w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}

            {/* Compact Deep-Dive Features Trigger (visible on BOTH Mobile & Desktop!) */}
            {activeRoom?.highlights && activeRoom.highlights.length > 0 && (
              <button
                type="button"
                data-testid="tour-features-trigger"
                onClick={() => openMenuAtSection('spaces')}
                title={strings.dock.deepDiveLabel}
                aria-label={strings.dock.deepDiveLabel}
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 sm:gap-1.5 rounded-xl border px-2 sm:px-3 py-1.5 text-xs font-semibold transition-all ${
                  lifestyleNarrationOverlay?.highlightId
                    ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                    : 'border-white/10 bg-slate-900/75 text-slate-200 hover:border-cyan-400/40 hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                <span className="hidden sm:inline">{strings.dock.deepDiveLabel}</span>
                <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
                  {activeRoom.highlights.length}
                </span>
              </button>
            )}

            {/* 2D Interactive Floor Plan Quick Trigger */}
            {resolvedFloorPlan.rooms.length > 0 && (
              <button
                type="button"
                data-testid="open-floorplan-btn"
                onClick={() => setFloorPlanOpen(true)}
                title={globalExtras.floorPlanTitle}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900/75 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400/50 hover:text-white transition-colors"
              >
                <Layers className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                <span className="hidden lg:inline">{globalExtras.floorPlanBtn}</span>
              </button>
            )}

            {/* Neighborhood & Commute Intelligence Trigger */}
            {neighborhoodProfile && (
              <button
                type="button"
                data-testid="open-neighborhood-btn"
                onClick={() => setNeighborhoodOpen(true)}
                title={globalExtras.neighborhoodTitle}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900/75 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-emerald-400/50 hover:text-white transition-colors"
              >
                <MapPin className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span className="hidden xl:inline">{globalExtras.neighborhoodBtn}</span>
              </button>
            )}

            {/* 24/7 Multilingual AI Property Concierge (Branded Mode Only) */}
            {!unbrandedMode && (
              <button
                type="button"
                data-testid="open-concierge-btn"
                onClick={() => setConciergeOpen(true)}
                title={globalExtras.conciergeTitle}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/20 transition-colors"
              >
                <MessageSquare className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                <span className="hidden md:inline">{globalExtras.conciergeBtn}</span>
              </button>
            )}

            {/* Lead-Gated "Design My Room" Custom AI Styling (Branded Mode Only) */}
            {!unbrandedMode && (
              <button
                type="button"
                data-testid="open-design-room-btn"
                onClick={() => setDesignRoomOpen(true)}
                title={globalExtras.designMyRoomTitle}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-violet-400/35 bg-violet-500/10 px-2.5 py-1.5 text-xs font-semibold text-violet-100 hover:bg-violet-500/20 transition-colors"
              >
                <Wand2 className="h-3.5 w-3.5 text-violet-300 shrink-0" />
                <span className="hidden xl:inline">{globalExtras.designMyRoomBtn}</span>
              </button>
            )}
          </div>

          {/* Row 2 (Mobile) / Right (Desktop): Auto-Advance Toggle + Single Synchronized Play/Pause + 1-Tap Multilanguage Switcher */}
          <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 w-full sm:w-auto shrink-0">
            {sortedRooms.length > 1 && (
              <button
                type="button"
                data-testid="tour-auto-advance-btn"
                onClick={toggleAutoAdvance}
                aria-pressed={autoTourActive}
                title={strings.dock.autoTooltip}
                className={`inline-flex min-h-[38px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl border px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                  autoTourActive
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100 shadow-sm'
                    : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/30 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    autoTourActive ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                  }`}
                />
                <SkipForward
                  className={`h-3.5 w-3.5 shrink-0 ${
                    autoTourActive ? 'text-emerald-300' : 'text-slate-400'
                  }`}
                />
                <span>{strings.dock.autoLabel}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="tour-play-pause-btn"
              onClick={() => {
                setSmartIntroDismissed(true)
                if (!isAudioDriven && showMotionVideo) {
                  setIsSilentMotionPaused((p) => !p)
                } else {
                  toggleGuidePlayPause()
                }
              }}
              aria-pressed={isAudioDriven ? isAnyVoicePlaying : !isSilentMotionPaused}
              className={`inline-flex min-h-[38px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl border px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
                audioAutoplayBlocked && guideMode !== 'off'
                  ? 'border-cyan-300 text-slate-950 font-bold shadow-md animate-pulse'
                  : isVoiceLoading
                    ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-100'
                    : isAudioDriven
                      ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30'
                      : 'border-white/15 bg-white/5 text-slate-200 hover:border-white/30 hover:bg-white/10'
              }`}
              style={
                audioAutoplayBlocked && guideMode !== 'off'
                  ? { backgroundColor: brandColor }
                  : undefined
              }
            >
              {audioAutoplayBlocked && guideMode !== 'off' ? (
                <>
                  <Volume2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{strings.guideBar.tapToEnableAudio}</span>
                </>
              ) : isVoiceLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300 shrink-0" />
                  <span>{strings.dock.loadingShort}</span>
                </>
              ) : isAudioDriven ? (
                isAnyVoicePlaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
                    <span>{strings.guideBar.pause}</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                    <span>{strings.guideBar.play}</span>
                  </>
                )
              ) : (
                <>
                  <VolumeX className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span>{strings.guideBar.listen}</span>
                </>
              )}
            </button>

            {/* 1-Tap Multilanguage Dropdown (EN · ES · JA · ภาษาไทย) */}
            <div ref={langDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setLangMenuOpen((o) => !o)}
                aria-expanded={langMenuOpen}
                aria-haspopup="listbox"
                aria-label={strings.dock.languageLabel}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-all shadow-sm ${
                  langMenuOpen
                    ? 'border-cyan-400 bg-slate-900 text-white ring-1 ring-cyan-400/40'
                    : 'border-cyan-400/30 bg-slate-900/95 text-slate-100 hover:border-cyan-400/60 hover:bg-slate-800'
                }`}
              >
                <Globe className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                <span className="font-bold uppercase">{currentLangPreset.code}</span>
                <span className="hidden sm:inline text-slate-200">
                  · {currentLangPreset.nativeLabel}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-300 shrink-0" />
              </button>

              <AnimatePresence>
                {langMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.14 }}
                    role="listbox"
                    data-testid="tour-language-dropdown"
                    aria-label={strings.dock.languageLabel}
                    style={{ backgroundColor: '#0f172a' }}
                    className="absolute right-0 bottom-full mb-2 z-50 w-56 max-h-72 overflow-y-auto max-w-[calc(100vw-24px)] rounded-xl border border-cyan-400/35 bg-slate-900 p-1.5 ring-1 ring-white/10 shadow-[0_20px_50px_rgba(2,6,23,0.95)]"
                  >
                    {availableLanguages.map((lang) => {
                      const isActive = guideLanguage === lang.code
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onClick={() => handleChangeLanguage(lang.code)}
                          className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                            isActive
                              ? 'bg-cyan-500/25 text-white font-bold border border-cyan-400/35'
                              : 'text-slate-100 hover:bg-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold">{lang.nativeLabel}</div>
                            <div className="text-[10px] text-slate-300">
                              {lang.label} · {LANGUAGE_UNIT_HINT[lang.code]}
                            </div>
                          </div>
                          {isActive ? (
                            <Check className="h-4 w-4 shrink-0 text-cyan-300" />
                          ) : (
                            <span className="text-[10px] font-bold uppercase text-slate-400">
                              {lang.code}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Organized Tour Menu (All Spaces, Feature Deep-Dives, 360° Views, Scenes, Lifestyle & Audio) */}
        <TourStructuredMenu
          open={menuOpen}
          activeSection={menuSection}
          onSelectSection={setMenuSection}
          onClose={() => setMenuOpen(false)}
          onResetView={handleResetView}
          isDesktopViewport={isMdViewport}
          brandColor={brandColor}
          strings={strings}
          rooms={sortedRooms}
          activeRoom={activeRoom}
          direction={direction}
          getLocalizedRoomName={getLocalizedRoomName}
          getLocalizedPerspectiveLabel={getLocalizedPerspectiveLabel}
          onSelectRoom={(room) => {
            handleSelectRoom(room)
            setMenuOpen(false)
          }}
          onSelectDirection={(dir) => {
            navigateToDirection(dir)
            setMenuOpen(false)
          }}
          activeHighlightId={lifestyleNarrationOverlay?.highlightId ?? null}
          onSelectHighlight={(hl) => {
            playHighlightChapter(hl)
            setMenuOpen(false)
          }}
          sceneMode={sceneMode}
          onSelectSceneMode={handleSelectSceneMode}
          availableStylePresets={availableStylePresets}
          availableEventPresets={availableEventPresets}
          availableAdditionPresets={availableAdditionPresets}
          availableLightingPresets={availableLightingPresets}
          selectedStyle={selectedStyle}
          selectedEvent={selectedEvent}
          selectedAddition={selectedAddition}
          selectedLighting={selectedLighting}
          quickViewOriginal={quickViewOriginal}
          onSelectStyle={(styleId) => {
            handleSelectStyle(styleId)
            setMenuOpen(false)
          }}
          onSelectEvent={(eventId) => {
            handleSelectEvent(eventId)
            setMenuOpen(false)
          }}
          onSelectAddition={(additionId) => {
            handleSelectAddition(additionId)
            setMenuOpen(false)
          }}
          onSelectLighting={handleSelectLighting}
          canCompare={canCompare}
          compareMode={compareMode}
          onToggleCompare={() => {
            setSmartIntroDismissed(true)
            setAutoTourActive(false)
            clearOverviewTimers()
            setQuickViewOriginal(false)
            setCompareMode((c) => !c)
            setMenuOpen(false)
          }}
          hasMotionVideo={Boolean(resolved.motionVideoUrl)}
          preferMotion={preferMotion}
          onToggleMotion={() => setPreferMotion((m) => !m)}
          autoTourActive={autoTourActive}
          onToggleAutoTour={() => {
            toggleAutoAdvance()
            setMenuOpen(false)
          }}
          lifestyleMatches={lifestyleMatches}
          buyerProfile={buyerProfile}
          isLifestyleAudioPlaying={isLifestyleAudioPlaying}
          onApplyLifestyle={(profileId) => {
            applyLifestyleRecommendation(profileId)
            setMenuOpen(false)
          }}
          onToggleLifestyleAudio={(match) =>
            isLifestyleAudioPlaying ? stopLifestyleAudio() : playLifestyleAudio(match)
          }
          onStartSmartIntro={() => {
            setMenuOpen(false)
            startSmartIntro()
          }}
          availableLanguages={availableLanguages}
          guideLanguage={guideLanguage}
          onChangeLanguage={handleChangeLanguage}
          displayUnit={displayUnit}
          onChangeDisplayUnit={setDisplayUnit}
          guideMode={guideMode}
          onChangeGuideMode={(mode) => {
            stopLifestyleAudio()
            setGuideMode(mode)
            if (mode !== 'off') {
              setCaptionsEnabled(true)
            }
          }}
          captionsEnabled={captionsEnabled}
          onToggleCaptions={() => setCaptionsEnabled((v) => !v)}
          musicTracks={musicTracks}
          activeMusicTrackId={activeMusicTrackId}
          onSelectMusicTrack={setActiveMusicTrackId}
          activeSceneSummary={activeSceneSummary}
        />

        {/* Persistent AI Visualization & Architectural Accuracy Disclaimer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[10px] sm:text-[11px] text-slate-400">
          <button
            type="button"
            onClick={() => setDisclosureModalOpen(true)}
            className="inline-flex items-center gap-1.5 text-left hover:text-white transition-colors"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <span>
              <strong className="text-slate-200">{strings.disclosure.footerPrefix}</strong>{' '}
              {strings.disclosure.footerText}
            </span>
          </button>
          {!hideSceneFlowBranding && !unbrandedMode && (
            <span className="inline-flex items-center gap-1 text-slate-400 shrink-0">
              <Sparkles className="h-3 w-3 text-cyan-400" />
              SceneFlow Immersive Tour™
            </span>
          )}
        </div>
      </div>

      {/* AI Visualization & Architectural Grounding Disclosure Modal */}
      <AnimatePresence>
        {disclosureModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => setDisclosureModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label={strings.disclosure.modalTitle}
              className="w-full max-w-lg rounded-2xl border border-white/15 bg-slate-950 p-5 sm:p-6 text-white shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/15 text-cyan-400">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-white">
                      {strings.disclosure.modalTitle}
                    </h3>
                    <p className="text-[11px] text-slate-400">{strings.disclosure.modalSubtitle}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDisclosureModalOpen(false)}
                  aria-label="Close disclosure"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2.5 text-xs leading-relaxed text-slate-300">
                <p>{strings.disclosure.bodyGrounded}</p>
                <p>{strings.disclosure.bodyOriginal}</p>
                {!isMlsStrictMode && (
                  <p>
                    <strong className="text-white">
                      {strings.menuGroups.additionDisclaimerTitle}
                    </strong>{' '}
                    {strings.menuGroups.additionDisclaimerBody}
                  </p>
                )}
              </div>

              {/* California AB 723 / NAR Article 12 Unedited Source Photo Provenance Grid */}
              {activeRoomSourcePhotos.length > 0 && (
                <div
                  data-testid="ab723-source-photos-grid"
                  className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      <Camera className="h-3.5 w-3.5" />
                      {strings.stage.sourceCapturesHeading} ({activeRoomSourcePhotos.length}) ·{' '}
                      {activeRoomDisplayName}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {strings.stage.sourceCapturesBadge}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {activeRoomSourcePhotos.map((photo) => (
                      <a
                        key={photo.direction}
                        href={photo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group relative overflow-hidden rounded-lg border border-white/10 bg-slate-900 aspect-video"
                      >
                        <img
                          src={photo.url}
                          alt={`${activeRoomDisplayName} — ${photo.angleLabel} original photo`}
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                        <span className="absolute bottom-1 left-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                          {photo.angleLabel}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setDisclosureModalOpen(false)}
                  className="rounded-lg px-4 py-2 text-xs font-bold text-slate-950"
                  style={{ backgroundColor: brandColor }}
                >
                  {strings.disclosure.gotItBtn}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* White-Label Built-In Lead Capture Drawer */}
      <AnimatePresence>
        {leadDrawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
            onClick={() => setLeadDrawerOpen(false)}
          >
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              onClick={(e) => e.stopPropagation()}
              aria-label="Property Inquiry Form"
              className="flex h-full w-full max-w-md flex-col border-l border-white/15 bg-slate-950 text-white shadow-2xl"
            >
              {/* Drawer Header */}
              <div className="flex items-start justify-between gap-3 border-b border-white/10 p-5">
                <div>
                  {tour.branding?.agencyName && (
                    <p
                      className="text-xs font-semibold uppercase tracking-wider"
                      style={{ color: brandColor }}
                    >
                      {tour.branding.agencyName}
                    </p>
                  )}
                  <h2 className="mt-0.5 text-lg font-bold text-white">{ctaLabel}</h2>
                  <p className="mt-1 text-xs text-slate-400">{tour.title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setLeadDrawerOpen(false)}
                  aria-label="Close inquiry drawer"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 overflow-y-auto p-5">
                <div className="mb-5 rounded-xl border border-cyan-500/25 bg-slate-900/90 p-3.5 text-xs space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                    {strings.lead.contextHeader}
                  </p>
                  <p className="text-xs leading-relaxed text-slate-200">{buyerContextSummary}</p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white">
                      {activeRoomDisplayName || 'Property Overview'}
                    </span>
                    <span
                      className="rounded-md px-2 py-0.5 text-[11px] font-medium text-white"
                      style={{ backgroundColor: `${brandColor}30`, color: brandColor }}
                    >
                      {activeSceneSummary}
                    </span>
                    {buyerProfile !== 'explorer' && activeBuyerMatch && (
                      <span className="rounded-md border border-violet-400/35 bg-violet-500/20 px-2 py-0.5 text-[11px] font-medium text-violet-200">
                        {activeBuyerMatch.label}
                      </span>
                    )}
                  </div>
                </div>

                {leadSuccessMsg ? (
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
                    <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
                    <h3 className="mt-3 text-base font-semibold text-white">
                      {strings.lead.receivedTitle}
                    </h3>
                    <p className="mt-2 text-sm text-slate-300">{leadSuccessMsg}</p>
                    {(tour.branding?.agentName ||
                      tour.branding?.agentPhone ||
                      tour.branding?.agentEmail) && (
                      <div className="mt-5 rounded-xl border border-white/10 bg-slate-950/70 p-3 text-left text-xs space-y-1">
                        {tour.branding.agentName && (
                          <p className="font-semibold text-white">{tour.branding.agentName}</p>
                        )}
                        {tour.branding.agentTitle && (
                          <p className="text-slate-400">{tour.branding.agentTitle}</p>
                        )}
                        {tour.branding.agentPhone && (
                          <a
                            href={`tel:${tour.branding.agentPhone}`}
                            className="flex items-center gap-1.5 text-slate-200 hover:underline pt-1"
                          >
                            <Phone className="h-3.5 w-3.5" style={{ color: brandColor }} />
                            {tour.branding.agentPhone}
                          </a>
                        )}
                        {tour.branding.agentEmail && (
                          <a
                            href={`mailto:${tour.branding.agentEmail}`}
                            className="flex items-center gap-1.5 text-slate-200 hover:underline"
                          >
                            <Mail className="h-3.5 w-3.5" style={{ color: brandColor }} />
                            {tour.branding.agentEmail}
                          </a>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setLeadDrawerOpen(false)}
                      className="mt-5 w-full rounded-lg py-2.5 text-sm font-semibold text-slate-950"
                      style={{ backgroundColor: brandColor }}
                    >
                      {strings.lead.returnBtn}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleLeadSubmit} className="space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-300">
                        {strings.lead.howCanWeHelp}
                      </label>
                      <div className="grid grid-cols-1 gap-2">
                        {inquiryOptionsList.map((opt) => {
                          const active = inquiryType === opt.id
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setInquiryType(opt.id)}
                              className={`rounded-xl border p-2.5 text-left transition-all ${
                                active
                                  ? 'bg-white/10 text-white'
                                  : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                              }`}
                              style={active ? { borderColor: brandColor } : undefined}
                            >
                              <div className="text-xs font-semibold">{opt.label}</div>
                              <div className="text-[11px] text-slate-400">{opt.description}</div>
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="pt-buyer-name"
                        className="mb-1 block text-xs font-medium text-slate-300"
                      >
                        {strings.lead.fullName}
                      </label>
                      <input
                        id="pt-buyer-name"
                        type="text"
                        required
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                        placeholder={strings.lead.namePlaceholder}
                        className="w-full rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="pt-buyer-email"
                        className="mb-1 block text-xs font-medium text-slate-300"
                      >
                        {strings.lead.email}
                      </label>
                      <input
                        id="pt-buyer-email"
                        type="email"
                        required
                        value={buyerEmail}
                        onChange={(e) => setBuyerEmail(e.target.value)}
                        placeholder={strings.lead.emailPlaceholder}
                        className="w-full rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="pt-buyer-phone"
                        className="mb-1 block text-xs font-medium text-slate-300"
                      >
                        {strings.lead.phone}
                      </label>
                      <input
                        id="pt-buyer-phone"
                        type="text"
                        value={buyerPhone}
                        onChange={(e) => setBuyerPhone(e.target.value)}
                        placeholder={strings.lead.phonePlaceholder}
                        className="w-full rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="pt-buyer-message"
                        className="mb-1 block text-xs font-medium text-slate-300"
                      >
                        {strings.lead.notes}
                      </label>
                      <textarea
                        id="pt-buyer-message"
                        rows={3}
                        value={buyerMessage}
                        onChange={(e) => setBuyerMessage(e.target.value)}
                        placeholder={strings.lead.notesPlaceholder}
                        className="w-full rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>

                    {leadError && (
                      <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                        {leadError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={leadSubmitting}
                      className="flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold text-slate-950 shadow-lg transition-all hover:brightness-110 disabled:opacity-60"
                      style={{ backgroundColor: brandColor }}
                    >
                      {leadSubmitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          {strings.lead.sending}
                        </>
                      ) : (
                        <>
                          <Send className="h-4 w-4" />
                          {strings.lead.sendRequest}
                        </>
                      )}
                    </button>

                    {tour.branding?.ctaUrl && (
                      <a
                        href={tour.branding.ctaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {strings.lead.openListingWebsite}
                      </a>
                    )}
                  </form>
                )}

                {/* Agent Card at Bottom of Drawer */}
                {(tour.branding?.agentName || tour.branding?.agentPhone) && !leadSuccessMsg && (
                  <div className="mt-6 flex items-center gap-3 rounded-xl border border-white/10 bg-slate-900/60 p-3">
                    {tour.branding.agentPhotoUrl ? (
                      <img
                        src={tour.branding.agentPhotoUrl}
                        alt={tour.branding.agentName || 'Agent'}
                        className="h-10 w-10 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10">
                        <MessageSquare className="h-4 w-4" style={{ color: brandColor }} />
                      </div>
                    )}
                    <div className="min-w-0 text-xs">
                      {tour.branding.agentName && (
                        <p className="font-semibold text-white truncate">
                          {tour.branding.agentName}
                        </p>
                      )}
                      {tour.branding.agentTitle && (
                        <p className="text-slate-400 truncate">{tour.branding.agentTitle}</p>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {tour.branding.agentPhone && (
                          <a
                            href={`tel:${tour.branding.agentPhone}`}
                            className="text-slate-300 hover:text-white"
                          >
                            {tour.branding.agentPhone}
                          </a>
                        )}
                        {tour.branding.agentLineId && (
                          <a
                            href={
                              tour.branding.agentLineId.startsWith('http')
                                ? tour.branding.agentLineId
                                : `https://line.me/ti/p/~${encodeURIComponent(tour.branding.agentLineId.replace(/^@/, ''))}`
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/30"
                          >
                            LINE: {tour.branding.agentLineId}
                          </a>
                        )}
                        {tour.branding.agentWhatsapp && (
                          <a
                            href={
                              tour.branding.agentWhatsapp.startsWith('http')
                                ? tour.branding.agentWhatsapp
                                : `https://wa.me/${tour.branding.agentWhatsapp.replace(/[^\d]/g, '')}`
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded bg-green-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-green-300 hover:bg-green-500/30"
                          >
                            WhatsApp
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Interactive 2D Floor Plan & Room Minimap Overlay */}
      <InteractiveFloorPlanOverlay
        open={floorPlanOpen}
        onClose={() => setFloorPlanOpen(false)}
        floorPlan={resolvedFloorPlan}
        activeRoomId={activeRoom?.id || ''}
        roomNameMap={localizedRoomNameMap}
        onSelectRoom={(targetId) => {
          const target = sortedRooms.find((r) => r.id === targetId)
          if (target) {
            handleSelectRoom(target)
            trackBuyerEvent({
              eventType: 'floorplan_click',
              roomId: target.id,
              roomName: target.name,
            })
          }
        }}
        language={guideLanguage}
        displayUnit={displayUnit}
        brandColor={brandColor}
      />

      {/* AI Neighborhood & Commute Intelligence Modal */}
      {neighborhoodProfile && (
        <NeighborhoodIntelligenceModal
          open={neighborhoodOpen}
          onClose={() => setNeighborhoodOpen(false)}
          profile={neighborhoodProfile}
          address={tour.propertyAddress}
          language={guideLanguage}
          brandColor={brandColor}
        />
      )}

      {/* 24/7 Multilingual AI Property Concierge (Branded Mode Only) */}
      {!unbrandedMode && (
        <PropertyConciergeDrawer
          open={conciergeOpen}
          onClose={() => setConciergeOpen(false)}
          slug={tour.slug}
          activeRoomId={activeRoom?.id || ''}
          language={guideLanguage}
          brandColor={brandColor}
          sessionId={telemetrySessionIdRef.current}
          onOpenScheduleShowing={() => {
            resetLeadForm()
            setLeadDrawerOpen(true)
          }}
        />
      )}

      {/* Lead-Gated "Buyer Design My Room" Custom AI Styling Modal (Branded Mode Only) */}
      {!unbrandedMode && activeRoom && (
        <BuyerDesignMyRoomModal
          open={designRoomOpen}
          onClose={() => setDesignRoomOpen(false)}
          slug={tour.slug}
          roomId={activeRoom.id}
          roomName={activeRoomDisplayName}
          language={guideLanguage}
          brandColor={brandColor}
          sessionId={telemetrySessionIdRef.current}
        />
      )}
    </div>
  )
}

export default InteractivePropertyPlayer

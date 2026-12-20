import {
  DEMO_EXTRA_PERSPECTIVE_LABELS,
  DEMO_EXTRA_ROOM_NAMES,
} from './demoDeepContent'
import {
  ALL_PROPERTY_LANGUAGE_CODES,
  EXPANDED_LANG_PATCHES,
  GLOBAL_FEATURE_STRINGS,
  isRtlPropertyLanguage,
  normalizePropertyLanguageCode,
  type ExpandedLangPatch,
  type GlobalFeatureStrings,
} from './globalPlayerLanguages'
import type {
  CompassDirection,
  CorePropertyLanguageCode,
  PropertyAdditionId,
  PropertyCurrencyCode,
  PropertyEventId,
  PropertyLanguageCode,
  PropertyLightingId,
  PropertyRoom360DecorLayer,
  PropertyRoom360Hotspot,
  PropertyRoom360LivingExperience,
  PropertySpecs,
  PropertyStyleId,
} from './types'

export {
  ALL_PROPERTY_LANGUAGE_CODES,
  GLOBAL_FEATURE_STRINGS,
  isRtlPropertyLanguage,
  normalizePropertyLanguageCode,
  type GlobalFeatureStrings,
}

export function getPlayerGlobalExtras(lang: PropertyLanguageCode): GlobalFeatureStrings {
  return GLOBAL_FEATURE_STRINGS[lang] ?? GLOBAL_FEATURE_STRINGS.en
}

export type DisplayLocaleUnit =
  | 'usd_sqft'
  | 'eur_sqm'
  | 'jpy_sqm'
  | 'thb_sqm'
  | 'cny_sqm'
  | 'aed_sqm'
  | 'krw_sqm'
  | 'brl_sqm'
  | 'rub_sqm'

export const DEFAULT_UNIT_BY_LANGUAGE: Record<PropertyLanguageCode, DisplayLocaleUnit> = {
  en: 'usd_sqft',
  es: 'eur_sqm',
  ja: 'jpy_sqm',
  th: 'thb_sqm',
  zh: 'cny_sqm',
  ar: 'aed_sqm',
  fr: 'eur_sqm',
  de: 'eur_sqm',
  ko: 'krw_sqm',
  pt: 'brl_sqm',
  ru: 'rub_sqm',
}

export const DISPLAY_UNIT_OPTIONS: readonly {
  id: DisplayLocaleUnit
  label: string
  shortLabel: string
}[] = [
  { id: 'usd_sqft', label: 'USD · Sq Ft', shortLabel: 'USD·ft²' },
  { id: 'eur_sqm', label: 'EUR · m²', shortLabel: 'EUR·m²' },
  { id: 'jpy_sqm', label: 'JPY · m²', shortLabel: 'JPY·m²' },
  { id: 'thb_sqm', label: 'THB · ตร.ม.', shortLabel: 'THB·ตร.ม.' },
  { id: 'cny_sqm', label: 'CNY · ㎡', shortLabel: 'CNY·㎡' },
  { id: 'aed_sqm', label: 'AED · م²', shortLabel: 'AED·م²' },
  { id: 'krw_sqm', label: 'KRW · ㎡', shortLabel: 'KRW·㎡' },
  { id: 'brl_sqm', label: 'BRL · m²', shortLabel: 'BRL·m²' },
  { id: 'rub_sqm', label: 'RUB · м²', shortLabel: 'RUB·м²' },
] as const

const APPROX_USD_PER_UNIT: Record<PropertyCurrencyCode, number> = {
  USD: 1,
  THB: 1 / 34.5,
  EUR: 1 / 0.92,
  JPY: 1 / 152,
  GBP: 1.27,
  SGD: 0.74,
  AED: 1 / 3.67,
  CNY: 1 / 7.25,
  KRW: 1 / 1380,
  BRL: 1 / 5.7,
  RUB: 1 / 96,
}

const UNIT_TO_CURRENCY: Record<DisplayLocaleUnit, PropertyCurrencyCode> = {
  usd_sqft: 'USD',
  eur_sqm: 'EUR',
  jpy_sqm: 'JPY',
  thb_sqm: 'THB',
  cny_sqm: 'CNY',
  aed_sqm: 'AED',
  krw_sqm: 'KRW',
  brl_sqm: 'BRL',
  rub_sqm: 'RUB',
}

export function formatNativeCurrencyAmount(
  amount: number,
  currency: PropertyCurrencyCode
): string {
  const rounded = Math.round(amount)
  if (currency === 'THB') return `฿${new Intl.NumberFormat('th-TH').format(rounded)}`
  if (currency === 'JPY') return `¥${new Intl.NumberFormat('ja-JP').format(rounded)}`
  if (currency === 'EUR') return `€${new Intl.NumberFormat('de-DE').format(rounded)}`
  if (currency === 'GBP') return `£${new Intl.NumberFormat('en-GB').format(rounded)}`
  if (currency === 'SGD') return `S$${new Intl.NumberFormat('en-SG').format(rounded)}`
  if (currency === 'AED') return `AED ${new Intl.NumberFormat('en-US').format(rounded)}`
  if (currency === 'CNY') return `¥${new Intl.NumberFormat('zh-CN').format(rounded)}`
  if (currency === 'KRW') return `₩${new Intl.NumberFormat('ko-KR').format(rounded)}`
  if (currency === 'BRL') return `R$${new Intl.NumberFormat('pt-BR').format(rounded)}`
  if (currency === 'RUB') return `₽${new Intl.NumberFormat('ru-RU').format(rounded)}`
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(rounded)
}

export function formatLocalizedListingPrice(
  priceUsdOrSpecs?: number | PropertySpecs | null,
  unit: DisplayLocaleUnit = 'usd_sqft'
): string | null {
  let baseUsd: number | null = null
  let nativeCurrency: PropertyCurrencyCode | null = null
  let nativeAmount: number | null = null

  if (typeof priceUsdOrSpecs === 'number') {
    baseUsd = priceUsdOrSpecs
  } else if (priceUsdOrSpecs && typeof priceUsdOrSpecs === 'object') {
    nativeCurrency = priceUsdOrSpecs.currency ?? null
    nativeAmount =
      priceUsdOrSpecs.priceAmount != null && Number.isFinite(priceUsdOrSpecs.priceAmount)
        ? priceUsdOrSpecs.priceAmount
        : null
    if (nativeCurrency && nativeAmount && nativeAmount > 0) {
      if (UNIT_TO_CURRENCY[unit] === nativeCurrency) {
        return formatNativeCurrencyAmount(nativeAmount, nativeCurrency)
      }
      baseUsd = nativeAmount * (APPROX_USD_PER_UNIT[nativeCurrency] ?? 1)
    } else if (priceUsdOrSpecs.priceUsd != null && Number.isFinite(priceUsdOrSpecs.priceUsd)) {
      baseUsd = priceUsdOrSpecs.priceUsd
    }
  }

  if (baseUsd == null || !Number.isFinite(baseUsd) || baseUsd <= 0) return null
  if (unit === 'eur_sqm') {
    const eur = Math.round(baseUsd * 0.92)
    return `~€${new Intl.NumberFormat('de-DE').format(eur)}`
  }
  if (unit === 'jpy_sqm') {
    const jpy = Math.round((baseUsd * 152) / 1_000_000) * 1_000_000
    return `~¥${new Intl.NumberFormat('ja-JP').format(jpy)}`
  }
  if (unit === 'thb_sqm') {
    const thb = Math.round((baseUsd * 34.5) / 100_000) * 100_000
    return `~฿${new Intl.NumberFormat('th-TH').format(thb)}`
  }
  if (unit === 'cny_sqm') {
    const cny = Math.round((baseUsd * 7.25) / 10_000) * 10_000
    return `~¥${new Intl.NumberFormat('zh-CN').format(cny)}`
  }
  if (unit === 'aed_sqm') {
    const aed = Math.round((baseUsd * 3.67) / 10_000) * 10_000
    return `~AED ${new Intl.NumberFormat('en-US').format(aed)}`
  }
  if (unit === 'krw_sqm') {
    const krw = Math.round((baseUsd * 1380) / 1_000_000) * 1_000_000
    return `~₩${new Intl.NumberFormat('ko-KR').format(krw)}`
  }
  if (unit === 'brl_sqm') {
    const brl = Math.round((baseUsd * 5.7) / 10_000) * 10_000
    return `~R$${new Intl.NumberFormat('pt-BR').format(brl)}`
  }
  if (unit === 'rub_sqm') {
    const rub = Math.round((baseUsd * 96) / 100_000) * 100_000
    return `~₽${new Intl.NumberFormat('ru-RU').format(rub)}`
  }
  const usdFormatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(baseUsd)
  return nativeCurrency && nativeCurrency !== 'USD' ? `~${usdFormatted}` : usdFormatted
}

export function formatLocalizedArea(
  sqftOrSpecs?: number | PropertySpecs | null,
  unit: DisplayLocaleUnit = 'usd_sqft'
): { value: string; label: string } | null {
  let sqft: number | null = null
  let nativeSqm: number | null = null

  if (typeof sqftOrSpecs === 'number') {
    sqft = sqftOrSpecs
  } else if (sqftOrSpecs && typeof sqftOrSpecs === 'object') {
    if (sqftOrSpecs.areaSqm != null && Number.isFinite(sqftOrSpecs.areaSqm) && sqftOrSpecs.areaSqm > 0) {
      nativeSqm = sqftOrSpecs.areaSqm
    }
    if (sqftOrSpecs.sqft != null && Number.isFinite(sqftOrSpecs.sqft) && sqftOrSpecs.sqft > 0) {
      sqft = sqftOrSpecs.sqft
    }
  }

  if (nativeSqm == null && sqft == null) return null

  if (unit !== 'usd_sqft') {
    const sqm = nativeSqm != null ? Math.round(nativeSqm) : Math.round((sqft || 0) * 0.092903)
    const unitLabel =
      unit === 'thb_sqm'
        ? 'ตร.ม.'
        : unit === 'cny_sqm' || unit === 'krw_sqm'
          ? '㎡'
          : unit === 'aed_sqm'
            ? 'م²'
            : unit === 'rub_sqm'
              ? 'м²'
              : 'm²'
    return { value: new Intl.NumberFormat('en-US').format(sqm), label: unitLabel }
  }
  const outSqft = sqft != null ? Math.round(sqft) : Math.round((nativeSqm || 0) * 10.7639)
  return { value: new Intl.NumberFormat('en-US').format(outSqft), label: 'Sq Ft' }
}

export function formatLocalizedCostRange(
  minUsd: number | undefined,
  maxUsd: number | undefined,
  unit: DisplayLocaleUnit = 'usd_sqft',
  fallback?: string
): string | null {
  if (!minUsd || !maxUsd) return fallback ?? null
  if (unit === 'thb_sqm') {
    const minM = ((minUsd * 34.5) / 1_000_000).toFixed(1)
    const maxM = ((maxUsd * 34.5) / 1_000_000).toFixed(1)
    return `ประมาณ ฿${minM}M–฿${maxM}M`
  }
  if (unit === 'eur_sqm') {
    const minK = Math.round((minUsd * 0.92) / 1000)
    const maxK = Math.round((maxUsd * 0.92) / 1000)
    return `Est. €${minK}K–€${maxK}K`
  }
  if (unit === 'jpy_sqm') {
    const minM = Math.round((minUsd * 152) / 1_000_000)
    const maxM = Math.round((maxUsd * 152) / 1_000_000)
    return `目安 ¥${minM}M–¥${maxM}M`
  }
  if (unit === 'cny_sqm') {
    const minW = Math.round((minUsd * 7.25) / 10_000)
    const maxW = Math.round((maxUsd * 7.25) / 10_000)
    return `约 ¥${minW}万–¥${maxW}万`
  }
  if (unit === 'aed_sqm') {
    const minK = Math.round((minUsd * 3.67) / 1000)
    const maxK = Math.round((maxUsd * 3.67) / 1000)
    return `AED ${minK}K–${maxK}K`
  }
  if (unit === 'krw_sqm') {
    const minM = Math.round((minUsd * 1380) / 1_000_000)
    const maxM = Math.round((maxUsd * 1380) / 1_000_000)
    return `약 ₩${minM}M–₩${maxM}M`
  }
  if (unit === 'brl_sqm') {
    const minK = Math.round((minUsd * 5.7) / 1000)
    const maxK = Math.round((maxUsd * 5.7) / 1000)
    return `Est. R$${minK}K–R$${maxK}K`
  }
  if (unit === 'rub_sqm') {
    const minM = ((minUsd * 96) / 1_000_000).toFixed(1)
    const maxM = ((maxUsd * 96) / 1_000_000).toFixed(1)
    return `Около ₽${minM}M–₽${maxM}M`
  }
  return fallback || `Est. $${Math.round(minUsd / 1000)}K–$${Math.round(maxUsd / 1000)}K`
}

export interface PlayerLocalizedStrings {
  compassFull: Record<CompassDirection, string>
  header: {
    inquireShort: string
    specs: string
    beds: string
    baths: string
    refPrefix: string
    approxLocalized: string
    previewBadge: string
  }
  stage: {
    aiEnhancedShort: string
    originalShort: string
    verifiedOriginalFull: string
    verified360AsIs: string
    sourcePhotosShort: string
    sourcePhotosFull: string
    mode360Live: string
    mode360View: string
    decor360Prefix: string
    realRoomAsIs: string
    virtuallyStagedShort: string
    virtuallyStagedDecorDisclosure: string
    virtualDeclutterDisclosure: string
    conceptBadge: string
    compare360BeforeAfter: string
    exitCompare360Wipe: string
    loading360Panorama: string
    switching360Decor: string
    sourceCapturesHeading: string
    sourceCapturesBadge: string
    livingMotionPrefix: string
    returnTo360Orbit: string
    livingMotionDisclosure: string
    compare: string
    exitCompare: string
    viewOriginal: string
    viewingOriginal: string
    motion: string
    still: string
    originalPhotoLabel: string
    aiVisionLabel: string
    panningPrefix: string
    remodelConceptBadge: string
    noPerspectiveTitle: string
    noPerspectiveHint: string
  }
  intro: {
    title: string
    subtitle: string
    startBtn: string
    exploreBtn: string
  }
  guideBar: {
    voiceGuide: string
    agentSync: string
    silentCaptions: string
    guideOff: string
    play: string
    pause: string
    listen: string
    replay: string
    tapToEnableAudio: string
    hideCaptions: string
    showCaptions: string
    turnOffGuide: string
  }
  dock: {
    tourMenu: string
    spacesLabel: string
    deepDiveLabel: string
    languageLabel: string
    guideLabel: string
    activeModePrefix: string
    closeMenu: string
    applyAndView: string
    resetView: string
    autoLabel: string
    autoTooltip: string
    loadingAudio: string
    loadingShort: string
    clipPrefix: string
    prevSpace: string
    nextSpace: string
    lookLeft: string
    lookRight: string
    shareLabel: string
    copyLink: string
    linkCopied: string
  }
  menuSections: {
    spaces: { title: string; shortTitle: string; helper: string }
    scenes: { title: string; shortTitle: string; helper: string }
    lifestyle: { title: string; shortTitle: string; helper: string }
    audio: { title: string; shortTitle: string; helper: string }
  }
  menuGroups: {
    selectSpace: string
    cameraAnglesIn: string
    sceneMode: string
    sceneModeHelper: string
    atmosphereAndTools: string
    lighting: string
    playbackAndCompare: string
    guidedAutoTour: string
    guidedAutoTourDesc: string
    beforeAfterCompare: string
    beforeAfterCompareDesc: string
    motionLoops: string
    motionLoopsDesc: string
    lifestyleHelper: string
    advisorAudio: string
    language: string
    currencyAndUnits: string
    guideAndCaptions: string
    closedCaptions: string
    ambientMusic: string
    ambientMusicHint: string
    musicOff: string
    guideOff: string
    guideVoice: string
    guideAgent: string
    inspectingOriginal: string
    openSplitCompare: string
    additionDisclaimerTitle: string
    additionDisclaimerBody: string
  }
  sceneModes: {
    original: { label: string; shortLabel: string; desc: string }
    redesign: { label: string; shortLabel: string; desc: string }
    events: { label: string; shortLabel: string; desc: string }
    additions: { label: string; shortLabel: string; desc: string }
  }
  styles: Record<PropertyStyleId, { label: string; shortLabel: string }>
  events: Record<PropertyEventId, { label: string; shortLabel: string }>
  additions: Record<PropertyAdditionId, { label: string; shortLabel: string }>
  lighting: Record<PropertyLightingId, string>
  musicLabels: Record<string, string>
  demoRoomNames: Record<string, string>
  demoPerspectiveLabels: Record<string, Record<CompassDirection, string>>
  disclosure: {
    footerPrefix: string
    footerText: string
    modalTitle: string
    modalSubtitle: string
    bodyGrounded: string
    bodyOriginal: string
    gotItBtn: string
  }
  lead: {
    contextHeader: string
    howCanWeHelp: string
    fullName: string
    namePlaceholder: string
    email: string
    emailPlaceholder: string
    phone: string
    phonePlaceholder: string
    notes: string
    notesPlaceholder: string
    sendRequest: string
    sending: string
    receivedTitle: string
    returnBtn: string
    openListingWebsite: string
    requiredError: string
    inquiryOptions: {
      schedule_showing: { label: string; desc: string }
      renovation_quote: { label: string; desc: string }
      financing_info: { label: string; desc: string }
      general: { label: string; desc: string }
    }
  }
}

const CORE_PLAYER_I18N: Record<CorePropertyLanguageCode, PlayerLocalizedStrings> = {
  en: {
    compassFull: { N: 'North', E: 'East', S: 'South', W: 'West' },
    header: {
      inquireShort: 'Inquire',
      specs: 'Specs',
      beds: 'Beds',
      baths: 'Baths',
      refPrefix: 'Ref #',
      approxLocalized: '(Approx. localized)',
      previewBadge: 'Preview',
    },
    stage: {
      aiEnhancedShort: 'AI Vision',
      originalShort: 'Original',
      verifiedOriginalFull: 'Verified Original Photo',
      verified360AsIs: 'Verified Real Capture · 360° As-Is',
      sourcePhotosShort: '{count} Photos',
      sourcePhotosFull: '{count} Source Photos',
      mode360Live: '360° Live',
      mode360View: '360° Room View',
      decor360Prefix: '360° Decor:',
      realRoomAsIs: 'Real Room (As-Is)',
      virtuallyStagedShort: 'Virtually Staged',
      virtuallyStagedDecorDisclosure: 'Virtually Staged · Removable Decor Only',
      virtualDeclutterDisclosure: 'Virtually Decluttered · Personal Items Removed',
      conceptBadge: 'Concept',
      compare360BeforeAfter: '360° Before/After',
      exitCompare360Wipe: 'Exit 360° Wipe',
      loading360Panorama: 'Loading 360° Room Panorama...',
      switching360Decor: 'Switching 360° Decor...',
      sourceCapturesHeading: 'Unedited Source Captures',
      sourceCapturesBadge: 'MLS / AB 723 Original Reference',
      livingMotionPrefix: 'Living Motion:',
      returnTo360Orbit: 'Return to 360° Orbit',
      livingMotionDisclosure: 'Living Experience · Illustrative Lifestyle Motion',
      compare: 'Compare',
      exitCompare: 'Exit Compare',
      viewOriginal: 'View Original',
      viewingOriginal: 'Viewing Original',
      motion: 'Motion',
      still: 'Still',
      originalPhotoLabel: 'Original Property Photo',
      aiVisionLabel: 'AI Vision',
      panningPrefix: 'Panning',
      remodelConceptBadge: 'Illustrative Remodel Concept',
      noPerspectiveTitle: 'No perspective uploaded for this view',
      noPerspectiveHint: 'Rotate the compass to inspect other walls or upload a photo in Studio Builder.',
    },
    intro: {
      title: '30–60s/Space Guided Overview Tour with Voice & Agent Sync',
      subtitle: 'Pans 3–10 architectural clips per space with detailed room & feature narration, then auto-advances.',
      startBtn: 'Start Tour',
      exploreBtn: 'Dismiss',
    },
    guideBar: {
      voiceGuide: 'Voice Guide',
      agentSync: 'Agent Sync',
      silentCaptions: 'Captions',
      guideOff: 'Guide Off',
      play: 'Play',
      pause: 'Pause',
      listen: 'Listen',
      replay: 'Replay',
      tapToEnableAudio: 'Tap to hear narration',
      hideCaptions: 'Hide CC',
      showCaptions: 'CC',
      turnOffGuide: 'Mute',
    },
    dock: {
      tourMenu: 'Tour Menu',
      spacesLabel: 'Spaces',
      deepDiveLabel: 'Feature Deep-Dives',
      languageLabel: 'Language',
      guideLabel: 'Guide',
      activeModePrefix: 'Active',
      closeMenu: 'Close',
      applyAndView: 'View Scene',
      resetView: 'Reset View',
      autoLabel: 'Auto',
      autoTooltip: 'Automatically advance to the next space when audio finishes',
      loadingAudio: 'Loading audio…',
      loadingShort: 'Loading…',
      clipPrefix: 'Clip',
      prevSpace: 'Previous space',
      nextSpace: 'Next space',
      lookLeft: 'Look 90° left',
      lookRight: 'Look 90° right',
      shareLabel: 'Share',
      copyLink: 'Copy tour link',
      linkCopied: 'Link copied!',
    },
    menuSections: {
      spaces: {
        title: 'Spaces & Angles',
        shortTitle: 'Spaces',
        helper: 'Choose a space in the home, then inspect each N / E / S / W camera view.',
      },
      scenes: {
        title: 'Design & Scenes',
        shortTitle: 'Scenes',
        helper: 'Select one visual mode (Original, AI Redesign, Live Events, or Additions) and adjust lighting.',
      },
      lifestyle: {
        title: 'Lifestyle Match',
        shortTitle: 'Lifestyle',
        helper: 'Pick how you plan to live here to jump straight to tailored spaces, scenes, and advisor audio.',
      },
      audio: {
        title: 'Guide & Language',
        shortTitle: 'Audio',
        helper: 'Switch tour language, currency/units, voice narration, on-camera advisor, captions, and music.',
      },
    },
    menuGroups: {
      selectSpace: '1. Choose Property Space',
      cameraAnglesIn: '2. Camera Views inside',
      sceneMode: '1. Visual Mode (Choose One)',
      sceneModeHelper: 'Switch cleanly between unedited listing photos, AI redesigns, hosting events, or structural add-ons.',
      atmosphereAndTools: '2. Atmosphere & View Tools',
      lighting: 'Time of Day & Lighting',
      playbackAndCompare: 'Interactive Tools',
      guidedAutoTour: 'Guided Auto-Tour',
      guidedAutoTourDesc: 'Automatically rotate views & advance rooms with narration',
      beforeAfterCompare: 'Split-Screen Compare',
      beforeAfterCompareDesc: 'Drag divider between unedited original photo and AI vision',
      motionLoops: 'Cinema Motion Loops',
      motionLoopsDesc: 'Play subtle Veo architectural motion & 90° camera pans',
      lifestyleHelper: 'Curated presets jump to the ideal room, lighting, scene, and advisor commentary.',
      advisorAudio: 'Advisor Audio',
      language: '1. Tour Language (UI + Narration)',
      currencyAndUnits: '2. Currency & Floor Area Units',
      guideAndCaptions: '3. Advisor Guide & Captions',
      closedCaptions: 'Closed Captions (CC)',
      ambientMusic: '4. Ambient Music',
      ambientMusicHint: 'Auto-ducks smoothly when advisor speaks',
      musicOff: 'Off',
      guideOff: 'Silent',
      guideVoice: 'Voice',
      guideAgent: 'Agent Video',
      inspectingOriginal: 'Viewing verified, unaltered original listing photography.',
      openSplitCompare: 'Open Split Compare',
      additionDisclaimerTitle: 'Illustrative Concept Range:',
      additionDisclaimerBody: 'Non-binding concept estimates only — subject to local building codes, zoning, juristic/strata/HOA rules, and licensed contractor bids.',
    },
    sceneModes: {
      original: { label: 'As-Is Original', shortLabel: 'Original', desc: 'Unaltered listing photos' },
      redesign: { label: 'AI Redesign', shortLabel: 'Redesign', desc: 'Interior style concepts' },
      events: { label: 'Live Events', shortLabel: 'Events', desc: 'Hosting & entertaining flow' },
      additions: { label: 'Additions', shortLabel: 'Additions', desc: 'Structural concept upgrades' },
    },
    styles: {
      as_is: { label: 'Original (As-Is)', shortLabel: 'Original' },
      vacant_declutter: { label: 'Virtual Declutter (Empty)', shortLabel: 'Decluttered' },
      modern_coastal: { label: 'Modern Coastal', shortLabel: 'Coastal' },
      warm_transitional: { label: 'Warm Transitional', shortLabel: 'Transitional' },
      chefs_remodel: { label: "Chef's Remodel", shortLabel: 'Remodel' },
      luxury_contemporary: { label: 'Luxury Contemporary', shortLabel: 'Contemporary' },
      scandinavian_minimal: { label: 'Scandinavian Minimal', shortLabel: 'Scandi' },
      mediterranean_villa: { label: 'Mediterranean Villa', shortLabel: 'Villa' },
      japandi_zen: { label: 'Organic Japandi', shortLabel: 'Japandi' },
      old_money_estate: { label: 'European Estate', shortLabel: 'European' },
    },
    events: {
      none: { label: 'No Event (Quiet Space)', shortLabel: 'Quiet Space' },
      family_gathering: { label: 'Family Gathering', shortLabel: 'Family Gathering' },
      cocktail_party: { label: 'Sunset Cocktail Party', shortLabel: 'Cocktail Party' },
      private_dinner: { label: 'Private Chef Dinner', shortLabel: 'Chef Dinner' },
      holiday_celebration: { label: 'Holiday Celebration', shortLabel: 'Holiday Party' },
    },
    additions: {
      none: { label: 'Existing Footprint', shortLabel: 'Existing' },
      wine_cellar_bar: { label: '+ Glass Wine Wall & Bar', shortLabel: '+ Wine Bar' },
      outdoor_kitchen: { label: '+ Pergola & Outdoor Kitchen', shortLabel: '+ Outdoor Kitchen' },
      glass_sunroom: { label: '+ Glass Sunroom Pavilion', shortLabel: '+ Glass Sunroom' },
      infinity_pool: { label: '+ Infinity Pool & Fire Lounge', shortLabel: '+ Pool & Firepit' },
      adu_casita: { label: '+ Detached Guest Casita / ADU', shortLabel: '+ Guest Casita' },
    },
    lighting: {
      daylight: 'Daylight',
      golden_hour: 'Golden Hour',
      twilight: 'Twilight',
    },
    musicLabels: {
      coastal_ambient: 'Coastal Acoustic',
      twilight_lounge: 'Twilight Lounge',
      morning_zen: 'Morning Zen',
    },
    demoRoomNames: {
      'room-aerial-demo': 'Coastal Aerial & Arrival',
      'room-great-room-demo': 'Oceanfront Great Room',
      'room-kitchen-demo': "Chef's Kitchen Remodel",
      'room-primary-suite-demo': 'Primary Ocean Suite',
      'room-terrace-demo': 'Infinity Pool & Guest Casita Terrace',
      'condo-living': 'Open Living Room & Dining Alcove',
      'condo-kitchen': 'Updated Quartz Kitchen & Bar',
      'condo-primary': 'Primary Bedroom & En-Suite',
      'condo-balcony': 'Private Covered Balcony',
      'flagship-living': 'Great Room & Hearth',
      'flagship-kitchen': "Chef's Kitchen & Dining",
      'flagship-primary-suite': 'Primary Bedroom Suite',
      'flagship-courtyard': 'Limestone Courtyard & Covered Loggia',
      ...DEMO_EXTRA_ROOM_NAMES.en,
    },
    demoPerspectiveLabels: {
      'room-aerial-demo': {
        N: 'North — Golden-Hour Drone Approach & Ocean Bluff',
        E: 'East — Curb Appeal & Private Arrival Court',
        S: 'South — Seamless Aerial-to-Great-Room Entry',
        W: 'West — Sunset Pacific Horizon & Twilight Deck',
      },
      'room-great-room-demo': {
        N: 'North — Panoramic Ocean & Infinity Pool View',
        E: 'East — Limestone Fireplace & Built-In Oak Shelving',
        S: 'South — Floating Staircase & Sculptural Foyer',
        W: 'West — Open Dining & Chef Kitchen Sightline',
      },
      'room-kitchen-demo': {
        N: 'North — Waterfall Quartzite Center Island',
        E: 'East — Open Dining & Living Transition',
        S: 'South — Hearth & Great Room View',
        W: 'West — Ocean Terrace Access',
      },
      'room-primary-suite-demo': {
        N: 'North — Private Ocean Balcony & Sunrise View',
        E: 'East — Limestone Hearth & Lounge Reading Corner',
        S: 'South — Private Gallery & Dressing Entry',
        W: 'West — Coastal Bluff & Terrace Overlook',
      },
      'room-terrace-demo': {
        N: 'North — Infinity Edge, Firepit & Pacific Sunset',
        E: 'East — Detached Guest Casita / ADU Pad',
        S: 'South — Chef Kitchen & Serving Bar',
        W: 'West — Sunset Coastal Lounge',
      },
      'condo-living': {
        N: 'South Windows & Sliding Door to Balcony',
        E: 'Media Wall & Hallway to Primary Bedroom',
        S: 'Entry Coat Closet & Compact Dining Alcove',
        W: 'Open Breakfast Bar & Updated Kitchen',
      },
      'condo-kitchen': {
        N: 'Stainless Range, White Shaker Cabinets & Quartz',
        E: 'Breakfast Bar Pass-Through to Living Room',
        S: 'Stainless Refrigerator & Pantry Wall',
        W: 'Double Sink, Dishwasher & Countertop Prep Zone',
      },
      'condo-primary': {
        N: 'Queen Bed Wall & Sunny Neighborhood Window',
        E: 'En-Suite Bath & Walk-In Closet Doors',
        S: 'Dresser Wall & Hallway Entry Door',
        W: 'Quiet Accent Wall & Reading Nook',
      },
      'condo-balcony': {
        N: 'Treetop Courtyard & Brick Neighborhood View',
        E: 'Covered Balcony Privacy Wall & Exterior Light',
        S: 'Sliding Glass Door Back to Living Room',
        W: 'Side Railing & Tree-Lined Street View',
      },
      'flagship-living': {
        N: 'Courtyard Glass Sliders & Live Oak Garden',
        E: 'Painted Brick Hearth & Primary Suite Passage',
        S: 'Entry Foyer & Oak Console Wall',
        W: 'Open Sightline to Chef Kitchen & Island',
      },
      'flagship-kitchen': {
        N: 'Center Island, Oak Cabinetry & Garden Window',
        E: 'Open Passage Back to Great Room',
        S: 'Sunlit Breakfast Dining Nook',
        W: 'Pantry & Integrated Appliance Wall',
      },
      'flagship-primary-suite': {
        N: 'Vaulted Ceiling & Live Oak Picture Window',
        E: 'Private Courtyard French Doors & Reading Corner',
        S: 'En-Suite Spa Bath & Walk-In Closet Doors',
        W: 'Gallery Entry Wall',
      },
      'flagship-courtyard': {
        N: 'Covered Cedar Loggia & Mature Live Oak Lawn',
        E: 'Stone Garden Wall & Primary Suite Patio Path',
        S: 'Residence Rear Glass Sliders & Great Room Elevation',
        W: 'Outdoor Kitchen Counter & Side Garden',
      },
      ...DEMO_EXTRA_PERSPECTIVE_LABELS.en,
    },
    disclosure: {
      footerPrefix: 'AI-Enhanced Visualization:',
      footerText: 'Grounded in actual property photos, dimensions & features. Tap for disclosure.',
      modalTitle: 'AI Visualization & Property Accuracy Disclosure',
      modalSubtitle: 'Global Transparency & Property Advertising Notice',
      bodyGrounded:
        'This interactive tour is AI-enhanced for buyer visualization and inspiration, grounded directly in actual agency/broker-captured property photography, licensed exterior & aerial captures, structural room dimensions, window placements, sightlines, and existing architectural features.',
      bodyOriginal:
        'Inspect unaltered photos anytime: tap Compare or choose As-Is Original inside Tour Menu to view raw, unedited property photography side-by-side.',
      gotItBtn: 'Got It — Return to Tour',
    },
    lead: {
      contextHeader: 'Context Shared with Your Advisor',
      howCanWeHelp: 'How can we help?',
      fullName: 'Full Name *',
      namePlaceholder: 'Alex Morgan',
      email: 'Email Address *',
      emailPlaceholder: 'alex@example.com',
      phone: 'Phone / WhatsApp / LINE (Optional)',
      phonePlaceholder: '+1 / +66 / WhatsApp / @lineid',
      notes: 'Notes / Preferred Times',
      notesPlaceholder: 'Interested in seeing the property or renovation concept in person this weekend...',
      sendRequest: 'Send Request',
      sending: 'Sending Inquiry...',
      receivedTitle: 'Inquiry Received',
      returnBtn: 'Return to Property Tour',
      openListingWebsite: 'Open Property Website',
      requiredError: 'Please provide your name and email address.',
      inquiryOptions: {
        schedule_showing: {
          label: 'Schedule Private Viewing',
          desc: 'Book an in-person or live virtual walkthrough',
        },
        renovation_quote: {
          label: 'Request Renovation Quote',
          desc: 'Get contractor pricing for the AI design concept shown',
        },
        financing_info: {
          label: 'Financing & Purchase Options',
          desc: 'Explore mortgage, foreign-buyer quota, or renovation financing',
        },
        general: {
          label: 'General Property Inquiry',
          desc: 'Ask about title deed, common fees, juristic/HOA rules, or neighborhood',
        },
      },
    },
  },

  es: {
    compassFull: { N: 'Norte', E: 'Este', S: 'Sur', W: 'Oeste' },
    header: {
      inquireShort: 'Consultar',
      specs: 'Detalles',
      beds: 'Hab.',
      baths: 'Baños',
      refPrefix: 'Ref.',
      approxLocalized: '(Aprox. localizado)',
      previewBadge: 'Vista previa',
    },
    stage: {
      aiEnhancedShort: 'Visión IA',
      originalShort: 'Original',
      verifiedOriginalFull: 'Foto Original Verificada',
      verified360AsIs: 'Captura Real Verificada · 360° Tal Cual',
      sourcePhotosShort: '{count} Fotos',
      sourcePhotosFull: '{count} Fotos Originales',
      mode360Live: '360° en Vivo',
      mode360View: 'Vista 360°',
      decor360Prefix: 'Decoración 360°:',
      realRoomAsIs: 'Habitación Real (Tal Cual)',
      virtuallyStagedShort: 'Amueblado Virtual',
      virtuallyStagedDecorDisclosure: 'Amueblado Virtual · Solo Decoración Removible',
      virtualDeclutterDisclosure: 'Despeje Virtual · Objetos Personales Retirados',
      conceptBadge: 'Concepto',
      compare360BeforeAfter: '360° Antes/Después',
      exitCompare360Wipe: 'Salir de 360°',
      loading360Panorama: 'Cargando Panorama 360°...',
      switching360Decor: 'Cambiando Decoración 360°...',
      sourceCapturesHeading: 'Capturas Originales Sin Editar',
      sourceCapturesBadge: 'Referencia Original MLS / AB 723',
      livingMotionPrefix: 'Vida en Movimiento:',
      returnTo360Orbit: 'Volver a 360°',
      livingMotionDisclosure: 'Experiencia de Vida · Video Ilustrativo de Estilo de Vida',
      compare: 'Comparar',
      exitCompare: 'Salir',
      viewOriginal: 'Ver Original',
      viewingOriginal: 'Viendo Original',
      motion: 'Video',
      still: 'Foto',
      originalPhotoLabel: 'Foto Original de la Propiedad',
      aiVisionLabel: 'Visión IA',
      panningPrefix: 'Girando',
      remodelConceptBadge: 'Concepto Ilustrativo de Remodelación',
      noPerspectiveTitle: 'Sin perspectiva cargada para esta vista',
      noPerspectiveHint: 'Gire la brújula para ver otras paredes o suba una foto en el creador.',
    },
    intro: {
      title: 'Recorrido Guiado (30–60s/Espacio) con Voz y Asesora',
      subtitle: 'Paneo de 3 a 10 clips por espacio con narración detallada de cada habitación y avance automático.',
      startBtn: 'Iniciar Tour',
      exploreBtn: 'Cerrar',
    },
    guideBar: {
      voiceGuide: 'Narración',
      agentSync: 'Asesora en Escena',
      silentCaptions: 'Subtítulos',
      guideOff: 'Guía Apagada',
      play: 'Reproducir',
      pause: 'Pausar',
      listen: 'Escuchar',
      replay: 'Repetir',
      tapToEnableAudio: 'Toca para escuchar la narración',
      hideCaptions: 'Ocultar CC',
      showCaptions: 'CC',
      turnOffGuide: 'Silenciar',
    },
    dock: {
      tourMenu: 'Menú del Tour',
      spacesLabel: 'Espacios',
      deepDiveLabel: 'Detalles Clave',
      languageLabel: 'Idioma',
      guideLabel: 'Guía',
      activeModePrefix: 'Activo',
      closeMenu: 'Cerrar',
      applyAndView: 'Ver Escena',
      resetView: 'Restablecer',
      autoLabel: 'Auto',
      autoTooltip: 'Avanzar automáticamente al siguiente espacio al terminar el audio',
      loadingAudio: 'Cargando audio…',
      loadingShort: 'Cargando…',
      clipPrefix: 'Clip',
      prevSpace: 'Espacio anterior',
      nextSpace: 'Siguiente espacio',
      lookLeft: 'Girar 90° a la izquierda',
      lookRight: 'Girar 90° a la derecha',
      shareLabel: 'Compartir',
      copyLink: 'Copiar enlace del tour',
      linkCopied: '¡Enlace copiado!',
    },
    menuSections: {
      spaces: {
        title: 'Espacios y Vistas',
        shortTitle: 'Espacios',
        helper: 'Elija una habitación y explore cada ángulo de cámara N / E / S / O.',
      },
      scenes: {
        title: 'Diseño y Escenas',
        shortTitle: 'Escenas',
        helper: 'Seleccione un modo visual (Original, Rediseño IA, Eventos o Adiciones) y ajuste la iluminación.',
      },
      lifestyle: {
        title: 'Estilo de Vida',
        shortTitle: 'Estilo',
        helper: 'Elija su perfil de comprador para saltar al espacio, escena y audio recomendado.',
      },
      audio: {
        title: 'Guía e Idioma',
        shortTitle: 'Audio',
        helper: 'Cambie idioma, moneda/unidades, narración, asesora en cámara, subtítulos y música.',
      },
    },
    menuGroups: {
      selectSpace: '1. Elegir Espacio',
      cameraAnglesIn: '2. Vistas de Cámara en',
      sceneMode: '1. Modo Visual (Elija Uno)',
      sceneModeHelper: 'Alterne entre fotografía original, rediseños IA, eventos en vivo o ampliaciones arquitectónicas.',
      atmosphereAndTools: '2. Atmósfera y Herramientas',
      lighting: 'Hora del Día e Iluminación',
      playbackAndCompare: 'Herramientas Interactivas',
      guidedAutoTour: 'Recorrido Automático',
      guidedAutoTourDesc: 'Rota vistas y avanza habitaciones con narración guiada',
      beforeAfterCompare: 'Comparación Dividida',
      beforeAfterCompareDesc: 'Deslice entre la foto original y el concepto de IA',
      motionLoops: 'Clips en Movimiento',
      motionLoopsDesc: 'Reproduce movimiento cinematográfico y giros de 90°',
      lifestyleHelper: 'Los perfiles seleccionados llevan al espacio, luz y audio más relevantes.',
      advisorAudio: 'Audio de Asesora',
      language: '1. Idioma del Tour (Interfaz + Voz)',
      currencyAndUnits: '2. Moneda y Superficie',
      guideAndCaptions: '3. Guía de Voz y Subtítulos',
      closedCaptions: 'Subtítulos (CC)',
      ambientMusic: '4. Música Ambiental',
      ambientMusicHint: 'Reduce volumen automáticamente cuando habla la asesora',
      musicOff: 'Apagada',
      guideOff: 'Silencio',
      guideVoice: 'Voz',
      guideAgent: 'Video Asesora',
      inspectingOriginal: 'Inspeccionando fotografía original sin editar de la propiedad.',
      openSplitCompare: 'Abrir Comparación',
      additionDisclaimerTitle: 'Rango Ilustrativo:',
      additionDisclaimerBody: 'Estimaciones conceptuales no vinculantes sujetas a permisos, zonificación y presupuestos de contratistas.',
    },
    sceneModes: {
      original: { label: 'Original', shortLabel: 'Original', desc: 'Fotos sin editar' },
      redesign: { label: 'Rediseño IA', shortLabel: 'Rediseño', desc: 'Estilos arquitectónicos' },
      events: { label: 'Eventos', shortLabel: 'Eventos', desc: 'Flujo para anfitriones' },
      additions: { label: 'Adiciones', shortLabel: 'Adiciones', desc: 'Ampliaciones conceptuales' },
    },
    styles: {
      as_is: { label: 'Original (Tal Cual)', shortLabel: 'Original' },
      vacant_declutter: { label: 'Despeje Virtual (Vacío)', shortLabel: 'Vacío' },
      modern_coastal: { label: 'Costero Moderno', shortLabel: 'Costero' },
      warm_transitional: { label: 'Transicional Cálido', shortLabel: 'Transicional' },
      chefs_remodel: { label: 'Remodelación de Chef', shortLabel: 'Chef' },
      luxury_contemporary: { label: 'Contemporáneo de Lujo', shortLabel: 'Contemporáneo' },
      scandinavian_minimal: { label: 'Minimalista Escandinavo', shortLabel: 'Nórdico' },
      mediterranean_villa: { label: 'Villa Mediterránea', shortLabel: 'Villa' },
      japandi_zen: { label: 'Japandi Orgánico', shortLabel: 'Japandi' },
      old_money_estate: { label: 'Residencia Europea', shortLabel: 'Europea' },
    },
    events: {
      none: { label: 'Sin Evento (Espacio Tranquilo)', shortLabel: 'Sin Evento' },
      family_gathering: { label: 'Reunión Familiar', shortLabel: 'Familia' },
      cocktail_party: { label: 'Cóctel al Atardecer', shortLabel: 'Cóctel' },
      private_dinner: { label: 'Cena con Chef Privado', shortLabel: 'Cena Privada' },
      holiday_celebration: { label: 'Celebración Festiva', shortLabel: 'Festividades' },
    },
    additions: {
      none: { label: 'Estructura Existente', shortLabel: 'Existente' },
      wine_cellar_bar: { label: '+ Cava de Vinos y Bar', shortLabel: '+ Cava y Bar' },
      outdoor_kitchen: { label: '+ Pérgola y Cocina Exterior', shortLabel: '+ Cocina Exterior' },
      glass_sunroom: { label: '+ Pabellón Acristalado', shortLabel: '+ Solárium' },
      infinity_pool: { label: '+ Piscina Infinita y Fogón', shortLabel: '+ Piscina y Fogón' },
      adu_casita: { label: '+ Casita de Invitados / ADU', shortLabel: '+ Casita ADU' },
    },
    lighting: {
      daylight: 'Luz del Día',
      golden_hour: 'Hora Dorada',
      twilight: 'Atardecer',
    },
    musicLabels: {
      coastal_ambient: 'Acústica Costera',
      twilight_lounge: 'Lounge Nocturno',
      morning_zen: 'Zen Matutino',
    },
    demoRoomNames: {
      'room-aerial-demo': 'Vista Aérea y Llegada',
      'room-great-room-demo': 'Gran Salón Frente al Mar',
      'room-kitchen-demo': 'Cocina Remodelación de Chef',
      'room-primary-suite-demo': 'Suite Principal Oceánica',
      'room-terrace-demo': 'Terraza Piscina Infinita y Casita',
      'condo-living': 'Sala Abierta y Comedor',
      'condo-kitchen': 'Cocina de Cuarzo y Barra',
      'condo-primary': 'Dormitorio Principal y Baño',
      'condo-balcony': 'Balcón Privado Cubierto',
      'flagship-living': 'Gran Salón y Chimenea',
      'flagship-kitchen': 'Cocina de Chef y Comedor',
      'flagship-primary-suite': 'Suite Principal',
      'flagship-courtyard': 'Patio de Piedra Caliza y Galería',
      ...DEMO_EXTRA_ROOM_NAMES.es,
    },
    demoPerspectiveLabels: {
      'room-aerial-demo': {
        N: 'Norte — Aproximación Aérea Dorada sobre el Acantilado',
        E: 'Este — Fachada y Patio de Llegada Privado',
        S: 'Sur — Ingreso Fluido hacia el Gran Salón',
        W: 'Oeste — Horizonte del Pacífico y Cubierta Nocturna',
      },
      'room-great-room-demo': {
        N: 'Norte — Vista Panorámica al Océano y Piscina',
        E: 'Este — Chimenea de Piedra Caliza y Estanterías de Roble',
        S: 'Sur — Escalera Flotante y Vestíbulo Escultórico',
        W: 'Oeste — Comedor Abierto y Vista a la Cocina de Chef',
      },
      'room-kitchen-demo': {
        N: 'Norte — Isla Central de Cuarcita en Cascada',
        E: 'Este — Transición Abierta hacia Comedor y Salón',
        S: 'Sur — Vista hacia Chimenea y Gran Salón',
        W: 'Oeste — Acceso Directo a la Terraza Oceánica',
      },
      'room-primary-suite-demo': {
        N: 'Norte — Balcón Privado Frente al Mar y Amanecer',
        E: 'Este — Chimenea de Piedra Caliza y Rincón de Lectura',
        S: 'Sur — Galería Privada y Acceso al Vestidor',
        W: 'Oeste — Vista al Acantilado Costero y Terraza',
      },
      'room-terrace-demo': {
        N: 'Norte — Borde Infinito, Fogón y Puesta de Sol',
        E: 'Este — Área para Casita de Invitados / ADU',
        S: 'Sur — Cocina de Chef y Barra de Servicio',
        W: 'Oeste — Lounge Costero al Atardecer',
      },
      'condo-living': {
        N: 'Ventanales al Sur y Puerta Corrediza al Balcón',
        E: 'Pared Multimedia y Pasillo al Dormitorio Principal',
        S: 'Armario de Entrada y Comedor Integrado',
        W: 'Barra Desayunadora Abierta y Cocina Renovada',
      },
      'condo-kitchen': {
        N: 'Estufa de Acero, Gabinetes Blancos y Cuarzo',
        E: 'Barra Desayunadora hacia la Sala',
        S: 'Refrigerador de Acero y Pared de Despensa',
        W: 'Fregadero Doble, Lavavajillas y Zona de Preparación',
      },
      'condo-primary': {
        N: 'Pared de Cama Queen y Ventana Soleada al Vecindario',
        E: 'Baño Privado y Puertas del Vestidor',
        S: 'Pared de Cómoda y Puerta de Entrada',
        W: 'Pared Decorativa Tranquila y Rincón de Lectura',
      },
      'condo-balcony': {
        N: 'Patio Arbolado y Vista al Vecindario de Ladrillo',
        E: 'Muro de Privacidad y Luz Exterior Cubierta',
        S: 'Puerta Corrediza de Regreso a la Sala',
        W: 'Barandal Lateral y Calle Arbolada',
      },
      'flagship-living': {
        N: 'Ventanales Corredizos y Jardín de Robles',
        E: 'Chimenea de Ladrillo y Pasaje a la Suite Principal',
        S: 'Vestíbulo de Entrada y Consola de Roble',
        W: 'Vista Abierta a la Cocina de Chef e Isla',
      },
      'flagship-kitchen': {
        N: 'Isla Central, Gabinetes de Roble y Ventana al Jardín',
        E: 'Pasaje Abierto de Regreso al Gran Salón',
        S: 'Comedor Diario Soleado',
        W: 'Despensa y Pared de Electrodomésticos Integrados',
      },
      'flagship-primary-suite': {
        N: 'Techo Abovedado y Ventanal hacia los Robles',
        E: 'Puertas Francesas al Patio Privado y Rincón de Lectura',
        S: 'Baño Spa Privado y Vestidor',
        W: 'Pared de Galería de Entrada',
      },
      'flagship-courtyard': {
        N: 'Galería Cubierta de Cedro y Jardín de Robles',
        E: 'Muro de Piedra y Sendero a la Suite Principal',
        S: 'Fachada Trasera y Ventanales del Gran Salón',
        W: 'Barra de Cocina Exterior y Jardín Lateral',
      },
      ...DEMO_EXTRA_PERSPECTIVE_LABELS.es,
    },
    disclosure: {
      footerPrefix: 'Visualización Mejorada con IA:',
      footerText: 'Basada en fotos, dimensiones y estructura reales. Toque para ver el aviso completo.',
      modalTitle: 'Aviso de Visualización IA y Precisión de la Propiedad',
      modalSubtitle: 'Aviso Global de Transparencia Inmobiliaria',
      bodyGrounded:
        'Este recorrido interactivo está mejorado con IA para visualización e inspiración, basado directamente en fotografías reales de la propiedad, dimensiones estructurales, ubicación de ventanas y características arquitectónicas existentes.',
      bodyOriginal:
        'Inspeccione fotografías sin editar en cualquier momento: pulse Comparar o elija Original dentro del Menú del Tour para ver las fotos reales lado a lado.',
      gotItBtn: 'Entendido — Volver al Tour',
    },
    lead: {
      contextHeader: 'Contexto Compartido con su Asesor',
      howCanWeHelp: '¿Cómo podemos ayudarle?',
      fullName: 'Nombre Completo *',
      namePlaceholder: 'Sofía Martínez',
      email: 'Correo Electrónico *',
      emailPlaceholder: 'sofia@ejemplo.com',
      phone: 'Teléfono / WhatsApp / LINE (Opcional)',
      phonePlaceholder: '+34 / +52 / WhatsApp',
      notes: 'Notas / Horarios Preferidos',
      notesPlaceholder: 'Me gustaría programar una visita privada o recibir detalles de esta remodelación...',
      sendRequest: 'Enviar Solicitud',
      sending: 'Enviando...',
      receivedTitle: 'Solicitud Recibida',
      returnBtn: 'Volver al Recorrido',
      openListingWebsite: 'Abrir Sitio de la Propiedad',
      requiredError: 'Por favor ingrese su nombre y correo electrónico.',
      inquiryOptions: {
        schedule_showing: {
          label: 'Programar Visita Privada',
          desc: 'Reserve un recorrido presencial o virtual en vivo',
        },
        renovation_quote: {
          label: 'Solicitar Presupuesto de Remodelación',
          desc: 'Cotización estimada para el concepto de diseño mostrado',
        },
        financing_info: {
          label: 'Financiamiento y Opciones de Compra',
          desc: 'Explore hipotecas, compra internacional o crédito de mejoras',
        },
        general: {
          label: 'Consulta General de la Propiedad',
          desc: 'Pregunte por escrituras, gastos comunes, normativas o vecindario',
        },
      },
    },
  },

  ja: {
    compassFull: { N: '北', E: '東', S: '南', W: '西' },
    header: {
      inquireShort: 'お問い合わせ',
      specs: '物件概要',
      beds: '寝室',
      baths: '浴室',
      refPrefix: '物件番号 ',
      approxLocalized: '（概算換算）',
      previewBadge: 'プレビュー',
    },
    stage: {
      aiEnhancedShort: 'AIイメージ',
      originalShort: '実写原本',
      verifiedOriginalFull: '実写オリジナル写真',
      verified360AsIs: '実写認証済み · 360°そのまま',
      sourcePhotosShort: '実写 {count}枚',
      sourcePhotosFull: '元写真 {count}枚',
      mode360Live: '360° ライブ',
      mode360View: '360° ルーム表示',
      decor360Prefix: '360° 家具・内装:',
      realRoomAsIs: '実写ルーム（現状）',
      virtuallyStagedShort: 'バーチャル家具配置',
      virtuallyStagedDecorDisclosure: 'バーチャルステージング · 家具・装飾のみ',
      virtualDeclutterDisclosure: 'バーチャル空室 · 生活小物のみ除去',
      conceptBadge: '参考案',
      compare360BeforeAfter: '360° ビフォー/アフター',
      exitCompare360Wipe: '360° 比較終了',
      loading360Panorama: '360°パノラマを読み込み中...',
      switching360Decor: '360°スタイルを切替中...',
      sourceCapturesHeading: '無加工の元撮影写真',
      sourceCapturesBadge: 'MLS / AB 723 実写原本リファレンス',
      livingMotionPrefix: '暮らし動画:',
      returnTo360Orbit: '360°ビューに戻る',
      livingMotionDisclosure: '暮らし体験イメージ · ライフスタイル動画演出',
      compare: '比較',
      exitCompare: '比較終了',
      viewOriginal: '実写を表示',
      viewingOriginal: '実写表示中',
      motion: '動画',
      still: '静止画',
      originalPhotoLabel: '物件オリジナル実写',
      aiVisionLabel: 'AIイメージ',
      panningPrefix: '視点移動',
      remodelConceptBadge: 'リモデル参考イメージ',
      noPerspectiveTitle: 'この方向の画像は登録されていません',
      noPerspectiveHint: 'コンパスで他の方角を見るか、ビルダーから写真をアップロードしてください。',
    },
    intro: {
      title: '音声・専任ガイド付き 詳細概要ツアー（各空間30〜60秒）',
      subtitle: '各空間3〜10クリップで部屋と設備を丁寧に解説しながらパンし、全空間を自動で巡回します。',
      startBtn: 'ツアー開始',
      exploreBtn: '閉じる',
    },
    guideBar: {
      voiceGuide: '音声ガイド',
      agentSync: '専任エージェント動画',
      silentCaptions: '字幕モード',
      guideOff: 'ガイドOFF',
      play: '再生',
      pause: '一時停止',
      listen: '聴く',
      replay: 'もう一度聴く',
      tapToEnableAudio: 'タップしてナレーションを再生',
      hideCaptions: '字幕を隠す',
      showCaptions: '字幕',
      turnOffGuide: '消音',
    },
    dock: {
      tourMenu: 'ツアーメニュー',
      spacesLabel: '空間',
      deepDiveLabel: '設備・周辺詳細',
      languageLabel: '言語',
      guideLabel: 'ガイド',
      activeModePrefix: '現在',
      closeMenu: '閉じる',
      applyAndView: 'このシーンを見る',
      resetView: '初期表示に戻す',
      autoLabel: '自動',
      autoTooltip: '音声終了後に自動で次の空間へ移動します',
      loadingAudio: '音声を読み込み中…',
      loadingShort: '読込中…',
      clipPrefix: 'クリップ',
      prevSpace: '前の空間',
      nextSpace: '次の空間',
      lookLeft: '左へ90°回転',
      lookRight: '右へ90°回転',
      shareLabel: '共有',
      copyLink: 'ツアーリンクをコピー',
      linkCopied: 'リンクをコピーしました',
    },
    menuSections: {
      spaces: {
        title: '空間と視点',
        shortTitle: '空間',
        helper: '部屋を選択し、東西南北（N/E/S/W）の4方向から確認できます。',
      },
      scenes: {
        title: 'デザインとシーン',
        shortTitle: 'シーン',
        helper: '実写・AIリデザイン・イベント・増築のいずれかを選び、時間帯や照明を切り替えられます。',
      },
      lifestyle: {
        title: 'ライフスタイル提案',
        shortTitle: 'スタイル',
        helper: '暮らし方に合わせたおすすめ空間・演出・専任コメントへワンタップで移動します。',
      },
      audio: {
        title: 'ガイドと言語設定',
        shortTitle: '音声・言語',
        helper: '表示言語・通貨単位・音声ナレーション・エージェント動画・字幕・BGMを設定します。',
      },
    },
    menuGroups: {
      selectSpace: '1. 空間を選択',
      cameraAnglesIn: '2. 視点方向 —',
      sceneMode: '1. 表示モード（1つを選択）',
      sceneModeHelper: '実写写真、AIリデザイン、パーティー演出、増築プランをわかりやすく切り替えられます。',
      atmosphereAndTools: '2. 時間帯と表示ツール',
      lighting: '時間帯・ライティング',
      playbackAndCompare: 'インタラクティブ機能',
      guidedAutoTour: '自動ガイドツアー',
      guidedAutoTourDesc: 'ナレーションに合わせて視点と部屋を自動で巡回します',
      beforeAfterCompare: 'ビフォー・アフター比較',
      beforeAfterCompareDesc: '実写とAIイメージをスライダーで直接比較します',
      motionLoops: 'シネマモーション再生',
      motionLoopsDesc: '滑らかな建築モーション動画と90°パン再生を有効化',
      lifestyleHelper: '目的別プリセットで最適な部屋・照明・専任アドバイスを表示します。',
      advisorAudio: 'アドバイス音声',
      language: '1. ツアー言語（UI＋ナレーション）',
      currencyAndUnits: '2. 通貨と面積単位',
      guideAndCaptions: '3. 音声ガイドと字幕',
      closedCaptions: '字幕表示 (CC)',
      ambientMusic: '4. アンビエントBGM',
      ambientMusicHint: 'ナレーション再生時は音量を自動で抑えます',
      musicOff: 'オフ',
      guideOff: 'サイレント',
      guideVoice: '音声',
      guideAgent: 'エージェント動画',
      inspectingOriginal: '加工なしの物件オリジナル実写を表示しています。',
      openSplitCompare: '比較スライダーを開く',
      additionDisclaimerTitle: '参考概算レンジ：',
      additionDisclaimerBody: '表示額はイメージ参考値であり、法規・許認可・施工業者の正式見積りにより変動します。',
    },
    sceneModes: {
      original: { label: '実写オリジナル', shortLabel: '実写', desc: '無加工の物件写真' },
      redesign: { label: 'AIリデザイン', shortLabel: 'リデザイン', desc: '内装デザイン提案' },
      events: { label: 'ライブイベント', shortLabel: 'イベント', desc: 'おもてなし・生活演出' },
      additions: { label: '増築・拡張', shortLabel: '増築', desc: '構造追加プラン' },
    },
    styles: {
      as_is: { label: 'オリジナル（実写）', shortLabel: 'オリジナル' },
      vacant_declutter: { label: 'バーチャル空室（整理済）', shortLabel: '空室' },
      modern_coastal: { label: 'モダンコースタル', shortLabel: 'コースタル' },
      warm_transitional: { label: 'ウォームトランジショナル', shortLabel: 'トランジショナル' },
      chefs_remodel: { label: 'シェフ仕様リモデル', shortLabel: 'リモデル' },
      luxury_contemporary: { label: 'ラグジュアリーモダン', shortLabel: 'モダン' },
      scandinavian_minimal: { label: 'スカンジナビア・ミニマル', shortLabel: '北欧' },
      mediterranean_villa: { label: '地中海ヴィラ', shortLabel: 'ヴィラ' },
      japandi_zen: { label: 'オーガニック・ジャパンディ', shortLabel: 'ジャパンディ' },
      old_money_estate: { label: 'ヨーロピアン・エステート', shortLabel: 'ヨーロピアン' },
    },
    events: {
      none: { label: 'イベントなし（静かな空間）', shortLabel: '通常' },
      family_gathering: { label: 'ファミリーの集まり', shortLabel: '家族団らん' },
      cocktail_party: { label: 'サンセット・カクテルパーティー', shortLabel: 'カクテル' },
      private_dinner: { label: 'プライベートシェフ・ディナー', shortLabel: 'シェフディナー' },
      holiday_celebration: { label: 'ホリデー・セレブレーション', shortLabel: 'ホリデー' },
    },
    additions: {
      none: { label: '既存のまま', shortLabel: '既存' },
      wine_cellar_bar: { label: '＋ ガラス張りワインセラー＆バー', shortLabel: '＋ ワインバー' },
      outdoor_kitchen: { label: '＋ パーゴラ＆アウトドアキッチン', shortLabel: '＋ 屋外キッチン' },
      glass_sunroom: { label: '＋ ガラス・サンルーム', shortLabel: '＋ サンルーム' },
      infinity_pool: { label: '＋ インフィニティプール＆焚き火ラウンジ', shortLabel: '＋ プール＆焚き火' },
      adu_casita: { label: '＋ 独立型ゲストカシータ（ADU）', shortLabel: '＋ ゲストカシータ' },
    },
    lighting: {
      daylight: 'デイライト',
      golden_hour: 'ゴールデンアワー',
      twilight: 'トワイライト',
    },
    musicLabels: {
      coastal_ambient: 'コースタル・アコースティック',
      twilight_lounge: 'トワイライト・ラウンジ',
      morning_zen: 'モーニング・ゼン',
    },
    demoRoomNames: {
      'room-aerial-demo': '沿岸空撮・アプローチ',
      'room-great-room-demo': 'オーシャンフロント・グレートルーム',
      'room-kitchen-demo': 'シェフ仕様キッチン・リモデル',
      'room-primary-suite-demo': 'プライマリー・オーシャンスイート',
      'room-terrace-demo': 'インフィニティプール＆ゲストカシータ',
      'condo-living': 'オープンリビング＆ダイニング',
      'condo-kitchen': 'クォーツキッチン＆カウンター',
      'condo-primary': '主寝室＆専用バスルーム',
      'condo-balcony': '専用カバー付きバルコニー',
      'flagship-living': 'グレートルーム＆暖炉',
      'flagship-kitchen': 'シェフズキッチン＆ダイニング',
      'flagship-primary-suite': 'プライマリーベッドルームスイート',
      'flagship-courtyard': 'ライムストーン中庭＆屋根付きロッジア',
      ...DEMO_EXTRA_ROOM_NAMES.ja,
    },
    demoPerspectiveLabels: {
      'room-aerial-demo': {
        N: '北 — ゴールデンアワーの空撮アプローチと崖上の眺望',
        E: '東 — エントランス外観とプライベート・アライバルコート',
        S: '南 — 空撮からグレートルームへのシームレスな導線',
        W: '西 — 太平洋の夕景とトワイライト・デッキ',
      },
      'room-great-room-demo': {
        N: '北 — 太平洋パノラマとインフィニティプール',
        E: '東 — ライムストーン暖炉と造作オークシェルフ',
        S: '南 — フローティング階段と彫刻的なホワイエ',
        W: '西 — オープンダイニングとキッチンへの抜け感',
      },
      'room-kitchen-demo': {
        N: '北 — ウォーターフォール・クォーツァイト中央アイランド',
        E: '東 — ダイニング・リビングへ繋がる開放導線',
        S: '南 — 暖炉とグレートルームを望む視点',
        W: '西 — オーシャンテラスへのダイレクトアクセス',
      },
      'room-primary-suite-demo': {
        N: '北 — プライベート・オーシャンバルコニーと朝日',
        E: '東 — ライムストーン暖炉と静かな読書ラウンジ',
        S: '南 — プライベートギャラリーとドレッシング導線',
        W: '西 — 海岸線の崖上とテラスの眺望',
      },
      'room-terrace-demo': {
        N: '北 — インフィニティエッジ・ファイヤーピット・夕景',
        E: '東 — 独立型ゲストカシータ（ADU）増築エリア',
        S: '南 — シェフキッチンとサービングバーへの導線',
        W: '西 — サンセット・コースタルラウンジ',
      },
      'condo-living': {
        N: '南向きの窓とバルコニーへのスライディング扉',
        E: 'メディアウォールと主寝室への廊下',
        S: '玄関コートクローゼットとダイニングエリア',
        W: 'オープンカウンターと改装済みキッチン',
      },
      'condo-kitchen': {
        N: 'ステンレスレンジ・白シェーカー収納・クォーツ天板',
        E: 'リビングへ抜ける朝食カウンター',
        S: 'ステンレス冷蔵庫とパントリーウォール',
        W: 'ダブルシンク・食洗機・調理カウンター',
      },
      'condo-primary': {
        N: 'クイーンベッド壁面と明るい眺望窓',
        E: '専用バスルーム＆ウォークインクローゼット扉',
        S: 'ドレッサー壁面と廊下側エントランス',
        W: '落ち着いたアクセント壁と読書コーナー',
      },
      'condo-balcony': {
        N: '中庭の緑と煉瓦造りの街並み眺望',
        E: '屋根付きプライバシー壁と屋外照明',
        S: 'リビングルームへ戻るガラス引き戸',
        W: 'サイド手すりと並木道の眺め',
      },
      'flagship-living': {
        N: '中庭へ開く黒枠ガラス扉とオーク樹の庭',
        E: 'ペイント煉瓦の暖炉と主寝室への通路',
        S: 'エントランスホワイエとオークコンソール',
        W: 'シェフズキッチン＆アイランドへの開放導線',
      },
      'flagship-kitchen': {
        N: '中央アイランド・オーク収納・庭を望む窓',
        E: 'グレートルームへ戻る開放通路',
        S: '明るい朝食ダイニングヌック',
        W: 'パントリー＆ビルトイン家電ウォール',
      },
      'flagship-primary-suite': {
        N: '勾配天井とオーク樹を望むピクチャーウィンドウ',
        E: '中庭への専用フレンチドアと読書コーナー',
        S: 'スパバスルーム＆ウォークインクローゼット',
        W: 'ギャラリーエントランス壁面',
      },
      'flagship-courtyard': {
        N: '屋根付きシダーロッジアと成熟オークの芝庭',
        E: '石積みの庭壁と主寝室パティオ通路',
        S: '母屋背面のガラス扉とグレートルーム外観',
        W: 'アウトドアキッチン＆サイドガーデン',
      },
      ...DEMO_EXTRA_PERSPECTIVE_LABELS.ja,
    },
    disclosure: {
      footerPrefix: 'AIビジュアライゼーション：',
      footerText: '実写物件写真と実寸構造に基づいています。タップして詳細を確認。',
      modalTitle: 'AIビジュアライゼーションおよび物件精度に関するご案内',
      modalSubtitle: 'グローバル不動産広告・透明性に関するご案内',
      bodyGrounded:
        '本インタラクティブツアーは、実際の物件写真・実寸構造・窓配置・既存の建築仕様をベースにAIで視覚化したイメージ提案です。',
      bodyOriginal:
        '無加工の実写写真はいつでも確認できます。「比較」ボタン、またはツアーメニュー内の「実写オリジナル」から実写とAIイメージを見比べてください。',
      gotItBtn: '確認してツアーに戻る',
    },
    lead: {
      contextHeader: '担当者へ共有される閲覧状況',
      howCanWeHelp: 'ご希望の内容を選択してください',
      fullName: 'お名前 *',
      namePlaceholder: '山田 太郎',
      email: 'メールアドレス *',
      emailPlaceholder: 'taro@example.jp',
      phone: '電話番号 / LINE / WhatsApp（任意）',
      phonePlaceholder: '+81 / LINE ID / WhatsApp',
      notes: 'ご要望・ご希望日時',
      notesPlaceholder: '今週末のプライベート内覧やキッチン改装イメージの詳細について相談したいです...',
      sendRequest: 'お問い合わせを送信',
      sending: '送信中...',
      receivedTitle: 'お問い合わせを受け付けました',
      returnBtn: '物件ツアーに戻る',
      openListingWebsite: '物件公式サイトを開く',
      requiredError: 'お名前とメールアドレスをご入力ください。',
      inquiryOptions: {
        schedule_showing: {
          label: 'プライベート内覧を予約',
          desc: '現地内覧またはオンラインライブ案内をご予約',
        },
        renovation_quote: {
          label: 'リモデル概算見積りを依頼',
          desc: '表示中のAIデザイン案に関する施工相談',
        },
        financing_info: {
          label: 'ローン・改装資金プラン相談',
          desc: '購入およびリノベーション資金のご相談',
        },
        general: {
          label: '物件全般のお問い合わせ',
          desc: '重要事項・管理規約・周辺環境について質問する',
        },
      },
    },
  },

  th: {
    compassFull: { N: 'ทิศเหนือ', E: 'ทิศตะวันออก', S: 'ทิศใต้', W: 'ทิศตะวันตก' },
    header: {
      inquireShort: 'สอบถาม',
      specs: 'ข้อมูลทรัพย์',
      beds: 'ห้องนอน',
      baths: 'ห้องน้ำ',
      refPrefix: 'รหัสทรัพย์ ',
      approxLocalized: '(แปลงหน่วยโดยประมาณ)',
      previewBadge: 'ตัวอย่าง',
    },
    stage: {
      aiEnhancedShort: 'ภาพ AI',
      originalShort: 'ภาพจริง',
      verifiedOriginalFull: 'ภาพถ่ายจริงที่ตรวจสอบแล้ว',
      verified360AsIs: 'ภาพจริงที่ตรวจสอบแล้ว · 360° สภาพเดิม',
      sourcePhotosShort: '{count} ภาพจริง',
      sourcePhotosFull: 'ภาพต้นฉบับ {count} มุม',
      mode360Live: '360° สด',
      mode360View: 'มุมมอง 360°',
      decor360Prefix: 'ตกแต่ง 360°:',
      realRoomAsIs: 'ห้องจริง (สภาพเดิม)',
      virtuallyStagedShort: 'ตกแต่งเสมือนจริง',
      virtuallyStagedDecorDisclosure: 'ตกแต่งเสมือนจริง · ปรับเฉพาะเฟอร์นิเจอร์',
      virtualDeclutterDisclosure: 'ห้องเปล่าเสมือนจริง · เคลียร์ของใช้ส่วนตัว',
      conceptBadge: 'แนวคิด',
      compare360BeforeAfter: '360° ก่อน/หลัง',
      exitCompare360Wipe: 'ปิดเปรียบเทียบ 360°',
      loading360Panorama: 'กำลังโหลดพาโนรามา 360°...',
      switching360Decor: 'กำลังสลับสไตล์ 360°...',
      sourceCapturesHeading: 'ภาพถ่ายต้นฉบับไม่แต่งเติม',
      sourceCapturesBadge: 'อ้างอิงภาพจริงมาตรฐาน MLS / AB 723',
      livingMotionPrefix: 'วิดีโอการใช้ชีวิต:',
      returnTo360Orbit: 'กลับสู่มุมมอง 360°',
      livingMotionDisclosure: 'ภาพจำลองการใช้ชีวิต · คลิปบรรยากาศไลฟ์สไตล์',
      compare: 'เปรียบเทียบ',
      exitCompare: 'ปิดเปรียบเทียบ',
      viewOriginal: 'ดูภาพจริง',
      viewingOriginal: 'กำลังดูภาพจริง',
      motion: 'วิดีโอ',
      still: 'ภาพนิ่ง',
      originalPhotoLabel: 'ภาพถ่ายจริงของบ้าน',
      aiVisionLabel: 'แนวคิด AI',
      panningPrefix: 'กำลังหมุนมุมกล้อง',
      remodelConceptBadge: 'แนวคิดรีโนเวทเบื้องต้น',
      noPerspectiveTitle: 'ยังไม่มีภาพมุมมองสำหรับทิศนี้',
      noPerspectiveHint: 'หมุนเข็มทิศเพื่อชมผนังด้านอื่น หรืออัปโหลดภาพใน Studio Builder',
    },
    intro: {
      title: 'ทัวร์นำชมละเอียด (30–60 วินาที/พื้นที่) พร้อมเสียงและที่ปรึกษา',
      subtitle: 'แพนคลิปชมห้อง 3–10 มุมพร้อมคำบรรยายจุดเด่นอย่างละเอียด และเลื่อนพื้นที่ถัดไปให้อัตโนมัติ',
      startBtn: 'เริ่มทัวร์นำชม',
      exploreBtn: 'ปิด',
    },
    guideBar: {
      voiceGuide: 'เสียงบรรยาย',
      agentSync: 'ที่ปรึกษานำชม',
      silentCaptions: 'คำบรรยาย',
      guideOff: 'ปิดเสียงนำชม',
      play: 'เล่น',
      pause: 'หยุดชั่วคราว',
      listen: 'ฟังบรรยาย',
      replay: 'ฟังอีกครั้ง',
      tapToEnableAudio: 'แตะเพื่อเปิดเสียงบรรยาย',
      hideCaptions: 'ซ่อนคำบรรยาย',
      showCaptions: 'คำบรรยาย',
      turnOffGuide: 'ปิดเสียง',
    },
    dock: {
      tourMenu: 'เมนูทัวร์',
      spacesLabel: 'พื้นที่ในบ้าน',
      deepDiveLabel: 'เจาะลึกจุดเด่นและทำเล',
      languageLabel: 'ภาษา',
      guideLabel: 'เสียงนำชม',
      activeModePrefix: 'กำลังแสดง',
      closeMenu: 'ปิด',
      applyAndView: 'ดูมุมมองนี้',
      resetView: 'รีเซ็ตมุมมอง',
      autoLabel: 'อัตโนมัติ',
      autoTooltip: 'เลื่อนไปยังพื้นที่ถัดไปโดยอัตโนมัติเมื่อเสียงบรรยายจบ',
      loadingAudio: 'กำลังโหลดเสียง…',
      loadingShort: 'กำลังโหลด…',
      clipPrefix: 'คลิป',
      prevSpace: 'พื้นที่ก่อนหน้า',
      nextSpace: 'พื้นที่ถัดไป',
      lookLeft: 'หันซ้าย 90°',
      lookRight: 'หันขวา 90°',
      shareLabel: 'แชร์',
      copyLink: 'คัดลอกลิงก์ทัวร์',
      linkCopied: 'คัดลอกลิงก์แล้ว',
    },
    menuSections: {
      spaces: {
        title: 'พื้นที่และมุมมอง',
        shortTitle: 'พื้นที่',
        helper: 'เลือกห้องหรือพื้นที่ของบ้าน แล้วเลือกชมมุมกล้องทั้ง 4 ทิศ (เหนือ / ออก / ใต้ / ตก)',
      },
      scenes: {
        title: 'ดีไซน์และบรรยากาศ',
        shortTitle: 'ดีไซน์',
        helper: 'เลือกโหมดการแสดงผล 1 โหมด (ภาพจริง, ดีไซน์ AI, งานเลี้ยง, หรือส่วนต่อเติม) พร้อมปรับแสง',
      },
      lifestyle: {
        title: 'ไลฟ์สไตล์ผู้ซื้อ',
        shortTitle: 'ไลฟ์สไตล์',
        helper: 'เลือกสไตล์การอยู่อาศัยเพื่อพาไปยังห้อง บรรยากาศ และคำแนะนำจากที่ปรึกษาที่เหมาะที่สุด',
      },
      audio: {
        title: 'เสียงนำชมและภาษา',
        shortTitle: 'เสียง/ภาษา',
        helper: 'เปลี่ยนภาษา สกุลเงิน/หน่วยพื้นที่ เสียงบรรยาย วิดีโอที่ปรึกษา คำบรรยาย และเพลงคลอ',
      },
    },
    menuGroups: {
      selectSpace: '1. เลือกห้อง / พื้นที่',
      cameraAnglesIn: '2. มุมมอง 4 ทิศภายใน',
      sceneMode: '1. โหมดการแสดงผล (เลือก 1 โหมด)',
      sceneModeHelper: 'สลับได้อย่างชัดเจนระหว่างภาพถ่ายจริง ดีไซน์ตกแต่งใหม่ บรรยากาศงานเลี้ยง หรือส่วนต่อเติม',
      atmosphereAndTools: '2. แสงบรรยากาศและเครื่องมือชมบ้าน',
      lighting: 'ช่วงเวลาและแสง',
      playbackAndCompare: 'เครื่องมือโต้ตอบ',
      guidedAutoTour: 'ทัวร์นำชมอัตโนมัติ',
      guidedAutoTourDesc: 'หมุนชมมุมกล้องและเปลี่ยนห้องอัตโนมัติพร้อมเสียงบรรยาย',
      beforeAfterCompare: 'เปรียบเทียบภาพจริงกับภาพ AI',
      beforeAfterCompareDesc: 'เลื่อนแถบแบ่งหน้าจอเพื่อเทียบภาพต้นฉบับกับแนวคิดการออกแบบ',
      motionLoops: 'วิดีโอเคลื่อนไหวระดับภาพยนตร์',
      motionLoopsDesc: 'เล่นคลิปบรรยากาศและการแพนกล้อง 90 องศาอย่างนุ่มนวล',
      lifestyleHelper: 'พรีเซ็ตคัดสรรจะพาไปยังห้อง แสง ฉาก และเสียงแนะนำที่ตอบโจทย์ไลฟ์สไตล์นั้นทันที',
      advisorAudio: 'ฟังคำแนะนำที่ปรึกษา',
      language: '1. ภาษาของทัวร์ (เมนู + เสียงบรรยาย)',
      currencyAndUnits: '2. สกุลเงินและหน่วยพื้นที่',
      guideAndCaptions: '3. โหมดที่ปรึกษาและคำบรรยาย',
      closedCaptions: 'แสดงคำบรรยาย (CC)',
      ambientMusic: '4. เพลงคลอบรรยากาศ',
      ambientMusicHint: 'ลดเสียงเพลงอัตโนมัติเมื่อที่ปรึกษาเริ่มบรรยาย',
      musicOff: 'ปิดเพลง',
      guideOff: 'เงียบ',
      guideVoice: 'เสียงบรรยาย',
      guideAgent: 'วิดีโอที่ปรึกษา',
      inspectingOriginal: 'กำลังตรวจสอบภาพถ่ายจริงของอสังหาริมทรัพย์โดยไม่ผ่านการตกแต่ง',
      openSplitCompare: 'เปิดแถบเปรียบเทียบ',
      additionDisclaimerTitle: 'ช่วงงบประมาณเบื้องต้น:',
      additionDisclaimerBody: 'เป็นเพียงแนวคิดและตัวเลขประมาณการเบื้องต้น ขึ้นอยู่กับกฎหมายอาคาร ข้อบังคับนิติบุคคลอาคารชุด/หมู่บ้าน ใบอนุญาต และใบเสนอราคาจากผู้รับเหมาจริง',
    },
    sceneModes: {
      original: { label: 'ภาพจริง (As-Is)', shortLabel: 'ภาพจริง', desc: 'ภาพถ่ายต้นฉบับไม่แต่งเติม' },
      redesign: { label: 'รีดีไซน์ด้วย AI', shortLabel: 'รีดีไซน์', desc: 'แนวคิดตกแต่งภายในใหม่' },
      events: { label: 'จำลองงานเลี้ยง', shortLabel: 'งานเลี้ยง', desc: 'บรรยากาศการรับรองแขก' },
      additions: { label: 'ส่วนต่อเติม', shortLabel: 'ต่อเติม', desc: 'แนวคิดขยายโครงสร้างบ้าน' },
    },
    styles: {
      as_is: { label: 'ห้องจริง (สภาพเดิม)', shortLabel: 'ภาพจริง' },
      vacant_declutter: { label: 'ห้องเปล่าเสมือนจริง', shortLabel: 'ห้องเปล่า' },
      modern_coastal: { label: 'โมเดิร์นโคสทัล', shortLabel: 'โมเดิร์นโคสทัล' },
      warm_transitional: { label: 'วอร์มทรานซิชันนัล', shortLabel: 'ทรานซิชันนัล' },
      chefs_remodel: { label: 'ครัวเชฟรีโมเดล', shortLabel: 'ครัวเชฟ' },
      luxury_contemporary: { label: 'ลักชัวรีคอนเทมโพรารี', shortLabel: 'คอนเทมโพรารี' },
      scandinavian_minimal: { label: 'สแกนดิเนเวียนมินิมอล', shortLabel: 'สแกนดิ' },
      mediterranean_villa: { label: 'เมดิเตอร์เรเนียนวิลล่า', shortLabel: 'วิลล่า' },
      japandi_zen: { label: 'ออร์แกนิกเจแปนดิ', shortLabel: 'เจแปนดิ' },
      old_money_estate: { label: 'ยูโรเปียนเอสเตท', shortLabel: 'ยูโรเปียน' },
    },
    events: {
      none: { label: 'ไม่มีงานเลี้ยง (พื้นที่สงบ)', shortLabel: 'ปกติ' },
      family_gathering: { label: 'วันรวมญาติครอบครัว', shortLabel: 'รวมครอบครัว' },
      cocktail_party: { label: 'ปาร์ตี้ค็อกเทลยามเย็น', shortLabel: 'ค็อกเทลยามเย็น' },
      private_dinner: { label: 'ดินเนอร์เชฟส่วนตัว', shortLabel: 'ดินเนอร์เชฟ' },
      holiday_celebration: { label: 'งานฉลองเทศกาล', shortLabel: 'ฉลองเทศกาล' },
    },
    additions: {
      none: { label: 'โครงสร้างเดิม', shortLabel: 'โครงสร้างเดิม' },
      wine_cellar_bar: { label: '+ ห้องไวน์กระจกและบาร์', shortLabel: '+ บาร์ไวน์' },
      outdoor_kitchen: { label: '+ ซุ้มไม้และครัวเอาท์ดอร์', shortLabel: '+ ครัวเอาท์ดอร์' },
      glass_sunroom: { label: '+ เรือนกระจกซันรูม', shortLabel: '+ เรือนกระจก' },
      infinity_pool: { label: '+ สระอินฟินิตี้และมุมผิงไฟ', shortLabel: '+ สระว่ายน้ำ' },
      adu_casita: { label: '+ เรือนรับรองแยกส่วน (Guest Casita)', shortLabel: '+ เรือนรับรอง' },
    },
    lighting: {
      daylight: 'แสงกลางวัน',
      golden_hour: 'แสงเย็นสีทอง',
      twilight: 'พลบค่ำ',
    },
    musicLabels: {
      coastal_ambient: 'อะคูสติกริมทะเล',
      twilight_lounge: 'เลานจ์ยามค่ำคืน',
      morning_zen: 'เซนยามเช้า',
    },
    demoRoomNames: {
      'room-aerial-demo': 'มุมสูงริมทะเลและทางเข้า',
      'room-great-room-demo': 'โถงรับแขกวิวมหาสมุทร',
      'room-kitchen-demo': 'ครัวเชฟรีโมเดล',
      'room-primary-suite-demo': 'ห้องนอนใหญ่มาสเตอร์สวีท',
      'room-terrace-demo': 'สระอินฟินิตี้และเรือนรับรอง',
      'condo-living': 'ห้องนั่งเล่นเปิดโปร่งและมุมอาหาร',
      'condo-kitchen': 'ครัวหินควอตซ์และเคาน์เตอร์บาร์',
      'condo-primary': 'ห้องนอนหลักพร้อมห้องน้ำในตัว',
      'condo-balcony': 'ระเบียงส่วนตัวมีหลังคา',
      'flagship-living': 'ห้องนั่งเล่นหลักและเตาผิง',
      'flagship-kitchen': 'ครัวเชฟและมุมรับประทานอาหาร',
      'flagship-primary-suite': 'ห้องนอนใหญ่มาสเตอร์สวีท',
      'flagship-courtyard': 'ลานหินไลม์สโตนและเฉลียงไม้ซีดาร์',
      ...DEMO_EXTRA_ROOM_NAMES.th,
    },
    demoPerspectiveLabels: {
      'room-aerial-demo': {
        N: 'ทิศเหนือ — ภาพมุมสูงแสงเย็นริมหน้าผาและมหาสมุทร',
        E: 'ทิศตะวันออก — มุมหน้าบ้านและลานจอดรับรองส่วนตัว',
        S: 'ทิศใต้ — มุมเชื่อมต่อต่อเนื่องเข้าสู่โถงรับแขกใหญ่',
        W: 'ทิศตะวันตก — วิวพระอาทิตย์ตกแปซิฟิกและระเบียงยามค่ำ',
      },
      'room-great-room-demo': {
        N: 'ทิศเหนือ — วิวพาโนรามามหาสมุทรและสระอินฟินิตี้',
        E: 'ทิศตะวันออก — เตาผิงหินไลม์สโตนและชั้นไม้โอ๊คบิวท์อิน',
        S: 'ทิศใต้ — บันไดลอยตัวและโถงต้อนรับสไตล์ประติมากรรม',
        W: 'ทิศตะวันตก — มุมมองเปิดเชื่อมห้องอาหารและครัวเชฟ',
      },
      'room-kitchen-demo': {
        N: 'ทิศเหนือ — เคาน์เตอร์ไอส์แลนด์หินควอตไซต์ลายน้ำตก',
        E: 'ทิศตะวันออก — พื้นที่เชื่อมต่อห้องอาหารและห้องนั่งเล่น',
        S: 'ทิศใต้ — มุมมองสู่เตาผิงและโถงรับแขกใหญ่',
        W: 'ทิศตะวันตก — ประตูเปิดออกสู่ระเบียงวิวมหาสมุทร',
      },
      'room-primary-suite-demo': {
        N: 'ทิศเหนือ — ระเบียงส่วนตัวรับแสงเช้าเหนือมหาสมุทร',
        E: 'ทิศตะวันออก — มุมเตาผิงหินไลม์สโตนและเก้าอี้อ่านหนังสือ',
        S: 'ทิศใต้ — โถงแกลเลอรีส่วนตัวและทางเข้าห้องแต่งตัว',
        W: 'ทิศตะวันตก — วิวมุมสูงแนวชายฝั่งและระเบียงหน้าผา',
      },
      'room-terrace-demo': {
        N: 'ทิศเหนือ — สระอินฟินิตี้ มุมผิงไฟ และอาทิตย์ตกแปซิฟิก',
        E: 'ทิศตะวันออก — พื้นที่สำหรับเรือนรับรองแยกส่วน (Guest Casita)',
        S: 'ทิศใต้ — เชื่อมตรงสู่ครัวเชฟและบาร์เสิร์ฟอาหาร',
        W: 'ทิศตะวันตก — เลานจ์ชมพระอาทิตย์ตกริมชายฝั่ง',
      },
      'condo-living': {
        N: 'หน้าต่างรับแสงทิศใต้และประตูบานเลื่อนสู่ระเบียง',
        E: 'ผนังทีวีและทางเดินสู่ห้องนอนหลัก',
        S: 'ตู้เก็บของหน้าห้องและมุมรับประทานอาหาร',
        W: 'เคาน์เตอร์บาร์เปิดเชื่อมห้องครัวปรับปรุงใหม่',
      },
      'condo-kitchen': {
        N: 'เตาสแตนเลส ตู้ครัวสีขาว และท็อปหินควอตซ์',
        E: 'เคาน์เตอร์บาร์เชื่อมสู่ห้องนั่งเล่น',
        S: 'ตู้เย็นสแตนเลสและผนังเก็บอาหาร',
        W: 'อ่างล้างจานคู่ เครื่องล้างจาน และโซนเตรียมอาหาร',
      },
      'condo-primary': {
        N: 'ผนังเตียงควีนไซส์และหน้าต่างรับแสงธรรมชาติ',
        E: 'ทางเข้าห้องน้ำในตัวและตู้เสื้อผ้าวอล์กอิน',
        S: 'ผนังตู้ลิ้นชักและประตูทางเข้าห้อง',
        W: 'ผนังตกแต่งและมุมอ่านหนังสือเงียบสงบ',
      },
      'condo-balcony': {
        N: 'วิวสวนต้นไม้ร่มรื่นและย่านอาคารอิฐ',
        E: 'ผนังความเป็นส่วนตัวและไฟระเบียงมีหลังคา',
        S: 'ประตูกระจกบานเลื่อนกลับเข้าห้องนั่งเล่น',
        W: 'ราวกันตกด้านข้างและวิวถนนร่มรื่น',
      },
      'flagship-living': {
        N: 'ประตูกระจกบานเลื่อนกรอบดำและสวนต้นโอ๊ค',
        E: 'เตาผิงอิฐทาสีขาวและทางเดินสู่มาสเตอร์สวีท',
        S: 'โถงทางเข้าและคอนโซลไม้โอ๊ค',
        W: 'มุมมองเปิดสู่ครัวเชฟและเคาน์เตอร์ไอส์แลนด์',
      },
      'flagship-kitchen': {
        N: 'ไอส์แลนด์กลาง ตู้ไม้โอ๊คขาว และหน้าต่างวิวสวน',
        E: 'ทางเชื่อมเปิดกลับสู่ห้องนั่งเล่นหลัก',
        S: 'มุมรับประทานอาหารเช้ารับแสงแดด',
        W: 'ห้องเก็บอาหารและผนังเครื่องใช้ไฟฟ้าบิวท์อิน',
      },
      'flagship-primary-suite': {
        N: 'เพดานทรงสูงและหน้าต่างบานใหญ่ชมต้นโอ๊ค',
        E: 'ประตูคู่เปิดสู่ลานสวนส่วนตัวและมุมอ่านหนังสือ',
        S: 'ห้องน้ำสปาในตัวและตู้เสื้อผ้าวอล์กอิน',
        W: 'ผนังแกลเลอรีทางเข้าห้อง',
      },
      'flagship-courtyard': {
        N: 'เฉลียงไม้ซีดาร์มีหลังคาและสนามหญ้าต้นโอ๊คใหญ่',
        E: 'กำแพงสวนหินและทางเดินเชื่อมมาสเตอร์สวีท',
        S: 'ประตูกระจกด้านหลังและโถงห้องนั่งเล่นหลัก',
        W: 'เคาน์เตอร์ครัวเอาท์ดอร์และสวนด้านข้าง',
      },
      ...DEMO_EXTRA_PERSPECTIVE_LABELS.th,
    },
    disclosure: {
      footerPrefix: 'ภาพจำลองเสริมด้วย AI:',
      footerText: 'อ้างอิงจากภาพถ่ายจริง สัดส่วน และโครงสร้างจริงของทรัพย์สิน แตะเพื่ออ่านรายละเอียด',
      modalTitle: 'คำชี้แจงเรื่องภาพจำลอง AI และความถูกต้องของทรัพย์สิน',
      modalSubtitle: 'ประกาศความโปร่งใสสำหรับลูกค้าและนายหน้าอสังหาริมทรัพย์ทั่วโลก',
      bodyGrounded:
        'ทัวร์ชมทรัพย์สินแบบอินเทอร์แอคทีฟนี้ใช้ AI ช่วยจำลองภาพเพื่อสร้างแรงบันดาลใจ โดยอ้างอิงโดยตรงจากภาพถ่ายจริง สัดส่วนโครงสร้างห้อง ตำแหน่งหน้าต่าง แนวสายตา และองค์ประกอบทางสถาปัตยกรรมจริงของทรัพย์สิน',
      bodyOriginal:
        'ตรวจสอบภาพถ่ายจริงได้ตลอดเวลา: แตะปุ่ม เปรียบเทียบ หรือเลือก ภาพจริง (As-Is) ภายในเมนูทัวร์ เพื่อเปรียบเทียบภาพถ่ายต้นฉบับที่ไม่ได้ตกแต่งเคียงข้างกับภาพจำลอง AI',
      gotItBtn: 'เข้าใจแล้ว — กลับสู่ทัวร์ชมทรัพย์สิน',
    },
    lead: {
      contextHeader: 'ข้อมูลมุมมองที่ส่งให้ที่ปรึกษาของคุณ',
      howCanWeHelp: 'ต้องการให้เราช่วยดูแลเรื่องใด?',
      fullName: 'ชื่อ-นามสกุล *',
      namePlaceholder: 'คุณสมชาย ใจดี',
      email: 'อีเมล *',
      emailPlaceholder: 'somchai@example.com',
      phone: 'เบอร์โทร / LINE ID / WhatsApp (ไม่บังคับ)',
      phonePlaceholder: '08x-xxx-xxxx หรือ @lineid',
      notes: 'รายละเอียดเพิ่มเติม / วันเวลาที่สะดวก',
      notesPlaceholder: 'สนใจนัดชมสถานที่จริง หรือสอบถามข้อมูลเพิ่มเติมเรื่องเอกสารสิทธิ์และค่าส่วนกลาง...',
      sendRequest: 'ส่งคำขอติดต่อ',
      sending: 'กำลังส่งข้อมูล...',
      receivedTitle: 'ได้รับข้อมูลของคุณเรียบร้อยแล้ว',
      returnBtn: 'กลับสู่ทัวร์ชมทรัพย์สิน',
      openListingWebsite: 'เปิดเว็บไซต์ประกาศทรัพย์สิน',
      requiredError: 'กรุณากรอกชื่อและอีเมลของคุณ',
      inquiryOptions: {
        schedule_showing: {
          label: 'นัดชมทรัพย์สินแบบส่วนตัว',
          desc: 'จองเวลานัดชมสถานที่จริง หรือทัวร์ไลฟ์สดกับที่ปรึกษา',
        },
        renovation_quote: {
          label: 'ขอใบประเมินราคารีโนเวท',
          desc: 'สอบถามงบประมาณเบื้องต้นสำหรับแนวคิดดีไซน์ AI ที่กำลังชม',
        },
        financing_info: {
          label: 'ข้อมูลสินเชื่อและโควต้าต่างชาติ',
          desc: 'ปรึกษาสินเชื่อบ้าน โควต้าต่างชาติ (Freehold) หรือสินเชื่อตกแต่งต่อเติม',
        },
        general: {
          label: 'สอบถามข้อมูลทรัพย์สินทั่วไป',
          desc: 'สอบถามเรื่องโฉนด เอกสารสิทธิ์ ค่าส่วนกลาง นิติบุคคล หรือทำเลใกล้เคียง',
        },
      },
    },
  },
}

function buildExpandedLanguageStrings(
  base: PlayerLocalizedStrings,
  patch: ExpandedLangPatch
): PlayerLocalizedStrings {
  const styles = { ...base.styles }
  for (const [k, label] of Object.entries(patch.styles)) {
    const styleKey = k as PropertyStyleId
    styles[styleKey] = { label, shortLabel: label }
  }
  return {
    ...base,
    compassFull: patch.compassFull,
    header: { ...base.header, ...patch.header },
    stage: { ...base.stage, ...patch.stage },
    guideBar: { ...base.guideBar, ...patch.guideBar },
    dock: { ...base.dock, ...patch.dock },
    styles,
  }
}

export const PLAYER_I18N: Record<PropertyLanguageCode, PlayerLocalizedStrings> = {
  ...CORE_PLAYER_I18N,
  zh: buildExpandedLanguageStrings(CORE_PLAYER_I18N.en, EXPANDED_LANG_PATCHES.zh),
  ar: buildExpandedLanguageStrings(CORE_PLAYER_I18N.en, EXPANDED_LANG_PATCHES.ar),
  fr: buildExpandedLanguageStrings(CORE_PLAYER_I18N.en, EXPANDED_LANG_PATCHES.fr),
  de: buildExpandedLanguageStrings(CORE_PLAYER_I18N.en, EXPANDED_LANG_PATCHES.de),
  ko: buildExpandedLanguageStrings(CORE_PLAYER_I18N.en, EXPANDED_LANG_PATCHES.ko),
  pt: buildExpandedLanguageStrings(CORE_PLAYER_I18N.en, EXPANDED_LANG_PATCHES.pt),
  ru: buildExpandedLanguageStrings(CORE_PLAYER_I18N.en, EXPANDED_LANG_PATCHES.ru),
}

export function getPlayerStrings(lang: PropertyLanguageCode): PlayerLocalizedStrings {
  return PLAYER_I18N[lang] ?? PLAYER_I18N.en
}

const TENURE_TRANSLATIONS: Record<string, Partial<Record<PropertyLanguageCode, string>>> = {
  condominium: {
    en: 'Condominium',
    es: 'Condominio',
    ja: 'コンドミニアム',
    th: 'คอนโดมิเนียม',
    zh: '公寓产权',
    ar: 'شقة تمليك',
    fr: 'Copropriété',
    de: 'Eigentumswohnung',
    ko: '콘도미니엄',
    pt: 'Condomínio',
    ru: 'Кондоминиум',
  },
  'fee simple': {
    en: 'Fee Simple',
    es: 'Plena Propiedad',
    ja: '所有権',
    th: 'กรรมสิทธิ์สมบูรณ์',
    zh: '永久产权',
    ar: 'تملك حر',
    fr: 'Pleine Propriété',
    de: 'Volleigentum',
    ko: '완전 소유권',
    pt: 'Propriedade Plena',
    ru: 'Полная собственность',
  },
  freehold: {
    en: 'Freehold',
    es: 'Propiedad Plena',
    ja: '所有権',
    th: 'กรรมสิทธิ์ขาด (Freehold)',
    zh: '永久产权',
    ar: 'تملك حر',
    fr: 'Pleine Propriété',
    de: 'Volleigentum',
    ko: '영구 소유권',
    pt: 'Propriedade Plena',
    ru: 'Фригольд',
  },
  leasehold: {
    en: 'Leasehold',
    es: 'Arrendamiento',
    ja: '借地権',
    th: 'สิทธิการเช่า',
    zh: '租赁产权',
    ar: 'حق انتفاع',
    fr: 'Bail Emphytéotique',
    de: 'Erbbaurecht',
    ko: '임대 소유권',
    pt: 'Arrendamento',
    ru: 'Аренда',
  },
}

export function localizeTenureLabel(
  tenure: string | null | undefined,
  lang: PropertyLanguageCode
): string {
  const raw = (tenure || '').trim()
  if (!raw || lang === 'en') return raw
  const match = TENURE_TRANSLATIONS[raw.toLowerCase()]
  return match?.[lang] || raw
}

export function localize360DecorLayerLabel(
  layer: Pick<PropertyRoom360DecorLayer, 'style' | 'tier' | 'label' | 'labelsByLanguage'>,
  lang: PropertyLanguageCode
): string {
  if (layer.labelsByLanguage?.[lang]) return layer.labelsByLanguage[lang]!
  if (lang === 'en') return layer.label
  const strings = getPlayerStrings(lang)
  if (layer.tier === 'as_is' || layer.style === 'as_is') {
    return strings.stage.realRoomAsIs
  }
  return strings.styles[layer.style]?.label || layer.label
}

export function localize360DisclosureLabel(
  layer: Pick<PropertyRoom360DecorLayer, 'tier' | 'style' | 'disclosureLabel' | 'disclosureByLanguage'>,
  lang: PropertyLanguageCode
): string {
  if (layer.disclosureByLanguage?.[lang]) return layer.disclosureByLanguage[lang]!
  if (lang === 'en') return layer.disclosureLabel
  const strings = getPlayerStrings(lang)
  if (layer.tier === 'as_is' || layer.style === 'as_is') {
    return strings.stage.verified360AsIs
  }
  if (layer.tier === 'declutter' || layer.style === 'vacant_declutter') {
    return strings.stage.virtualDeclutterDisclosure
  }
  return strings.stage.virtuallyStagedDecorDisclosure
}

export function localize360HotspotLabel(
  hotspot: Pick<PropertyRoom360Hotspot, 'label' | 'labelsByLanguage'>,
  lang: PropertyLanguageCode
): string {
  return hotspot.labelsByLanguage?.[lang] || hotspot.label
}

export function localize360LivingExperienceLabel(
  exp: Pick<PropertyRoom360LivingExperience, 'label' | 'labelsByLanguage'>,
  lang: PropertyLanguageCode
): string {
  return exp.labelsByLanguage?.[lang] || exp.label
}

export function localize360LivingExperienceSummary(
  exp: Pick<PropertyRoom360LivingExperience, 'summary' | 'summaryByLanguage'>,
  lang: PropertyLanguageCode
): string {
  return exp.summaryByLanguage?.[lang] || exp.summary || ''
}

export function localize360LivingExperienceDisclosure(
  exp: Pick<PropertyRoom360LivingExperience, 'disclosureLabel' | 'disclosureByLanguage'>,
  lang: PropertyLanguageCode
): string {
  if (exp.disclosureByLanguage?.[lang]) return exp.disclosureByLanguage[lang]!
  if (lang === 'en' && exp.disclosureLabel) return exp.disclosureLabel
  return getPlayerStrings(lang).stage.livingMotionDisclosure
}

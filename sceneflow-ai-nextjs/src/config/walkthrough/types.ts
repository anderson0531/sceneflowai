import type { FeatureRoomId } from '@/config/landing/featureRoomMedia'

export type WalkthroughScreenId =
  | 'dashboard'
  | 'projects'
  | 'series-room'
  | 'producer-team'
  | 'blueprint-room'
  | 'production-stage'
  | 'screening-room'

export interface SpotlightRect {
  /** Left edge in percentage (0–100) of the canvas */
  leftPct: number
  /** Top edge in percentage (0–100) of the canvas */
  topPct: number
  /** Width in percentage (0–100) of the canvas */
  widthPct: number
  /** Height in percentage (0–100) of the canvas */
  heightPct: number
}

export interface WalkthroughInAppAction {
  label: string
  /** Optional window CustomEvent dispatched when rendered inside the authenticated studio */
  event?: string
  /** Optional Next.js route path when rendered inside the authenticated studio */
  href?: string
}

export interface WalkthroughHotspot {
  id: string
  /** 1-based pin index within the sub-screen */
  number: number
  /** Pin center horizontal position in % (0–100) */
  xPct: number
  /** Pin center vertical position in % (0–100) */
  yPct: number
  /** Highlight region for X-Ray Spotlight mode */
  spotlight: SpotlightRect
  /** Zoom scale when Guided Auto-Tour focuses this control (default 1.38) */
  tourZoom?: number
  /** Short control name */
  title: string
  /** UI area / toolbar / tab location badge */
  locationTag: string
  /** Clear explanation of what the control does and how it works */
  howItWorks: string
  /** Optional custom spoken-first narrator script for Guided Tour audio */
  narration?: string
  /** Practical workflow tip or creative/business benefit */
  proTip?: string
  /** Optional credit cost or efficiency note */
  creditNote?: string
  /** Search keywords for Cmd+K control lookup */
  tags: readonly string[]
  /** Optional live action surfaced only in authenticated Studio Academy / JIT mode */
  inAppAction?: WalkthroughInAppAction
}

export interface WalkthroughSubScreen {
  id: string
  title: string
  shortTitle: string
  subtitle: string
  /** Natural presentation mode of the screenshot canvas */
  aspectMode: '16/9' | 'tall-scroll'
  /** Key into KEY_FEATURE_SCREENSHOTS (automatically resolves localized 5120px WebP where available) */
  screenshotKey?: string
  /** Direct fallback or standalone image path */
  screenshotSrc?: string
  /** True when screenshotSrc is a high-res live studio capture rather than a schematic fallback */
  isLiveCapture: boolean
  /** Optional 7-language room overview video ID for Interactive Map <-> Video Tour toggle */
  videoRoomId?: FeatureRoomId
  /** Concise workflow summary shown in the sub-screen header */
  summary: string
  hotspots: readonly WalkthroughHotspot[]
}

export interface WalkthroughScreen {
  id: WalkthroughScreenId
  order: number
  title: string
  shortTitle: string
  badge: string
  tagline: string
  /** Live app route hint shown as a subtle technical pill */
  routeHint: string
  accentGradient: string
  accentBadgeClass: string
  /** Optional default 7-language room overview video */
  videoRoomId?: FeatureRoomId
  subScreens: readonly WalkthroughSubScreen[]
}

export interface WalkthroughSearchHit {
  screenId: WalkthroughScreenId
  screenTitle: string
  subScreenId: string
  subScreenTitle: string
  hotspot: WalkthroughHotspot
  score: number
}

/**
 * Pillar 8: Creator Brand Kit & Show Automation
 *
 * Persists a creator's recurring show identity across episodes:
 * - Locked 3-angle 2K Studio Host Plates (Cam A / Cam B / Cam C)
 * - Default Continuity Studio Set & Cloned/AI Voice config
 * - Broadcast mastering defaults (-14 LUFS YouTube / -16 LUFS Podcast + sidechain music ducking)
 * - Packaging typography & kinetic caption styling + brand accent colors + lower-third metadata
 */

import type { MixerLoudnessTarget } from '@/components/vision/scene-production/types'
import type { KineticCaptionStyleId } from './kineticCaptionsEngine'
import type { PackagingTypographyStyleId } from './packagingLab'
import type { VirtualCameraAngleId } from './multiCamVirtualStudio'

export interface CreatorBrandKit {
  version: number
  updatedAt: string
  /** Show & Channel Identity */
  channelName: string
  showTitle: string
  tagline: string
  hostDisplayName: string
  hostRoleTitle: string
  nicheTone: string
  /** Locked Visual Continuity */
  primaryHostPhotoUrl?: string
  defaultStudioLocationId?: string
  defaultStudioLocationName?: string
  defaultStudioLocationUrl?: string
  /** 3-Angle Virtual Studio Pack keyed by VirtualCameraAngleId */
  virtualCameraPlates: Partial<Record<VirtualCameraAngleId, string>>
  /** Locked Audio & Mastering Defaults */
  defaultVoiceProvider: 'google' | 'elevenlabs' | 'recorded'
  defaultVoiceId?: string
  defaultVoiceName?: string
  loudnessTarget: MixerLoudnessTarget
  autoDuckMusic: boolean
  introStingerUrl?: string
  outroStingerUrl?: string
  /** Locked Packaging & Typography Brand */
  primaryAccentHex: string
  secondaryAccentHex: string
  packagingTypographyStyle: PackagingTypographyStyleId
  kineticCaptionStyle: KineticCaptionStyleId
  /** Multi-language global targets */
  defaultGlobalLanguages: string[]
  /** Default YouTube end-screen CTA / description footer */
  defaultDescriptionFooter: string
}

export const DEFAULT_CREATOR_BRAND_KIT: CreatorBrandKit = {
  version: 1,
  updatedAt: '',
  channelName: '',
  showTitle: '',
  tagline: '',
  hostDisplayName: '',
  hostRoleTitle: 'Host & Creator',
  nicheTone: 'Intelligent, direct, documentary-grade creator commentary (zero hype, high clarity)',
  virtualCameraPlates: {},
  defaultVoiceProvider: 'google',
  loudnessTarget: 'web-14lufs',
  autoDuckMusic: true,
  primaryAccentHex: '#F59E0B',
  secondaryAccentHex: '#06B6D4',
  packagingTypographyStyle: 'mkbhd_clean',
  kineticCaptionStyle: 'documentary_clean',
  defaultGlobalLanguages: ['es', 'pt', 'fr', 'de', 'ja'],
  defaultDescriptionFooter: '',
}

const BRAND_KIT_STORAGE_KEY = 'sceneflow:creatorBrandKit:v1'

export function normalizeCreatorBrandKit(raw: unknown): CreatorBrandKit {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CREATOR_BRAND_KIT, virtualCameraPlates: {} }
  }
  const obj = raw as Partial<CreatorBrandKit>
  const loudness: MixerLoudnessTarget =
    obj.loudnessTarget === 'podcast-16lufs' ||
    obj.loudnessTarget === 'broadcast-24lkfs' ||
    obj.loudnessTarget === 'off'
      ? obj.loudnessTarget
      : 'web-14lufs'

  return {
    ...DEFAULT_CREATOR_BRAND_KIT,
    ...obj,
    loudnessTarget: loudness,
    autoDuckMusic: obj.autoDuckMusic ?? true,
    virtualCameraPlates:
      obj.virtualCameraPlates && typeof obj.virtualCameraPlates === 'object'
        ? { ...obj.virtualCameraPlates }
        : {},
    defaultGlobalLanguages:
      Array.isArray(obj.defaultGlobalLanguages) && obj.defaultGlobalLanguages.length > 0
        ? obj.defaultGlobalLanguages.filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
        : [...DEFAULT_CREATOR_BRAND_KIT.defaultGlobalLanguages],
  }
}

export function readBrandKitFromMetadata(metadata: unknown): CreatorBrandKit {
  const m = (metadata && typeof metadata === 'object' ? metadata : {}) as Record<string, unknown>
  const visionPhase = (m.visionPhase && typeof m.visionPhase === 'object'
    ? m.visionPhase
    : {}) as Record<string, unknown>
  const raw = m.brandKit ?? visionPhase.creatorBrandKit
  if (raw) return normalizeCreatorBrandKit(raw)
  return loadLocalBrandKit()
}

export function mergeBrandKitIntoMetadata(
  metadata: Record<string, unknown>,
  kit: CreatorBrandKit
): Record<string, unknown> {
  const normalized: CreatorBrandKit = {
    ...normalizeCreatorBrandKit(kit),
    updatedAt: new Date().toISOString(),
  }
  const visionPhase =
    metadata.visionPhase && typeof metadata.visionPhase === 'object'
      ? (metadata.visionPhase as Record<string, unknown>)
      : {}
  return {
    ...metadata,
    brandKit: normalized,
    visionPhase: {
      ...visionPhase,
      creatorBrandKit: normalized,
    },
  }
}

export function loadLocalBrandKit(): CreatorBrandKit {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_CREATOR_BRAND_KIT, virtualCameraPlates: {} }
  }
  try {
    const raw = window.localStorage.getItem(BRAND_KIT_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_CREATOR_BRAND_KIT, virtualCameraPlates: {} }
    return normalizeCreatorBrandKit(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_CREATOR_BRAND_KIT, virtualCameraPlates: {} }
  }
}

export function saveLocalBrandKit(kit: CreatorBrandKit): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    const cleanPlates: Partial<Record<VirtualCameraAngleId, string>> = {}
    for (const [k, url] of Object.entries(kit.virtualCameraPlates || {})) {
      if (typeof url === 'string' && url && !url.startsWith('blob:')) {
        cleanPlates[k as VirtualCameraAngleId] = url
      }
    }
    window.localStorage.setItem(
      BRAND_KIT_STORAGE_KEY,
      JSON.stringify({
        ...kit,
        updatedAt: new Date().toISOString(),
        virtualCameraPlates: cleanPlates,
      })
    )
  } catch {
    // ignore storage quota issues
  }
}

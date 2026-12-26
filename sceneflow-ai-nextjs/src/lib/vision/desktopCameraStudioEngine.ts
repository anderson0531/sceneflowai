/**
 * Desktop Camera Studio Real-Time Processing Engine
 *
 * Modular browser-native video & audio pipeline backing `DesktopCameraStudioModal`:
 *  1. Studio Backgrounds — Continuity Vault Locations, AI-generated 2K backdrops,
 *     custom uploaded images, optical DSLR bokeh blur, and physical Chroma Key
 *     (green/blue screen) with edge spill suppression.
 *  2. Appearance, Lighting & Broadcast Grading — 6 calibrated studio LUT presets,
 *     Pro-Mist soft-skin beauty diffusion, virtual key light (exposure), warmth,
 *     contrast, saturation, optical vignette, and digital auto-framing zoom/pan.
 *  3. Broadcast Voice DSP (Web Audio API) — live 85 Hz rumble high-pass filter,
 *     3-band vocal EQ (warmth / mud cut / presence), air sheen, and broadcast
 *     dynamics compressor/limiter baked directly into the recorded audio track.
 *  4. Per-Project Look Persistence — saves the active Studio Look & Continuity
 *     Backdrop in localStorage keyed by projectId for episode-to-episode consistency.
 */

export type StudioBackgroundMode = 'none' | 'blur' | 'image' | 'chroma_key'

export type StudioColorPresetId =
  | 'natural'
  | 'warm_cinema'
  | 'crisp_broadcast'
  | 'soft_editorial'
  | 'moody_podcast'
  | 'bw_noir'

export type StudioVoicePresetId = 'raw' | 'broadcast' | 'podcast_warm' | 'crisp_presenter'

export interface StudioLocationOption {
  id: string
  location: string
  locationDisplay?: string
  imageUrl: string
  description?: string
}

export interface StudioHostWardrobeHint {
  name: string
  wardrobe: string
  avatarUrl?: string
}

export interface StudioLookSettings {
  backgroundMode: StudioBackgroundMode
  backgroundImageUrl: string | null
  backgroundLabel: string | null
  /** Optical lens blur (px) applied to room in 'blur' mode OR subtle DOF defocus on virtual backdrop (0..24). */
  backgroundBlurPx: number
  /** Mask edge feathering in px (0..8) for natural hair/shoulder cutouts. */
  edgeFeatherPx: number
  /** Physical chroma key screen color when backgroundMode === 'chroma_key'. */
  chromaKeyColor: 'green' | 'blue'
  /** Chroma key sensitivity threshold (20..90). */
  chromaKeyTolerance: number
  /** 1-click studio color grade preset. */
  colorPreset: StudioColorPresetId
  /** Real-time Pro-Mist soft-skin beauty diffusion (0..100). */
  skinSoftening: number
  /** GPU adaptive close-up detail clarity / unsharp mask (0..100) to sharpen soft laptop webcams. */
  sharpness: number
  /** Virtual key light brightness adjustment (-30..30). */
  exposure: number
  /** Color temperature white-balance warmth (-30 cool .. +30 warm). */
  warmth: number
  /** Contrast adjustment (-25..25). */
  contrast: number
  /** Color saturation adjustment (-30..30). */
  saturation: number
  /** Cinema lens edge vignette intensity (0..60). */
  vignette: number
  /** Digital framing zoom (1.0 .. 1.5). */
  zoom: number
  /** Vertical headroom offset (-20 .. +20%). */
  panY: number
  /** Preview-only rule-of-thirds & lens eye-line framing guide (never burned into recording). */
  showFramingGuides: boolean
  /** Real-time Web Audio broadcast voice preset. */
  voicePreset: StudioVoicePresetId
  /** Microphone gain multiplier (0.5 .. 2.5). */
  micGain: number
  /** 85 Hz high-pass filter cutting desk rumble, HVAC hum, and plosives. */
  voiceRumbleFilter: boolean
  /** Browser room noise suppression (helpful for laptop fans; turn off in quiet rooms or with external studio mics for fuller warmth). */
  voiceNoiseSuppression: boolean
}

export interface StudioColorPresetSpec {
  id: StudioColorPresetId
  label: string
  description: string
  brightness: number // 1.0 = neutral
  contrast: number // 1.0 = neutral
  saturate: number // 1.0 = neutral
  sepia: number // 0..1
  grayscale: number // 0..1
  warmthBias: number // -15..15 subtle tint overlay
  defaultVignette: number // 0..60
  swatchClass: string
}

export const STUDIO_COLOR_PRESETS: Record<StudioColorPresetId, StudioColorPresetSpec> = {
  natural: {
    id: 'natural',
    label: 'Natural Studio',
    description: 'True-to-life zero-latency camera color with clean skin tones.',
    brightness: 1.0,
    contrast: 1.0,
    saturate: 1.0,
    sepia: 0,
    grayscale: 0,
    warmthBias: 0,
    defaultVignette: 0,
    swatchClass: 'from-slate-300 to-slate-500',
  },
  warm_cinema: {
    id: 'warm_cinema',
    label: 'Warm Cinema',
    description: 'Flattering golden key light with rich filmic depth.',
    brightness: 1.03,
    contrast: 1.08,
    saturate: 1.08,
    sepia: 0.08,
    grayscale: 0,
    warmthBias: 10,
    defaultVignette: 22,
    swatchClass: 'from-amber-400 to-orange-700',
  },
  crisp_broadcast: {
    id: 'crisp_broadcast',
    label: 'Crisp Broadcast',
    description: 'Punchy YouTube & news-desk clarity with bright daylight balance.',
    brightness: 1.06,
    contrast: 1.1,
    saturate: 1.06,
    sepia: 0,
    grayscale: 0,
    warmthBias: -4,
    defaultVignette: 8,
    swatchClass: 'from-cyan-300 to-blue-600',
  },
  soft_editorial: {
    id: 'soft_editorial',
    label: 'Soft Editorial',
    description: 'Creamy highlights and gentle contrast ideal for documentary hosts.',
    brightness: 1.05,
    contrast: 0.96,
    saturate: 0.95,
    sepia: 0.05,
    grayscale: 0,
    warmthBias: 5,
    defaultVignette: 14,
    swatchClass: 'from-rose-200 to-amber-400',
  },
  moody_podcast: {
    id: 'moody_podcast',
    label: 'Moody Podcast',
    description: 'Deep shadows, warm vocal studio glow, and focused cinema vignette.',
    brightness: 0.97,
    contrast: 1.15,
    saturate: 1.05,
    sepia: 0.06,
    grayscale: 0,
    warmthBias: 8,
    defaultVignette: 36,
    swatchClass: 'from-purple-500 to-slate-900',
  },
  bw_noir: {
    id: 'bw_noir',
    label: 'B&W Noir',
    description: 'High-contrast monochrome documentary interview grade.',
    brightness: 1.02,
    contrast: 1.18,
    saturate: 0,
    sepia: 0,
    grayscale: 1,
    warmthBias: 0,
    defaultVignette: 30,
    swatchClass: 'from-zinc-200 to-zinc-800',
  },
}

export const STUDIO_COLOR_PRESET_LIST: readonly StudioColorPresetSpec[] = [
  STUDIO_COLOR_PRESETS.natural,
  STUDIO_COLOR_PRESETS.warm_cinema,
  STUDIO_COLOR_PRESETS.crisp_broadcast,
  STUDIO_COLOR_PRESETS.soft_editorial,
  STUDIO_COLOR_PRESETS.moody_podcast,
  STUDIO_COLOR_PRESETS.bw_noir,
]

export interface StudioVoicePresetSpec {
  id: StudioVoicePresetId
  label: string
  description: string
  highPassHz: number
  lowShelfDb: number // @ 160 Hz (warmth)
  mudCutDb: number // @ 380 Hz (boxiness removal)
  presenceDb: number // @ 3200 Hz (vocal clarity)
  airShelfDb: number // @ 9000 Hz (crisp sheen / de-ess)
  compressorThresholdDb: number
  compressorRatio: number
  compressorKneeDb: number
}

export const STUDIO_VOICE_PRESETS: Record<StudioVoicePresetId, StudioVoicePresetSpec> = {
  broadcast: {
    id: 'broadcast',
    label: 'Broadcast Voice',
    description: 'Warmth + mud cut + vocal clarity + smooth radio leveling (Recommended).',
    highPassHz: 85,
    lowShelfDb: 2.5,
    mudCutDb: -2.5,
    presenceDb: 3.0,
    airShelfDb: 1.5,
    compressorThresholdDb: -20,
    compressorRatio: 4,
    compressorKneeDb: 14,
  },
  podcast_warm: {
    id: 'podcast_warm',
    label: 'Podcast Warm',
    description: 'Richer low-end proximity warmth and tighter vocal dynamics.',
    highPassHz: 75,
    lowShelfDb: 4.5,
    mudCutDb: -3.0,
    presenceDb: 2.0,
    airShelfDb: 0.5,
    compressorThresholdDb: -24,
    compressorRatio: 5.5,
    compressorKneeDb: 12,
  },
  crisp_presenter: {
    id: 'crisp_presenter',
    label: 'Crisp Presenter',
    description: 'Brighter diction and speech intelligibility for demos & tutorials.',
    highPassHz: 100,
    lowShelfDb: 1.0,
    mudCutDb: -3.5,
    presenceDb: 4.5,
    airShelfDb: 2.5,
    compressorThresholdDb: -18,
    compressorRatio: 3.5,
    compressorKneeDb: 16,
  },
  raw: {
    id: 'raw',
    label: 'Raw Mic',
    description: 'Unprocessed direct microphone signal (bypasses studio EQ & compression).',
    highPassHz: 20,
    lowShelfDb: 0,
    mudCutDb: 0,
    presenceDb: 0,
    airShelfDb: 0,
    compressorThresholdDb: 0,
    compressorRatio: 1,
    compressorKneeDb: 0,
  },
}

export const STUDIO_VOICE_PRESET_LIST: readonly StudioVoicePresetSpec[] = [
  STUDIO_VOICE_PRESETS.broadcast,
  STUDIO_VOICE_PRESETS.podcast_warm,
  STUDIO_VOICE_PRESETS.crisp_presenter,
  STUDIO_VOICE_PRESETS.raw,
]

export interface StudioBackdropTemplate {
  id: string
  label: string
  prompt: string
}

export const STUDIO_AI_BACKDROP_TEMPLATES: readonly StudioBackdropTemplate[] = [
  {
    id: 'podcast_desk',
    label: 'Modern Podcast Studio',
    prompt:
      'Empty modern cinematic podcast and creator broadcast studio background, acoustic wood slat wall with warm amber practical accent LEDs, subtle teal rim light, matte dark shelving, shallow f/2.0 depth of field, eye-level 35mm camera angle, no people, no text',
  },
  {
    id: 'bookshelf_office',
    label: 'Executive Bookshelf Office',
    prompt:
      'Empty refined architectural home studio and bookshelf office background, dark walnut built-in bookshelves with warm brass practical desk lamps, indoor greenery, soft natural window bounce, shallow cinema depth of field, eye-level camera angle, no people, no text',
  },
  {
    id: 'editorial_loft',
    label: 'Warm Creator Loft',
    prompt:
      'Empty sunlit industrial creative loft studio background, exposed brick and textured plaster, warm tungsten Edison practicals, subtle soft bokeh background depth, eye-level medium shot framing, cinema lighting, no people, no text',
  },
  {
    id: 'clean_cyclorama',
    label: 'Clean Broadcast Studio',
    prompt:
      'Empty sleek minimalist modern broadcast studio cyclorama background, soft architectural charcoal-to-navy studio gradient lighting with subtle glowing cyan horizon accent, crisp commercial television lighting, eye-level camera, no people, no text',
  },
]

export const DEFAULT_STUDIO_LOOK_SETTINGS: StudioLookSettings = {
  backgroundMode: 'none',
  backgroundImageUrl: null,
  backgroundLabel: null,
  backgroundBlurPx: 0,
  edgeFeatherPx: 2,
  chromaKeyColor: 'green',
  chromaKeyTolerance: 48,
  colorPreset: 'natural',
  skinSoftening: 0,
  sharpness: 0,
  exposure: 0,
  warmth: 0,
  contrast: 0,
  saturation: 0,
  vignette: 0,
  zoom: 1,
  panY: 0,
  showFramingGuides: false,
  voicePreset: 'broadcast',
  micGain: 1.0,
  voiceRumbleFilter: true,
  voiceNoiseSuppression: true,
}

/**
 * Returns true if any visual processing (background, LUT, beauty, clarity, zoom, or vignette)
 * requires routing the live camera through our real-time Studio Compositor Canvas.
 */
export function needsStudioCanvasPipeline(settings: StudioLookSettings): boolean {
  return (
    settings.backgroundMode !== 'none' ||
    settings.colorPreset !== 'natural' ||
    settings.skinSoftening > 0 ||
    (settings.sharpness || 0) > 0 ||
    settings.exposure !== 0 ||
    settings.warmth !== 0 ||
    settings.contrast !== 0 ||
    settings.saturation !== 0 ||
    settings.vignette > 0 ||
    settings.zoom > 1.005 ||
    settings.panY !== 0
  )
}

/**
 * Compose a Canvas2D / CSS filter string combining the active Broadcast Color Preset
 * with manual Exposure, Contrast, Saturation, and Warmth controls.
 */
export function buildStudioCanvasFilterString(settings: StudioLookSettings): string {
  const preset = STUDIO_COLOR_PRESETS[settings.colorPreset] ?? STUDIO_COLOR_PRESETS.natural
  const brightness = Math.max(0.5, Math.min(1.6, preset.brightness + settings.exposure / 100))
  const contrast = Math.max(0.6, Math.min(1.6, preset.contrast + settings.contrast / 100))
  const saturate =
    preset.grayscale >= 1
      ? 0
      : Math.max(0, Math.min(1.8, preset.saturate + settings.saturation / 100))
  const extraWarmSepia =
    preset.grayscale >= 1 ? 0 : Math.max(0, Math.min(0.35, preset.sepia + Math.max(0, settings.warmth) * 0.004))

  const isNeutral =
    Math.abs(brightness - 1) < 0.005 &&
    Math.abs(contrast - 1) < 0.005 &&
    Math.abs(saturate - 1) < 0.005 &&
    extraWarmSepia <= 0.005 &&
    preset.grayscale <= 0

  if (isNeutral) return 'none'

  const parts: string[] = [
    `brightness(${brightness.toFixed(3)})`,
    `contrast(${contrast.toFixed(3)})`,
    `saturate(${saturate.toFixed(3)})`,
  ]
  if (extraWarmSepia > 0.005) {
    parts.push(`sepia(${extraWarmSepia.toFixed(3)})`)
  }
  if (preset.grayscale > 0) {
    parts.push(`grayscale(${preset.grayscale.toFixed(2)})`)
  }
  return parts.join(' ')
}

/**
 * Route GCS Continuity Location images through `/api/proxy/image` so Canvas2D
 * `drawImage` + `canvas.captureStream()` never triggers a CORS SecurityError.
 * Vercel Blob URLs, local object/data URLs, and relative paths load directly.
 */
export function resolveCanvasSafeBackgroundUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null
  const trimmed = url.trim()
  if (!trimmed) return null
  if (
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('/')
  ) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    if (
      parsed.hostname.includes('storage.googleapis.com') ||
      parsed.hostname.includes('storage.cloud.google.com')
    ) {
      return `/api/proxy/image?url=${encodeURIComponent(trimmed)}`
    }
    return trimmed
  } catch {
    return trimmed
  }
}

const STORAGE_PREFIX = 'sceneflow:desktop-studio-look:'
const STUDIO_LOOK_SCHEMA_VERSION = 3

export function loadSavedStudioLook(projectId?: string | null): StudioLookSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_STUDIO_LOOK_SETTINGS }
  }
  try {
    const key = `${STORAGE_PREFIX}${projectId || 'default'}`
    const raw = window.localStorage.getItem(key)
    if (!raw) return { ...DEFAULT_STUDIO_LOOK_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<StudioLookSettings> & { _schemaVersion?: number }
    // Do not restore expired transient blob: URLs across reloads
    const safeUrl =
      typeof parsed.backgroundImageUrl === 'string' && !parsed.backgroundImageUrl.startsWith('blob:')
        ? parsed.backgroundImageUrl
        : null
    const safeMode: StudioBackgroundMode =
      parsed.backgroundMode === 'image' && !safeUrl
        ? 'none'
        : parsed.backgroundMode === 'none' ||
            parsed.backgroundMode === 'blur' ||
            parsed.backgroundMode === 'image' ||
            parsed.backgroundMode === 'chroma_key'
          ? parsed.backgroundMode
          : DEFAULT_STUDIO_LOOK_SETTINGS.backgroundMode

    // Migrate untouched v1 default payload (skinSoftening: 18, vignette: 10) to zero-lag passthrough defaults
    const isUntouchedLegacyDefault =
      !parsed._schemaVersion &&
      safeMode === 'none' &&
      (parsed.colorPreset ?? 'natural') === 'natural' &&
      parsed.skinSoftening === 18 &&
      parsed.vignette === 10 &&
      (parsed.exposure ?? 0) === 0 &&
      (parsed.warmth ?? 0) === 0 &&
      (parsed.contrast ?? 0) === 0 &&
      (parsed.saturation ?? 0) === 0 &&
      (parsed.zoom ?? 1) <= 1.005 &&
      (parsed.panY ?? 0) === 0

    // Migrate v1/v2 legacy blurred Studio Set default (backgroundBlurPx: 10) to crisp 0px sharp Studio Set
    const shouldCrispStudioBackdrop =
      (parsed._schemaVersion ?? 0) < 3 &&
      (safeMode === 'image' || safeMode === 'chroma_key' || safeMode === 'none') &&
      parsed.backgroundBlurPx === 10

    const merged: StudioLookSettings = {
      ...DEFAULT_STUDIO_LOOK_SETTINGS,
      ...parsed,
      backgroundMode: safeMode,
      backgroundImageUrl: safeUrl,
      backgroundLabel: safeUrl ? parsed.backgroundLabel ?? null : null,
      ...(isUntouchedLegacyDefault ? { skinSoftening: 0, vignette: 0 } : {}),
      ...(shouldCrispStudioBackdrop ? { backgroundBlurPx: 0 } : {}),
    }
    delete (merged as unknown as Record<string, unknown>)._schemaVersion
    return merged
  } catch {
    return { ...DEFAULT_STUDIO_LOOK_SETTINGS }
  }
}

export function saveStudioLook(projectId: string | null | undefined, settings: StudioLookSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    const key = `${STORAGE_PREFIX}${projectId || 'default'}`
    const persistable = {
      ...settings,
      _schemaVersion: STUDIO_LOOK_SCHEMA_VERSION,
      // Never persist transient blob: URLs (only persistent Vercel Blob / Continuity / https URLs)
      backgroundImageUrl:
        settings.backgroundImageUrl && !settings.backgroundImageUrl.startsWith('blob:')
          ? settings.backgroundImageUrl
          : null,
    }
    window.localStorage.setItem(key, JSON.stringify(persistable))
  } catch {
    // Ignore quota or privacy-mode storage errors
  }
}

/**
 * Pure pixel Chroma-Key matte & green/blue color-spill suppression for creators
 * filming in front of a physical green or blue screen.
 */
export function applyChromaKeyMask(
  data: Uint8ClampedArray,
  keyColor: 'green' | 'blue',
  tolerance: number
): void {
  const safeTol = Math.max(15, Math.min(95, tolerance))
  // Higher tolerance = lower dominance threshold needed to key out background
  const dominanceThreshold = Math.max(12, 82 - safeTol * 0.72)
  const softRange = 28

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]

    const primary = keyColor === 'green' ? g : b
    const maxOther = keyColor === 'green' ? Math.max(r, b) : Math.max(r, g)
    const dominance = primary - maxOther

    if (dominance > dominanceThreshold && primary > 55) {
      const alphaFactor = 1 - Math.min(1, (dominance - dominanceThreshold) / softRange)
      data[i + 3] = Math.round(data[i + 3] * alphaFactor)
      // Subtle color spill suppression on semi-transparent hair/shoulder edge pixels
      if (keyColor === 'green') {
        data[i + 1] = Math.min(g, maxOther + 8)
      } else {
        data[i + 2] = Math.min(b, maxOther + 8)
      }
    }
  }
}

// ============================================================================
// Broadcast Voice DSP Chain (Real-Time Web Audio API)
// ============================================================================

export interface BroadcastVoiceGraph {
  outputStream: MediaStream
  analyser: AnalyserNode
  updateSettings: (settings: Pick<StudioLookSettings, 'voicePreset' | 'micGain' | 'voiceRumbleFilter'>) => void
  dispose: () => void
}

export function buildBroadcastVoiceGraph(
  audioCtx: AudioContext,
  inputStream: MediaStream,
  initial: Pick<StudioLookSettings, 'voicePreset' | 'micGain' | 'voiceRumbleFilter'>
): BroadcastVoiceGraph | null {
  const audioTracks = inputStream.getAudioTracks()
  if (audioTracks.length === 0) return null

  const source = audioCtx.createMediaStreamSource(new MediaStream(audioTracks))

  const highPass = audioCtx.createBiquadFilter()
  highPass.type = 'highpass'
  highPass.Q.value = 0.7

  const lowShelf = audioCtx.createBiquadFilter()
  lowShelf.type = 'lowshelf'
  lowShelf.frequency.value = 160

  const mudCut = audioCtx.createBiquadFilter()
  mudCut.type = 'peaking'
  mudCut.frequency.value = 380
  mudCut.Q.value = 1.2

  const presence = audioCtx.createBiquadFilter()
  presence.type = 'peaking'
  presence.frequency.value = 3200
  presence.Q.value = 1.1

  const airShelf = audioCtx.createBiquadFilter()
  airShelf.type = 'highshelf'
  airShelf.frequency.value = 9000

  const compressor = audioCtx.createDynamicsCompressor()
  compressor.attack.value = 0.008
  compressor.release.value = 0.18

  const gainNode = audioCtx.createGain()

  const analyser = audioCtx.createAnalyser()
  analyser.fftSize = 256

  const dest = audioCtx.createMediaStreamDestination()

  source
    .connect(highPass)
    .connect(lowShelf)
    .connect(mudCut)
    .connect(presence)
    .connect(airShelf)
    .connect(compressor)
    .connect(gainNode)
    .connect(analyser)
  analyser.connect(dest)

  const applyParams = (
    next: Pick<StudioLookSettings, 'voicePreset' | 'micGain' | 'voiceRumbleFilter'>
  ) => {
    const now = audioCtx.currentTime
    const preset = STUDIO_VOICE_PRESETS[next.voicePreset] ?? STUDIO_VOICE_PRESETS.broadcast
    const isRaw = next.voicePreset === 'raw'

    const hpfHz = isRaw
      ? next.voiceRumbleFilter
        ? 80
        : 20
      : next.voiceRumbleFilter
        ? preset.highPassHz
        : 20

    highPass.frequency.setTargetAtTime(hpfHz, now, 0.02)
    lowShelf.gain.setTargetAtTime(preset.lowShelfDb, now, 0.02)
    mudCut.gain.setTargetAtTime(preset.mudCutDb, now, 0.02)
    presence.gain.setTargetAtTime(preset.presenceDb, now, 0.02)
    airShelf.gain.setTargetAtTime(preset.airShelfDb, now, 0.02)

    compressor.threshold.setTargetAtTime(preset.compressorThresholdDb, now, 0.02)
    compressor.ratio.setTargetAtTime(Math.max(1, preset.compressorRatio), now, 0.02)
    compressor.knee.setTargetAtTime(preset.compressorKneeDb, now, 0.02)

    const safeGain = Math.max(0.25, Math.min(3.0, Number(next.micGain) || 1.0))
    gainNode.gain.setTargetAtTime(safeGain, now, 0.02)
  }

  applyParams(initial)

  return {
    outputStream: dest.stream,
    analyser,
    updateSettings: applyParams,
    dispose: () => {
      try {
        source.disconnect()
        highPass.disconnect()
        lowShelf.disconnect()
        mudCut.disconnect()
        presence.disconnect()
        airShelf.disconnect()
        compressor.disconnect()
        gainNode.disconnect()
        analyser.disconnect()
        dest.stream.getTracks().forEach((t) => t.stop())
      } catch {
        // Ignore teardown errors
      }
    },
  }
}

// ============================================================================
// Lazy Browser MediaPipe Selfie Segmentation Loader (CDN — 0 bundle bloat)
// ============================================================================

export interface SelfieSegmentationInstance {
  setOptions: (opts: { modelSelection: 0 | 1; selfieMode?: boolean }) => void
  onResults: (cb: (results: { segmentationMask?: CanvasImageSource }) => void) => void
  send: (input: { image: HTMLVideoElement | HTMLCanvasElement }) => Promise<void>
  close?: () => Promise<void> | void
}

const MEDIAPIPE_SELFIE_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation'

let selfieScriptPromise: Promise<void> | null = null

function ensureSelfieSegmentationScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Browser environment required'))
  }
  const win = window as unknown as { SelfieSegmentation?: unknown }
  if (win.SelfieSegmentation) {
    return Promise.resolve()
  }
  if (!selfieScriptPromise) {
    selfieScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = `${MEDIAPIPE_SELFIE_CDN}/selfie_segmentation.js`
      script.async = true
      script.crossOrigin = 'anonymous'
      script.onload = () => resolve()
      script.onerror = () => {
        selfieScriptPromise = null
        reject(new Error('Could not load AI background segmentation model.'))
      }
      document.head.appendChild(script)
    })
  }
  return selfieScriptPromise
}

export async function createSelfieSegmenter(
  onMask: (mask: CanvasImageSource | null) => void
): Promise<SelfieSegmentationInstance> {
  await ensureSelfieSegmentationScript()
  const win = window as unknown as {
    SelfieSegmentation?: new (cfg: {
      locateFile: (file: string) => string
    }) => SelfieSegmentationInstance
  }
  if (!win.SelfieSegmentation) {
    throw new Error('SelfieSegmentation runtime unavailable.')
  }
  const instance = new win.SelfieSegmentation({
    locateFile: (file: string) => `${MEDIAPIPE_SELFIE_CDN}/${file}`,
  })
  instance.setOptions({ modelSelection: 1 })
  instance.onResults((results) => {
    onMask(results?.segmentationMask ?? null)
  })
  return instance
}

// ============================================================================
// Real-Time Studio Compositor Frame Renderer (Low-Latency, Double-Buffered)
// ============================================================================

export interface StudioCompositorBuffers {
  /** Offscreen back-buffer for atomic blit onto the visible/recorded output canvas (prevents partial frames). */
  workCanvas: HTMLCanvasElement
  workCtx: CanvasRenderingContext2D | null
  /** Foreground person layer (only used when background replacement is active). */
  fgCanvas: HTMLCanvasElement
  fgCtx: CanvasRenderingContext2D | null
  /** Quarter-res Pro-Mist skin softening diffusion buffer (240x135). */
  softCanvas: HTMLCanvasElement
  softCtx: CanvasRenderingContext2D | null
  /** Quarter-res AI segmentation mask feathering buffer (320x180). */
  maskCanvas: HTMLCanvasElement
  maskCtx: CanvasRenderingContext2D | null
  /** Quarter-res live optical bokeh background buffer (320x180). */
  blurBgCanvas: HTMLCanvasElement
  blurBgCtx: CanvasRenderingContext2D | null
  /** Half-res Chroma Key matte buffer with willReadFrequently for fast pixel keying (640x360). */
  chromaCanvas: HTMLCanvasElement
  chromaCtx: CanvasRenderingContext2D | null
  /** Cached pre-blurred/cover-cropped static virtual backdrop canvas (0ms per-frame blur). */
  bgCacheCanvas: HTMLCanvasElement
  bgCacheCtx: CanvasRenderingContext2D | null
  bgCacheKey: string
  /** Cached radial cinema vignette overlay canvas (0 gradient allocations per frame). */
  vignetteCacheCanvas: HTMLCanvasElement
  vignetteCacheCtx: CanvasRenderingContext2D | null
  vignetteCacheKey: string
  /** Tiny 256x144 MediaPipe segmentation input buffer (10-20x faster inference than raw 1080p video). */
  segInputCanvas: HTMLCanvasElement
  segInputCtx: CanvasRenderingContext2D | null
}

export function createStudioCompositorBuffers(): StudioCompositorBuffers {
  const mk = (alpha = true, willReadFrequently = false) => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { alpha, willReadFrequently })
    return { canvas, ctx }
  }
  const work = mk(false)
  const fg = mk(true)
  const soft = mk(false)
  const mask = mk(true)
  const blurBg = mk(false)
  const chroma = mk(true, true)
  const bgCache = mk(false)
  const vignetteCache = mk(true)
  const segInput = mk(false)
  segInput.canvas.width = 256
  segInput.canvas.height = 144

  return {
    workCanvas: work.canvas,
    workCtx: work.ctx,
    fgCanvas: fg.canvas,
    fgCtx: fg.ctx,
    softCanvas: soft.canvas,
    softCtx: soft.ctx,
    maskCanvas: mask.canvas,
    maskCtx: mask.ctx,
    blurBgCanvas: blurBg.canvas,
    blurBgCtx: blurBg.ctx,
    chromaCanvas: chroma.canvas,
    chromaCtx: chroma.ctx,
    bgCacheCanvas: bgCache.canvas,
    bgCacheCtx: bgCache.ctx,
    bgCacheKey: '',
    vignetteCacheCanvas: vignetteCache.canvas,
    vignetteCacheCtx: vignetteCache.ctx,
    vignetteCacheKey: '',
    segInputCanvas: segInput.canvas,
    segInputCtx: segInput.ctx,
  }
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number
): void {
  const imgW = img.naturalWidth || img.width
  const imgH = img.naturalHeight || img.height
  if (!imgW || !imgH) return
  const scale = Math.max(w / imgW, h / imgH)
  const dw = imgW * scale
  const dh = imgH * scale
  const dx = (w - dw) / 2
  const dy = (h - dh) / 2
  ctx.drawImage(img, dx, dy, dw, dh)
}

export function computeZoomCrop(
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
  zoom: number,
  panY: number
): { sx: number; sy: number; sw: number; sh: number } {
  const targetAspect = targetW / targetH
  const srcAspect = srcW / srcH
  let baseW = srcW
  let baseH = srcH
  if (srcAspect > targetAspect) {
    baseW = srcH * targetAspect
  } else {
    baseH = srcW / targetAspect
  }
  const safeZoom = Math.max(1, Math.min(1.6, zoom || 1))
  const sw = baseW / safeZoom
  const sh = baseH / safeZoom
  const sx = (srcW - sw) / 2
  const maxPanOffset = (srcH - sh) / 2
  const normalizedPan = Math.max(-1, Math.min(1, (panY || 0) / 20))
  const sy = Math.max(0, Math.min(srcH - sh, (srcH - sh) / 2 + normalizedPan * maxPanOffset))
  return { sx, sy, sw, sh }
}

/**
 * Downscale the active cropped camera frame into a tiny 256x144 buffer before
 * sending to MediaPipe SelfieSegmentation. Cuts main-thread inference cost by
 * 10-20x compared to feeding a raw 1080p HTMLVideoElement and keeps the mask
 * automatically aligned with digital zoom & panY.
 */
export function prepareSegmentationInputCanvas(
  video: HTMLVideoElement,
  targetWidth: number,
  targetHeight: number,
  settings: StudioLookSettings,
  buffers: StudioCompositorBuffers
): HTMLCanvasElement | null {
  if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return null
  const segCtx = buffers.segInputCtx
  if (!segCtx) return null
  const sw = buffers.segInputCanvas.width || 256
  const sh = buffers.segInputCanvas.height || 144
  const crop = computeZoomCrop(
    video.videoWidth,
    video.videoHeight,
    targetWidth,
    targetHeight,
    settings.zoom,
    settings.panY
  )
  segCtx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, sw, sh)
  return buffers.segInputCanvas
}

function ensureStaticBgCache(
  buffers: StudioCompositorBuffers,
  bgImage: HTMLImageElement,
  width: number,
  height: number,
  dofBlurPx: number
): boolean {
  const dofBlur = Math.max(0, Math.min(24, Math.round(dofBlurPx)))
  const cacheKey = `${bgImage.currentSrc || bgImage.src}|${width}x${height}|${dofBlur}`
  if (buffers.bgCacheKey === cacheKey && buffers.bgCacheCanvas.width === width && buffers.bgCacheCanvas.height === height) {
    return true
  }
  const cacheCanvas = buffers.bgCacheCanvas
  if (cacheCanvas.width !== width || cacheCanvas.height !== height) {
    cacheCanvas.width = width
    cacheCanvas.height = height
  }
  const cacheCtx = buffers.bgCacheCtx
  if (!cacheCtx) return false

  cacheCtx.save()
  if (dofBlur > 0) {
    // Blur at half-resolution (640x360) and upscale cleanly once — smooth optical DOF in <4ms
    const bw = Math.max(320, Math.round(width / 2))
    const bh = Math.max(180, Math.round(height / 2))
    const blurCanvas = buffers.blurBgCanvas
    if (blurCanvas.width !== bw || blurCanvas.height !== bh) {
      blurCanvas.width = bw
      blurCanvas.height = bh
    }
    const blurCtx = buffers.blurBgCtx
    if (blurCtx) {
      const scaledBlur = Math.max(1, dofBlur * 0.5)
      const pad = Math.ceil(scaledBlur * 2)
      blurCtx.save()
      blurCtx.filter = `blur(${scaledBlur.toFixed(1)}px)`
      blurCtx.translate(-pad, -pad)
      drawCoverImage(blurCtx, bgImage, bw + pad * 2, bh + pad * 2)
      blurCtx.filter = 'none'
      blurCtx.restore()
      cacheCtx.drawImage(blurCanvas, 0, 0, width, height)
    } else {
      drawCoverImage(cacheCtx, bgImage, width, height)
    }
  } else {
    drawCoverImage(cacheCtx, bgImage, width, height)
  }
  cacheCtx.restore()
  buffers.bgCacheKey = cacheKey
  return true
}

function ensureVignetteCache(
  buffers: StudioCompositorBuffers,
  width: number,
  height: number,
  vignette: number
): boolean {
  const rounded = Math.round(vignette)
  const key = `${width}x${height}|${rounded}`
  if (
    buffers.vignetteCacheKey === key &&
    buffers.vignetteCacheCanvas.width === width &&
    buffers.vignetteCacheCanvas.height === height
  ) {
    return true
  }
  const vCanvas = buffers.vignetteCacheCanvas
  if (vCanvas.width !== width || vCanvas.height !== height) {
    vCanvas.width = width
    vCanvas.height = height
  }
  const vCtx = buffers.vignetteCacheCtx
  if (!vCtx) return false

  vCtx.clearRect(0, 0, width, height)
  const strength = Math.min(0.75, (rounded / 60) * 0.65)
  const grad = vCtx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.34,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.72
  )
  grad.addColorStop(0, 'rgba(0,0,0,0)')
  grad.addColorStop(1, `rgba(0,0,0,${strength.toFixed(3)})`)
  vCtx.fillStyle = grad
  vCtx.fillRect(0, 0, width, height)
  buffers.vignetteCacheKey = key
  return true
}

function applyAppearancePasses(
  targetCtx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  width: number,
  height: number,
  settings: StudioLookSettings,
  buffers: StudioCompositorBuffers
): void {
  // Fast quarter-res Pro-Mist optical skin diffusion (0.6ms instead of 35ms full-res blur)
  if (settings.skinSoftening > 0 && buffers.softCtx) {
    const sw = 240
    const sh = 135
    if (buffers.softCanvas.width !== sw || buffers.softCanvas.height !== sh) {
      buffers.softCanvas.width = sw
      buffers.softCanvas.height = sh
    }
    const softCtx = buffers.softCtx
    const blurRadius = 1.0 + (settings.skinSoftening / 100) * 2.2
    softCtx.filter = `blur(${blurRadius.toFixed(1)}px)`
    softCtx.drawImage(sourceCanvas, 0, 0, sw, sh)
    softCtx.filter = 'none'

    targetCtx.save()
    targetCtx.globalAlpha = Math.min(0.42, (settings.skinSoftening / 100) * 0.38)
    targetCtx.globalCompositeOperation = 'soft-light'
    targetCtx.drawImage(buffers.softCanvas, 0, 0, width, height)
    targetCtx.globalAlpha = Math.min(0.12, (settings.skinSoftening / 100) * 0.11)
    targetCtx.globalCompositeOperation = 'screen'
    targetCtx.drawImage(buffers.softCanvas, 0, 0, width, height)
    targetCtx.restore()
  }

  // Subtle color temperature tint on foreground (cool blue or warm tungsten correction)
  const preset = STUDIO_COLOR_PRESETS[settings.colorPreset] ?? STUDIO_COLOR_PRESETS.natural
  const netWarmth = preset.warmthBias + settings.warmth
  if (preset.grayscale < 1 && Math.abs(netWarmth) > 2) {
    targetCtx.save()
    targetCtx.globalCompositeOperation = 'source-atop'
    targetCtx.fillStyle =
      netWarmth > 0
        ? `rgba(255, 178, 96, ${Math.min(0.14, (netWarmth / 45) * 0.12).toFixed(3)})`
        : `rgba(96, 170, 255, ${Math.min(0.14, (Math.abs(netWarmth) / 45) * 0.12).toFixed(3)})`
    targetCtx.fillRect(0, 0, width, height)
    targetCtx.restore()
  }
}

/**
 * Render one composited 16:9 Studio Camera frame (Background + Optical DOF +
 * Broadcast Color Grade + Soft Skin Diffusion + Segmentation/Chroma Matte + Vignette).
 *
 * Uses double-buffered offscreen composition (`workCanvas`) + single synchronous
 * atomic blit onto `ctx` (never calling `clearRect` on the output canvas) so
 * live preview and `canvas.captureStream()` never observe blank or partial frames.
 */
export function renderStudioVideoFrame(args: {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  video: HTMLVideoElement
  settings: StudioLookSettings
  buffers: StudioCompositorBuffers
  bgImage?: HTMLImageElement | null
  segmentationMask?: CanvasImageSource | null
  maskFrame?: StudioMaskFrame | null
  /** Set true when segmentationMask was generated from `prepareSegmentationInputCanvas` (already cropped). */
  maskAlreadyCropped?: boolean
}): void {
  const {
    ctx,
    width,
    height,
    video,
    settings,
    buffers,
    bgImage,
    segmentationMask,
    maskFrame,
    maskAlreadyCropped = true,
  } = args
  if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return

  const crop = computeZoomCrop(
    video.videoWidth,
    video.videoHeight,
    width,
    height,
    settings.zoom,
    settings.panY
  )

  const filterStr = buildStudioCanvasFilterString(settings)
  const wantsBgReplacement =
    settings.backgroundMode === 'blur' ||
    (settings.backgroundMode === 'image' && Boolean(bgImage)) ||
    settings.backgroundMode === 'chroma_key'

  const workCanvas = buffers.workCanvas
  if (workCanvas.width !== width || workCanvas.height !== height) {
    workCanvas.width = width
    workCanvas.height = height
  }
  const workCtx = buffers.workCtx
  if (!workCtx) return

  // FAST PATH: Original room (no background replacement) — skip fgCanvas completely!
  if (!wantsBgReplacement) {
    workCtx.save()
    if (filterStr !== 'none') workCtx.filter = filterStr
    workCtx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height)
    if (filterStr !== 'none') workCtx.filter = 'none'

    applyAppearancePasses(workCtx, workCanvas, width, height, settings, buffers)

    if (settings.vignette > 0 && ensureVignetteCache(buffers, width, height, settings.vignette)) {
      workCtx.drawImage(buffers.vignetteCacheCanvas, 0, 0, width, height)
    }
    workCtx.restore()

    // Single synchronous atomic blit onto output canvas (never cleared mid-frame!)
    ctx.drawImage(workCanvas, 0, 0, width, height)
    return
  }

  // STUDIO BACKGROUND PATH: Prepare Foreground + Matte on fgCanvas, composite onto workCanvas
  const fgCanvas = buffers.fgCanvas
  if (fgCanvas.width !== width || fgCanvas.height !== height) {
    fgCanvas.width = width
    fgCanvas.height = height
  }
  const fgCtx = buffers.fgCtx
  if (!fgCtx) return

  fgCtx.save()
  fgCtx.clearRect(0, 0, width, height)
  if (filterStr !== 'none') fgCtx.filter = filterStr
  fgCtx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height)
  if (filterStr !== 'none') fgCtx.filter = 'none'

  applyAppearancePasses(fgCtx, fgCanvas, width, height, settings, buffers)

  let maskedForeground = false
  if (
    (settings.backgroundMode === 'blur' || settings.backgroundMode === 'image') &&
    maskFrame &&
    maskFrame.data.length > 0 &&
    buffers.maskCtx
  ) {
    const mw = maskFrame.width
    const mh = maskFrame.height
    const maskCanvas = buffers.maskCanvas
    if (maskCanvas.width !== mw || maskCanvas.height !== mh) {
      maskCanvas.width = mw
      maskCanvas.height = mh
    }
    const maskCtx = buffers.maskCtx
    const imgData = maskCtx.createImageData(mw, mh)
    const dst = imgData.data
    const src = maskFrame.data
    for (let i = 0, j = 0; i < src.length; i++, j += 4) {
      dst[j] = 255
      dst[j + 1] = 255
      dst[j + 2] = 255
      dst[j + 3] = src[i]
    }
    maskCtx.putImageData(imgData, 0, 0)

    fgCtx.globalCompositeOperation = 'destination-in'
    fgCtx.drawImage(maskCanvas, 0, 0, width, height)
    fgCtx.globalCompositeOperation = 'source-over'
    maskedForeground = true
  } else if (
    (settings.backgroundMode === 'blur' || settings.backgroundMode === 'image') &&
    segmentationMask &&
    buffers.maskCtx
  ) {
    // Feather mask at quarter-resolution (320x180) — 16x fewer pixels than 1280x720!
    const mw = 320
    const mh = 180
    const maskCanvas = buffers.maskCanvas
    if (maskCanvas.width !== mw || maskCanvas.height !== mh) {
      maskCanvas.width = mw
      maskCanvas.height = mh
    }
    const maskCtx = buffers.maskCtx
    maskCtx.clearRect(0, 0, mw, mh)
    const feather = Math.max(0, Math.min(8, settings.edgeFeatherPx))
    const scaledFeather = feather * 0.4
    if (scaledFeather >= 0.4) {
      maskCtx.filter = `blur(${scaledFeather.toFixed(1)}px)`
    }
    if (maskAlreadyCropped) {
      maskCtx.drawImage(segmentationMask, 0, 0, mw, mh)
    } else {
      const maskSrcW = (segmentationMask as HTMLCanvasElement).width || video.videoWidth
      const maskSrcH = (segmentationMask as HTMLCanvasElement).height || video.videoHeight
      const scaleX = maskSrcW / video.videoWidth
      const scaleY = maskSrcH / video.videoHeight
      maskCtx.drawImage(
        segmentationMask,
        crop.sx * scaleX,
        crop.sy * scaleY,
        crop.sw * scaleX,
        crop.sh * scaleY,
        0,
        0,
        mw,
        mh
      )
    }
    if (scaledFeather >= 0.4) {
      maskCtx.filter = 'none'
    }

    fgCtx.globalCompositeOperation = 'destination-in'
    fgCtx.drawImage(maskCanvas, 0, 0, width, height)
    fgCtx.globalCompositeOperation = 'source-over'
    maskedForeground = true
  } else if (settings.backgroundMode === 'chroma_key' && buffers.chromaCtx) {
    // Compute chroma-key alpha matte at half-resolution (640x360) for 4x faster JS pixel loop
    const cw = Math.max(320, Math.round(width / 2))
    const ch = Math.max(180, Math.round(height / 2))
    const chromaCanvas = buffers.chromaCanvas
    if (chromaCanvas.width !== cw || chromaCanvas.height !== ch) {
      chromaCanvas.width = cw
      chromaCanvas.height = ch
    }
    const chromaCtx = buffers.chromaCtx
    chromaCtx.clearRect(0, 0, cw, ch)
    chromaCtx.drawImage(fgCanvas, 0, 0, cw, ch)
    const frameData = chromaCtx.getImageData(0, 0, cw, ch)
    applyChromaKeyMask(frameData.data, settings.chromaKeyColor, settings.chromaKeyTolerance)
    chromaCtx.putImageData(frameData, 0, 0)

    fgCtx.globalCompositeOperation = 'destination-in'
    fgCtx.drawImage(chromaCanvas, 0, 0, width, height)
    fgCtx.globalCompositeOperation = 'source-over'
    maskedForeground = true
  }
  fgCtx.restore()

  // Composite Background + Foreground + Cached Vignette onto offscreen workCanvas
  workCtx.save()
  if (maskedForeground) {
    if ((settings.backgroundMode === 'image' || settings.backgroundMode === 'chroma_key') && bgImage) {
      if (ensureStaticBgCache(buffers, bgImage, width, height, settings.backgroundBlurPx)) {
        workCtx.drawImage(buffers.bgCacheCanvas, 0, 0, width, height)
      }
    } else if (settings.backgroundMode === 'blur' && buffers.blurBgCtx) {
      // Quarter-res optical bokeh blur (320x180 -> 1280x720) — 16x faster & smoother bokeh
      const bw = 320
      const bh = 180
      const blurCanvas = buffers.blurBgCanvas
      if (blurCanvas.width !== bw || blurCanvas.height !== bh) {
        blurCanvas.width = bw
        blurCanvas.height = bh
      }
      const blurCtx = buffers.blurBgCtx
      const bokeh = Math.max(4, Math.min(24, settings.backgroundBlurPx || 12))
      const scaledBokeh = Math.max(1.5, bokeh * 0.32)
      const pad = Math.ceil(scaledBokeh * 1.6)
      blurCtx.save()
      blurCtx.filter =
        filterStr !== 'none'
          ? `${filterStr} blur(${scaledBokeh.toFixed(1)}px)`
          : `blur(${scaledBokeh.toFixed(1)}px)`
      blurCtx.drawImage(
        video,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        -pad,
        -pad,
        bw + pad * 2,
        bh + pad * 2
      )
      blurCtx.filter = 'none'
      blurCtx.restore()
      workCtx.drawImage(blurCanvas, 0, 0, width, height)
    } else {
      const grad = workCtx.createLinearGradient(0, 0, 0, height)
      grad.addColorStop(0, '#111827')
      grad.addColorStop(1, '#030712')
      workCtx.fillStyle = grad
      workCtx.fillRect(0, 0, width, height)
    }
  }

  workCtx.drawImage(fgCanvas, 0, 0, width, height)

  if (settings.vignette > 0 && ensureVignetteCache(buffers, width, height, settings.vignette)) {
    workCtx.drawImage(buffers.vignetteCacheCanvas, 0, 0, width, height)
  }
  workCtx.restore()

  // Single synchronous atomic blit onto visible/captured output canvas
  ctx.drawImage(workCanvas, 0, 0, width, height)
}

// ============================================================================
// Dedicated Off-Thread Web Worker AI Segmentation (@mediapipe/tasks-vision)
// ============================================================================

export interface StudioMaskFrame {
  width: number
  height: number
  /** Single-channel 0..255 person probability mask (255 = foreground person, 0 = background). */
  data: Uint8Array
  version: number
  inferenceMs?: number
  delegate?: string
}

export interface WorkerSelfieSegmenter {
  /** Submit a cropped video frame for off-thread segmentation (drops frame if worker is busy — zero backlog/lag!). */
  submitVideoFrame: (
    video: HTMLVideoElement,
    targetWidth: number,
    targetHeight: number,
    settings: StudioLookSettings,
    buffers: StudioCompositorBuffers,
    timestampMs: number
  ) => void
  resetTemporalState: () => void
  getDelegate: () => string
  close: () => void
}

/**
 * Create an off-thread AI background segmenter backed by `/workers/selfie-segmenter.worker.js`.
 * Keeps 100% of ML inference off the main UI & MediaRecorder thread (0.0ms main-thread stall).
 */
export async function createWorkerSelfieSegmenter(
  onMask: (mask: StudioMaskFrame) => void
): Promise<WorkerSelfieSegmenter> {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    throw new Error('Web Workers are unavailable in this browser.')
  }

  const worker = new Worker('/workers/selfie-segmenter.worker.js')
  let inFlight = false
  let closed = false
  let maskVersion = 0
  let delegate = 'CPU'

  await new Promise<void>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      if (!closed) {
        closed = true
        worker.terminate()
        reject(new Error('AI background worker initialization timed out.'))
      }
    }, 20_000)

    const onInitMessage = (event: MessageEvent) => {
      const msg = event.data
      if (!msg || typeof msg !== 'object') return
      if (msg.type === 'ready') {
        window.clearTimeout(timeoutId)
        worker.removeEventListener('message', onInitMessage)
        worker.removeEventListener('error', onInitError)
        delegate = typeof msg.delegate === 'string' ? msg.delegate : 'CPU'
        resolve()
      } else if (msg.type === 'error') {
        window.clearTimeout(timeoutId)
        worker.removeEventListener('message', onInitMessage)
        worker.removeEventListener('error', onInitError)
        closed = true
        worker.terminate()
        reject(new Error(msg.message || 'AI background worker failed to initialize.'))
      }
    }

    const onInitError = (err: ErrorEvent) => {
      window.clearTimeout(timeoutId)
      worker.removeEventListener('message', onInitMessage)
      worker.removeEventListener('error', onInitError)
      closed = true
      worker.terminate()
      reject(new Error(err?.message || 'Could not load AI background worker script.'))
    }

    worker.addEventListener('message', onInitMessage)
    worker.addEventListener('error', onInitError)
    worker.postMessage({ type: 'init' })
  })

  worker.onmessage = (event: MessageEvent) => {
    const msg = event.data
    if (!msg || typeof msg !== 'object') return
    if (msg.type === 'mask' && msg.buffer instanceof ArrayBuffer) {
      inFlight = false
      if (closed) return
      maskVersion += 1
      onMask({
        width: Number(msg.width) || 256,
        height: Number(msg.height) || 144,
        data: new Uint8Array(msg.buffer),
        version: maskVersion,
        inferenceMs: typeof msg.inferenceMs === 'number' ? msg.inferenceMs : undefined,
        delegate: typeof msg.delegate === 'string' ? msg.delegate : delegate,
      })
    } else if (msg.type === 'frame_error') {
      inFlight = false
    }
  }

  worker.onerror = () => {
    inFlight = false
  }

  return {
    submitVideoFrame: (video, targetWidth, targetHeight, settings, buffers, timestampMs) => {
      if (closed || inFlight) return
      if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return

      const tinyCanvas = prepareSegmentationInputCanvas(
        video,
        targetWidth,
        targetHeight,
        settings,
        buffers
      )
      if (!tinyCanvas || typeof createImageBitmap !== 'function') return

      inFlight = true
      createImageBitmap(tinyCanvas)
        .then((bitmap) => {
          if (closed) {
            bitmap.close()
            inFlight = false
            return
          }
          worker.postMessage({ type: 'frame', bitmap, timestampMs }, [bitmap])
        })
        .catch(() => {
          inFlight = false
        })
    },
    resetTemporalState: () => {
      if (!closed) {
        worker.postMessage({ type: 'reset' })
      }
    },
    getDelegate: () => delegate,
    close: () => {
      if (closed) return
      closed = true
      inFlight = false
      try {
        worker.postMessage({ type: 'close' })
      } catch {
        // Ignore
      }
      try {
        worker.terminate()
      } catch {
        // Ignore
      }
    },
  }
}

// ============================================================================
// Single-Pass GPU WebGL Studio Compositor (<0.8ms/frame at 720p/1080p!)
// ============================================================================

const STUDIO_VERTEX_SHADER_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`

const STUDIO_FRAGMENT_SHADER_SRC = `
precision mediump float;

varying vec2 vUv;

uniform sampler2D uVideoTex;
uniform sampler2D uBgTex;
uniform sampler2D uMaskTex;

uniform vec2 uResolution;
uniform vec4 uVideoCrop;       // (sx, sy, sw, sh) normalized 0..1
uniform vec4 uBgCrop;          // (ox, oy, sx, sy) normalized 0..1
uniform int uBgMode;           // 0=none, 1=blur, 2=image, 3=chroma_key
uniform float uHasBg;          // 1.0 if bg texture loaded
uniform float uHasMask;        // 1.0 if segmentation mask loaded
uniform float uMaskChannel;    // 0.0 = .r (LUMINANCE worker mask), 1.0 = .a (legacy RGBA mask)
uniform float uBgBlurPx;       // 0..24
uniform float uEdgeFeatherPx;  // 0..8
uniform float uChromaBlue;     // 0.0 = green screen, 1.0 = blue screen
uniform float uChromaThresh;   // normalized dominance threshold 0..1

// Appearance & Broadcast Color Grade
uniform float uBrightness;
uniform float uContrast;
uniform float uSaturation;
uniform float uSepia;
uniform float uGrayscale;
uniform float uWarmth;         // -1..+1 subtle color temp tint
uniform float uSkinSoftening;  // 0..1 Pro-Mist optical bloom
uniform float uSharpness;      // 0..1 adaptive close-up detail clarity (unsharp mask)
uniform float uVignette;       // 0..1 cinema vignette

float sampleMaskValue(vec2 uv) {
  vec4 m = texture2D(uMaskTex, clamp(uv, 0.0, 1.0));
  return mix(m.r, m.a, uMaskChannel);
}

vec3 gradeColor(vec3 c) {
  // Brightness & Contrast
  c = c * uBrightness;
  c = (c - 0.5) * uContrast + 0.5;

  // Saturation / Grayscale
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(luma), c, uSaturation);

  // Sepia warmth
  if (uSepia > 0.004) {
    vec3 sep = vec3(
      dot(c, vec3(0.393, 0.769, 0.189)),
      dot(c, vec3(0.349, 0.686, 0.168)),
      dot(c, vec3(0.272, 0.534, 0.131))
    );
    c = mix(c, sep, uSepia);
  }

  // B&W Noir
  if (uGrayscale > 0.004) {
    float g = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, vec3(g), uGrayscale);
  } else if (abs(uWarmth) > 0.01) {
    vec3 tint = uWarmth > 0.0 ? vec3(1.0, 0.70, 0.38) : vec3(0.38, 0.67, 1.0);
    c = mix(c, tint, min(0.13, abs(uWarmth) * 0.11));
  }

  return clamp(c, 0.0, 1.0);
}

vec3 sampleDiscBlur(sampler2D tex, vec2 uv, vec2 uvMin, vec2 uvMax, vec2 radiusUv) {
  vec3 acc = texture2D(tex, uv).rgb * 1.4;
  float total = 1.4;

  // 12-tap dual-ring optical bokeh disc (smooth circular DOF in 1 GPU pass)
  vec2 o0 = vec2( 1.000,  0.000);
  vec2 o1 = vec2( 0.500,  0.866);
  vec2 o2 = vec2(-0.500,  0.866);
  vec2 o3 = vec2(-1.000,  0.000);
  vec2 o4 = vec2(-0.500, -0.866);
  vec2 o5 = vec2( 0.500, -0.866);

  vec2 rInner = radiusUv * 0.52;
  vec2 rOuter = radiusUv * 1.00;

  acc += texture2D(tex, clamp(uv + o0 * rInner, uvMin, uvMax)).rgb;
  acc += texture2D(tex, clamp(uv + o1 * rInner, uvMin, uvMax)).rgb;
  acc += texture2D(tex, clamp(uv + o2 * rInner, uvMin, uvMax)).rgb;
  acc += texture2D(tex, clamp(uv + o3 * rInner, uvMin, uvMax)).rgb;
  acc += texture2D(tex, clamp(uv + o4 * rInner, uvMin, uvMax)).rgb;
  acc += texture2D(tex, clamp(uv + o5 * rInner, uvMin, uvMax)).rgb;
  total += 6.0;

  acc += texture2D(tex, clamp(uv + vec2( 0.866,  0.500) * rOuter, uvMin, uvMax)).rgb * 0.85;
  acc += texture2D(tex, clamp(uv + vec2( 0.000,  1.000) * rOuter, uvMin, uvMax)).rgb * 0.85;
  acc += texture2D(tex, clamp(uv + vec2(-0.866,  0.500) * rOuter, uvMin, uvMax)).rgb * 0.85;
  acc += texture2D(tex, clamp(uv + vec2(-0.866, -0.500) * rOuter, uvMin, uvMax)).rgb * 0.85;
  acc += texture2D(tex, clamp(uv + vec2( 0.000, -1.000) * rOuter, uvMin, uvMax)).rgb * 0.85;
  acc += texture2D(tex, clamp(uv + vec2( 0.866, -0.500) * rOuter, uvMin, uvMax)).rgb * 0.85;
  total += 5.1;

  return acc / total;
}

void main() {
  vec2 vidUv = uVideoCrop.xy + vUv * uVideoCrop.zw;
  vec2 vidMin = uVideoCrop.xy + vec2(0.001);
  vec2 vidMax = uVideoCrop.xy + uVideoCrop.zw - vec2(0.001);

  vec3 rawCam = texture2D(uVideoTex, clamp(vidUv, vidMin, vidMax)).rgb;
  vec3 fg = rawCam;

  // Optional GPU Adaptive Unsharp-Mask Detail Clarity for soft close-up desktop webcams
  if (uSharpness > 0.005) {
    vec2 pxStep = (vec2(1.0) / uResolution) * uVideoCrop.zw;
    vec3 neighbors = (
      texture2D(uVideoTex, clamp(vidUv + vec2( pxStep.x,  0.0), vidMin, vidMax)).rgb +
      texture2D(uVideoTex, clamp(vidUv + vec2(-pxStep.x,  0.0), vidMin, vidMax)).rgb +
      texture2D(uVideoTex, clamp(vidUv + vec2( 0.0,  pxStep.y), vidMin, vidMax)).rgb +
      texture2D(uVideoTex, clamp(vidUv + vec2( 0.0, -pxStep.y), vidMin, vidMax)).rgb
    ) * 0.25;
    vec3 detail = fg - neighbors;
    // Noise-floor soft gate so sensor grain isn't amplified while eyes/hair/contours sharpen crisply
    float detailMag = length(detail);
    float gate = smoothstep(0.014, 0.055, detailMag);
    fg = clamp(fg + clamp(detail, vec3(-0.14), vec3(0.14)) * (uSharpness * 1.45 * gate), 0.0, 1.0);
  }

  // Optional Pro-Mist soft-skin optical diffusion on GPU
  if (uSkinSoftening > 0.005) {
    vec2 softRad = (vec2(2.0 + uSkinSoftening * 4.5) / uResolution) * uVideoCrop.zw;
    vec3 blurFg = (
      texture2D(uVideoTex, clamp(vidUv + vec2( softRad.x,  0.0), vidMin, vidMax)).rgb +
      texture2D(uVideoTex, clamp(vidUv + vec2(-softRad.x,  0.0), vidMin, vidMax)).rgb +
      texture2D(uVideoTex, clamp(vidUv + vec2( 0.0,  softRad.y), vidMin, vidMax)).rgb +
      texture2D(uVideoTex, clamp(vidUv + vec2( 0.0, -softRad.y), vidMin, vidMax)).rgb +
      texture2D(uVideoTex, clamp(vidUv + vec2( softRad.x,  softRad.y) * 0.7, vidMin, vidMax)).rgb +
      texture2D(uVideoTex, clamp(vidUv + vec2(-softRad.x,  softRad.y) * 0.7, vidMin, vidMax)).rgb +
      texture2D(uVideoTex, clamp(vidUv + vec2( softRad.x, -softRad.y) * 0.7, vidMin, vidMax)).rgb +
      texture2D(uVideoTex, clamp(vidUv + vec2(-softRad.x, -softRad.y) * 0.7, vidMin, vidMax)).rgb
    ) * 0.125;
    vec3 softBlend = mix(fg, blurFg, uSkinSoftening * 0.32);
    vec3 screenBloom = 1.0 - (1.0 - softBlend) * (1.0 - blurFg * (uSkinSoftening * 0.12));
    fg = clamp(screenBloom, 0.0, 1.0);
  }

  fg = gradeColor(fg);

  vec3 outColor = fg;

  if (uBgMode == 1 || (uBgMode == 2 && uHasBg > 0.5)) {
    if (uHasMask > 0.5) {
      // 9-tap GPU smooth edge feathering on the 256x144 segmentation matte
      float feather = max(0.5, uEdgeFeatherPx * 0.85);
      vec2 mStep = vec2(feather) / uResolution;
      float m = sampleMaskValue(vUv) * 2.0;
      m += sampleMaskValue(vUv + vec2( mStep.x,  0.0));
      m += sampleMaskValue(vUv + vec2(-mStep.x,  0.0));
      m += sampleMaskValue(vUv + vec2( 0.0,  mStep.y));
      m += sampleMaskValue(vUv + vec2( 0.0, -mStep.y));
      m += sampleMaskValue(vUv + vec2( mStep.x,  mStep.y) * 0.72) * 0.75;
      m += sampleMaskValue(vUv + vec2(-mStep.x,  mStep.y) * 0.72) * 0.75;
      m += sampleMaskValue(vUv + vec2( mStep.x, -mStep.y) * 0.72) * 0.75;
      m += sampleMaskValue(vUv + vec2(-mStep.x, -mStep.y) * 0.72) * 0.75;
      float alpha = smoothstep(0.32, 0.72, m / 9.0);

      vec3 bg;
      if (uBgMode == 2 && uHasBg > 0.5) {
        vec2 bgUv = uBgCrop.xy + vUv * uBgCrop.zw;
        if (uBgBlurPx <= 0.2) {
          // Razor-sharp native resolution Studio Set
          bg = texture2D(uBgTex, clamp(bgUv, 0.0, 1.0)).rgb;
        } else {
          vec2 bgMin = uBgCrop.xy + vec2(0.001);
          vec2 bgMax = uBgCrop.xy + uBgCrop.zw - vec2(0.001);
          vec2 bgRad = (vec2(uBgBlurPx * 1.15) / uResolution) * uBgCrop.zw;
          bg = sampleDiscBlur(uBgTex, bgUv, bgMin, bgMax, bgRad);
        }
      } else {
        // Live optical bokeh blur on real room background
        float bokehPx = max(4.0, uBgBlurPx);
        vec2 blurRad = (vec2(bokehPx * 1.25) / uResolution) * uVideoCrop.zw;
        bg = gradeColor(sampleDiscBlur(uVideoTex, vidUv, vidMin, vidMax, blurRad));
      }

      outColor = mix(bg, fg, alpha);
    }
  } else if (uBgMode == 3) {
    // Pure GPU Chroma Key + Green/Blue Spill Suppression
    float primary = mix(rawCam.g, rawCam.b, uChromaBlue);
    float maxOther = mix(max(rawCam.r, rawCam.b), max(rawCam.r, rawCam.g), uChromaBlue);
    float dominance = primary - maxOther;
    float alpha = 1.0;
    if (dominance > uChromaThresh && primary > 0.215) {
      alpha = 1.0 - clamp((dominance - uChromaThresh) / 0.11, 0.0, 1.0);
      // Spill suppression on semi-transparent edges
      if (uChromaBlue < 0.5) {
        fg.g = min(fg.g, max(fg.r, fg.b) + 0.03);
      } else {
        fg.b = min(fg.b, max(fg.r, fg.g) + 0.03);
      }
    }

    vec3 bg;
    if (uHasBg > 0.5) {
      vec2 bgUv = uBgCrop.xy + vUv * uBgCrop.zw;
      if (uBgBlurPx <= 0.2) {
        bg = texture2D(uBgTex, clamp(bgUv, 0.0, 1.0)).rgb;
      } else {
        vec2 bgMin = uBgCrop.xy + vec2(0.001);
        vec2 bgMax = uBgCrop.xy + uBgCrop.zw - vec2(0.001);
        vec2 bgRad = (vec2(uBgBlurPx * 1.15) / uResolution) * uBgCrop.zw;
        bg = sampleDiscBlur(uBgTex, bgUv, bgMin, bgMax, bgRad);
      }
    } else {
      bg = mix(vec3(0.067, 0.094, 0.153), vec3(0.012, 0.027, 0.071), vUv.y);
    }
    outColor = mix(bg, fg, alpha);
  }

  // Cinema Lens Vignette
  if (uVignette > 0.005) {
    vec2 centered = (vUv - 0.5) * vec2(uResolution.x / max(1.0, uResolution.y), 1.0);
    float dist = length(centered);
    float vig = smoothstep(0.36, 0.96, dist) * (uVignette * 0.65);
    outColor *= (1.0 - vig);
  }

  gl_FragColor = vec4(clamp(outColor, 0.0, 1.0), 1.0);
}
`

export interface StudioWebGLCompositor {
  render: (args: {
    video: HTMLVideoElement
    settings: StudioLookSettings
    bgImage?: HTMLImageElement | null
    maskFrame?: StudioMaskFrame | null
    legacyMask?: CanvasImageSource | null
  }) => void
  dispose: () => void
}

function compileWebGLShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function createLinearTexture(gl: WebGLRenderingContext): WebGLTexture | null {
  const tex = gl.createTexture()
  if (!tex) return null
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  // Seed with 1x1 pixel so texture is immediately renderable before first upload
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 255])
  )
  return tex
}

/**
 * Create a single-pass GPU WebGL Studio Compositor bound to `canvas`.
 * Uses `preserveDrawingBuffer: true` so `canvas.captureStream(30)` and PiP
 * `drawImage(canvas)` always read a complete atomic frame without flicker.
 * Returns `null` if WebGL is unavailable so caller can fall back to Canvas2D.
 */
export function createStudioWebGLCompositor(
  canvas: HTMLCanvasElement
): StudioWebGLCompositor | null {
  let gl: WebGLRenderingContext | null = null
  try {
    gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    })
  } catch {
    gl = null
  }
  if (!gl) return null

  const vs = compileWebGLShader(gl, gl.VERTEX_SHADER, STUDIO_VERTEX_SHADER_SRC)
  const fs = compileWebGLShader(gl, gl.FRAGMENT_SHADER, STUDIO_FRAGMENT_SHADER_SRC)
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs)
    if (fs) gl.deleteShader(fs)
    return null
  }

  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    return null
  }
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    return null
  }
  gl.useProgram(program)

  const quadBuffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW
  )
  const aPos = gl.getAttribLocation(program, 'aPos')
  gl.enableVertexAttribArray(aPos)
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

  const videoTex = createLinearTexture(gl)
  const bgTex = createLinearTexture(gl)
  const maskTex = createLinearTexture(gl)
  if (!videoTex || !bgTex || !maskTex) {
    gl.deleteProgram(program)
    return null
  }

  const uVideoTex = gl.getUniformLocation(program, 'uVideoTex')
  const uBgTex = gl.getUniformLocation(program, 'uBgTex')
  const uMaskTex = gl.getUniformLocation(program, 'uMaskTex')
  const uResolution = gl.getUniformLocation(program, 'uResolution')
  const uVideoCrop = gl.getUniformLocation(program, 'uVideoCrop')
  const uBgCrop = gl.getUniformLocation(program, 'uBgCrop')
  const uBgMode = gl.getUniformLocation(program, 'uBgMode')
  const uHasBg = gl.getUniformLocation(program, 'uHasBg')
  const uHasMask = gl.getUniformLocation(program, 'uHasMask')
  const uMaskChannel = gl.getUniformLocation(program, 'uMaskChannel')
  const uBgBlurPx = gl.getUniformLocation(program, 'uBgBlurPx')
  const uEdgeFeatherPx = gl.getUniformLocation(program, 'uEdgeFeatherPx')
  const uChromaBlue = gl.getUniformLocation(program, 'uChromaBlue')
  const uChromaThresh = gl.getUniformLocation(program, 'uChromaThresh')
  const uBrightness = gl.getUniformLocation(program, 'uBrightness')
  const uContrast = gl.getUniformLocation(program, 'uContrast')
  const uSaturation = gl.getUniformLocation(program, 'uSaturation')
  const uSepia = gl.getUniformLocation(program, 'uSepia')
  const uGrayscale = gl.getUniformLocation(program, 'uGrayscale')
  const uWarmth = gl.getUniformLocation(program, 'uWarmth')
  const uSkinSoftening = gl.getUniformLocation(program, 'uSkinSoftening')
  const uSharpness = gl.getUniformLocation(program, 'uSharpness')
  const uVignette = gl.getUniformLocation(program, 'uVignette')

  gl.uniform1i(uVideoTex, 0)
  gl.uniform1i(uBgTex, 1)
  gl.uniform1i(uMaskTex, 2)

  let uploadedBgSrc = ''
  let uploadedBgW = 1
  let uploadedBgH = 1
  let uploadedMaskVersion = -1
  let hasUploadedMask = false

  return {
    render: ({ video, settings, bgImage, maskFrame, legacyMask }) => {
      if (!gl || gl.isContextLost()) return
      if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return

      const width = canvas.width
      const height = canvas.height
      if (width <= 0 || height <= 0) return

      gl.viewport(0, 0, width, height)
      gl.useProgram(program)

      // 1. Direct GPU video texture upload (~0.3ms)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, videoTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)

      // 2. Static Studio Backdrop texture upload (ONCE per image change -> 0ms per frame!)
      const bgSrc = bgImage && bgImage.complete && (bgImage.naturalWidth || bgImage.width) > 0
        ? bgImage.currentSrc || bgImage.src || 'loaded'
        : ''
      if (bgImage && bgSrc && bgSrc !== uploadedBgSrc) {
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, bgTex)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bgImage)
        uploadedBgSrc = bgSrc
        uploadedBgW = bgImage.naturalWidth || bgImage.width || 16
        uploadedBgH = bgImage.naturalHeight || bgImage.height || 9
      } else if (!bgSrc) {
        uploadedBgSrc = ''
      }

      // 3. AI Segmentation Matte upload (ONLY when a fresh worker mask arrives -> ~0.05ms!)
      let maskChannel = 0.0
      if (maskFrame && maskFrame.data.length > 0) {
        if (maskFrame.version !== uploadedMaskVersion) {
          gl.activeTexture(gl.TEXTURE2)
          gl.bindTexture(gl.TEXTURE_2D, maskTex)
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.LUMINANCE,
            maskFrame.width,
            maskFrame.height,
            0,
            gl.LUMINANCE,
            gl.UNSIGNED_BYTE,
            maskFrame.data
          )
          uploadedMaskVersion = maskFrame.version
          hasUploadedMask = true
        }
        maskChannel = 0.0
      } else if (legacyMask) {
        gl.activeTexture(gl.TEXTURE2)
        gl.bindTexture(gl.TEXTURE_2D, maskTex)
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          legacyMask as TexImageSource
        )
        hasUploadedMask = true
        maskChannel = 1.0
      }

      // Compute normalized camera crop UV (digital zoom + vertical headroom pan)
      const vw = video.videoWidth
      const vh = video.videoHeight
      const crop = computeZoomCrop(vw, vh, width, height, settings.zoom, settings.panY)
      gl.uniform2f(uResolution, width, height)
      gl.uniform4f(uVideoCrop, crop.sx / vw, crop.sy / vh, crop.sw / vw, crop.sh / vh)

      // Compute normalized aspect-cover UV for crisp full-res Studio Backdrop
      const outAspect = width / height
      const bgAspect = uploadedBgW / Math.max(1, uploadedBgH)
      let bgScaleX = 1.0
      let bgScaleY = 1.0
      let bgOffX = 0.0
      let bgOffY = 0.0
      if (bgAspect > outAspect) {
        bgScaleX = outAspect / bgAspect
        bgOffX = (1.0 - bgScaleX) * 0.5
      } else {
        bgScaleY = bgAspect / outAspect
        bgOffY = (1.0 - bgScaleY) * 0.5
      }
      gl.uniform4f(uBgCrop, bgOffX, bgOffY, bgScaleX, bgScaleY)

      const bgModeInt =
        settings.backgroundMode === 'blur'
          ? 1
          : settings.backgroundMode === 'image'
            ? 2
            : settings.backgroundMode === 'chroma_key'
              ? 3
              : 0
      gl.uniform1i(uBgMode, bgModeInt)
      gl.uniform1f(uHasBg, uploadedBgSrc ? 1.0 : 0.0)
      gl.uniform1f(uHasMask, hasUploadedMask && (maskFrame || legacyMask) ? 1.0 : 0.0)
      gl.uniform1f(uMaskChannel, maskChannel)
      gl.uniform1f(uBgBlurPx, Math.max(0, Math.min(24, settings.backgroundBlurPx || 0)))
      gl.uniform1f(uEdgeFeatherPx, Math.max(0, Math.min(8, settings.edgeFeatherPx || 0)))
      gl.uniform1f(uChromaBlue, settings.chromaKeyColor === 'blue' ? 1.0 : 0.0)
      const safeTol = Math.max(15, Math.min(95, settings.chromaKeyTolerance || 48))
      const domThresh = Math.max(12, 82 - safeTol * 0.72) / 255
      gl.uniform1f(uChromaThresh, domThresh)

      const preset = STUDIO_COLOR_PRESETS[settings.colorPreset] ?? STUDIO_COLOR_PRESETS.natural
      const brightness = Math.max(0.5, Math.min(1.6, preset.brightness + settings.exposure / 100))
      const contrast = Math.max(0.6, Math.min(1.6, preset.contrast + settings.contrast / 100))
      const saturate =
        preset.grayscale >= 1
          ? 0
          : Math.max(0, Math.min(1.8, preset.saturate + settings.saturation / 100))
      const sepia =
        preset.grayscale >= 1
          ? 0
          : Math.max(0, Math.min(0.35, preset.sepia + Math.max(0, settings.warmth) * 0.004))
      const netWarmth = Math.max(-1, Math.min(1, (preset.warmthBias + settings.warmth) / 35))

      gl.uniform1f(uBrightness, brightness)
      gl.uniform1f(uContrast, contrast)
      gl.uniform1f(uSaturation, saturate)
      gl.uniform1f(uSepia, sepia)
      gl.uniform1f(uGrayscale, preset.grayscale)
      gl.uniform1f(uWarmth, netWarmth)
      gl.uniform1f(uSkinSoftening, Math.max(0, Math.min(1, (settings.skinSoftening || 0) / 100)))
      gl.uniform1f(uSharpness, Math.max(0, Math.min(1, (settings.sharpness || 0) / 100)))
      gl.uniform1f(uVignette, Math.max(0, Math.min(1, (settings.vignette || 0) / 60)))

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    },
    dispose: () => {
      if (!gl) return
      try {
        gl.deleteTexture(videoTex)
        gl.deleteTexture(bgTex)
        gl.deleteTexture(maskTex)
        gl.deleteBuffer(quadBuffer)
        gl.deleteProgram(program)
        gl.deleteShader(vs)
        gl.deleteShader(fs)
      } catch {
        // Ignore teardown errors
      }
      gl = null
    },
  }
}

// ============================================================================
// Hardware Camera & Mic Quality Inspector + Local Studio Chimes
// ============================================================================

export interface HardwareCaptureDiagnostics {
  cameraLabel: string | null
  cameraWidth: number
  cameraHeight: number
  cameraFps: number
  isLowResHardware: boolean
  micLabel: string | null
  micSampleRate: number | null
  isBuiltInMic: boolean
  displayLabel: string | null
  displaySurface: string | null
}

/**
 * Inspect actual delivered hardware capabilities of active camera, mic, and screen tracks
 * so creators can immediately distinguish webcam/mic hardware caps from software settings.
 */
export function inspectHardwareCapture(args: {
  camStream?: MediaStream | null
  displayStream?: MediaStream | null
  micStream?: MediaStream | null
}): HardwareCaptureDiagnostics {
  const camTrack = args.camStream?.getVideoTracks()[0] ?? null
  const audioTrack =
    args.micStream?.getAudioTracks()[0] ??
    args.camStream?.getAudioTracks()[0] ??
    args.displayStream?.getAudioTracks()[0] ??
    null
  const displayTrack = args.displayStream?.getVideoTracks()[0] ?? null

  const camSettings = camTrack && typeof camTrack.getSettings === 'function' ? camTrack.getSettings() : {}
  const audSettings = audioTrack && typeof audioTrack.getSettings === 'function' ? audioTrack.getSettings() : {}
  const dispSettings =
    displayTrack && typeof displayTrack.getSettings === 'function'
      ? (displayTrack.getSettings() as MediaTrackSettings & { displaySurface?: string })
      : {}

  const cameraWidth = Number(camSettings.width || 0)
  const cameraHeight = Number(camSettings.height || 0)
  const cameraFps = Math.round(Number(camSettings.frameRate || 0))
  const cameraLabel = camTrack?.label?.trim() || null
  const micLabel = audioTrack?.label?.trim() || null
  const micSampleRate = typeof audSettings.sampleRate === 'number' ? audSettings.sampleRate : null

  const isLowResHardware = cameraHeight > 0 && cameraHeight < 900
  const isBuiltInMic = Boolean(
    micLabel && /built-in|macbook|internal|integrated|realtek|default/i.test(micLabel)
  )

  return {
    cameraLabel,
    cameraWidth,
    cameraHeight,
    cameraFps,
    isLowResHardware,
    micLabel,
    micSampleRate,
    isBuiltInMic,
    displayLabel: displayTrack?.label?.trim() || null,
    displaySurface: typeof dispSettings.displaySurface === 'string' ? dispSettings.displaySurface : null,
  }
}

/**
 * Best-effort hardware autofocus, auto-exposure, and auto-white-balance lock for USB/laptop webcams.
 */
export async function applyOptimalWebcamConstraints(stream: MediaStream): Promise<void> {
  const track = stream.getVideoTracks()[0]
  if (!track || typeof track.applyConstraints !== 'function') return
  try {
    const caps =
      typeof track.getCapabilities === 'function'
        ? (track.getCapabilities() as Record<string, unknown>)
        : {}
    const advanced: Record<string, unknown> = {}
    if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
      advanced.focusMode = 'continuous'
    }
    if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes('continuous')) {
      advanced.exposureMode = 'continuous'
    }
    if (Array.isArray(caps.whiteBalanceMode) && caps.whiteBalanceMode.includes('continuous')) {
      advanced.whiteBalanceMode = 'continuous'
    }
    if (Object.keys(advanced).length > 0) {
      await track.applyConstraints({ advanced: [advanced as MediaTrackConstraintSet] })
    }
  } catch {
    // Hardware camera does not expose PTZ/focus controls — ignore silently
  }
}

/**
 * Subtle local speaker-only studio countdown / start / stop chime (never routed into recorded audio).
 * Helps Screen & PiP creators switch windows cleanly during countdown and know the exact moment recording starts.
 */
export function playStudioChime(kind: 'tick' | 'go' | 'stop'): void {
  if (typeof window === 'undefined') return
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'

    const now = ctx.currentTime
    if (kind === 'tick') {
      osc.frequency.setValueAtTime(660, now)
      gain.gain.setValueAtTime(0.06, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.1)
    } else if (kind === 'go') {
      osc.frequency.setValueAtTime(880, now)
      osc.frequency.setValueAtTime(1174.66, now + 0.08)
      gain.gain.setValueAtTime(0.08, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.25)
    } else {
      osc.frequency.setValueAtTime(523.25, now)
      osc.frequency.setValueAtTime(392, now + 0.09)
      gain.gain.setValueAtTime(0.07, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.24)
    }
    window.setTimeout(() => {
      void ctx.close().catch(() => {})
    }, 350)
  } catch {
    // Ignore autoplay-blocked chime errors
  }
}

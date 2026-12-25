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
  backgroundBlurPx: 10,
  edgeFeatherPx: 2,
  chromaKeyColor: 'green',
  chromaKeyTolerance: 48,
  colorPreset: 'natural',
  skinSoftening: 0,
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
}

/**
 * Returns true if any visual processing (background, LUT, beauty, zoom, or vignette)
 * requires routing the live camera through our real-time Studio Compositor Canvas.
 */
export function needsStudioCanvasPipeline(settings: StudioLookSettings): boolean {
  return (
    settings.backgroundMode !== 'none' ||
    settings.colorPreset !== 'natural' ||
    settings.skinSoftening > 0 ||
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
const STUDIO_LOOK_SCHEMA_VERSION = 2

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

    const merged: StudioLookSettings = {
      ...DEFAULT_STUDIO_LOOK_SETTINGS,
      ...parsed,
      backgroundMode: safeMode,
      backgroundImageUrl: safeUrl,
      backgroundLabel: safeUrl ? parsed.backgroundLabel ?? null : null,
      ...(isUntouchedLegacyDefault ? { skinSoftening: 0, vignette: 0 } : {}),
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

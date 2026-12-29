/**
 * Phase 2C: Uploaded Split-Screen / PiP Host Clips & Zero-Credit FFmpeg Host Compositor
 *
 * Enables podcasters and live-stream creators (StreamYard, OBS, Riverside, Loom) to:
 *  1. Upload raw split-screen or corner-PiP clips without breaking 9:16 Shorts reframing
 *     or retention zoom punch-ins (`split_lr_stack` / `pip_<corner>_stack`).
 *  2. Composite an uploaded raw screen-share / demo clip with a cloned `@Host` Avatar clip
 *     as a Corner PiP bubble or 50/50 Side-by-Side Split-Screen via Cloud Run FFmpeg (0 AI credits).
 */

export type UploadedClipLayout =
  | 'single_host'
  | 'split_side_by_side'
  | 'screen_with_pip_br'
  | 'screen_with_pip_bl'
  | 'screen_with_pip_tr'
  | 'screen_with_pip_tl'

export type PipCorner = 'br' | 'bl' | 'tr' | 'tl'

export type LayoutAwarePortraitReframeMode =
  | 'crop_fill'
  | 'split_screen'
  | 'split_lr_stack'
  | 'pip_br_stack'
  | 'pip_bl_stack'
  | 'pip_tr_stack'
  | 'pip_tl_stack'
  | 'blur_pillarbox'
  | 'letterbox'

export interface UploadedClipLayoutOption {
  id: UploadedClipLayout
  label: string
  shortLabel: string
  description: string
  punchInSafe: boolean
  defaultShortsReframe: LayoutAwarePortraitReframeMode
}

export const UPLOADED_CLIP_LAYOUT_OPTIONS: readonly UploadedClipLayoutOption[] = [
  {
    id: 'single_host',
    label: 'Single Host Camera',
    shortLabel: 'Single Cam',
    description: 'Standard full-frame host or studio shot (safe for 9:16 center crop & 112% punch-ins).',
    punchInSafe: true,
    defaultShortsReframe: 'crop_fill',
  },
  {
    id: 'split_side_by_side',
    label: '50/50 Split-Screen (StreamYard / Riverside)',
    shortLabel: '50/50 Split',
    description:
      'Side-by-side dual host or screen+host layout. Automatically stacks Left on Top & Right on Bottom for 9:16 Shorts.',
    punchInSafe: false,
    defaultShortsReframe: 'split_lr_stack',
  },
  {
    id: 'screen_with_pip_br',
    label: 'Screen + PiP Host (Bottom-Right)',
    shortLabel: 'PiP · BR',
    description:
      'Screen share with host bubble in bottom-right corner (OBS/Loom). Extracts screen to top + host bubble to bottom in 9:16.',
    punchInSafe: false,
    defaultShortsReframe: 'pip_br_stack',
  },
  {
    id: 'screen_with_pip_bl',
    label: 'Screen + PiP Host (Bottom-Left)',
    shortLabel: 'PiP · BL',
    description:
      'Screen share with host bubble in bottom-left corner. Extracts screen to top + host bubble to bottom in 9:16.',
    punchInSafe: false,
    defaultShortsReframe: 'pip_bl_stack',
  },
  {
    id: 'screen_with_pip_tr',
    label: 'Screen + PiP Host (Top-Right)',
    shortLabel: 'PiP · TR',
    description:
      'Screen share with host bubble in top-right corner. Extracts screen to top + host bubble to bottom in 9:16.',
    punchInSafe: false,
    defaultShortsReframe: 'pip_tr_stack',
  },
  {
    id: 'screen_with_pip_tl',
    label: 'Screen + PiP Host (Top-Left)',
    shortLabel: 'PiP · TL',
    description:
      'Screen share with host bubble in top-left corner. Extracts screen to top + host bubble to bottom in 9:16.',
    punchInSafe: false,
    defaultShortsReframe: 'pip_tl_stack',
  },
] as const

const VALID_LAYOUTS = new Set<string>(UPLOADED_CLIP_LAYOUT_OPTIONS.map((o) => o.id))

export function isValidUploadedClipLayout(value: unknown): value is UploadedClipLayout {
  return typeof value === 'string' && VALID_LAYOUTS.has(value)
}

export function isCompositeHostLayout(layout?: UploadedClipLayout | null): boolean {
  return Boolean(layout && layout !== 'single_host')
}

/**
 * Centered optical zoom punch-ins (1.12x) crop frame edges—pushing corner PiP host bubbles
 * off-screen or slicing 50/50 split-screens awkwardly. Disable punch-ins on composite layouts.
 */
export function isPunchInSafeForLayout(
  layout?: UploadedClipLayout | null,
  recordingSource?: string | null
): boolean {
  if (recordingSource === 'desktop_pip') return false
  if (isCompositeHostLayout(layout)) return false
  return true
}

/**
 * Map an uploaded clip's layout directly to the matching zero-credit Cloud Run FFmpeg 9:16
 * reframing mode so split-screens stack cleanly and corner PiP host bubbles never get cropped off.
 */
export function resolvePortraitReframeForUploadedLayout(
  layout?: UploadedClipLayout | null
): LayoutAwarePortraitReframeMode {
  switch (layout) {
    case 'split_side_by_side':
      return 'split_lr_stack'
    case 'screen_with_pip_br':
      return 'pip_br_stack'
    case 'screen_with_pip_bl':
      return 'pip_bl_stack'
    case 'screen_with_pip_tr':
      return 'pip_tr_stack'
    case 'screen_with_pip_tl':
      return 'pip_tl_stack'
    default:
      return 'crop_fill'
  }
}

export interface HostPipCompositeConfig {
  /** Composite mode: corner PiP host bubble over screen, or 50/50 split-screen */
  mode: 'pip_corner' | 'split_side_by_side'
  /** URL of the cloned `@Host` Avatar / studio host clip */
  hostVideoUrl: string
  /** URL of the uploaded screen share, demo, article, or reaction clip */
  backgroundVideoUrl: string
  /** Target corner when `mode === 'pip_corner'` (default `'br'`) */
  corner?: PipCorner
  /** Host PiP width fraction of output frame (`0.18..0.36`, default `0.26`) */
  scaleFraction?: number
  /** Outer margin in pixels for corner PiP placement (default `28`) */
  marginPx?: number
  /** Subtle border width in pixels around PiP host window (default `4`) */
  borderPx?: number
  /** Which audio track drives the composite output (default `'host'`) */
  audioSource?: 'host' | 'background' | 'mix'
}

export function clampPipScaleFraction(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0.26
  return Math.round(Math.min(0.36, Math.max(0.18, raw)) * 100) / 100
}

/**
 * Build a deterministic FFmpeg `filter_complex` string for zero-credit Cloud Run compositing
 * of an uploaded screen/demo clip (`[0:v]`) with a Cloned Host clip (`[1:v]`):
 * - `16:9` + `pip_corner`: full-screen `[0:v]` with scaled, bordered host PiP `[1:v]` in target corner
 * - `16:9` + `split_side_by_side`: crisp 50/50 left (`[0:v]`) + right (`[1:v]`) `hstack`
 * - `9:16` (either mode): clean top (`[0:v]` screen) + bottom (`[1:v]` zoomed host) `vstack`.
 */
export function buildHostPipCompositeFilterComplex(
  config: HostPipCompositeConfig,
  outputWidth: number = 1920,
  outputHeight: number = 1080
): string {
  const w = Math.max(320, outputWidth - (outputWidth % 2))
  const h = Math.max(320, outputHeight - (outputHeight % 2))
  const isPortrait = h > w

  if (isPortrait) {
    const topH = Math.floor(h / 2) - (Math.floor(h / 2) % 2)
    const botH = h - topH
    return [
      `[0:v]scale=${w}:${topH}:force_original_aspect_ratio=decrease,pad=${w}:${topH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[bg_top]`,
      `[1:v]scale=${w}:${botH}:force_original_aspect_ratio=increase,crop=${w}:${botH},setsar=1[host_bot]`,
      `[bg_top][host_bot]vstack=inputs=2,format=yuv420p[vout]`,
    ].join(';')
  }

  if (config.mode === 'split_side_by_side') {
    const leftW = Math.floor(w / 2) - (Math.floor(w / 2) % 2)
    const rightW = w - leftW
    return [
      `[0:v]scale=${leftW}:${h}:force_original_aspect_ratio=increase,crop=${leftW}:${h},setsar=1[left_pane]`,
      `[1:v]scale=${rightW}:${h}:force_original_aspect_ratio=increase,crop=${rightW}:${h},setsar=1[right_pane]`,
      `[left_pane][right_pane]hstack=inputs=2,format=yuv420p[vout]`,
    ].join(';')
  }

  // Landscape corner PiP host overlay
  const scaleFrac = clampPipScaleFraction(config.scaleFraction)
  const margin = Math.max(8, Math.min(96, Math.round(config.marginPx ?? 28)))
  const border = Math.max(0, Math.min(12, Math.round(config.borderPx ?? 4)))
  const rawPipW = Math.round(w * scaleFrac)
  const pipW = rawPipW - (rawPipW % 2)
  const rawPipH = Math.round((pipW * 9) / 16)
  const pipH = rawPipH - (rawPipH % 2)

  const corner: PipCorner = config.corner ?? 'br'
  const overlayXY =
    corner === 'bl'
      ? `${margin}:H-h-${margin}`
      : corner === 'tr'
        ? `W-w-${margin}:${margin}`
        : corner === 'tl'
          ? `${margin}:${margin}`
          : `W-w-${margin}:H-h-${margin}`

  const borderPad =
    border > 0
      ? `,pad=iw+${border * 2}:ih+${border * 2}:${border}:${border}:color=0x06b6d4@0.85`
      : ''

  return [
    `[0:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[bg_base]`,
    `[1:v]scale=${pipW}:${pipH}:force_original_aspect_ratio=increase,crop=${pipW}:${pipH},setsar=1${borderPad}[host_pip]`,
    `[bg_base][host_pip]overlay=${overlayXY}:shortest=1,format=yuv420p[vout]`,
  ].join(';')
}

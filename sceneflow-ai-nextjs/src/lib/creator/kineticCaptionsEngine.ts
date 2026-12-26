/**
 * Pillar 5: Viral Kinetic Captions & Broadcast Subtitle Compiler
 *
 * Generates crisp, broadcast-legible word-timed captions rendered cleanly via
 * FFmpeg `drawtext` overlays (never blurry AI-baked pixels!), plus downloadable
 * `.srt` and `.ass` files with active-word karaoke highlights and platform safe zones.
 */

import type { CreateSceneRenderJobRequest } from '@/lib/video/renderTypes'

export type KineticCaptionRenderOverlay = NonNullable<
  CreateSceneRenderJobRequest['textOverlays']
>[number]

export type KineticCaptionStyleId =
  | 'hormozi_pop'
  | 'documentary_clean'
  | 'podcast_highlight'
  | 'minimal_tech'
  | 'broadcast_news'

export interface KineticCaptionPreset {
  id: KineticCaptionStyleId
  label: string
  description: string
  fontFamily: 'Montserrat' | 'Roboto' | 'RobotoMono' | 'Lora'
  fontWeight: number
  uppercase: boolean
  wordsPerCue: number
  primaryColor: string
  highlightColor: string
  backgroundColor?: string
  backgroundOpacity?: number
  /** Safe vertical center % for 16:9 and 9:16 (clears YouTube / TikTok / Reels bottom UI!) */
  yPercent16x9: number
  yPercent9x16: number
  fontSizePct16x9: number
  fontSizePct9x16: number
}

export const KINETIC_CAPTION_PRESETS: Record<KineticCaptionStyleId, KineticCaptionPreset> = {
  hormozi_pop: {
    id: 'hormozi_pop',
    label: 'High-Retention Pop (Shorts / Reels)',
    description: 'Punchy 3-word uppercase bursts with high-contrast yellow highlight, positioned safely above TikTok/Reels bottom UI.',
    fontFamily: 'Montserrat',
    fontWeight: 900,
    uppercase: true,
    wordsPerCue: 3,
    primaryColor: '#FFFFFF',
    highlightColor: '#FACC15',
    backgroundColor: '#09090B',
    backgroundOpacity: 0.72,
    yPercent16x9: 84,
    yPercent9x16: 68,
    fontSizePct16x9: 5.0,
    fontSizePct9x16: 4.4,
  },
  documentary_clean: {
    id: 'documentary_clean',
    label: 'Documentary Clean (YouTube Editorial)',
    description: 'Crisp editorial captions on a subtle dark translucent pill—trusted, non-spammy, readable at mobile sizes.',
    fontFamily: 'Montserrat',
    fontWeight: 600,
    uppercase: false,
    wordsPerCue: 6,
    primaryColor: '#F8FAFC',
    highlightColor: '#38BDF8',
    backgroundColor: '#020617',
    backgroundOpacity: 0.68,
    yPercent16x9: 88,
    yPercent9x16: 74,
    fontSizePct16x9: 3.8,
    fontSizePct9x16: 3.2,
  },
  podcast_highlight: {
    id: 'podcast_highlight',
    label: 'Podcast Highlight (2-Line Conversational)',
    description: 'Conversational phrasing with cyan accent styling tailored for host-led video podcasts.',
    fontFamily: 'Roboto',
    fontWeight: 700,
    uppercase: false,
    wordsPerCue: 5,
    primaryColor: '#FFFFFF',
    highlightColor: '#22D3EE',
    backgroundColor: '#0F172A',
    backgroundOpacity: 0.65,
    yPercent16x9: 86,
    yPercent9x16: 71,
    fontSizePct16x9: 4.2,
    fontSizePct9x16: 3.6,
  },
  minimal_tech: {
    id: 'minimal_tech',
    label: 'Minimal Tech (MKBHD Clean)',
    description: 'Ultra-clean, low-clutter sans captions with crisp drop shadow and zero distracting boxes.',
    fontFamily: 'Roboto',
    fontWeight: 500,
    uppercase: false,
    wordsPerCue: 6,
    primaryColor: '#F1F5F9',
    highlightColor: '#F87171',
    backgroundOpacity: 0,
    yPercent16x9: 89,
    yPercent9x16: 75,
    fontSizePct16x9: 3.6,
    fontSizePct9x16: 3.1,
  },
  broadcast_news: {
    id: 'broadcast_news',
    label: 'Broadcast Lower-Third',
    description: 'Authoritative newsroom caption bar with amber accent for commentary and analysis shows.',
    fontFamily: 'Montserrat',
    fontWeight: 700,
    uppercase: true,
    wordsPerCue: 5,
    primaryColor: '#FEFCE8',
    highlightColor: '#F59E0B',
    backgroundColor: '#111827',
    backgroundOpacity: 0.85,
    yPercent16x9: 87,
    yPercent9x16: 72,
    fontSizePct16x9: 3.9,
    fontSizePct9x16: 3.3,
  },
}

export interface CaptionCue {
  index: number
  startSec: number
  endSec: number
  text: string
  emphasisWord?: string
}

/**
 * Split spoken beat segments into rhythmic word-grouped kinetic caption cues.
 */
export function buildCaptionCuesFromSpokenSegments(
  segments: Array<{ text: string; startSec: number; endSec: number }>,
  styleId: KineticCaptionStyleId
): CaptionCue[] {
  const preset = KINETIC_CAPTION_PRESETS[styleId] ?? KINETIC_CAPTION_PRESETS.documentary_clean
  const cues: CaptionCue[] = []
  let idx = 1

  for (const seg of segments) {
    const words = seg.text
      .replace(/\[[^\]]+\]/g, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
    if (words.length === 0) continue

    const totalDur = Math.max(0.4, seg.endSec - seg.startSec)
    const chunkCount = Math.max(1, Math.ceil(words.length / preset.wordsPerCue))
    const chunkDur = totalDur / chunkCount

    for (let c = 0; c < chunkCount; c++) {
      const slice = words.slice(c * preset.wordsPerCue, (c + 1) * preset.wordsPerCue)
      const rawLine = slice.join(' ')
      const text = preset.uppercase ? rawLine.toUpperCase() : rawLine
      const emphasisWord = slice.reduce(
        (best, w) => (w.replace(/[^a-zA-Z0-9]/g, '').length > best.length ? w : best),
        ''
      )
      cues.push({
        index: idx++,
        startSec: Math.round((seg.startSec + c * chunkDur) * 100) / 100,
        endSec: Math.round((seg.startSec + (c + 1) * chunkDur) * 100) / 100,
        text,
        emphasisWord: preset.uppercase ? emphasisWord.toUpperCase() : emphasisWord,
      })
    }
  }
  return cues
}

/**
 * Compile kinetic caption cues directly into Cloud Run FFmpeg `SceneRenderTextOverlay[]`.
 */
export function compileKineticCaptionsToRenderOverlays(
  cues: CaptionCue[],
  styleId: KineticCaptionStyleId,
  aspectRatio: '16:9' | '9:16' = '16:9'
): KineticCaptionRenderOverlay[] {
  const preset = KINETIC_CAPTION_PRESETS[styleId] ?? KINETIC_CAPTION_PRESETS.documentary_clean
  const isVertical = aspectRatio === '9:16'
  const y = isVertical ? preset.yPercent9x16 : preset.yPercent16x9
  const fontSize = isVertical ? preset.fontSizePct9x16 : preset.fontSizePct16x9

  return cues.map((cue) => ({
    id: `kcap-${cue.index}`,
    text: cue.text,
    position: {
      x: 50,
      y,
      anchor: 'center',
    },
    style: {
      fontFamily: preset.fontFamily,
      fontSize,
      fontWeight: preset.fontWeight,
      color: preset.primaryColor,
      backgroundColor: preset.backgroundColor,
      backgroundOpacity: preset.backgroundOpacity ?? 0,
      textShadow: true,
    },
    timing: {
      startTime: cue.startSec,
      duration: Math.max(0.25, Math.round((cue.endSec - cue.startSec) * 100) / 100),
      fadeInMs: 60,
      fadeOutMs: 60,
    },
  }))
}

function toSrtTimestamp(sec: number): string {
  const msTotal = Math.max(0, Math.round(sec * 1000))
  const hours = Math.floor(msTotal / 3_600_000)
  const mins = Math.floor((msTotal % 3_600_000) / 60_000)
  const secs = Math.floor((msTotal % 60_000) / 1000)
  const ms = msTotal % 1000
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`
}

function toAssTimestamp(sec: number): string {
  const csTotal = Math.max(0, Math.round(sec * 100))
  const hours = Math.floor(csTotal / 360_000)
  const mins = Math.floor((csTotal % 360_000) / 6000)
  const secs = Math.floor((csTotal % 6000) / 100)
  const cs = csTotal % 100
  return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
}

function hexToAssBgr(hex: string): string {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return '&H00FFFFFF'
  const r = clean.slice(0, 2)
  const g = clean.slice(2, 4)
  const b = clean.slice(4, 6)
  return `&H00${b}${g}${r}`.toUpperCase()
}

export function exportCaptionCuesToSrt(cues: CaptionCue[]): string {
  return cues
    .map(
      (c) =>
        `${c.index}\n${toSrtTimestamp(c.startSec)} --> ${toSrtTimestamp(c.endSec)}\n${c.text}\n`
    )
    .join('\n')
}

export function exportCaptionCuesToAss(
  cues: CaptionCue[],
  styleId: KineticCaptionStyleId,
  aspectRatio: '16:9' | '9:16' = '16:9'
): string {
  const preset = KINETIC_CAPTION_PRESETS[styleId] ?? KINETIC_CAPTION_PRESETS.documentary_clean
  const playResX = aspectRatio === '9:16' ? 1080 : 1920
  const playResY = aspectRatio === '9:16' ? 1920 : 1080
  const fontSize = Math.round(
    playResY * ((aspectRatio === '9:16' ? preset.fontSizePct9x16 : preset.fontSizePct16x9) / 100)
  )
  const marginV = Math.round(
    playResY * (1 - (aspectRatio === '9:16' ? preset.yPercent9x16 : preset.yPercent16x9) / 100)
  )
  const primary = hexToAssBgr(preset.primaryColor)
  const highlight = hexToAssBgr(preset.highlightColor)

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${playResX}`,
    `PlayResY: ${playResY}`,
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${preset.fontFamily},${fontSize},${primary},${highlight},&H00000000,&H90000000,-1,0,0,0,100,100,0,0,1,3,2,2,60,60,${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ].join('\n')

  const events = cues
    .map((c) => {
      const styled =
        c.emphasisWord && c.text.includes(c.emphasisWord)
          ? c.text.replace(c.emphasisWord, `{\\c${highlight}}${c.emphasisWord}{\\c${primary}}`)
          : c.text
      return `Dialogue: 0,${toAssTimestamp(c.startSec)},${toAssTimestamp(c.endSec)},Default,,0,0,0,,${styled}`
    })
    .join('\n')

  return `${header}\n${events}\n`
}

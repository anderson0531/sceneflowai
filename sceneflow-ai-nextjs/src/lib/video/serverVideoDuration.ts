/**
 * Server-side video duration helper.
 * Parses ISO-BMFF / MP4 `mvhd` atom duration directly in memory first (works on
 * Vercel serverless with zero binaries or temp files), then falls back to local
 * system `ffprobe` in non-Vercel environments.
 *
 * IMPORTANT: Avoid dynamic eval-based requires here — Turbopack NFT treats dynamic
 * eval calls + child_process spawns as a whole-project filesystem trace,
 * which swept 187MB+ of static repo files into serverless functions.
 */

import { spawn } from 'child_process'
import { writeFileSync, unlinkSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

/**
 * Pure-JS ISO-BMFF / MP4 `mvhd` duration parser (supports version 0 32-bit and version 1 64-bit).
 */
export function parseMp4DurationSeconds(buffer: Buffer): number | null {
  const scanBoxes = (start: number, end: number): number | null => {
    let offset = start
    while (offset + 8 <= end) {
      let boxSize = buffer.readUInt32BE(offset)
      const boxType = buffer.toString('ascii', offset + 4, offset + 8)
      let headerSize = 8

      if (boxSize === 1) {
        if (offset + 16 > end) break
        const hi = buffer.readUInt32BE(offset + 8)
        const lo = buffer.readUInt32BE(offset + 12)
        boxSize = hi * 4294967296 + lo
        headerSize = 16
      } else if (boxSize === 0) {
        boxSize = end - offset
      }

      if (boxSize < headerSize || offset + boxSize > end) {
        break
      }

      if (boxType === 'moov') {
        const inner = scanBoxes(offset + headerSize, offset + boxSize)
        if (inner != null) return inner
      } else if (boxType === 'mvhd') {
        const payloadOffset = offset + headerSize
        if (payloadOffset + 20 <= offset + boxSize) {
          const version = buffer.readUInt8(payloadOffset)
          if (version === 0 && payloadOffset + 20 <= offset + boxSize) {
            const timescale = buffer.readUInt32BE(payloadOffset + 12)
            const duration = buffer.readUInt32BE(payloadOffset + 16)
            if (timescale > 0 && duration > 0 && duration !== 0xffffffff) {
              return duration / timescale
            }
          } else if (version === 1 && payloadOffset + 32 <= offset + boxSize) {
            const timescale = buffer.readUInt32BE(payloadOffset + 20)
            const durHi = buffer.readUInt32BE(payloadOffset + 24)
            const durLo = buffer.readUInt32BE(payloadOffset + 28)
            const duration = durHi * 4294967296 + durLo
            if (timescale > 0 && duration > 0) {
              return duration / timescale
            }
          }
        }
      }

      offset += boxSize
    }
    return null
  }

  try {
    return scanBoxes(0, buffer.length)
  } catch {
    return null
  }
}

async function probeDuration(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const ffprobePath = process.env.FFPROBE_BIN?.trim() || 'ffprobe'

    const args = [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]

    const proc = spawn(/* turbopackIgnore: true */ ffprobePath, args)
    let stdout = ''
    let stderr = ''

    proc.stdout.on('data', (d) => {
      stdout += d.toString()
    })
    proc.stderr.on('data', (d) => {
      stderr += d.toString()
    })

    const t = setTimeout(() => {
      proc.kill('SIGKILL')
      reject(new Error('ffprobe timeout'))
    }, 12_000)

    proc.on('close', (code) => {
      clearTimeout(t)
      if (code !== 0) {
        reject(new Error(`ffprobe exit ${code}: ${stderr}`))
        return
      }
      const duration = parseFloat(stdout.trim())
      if (Number.isNaN(duration)) {
        reject(new Error(`bad duration: ${stdout}`))
        return
      }
      resolve(duration)
    })

    proc.on('error', (err) => {
      clearTimeout(t)
      reject(err)
    })
  })
}

/**
 * Best-effort MP4/WebM duration from an in-memory buffer.
 */
export async function getVideoDurationFromBuffer(buffer: Buffer): Promise<number | null> {
  const fromMp4 = parseMp4DurationSeconds(buffer)
  if (fromMp4 != null && Number.isFinite(fromMp4) && fromMp4 > 0) {
    return fromMp4
  }

  if (process.env.VERCEL) {
    return null
  }

  const tempPath = join(
    /* turbopackIgnore: true */ tmpdir(),
    `veo-out-${Date.now()}-${Math.random().toString(36).slice(2)}.mp4`
  )
  try {
    writeFileSync(/* turbopackIgnore: true */ tempPath, buffer)
    const sec = await probeDuration(tempPath)
    return sec
  } catch (e) {
    console.warn('[Video Duration] ffprobe unavailable or failed:', e instanceof Error ? e.message : e)
    return null
  } finally {
    try {
      unlinkSync(/* turbopackIgnore: true */ tempPath)
    } catch {
      // ignore
    }
  }
}

export interface SpeechWindowProbeResult {
  detectedSpeechStartSec: number
  detectedSpeechEndSec: number
  totalDurationSec?: number
}

/**
 * Parse FFmpeg `silencedetect` stderr log into the active non-silent speech window
 * (`[detectedSpeechStartSec, detectedSpeechEndSec]`).
 *
 * Returns null if the clip appears completely silent or no valid audio window is detected.
 */
export function parseFfmpegSilenceDetectOutput(
  stderr: string,
  totalDurationSec?: number
): SpeechWindowProbeResult | null {
  if (!stderr) return null

  const starts: number[] = []
  const ends: number[] = []

  const startRe = /silence_start:\s*([0-9]+(?:\.[0-9]+)?)/g
  const endRe = /silence_end:\s*([0-9]+(?:\.[0-9]+)?)/g

  let m: RegExpExecArray | null
  while ((m = startRe.exec(stderr)) !== null) {
    const val = parseFloat(m[1])
    if (Number.isFinite(val)) starts.push(val)
  }
  while ((m = endRe.exec(stderr)) !== null) {
    const val = parseFloat(m[1])
    if (Number.isFinite(val)) ends.push(val)
  }

  // Determine clip duration from caller or FFmpeg `Duration: HH:MM:SS.xx` header
  let duration =
    typeof totalDurationSec === 'number' && Number.isFinite(totalDurationSec) && totalDurationSec > 0
      ? totalDurationSec
      : undefined
  if (duration == null) {
    const durMatch = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
    if (durMatch) {
      duration =
        parseInt(durMatch[1], 10) * 3600 +
        parseInt(durMatch[2], 10) * 60 +
        parseFloat(durMatch[3])
    }
  }
  if (duration == null || !Number.isFinite(duration) || duration <= 0) {
    return null
  }

  // No silence detected at all → speech/audio spans the entire clip
  if (starts.length === 0 && ends.length === 0) {
    return {
      detectedSpeechStartSec: 0,
      detectedSpeechEndSec: Math.round(duration * 1000) / 1000,
      totalDurationSec: duration,
    }
  }

  // Leading silence: first silence starts at/near t=0 (<= 0.15s)
  let speechStart = 0
  if (starts.length > 0 && starts[0] <= 0.15) {
    if (ends.length > 0 && ends[0] > starts[0]) {
      speechStart = Math.min(duration, ends[0])
    } else {
      // Silence started at 0 and never ended → entire clip is silent
      return null
    }
  }

  // Trailing silence: last silence starts before clip end and either never ends
  // or ends at/near the clip end (within 0.2s)
  let speechEnd = duration
  const lastStart = starts[starts.length - 1]
  const lastEnd = ends.length >= starts.length ? ends[ends.length - 1] : undefined
  if (
    lastStart != null &&
    lastStart > speechStart &&
    (lastEnd == null || duration - lastEnd <= 0.2)
  ) {
    speechEnd = Math.max(speechStart, lastStart)
  }

  if (speechEnd - speechStart < 0.2) {
    return null
  }

  return {
    detectedSpeechStartSec: Math.round(speechStart * 1000) / 1000,
    detectedSpeechEndSec: Math.round(speechEnd * 1000) / 1000,
    totalDurationSec: duration,
  }
}

async function runFfmpegSilenceDetect(
  filePath: string,
  totalDurationSec?: number
): Promise<SpeechWindowProbeResult | null> {
  return new Promise((resolve) => {
    const ffmpegPath = process.env.FFMPEG_BIN?.trim() || 'ffmpeg'
    const args = [
      '-hide_banner',
      '-nostats',
      '-i',
      filePath,
      '-af',
      'silencedetect=noise=-32dB:d=0.35',
      '-f',
      'null',
      '-',
    ]

    const proc = spawn(/* turbopackIgnore: true */ ffmpegPath, args)
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr += d.toString()
    })

    const t = setTimeout(() => {
      proc.kill('SIGKILL')
      resolve(null)
    }, 10_000)

    proc.on('close', (code) => {
      clearTimeout(t)
      if (code !== 0) {
        resolve(null)
        return
      }
      resolve(parseFfmpegSilenceDetectOutput(stderr, totalDurationSec))
    })

    proc.on('error', () => {
      clearTimeout(t)
      resolve(null)
    })
  })
}

/**
 * Best-effort post-generation FFmpeg VAD speech-window probe for 10s–15s Omni clips.
 * Enables the Editorial Stitcher (`computeNarrativeClipTrim`) to trim cleanly around
 * actual speech onset/offset without truncating delayed speech lead-ins.
 * Non-fatal: returns null on Vercel serverless environments without ffmpeg.
 */
export async function probeSpeechWindowFromBuffer(
  buffer: Buffer,
  totalDurationSec?: number
): Promise<SpeechWindowProbeResult | null> {
  if (process.env.VERCEL && !process.env.FFMPEG_BIN) {
    return null
  }
  const tempPath = join(
    /* turbopackIgnore: true */ tmpdir(),
    `omni-vad-${Date.now()}-${Math.random().toString(36).slice(2)}.mp4`
  )
  try {
    writeFileSync(/* turbopackIgnore: true */ tempPath, buffer)
    return await runFfmpegSilenceDetect(tempPath, totalDurationSec)
  } catch {
    return null
  } finally {
    try {
      unlinkSync(/* turbopackIgnore: true */ tempPath)
    } catch {
      // ignore
    }
  }
}

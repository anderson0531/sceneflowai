/**
 * Pillar 4: Text-Based Rough-Cut Editor Engine
 *
 * Powers Descript/Gling-style text editing inside SceneFlow:
 *  - Word/phrase transcript tokens tagged as 'speech' | 'filler' | 'silence' | 'retake'
 *  - 1-click "Broadcast Polish": automatically removes dead silences (>0.45s),
 *    filler words (um, uh, er, ah, like, you know), and repeated false-start takes
 *  - Computes clean contiguous keep-ranges (`RoughCutKeepRange[]`) for FFmpeg trims
 *  - Browser-native lossless PCM WAV splicer with 12ms equal-power crossfades so
 *    cleaned audio feeds directly into Kling Avatar / Lip-Sync with zero clicks or pops!
 */

export type RoughCutTokenKind = 'speech' | 'filler' | 'silence' | 'retake'

export interface RoughCutToken {
  id: string
  text: string
  startSec: number
  endSec: number
  kind: RoughCutTokenKind
  removed: boolean
}

export interface RoughCutKeepRange {
  startSec: number
  endSec: number
}

export interface BroadcastPolishOptions {
  removeFillers: boolean
  removeSilences: boolean
  removeRetakes: boolean
  minSilenceSec: number
}

export const DEFAULT_BROADCAST_POLISH_OPTIONS: BroadcastPolishOptions = {
  removeFillers: true,
  removeSilences: true,
  removeRetakes: true,
  minSilenceSec: 0.45,
}

const FILLER_REGEX = /^(um+|uh+|er+|ah+|hmm+|you know|i mean|sort of|kind of)$/i

/**
 * Normalize & auto-classify tokens returned by Gemini transcription (injecting
 * explicit silence tokens whenever gaps exceed `minSilenceSec`).
 */
export function normalizeTranscriptTokens(
  rawTokens: Array<{
    text?: string
    startSec?: number
    endSec?: number
    kind?: string
  }>,
  minSilenceSec = 0.45
): RoughCutToken[] {
  const sorted = rawTokens
    .filter((t) => typeof t?.text === 'string' && t.text.trim().length > 0)
    .map((t, idx) => {
      const start = Math.max(0, Number(t.startSec) || 0)
      const end = Math.max(start + 0.05, Number(t.endSec) || start + 0.25)
      const cleanText = String(t.text).trim()
      const explicitKind = t.kind as RoughCutTokenKind | undefined
      const kind: RoughCutTokenKind =
        explicitKind === 'filler' ||
        explicitKind === 'silence' ||
        explicitKind === 'retake' ||
        explicitKind === 'speech'
          ? explicitKind
          : FILLER_REGEX.test(cleanText.replace(/[.,!?]/g, ''))
            ? 'filler'
            : 'speech'
      return {
        id: `tok-${idx}`,
        text: cleanText,
        startSec: Math.round(start * 100) / 100,
        endSec: Math.round(end * 100) / 100,
        kind,
        removed: false,
      }
    })
    .sort((a, b) => a.startSec - b.startSec)

  const withSilences: RoughCutToken[] = []
  let prevEnd = 0
  let seq = 0
  for (const tok of sorted) {
    if (tok.startSec - prevEnd >= minSilenceSec && tok.kind !== 'silence') {
      withSilences.push({
        id: `sil-${seq++}`,
        text: `[${(tok.startSec - prevEnd).toFixed(1)}s pause]`,
        startSec: Math.round(prevEnd * 100) / 100,
        endSec: tok.startSec,
        kind: 'silence',
        removed: false,
      })
    }
    withSilences.push({ ...tok, id: `tok-${seq++}` })
    prevEnd = Math.max(prevEnd, tok.endSec)
  }

  // Detect repeated false-start phrases (e.g. "So today we— so today we are...")
  for (let i = 0; i < withSilences.length - 3; i++) {
    const a = withSilences[i]
    const b = withSilences[i + 1]
    if (a.kind !== 'speech' || b.kind !== 'speech') continue
    const bigram = `${a.text} ${b.text}`.toLowerCase().replace(/[^a-z0-9\s]/g, '')
    if (bigram.length < 5) continue
    for (let j = i + 2; j <= Math.min(withSilences.length - 2, i + 6); j++) {
      const c = withSilences[j]
      const d = withSilences[j + 1]
      if (c.kind !== 'speech' || d.kind !== 'speech') continue
      const nextBigram = `${c.text} ${d.text}`.toLowerCase().replace(/[^a-z0-9\s]/g, '')
      if (bigram === nextBigram) {
        for (let k = i; k < j; k++) {
          if (withSilences[k].kind === 'speech') {
            withSilences[k] = { ...withSilences[k], kind: 'retake' }
          }
        }
        break
      }
    }
  }

  return withSilences
}

/**
 * 1-click Broadcast Polish: marks silences, fillers, and false-start retakes as removed.
 */
export function applyBroadcastPolish(
  tokens: RoughCutToken[],
  options: BroadcastPolishOptions = DEFAULT_BROADCAST_POLISH_OPTIONS
): RoughCutToken[] {
  return tokens.map((tok) => {
    if (tok.kind === 'filler' && options.removeFillers) {
      return { ...tok, removed: true }
    }
    if (
      tok.kind === 'silence' &&
      options.removeSilences &&
      tok.endSec - tok.startSec >= options.minSilenceSec
    ) {
      return { ...tok, removed: true }
    }
    if (tok.kind === 'retake' && options.removeRetakes) {
      return { ...tok, removed: true }
    }
    return { ...tok, removed: false }
  })
}

/**
 * Merge adjacent kept tokens into clean contiguous keep-ranges (with subtle breath padding).
 */
export function computeKeepRanges(
  tokens: RoughCutToken[],
  breathPadSec = 0.04
): RoughCutKeepRange[] {
  const kept = tokens.filter((t) => !t.removed)
  if (kept.length === 0) return []

  const ranges: RoughCutKeepRange[] = []
  for (const tok of kept) {
    const start = Math.max(0, tok.startSec - breathPadSec)
    const end = tok.endSec + breathPadSec
    const last = ranges[ranges.length - 1]
    if (last && start <= last.endSec + 0.06) {
      last.endSec = Math.max(last.endSec, end)
    } else {
      ranges.push({
        startSec: Math.round(start * 1000) / 1000,
        endSec: Math.round(end * 1000) / 1000,
      })
    }
  }
  return ranges
}

export function computeRoughCutStats(tokens: RoughCutToken[]): {
  originalDurationSec: number
  cleanedDurationSec: number
  savedSec: number
  removedCount: number
  fillerCount: number
  silenceCount: number
  retakeCount: number
} {
  const originalDurationSec =
    tokens.length > 0 ? Math.max(...tokens.map((t) => t.endSec)) : 0
  const keepRanges = computeKeepRanges(tokens, 0.02)
  const cleanedDurationSec = keepRanges.reduce(
    (sum, r) => sum + Math.max(0, r.endSec - r.startSec),
    0
  )
  return {
    originalDurationSec: Math.round(originalDurationSec * 10) / 10,
    cleanedDurationSec: Math.round(cleanedDurationSec * 10) / 10,
    savedSec: Math.max(0, Math.round((originalDurationSec - cleanedDurationSec) * 10) / 10),
    removedCount: tokens.filter((t) => t.removed).length,
    fillerCount: tokens.filter((t) => t.kind === 'filler').length,
    silenceCount: tokens.filter((t) => t.kind === 'silence').length,
    retakeCount: tokens.filter((t) => t.kind === 'retake').length,
  }
}

/**
 * Pure lossless PCM splicer with 12ms linear crossfade between keep-ranges,
 * returning a crisp 16-bit mono WAV Blob ready for Kling Avatar / Lip-Sync.
 */
export function spliceAudioBufferToCleanWavBlob(
  audioBuffer: AudioBuffer,
  keepRanges: RoughCutKeepRange[],
  crossfadeMs = 12
): { blob: Blob; durationSec: number } {
  const sampleRate = audioBuffer.sampleRate
  const totalSamples = audioBuffer.length
  const monoSrc = new Float32Array(totalSamples)

  if (audioBuffer.numberOfChannels === 1) {
    monoSrc.set(audioBuffer.getChannelData(0))
  } else {
    const ch0 = audioBuffer.getChannelData(0)
    const ch1 = audioBuffer.getChannelData(1)
    for (let i = 0; i < totalSamples; i++) {
      monoSrc[i] = (ch0[i] + ch1[i]) * 0.5
    }
  }

  const slices: Float32Array[] = []
  for (const r of keepRanges) {
    const startIdx = Math.max(0, Math.min(totalSamples, Math.floor(r.startSec * sampleRate)))
    const endIdx = Math.max(startIdx, Math.min(totalSamples, Math.ceil(r.endSec * sampleRate)))
    if (endIdx > startIdx) {
      slices.push(monoSrc.subarray(startIdx, endIdx))
    }
  }

  if (slices.length === 0) {
    slices.push(monoSrc)
  }

  const fadeSamples = Math.max(0, Math.round((crossfadeMs / 1000) * sampleRate))
  let outLen = 0
  for (let i = 0; i < slices.length; i++) {
    outLen += slices[i].length
    if (i > 0) {
      outLen -= Math.min(fadeSamples, slices[i - 1].length, slices[i].length)
    }
  }

  const merged = new Float32Array(Math.max(1, outLen))
  let writePos = 0
  for (let i = 0; i < slices.length; i++) {
    const cur = slices[i]
    if (i === 0) {
      merged.set(cur, 0)
      writePos = cur.length
    } else {
      const ov = Math.min(fadeSamples, writePos, cur.length)
      const ovStart = writePos - ov
      for (let f = 0; f < ov; f++) {
        const t = (f + 1) / (ov + 1)
        merged[ovStart + f] = merged[ovStart + f] * (1 - t) + cur[f] * t
      }
      if (cur.length > ov) {
        merged.set(cur.subarray(ov), writePos)
        writePos += cur.length - ov
      }
    }
  }

  // Encode standard 44-byte RIFF/WAVE 16-bit mono PCM
  const dataSize = merged.length * 2
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let i = 0; i < merged.length; i++) {
    const c = Math.max(-1, Math.min(1, merged[i]))
    view.setInt16(offset, c < 0 ? c * 0x8000 : c * 0x7fff, true)
    offset += 2
  }

  return {
    blob: new Blob([buffer], { type: 'audio/wav' }),
    durationSec: Math.round((merged.length / sampleRate) * 10) / 10,
  }
}

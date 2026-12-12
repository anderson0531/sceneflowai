'use client'

/**
 * Client-side dynamic background underscore player for Blueprint chapter narration.
 *
 * Supports:
 * - Looping MP3 underscore (creator-generated Lyria score or curated upbeat track)
 *   with smooth scene-responsive volume swells while keeping narrator speech crisp.
 * - Upbeat, compelling Web Audio synthesizer underscore matched to the Blueprint's
 *   genre & tone with real-time emotional automation:
 *   - Melodic plucked electric-piano / acoustic-mallet 8th-note arpeggiator cycling
 *     through uplifting 4-chord progressions (eliminates flat/dreary ambient drones)
 *   - Airy harmonic pad glue tucked softly beneath the melodic pluck
 *   - Warm rhythmic bass bounce + optional driving pulse on action/climax chapters
 *   - Cinematic shimmer lift & smooth within-chapter crescendo arc
 */

import type { ChapterMusicProfile, ResolvedChapterMusicSource } from './chapterBackgroundMusic'
import {
  DEFAULT_CHAPTER_MUSIC_DYNAMICS,
  type ChapterMusicDynamics,
} from './blueprintEmotionalDirection'

const FADE_IN_SEC = 0.85
const FADE_OUT_SEC = 1.05
const DEFAULT_CHORD_STEP_MS = 4600
const MAX_MP3_VOLUME = 0.46
const MIN_MP3_VOLUME = 0.08
const MAX_SYNTH_GAIN = 0.28
const MIN_SYNTH_GAIN = 0.05

// Upbeat 8-step melodic arpeggio contour indices over a 5-note chord voicing
const ARP_PATTERN = [0, 2, 3, 4, 2, 3, 1, 4] as const
const ARP_VELOCITY = [1.0, 0.72, 0.88, 0.94, 0.7, 0.84, 0.76, 0.92] as const

export interface DynamicMusicLevels {
  mp3Volume: number
  synthGain: number
  filterCutoffHz: number
  lfoRateHz: number
  lfoDepthHz: number
  shimmerGain: number
  pulseGain: number
  pulseBpm: number
  chordStepMs: number
  arpBpm: number
  arpGain: number
}

/**
 * Pure dynamic automation calculator mapping a mood profile, scene emotional
 * dynamics, and current playback progress (0..1) to concrete audio parameters.
 */
export function computeDynamicMusicLevels(
  profile: ChapterMusicProfile,
  dynamics: ChapterMusicDynamics,
  chapterProgress = 0
): DynamicMusicLevels {
  const p = Number.isFinite(chapterProgress) ? Math.max(0, Math.min(1, chapterProgress)) : 0
  // Crescendo climbs toward the emotional crest (~82% through the chapter),
  // then eases slightly in the final 18% for a natural cinematic breath.
  const crescendoArc =
    p <= 0.82 ? Math.pow(p / 0.82, 1.3) : Math.max(0.58, 1 - ((p - 0.82) / 0.18) * 0.42)

  const gainMult = dynamics.volumeMultiplier + dynamics.crescendoBoost * crescendoArc
  const mp3Volume = Math.min(
    MAX_MP3_VOLUME,
    Math.max(MIN_MP3_VOLUME, Math.round(profile.mp3Volume * gainMult * 1000) / 1000)
  )
  const synthGain = Math.min(
    MAX_SYNTH_GAIN,
    Math.max(MIN_SYNTH_GAIN, Math.round(profile.synthGain * gainMult * 1000) / 1000)
  )

  const filterMult = dynamics.filterMultiplier + dynamics.crescendoBoost * 0.85 * crescendoArc
  const filterCutoffHz = Math.min(2600, Math.max(380, Math.round(profile.filterCutoffHz * filterMult)))

  const lfoRateHz = Math.min(0.45, Math.max(0.05, profile.lfoRateHz * dynamics.lfoMultiplier))
  const lfoDepthHz = Math.round(filterCutoffHz * (0.18 + 0.1 * dynamics.intensity))

  const shimmerGain = Math.min(
    0.34,
    Math.max(0, dynamics.shimmerIntensity * (0.16 + 0.14 * crescendoArc))
  )
  const pulseGain = Math.min(
    0.42,
    Math.max(0, dynamics.pulseIntensity * (0.24 + 0.16 * crescendoArc))
  )

  const baseBpm = profile.bpm || 104
  const arpBpm = Math.max(
    86,
    Math.min(132, Math.round(baseBpm + (dynamics.intensity - 0.5) * 18))
  )
  const baseArpGain = profile.arpeggioGain ?? 0.3
  const arpGain = Math.min(
    0.52,
    Math.max(0.14, baseArpGain * (0.78 + 0.42 * dynamics.intensity + 0.18 * crescendoArc))
  )

  // Scale down sluggish chord durations so harmonic progressions stay upbeat and engaging
  const rawChordMs = dynamics.chordStepMs || DEFAULT_CHORD_STEP_MS
  const scaledChordMs = Math.round(rawChordMs * 0.62)

  return {
    mp3Volume,
    synthGain,
    filterCutoffHz,
    lfoRateHz,
    lfoDepthHz,
    shimmerGain,
    pulseGain,
    pulseBpm: Math.max(55, Math.min(145, Math.round(dynamics.pulseBpm))),
    chordStepMs: Math.max(2400, Math.min(7200, scaledChordMs)),
    arpBpm,
    arpGain,
  }
}

export class ChapterMusicPlayer {
  private source: ResolvedChapterMusicSource
  private dynamics: ChapterMusicDynamics = { ...DEFAULT_CHAPTER_MUSIC_DYNAMICS }
  private chapterProgress = 0
  private muted = false
  private active = false

  // MP3 playback state
  private audioEl: HTMLAudioElement | null = null
  private fadeTimer: ReturnType<typeof setInterval> | null = null
  private lastProgressAppliedAt = 0

  // Web Audio synth state
  private audioCtx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private padFilter: BiquadFilterNode | null = null
  private arpBusGain: GainNode | null = null
  private lfoOsc: OscillatorNode | null = null
  private lfoGain: GainNode | null = null
  private bassOsc: OscillatorNode | null = null
  private chordOscs: OscillatorNode[] = []
  private shimmerOscs: OscillatorNode[] = []
  private shimmerGain: GainNode | null = null
  private shimmerFilter: BiquadFilterNode | null = null
  private pulseOsc: OscillatorNode | null = null
  private pulseEnvGain: GainNode | null = null
  private activeOscillators: OscillatorNode[] = []
  private chordTimer: ReturnType<typeof setInterval> | null = null
  private pulseTimer: ReturnType<typeof setInterval> | null = null
  private arpTimer: ReturnType<typeof setInterval> | null = null
  private chordStep = 0
  private pulseStep = 0
  private arpStep = 0
  private activeChordStepMs = DEFAULT_CHORD_STEP_MS
  private activePulseBpm = 0
  private activeArpBpm = 0

  constructor(source: ResolvedChapterMusicSource) {
    this.source = source
  }

  updateSource(next: ResolvedChapterMusicSource): void {
    const changed =
      next.mode !== this.source.mode ||
      next.mood !== this.source.mood ||
      (next.mode === 'url' && this.source.mode === 'url' && next.url !== this.source.url)
    if (!changed) return
    const wasActive = this.active
    this.stopImmediate()
    this.source = next
    if (wasActive && !this.muted) {
      this.start()
    }
  }

  /**
   * Apply scene-specific emotional dynamics (climax, action, suspense, intimate, etc.)
   * and smoothly transition volume, brightness, arpeggio energy, shimmer, and pulse.
   */
  setSceneDynamics(nextDynamics: ChapterMusicDynamics): void {
    this.dynamics = { ...nextDynamics }
    this.chapterProgress = 0
    this.lastProgressAppliedAt = 0
    if (this.active && !this.muted) {
      this.applyDynamicLevels(this.dynamics.rampSec)
    }
  }

  /**
   * Update normalized playback progress (0..1) within the active chapter so
   * scenes build through an organic crescendo arc.
   */
  setChapterProgress(progress01: number): void {
    const clamped = Number.isFinite(progress01) ? Math.max(0, Math.min(1, progress01)) : 0
    this.chapterProgress = clamped
    if (!this.active || this.muted) return
    const nowMs = Date.now()
    if (nowMs - this.lastProgressAppliedAt < 220) return
    this.lastProgressAppliedAt = nowMs
    this.applyDynamicLevels(0.45)
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) {
      const wasActive = this.active
      this.fadeOutAndStop(0.35)
      this.active = wasActive
    } else if (this.active) {
      this.startEngine()
    }
  }

  /** Begin or maintain the background underscore while chapter narration plays. */
  start(sceneDynamics?: ChapterMusicDynamics): void {
    if (sceneDynamics) {
      this.dynamics = { ...sceneDynamics }
      this.chapterProgress = 0
      this.lastProgressAppliedAt = 0
    }
    this.active = true
    if (this.muted) return
    this.startEngine()
  }

  /** Smoothly fade out the underscore when chapter narration pauses or finishes. */
  fadeOutAndStop(fadeSec = FADE_OUT_SEC): void {
    this.active = false
    this.clearTimers()

    if (this.audioEl) {
      const el = this.audioEl
      const startVol = el.volume
      const steps = Math.max(4, Math.round((fadeSec * 1000) / 40))
      let step = 0
      this.fadeTimer = setInterval(() => {
        step += 1
        const nextVol = Math.max(0, startVol * (1 - step / steps))
        el.volume = nextVol
        if (step >= steps) {
          this.clearFadeTimer()
          el.pause()
        }
      }, 40)
    }

    if (this.audioCtx && this.masterGain) {
      const ctx = this.audioCtx
      const gain = this.masterGain
      try {
        const now = ctx.currentTime
        gain.gain.cancelScheduledValues(now)
        gain.gain.setValueAtTime(gain.gain.value, now)
        gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec)
      } catch {
        /* ignore */
      }
      const stopNodes = [...this.activeOscillators]
      this.resetSynthNodeRefs()
      window.setTimeout(() => {
        for (const osc of stopNodes) {
          try {
            osc.stop()
            osc.disconnect()
          } catch {
            /* ignore */
          }
        }
      }, Math.round(fadeSec * 1000) + 120)
    }
  }

  dispose(): void {
    this.active = false
    this.stopImmediate()
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {})
      this.audioCtx = null
    }
  }

  private clearFadeTimer(): void {
    if (this.fadeTimer) {
      clearInterval(this.fadeTimer)
      this.fadeTimer = null
    }
  }

  private clearChordTimer(): void {
    if (this.chordTimer) {
      clearInterval(this.chordTimer)
      this.chordTimer = null
    }
  }

  private clearPulseTimer(): void {
    if (this.pulseTimer) {
      clearInterval(this.pulseTimer)
      this.pulseTimer = null
    }
    this.activePulseBpm = 0
  }

  private clearArpTimer(): void {
    if (this.arpTimer) {
      clearInterval(this.arpTimer)
      this.arpTimer = null
    }
    this.activeArpBpm = 0
  }

  private clearTimers(): void {
    this.clearFadeTimer()
    this.clearChordTimer()
    this.clearPulseTimer()
    this.clearArpTimer()
  }

  private resetSynthNodeRefs(): void {
    this.activeOscillators = []
    this.chordOscs = []
    this.shimmerOscs = []
    this.masterGain = null
    this.padFilter = null
    this.arpBusGain = null
    this.lfoOsc = null
    this.lfoGain = null
    this.bassOsc = null
    this.shimmerGain = null
    this.shimmerFilter = null
    this.pulseOsc = null
    this.pulseEnvGain = null
  }

  private stopImmediate(): void {
    this.clearTimers()
    if (this.audioEl) {
      try {
        this.audioEl.pause()
        this.audioEl.currentTime = 0
      } catch {
        /* ignore */
      }
      this.audioEl = null
    }
    for (const osc of this.activeOscillators) {
      try {
        osc.stop()
        osc.disconnect()
      } catch {
        /* ignore */
      }
    }
    this.resetSynthNodeRefs()
  }

  private getCurrentLevels(): DynamicMusicLevels {
    return computeDynamicMusicLevels(this.source.profile, this.dynamics, this.chapterProgress)
  }

  private startEngine(): void {
    if (typeof window === 'undefined') return
    if (this.source.mode === 'url') {
      const levels = this.getCurrentLevels()
      this.startUrlTrack(this.source.url, levels.mp3Volume)
    } else {
      this.startWebAudioGroove()
    }
  }

  private rampAudioElVolume(el: HTMLAudioElement, targetVolume: number, rampSec: number): void {
    this.clearFadeTimer()
    const clampedTarget = Math.min(MAX_MP3_VOLUME, Math.max(0, targetVolume))
    const startVol = el.volume
    if (Math.abs(startVol - clampedTarget) < 0.004) {
      el.volume = clampedTarget
      return
    }
    const steps = Math.max(3, Math.round((Math.max(0.15, rampSec) * 1000) / 40))
    let step = 0
    this.fadeTimer = setInterval(() => {
      if (!this.active || this.muted || this.audioEl !== el) {
        this.clearFadeTimer()
        return
      }
      step += 1
      const ratio = step / steps
      el.volume = Math.min(1, Math.max(0, startVol + (clampedTarget - startVol) * ratio))
      if (step >= steps) {
        this.clearFadeTimer()
      }
    }, 40)
  }

  private applyDynamicLevels(rampSec: number): void {
    const levels = this.getCurrentLevels()
    const safeRamp = Math.max(0.2, rampSec)

    if (this.audioEl && !this.audioEl.paused) {
      this.rampAudioElVolume(this.audioEl, levels.mp3Volume, safeRamp)
    }

    if (this.audioCtx && this.masterGain && this.activeOscillators.length > 0) {
      const ctx = this.audioCtx
      const now = ctx.currentTime
      try {
        this.masterGain.gain.cancelScheduledValues(now)
        this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now)
        this.masterGain.gain.linearRampToValueAtTime(levels.synthGain, now + safeRamp)

        if (this.padFilter) {
          this.padFilter.frequency.cancelScheduledValues(now)
          this.padFilter.frequency.setValueAtTime(
            Math.max(160, this.padFilter.frequency.value),
            now
          )
          this.padFilter.frequency.exponentialRampToValueAtTime(
            levels.filterCutoffHz,
            now + safeRamp
          )
        }

        if (this.arpBusGain) {
          this.arpBusGain.gain.setTargetAtTime(levels.arpGain, now, 0.3)
        }

        if (this.lfoOsc && this.lfoGain) {
          this.lfoOsc.frequency.setTargetAtTime(levels.lfoRateHz, now, 0.35)
          this.lfoGain.gain.setTargetAtTime(levels.lfoDepthHz, now, 0.35)
        }

        if (this.shimmerGain && this.shimmerFilter) {
          this.shimmerGain.gain.cancelScheduledValues(now)
          this.shimmerGain.gain.setValueAtTime(
            Math.max(0.0001, this.shimmerGain.gain.value),
            now
          )
          this.shimmerGain.gain.linearRampToValueAtTime(
            Math.max(0.0001, levels.shimmerGain),
            now + safeRamp
          )
          this.shimmerFilter.frequency.setTargetAtTime(
            Math.min(2800, Math.round(levels.filterCutoffHz * 1.35)),
            now,
            0.4
          )
        }

        this.syncChordSchedule(levels.chordStepMs)
        this.syncArpSchedule(levels.arpBpm)
        this.syncPulseSchedule(levels.pulseGain, levels.pulseBpm)
      } catch {
        /* ignore Web Audio scheduling errors */
      }
    }
  }

  private startUrlTrack(url: string, targetVolume: number): void {
    this.clearFadeTimer()

    if (!this.audioEl || this.audioEl.dataset.src !== url) {
      if (this.audioEl) {
        this.audioEl.pause()
      }
      const el = new Audio(url)
      el.dataset.src = url
      el.loop = true
      el.volume = 0
      el.onerror = () => {
        // Gracefully fall back to the upbeat Web Audio groove if URL fails
        this.audioEl = null
        if (this.active && !this.muted) {
          this.startWebAudioGroove()
        }
      }
      this.audioEl = el
    }

    const el = this.audioEl
    if (!el) return

    if (!el.paused) {
      this.rampAudioElVolume(el, targetVolume, this.dynamics.rampSec)
      return
    }

    void el
      .play()
      .then(() => {
        if (!this.active || this.muted || this.audioEl !== el) return
        this.rampAudioElVolume(el, targetVolume, FADE_IN_SEC)
      })
      .catch(() => {
        if (this.active && !this.muted) {
          this.startWebAudioGroove()
        }
      })
  }

  /**
   * Triggers a single warm, plucked electric-piano / acoustic-mallet note with
   * a bright transient attack and natural acoustic decay — replaces flat drones
   * with upbeat, compelling melodic movement.
   */
  private triggerPluckNote(freqHz: number, velocity: number, isDownbeat: boolean): void {
    const ctx = this.audioCtx
    const bus = this.arpBusGain
    if (!ctx || !bus || !this.active || this.muted) return

    try {
      const now = ctx.currentTime
      const pluckFilter = ctx.createBiquadFilter()
      pluckFilter.type = 'lowpass'
      pluckFilter.Q.setValueAtTime(1.2, now)
      const peakCutoff = isDownbeat ? 2500 : 1950
      pluckFilter.frequency.setValueAtTime(peakCutoff, now)
      pluckFilter.frequency.exponentialRampToValueAtTime(520, now + 0.34)

      const env = ctx.createGain()
      const peakGain = Math.min(0.65, 0.42 * velocity)
      env.gain.setValueAtTime(0.0001, now)
      env.gain.linearRampToValueAtTime(peakGain, now + 0.014)
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.42)

      // Fundamental warm triangle + subtle bright overtone sine
      const bodyOsc = ctx.createOscillator()
      bodyOsc.type = 'triangle'
      bodyOsc.frequency.setValueAtTime(Math.max(80, freqHz), now)

      const bellOsc = ctx.createOscillator()
      const bellGain = ctx.createGain()
      bellOsc.type = 'sine'
      bellOsc.frequency.setValueAtTime(Math.max(160, freqHz * 2), now)
      bellGain.gain.setValueAtTime(0.22, now)

      bodyOsc.connect(pluckFilter)
      bellOsc.connect(bellGain)
      bellGain.connect(pluckFilter)
      pluckFilter.connect(env)
      env.connect(bus)

      bodyOsc.start(now)
      bellOsc.start(now)
      bodyOsc.stop(now + 0.46)
      bellOsc.stop(now + 0.46)

      // On downbeats, add a gentle warm plucked bass bounce for forward groove
      if (isDownbeat) {
        const profile = this.source.profile
        const bassNote = profile.bassHz[this.chordStep % profile.bassHz.length] || 110
        const bassPluck = ctx.createOscillator()
        const bassEnv = ctx.createGain()
        bassPluck.type = 'sine'
        bassPluck.frequency.setValueAtTime(Math.max(55, bassNote), now)
        bassEnv.gain.setValueAtTime(0.0001, now)
        bassEnv.gain.linearRampToValueAtTime(0.42, now + 0.018)
        bassEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.52)
        bassPluck.connect(bassEnv)
        bassEnv.connect(bus)
        bassPluck.start(now)
        bassPluck.stop(now + 0.56)
      }
    } catch {
      /* ignore transient Web Audio errors */
    }
  }

  private syncArpSchedule(bpm: number): void {
    if (this.arpTimer && Math.abs(this.activeArpBpm - bpm) < 4) return
    this.clearArpTimer()
    this.activeArpBpm = bpm
    // Crisp 8th-note rhythmic arpeggio interval (e.g. ~278ms at 108 BPM)
    const eighthNoteMs = Math.max(200, Math.round(60_000 / bpm / 2))

    const fireStep = () => {
      if (!this.active || this.muted || !this.audioCtx || !this.arpBusGain) return
      const profile = this.source.profile
      const chord = profile.chordsHz[this.chordStep % profile.chordsHz.length] || [
        261.63, 329.63, 392.0, 523.25,
      ]
      const patternPos = this.arpStep % ARP_PATTERN.length
      const noteIdx = ARP_PATTERN[patternPos] % chord.length
      const freq = chord[noteIdx] || chord[0] || 261.63
      const velocity = ARP_VELOCITY[patternPos] ?? 0.85
      const isDownbeat = patternPos === 0 || patternPos === 4
      this.arpStep += 1
      this.triggerPluckNote(freq, velocity, isDownbeat)
    }

    fireStep()
    this.arpTimer = setInterval(fireStep, eighthNoteMs)
  }

  private syncChordSchedule(stepMs: number): void {
    if (this.chordTimer && Math.abs(this.activeChordStepMs - stepMs) < 350) return
    this.clearChordTimer()
    this.activeChordStepMs = stepMs
    const profile = this.source.profile
    const initialChord = profile.chordsHz[0] || [261.63, 329.63, 392.0, 523.25]
    const initialBass = profile.bassHz[0] || 130.81

    this.chordTimer = setInterval(() => {
      if (!this.active || this.muted || !this.audioCtx || !this.bassOsc) return
      this.chordStep = (this.chordStep + 1) % profile.chordsHz.length
      const nextChord = profile.chordsHz[this.chordStep] || initialChord
      const nextBass = profile.bassHz[this.chordStep] || initialBass
      const t = this.audioCtx.currentTime
      const glideSec = Math.min(1.4, Math.max(0.55, stepMs / 4800))
      try {
        this.bassOsc.frequency.exponentialRampToValueAtTime(Math.max(40, nextBass), t + glideSec)
        if (this.pulseOsc) {
          this.pulseOsc.frequency.exponentialRampToValueAtTime(
            Math.max(50, nextBass * 1.5),
            t + 0.4
          )
        }
        this.chordOscs.forEach((osc, idx) => {
          const targetFreq = nextChord[idx % nextChord.length] || initialChord[0]!
          osc.frequency.exponentialRampToValueAtTime(Math.max(80, targetFreq), t + glideSec)
        })
        this.shimmerOscs.forEach((osc, idx) => {
          const baseFreq = nextChord[idx % nextChord.length] || initialChord[0]!
          const shimmerFreq = idx === 0 ? baseFreq * 2 : baseFreq * 1.5
          osc.frequency.exponentialRampToValueAtTime(Math.max(120, shimmerFreq), t + glideSec)
        })
      } catch {
        /* ignore */
      }
    }, stepMs)
  }

  private syncPulseSchedule(pulseGain: number, bpm: number): void {
    if (pulseGain <= 0.015) {
      this.clearPulseTimer()
      if (this.audioCtx && this.pulseEnvGain) {
        const now = this.audioCtx.currentTime
        this.pulseEnvGain.gain.cancelScheduledValues(now)
        this.pulseEnvGain.gain.setTargetAtTime(0.0001, now, 0.12)
      }
      return
    }

    if (this.pulseTimer && Math.abs(this.activePulseBpm - bpm) < 4) return
    this.clearPulseTimer()
    this.activePulseBpm = bpm
    const subdivision = bpm >= 100 ? 2 : 1
    const intervalMs = Math.max(180, Math.round(60_000 / bpm / subdivision))

    this.pulseTimer = setInterval(() => {
      if (!this.active || this.muted || !this.audioCtx || !this.pulseEnvGain) return
      const levels = this.getCurrentLevels()
      if (levels.pulseGain <= 0.015) return
      const now = this.audioCtx.currentTime
      const accent = this.pulseStep % 4 === 0 ? 1.15 : this.pulseStep % 2 === 0 ? 0.92 : 0.72
      this.pulseStep += 1
      const peak = Math.min(0.45, levels.pulseGain * accent)
      const decaySec = Math.min(0.24, (intervalMs / 1000) * 0.72)
      try {
        this.pulseEnvGain.gain.cancelScheduledValues(now)
        this.pulseEnvGain.gain.setValueAtTime(0.0001, now)
        this.pulseEnvGain.gain.linearRampToValueAtTime(peak, now + 0.02)
        this.pulseEnvGain.gain.exponentialRampToValueAtTime(0.0001, now + decaySec)
      } catch {
        /* ignore */
      }
    }, intervalMs)
  }

  private startWebAudioGroove(): void {
    if (this.activeOscillators.length > 0 && this.audioCtx && this.masterGain) {
      this.applyDynamicLevels(this.dynamics.rampSec)
      return
    }

    const AudioCtxClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtxClass) return

    try {
      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        this.audioCtx = new AudioCtxClass()
      }
      const ctx = this.audioCtx
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {})
      }

      const profile = this.source.profile
      const levels = this.getCurrentLevels()
      const now = ctx.currentTime

      const master = ctx.createGain()
      master.gain.setValueAtTime(0.0001, now)
      master.gain.linearRampToValueAtTime(levels.synthGain, now + FADE_IN_SEC)

      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(levels.filterCutoffHz, now)
      filter.Q.setValueAtTime(0.85, now)

      // Gentle filter breathing LFO
      const lfo = ctx.createOscillator()
      const lfoGain = ctx.createGain()
      lfo.type = 'sine'
      lfo.frequency.setValueAtTime(levels.lfoRateHz, now)
      lfoGain.gain.setValueAtTime(levels.lfoDepthHz, now)
      lfo.connect(lfoGain)
      lfoGain.connect(filter.frequency)
      lfo.start(now)

      // Dedicated melodic plucked-arpeggio bus routed straight into master for bright clarity
      const arpBus = ctx.createGain()
      arpBus.gain.setValueAtTime(levels.arpGain, now)
      arpBus.connect(master)
      this.arpBusGain = arpBus

      filter.connect(master)
      master.connect(ctx.destination)

      this.masterGain = master
      this.padFilter = filter
      this.lfoOsc = lfo
      this.lfoGain = lfoGain

      const chordOscs: OscillatorNode[] = []
      const initialChord = profile.chordsHz[0] || [261.63, 329.63, 392.0, 523.25]
      const initialBass = profile.bassHz[0] || 130.81

      // Soft warm bass foundation (kept light so it supports the pluck groove without droning)
      const bassOsc = ctx.createOscillator()
      const bassGain = ctx.createGain()
      bassOsc.type = 'sine'
      bassOsc.frequency.setValueAtTime(initialBass, now)
      bassGain.gain.setValueAtTime(0.24, now)
      bassOsc.connect(bassGain)
      bassGain.connect(filter)
      bassOsc.start(now)
      this.bassOsc = bassOsc

      // Airy harmonic pad glue tucked softly beneath the melodic arpeggiator
      const voiceGainScale = 0.14 / Math.max(1, initialChord.length)
      initialChord.forEach((freq, i) => {
        const osc = ctx.createOscillator()
        const voiceGain = ctx.createGain()
        osc.type = i % 2 === 0 ? 'triangle' : 'sine'
        osc.frequency.setValueAtTime(freq, now)
        osc.detune.setValueAtTime(i % 2 === 0 ? -4 : 4, now)
        voiceGain.gain.setValueAtTime(voiceGainScale, now)
        osc.connect(voiceGain)
        voiceGain.connect(filter)
        osc.start(now)
        chordOscs.push(osc)
      })
      this.chordOscs = chordOscs

      // Bright upper harmonic shimmer lift (blooms on action/triumph/climax)
      const shimmerFilter = ctx.createBiquadFilter()
      shimmerFilter.type = 'lowpass'
      shimmerFilter.frequency.setValueAtTime(
        Math.min(2800, Math.round(levels.filterCutoffHz * 1.35)),
        now
      )
      shimmerFilter.Q.setValueAtTime(0.8, now)

      const shimmerGain = ctx.createGain()
      shimmerGain.gain.setValueAtTime(Math.max(0.0001, levels.shimmerGain), now)
      shimmerFilter.connect(shimmerGain)
      shimmerGain.connect(master)
      this.shimmerFilter = shimmerFilter
      this.shimmerGain = shimmerGain

      const shimmerOscs: OscillatorNode[] = []
      const shimmerSeedFreqs = [
        (initialChord[0] || 261.63) * 2,
        (initialChord[1] || 329.63) * 1.5,
      ]
      shimmerSeedFreqs.forEach((freq, i) => {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(freq, now)
        osc.detune.setValueAtTime(i === 0 ? -6 : 6, now)
        g.gain.setValueAtTime(0.12, now)
        osc.connect(g)
        g.connect(shimmerFilter)
        osc.start(now)
        shimmerOscs.push(osc)
      })
      this.shimmerOscs = shimmerOscs

      // Energetic rhythmic pulse layer (active during suspense, action, and climax)
      const pulseFilter = ctx.createBiquadFilter()
      pulseFilter.type = 'lowpass'
      pulseFilter.frequency.setValueAtTime(420, now)
      pulseFilter.Q.setValueAtTime(1.2, now)

      const pulseEnvGain = ctx.createGain()
      pulseEnvGain.gain.setValueAtTime(0.0001, now)

      const pulseOsc = ctx.createOscillator()
      pulseOsc.type = 'triangle'
      pulseOsc.frequency.setValueAtTime(Math.max(50, initialBass * 1.5), now)
      pulseOsc.connect(pulseFilter)
      pulseFilter.connect(pulseEnvGain)
      pulseEnvGain.connect(master)
      pulseOsc.start(now)

      this.pulseOsc = pulseOsc
      this.pulseEnvGain = pulseEnvGain

      this.activeOscillators = [lfo, bassOsc, pulseOsc, ...chordOscs, ...shimmerOscs]
      this.chordStep = 0
      this.pulseStep = 0
      this.arpStep = 0

      this.syncChordSchedule(levels.chordStepMs)
      this.syncArpSchedule(levels.arpBpm)
      this.syncPulseSchedule(levels.pulseGain, levels.pulseBpm)
    } catch {
      /* Web Audio unavailable */
    }
  }
}

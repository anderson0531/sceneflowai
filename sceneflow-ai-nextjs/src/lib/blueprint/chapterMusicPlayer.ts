'use client'

/**
 * Client-side background underscore player for Blueprint Share chapter narration.
 *
 * Supports:
 * - Looping MP3 underscore (creator-generated Lyria score or curated ambient bed)
 *   ducked smoothly beneath narration with fade-in / fade-out.
 * - Warm stereo Web Audio cinematic pad fallback matched to the Blueprint's
 *   genre & tone (low-passed below 720Hz so narrator voice stays crystal clear,
 *   evolving softly across a 3-chord progression during multi-chapter playback).
 */

import type { ResolvedChapterMusicSource } from './chapterBackgroundMusic'

const FADE_IN_SEC = 1.2
const FADE_OUT_SEC = 1.3
const CHORD_STEP_MS = 9500

export class ChapterMusicPlayer {
  private source: ResolvedChapterMusicSource
  private muted = false
  private active = false

  // MP3 playback state
  private audioEl: HTMLAudioElement | null = null
  private fadeTimer: ReturnType<typeof setInterval> | null = null

  // Web Audio synth state
  private audioCtx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private activeOscillators: OscillatorNode[] = []
  private chordTimer: ReturnType<typeof setInterval> | null = null
  private chordStep = 0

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

  setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) {
      this.fadeOutAndStop(0.35)
    } else if (this.active) {
      this.startEngine()
    }
  }

  /** Begin or maintain the background underscore while chapter narration plays. */
  start(): void {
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
      this.activeOscillators = []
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

  private clearTimers(): void {
    this.clearFadeTimer()
    if (this.chordTimer) {
      clearInterval(this.chordTimer)
      this.chordTimer = null
    }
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
    this.activeOscillators = []
  }

  private startEngine(): void {
    if (typeof window === 'undefined') return
    if (this.source.mode === 'url') {
      this.startUrlTrack(this.source.url, this.source.profile.mp3Volume)
    } else {
      this.startWebAudioPad()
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
        // If an external URL fails to load, gracefully fall back to the Web Audio cinematic pad
        this.audioEl = null
        if (this.active && !this.muted) {
          this.startWebAudioPad()
        }
      }
      this.audioEl = el
    }

    const el = this.audioEl
    if (!el) return

    // If already playing near target volume, keep continuous seamless bed across chapters
    if (!el.paused && el.volume >= targetVolume * 0.85) {
      el.volume = targetVolume
      return
    }

    const startVol = el.volume
    void el
      .play()
      .then(() => {
        const steps = Math.max(4, Math.round((FADE_IN_SEC * 1000) / 40))
        let step = 0
        this.clearFadeTimer()
        this.fadeTimer = setInterval(() => {
          if (!this.active || this.muted) {
            this.clearFadeTimer()
            return
          }
          step += 1
          el.volume = Math.min(
            targetVolume,
            startVol + (targetVolume - startVol) * (step / steps)
          )
          if (step >= steps) {
            this.clearFadeTimer()
          }
        }, 40)
      })
      .catch(() => {
        // Fallback to Web Audio if HTMLAudioElement playback is blocked
        if (this.active && !this.muted) {
          this.startWebAudioPad()
        }
      })
  }

  private startWebAudioPad(): void {
    if (this.activeOscillators.length > 0 && this.audioCtx && this.masterGain) {
      // Already running — smoothly restore gain if it was fading
      const now = this.audioCtx.currentTime
      this.masterGain.gain.cancelScheduledValues(now)
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now)
      this.masterGain.gain.linearRampToValueAtTime(
        this.source.profile.synthGain,
        now + FADE_IN_SEC
      )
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
      const now = ctx.currentTime

      const master = ctx.createGain()
      master.gain.setValueAtTime(0.0001, now)
      master.gain.linearRampToValueAtTime(profile.synthGain, now + FADE_IN_SEC)

      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(profile.filterCutoffHz, now)
      filter.Q.setValueAtTime(0.8, now)

      // Slow organic filter sweep for warm cinematic movement
      const lfo = ctx.createOscillator()
      const lfoGain = ctx.createGain()
      lfo.type = 'sine'
      lfo.frequency.setValueAtTime(profile.lfoRateHz, now)
      lfoGain.gain.setValueAtTime(Math.round(profile.filterCutoffHz * 0.22), now)
      lfo.connect(lfoGain)
      lfoGain.connect(filter.frequency)
      lfo.start(now)

      filter.connect(master)
      master.connect(ctx.destination)
      this.masterGain = master

      const chordOscs: OscillatorNode[] = []
      const initialChord = profile.chordsHz[0] || [146.83, 220.0, 293.66]
      const initialBass = profile.bassHz[0] || 73.42

      // Warm sub-bass pedal voice
      const bassOsc = ctx.createOscillator()
      const bassGain = ctx.createGain()
      bassOsc.type = 'sine'
      bassOsc.frequency.setValueAtTime(initialBass, now)
      bassGain.gain.setValueAtTime(0.42, now)
      bassOsc.connect(bassGain)
      bassGain.connect(filter)
      bassOsc.start(now)

      // Softly detuned warm triangle pad voices for lush stereo film-score body
      const voiceGainScale = 0.22 / Math.max(1, initialChord.length)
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

      this.activeOscillators = [lfo, bassOsc, ...chordOscs]
      this.chordStep = 0

      // Smoothly glide through the 3-chord progression during multi-chapter playback
      if (this.chordTimer) clearInterval(this.chordTimer)
      this.chordTimer = setInterval(() => {
        if (!this.active || this.muted || !this.audioCtx) return
        this.chordStep = (this.chordStep + 1) % profile.chordsHz.length
        const nextChord = profile.chordsHz[this.chordStep] || initialChord
        const nextBass = profile.bassHz[this.chordStep] || initialBass
        const t = this.audioCtx.currentTime
        try {
          bassOsc.frequency.exponentialRampToValueAtTime(Math.max(30, nextBass), t + 2.2)
          chordOscs.forEach((osc, idx) => {
            const targetFreq = nextChord[idx % nextChord.length] || initialChord[0]!
            osc.frequency.exponentialRampToValueAtTime(Math.max(40, targetFreq), t + 2.4)
          })
        } catch {
          /* ignore */
        }
      }, CHORD_STEP_MS)
    } catch {
      /* Web Audio unavailable */
    }
  }
}

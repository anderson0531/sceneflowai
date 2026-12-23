'use client'

/**
 * Client-side dynamic background underscore player for Blueprint chapter narration.
 *
 * Plays real, studio-mastered cinematic instrumental MP3 scores (creator-generated
 * Lyria score or SceneFlow's curated Vercel Blob cinematic score library) with
 * smooth fade-in/fade-out, scene-responsive emotional volume swells, and zero
 * browser oscillator synthesis (eliminating humming/drone artifacts completely).
 */

import type { ChapterMusicProfile, ResolvedChapterMusicSource } from './chapterBackgroundMusic'
import {
  DEFAULT_CHAPTER_MUSIC_DYNAMICS,
  type ChapterMusicDynamics,
} from './blueprintEmotionalDirection'

const FADE_IN_SEC = 0.85
const FADE_OUT_SEC = 1.05
const DEFAULT_CHORD_STEP_MS = 4600
/**
 * Master background underscore attenuation (30% of prior level) so narration
 * voiceover remains crisp and effortless to understand across every scene.
 */
export const CHAPTER_MUSIC_VOLUME_SCALE = 0.3
const MAX_MP3_VOLUME = 0.14
const MIN_MP3_VOLUME = 0.024
const MAX_SYNTH_GAIN = 0.28
const MIN_SYNTH_GAIN = 0.05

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
    Math.max(
      MIN_MP3_VOLUME,
      Math.round(profile.mp3Volume * gainMult * CHAPTER_MUSIC_VOLUME_SCALE * 1000) / 1000
    )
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

  // Studio MP3 playback state
  private audioEl: HTMLAudioElement | null = null
  private fadeTimer: ReturnType<typeof setInterval> | null = null
  private lastProgressAppliedAt = 0
  private triedFallbackUrl = false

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
    this.triedFallbackUrl = false
    if (wasActive && !this.muted) {
      this.start()
    }
  }

  /**
   * Apply scene-specific emotional dynamics (climax, action, suspense, intimate, etc.)
   * and smoothly transition the cinematic score's volume bed beneath narration.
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

  /** Begin or maintain the studio cinematic score while chapter narration plays. */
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

  /** Smoothly fade out the score when chapter narration pauses or finishes. */
  fadeOutAndStop(fadeSec = FADE_OUT_SEC): void {
    this.active = false
    this.clearFadeTimer()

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
  }

  dispose(): void {
    this.active = false
    this.stopImmediate()
  }

  private clearFadeTimer(): void {
    if (this.fadeTimer) {
      clearInterval(this.fadeTimer)
      this.fadeTimer = null
    }
  }

  private stopImmediate(): void {
    this.clearFadeTimer()
    if (this.audioEl) {
      try {
        this.audioEl.onerror = null
        this.audioEl.pause()
        this.audioEl.currentTime = 0
      } catch {
        /* ignore */
      }
      this.audioEl = null
    }
  }

  private getCurrentLevels(): DynamicMusicLevels {
    return computeDynamicMusicLevels(this.source.profile, this.dynamics, this.chapterProgress)
  }

  private resolvePlaybackUrl(): string | null {
    if (this.source.mode === 'url' && this.source.url) {
      return this.source.url
    }
    return this.source.profile.staticTrackUrl || null
  }

  private startEngine(): void {
    if (typeof window === 'undefined') return
    const url = this.resolvePlaybackUrl()
    if (!url) return
    const levels = this.getCurrentLevels()
    this.startUrlTrack(url, levels.mp3Volume)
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
  }

  private startUrlTrack(url: string, targetVolume: number): void {
    this.clearFadeTimer()

    if (!this.audioEl || this.audioEl.dataset.src !== url) {
      if (this.audioEl) {
        this.audioEl.onerror = null
        this.audioEl.pause()
      }
      const el = new Audio(url)
      el.dataset.src = url
      el.crossOrigin = 'anonymous'
      el.preload = 'auto'
      el.loop = true
      el.volume = 0
      el.onerror = () => {
        if (this.audioEl !== el) return
        this.audioEl = null
        // If a custom creator URL failed, gracefully fall back to the curated studio MP3
        // for this mood — never to raw oscillator synthesis.
        const curatedFallback = this.source.profile.staticTrackUrl
        if (
          !this.triedFallbackUrl &&
          curatedFallback &&
          curatedFallback !== url &&
          this.active &&
          !this.muted
        ) {
          this.triedFallbackUrl = true
          this.startUrlTrack(curatedFallback, this.getCurrentLevels().mp3Volume)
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
        // Autoplay may be blocked until the next user interaction; stay silent cleanly
        // rather than falling back to Web Audio oscillator drones.
      })
  }
}

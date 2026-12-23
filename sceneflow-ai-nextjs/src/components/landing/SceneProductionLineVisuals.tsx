'use client'

import { motion } from 'framer-motion'
import {
  CheckCircle2,
  Eye,
  Film,
  Globe,
  Lock,
  Mic,
  Music,
  ShieldCheck,
  Sliders,
  Sparkles,
  Volume2,
  Wand2,
} from 'lucide-react'
import type { ProductionStationId } from '@/config/landing/sceneProductionLine'
import { cn } from '@/lib/utils'

export type ProductionVisualMode = 'baseline' | 'directed'

interface StationVisualProps {
  stationId: ProductionStationId
  mode: ProductionVisualMode
}

function DirectionVisual({ mode }: { mode: ProductionVisualMode }) {
  const directed = mode === 'directed'
  const tracks = ['Audio', 'Music', 'Stills', 'Clips']
  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-cyan-500/25 bg-[#060B17] p-4 sm:p-5">
      {/* Ambient lighting shift: neutral cyan baseline -> warm sodium vapor directed */}
      <motion.div
        aria-hidden
        animate={{
          opacity: directed ? 0.48 : 0.24,
          background: directed
            ? 'radial-gradient(circle at 68% 36%, rgba(245,158,11,0.52), rgba(6,182,212,0.14) 52%, transparent 75%)'
            : 'radial-gradient(circle at 50% 45%, rgba(34,211,238,0.36), rgba(99,102,241,0.12) 55%, transparent 75%)',
        }}
        transition={{ duration: 0.65 }}
        className="pointer-events-none absolute inset-0"
      />

      {/* Cinema viewfinder HUD */}
      <div className="relative flex h-full flex-col justify-between gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] sm:text-[11px] text-cyan-200/80">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/30 bg-slate-950/80 px-2 py-0.5">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
            SHOT 03 · {directed ? '85MM TIGHT OTS' : '35MM WIDE BASELINE'}
          </span>
          <span
            className={cn(
              'rounded-md border px-2 py-0.5 transition-colors',
              directed
                ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                : 'border-white/15 bg-slate-950/70 text-slate-300'
            )}
          >
            {directed ? 'LIGHT: COLD SODIUM VAPOR · HOLD +2.0S' : 'LIGHT: NEUTRAL BASELINE · 3.5S'}
          </span>
        </div>

        {/* Interactive Viewfinder Frame */}
        <div className="relative mx-auto flex aspect-[16/8.6] w-full max-w-[540px] items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-slate-950/80">
          {/* Rule of thirds grid */}
          <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }).map((_, idx) => (
              <div key={idx} className="border border-white/[0.04]" />
            ))}
          </div>

          {/* Stylized industrial corridor silhouette */}
          <svg viewBox="0 0 400 200" className="h-full w-full" aria-hidden>
            <defs>
              <linearGradient id="dirBeam" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={directed ? '#fbbf24' : '#38bdf8'} stopOpacity="0.45" />
                <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
              </linearGradient>
            </defs>
            {/* Perspective lines */}
            <path d="M0 190 L150 112 L250 112 L400 190" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="1" />
            <path d="M0 15 L150 75 L250 75 L400 15" fill="none" stroke="rgba(148,163,184,0.16)" strokeWidth="1" />
            {/* Sodium / Cyan volumetric beam */}
            <polygon points="270,12 340,12 240,190 155,190" fill="url(#dirBeam)" />
            {/* Subject silhouette */}
            <motion.g
              animate={{
                scale: directed ? 1.24 : 1,
                x: directed ? -26 : 0,
                y: directed ? -10 : 0,
              }}
              transition={{ type: 'spring', stiffness: 120, damping: 18 }}
              style={{ transformOrigin: '200px 115px' }}
            >
              <circle cx="200" cy="76" r="16" fill="rgba(226,232,240,0.22)" stroke={directed ? '#fbbf24' : '#38bdf8'} strokeWidth="1.5" />
              <path
                d="M168 158 C170 116 184 102 200 102 C216 102 230 116 232 158 Z"
                fill="rgba(148,163,184,0.18)"
                stroke={directed ? '#fbbf24' : '#38bdf8'}
                strokeWidth="1.4"
              />
              {/* Highlighted hand beat when directed */}
              <motion.circle
                cx="228"
                cy="126"
                r={directed ? 13 : 6}
                fill="none"
                stroke="#fbbf24"
                strokeDasharray="3 3"
                animate={{ opacity: directed ? 1 : 0.2, rotate: directed ? 180 : 0 }}
                transition={{ duration: 1.2 }}
              />
            </motion.g>
          </svg>

          {/* Animated Active Crop Reticle */}
          <motion.div
            animate={
              directed
                ? { inset: '14% 20% 14% 22%', borderColor: 'rgba(251,191,36,0.85)' }
                : { inset: '8% 8% 8% 8%', borderColor: 'rgba(34,211,238,0.65)' }
            }
            transition={{ type: 'spring', stiffness: 130, damping: 20 }}
            className="pointer-events-none absolute rounded-lg border-2 border-dashed"
          >
            <span
              className={cn(
                'absolute -top-5 left-2 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider',
                directed ? 'bg-amber-400 text-slate-950' : 'bg-cyan-400 text-slate-950'
              )}
            >
              {directed ? 'TIGHT OTS · HANDHELD' : 'ESTABLISHING FRAME'}
            </span>
          </motion.div>
        </div>

        {/* Synchronized downstream shot plan pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-400">
            Direction syncs every downstream track:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {tracks.map((track) => (
              <motion.span
                key={track}
                animate={{
                  borderColor: directed ? 'rgba(251,191,36,0.45)' : 'rgba(34,211,238,0.35)',
                }}
                className="inline-flex items-center gap-1 rounded-full border bg-slate-900/90 px-2.5 py-0.5 text-[10px] font-semibold text-slate-100"
              >
                <CheckCircle2
                  className={cn('h-3 w-3', directed ? 'text-amber-300' : 'text-cyan-300')}
                />
                {track}
              </motion.span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function AudioVisual({ mode }: { mode: ProductionVisualMode }) {
  const directed = mode === 'directed'
  const dialogueBars = [28, 52, 74, 44, 88, 62, 35, 70, 82, 48, 30, 64, 58, 40, 22, 46]
  const sfxBars = [14, 18, 22, 30, 26, 20, 42, 68, 86, 72, 54, 44, 62, 78, 50, 32]
  const langs = ['EN', 'ES', 'FR', 'JA', 'PT', 'HI', 'AR', '+63']

  return (
    <div className="relative flex h-full w-full flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-emerald-500/25 bg-[#061114] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] sm:text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 text-emerald-200">
          <Volume2 className="h-3.5 w-3.5" />
          SHOT 03 · DIALOGUE + SFX STEMS
        </span>
        <span className="inline-flex items-center gap-1 rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-cyan-200">
          <Globe className="h-3 w-3" />
          70+ LANGUAGES READY
        </span>
      </div>

      {/* Dialogue Track */}
      <div className="space-y-3">
        <div className="rounded-xl border border-white/10 bg-slate-950/80 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-emerald-300">
              Marcus · Dialogue ({directed ? 'Hushed / Under Breath' : 'Standard Delivery'})
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              {directed ? '-6.5 dB · Intimate' : '0.0 dB · Baseline'}
            </span>
          </div>
          <div className="flex h-12 items-end gap-1.5">
            {dialogueBars.map((h, i) => {
              const targetHeight = directed ? Math.max(14, Math.round(h * 0.56)) : h
              return (
                <motion.div
                  key={i}
                  animate={{ height: `${targetHeight}%` }}
                  transition={{ duration: 0.45, delay: i * 0.015 }}
                  className="flex-1 rounded-full bg-gradient-to-t from-emerald-500/70 to-teal-300"
                />
              )
            })}
          </div>
        </div>

        {/* SFX Track */}
        <div className="rounded-xl border border-white/10 bg-slate-950/80 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-cyan-300">
              Motivated SFX ({directed ? 'Metallic Hum + Snow Wind' : 'Room Tone Baseline'})
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              {directed ? '2 Stems Layered' : '1 Ambient Stem'}
            </span>
          </div>
          <div className="flex h-12 items-end gap-1.5">
            {sfxBars.map((h, i) => {
              const targetHeight = directed ? Math.min(96, Math.round(h * 1.15)) : Math.round(h * 0.42)
              return (
                <motion.div
                  key={i}
                  animate={{ height: `${targetHeight}%` }}
                  transition={{ duration: 0.45, delay: i * 0.015 }}
                  className="flex-1 rounded-full bg-gradient-to-t from-cyan-600/80 to-sky-300"
                />
              )
            })}
          </div>
        </div>
      </div>

      {/* 70+ Language Sync Pill Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
        <span className="text-[11px] text-slate-400">Beat-synced voice dubs:</span>
        <div className="flex flex-wrap gap-1">
          {langs.map((code, idx) => (
            <span
              key={code}
              className={cn(
                'rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold',
                idx === langs.length - 1
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-white/10 bg-slate-900/90 text-slate-200'
              )}
            >
              {code}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

function NarrationVisual({ mode }: { mode: ProductionVisualMode }) {
  const directed = mode === 'directed'
  const shots = [
    { id: 'Shot 01', caption: 'Establishing', spanned: false },
    { id: 'Shot 02', caption: 'Stairwell', spanned: true },
    { id: 'Shot 03', caption: 'Gloved Hand', spanned: true },
    { id: 'Shot 04', caption: 'Arc Flash', spanned: true },
  ]

  return (
    <div className="relative flex h-full w-full flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-amber-500/25 bg-[#120D06] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] sm:text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-amber-200">
          <Mic className="h-3.5 w-3.5" />
          MULTI-SHOT NARRATION OVERLAY
        </span>
        <span className="text-amber-200/75">TRAINING · MEMOIRS · DOCS</span>
      </div>

      {/* 4-Shot Filmstrip + Spanning Narration Ribbon */}
      <div className="relative space-y-3">
        <div className="grid grid-cols-4 gap-2">
          {shots.map((shot) => (
            <div
              key={shot.id}
              className={cn(
                'relative flex aspect-[16/10] flex-col justify-between rounded-lg border p-2 transition-colors',
                directed && shot.spanned
                  ? 'border-amber-400/50 bg-amber-950/35'
                  : 'border-white/10 bg-slate-950/80'
              )}
            >
              <span className="font-mono text-[9px] font-bold text-slate-300">{shot.id}</span>
              <div className="h-1.5 w-3/4 rounded-full bg-white/10" />
              <span className="truncate text-[10px] text-slate-400">{shot.caption}</span>
            </div>
          ))}
        </div>

        {/* Continuous Spanning Narration Ribbon */}
        <div className="relative rounded-xl border border-amber-400/30 bg-slate-950/85 p-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-amber-200">
              {directed
                ? 'Custom Bridge: Spans Shots 02 → 04 Seamlessly'
                : 'Optional Narration Track (Ready to Span Cuts)'}
            </span>
            <span className="font-mono text-[10px] text-amber-300/80">
              {directed ? '11.4s · Warm Reflective' : 'Auto-Duck Enabled'}
            </span>
          </div>

          <div className="relative h-12 w-full overflow-hidden rounded-lg bg-slate-900/90">
            {/* Shot cut divider lines */}
            <div className="pointer-events-none absolute inset-0 grid grid-cols-4">
              <div className="border-r border-white/10" />
              <div className="border-r border-white/10" />
              <div className="border-r border-white/10" />
              <div />
            </div>

            {/* Animated golden ribbon spanning cols 2..4 */}
            <motion.div
              animate={{
                left: directed ? '25%' : '26%',
                width: directed ? '73%' : '32%',
                opacity: directed ? 1 : 0.55,
              }}
              transition={{ type: 'spring', stiffness: 120, damping: 18 }}
              className="absolute top-2 bottom-2 flex items-center overflow-hidden rounded-md border border-amber-300/70 bg-gradient-to-r from-amber-500/35 via-orange-400/45 to-amber-500/35 px-2.5"
            >
              <svg viewBox="0 0 240 28" className="h-6 w-full" preserveAspectRatio="none" aria-hidden>
                <path
                  d="M0 14 Q15 3 30 14 T60 14 T90 14 T120 14 T150 14 T180 14 T210 14 T240 14"
                  fill="none"
                  stroke="#fde68a"
                  strokeWidth="2"
                />
              </svg>
            </motion.div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
        <span>Cuts flow visually while narration carries context across shots.</span>
        <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
          Zero Cut Stutter
        </span>
      </div>
    </div>
  )
}

function MusicVisual({ mode }: { mode: ProductionVisualMode }) {
  const directed = mode === 'directed'
  return (
    <div className="relative flex h-full w-full flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-violet-500/25 bg-[#0C0818] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] sm:text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-violet-200">
          <Music className="h-3.5 w-3.5" />
          ORIGINAL SCORE · TENSION CURVE
        </span>
        <span className="text-violet-200/80">
          {directed ? 'SPARSE STRINGS → BRASS SWELL' : 'STEADY UNDERSCORE BED'}
        </span>
      </div>

      {/* Tension Curve SVG */}
      <div className="relative rounded-xl border border-white/10 bg-slate-950/85 p-3">
        <svg viewBox="0 0 360 120" className="h-32 w-full" aria-hidden>
          <defs>
            <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={directed ? '#a855f7' : '#6366f1'} stopOpacity="0.45" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Gridlines */}
          <line x1="0" y1="30" x2="360" y2="30" stroke="rgba(255,255,255,0.06)" />
          <line x1="0" y1="65" x2="360" y2="65" stroke="rgba(255,255,255,0.06)" />
          <line x1="0" y1="100" x2="360" y2="100" stroke="rgba(255,255,255,0.08)" />

          {/* Dialogue auto-ducking pocket */}
          <rect x="95" y="12" width="76" height="96" rx="6" fill="rgba(16,185,129,0.08)" stroke="rgba(16,185,129,0.28)" strokeDasharray="3 3" />
          <text x="133" y="25" textAnchor="middle" fill="#6ee7b7" fontSize="8" fontFamily="monospace">
            DIALOGUE DUCK
          </text>

          {/* Animated score arc */}
          <motion.path
            animate={{
              d: directed
                ? 'M 0 92 C 55 90, 95 88, 145 84 C 195 80, 230 42, 285 20 C 315 10, 338 24, 360 32 L 360 112 L 0 112 Z'
                : 'M 0 74 C 70 72, 130 78, 190 70 C 250 64, 305 68, 360 66 L 360 112 L 0 112 Z',
            }}
            transition={{ duration: 0.65 }}
            fill="url(#scoreFill)"
          />
          <motion.path
            animate={{
              d: directed
                ? 'M 0 92 C 55 90, 95 88, 145 84 C 195 80, 230 42, 285 20 C 315 10, 338 24, 360 32'
                : 'M 0 74 C 70 72, 130 78, 190 70 C 250 64, 305 68, 360 66',
            }}
            transition={{ duration: 0.65 }}
            fill="none"
            stroke={directed ? '#c084fc' : '#818cf8'}
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* Ignition peak marker */}
          <motion.g animate={{ opacity: directed ? 1 : 0.25 }} transition={{ duration: 0.4 }}>
            <circle cx="285" cy="20" r="5" fill="#f0abfc" />
            <text x="285" y="10" textAnchor="middle" fill="#f5d0fe" fontSize="8" fontFamily="monospace">
              BUSBAR IGNITION
            </text>
          </motion.g>
        </svg>
      </div>

      {/* Stem instrumentation chips */}
      <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
        {[
          { name: 'Strings', state: directed ? 'Sparse Ostinato' : 'Warm Pad' },
          { name: 'Low Brass', state: directed ? 'Swell @ 0:08' : 'Subtle Bed' },
          { name: 'Percussion', state: directed ? 'Pulse on Ignition' : 'Minimal' },
        ].map((stem) => (
          <div key={stem.name} className="rounded-lg border border-violet-400/20 bg-slate-950/75 px-2 py-1.5">
            <div className="font-semibold text-white">{stem.name}</div>
            <div className="text-[10px] text-violet-300">{stem.state}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ContinuityVisual({ mode }: { mode: ProductionVisualMode }) {
  const directed = mode === 'directed'
  return (
    <div className="relative flex h-full w-full flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-sky-500/25 bg-[#06101B] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] sm:text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 text-sky-200">
          <Lock className="h-3.5 w-3.5" />
          PRE-RENDERED LOCKS + JIT EVOLUTION
        </span>
        <span className="text-emerald-300">STOPLIGHT: ALL PLATES GREEN</span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Pre-rendered column */}
        <div className="rounded-xl border border-sky-400/25 bg-slate-950/80 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
              Pre-Rendered Locks
            </span>
            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[9px] text-sky-200">
              CONSTANT
            </span>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-900/90 px-2.5 py-2">
              <div>
                <div className="text-xs font-semibold text-white">Marcus · 1:1 Face Lock</div>
                <div className="text-[10px] text-slate-400">Zero identity drift across scenes</div>
              </div>
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-900/90 px-2.5 py-2">
              <div>
                <div className="text-xs font-semibold text-white">Copper Busbar Assembly</div>
                <div className="text-[10px] text-slate-400">Canonical geometry &amp; scale</div>
              </div>
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            </div>
          </div>
        </div>

        {/* JIT Evolving column */}
        <motion.div
          animate={{
            borderColor: directed ? 'rgba(56,189,248,0.65)' : 'rgba(255,255,255,0.12)',
          }}
          className="rounded-xl border bg-slate-950/80 p-3"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Just-In-Time (JIT) State
            </span>
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] text-amber-200">
              {directed ? 'UPDATED FOR SC.13' : 'EVOLVES BY SCENE'}
            </span>
          </div>
          <div className="space-y-2">
            <motion.div
              animate={{ scale: directed ? [1, 1.02, 1] : 1 }}
              transition={{ duration: 0.4 }}
              className={cn(
                'flex items-center justify-between rounded-lg border px-2.5 py-2 transition-colors',
                directed
                  ? 'border-amber-400/45 bg-amber-950/30'
                  : 'border-white/10 bg-slate-900/90'
              )}
            >
              <div>
                <div className="text-xs font-semibold text-white">
                  {directed ? 'Coveralls · Snow-Soaked Orange' : 'Coveralls · Clean Baseline'}
                </div>
                <div className="text-[10px] text-slate-400">
                  {directed ? 'Scene-scoped wardrobe override' : 'Default character wardrobe'}
                </div>
              </div>
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            </motion.div>

            <motion.div
              animate={{ scale: directed ? [1, 1.02, 1] : 1 }}
              transition={{ duration: 0.4, delay: 0.08 }}
              className={cn(
                'flex items-center justify-between rounded-lg border px-2.5 py-2 transition-colors',
                directed
                  ? 'border-amber-400/45 bg-amber-950/30'
                  : 'border-white/10 bg-slate-900/90'
              )}
            >
              <div>
                <div className="text-xs font-semibold text-white">
                  {directed ? 'Vault Plate · Post-Arc Scorch' : 'Vault Plate · Pre-Arc Intact'}
                </div>
                <div className="text-[10px] text-slate-400">
                  {directed ? 'Carries damage forward from Sc.11' : 'No damage state applied yet'}
                </div>
              </div>
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            </motion.div>
          </div>
        </motion.div>
      </div>

      <div className="text-[11px] text-slate-300">
        Never waste renders pre-building states that change mid-story—generate evolving props &amp; sets <strong className="text-sky-200">Just-In-Time</strong>.
      </div>
    </div>
  )
}

function StillsVisual({ mode }: { mode: ProductionVisualMode }) {
  const directed = mode === 'directed'
  return (
    <div className="relative flex h-full w-full flex-col justify-between gap-3 overflow-hidden rounded-2xl border border-fuchsia-500/25 bg-[#120718] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] sm:text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-fuchsia-400/35 bg-fuchsia-500/15 px-2 py-0.5 text-fuchsia-200">
          <Sparkles className="h-3.5 w-3.5" />
          4K ACTION KEYFRAME STAGE
        </span>
        <span className="text-fuchsia-200/80">3840 × 2160 · ANAMORPHIC</span>
      </div>

      {/* Stylized 4K Action Frame */}
      <div className="relative mx-auto aspect-[16/8.6] w-full max-w-[540px] overflow-hidden rounded-xl border border-fuchsia-400/30 bg-slate-950">
        <motion.div
          animate={{
            background: directed
              ? 'radial-gradient(circle at 50% 18%, rgba(192,132,252,0.55), rgba(56,189,248,0.16) 45%, rgba(2,6,23,0.96) 78%)'
              : 'radial-gradient(circle at 50% 42%, rgba(99,102,241,0.32), rgba(15,23,42,0.96) 72%)',
          }}
          transition={{ duration: 0.6 }}
          className="absolute inset-0"
        />

        <svg viewBox="0 0 400 200" className="relative h-full w-full" aria-hidden>
          {/* Overhead busbars */}
          <line x1="40" y1="26" x2="360" y2="26" stroke={directed ? '#e879f9' : '#64748b'} strokeWidth={directed ? 3 : 2} />
          <line x1="60" y1="36" x2="340" y2="36" stroke={directed ? '#c084fc' : '#475569'} strokeWidth="1.5" />

          {/* Horizon shifts lower when directed for low-angle scale */}
          <motion.line
            x1="0"
            x2="400"
            animate={{ y1: directed ? 156 : 126, y2: directed ? 156 : 126 }}
            transition={{ duration: 0.55 }}
            stroke="rgba(148,163,184,0.28)"
            strokeWidth="1"
          />

          {/* Wet concrete violet reflection */}
          <motion.ellipse
            cx="200"
            cy="176"
            rx="135"
            ry="14"
            fill="rgba(192,132,252,0.32)"
            animate={{ opacity: directed ? 0.95 : 0.12 }}
            transition={{ duration: 0.5 }}
          />

          {/* 3 character silhouettes + upward gaze vectors */}
          {[122, 200, 278].map((x) => (
            <g key={x}>
              <circle cx={x} cy="112" r="10" fill="rgba(226,232,240,0.24)" stroke="#e2e8f0" strokeWidth="1.2" />
              <path d={`M${x - 16} 162 C${x - 14} 130 ${x + 14} 130 ${x + 16} 162 Z`} fill="rgba(148,163,184,0.2)" />
              <motion.line
                x1={x}
                y1="104"
                x2="200"
                y2="34"
                stroke="#f0abfc"
                strokeWidth="1.2"
                strokeDasharray="4 4"
                animate={{ opacity: directed ? 0.85 : 0 }}
                transition={{ duration: 0.45 }}
              />
            </g>
          ))}
        </svg>

        {/* Subtle 4K sheen scanline */}
        <motion.div
          animate={{ x: ['-100%', '220%'] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: 'linear' }}
          className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-fuchsia-300/15 to-transparent skew-x-[-18deg]"
        />
      </div>

      {/* Dual output badges */}
      <div className="grid grid-cols-2 gap-2 text-center text-[11px]">
        <div className="rounded-lg border border-fuchsia-400/30 bg-fuchsia-500/10 px-2.5 py-1.5 font-semibold text-fuchsia-100">
          Output A · Ship as 4K Cinema Master
        </div>
        <div className="rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1.5 font-semibold text-cyan-100">
          Output B · Lock as Exact Motion Pre-Vis
        </div>
      </div>
    </div>
  )
}

function ClipsVisual({ mode }: { mode: ProductionVisualMode }) {
  const directed = mode === 'directed'
  return (
    <div className="relative flex h-full w-full flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-indigo-500/25 bg-[#070A1B] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] sm:text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-indigo-400/35 bg-indigo-500/15 px-2 py-0.5 text-indigo-200">
          <Film className="h-3.5 w-3.5" />
          {directed ? 'CLIP DIRECTOR · UPSCALED TO 4K' : 'DRAFT FAST · 360p / 720p LOCK'}
        </span>
        <span className="text-indigo-200/80">
          {directed ? 'IN-PLACE FIX APPLIED · 4K HERO TAKE' : 'FAST LOW-CREDIT MOTION PASS'}
        </span>
      </div>

      {/* Motion Sequence Strip */}
      <div className="relative rounded-xl border border-white/10 bg-slate-950/85 p-3">
        <div className="grid grid-cols-4 gap-2">
          {['00:00 Keyframe', '00:02 Dolly In', '00:05 Arc Flicker', '00:08 Clean Tail'].map((frame, i) => (
            <motion.div
              key={frame}
              animate={{
                borderColor: directed ? 'rgba(129,140,248,0.6)' : 'rgba(255,255,255,0.1)',
                y: directed && i > 0 ? -2 : 0,
              }}
              transition={{ duration: 0.4, delay: i * 0.06 }}
              className="relative flex aspect-[16/10] flex-col justify-between overflow-hidden rounded-lg border bg-gradient-to-br from-indigo-950/60 via-slate-900 to-slate-950 p-2"
            >
              <span className="font-mono text-[9px] text-indigo-300">{frame.split(' ')[0]}</span>
              <div className="mx-auto h-4 w-4 rounded-full border border-indigo-400/50 bg-indigo-500/20" />
              <span className="truncate text-[9px] font-medium text-slate-300">
                {frame.split(' ').slice(1).join(' ')}
              </span>
            </motion.div>
          ))}
        </div>

        {/* Animated Playhead */}
        <motion.div
          animate={{ left: ['4%', '94%'] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}
          className="pointer-events-none absolute top-2 bottom-2 w-0.5 bg-cyan-400 shadow-[0_0_10px_#22d3ee]"
        />
      </div>

      {/* Roll-up hierarchy */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-400/20 bg-slate-950/75 px-3 py-2 text-[11px]">
        <span className="font-semibold text-white">Draft → Direct → Master:</span>
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-indigo-200">
          <span className="rounded bg-indigo-500/20 px-2 py-0.5">DRAFT 360p/720p</span>
          <span>→</span>
          <span className="rounded bg-cyan-500/20 px-2 py-0.5 text-cyan-200">CLIP DIRECTOR</span>
          <span>→</span>
          <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-200">4K UPSCALE</span>
        </div>
      </div>
    </div>
  )
}

function FlowDirectorVisual({ mode }: { mode: ProductionVisualMode }) {
  const directed = mode === 'directed'
  const score = directed ? 98 : 86
  const checks = [
    { label: 'Face & Wardrobe Continuity', status: 'pass', note: '1:1 lock verified across shots 1–6' },
    {
      label: 'Shot 04 Eye-Line & Framing',
      status: directed ? 'pass' : 'warn',
      note: directed ? 'Framing tightened & eye-line aligned (Applied ✓)' : 'Actionable fix: tighten 12% to match Shot 03 gaze',
    },
    {
      label: 'Shot 02 Tail Drift (0-Credit Mixer Fix)',
      status: directed ? 'pass' : 'warn',
      note: directed
        ? 'Trimmed -0.4s tail in Mixer at 0 credits · 1-Click Undo ready'
        : '0-credit Mixer trim available — no shot re-render required',
    },
  ]

  return (
    <div className="relative flex h-full w-full flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-teal-500/25 bg-[#051314] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] sm:text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-teal-400/35 bg-teal-500/15 px-2 py-0.5 text-teal-200">
          <Eye className="h-3.5 w-3.5" />
          FLOWDIRECTOR · AI EXPERT REVIEW
        </span>
        <span className="text-teal-200/80">STILLS · CLIPS · FULL SCENE</span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-center">
        {/* Radial Score Gauge */}
        <div className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-slate-950/80 p-3 sm:col-span-4">
          <div className="relative flex h-24 w-24 items-center justify-center">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
              <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(148,163,184,0.16)" strokeWidth="8" />
              <motion.circle
                cx="50"
                cy="50"
                r="40"
                fill="none"
                stroke={directed ? '#2dd4bf' : '#fbbf24'}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={251.2}
                animate={{ strokeDashoffset: 251.2 - (251.2 * score) / 100 }}
                transition={{ duration: 0.65 }}
              />
            </svg>
            <div className="absolute text-center">
              <div className="text-2xl font-bold text-white">{score}</div>
              <div className="font-mono text-[9px] uppercase text-teal-300">READY</div>
            </div>
          </div>
          <span className="mt-1 text-[10px] font-semibold text-slate-300">
            {directed ? 'Cinema Approved' : '1 Actionable Fix'}
          </span>
        </div>

        {/* Actionable Critique List */}
        <div className="space-y-2 sm:col-span-8">
          {checks.map((item) => (
            <div
              key={item.label}
              className={cn(
                'rounded-xl border px-3 py-2 transition-colors',
                item.status === 'pass'
                  ? 'border-teal-400/25 bg-slate-950/80'
                  : 'border-amber-400/45 bg-amber-950/25'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">{item.label}</span>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 font-mono text-[9px] font-bold uppercase',
                    item.status === 'pass'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-200'
                  )}
                >
                  {item.status === 'pass' ? 'Verified' : '1-Click Fix'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-300">{item.note}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <Wand2 className="h-3.5 w-3.5 text-teal-300" />
          Catches visual tells before you ever hit render.
        </span>
      </div>
    </div>
  )
}

function MixerVisual({ mode }: { mode: ProductionVisualMode }) {
  const directed = mode === 'directed'
  const tracks = [
    { name: 'Video Clips', color: 'from-indigo-500/70 to-cyan-500/70', left: directed ? '8%' : '3%', width: directed ? '86%' : '91%' },
    { name: 'Dialogue', color: 'from-emerald-500/70 to-teal-500/70', left: '14%', width: '48%' },
    { name: 'Narration', color: 'from-amber-400/80 to-orange-400/80', left: '26%', width: directed ? '58%' : '52%' },
    { name: 'SFX Stems', color: 'from-sky-500/70 to-blue-500/70', left: '6%', width: '74%' },
    { name: 'Score', color: 'from-violet-500/70 to-fuchsia-500/70', left: '2%', width: directed ? '96%' : '82%' },
  ]

  return (
    <div className="relative flex h-full w-full flex-col justify-between gap-3 overflow-hidden rounded-2xl border border-rose-500/25 bg-[#13080F] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] sm:text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-400/35 bg-rose-500/15 px-2 py-0.5 text-rose-200">
          <Sliders className="h-3.5 w-3.5" />
          SCENE MIXER · FULL EDIT CONTROL
        </span>
        <span className="text-rose-200/80">
          {directed ? 'SHOT 2 -0.5S · NARRATION +2 dB' : 'PRE-SYNCED MULTI-TRACK CUT'}
        </span>
      </div>

      {/* Multi-Track NLE Timeline */}
      <div className="relative space-y-2 rounded-xl border border-white/10 bg-slate-950/90 p-3">
        {tracks.map((t) => (
          <div key={t.name} className="grid grid-cols-12 items-center gap-2">
            <span className="col-span-3 truncate font-mono text-[10px] text-slate-300">{t.name}</span>
            <div className="relative col-span-9 h-6 rounded bg-slate-900/90">
              <motion.div
                animate={{ left: t.left, width: t.width }}
                transition={{ type: 'spring', stiffness: 120, damping: 18 }}
                className={cn(
                  'absolute top-0.5 bottom-0.5 rounded bg-gradient-to-r px-2 flex items-center',
                  t.color
                )}
              >
                <div className="h-0.5 w-full rounded bg-white/40" />
              </motion.div>
            </div>
          </div>
        ))}

        {/* Sweeping playhead */}
        <motion.div
          animate={{ left: ['28%', '92%'] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: 'linear' }}
          className="pointer-events-none absolute top-2 bottom-2 w-0.5 bg-rose-400 shadow-[0_0_8px_#fb7185]"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
        <span>Trim clips, slip dialogue, automate gain, and crossfade music tails.</span>
        <span className="font-mono text-[10px] font-bold text-rose-200">BROADCAST -14 LUFS</span>
      </div>
    </div>
  )
}

function StreamsVisual({ mode }: { mode: ProductionVisualMode }) {
  const directed = mode === 'directed'
  const streams = [
    { code: 'EN', name: 'English (Master)', active: true },
    { code: 'ES', name: 'Español', active: directed },
    { code: 'JA', name: '日本語', active: directed },
    { code: 'PT', name: 'Português', active: directed },
    { code: 'FR', name: 'Français', active: false },
    { code: '+65', name: 'Global Catalog', active: directed },
  ]

  return (
    <div className="relative flex h-full w-full flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-blue-500/25 bg-[#060D1D] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] sm:text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-400/35 bg-blue-500/15 px-2 py-0.5 text-blue-200">
          <Globe className="h-3.5 w-3.5" />
          MULTI-LANGUAGE STREAMS HUB
        </span>
        <span className="text-emerald-300">
          {directed ? '4 STREAMS LIVE & IN PHASE' : '1 MASTER STREAM LOCKED'}
        </span>
      </div>

      {/* Locked Master Video + SFX + Score Bar */}
      <div className="rounded-xl border border-blue-400/30 bg-slate-950/85 p-3">
        <div className="flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-blue-300" />
            Locked Visual Cut + Original SFX + Score
          </span>
          <span className="font-mono text-[10px] text-blue-300">100% SHARED</span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div className="h-full w-full bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400" />
        </div>
      </div>

      {/* Synchronized Language Stream Grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {streams.map((s) => (
          <motion.div
            key={s.code}
            animate={{
              borderColor: s.active ? 'rgba(56,189,248,0.55)' : 'rgba(255,255,255,0.1)',
              opacity: s.active ? 1 : 0.55,
            }}
            className="flex items-center justify-between rounded-lg border bg-slate-950/85 px-2.5 py-2"
          >
            <div className="min-w-0">
              <div className="font-mono text-xs font-bold text-white">{s.code}</div>
              <div className="truncate text-[10px] text-slate-400">{s.name}</div>
            </div>
            <span
              className={cn(
                'h-2 w-2 shrink-0 rounded-full',
                s.active ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-slate-600'
              )}
            />
          </motion.div>
        ))}
      </div>
    </div>
  )
}

export function SceneProductionLineVisual({ stationId, mode }: StationVisualProps) {
  switch (stationId) {
    case 'direction':
      return <DirectionVisual mode={mode} />
    case 'audio':
      return <AudioVisual mode={mode} />
    case 'narration':
      return <NarrationVisual mode={mode} />
    case 'music':
      return <MusicVisual mode={mode} />
    case 'continuity':
      return <ContinuityVisual mode={mode} />
    case 'stills':
      return <StillsVisual mode={mode} />
    case 'clips':
      return <ClipsVisual mode={mode} />
    case 'flowdirector':
      return <FlowDirectorVisual mode={mode} />
    case 'mixer':
      return <MixerVisual mode={mode} />
    case 'streams':
      return <StreamsVisual mode={mode} />
  }
}

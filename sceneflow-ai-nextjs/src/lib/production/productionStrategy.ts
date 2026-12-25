/**
 * Unified Creator Production Strategy & Live Studio Shot Model
 *
 * Single source of truth connecting:
 *  - Series Bible & Episode Initialization (`series.metadata.productionStrategy`)
 *  - Blueprint Ideation & Cost Estimator (`project.metadata.productionStrategy`)
 *  - Script Generation V2 (`live_studio` uncapped shots + filming direction)
 *  - Segment Derivation, Resize & Timeline (`isUncappedDurationSegment`)
 *  - Autonomous Production Agent (`shotWaveScheduler`, `runProductionAgent`, worker)
 *  - Broadcast Mixer, FlowDirector QA & Cloud Run FFmpeg Renderer
 *  - Built-In Desktop Camera & Teleprompter Studio (`DesktopCameraStudioModal`)
 */

export type ProductionStrategyPresetId =
  | 'full_motion'
  | 'smart_4k_express'
  | 'ai_hybrid'
  | 'live_studio_hybrid'

export type ShotCaptureMode = 'live_studio' | 'ai_still' | 'ai_motion'

export type LiveCaptureMethod = 'camera' | 'screen' | 'screen_pip'

export interface LiveShotDirection {
  /** Practical camera setup & framing for the creator (e.g. "Eye-level MCU, 50mm equiv., rule-of-thirds left"). */
  cameraSetup?: string
  /** Practical desk/studio lighting guidance (e.g. "Soft key 45° camera-left, warm rim light, clean backdrop"). */
  lightingSetup?: string
  /** Microphone & vocal delivery cue (e.g. "Cardioid desk mic, conversational energy, 1s breath hold at end"). */
  audioNotes?: string
  /** Eyeline, posture, gesture, or pacing cue (e.g. "Direct eye contact into lens; emphasize key number"). */
  performanceNotes?: string
  /** Recommended uncut filming duration in seconds (no 15s cap — e.g. 20–180s+). */
  targetDurationSec?: number
  /** Suggested capture source in the Desktop Camera Studio. */
  recommendedCapture?: LiveCaptureMethod
}

export interface ProductionStrategyProfile {
  presetId: ProductionStrategyPresetId
  /** Percentage of runtime filmed live by creator (0..100). */
  livePct: number
  /** Percentage of runtime rendered as Smart 4K editorial stills + Ken Burns (0..100). */
  expressPct: number
  /** Percentage of runtime rendered as AI full-motion clips (0..100). */
  motionPct: number
  /** Optional creator studio setup hint carried into script live-shot directions. */
  liveStudioNotes?: string
  /** Whether the optional built-in Desktop Camera & Teleprompter Studio is highlighted for this production. */
  enableDesktopCameraStudio?: boolean
}

export interface ProductionStrategyPresetMeta {
  id: ProductionStrategyPresetId
  label: string
  shortLabel: string
  badge: string
  description: string
  livePct: number
  expressPct: number
  motionPct: number
}

export const PRODUCTION_STRATEGY_PRESETS: Record<
  ProductionStrategyPresetId,
  ProductionStrategyPresetMeta
> = {
  full_motion: {
    id: 'full_motion',
    label: 'Full-Motion AI Cinema',
    shortLabel: 'Full Motion',
    badge: '100% AI Motion',
    description: 'Every shot directed as continuous AI motion video (up to 15s per clip).',
    livePct: 0,
    expressPct: 0,
    motionPct: 100,
  },
  smart_4k_express: {
    id: 'smart_4k_express',
    label: 'Smart 4K Express (Stills + Audio)',
    shortLabel: 'Smart 4K Express',
    badge: '100% 4K Stills',
    description: 'High-impact 4K editorial stills with Ken Burns motion, multi-voice dialogue & score.',
    livePct: 0,
    expressPct: 100,
    motionPct: 0,
  },
  ai_hybrid: {
    id: 'ai_hybrid',
    label: 'AI Hybrid (Stills + Hero Motion)',
    shortLabel: 'AI Hybrid',
    badge: '80% Stills · 20% Motion',
    description: 'Smart 4K stills for exposition combined with AI motion clips on hero turns.',
    livePct: 0,
    expressPct: 80,
    motionPct: 20,
  },
  live_studio_hybrid: {
    id: 'live_studio_hybrid',
    label: 'Live Studio Hybrid (Camera A-Roll + AI)',
    shortLabel: 'Live + AI Hybrid',
    badge: 'Live A-Roll · No 15s Cap',
    description:
      'Combine uncut live studio/desktop camera recordings (dialogue, camera & lighting direction, no 15s cap) with SceneFlow 4K stills and selective AI motion B-roll.',
    livePct: 50,
    expressPct: 35,
    motionPct: 15,
  },
}

export const PRODUCTION_STRATEGY_PRESET_LIST: readonly ProductionStrategyPresetMeta[] = [
  PRODUCTION_STRATEGY_PRESETS.live_studio_hybrid,
  PRODUCTION_STRATEGY_PRESETS.smart_4k_express,
  PRODUCTION_STRATEGY_PRESETS.ai_hybrid,
  PRODUCTION_STRATEGY_PRESETS.full_motion,
]

export function isValidProductionStrategyPresetId(
  value: unknown
): value is ProductionStrategyPresetId {
  return (
    value === 'full_motion' ||
    value === 'smart_4k_express' ||
    value === 'ai_hybrid' ||
    value === 'live_studio_hybrid'
  )
}

export function isValidShotCaptureMode(value: unknown): value is ShotCaptureMode {
  return value === 'live_studio' || value === 'ai_still' || value === 'ai_motion'
}

export function normalizeStrategyMix(
  livePct: number,
  expressPct: number,
  motionPct: number
): { livePct: number; expressPct: number; motionPct: number } {
  const safeLive = Math.max(0, Math.min(100, Math.round(Number.isFinite(livePct) ? livePct : 0)))
  const safeMotion = Math.max(
    0,
    Math.min(100 - safeLive, Math.round(Number.isFinite(motionPct) ? motionPct : 0))
  )
  const safeExpress = Math.max(0, 100 - safeLive - safeMotion)
  return { livePct: safeLive, expressPct: safeExpress, motionPct: safeMotion }
}

export function createProductionStrategyProfile(
  presetId: ProductionStrategyPresetId,
  overrides?: Partial<
    Pick<
      ProductionStrategyProfile,
      'livePct' | 'expressPct' | 'motionPct' | 'liveStudioNotes' | 'enableDesktopCameraStudio'
    >
  >
): ProductionStrategyProfile {
  const preset = PRODUCTION_STRATEGY_PRESETS[presetId] ?? PRODUCTION_STRATEGY_PRESETS.full_motion
  const mix = normalizeStrategyMix(
    overrides?.livePct ?? preset.livePct,
    overrides?.expressPct ?? preset.expressPct,
    overrides?.motionPct ?? preset.motionPct
  )
  return {
    presetId: preset.id,
    ...mix,
    ...(overrides?.liveStudioNotes?.trim()
      ? { liveStudioNotes: overrides.liveStudioNotes.trim() }
      : {}),
    ...(overrides?.enableDesktopCameraStudio !== undefined
      ? { enableDesktopCameraStudio: Boolean(overrides.enableDesktopCameraStudio) }
      : mix.livePct > 0
        ? { enableDesktopCameraStudio: true }
        : {}),
  }
}

export function normalizeProductionStrategy(
  raw: unknown
): ProductionStrategyProfile | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const presetId: ProductionStrategyPresetId = isValidProductionStrategyPresetId(obj.presetId)
    ? obj.presetId
    : Number(obj.livePct ?? 0) > 0
      ? 'live_studio_hybrid'
      : Number(obj.motionPct ?? 100) === 0
        ? 'smart_4k_express'
        : Number(obj.expressPct ?? 0) > 0
          ? 'ai_hybrid'
          : 'full_motion'
  const preset = PRODUCTION_STRATEGY_PRESETS[presetId]
  const rawLive = typeof obj.livePct === 'number' ? obj.livePct : preset.livePct
  const rawExpress = typeof obj.expressPct === 'number' ? obj.expressPct : preset.expressPct
  const rawMotion = typeof obj.motionPct === 'number' ? obj.motionPct : preset.motionPct
  const mix = normalizeStrategyMix(rawLive, rawExpress, rawMotion)
  const notes = typeof obj.liveStudioNotes === 'string' ? obj.liveStudioNotes.trim() : ''
  const enableCam =
    typeof obj.enableDesktopCameraStudio === 'boolean'
      ? obj.enableDesktopCameraStudio
      : mix.livePct > 0
        ? true
        : undefined
  return {
    presetId,
    ...mix,
    ...(notes ? { liveStudioNotes: notes } : {}),
    ...(enableCam !== undefined ? { enableDesktopCameraStudio: enableCam } : {}),
  }
}

/**
 * Resolve a project's or series's production strategy from metadata.
 * Returns null when no explicit strategy was stored (preserving legacy defaults).
 */
export function resolveProductionStrategyFromMetadata(
  metadata: Record<string, unknown> | null | undefined
): ProductionStrategyProfile | null {
  if (!metadata || typeof metadata !== 'object') return null
  const direct = normalizeProductionStrategy(metadata.productionStrategy)
  if (direct) return direct

  // Fallback: check creditsBudgetParams.liveStudioShare when set in Blueprint Estimator
  const budgetParams = metadata.creditsBudgetParams as Record<string, unknown> | undefined
  if (budgetParams && typeof budgetParams === 'object') {
    const liveShare = Number(budgetParams.liveStudioShare ?? 0)
    if (Number.isFinite(liveShare) && liveShare > 0) {
      const livePct = Math.round(Math.min(0.95, Math.max(0, liveShare)) * 100)
      const videoShare = Number(budgetParams.hybridVideoShare ?? 0.25)
      const motionPct = Math.round((100 - livePct) * Math.min(1, Math.max(0, videoShare)))
      return createProductionStrategyProfile('live_studio_hybrid', {
        livePct,
        motionPct,
        expressPct: Math.max(0, 100 - livePct - motionPct),
      })
    }
  }

  return null
}

/**
 * Recognize deliveryFormat hints that represent live-action creator/subject footage.
 */
export function isLiveStudioDeliveryFormat(hint?: string | null): boolean {
  if (!hint || typeof hint !== 'string') return false
  const n = hint.trim().toLowerCase()
  return (
    n === 'live_studio' ||
    n === 'live_subject_intro' ||
    n === 'live_camera' ||
    n === 'live_a_roll' ||
    n === 'live_action'
  )
}

/** True when a SceneBeat is authored for live studio / desktop camera filming (no 15s cap). */
export function isLiveStudioBeat(
  beat:
    | {
        captureMode?: string | null
        deliveryFormatHint?: string | null
        liveDirection?: LiveShotDirection | null
      }
    | null
    | undefined
): boolean {
  if (!beat) return false
  if (beat.captureMode === 'live_studio') return true
  if (isLiveStudioDeliveryFormat(beat.deliveryFormatHint)) return true
  return false
}

/** True when a SceneSegment is authored or uploaded as live studio footage. */
export function isLiveStudioSegment(
  seg:
    | {
        captureMode?: string | null
        deliveryFormatHint?: string | null
        isUserUpload?: boolean
      }
    | null
    | undefined
): boolean {
  if (!seg) return false
  if (seg.captureMode === 'live_studio') return true
  if (isLiveStudioDeliveryFormat(seg.deliveryFormatHint)) return true
  return false
}

/**
 * True when a segment is EXEMPT from the 15-second AI video generation ceiling
 * (live studio shots, user-uploaded videos, or still images).
 */
export function isUncappedDurationSegment(
  seg:
    | {
        captureMode?: string | null
        deliveryFormatHint?: string | null
        isUserUpload?: boolean
        assetType?: string | null
      }
    | null
    | undefined
): boolean {
  if (!seg) return false
  if (seg.isUserUpload === true) return true
  if (isLiveStudioSegment(seg)) return true
  if (seg.assetType === 'image') return true
  return false
}

/** Sanitize an LLM-emitted LiveShotDirection object into clean, bounded fields. */
export function normalizeLiveShotDirection(raw: unknown): LiveShotDirection | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const o = raw as Record<string, unknown>
  const str = (v: unknown, max = 360): string | undefined => {
    if (typeof v !== 'string') return undefined
    const t = v.replace(/\s+/g, ' ').trim()
    return t ? t.slice(0, max) : undefined
  }
  const cameraSetup = str(o.cameraSetup ?? o.camera_setup ?? o.camera)
  const lightingSetup = str(o.lightingSetup ?? o.lighting_setup ?? o.lighting)
  const audioNotes = str(o.audioNotes ?? o.audio_notes ?? o.audio)
  const performanceNotes = str(o.performanceNotes ?? o.performance_notes ?? o.performance)
  const rawDur = Number(o.targetDurationSec ?? o.target_duration_sec ?? o.durationSeconds)
  const targetDurationSec =
    Number.isFinite(rawDur) && rawDur >= 5 && rawDur <= 1800 ? Math.round(rawDur) : undefined
  const rawRec = String(o.recommendedCapture ?? o.recommended_capture ?? '').trim().toLowerCase()
  const recommendedCapture: LiveCaptureMethod | undefined =
    rawRec === 'camera' || rawRec === 'desktop_camera'
      ? 'camera'
      : rawRec === 'screen' || rawRec === 'desktop_screen'
        ? 'screen'
        : rawRec === 'screen_pip' || rawRec === 'desktop_pip' || rawRec === 'pip'
          ? 'screen_pip'
          : undefined

  if (
    !cameraSetup &&
    !lightingSetup &&
    !audioNotes &&
    !performanceNotes &&
    targetDurationSec === undefined &&
    !recommendedCapture
  ) {
    return undefined
  }
  return {
    ...(cameraSetup ? { cameraSetup } : {}),
    ...(lightingSetup ? { lightingSetup } : {}),
    ...(audioNotes ? { audioNotes } : {}),
    ...(performanceNotes ? { performanceNotes } : {}),
    ...(targetDurationSec !== undefined ? { targetDurationSec } : {}),
    ...(recommendedCapture ? { recommendedCapture } : {}),
  }
}

/**
 * Build prompt instructions for Blueprint Treatment & Script Generation V2 when
 * a Creator selects a Hybrid or Express production strategy.
 */
export function buildProductionStrategyPromptBlock(
  strategy: ProductionStrategyProfile | null | undefined
): string {
  if (!strategy) return ''

  if (strategy.livePct > 0) {
    const notesLine = strategy.liveStudioNotes
      ? `\n• Creator's Live Studio Setup: ${strategy.liveStudioNotes}`
      : ''
    return `PRODUCTION STRATEGY — HYBRID LIVE STUDIO + SCENEFLOW AI (MANDATORY):
Target visual mix across this production:
• ~${strategy.livePct}% LIVE STUDIO A-ROLL ("captureMode": "live_studio") — filmed directly by the creator on their studio or desktop camera (or screen + webcam).
• ~${strategy.expressPct}% SMART 4K EXPRESS STILLS ("captureMode": "ai_still") — SceneFlow-generated 4K illustrations, diagrams, archival plates, or editorial B-roll with Ken Burns camera motion.
• ~${strategy.motionPct}% AI FULL-MOTION CLIPS ("captureMode": "ai_motion") — SceneFlow-generated motion video (up to 15s) reserved for dramatic visual reveals, reenactments, or hero transitions.${notesLine}

CRITICAL RULES FOR "live_studio" BEATS (NO 15-SECOND CAP):
• Live Studio beats are filmed directly by the creator — they are NOT bound by the 15-second / 14–22 word AI clip limit!
• Write natural, complete, uncut presenter/host dialogue in "line" (typically 25–180 seconds, ~60–350 words per continuous on-camera beat) formatted cleanly for a desktop teleprompter. Do NOT artificially chop a continuous live host speech into 15-second micro-beats unless cutting away to an AI B-roll ("ai_still" or "ai_motion") shot.
• Every "live_studio" beat MUST include:
  - "captureMode": "live_studio"
  - "liveDirection": {
      "cameraSetup": "Practical framing & lens angle for the creator's camera (e.g., Eye-level medium close-up, 35–50mm equiv., subject slightly off-center)",
      "lightingSetup": "Actionable studio/desk lighting guidance (e.g., Soft key light 45° camera-left, subtle warm rim light, uncluttered dark backdrop)",
      "audioNotes": "Mic & delivery cue (e.g., Desk cardioid or lavalier mic, warm steady pace, 1-second silence buffer before & after line)",
      "performanceNotes": "Eyeline, posture, gesture, and emphasis cues for on-camera delivery",
      "targetDurationSec": <estimated natural filming duration in seconds, e.g. 45>,
      "recommendedCapture": "camera" | "screen" | "screen_pip"
    }
• For cutaways, illustrations, visual metaphors, and reenactments, emit "captureMode": "ai_still" (when Express 4K stills fit best) or "captureMode": "ai_motion" (for hero motion shots — keep AI motion beats crisp and within the 15s cap).
• Interleave "live_studio" A-roll beats with "ai_still" / "ai_motion" B-roll beats so the episode reads like a polished broadcast showrunner script ready for both live filming and automated AI generation.`
  }

  if (strategy.presetId === 'smart_4k_express' || (strategy.expressPct >= 80 && strategy.motionPct <= 20)) {
    return `PRODUCTION STRATEGY — ${strategy.motionPct === 0 ? 'SMART 4K EXPRESS (STILLS + AUDIO)' : `AI HYBRID (${strategy.expressPct}% 4K STILLS / ${strategy.motionPct}% HERO MOTION)`}:
• Set "captureMode": "ai_still" on editorial illustration, documentary, and exposition beats designed for crisp 4K still keyframes with Ken Burns camera motion.
• ${strategy.motionPct > 0 ? `Reserve "captureMode": "ai_motion" (~${strategy.motionPct}% of beats) for signature visual turns, action peaks, and cinematic transitions (up to 15s each).` : 'Design every beat to shine as a composed 4K cinematic still frame with strong visual storytelling.'}`
  }

  return ''
}

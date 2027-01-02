/**
 * Hybrid Omni 1.2 Flash + Kling 4.5 Action / Creative Shot directives, schema helpers,
 * choreography templates, and Audience Resonance audit rules.
 *
 * Strictly client-safe (no server-only imports).
 */

export type BeatProductionLane = 'standard_omni' | 'kling_action' | 'kling_creative'

export type BeatKlingReason = 'kinetic_action' | 'policy_creative' | 'long_action_oner'

export const KLING_ACTION_DEFAULT_DURATION_SEC = 30
export const KLING_CREATIVE_DEFAULT_DURATION_SEC = 10
export const KLING_45_MIN_DURATION_SEC = 3
export const KLING_45_MAX_DURATION_SEC = 45
export const KLING_45_DURATION_PRESETS = [5, 10, 15, 20, 30, 45] as const
export const KLING_ACTION_DURATION_PRESETS = [15, 20, 30, 45] as const

export const KLING_V45_SEPARATE_SCORE_AUDIO_GUARDRAIL =
  'Diegetic SFX, foley, and ambient sound only; no background music and no musical score.'

const KLING_POLICY_COMBAT_RE =
  /\b(gunfire|firefight|gunshot|shoot(?:s|ing)?\s+(?:at|him|her|them)|stab(?:s|bing)?|slash(?:es|ing)?|punch(?:es|ing)?|kick(?:s|ing)?|brawl|hand[- ]to[- ]hand|combat|sword\s*fight|duel|blood(?:y|ied)?|wound(?:s|ed)?|bleed(?:s|ing)?|chok(?:e|es|ing)|strangl\w*|assault|ambush|explod(?:e|es|ing)|explosion|grenade|rifle|pistol|shotgun|blade\s+(?:swings?|strikes?|slashes?)|weapon\s+aimed|impact\s+blow|slam(?:s|ming)?\s+(?:him|her|them|into))\b/i

const KLING_KINETIC_SETPIECE_RE =
  /\b(chase|chasing|pursuit|parkour|rooftop\s+leap|car\s+chase|high[- ]speed|motorcycle\s+chase|stunt|escape\s+sequence|sprinting\s+through|dodge(?:s|ing)?\s+(?:bullets|debris|traffic)|crashes?\s+through|tumbles?\s+down|continuous\s+action|action\s+oner|multi[- ]stage\s+action|choreographed\s+fight|skid(?:s|ding)?|power[- ]?drift|exploding\s+corridor)\b/i

export function isKlingProductionLane(lane?: string | null): lane is 'kling_action' | 'kling_creative' {
  return lane === 'kling_action' || lane === 'kling_creative'
}

export function parseBeatProductionLane(value: unknown): BeatProductionLane | undefined {
  if (value === 'standard_omni' || value === 'kling_action' || value === 'kling_creative') {
    return value
  }
  return undefined
}

export function parseBeatKlingReason(value: unknown): BeatKlingReason | undefined {
  if (
    value === 'kinetic_action' ||
    value === 'policy_creative' ||
    value === 'long_action_oner'
  ) {
    return value
  }
  return undefined
}

export function clampKling45Duration(
  seconds?: number | null,
  fallback: number = KLING_ACTION_DEFAULT_DURATION_SEC
): number {
  const raw =
    typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
      ? Math.round(seconds)
      : fallback
  return Math.min(KLING_45_MAX_DURATION_SEC, Math.max(KLING_45_MIN_DURATION_SEC, raw))
}

export interface BeatKlingRecommendation {
  lane: BeatProductionLane
  reason?: BeatKlingReason
  suggestedDurationSeconds: number
  summary: string
}

/**
 * Heuristic classifier recommending whether a beat should stay on Standard Omni 1.2 Flash
 * or escalate to Direct Kling 4.5 (`kling_action` 30s or `kling_creative` 10–15s).
 */
export function detectBeatKlingRecommendation(text?: string | null): BeatKlingRecommendation {
  const clean = (text || '').trim()
  if (!clean) {
    return {
      lane: 'standard_omni',
      suggestedDurationSeconds: 15,
      summary: 'Standard Omni 1.2 Flash (15s)',
    }
  }
  const hasKinetic = KLING_KINETIC_SETPIECE_RE.test(clean)
  const hasPolicyCombat = KLING_POLICY_COMBAT_RE.test(clean)

  if (hasKinetic) {
    return {
      lane: 'kling_action',
      reason: 'kinetic_action',
      suggestedDurationSeconds: KLING_ACTION_DEFAULT_DURATION_SEC,
      summary: 'Kling 4.5 Action Set-Piece (30s · 720p default, promote to 1080p)',
    }
  }
  if (hasPolicyCombat) {
    return {
      lane: 'kling_creative',
      reason: 'policy_creative',
      suggestedDurationSeconds: KLING_CREATIVE_DEFAULT_DURATION_SEC,
      summary: 'Kling 4.5 Creative / Policy-Sensitive Shot (10–15s · bypasses Google safety block)',
    }
  }
  return {
    lane: 'standard_omni',
    suggestedDurationSeconds: 15,
    summary: 'Standard Omni 1.2 Flash (15s)',
  }
}

/**
 * Generate a timed 3-phase multi-beat choreography scaffold for Kling 4.5 action shots
 * (15s–45s, default 30s), ready for Shot Director or Scene Revision.
 */
export function buildKlingActionChoreographyTemplate(input: {
  durationSeconds?: number
  subject?: string
  setting?: string
  existingAction?: string
}): string {
  const total = clampKling45Duration(input.durationSeconds, KLING_ACTION_DEFAULT_DURATION_SEC)
  const p1End = Math.max(4, Math.round(total * 0.33))
  const p2End = Math.max(p1End + 4, Math.round(total * 0.72))
  const subject = input.subject?.trim() || 'The protagonist'
  const setting = input.setting?.trim() ? ` through ${input.setting.trim()}` : ''
  const seed = input.existingAction?.trim()

  if (seed && /0[-–]\d+s/i.test(seed)) {
    return seed
  }

  const baseLead = seed ? `${seed.replace(/\.$/, '')}. ` : ''
  return (
    `${baseLead}Continuous ${total}s kinetic action choreography (Kling 4.5): ` +
    `0–${p1End}s (Setup & Launch): ${subject} commits into high-momentum motion${setting}, dynamic tracking camera locking onto body weight, footwork, and spatial obstacles. ` +
    `${p1End}–${p2End}s (Escalation & Physical Stakes): tempo accelerates with an abrupt obstacle, evasive dodge, or physical clash—realistic momentum, flying dust/debris, and uninterrupted 3D spatial continuity. ` +
    `${p2End}–${total}s (Climax & Grounded Landing): decisive physical payoff and breath-catching recovery landing cleanly on the final composition. ` +
    `Diegetic SFX, foley, and ambient sound only; no background music and no musical score.`
  )
}

/**
 * Bounded inception instructions for Script Generation V2 & Scene Revision.
 * Preserves Omni 1.2 Flash (15s) as the default for dialogue/drama while unlocking
 * genuine 20–30s Kling 4.5 kinetic action sequences and Creative policy-safe combat tags.
 */
export function buildScriptKlingActionEscalationBlock(): string {
  return `HYBRID ENGINE EXECUTION — OMNI 1.2 FLASH (STANDARD) + KLING 4.5 (ACTION & CREATIVE):
SceneFlow executes beats across TWO native production lanes within the same scene so you NEVER have to water down genuine action or dramatic combat:
1. "standard_omni" (DEFAULT — omit field or set "standard_omni"): Google Omni 1.2 Flash (up to 15s). Use for dialogue, character acting, establishing geography, inserts, subtle physical business, and quiet emotional turns. Follows Google Vertex safe-phrasing rules.
2. "kling_action" (BOUNDED ACTION SET-PIECES — 20–30s, up to 45s): Direct Kling 4.5 continuous kinetic action engine. Use ONLY when the story genuinely calls for sustained high-speed physical choreography (chases, parkour, stunts, vehicle pursuits, hand-to-hand fights, disasters, continuous action oners) that would break under a 15s static beat.
   • Budget discipline: cap at 1–2 "kling_action" set-pieces per act in drama/thriller/sci-fi (or 1 per dedicated action scene in action films). Do NOT tag calm dialogue, podcasts, memoirs, or exposition beats as "kling_action".
   • Set beatDirection.productionLane = "kling_action", beatDirection.klingReason = "kinetic_action", and beatDirection.targetDurationSeconds = 30 (or 20–45 as choreography requires).
   • Author a timed 3-phase action progression (0–10s Setup/Launch → 10–20s Escalation/Impact → 20–30s Climax/Landing) directly in actionDescription / clipAction with vivid, kinetic physical choreography.
3. "kling_creative" (POLICY-SENSITIVE CINEMATIC DRAMA — 5–15s): Direct Kling 4.5 Creative lane for intense cinematic moments involving visible combat impacts, prop weapons, wounds, or perilous physical threat that Google Vertex image/video safety filters would refuse.
   • Set beatDirection.productionLane = "kling_creative", beatDirection.klingReason = "policy_creative", and beatDirection.targetDurationSeconds = 10 (or 5–15).
   • IMPORTANT: Beats explicitly tagged "kling_action" or "kling_creative" are EXEMPT from the Google Vertex "settled aftermath only" phrasing restriction—write authentic cinematic action and impact directly. All untagged / "standard_omni" beats MUST continue following Google Vertex safe phrasing.`
}

/** Compact beatDirection schema lines for Script Gen V2 & Scene Revision. */
export function buildBeatDirectionKlingLaneFieldRules(): string {
  return `• "productionLane" (OPTIONAL — omit for standard Omni 1.2 Flash beats): set "kling_action" for a 20–30s continuous Kling 4.5 kinetic action set-piece, or "kling_creative" for a 5–15s combat/weapon/high-intensity shot that would trigger Google Vertex safety blocks.
• "klingReason" (OPTIONAL — include only when productionLane is "kling_action" or "kling_creative"): "kinetic_action" | "policy_creative" | "long_action_oner".
• "targetDurationSeconds" (OPTIONAL — include only for Kling beats): integer 3–45 (default 30 for "kling_action", 10–15 for "kling_creative").`
}

/** Scene Direction prompt addendum aligning DetailedSceneDirection with Omni 1.2 + Kling 4.5. */
export function buildSceneDirectionKlingHybridBlock(): string {
  return `HYBRID VIDEO ENGINE DIRECTION (OMNI 1.2 FLASH + KLING 4.5):
- Standard dialogue, establishing, and dramatic blocking shots run on Google Omni 1.2 Flash (up to 15s, locked horizon, crisp lip-sync).
- High-velocity kinetic action sequences (chases, stunts, fights, vehicle pursuits) and combat/weapon moments run on Direct Kling 4.5 (up to 30s–45s continuous takes with realistic physical momentum and diegetic SFX).
- When directing beats containing chases, fights, stunts, or weapon impacts, identify them in beatCoverage and set hasKlingActionBeats = true with concise klingBeatNotes specifying which shots warrant 30s Kling 4.5 action choreography vs. Creative (Kling) policy routing.`
}

const NON_ACTION_PROFILES = new Set([
  'training_education',
  'video_memoir',
  'creator_podcast',
  'real_estate_tour',
])

/**
 * Audience Resonance scene-pass check instructing AR to surface both:
 * 1) [Action / Kling 4.5] opportunities where off-screened or static conflict should become a 20–30s kinetic action shot
 * 2) [Creative / Kling] flags where combat/weapon beats on Standard Omni risk Google Vertex safety blocks
 */
export function buildAudienceResonanceKlingActionCheck(profileId?: string | null): string {
  if (profileId && NON_ACTION_PROFILES.has(profileId)) {
    return ''
  }
  return `  • ACTION & CREATIVE ENGINE CHECK ([Action / Kling 4.5] & [Creative / Kling]): SceneFlow supports mixed-engine scenes where dialogue runs on Omni 1.2 Flash (15s) and high-velocity physical set-pieces run on Direct Kling 4.5 (20–30s continuous shots).
    (a) Flag genuine missed kinetic opportunities — e.g. a chase, fight, escape, stunt, or physical crisis that was summarized in dialogue, off-screened, or flattened into static aftermath — and recommend inserting or upgrading a specific Beat into a 20–30s continuous Kling 4.5 action sequence (prefix with "[Action / Kling 4.5]"). Only recommend this where the genre and scene tension truly earn an action set-piece; never force action into quiet character scenes.
    (b) Flag any untagged Standard beat depicting direct combat blows, weapons aimed at people, gunfire, or graphic threat that is likely to trigger Google Vertex safety blocks, and recommend tagging that Beat as Creative (Kling 4.5) (prefix with "[Creative / Kling]").`
}

/**
 * AI Model Configuration
 * 
 * Centralized configuration for all AI model versions used in SceneFlow.
 * Allows easy switching between cost tiers and quality levels.
 * 
 * Pricing Reference (Jan 2026):
 * 
 * Veo Video Generation:
 * - veo-3.1-lite-generate-001: ~$0.05/sec (Lite, 720p + audio, high-volume)
 * - gemini-omni-1.2-flash: ~$0.07–$0.10/sec (Gemini Omni 1.2 Flash GA, Standard clips via Interactions API)
 * - veo-3.1-fast-generate-001: ~$0.10/sec (Fast, default fast tier, predictLongRunning, up to 8s)
 * - veo-3.1-generate-001: ~$0.40/sec (Premium, default premium tier + REF reference images)
 * 
 * Imagen Image Generation:
 * - imagen-3.0-fast-generate-001: ~$0.02/image (Fast)
 * - imagen-3.0-generate-001: ~$0.04/image (Standard)
 * - imagen-3.0-capability-001: ~$0.05/image (With reference images)
 */

// =============================================================================
// COMMON TYPES
// =============================================================================

/** Unified quality type for video/image clients */
export type ModelQuality = 'fast' | 'standard';

// =============================================================================
// VIDEO GENERATION MODELS (Veo)
// =============================================================================

export type VeoQualityTier = 'lite' | 'fast' | 'premium';

export const VEO_MODELS = {
  /** Veo 3.1 Lite - ~$0.05/sec, 720p, native audio; best for SFX / high-volume T2V */
  lite: 'veo-3.1-lite-generate-001',

  /** Gemini Omni 1.2 Flash (GA) - Studio controls (360p–4K, 3–15s T2V/R2V, 3–10s FTV/EXT, multi-shot) */
  omni: 'gemini-omni-1.2-flash',

  /** Veo 3.1 Fast - ~$0.10/sec, 1080p, legacy fallback */
  fast: 'veo-3.1-fast-generate-001',
  
  /** Veo 3.1 Premium - ~$0.40/sec, 4K capable, legacy fallback */
  premium: 'veo-3.1-generate-001',
} as const;

/** Supported clip durations for Veo 3.1 predictLongRunning (max 8s). */
export type VeoPredictDuration = 4 | 6 | 8;

/** Supported clip durations for Gemini Omni 1.2 Flash (3-15s T2V/REF/I2V; 3-10s FTV/EXT). */
export type OmniClipDuration = 4 | 6 | 8 | 10 | 12 | 15;

/** Backward-compatible alias for standard Veo/Omni segment generation clip durations. */
export type VeoClipDuration = OmniClipDuration;

/** Default segment clip duration for legacy Veo 3.1 predictLongRunning (max 8s). */
export const DEFAULT_VEO_CLIP_DURATION: VeoPredictDuration = 8;

/** Hard API ceiling for Gemini Omni 1.2 Flash bookend FTV and conversational EXT takes. */
export const MAX_OMNI_FTV_EXT_SECONDS = 10 as const;

/** Maximum video clip duration for Gemini Omni 1.2 Flash T2V / REF / I2V takes. */
export const MAX_OMNI_VIDEO_CLIP_SECONDS: OmniClipDuration = 15;

/** Maximum video clip duration for segment generation (10s–15s opts into Gemini Omni 1.2 Flash). */
export const MAX_VEO_VIDEO_CLIP_SECONDS: VeoClipDuration = MAX_OMNI_VIDEO_CLIP_SECONDS;

/** Valid clip duration options for Omni T2V / REF / I2V UI selects and sliders. */
export const OMNI_CLIP_DURATION_OPTIONS: readonly OmniClipDuration[] = [4, 6, 8, 10, 12, 15];

/** Valid clip duration options for Omni FTV / EXT takes (Vertex API 10s ceiling). */
export const OMNI_FTV_DURATION_OPTIONS: readonly OmniClipDuration[] = [4, 6, 8, 10];

/** Valid clip duration options for UI selects and sliders. */
export const VEO_CLIP_DURATION_OPTIONS: readonly VeoClipDuration[] = OMNI_CLIP_DURATION_OPTIONS;

/** Snap a numeric duration to the nearest valid Veo/Omni clip length. */
export function clampToVeoClipDuration(seconds: number): VeoClipDuration {
  if (seconds <= 5) return 4
  if (seconds <= 7) return 6
  if (seconds <= 9) return 8
  if (seconds <= 11) return 10
  if (seconds <= 13) return 12
  return 15
}

/**
 * Clamp a requested duration to the method-safe Gemini Omni 1.2 Flash ceiling:
 * - FTV (start + end frame) and EXT (extension): hard 10s API ceiling
 * - T2V, REF (ingredients), I2V (start frame only): up to 15s
 */
export function clampOmniDurationForMethod(
  seconds: number,
  method: 'T2V' | 'REF' | 'I2V' | 'FTV' | 'EXT' | 'CIN' = 'REF'
): OmniClipDuration {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : MAX_OMNI_VIDEO_CLIP_SECONDS
  const max =
    method === 'FTV' || method === 'EXT'
      ? MAX_OMNI_FTV_EXT_SECONDS
      : MAX_OMNI_VIDEO_CLIP_SECONDS
  return clampToVeoClipDuration(Math.min(safe, max))
}

/** Returns true when the model id is Gemini Omni Flash (supports up to 15s T2V/REF/I2V, 10s FTV/EXT). */
export function isOmniVideoModel(model: string): boolean {
  return typeof model === 'string' && model.includes('omni')
}

/** Default regional location for legacy Veo predictLongRunning (overridable via VEO_LOCATION) */
export const DEFAULT_VEO_REGION = 'us-central1'

/**
 * Resolve Vertex AI location for a model.
 * Gemini Omni Flash (Interactions API) is only available on the global endpoint.
 */
export function getVertexLocation(model: string): string {
  if (isOmniVideoModel(model)) return 'global'
  return process.env.VEO_LOCATION || DEFAULT_VEO_REGION
}

/**
 * Resolve Vertex AI API hostname for a location.
 * Global uses aiplatform.googleapis.com; regional uses REGION-aiplatform.googleapis.com.
 */
export function getVertexHostname(location: string): string {
  if (location === 'global') return 'aiplatform.googleapis.com'
  return `${location}-aiplatform.googleapis.com`
}

/** Build base URL for Vertex AI REST calls: https://HOST/v1beta1/projects/... */
export function getVertexApiBaseUrl(project: string, location: string, apiVersion = 'v1beta1'): string {
  const host = getVertexHostname(location)
  return `https://${host}/${apiVersion}/projects/${project}/locations/${location}`
}

/** Default tier for Veo SFX (audio extracted from black-frame T2V) */
export const DEFAULT_VEO_SFX_QUALITY: VeoQualityTier = 'lite';

/** Default Veo quality tier (cost-optimized) */
export const DEFAULT_VEO_QUALITY: VeoQualityTier = 'fast';

/**
 * Default quality tier for FTV (Frame-to-Video) interpolation
 * Fast tier is more stable for FTV interpolation (March 2026)
 * Premium tier has better "motion reasoning" but may crash due to VRAM limits
 * Set FTV_USE_PREMIUM=true to use premium tier for FTV (higher quality, less stable)
 */
export const DEFAULT_FTV_QUALITY: VeoQualityTier = 
  process.env.FTV_USE_PREMIUM === 'true' ? 'premium' : 'fast';

/** Get Veo model name for quality tier (production predictLongRunning models only). */
export function getVeoModel(quality: VeoQualityTier | ModelQuality = DEFAULT_VEO_QUALITY): string {
  // Map 'standard' to 'premium' for backward compatibility
  const tier = quality === 'standard' ? 'premium' : (quality as VeoQualityTier);
  if (tier === 'lite') return VEO_MODELS.lite;
  if (tier === 'premium') return VEO_MODELS.premium;
  return VEO_MODELS.fast;
}

/** True when sourceVideo is an Omni Interactions continuation handle (EXT on Omni). */
export function isOmniInteractionContinuationRef(sourceVideo?: string): boolean {
  if (!sourceVideo?.trim()) return false
  const ref = sourceVideo.trim()
  return (
    ref.startsWith('interaction:') ||
    ref.startsWith('v1_') ||
    ref.includes('/interactions/')
  )
}

export interface ResolveVideoModelOptions {
  durationSeconds?: VeoClipDuration | number
  sourceVideo?: string
  /** When true, prefer premium Veo (reference images on instance). */
  hasReferenceImages?: boolean
  /** Standard take: always route to Gemini Omni Flash (Interactions API). */
  preferOmni?: boolean
}

/**
 * Pick Vertex video model: Omni for Standard (`preferOmni`), explicit 10s+, or Omni EXT refs;
 * otherwise Veo 3.1 production via predictLongRunning.
 */
export function resolveVideoModel(
  quality: VeoQualityTier | ModelQuality = DEFAULT_VEO_QUALITY,
  options: ResolveVideoModelOptions = {}
): string {
  if (options.preferOmni) return VEO_MODELS.omni

  const duration = options.durationSeconds
  if (typeof duration === 'number' && duration >= 10) return VEO_MODELS.omni
  if (isOmniInteractionContinuationRef(options.sourceVideo)) return VEO_MODELS.omni

  if (options.hasReferenceImages) {
    const tier = quality === 'standard' ? 'premium' : (quality as VeoQualityTier)
    if (tier === 'premium' || tier === 'fast') return VEO_MODELS.premium
  }

  return getVeoModel(quality)
}

/** Max clip duration for predictLongRunning Veo (not Omni). */
export const MAX_VEO_PREDICT_LONG_RUNNING_SECONDS = 8 as const

/** Clamp duration for Veo predictLongRunning (8s max). */
export function clampDurationForVeoPredictLongRunning(
  seconds: number | undefined
): VeoClipDuration {
  if (seconds == null || !Number.isFinite(seconds)) return DEFAULT_VEO_CLIP_DURATION
  return clampToVeoClipDuration(Math.min(seconds, MAX_VEO_PREDICT_LONG_RUNNING_SECONDS))
}

/**
 * Get the appropriate quality tier for a generation method
 * FTV uses premium by default for better interpolation quality
 */
export function getQualityForMethod(method: string, requestedQuality?: VeoQualityTier | ModelQuality): VeoQualityTier {
  // If quality explicitly requested, use it
  if (requestedQuality) {
    return requestedQuality === 'standard' ? 'premium' : (requestedQuality as VeoQualityTier);
  }
  // FTV (Frame-to-Video) benefits significantly from premium tier's motion reasoning
  if (method === 'FTV') {
    return DEFAULT_FTV_QUALITY;
  }
  // All other methods use default (fast)
  return DEFAULT_VEO_QUALITY;
}

/** Estimated cost per second for each Veo tier */
export const VEO_COST_PER_SECOND = {
  lite: 0.05,     // ~$0.05/sec (720p + audio)
  fast: 0.10,     // ~$0.10/sec (720p + audio)
  premium: 0.40,  // ~$0.40/sec (720p/1080p + audio)
} as const;

/** Estimated cost for a video clip */
export function getVeoCostEstimate(
  quality: VeoQualityTier = DEFAULT_VEO_QUALITY,
  durationSeconds: number = DEFAULT_VEO_CLIP_DURATION
): number {
  const tier =
    quality === 'lite' ? 'lite' : quality === 'premium' ? 'premium' : 'fast';
  return VEO_COST_PER_SECOND[tier] * durationSeconds;
}

// =============================================================================
// IMAGE GENERATION MODELS (Gemini Image)
// =============================================================================

export type ImagenQualityTier = 'fast' | 'standard' | 'capability';

/** Gemini image tiers on Vertex — the only supported image models. */
export const GEMINI_IMAGE_MODELS = {
  /** GA Nano Banana 2 — Draft/eco; global endpoint; default 1K (imageSize omitted) */
  flash: 'gemini-3.1-flash-image',
  /** GA Nano Banana Pro — Final/designer; global endpoint; supports 4K + imageSize */
  pro: 'gemini-3-pro-image',
  /** GA Nano Banana 2.1 — realism + wide aspect fixes; global endpoint; 1K/2K/4K + thinkingLevel */
  nanoBanana21: 'gemini-nano-banana-2.1',
  /** GA Nano Banana 3 — spatial reasoning, hard masks, RGBA cutouts, depth maps, and 8K upscale; global endpoint */
  nanoBanana3: 'gemini-nano-banana-3',
} as const;

/**
 * Active draft/eco Gemini image model — defaults to Nano Banana 3 (`gemini-nano-banana-3`)
 * at 1K (`$0.0336/image`, 50% cheaper than legacy `gemini-3.1-flash-image` at `$0.067/image`
 * with superior identity-reference adherence and fewer false-positive safety blocks).
 * Set `VERTEX_GEMINI_IMAGE_DRAFT_MODEL=gemini-3.1-flash-image` for instant zero-code rollback.
 * Safe in client components.
 */
export function resolveDraftGeminiImageModel(): string {
  const override =
    typeof process !== 'undefined' ? process.env?.VERTEX_GEMINI_IMAGE_DRAFT_MODEL?.trim() : '';
  return override || GEMINI_IMAGE_MODELS.nanoBanana3;
}

/**
 * Active designer/Final Gemini image model — defaults to Nano Banana 3 (`gemini-nano-banana-3`)
 * for superior multi-reference continuity, spatial reasoning, and configurable `thinkingLevel`.
 * Set `VERTEX_GEMINI_IMAGE_PRO_MODEL=gemini-3-pro-image` for instant zero-code rollback.
 * Safe in client components.
 */
export function resolveDesignerGeminiImageModel(): string {
  const override =
    typeof process !== 'undefined' ? process.env?.VERTEX_GEMINI_IMAGE_PRO_MODEL?.trim() : '';
  return override || GEMINI_IMAGE_MODELS.nanoBanana3;
}

/**
 * Explicit Nano Banana 3 model resolver for capabilities exclusive to `gemini-nano-banana-3`
 * (hard-mask inpainting, 8K direct upscaling, RGBA transparent cutouts, metric depth/normals).
 */
export function resolveNanoBanana3Model(): string {
  const override =
    typeof process !== 'undefined' ? process.env?.VERTEX_GEMINI_NANO_BANANA_3_MODEL?.trim() : '';
  return override || GEMINI_IMAGE_MODELS.nanoBanana3;
}

/** Returns true when a model supports Nano Banana 3 exclusive features (hard masks, 8K upscale, RGBA cutouts). */
export function supportsNanoBanana3Features(model: string): boolean {
  return model.includes('nano-banana-3');
}

/**
 * Designer/Pro-capable Gemini image model IDs that use Pro interleaved reference layout,
 * explicit `imageSize` (`2K`/`4K`), and extended provider timeout ceilings.
 */
export function isDesignerGeminiImageModel(model: string): boolean {
  return (
    model.includes('pro-image') ||
    model.includes('nano-banana-2.1') ||
    model.includes('nano-banana-3')
  );
}

/**
 * Models supporting configurable `generationConfig.thinkingConfig.thinkingLevel`
 * on Vertex Gemini Image `generateContent`.
 */
export function supportsGeminiImageThinkingLevel(model: string): boolean {
  return model.includes('nano-banana-2.1') || model.includes('nano-banana-3');
}

/** Vertex image tier used by vertexImageClient. */
export type GeminiImageTier = 'eco' | 'designer' | 'director';

/** Map a legacy Imagen quality tier onto a Gemini image tier. */
export function geminiImageTierForQuality(
  quality: ImagenQualityTier | ModelQuality = DEFAULT_IMAGEN_QUALITY,
  hasReferenceImages: boolean = false
): GeminiImageTier {
  if (hasReferenceImages) return 'designer';
  return quality === 'fast' ? 'eco' : 'designer';
}

/**
 * @deprecated All Imagen endpoints were retired 2026-06-30 and now return 404.
 * Use GEMINI_IMAGE_MODELS / geminiImageTierForQuality instead.
 */
export const IMAGEN_MODELS = {
  fast: 'imagen-3.0-fast-generate-001',
  standard: 'imagen-3.0-generate-001',
  capability: 'imagen-3.0-capability-001',
} as const;

/**
 * @deprecated All Imagen endpoints were retired 2026-06-30 and now return 404.
 * Use GEMINI_IMAGE_MODELS / geminiImageTierForQuality instead.
 */
export const IMAGEN_4_MODELS = {
  fast: 'imagen-4.0-fast-generate-001',
  standard: 'imagen-4.0-generate-001',
  ultra: 'imagen-4.0-ultra-generate-001',
} as const;

/** @deprecated Imagen 4 endpoints were retired 2026-06-30. Returns a Gemini image model. */
export function getImagen4Model(_quality: ImagenQualityTier = DEFAULT_IMAGEN_QUALITY): string {
  return GEMINI_IMAGE_MODELS.flash;
}

/** Default Imagen quality tier (cost-optimized) */
export const DEFAULT_IMAGEN_QUALITY: ImagenQualityTier = 'fast';

/** @deprecated Imagen endpoints were retired 2026-06-30. Returns a Gemini image model. */
export function getImagenModel(
  quality: ImagenQualityTier | ModelQuality = DEFAULT_IMAGEN_QUALITY,
  hasReferenceImages: boolean = false
): string {
  return geminiImageTierForQuality(quality, hasReferenceImages) === 'eco'
    ? resolveDraftGeminiImageModel()
    : resolveDesignerGeminiImageModel();
}

/** Estimated cost per image for each Imagen tier */
export const IMAGEN_COST_PER_IMAGE = {
  fast: 0.02,
  standard: 0.04,
  capability: 0.05,
} as const;

// =============================================================================
// ENVIRONMENT OVERRIDES
// =============================================================================

/**
 * Get Veo quality from environment variable or default
 * Set VEO_QUALITY=premium in environment to use premium tier
 */
export function getEnvVeoQuality(): VeoQualityTier {
  const envQuality = process.env.VEO_QUALITY?.toLowerCase();
  if (envQuality === 'premium' || envQuality === 'max' || envQuality === 'quality') {
    return 'premium';
  }
  return DEFAULT_VEO_QUALITY;
}

/**
 * Get Imagen quality from environment variable or default
 * Set IMAGEN_QUALITY=standard in environment to use standard tier
 */
export function getEnvImagenQuality(): ImagenQualityTier {
  const envQuality = process.env.IMAGEN_QUALITY?.toLowerCase();
  if (envQuality === 'standard') {
    return 'standard';
  }
  if (envQuality === 'capability' || envQuality === 'reference') {
    return 'capability';
  }
  return DEFAULT_IMAGEN_QUALITY;
}

// =============================================================================
// TEXT GENERATION MODELS (Gemini)
// =============================================================================

/**
 * Model Configuration for 2026 Vertex AI Environment
 */

export type GeminiThinkingLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh'

/**
 * Product-facing Gemini pins.
 *
 * Verified against https://ai-gateway.vercel.sh/v1/models (Dec 2026):
 * - `flagship` (`gemini-4-neon`): Gemini 4 fast reasoning flagship for Script Generation,
 *   AR Whole-Script Synthesis, and Scene Director rewrites.
 * - `gen4Fast` (`gemini-4-hydrogen`): Gemini 4 high-efficiency workhorse for AR Per-Scene Chunks.
 * - `workhorse` (`gemini-3.8-flash`): Gemini 3 GA Flash workhorse for Series / Blueprint /
 *   general surfaces and immediate quota/404 failover.
 * Set `GEMINI_MODEL` for instant emergency rollback across every surface.
 */
export const GEMINI_PRODUCT_MODELS = {
  /** Gemini 4 flagship fast reasoning — Script Generation, AR Synthesis, Scene Revision. */
  flagship: 'gemini-4-neon',
  /** Gemini 4 high-efficiency workhorse — AR Per-Scene Chunks & failover under Neon. */
  gen4Fast: 'gemini-4-hydrogen',
  /** Highest Gemini 3 GA Flash — Series / Blueprint / general flash surfaces + fallback ladder. */
  workhorse: 'gemini-3.8-flash',
  /** Previous GA Flash used in the 404/quota fallback ladder. */
  prior: 'gemini-3.6-flash',
  lite: 'gemini-3.5-flash-lite',
  /** Pro quality tier (guided revise, revise-scene, synthesis) — upgraded to GA Gemini 4 Neon. */
  pro: 'gemini-4-neon',
} as const

export type GeminiProductSurface =
  | 'series'
  | 'blueprint'
  | 'script'
  | 'audience_resonance'

/**
 * Per-surface pins.
 * - `script`: Gemini 4 Neon (frontier narrative craft, subtext, 1M output headroom).
 * - `audience_resonance`: Gemini 4 Hydrogen (high-throughput Gen-4 per-scene analysis).
 * - `series` / `blueprint`: Gemini 3.8 Flash workhorse.
 */
export const GEMINI_PRODUCT_SURFACE_MODELS: Record<GeminiProductSurface, string> = {
  series: GEMINI_PRODUCT_MODELS.workhorse,
  blueprint: GEMINI_PRODUCT_MODELS.workhorse,
  script: GEMINI_PRODUCT_MODELS.flagship,
  audience_resonance: GEMINI_PRODUCT_MODELS.gen4Fast,
}

/**
 * Compatibility map — keep existing `GEMINI_TEXT_MODELS['3-flash']` call sites working.
 */
export const GEMINI_TEXT_MODELS = {
  '4-neon': GEMINI_PRODUCT_MODELS.flagship,
  '4-hydrogen': GEMINI_PRODUCT_MODELS.gen4Fast,
  '3-flash': GEMINI_PRODUCT_MODELS.workhorse,
  '3-flash-lite': GEMINI_PRODUCT_MODELS.lite,
  '3-pro': GEMINI_PRODUCT_MODELS.pro,
} as const

/** Previous models, kept for fallback reference */
export const GEMINI_TEXT_MODELS_PREVIOUS = {
  '3.5-flash': 'gemini-3.5-flash',
  '2.5-flash': 'gemini-2.5-flash',
} as const

/**
 * Stale / invented ids that still appear in env overrides and older call sites.
 * Mapped before any Vertex request so they never 404.
 * Do not alias `gemini-3.6-flash` — it is the prior fallback step.
 */
const GEMINI_TEXT_MODEL_ALIASES: Record<string, string> = {
  'gemini-3.0-flash': GEMINI_PRODUCT_MODELS.workhorse,
  'gemini-3.1-flash-lite-preview': GEMINI_PRODUCT_MODELS.lite,
  'gemini-3.1-flash-lite': GEMINI_PRODUCT_MODELS.lite,
}

/** Remap known-bad aliases to Gateway-verified Vertex model ids. */
export function normalizeGeminiTextModel(model: string): string {
  const trimmed = model.trim()
  return GEMINI_TEXT_MODEL_ALIASES[trimmed] ?? trimmed
}

/**
 * Resolves the pin for a product surface.
 * `GEMINI_MODEL` is the emergency rollback for every Flash surface.
 */
export function getGeminiProductModel(surface: GeminiProductSurface): string {
  const fromEnv = process.env.GEMINI_MODEL?.trim()
  return normalizeGeminiTextModel(fromEnv || GEMINI_PRODUCT_SURFACE_MODELS[surface])
}

/**
 * Resolves the correct model ID based on desired tier and depth.
 */
export function getGeminiTextModel(
  tier: 'flash' | 'pro' = 'flash'
): string {
  if (tier === 'pro') return GEMINI_PRODUCT_MODELS.pro
  return getGeminiProductModel('blueprint')
}

/** Audience Resonance per-scene chunk pass → Gemini 4 Hydrogen (high-throughput Gen-4). */
export function getAudienceResonanceModel(): string {
  return getGeminiProductModel('audience_resonance')
}

/**
 * Audience Resonance whole-script synthesis pass → Gemini 4 Neon flagship for deep
 * cross-script structural reasoning (runs once per review, with automatic fallback).
 * `GEMINI_MODEL` still wins as emergency global rollback.
 */
export function getAudienceResonanceSynthesisModel(): string {
  const global = process.env.GEMINI_MODEL?.trim()
  if (global) return normalizeGeminiTextModel(global)
  const arSynthEnv = process.env.GEMINI_AR_SYNTHESIS_MODEL?.trim()
  if (arSynthEnv) return normalizeGeminiTextModel(arSynthEnv)
  return GEMINI_PRODUCT_MODELS.flagship
}

/**
 * Script generation (v1/v2 + gaps) → Gemini 4 Neon flagship by default.
 * `GEMINI_MODEL` still wins as global rollback; `GEMINI_SCRIPT_MODEL` overrides script independently.
 */
export function getScriptGenerationModel(): string {
  const global = process.env.GEMINI_MODEL?.trim()
  if (global) return normalizeGeminiTextModel(global)
  const scriptEnv = process.env.GEMINI_SCRIPT_MODEL?.trim()
  if (scriptEnv) return normalizeGeminiTextModel(scriptEnv)
  return getGeminiProductModel('script')
}

/**
 * Text model ids worth probing against Vertex, roughly best-first.
 * Only Gateway-verified ids — no invented names like `gemini-3.0-flash`.
 */
export const GEMINI_TEXT_MODEL_CANDIDATES = [
  GEMINI_PRODUCT_MODELS.flagship,
  GEMINI_PRODUCT_MODELS.gen4Fast,
  GEMINI_PRODUCT_MODELS.workhorse,
  'gemini-3.7-flash',
  GEMINI_PRODUCT_MODELS.prior,
  GEMINI_TEXT_MODELS_PREVIOUS['3.5-flash'],
  'gemini-3-flash',
  GEMINI_PRODUCT_MODELS.lite,
  GEMINI_TEXT_MODELS_PREVIOUS['2.5-flash'],
] as const



export type GeminiModelFamily = '2.5' | '3.0' | '4.0';

/** True for Gemini 4 models (`gemini-4-neon`, `gemini-4-hydrogen`, `gemini-4-argon`, etc.). */
export function isGemini4Model(model: string): boolean {
  return typeof model === 'string' && model.trim().includes('gemini-4')
}

/** True for Gemini 3.x and Gemini 4.x models (global Vertex endpoint + string thinking_level). */
export function isModernGeminiModel(model: string): boolean {
  if (typeof model !== 'string') return false
  const m = model.trim()
  return m.includes('gemini-4') || m.includes('gemini-3')
}

/**
 * Detect which model family a model string belongs to.
 * Used to determine thinking config format, endpoint routing, etc.
 */
export function getModelFamily(model: string): GeminiModelFamily {
  if (isGemini4Model(model)) {
    return '4.0';
  }
  if (model.includes('3.0') || model.includes('3.1') || model.startsWith('gemini-3')) {
    return '3.0';
  }
  return '2.5';
}

/**
 * Configuration for the 'thinking' parameter in Gemini.
 * Translates abstract levels to concrete budget numbers for older models.
 * 
 * - Gemini 2.5: numeric thinkingBudget (0 = disabled, up to 24576)
 * - Gemini 3.0+: string thinkingLevel ('low' | 'medium' | 'high'; Gemini 4 also supports 'xhigh')
 * 
 * Returns undefined if no thinking config should be sent.
 */
export function buildThinkingConfig(
  model: string,
  options: { thinkingBudget?: number; thinkingLevel?: GeminiThinkingLevel }
): Record<string, any> | undefined {
  const family = getModelFamily(model);

  if (family === '4.0' || family === '3.0') {
    // Gemini 3.0 / 4.0: string-based thinking levels (never pass 'minimal' to Gemini 4)
    if (options.thinkingLevel) {
      if (options.thinkingLevel === 'minimal') {
        return { thinkingLevel: 'LOW' }
      }
      if (options.thinkingLevel === 'xhigh' && family !== '4.0') {
        return { thinkingLevel: 'HIGH' }
      }
      return { thinkingLevel: options.thinkingLevel.toUpperCase() };
    }
    if (options.thinkingBudget === 0) {
      return { thinkingLevel: 'LOW' };
    }
    return undefined; // Let model use its default
  }

  // Gemini 2.5: numeric thinking budget
  if (options.thinkingBudget !== undefined && options.thinkingBudget > 0) {
    return { thinkingBudget: options.thinkingBudget };
  }
  return undefined;
}

// =============================================================================
// BACKWARD COMPATIBILITY ALIASES
// =============================================================================

/** Alias for backward compatibility with video clients */
export const DEFAULT_VIDEO_QUALITY: ModelQuality = 'fast';

/** Alias for backward compatibility with image clients */
export const DEFAULT_IMAGE_QUALITY: ModelQuality = 'fast';

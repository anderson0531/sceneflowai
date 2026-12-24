import { quoteGenerationCredits, OMNI_MODEL_ID, VEO_FAST_MODEL_ID, VEO_PREMIUM_MODEL_ID, KLING_OMNI_MODEL_ID } from '@/lib/credits/quoteGenerationCredits'

// Live provider pricing configuration (per 10-second clip, synced with quoteGenerationCredits.ts)
export const VIDEO_PRICING = {
  google_veo_fast: { base: quoteGenerationCredits({ kind: 'clip', provider: 'google_vertex', model: VEO_FAST_MODEL_ID, resolution: '1080p', durationSeconds: 10 }).providerUsd, name: 'Google Veo 3.1 (Fast)' },
  google_veo_standard: { base: quoteGenerationCredits({ kind: 'clip', provider: 'google_vertex', model: VEO_PREMIUM_MODEL_ID, resolution: '1080p', durationSeconds: 10 }).providerUsd, name: 'Google Veo 3.1 (Quality)' },
  runway_gen4: { base: quoteGenerationCredits({ kind: 'clip', provider: 'google_vertex', model: OMNI_MODEL_ID, resolution: '720p', durationSeconds: 10 }).providerUsd, name: 'Gemini Omni 1.2 Flash (720p)' },
  openai_sora_standard: { base: quoteGenerationCredits({ kind: 'clip', provider: 'google_vertex', model: OMNI_MODEL_ID, resolution: '1080p', durationSeconds: 10 }).providerUsd, name: 'Gemini Omni 1.2 Flash (1080p)' },
  openai_sora_pro: { base: quoteGenerationCredits({ kind: 'clip', provider: 'kling', model: KLING_OMNI_MODEL_ID, resolution: '1080p', audio: true, durationSeconds: 10 }).providerUsd, name: 'Kling 3.0 Omni (1080p Audio)' },
}

export interface CostCalculation {
  clipCount: number
  baseProvider: string
  baseCostPerClip: number
  markupPercent: number // e.g., 0.25 for 25%
  fixedFeePerClip: number // e.g., 0.75
  userCostPerClip: number
  totalUserCost: number
  totalProviderCost: number
  totalMarkup: number
  totalFixedFees: number
  byokSavings: number
}

export function calculateVideoCost(
  clipCount: number,
  provider: keyof typeof VIDEO_PRICING = 'runway_gen4',
  markupPercent: number = 0.25,
  fixedFeePerClip: number = 0.75
): CostCalculation {
  const pricing = VIDEO_PRICING[provider]
  const baseCostPerClip = pricing.base
  
  // User pays: (base * (1 + markup%)) + fixed fee
  const userCostPerClip = (baseCostPerClip * (1 + markupPercent)) + fixedFeePerClip
  
  const totalUserCost = clipCount * userCostPerClip
  const totalProviderCost = clipCount * baseCostPerClip
  const totalMarkup = totalProviderCost * markupPercent
  const totalFixedFees = clipCount * fixedFeePerClip
  const byokSavings = totalMarkup + totalFixedFees
  
  return {
    clipCount,
    baseProvider: pricing.name,
    baseCostPerClip,
    markupPercent,
    fixedFeePerClip,
    userCostPerClip,
    totalUserCost,
    totalProviderCost,
    totalMarkup,
    totalFixedFees,
    byokSavings
  }
}

import { findPublishedRate } from './rateCardStore'
import { resolveActiveUserTier } from './resolveUserTier'
import {
  quoteGenerationCredits,
  type GenerationQuote,
  type QuoteGenerationInput,
} from './quoteGenerationCredits'

export type ResolveGenerationQuoteInput = QuoteGenerationInput & {
  /** Optional user ID used to resolve the user's active billing tier for wholesale compute pricing when `tierName` is omitted. */
  userId?: string | null
}

/**
 * Prefer a published credit_pricing row. Fall back to seeded list prices
 * when the table is empty or the database is unavailable.
 * Automatically resolves subscriber tier wholesale markup when `userId` is passed.
 */
export async function resolveGenerationQuote(
  input: ResolveGenerationQuoteInput
): Promise<GenerationQuote> {
  const effectiveTierName =
    input.tierName !== undefined
      ? input.tierName
      : input.userId
        ? await resolveActiveUserTier(input.userId)
        : undefined
  const quoteInput: QuoteGenerationInput =
    effectiveTierName !== undefined ? { ...input, tierName: effectiveTierName } : input

  const seeded = quoteGenerationCredits(quoteInput)
  try {
    const published = await findPublishedRate(seeded.operation)
    if (!published) return seeded
    return quoteGenerationCredits({
      ...quoteInput,
      model: quoteInput.model || published.model,
      rate: {
        usdPerUnit: published.usdPerUnit,
        markup: published.markup,
        creditsPerUnitOverride: published.creditsPerUnitOverride,
      },
    })
  } catch (error) {
    console.warn('[resolveGenerationQuote] Using seeded rate:', error)
    return seeded
  }
}

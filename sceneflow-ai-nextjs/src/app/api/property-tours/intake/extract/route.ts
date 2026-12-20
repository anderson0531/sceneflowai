import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { extractMlsListingWithGemini } from '@/lib/propertyTours/tourIntakeExtractor.server'
import { calculatePropertyTourQuote } from '@/lib/propertyTours/tourPricingCalculator'
import { ALL_PROPERTY_LANGUAGE_CODES } from '@/lib/propertyTours/globalPlayerLanguages'
import type { PropertyLanguageCode } from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const ALLOWED_LANGS = new Set<PropertyLanguageCode>(ALL_PROPERTY_LANGUAGE_CODES)

/**
 * POST /api/property-tours/intake/extract
 *
 * Blueprint-style automated intake parser for MLS / Zillow / Redfin listing copy.
 * Zero credit cost — extracts property metadata, proportional room blueprints,
 * architectural Feature Deep-Dives, narration drafts, and an instant SceneCredit quote.
 */
export async function POST(request: NextRequest) {
  try {
    const session = (await getServerSession(authOptions as any)) as {
      user?: { id?: string; email?: string | null }
    } | null
    const rawId = session?.user?.id || session?.user?.email
    if (!rawId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      mlsText?: string
      languages?: PropertyLanguageCode[]
      preferAi?: boolean
    }

    const mlsText = typeof body.mlsText === 'string' ? body.mlsText.trim() : ''
    if (mlsText.length < 12) {
      return NextResponse.json(
        { error: 'Please paste at least a short listing description (12+ characters).' },
        { status: 400 }
      )
    }

    const languages: PropertyLanguageCode[] = Array.isArray(body.languages)
      ? body.languages.filter((l): l is PropertyLanguageCode => ALLOWED_LANGS.has(l))
      : ['en']

    const result = await extractMlsListingWithGemini(mlsText, {
      languages: languages.length > 0 ? languages : ['en'],
      preferAi: body.preferAi !== false,
    })

    const quote = calculatePropertyTourQuote(result.recommendedScope)

    return NextResponse.json({
      extracted: result.extracted,
      recommendedScope: result.recommendedScope,
      quote,
      usedAi: result.usedAi,
    })
  } catch (error: any) {
    console.error('[POST /api/property-tours/intake/extract] Error:', error)
    return NextResponse.json(
      { error: 'Failed to extract listing blueprint', message: error?.message },
      { status: 500 }
    )
  }
}

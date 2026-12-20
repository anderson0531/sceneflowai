/**
 * Server-only Gemini MLS Listing Extractor for Automated 360° Property Tour Intake.
 *
 * Kept strictly separated from `tourIntakeExtractor.ts` so client components
 * (`AutomatedTourIntakeWizard.tsx`) never pull `@/lib/vertexai/gemini` or
 * `google-auth-library` (Node `child_process`/`fs`) into browser bundles.
 */

import { generateText } from '@/lib/vertexai/gemini'
import {
  TOUR_PRICING_PRESETS,
  normalizeTourPricingConfig,
  type TourPricingConfig,
} from './tourPricingCalculator'
import {
  VALID_HIGHLIGHT_CATEGORIES,
  VALID_ROOM_TYPES,
  inferRecommendedPreset,
  parseMlsListingDeterministic,
  type ExtractedPropertyTourIntake,
  type IntakeExtractedRoom,
} from './tourIntakeExtractor'
import type {
  PropertyLanguageCode,
  PropertyRoomHighlight,
  PropertyRoomType,
} from './types'

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim()
  const fence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return fence ? fence[1].trim() : trimmed
}

/**
 * Gemini-powered MLS listing extraction with automatic deterministic fallback.
 * Extracts listing metadata, rooms, feature deep-dives, and natural EN narration scripts.
 */
export async function extractMlsListingWithGemini(
  rawText: string,
  options?: { languages?: PropertyLanguageCode[]; preferAi?: boolean }
): Promise<{
  extracted: ExtractedPropertyTourIntake
  recommendedScope: TourPricingConfig
  usedAi: boolean
}> {
  const fallback = parseMlsListingDeterministic(rawText)
  const requestedLangs: PropertyLanguageCode[] =
    options?.languages && options.languages.length > 0 ? options.languages : ['en']

  const buildScopeFromExtracted = (ext: ExtractedPropertyTourIntake): TourPricingConfig => {
    const preset =
      TOUR_PRICING_PRESETS.find((p) => p.id === ext.recommendedPresetId) ??
      TOUR_PRICING_PRESETS[0]
    const enabledDeepDives = ext.deepDiveHighlights.filter((d) => d.enabled).length
    return normalizeTourPricingConfig({
      ...preset.config,
      roomCount: ext.rooms.length,
      decorLayersPerRoom: Math.max(1, Math.min(4, ext.recommendedStyles.length)),
      deepDiveCount: enabledDeepDives,
      languageCount: Math.max(requestedLangs.length, preset.config.languageCount),
    })
  }

  if (options?.preferAi === false || rawText.trim().length < 24) {
    return {
      extracted: fallback,
      recommendedScope: buildScopeFromExtracted(fallback),
      usedAi: false,
    }
  }

  const prompt = [
    'You are a Real Estate Architectural Tour Producer for SceneFlow True-Space 360°.',
    'Extract a structured 360° room blueprint from the MLS listing text below.',
    'STRICT MLS / CALIFORNIA AB 723 COMPLIANCE: Only describe real architectural attributes stated in the listing. Never invent rooms, pools, or ocean views not in the text.',
    'Return ONLY valid JSON matching this exact shape:',
    JSON.stringify({
      title: 'Concise property title (max 80 chars)',
      propertyAddress: 'Full street address if present, else empty string',
      priceUsd: 185000,
      beds: 2,
      baths: 2,
      sqft: 1040,
      yearBuilt: 2006,
      propertyType: 'Condominium | Townhome | Single Family Residence | Luxury Estate',
      listingSummary: '1-2 sentence accurate summary',
      rooms: [
        {
          name: 'Living / Great Room',
          roomType: 'living',
          description: 'Concise factual room description grounded in listing text',
          narrationEn:
            'Warm, natural 2-sentence buyer walkthrough voiceover (30-45 words) inviting the buyer to explore the verified 360° room and compare Virtual Declutter or Staging.',
        },
      ],
      deepDiveHighlights: [
        {
          roomIndex: 0,
          title: 'Short upgrade/feature title',
          summary: '1 sentence factual highlight',
          category: 'architecture | appliance | view | upgrade | feature | neighborhood',
        },
      ],
    }),
    `Valid roomType values: ${Array.from(VALID_ROOM_TYPES).join(', ')}.`,
    'Keep room count proportional to the property (4 rooms for a condo/starter home, 5-7 for a family home, 8-10 for an estate).',
    '',
    'MLS LISTING TEXT:',
    rawText.slice(0, 6000),
  ].join('\n')

  try {
    const res = await generateText(prompt, {
      temperature: 0.2,
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
      timeoutMs: 20000,
    })
    const parsed = JSON.parse(stripJsonCodeFence(res.text || '')) as Record<string, any>
    if (!parsed || !Array.isArray(parsed.rooms) || parsed.rooms.length === 0) {
      throw new Error('Empty rooms array from Gemini intake extraction')
    }

    const aiRooms: IntakeExtractedRoom[] = parsed.rooms
      .slice(0, 12)
      .map((r: any, idx: number) => {
        const rawType = String(r?.roomType || 'other') as PropertyRoomType
        const roomType: PropertyRoomType = VALID_ROOM_TYPES.has(rawType) ? rawType : 'other'
        const name = String(r?.name || `Room ${idx + 1}`).trim().slice(0, 80)
        const description = String(
          r?.description || 'Eye-level 360° room reconstruction from 4 clockwise photos.'
        )
          .trim()
          .slice(0, 320)
        const narrationEn = String(
          r?.narrationEn ||
            `Welcome to the ${name}. ${description} Drag to inspect the real room in 360 degrees or preview Virtual Declutter and Staging.`
        )
          .trim()
          .slice(0, 480)
        return {
          id: `intake-room-${idx + 1}`,
          name,
          roomType,
          description,
          narrationEn,
          highlights: [],
        }
      })

    const priceUsd =
      typeof parsed.priceUsd === 'number' && parsed.priceUsd > 10_000
        ? Math.round(parsed.priceUsd)
        : fallback.propertySpecs.priceUsd
    const propertyType = String(parsed.propertyType || fallback.propertySpecs.propertyType || '')
    const recommendedPresetId = inferRecommendedPreset(priceUsd, aiRooms.length, propertyType)

    const aiDeepDives: ExtractedPropertyTourIntake['deepDiveHighlights'] = Array.isArray(
      parsed.deepDiveHighlights
    )
      ? parsed.deepDiveHighlights.slice(0, 12).map((d: any, idx: number) => {
          const catRaw = String(d?.category || 'feature') as PropertyRoomHighlight['category']
          const category = VALID_HIGHLIGHT_CATEGORIES.has(catRaw) ? catRaw : 'feature'
          const roomIndex = Math.max(
            0,
            Math.min(aiRooms.length - 1, Math.round(Number(d?.roomIndex ?? 0)))
          )
          return {
            id: `dd-${idx + 1}`,
            roomIndex,
            title: String(d?.title || `Highlight ${idx + 1}`).trim().slice(0, 90),
            summary: String(d?.summary || '').trim().slice(0, 260),
            category,
            enabled: recommendedPresetId !== 'condo_starter' || idx < 2,
          }
        })
      : fallback.deepDiveHighlights

    const extracted: ExtractedPropertyTourIntake = {
      title: String(parsed.title || fallback.title).trim().slice(0, 110),
      propertyAddress: String(parsed.propertyAddress ?? fallback.propertyAddress)
        .trim()
        .slice(0, 240),
      propertySpecs: {
        priceUsd,
        beds:
          typeof parsed.beds === 'number' && parsed.beds > 0
            ? parsed.beds
            : fallback.propertySpecs.beds,
        baths:
          typeof parsed.baths === 'number' && parsed.baths > 0
            ? parsed.baths
            : fallback.propertySpecs.baths,
        sqft:
          typeof parsed.sqft === 'number' && parsed.sqft > 100
            ? Math.round(parsed.sqft)
            : fallback.propertySpecs.sqft,
        yearBuilt:
          typeof parsed.yearBuilt === 'number' && parsed.yearBuilt > 1800
            ? Math.round(parsed.yearBuilt)
            : fallback.propertySpecs.yearBuilt,
        propertyType: propertyType || fallback.propertySpecs.propertyType,
        complianceMode: 'mls_strict',
      },
      listingSummary: String(parsed.listingSummary || fallback.listingSummary)
        .trim()
        .slice(0, 320),
      complianceMode: 'mls_strict',
      recommendedPresetId,
      recommendedStyles: fallback.recommendedStyles,
      rooms: aiRooms,
      deepDiveHighlights: aiDeepDives,
    }

    return {
      extracted,
      recommendedScope: buildScopeFromExtracted(extracted),
      usedAi: true,
    }
  } catch (err) {
    console.warn('[tourIntakeExtractor] Gemini extraction fell back to deterministic parser:', err)
    return {
      extracted: fallback,
      recommendedScope: buildScopeFromExtracted(fallback),
      usedAi: false,
    }
  }
}

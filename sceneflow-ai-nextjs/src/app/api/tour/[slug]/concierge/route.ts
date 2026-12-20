import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import {
  buildPublicDemoPropertyTourDTO,
  isPublicDemoTourSlug,
} from '@/lib/propertyTours/hostingPolicy'
import { loadPublishedTourFromVercelBlob } from '@/lib/propertyTours/vercelBlobStore'
import {
  DEFAULT_UNIT_BY_LANGUAGE,
  formatLocalizedArea,
  formatLocalizedListingPrice,
  normalizePropertyLanguageCode,
} from '@/lib/propertyTours/playerI18n'
import { generateText } from '@/lib/vertexai/gemini'
import {
  PROPERTY_LANGUAGE_PRESETS,
  type PropertyLanguageCode,
  type PropertyTourDTO,
} from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 45

async function loadPublicTour(slug: string): Promise<PropertyTourDTO | null> {
  if (isPublicDemoTourSlug(slug)) {
    return buildPublicDemoPropertyTourDTO(slug)
  }
  const blobTour = await loadPublishedTourFromVercelBlob(slug).catch(() => null)
  if (blobTour) return blobTour
  try {
    const [{ ensurePropertyToursSchema }, { PropertyTour }] = await Promise.all([
      import('@/lib/database/migratePropertyTours'),
      import('@/models'),
    ])
    await ensurePropertyToursSchema()
    const tour = await PropertyTour.findOne({ where: { slug, status: 'published' } })
    return tour ? tour.toDTO() : null
  } catch {
    return null
  }
}

function buildDeterministicConciergeFallback(
  tour: PropertyTourDTO,
  question: string,
  lang: PropertyLanguageCode
): { answer: string; citations: string[] } {
  const specs = tour.propertySpecs || {}
  const unit = DEFAULT_UNIT_BY_LANGUAGE[lang] ?? 'usd_sqft'
  const price = formatLocalizedListingPrice(specs, unit)
  const area = formatLocalizedArea(specs, unit)
  const q = question.toLowerCase()
  const citations: string[] = ['Listing Specs']
  const parts: string[] = []

  if (/school|park|commute|walk|beach|dining|transit|neighbor|周辺|学校|vecindario|ทำเล|学校|مدرسة/i.test(q)) {
    const nb = specs.neighborhoodProfile
    if (nb) {
      citations.push('Neighborhood Intelligence')
      const topPlaces = nb.places
        .slice(0, 3)
        .map((p) => `${p.name} (${p.walkMinutes ? `${p.walkMinutes} min walk` : p.driveMinutes ? `${p.driveMinutes} min drive` : p.distanceLabel})`)
        .join('; ')
      parts.push(nb.summaryByLanguage?.[lang] || nb.summary)
      if (topPlaces) parts.push(`Key nearby places: ${topPlaces}.`)
    }
  }

  if (/living|motion|declutter|stag|360|decor|バーチャル|วิดีโอ|despeje/i.test(q)) {
    citations.push('360° Rooms & Living Motion')
    const roomsWithLiving = tour.rooms
      .filter((r) => (r.room360?.livingExperiences?.length ?? 0) > 0)
      .map((r) => `${r.name} (${r.room360!.livingExperiences!.map((e) => e.label).join(', ')})`)
    if (roomsWithLiving.length > 0) {
      parts.push(`Active Living Experience motion clips are available in: ${roomsWithLiving.join('; ')}.`)
    }
    parts.push('Every True-Space 360° room opens on verified As-Is reality with Virtual Declutter and Decor-Only staging overlays.')
  }

  if (parts.length === 0) {
    const coreFacts = [
      `${tour.title}${tour.propertyAddress ? ` (${tour.propertyAddress})` : ''}`,
      price ? `Price: ${price}` : null,
      specs.beds || specs.baths ? `${specs.beds ?? '—'} Beds · ${specs.baths ?? '—'} Baths` : null,
      area ? `Area: ${area.value} ${area.label}` : null,
      specs.tenure ? `Tenure: ${specs.tenure}` : null,
      specs.hoaMonthlyUsd != null ? `HOA: $${specs.hoaMonthlyUsd}/mo` : null,
      specs.parkingSummary ? `Parking: ${specs.parkingSummary}` : null,
      specs.petPolicy ? `Pets: ${specs.petPolicy}` : null,
    ].filter(Boolean)
    parts.push(coreFacts.join(' · ') + '.')
    parts.push('For any additional disclosures or to schedule a private viewing, tap Request Private Showing below.')
  }

  return { answer: parts.join(' '), citations }
}

/**
 * POST /api/tour/[slug]/concierge
 *
 * 24/7 Multilingual AI Property Concierge grounded strictly in the listing's verified
 * specs, rooms, highlights, and Neighborhood Intelligence profile (zero hallucination).
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params
    const tour = await loadPublicTour(slug)
    if (!tour) {
      return NextResponse.json({ error: 'Tour not found' }, { status: 404 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      question?: string
      language?: string
      activeRoomId?: string
      sessionId?: string
    }
    const question = String(body.question || '').trim().slice(0, 400)
    if (question.length < 2) {
      return NextResponse.json({ error: 'Please enter a question about this property.' }, { status: 400 })
    }

    const lang: PropertyLanguageCode = normalizePropertyLanguageCode(body.language) ?? 'en'
    const langMeta =
      PROPERTY_LANGUAGE_PRESETS.find((l) => l.code === lang) ?? PROPERTY_LANGUAGE_PRESETS[0]
    const specs = tour.propertySpecs || {}
    const unit = DEFAULT_UNIT_BY_LANGUAGE[lang] ?? 'usd_sqft'
    const price = formatLocalizedListingPrice(specs, unit)
    const area = formatLocalizedArea(specs, unit)

    const groundedContext = {
      title: tour.title,
      address: tour.propertyAddress,
      localizedPrice: price,
      localizedArea: area ? `${area.value} ${area.label}` : null,
      beds: specs.beds,
      baths: specs.baths,
      yearBuilt: specs.yearBuilt,
      lotSize: specs.lotSize,
      tenure: specs.tenure,
      propertyType: specs.propertyType,
      hoaMonthlyUsd: specs.hoaMonthlyUsd,
      propertyTaxAnnualUsd: specs.propertyTaxAnnualUsd,
      parking: specs.parkingSummary,
      petPolicy: specs.petPolicy,
      rentalPolicy: specs.rentalPolicy,
      rooms: tour.rooms.map((r) => ({
        name: r.name,
        description: r.description,
        decorLayers: (r.room360?.decorLayers ?? []).map((l) => l.label),
        livingExperiences: (r.room360?.livingExperiences ?? []).map((e) => e.label),
        highlights: (r.highlights ?? []).map((h) => ({
          badge: h.badge,
          title: h.titleByLanguage?.[lang] || h.titleByLanguage?.en,
          summary: h.summaryByLanguage?.[lang] || h.summaryByLanguage?.en,
        })),
      })),
      neighborhood: specs.neighborhoodProfile || null,
    }

    let answer = ''
    let citations: string[] = ['Listing Specs']
    let usedAi = false

    try {
      const prompt = [
        `You are the 24/7 Multilingual AI Property Concierge for "${tour.title}".`,
        `Respond naturally, warmly, and concisely (2–4 sentences max) in ${langMeta.label} (${langMeta.nativeLabel}).`,
        'STRICT ANTI-HALLUCINATION RULE: Answer ONLY using the VERIFIED LISTING DATA JSON below. If the buyer asks about something not present in the JSON (e.g., exact roof age, recent inspection report, seller motivation, or exact utility bills), honestly state that this detail is not listed on the digital sheet and invite them to ask the listing agent via Request Private Showing.',
        `VERIFIED LISTING DATA:\n${JSON.stringify(groundedContext)}`,
        `BUYER QUESTION: ${question}`,
        'Return ONLY JSON matching: { "answer": "...", "citations": ["Listing Specs", "Neighborhood Intelligence"] }',
      ].join('\n\n')

      const res = await generateText(prompt, {
        temperature: 0.2,
        maxOutputTokens: 450,
        timeoutMs: 14000,
      })
      const raw = (res.text || '').trim()
      const fenced = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
      const parsed = JSON.parse(fenced ? fenced[1].trim() : raw) as {
        answer?: string
        citations?: string[]
      }
      if (parsed.answer && parsed.answer.trim().length > 5) {
        answer = parsed.answer.trim()
        citations =
          Array.isArray(parsed.citations) && parsed.citations.length > 0
            ? parsed.citations.slice(0, 4).map((c) => String(c).slice(0, 40))
            : ['Listing Specs']
        usedAi = true
      }
    } catch {
      const fb = buildDeterministicConciergeFallback(tour, question, lang)
      answer = fb.answer
      citations = fb.citations
    }

    if (!answer) {
      const fb = buildDeterministicConciergeFallback(tour, question, lang)
      answer = fb.answer
      citations = fb.citations
    }

    // Non-blocking analytics log for non-demo Postgres tours
    if (!isPublicDemoTourSlug(slug)) {
      void (async () => {
        try {
          const [{ ensurePropertyToursSchema }, { PropertyTour, sequelize }] = await Promise.all([
            import('@/lib/database/migratePropertyTours'),
            import('@/models'),
          ])
          await ensurePropertyToursSchema()
          const dbTour = await PropertyTour.findOne({ where: { slug }, attributes: ['id'] })
          await sequelize.query(
            `INSERT INTO property_tour_events
              (id, tour_id, slug, session_id, event_type, room_id, language, meta)
             VALUES
              (:id, :tourId, :slug, :sessionId, 'concierge_question', :roomId, :language, :meta::jsonb)`,
            {
              replacements: {
                id: crypto.randomUUID(),
                tourId: dbTour?.id ?? null,
                slug: slug.slice(0, 120),
                sessionId: String(body.sessionId || 'anon').slice(0, 120),
                roomId: body.activeRoomId ? String(body.activeRoomId).slice(0, 120) : null,
                language: lang,
                meta: JSON.stringify({ question: question.slice(0, 240) }),
              },
            }
          )
        } catch {
          /* ignore */
        }
      })()
    }

    return NextResponse.json({
      answer,
      citations,
      language: lang,
      usedAi,
    })
  } catch (error: any) {
    console.error('[POST /api/tour/[slug]/concierge] Error:', error)
    return NextResponse.json(
      { error: error?.message || 'Concierge temporarily unavailable' },
      { status: 500 }
    )
  }
}

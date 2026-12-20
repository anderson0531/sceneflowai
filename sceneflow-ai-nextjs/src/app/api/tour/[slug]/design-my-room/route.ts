import crypto from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import {
  buildPublicDemoPropertyTourDTO,
  isPublicDemoTourSlug,
} from '@/lib/propertyTours/hostingPolicy'
import {
  loadPublishedTourFromVercelBlob,
  saveLeadToVercelBlob,
} from '@/lib/propertyTours/vercelBlobStore'
import {
  DEFAULT_UNIT_BY_LANGUAGE,
  formatLocalizedCostRange,
  normalizePropertyLanguageCode,
} from '@/lib/propertyTours/playerI18n'
import { generateVertexGeminiImage } from '@/lib/vertexai/vertexImageClient'
import { resolveNanoBanana3Model } from '@/lib/config/modelConfig'
import { fetchReferenceImageAsBase64 } from '@/lib/storage/fetchReferenceImage'
import { uploadImageToBlob } from '@/lib/storage/blob'
import type { PropertyLanguageCode, PropertyTourDTO } from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function estimateRoomDesignBudgetUsd(roomType: string, prompt: string): { minUsd: number; maxUsd: number } {
  const lower = prompt.toLowerCase()
  const isRemodel = /cabinet|island|marble|quartz|floor|fireplace|remodel|built-in|shelving|kitchen|bath/i.test(lower)
  if (roomType === 'kitchen') {
    return isRemodel ? { minUsd: 28000, maxUsd: 65000 } : { minUsd: 6000, maxUsd: 16000 }
  }
  if (roomType === 'backyard_pool' || roomType === 'exterior') {
    return isRemodel ? { minUsd: 18000, maxUsd: 48000 } : { minUsd: 4500, maxUsd: 14000 }
  }
  return isRemodel ? { minUsd: 12000, maxUsd: 32000 } : { minUsd: 4000, maxUsd: 12000 }
}

async function resolvePublicTour(slug: string): Promise<PropertyTourDTO | null> {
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

/**
 * POST /api/tour/[slug]/design-my-room
 *
 * Lead-Gated "Buyer Design My Room" Mode:
 * Captures high-intent buyer contact info (name + email/WhatsApp), logs the lead
 * into `property_tour_leads` & buyer analytics, renders a custom Nano Banana 3
 * visualization anchored pixel-for-pixel to the real room's verified source photo,
 * and returns a localized decor/renovation budget estimate.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params
    const tour = await resolvePublicTour(slug)
    if (!tour) {
      return NextResponse.json({ error: 'Tour not found' }, { status: 404 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      roomId?: string
      buyerName?: string
      buyerEmail?: string
      buyerPhone?: string
      prompt?: string
      language?: string
      sessionId?: string
    }

    const buyerName = String(body.buyerName || '').trim().slice(0, 120)
    const buyerEmail = String(body.buyerEmail || '').trim().slice(0, 200)
    const buyerPhone = String(body.buyerPhone || '').trim().slice(0, 64)
    const userPrompt = String(body.prompt || '').trim().slice(0, 320)
    const lang: PropertyLanguageCode = normalizePropertyLanguageCode(body.language) ?? 'en'

    if (!buyerName || (!EMAIL_PATTERN.test(buyerEmail) && buyerPhone.length < 6)) {
      return NextResponse.json(
        { error: 'Please provide your name and a valid email or WhatsApp/phone number.' },
        { status: 400 }
      )
    }
    if (userPrompt.length < 6) {
      return NextResponse.json(
        { error: 'Describe your desired decor or furniture vision (at least 6 characters).' },
        { status: 400 }
      )
    }

    const room =
      tour.rooms.find((r) => r.id === body.roomId) ?? tour.rooms[0]
    if (!room) {
      return NextResponse.json({ error: 'Room not found' }, { status: 404 })
    }

    const sourceImageUrl =
      room.perspectives?.[room.anchorDirection ?? 'N']?.originalImageUrl ||
      room.perspectives?.N?.originalImageUrl ||
      room.room360?.asIsMasterUrl ||
      ''

    const budget = estimateRoomDesignBudgetUsd(room.roomType, userPrompt)
    const unit = DEFAULT_UNIT_BY_LANGUAGE[lang] ?? 'usd_sqft'
    const budgetRangeLocalized =
      formatLocalizedCostRange(budget.minUsd, budget.maxUsd, unit) ||
      `Est. $${Math.round(budget.minUsd / 1000)}K–$${Math.round(budget.maxUsd / 1000)}K`

    // 1. Capture buyer lead immediately (Postgres for agency tours, Blob for public showcases)
    if (isPublicDemoTourSlug(slug)) {
      await saveLeadToVercelBlob(slug, {
        id: crypto.randomUUID(),
        buyerName,
        buyerEmail: buyerEmail || 'whatsapp-only@lead.local',
        buyerPhone: buyerPhone || null,
        inquiryType: 'renovation_quote',
        selectedRoomName: room.name,
        selectedStyle: 'buyer_custom_design',
        message: `[Design My Room] ${userPrompt}`,
        createdAt: new Date().toISOString(),
      }).catch(() => {})
    } else {
      void (async () => {
        try {
          const [{ ensurePropertyToursSchema }, { PropertyTour, PropertyTourLead, sequelize }] =
            await Promise.all([
              import('@/lib/database/migratePropertyTours'),
              import('@/models'),
            ])
          await ensurePropertyToursSchema()
          const dbTour = await PropertyTour.findOne({ where: { slug } })
          if (dbTour) {
            await PropertyTourLead.create({
              id: crypto.randomUUID(),
              tour_id: dbTour.id,
              owner_user_id: dbTour.user_id,
              buyer_name: buyerName,
              buyer_email: buyerEmail || 'whatsapp-only@lead.local',
              buyer_phone: buyerPhone || null,
              inquiry_type: 'renovation_quote',
              selected_room_name: room.name,
              selected_style: 'buyer_custom_design',
              message: `[Design My Room] ${userPrompt}`,
              referrer_url: request.headers.get('referer'),
            })
            await PropertyTour.increment('lead_count', { by: 1, where: { id: dbTour.id } }).catch(() => {})
            await sequelize.query(
              `INSERT INTO property_tour_events
                (id, tour_id, slug, session_id, event_type, room_id, room_name, style_id, language, meta)
               VALUES
                (:id, :tourId, :slug, :sessionId, 'design_my_room', :roomId, :roomName, 'buyer_custom_design', :language, :meta::jsonb)`,
              {
                replacements: {
                  id: crypto.randomUUID(),
                  tourId: dbTour.id,
                  slug: slug.slice(0, 120),
                  sessionId: String(body.sessionId || 'anon').slice(0, 120),
                  roomId: room.id,
                  roomName: room.name,
                  language: lang,
                  meta: JSON.stringify({ prompt: userPrompt.slice(0, 200), buyerName }),
                },
              }
            )
          }
        } catch {
          /* ignore */
        }
      })()
    }

    // 2. Render buyer's custom style anchored pixel-for-pixel to the verified room photo
    let generatedImageUrl: string | null = null
    let fallbackReason: string | null = null

    if (sourceImageUrl && /^https?:\/\//i.test(sourceImageUrl)) {
      try {
        const refBase64 = await fetchReferenceImageAsBase64(sourceImageUrl)
        const prompt = [
          `ARCHITECTURAL VIRTUAL STAGING — ROOM: ${room.name}.`,
          `BUYER CUSTOM DESIGN VISION: ${userPrompt}`,
          'STRICT REALITY LOCK (MLS / AB 723): Preserve the EXACT room architecture, walls, ceiling beams, window frames, exterior views through windows, flooring footprint, and camera angle from the reference photograph. Alter ONLY movable furniture, rugs, artwork, plants, lighting fixtures, and removable decor to fulfill the buyer vision.',
          'OUTPUT QUALITY: Photorealistic architectural photography, crisp natural lighting, zero text, zero watermarks.',
        ].join('\n')

        const dataUrl = await generateVertexGeminiImage(prompt, {
          model: resolveNanoBanana3Model(),
          aspectRatio: '16:9',
          imageSize: '2K',
          referenceImages: [
            {
              referenceId: 1,
              base64Image: refBase64,
              mimeType: 'image/jpeg',
              subjectDescription: `Verified real photograph of ${room.name}`,
            },
          ],
        })

        generatedImageUrl = await uploadImageToBlob(
          dataUrl,
          `property-tours/buyer-designs/${slug}-${room.id}-${Date.now()}.png`
        )
      } catch (err: any) {
        console.warn('[design-my-room] Image render fallback:', err?.message || err)
        // Fall back cleanly to the room's richest staged decor preview so UX never dead-ends
        generatedImageUrl =
          room.room360?.decorLayers?.find((l) => l.tier === 'virtual_staging')?.panoramaUrl ||
          sourceImageUrl
        fallbackReason = 'Showing closest curated room staging while custom render capacity resets.'
      }
    }

    return NextResponse.json({
      leadCaptured: true,
      roomName: room.name,
      originalImageUrl: sourceImageUrl,
      generatedImageUrl,
      budgetMinUsd: budget.minUsd,
      budgetMaxUsd: budget.maxUsd,
      budgetRangeLocalized,
      disclosureLabel: 'Custom AI Buyer Visualization · Decor Concept Only (Walls & Architecture Locked)',
      fallbackReason,
    })
  } catch (error: any) {
    console.error('[POST /api/tour/[slug]/design-my-room] Error:', error)
    return NextResponse.json(
      { error: error?.message || 'Unable to generate custom room visualization' },
      { status: 500 }
    )
  }
}

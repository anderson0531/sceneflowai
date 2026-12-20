import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { put } from '@vercel/blob'
import { authOptions } from '@/lib/auth'
import { PropertyTour } from '@/models'
import { resolveUser } from '@/lib/userHelper'
import { ensurePropertyToursSchema } from '@/lib/database/migratePropertyTours'
import { CreditService } from '@/services/CreditService'
import { generateText } from '@/lib/vertexai/gemini'
import { synthesizeGoogleChirp3Mp3 } from '@/lib/tts/googleChirp3Tts'
import { TOUR_PRICING_UNIT_CREDITS } from '@/lib/propertyTours/tourPricingCalculator'
import { ALL_PROPERTY_LANGUAGE_CODES } from '@/lib/propertyTours/globalPlayerLanguages'
import type { PropertyLanguageCode } from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

const ALLOWED_LANGS = new Set<PropertyLanguageCode>(ALL_PROPERTY_LANGUAGE_CODES)
const LANG_DISPLAY_NAME: Record<PropertyLanguageCode, string> = {
  en: 'English',
  es: 'Spanish (natural, warm real estate walkthrough tone)',
  ja: 'Japanese (polite desu/masu architectural real estate narration)',
  th: 'Thai (natural, polite luxury real estate narration)',
  zh: 'Simplified Mandarin Chinese (warm, refined architectural real estate walkthrough tone)',
  ar: 'Modern Standard Arabic (refined luxury real estate walkthrough tone)',
  fr: 'French (elegant architectural real estate narration)',
  de: 'German (clear, refined real estate walkthrough tone)',
  ko: 'Korean (polite haeyoche/hapsyoche architectural real estate narration)',
  pt: 'Brazilian Portuguese (warm, polished real estate walkthrough tone)',
  ru: 'Russian (refined, natural luxury real estate narration)',
}

async function translateNarrationScript(
  englishScript: string,
  targetLang: PropertyLanguageCode
): Promise<string> {
  if (targetLang === 'en') return englishScript
  try {
    const res = await generateText(
      `Translate the following real estate room narration into ${LANG_DISPLAY_NAME[targetLang]}. Keep it concise, warm, strictly factual to the architecture described, and ready for spoken voiceover. Return ONLY the translated narration text with no quotes or preamble.\n\n${englishScript}`,
      {
        temperature: 0.2,
        maxOutputTokens: 400,
        timeoutMs: 15000,
      }
    )
    const translated = (res.text || '').trim()
    if (translated.length >= 10) return translated.slice(0, 800)
  } catch (err) {
    console.warn(`[generate-narration] Translation fallback for ${targetLang}:`, err)
  }
  return englishScript
}

/**
 * POST /api/property-tours/[tourId]/rooms/[roomId]/generate-narration
 *
 * Synthesizes studio Chirp 3 HD multilingual room narration MP3s (EN / ES / JA / TH),
 * uploads them to Vercel Blob, and attaches them to `room.narrationByLanguage`.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tourId: string; roomId: string }> }
) {
  try {
    const session = (await getServerSession(authOptions as any)) as {
      user?: { id?: string; email?: string | null }
    } | null
    const rawId = session?.user?.id || session?.user?.email
    if (!rawId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const user = await resolveUser(rawId)
    const { tourId, roomId } = await context.params
    await ensurePropertyToursSchema()

    const tour = await PropertyTour.findOne({ where: { id: tourId, user_id: user.id } })
    if (!tour) {
      return NextResponse.json({ error: 'Property tour not found' }, { status: 404 })
    }

    const rooms = Array.isArray(tour.blueprint_rooms) ? [...tour.blueprint_rooms] : []
    const roomIdx = rooms.findIndex((r) => r.id === roomId)
    if (roomIdx === -1) {
      return NextResponse.json({ error: 'Room not found on this tour' }, { status: 404 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      languages?: PropertyLanguageCode[]
      scriptsByLanguage?: Partial<Record<PropertyLanguageCode, string>>
    }

    const requestedLanguages: PropertyLanguageCode[] = Array.from(
      new Set(
        (Array.isArray(body.languages) && body.languages.length > 0 ? body.languages : ['en']).filter(
          (l): l is PropertyLanguageCode => ALLOWED_LANGS.has(l)
        )
      )
    )
    if (requestedLanguages.length === 0) {
      return NextResponse.json({ error: 'Select at least one supported language (en, es, ja, th).' }, { status: 400 })
    }

    const room = { ...rooms[roomIdx] }
    const existingTracks = { ...(room.narrationByLanguage || {}) }

    const baseEnScript = (
      body.scriptsByLanguage?.en ||
      existingTracks.en?.script ||
      `Welcome to the ${room.name}. ${room.description || 'Explore this room in eye-level 360 degrees and compare verified As-Is reality with Virtual Declutter and Staging.'}`
    )
      .trim()
      .slice(0, 750)

    const generatedLanguages: PropertyLanguageCode[] = []
    const errors: string[] = []
    let totalCreditsCharged = 0

    for (const lang of requestedLanguages) {
      const unitCredits = TOUR_PRICING_UNIT_CREDITS.narrationPerRoomPerLanguage
      try {
        const hasCredits = await CreditService.ensureCredits(user.id, unitCredits)
        if (!hasCredits) {
          errors.push(`${lang.toUpperCase()}: Insufficient credits (${unitCredits} cr required)`)
          continue
        }

        const scriptText =
          (body.scriptsByLanguage?.[lang] || existingTracks[lang]?.script || '').trim() ||
          (await translateNarrationScript(baseEnScript, lang))

        const mp3Buf = await synthesizeGoogleChirp3Mp3(scriptText, lang, {
          speakingRate: 0.96,
          timeoutMs: 25000,
        })

        const blob = await put(
          `property-tours/${tour.id}/${room.id}/narration-${lang}-${Date.now()}.mp3`,
          mp3Buf,
          {
            access: 'public',
            contentType: 'audio/mpeg',
            addRandomSuffix: true,
          }
        )

        await CreditService.charge(
          user.id,
          unitCredits,
          'ai_usage',
          `property_tour_narration:${tour.id}:${room.id}:${lang}:${Date.now()}`,
          {
            operation: 'property_tour_room_narration',
            tourId: tour.id,
            roomId: room.id,
            language: lang,
          }
        )

        totalCreditsCharged += unitCredits
        existingTracks[lang] = {
          script: scriptText,
          audioUrl: blob.url,
        }
        generatedLanguages.push(lang)
      } catch (err: any) {
        console.error(`[generate-narration] Failed for ${room.id}/${lang}:`, err)
        errors.push(`${lang.toUpperCase()}: ${err?.message || 'TTS generation failed'}`)
      }
    }

    room.narrationByLanguage = existingTracks
    rooms[roomIdx] = room
    tour.blueprint_rooms = rooms
    tour.total_generation_credits =
      Number(tour.total_generation_credits || 0) + totalCreditsCharged
    tour.changed('blueprint_rooms', true)
    await tour.save()

    return NextResponse.json({
      tour: tour.toDTO(),
      room,
      generatedLanguages,
      totalCreditsCharged,
      errors,
    })
  } catch (error: any) {
    console.error('[POST /api/property-tours/[tourId]/rooms/[roomId]/generate-narration] Error:', error)
    return NextResponse.json(
      { error: 'Failed to generate room narration', message: error?.message },
      { status: 500 }
    )
  }
}

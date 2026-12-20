import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { PropertyTour } from '@/models'
import { resolveUser } from '@/lib/userHelper'
import { ensurePropertyToursSchema } from '@/lib/database/migratePropertyTours'
import { buildPropertyTourUrls } from '@/lib/propertyTours/hostingPolicy'
import { buildSocialReelStoryboard } from '@/lib/propertyTours/socialReelGenerator'
import { normalizePropertyLanguageCode } from '@/lib/propertyTours/globalPlayerLanguages'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * POST /api/property-tours/[tourId]/social-reel
 *
 * 1-Click Vertical Social Reel Factory (9:16 TikTok / Instagram Reels / YouTube Shorts /
 * WhatsApp & LINE Teasers). Compiles timed shots from existing verified 360° rooms +
 * Living Experience clips + Chirp 3 HD narration + SRT subtitles at ZERO extra video API cost.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tourId: string }> }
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
    const { tourId } = await context.params
    await ensurePropertyToursSchema()

    const tour = await PropertyTour.findOne({ where: { id: tourId, user_id: user.id } })
    if (!tour) {
      return NextResponse.json({ error: 'Property tour not found' }, { status: 404 })
    }

    const body = (await request.json().catch(() => ({}))) as {
      language?: string
      includeLivingClips?: boolean
    }
    const language = normalizePropertyLanguageCode(body.language) ?? 'en'
    const origin = new URL(request.url).origin
    const urls = buildPropertyTourUrls(tour.slug, origin)

    const reel = buildSocialReelStoryboard(tour.toDTO(), {
      language,
      includeLivingClips: body.includeLivingClips !== false,
      shareUrl: urls.shareUrl,
    })

    return NextResponse.json({ reel })
  } catch (error: any) {
    console.error('[POST /api/property-tours/[tourId]/social-reel] Error:', error)
    return NextResponse.json(
      { error: error?.message || 'Failed to build social reel storyboard' },
      { status: 500 }
    )
  }
}

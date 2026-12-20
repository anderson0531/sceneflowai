import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import JSZip from 'jszip'
import { authOptions } from '@/lib/auth'
import { PropertyTour } from '@/models'
import { resolveUser } from '@/lib/userHelper'
import { ensurePropertyToursSchema } from '@/lib/database/migratePropertyTours'
import { buildPropertyTourUrls } from '@/lib/propertyTours/hostingPolicy'
import { getRoomSourcePhotos } from '@/lib/propertyTours/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

async function safeFetchBuffer(url: string): Promise<{ buffer: Buffer; ext: string } | null> {
  if (!url || !/^https?:\/\//i.test(url)) return null
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) return null
    const ct = res.headers.get('content-type') || 'image/jpeg'
    const ext = ct.includes('webp')
      ? 'webp'
      : ct.includes('png')
        ? 'png'
        : 'jpg'
    const buf = Buffer.from(await res.arrayBuffer())
    return { buffer: buf, ext }
  } catch {
    return null
  }
}

function sanitizeFilename(input: string): string {
  return (input || 'room')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'room'
}

/**
 * GET /api/property-tours/[tourId]/compliance-pack
 *
 * Exports a turnkey MLS / NAR Article 12 / California AB 723 Compliance ZIP containing:
 * - `AB723_MLS_DISCLOSURE.txt` (human-readable brokerage disclosure & direct unedited original URL)
 * - `COMPLIANCE_MANIFEST.json` (room-by-room source photo & virtual staging provenance audit)
 * - `01_UNEDITED_ORIGINALS/` (raw customer room photographs)
 * - `02_TRUE_SPACE_360_AND_STAGED/` (As-Is 360° Masters & clearly labeled Virtually Staged layers)
 */
export async function GET(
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

    const dto = tour.toDTO()
    const origin = new URL(request.url).origin
    const urls = buildPropertyTourUrls(dto.slug, origin)

    const zip = new JSZip()
    const originalsDir = zip.folder('01_UNEDITED_ORIGINALS')!
    const panoDir = zip.folder('02_TRUE_SPACE_360_AND_STAGED')!
    const preppedDir = zip.folder('03_AUTO_PREPPED_2D_MLS_PHOTOS')!

    const manifestRooms: Array<Record<string, unknown>> = []

    for (const room of dto.rooms) {
      const roomSlug = sanitizeFilename(room.name)
      const sourcePhotos = getRoomSourcePhotos(room)
      const exportedOriginals: Array<{ angle: string; file: string; url: string }> = []
      const exportedPanos: Array<{
        tier: string
        style: string
        disclosure: string
        file: string
        url: string
      }> = []

      for (const photo of sourcePhotos) {
        const fetched = await safeFetchBuffer(photo.url)
        if (!fetched) continue
        const fileName = `${roomSlug}_${photo.direction.toLowerCase()}_UNEDITED_ORIGINAL.${fetched.ext}`
        originalsDir.file(fileName, fetched.buffer)
        exportedOriginals.push({
          angle: photo.angleLabel,
          file: `01_UNEDITED_ORIGINALS/${fileName}`,
          url: photo.url,
        })
      }

      const layers = room.room360?.decorLayers ?? []
      if (layers.length > 0) {
        for (const layer of layers) {
          const fetched = await safeFetchBuffer(layer.panoramaUrl)
          if (!fetched) continue
          const tag = layer.isVirtuallyModified
            ? layer.tier === 'remodel_concept'
              ? 'CONCEPTUAL_REMODEL_VISION'
              : layer.tier === 'declutter'
                ? 'VIRTUALLY_DECLUTTERED'
                : 'VIRTUALLY_STAGED_DECOR_ONLY'
            : 'AS_IS_REAL_CAPTURE_360'
          const fileName = `${roomSlug}_360_${layer.style}_${tag}.${fetched.ext}`
          panoDir.file(fileName, fetched.buffer)
          exportedPanos.push({
            tier: layer.tier,
            style: layer.style,
            disclosure: layer.disclosureLabel,
            file: `02_TRUE_SPACE_360_AND_STAGED/${fileName}`,
            url: layer.panoramaUrl,
          })
        }
      } else if (room.panorama360Url) {
        const fetched = await safeFetchBuffer(room.panorama360Url)
        if (fetched) {
          const fileName = `${roomSlug}_360_PANORAMA.${fetched.ext}`
          panoDir.file(fileName, fetched.buffer)
          exportedPanos.push({
            tier: 'virtual_staging',
            style: 'legacy',
            disclosure: 'Virtually Staged · Concept Visualization',
            file: `02_TRUE_SPACE_360_AND_STAGED/${fileName}`,
            url: room.panorama360Url,
          })
        }
      }

      const exportedPrepped: Array<{ preset: string; direction: string; disclosure: string; file: string; url: string }> = []
      for (const prep of room.room360?.autoPreppedPhotos ?? []) {
        const fetched = await safeFetchBuffer(prep.enhancedUrl)
        if (!fetched) continue
        const fileName = `${roomSlug}_${prep.direction.toLowerCase()}_${prep.preset.toUpperCase()}.${fetched.ext}`
        preppedDir.file(fileName, fetched.buffer)
        exportedPrepped.push({
          preset: prep.preset,
          direction: prep.direction,
          disclosure: prep.disclosureLabel,
          file: `03_AUTO_PREPPED_2D_MLS_PHOTOS/${fileName}`,
          url: prep.enhancedUrl,
        })
      }

      manifestRooms.push({
        roomId: room.id,
        roomName: room.name,
        captureMode: room.room360?.captureMode ?? 'four_photo_nb3',
        asIsApprovedAt: room.room360?.asIsApprovedAt ?? null,
        seamHealed: room.room360?.seamHealed ?? false,
        seamL1Delta: room.room360?.seamL1Delta ?? null,
        uneditedOriginals: exportedOriginals,
        panoramas360: exportedPanos,
        autoPrepped2dPhotos: exportedPrepped,
      })
    }

    const generatedAt = new Date().toISOString()
    const disclosureTxt = [
      'MLS / NAR ARTICLE 12 & CALIFORNIA AB 723 COMPLIANCE PACK',
      '========================================================',
      `Property Title:       ${dto.title}`,
      `Address:              ${dto.propertyAddress || 'Not specified'}`,
      `Compliance Mode:      ${dto.propertySpecs?.complianceMode || 'mls_strict'}`,
      `Agency/Brokerage:     ${dto.branding?.agencyName || 'White-Label Brokerage'}`,
      `Listing Agent:        ${dto.branding?.agentName || 'Not specified'}`,
      `MLS Unbranded Link:   ${urls.unbrandedUrl}  (Use this URL in MLS / Zillow / Realtor.com / Redfin Virtual Tour fields)`,
      `Branded Marketing:    ${urls.shareUrl}  (Use for YouTube, Social Media, Email, WhatsApp/LINE & Brokerage Site)`,
      `Generated At:         ${generatedAt}`,
      '',
      'RECOMMENDED LISTING DISCLOSURE COPY:',
      dto.branding?.disclosureText ||
        'Some interior images and 360° views include virtual staging (movable decor and furnishings only) or virtual decluttering for visualization purposes. Unedited original property photographs are preserved and accessible directly via the interactive tour URL above and in the 01_UNEDITED_ORIGINALS folder of this archive.',
      '',
      'ROOMS INCLUDED:',
      ...manifestRooms.map(
        (r: any, idx) =>
          `${idx + 1}. ${r.roomName} — ${r.uneditedOriginals.length} unedited original(s), ${r.panoramas360.length} 360° layer(s), ${r.autoPrepped2dPhotos.length} auto-prepped 2D MLS photo(s)`
      ),
    ].join('\n')

    zip.file('AB723_MLS_DISCLOSURE.txt', disclosureTxt)
    zip.file(
      'COMPLIANCE_MANIFEST.json',
      JSON.stringify(
        {
          schemaVersion: 'true-space-360-compliance-v2',
          generatedAt,
          tourId: dto.id,
          slug: dto.slug,
          title: dto.title,
          propertyAddress: dto.propertyAddress,
          complianceMode: dto.propertySpecs?.complianceMode || 'mls_strict',
          shareUrl: urls.shareUrl,
          unbrandedMlsUrl: urls.unbrandedUrl,
          embedUrl: urls.embedUrl,
          unbrandedEmbedUrl: urls.unbrandedEmbedUrl,
          rooms: manifestRooms,
        },
        null,
        2
      )
    )

    const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
    const downloadName = `${sanitizeFilename(dto.slug || dto.title)}-mls-compliance-pack.zip`

    return new NextResponse(Buffer.from(zipBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${downloadName}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error: any) {
    console.error('[GET /api/property-tours/[tourId]/compliance-pack] Error:', error)
    return NextResponse.json(
      { error: 'Failed to generate MLS compliance pack', message: error?.message },
      { status: 500 }
    )
  }
}

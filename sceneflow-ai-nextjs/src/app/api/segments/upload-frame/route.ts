import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getPublicBlobToken, uploadImageToBlob } from '@/lib/storage/blob'
import { uploadBase64ImageToGCS } from '@/lib/storage/gcsAssets'

export const runtime = 'nodejs'

/**
 * Simple frame upload endpoint for client-side video frame extraction.
 * Unlike /api/scene/upload-image, this:
 * - Accepts base64 images from client-side canvas extraction
 * - Does NOT require database updates (frames are used for I2V/FTV continuity)
 * - Does NOT require sharp for image processing (client already extracts as JPEG)
 * - Uploads to public Vercel Blob (permanent non-expiring URL, matching beat stills)
 *   with fallback to GCS only when Vercel Blob is not configured.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const { image, filename, projectId } = body

    if (!image || !filename) {
      console.error('[Upload Frame] Missing required fields:', { hasImage: !!image, hasFilename: !!filename })
      return NextResponse.json({ error: 'Missing required fields: image and filename' }, { status: 400 })
    }

    // Parse base64 image - handle both with and without data URL prefix
    let base64Data = image
    
    if (image.startsWith('data:')) {
      const matches = image.match(/^data:([^;]+);base64,(.+)$/)
      if (matches) {
        base64Data = matches[2]
      } else {
        console.error('[Upload Frame] Invalid data URL format')
        return NextResponse.json({ error: 'Invalid image data format' }, { status: 400 })
      }
    }

    // Validate base64 data
    const buffer = Buffer.from(base64Data, 'base64')
    if (buffer.length === 0) {
      console.error('[Upload Frame] Empty buffer after base64 decode')
      return NextResponse.json({ error: 'Invalid image data - empty buffer' }, { status: 400 })
    }

    const safeBaseName = String(filename)
      .replace(/[^a-zA-Z0-9._/-]/g, '-')
      .replace(/^\/+/, '')
      .replace(/\//g, '-')
      .replace(/\.jpe?g$/i, '')
    const stampedFilename = `${safeBaseName || 'clip-last-frame'}-${Date.now()}.jpg`
    const resolvedProjectId =
      typeof projectId === 'string' && projectId.trim() ? projectId.trim() : 'default'

    console.log(`[Upload Frame] Uploading frame: ${stampedFilename}, size: ${Math.round(buffer.length / 1024)}KB`)

    let uploadedUrl: string
    if (getPublicBlobToken()) {
      uploadedUrl = await uploadImageToBlob(
        image,
        `frames/${stampedFilename}`,
        resolvedProjectId
      )
    } else {
      const result = await uploadBase64ImageToGCS(image, {
        projectId: resolvedProjectId,
        category: 'images',
        subcategory: 'frames',
        filename: stampedFilename,
      })
      uploadedUrl = result.url
    }

    console.log(`[Upload Frame] Upload successful: ${uploadedUrl.substring(0, 60)}...`)

    return NextResponse.json({ 
      success: true, 
      url: uploadedUrl 
    })
  } catch (error: any) {
    console.error('[Upload Frame] Error:', error.message, error.stack)
    return NextResponse.json(
      { error: error.message || 'Upload failed' }, 
      { status: 500 }
    )
  }
}

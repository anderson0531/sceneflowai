/**
 * Scene Render Callback API Route
 * 
 * POST /api/scene/[sceneId]/render/callback
 * 
 * Called by Cloud Run FFmpeg renderer when:
 * - Job starts processing
 * - Job completes successfully  
 * - Job fails with error
 * 
 * Updates the job status in the shared store.
 */

import { NextRequest, NextResponse } from 'next/server'
import { put } from '@vercel/blob'
import { getJobStatus, setJobStatus, updateJobStatus } from '@/lib/render/jobStatusStore'
import { getSignedDownloadUrl } from '@/lib/gcs/renderStorage'
import { recordSceneRenderCallback } from '@/lib/jobs/sceneRenderJob'

export const maxDuration = 120
export const runtime = 'nodejs'

async function promoteSignedGcsToVercelBlob(
  signedUrl: string,
  sceneId: string,
  jobId: string
): Promise<{ url: string; promoted: boolean }> {
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    return { url: signedUrl, promoted: false }
  }
  if (!signedUrl.includes('storage.googleapis.com')) {
    return { url: signedUrl, promoted: !signedUrl.startsWith('gs://') }
  }
  try {
    const upstream = await fetch(signedUrl)
    if (!upstream.ok || !upstream.body) {
      console.warn(
        `[SceneRenderCallback] Could not stream GCS render to Blob (HTTP ${upstream.status}) for job ${jobId}`
      )
      return { url: signedUrl, promoted: false }
    }
    const contentType = upstream.headers.get('content-type') || 'video/mp4'
    const safeScene = sceneId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'scene'
    const pathname = `renders/${safeScene}-${jobId}.mp4`
    const uploaded = await put(pathname, upstream.body, {
      access: 'public',
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
    })
    console.log(`[SceneRenderCallback] Promoted render ${jobId} server-side to Blob: ${uploaded.url}`)
    return { url: uploaded.url, promoted: true }
  } catch (err) {
    console.warn(
      `[SceneRenderCallback] Server-side Blob promotion failed for ${jobId}, retaining signed URL fallback:`,
      err instanceof Error ? err.message : err
    )
    return { url: signedUrl, promoted: false }
  }
}

interface RenderCallbackPayload {
  jobId: string
  status: 'PROCESSING' | 'COMPLETED' | 'FAILED'
  progress: number
  outputUrl?: string
  error?: string
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sceneId: string }> }
) {
  try {
    const { sceneId } = await params
    const payload: RenderCallbackPayload = await request.json()
    
    console.log(`[SceneRenderCallback] Received callback for scene ${sceneId}:`, {
      jobId: payload.jobId,
      status: payload.status,
      progress: payload.progress,
    })
    
    // Validate required fields
    if (!payload.jobId || !payload.status) {
      return NextResponse.json(
        { error: 'jobId and status are required' },
        { status: 400 }
      )
    }
    
    // Convert gs:// URL to signed HTTPS URL if needed, then promote server-side to permanent Vercel Blob
    let downloadUrl = payload.outputUrl
    let promoted = false
    if (downloadUrl && downloadUrl.startsWith('gs://')) {
      console.log(`[SceneRenderCallback] Converting gs:// URL to signed URL for job ${payload.jobId}`)
      try {
        const signedUrl = await getSignedDownloadUrl(payload.jobId)
        if (signedUrl) {
          downloadUrl = signedUrl
          console.log(`[SceneRenderCallback] Generated signed URL for job ${payload.jobId}`)
        } else {
          console.warn(`[SceneRenderCallback] Could not generate signed URL, file may not exist yet`)
        }
      } catch (error) {
        console.error(`[SceneRenderCallback] Failed to generate signed URL:`, error)
      }
    }

    if (payload.status === 'COMPLETED' && downloadUrl && downloadUrl.startsWith('https://')) {
      const promo = await promoteSignedGcsToVercelBlob(downloadUrl, sceneId, payload.jobId)
      downloadUrl = promo.url
      promoted = promo.promoted
    }
    
    // Update job status in store
    const existingJob = getJobStatus(payload.jobId)
    
    if (existingJob) {
      updateJobStatus(payload.jobId, {
        status: payload.status,
        progress: payload.progress,
        downloadUrl: downloadUrl,
        error: payload.error,
      })
      
      console.log(`[SceneRenderCallback] Updated job ${payload.jobId} status to ${payload.status}`)
    } else {
      // Job not in memory - create entry
      setJobStatus(payload.jobId, {
        status: payload.status,
        progress: payload.progress,
        downloadUrl: downloadUrl,
        error: payload.error,
        createdAt: new Date().toISOString(),
      })
      
      console.log(`[SceneRenderCallback] Created job ${payload.jobId} with status ${payload.status}`)
    }
    
    // Log completion/failure and settle the background job the studio polls.
    if (payload.status === 'COMPLETED') {
      console.log(`[SceneRenderCallback] ✅ Job ${payload.jobId} completed successfully`)
      console.log(`[SceneRenderCallback] Download URL: ${payload.outputUrl}`)
      await recordSceneRenderCallback({
        renderJobId: payload.jobId,
        phase: 'completed',
        progress: payload.progress,
        downloadUrl,
        promoted,
      })
    } else if (payload.status === 'FAILED') {
      console.error(`[SceneRenderCallback] ❌ Job ${payload.jobId} failed: ${payload.error}`)
      await recordSceneRenderCallback({
        renderJobId: payload.jobId,
        phase: 'failed',
        progress: payload.progress,
        error: payload.error,
      })
    } else {
      await recordSceneRenderCallback({
        renderJobId: payload.jobId,
        phase: 'progress',
        progress: payload.progress,
      })
    }
    
    return NextResponse.json({
      success: true,
      message: `Job status updated to ${payload.status}`,
    })
    
  } catch (error) {
    console.error('[SceneRenderCallback] Error processing callback:', error)
    return NextResponse.json(
      { error: 'Failed to process callback' },
      { status: 500 }
    )
  }
}

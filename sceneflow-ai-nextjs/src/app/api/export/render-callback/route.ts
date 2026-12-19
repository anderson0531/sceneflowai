/**
 * Render Job Callback API Route
 * 
 * POST /api/export/render-callback
 * 
 * Called by the Cloud Run FFmpeg renderer to update job status.
 * This endpoint is called when rendering starts, progresses, completes, or fails.
 */

import { NextRequest, NextResponse } from 'next/server';
import RenderJob, { RenderJobStatus } from '@/models/RenderJob';
import Project from '@/models/Project';

interface CallbackPayload {
  jobId: string;
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  progress?: number;
  outputPath?: string;
  downloadUrl?: string;
  error?: string;
  encoder?: string;
  renderDurationMs?: number;
}

// Simple API key validation for callback security
function validateCallbackAuth(request: NextRequest): boolean {
  const authHeader = request.headers.get('Authorization');
  const expectedKey = process.env.RENDER_CALLBACK_API_KEY;
  
  if (!expectedKey) {
    console.warn('[Render Callback] RENDER_CALLBACK_API_KEY not set, accepting all callbacks');
    return true;
  }
  
  if (!authHeader) {
    return false;
  }
  
  const [scheme, token] = authHeader.split(' ');
  return scheme === 'Bearer' && token === expectedKey;
}

export async function POST(request: NextRequest) {
  try {
    // Validate authentication
    if (!validateCallbackAuth(request)) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await request.json() as CallbackPayload;
    const { jobId, status, progress, outputPath, downloadUrl, error, encoder, renderDurationMs } = body;

    if (!jobId) {
      return NextResponse.json(
        { error: 'Missing required field: jobId' },
        { status: 400 }
      );
    }

    if (!status) {
      return NextResponse.json(
        { error: 'Missing required field: status' },
        { status: 400 }
      );
    }

    console.log(`[Render Callback] Updating job ${jobId}:`, {
      status,
      progress,
      hasDownloadUrl: !!downloadUrl,
      hasError: !!error,
      ...(encoder ? { encoder } : {}),
      ...(typeof renderDurationMs === 'number' ? { renderDurationMs } : {}),
    });

    // Find the job by its primary key (id)
    const job = await RenderJob.findByPk(jobId);

    if (!job) {
      // Job not found in database - this can happen if DB insert failed during job creation
      // Create a minimal record so we can track the completion
      console.warn(`[Render Callback] Job ${jobId} not found in DB - creating minimal record`);
      
      try {
        await RenderJob.create({
          id: jobId,
          project_id: jobId, // Placeholder - will need proper project tracking
          user_id: jobId, // Placeholder - will need proper user tracking
          status: status as RenderJobStatus,
          progress: progress || 0,
          resolution: '1080p',
          language: 'en',
          include_subtitles: false,
          render_type: 'animatic',
          output_path: outputPath || null,
          download_url: downloadUrl || null,
          error: error || null,
          completed_at: (status === 'COMPLETED' || status === 'FAILED') ? new Date() : null,
        });
        
        console.log(`[Render Callback] Created minimal record for job ${jobId}`);
        
        return NextResponse.json({
          success: true,
          jobId,
          status,
          created: true,
        });
      } catch (createError) {
        // If creation also fails (FK constraints), just acknowledge the callback
        console.error(`[Render Callback] Failed to create record for job ${jobId}:`, createError);
        return NextResponse.json({
          success: true,
          jobId,
          status,
          warning: 'Job tracking unavailable',
        });
      }
    }

    // Build update data matching RenderJobAttributes
    const updateData: Partial<{
      status: RenderJobStatus;
      progress: number;
      output_path: string;
      download_url: string;
      error: string;
      completed_at: Date;
    }> = {
      status: status as RenderJobStatus,
    };

    if (progress !== undefined) {
      updateData.progress = progress;
    }

    if (outputPath) {
      updateData.output_path = outputPath;
    }

    if (downloadUrl) {
      updateData.download_url = downloadUrl;
    }

    if (error) {
      updateData.error = error;
    }

    // Set completion timestamp
    if (status === 'COMPLETED' || status === 'FAILED') {
      updateData.completed_at = new Date();
    }

    await job.update(updateData);

    if (status === 'COMPLETED' && downloadUrl && job.render_type === 'project_animatic' && job.project_id) {
      try {
        const project = await Project.findByPk(job.project_id)
        if (project) {
          const { handleExpress4kRenderCompletedCallback } = await import(
            '@/lib/export/expressCinemaPipeline'
          )
          const deliveryResult = await handleExpress4kRenderCompletedCallback({
            project,
            jobId,
            downloadUrl,
            language: job.language || 'en',
            resolution: job.resolution || '4K',
          })
          console.log(
            `[Render Callback] Saved exportedMasterUrl on project ${job.project_id} (clientEmailSent=${deliveryResult.emailSent})`
          )
        }
      } catch (metaErr) {
        console.error('[Render Callback] Failed to update project animatic metadata:', metaErr)
      }
    }

    if (
      (status === 'COMPLETED' || status === 'FAILED' || status === 'PROCESSING') &&
      job.render_type === 'blueprint_storyboard' &&
      job.scene_id
    ) {
      try {
        const { handleBlueprintStoryboardRenderCallback } = await import(
          '@/lib/blueprint/blueprintStoryboardMp4'
        )
        const cbRes = await handleBlueprintStoryboardRenderCallback({
          sessionId: job.scene_id,
          jobId,
          status,
          downloadUrl,
          error,
          language: job.language || 'en',
        })
        console.log(
          `[Render Callback] Updated blueprint_storyboard session ${job.scene_id} (updated=${cbRes.updated}, emailSent=${cbRes.emailSent})`
        )
      } catch (bpErr) {
        console.error('[Render Callback] Failed to update blueprint_storyboard session:', bpErr)
      }
    }

    if (
      status === 'COMPLETED' &&
      downloadUrl &&
      job.render_type === 'scene_animatic' &&
      job.project_id &&
      job.scene_id
    ) {
      try {
        const { appendSceneRender } = await import('@/lib/projects/appendSceneRender')
        const { getLanguageName } = await import('@/constants/languages')
        const lang = job.language || 'en'
        await appendSceneRender({
          projectId: job.project_id,
          sceneId: job.scene_id,
          stream: {
            id: `scene-animatic-${jobId}`,
            language: lang,
            languageLabel: getLanguageName(lang),
            status: 'complete',
            streamType: 'animatic',
            mp4Url: downloadUrl,
            completedAt: new Date().toISOString(),
            source: 'render',
            ...(typeof job.estimated_duration === 'number' && job.estimated_duration > 0
              ? { duration: job.estimated_duration }
              : {}),
          },
        })
        console.log(`[Render Callback] Appended scene_animatic stream for scene ${job.scene_id}`)
      } catch (appendErr) {
        console.error('[Render Callback] Failed to append scene_animatic stream:', appendErr)
      }
    }

    console.log(`[Render Callback] Job ${jobId} updated successfully to ${status}`);

    return NextResponse.json({
      success: true,
      jobId,
      status,
    });
  } catch (error) {
    console.error('[Render Callback] Error:', error);
    
    return NextResponse.json(
      { 
        error: 'Failed to process callback',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

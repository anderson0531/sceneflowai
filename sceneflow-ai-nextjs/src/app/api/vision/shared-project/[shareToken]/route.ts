import { NextRequest, NextResponse } from 'next/server'
import Project from '../../../../../models/Project'
import { resolveStoryboardScenes } from '../../../../../lib/storyboard/resolveStoryboardScenes'
import { validateAndCleanSceneAudio } from '../../../../../lib/audio/cleanupAudio'
import { findActiveShareProject } from '../../../../../lib/storyboard/shareProjectLookup'
import { getProjectStreams } from '@/lib/streams/projectStreams'
import { getPublishingState } from '@/lib/publish/publishingState'
import { resolvePromoScreeningVideoUrl } from '@/lib/final-cut/resolveScreeningVideoStreamUrl'
import { readFinalCutSelection } from '@/lib/final-cut/finalCutSelection'
import { sequelize } from '../../../../../config/database'
import {
  getOrCreateProducerProfile,
  toBrandProfileSnapshot,
} from '@/lib/producer/producerProfileService'
import {
  DEMO_MEMOIR_PROJECT_ID,
  DEMO_PROJECT_ID,
  getUiSandboxProject,
  isDemoShareToken,
} from '@/lib/demo/uiSandboxProject'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

function sanitizeAudienceResonance(review: unknown) {
  if (!review || typeof review !== 'object') return undefined
  const r = review as Record<string, unknown>
  if (typeof r.overallScore !== 'number') return undefined
  return {
    overallScore: r.overallScore,
    categories: Array.isArray(r.categories) ? r.categories : undefined,
    analysis: typeof r.analysis === 'string' ? r.analysis : undefined,
    strengths: Array.isArray(r.strengths) ? r.strengths : undefined,
    improvements: Array.isArray(r.improvements) ? r.improvements : undefined,
    targetDemographic: typeof r.targetDemographic === 'string' ? r.targetDemographic : undefined,
    emotionalImpact: typeof r.emotionalImpact === 'string' ? r.emotionalImpact : undefined,
    showVsTellRatio: typeof r.showVsTellRatio === 'number' ? r.showVsTellRatio : undefined,
    generatedAt: typeof r.generatedAt === 'string' ? r.generatedAt : undefined,
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ shareToken: string }> }
) {
  try {
    const { shareToken } = await params
    
    if (!shareToken) {
      return NextResponse.json({ error: 'Share token required' }, { status: 400 })
    }

    const normalizedToken = shareToken.trim().toLowerCase()
    if (isDemoShareToken(normalizedToken) || normalizedToken === 'harbor-books-screening') {
      const isClientScreening = normalizedToken === 'harbor-books-screening'
      const demoProject = getUiSandboxProject(
        isClientScreening ? DEMO_MEMOIR_PROJECT_ID : DEMO_PROJECT_ID
      )
      const md = demoProject.metadata || {}
      const visionPhase = md.visionPhase || {}
      const resolvedScenes = resolveStoryboardScenes({
        script: visionPhase.script,
        visionPhaseScenes: visionPhase.scenes,
      }).map((scene) => validateAndCleanSceneAudio(scene).cleanedScene)
      const script = visionPhase.script
        ? {
            ...visionPhase.script,
            script: {
              ...(visionPhase.script.script || {}),
              scenes: resolvedScenes,
            },
            scenes: resolvedScenes,
          }
        : { script: { scenes: resolvedScenes }, scenes: resolvedScenes }
      const finalCutSelection = readFinalCutSelection(md)
      const promoTrailerUrl = resolvePromoScreeningVideoUrl({
        scenes: resolvedScenes,
        sceneProductionState: (visionPhase.production?.scenes || {}) as Record<string, unknown>,
        language: finalCutSelection?.language || 'en',
        finalCut: finalCutSelection,
        fallbackPromoTrailerUrl: null,
      })

      const sharedData = {
        title: demoProject.title,
        script,
        scenes: resolvedScenes,
        visionPhaseScenes: visionPhase.scenes,
        characters: visionPhase.characters,
        sceneProductionState: visionPhase.production?.scenes,
        promoTrailerUrl,
        sceneTranslationsByLanguage: visionPhase.translations || {},
        playerLabelsByLanguage: visionPhase.playerLabels || {},
        beatCaptionSettings: visionPhase.beatCaptionSettings || {},
        metadata: {
          finalCut: md.finalCut,
          visionPhase: { streams: getProjectStreams(md) },
        },
        allowedFeatures: {
          translations: true,
          download: !isClientScreening,
          captions: true,
        },
        allowFeedback: true,
        shareToken,
        storyboardRevision: { version: 2, updatedAt: demoProject.updatedAt },
        audienceResonance: isClientScreening
          ? undefined
          : sanitizeAudienceResonance(visionPhase?.reviews?.audience),
        ...(isClientScreening
          ? {
              clientPortal: {
                clientMode: true,
                brandProfile: {
                  brandName: 'Meridian Storyworks',
                  brandLogoUrl: null,
                  primaryColor: '#06b6d4',
                  supportEmail: 'producers@meridianstoryworks.com',
                  customTermsUrl: 'https://meridianstoryworks.com/client-terms',
                  hideSceneFlowBranding: false,
                },
                watermarkPreview: true,
                maxFeedbackRounds: 2,
                roundsUsed: 1,
                approvalStatus: 'pending_review',
              },
            }
          : {}),
      }

      const response = NextResponse.json({
        success: true,
        project: sharedData,
        demoMode: true,
      })
      response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
      return response
    }

    const project = await findActiveShareProject(shareToken)

    if (!project) {
      console.log(`[Get Shared Project] Share token/slug not found or inactive: ${shareToken}`)
      return NextResponse.json({ error: 'Share link not found or expired' }, { status: 404 })
    }

    // Determine which link was used and increment view count
    const isStoryboard = (project.metadata?.storyboardShareLink?.shareToken === shareToken || project.metadata?.storyboardShareLink?.slug === shareToken)
    const metadataKey = isStoryboard ? 'storyboardShareLink' : 'screeningRoomShareLink'
    const shareLink = project.metadata[metadataKey]
    
    // Make sure we pass the exact token used for feedback linking back
    const actualShareToken = shareLink.shareToken
    
    shareLink.viewCount = (shareLink.viewCount || 0) + 1
    // Atomically increment only the share link viewCount in JSONB so concurrent
    // scene renders or Final Cut updates are never overwritten by a stale snapshot.
    await sequelize
      .query(
        `
        UPDATE projects
        SET metadata = jsonb_set(
          COALESCE(metadata, '{}'::jsonb),
          ARRAY[:metadataKey, 'viewCount'],
          to_jsonb(:viewCount::int),
          true
        )
        WHERE id = :projectId
        `,
        {
          replacements: {
            projectId: project.id,
            metadataKey,
            viewCount: shareLink.viewCount,
          },
        }
      )
      .catch((viewErr) => {
        console.warn('[Get Shared Project] Non-fatal viewCount update warning:', viewErr)
      })

    const md = project.metadata || {}
    const visionPhase = md.visionPhase || {}
    const storyboardRevision =
      md.storyboardRevision && typeof md.storyboardRevision.version === 'number'
        ? md.storyboardRevision
        : { version: 1, updatedAt: (project as any).updatedAt?.toISOString?.() || new Date().toISOString() }

    const resolvedScenes = resolveStoryboardScenes({
      script: visionPhase.script,
      visionPhaseScenes: visionPhase.scenes,
    }).map((scene) => validateAndCleanSceneAudio(scene).cleanedScene)

    const script = visionPhase.script
      ? {
          ...visionPhase.script,
          script: {
            ...(visionPhase.script.script || {}),
            scenes: resolvedScenes,
          },
          scenes: resolvedScenes,
        }
      : { script: { scenes: resolvedScenes }, scenes: resolvedScenes }

    const isClientMode = Boolean(
      shareLink.clientMode || md.clientOrder?.isClientProject
    )
    const hideAR = Boolean(
      shareLink.hideAudienceResonance ?? isClientMode
    )
    const audienceResonance = hideAR
      ? undefined
      : sanitizeAudienceResonance(visionPhase?.reviews?.audience)
    const publishingState = getPublishingState(md)
    const finalCutSelection = readFinalCutSelection(md)
    const promoTrailerUrl = resolvePromoScreeningVideoUrl({
      scenes: resolvedScenes,
      sceneProductionState: (visionPhase.production?.scenes || {}) as Record<string, unknown>,
      language: finalCutSelection?.language || 'en',
      finalCut: finalCutSelection,
      activePromoId: publishingState.promo?.activePromoId,
      fallbackPromoTrailerUrl: publishingState.promo?.trailer?.mp4Url || null,
    })

    let clientPortalMeta: Record<string, unknown> | undefined
    if (isClientMode) {
      const ownerId = String((project as { user_id?: string }).user_id || '')
      const profile = ownerId
        ? await getOrCreateProducerProfile(ownerId).catch(() => null)
        : null
      const brandProfile = toBrandProfileSnapshot(profile, 'Studio Producer')
      clientPortalMeta = {
        clientMode: true,
        brandProfile,
        locale:
          md.clientOrder?.locale ||
          md.storyLocale ||
          'en',
        watermarkPreview: Boolean(
          shareLink.watermarkPreview ?? md.clientOrder?.watermarkUntilPaid
        ),
        maxFeedbackRounds: Number(
          shareLink.maxFeedbackRounds ?? md.clientOrder?.maxFeedbackRounds ?? profile?.default_max_rounds ?? 2
        ),
        roundsUsed: Number(shareLink.roundsUsed ?? md.clientOrder?.screeningRoundsUsed ?? 0),
        approvalStatus:
          shareLink.approvalStatus || md.clientOrder?.screeningApprovalStatus || 'pending_review',
      }
    }

    // Return only necessary data (no sensitive info)
    const sharedData = {
      title: project.title,
      script,
      scenes: resolvedScenes,
      visionPhaseScenes: visionPhase.scenes,
      characters: visionPhase.characters,
      sceneProductionState: visionPhase.production?.scenes,
      promoTrailerUrl,
      sceneTranslationsByLanguage: visionPhase.translations || {},
      playerLabelsByLanguage: visionPhase.playerLabels || {},
      beatCaptionSettings: visionPhase.beatCaptionSettings || {},
      metadata: {
        finalCut: md.finalCut,
        visionPhase: { streams: getProjectStreams(md) },
      },
      allowedFeatures: shareLink.allowedFeatures,
      allowFeedback: shareLink.allowFeedback !== false,
      shareToken: actualShareToken, // Pass this back so the feedback API can find it
      storyboardRevision,
      audienceResonance,
      ...(clientPortalMeta ? { clientPortal: clientPortalMeta } : {}),
    }

    console.log(`[Get Shared Project] Serving shared project: ${project.title} (views: ${shareLink.viewCount})`)

    const response = NextResponse.json({
      success: true,
      project: sharedData
    })
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
    return response
  } catch (error: any) {
    console.error('[Get Shared Project] Error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to load shared project' },
      { status: 500 }
    )
  }
}

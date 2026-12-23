import { NextRequest, NextResponse } from 'next/server'
import { sequelize } from '@/config/database'
import CollabSession from '@/models/CollabSession'
import Project from '@/models/Project'
import { resolveBlueprintShareByToken } from '@/lib/blueprint/shareSession'
import { sessionDbId } from '@/lib/blueprint/shareAuth'
import { notifyUser } from '@/lib/jobs/jobService'
import { createOrUpdateContinuityPortalLink } from '@/lib/continuity/continuityPortalService'
import { sendAutomatedClientPortalEmail } from '@/lib/intake/automatedClientBlueprint'
import { getAppBaseUrl } from '@/lib/email/resendClient'
import { detectRealEstateTreatment } from '@/lib/content/contentIntent'
import {
  estimateBlueprintProjectCost,
  parseBlueprintEstimatorOptionsFromSavedParams,
} from '@/lib/credits/blueprintCostEstimator'
import { getProjectCreditsUsed } from '@/lib/credits/projectBudgetShared'

export const runtime = 'nodejs'

type RouteCtx = { params: Promise<{ token: string }> }

export async function POST(req: NextRequest, ctx: RouteCtx) {
  try {
    const { token } = await ctx.params
    await sequelize.authenticate()

    const resolved = await resolveBlueprintShareByToken(token)
    if (!resolved) {
      return NextResponse.json({ success: false, error: 'Session not found' }, { status: 404 })
    }
    if (resolved.accessRole === 'guest_reviewer') {
      return NextResponse.json(
        {
          success: false,
          error: 'GUEST_READ_ONLY: Only the primary customer can approve this Blueprint.',
        },
        { status: 403 }
      )
    }
    const { session, payload } = resolved

    const body = await req.json().catch(() => ({}))
    const approverName = String(body.reviewerName || 'Client').trim().slice(0, 120) || 'Client'
    const nowIso = new Date().toISOString()

    const nextPayload = {
      ...payload,
      shareSettings: {
        ...payload.shareSettings,
        approvalStatus: 'approved' as const,
        approvedByName: approverName,
        approvedAt: nowIso,
      },
    }

    await CollabSession.update(
      { payload: nextPayload },
      { where: { id: sessionDbId(session) } }
    )

    const projectId = (session as { project_id?: string }).project_id
    const ownerId = (session as { owner_user_id?: string }).owner_user_id

    let resolvedLocale = payload.sectionAudioLanguage || 'en'
    let continuityPortalUrl: string | undefined = payload.shareSettings?.continuityPortalUrl
    let isRealEstate = detectRealEstateTreatment(payload.treatment as Record<string, any>)
    let projectRef: Project | null = null
    let shouldAutoProvisionContinuity = Boolean(
      payload.shareSettings?.autoProvisionContinuityOnApprove ||
        payload.shareSettings?.brandProfileSnapshot?.blueprintDeliveryConfig
          ?.autoProvisionContinuityOnApprove ||
        payload.shareSettings?.deliveryTier === 'express_cinema_4k'
    )
    let estimatedQuoteSummary: {
      totalEstimatedCredits: number
      totalEstimatedUsd: number
      totalScenes: number
      totalShots: number
      aiVideoShots: number
      archivalShots: number
      totalMinutes: number
      computedAt: string
    } | null = null

    if (projectId) {
      projectRef = await Project.findByPk(projectId).catch(() => null)
      if (projectRef) {
        const md = ((projectRef.metadata || {}) as Record<string, unknown>)
        const co = ((md.clientOrder || {}) as Record<string, unknown>)
        if (typeof co.locale === 'string' && co.locale.trim()) {
          resolvedLocale = co.locale.trim()
        }
        if (co.vertical === 'real_estate_tour' || co.isRealEstateTour === true) {
          isRealEstate = true
        }
        if (co.deliveryTier === 'express_cinema_4k') {
          shouldAutoProvisionContinuity = true
        }
        if (!continuityPortalUrl && typeof co.continuityPortalUrl === 'string' && co.continuityPortalUrl) {
          continuityPortalUrl = co.continuityPortalUrl
        }

        // Compute deterministic production cost baseline so the provider can quote confidently
        // and lock `creditBudgetCap` before releasing the Continuity Portal.
        try {
          const est = estimateBlueprintProjectCost({
            treatment: (payload.treatment || {}) as Record<string, unknown>,
            visionPhase: (md.visionPhase as Record<string, unknown> | null) ?? null,
            projectMetadata: md,
            sunkCreditsUsed: getProjectCreditsUsed(md),
            options: parseBlueprintEstimatorOptionsFromSavedParams(
              md.creditsBudgetParams,
              co
            ),
          })
          estimatedQuoteSummary = {
            totalEstimatedCredits: est.totalEstimatedCredits,
            totalEstimatedUsd: est.totalEstimatedUsd,
            totalScenes: est.summary.totalScenes,
            totalShots: est.summary.totalShots,
            aiVideoShots: est.summary.aiVideoShots,
            archivalShots: est.summary.archivalShots,
            totalMinutes: est.summary.totalMinutes,
            computedAt: nowIso,
          }
        } catch (estErr) {
          console.warn('[blueprint approve] Cost estimate summary warning:', estErr)
        }

        // Stop at Quote Requested by default! Only auto-provision Continuity Library Portal
        // when explicitly enabled by the provider or for paid Express 4K fixed-price orders.
        if (shouldAutoProvisionContinuity && !continuityPortalUrl && ownerId) {
          try {
            const origin = req.nextUrl?.origin || getAppBaseUrl()
            const link = await createOrUpdateContinuityPortalLink({
              project: projectRef,
              ownerUserId: ownerId,
              ownerDisplayName: payload.ownerDisplayName || 'Studio Producer',
              clientMode: Boolean(payload.shareSettings?.clientMode),
              allowUploads: true,
              allowVoiceCapture: true,
              locale: resolvedLocale,
              origin,
            })
            continuityPortalUrl = link.url
          } catch (contErr) {
            console.warn('[blueprint approve] Continuity link auto-provision warning:', contErr)
          }
        }

        await projectRef.update({
          metadata: {
            ...md,
            clientOrder: {
              ...co,
              isClientProject: true,
              ...(isRealEstate ? { isRealEstateTour: true } : {}),
              stage: continuityPortalUrl ? 'continuity_upload_ready' : 'quote_requested',
              actionState: continuityPortalUrl ? 'waiting_on_client' : 'action_required',
              blueprintApprovedAt: nowIso,
              blueprintApprovedBy: approverName,
              quoteRequestedAt: nowIso,
              ...(estimatedQuoteSummary
                ? { estimatedProductionQuoteSummary: estimatedQuoteSummary }
                : {}),
              ...(continuityPortalUrl ? { continuityPortalUrl } : {}),
              lastClientActivityAt: nowIso,
            },
          },
        })
      }
    }

    const customerEmail = payload.shareSettings?.customerEmail
    const brandName =
      payload.shareSettings?.brandProfileSnapshot?.brandName ||
      payload.ownerDisplayName ||
      'Production Studio'
    const baseOrigin = (req.nextUrl?.origin || getAppBaseUrl()).replace(/\/$/, '')
    const blueprintPortalUrl = `${baseOrigin}/blueprint/share/${token}?lang=${encodeURIComponent(resolvedLocale)}`

    if (continuityPortalUrl) {
      await CollabSession.update(
        {
          payload: {
            ...nextPayload,
            shareSettings: {
              ...nextPayload.shareSettings,
              continuityPortalUrl,
            },
          },
        },
        { where: { id: sessionDbId(session) } }
      )

      if (customerEmail) {
        await sendAutomatedClientPortalEmail({
          toEmail: customerEmail,
          customerName: approverName,
          brandName,
          subject: isRealEstate
            ? `${brandName} — Upload Room Photos (N/E/S/W) & Agent Voice for Your Property Tour`
            : `${brandName} — Your Continuity Photo & Voice Upload Portal Is Ready`,
          heading: isRealEstate
            ? 'Your Real Estate Continuity Upload Portal Is Ready'
            : 'Your Continuity Library Upload Portal Is Ready',
          paragraphs: isRealEstate
            ? [
                `Hi ${approverName},`,
                'Thank you for approving your Real Estate Walkthrough Blueprint!',
                'Open your private Continuity Portal below to upload actual photos of each room (N, E, S, W walls), exterior & curb appeal, neighborhood features, and key home upgrades. You can also clone your agent voice OR let AI automatically generate a voice that matches the agent photo (faster). Once submitted, your 4K Pre-Vis will be auto-generated for review.',
              ]
            : [
                `Hi ${approverName},`,
                'Thank you for approving your Blueprint!',
                'Open your private Continuity Portal below to upload real reference photos and voice samples so we can auto-generate your 4K Pre-Vis for review.',
              ],
          ctaLabel: isRealEstate
            ? 'Open Continuity Photo & Voice Portal'
            : 'Open Continuity Upload Portal',
          ctaUrl: continuityPortalUrl,
        })
      }
    } else if (customerEmail) {
      await sendAutomatedClientPortalEmail({
        toEmail: customerEmail,
        customerName: approverName,
        brandName,
        subject: `${brandName} — Blueprint Approved! Preparing Your Production Quote`,
        heading: 'Blueprint Approved — Preparing Your Production Quote',
        paragraphs: [
          `Hi ${approverName},`,
          `Thank you for approving your Blueprint with ${brandName}! Your producer has been notified and is reviewing the final scope and production timeline to send your custom production quote.`,
          'Once you approve the production quote, we will open your full Continuity Portal (if needed) and begin cinematic production. In the meantime, you can revisit your approved Blueprint anytime below.',
        ],
        ctaLabel: 'View Approved Blueprint',
        ctaUrl: blueprintPortalUrl,
      })
    }

    // Assign Video Service PM right when the customer approves the Blueprint (zero PM load before approval!)
    if (ownerId && projectId) {
      try {
        const { autoAssignProjectByLocale } = await import('@/lib/producer/workspaceAccess')
        await autoAssignProjectByLocale({
          ownerUserId: ownerId,
          projectId,
          locale: resolvedLocale,
        })
      } catch (routeErr) {
        console.warn('[blueprint approve] Locale PM auto-routing warning:', routeErr)
      }

      const costSummaryText = estimatedQuoteSummary
        ? ` Estimated production compute: ~${estimatedQuoteSummary.totalEstimatedCredits.toLocaleString()} credits (~$${estimatedQuoteSummary.totalEstimatedUsd.toFixed(2)} across ${estimatedQuoteSummary.totalScenes} scenes / ${estimatedQuoteSummary.totalShots} shots).`
        : ''

      try {
        await notifyUser({
          userId: ownerId,
          projectId,
          type: 'client_stage_approved',
          title: continuityPortalUrl
            ? isRealEstate
              ? 'Real Estate Blueprint Approved — Continuity Portal Sent'
              : 'Blueprint Approved — Continuity Portal Sent'
            : 'Blueprint Approved — Production Quote Requested',
          message: continuityPortalUrl
            ? `${approverName} approved their Blueprint. Their Continuity Portal link has been sent for photo & voice uploads; a PM has been routed.${costSummaryText}`
            : `${approverName} approved their Blueprint and requested a Production Quote.${costSummaryText} Review the Blueprint, set your client price & hard credit budget cap, and send the Continuity Portal once production is booked.`,
          sendEmail: true,
          metadata: {
            projectId,
            stage: continuityPortalUrl ? 'continuity_upload_ready' : 'quote_requested',
            approverName,
            ...(estimatedQuoteSummary ? { estimatedQuoteSummary } : {}),
            ...(continuityPortalUrl ? { continuityPortalUrl } : {}),
            openPath: `/dashboard/studio/${projectId}`,
          },
        })
      } catch (notifyErr) {
        console.warn('[blueprint approve] notify warning:', notifyErr)
      }
    }

    return NextResponse.json({
      success: true,
      approvalStatus: 'approved',
      stage: continuityPortalUrl ? 'continuity_upload_ready' : 'quote_requested',
      approvedAt: nowIso,
      ...(estimatedQuoteSummary ? { estimatedQuoteSummary } : {}),
      ...(continuityPortalUrl ? { continuityPortalUrl } : {}),
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Approval failed'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

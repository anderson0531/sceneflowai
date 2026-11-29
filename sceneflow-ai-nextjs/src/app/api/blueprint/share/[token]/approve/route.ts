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
        if (!continuityPortalUrl && typeof co.continuityPortalUrl === 'string' && co.continuityPortalUrl) {
          continuityPortalUrl = co.continuityPortalUrl
        }

        // Auto-provision the Continuity Portal link when a Blueprint is approved so the customer
        // immediately receives their photo (N/E/S/W rooms, exterior, neighborhood, key features)
        // and agent voice upload portal!
        if (!continuityPortalUrl && ownerId) {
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
              stage: continuityPortalUrl ? 'continuity_upload_ready' : 'blueprint_approved',
              actionState: continuityPortalUrl ? 'waiting_on_client' : 'action_required',
              blueprintApprovedAt: nowIso,
              blueprintApprovedBy: approverName,
              ...(continuityPortalUrl ? { continuityPortalUrl } : {}),
              lastClientActivityAt: nowIso,
            },
          },
        })
      }
    }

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

      const customerEmail = payload.shareSettings?.customerEmail
      const brandName =
        payload.shareSettings?.brandProfileSnapshot?.brandName ||
        payload.ownerDisplayName ||
        'Production Studio'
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

      try {
        await notifyUser({
          userId: ownerId,
          projectId,
          type: 'client_stage_approved',
          title: isRealEstate
            ? 'Real Estate Blueprint Approved — Continuity Portal Sent'
            : 'Blueprint Approved by Client — Ready for Production Quote',
          message: continuityPortalUrl
            ? `${approverName} approved their Blueprint. Their Continuity Portal link has been sent for photo & voice uploads; a PM has been routed to orchestrate 4K Pre-Vis revisions and final production.`
            : `${approverName} approved their Blueprint. A PM has been routed and the project is ready for Continuity Library setup & production quoting.`,
          sendEmail: true,
          metadata: {
            projectId,
            stage: 'blueprint',
            approverName,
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
      approvedAt: nowIso,
      ...(continuityPortalUrl ? { continuityPortalUrl } : {}),
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Approval failed'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

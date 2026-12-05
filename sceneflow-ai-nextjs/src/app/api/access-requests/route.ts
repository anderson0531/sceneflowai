import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { resolveUser } from '@/lib/userHelper'
import {
  canUserUseInviteWhopCheckout,
  getUserAccessRequests,
  submitPrelaunchAccessRequest,
  type AccessRequestType,
  type PrelaunchAccessRequestRecord,
} from '@/lib/admin/accessControlService'
import {
  assessPrelaunchAccessRequest,
  normalizeReferenceUrl,
} from '@/lib/admin/accessScreening'
import {
  getPrelaunchTierPreset,
  isPrelaunchAccessModeEnabled,
} from '@/lib/billing/prelaunchAccess'
import {
  renderNurtureEmail,
  type NurtureVerticalId,
} from '@/lib/marketing/nurtureTemplates'

function resolveNurtureVertical(value?: unknown): NurtureVerticalId | null {
  if (value === 'real-estate' || value === 'funeral-homes' || value === 'indie-studios') {
    return value
  }
  return null
}

async function sendPrelaunchRequestNotifications(
  saved: PrelaunchAccessRequestRecord,
  source?: string | null,
  vertical?: NurtureVerticalId | null
): Promise<void> {
  if (process.env.VITEST || process.env.NODE_ENV === 'test') return
  const resendKey = process.env.RESEND_API_KEY?.trim()
  if (!resendKey) return

  const fromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() || 'SceneFlow AI Studio <support@sceneflowai.studio>'
  const adminRecipient =
    process.env.CREDIT_AUDIT_ALERT_EMAIL?.trim() ||
    process.env.ADMIN_ALERT_EMAIL?.trim() ||
    'brian@sceneflowai.studio'
  const preset = getPrelaunchTierPreset(saved.requested_tier)
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://sceneflowai.studio').replace(/\/$/, '')
  const screening = assessPrelaunchAccessRequest({
    email: saved.email,
    fullName: saved.full_name,
    companyName: saved.company_name,
    referenceUrl: saved.reference_url,
    useCase: saved.use_case,
    requestedTier: saved.requested_tier,
    requestedCredits: saved.requested_credits,
    projectDetails: saved.project_details,
    source: source ?? saved.source,
    accountRegistered: Boolean(saved.user_id),
  })

  // 1. Notify admin immediately with screening summary & one-click review link
  const adminSubject =
    saved.request_type === 'additional_credits'
      ? `[SceneFlow Pre-Launch] Additional Credits Request: ${saved.email}`
      : `[SceneFlow Pre-Launch] [${screening.verdictLabel} ${screening.trustScore}] Access Request: ${saved.email} (${preset.id})`

  const adminText = [
    `New Pre-Launch ${saved.request_type === 'additional_credits' ? 'Credits' : 'Access'} Request`,
    `Screening: ${screening.verdictLabel} (${screening.trustScore}/100 | domain=${screening.domainType} | action=${screening.suggestedAction})`,
    screening.riskSignals.length > 0 ? `Risk Signals: ${screening.riskSignals.join('; ')}` : null,
    screening.positiveSignals.length > 0
      ? `Positive Signals: ${screening.positiveSignals.join('; ')}`
      : null,
    `Email: ${saved.email}`,
    saved.full_name ? `Name: ${saved.full_name}` : null,
    saved.company_name ? `Company: ${saved.company_name}` : null,
    saved.reference_url ? `Reference URL: ${saved.reference_url}` : null,
    saved.use_case ? `Use Case: ${saved.use_case}` : null,
    `Requested Tier: ${preset.label}`,
    saved.requested_credits != null ? `Requested Credits: ${saved.requested_credits.toLocaleString()}` : null,
    source ? `Source: ${source}` : null,
    saved.project_details ? `Project Details: ${saved.project_details}` : null,
    '',
    `Review & approve: ${appUrl}/admin/access`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n')

  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: adminRecipient.split(',').map((e) => e.trim()).filter(Boolean),
      reply_to: saved.email,
      subject: adminSubject,
      text: adminText,
    }),
    signal: AbortSignal.timeout(8_000),
  }).catch((err) => {
    console.warn('[Access Requests] Admin Resend notification failed:', err)
  })

  // 2. Send clean receipt confirmation (vertical-tailored Day-0 nurture when vertical is present)
  if (saved.request_type === 'initial_access') {
    const firstName = saved.full_name?.trim().split(/\s+/)[0] || null
    const verticalMail = vertical ? renderNurtureEmail(vertical, 1, { firstName, appUrl }) : null

    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [saved.email],
        subject:
          verticalMail?.subject ??
          'We received your SceneFlow AI Studio request — Early Access opens in January',
        ...(verticalMail?.html ? { html: verticalMail.html } : {}),
        text:
          verticalMail?.text ??
          [
            `Hi${saved.full_name ? ` ${saved.full_name}` : ''},`,
            '',
            'Thank you for requesting Pre-Launch Access to SceneFlow AI Studio!',
            '',
            `Requested Tier: ${preset.label}`,
            `SceneFlow AI Studio will be available for early access in January. Your request is on our waitlist, and we will notify you at ${saved.email} as soon as onboarding opens.`,
            '',
            `You can create your free account anytime at ${appUrl}/login?mode=signup so your approved access attaches automatically.`,
            '',
            '— The SceneFlow AI Studio Team',
          ].join('\n'),
      }),
      signal: AbortSignal.timeout(8_000),
    }).catch((err) => {
      console.warn('[Access Requests] Requester confirmation email failed:', err)
    })
  }
}

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const session = (await getServerSession(authOptions as any)) as {
      user?: { id?: string; email?: string | null }
    } | null

    if (!session?.user?.email && !session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    let resolvedUserId: string | null = null
    let resolvedEmail = session.user.email || ''

    if (session.user.id) {
      try {
        const user = await resolveUser(session.user.id)
        resolvedUserId = user.id
        resolvedEmail = user.email || resolvedEmail
      } catch {
        // Fallback to session email if DB user lookup fails
      }
    }

    const requests = await getUserAccessRequests(resolvedEmail, resolvedUserId)
    const eligibility =
      typeof canUserUseInviteWhopCheckout === 'function'
        ? await canUserUseInviteWhopCheckout({
            userId: resolvedUserId,
            email: resolvedEmail,
          }).catch(() => ({ allowed: false, reason: 'none' as const, inviteRequest: null }))
        : { allowed: false, reason: 'none' as const, inviteRequest: null }

    return NextResponse.json({
      success: true,
      prelaunchOnly: isPrelaunchAccessModeEnabled(),
      inviteCheckoutAllowed: Boolean(eligibility?.allowed),
      inviteCheckoutReason: eligibility?.reason || 'none',
      requests,
    })
  } catch (error: any) {
    console.error('[Access Requests GET] Error:', error)
    return NextResponse.json(
      {
        error: 'Failed to load access requests',
        message: error?.message || 'Unexpected error',
      },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = (await getServerSession(authOptions as any)) as {
      user?: { id?: string; email?: string | null; name?: string | null }
    } | null

    const body = await req.json().catch(() => ({}))

    // Silently ignore obvious bot honeypot submissions
    if (typeof body?.website === 'string' && body.website.trim().length > 0) {
      return NextResponse.json({
        success: true,
        message: 'Your pre-launch Studio access request has been submitted for admin review.',
      })
    }

    let resolvedUserId: string | null = null
    let resolvedEmail: string = (body?.email || session?.user?.email || '').trim()
    let resolvedName: string | null =
      (body?.fullName || session?.user?.name || '').trim() || null

    if (session?.user?.id) {
      try {
        const user = await resolveUser(session.user.id)
        resolvedUserId = user.id
        resolvedEmail = user.email || resolvedEmail
        if (!resolvedName) {
          const full = [user.first_name, user.last_name].filter(Boolean).join(' ').trim()
          resolvedName = full || user.username || null
        }
      } catch {
        // Continue with session/body fields
      }
    }

    if (!resolvedEmail) {
      return NextResponse.json(
        { error: 'Email required', message: 'Please provide your email address.' },
        { status: 400 }
      )
    }

    const requestType: AccessRequestType =
      body?.requestType === 'additional_credits' ? 'additional_credits' : 'initial_access'

    const forwardedFor = req.headers.get('x-forwarded-for')
    const requestIp =
      forwardedFor?.split(',')[0]?.trim() || req.headers.get('x-real-ip')?.trim() || null
    const userAgent = req.headers.get('user-agent') || null
    const referenceUrl = normalizeReferenceUrl(body?.referenceUrl ?? null)

    const saved = await submitPrelaunchAccessRequest({
      email: resolvedEmail,
      userId: resolvedUserId,
      fullName: resolvedName,
      companyName: body?.companyName ?? null,
      useCase: body?.useCase ?? null,
      requestedTier: body?.requestedTier ?? 'explorer',
      requestedCredits:
        body?.requestedCredits !== undefined && body?.requestedCredits !== null && body?.requestedCredits !== ''
          ? Number(body.requestedCredits)
          : null,
      projectDetails: body?.projectDetails ?? null,
      referenceUrl,
      source: body?.source ?? null,
      requestIp,
      userAgent,
      requestType,
    })

    const resolvedVertical = resolveNurtureVertical(body?.vertical)

    // Flush admin & requester Resend emails after response using Next.js after() when available
    try {
      const nextServer = await import('next/server')
      if (typeof nextServer.after === 'function') {
        nextServer.after(async () => {
          await sendPrelaunchRequestNotifications(saved, body?.source ?? null, resolvedVertical)
        })
      } else {
        void sendPrelaunchRequestNotifications(saved, body?.source ?? null, resolvedVertical)
      }
    } catch {
      void sendPrelaunchRequestNotifications(saved, body?.source ?? null, resolvedVertical)
    }

    return NextResponse.json({
      success: true,
      request: saved,
      message:
        requestType === 'additional_credits'
          ? 'Your credit request has been submitted for admin review.'
          : 'Your request is on our January early access waitlist. We will notify you by email when onboarding opens.',
    })
  } catch (error: any) {
    console.error('[Access Requests POST] Error:', error)
    const isValidation = error?.message?.includes('valid email')
    return NextResponse.json(
      {
        error: isValidation ? 'Invalid email' : 'Failed to submit request',
        message: error?.message || 'Unexpected error submitting access request',
      },
      { status: isValidation ? 400 : 500 }
    )
  }
}

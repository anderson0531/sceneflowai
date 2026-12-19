import { NextRequest, NextResponse } from 'next/server'
import {
  resolveActiveIntakeSession,
  spawnVisitorIntakeSessionFromPublicLead,
} from '@/lib/intake/intakeService'
import { recordCustomerConsent } from '@/lib/producer/producerProfileService'
import { resolveClientPortalLocale } from '@/lib/intake/clientPortalCopy'
import { INTAKE_PLAYBOOKS } from '@/lib/intake/intakePlaybooks'

export const runtime = 'nodejs'

type RouteCtx = { params: Promise<{ token: string }> }

function getRequestIp(req: NextRequest): string | null {
  const fwd = req.headers.get('x-forwarded-for')
  if (fwd) return fwd.split(',')[0].trim()
  return req.headers.get('x-real-ip') || null
}

export async function POST(req: NextRequest, ctx: RouteCtx) {
  try {
    const { token } = await ctx.params
    const resolved = await resolveActiveIntakeSession(token)
    if (!resolved) {
      return NextResponse.json(
        { success: false, error: 'Intake link not found or expired' },
        { status: 404 }
      )
    }

    const body = await req.json().catch(() => ({}))

    // Isolate concurrent visitors on reusable `public_lead` embeds by spawning a
    // private child CollabSession on consent instead of mutating the shared template row.
    let targetSession = resolved.session
    let targetPayload = resolved.payload
    let spawnedSessionToken: string | undefined
    if (resolved.payload.mode === 'public_lead' && !resolved.payload.parentPublicToken) {
      const spawned = await spawnVisitorIntakeSessionFromPublicLead({
        parentSession: resolved.session,
        parentPayload: resolved.payload,
        locale: typeof body.locale === 'string' ? body.locale : undefined,
      })
      targetSession = spawned.session
      targetPayload = spawned.payload
      spawnedSessionToken = spawned.token
    }

    const consent = await recordCustomerConsent({
      collabSessionId: targetSession.id,
      projectId: targetSession.project_id,
      ownerUserId: targetSession.owner_user_id,
      customerName: String(body.customerName || ''),
      customerEmail: body.customerEmail ? String(body.customerEmail) : null,
      ipAddress: getRequestIp(req),
      userAgent: req.headers.get('user-agent'),
      attestedMediaRights: body.attestedMediaRights === true,
      acknowledgedZeroPrivity: body.acknowledgedZeroPrivity === true,
      consentedVisualLikeness: body.consentedVisualLikeness !== false,
      consentedVoiceLocalization: body.consentedVoiceLocalization === true,
    })

    if (!spawnedSessionToken && typeof body.locale === 'string' && body.locale.trim()) {
      const nextLocale = resolveClientPortalLocale(body.locale)
      if (nextLocale !== targetPayload.locale) {
        const playbook = INTAKE_PLAYBOOKS[targetPayload.vertical]
        const nextTurns =
          targetPayload.customerTurnsUsed === 0
            ? [
                {
                  role: 'assistant' as const,
                  content:
                    playbook.welcomeByLocale[nextLocale] || playbook.welcomeByLocale.en,
                  createdAt:
                    targetPayload.turns[0]?.createdAt || new Date().toISOString(),
                },
              ]
            : targetPayload.turns
        await targetSession.update({
          payload: {
            ...targetPayload,
            locale: nextLocale,
            turns: nextTurns,
          } as unknown as Record<string, unknown>,
        })
      }
    }

    return NextResponse.json({
      success: true,
      consentId: consent.id,
      customerName: consent.customer_name,
      ...(spawnedSessionToken ? { sessionToken: spawnedSessionToken } : {}),
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to record consent'
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}

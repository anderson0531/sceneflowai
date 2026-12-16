import { NextRequest, NextResponse } from 'next/server'
import { processVercelLogDrainBatch } from '@/lib/monitoring/opsMonitorRunner'
import {
  parseVercelLogDrainPayload,
  verifyVercelLogDrainSignature,
} from '@/lib/monitoring/vercelLogTriage'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function buildVerifyHeaders(): Record<string, string> {
  const verifyCode = process.env.VERCEL_LOG_DRAIN_VERIFY_CODE?.trim()
  return verifyCode ? { 'x-vercel-verify': verifyCode } : {}
}

/**
 * GET /api/webhooks/vercel-log-drain
 * Responds to Vercel Log Drain ownership verification probes with `x-vercel-verify`.
 */
export async function GET() {
  const headers = buildVerifyHeaders()
  return NextResponse.json(
    {
      ok: true,
      service: 'sceneflow-vercel-log-drain',
      verifyHeaderPresent: Boolean(headers['x-vercel-verify']),
    },
    { status: 200, headers }
  )
}

/**
 * POST /api/webhooks/vercel-log-drain
 * Receives real-time JSON / NDJSON runtime logs from Vercel Log Drains,
 * verifies HMAC-SHA1 `x-vercel-signature`, filters noise, deduplicates error
 * fingerprints, and escalates P0/P1 production issues to brian@sceneflowai.studio.
 */
export async function POST(request: NextRequest) {
  const verifyHeaders = buildVerifyHeaders()
  const rawBody = await request.text()

  // Handle Vercel's empty-body ownership verification probe
  if (!rawBody.trim() && verifyHeaders['x-vercel-verify']) {
    return NextResponse.json({ ok: true, verified: true }, { status: 200, headers: verifyHeaders })
  }

  const secret = process.env.VERCEL_LOG_DRAIN_SECRET?.trim()
  if (!secret) {
    return NextResponse.json(
      { error: 'VERCEL_LOG_DRAIN_SECRET is not configured' },
      { status: 503, headers: verifyHeaders }
    )
  }

  const signature = request.headers.get('x-vercel-signature')
  if (!verifyVercelLogDrainSignature(rawBody, signature, secret)) {
    return NextResponse.json(
      { error: 'Invalid Vercel Log Drain signature' },
      { status: 401, headers: verifyHeaders }
    )
  }

  try {
    const entries = parseVercelLogDrainPayload(rawBody)
    if (entries.length === 0) {
      return NextResponse.json(
        { ok: true, received: 0, matched: 0, escalated: 0 },
        { status: 200, headers: verifyHeaders }
      )
    }

    const result = await processVercelLogDrainBatch(entries)
    return NextResponse.json(
      { ok: true, ...result },
      { status: 200, headers: verifyHeaders }
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    return NextResponse.json(
      { ok: false, error: 'Log drain processing error', details: message },
      { status: 500, headers: verifyHeaders }
    )
  }
}

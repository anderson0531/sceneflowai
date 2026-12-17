import { NextRequest, NextResponse } from 'next/server'
import {
  detectDeviceTypeFromUserAgent,
  isLikelyBotUserAgent,
  sanitizeTelemetryBatch,
} from '@/lib/analytics/landingTelemetry'
import { recordLandingAnalyticsBatch } from '@/lib/analytics/landingAnalyticsStore'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * First-party cookieless landing page telemetry ingestion endpoint.
 * Accepts JSON or `text/plain` (`navigator.sendBeacon`) payloads, filters bots,
 * validates against canonical landing sections & locales, and writes a single
 * batched INSERT to Neon Postgres ($0 GCP spend, ad-blocker proof).
 */
export async function POST(request: NextRequest) {
  try {
    const ua = request.headers.get('user-agent')
    if (isLikelyBotUserAgent(ua)) {
      return new NextResponse(null, { status: 204 })
    }

    const rawBody = await request.text()
    if (!rawBody || rawBody.length > 32_768) {
      return new NextResponse(null, { status: 204 })
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(rawBody)
    } catch {
      return NextResponse.json({ ok: false, error: 'Invalid JSON' }, { status: 400 })
    }

    const rawEvents =
      parsed && typeof parsed === 'object' && 'events' in (parsed as Record<string, unknown>)
        ? (parsed as { events: unknown }).events
        : parsed

    const fallbackDevice = detectDeviceTypeFromUserAgent(ua)
    const events = sanitizeTelemetryBatch(rawEvents, fallbackDevice)
    if (events.length === 0) {
      return new NextResponse(null, { status: 204 })
    }

    const country = request.headers.get('x-vercel-ip-country') || null
    await recordLandingAnalyticsBatch(events, { country })

    return NextResponse.json({ ok: true, accepted: events.length }, { status: 202 })
  } catch (err) {
    // Telemetry must never surface disruptive errors to visitors
    console.warn('[POST /api/landing/telemetry] Dropped batch:', err)
    return new NextResponse(null, { status: 204 })
  }
}

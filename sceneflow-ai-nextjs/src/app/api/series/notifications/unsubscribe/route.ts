import { NextRequest, NextResponse } from 'next/server'
import { unsubscribeSeriesEmail } from '@/lib/series/seriesSubscribers'

export const dynamic = 'force-dynamic'

async function handleUnsubscribe(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const seriesId = sp.get('seriesId') || ''
  const email = sp.get('email') || ''
  const token = sp.get('token') || ''

  const result = await unsubscribeSeriesEmail(seriesId, email, token)
  if (result.status === 'invalid') {
    return NextResponse.json({ success: false, error: 'Invalid unsubscribe link' }, { status: 400 })
  }
  return NextResponse.json({
    success: true,
    status: result.status,
    seriesTitle: result.seriesTitle,
  })
}

/** Supports RFC 8058 List-Unsubscribe-Post one-click mail-client unsubscribes */
export async function POST(request: NextRequest) {
  try {
    return await handleUnsubscribe(request)
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Unsubscribe failed' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  try {
    return await handleUnsubscribe(request)
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Unsubscribe failed' },
      { status: 500 }
    )
  }
}

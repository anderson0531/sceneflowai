import { NextResponse, NextRequest } from 'next/server'
import { requireAdminSession } from '@/lib/admin/requireAdmin'

export async function GET() {
  const admin = await requireAdminSession()
  if (!admin.authorized) {
    return NextResponse.json({ error: 'Forbidden: admin access required' }, { status: 403 })
  }
  return NextResponse.json({
    status: 'ok',
    message: 'API is working',
    timestamp: new Date().toISOString()
  })
}

export async function POST(request: NextRequest) {
  const admin = await requireAdminSession()
  if (!admin.authorized) {
    return NextResponse.json({ error: 'Forbidden: admin access required' }, { status: 403 })
  }
  try {
    const body = await request.json()
    return NextResponse.json({
      status: 'ok',
      message: 'POST request received',
      data: body,
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    return NextResponse.json({
      status: 'error',
      message: 'Failed to parse JSON',
      timestamp: new Date().toISOString()
    }, { status: 400 })
  }
}

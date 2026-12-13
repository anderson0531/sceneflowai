import { NextRequest, NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/admin/requireAdmin'

export const runtime = 'nodejs'
import { testConnection } from '@/config/database'

export async function GET(request: NextRequest) {
  const admin = await requireAdminSession()
  if (!admin.authorized) {
    return NextResponse.json({ error: 'Forbidden: admin access required' }, { status: 403 })
  }
  try {
    // Test database connection
    await testConnection()
    
    return NextResponse.json({
      message: 'Database connection successful',
      timestamp: new Date().toISOString(),
      database: 'PostgreSQL',
      status: 'connected'
    })

  } catch (error) {
    console.error('Database connection error:', error)
    return NextResponse.json(
      { 
        error: 'Database connection failed',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  }
}

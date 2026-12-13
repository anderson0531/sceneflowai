import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireAdminSession } from '@/lib/admin/requireAdmin'
import { SetupDatabaseClient } from './SetupDatabaseClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Database Setup',
  robots: { index: false, follow: false },
}

export default async function SetupDatabasePage() {
  const admin = await requireAdminSession()
  if (!admin.authorized) {
    notFound()
  }
  return <SetupDatabaseClient />
}

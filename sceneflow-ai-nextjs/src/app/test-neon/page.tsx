import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { neon } from '@neondatabase/serverless'
import { requireAdminSession } from '@/lib/admin/requireAdmin'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Neon DB Test',
  robots: { index: false, follow: false },
}

export default async function TestNeonPage() {
  const admin = await requireAdminSession()
  if (!admin.authorized) {
    notFound()
  }

  async function create(formData: FormData) {
    'use server'
    const actionAdmin = await requireAdminSession()
    if (!actionAdmin.authorized) {
      throw new Error('Forbidden')
    }
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL not set')
    const sql = neon(url)
    await sql`CREATE TABLE IF NOT EXISTS comments (comment TEXT)`
    const comment = String(formData.get('comment') || '').slice(0, 500)
    if (comment) {
      await sql`INSERT INTO comments (comment) VALUES (${comment})`
    }
  }

  async function list(): Promise<Array<{ comment: string }>> {
    'use server'
    const actionAdmin = await requireAdminSession()
    if (!actionAdmin.authorized) return []
    const url = process.env.DATABASE_URL
    if (!url) return []
    const sql = neon(url)
    await sql`CREATE TABLE IF NOT EXISTS comments (comment TEXT)`
    const rows = await sql`SELECT comment FROM comments ORDER BY ctid DESC LIMIT 20`
    return rows as Array<{ comment: string }>
  }

  const rows = await list()

  return (
    <div style={{ padding: 24, color: 'white' }}>
      <h1 style={{ fontSize: 24, fontWeight: 700 }}>Neon test</h1>
      <form action={create} style={{ marginTop: 12 }}>
        <input
          type="text"
          name="comment"
          placeholder="write a comment"
          style={{ color: 'black', padding: 8, borderRadius: 6, marginRight: 8, width: 300 }}
        />
        <button
          type="submit"
          style={{ padding: '8px 12px', borderRadius: 6, background: '#3B82F6', color: 'white' }}
        >
          Submit
        </button>
      </form>
      <ul style={{ marginTop: 12 }}>
        {rows.map((r, i) => (
          <li key={i} style={{ color: '#9ca3af' }}>
            {r.comment}
          </li>
        ))}
      </ul>
    </div>
  )
}

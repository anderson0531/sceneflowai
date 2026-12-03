import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { requireAdminSession } from '@/lib/admin/requireAdmin'
import {
  isNetworkWatchEnabled,
  listLiveWatchCatalog,
} from '@/lib/network/networkCatalogService'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'SceneFlow Network — Curated Originals',
  description: 'Curated multi-episode series and feature premieres from SceneFlow Originals.',
  robots: { index: false, follow: false },
}

export default async function NetworkWatchPage() {
  const enabled = isNetworkWatchEnabled()
  if (!enabled) {
    const admin = await requireAdminSession()
    if (!admin.authorized) {
      notFound()
    }
  }

  const titles = await listLiveWatchCatalog().catch(() => [])

  return (
    <main className="min-h-screen bg-slate-950 text-white px-6 py-16">
      <div className="max-w-6xl mx-auto">
        <div className="mb-10 flex items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
              {enabled ? 'SceneFlow Network' : 'SceneFlow Network (Admin Preview)'}
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">
              Curated Originals &amp; World Vaults
            </h1>
          </div>
          <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-300">
            {titles.length} live {titles.length === 1 ? 'title' : 'titles'}
          </span>
        </div>

        {titles.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-slate-400">
            No live titles packaged yet. Accept and HLS-package Seed titles in Admin before enabling public Watch.
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {titles.map((title) => (
              <article
                key={title.titleId}
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 flex flex-col justify-between"
              >
                <div>
                  <span className="text-xs font-medium uppercase tracking-wider text-cyan-300">
                    {title.creatorName}
                  </span>
                  <h2 className="mt-2 text-xl font-semibold text-white">
                    {title.displayTitle}
                  </h2>
                </div>
                <div className="mt-6 flex items-center justify-between text-xs text-slate-400">
                  <span>Trailer: {title.trailerMinutes}m</span>
                  <span>
                    {title.requiresWatchEntitlement ? 'Watch Pass' : 'Free Premiere'}
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}

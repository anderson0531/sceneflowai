import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { Film, Sparkles, AlertCircle } from 'lucide-react'
import { resolveSeriesByJoinCode } from '@/lib/series/seriesPublishingServer'
import { normalizeSeriesJoinCode } from '@/lib/series/seriesPublishing'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Join Series',
  robots: { index: false, follow: false },
}

interface PageProps {
  params: Promise<{ code: string }>
  searchParams: Promise<{ lang?: string }>
}

/**
 * Public Series Join Code route (`/join/[code]`).
 *
 * Linked directly from YouTube video descriptions so the next family member or
 * contributor lands straight on the white-label provider's Client Intake portal
 * pre-bound with `?seriesCode=[code]`.
 */
export default async function SeriesJoinCodePage({ params, searchParams }: PageProps) {
  const { code } = await params
  const query = await searchParams
  const normalized = normalizeSeriesJoinCode(code)
  const resolved = normalized ? await resolveSeriesByJoinCode(normalized) : null

  if (resolved?.studioIntakeToken) {
    const qs = new URLSearchParams({ seriesCode: resolved.code })
    if (query.lang) qs.set('lang', query.lang)
    redirect(`/intake/${encodeURIComponent(resolved.studioIntakeToken)}?${qs.toString()}`)
  }

  if (!resolved) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-16 text-white">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center shadow-xl">
          <AlertCircle className="mx-auto mb-4 h-10 w-10 text-amber-400" />
          <h1 className="text-xl font-semibold">Series Code Not Found</h1>
          <p className="mt-2 text-sm text-slate-400">
            The series code <span className="font-mono text-slate-200">{normalized || code}</span>{' '}
            is inactive or could not be found. Please check the link in the video description or
            contact the series organizer.
          </p>
        </div>
      </div>
    )
  }

  const accent = resolved.accentColor || '#7c3aed'

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 px-4 py-16 text-white">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
        <div className="flex items-center gap-3">
          {resolved.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resolved.logoUrl}
              alt={resolved.studioName || resolved.seriesTitle}
              className="h-11 w-11 rounded-xl border border-slate-700 object-cover"
            />
          ) : (
            <div
              className="flex h-11 w-11 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: accent }}
            >
              <Film className="h-5 w-5" />
            </div>
          )}
          <div>
            {resolved.studioName ? (
              <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
                {resolved.studioName}
              </div>
            ) : null}
            <h1 className="text-xl font-bold text-white">{resolved.seriesTitle}</h1>
          </div>
        </div>

        <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-emerald-400">
            <Sparkles className="h-3.5 w-3.5" />
            Verified Series Code
          </div>
          <div className="mt-1 font-mono text-lg font-semibold tracking-wide text-white">
            {resolved.code}
          </div>
          <p className="mt-2 text-sm text-slate-300">
            {resolved.customCtaText ||
              (resolved.mode === 'family_legacy'
                ? `Add another family member's chapter to ${resolved.seriesTitle}.`
                : `Contribute a new episode to ${resolved.seriesTitle}.`)}
          </p>
        </div>

        {resolved.playlists.length > 0 ? (
          <div className="mt-5">
            <div className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Series Playlists
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {resolved.playlists.map((pl) => (
                <span
                  key={pl.key}
                  className="rounded-full border border-slate-700 bg-slate-800/70 px-3 py-1 text-xs text-slate-200"
                >
                  {pl.label}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap gap-3">
          {resolved.premiereHubUrl ? (
            <Link
              href={resolved.premiereHubUrl}
              className="inline-flex flex-1 items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
              style={{ backgroundColor: accent }}
            >
              Open Series Premiere Hub
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  )
}

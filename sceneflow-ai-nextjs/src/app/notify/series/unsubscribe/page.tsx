import Link from 'next/link'
import type { Metadata } from 'next'
import { AlertCircle, CheckCircle2 } from 'lucide-react'
import {
  unsubscribeSeriesEmail,
  type UnsubscribeSeriesResult,
} from '@/lib/series/seriesSubscribers'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Unsubscribe from Series Alerts',
  robots: { index: false, follow: false },
}

type UnsubscribePageProps = {
  searchParams: Promise<{ seriesId?: string; email?: string; token?: string }>
}

export default async function SeriesNotifyUnsubscribePage({
  searchParams,
}: UnsubscribePageProps) {
  const params = await searchParams
  const seriesId = typeof params.seriesId === 'string' ? params.seriesId : ''
  const email = typeof params.email === 'string' ? params.email : ''
  const token = typeof params.token === 'string' ? params.token : ''

  const result: UnsubscribeSeriesResult =
    seriesId && email && token
      ? await unsubscribeSeriesEmail(seriesId, email, token)
      : { status: 'invalid' }

  const ok = result.status === 'unsubscribed' || result.status === 'already'
  const Icon = ok ? CheckCircle2 : AlertCircle
  const title = ok ? 'You’re unsubscribed.' : 'That unsubscribe link isn’t valid.'
  const body = ok
    ? result.seriesTitle
      ? `You will no longer receive episode alert emails for "${result.seriesTitle}". You can re-subscribe anytime from the series page.`
      : 'You will no longer receive episode alert emails for this series.'
    : 'Please use the unsubscribe link from a recent episode alert email.'

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 px-4 py-16 text-white">
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-slate-900/80 p-8 text-center shadow-xl">
        <Icon
          className={`mx-auto mb-4 h-10 w-10 ${ok ? 'text-emerald-400' : 'text-amber-400'}`}
          aria-hidden
        />
        <h1 className="text-2xl font-bold md:text-3xl">{title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-300 md:text-base">{body}</p>
        <Link
          href="/"
          className="mt-8 inline-flex items-center justify-center rounded-lg border border-white/15 bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
        >
          Return Home
        </Link>
      </div>
    </div>
  )
}

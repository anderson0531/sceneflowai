import Link from 'next/link'
import type { Metadata } from 'next'
import { AlertCircle, CheckCircle2 } from 'lucide-react'
import {
  confirmSeriesSubscription,
  type ConfirmSeriesResult,
} from '@/lib/series/seriesSubscribers'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Confirm Series Episode Alerts',
  robots: { index: false, follow: false },
}

type ConfirmPageProps = {
  searchParams: Promise<{ seriesId?: string; email?: string; token?: string; exp?: string }>
}

function copyFor(result: ConfirmSeriesResult): { title: string; body: string; ok: boolean } {
  if (result.status === 'confirmed') {
    return {
      title: 'Episode alerts confirmed!',
      body: result.seriesTitle
        ? `You’re now subscribed to "${result.seriesTitle}". We’ll email you in your preferred language whenever a new episode arrives.`
        : 'You’re now subscribed. We’ll notify you whenever a new episode arrives.',
      ok: true,
    }
  }
  if (result.status === 'already') {
    return {
      title: 'You’re already subscribed.',
      body: result.seriesTitle
        ? `Your email is already confirmed for episode alerts from "${result.seriesTitle}".`
        : 'Your email is already confirmed for episode alerts.',
      ok: true,
    }
  }
  if (result.status === 'expired') {
    return {
      title: 'Confirmation link expired.',
      body: 'This confirmation link has expired. Return to the series page and enter your email again to receive a fresh link.',
      ok: false,
    }
  }
  return {
    title: 'That confirmation link isn’t valid.',
    body: 'Please use the link from your most recent episode alert email or re-subscribe on the series page.',
    ok: false,
  }
}

export default async function SeriesNotifyConfirmPage({ searchParams }: ConfirmPageProps) {
  const params = await searchParams
  const seriesId = typeof params.seriesId === 'string' ? params.seriesId : ''
  const email = typeof params.email === 'string' ? params.email : ''
  const token = typeof params.token === 'string' ? params.token : ''
  const exp = typeof params.exp === 'string' ? params.exp : ''

  const result: ConfirmSeriesResult =
    seriesId && email && token && exp
      ? await confirmSeriesSubscription(seriesId, email, token, exp)
      : { status: 'invalid' }

  const copy = copyFor(result)
  const Icon = copy.ok ? CheckCircle2 : AlertCircle
  const returnUrl =
    (result.status === 'confirmed' || result.status === 'already') && result.premiereHubUrl
      ? result.premiereHubUrl
      : '/'

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 px-4 py-16 text-white">
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-slate-900/80 p-8 text-center shadow-xl">
        <Icon
          className={`mx-auto mb-4 h-10 w-10 ${copy.ok ? 'text-emerald-400' : 'text-amber-400'}`}
          aria-hidden
        />
        <h1 className="text-2xl font-bold md:text-3xl">{copy.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-300 md:text-base">{copy.body}</p>
        <Link
          href={returnUrl}
          className="mt-8 inline-flex items-center justify-center rounded-lg bg-gradient-to-r from-cyan-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90"
        >
          {returnUrl === '/' ? 'Return Home' : 'Open Series Premiere Hub'}
        </Link>
      </div>
    </div>
  )
}

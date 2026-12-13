'use client'

import { useId, useState, type FormEvent } from 'react'
import { motion } from 'framer-motion'
import { CheckCircle2, Clapperboard, Loader2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'

export const FOR_FILMMAKERS_SECTION_ID = 'for-filmmakers'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const URL_PATTERN = /^https?:\/\/\S+$/i

type Status = 'idle' | 'submitting' | 'success' | 'error'

export function ForFilmmakersSection() {
  const t = useTranslations('forFilmmakers')
  const emailId = useId()
  const nameId = useId()
  const titleId = useId()
  const loglineId = useId()
  const audienceId = useId()
  const premiereId = useId()

  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [logline, setLogline] = useState('')
  const [audienceUrl, setAudienceUrl] = useState('')
  const [exclusivePremiere, setExclusivePremiere] = useState(false)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState('')

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const trimmedEmail = email.trim()
    const trimmedName = name.trim()
    const trimmedTitle = title.trim()
    const trimmedLogline = logline.trim()
    const trimmedAudience = audienceUrl.trim()

    if (!trimmedEmail || !trimmedName || !trimmedTitle || !trimmedLogline || !trimmedAudience) {
      setError(t('errorEmpty'))
      setStatus('error')
      return
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError(t('errorInvalidEmail'))
      setStatus('error')
      return
    }
    if (!URL_PATTERN.test(trimmedAudience)) {
      setError(t('errorInvalidUrl'))
      setStatus('error')
      return
    }

    setError('')
    setStatus('submitting')

    try {
      const response = await fetch('/api/originals-seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmedEmail,
          name: trimmedName,
          title: trimmedTitle,
          logline: trimmedLogline,
          audienceUrl: trimmedAudience,
          exclusivePremiere,
          source: 'for-filmmakers',
        }),
      })
      const payload = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) {
        throw new Error(payload.error || t('errorGeneric'))
      }
      setStatus('success')
    } catch (err) {
      setStatus('error')
      setError(err instanceof Error ? err.message : t('errorGeneric'))
    }
  }

  return (
    <section
      id={FOR_FILMMAKERS_SECTION_ID}
      className="bg-gradient-to-b from-slate-950 via-indigo-950/20 to-slate-950 py-10 sm:py-16 scroll-mt-20"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-indigo-500/25 bg-slate-900/70 p-6 sm:p-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="!mb-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
                <Clapperboard className="me-1.5 inline h-3.5 w-3.5 align-[-2px] text-cyan-400" />
                <span>{t('badge')}</span>
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-white">{t('heading')}</h2>
              <p className="!mb-0 mt-1.5 max-w-2xl text-sm sm:text-base leading-relaxed text-gray-300">
                {t('subtitle')}
              </p>
              <p className="!mb-0 mt-1.5 text-xs text-gray-500">{t('closedNote')}</p>
            </div>
            {status !== 'success' ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsFormOpen((prev) => !prev)}
                className="shrink-0 w-full sm:w-auto border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/15 hover:text-white"
              >
                {isFormOpen
                  ? (t.has('closeApplication') ? t('closeApplication') : 'Close Application')
                  : (t.has('applyButton') ? t('applyButton') : 'Apply for Seed Cohort')}
              </Button>
            ) : null}
          </div>

          {status === 'success' ? (
            <div
              role="status"
              className="mt-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-6 py-6 text-center"
            >
              <p className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-200">
                <CheckCircle2 className="h-4 w-4" aria-hidden />
                {t('successTitle')}
              </p>
              <p className="!mb-0 mt-2 text-sm text-emerald-100/80">{t('successBody')}</p>
            </div>
          ) : isFormOpen ? (
            <form
            onSubmit={onSubmit}
            className="mt-5 space-y-4 rounded-2xl border border-white/10 bg-slate-900/60 p-4 sm:p-6"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-left" htmlFor={emailId}>
                <span className="mb-1.5 block text-sm font-medium text-gray-200">{t('fields.email')}</span>
                <input
                  id={emailId}
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={t('fields.emailPlaceholder')}
                  className="w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-cyan-500/40 focus:outline-none"
                />
              </label>
              <label className="block text-left" htmlFor={nameId}>
                <span className="mb-1.5 block text-sm font-medium text-gray-200">{t('fields.name')}</span>
                <input
                  id={nameId}
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder={t('fields.namePlaceholder')}
                  className="w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-cyan-500/40 focus:outline-none"
                />
              </label>
            </div>
            <label className="block text-left" htmlFor={titleId}>
              <span className="mb-1.5 block text-sm font-medium text-gray-200">{t('fields.title')}</span>
              <input
                id={titleId}
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={t('fields.titlePlaceholder')}
                className="w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-cyan-500/40 focus:outline-none"
              />
            </label>
            <label className="block text-left" htmlFor={loglineId}>
              <span className="mb-1.5 block text-sm font-medium text-gray-200">{t('fields.logline')}</span>
              <textarea
                id={loglineId}
                rows={3}
                value={logline}
                onChange={(event) => setLogline(event.target.value)}
                placeholder={t('fields.loglinePlaceholder')}
                className="w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-cyan-500/40 focus:outline-none"
              />
            </label>
            <label className="block text-left" htmlFor={audienceId}>
              <span className="mb-1.5 block text-sm font-medium text-gray-200">
                {t('fields.audienceUrl')}
              </span>
              <input
                id={audienceId}
                type="url"
                value={audienceUrl}
                onChange={(event) => setAudienceUrl(event.target.value)}
                placeholder={t('fields.audiencePlaceholder')}
                className="w-full rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-cyan-500/40 focus:outline-none"
              />
            </label>
            <label className="flex items-start gap-3 text-left text-sm text-gray-300" htmlFor={premiereId}>
              <input
                id={premiereId}
                type="checkbox"
                checked={exclusivePremiere}
                onChange={(event) => setExclusivePremiere(event.target.checked)}
                className="mt-1 h-4 w-4 rounded border-white/20 bg-slate-950"
              />
              <span>{t('fields.exclusivePremiere')}</span>
            </label>
            {status === 'error' && error ? (
              <p role="alert" className="text-sm text-amber-300">
                {error}
              </p>
            ) : null}
            <Button type="submit" variant="primary" disabled={status === 'submitting'} className="w-full sm:w-auto">
              {status === 'submitting' ? (
                <>
                  <Loader2 className={cn('mr-2 h-4 w-4 animate-spin')} />
                  {t('submitting')}
                </>
              ) : (
                t('submit')
              )}
            </Button>
            <p className="text-xs text-gray-500">{t('privacy')}</p>
          </form>
          ) : null}
        </div>
      </div>
    </section>
  )
}

export default ForFilmmakersSection

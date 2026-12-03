'use client'

import React, { useId, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react'
import { SceneFlowStudioBrand } from '@/components/layout/SceneFlowStudioBrand'
import { AttributionCapture } from '@/components/marketing/AttributionCapture'
import {
  formatAttributionTag,
  readMarketingAttribution,
  trackMarketingEvent,
} from '@/lib/marketing/attribution'
import {
  COMPLIANCE_ADDRESS_LINE,
  type NurtureVerticalId,
} from '@/lib/marketing/nurtureTemplates'
import {
  getDefaultCreditsForTier,
  isPrelaunchAccessModeEnabled,
} from '@/lib/billing/prelaunchAccess'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { LEGAL_SUPPORT_EMAIL } from '@/config/legal/legalCopy'

export interface VerticalLeadFormConfig {
  vertical: NurtureVerticalId
  defaultTier: 'explorer' | 'starter' | 'pro' | 'studio'
  defaultUseCase: string
  heading: string
  subheading: string
  companyPlaceholder: string
  detailsPlaceholder: string
  submitLabel: string
  accent: 'cyan' | 'amber' | 'indigo'
}

export interface VerticalLandingShellProps {
  vertical: NurtureVerticalId
  headerCtaLabel: string
  headerCtaHref?: string
  leadForm: VerticalLeadFormConfig
  children: React.ReactNode
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const ACCENT_CLASSES = {
  cyan: {
    border: 'border-cyan-500/30',
    bg: 'from-cyan-950/35 via-slate-900/95 to-slate-950',
    button: 'from-cyan-400 via-teal-400 to-cyan-500 text-slate-950',
    badge: 'text-cyan-300',
  },
  amber: {
    border: 'border-amber-400/35',
    bg: 'from-amber-950/30 via-slate-900/95 to-slate-950',
    button: 'from-amber-300 via-amber-400 to-yellow-300 text-slate-950',
    badge: 'text-amber-200',
  },
  indigo: {
    border: 'border-indigo-400/35',
    bg: 'from-indigo-950/35 via-slate-900/95 to-slate-950',
    button: 'from-indigo-400 via-cyan-400 to-emerald-400 text-slate-950',
    badge: 'text-indigo-200',
  },
} as const

export function VerticalLandingShell({
  vertical,
  headerCtaLabel,
  headerCtaHref = '#request-access',
  leadForm,
  children,
}: VerticalLandingShellProps) {
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const palette = ACCENT_CLASSES[leadForm.accent]
  const emailId = useId()
  const nameId = useId()
  const companyId = useId()
  const detailsId = useId()

  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [projectDetails, setProjectDetails] = useState('')
  const [websiteHoneypot, setWebsiteHoneypot] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (submitting) return
    const cleanEmail = email.trim()
    if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail)) {
      setError('Please enter a valid work or studio email address.')
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const attribution = readMarketingAttribution()
      const sourceTag = formatAttributionTag(attribution, `for-${vertical}`)
      const res = await fetch('/api/access-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestType: 'initial_access',
          email: cleanEmail,
          fullName: fullName.trim() || null,
          companyName: companyName.trim() || null,
          useCase: leadForm.defaultUseCase,
          requestedTier: leadForm.defaultTier,
          requestedCredits: getDefaultCreditsForTier(leadForm.defaultTier),
          projectDetails: projectDetails.trim() || null,
          source: sourceTag,
          vertical,
          website: websiteHoneypot,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string }
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Could not submit request. Please try again.')
      }

      trackMarketingEvent('lead_submitted', {
        vertical,
        tier: leadForm.defaultTier,
        label: sourceTag,
      })
      setSubmitted(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit right now.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      data-testid={`vertical-landing-${vertical}`}
      className="min-h-screen bg-slate-950 text-white overflow-x-clip"
    >
      <AttributionCapture vertical={vertical} />

      {/* Slim Distraction-Free Header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 sm:h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <SceneFlowStudioBrand href="/" variant="app" nameClassName="text-white" />
            <Link
              href="/"
              className="hidden md:inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-slate-300 hover:border-white/25 hover:text-white transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              <span>Full Studio Overview</span>
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!prelaunchOnly ? (
              <Link
                href={getSignupUrlForTier(leadForm.defaultTier)}
                onClick={() =>
                  trackMarketingEvent('tier_selected', {
                    vertical,
                    tier: leadForm.defaultTier,
                    label: 'header_direct_signup',
                  })
                }
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r px-3.5 py-2 text-xs sm:text-sm font-bold shadow-sm transition-opacity hover:opacity-95 ${palette.button}`}
              >
                <span>{headerCtaLabel}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </Link>
            ) : (
              <a
                href={headerCtaHref}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r px-3.5 py-2 text-xs sm:text-sm font-bold shadow-sm transition-opacity hover:opacity-95 ${palette.button}`}
              >
                <span>{headerCtaLabel}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </a>
            )}
          </div>
        </div>
      </header>

      <main>{children}</main>

      {/* Dedicated Vertical Lead & January 2027 Soft Launch Request Section */}
      <section
        id="request-access"
        className="scroll-mt-20 border-t border-white/10 bg-gradient-to-b from-slate-950 via-slate-900/60 to-slate-950 py-14 sm:py-20 px-4 sm:px-6"
      >
        <div className="mx-auto max-w-3xl">
          <div
            className={`rounded-2xl border bg-gradient-to-br p-5 sm:p-8 shadow-2xl ${palette.border} ${palette.bg}`}
          >
            <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${palette.badge}`}>
              January 2027 Soft Launch · Priority Cohort Access
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-white leading-snug">
              {leadForm.heading}
            </h2>
            <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-300">
              {leadForm.subheading}
            </p>

            {submitted ? (
              <div
                role="status"
                data-testid="vertical-lead-success"
                className="mt-6 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-5 text-center"
              >
                <p className="inline-flex items-center gap-2 text-sm font-bold text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                  Request Received — Welcome Guide Sent to {email}
                </p>
                <p className="mt-2 text-xs sm:text-sm text-emerald-100/80">
                  We have logged your priority spot for our January 2027 Soft Launch cohort and
                  sent your tailored walkthrough links.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={websiteHoneypot}
                  onChange={(e) => setWebsiteHoneypot(e.target.value)}
                  className="hidden"
                  aria-hidden
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label htmlFor={nameId} className="block">
                    <span className="mb-1 block text-xs font-semibold text-slate-200">
                      Your Name
                    </span>
                    <input
                      id={nameId}
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full rounded-xl border border-white/15 bg-slate-950/85 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
                    />
                  </label>
                  <label htmlFor={emailId} className="block">
                    <span className="mb-1 block text-xs font-semibold text-slate-200">
                      Work or Studio Email *
                    </span>
                    <input
                      id={emailId}
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@studio.com"
                      className="w-full rounded-xl border border-white/15 bg-slate-950/85 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
                    />
                  </label>
                </div>

                <label htmlFor={companyId} className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-200">
                    Organization / Channel / Brokerage
                  </span>
                  <input
                    id={companyId}
                    type="text"
                    autoComplete="organization"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder={leadForm.companyPlaceholder}
                    className="w-full rounded-xl border border-white/15 bg-slate-950/85 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
                  />
                </label>

                <label htmlFor={detailsId} className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-200">
                    What would you like to produce first? (Optional)
                  </span>
                  <textarea
                    id={detailsId}
                    rows={2}
                    value={projectDetails}
                    onChange={(e) => setProjectDetails(e.target.value)}
                    placeholder={leadForm.detailsPlaceholder}
                    className="w-full rounded-xl border border-white/15 bg-slate-950/85 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
                  />
                </label>

                {error ? (
                  <p role="alert" className="text-xs font-semibold text-amber-300">
                    {error}
                  </p>
                ) : null}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r px-6 py-3 text-sm font-bold shadow-lg transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer ${palette.button}`}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        <span>Submitting…</span>
                      </>
                    ) : (
                      <>
                        <span>{leadForm.submitLabel}</span>
                        <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                      </>
                    )}
                  </button>
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden />
                    No card required today · Client media never trains AI
                  </span>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Clean Compliant Footer */}
      <footer className="border-t border-white/10 bg-slate-950 py-8 px-4 sm:px-6 text-center text-xs text-slate-500">
        <div className="mx-auto max-w-5xl space-y-2">
          <div className="flex flex-wrap items-center justify-center gap-4 text-slate-400">
            <Link href="/" className="hover:text-white transition-colors">
              SceneFlow Studio Home
            </Link>
            <Link href="/for/real-estate" className="hover:text-white transition-colors">
              For Real Estate
            </Link>
            <Link href="/for/funeral-homes" className="hover:text-white transition-colors">
              For Funeral Homes
            </Link>
            <Link href="/for/indie-studios" className="hover:text-white transition-colors">
              For Indie Studios
            </Link>
            <Link href="/privacy" className="hover:text-white transition-colors">
              Privacy
            </Link>
            <Link href="/trust-safety" className="hover:text-white transition-colors">
              Trust &amp; Safety
            </Link>
          </div>
          <p className="text-[11px] text-slate-500">
            {COMPLIANCE_ADDRESS_LINE} · {LEGAL_SUPPORT_EMAIL}
          </p>
        </div>
      </footer>
    </div>
  )
}

export default VerticalLandingShell

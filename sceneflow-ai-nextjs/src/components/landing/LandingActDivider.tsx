'use client'

import React from 'react'
import { ArrowDown } from 'lucide-react'
import { NvidiaInceptionBadge } from '@/components/landing/NvidiaInceptionBadge'

export interface LandingActQuickLink {
  id: string
  label: string
}

interface LandingActDividerProps {
  id: string
  actNumber: string
  eyebrow: string
  headline: string
  summary: string
  accent?: 'cyan' | 'violet' | 'emerald'
  showNvidiaBadge?: boolean
  quickLinks?: readonly LandingActQuickLink[]
}

const ACCENT_STYLES = {
  cyan: {
    border: 'border-cyan-500/20',
    glow: 'from-cyan-500/12 via-slate-950 to-slate-950',
    pill: 'border-cyan-400/35 bg-cyan-500/10 text-cyan-300',
    dot: 'bg-cyan-400',
    linkHover: 'hover:border-cyan-400/50 hover:text-cyan-200',
  },
  violet: {
    border: 'border-violet-500/20',
    glow: 'from-violet-500/12 via-slate-950 to-slate-950',
    pill: 'border-violet-400/35 bg-violet-500/10 text-violet-200',
    dot: 'bg-violet-400',
    linkHover: 'hover:border-violet-400/50 hover:text-violet-200',
  },
  emerald: {
    border: 'border-emerald-500/20',
    glow: 'from-emerald-500/12 via-slate-950 to-slate-950',
    pill: 'border-emerald-400/35 bg-emerald-500/10 text-emerald-300',
    dot: 'bg-emerald-400',
    linkHover: 'hover:border-emerald-400/50 hover:text-emerald-200',
  },
} as const

export function LandingActDivider({
  id,
  actNumber,
  eyebrow,
  headline,
  summary,
  accent = 'cyan',
  showNvidiaBadge = false,
  quickLinks = [],
}: LandingActDividerProps) {
  const styles = ACCENT_STYLES[accent]

  const scrollTo = (targetId: string) => {
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${targetId}`)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    }
    requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' })
    })
  }

  return (
    <div
      id={id}
      data-testid={`landing-act-${id}`}
      className={`relative scroll-mt-24 md:scroll-mt-28 border-t ${styles.border} bg-gradient-to-b ${styles.glow} py-8 sm:py-10`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center text-center gap-3">
          {showNvidiaBadge ? <NvidiaInceptionBadge variant="pill" /> : null}

          <div
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] ${styles.pill}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${styles.dot}`} aria-hidden />
            <span>
              {actNumber} · {eyebrow}
            </span>
          </div>

          <h2 className="max-w-3xl text-balance text-xl font-bold tracking-tight text-white sm:text-2xl lg:text-3xl">
            {headline}
          </h2>

          <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">{summary}</p>

          {quickLinks.length > 0 ? (
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              {quickLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => scrollTo(link.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-900/75 px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-slate-300 transition-colors cursor-pointer ${styles.linkHover}`}
                >
                  <span>{link.label}</span>
                  <ArrowDown className="h-3 w-3 opacity-70" aria-hidden />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

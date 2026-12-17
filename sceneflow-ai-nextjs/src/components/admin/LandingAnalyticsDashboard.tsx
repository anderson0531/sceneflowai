'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  BarChart3,
  Clock,
  Download,
  Eye,
  Film,
  Globe,
  Layers,
  Monitor,
  RefreshCw,
  Smartphone,
  Tablet,
  Users,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { LandingAnalyticsReport } from '@/lib/analytics/landingAnalyticsStore'
import { LANDING_LOCALES, getLocaleEnglishName } from '@/i18n/locale'

const RANGE_OPTIONS = [
  { days: 1, label: '24h' },
  { days: 7, label: '7d' },
  { days: 14, label: '14d' },
  { days: 30, label: '30d' },
  { days: 90, label: '90d' },
] as const

const TRACK_LABELS: Record<string, string> = {
  overview: 'Full Overview (Series → Promo)',
  automation: 'Deep Dive 1 · Automation & 4× Agents',
  review: 'Deep Dive 2 · Review, FlowDirector & Collab',
  director: 'Deep Dive 3 · Director Control & Mixer',
}

const ACT_BADGE_STYLES: Record<string, string> = {
  'act-0': 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
  'act-1': 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  'act-2': 'border-violet-500/40 bg-violet-500/15 text-violet-300',
  'act-3': 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  'act-4': 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(n))
}

function formatDurationSec(sec: number): string {
  if (!sec || sec <= 0) return '—'
  if (sec < 60) return `${sec.toFixed(1)}s`
  const m = Math.floor(sec / 60)
  const s = Math.round(sec % 60)
  return `${m}m ${s}s`
}

function csvCell(val: string | number): string {
  const s = String(val)
  return s.includes(',') || s.includes('"') || s.includes('\n')
    ? `"${s.replace(/"/g, '""')}"`
    : s
}

export function LandingAnalyticsDashboard({ adminEmail }: { adminEmail: string }) {
  const [rangeDays, setRangeDays] = useState<number>(30)
  const [localeFilter, setLocaleFilter] = useState<string>('all')
  const [matrixMetric, setMatrixMetric] = useState<'uniqueSessions' | 'views'>('uniqueSessions')
  const [report, setReport] = useState<LandingAnalyticsReport | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)

  const fetchReport = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const qs = new URLSearchParams({
        days: String(rangeDays),
        locale: localeFilter,
      })
      const res = await fetch(`/api/admin/landing-analytics?${qs.toString()}`, {
        cache: 'no-store',
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.report) {
        throw new Error(data?.message || data?.error || `HTTP ${res.status}`)
      }
      setReport(data.report as LandingAnalyticsReport)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics')
    } finally {
      setLoading(false)
    }
  }, [rangeDays, localeFilter])

  useEffect(() => {
    void fetchReport()
  }, [fetchReport])

  const maxMatrixValue = useMemo(() => {
    if (!report) return 1
    let maxVal = 0
    for (const sec of report.bySection) {
      const row = report.sectionByLanguage[sec.sectionId] || {}
      for (const loc of report.matrixLocales) {
        const val = row[loc]?.[matrixMetric] ?? 0
        if (val > maxVal) maxVal = val
      }
    }
    return Math.max(maxVal, 1)
  }, [report, matrixMetric])

  const handleExportCsv = useCallback(() => {
    if (!report) return
    const lines: string[] = []
    lines.push('=== LANGUAGE BREAKDOWN ===')
    lines.push(
      ['Locale', 'Language', 'Page Views', 'Unique Sessions', 'Share %', 'Avg Sections', 'Walkthrough Reach %', 'Pricing Reach %']
        .map(csvCell)
        .join(',')
    )
    for (const row of report.byLanguage) {
      lines.push(
        [
          row.locale,
          row.englishName,
          row.pageViews,
          row.uniqueSessions,
          row.sharePct,
          row.avgSectionsViewed,
          row.walkthroughReachPct,
          row.pricingReachPct,
        ]
          .map(csvCell)
          .join(',')
      )
    }

    lines.push('')
    lines.push(`=== SECTION x LANGUAGE MATRIX (${matrixMetric}) ===`)
    const header = [
      'Order',
      'Act',
      'Section ID',
      'Section',
      'Total Views',
      'Total Unique Sessions',
      'Reach %',
      'Avg Dwell (s)',
      ...report.matrixLocales.map((l) => `${l} (${getLocaleEnglishName(l)})`),
    ]
    lines.push(header.map(csvCell).join(','))

    for (const sec of report.bySection) {
      const cells = report.sectionByLanguage[sec.sectionId] || {}
      lines.push(
        [
          sec.order,
          sec.actLabel,
          sec.sectionId,
          sec.label,
          sec.views,
          sec.uniqueSessions,
          sec.reachPct,
          sec.avgDwellSec,
          ...report.matrixLocales.map((l) => cells[l]?.[matrixMetric] ?? 0),
        ]
          .map(csvCell)
          .join(',')
      )
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `sceneflow-landing-analytics-${rangeDays}d-${localeFilter}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }, [report, matrixMetric, rangeDays, localeFilter])

  const localeOptions = useMemo(() => {
    const active = new Set(report?.byLanguage.map((l) => l.locale) ?? [])
    return LANDING_LOCALES.map((code) => ({
      code,
      label: `${getLocaleEnglishName(code)} (${code})${active.has(code) ? ' •' : ''}`,
    }))
  }, [report?.byLanguage])

  return (
    <div className="min-h-screen bg-gray-950 text-white px-4 sm:px-6 lg:px-8 py-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-gray-800 pb-5">
          <div>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Admin Console
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Landing Page Views · Section &amp; Language Analytics
              </h1>
              <span className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                First-Party · Neon DB · $0 GCP
              </span>
            </div>
            <p className="text-xs sm:text-sm text-gray-400 mt-1">
              Cookieless, ad-blocker-proof section funnel, 14-language breakdown, and Walkthrough Proof telemetry · Signed in as{' '}
              <span className="text-cyan-400">{adminEmail}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Time range selector */}
            <div className="inline-flex rounded-xl border border-gray-800 bg-gray-900 p-1">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => setRangeDays(opt.days)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    rangeDays === opt.days
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Language filter */}
            <select
              aria-label="Filter by landing language"
              value={localeFilter}
              onChange={(e) => setLocaleFilter(e.target.value)}
              className="rounded-xl border border-gray-800 bg-gray-900 px-3 py-1.5 text-xs font-medium text-gray-200 focus:border-cyan-500 focus:outline-none"
            >
              <option value="all">All Languages (14)</option>
              {localeOptions.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void fetchReport()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-800 bg-gray-900 px-3 py-1.5 text-xs font-semibold text-gray-200 hover:bg-gray-800 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!report}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {error ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200">
            <strong>Failed to load analytics:</strong> {error}
          </div>
        ) : null}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-4">
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span>Landing Page Views</span>
              <Eye className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white tabular-nums">
              {report ? formatNumber(report.summary.totalPageViews) : '—'}
            </div>
            <div className="mt-1 text-[11px] text-gray-400">
              {report ? `${formatNumber(report.summary.uniqueSessions)} unique sessions` : 'Loading...'}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-4">
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span>Languages Reached</span>
              <Globe className="w-4 h-4 text-sky-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white tabular-nums">
              {report ? `${report.summary.activeLanguages} / 14` : '—'}
            </div>
            <div className="mt-1 text-[11px] text-gray-400">
              {report?.summary.topLocale
                ? `Top: ${getLocaleEnglishName(report.summary.topLocale)} (${report.summary.topLocale})`
                : 'No traffic yet'}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-4">
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span>Avg Sections / Visit</span>
              <Layers className="w-4 h-4 text-violet-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white tabular-nums">
              {report ? report.summary.avgSectionsPerSession.toFixed(1) : '—'}
            </div>
            <div className="mt-1 text-[11px] text-gray-400">
              {report ? `Pricing reach: ${report.summary.pricingReachPct}%` : '—'}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-4">
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span>Walkthrough Plays</span>
              <Film className="w-4 h-4 text-fuchsia-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white tabular-nums">
              {report ? formatNumber(report.summary.walkthroughPlays) : '—'}
            </div>
            <div className="mt-1 text-[11px] text-gray-400">
              {report
                ? `${formatNumber(report.summary.walkthroughUniqueViewers)} viewers · ${report.summary.walkthroughReachPct}% section reach`
                : '—'}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-4 col-span-2 lg:col-span-1">
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span>Top Country</span>
              <Users className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white">
              {report?.summary.topCountry || '—'}
            </div>
            <div className="mt-1 text-[11px] text-gray-400">
              {localeFilter === 'all' ? 'Global traffic' : `Filtered: ${localeFilter}`}
            </div>
          </div>
        </div>

        {/* Empty-state notice when first deployed */}
        {report && report.summary.totalPageViews === 0 ? (
          <div className="rounded-2xl border border-cyan-500/35 bg-cyan-950/20 p-5 text-sm text-cyan-100">
            <p className="font-semibold">Telemetry table is live and ready to record visits.</p>
            <p className="text-xs text-cyan-200/80 mt-1">
              Open <code className="rounded bg-slate-900 px-1.5 py-0.5">/</code> or any localized route (such as{' '}
              <code className="rounded bg-slate-900 px-1.5 py-0.5">/es</code>,{' '}
              <code className="rounded bg-slate-900 px-1.5 py-0.5">/hi</code>,{' '}
              <code className="rounded bg-slate-900 px-1.5 py-0.5">/zh-CN</code>) and scroll through sections or play a walkthrough track — views appear here immediately after refreshing.
            </p>
          </div>
        ) : null}

        {/* Daily Trend Chart */}
        <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-cyan-400" />
                Daily Landing Page Views &amp; Walkthrough Plays
              </h2>
              <p className="text-xs text-gray-400">
                UTC daily totals over the last {rangeDays} day{rangeDays === 1 ? '' : 's'}
                {localeFilter !== 'all' ? ` · Language: ${getLocaleEnglishName(localeFilter)} (${localeFilter})` : ''}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-gray-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" /> Page Views
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-indigo-400" /> Unique Sessions
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-fuchsia-400" /> Walkthrough Plays
              </span>
            </div>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={report?.dailySeries ?? []} margin={{ top: 6, right: 10, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradViews" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradSessions" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#818cf8" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#818cf8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="date" stroke="#64748b" tick={{ fontSize: 11 }} tickFormatter={(d: string) => d.slice(5)} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Area type="monotone" dataKey="pageViews" name="Page Views" stroke="#22d3ee" fill="url(#gradViews)" strokeWidth={2} />
                <Area type="monotone" dataKey="uniqueSessions" name="Unique Sessions" stroke="#818cf8" fill="url(#gradSessions)" strokeWidth={2} />
                <Area type="monotone" dataKey="walkthroughPlays" name="Walkthrough Plays" stroke="#e879f9" fill="none" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Breakdown by Language */}
        <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Globe className="w-4 h-4 text-sky-400" />
                Views Breakdown by Language
              </h2>
              <p className="text-xs text-gray-400">
                Click any language row to filter the scroll funnel, walkthrough stats, and traffic sources below.
              </p>
            </div>
            {localeFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => setLocaleFilter('all')}
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                Clear language filter ({localeFilter}) ×
              </button>
            ) : null}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-800 text-[11px] uppercase tracking-wider text-gray-400">
                  <th className="py-2.5 pr-3">Language</th>
                  <th className="py-2.5 px-3 text-right">Views</th>
                  <th className="py-2.5 px-3 text-right">Unique Sessions</th>
                  <th className="py-2.5 px-3 w-40">Traffic Share</th>
                  <th className="py-2.5 px-3 text-right">Avg Sections</th>
                  <th className="py-2.5 px-3 text-right">Walkthrough Reach</th>
                  <th className="py-2.5 pl-3 text-right">Pricing Reach</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/70">
                {report && report.byLanguage.length > 0 ? (
                  report.byLanguage.map((row) => {
                    const isActive = localeFilter === row.locale
                    return (
                      <tr
                        key={row.locale}
                        onClick={() => setLocaleFilter(isActive ? 'all' : row.locale)}
                        className={`cursor-pointer transition-colors ${
                          isActive ? 'bg-cyan-500/15' : 'hover:bg-gray-800/50'
                        }`}
                      >
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center justify-center rounded border border-gray-700 bg-gray-950 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
                              {row.locale}
                            </span>
                            <span className="font-medium text-white">{row.englishName}</span>
                            <span className="text-gray-400">{row.nativeName}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-gray-200">
                          {formatNumber(row.pageViews)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-white">
                          {formatNumber(row.uniqueSessions)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-800">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-400"
                                style={{ width: `${Math.min(100, Math.max(2, row.sharePct))}%` }}
                              />
                            </div>
                            <span className="w-11 text-right font-mono text-[11px] text-gray-300">
                              {row.sharePct}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-gray-200">
                          {row.avgSectionsViewed.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-fuchsia-300">
                          {row.walkthroughReachPct}%
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono text-emerald-300">
                          {row.pricingReachPct}%
                        </td>
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-gray-500">
                      No language view data recorded in this window yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Breakdown by Section (Scroll Funnel) */}
        <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-violet-400" />
                Views Breakdown by Landing Section (Act 0 → Act 4 Funnel)
              </h2>
              <p className="text-xs text-gray-400">
                Sections count only after ≥ 1.2s visible dwell (≥ 20% in viewport). Reach % is share of unique sessions reaching each section.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-800 text-[11px] uppercase tracking-wider text-gray-400">
                  <th className="py-2.5 pr-3">#</th>
                  <th className="py-2.5 px-3">Act</th>
                  <th className="py-2.5 px-3">Section</th>
                  <th className="py-2.5 px-3 text-right">Unique Sessions</th>
                  <th className="py-2.5 px-3 text-right">Total Views</th>
                  <th className="py-2.5 px-3 w-52">Session Reach %</th>
                  <th className="py-2.5 pl-3 text-right">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Avg Dwell
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/70">
                {(report?.bySection ?? []).map((sec) => (
                  <tr key={sec.sectionId} className="hover:bg-gray-800/40">
                    <td className="py-2.5 pr-3 font-mono text-gray-500">
                      {String(sec.order).padStart(2, '0')}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                          ACT_BADGE_STYLES[sec.act] || 'border-gray-700 bg-gray-800 text-gray-300'
                        }`}
                      >
                        {sec.actLabel}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-white">{sec.label}</span>
                        {sec.optional ? (
                          <span className="rounded bg-gray-800 px-1.5 py-0.5 text-[10px] text-gray-400">
                            Toggle / Tab
                          </span>
                        ) : null}
                      </div>
                      <div className="font-mono text-[10px] text-gray-500">#{sec.sectionId}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-white">
                      {formatNumber(sec.uniqueSessions)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-gray-300">
                      {formatNumber(sec.views)}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-violet-400 to-cyan-400"
                            style={{ width: `${Math.min(100, sec.reachPct)}%` }}
                          />
                        </div>
                        <span className="w-12 text-right font-mono text-[11px] text-gray-200">
                          {sec.reachPct}%
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono text-gray-300">
                      {formatDurationSec(sec.avgDwellSec)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section × Language Breakdown Matrix */}
        <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-white">
                Section × Language Breakdown Matrix
              </h2>
              <p className="text-xs text-gray-400">
                Cross-tabulation of every landing section against every active visitor language.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-gray-800 bg-gray-950 p-1">
              <button
                type="button"
                onClick={() => setMatrixMetric('uniqueSessions')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  matrixMetric === 'uniqueSessions'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                Unique Sessions
              </button>
              <button
                type="button"
                onClick={() => setMatrixMetric('views')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  matrixMetric === 'views'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                Total Views
              </button>
            </div>
          </div>

          {report && report.matrixLocales.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-gray-800 text-[11px] uppercase tracking-wider text-gray-400">
                    <th className="py-2 pr-3 sticky left-0 bg-gray-900 z-10 min-w-[200px]">
                      Section
                    </th>
                    {report.matrixLocales.map((loc) => (
                      <th key={loc} className="py-2 px-2 text-center font-mono min-w-[58px]">
                        <div className="text-cyan-300">{loc}</div>
                        <div className="text-[9px] font-sans font-normal normal-case text-gray-500 truncate max-w-[68px]">
                          {getLocaleEnglishName(loc)}
                        </div>
                      </th>
                    ))}
                    <th className="py-2 pl-3 text-right min-w-[68px]">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800/70">
                  {report.bySection.map((sec) => {
                    const rowCells = report.sectionByLanguage[sec.sectionId] || {}
                    let rowTotal = 0
                    for (const loc of report.matrixLocales) {
                      rowTotal += rowCells[loc]?.[matrixMetric] ?? 0
                    }
                    return (
                      <tr key={sec.sectionId} className="hover:bg-gray-800/30">
                        <td className="py-2 pr-3 sticky left-0 bg-gray-900/95 z-10">
                          <span className="font-mono text-[10px] text-gray-500 mr-1.5">
                            {String(sec.order).padStart(2, '0')}
                          </span>
                          <span className="font-medium text-gray-100">{sec.shortLabel}</span>
                        </td>
                        {report.matrixLocales.map((loc) => {
                          const val = rowCells[loc]?.[matrixMetric] ?? 0
                          const intensity = val > 0 ? Math.max(0.14, Math.min(0.75, val / maxMatrixValue)) : 0
                          return (
                            <td
                              key={loc}
                              className="py-2 px-2 text-center font-mono"
                              style={
                                val > 0
                                  ? {
                                      backgroundColor: `rgba(34, 211, 238, ${intensity.toFixed(2)})`,
                                      color: intensity > 0.45 ? '#020617' : '#e2e8f0',
                                    }
                                  : undefined
                              }
                            >
                              {val > 0 ? formatNumber(val) : <span className="text-gray-700">·</span>}
                            </td>
                          )
                        })}
                        <td className="py-2 pl-3 text-right font-mono font-semibold text-white">
                          {formatNumber(rowTotal)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-gray-500">
              Section × Language matrix populates automatically as visitors view landing sections across languages.
            </div>
          )}
        </div>

        {/* Walkthrough Proof Track Engagement */}
        <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Film className="w-4 h-4 text-fuchsia-400" />
              Live Proof Walkthrough Suite Engagement (4 Tracks)
            </h2>
            <p className="text-xs text-gray-400">
              Tracks which walkthrough videos visitors play, completion milestones (25% / 50% / 75% / 100%), and selected narration audio language.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-800 text-[11px] uppercase tracking-wider text-gray-400">
                  <th className="py-2.5 pr-3">Walkthrough Track</th>
                  <th className="py-2.5 px-3 text-right">Plays</th>
                  <th className="py-2.5 px-3 text-right">Unique Viewers</th>
                  <th className="py-2.5 px-3 text-right">25%</th>
                  <th className="py-2.5 px-3 text-right">50%</th>
                  <th className="py-2.5 px-3 text-right">75%</th>
                  <th className="py-2.5 px-3 text-right">100%</th>
                  <th className="py-2.5 pl-3">Audio Languages</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/70">
                {(report?.walkthroughTracks ?? []).map((wt) => {
                  const audioEntries = Object.entries(wt.audioLocales).sort((a, b) => b[1] - a[1])
                  return (
                    <tr key={wt.trackId} className="hover:bg-gray-800/40">
                      <td className="py-2.5 pr-3 font-medium text-white">
                        {TRACK_LABELS[wt.trackId] ?? wt.trackId}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-gray-200">
                        {formatNumber(wt.plays)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-white">
                        {formatNumber(wt.uniqueViewers)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-gray-300">
                        {formatNumber(wt.reached25)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-gray-300">
                        {formatNumber(wt.reached50)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-gray-300">
                        {formatNumber(wt.reached75)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-300">
                        {formatNumber(wt.reached100)}
                      </td>
                      <td className="py-2.5 pl-3">
                        <div className="flex flex-wrap gap-1">
                          {audioEntries.length > 0 ? (
                            audioEntries.map(([loc, count]) => (
                              <span
                                key={loc}
                                className="rounded border border-fuchsia-500/30 bg-fuchsia-500/10 px-1.5 py-0.5 font-mono text-[10px] text-fuchsia-200"
                              >
                                {loc}: {count}
                              </span>
                            ))
                          ) : (
                            <span className="text-gray-600">—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bottom 3-Col Row: Countries, Referrers, Devices & UTM */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-5">
            <h3 className="text-sm font-semibold text-white mb-3">Top Countries (Vercel Geo)</h3>
            <div className="space-y-2 text-xs">
              {report && report.topCountries.length > 0 ? (
                report.topCountries.map((row) => (
                  <div key={row.key} className="flex items-center justify-between">
                    <span className="font-mono text-gray-200">{row.key}</span>
                    <span className="font-mono text-gray-400">
                      <strong className="text-white">{formatNumber(row.sessions)}</strong> ({row.sharePct}%)
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-gray-500">No country data yet.</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-5">
            <h3 className="text-sm font-semibold text-white mb-3">Top Referrers</h3>
            <div className="space-y-2 text-xs">
              {report && report.topReferrers.length > 0 ? (
                report.topReferrers.map((row) => (
                  <div key={row.key} className="flex items-center justify-between gap-2">
                    <span className="truncate text-gray-200">{row.key}</span>
                    <span className="font-mono text-gray-400 shrink-0">
                      <strong className="text-white">{formatNumber(row.sessions)}</strong> ({row.sharePct}%)
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-gray-500">No referrer data yet.</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-800 bg-gray-900/80 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-white mb-3">Device Split</h3>
              <div className="space-y-2 text-xs">
                {(report?.deviceSplit ?? []).map((d) => {
                  const Icon =
                    d.device === 'mobile' ? Smartphone : d.device === 'tablet' ? Tablet : Monitor
                  return (
                    <div key={d.device} className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 capitalize text-gray-200">
                        <Icon className="w-3.5 h-3.5 text-cyan-400" />
                        {d.device}
                      </span>
                      <span className="font-mono text-gray-400">
                        <strong className="text-white">{formatNumber(d.sessions)}</strong> ({d.sharePct}%)
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {report && report.topUtmSources.length > 0 ? (
              <div className="border-t border-gray-800 pt-3">
                <h3 className="text-sm font-semibold text-white mb-2">Top UTM Sources</h3>
                <div className="space-y-1.5 text-xs">
                  {report.topUtmSources.map((row) => (
                    <div key={row.key} className="flex items-center justify-between">
                      <span className="font-mono text-cyan-300">{row.key}</span>
                      <span className="font-mono text-gray-300">{formatNumber(row.sessions)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}

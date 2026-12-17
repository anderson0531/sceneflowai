import crypto from 'crypto'
import { QueryTypes } from 'sequelize'
import { sequelize } from '@/models'
import { hasColumns } from '@/lib/database/schemaProbe'
import { getLocaleEnglishName, getLocaleNativeName } from '@/i18n/locale'
import {
  LANDING_SECTIONS,
  type LandingActId,
  type LandingDeviceType,
  type SanitizedLandingTelemetryEvent,
} from './landingTelemetry'

let landingAnalyticsTableReady = false
let ensurePromise: Promise<void> | null = null

export async function ensureLandingAnalyticsTable(): Promise<void> {
  if (landingAnalyticsTableReady) return
  if (ensurePromise) return ensurePromise

  ensurePromise = (async () => {
    try {
      if (
        await hasColumns('landing_analytics_events', [
          'id',
          'event_type',
          'session_id',
          'locale',
          'section_id',
          'created_at',
        ])
      ) {
        landingAnalyticsTableReady = true
        return
      }

      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS landing_analytics_events (
          id UUID PRIMARY KEY,
          event_type VARCHAR(24) NOT NULL,
          session_id VARCHAR(64) NOT NULL,
          locale VARCHAR(16) NOT NULL,
          section_id VARCHAR(64),
          path VARCHAR(128) NOT NULL DEFAULT '/',
          country VARCHAR(8),
          device_type VARCHAR(16) NOT NULL DEFAULT 'desktop',
          referrer_host VARCHAR(128),
          utm_source VARCHAR(64),
          utm_campaign VARCHAR(64),
          dwell_ms INTEGER,
          track_id VARCHAR(32),
          chapter_id VARCHAR(64),
          audio_locale VARCHAR(16),
          milestone_pct SMALLINT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `)
      await sequelize.query(`
        CREATE INDEX IF NOT EXISTS idx_landing_analytics_created
          ON landing_analytics_events (created_at DESC);
      `)
      await sequelize.query(`
        CREATE INDEX IF NOT EXISTS idx_landing_analytics_type_created
          ON landing_analytics_events (event_type, created_at DESC);
      `)
      await sequelize.query(`
        CREATE INDEX IF NOT EXISTS idx_landing_analytics_locale_created
          ON landing_analytics_events (locale, created_at DESC);
      `)
      await sequelize.query(`
        CREATE INDEX IF NOT EXISTS idx_landing_analytics_section_locale
          ON landing_analytics_events (section_id, locale, created_at DESC);
      `)
      landingAnalyticsTableReady = true
    } finally {
      ensurePromise = null
    }
  })()

  return ensurePromise
}

export interface LandingTelemetryRequestMeta {
  country: string | null
}

/**
 * Persists a sanitized batch of landing page telemetry events into Neon Postgres
 * in a single parameterized multi-row INSERT.
 */
export async function recordLandingAnalyticsBatch(
  events: SanitizedLandingTelemetryEvent[],
  meta: LandingTelemetryRequestMeta
): Promise<number> {
  if (events.length === 0) return 0
  await ensureLandingAnalyticsTable()

  const country = meta.country ? meta.country.trim().toUpperCase().slice(0, 8) : null
  const placeholders: string[] = []
  const replacements: Record<string, unknown> = {}

  events.forEach((ev, idx) => {
    const p = `e${idx}_`
    placeholders.push(
      `(:${p}id, :${p}event_type, :${p}session_id, :${p}locale, :${p}section_id, :${p}path, :${p}country, :${p}device_type, :${p}referrer_host, :${p}utm_source, :${p}utm_campaign, :${p}dwell_ms, :${p}track_id, :${p}chapter_id, :${p}audio_locale, :${p}milestone_pct)`
    )
    replacements[`${p}id`] = crypto.randomUUID()
    replacements[`${p}event_type`] = ev.eventType
    replacements[`${p}session_id`] = ev.sessionId
    replacements[`${p}locale`] = ev.locale
    replacements[`${p}section_id`] = ev.sectionId
    replacements[`${p}path`] = ev.path
    replacements[`${p}country`] = country
    replacements[`${p}device_type`] = ev.deviceType
    replacements[`${p}referrer_host`] = ev.referrerHost
    replacements[`${p}utm_source`] = ev.utmSource
    replacements[`${p}utm_campaign`] = ev.utmCampaign
    replacements[`${p}dwell_ms`] = ev.dwellMs
    replacements[`${p}track_id`] = ev.trackId
    replacements[`${p}chapter_id`] = ev.chapterId
    replacements[`${p}audio_locale`] = ev.audioLocale
    replacements[`${p}milestone_pct`] = ev.milestonePct
  })

  await sequelize.query(
    `
      INSERT INTO landing_analytics_events (
        id, event_type, session_id, locale, section_id, path, country,
        device_type, referrer_host, utm_source, utm_campaign, dwell_ms,
        track_id, chapter_id, audio_locale, milestone_pct
      )
      VALUES ${placeholders.join(', ')}
    `,
    {
      replacements,
      type: QueryTypes.INSERT,
    }
  )

  return events.length
}

export interface LandingAnalyticsDailyPoint {
  date: string
  pageViews: number
  uniqueSessions: number
  walkthroughPlays: number
}

export interface LandingAnalyticsLanguageRow {
  locale: string
  englishName: string
  nativeName: string
  pageViews: number
  uniqueSessions: number
  sharePct: number
  avgSectionsViewed: number
  walkthroughReachPct: number
  pricingReachPct: number
}

export interface LandingAnalyticsSectionRow {
  sectionId: string
  order: number
  act: LandingActId
  actLabel: string
  label: string
  shortLabel: string
  optional: boolean
  views: number
  uniqueSessions: number
  reachPct: number
  avgDwellSec: number
}

export interface LandingAnalyticsMatrixCell {
  views: number
  uniqueSessions: number
}

export interface LandingAnalyticsWalkthroughTrackRow {
  trackId: string
  plays: number
  uniqueViewers: number
  reached25: number
  reached50: number
  reached75: number
  reached100: number
  audioLocales: Record<string, number>
}

export interface LandingAnalyticsCountRow {
  key: string
  sessions: number
  views: number
  sharePct: number
}

export interface LandingAnalyticsReport {
  generatedAt: string
  rangeDays: number
  localeFilter: string
  summary: {
    totalPageViews: number
    uniqueSessions: number
    activeLanguages: number
    avgSectionsPerSession: number
    walkthroughReachPct: number
    pricingReachPct: number
    walkthroughPlays: number
    walkthroughUniqueViewers: number
    topLocale: string | null
    topCountry: string | null
  }
  dailySeries: LandingAnalyticsDailyPoint[]
  byLanguage: LandingAnalyticsLanguageRow[]
  bySection: LandingAnalyticsSectionRow[]
  matrixLocales: string[]
  sectionByLanguage: Record<string, Record<string, LandingAnalyticsMatrixCell>>
  walkthroughTracks: LandingAnalyticsWalkthroughTrackRow[]
  topCountries: LandingAnalyticsCountRow[]
  topReferrers: LandingAnalyticsCountRow[]
  topUtmSources: LandingAnalyticsCountRow[]
  deviceSplit: Array<{ device: LandingDeviceType; sessions: number; sharePct: number }>
}

function pct(part: number, whole: number): number {
  if (!whole || whole <= 0) return 0
  return Math.round((part / whole) * 1000) / 10
}

function buildDateBuckets(rangeDays: number, now = new Date()): string[] {
  const days = Math.max(1, Math.min(rangeDays, 90))
  const buckets: string[] = []
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(todayUtc.getTime() - i * 86_400_000)
    buckets.push(d.toISOString().slice(0, 10))
  }
  return buckets
}

export interface BuildReportInputs {
  rangeDays: number
  localeFilter: string
  now?: Date
  dailyRows: Array<{
    day: string
    page_views: string | number
    unique_sessions: string | number
    walkthrough_plays: string | number
  }>
  languageRows: Array<{
    locale: string
    page_views: string | number
    unique_sessions: string | number
    section_sessions_sum: string | number
    walkthrough_sessions: string | number
    pricing_sessions: string | number
  }>
  sectionRows: Array<{
    section_id: string
    views: string | number
    unique_sessions: string | number
    avg_dwell_ms: string | number | null
  }>
  matrixRows: Array<{
    section_id: string
    locale: string
    views: string | number
    unique_sessions: string | number
  }>
  walkthroughRows: Array<{
    track_id: string
    plays: string | number
    unique_viewers: string | number
    reached_25: string | number
    reached_50: string | number
    reached_75: string | number
    reached_100: string | number
  }>
  walkthroughAudioRows: Array<{
    track_id: string
    audio_locale: string
    events: string | number
  }>
  countryRows: Array<{ key: string; sessions: string | number; views: string | number }>
  referrerRows: Array<{ key: string; sessions: string | number; views: string | number }>
  utmRows: Array<{ key: string; sessions: string | number; views: string | number }>
  deviceRows: Array<{ device: string; sessions: string | number }>
  totalsRow: {
    total_page_views: string | number
    unique_sessions: string | number
    total_section_session_pairs: string | number
    walkthrough_section_sessions: string | number
    pricing_section_sessions: string | number
    walkthrough_plays: string | number
    walkthrough_unique_viewers: string | number
  } | null
}

/**
 * Pure aggregator function so both SQL results and Vitest unit tests share identical logic.
 */
export function buildLandingAnalyticsReport(input: BuildReportInputs): LandingAnalyticsReport {
  const now = input.now ?? new Date()
  const totalPageViews = Number(input.totalsRow?.total_page_views ?? 0)
  const uniqueSessions = Number(input.totalsRow?.unique_sessions ?? 0)
  const totalSectionPairs = Number(input.totalsRow?.total_section_session_pairs ?? 0)
  const walkthroughSectionSessions = Number(input.totalsRow?.walkthrough_section_sessions ?? 0)
  const pricingSectionSessions = Number(input.totalsRow?.pricing_section_sessions ?? 0)
  const walkthroughPlays = Number(input.totalsRow?.walkthrough_plays ?? 0)
  const walkthroughUniqueViewers = Number(input.totalsRow?.walkthrough_unique_viewers ?? 0)

  // Daily series padded with zero-value days
  const dailyMap = new Map(
    input.dailyRows.map((r) => [
      String(r.day).slice(0, 10),
      {
        pageViews: Number(r.page_views ?? 0),
        uniqueSessions: Number(r.unique_sessions ?? 0),
        walkthroughPlays: Number(r.walkthrough_plays ?? 0),
      },
    ])
  )
  const dailySeries: LandingAnalyticsDailyPoint[] = buildDateBuckets(input.rangeDays, now).map((date) => {
    const found = dailyMap.get(date)
    return {
      date,
      pageViews: found?.pageViews ?? 0,
      uniqueSessions: found?.uniqueSessions ?? 0,
      walkthroughPlays: found?.walkthroughPlays ?? 0,
    }
  })

  // Language breakdown (always uses global or filtered language rows)
  const totalLangSessions = input.languageRows.reduce((acc, r) => acc + Number(r.unique_sessions ?? 0), 0)
  const byLanguage: LandingAnalyticsLanguageRow[] = input.languageRows
    .map((r) => {
      const sessions = Number(r.unique_sessions ?? 0)
      const views = Number(r.page_views ?? 0)
      const secPairs = Number(r.section_sessions_sum ?? 0)
      const wtSessions = Number(r.walkthrough_sessions ?? 0)
      const prSessions = Number(r.pricing_sessions ?? 0)
      return {
        locale: r.locale,
        englishName: getLocaleEnglishName(r.locale),
        nativeName: getLocaleNativeName(r.locale),
        pageViews: views,
        uniqueSessions: sessions,
        sharePct: pct(sessions, totalLangSessions),
        avgSectionsViewed: sessions > 0 ? Math.round((secPairs / sessions) * 10) / 10 : 0,
        walkthroughReachPct: pct(wtSessions, sessions),
        pricingReachPct: pct(prSessions, sessions),
      }
    })
    .sort((a, b) => b.uniqueSessions - a.uniqueSessions || b.pageViews - a.pageViews)

  // Ordered section funnel
  const sectionRowMap = new Map(input.sectionRows.map((r) => [r.section_id, r]))
  const bySection: LandingAnalyticsSectionRow[] = LANDING_SECTIONS.map((spec) => {
    const row = sectionRowMap.get(spec.id)
    const views = Number(row?.views ?? 0)
    const sessions = Number(row?.unique_sessions ?? 0)
    const avgDwellMs = row?.avg_dwell_ms != null ? Number(row.avg_dwell_ms) : 0
    return {
      sectionId: spec.id,
      order: spec.order,
      act: spec.act,
      actLabel: spec.actLabel,
      label: spec.label,
      shortLabel: spec.shortLabel,
      optional: Boolean(spec.optional),
      views,
      uniqueSessions: sessions,
      reachPct: pct(sessions, uniqueSessions),
      avgDwellSec: avgDwellMs > 0 ? Math.round((avgDwellMs / 1000) * 10) / 10 : 0,
    }
  })

  // Section × Language matrix
  const matrixLocales = byLanguage.map((l) => l.locale)
  const sectionByLanguage: Record<string, Record<string, LandingAnalyticsMatrixCell>> = {}
  for (const spec of LANDING_SECTIONS) {
    sectionByLanguage[spec.id] = {}
  }
  for (const row of input.matrixRows) {
    if (!sectionByLanguage[row.section_id]) {
      sectionByLanguage[row.section_id] = {}
    }
    sectionByLanguage[row.section_id][row.locale] = {
      views: Number(row.views ?? 0),
      uniqueSessions: Number(row.unique_sessions ?? 0),
    }
  }

  // Walkthrough proof engagement by track
  const wtAudioByTrack = new Map<string, Record<string, number>>()
  for (const row of input.walkthroughAudioRows) {
    const existing = wtAudioByTrack.get(row.track_id) ?? {}
    existing[row.audio_locale] = Number(row.events ?? 0)
    wtAudioByTrack.set(row.track_id, existing)
  }
  const wtRowMap = new Map(input.walkthroughRows.map((r) => [r.track_id, r]))
  const walkthroughTracks: LandingAnalyticsWalkthroughTrackRow[] = (
    ['overview', 'automation', 'review', 'director'] as const
  ).map((trackId) => {
    const r = wtRowMap.get(trackId)
    return {
      trackId,
      plays: Number(r?.plays ?? 0),
      uniqueViewers: Number(r?.unique_viewers ?? 0),
      reached25: Number(r?.reached_25 ?? 0),
      reached50: Number(r?.reached_50 ?? 0),
      reached75: Number(r?.reached_75 ?? 0),
      reached100: Number(r?.reached_100 ?? 0),
      audioLocales: wtAudioByTrack.get(trackId) ?? {},
    }
  })

  const mapCountRows = (rows: Array<{ key: string; sessions: string | number; views: string | number }>) => {
    const denom = uniqueSessions || rows.reduce((acc, r) => acc + Number(r.sessions ?? 0), 0)
    return rows.map((r) => {
      const sessions = Number(r.sessions ?? 0)
      return {
        key: r.key || 'direct',
        sessions,
        views: Number(r.views ?? 0),
        sharePct: pct(sessions, denom),
      }
    })
  }

  const topCountries = mapCountRows(input.countryRows)
  const topReferrers = mapCountRows(input.referrerRows)
  const topUtmSources = mapCountRows(input.utmRows)

  const deviceCounts: Record<LandingDeviceType, number> = { desktop: 0, mobile: 0, tablet: 0 }
  for (const row of input.deviceRows) {
    const key = (row.device === 'mobile' || row.device === 'tablet' ? row.device : 'desktop') as LandingDeviceType
    deviceCounts[key] += Number(row.sessions ?? 0)
  }
  const deviceTotal = deviceCounts.desktop + deviceCounts.mobile + deviceCounts.tablet
  const deviceSplit: Array<{ device: LandingDeviceType; sessions: number; sharePct: number }> = (
    ['desktop', 'mobile', 'tablet'] as const
  ).map((device) => ({
    device,
    sessions: deviceCounts[device],
    sharePct: pct(deviceCounts[device], deviceTotal),
  }))

  return {
    generatedAt: now.toISOString(),
    rangeDays: input.rangeDays,
    localeFilter: input.localeFilter,
    summary: {
      totalPageViews,
      uniqueSessions,
      activeLanguages: byLanguage.length,
      avgSectionsPerSession: uniqueSessions > 0 ? Math.round((totalSectionPairs / uniqueSessions) * 10) / 10 : 0,
      walkthroughReachPct: pct(walkthroughSectionSessions, uniqueSessions),
      pricingReachPct: pct(pricingSectionSessions, uniqueSessions),
      walkthroughPlays,
      walkthroughUniqueViewers,
      topLocale: byLanguage[0]?.locale ?? null,
      topCountry: topCountries[0]?.key ?? null,
    },
    dailySeries,
    byLanguage,
    bySection,
    matrixLocales,
    sectionByLanguage,
    walkthroughTracks,
    topCountries,
    topReferrers,
    topUtmSources,
    deviceSplit,
  }
}

export async function getLandingAnalyticsReport(options?: {
  rangeDays?: number
  localeFilter?: string
}): Promise<LandingAnalyticsReport> {
  await ensureLandingAnalyticsTable()

  const rangeDays = Math.max(1, Math.min(Number(options?.rangeDays || 30), 90))
  const rawLocale = (options?.localeFilter || 'all').trim()
  const localeFilter = rawLocale && rawLocale !== 'all' ? rawLocale : 'all'
  const since = new Date(Date.now() - rangeDays * 86_400_000).toISOString()

  const localeWhere = localeFilter !== 'all' ? 'AND locale = :locale' : ''
  const replacements: Record<string, unknown> = { since }
  if (localeFilter !== 'all') replacements.locale = localeFilter

  const [
    totalsRows,
    dailyRows,
    languageRows,
    sectionRows,
    matrixRows,
    walkthroughRows,
    walkthroughAudioRows,
    countryRows,
    referrerRows,
    utmRows,
    deviceRows,
  ] = await Promise.all([
    sequelize.query<{
      total_page_views: string
      unique_sessions: string
      total_section_session_pairs: string
      walkthrough_section_sessions: string
      pricing_section_sessions: string
      walkthrough_plays: string
      walkthrough_unique_viewers: string
    }>(
      `
      SELECT
        COUNT(*) FILTER (WHERE event_type = 'page_view') AS total_page_views,
        COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'page_view') AS unique_sessions,
        COUNT(DISTINCT (session_id || '|' || section_id)) FILTER (WHERE event_type = 'section_view' AND section_id IS NOT NULL) AS total_section_session_pairs,
        COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'section_view' AND section_id = 'full-walkthrough-proof') AS walkthrough_section_sessions,
        COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'section_view' AND section_id = 'pricing') AS pricing_section_sessions,
        COUNT(*) FILTER (WHERE event_type = 'walkthrough_play' AND COALESCE(milestone_pct, 0) = 0) AS walkthrough_plays,
        COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'walkthrough_play') AS walkthrough_unique_viewers
      FROM landing_analytics_events
      WHERE created_at >= :since ${localeWhere}
      `,
      { replacements, type: QueryTypes.SELECT }
    ),

    sequelize.query<{
      day: string
      page_views: string
      unique_sessions: string
      walkthrough_plays: string
    }>(
      `
      SELECT
        TO_CHAR(DATE_TRUNC('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
        COUNT(*) FILTER (WHERE event_type = 'page_view') AS page_views,
        COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'page_view') AS unique_sessions,
        COUNT(*) FILTER (WHERE event_type = 'walkthrough_play' AND COALESCE(milestone_pct, 0) = 0) AS walkthrough_plays
      FROM landing_analytics_events
      WHERE created_at >= :since ${localeWhere}
      GROUP BY 1
      ORDER BY 1 ASC
      `,
      { replacements, type: QueryTypes.SELECT }
    ),

    // Always aggregate all languages across the window so the Language table & Matrix show the full multilingual split
    sequelize.query<{
      locale: string
      page_views: string
      unique_sessions: string
      section_sessions_sum: string
      walkthrough_sessions: string
      pricing_sessions: string
    }>(
      `
      SELECT
        locale,
        COUNT(*) FILTER (WHERE event_type = 'page_view') AS page_views,
        COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'page_view') AS unique_sessions,
        COUNT(DISTINCT (session_id || '|' || section_id)) FILTER (WHERE event_type = 'section_view' AND section_id IS NOT NULL) AS section_sessions_sum,
        COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'section_view' AND section_id = 'full-walkthrough-proof') AS walkthrough_sessions,
        COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'section_view' AND section_id = 'pricing') AS pricing_sessions
      FROM landing_analytics_events
      WHERE created_at >= :since
      GROUP BY locale
      HAVING COUNT(*) FILTER (WHERE event_type IN ('page_view', 'section_view')) > 0
      ORDER BY unique_sessions DESC, page_views DESC
      `,
      { replacements: { since }, type: QueryTypes.SELECT }
    ),

    sequelize.query<{
      section_id: string
      views: string
      unique_sessions: string
      avg_dwell_ms: string | null
    }>(
      `
      SELECT
        section_id,
        COUNT(*) FILTER (WHERE event_type = 'section_view') AS views,
        COUNT(DISTINCT session_id) FILTER (WHERE event_type = 'section_view') AS unique_sessions,
        AVG(dwell_ms) FILTER (WHERE event_type = 'section_dwell' AND dwell_ms IS NOT NULL) AS avg_dwell_ms
      FROM landing_analytics_events
      WHERE created_at >= :since
        AND section_id IS NOT NULL
        AND event_type IN ('section_view', 'section_dwell')
        ${localeWhere}
      GROUP BY section_id
      `,
      { replacements, type: QueryTypes.SELECT }
    ),

    // Section × Language matrix across all active locales
    sequelize.query<{
      section_id: string
      locale: string
      views: string
      unique_sessions: string
    }>(
      `
      SELECT
        section_id,
        locale,
        COUNT(*) AS views,
        COUNT(DISTINCT session_id) AS unique_sessions
      FROM landing_analytics_events
      WHERE created_at >= :since
        AND event_type = 'section_view'
        AND section_id IS NOT NULL
      GROUP BY section_id, locale
      `,
      { replacements: { since }, type: QueryTypes.SELECT }
    ),

    sequelize.query<{
      track_id: string
      plays: string
      unique_viewers: string
      reached_25: string
      reached_50: string
      reached_75: string
      reached_100: string
    }>(
      `
      SELECT
        track_id,
        COUNT(*) FILTER (WHERE COALESCE(milestone_pct, 0) = 0) AS plays,
        COUNT(DISTINCT session_id) AS unique_viewers,
        COUNT(DISTINCT session_id) FILTER (WHERE milestone_pct >= 25) AS reached_25,
        COUNT(DISTINCT session_id) FILTER (WHERE milestone_pct >= 50) AS reached_50,
        COUNT(DISTINCT session_id) FILTER (WHERE milestone_pct >= 75) AS reached_75,
        COUNT(DISTINCT session_id) FILTER (WHERE milestone_pct >= 100) AS reached_100
      FROM landing_analytics_events
      WHERE created_at >= :since
        AND event_type = 'walkthrough_play'
        AND track_id IS NOT NULL
        ${localeWhere}
      GROUP BY track_id
      `,
      { replacements, type: QueryTypes.SELECT }
    ),

    sequelize.query<{
      track_id: string
      audio_locale: string
      events: string
    }>(
      `
      SELECT
        track_id,
        COALESCE(audio_locale, 'en') AS audio_locale,
        COUNT(DISTINCT session_id) AS events
      FROM landing_analytics_events
      WHERE created_at >= :since
        AND event_type = 'walkthrough_play'
        AND track_id IS NOT NULL
        ${localeWhere}
      GROUP BY track_id, COALESCE(audio_locale, 'en')
      `,
      { replacements, type: QueryTypes.SELECT }
    ),

    sequelize.query<{ key: string; sessions: string; views: string }>(
      `
      SELECT
        COALESCE(NULLIF(country, ''), 'Unknown') AS key,
        COUNT(DISTINCT session_id) AS sessions,
        COUNT(*) AS views
      FROM landing_analytics_events
      WHERE created_at >= :since AND event_type = 'page_view' ${localeWhere}
      GROUP BY 1
      ORDER BY sessions DESC, views DESC
      LIMIT 12
      `,
      { replacements, type: QueryTypes.SELECT }
    ),

    sequelize.query<{ key: string; sessions: string; views: string }>(
      `
      SELECT
        COALESCE(NULLIF(referrer_host, ''), 'Direct / None') AS key,
        COUNT(DISTINCT session_id) AS sessions,
        COUNT(*) AS views
      FROM landing_analytics_events
      WHERE created_at >= :since AND event_type = 'page_view' ${localeWhere}
      GROUP BY 1
      ORDER BY sessions DESC, views DESC
      LIMIT 12
      `,
      { replacements, type: QueryTypes.SELECT }
    ),

    sequelize.query<{ key: string; sessions: string; views: string }>(
      `
      SELECT
        utm_source AS key,
        COUNT(DISTINCT session_id) AS sessions,
        COUNT(*) AS views
      FROM landing_analytics_events
      WHERE created_at >= :since
        AND event_type = 'page_view'
        AND utm_source IS NOT NULL
        ${localeWhere}
      GROUP BY 1
      ORDER BY sessions DESC, views DESC
      LIMIT 10
      `,
      { replacements, type: QueryTypes.SELECT }
    ),

    sequelize.query<{ device: string; sessions: string }>(
      `
      SELECT
        device_type AS device,
        COUNT(DISTINCT session_id) AS sessions
      FROM landing_analytics_events
      WHERE created_at >= :since AND event_type = 'page_view' ${localeWhere}
      GROUP BY 1
      `,
      { replacements, type: QueryTypes.SELECT }
    ),
  ])

  return buildLandingAnalyticsReport({
    rangeDays,
    localeFilter,
    totalsRow: totalsRows[0] ?? null,
    dailyRows,
    languageRows,
    sectionRows,
    matrixRows,
    walkthroughRows,
    walkthroughAudioRows,
    countryRows,
    referrerRows,
    utmRows,
    deviceRows,
  })
}

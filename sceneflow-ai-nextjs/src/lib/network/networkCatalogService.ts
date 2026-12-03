/**
 * Phase 2–3: SceneFlow Network Catalog, Companion World Vault, Heartbeat & Pool Settlement
 *
 * Strictly enforces the cold-start gate from `docs/SCENEFLOW_NETWORK_PLAYBOOK.md`:
 * `/watch` and public catalog routes remain disabled (`isNetworkWatchEnabled() === false`)
 * until Seed titles are accepted, packaged, and explicitly enabled via env flag.
 */

import crypto from 'crypto'
import { qualifyWatchHeartbeat, utcDayKey } from './qualifiedWatch'
import { referralBountyForMonth, settleMonthlyWatchPool } from './poolSettlement'
import { submitNetworkHlsTranscodeJob } from './transcoderPackaging'
import type {
  MonthlyPoolResult,
  NetworkCatalogEntry,
  NetworkProgrammingDecision,
  NetworkTitle,
  NetworkTitleStatus,
  WatchHeartbeat,
} from './types'

export interface NetworkTitleRecord extends NetworkTitle {
  slug: string
  creatorName: string
  seriesId?: string | null
  trailerMinutes: number
  requiresWatchEntitlement: boolean
  companionVaultEnabled: boolean
  locales: string[]
  transcoderJobName?: string | null
  decisionNotes?: string | null
  decidedBy?: string | null
  createdAt: string
  updatedAt: string
}

export interface CompanionWorldVaultDto {
  titleId: string
  slug: string
  title: string
  logline: string
  seriesSynopsis: string | null
  visualStyle: string | null
  cast: Array<{ name: string; role?: string; descriptor?: string; imageUrl?: string }>
  locales: string[]
  companionVaultEnabled: boolean
}

export function isNetworkWatchEnabled(): boolean {
  const serverFlag = process.env.NETWORK_WATCH_ENABLED?.trim().toLowerCase()
  const publicFlag = process.env.NEXT_PUBLIC_NETWORK_WATCH_ENABLED?.trim().toLowerCase()
  return serverFlag === 'true' || serverFlag === '1' || publicFlag === 'true' || publicFlag === '1'
}

export function slugifyNetworkTitle(raw: string): string {
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)
  return base || `title-${crypto.randomUUID().slice(0, 8)}`
}

export function buildCompanionWorldVaultDto(input: {
  titleRecord: Pick<
    NetworkTitleRecord,
    'id' | 'slug' | 'title' | 'logline' | 'locales' | 'companionVaultEnabled'
  >
  projectMetadata?: Record<string, unknown> | null
  seriesMetadata?: Record<string, unknown> | null
}): CompanionWorldVaultDto {
  const pMeta = (input.projectMetadata || {}) as Record<string, any>
  const sMeta = (input.seriesMetadata || {}) as Record<string, any>
  const visionCharacters = Array.isArray(pMeta.visionPhase?.characters)
    ? pMeta.visionPhase.characters
    : []
  const seriesCast = Array.isArray(sMeta.productionBible?.characters)
    ? sMeta.productionBible.characters
    : []
  const rawCast = seriesCast.length > 0 ? seriesCast : visionCharacters

  const cast = rawCast.slice(0, 16).map((c: any) => ({
    name: String(c?.name || 'Character').trim(),
    ...(typeof c?.role === 'string' ? { role: c.role } : {}),
    ...(typeof c?.description === 'string'
      ? { descriptor: c.description }
      : typeof c?.descriptor === 'string'
        ? { descriptor: c.descriptor }
        : {}),
    ...(typeof c?.referenceImage === 'string'
      ? { imageUrl: c.referenceImage }
      : typeof c?.imageUrl === 'string'
        ? { imageUrl: c.imageUrl }
        : {}),
  }))

  const seriesSynopsis =
    typeof sMeta.synopsis === 'string'
      ? sMeta.synopsis
      : typeof pMeta.blueprint?.synopsis === 'string'
        ? pMeta.blueprint.synopsis
        : null

  const visualStyle =
    typeof sMeta.aesthetic === 'string'
      ? sMeta.aesthetic
      : typeof pMeta.visionPhase?.visualStyle === 'string'
        ? pMeta.visionPhase.visualStyle
        : null

  return {
    titleId: input.titleRecord.id,
    slug: input.titleRecord.slug,
    title: input.titleRecord.title,
    logline: input.titleRecord.logline,
    seriesSynopsis,
    visualStyle,
    cast,
    locales: input.titleRecord.locales,
    companionVaultEnabled: input.titleRecord.companionVaultEnabled,
  }
}

function mapNetworkTitleRow(row: Record<string, any>): NetworkTitleRecord {
  const localesRaw = row.locales_json
  const locales = Array.isArray(localesRaw)
    ? localesRaw.filter((l): l is string => typeof l === 'string')
    : ['en']

  return {
    id: String(row.id),
    slug: String(row.slug),
    creatorUserId: String(row.creator_user_id),
    creatorName: String(row.creator_name || 'SceneFlow Creator'),
    projectId: String(row.project_id),
    seriesId: row.series_id ? String(row.series_id) : null,
    title: String(row.title),
    logline: String(row.logline || ''),
    exclusivePremiereUntil: row.exclusive_premiere_until
      ? new Date(row.exclusive_premiere_until).toISOString()
      : undefined,
    status: (row.status || 'submitted') as NetworkTitleStatus,
    mezzanineUri: row.mezzanine_uri ? String(row.mezzanine_uri) : undefined,
    hlsPrefix: row.hls_prefix ? String(row.hls_prefix) : undefined,
    transcoderJobName: row.transcoder_job_name ? String(row.transcoder_job_name) : null,
    trailerMinutes: Number(row.trailer_minutes ?? 1.5),
    requiresWatchEntitlement: row.requires_watch_entitlement !== false,
    companionVaultEnabled: row.companion_vault_enabled !== false,
    locales,
    decisionNotes: row.decision_notes ? String(row.decision_notes) : null,
    decidedBy: row.decided_by ? String(row.decided_by) : null,
    packagedAt: row.packaged_at ? new Date(row.packaged_at).toISOString() : undefined,
    liveAt: row.live_at ? new Date(row.live_at).toISOString() : undefined,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  }
}

export async function submitTitleForNetwork(input: {
  creatorUserId: string
  creatorName?: string
  projectId: string
  seriesId?: string | null
  title: string
  logline: string
  slug?: string
  mezzanineUri?: string
  exclusivePremiereUntil?: string
  locales?: string[]
}): Promise<NetworkTitleRecord> {
  const { ensureSceneFlowNetworkTables } = await import(
    '@/lib/database/migrateSceneFlowNetwork'
  )
  const { sequelize } = await import('@/models')
  const { QueryTypes } = await import('sequelize')

  await ensureSceneFlowNetworkTables()

  const id = crypto.randomUUID()
  const slug = slugifyNetworkTitle(input.slug || input.title)
  const locales =
    input.locales && input.locales.length > 0
      ? Array.from(new Set(input.locales.map((l) => l.trim()).filter(Boolean)))
      : ['en']

  const rows = (await sequelize.query(
    `
    INSERT INTO network_titles (
      id, slug, creator_user_id, creator_name, project_id, series_id,
      title, logline, exclusive_premiere_until, status, mezzanine_uri, locales_json
    )
    VALUES (
      :id, :slug, :creatorUserId, :creatorName, :projectId, :seriesId,
      :title, :logline, :exclusivePremiereUntil, 'submitted', :mezzanineUri, :localesJson::jsonb
    )
    RETURNING *
    `,
    {
      replacements: {
        id,
        slug,
        creatorUserId: input.creatorUserId,
        creatorName: input.creatorName || 'SceneFlow Creator',
        projectId: input.projectId,
        seriesId: input.seriesId || null,
        title: input.title.trim(),
        logline: input.logline.trim(),
        exclusivePremiereUntil: input.exclusivePremiereUntil || null,
        mezzanineUri: input.mezzanineUri || null,
        localesJson: JSON.stringify(locales),
      },
      type: QueryTypes.SELECT,
    }
  )) as Record<string, any>[]

  return mapNetworkTitleRow(rows[0])
}

export async function listNetworkTitles(statusFilter?: NetworkTitleStatus): Promise<NetworkTitleRecord[]> {
  const { ensureSceneFlowNetworkTables } = await import(
    '@/lib/database/migrateSceneFlowNetwork'
  )
  const { sequelize } = await import('@/models')
  const { QueryTypes } = await import('sequelize')

  await ensureSceneFlowNetworkTables()

  const rows = (await sequelize.query(
    statusFilter
      ? `SELECT * FROM network_titles WHERE status = :status ORDER BY created_at DESC LIMIT 200`
      : `SELECT * FROM network_titles ORDER BY created_at DESC LIMIT 200`,
    {
      replacements: statusFilter ? { status: statusFilter } : undefined,
      type: QueryTypes.SELECT,
    }
  )) as Record<string, any>[]

  return rows.map(mapNetworkTitleRow)
}

export async function listLiveWatchCatalog(): Promise<NetworkCatalogEntry[]> {
  const titles = await listNetworkTitles('live')
  return titles.map((t) => ({
    titleId: t.id,
    slug: t.slug,
    displayTitle: t.title,
    creatorName: t.creatorName,
    trailerMinutes: t.trailerMinutes,
    requiresWatchEntitlement: t.requiresWatchEntitlement,
  }))
}

export async function getNetworkTitleBySlug(slug: string): Promise<NetworkTitleRecord | null> {
  const { ensureSceneFlowNetworkTables } = await import(
    '@/lib/database/migrateSceneFlowNetwork'
  )
  const { sequelize } = await import('@/models')
  const { QueryTypes } = await import('sequelize')

  await ensureSceneFlowNetworkTables()

  const rows = (await sequelize.query(
    `SELECT * FROM network_titles WHERE slug = :slug LIMIT 1`,
    { replacements: { slug: slug.trim() }, type: QueryTypes.SELECT }
  )) as Record<string, any>[]

  return rows[0] ? mapNetworkTitleRow(rows[0]) : null
}

export async function decideNetworkTitle(input: {
  titleId: string
  decision: NetworkProgrammingDecision | 'live'
  adminEmail: string
  notes?: string
  packageHls?: boolean
  hlsOutputPrefix?: string
}): Promise<{ title: NetworkTitleRecord; packaging?: Awaited<ReturnType<typeof submitNetworkHlsTranscodeJob>> }> {
  const { ensureSceneFlowNetworkTables } = await import(
    '@/lib/database/migrateSceneFlowNetwork'
  )
  const { sequelize } = await import('@/models')
  const { QueryTypes } = await import('sequelize')

  await ensureSceneFlowNetworkTables()

  const existingRows = (await sequelize.query(
    `SELECT * FROM network_titles WHERE id = :titleId LIMIT 1`,
    { replacements: { titleId: input.titleId }, type: QueryTypes.SELECT }
  )) as Record<string, any>[]

  if (!existingRows[0]) {
    throw new Error('Network title not found')
  }
  const current = mapNetworkTitleRow(existingRows[0])

  let nextStatus: NetworkTitleStatus = input.decision
  let packaging: Awaited<ReturnType<typeof submitNetworkHlsTranscodeJob>> | undefined
  let hlsPrefix = current.hlsPrefix || null
  let transcoderJobName = current.transcoderJobName || null
  let packagedAt: string | null = current.packagedAt || null

  if (input.decision === 'accepted' && input.packageHls && current.mezzanineUri) {
    const bucket = process.env.GCS_NETWORK_HLS_BUCKET || process.env.GCS_RENDER_BUCKET || 'sceneflow-network-hls'
    const prefix = input.hlsOutputPrefix || `gs://${bucket}/titles/${current.id}/hls/`
    packaging = await submitNetworkHlsTranscodeJob({
      titleId: current.id,
      inputUri: current.mezzanineUri,
      outputUriPrefix: prefix,
      locales: current.locales,
    })
    hlsPrefix = packaging.hlsManifestUri
    transcoderJobName = packaging.jobName || null
    if (packaging.submitted) {
      nextStatus = 'packaged'
      packagedAt = new Date().toISOString()
    }
  }

  const liveAt = nextStatus === 'live' ? new Date().toISOString() : current.liveAt || null

  const updatedRows = (await sequelize.query(
    `
    UPDATE network_titles
    SET status = :status,
        hls_prefix = :hlsPrefix,
        transcoder_job_name = :transcoderJobName,
        decision_notes = :notes,
        decided_by = :decidedBy,
        packaged_at = COALESCE(:packagedAt::timestamptz, packaged_at),
        live_at = COALESCE(:liveAt::timestamptz, live_at),
        updated_at = NOW()
    WHERE id = :titleId
    RETURNING *
    `,
    {
      replacements: {
        titleId: input.titleId,
        status: nextStatus,
        hlsPrefix,
        transcoderJobName,
        notes: input.notes || null,
        decidedBy: input.adminEmail,
        packagedAt,
        liveAt,
      },
      type: QueryTypes.SELECT,
    }
  )) as Record<string, any>[]

  return {
    title: mapNetworkTitleRow(updatedRows[0]),
    packaging,
  }
}

export async function recordQualifiedHeartbeat(
  beat: WatchHeartbeat
): Promise<
  | { ok: true; addedSeconds: number; totalDaySeconds: number; utcDay: string }
  | { ok: false; reason: string }
> {
  const { ensureSceneFlowNetworkTables } = await import(
    '@/lib/database/migrateSceneFlowNetwork'
  )
  const { sequelize } = await import('@/models')
  const { QueryTypes } = await import('sequelize')

  await ensureSceneFlowNetworkTables()
  const day = utcDayKey(beat.atMs)

  const existing = (await sequelize.query(
    `
    SELECT qualified_seconds
    FROM network_watch_heartbeats
    WHERE title_id = :titleId AND account_id = :accountId AND utc_day = :utcDay
    LIMIT 1
    `,
    {
      replacements: { titleId: beat.titleId, accountId: beat.accountId, utcDay: day },
      type: QueryTypes.SELECT,
    }
  )) as Array<{ qualified_seconds: number }>

  const alreadyCounted = Number(existing[0]?.qualified_seconds ?? 0)
  const qualified = qualifyWatchHeartbeat(beat, alreadyCounted)
  if (!qualified.ok) {
    return qualified
  }

  const nextTotal = alreadyCounted + qualified.seconds
  await sequelize.query(
    `
    INSERT INTO network_watch_heartbeats (
      title_id, account_id, utc_day, qualified_seconds, last_elapsed_seconds, updated_at
    )
    VALUES (:titleId, :accountId, :utcDay, :addedSeconds, :elapsedSeconds, NOW())
    ON CONFLICT (title_id, account_id, utc_day) DO UPDATE SET
      qualified_seconds = network_watch_heartbeats.qualified_seconds + EXCLUDED.qualified_seconds,
      last_elapsed_seconds = GREATEST(network_watch_heartbeats.last_elapsed_seconds, EXCLUDED.last_elapsed_seconds),
      updated_at = NOW()
    `,
    {
      replacements: {
        titleId: beat.titleId,
        accountId: beat.accountId,
        utcDay: day,
        addedSeconds: qualified.seconds,
        elapsedSeconds: Math.round(beat.titleElapsedSeconds),
      },
    }
  )

  return {
    ok: true,
    addedSeconds: qualified.seconds,
    totalDaySeconds: nextTotal,
    utcDay: day,
  }
}

export async function runMonthlyPoolSettlement(input: {
  monthKey: string
  grossWatchRevenue: number
  paymentGatewayFees: number
  hostingAndCdnCost: number
  transcodeCost: number
  settledBy: string
  persist?: boolean
}): Promise<{
  monthKey: string
  pool: MonthlyPoolResult
  referralBounties: Array<{ creatorId: string; activeSubscribers: number; totalBountyUsd: number }>
}> {
  const { ensureSceneFlowNetworkTables } = await import(
    '@/lib/database/migrateSceneFlowNetwork'
  )
  const { sequelize } = await import('@/models')
  const { QueryTypes } = await import('sequelize')

  await ensureSceneFlowNetworkTables()

  const dayPrefix = `${input.monthKey}-%`
  const watchRows = (await sequelize.query(
    `
    SELECT title_id, SUM(qualified_seconds) AS total_seconds
    FROM network_watch_heartbeats
    WHERE utc_day LIKE :dayPrefix
    GROUP BY title_id
    `,
    { replacements: { dayPrefix }, type: QueryTypes.SELECT }
  )) as Array<{ title_id: string; total_seconds: string | number }>

  const qualifiedMinutesByTitle: Record<string, number> = {}
  for (const row of watchRows) {
    qualifiedMinutesByTitle[String(row.title_id)] = Number(
      (Number(row.total_seconds || 0) / 60).toFixed(2)
    )
  }

  const pool = settleMonthlyWatchPool({
    grossWatchRevenue: input.grossWatchRevenue,
    paymentGatewayFees: input.paymentGatewayFees,
    hostingAndCdnCost: input.hostingAndCdnCost,
    transcodeCost: input.transcodeCost,
    qualifiedMinutesByTitle,
  })

  const referralRows = (await sequelize.query(
    `
    SELECT creator_id, COUNT(*)::int AS active_count
    FROM network_referral_attributions
    WHERE active = TRUE
    GROUP BY creator_id
    `,
    { type: QueryTypes.SELECT }
  )) as Array<{ creator_id: string; active_count: number }>

  const referralBounties = referralRows.map((r) => ({
    creatorId: String(r.creator_id),
    activeSubscribers: Number(r.active_count || 0),
    totalBountyUsd: referralBountyForMonth(Number(r.active_count || 0)),
  }))

  if (input.persist) {
    await sequelize.query(
      `
      INSERT INTO network_monthly_settlements (
        month_key, gross_watch_revenue, payment_gateway_fees, hosting_and_cdn_cost,
        transcode_cost, net_revenue, creator_pool, platform_share,
        shares_json, bounties_json, settled_by, settled_at
      )
      VALUES (
        :monthKey, :grossWatchRevenue, :paymentGatewayFees, :hostingAndCdnCost,
        :transcodeCost, :netRevenue, :creatorPool, :platformShare,
        :sharesJson::jsonb, :bountiesJson::jsonb, :settledBy, NOW()
      )
      ON CONFLICT (month_key) DO UPDATE SET
        gross_watch_revenue = EXCLUDED.gross_watch_revenue,
        payment_gateway_fees = EXCLUDED.payment_gateway_fees,
        hosting_and_cdn_cost = EXCLUDED.hosting_and_cdn_cost,
        transcode_cost = EXCLUDED.transcode_cost,
        net_revenue = EXCLUDED.net_revenue,
        creator_pool = EXCLUDED.creator_pool,
        platform_share = EXCLUDED.platform_share,
        shares_json = EXCLUDED.shares_json,
        bounties_json = EXCLUDED.bounties_json,
        settled_by = EXCLUDED.settled_by,
        settled_at = NOW()
      `,
      {
        replacements: {
          monthKey: input.monthKey,
          grossWatchRevenue: input.grossWatchRevenue,
          paymentGatewayFees: input.paymentGatewayFees,
          hostingAndCdnCost: input.hostingAndCdnCost,
          transcodeCost: input.transcodeCost,
          netRevenue: pool.netRevenue,
          creatorPool: pool.creatorPool,
          platformShare: pool.platformShare,
          sharesJson: JSON.stringify(pool.shares),
          bountiesJson: JSON.stringify(referralBounties),
          settledBy: input.settledBy,
        },
      }
    )
  }

  return { monthKey: input.monthKey, pool, referralBounties }
}

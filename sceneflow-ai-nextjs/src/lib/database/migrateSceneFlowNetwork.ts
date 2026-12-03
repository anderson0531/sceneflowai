import { sequelize } from '@/models'
import { hasColumns } from '@/lib/database/schemaProbe'

let sceneFlowNetworkReady = false

export async function ensureSceneFlowNetworkTables(): Promise<void> {
  if (sceneFlowNetworkReady) return

  const titlesExist = await hasColumns('network_titles', [
    'id',
    'slug',
    'creator_user_id',
    'project_id',
    'title',
    'status',
  ])
  const heartbeatsExist = await hasColumns('network_watch_heartbeats', [
    'title_id',
    'account_id',
    'utc_day',
    'qualified_seconds',
  ])
  const settlementsExist = await hasColumns('network_monthly_settlements', [
    'month_key',
    'gross_watch_revenue',
    'creator_pool',
  ])

  if (titlesExist && heartbeatsExist && settlementsExist) {
    sceneFlowNetworkReady = true
    return
  }

  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS network_titles (
      id UUID PRIMARY KEY,
      slug VARCHAR(160) NOT NULL UNIQUE,
      creator_user_id VARCHAR(255) NOT NULL,
      creator_name VARCHAR(255) NOT NULL DEFAULT 'SceneFlow Creator',
      project_id VARCHAR(255) NOT NULL,
      series_id VARCHAR(255),
      title VARCHAR(255) NOT NULL,
      logline TEXT NOT NULL,
      exclusive_premiere_until TIMESTAMPTZ,
      status VARCHAR(32) NOT NULL DEFAULT 'submitted',
      mezzanine_uri TEXT,
      hls_prefix TEXT,
      transcoder_job_name TEXT,
      trailer_minutes DOUBLE PRECISION NOT NULL DEFAULT 1.5,
      requires_watch_entitlement BOOLEAN NOT NULL DEFAULT TRUE,
      companion_vault_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      locales_json JSONB NOT NULL DEFAULT '["en"]'::jsonb,
      decision_notes TEXT,
      decided_by VARCHAR(255),
      packaged_at TIMESTAMPTZ,
      live_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)
  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_network_titles_status
    ON network_titles (status, live_at);
  `)

  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS network_watch_heartbeats (
      title_id UUID NOT NULL,
      account_id VARCHAR(255) NOT NULL,
      utc_day VARCHAR(10) NOT NULL,
      qualified_seconds INTEGER NOT NULL DEFAULT 0,
      last_elapsed_seconds INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (title_id, account_id, utc_day)
    );
  `)
  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_network_heartbeats_day
    ON network_watch_heartbeats (utc_day, title_id);
  `)

  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS network_referral_attributions (
      id UUID PRIMARY KEY,
      creator_id VARCHAR(255) NOT NULL,
      referred_subscriber_id VARCHAR(255) NOT NULL UNIQUE,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      monthly_bounty_usd NUMERIC(8, 2) NOT NULL DEFAULT 1.00,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)

  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS network_monthly_settlements (
      month_key VARCHAR(7) PRIMARY KEY,
      gross_watch_revenue NUMERIC(12, 2) NOT NULL DEFAULT 0,
      payment_gateway_fees NUMERIC(12, 2) NOT NULL DEFAULT 0,
      hosting_and_cdn_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
      transcode_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
      net_revenue NUMERIC(12, 2) NOT NULL DEFAULT 0,
      creator_pool NUMERIC(12, 2) NOT NULL DEFAULT 0,
      platform_share NUMERIC(12, 2) NOT NULL DEFAULT 0,
      shares_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      bounties_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      settled_by VARCHAR(255),
      settled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)

  sceneFlowNetworkReady = true
}

export function resetSceneFlowNetworkReadyCache(): void {
  sceneFlowNetworkReady = false
}

import { sequelize } from '@/config/database'
import { hasTables } from '@/lib/database/schemaProbe'

const SERIES_PUBLISHING_TABLES = [
  'series_subscribers',
  'series_notification_dispatches',
  'series_channel_bindings',
  'series_publish_handoffs',
] as const

let schemaInProgress = false
let schemaCompleted = false

/**
 * Idempotently ensures Series Publishing subscriber, notification, channel binding,
 * and client publish handoff tables exist.
 * Short-circuits via `information_schema` probe once created so hot serverless
 * requests pay near-zero overhead.
 */
export async function ensureSeriesPublishingSchema(): Promise<void> {
  if (schemaCompleted) return

  if (schemaInProgress) {
    for (let i = 0; i < 100; i++) {
      await new Promise((r) => setTimeout(r, 100))
      if (schemaCompleted) return
    }
    throw new Error('[migrateSeriesPublishing] Schema migration timeout')
  }

  schemaInProgress = true
  try {
    if (await hasTables([...SERIES_PUBLISHING_TABLES])) {
      schemaCompleted = true
      return
    }

    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS series_subscribers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        series_id UUID NOT NULL REFERENCES series(id) ON DELETE CASCADE,
        email VARCHAR(320) NOT NULL,
        email_normalized VARCHAR(320) NOT NULL,
        display_name VARCHAR(120),
        preferred_language VARCHAR(16) NOT NULL DEFAULT 'en',
        source VARCHAR(32) NOT NULL DEFAULT 'premiere_page',
        status VARCHAR(24) NOT NULL DEFAULT 'pending',
        invited_by_user_id UUID,
        last_confirm_sent_at TIMESTAMPTZ,
        confirmed_at TIMESTAMPTZ,
        unsubscribed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_series_subscriber_email UNIQUE (series_id, email_normalized)
      );

      CREATE INDEX IF NOT EXISTS idx_series_subscribers_series_status
        ON series_subscribers (series_id, status);

      CREATE TABLE IF NOT EXISTS series_notification_dispatches (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        series_id UUID NOT NULL REFERENCES series(id) ON DELETE CASCADE,
        episode_id VARCHAR(128) NOT NULL,
        episode_number INTEGER NOT NULL,
        triggered_by_user_id UUID,
        personal_note TEXT,
        recipient_count INTEGER NOT NULL DEFAULT 0,
        sent_count INTEGER NOT NULL DEFAULT 0,
        failed_count INTEGER NOT NULL DEFAULT 0,
        languages_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
        status VARCHAR(24) NOT NULL DEFAULT 'queued',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at TIMESTAMPTZ
      );

      CREATE INDEX IF NOT EXISTS idx_series_dispatches_series_episode
        ON series_notification_dispatches (series_id, episode_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS series_channel_bindings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        series_id UUID NOT NULL REFERENCES series(id) ON DELETE CASCADE,
        provider VARCHAR(32) NOT NULL DEFAULT 'youtube',
        owner_type VARCHAR(32) NOT NULL DEFAULT 'steward',
        steward_name VARCHAR(120),
        steward_email VARCHAR(320),
        external_channel_id VARCHAR(128) NOT NULL,
        external_channel_title VARCHAR(255) NOT NULL,
        external_channel_url VARCHAR(512),
        allow_pm_publish BOOLEAN NOT NULL DEFAULT FALSE,
        encrypted_credentials TEXT NOT NULL,
        scopes TEXT,
        revoked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_series_channel_provider UNIQUE (series_id, provider)
      );

      CREATE TABLE IF NOT EXISTS series_publish_handoffs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        series_id UUID NOT NULL REFERENCES series(id) ON DELETE CASCADE,
        episode_id VARCHAR(128) NOT NULL,
        episode_number INTEGER NOT NULL,
        token_hash VARCHAR(128) NOT NULL UNIQUE,
        recipient_role VARCHAR(32) NOT NULL DEFAULT 'steward',
        recipient_name VARCHAR(120),
        recipient_email VARCHAR(320),
        allowed_actions JSONB NOT NULL DEFAULT '["preview","approve","connect_youtube","publish_youtube"]'::jsonb,
        status VARCHAR(32) NOT NULL DEFAULT 'active',
        approved_at TIMESTAMPTZ,
        published_at TIMESTAMPTZ,
        expires_at TIMESTAMPTZ NOT NULL,
        created_by_user_id UUID NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_series_handoffs_series_episode
        ON series_publish_handoffs (series_id, episode_id, status);
    `)

    schemaCompleted = true
  } finally {
    schemaInProgress = false
  }
}

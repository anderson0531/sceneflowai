import { sequelize } from '@/models'
import { hasColumns } from '@/lib/database/schemaProbe'

let modelCanaryOverridesReady = false

export async function ensureModelCanaryOverridesTable(): Promise<void> {
  if (modelCanaryOverridesReady) return

  if (
    await hasColumns('model_canary_overrides', [
      'surface',
      'mode',
      'candidate_model_id',
      'provider',
      'percent',
      'updated_at',
    ])
  ) {
    modelCanaryOverridesReady = true
    return
  }

  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS model_canary_overrides (
      surface VARCHAR(64) PRIMARY KEY,
      mode VARCHAR(24) NOT NULL DEFAULT 'off',
      candidate_model_id VARCHAR(255) NOT NULL,
      provider VARCHAR(32) NOT NULL DEFAULT 'auto',
      percent INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by VARCHAR(255),
      note TEXT
    );
  `)

  modelCanaryOverridesReady = true
}

export function resetModelCanaryOverridesReadyCache(): void {
  modelCanaryOverridesReady = false
}

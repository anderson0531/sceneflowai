import { readFileSync } from 'fs'
import path from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const query = vi.fn()

vi.mock('@/models', () => ({
  sequelize: {
    query: (...args: unknown[]) => query(...args),
  },
}))

vi.mock('@/config/database', () => ({
  sequelize: {
    query: (...args: unknown[]) => query(...args),
  },
}))

import {
  clearSchemaProbeCacheForTests,
  hasColumns,
  hasTables,
  prefetchTablesAndColumns,
} from '@/lib/database/schemaProbe'

function readSource(relativePath: string): string {
  return readFileSync(path.join(process.cwd(), relativePath), 'utf8')
}

/**
 * The probe exists to keep idempotent DDL off the request path. Cold starts reset
 * the module guards on the lazy migrations, so a user request was paying for
 * roughly twenty sequential ALTERs that had nothing left to do.
 */
describe('hasColumns', () => {
  beforeEach(() => query.mockReset())

  it('is true when every column is present', async () => {
    query.mockResolvedValue([{ column_name: 'a' }, { column_name: 'b' }])
    expect(await hasColumns('users', ['a', 'b'])).toBe(true)
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('is false when one is missing, so the migration still runs', async () => {
    query.mockResolvedValue([{ column_name: 'a' }])
    expect(await hasColumns('users', ['a', 'b'])).toBe(false)
  })

  it('answers in a single round trip regardless of column count', async () => {
    query.mockResolvedValue([])
    await hasColumns('users', ['a', 'b', 'c', 'd', 'e'])
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('falls back to running the migration when the probe fails', async () => {
    // An unexpected driver result stands in for any probe failure: the point is
    // that a broken probe must not be read as "column present".
    query.mockResolvedValue(undefined)
    expect(await hasColumns('users', ['a'])).toBe(false)
  })

  it('needs no query for an empty list', async () => {
    expect(await hasColumns('users', [])).toBe(true)
    expect(query).not.toHaveBeenCalled()
  })
})

describe('hasTables', () => {
  beforeEach(() => query.mockReset())

  it('is true only when every table exists', async () => {
    query.mockResolvedValue([{ table_name: 'generation_jobs' }])
    expect(await hasTables(['generation_jobs'])).toBe(true)
    expect(await hasTables(['generation_jobs', 'notifications'])).toBe(false)
  })

  it('falls back to running the migration when the probe fails', async () => {
    query.mockResolvedValue(undefined)
    expect(await hasTables(['generation_jobs'])).toBe(false)
  })
})

describe('the lazy migrations probe before issuing DDL', () => {
  it('users subscription columns short-circuit when present', () => {
    const source = readSource('src/lib/database/migrateUsersSubscription.ts')
    expect(source).toContain('hasColumns')
    const probeAt = source.indexOf("hasColumns('users'")
    const alterAt = source.indexOf('ALTER TABLE users')
    expect(probeAt).toBeGreaterThan(-1)
    expect(probeAt).toBeLessThan(alterAt)
  })

  it('credit ledger short-circuits when the column is present', () => {
    const source = readSource('src/lib/database/migrateCreditLedger.ts')
    const probeAt = source.indexOf("hasColumns('credit_ledger'")
    const alterAt = source.indexOf('ALTER TABLE credit_ledger')
    expect(probeAt).toBeGreaterThan(-1)
    expect(probeAt).toBeLessThan(alterAt)
  })

  it('job tables short-circuit when both exist', () => {
    const source = readSource('src/lib/jobs/jobService.ts')
    const probeAt = source.indexOf("hasTables(['generation_jobs', 'notifications'])")
    const createAt = source.indexOf('CREATE TABLE IF NOT EXISTS generation_jobs')
    expect(probeAt).toBeGreaterThan(-1)
    expect(probeAt).toBeLessThan(createAt)
    // The guard has to be set on the skip path too, or every call re-probes.
    const body = source.slice(probeAt, createAt)
    expect(body).toContain('notificationsSchemaCompleted = true')
  })

  it('producer platform tables short-circuit when all exist', () => {
    const source = readSource('src/lib/database/migrateProducerPlatform.ts')
    const probeAt = source.indexOf('hasTables([...PRODUCER_TABLES])')
    const createAt = source.indexOf('CREATE TABLE IF NOT EXISTS producer_profiles')
    expect(probeAt).toBeGreaterThan(-1)
    expect(probeAt).toBeLessThan(createAt)
    const body = source.slice(probeAt, createAt)
    expect(body).toContain('schemaCompleted = true')
  })
})

describe('prefetchTablesAndColumns', () => {
  beforeEach(() => {
    query.mockReset()
    clearSchemaProbeCacheForTests()
  })

  it('answers hasTables and multiple hasColumns calls from one single information_schema query', async () => {
    query.mockResolvedValue([
      { table_name: 'customer_consents', column_name: 'consented_visual_likeness' },
      { table_name: 'customer_consents', column_name: 'consented_voice_localization' },
      { table_name: 'workspace_members', column_name: 'invite_token' },
      { table_name: 'workspace_members', column_name: 'invite_expires_at' },
    ])

    await prefetchTablesAndColumns(['customer_consents', 'workspace_members'])
    expect(query).toHaveBeenCalledTimes(1)

    expect(await hasTables(['customer_consents', 'workspace_members'])).toBe(true)
    expect(await hasColumns('customer_consents', ['consented_visual_likeness', 'consented_voice_localization'])).toBe(true)
    expect(await hasColumns('workspace_members', ['invite_token', 'invite_expires_at'])).toBe(true)
    expect(await hasColumns('workspace_members', ['missing_col'])).toBe(false)
    // Still only 1 DB round trip total!
    expect(query).toHaveBeenCalledTimes(1)
  })
})

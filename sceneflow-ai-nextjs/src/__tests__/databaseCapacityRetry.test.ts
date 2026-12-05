import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import {
  isTransientConnectionCapacityError,
  isSslOrCertConnectionError,
  isConnectionAcquireTimeoutError,
  isCloudSqlInstanceSuspendedError,
  isDatabaseUnavailableError,
  extractConnectionErrorCodes,
} from '@/lib/database/connectionDiagnostics'

const CONFIG = readFileSync(
  path.join(process.cwd(), 'src/config/database.ts'),
  'utf8'
)

describe('connection-capacity errors are recognised', () => {
  // Wording differs by server version, and pg's own pool phrases it differently
  // again. Production reported the first of these.
  it.each([
    'remaining connection slots are reserved for non-replication superuser connections',
    'remaining connection slots are reserved for roles with the SUPERUSER attribute',
    'sorry, too many clients already',
    'FATAL: too many connections for role "sceneflow_app"',
  ])('matches %s', (message) => {
    expect(isTransientConnectionCapacityError(new Error(message))).toBe(true)
  })

  it('matches the SQLSTATE even when the message is unfamiliar', () => {
    expect(
      isTransientConnectionCapacityError(Object.assign(new Error('nope'), { code: '53300' }))
    ).toBe(true)
  })

  it('reads the code off a wrapped Sequelize error', () => {
    const wrapped = Object.assign(new Error('SequelizeConnectionError'), {
      original: { code: '53300' },
    })
    expect(isTransientConnectionCapacityError(wrapped)).toBe(true)
  })

  it('matches pool acquire timeouts from Express / Fluid concurrency', () => {
    const acquireTimeout = Object.assign(new Error('Operation timeout'), {
      name: 'SequelizeConnectionAcquireTimeoutError',
      parent: new Error('Operation timeout'),
    })
    expect(isConnectionAcquireTimeoutError(acquireTimeout)).toBe(true)
    expect(isTransientConnectionCapacityError(acquireTimeout)).toBe(true)
    // Do not reset the connector for pool pressure.
    expect(isSslOrCertConnectionError(acquireTimeout)).toBe(false)
  })

  it('does not treat a bare Operation timeout as capacity pressure', () => {
    expect(isConnectionAcquireTimeoutError(new Error('Operation timeout'))).toBe(false)
    expect(isTransientConnectionCapacityError(new Error('Operation timeout'))).toBe(false)
  })

  it('leaves unrelated failures alone, so they are not retried', () => {
    expect(isTransientConnectionCapacityError(new Error('syntax error at or near'))).toBe(false)
    expect(isTransientConnectionCapacityError(new Error('bad_certificate'))).toBe(false)
  })

  it('stays distinct from the SSL classifier, which resets the connector', () => {
    const capacity = new Error('remaining connection slots are reserved')
    expect(isTransientConnectionCapacityError(capacity)).toBe(true)
    // Resetting the pool would throw away healthy connections for no reason.
    expect(isSslOrCertConnectionError(capacity)).toBe(false)
  })
})

describe('pool is sized for serverless', () => {
  it('defaults to one for unpooled/Cloud SQL and scales up when connected through a Neon/PgBouncer pooler', () => {
    expect(CONFIG).toMatch(/function poolMaxFromEnv\(defaultMax = 1\)/)
    expect(CONFIG).toContain('selectedConnectionIsPooled')
    expect(CONFIG).toContain('max: poolMaxFromEnv(1)')
    expect(CONFIG).toContain('max: poolMaxFromEnv(5)')
  })

  it('is overridable without a code change', () => {
    expect(CONFIG).toContain('DB_POOL_MAX')
  })

  it('destroys sockets after each use on unpooled connections so frozen isolates hold none', () => {
    // idle/evict never run while Vercel has the isolate frozen; maxUses is what
    // actually returns the unpooled / Cloud SQL slot when the request ends.
    expect(CONFIG).toMatch(/maxUses:\s*1/)
    expect(CONFIG).toContain('evict:')
  })

  it('documents Fluid concurrent checkout risk under max=1', () => {
    expect(CONFIG).toMatch(/Fluid Compute/i)
    expect(CONFIG).toMatch(/SequelizeConnectionAcquireTimeoutError/)
  })
})

describe('retry is configured on Sequelize, not at call sites', () => {
  // ~72 routes call sequelize.authenticate() and the models directly, so a
  // wrapper helper would reach none of them.
  it('every Sequelize instance gets the retry config', () => {
    const instances = CONFIG.match(/new Sequelize\(/g) ?? []
    const attached = CONFIG.match(/^\s*retry,$/gm) ?? []
    expect(instances.length).toBeGreaterThan(0)
    expect(attached.length).toBe(instances.length)
  })

  it('matches the capacity wording rather than retrying everything', () => {
    expect(CONFIG).toMatch(/remaining connection slots are reserved/i)
    expect(CONFIG).toMatch(/too many clients already/i)
  })

  it('backs off within the acquire timeout', () => {
    const max = Number(CONFIG.match(/max: (\d+),\n\s*backoffBase/)?.[1])
    const base = Number(CONFIG.match(/backoffBase: (\d+)/)?.[1])
    const exponent = Number(CONFIG.match(/backoffExponent: ([\d.]+)/)?.[1])
    let total = 0
    for (let i = 0; i < max; i++) total += base * exponent ** i
    expect(total).toBeLessThan(60000)
  })
})

describe('Cloud SQL suspended / database unavailability handling', () => {
  it('recognises Cloud SQL Admin API 409 when the instance is suspended', () => {
    const err = Object.assign(
      new Error('The instance or operation is not in an appropriate state to handle the request.'),
      { code: 409 }
    )
    expect(isCloudSqlInstanceSuspendedError(err)).toBe(true)
    expect(isDatabaseUnavailableError(err)).toBe(true)
    expect(extractConnectionErrorCodes(err).reason).toMatch(/Cloud SQL Admin API 409/i)
  })

  it('degrades /api/user/locale and /api/jobs gracefully and shows an error state in Vision page when DB is unavailable', () => {
    const localeRoute = readFileSync(
      path.join(process.cwd(), 'src/app/api/user/locale/route.ts'),
      'utf8'
    )
    const jobsRoute = readFileSync(
      path.join(process.cwd(), 'src/app/api/jobs/route.ts'),
      'utf8'
    )
    const visionPage = readFileSync(
      path.join(process.cwd(), 'src/app/dashboard/workflow/vision/[projectId]/page.tsx'),
      'utf8'
    )

    expect(localeRoute).toContain('degraded: true')
    expect(jobsRoute).toContain('degraded: true')
    expect(visionPage).toContain('Unable to Load Project')
    expect(visionPage).toContain('if (!mounted || !initialLoadComplete)')
  })
})

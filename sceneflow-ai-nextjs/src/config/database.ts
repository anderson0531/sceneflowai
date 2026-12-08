import { Sequelize, type Options } from 'sequelize'
import pg from 'pg'
import dotenv from 'dotenv'
import { mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { getCloudSqlDriverOptions, resetCloudSqlConnector } from '@/lib/database/cloudSqlDriverOptions'
import {
  logDatabaseConnectionFailure,
  isCloudSqlInstanceSuspendedError,
  isGcpAuthOrProjectAccessError,
  isSslOrCertConnectionError,
  isTransientConnectionCapacityError,
} from '@/lib/database/connectionDiagnostics'

dotenv.config({ path: '.env.local' })

function parseGoogleServiceAccountJson(raw: string): Record<string, unknown> {
  try {
    return JSON.parse(raw) as Record<string, unknown>
  } catch {
    const fixed = raw.replace(
      /("private_key"\s*:\s*")([\s\S]*?)("\s*,\s*"client_email")/,
      (_match, start: string, keyBody: string, end: string) =>
        `${start}${keyBody.replace(/\r?\n/g, '\\n')}${end}`
    )
    return JSON.parse(fixed) as Record<string, unknown>
  }
}

function ensureGoogleApplicationCredentialsFile(): void {
  // Optional legacy path: connector uses inline credentials from cloudSqlDriverOptions.ts.
  // Writing to /tmp is best-effort only (Vercel /tmp is limited; ENOSPC must not block DB).
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS || !process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON?.trim()) {
    return
  }
  try {
    const credentials = parseGoogleServiceAccountJson(process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON)
    const dir = join(tmpdir(), 'sceneflow-gcp')
    mkdirSync(dir, { recursive: true })
    const credPath = join(dir, 'application_default_credentials.json')
    writeFileSync(credPath, JSON.stringify(credentials), { mode: 0o600 })
    process.env.GOOGLE_APPLICATION_CREDENTIALS = credPath
  } catch (error) {
    console.warn(
      '[database] Skipped writing GCP credentials to /tmp (connector uses inline auth):',
      error instanceof Error ? error.message : error
    )
  }
}

ensureGoogleApplicationCredentialsFile()

/**
 * Pool size is per *instance*, and every serverless instance gets its own module
 * scope, so the ceiling the database sees is `max` x live instances — not `max`.
 * At the previous max of 5, a dozen warm instances alone could exhaust a small
 * Cloud SQL tier, surfacing as "remaining connection slots are reserved…" on
 * whichever request connects next.
 *
 * One per instance by default, because the usual escape hatch does not apply
 * here: an idle instance is frozen between invocations, so the `idle`/`evict`
 * reapers do not run and its sockets stay open on the server the whole time it
 * is warm. Holding a second connection therefore doubles the resting footprint
 * for a pool that short queries rarely need concurrently.
 *
 * Caveat — Fluid Compute can run concurrent requests on the same isolate. With
 * max=1 those requests serialize on the pool; a second checkout waits until
 * `acquire` (60s) and fails as SequelizeConnectionAcquireTimeoutError. Prefer
 * serializing fire-and-forget DB work (await budget increments) and raise
 * DB_POOL_MAX only when a pooler or larger tier can absorb the peak.
 *
 * `maxUses: 1` is the piece that actually frees slots under freeze: when a
 * request returns its connection to the pool, sequelize-pool destroys it
 * instead of parking it idle. A warm instance that then freezes holds *zero*
 * Cloud SQL sockets. Without this, max=1 still accumulates one zombie socket
 * per warm instance until Vercel recycles the isolate — which is how production
 * hit 53300 again after the max=1 deploy.
 *
 * Do not rely on `idle: 0` for the same effect: sequelize-pool coerces a falsy
 * idleTimeoutMillis to 30000 (`factory.idleTimeoutMillis || 30000`), so zero
 * never means "destroy immediately".
 *
 * This is mitigation, not a cure. Concurrent in-flight requests across many
 * cold starts can still saturate `max_connections`. A sustained burst needs a
 * pooler (PgBouncer / Cloud SQL Auth Proxy) or a larger tier. DB_POOL_MAX raises
 * the per-instance cap without a code change once either is in place.
 */
function cleanDbUrl(raw?: string | null): string | null {
  if (!raw) return null
  const cleaned = raw.replace(/\\n/g, '').trim()
  return cleaned.length > 0 ? cleaned : null
}

/**
 * True when a Postgres URL targets a transaction/connection pooler such as
 * Neon PgBouncer (`-pooler.<region>.aws.neon.tech`) or Supabase Supavisor
 * (`pooler.supabase.com` / `?pgbouncer=true`).
 */
export function isPooledPostgresUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    const host = parsed.hostname.toLowerCase()
    if (host.includes('-pooler.') || host.includes('.pooler.') || host.startsWith('pooler.')) {
      return true
    }
    if (parsed.searchParams.get('pgbouncer') === 'true') {
      return true
    }
    if (parsed.port === '6543') {
      return true
    }
    return false
  } catch {
    return /-pooler\.|pgbouncer=true/i.test(url)
  }
}

function resolveDirectPostgresEnv(): { source: string; url: string; pooled: boolean } | null {
  // Prefer PgBouncer/Neon pooled URLs first so serverless Fluid instances avoid
  // cross-request connection exhaustion AND can reuse sockets across queries
  // without paying a TCP+TLS+SCRAM handshake on every single SQL statement.
  const pooledFirstCandidates: Array<[string, string | undefined]> = [
    ['DATABASE_URL', process.env.DATABASE_URL],
    ['POSTGRES_URL', process.env.POSTGRES_URL],
    ['POSTGRES_PRISMA_URL', process.env.POSTGRES_PRISMA_URL],
  ]

  for (const [source, val] of pooledFirstCandidates) {
    const cleaned = cleanDbUrl(val)
    if (cleaned && /^postgres(ql)?:\/\//i.test(cleaned) && isPooledPostgresUrl(cleaned)) {
      return { source, url: cleaned, pooled: true }
    }
  }

  const fallbackCandidates: Array<[string, string | undefined]> = [
    ['DATABASE_URL', process.env.DATABASE_URL],
    ['POSTGRES_URL', process.env.POSTGRES_URL],
    ['DATABASE_URL_DIRECT', process.env.DATABASE_URL_DIRECT],
    ['DATABASE_URL_UNPOOLED', process.env.DATABASE_URL_UNPOOLED],
    ['POSTGRES_URL_NON_POOLING', process.env.POSTGRES_URL_NON_POOLING],
    ['SUPABASE_DATABASE_URL', process.env.SUPABASE_DATABASE_URL],
  ]

  for (const [source, val] of fallbackCandidates) {
    const cleaned = cleanDbUrl(val)
    if (cleaned && /^postgres(ql)?:\/\//i.test(cleaned)) {
      return { source, url: cleaned, pooled: isPooledPostgresUrl(cleaned) }
    }
  }

  const pgHost = cleanDbUrl(process.env.PGHOST || process.env.PGHOST_UNPOOLED)
  const pgUser = cleanDbUrl(process.env.PGUSER)
  const pgPass = cleanDbUrl(process.env.PGPASSWORD)
  const pgDb = cleanDbUrl(process.env.PGDATABASE)
  if (pgHost && pgUser && pgPass && pgDb) {
    const builtUrl = `postgresql://${encodeURIComponent(pgUser)}:${encodeURIComponent(pgPass)}@${pgHost}:5432/${encodeURIComponent(pgDb)}?sslmode=require`
    return {
      source: process.env.PGHOST ? 'PGHOST' : 'PGHOST_UNPOOLED',
      url: builtUrl,
      pooled: isPooledPostgresUrl(builtUrl),
    }
  }

  return null
}

const resolvedDirect = resolveDirectPostgresEnv()

function useCloudSqlFromEnv(): boolean {
  if (process.env.FORCE_DIRECT_POSTGRES === 'true' && resolvedDirect) {
    return false
  }
  return Boolean(
    process.env.CLOUD_SQL_INSTANCE_CONNECTION_NAME?.trim() &&
      process.env.DB_USER?.trim() &&
      process.env.DB_PASSWORD &&
      process.env.DB_NAME?.trim()
  )
}

const cloudSqlEnabled = useCloudSqlFromEnv()

const directEnvSource = cloudSqlEnabled ? null : (resolvedDirect?.source ?? null)

const rawConnectionString = cloudSqlEnabled ? null : (resolvedDirect?.url ?? null)

export const selectedConnectionIsPooled =
  !cloudSqlEnabled && Boolean(resolvedDirect?.pooled)

if (!cloudSqlEnabled && (!rawConnectionString || !directEnvSource)) {
  throw new Error(
    'Database config missing. Set CLOUD_SQL_INSTANCE_CONNECTION_NAME + DB_USER + DB_PASSWORD + DB_NAME, or DATABASE_URL.'
  )
}

function poolMaxFromEnv(defaultMax = 1): number {
  const raw = Number.parseInt(process.env.DB_POOL_MAX ?? '', 10)
  if (Number.isFinite(raw) && raw > 0) return raw
  return defaultMax
}

const pool = selectedConnectionIsPooled
  ? {
      // Pooled PgBouncer / Neon endpoint: safe to run concurrent Promise.all
      // queries and reuse warm sockets across queries within a request/isolate.
      max: poolMaxFromEnv(5),
      min: 0,
      acquire: 60000,
      idle: 5000,
      evict: 5000,
    }
  : {
      // Unpooled / Cloud SQL direct endpoint: cap at 1 and destroy after each
      // checkout so frozen serverless isolates hold zero backend sockets.
      max: poolMaxFromEnv(1),
      min: 0,
      acquire: 60000,
      idle: 10000,
      evict: 5000,
      maxUses: 1,
    }
const define = { underscored: true }

/**
 * Retry queries that fail only because the server is at `max_connections`.
 *
 * Applied on the Sequelize instance rather than at call sites: the ~72 routes
 * that touch the database call `sequelize.authenticate()` and the models
 * directly, so a wrapper helper would have to be threaded through every one of
 * them to help. Sequelize routes model calls and `authenticate()` through the
 * same query path, so configuring it here covers all of them at once.
 *
 * Slots free up as other requests finish, so the wait is short. Message wording
 * differs across server versions, and pg's own pool says "too many clients".
 */
const retry = {
  match: [
    /remaining connection slots are reserved/i,
    /too many clients already/i,
    /too many connections/i,
  ],
  // Six attempts over roughly four seconds. Long enough to ride out a burst of
  // cold starts, short enough to stay well inside the 60s acquire timeout.
  max: 6,
  backoffBase: 150,
  backoffExponent: 1.6,
}

function logCloudSqlStartupDiagnostics(): void {
  if (!cloudSqlEnabled) return

  const hasJson = Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON?.trim() ||
      process.env.GCP_SERVICE_ACCOUNT_KEY?.trim()
  )
  const hasFile = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS)

  if (!hasJson && !hasFile) {
    console.error(
      '[database] Cloud SQL is enabled but no GCP credentials are configured. ' +
        'Set GOOGLE_APPLICATION_CREDENTIALS_JSON (or GCP_SERVICE_ACCOUNT_KEY). ' +
        'Missing/invalid credentials typically surface as TLS alert 42 (bad_certificate). ' +
        'Ensure the service account has roles/cloudsql.client and redeploy after rotating keys.'
    )
    return
  }

  if (hasJson) {
    try {
      const raw =
        process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON?.trim() ||
        process.env.GCP_SERVICE_ACCOUNT_KEY?.trim()!
      const creds = parseGoogleServiceAccountJson(raw)
      const email = typeof creds.client_email === 'string' ? creds.client_email : 'unknown'
      console.log(`[database] Cloud SQL auth: service account ${email}`)
    } catch {
      console.error(
        '[database] GOOGLE_APPLICATION_CREDENTIALS_JSON is not valid JSON. ' +
          'Cloud SQL connector auth will fail (often as bad_certificate / alert 42).'
      )
    }
  }
}

if (cloudSqlEnabled) {
  console.log(
    `[database] Using Cloud SQL → instance=${process.env.CLOUD_SQL_INSTANCE_CONNECTION_NAME}, db=${process.env.DB_NAME}, user=${process.env.DB_USER}`
  )
  logCloudSqlStartupDiagnostics()
} else {
  try {
    const u = new URL(rawConnectionString!)
    console.log(
      `[database] Using ${directEnvSource} → host=${u.hostname}, port=${u.port || '5432'}, db=${u.pathname.slice(1) || 'postgres'}, user=${u.username}`
    )
  } catch {
    console.log(`[database] Using ${directEnvSource} (could not parse URL for logging)`)
  }
}

function hostLooksLocal(url: string): boolean {
  try {
    const { hostname } = new URL(url)
    return hostname === 'localhost' || hostname === '127.0.0.1'
  } catch {
    return /localhost|127\.0\.0\.1/.test(url)
  }
}

function parsePostgresUrl(connectionUrl: string): {
  host: string
  port: number
  username: string
  password: string
  database: string
} {
  const u = new URL(connectionUrl)
  const pathMatch = u.pathname.match(/^\/([^?]*)/)
  const rawDb = pathMatch?.[1]?.trim()
  const database = rawDb && rawDb.length > 0 ? rawDb : 'postgres'

  return {
    host: u.hostname,
    port: Number.parseInt(u.port || '5432', 10),
    username: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database,
  }
}

const strictTls = process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true'
const remoteSsl = {
  require: true as const,
  rejectUnauthorized: strictTls,
}

let cloudSqlOptsPromise: ReturnType<typeof getCloudSqlDriverOptions> | null = null

function ensureCloudSqlOpts() {
  if (!cloudSqlOptsPromise) {
    cloudSqlOptsPromise = getCloudSqlDriverOptions(
      process.env.CLOUD_SQL_INSTANCE_CONNECTION_NAME!.trim()
    )
  }
  return cloudSqlOptsPromise
}

const DB_CIRCUIT_COOLDOWN_MS = 15_000
const DB_CONNECT_TIMEOUT_MS = 20_000
const CONSECUTIVE_TIMEOUTS_TO_TRIP = 2
const TIMEOUT_STRIKE_DEDUP_MS = 2_000
const DEFAULT_POSTGRES_VERSION = process.env.DB_POSTGRES_VERSION?.trim() || '15.0.0'

type SequelizeOptionsWithVersion = Options & { databaseVersion?: string }

function createSequelize(): Sequelize {
  if (cloudSqlEnabled) {
    const opts: SequelizeOptionsWithVersion = {
      dialect: 'postgres',
      dialectModule: pg,
      databaseVersion: DEFAULT_POSTGRES_VERSION,
      host: '127.0.0.1',
      port: 5432,
      dialectOptions: {
        connectionTimeoutMillis: DB_CONNECT_TIMEOUT_MS,
      },
      hooks: {
        beforeConnect: async (config: Record<string, unknown>) => {
          const cloudOpts = await ensureCloudSqlOpts()
          config.stream = cloudOpts.stream
          const dialectOptions =
            config.dialectOptions && typeof config.dialectOptions === 'object'
              ? (config.dialectOptions as Record<string, unknown>)
              : {}
          dialectOptions.stream = cloudOpts.stream
          dialectOptions.connectionTimeoutMillis = DB_CONNECT_TIMEOUT_MS
          config.dialectOptions = dialectOptions
          if (config.query && typeof config.query === 'object') {
            const query = config.query as Record<string, unknown>
            if (query.options) delete query.options
          }
        },
      },
      pool,
      retry,
      logging: false,
      define,
    }
    return new Sequelize(process.env.DB_NAME!, process.env.DB_USER!, process.env.DB_PASSWORD!, opts)
  }

  const isLocal = hostLooksLocal(rawConnectionString!)
  if (isLocal) {
    const opts: SequelizeOptionsWithVersion = {
      dialect: 'postgres',
      dialectModule: pg,
      databaseVersion: DEFAULT_POSTGRES_VERSION,
      dialectOptions: { ssl: false },
      hooks: {
        beforeConnect: async (config: Record<string, unknown>) => {
          if (config.query && typeof config.query === 'object') {
            const query = config.query as Record<string, unknown>
            if (query.options) delete query.options
          }
        },
      },
      pool,
      retry,
      logging: false,
      define,
    }
    return new Sequelize(rawConnectionString!, opts)
  }

  const { host, port, username, password, database } = parsePostgresUrl(rawConnectionString!)
  const opts: SequelizeOptionsWithVersion = {
    dialect: 'postgres',
    dialectModule: pg,
    databaseVersion: DEFAULT_POSTGRES_VERSION,
    host,
    port,
    dialectOptions: {
      ssl: remoteSsl,
      connectionTimeoutMillis: DB_CONNECT_TIMEOUT_MS,
    },
    hooks: {
      beforeConnect: async (config: Record<string, unknown>) => {
        if (config.query && typeof config.query === 'object') {
          const query = config.query as Record<string, unknown>
          if (query.options) delete query.options
        }
        config.ssl = remoteSsl
      },
    },
    pool,
    retry,
    logging: false,
    define,
  }
  return new Sequelize(database, username, password, opts)
}

export let sequelize = createSequelize()

/**
 * Refresh Cloud SQL mTLS without replacing the Sequelize singleton.
 *
 * Models (e.g. Project) bind `sequelize` at init time. Calling `sequelize.close()`
 * permanently disables that connection manager, and `sequelize = createSequelize()`
 * leaves models pointing at the closed instance — so authenticate on the new
 * export can succeed while Project.findByPk still fails with alert 42 / closed CM.
 *
 * Drop the connector + cached stream factory, destroy idle pooled sockets, and keep
 * the same Sequelize instance so the next checkout runs beforeConnect with a fresh cert.
 *
 * IMPORTANT: do NOT call `pool.drain()`. sequelize-pool sets `_draining = true`
 * permanently, and the next acquire throws "pool is draining and cannot accept work"
 * — which is exactly what Scene Image hit after the SSL alert-42 self-heal.
 */
export async function resetDatabaseConnection(): Promise<void> {
  console.warn('[database] Resetting Cloud SQL connector after SSL/cert error (keeping Sequelize instance)')
  cloudSqlOptsPromise = null
  resetCloudSqlConnector()
  try {
    await clearIdleSequelizePoolConnections(sequelize)
  } catch {
    /* pool may already be empty */
  }
}

/**
 * Destroy idle pooled sockets without draining the pool.
 * If a prior buggy reset left `_draining` set, clear it so acquires work again.
 */
export async function clearIdleSequelizePoolConnections(instance: Sequelize): Promise<void> {
  const pool = instance.connectionManager?.pool as
    | {
        drain?: () => Promise<unknown>
        destroyAllNow?: () => Promise<unknown>
        _draining?: boolean
        read?: { destroyAllNow?: () => Promise<unknown>; _draining?: boolean }
        write?: { destroyAllNow?: () => Promise<unknown>; _draining?: boolean }
      }
    | undefined
  if (!pool) return

  // Heal isolates that already drained themselves under the previous self-heal.
  if (pool._draining === true) {
    console.warn(
      '[database] Clearing stuck pool._draining flag after prior SSL reset (hypothesisId=H1)',
      { runId: 'ssl-pool-drain-self-heal' }
    )
    pool._draining = false
  }
  if (pool.read?._draining === true) pool.read._draining = false
  if (pool.write?._draining === true) pool.write._draining = false

  if (typeof pool.destroyAllNow === 'function') {
    await pool.destroyAllNow()
    return
  }
  if (pool.read?.destroyAllNow && pool.write?.destroyAllNow) {
    await Promise.all([pool.read.destroyAllNow(), pool.write.destroyAllNow()])
  }
}

/** Coalesce concurrent SSL resets so parallel Fluid requests share one connector refresh. */
let sslResetInFlight: Promise<void> | null = null

async function resetDatabaseConnectionCoalesced(): Promise<void> {
  if (!sslResetInFlight) {
    sslResetInFlight = resetDatabaseConnection().finally(() => {
      sslResetInFlight = null
    })
  }
  await sslResetInFlight
}

/**
 * Global SSL alert-42 self-heal on every connection checkout.
 *
 * Capacity exhaustion is already retried via Sequelize `retry.match`. SSL alert 42
 * (stale Cloud SQL ephemeral client cert on warm Fluid isolates) needs a connector
 * reset first — a bare retry reuses the same bad cert. Wrapping getConnection covers
 * all ~72 routes that call `sequelize.authenticate()` or models directly, without
 * threading `ensureDatabaseConnection` through each call site.
 */
let dbCircuitOpenUntil = 0
let dbCircuitReason = ''
let consecutiveTimeouts = 0
let lastTimeoutStrikeAt = 0

export function isDatabaseCircuitOpen(): boolean {
  return Date.now() < dbCircuitOpenUntil
}

function isHardInfrastructureFailure(error: unknown): boolean {
  if (isCloudSqlInstanceSuspendedError(error)) return true
  if (isGcpAuthOrProjectAccessError(error)) return true
  const err = error as { name?: string; code?: string; message?: string }
  const code = err?.code ?? ''
  const msg = String(err?.message ?? '')
  if (code === 'ECONNREFUSED' || code === 'ENOTFOUND') return true
  if (/connection refused|network is unreachable/i.test(msg)) return true
  return false
}

function isTimeoutOrTransientNetworkError(error: unknown): boolean {
  if (isTransientConnectionCapacityError(error)) return false
  const err = error as { name?: string; code?: string; message?: string }
  const code = err?.code ?? ''
  const msg = String(err?.message ?? '')
  if (code === 'ETIMEDOUT' || code === 'EAI_AGAIN') return true
  if (/connect timeout|socket hang up/i.test(msg)) return true
  return false
}

function shouldTripDatabaseCircuit(error: unknown): boolean {
  if (isTransientConnectionCapacityError(error)) return false
  if (isHardInfrastructureFailure(error)) return true
  if (isTimeoutOrTransientNetworkError(error)) {
    const now = Date.now()
    // Deduplicate concurrent waiters failing on the same stalled handshake so a
    // single burst never counts as multiple consecutive timeouts.
    if (now - lastTimeoutStrikeAt >= TIMEOUT_STRIKE_DEDUP_MS) {
      consecutiveTimeouts += 1
      lastTimeoutStrikeAt = now
    }
    return consecutiveTimeouts >= CONSECUTIVE_TIMEOUTS_TO_TRIP
  }
  return false
}

function withConnectionTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  onLateResolve?: (value: T) => void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      settled = true
      const err = new Error(`Database connect timeout after ${timeoutMs}ms`)
      err.name = 'SequelizeConnectionError'
      ;(err as Error & { code?: string }).code = 'ETIMEDOUT'
      reject(err)
    }, timeoutMs)
    promise.then(
      (value) => {
        clearTimeout(timer)
        if (settled) {
          // Never leak a backend socket if the underlying connect resolves after timeout.
          onLateResolve?.(value)
          return
        }
        settled = true
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        if (settled) return
        settled = true
        reject(error)
      }
    )
  })
}

function installGlobalSslSelfHeal(instance: Sequelize): void {
  const manager = instance.connectionManager as {
    getConnection: (options?: unknown) => Promise<unknown>
    releaseConnection?: (connection: unknown) => Promise<void> | void
    _connect?: (config: unknown) => Promise<unknown>
    _disconnect?: (connection: unknown) => Promise<unknown>
  }
  const originalGetConnection = manager.getConnection.bind(manager)
  const releaseLateConnection = (conn: unknown) => {
    try {
      if (typeof manager._disconnect === 'function') {
        void Promise.resolve(manager._disconnect(conn)).catch(() => {})
        return
      }
      const pgClient = conn as { end?: () => unknown } | null
      if (pgClient && typeof pgClient.end === 'function') {
        void Promise.resolve(pgClient.end()).catch(() => {})
      }
    } catch {
      /* best-effort */
    }
  }

  // Bound ONLY the actual TCP/mTLS/Cloud SQL handshake (`_connect`), NOT
  // `pool.acquire()` queue waiting in `getConnection()`. Under Cloud SQL with
  // `pool.max=1, maxUses=1`, concurrent Fluid Compute queries queue in
  // `pool.acquire()` while earlier queries succeed; timing out the queue wait
  // falsely threw `Database connect timeout` and tripped the 15s circuit breaker
  // on a healthy database.
  if (typeof manager._connect === 'function') {
    const originalConnect = manager._connect.bind(manager)
    manager._connect = async (config: unknown) => {
      const conn = await withConnectionTimeout(
        originalConnect(config),
        DB_CONNECT_TIMEOUT_MS,
        releaseLateConnection
      )
      dbCircuitOpenUntil = 0
      consecutiveTimeouts = 0
      lastTimeoutStrikeAt = 0
      return conn
    }
  }

  manager.getConnection = async (options?: unknown) => {
    if (Date.now() < dbCircuitOpenUntil) {
      const fastFail = new Error(`Database circuit breaker open: ${dbCircuitReason}`)
      fastFail.name = 'SequelizeConnectionRefusedError'
      throw fastFail
    }

    try {
      const conn = await originalGetConnection(options)
      dbCircuitOpenUntil = 0
      consecutiveTimeouts = 0
      lastTimeoutStrikeAt = 0
      return conn
    } catch (error) {
      if (shouldTripDatabaseCircuit(error)) {
        dbCircuitReason = error instanceof Error ? error.message : String(error)
        dbCircuitOpenUntil = Date.now() + DB_CIRCUIT_COOLDOWN_MS
        if (isHardInfrastructureFailure(error)) {
          cloudSqlOptsPromise = null
        }
        console.warn(
          `[database] Circuit breaker opened for ${DB_CIRCUIT_COOLDOWN_MS / 1000}s (${dbCircuitReason})`
        )
        throw error
      }

      if (!isSslOrCertConnectionError(error)) throw error

      // #region agent log
      console.warn(
        '[database] SSL/cert error on getConnection — resetting Cloud SQL connector and retrying once',
        { hypothesisId: 'H1', runId: 'ssl-alert42-global' }
      )
      // #endregion
      logDatabaseConnectionFailure(
        error,
        'getConnection (retrying after connector reset)',
        getDatabaseConnectionInfo
      )
      await resetDatabaseConnectionCoalesced()
      try {
        const retried = await originalGetConnection(options)
        dbCircuitOpenUntil = 0
        consecutiveTimeouts = 0
        lastTimeoutStrikeAt = 0
        return retried
      } catch (retryError) {
        if (shouldTripDatabaseCircuit(retryError) || isSslOrCertConnectionError(retryError)) {
          dbCircuitReason = retryError instanceof Error ? retryError.message : String(retryError)
          dbCircuitOpenUntil = Date.now() + DB_CIRCUIT_COOLDOWN_MS
          cloudSqlOptsPromise = null
        }
        throw retryError
      }
    }
  }
}

export async function withDatabaseSelfHeal<T>(
  operation: () => Promise<T>,
  context = 'database'
): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    // Capacity is already retried by the Sequelize `retry` config, which covers
    // every caller rather than only the few that use this helper. Reaching here
    // means the retries were exhausted, so say what to change and stop.
    if (isTransientConnectionCapacityError(error)) {
      console.error(
        `[database] ${context}: still at connection capacity after ${retry.max} attempts. ` +
          `Lower DB_POOL_MAX (currently ${pool.max}) or raise the instance's max_connections.`
      )
      throw error
    }

    if (!isSslOrCertConnectionError(error)) {
      logDatabaseConnectionFailure(error, context, getDatabaseConnectionInfo)
      throw error
    }

    // getConnection already self-heals once; this path remains for callers that
    // wrap non-checkout work, and as a second chance if the first reset raced.
    logDatabaseConnectionFailure(error, `${context} (retrying after connector reset)`, getDatabaseConnectionInfo)
    await resetDatabaseConnectionCoalesced()

    try {
      return await operation()
    } catch (retryError) {
      logDatabaseConnectionFailure(retryError, `${context} (after connector reset)`, getDatabaseConnectionInfo)
      throw retryError
    }
  }
}

export async function ensureDatabaseConnection(context = 'ensureDatabaseConnection'): Promise<void> {
  await withDatabaseSelfHeal(() => sequelize.authenticate(), context)
}

export const testConnection = async () => {
  try {
    await ensureDatabaseConnection('testConnection')
    console.log('✅ DB Connected')
  } catch (err) {
    console.error('❌ DB Fail:', err)
    throw err
  }
}

export const syncDatabase = async () => {
  await sequelize.sync({ alter: true })
}

export const connectionEnvName = cloudSqlEnabled
  ? 'CLOUD_SQL_INSTANCE_CONNECTION_NAME'
  : (directEnvSource ?? 'DATABASE_URL')

export const selectedConnectionHost = cloudSqlEnabled
  ? 'cloud-sql'
  : rawConnectionString && hostLooksLocal(rawConnectionString)
    ? 'local'
    : selectedConnectionIsPooled
      ? 'pooled'
      : 'direct'

export function getDatabaseConnectionInfo() {
  if (cloudSqlEnabled) {
    return {
      mode: 'cloud-sql' as const,
      envSource: 'CLOUD_SQL_INSTANCE_CONNECTION_NAME' as const,
      host: process.env.CLOUD_SQL_INSTANCE_CONNECTION_NAME,
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      hasGcpCredentialsJson: Boolean(
        process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON?.trim() ||
          process.env.GCP_SERVICE_ACCOUNT_KEY?.trim()
      ),
      hasGcpCredentialsFile: Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS),
    }
  }

  let envHost = 'unknown'
  if (rawConnectionString) {
    try {
      envHost = new URL(rawConnectionString).hostname
    } catch {
      /* ignore */
    }
  }

  return {
    mode: selectedConnectionHost === 'local' ? ('local' as const) : ('direct' as const),
    envSource: directEnvSource ?? 'DATABASE_URL',
    host: envHost,
    database: undefined,
    user: undefined,
    sslRejectUnauthorized: strictTls,
  }
}

// Install after helpers exist so getConnection can log + reset with full context.
installGlobalSslSelfHeal(sequelize)

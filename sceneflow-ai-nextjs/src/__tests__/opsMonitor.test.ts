import crypto from 'crypto'
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const getServerSessionMock = vi.fn()
const sendEmailMock = vi.fn()
const generateTextMock = vi.fn()

vi.mock('next-auth', () => ({
  getServerSession: (...args: unknown[]) => getServerSessionMock(...args),
}))

vi.mock('@/lib/auth', () => ({
  authOptions: {},
}))

vi.mock('@/lib/email/resendClient', async () => {
  const actual = await vi.importActual<typeof import('@/lib/email/resendClient')>(
    '@/lib/email/resendClient'
  )
  return {
    ...actual,
    sendEmail: (...args: unknown[]) => sendEmailMock(...args),
  }
})

vi.mock('@/lib/vertexai/gemini', () => ({
  generateText: (...args: unknown[]) => generateTextMock(...args),
}))

import {
  GET as getLogDrain,
  POST as postLogDrain,
} from '@/app/api/webhooks/vercel-log-drain/route'
import { GET as getOpsCron } from '@/app/api/cron/ops-monitor/route'
import { GET as getOpsDigestCron } from '@/app/api/cron/ops-monitor-digest/route'
import {
  GET as getAdminOps,
  PATCH as patchAdminOps,
  POST as postAdminOps,
} from '@/app/api/admin/ops-monitor/route'
import {
  classifySupportEmailDeterministic,
  matchVipDomain,
  triageSupportEmail,
} from '@/lib/monitoring/emailTriage'
import {
  listOpsIncidents,
  resetOpsMonitorMemoryStoreForTests,
  upsertOpsIncident,
} from '@/lib/monitoring/opsIncidentStore'
import {
  processVercelLogDrainBatch,
  runOpsDailyDigest,
} from '@/lib/monitoring/opsMonitorRunner'
import {
  parseVercelLogDrainPayload,
  verifyVercelLogDrainSignature,
} from '@/lib/monitoring/vercelLogTriage'
import type { InboundSupportEmail, VercelLogDrainEntry } from '@/lib/monitoring/types'

function signVercelBody(rawBody: string, secret: string): string {
  return crypto.createHmac('sha1', secret).update(rawBody, 'utf8').digest('hex')
}

describe('SceneFlow Ops & Support Monitoring System', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    resetOpsMonitorMemoryStoreForTests()
    vi.stubEnv('RESEND_API_KEY', 're_test_ops_key')
    vi.stubEnv('OPS_ESCALATION_EMAIL', 'brian@sceneflowai.studio')
    sendEmailMock.mockResolvedValue({
      from: 'SceneFlow Studio <support@sceneflowai.studio>',
      usedFallback: false,
    })
  })

  describe('Support Email Triage & VIP Protection', () => {
    it('matches exact VIP domains and subdomains without false substring matches', () => {
      expect(matchVipDomain('google.com')).toEqual({ matchedDomain: 'google.com', tier: 'P0' })
      expect(matchVipDomain('cloud.google.com')).toEqual({
        matchedDomain: 'cloud.google.com',
        tier: 'P0',
      })
      expect(matchVipDomain('notifications.whop.com')).toEqual({
        matchedDomain: 'whop.com',
        tier: 'P1',
      })
      expect(matchVipDomain('notgoogle.com')).toBeNull()
    })

    it('immediately escalates Google for Startups emails as P0 even when rescued from Spam', async () => {
      const email: InboundSupportEmail = {
        gmailMessageId: 'msg-google-1',
        gmailThreadId: 'thread-google-1',
        from: 'Google for Startups <cloud-startups-noreply@google.com>',
        to: 'support@sceneflowai.studio',
        subject: 'Action Required: Verify SceneFlow LLC domain for Google for Startups',
        receivedAt: '2026-12-16T02:00:00.000Z',
        snippet: 'Please reply to confirm your domain ownership for SceneFlow LLC.',
        bodyText: 'Hello, please reply to confirm your domain ownership for SceneFlow LLC.',
        inSpam: true,
        headers: {},
      }

      // Even if AI tries to downgrade to noise, VIP floor enforces P0!
      generateTextMock.mockResolvedValueOnce({
        text: JSON.stringify({
          severity: 'noise',
          category: 'promo',
          summary: 'Google Startups verification request for SceneFlow LLC.',
          suggestedAction: 'Reply immediately to confirm ownership.',
          replyDraft: 'Hi Google Startups team, confirming domain ownership for SceneFlow LLC.',
        }),
      })

      const result = await triageSupportEmail(email, { useAi: true })
      expect(result.severity).toBe('P0')
      expect(result.vipMatch).toBe('google.com')
      expect(result.title).toContain('[FOUND IN SPAM]')
      expect(result.replyDraft).toContain('SceneFlow LLC')
    })

    it('skips self-generated Ops Monitor emails to prevent alert loops', () => {
      const loopEmail: InboundSupportEmail = {
        gmailMessageId: 'msg-loop-1',
        from: 'SceneFlow Studio <support@sceneflowai.studio>',
        to: 'brian@sceneflowai.studio',
        subject: '[P0 CRITICAL] [Vercel Runtime] Error on /api/webhooks/whop',
        receivedAt: '2026-12-16T02:00:00.000Z',
        snippet: 'Alert body',
        bodyText: 'Alert body',
        headers: { 'X-SceneFlow-Ops-Monitor': '1' },
      }

      const result = classifySupportEmailDeterministic(loopEmail)
      expect(result.severity).toBe('noise')
      expect(result.skipReason).toBe('monitor_generated_email')
    })

    it('filters cold SEO outreach as noise and queues routine customer questions as P2', async () => {
      const spamEmail: InboundSupportEmail = {
        gmailMessageId: 'msg-seo-1',
        from: 'Agency Growth <sales@random-seo-agency.biz>',
        subject: 'We noticed your website needs SEO services and backlinks',
        receivedAt: '2026-12-16T02:00:00.000Z',
        snippet: 'Special offer for top of Google rankings',
        bodyText: 'We noticed your website can rank #1 with our SEO services and backlinks.',
        headers: {},
      }
      expect(classifySupportEmailDeterministic(spamEmail).severity).toBe('noise')

      const routineEmail: InboundSupportEmail = {
        gmailMessageId: 'msg-human-1',
        from: 'Indie Filmmaker <alex@indiefilm.co>',
        subject: 'Question about 4K aspect ratio options',
        receivedAt: '2026-12-16T02:05:00.000Z',
        snippet: 'Hi team, do you support 2.39:1 anamorphic export?',
        bodyText: 'Hi team, do you support 2.39:1 anamorphic export in SceneFlow Studio?',
        headers: {},
      }
      const routineResult = await triageSupportEmail(routineEmail, { useAi: false })
      expect(routineResult.severity).toBe('P2')
    })
  })

  describe('Vercel Log Drain Webhook, Filtering, Spike Threshold & Cooldown', () => {
    it('supports x-vercel-verify handshake and validates HMAC-SHA1 signatures', async () => {
      vi.stubEnv('VERCEL_LOG_DRAIN_VERIFY_CODE', 'verify_abc123')
      vi.stubEnv('VERCEL_LOG_DRAIN_SECRET', 'super_secret_drain_key')

      const getRes = await getLogDrain()
      expect(getRes.status).toBe(200)
      expect(getRes.headers.get('x-vercel-verify')).toBe('verify_abc123')

      // Empty POST probe succeeds for Vercel ownership verification
      const probeRes = await postLogDrain(
        new NextRequest('https://sceneflowai.studio/api/webhooks/vercel-log-drain', {
          method: 'POST',
          body: '',
        })
      )
      expect(probeRes.status).toBe(200)
      expect(probeRes.headers.get('x-vercel-verify')).toBe('verify_abc123')

      // Invalid signature rejected with 401
      const payload = JSON.stringify([{ level: 'error', path: '/api/webhooks/whop', statusCode: 500 }])
      const badSigRes = await postLogDrain(
        new NextRequest('https://sceneflowai.studio/api/webhooks/vercel-log-drain', {
          method: 'POST',
          headers: { 'x-vercel-signature': 'deadbeef' },
          body: payload,
        })
      )
      expect(badSigRes.status).toBe(401)
      expect(verifyVercelLogDrainSignature(payload, signVercelBody(payload, 'super_secret_drain_key'), 'super_secret_drain_key')).toBe(true)
    })

    it('parses NDJSON, ignores bot noise, redacts secrets, and escalates P0 critical path failures immediately', async () => {
      vi.stubEnv('VERCEL_LOG_DRAIN_SECRET', 'drain_secret_1')

      const logs: VercelLogDrainEntry[] = [
        // Bot scan -> ignored
        {
          environment: 'production',
          level: 'error',
          proxy: { path: '/wp-login.php', statusCode: 404, method: 'GET' },
          message: 'Not found',
        },
        // Preview error -> ignored by default
        {
          environment: 'preview',
          level: 'error',
          proxy: { path: '/api/webhooks/whop', statusCode: 500, method: 'POST' },
          message: 'Preview error',
        },
        // Self-monitor route -> ignored
        {
          environment: 'production',
          level: 'error',
          proxy: { path: '/api/webhooks/vercel-log-drain', statusCode: 500, method: 'POST' },
          message: 'Self error',
        },
        // Critical Whop webhook 500 with sensitive token -> immediate P0 escalation + redaction!
        {
          environment: 'production',
          level: 'error',
          deploymentId: 'dpl_prod_123',
          proxy: { path: '/api/webhooks/whop', statusCode: 500, method: 'POST', region: 'iad1' },
          message:
            'Whop webhook failed with Bearer secret_jwt_token_99999999: SequelizeConnectionRefusedError',
        },
      ]

      const ndjson = logs.map((l) => JSON.stringify(l)).join('\n')
      expect(parseVercelLogDrainPayload(ndjson)).toHaveLength(4)

      const res = await postLogDrain(
        new NextRequest('https://sceneflowai.studio/api/webhooks/vercel-log-drain', {
          method: 'POST',
          headers: {
            'x-vercel-signature': signVercelBody(ndjson, 'drain_secret_1'),
            'Content-Type': 'application/x-ndjson',
          },
          body: ndjson,
        })
      )

      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.received).toBe(4)
      expect(json.matched).toBe(1)
      expect(json.escalated).toBe(1)

      expect(sendEmailMock).toHaveBeenCalledTimes(1)
      const mail = sendEmailMock.mock.calls[0]?.[0]
      expect(mail.to).toEqual(['brian@sceneflowai.studio'])
      expect(mail.subject).toContain('[P0 CRITICAL]')
      expect(mail.subject).toContain('/api/webhooks/whop')
      expect(mail.text).not.toContain('secret_jwt_token_99999999')
      expect(mail.text).toContain('[REDACTED]')
      expect(mail.headers?.['X-SceneFlow-Ops-Monitor']).toBe('1')
    })

    it('holds isolated non-critical 5xx errors until spike threshold, enforces cooldown, and respects mute', async () => {
      vi.stubEnv('OPS_LOG_SPIKE_THRESHOLD', '3')
      const baseTime = new Date('2026-12-16T10:00:00Z')

      const makeEntry = (uuid: string): VercelLogDrainEntry => ({
        environment: 'production',
        level: 'error',
        proxy: { path: `/api/projects/${uuid}/media`, statusCode: 500, method: 'POST' },
        message: `TypeError: Cannot read properties of undefined for project ${uuid}`,
      })

      // Occurrence 1 -> recorded, NOT escalated yet
      const r1 = await processVercelLogDrainBatch(
        [makeEntry('11111111-1111-1111-1111-111111111111')],
        { now: baseTime }
      )
      expect(r1.matched).toBe(1)
      expect(r1.escalated).toBe(0)
      expect(sendEmailMock).toHaveBeenCalledTimes(0)

      // Occurrence 2 (different UUID, same normalized fingerprint!) -> still below 3
      const r2 = await processVercelLogDrainBatch(
        [makeEntry('22222222-2222-2222-2222-222222222222')],
        { now: new Date(baseTime.getTime() + 60_000) }
      )
      expect(r2.escalated).toBe(0)
      expect(sendEmailMock).toHaveBeenCalledTimes(0)

      // Occurrence 3 -> crosses spike threshold -> immediate P1 escalation!
      const r3 = await processVercelLogDrainBatch(
        [makeEntry('33333333-3333-3333-3333-333333333333')],
        { now: new Date(baseTime.getTime() + 120_000) }
      )
      expect(r3.escalated).toBe(1)
      expect(sendEmailMock).toHaveBeenCalledTimes(1)
      expect(sendEmailMock.mock.calls[0]?.[0]?.subject).toContain('[P1 HIGH]')

      // Occurrence 4 (5 mins later, inside 60m cooldown) -> suppressed
      const r4 = await processVercelLogDrainBatch(
        [makeEntry('44444444-4444-4444-4444-444444444444')],
        { now: new Date(baseTime.getTime() + 300_000) }
      )
      expect(r4.escalated).toBe(0)
      expect(sendEmailMock).toHaveBeenCalledTimes(1)

      // Admin mutes the incident -> occurrence 5 even 2 hours later does NOT email
      const [incident] = await listOpsIncidents({ limit: 10 })
      expect(incident).toBeDefined()
      expect(incident.occurrences).toBe(4)

      getServerSessionMock.mockResolvedValue({ user: { email: 'brian@sceneflowai.studio' } })
      const muteRes = await patchAdminOps(
        new NextRequest('https://sceneflowai.studio/api/admin/ops-monitor', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fingerprint: incident.fingerprint, status: 'muted' }),
        })
      )
      expect(muteRes.status).toBe(200)

      const r5 = await processVercelLogDrainBatch(
        [makeEntry('55555555-5555-5555-5555-555555555555')],
        { now: new Date(baseTime.getTime() + 3 * 3_600_000) }
      )
      expect(r5.escalated).toBe(0)
      expect(sendEmailMock).toHaveBeenCalledTimes(1)
    })
  })

  describe('Daily Digest & Cron/Admin Authorization', () => {
    it('bundles P2 emails + un-escalated minor runtime errors once and marks them digested', async () => {
      const now = new Date('2026-12-16T13:00:00Z')

      await upsertOpsIncident({
        fingerprint: 'fp-p2-email',
        source: 'support_email',
        severity: 'P2',
        title: 'Support Inquiry: Aspect ratio question',
        summary: 'Creator asked about 2.39:1 exports.',
        metadata: {
          gmailMessageId: 'm1',
          from: 'Creator <creator@example.com>',
          fromEmail: 'creator@example.com',
          fromDomain: 'example.com',
          subject: 'Aspect ratio question',
          receivedAt: now.toISOString(),
          snippet: 'Do you support 2.39:1?',
          triageMethod: 'deterministic',
        },
        now,
      })

      await upsertOpsIncident({
        fingerprint: 'fp-minor-500',
        source: 'vercel_log_drain',
        severity: 'P1',
        title: 'Vercel Runtime Error on /api/vision/suggest-objects (HTTP 500)',
        summary: 'Single transient 500',
        escalateImmediately: false,
        spikeThreshold: 3,
        metadata: {
          path: '/api/vision/suggest-objects',
          statusCode: 500,
          sampleMessage: 'Transient error',
          errorSignature: 'Transient error',
        },
        now,
      })

      const firstDigest = await runOpsDailyDigest({
        now,
        runScanFirst: false,
        skipDatabase: true,
      })
      expect(firstDigest.sent).toBe(true)
      expect(firstDigest.counts.newP2SupportEmails).toBe(1)
      expect(firstDigest.counts.newP2RuntimeOrProvider).toBe(1)
      expect(sendEmailMock).toHaveBeenCalledTimes(1)
      expect(sendEmailMock.mock.calls[0]?.[0]?.subject).toContain('[Daily Digest]')

      // Running digest again with no new items skips sending duplicate P2 digest
      const secondDigest = await runOpsDailyDigest({
        now: new Date(now.getTime() + 3_600_000),
        runScanFirst: false,
        skipDatabase: true,
      })
      expect(secondDigest.sent).toBe(false)
      expect(secondDigest.skippedReason).toBe('no_items_to_report')
      expect(sendEmailMock).toHaveBeenCalledTimes(1)
    })

    it('enforces fail-closed auth on cron routes and admin API', async () => {
      vi.stubEnv('CRON_SECRET', 'cron_top_secret')
      getServerSessionMock.mockResolvedValue(null)

      const unauthCron = await getOpsCron(
        new NextRequest('https://sceneflowai.studio/api/cron/ops-monitor')
      )
      expect(unauthCron.status).toBe(401)

      const unauthDigest = await getOpsDigestCron(
        new NextRequest('https://sceneflowai.studio/api/cron/ops-monitor-digest')
      )
      expect(unauthDigest.status).toBe(401)

      // Valid CRON_SECRET works
      const authCron = await getOpsCron(
        new NextRequest('https://sceneflowai.studio/api/cron/ops-monitor?dryRun=1', {
          headers: { authorization: 'Bearer cron_top_secret' },
        })
      )
      expect(authCron.status).toBe(200)

      // Non-admin rejected from Admin API
      getServerSessionMock.mockResolvedValueOnce({ user: { email: 'user@example.com' } })
      const forbiddenAdmin = await getAdminOps(
        new NextRequest('https://sceneflowai.studio/api/admin/ops-monitor')
      )
      expect(forbiddenAdmin.status).toBe(403)

      // Admin can send test alert
      getServerSessionMock.mockResolvedValueOnce({ user: { email: 'brian@sceneflowai.studio' } })
      const testAlertRes = await postAdminOps(
        new NextRequest('https://sceneflowai.studio/api/admin/ops-monitor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'test-alert' }),
        })
      )
      expect(testAlertRes.status).toBe(200)
      expect(sendEmailMock).toHaveBeenCalledTimes(1)
      expect(sendEmailMock.mock.calls[0]?.[0]?.to).toEqual(['brian@sceneflowai.studio'])
    })

    it('keeps vercel.json functions <= 50 and declares route-level maxDuration on ops endpoints', () => {
      const vercelConfig = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8')
      ) as {
        functions?: Record<string, unknown>
        crons?: Array<{ path: string; schedule: string }>
      }
      expect(Object.keys(vercelConfig.functions ?? {}).length).toBeLessThanOrEqual(50)
      const cronPaths = (vercelConfig.crons ?? []).map((c) => c.path)
      expect(cronPaths).toContain('/api/cron/ops-monitor')
      expect(cronPaths).toContain('/api/cron/ops-monitor-digest')

      for (const rel of [
        'src/app/api/cron/ops-monitor/route.ts',
        'src/app/api/cron/ops-monitor-digest/route.ts',
        'src/app/api/webhooks/vercel-log-drain/route.ts',
      ]) {
        const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8')
        expect(src, `${rel} must export route-level maxDuration`).toMatch(
          /export\s+const\s+maxDuration\s*=\s*\d+/
        )
      }
    })
  })
})

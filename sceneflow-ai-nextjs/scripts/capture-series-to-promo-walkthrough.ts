#!/usr/bin/env npx tsx
/**
 * Automated Live-Production 1080p30 Screen Capture Driver:
 *   Series Concept ("The Meridian Protocol") -> Series Room -> Blueprint Room
 *   -> Production Stage -> Promo Builder -> Rendered Promo Master
 *
 * Strictly obeys AGENTS.md:
 *   - Drives real Google Chrome against live production (`https://www.sceneflowai.studio`).
 *   - NEVER boots or targets localhost.
 *   - Uses persistent local Chrome profile (`.tmp-capture-profile`) so you sign in once
 *     interactively with zero credentials ever written to disk.
 *   - Pauses recording during long AI generation spinners so captures stay crisp & watchable
 *     while demonstrating genuine 1st-take live results across every room.
 *   - Saves checkpoint state to `tmp/series-to-promo-walkthrough/state.json` so any chapter
 *     can be resumed without re-spending generation credits.
 *
 * Usage:
 *   npx tsx scripts/capture-series-to-promo-walkthrough.ts --preflight-only
 *   npx tsx scripts/capture-series-to-promo-walkthrough.ts --export-shotlist
 *   npx tsx scripts/capture-series-to-promo-walkthrough.ts
 *   npx tsx scripts/capture-series-to-promo-walkthrough.ts --series <uuid> --project <uuid>
 *   npx tsx scripts/capture-series-to-promo-walkthrough.ts --chapters ch07-production-script-continuity,ch09-promo-builder
 */

import { spawn, type ChildProcess } from 'node:child_process'
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import ffmpegStatic from 'ffmpeg-static'
import puppeteer, { type Browser, type CDPSession, type Page } from 'puppeteer-core'
import {
  WALKTHROUGH_CHAPTERS,
  WALKTHROUGH_SERIES_CONCEPT,
  type WalkthroughChapterSpec,
} from '../src/config/walkthrough/seriesToPromoWalkthrough'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const PROFILE_DIR = join(ROOT, '.tmp-capture-profile')
const WORK_DIR = join(ROOT, 'tmp', 'series-to-promo-walkthrough')
const RAW_DIR = join(WORK_DIR, 'raw')
const STATE_PATH = join(WORK_DIR, 'state.json')
const SHOTLIST_PATH = join(ROOT, 'content', 'youtube-series-to-promo-walkthrough', 'PRODUCTION_SCRIPT_AND_SHOTLIST.md')
const FFMPEG = ffmpegStatic && existsSync(ffmpegStatic) ? ffmpegStatic : 'ffmpeg'

const DEFAULT_BASE_URL = 'https://www.sceneflowai.studio'
const VIEWPORT = { width: 1920, height: 1080 } as const

interface WalkthroughCaptureState {
  baseUrl: string
  seriesId: string | null
  episode1ProjectId: string | null
  productionProjectId: string | null
  promoMp4Url: string | null
  updatedAt: string
  chapters: Record<
    string,
    {
      rawPath: string
      durationSec: number
      sizeMb: string
      capturedAt: string
    }
  >
}

function loadState(baseUrl: string): WalkthroughCaptureState {
  if (existsSync(STATE_PATH)) {
    try {
      const parsed = JSON.parse(readFileSync(STATE_PATH, 'utf8')) as WalkthroughCaptureState
      return {
        ...parsed,
        baseUrl: baseUrl || parsed.baseUrl || DEFAULT_BASE_URL,
        productionProjectId: parsed.productionProjectId ?? null,
        chapters: parsed.chapters || {},
      }
    } catch {
      // Fall through to fresh state
    }
  }
  return {
    baseUrl,
    seriesId: null,
    episode1ProjectId: null,
    productionProjectId: null,
    promoMp4Url: null,
    updatedAt: new Date().toISOString(),
    chapters: {},
  }
}

function saveState(state: WalkthroughCaptureState): void {
  mkdirSync(dirname(STATE_PATH), { recursive: true })
  state.updatedAt = new Date().toISOString()
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), 'utf8')
}

function findChromeBinary(): string {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  ].filter(Boolean) as string[]

  for (const bin of candidates) {
    if (existsSync(bin)) return bin
  }
  throw new Error('Google Chrome not found. Set CHROME_PATH env var to your Chrome binary.')
}

function assertProductionUrl(url: string): void {
  const lower = url.toLowerCase()
  if (lower.includes('localhost') || lower.includes('127.0.0.1') || lower.includes('0.0.0.0')) {
    throw new Error(
      `Refusing to run browser capture against local server (${url}). AGENTS.md requires live production https://sceneflowai.studio.`
    )
  }
}

function parseArgs(argv: string[]) {
  const get = (flag: string) => {
    const idx = argv.indexOf(flag)
    return idx >= 0 ? argv[idx + 1] : undefined
  }
  const has = (flag: string) => argv.includes(flag)

  const baseUrl = (get('--base-url') || DEFAULT_BASE_URL).replace(/\/$/, '')
  assertProductionUrl(baseUrl)

  const rawChapters = get('--chapters')
  const requestedChapterIds = rawChapters
    ? rawChapters
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : WALKTHROUGH_CHAPTERS.filter((c) => c.kind !== 'promo-finale').map((c) => c.id)

  return {
    baseUrl,
    seriesId: get('--series') || null,
    projectId: get('--project') || null,
    requestedChapterIds,
    preflightOnly: has('--preflight-only'),
    downloadPromoOnly: has('--download-promo-only'),
    exportShotlist: has('--export-shotlist'),
    headless: has('--headless'),
    forceRecapture: has('--force'),
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Export a standalone printable Markdown production script & shotlist for review or manual recording. */
function writeProductionShotlistMarkdown(): void {
  mkdirSync(dirname(SHOTLIST_PATH), { recursive: true })
  const lines: string[] = [
    `# SceneFlow AI Full Walkthrough — Production Script & Capture Shotlist`,
    ``,
    `**Example Series:** *${WALKTHROUGH_SERIES_CONCEPT.title}* (${WALKTHROUGH_SERIES_CONCEPT.episodeCount}-Episode ${WALKTHROUGH_SERIES_CONCEPT.genre})`,
    `**Logline:** ${WALKTHROUGH_SERIES_CONCEPT.logline}`,
    `**Format:** 1920×1080 30fps · YouTube Multi-Language Audio (EN, ES, PT, HI, ZH, AR, TH)`,
    `**Capture Strategy:** Live 1st-take results against \`https://sceneflowai.studio\` (pause during generation spinners; narration explains iterative Audience Resonance 80+ and FlowDirector optimization).`,
    ``,
    `---`,
    ``,
  ]

  for (const ch of WALKTHROUGH_CHAPTERS) {
    lines.push(`## Chapter ${String(ch.order).padStart(2, '0')}: ${ch.youtubeChapterTitle}`)
    lines.push(`- **ID:** \`${ch.id}\` | **Kind:** \`${ch.kind}\` | **Lower-Third:** *${ch.lowerThirdTitle} — ${ch.lowerThirdSubtitle}*`)
    lines.push(``)
    lines.push(`### Visual Choreography`)
    for (const cue of ch.visualCues) {
      lines.push(`- ${cue}`)
    }
    lines.push(``)
    lines.push(`### Narration Script (English Master)`)
    lines.push(`> ${ch.narrationScript}`)
    lines.push(``)
    lines.push(`---`)
    lines.push(``)
  }

  writeFileSync(SHOTLIST_PATH, lines.join('\n'), 'utf8')
  console.log(`✅ Exported production script & shotlist -> ${SHOTLIST_PATH}`)
}

/**
 * Wall-clock 30fps CDP Screencast -> ffmpeg-static H.264 MP4 recorder
 * with clean pause()/resume() so long AI generation waits never bloat captures.
 */
class PausableCdpRecorder {
  private cdp: CDPSession | null = null
  private ffmpeg: ChildProcess | null = null
  private latestFrame: Buffer | null = null
  private timer: NodeJS.Timeout | null = null
  private writing = false
  private paused = false
  private stopped = false
  private frameCount = 0
  private readonly outPath: string

  constructor(private readonly page: Page, outPath: string) {
    this.outPath = outPath
  }

  async start(): Promise<void> {
    mkdirSync(dirname(this.outPath), { recursive: true })
    this.cdp = await this.page.createCDPSession()

    const initialBuf = (await this.page.screenshot({
      type: 'jpeg',
      quality: 92,
    })) as Buffer
    this.latestFrame = Buffer.from(initialBuf)

    this.ffmpeg = spawn(
      FFMPEG,
      [
        '-y',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        '-framerate',
        '30',
        '-i',
        'pipe:0',
        '-vf',
        'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=#020617',
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '17',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        this.outPath,
      ],
      { stdio: ['pipe', 'ignore', 'pipe'] }
    )

    this.cdp.on('Page.screencastFrame', async (event) => {
      if (this.stopped) return
      try {
        this.latestFrame = Buffer.from(event.data, 'base64')
        await this.cdp?.send('Page.screencastFrameAck', { sessionId: event.sessionId })
      } catch {
        // Ignore ack races on stop
      }
    })

    await this.cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 92,
      maxWidth: VIEWPORT.width,
      maxHeight: VIEWPORT.height,
      everyNthFrame: 1,
    })

    this.timer = setInterval(() => {
      if (
        this.stopped ||
        this.paused ||
        this.writing ||
        !this.latestFrame ||
        !this.ffmpeg?.stdin?.writable
      ) {
        return
      }
      this.writing = true
      const ok = this.ffmpeg.stdin.write(this.latestFrame)
      this.frameCount++
      if (ok) {
        this.writing = false
      } else {
        this.ffmpeg.stdin.once('drain', () => {
          this.writing = false
        })
      }
    }, Math.round(1000 / 30))
  }

  pause(): void {
    this.paused = true
  }

  async resume(): Promise<void> {
    try {
      const freshBuf = (await this.page.screenshot({ type: 'jpeg', quality: 92 })) as Buffer
      this.latestFrame = Buffer.from(freshBuf)
    } catch {
      // Keep latest screencast frame
    }
    this.paused = false
  }

  async stop(): Promise<{ durationSec: number; sizeMb: string }> {
    this.stopped = true
    this.paused = true
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    try {
      await this.cdp?.send('Page.stopScreencast')
      await this.cdp?.detach()
    } catch {
      // Ignore detach errors
    }
    this.cdp = null

    await new Promise<void>((resolve) => {
      if (!this.ffmpeg) return resolve()
      this.ffmpeg.once('close', () => resolve())
      try {
        this.ffmpeg.stdin?.end()
      } catch {
        resolve()
      }
    })
    this.ffmpeg = null

    const sizeBytes = existsSync(this.outPath) ? statSync(this.outPath).size : 0
    return {
      durationSec: Number((this.frameCount / 30).toFixed(1)),
      sizeMb: (sizeBytes / (1024 * 1024)).toFixed(2),
    }
  }
}

async function ensureStudioCursor(page: Page): Promise<void> {
  await page
    .evaluate(() => {
      if (document.getElementById('sf-capture-cursor')) return
      const style = document.createElement('style')
      style.id = 'sf-capture-cursor-style'
      style.textContent = `
        #sf-capture-cursor {
          position: fixed;
          top: 0;
          left: 0;
          width: 28px;
          height: 28px;
          pointer-events: none;
          z-index: 2147483647;
          transform: translate3d(960px, 540px, 0);
          transition: transform 0.04s linear;
          filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.55));
        }
        .sf-capture-ripple {
          position: fixed;
          width: 34px;
          height: 34px;
          border-radius: 9999px;
          border: 2.5px solid rgba(34, 211, 238, 0.92);
          background: rgba(34, 211, 238, 0.22);
          pointer-events: none;
          z-index: 2147483646;
          transform: translate(-50%, -50%) scale(0.35);
          opacity: 1;
          animation: sfRipplePop 0.55s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        @keyframes sfRipplePop {
          to {
            transform: translate(-50%, -50%) scale(1.85);
            opacity: 0;
          }
        }
      `
      document.head.appendChild(style)

      const cursor = document.createElement('div')
      cursor.id = 'sf-capture-cursor'
      cursor.innerHTML = `
        <svg viewBox="0 0 28 28" width="28" height="28" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M5 3.5L22.5 13.8L14.3 15.8L10.8 23.8L5 3.5Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="2" stroke-linejoin="round"/>
        </svg>
      `
      document.body.appendChild(cursor)
      ;(window as any).__sfCursorPos = { x: 960, y: 540 }
    })
    .catch(() => undefined)
}

async function moveCursorSmooth(
  page: Page,
  targetX: number,
  targetY: number,
  durationMs = 520
): Promise<void> {
  await ensureStudioCursor(page)
  const start = await page
    .evaluate(() => (window as any).__sfCursorPos || { x: 960, y: 540 })
    .catch(() => ({ x: 960, y: 540 }))

  const steps = Math.max(8, Math.round(durationMs / 25))
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
    const x = start.x + (targetX - start.x) * ease
    const y = start.y + (targetY - start.y) * ease
    await page.mouse.move(x, y)
    await page
      .evaluate(
        (cx, cy) => {
          const el = document.getElementById('sf-capture-cursor')
          if (el) el.style.transform = `translate3d(${cx}px, ${cy}px, 0)`
          ;(window as any).__sfCursorPos = { x: cx, y: cy }
        },
        x,
        y
      )
      .catch(() => undefined)
    await sleep(Math.round(durationMs / steps))
  }
}

async function rippleAt(page: Page, x: number, y: number): Promise<void> {
  await page
    .evaluate(
      (cx, cy) => {
        const ring = document.createElement('div')
        ring.className = 'sf-capture-ripple'
        ring.style.left = `${cx}px`
        ring.style.top = `${cy}px`
        document.body.appendChild(ring)
        setTimeout(() => ring.remove(), 600)
      },
      x,
      y
    )
    .catch(() => undefined)
}

interface ClickTargetOptions {
  selector?: string
  textPatterns?: string[]
  ariaLabelContains?: string
  hoverOnly?: boolean
  pauseAfterMs?: number
  moveMs?: number
  withinDialog?: boolean
}

async function interactWith(page: Page, opts: ClickTargetOptions): Promise<boolean> {
  const rect = await page
    .evaluate((o: ClickTargetOptions) => {
      const root: ParentNode = o.withinDialog
        ? document.querySelector('[role="dialog"]') || document
        : document

      let found: Element | null = null

      if (o.selector) {
        found =
          Array.from(root.querySelectorAll(o.selector)).find((el) => {
            const style = window.getComputedStyle(el)
            if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false
            const r = el.getBoundingClientRect()
            return r.width > 4 && r.height > 4
          }) || null
      }

      if (!found && o.ariaLabelContains) {
        const needle = o.ariaLabelContains.toLowerCase()
        found =
          Array.from(root.querySelectorAll('[aria-label], [title]')).find((el) => {
            const style = window.getComputedStyle(el)
            if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false
            const r = el.getBoundingClientRect()
            if (r.width <= 4 || r.height <= 4) return false
            const aria = (el.getAttribute('aria-label') || '').toLowerCase()
            const title = (el.getAttribute('title') || '').toLowerCase()
            return aria.includes(needle) || title.includes(needle)
          }) || null
      }

      if (!found && o.textPatterns && o.textPatterns.length > 0) {
        const candidates = Array.from(
          root.querySelectorAll('button, a, [role="tab"], [role="menuitem"], [role="option"]')
        ).filter((el) => {
          const style = window.getComputedStyle(el)
          if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false
          const r = el.getBoundingClientRect()
          return r.width > 4 && r.height > 4
        })

        for (const rawPattern of o.textPatterns) {
          const needle = rawPattern.toLowerCase()
          found =
            candidates.find((el) => (el.textContent || '').trim().toLowerCase() === needle) ||
            candidates.find((el) => (el.textContent || '').trim().toLowerCase().startsWith(needle)) ||
            candidates.find((el) => (el.textContent || '').trim().toLowerCase().includes(needle)) ||
            null
          if (found) break
        }
      }

      if (!found) return null
      found.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' })
      const r = found.getBoundingClientRect()
      return {
        x: Math.max(12, Math.min(window.innerWidth - 12, r.left + r.width / 2)),
        y: Math.max(12, Math.min(window.innerHeight - 12, r.top + r.height / 2)),
        matchedText: (found.textContent || '').trim().slice(0, 60),
      }
    }, opts)
    .catch((err) => {
      console.warn(`   [ui] evaluate error: ${err instanceof Error ? err.message : String(err)}`)
      return null
    })

  if (!rect) {
    console.log(`   [ui] target not found: ${JSON.stringify(opts.textPatterns || opts.selector || opts.ariaLabelContains)}`)
    return false
  }

  console.log(`   [ui] ${opts.hoverOnly ? 'hover' : 'click'} "${rect.matchedText || opts.selector || ''}" @ (${Math.round(rect.x)}, ${Math.round(rect.y)})`)
  await sleep(160)
  await moveCursorSmooth(page, rect.x, rect.y, opts.moveMs ?? 520)
  if (!opts.hoverOnly) {
    await rippleAt(page, rect.x, rect.y)
    await page.mouse.click(rect.x, rect.y)
  }
  if (opts.pauseAfterMs) {
    await sleep(opts.pauseAfterMs)
  }
  return true
}

async function fillVisibleTextarea(
  page: Page,
  indexFromDialog: number,
  text: string
): Promise<boolean> {
  const rect = await page
    .evaluate((idx: number) => {
      const dialog = document.querySelector('[role="dialog"]') || document
      const tas = Array.from(dialog.querySelectorAll('textarea')).filter((el) => {
        const st = window.getComputedStyle(el)
        const r = el.getBoundingClientRect()
        return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 40 && r.height > 20
      })
      const ta = tas[idx] as HTMLTextAreaElement | undefined
      if (!ta) return null
      ta.scrollIntoView({ behavior: 'instant', block: 'center' })
      const r = ta.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }, indexFromDialog)
    .catch(() => null)

  if (!rect) {
    console.log(`   [ui] textarea[${indexFromDialog}] not found`)
    return false
  }
  await moveCursorSmooth(page, rect.x, rect.y, 420)
  await rippleAt(page, rect.x, rect.y)
  await page.mouse.click(rect.x, rect.y)
  await sleep(220)

  // Focus & insert text natively via CDP so React 19 controlled state updates reliably
  await page.evaluate((idx: number) => {
    const dialog = document.querySelector('[role="dialog"]') || document
    const tas = Array.from(dialog.querySelectorAll('textarea')).filter((el) => {
      const st = window.getComputedStyle(el)
      const r = el.getBoundingClientRect()
      return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 40 && r.height > 20
    })
    const ta = tas[idx] as HTMLTextAreaElement | undefined
    if (ta) {
      ta.focus()
      ta.select()
    }
  }, indexFromDialog)
  await page.keyboard.press('Backspace').catch(() => undefined)
  await page.keyboard.sendCharacter(text)
  await sleep(450)
  return true
}

async function smoothScrollPage(
  page: Page,
  totalDeltaY: number,
  durationMs = 2400,
  scrollableSelector?: string
): Promise<void> {
  const steps = Math.max(12, Math.round(durationMs / 45))
  const deltaPerStep = totalDeltaY / steps
  for (let i = 0; i < steps; i++) {
    await page
      .evaluate(
        (dy, sel) => {
          if (sel) {
            const c = document.querySelector(sel)
            if (c) {
              c.scrollTop += dy
              return
            }
          }
          const dialogScroll = document.querySelector(
            '[role="dialog"] .overflow-y-auto, [role="dialog"] [data-radix-scroll-area-viewport]'
          )
          if (dialogScroll && dialogScroll.scrollHeight > dialogScroll.clientHeight + 20) {
            dialogScroll.scrollTop += dy
            return
          }
          window.scrollBy(0, dy)
        },
        deltaPerStep,
        scrollableSelector || null
      )
      .catch(() => undefined)
    await sleep(Math.round(durationMs / steps))
  }
}

async function dismissOverlays(page: Page): Promise<void> {
  for (let i = 0; i < 3; i++) {
    const clicked = await page
      .evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'))
        const target = btns.find((b) => {
          const txt = (b.textContent || '').trim().toLowerCase()
          return (
            txt.includes('skip tour') ||
            txt.includes('continue in background') ||
            txt === 'got it' ||
            txt === 'dismiss'
          )
        })
        if (target) {
          ;(target as HTMLElement).click()
          return true
        }
        return false
      })
      .catch(() => false)
    if (!clicked) break
    await sleep(500)
  }
}

async function navigateClean(page: Page, url: string, waitMs = 2500): Promise<void> {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForNetworkIdle({ idleTime: 600, timeout: 8000 }).catch(() => undefined)
  await sleep(waitMs)
  await dismissOverlays(page)
  await ensureStudioCursor(page)
}

async function ensureAuthenticated(page: Page, baseUrl: string): Promise<string> {
  console.log(`\nChecking authentication on ${baseUrl}...`)
  await navigateClean(page, `${baseUrl}/dashboard/series`, 2200)

  const checkSession = async (): Promise<{ authenticated: boolean; email?: string }> =>
    page
      .evaluate(async () => {
        try {
          const res = await fetch('/api/auth/session')
          if (!res.ok) return { authenticated: false }
          const data = await res.json()
          return {
            authenticated: Boolean(data?.user?.id || data?.user?.email),
            email: data?.user?.email || undefined,
          }
        } catch {
          return { authenticated: false }
        }
      })
      .catch(() => ({ authenticated: false }))

  let status = await checkSession()
  if (status.authenticated) {
    console.log(`✅ Authenticated on ${baseUrl} as ${status.email || 'user'}`)
    return status.email || 'user'
  }

  await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => undefined)
  await page
    .evaluate(() => {
      if (document.getElementById('sf-option-a-banner')) return
      const banner = document.createElement('div')
      banner.id = 'sf-option-a-banner'
      banner.style.cssText =
        'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#0f172a;color:#e2e8f0;border:1px solid #22d3ee;border-radius:12px;padding:10px 18px;font:600 13px/1.4 system-ui,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,0.45);'
      banner.textContent =
        'SceneFlow Walkthrough Producer — Sign in once in this Chrome window. Automated capture starts immediately after sign-in.'
      document.body.appendChild(banner)
    })
    .catch(() => undefined)

  console.log('\n════════════════════════════════════════════════════════════════════')
  console.log('  ACTION REQUIRED: Sign in inside the opened Chrome window')
  console.log('  Waiting up to 5 minutes for authentication to complete...')
  console.log('════════════════════════════════════════════════════════════════════\n')

  const deadline = Date.now() + 5 * 60 * 1000
  while (Date.now() < deadline) {
    await sleep(2000)
    status = await checkSession()
    if (status.authenticated) {
      await page.evaluate(() => document.getElementById('sf-option-a-banner')?.remove()).catch(() => undefined)
      console.log(`✅ Signed in as ${status.email || 'user'}! Proceeding automatically...`)
      await sleep(1200)
      return status.email || 'user'
    }
  }
  throw new Error('Timed out waiting for sign-in in Chrome.')
}

async function fetchJsonInPage<T = any>(page: Page, apiPath: string): Promise<T | null> {
  return page
    .evaluate(async (path: string) => {
      try {
        const res = await fetch(path)
        if (!res.ok) return null
        return await res.json()
      } catch {
        return null
      }
    }, apiPath)
    .catch(() => null)
}

async function pollUntil(
  label: string,
  check: () => Promise<boolean>,
  timeoutMs: number,
  intervalMs = 3000
): Promise<boolean> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (await check()) {
      console.log(`  ✓ ${label} ready (${((Date.now() - start) / 1000).toFixed(1)}s)`)
      return true
    }
    const elapsed = Math.round((Date.now() - start) / 1000)
    if (elapsed > 0 && elapsed % 15 === 0) {
      console.log(`  … waiting for ${label} (${elapsed}s elapsed)`)
    }
    await sleep(intervalMs)
  }
  console.warn(`  ⚠ Timed out waiting for ${label} after ${Math.round(timeoutMs / 1000)}s`)
  return false
}

async function downloadFile(url: string, destPath: string): Promise<void> {
  mkdirSync(dirname(destPath), { recursive: true })
  const res = await fetch(url)
  if (!res.ok || !res.body) {
    throw new Error(`Failed to download ${url}: HTTP ${res.status}`)
  }
  await pipeline(res.body as any, createWriteStream(destPath))
}

function extractPromoMp4UrlFromProject(projectPayload: any): string | null {
  const project = projectPayload?.project || projectPayload
  const meta = project?.metadata || {}
  const promo = meta?.visionPhase?.publishing?.promo || meta?.publishing?.promo
  if (promo?.trailer?.mp4Url && typeof promo.trailer.mp4Url === 'string') {
    return promo.trailer.mp4Url
  }
  const byLangEn = promo?.trailersByLanguage?.en?.mp4Url
  if (typeof byLangEn === 'string' && byLangEn.startsWith('http')) {
    return byLangEn
  }
  // Check any language trailer entry in trailersByLanguage
  if (promo?.trailersByLanguage && typeof promo.trailersByLanguage === 'object') {
    for (const entry of Object.values(promo.trailersByLanguage) as any[]) {
      if (typeof entry?.mp4Url === 'string' && entry.mp4Url.startsWith('http')) {
        return entry.mp4Url
      }
    }
  }
  // Check rendered promo scene or publishing streams
  const streams: any[] = [
    ...(Array.isArray(meta?.visionPhase?.publishing?.streams) ? meta.visionPhase.publishing.streams : []),
    ...(Array.isArray(meta?.productionStreams) ? meta.productionStreams : []),
    ...(Array.isArray(meta?.streams) ? meta.streams : []),
  ]
  const promoStream = streams.find(
    (s) =>
      typeof s?.mp4Url === 'string' &&
      s.mp4Url.startsWith('http') &&
      (s?.kind === 'promo' || String(s?.label || '').toLowerCase().includes('promo'))
  )
  return promoStream?.mp4Url || null
}

async function recordChapter(
  page: Page,
  chapter: WalkthroughChapterSpec,
  state: WalkthroughCaptureState,
  fn: (recorder: PausableCdpRecorder) => Promise<void>
): Promise<void> {
  const outPath = join(RAW_DIR, `${chapter.id}.mp4`)
  console.log(`\n🎬 Recording [${chapter.id}] ${chapter.youtubeChapterTitle}`)
  const recorder = new PausableCdpRecorder(page, outPath)
  await ensureStudioCursor(page)
  await recorder.start()
  let succeeded = false
  try {
    await fn(recorder)
    succeeded = true
  } finally {
    const stats = await recorder.stop()
    if (succeeded) {
      state.chapters[chapter.id] = {
        rawPath: outPath,
        durationSec: stats.durationSec,
        sizeMb: stats.sizeMb,
        capturedAt: new Date().toISOString(),
      }
      saveState(state)
      console.log(`   Saved ${outPath} (${stats.durationSec}s · ${stats.sizeMb} MB)`)
    } else {
      console.warn(`   Discarded incomplete capture for ${chapter.id} (${stats.durationSec}s)`)
    }
  }
}

async function run(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))

  if (args.exportShotlist) {
    writeProductionShotlistMarkdown()
    return
  }

  mkdirSync(RAW_DIR, { recursive: true })
  const state = loadState(args.baseUrl)
  if (args.seriesId) state.seriesId = args.seriesId
  if (args.projectId) state.episode1ProjectId = args.projectId
  saveState(state)

  const chromeBin = findChromeBinary()
  console.log(`Launching Chrome (${chromeBin}) against ${args.baseUrl}...`)

  const browser: Browser = await puppeteer.launch({
    executablePath: chromeBin,
    headless: args.headless,
    userDataDir: PROFILE_DIR,
    defaultViewport: VIEWPORT,
    args: [
      `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-infobars',
      '--disable-notifications',
    ],
  })

  try {
    const pages = await browser.pages()
    const page = pages[0] || (await browser.newPage())
    await page.setViewport(VIEWPORT)

    const userEmail = await ensureAuthenticated(page, args.baseUrl)

    // Verify live production build info
    const buildInfo = await fetchJsonInPage<{ sha?: string; commit?: string; builtAt?: string }>(
      page,
      '/api/build-info'
    )
    console.log(
      `Live deployment: ${args.baseUrl} | signed in: ${userEmail} | build: ${buildInfo?.sha || buildInfo?.commit || 'live'}`
    )

    if (args.preflightOnly) {
      console.log('✅ Preflight check passed. Ready for live capture.')
      return
    }

    const shouldRun = (id: string) => {
      if (args.downloadPromoOnly) return false
      if (!args.requestedChapterIds.includes(id)) return false
      if (!args.forceRecapture && state.chapters[id]?.rawPath && existsSync(state.chapters[id].rawPath)) {
        console.log(`⏭  Skipping already-captured ${id} (pass --force to re-record)`)
        return false
      }
      return true
    }

    const byId = new Map(WALKTHROUGH_CHAPTERS.map((c) => [c.id, c]))

    // ─── CHAPTER 01: Cold Open Establishing Shot (Series Room + Unified Shell) ───
    if (shouldRun('ch01-cold-open')) {
      await navigateClean(page, `${args.baseUrl}/dashboard/series`, 2200)
      await recordChapter(page, byId.get('ch01-cold-open')!, state, async () => {
        await moveCursorSmooth(page, 960, 260, 900)
        await sleep(1600)
        // Glide down left studio navigation showing Series -> Blueprint -> Production
        await moveCursorSmooth(page, 130, 220, 1200)
        await sleep(1400)
        await moveCursorSmooth(page, 130, 320, 1100)
        await sleep(1400)
        await moveCursorSmooth(page, 130, 420, 1100)
        await sleep(1600)
        await moveCursorSmooth(page, 1540, 118, 1200)
        await sleep(2200)
      })
    }

    // ─── CHAPTER 02: Series Room — Concept to 5-Episode Bible ───
    if (shouldRun('ch02-series-concept')) {
      await navigateClean(page, `${args.baseUrl}/dashboard/series`, 2000)

      await recordChapter(page, byId.get('ch02-series-concept')!, state, async (recorder) => {
        if (!state.seriesId) {
          await interactWith(page, {
            textPatterns: ['New Series', 'Create Your First Series'],
            pauseAfterMs: 1200,
          })

          // Select 5 eps & Serialized mode
          await interactWith(page, {
            textPatterns: ['5 eps'],
            withinDialog: true,
            pauseAfterMs: 700,
          })
          await interactWith(page, {
            textPatterns: ['Serialized'],
            withinDialog: true,
            pauseAfterMs: 800,
          })

          // Fill Target Audience (first textarea) & Synopsis draft (second textarea)
          await fillVisibleTextarea(page, 0, WALKTHROUGH_SERIES_CONCEPT.targetAudience)
          await sleep(700)
          await fillVisibleTextarea(page, 1, WALKTHROUGH_SERIES_CONCEPT.synopsisDraft)
          await sleep(1000)

          // Clarify Synopsis -> pause while AI tightens synopsis -> resume on Confirm synopsis
          await interactWith(page, {
            textPatterns: ['Clarify Synopsis'],
            withinDialog: true,
            pauseAfterMs: 1800,
          })
          recorder.pause()
          await pollUntil(
            'Clarify Synopsis result',
            async () =>
              page
                .evaluate(() =>
                  Array.from(document.querySelectorAll('[role="dialog"] button')).some((b) =>
                    (b.textContent || '').toLowerCase().includes('confirm synopsis')
                  )
                )
                .catch(() => false),
            90_000,
            2000
          )
          await sleep(800)
          await recorder.resume()

          await smoothScrollPage(page, 220, 1400)
          await interactWith(page, {
            textPatterns: ['Confirm synopsis'],
            withinDialog: true,
            pauseAfterMs: 1200,
          })
          await smoothScrollPage(page, 300, 1200)

          // Click Generate Series -> navigate to /dashboard/series/[id]?autoGenerate=true
          await interactWith(page, {
            textPatterns: ['Generate Series'],
            withinDialog: true,
            pauseAfterMs: 2500,
          })

          recorder.pause()
          await pollUntil(
            'Series navigation & UUID',
            async () => {
              const m = page.url().match(/\/dashboard\/series\/([0-9a-f-]{20,})/i)
              if (m) {
                state.seriesId = m[1]
                saveState(state)
                return true
              }
              return false
            },
            60_000,
            1500
          )

          if (state.seriesId) {
            await pollUntil(
              '5-episode Series Bible generation',
              async () => {
                const payload = await fetchJsonInPage<any>(page, `/api/series/${state.seriesId}`)
                const s = payload?.series || payload
                const eps = s?.episodeBlueprints || s?.episode_blueprints || []
                const hasBible = Boolean(s?.productionBible?.synopsis || s?.production_bible?.synopsis)
                return eps.length >= 3 && hasBible
              },
              240_000,
              4000
            )
            await navigateClean(page, `${args.baseUrl}/dashboard/series/${state.seriesId}`, 2500)
          }
          await recorder.resume()
        } else {
          await navigateClean(page, `${args.baseUrl}/dashboard/series/${state.seriesId}`, 2200)
        }

        // Showcase populated Series Bible & Episodes tab
        await sleep(1600)
        await smoothScrollPage(page, 420, 2600)
        await sleep(1000)
        await smoothScrollPage(page, -420, 1400)
        await interactWith(page, {
          textPatterns: ['Episodes'],
          pauseAfterMs: 1800,
        })
        await smoothScrollPage(page, 380, 2400)
        await sleep(1200)
      })
    }

    if (!state.seriesId) {
      throw new Error('No seriesId available after ch02. Pass --series <uuid> or run ch02 first.')
    }

    // ─── CHAPTER 03: Story Consistency vs. Visual Continuity ───
    if (shouldRun('ch03-story-vs-visual-continuity')) {
      await navigateClean(page, `${args.baseUrl}/dashboard/series/${state.seriesId}`, 2000)
      await recordChapter(page, byId.get('ch03-story-vs-visual-continuity')!, state, async (recorder) => {
        await interactWith(page, {
          textPatterns: ['Story Consistency'],
          pauseAfterMs: 1600,
        })
        await smoothScrollPage(page, 460, 2800)
        await sleep(1200)
        await smoothScrollPage(page, -460, 1400)

        await interactWith(page, {
          textPatterns: ['Visual Continuity'],
          pauseAfterMs: 1800,
        })
        await smoothScrollPage(page, 320, 2000)

        // Trigger batch Cast/Reference generation on 1st take if not yet drawn
        const triggered = await interactWith(page, {
          textPatterns: ['Cast Agent', 'Library Agent', 'Generate Missing', 'Generate All'],
          pauseAfterMs: 2200,
        })
        if (triggered) {
          recorder.pause()
          await sleep(25_000)
          await navigateClean(page, `${args.baseUrl}/dashboard/series/${state.seriesId}`, 2200)
          await interactWith(page, { textPatterns: ['Visual Continuity'], pauseAfterMs: 1200 })
          await recorder.resume()
        }
        await smoothScrollPage(page, 480, 2800)
        await sleep(1500)
      })
    }

    // ─── CHAPTER 04: Series Resonance & Launch Episode 1 ───
    if (shouldRun('ch04-series-resonance-handoff')) {
      await navigateClean(page, `${args.baseUrl}/dashboard/series/${state.seriesId}`, 2000)
      await recordChapter(page, byId.get('ch04-series-resonance-handoff')!, state, async (recorder) => {
        await interactWith(page, {
          textPatterns: ['Audience Resonance'],
          pauseAfterMs: 1800,
        })
        const ranResonance = await interactWith(page, {
          textPatterns: ['Analyze Series', 'Run Audience Resonance', 'Analyze Resonance'],
          withinDialog: true,
          pauseAfterMs: 2000,
        })
        if (ranResonance) {
          recorder.pause()
          await pollUntil(
            'Series Audience Resonance score',
            async () =>
              page
                .evaluate(() => {
                  const text = document.body.innerText || ''
                  return /\b(greenlight|resonance score|overall score)\b/i.test(text) && !text.includes('Analyzing')
                })
                .catch(() => false),
            120_000,
            3000
          )
          await sleep(1200)
          await recorder.resume()
        }
        await smoothScrollPage(page, 320, 2200)
        await page.keyboard.press('Escape').catch(() => undefined)
        await sleep(1000)

        // Hover Series Director & glance at Publish & Distribute
        await interactWith(page, {
          textPatterns: ['Series Director'],
          hoverOnly: true,
          pauseAfterMs: 1400,
        })
        await interactWith(page, {
          textPatterns: ['Publish & Distribute'],
          pauseAfterMs: 1800,
        })
        await interactWith(page, {
          textPatterns: ['Episodes'],
          pauseAfterMs: 1400,
        })

        // Launch Episode 1 into Blueprint Room
        if (!state.episode1ProjectId) {
          await interactWith(page, {
            textPatterns: [
              'Open Blueprint Room',
              'Continue in Blueprint Room',
              'Start Episode',
              'Open Episode 1',
            ],
            pauseAfterMs: 2400,
          })
          recorder.pause()
          await pollUntil(
            'Episode 1 Blueprint navigation',
            async () => {
              const m = page.url().match(/\/dashboard\/studio\/([0-9a-f-]{20,})/i)
              if (m) {
                state.episode1ProjectId = m[1]
                saveState(state)
                return true
              }
              return false
            },
            90_000,
            2000
          )
          await recorder.resume()
        } else {
          await interactWith(page, {
            textPatterns: ['Continue in Blueprint Room', 'Open Blueprint Room', 'Start Episode'],
            pauseAfterMs: 2200,
          })
        }
      })
    }

    if (!state.episode1ProjectId) {
      // Try discovering Episode 1 projectId from series payload
      const sPayload = await fetchJsonInPage<any>(page, `/api/series/${state.seriesId}`)
      const eps = sPayload?.series?.episodeBlueprints || sPayload?.episodeBlueprints || []
      const ep1 = eps.find((e: any) => e.episodeNumber === 1) || eps[0]
      if (ep1?.projectId) {
        state.episode1ProjectId = ep1.projectId
        saveState(state)
      }
    }

    if (!state.episode1ProjectId) {
      throw new Error('No episode1ProjectId found. Pass --project <uuid> or run ch04 first.')
    }

    // ─── CHAPTER 05: Blueprint Room — Treatment, Art Style & Audio ───
    if (shouldRun('ch05-blueprint-treatment')) {
      await navigateClean(page, `${args.baseUrl}/dashboard/studio/${state.episode1ProjectId}`, 2500)

      // Ensure 1st-take Blueprint treatment has completed priming before recording
      await pollUntil(
        'Episode 1 Blueprint treatment ready',
        async () => {
          const p = await fetchJsonInPage<any>(page, `/api/projects/${state.episode1ProjectId}`)
          const meta = p?.project?.metadata || p?.metadata || {}
          return Boolean(
            meta?.filmTreatment?.logline ||
              meta?.treatmentVariants?.length > 0 ||
              meta?.visionPhase?.filmTreatment
          )
        },
        180_000,
        3500
      )
      await navigateClean(page, `${args.baseUrl}/dashboard/studio/${state.episode1ProjectId}`, 2200)

      await recordChapter(page, byId.get('ch05-blueprint-treatment')!, state, async () => {
        await sleep(1400)
        for (const tabLabel of ['Core', 'Story', 'Tone', 'Beats', 'Continuity']) {
          await interactWith(page, {
            textPatterns: [tabLabel],
            pauseAfterMs: 1800,
          })
          await smoothScrollPage(page, 260, 1500)
          await smoothScrollPage(page, -260, 900)
        }
        await interactWith(page, {
          textPatterns: ['Listen'],
          hoverOnly: true,
          pauseAfterMs: 1600,
        })
      })
    }

    // ─── CHAPTER 06: Blueprint Audience Resonance & Blueprint Director ───
    if (shouldRun('ch06-blueprint-ar-director')) {
      await navigateClean(page, `${args.baseUrl}/dashboard/studio/${state.episode1ProjectId}`, 2200)
      await recordChapter(page, byId.get('ch06-blueprint-ar-director')!, state, async (recorder) => {
        // Ensure right-hand Resonance panel is open without accidentally toggling it closed
        const hasAnalyzeVisible = await page
          .evaluate(() =>
            Array.from(document.querySelectorAll('button')).some((b) => {
              const t = (b.textContent || '').trim().toLowerCase()
              return t === 'analyze' || t === 're-analyze' || t.includes('run audience resonance')
            })
          )
          .catch(() => false)

        if (!hasAnalyzeVisible) {
          await interactWith(page, {
            textPatterns: ['Audience Resonance', 'Show Side Panel', 'Resonance'],
            pauseAfterMs: 1400,
          })
        }

        const startedAr = await interactWith(page, {
          textPatterns: [
            'Analyze',
            'Run Audience Resonance',
            'Save audience & run Audience Resonance',
            'Analyze Blueprint',
            'Analyze Treatment',
          ],
          pauseAfterMs: 2200,
        })
        if (startedAr) {
          recorder.pause()
          await pollUntil(
            'Blueprint Audience Resonance 1st-take score',
            async () =>
              page
                .evaluate(() => {
                  const t = document.body.innerText || ''
                  return (
                    /\b(re-analyze|score breakdown|ready for production|points to reach)\b/i.test(t) &&
                    !t.includes('Analyzing blueprint')
                  )
                })
                .catch(() => false),
            180_000,
            3000
          )
          await sleep(1400)
          await recorder.resume()
        }

        await smoothScrollPage(page, 380, 2600)
        await sleep(1200)
        await interactWith(page, {
          textPatterns: ['Blueprint Director'],
          hoverOnly: true,
          pauseAfterMs: 1600,
        })

        // Click emerald "Go" handoff button (aria-label="Go to Production Stage")
        await interactWith(page, {
          ariaLabelContains: 'Go to Production Stage',
          textPatterns: ['Go to Production Stage', 'Go'],
          pauseAfterMs: 1800,
        })

        // If StartProductionDialog opens (soft gate below 80 or confirmation), confirm handoff!
        const hasDialog = await page
          .evaluate(() => Boolean(document.querySelector('[role="dialog"]')))
          .catch(() => false)
        if (hasDialog) {
          await sleep(900)
          await interactWith(page, {
            textPatterns: ['Go to Production Stage', 'Start anyway', 'Continue to Production'],
            withinDialog: true,
            pauseAfterMs: 2200,
          })
        }

        // Wait cleanly until navigation lands on Production Stage (from-variant creates a NEW Production Project UUID!)
        recorder.pause()
        await pollUntil(
          'Production Stage route navigation',
          async () => {
            const m = page.url().match(/\/dashboard\/workflow\/vision\/([0-9a-f-]{20,})/i)
            if (m) {
              state.productionProjectId = m[1]
              saveState(state)
              console.log(`  ✓ Captured Production Project UUID: ${m[1]}`)
              return true
            }
            return false
          },
          60_000,
          1500
        )
        await sleep(1200)
        await recorder.resume()
        await sleep(1600)
      })
    }

    // Discover the live Production Stage Project UUID (from-variant updates series episodeBlueprints[0].projectId)
    if (!state.productionProjectId && state.seriesId) {
      const sPayload = await fetchJsonInPage<any>(page, `/api/series/${state.seriesId}`)
      const eps = sPayload?.series?.episodeBlueprints || sPayload?.episodeBlueprints || []
      const ep1 = eps.find((e: any) => e.episodeNumber === 1) || eps[0]
      if (ep1?.projectId) {
        state.productionProjectId = ep1.projectId
        saveState(state)
        console.log(`✅ Resolved live Production Project UUID from Series: ${ep1.projectId}`)
      }
    }
    const prodProjectId = state.productionProjectId || state.episode1ProjectId

    // ─── CHAPTER 07: Production Stage — Full Script & Continuity Library ───
    if (shouldRun('ch07-production-script-continuity')) {
      // Do NOT reload if we just arrived from Blueprint handoff — reloading cancels active script generation!
      if (!page.url().includes(`/dashboard/workflow/vision/${prodProjectId}`)) {
        await navigateClean(
          page,
          `${args.baseUrl}/dashboard/workflow/vision/${prodProjectId}`,
          2500
        )
      }

      // Wait for full multi-scene script (log scene count progress periodically)
      await pollUntil(
        'Episode 1 multi-scene script ready',
        async () => {
          const p = await fetchJsonInPage<any>(page, `/api/projects/${prodProjectId}`)
          const vp = p?.project?.metadata?.visionPhase || p?.metadata?.visionPhase || {}
          const scenes = vp?.script?.script?.scenes || vp?.scenes || []
          const count = Array.isArray(scenes) ? scenes.length : 0
          const done = Boolean(vp?.scriptGenerated) || count >= 3
          if (count > 0 && !done) {
            console.log(`    [script-gen] ${count} scenes persisted so far...`)
          }
          return done
        },
        600_000,
        5000
      )
      await navigateClean(
        page,
        `${args.baseUrl}/dashboard/workflow/vision/${prodProjectId}`,
        2500
      )

      await recordChapter(page, byId.get('ch07-production-script-continuity')!, state, async () => {
        // Pan across standardized top workspace bar
        for (const label of ['Screening Room', 'Streams', 'Stage']) {
          await interactWith(page, { textPatterns: [label], hoverOnly: true, pauseAfterMs: 800 })
        }
        await smoothScrollPage(page, 620, 3200)
        await sleep(1000)
        await smoothScrollPage(page, -620, 1400)

        // Open Continuity Library (Visual Continuity)
        await interactWith(page, {
          textPatterns: ['Continuity'],
          pauseAfterMs: 2200,
        })
        await smoothScrollPage(page, 360, 2200)
        await page.keyboard.press('Escape').catch(() => undefined)
        await sleep(1200)
      })
    }

    // ─── CHAPTER 08: The 5-Stage Scene Pipeline (Prep · Sound · Visuals · Review · Deliver) ───
    // Zero new content generation: opens our already-populated Promo Scene in Studio (proving
    // that the Promo IS a Scene!) and walks cleanly through all 5 pipeline stages + 3 automation tiers.
    if (shouldRun('ch08-scene-shots-audio-multilang')) {
      await navigateClean(
        page,
        `${args.baseUrl}/dashboard/workflow/vision/${prodProjectId}`,
        2200
      )
      await recordChapter(page, byId.get('ch08-scene-shots-audio-multilang')!, state, async () => {
        // 1. Briefly show Production Agent (full 26-scene batch automation) in top workspace bar
        await interactWith(page, {
          textPatterns: ['Production Agent'],
          hoverOnly: true,
          pauseAfterMs: 1400,
        })

        // 2. Open Promo Builder and jump straight into the Promo Scene in Studio (zero generation!)
        await interactWith(page, {
          textPatterns: ['Promo'],
          pauseAfterMs: 1200,
        })
        const jumpedToPromoScene = await interactWith(page, {
          selector: '[data-testid="open-promo-in-studio-btn"]',
          withinDialog: true,
          pauseAfterMs: 2000,
        })
        if (!jumpedToPromoScene) {
          await page.keyboard.press('Escape').catch(() => undefined)
          await sleep(800)
        }

        // 3. Walk cleanly through ALL 5 Macro Stages: 1. Prep -> 2. Sound -> 3. Visuals -> 4. Review -> 5. Deliver
        const stageSequence = [
          { testId: 'scene-stage-prep', scrollY: 360, pauseMs: 1800 },
          { testId: 'scene-stage-sound', scrollY: 340, pauseMs: 1800 },
          { testId: 'scene-stage-visuals', scrollY: 420, pauseMs: 2200 },
          { testId: 'scene-stage-review', scrollY: 320, pauseMs: 1800 },
          { testId: 'scene-stage-deliver', scrollY: 320, pauseMs: 1800 },
        ]
        for (const st of stageSequence) {
          await interactWith(page, {
            selector: `[data-testid="${st.testId}"]`,
            pauseAfterMs: st.pauseMs,
          })
          await smoothScrollPage(page, st.scrollY, 1800)
          await sleep(700)
          await smoothScrollPage(page, -st.scrollY, 900)
        }

        // 4. Highlight the 3 control tiers: Scene Director (manual), Scene Agent (per-scene batch), Production Agent (all 26 scenes)
        await interactWith(page, {
          textPatterns: ['Scene Director'],
          hoverOnly: true,
          pauseAfterMs: 1300,
        })
        await interactWith(page, {
          textPatterns: ['Scene Agent'],
          hoverOnly: true,
          pauseAfterMs: 1300,
        })
        await interactWith(page, {
          textPatterns: ['Production Agent'],
          hoverOnly: true,
          pauseAfterMs: 1500,
        })
      })
    }

    // ─── CHAPTER 09: Promo Builder — Build Promo Shots & Run Promo Agent ───
    if (shouldRun('ch09-promo-builder')) {
      await navigateClean(
        page,
        `${args.baseUrl}/dashboard/workflow/vision/${prodProjectId}`,
        2200
      )
      await recordChapter(page, byId.get('ch09-promo-builder')!, state, async (recorder) => {
        await interactWith(page, {
          textPatterns: ['Promo'],
          pauseAfterMs: 1800,
        })

        // Build Promo Shots (1st take)
        const clickedPlan = await interactWith(page, {
          textPatterns: ['Build Promo Shots', 'Rebuild Promo Shots'],
          withinDialog: true,
          pauseAfterMs: 2200,
        })
        if (clickedPlan) {
          recorder.pause()
          await pollUntil(
            'Promo shot plan ready',
            async () =>
              page
                .evaluate(() => Boolean(document.querySelector('[data-testid="promo-run-agent-btn"]')))
                .catch(() => false),
            120_000,
            2500
          )
          await sleep(1200)
          await recorder.resume()
        }

        await smoothScrollPage(page, 380, 2400)
        await smoothScrollPage(page, -380, 1200)

        // Highlight Promo Director & Draw Continuity
        await interactWith(page, {
          textPatterns: ['Promo Director'],
          withinDialog: true,
          hoverOnly: true,
          pauseAfterMs: 1200,
        })
        await interactWith(page, {
          selector: '[data-testid="promo-run-continuity-btn"]',
          withinDialog: true,
          hoverOnly: true,
          pauseAfterMs: 1200,
        })

        // Run Promo Agent (1st take end-to-end promo stills/clips/narration/music)
        const ranAgent = await interactWith(page, {
          selector: '[data-testid="promo-run-agent-btn"]',
          withinDialog: true,
          pauseAfterMs: 2500,
        })
        if (ranAgent) {
          recorder.pause()
          await pollUntil(
            'Promo Agent 1st-take generation complete',
            async () => {
              const info = await page
                .evaluate(() => {
                  const btn = document.querySelector('[data-testid="promo-run-agent-btn"]') as HTMLButtonElement | null
                  const renderBtn = document.querySelector('[data-testid="promo-render-mp4-btn"]') as HTMLButtonElement | null
                  if (!btn || !renderBtn) return { done: false, txt: '' }
                  const txt = (renderBtn.textContent || '').trim()
                  const m = txt.match(/\((\d+)\/(\d+)\)/)
                  const readyAll = Boolean(m && Number(m[2]) > 0 && Number(m[1]) >= Number(m[2]))
                  return { done: !btn.disabled && readyAll, txt }
                })
                .catch(() => ({ done: false, txt: '' }))
              if (info.txt && !info.done) {
                console.log(`    [promo-agent] ${info.txt}`)
              }
              return info.done
            },
            900_000,
            8000
          )
          await sleep(1500)
          await recorder.resume()
        }

        await smoothScrollPage(page, 460, 2600)
        await sleep(1400)
      })
    }

    // ─── CHAPTER 10: Screening Room, Mixer & Cloud Promo MP4 Render ───
    if (shouldRun('ch10-screening-mixer-render')) {
      await navigateClean(
        page,
        `${args.baseUrl}/dashboard/workflow/vision/${prodProjectId}`,
        2200
      )
      await recordChapter(page, byId.get('ch10-screening-mixer-render')!, state, async (recorder) => {
        // Show Promo Builder with rendered Promo Master (only trigger render if not already rendered!)
        await interactWith(page, {
          textPatterns: ['Promo'],
          pauseAfterMs: 1800,
        })

        if (!state.promoMp4Url) {
          const clickedRender = await interactWith(page, {
            selector: '[data-testid="promo-render-mp4-btn"]',
            withinDialog: true,
            pauseAfterMs: 2400,
          })
          if (clickedRender) {
            recorder.pause()
            await pollUntil(
              'Cloud Promo MP4 render ready',
              async () => {
                const p = await fetchJsonInPage<any>(page, `/api/projects/${prodProjectId}`)
                const url = extractPromoMp4UrlFromProject(p)
                if (url) {
                  state.promoMp4Url = url
                  saveState(state)
                  return true
                }
                return false
              },
              360_000,
              5000
            )
            await sleep(1500)
            await recorder.resume()
          }
        } else {
          await smoothScrollPage(page, 220, 1200)
          await sleep(1000)
        }

        await page.keyboard.press('Escape').catch(() => undefined)
        await sleep(900)

        // Showcase Streams & Screening Room with live Promo video active (NEVER blank!)
        await interactWith(page, {
          textPatterns: ['Streams'],
          pauseAfterMs: 2000,
        })
        await smoothScrollPage(page, 240, 1400)
        await interactWith(page, {
          textPatterns: ['Screening Room'],
          pauseAfterMs: 1600,
        })

        // Click Screening Room's "Promo" playback mode button (adjacent to Chapter/Master)
        const promoBtnRect = await page
          .evaluate(() => {
            const buttons = Array.from(document.querySelectorAll('button')).filter((el) => {
              const txt = (el.textContent || '').trim().toLowerCase()
              if (txt !== 'promo') return false
              if ((el as HTMLButtonElement).disabled) return false
              const st = window.getComputedStyle(el)
              if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false
              const r = el.getBoundingClientRect()
              if (r.width <= 4 || r.height <= 4) return false
              const parentText = (el.parentElement?.textContent || '').toLowerCase()
              return parentText.includes('master') || parentText.includes('chapter')
            })
            const btn = buttons[0]
            if (!btn) return null
            btn.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' })
            const r = btn.getBoundingClientRect()
            return {
              x: Math.max(12, Math.min(window.innerWidth - 12, r.left + r.width / 2)),
              y: Math.max(12, Math.min(window.innerHeight - 12, r.top + r.height / 2)),
            }
          })
          .catch(() => null)

        if (promoBtnRect) {
          console.log(`   [ui] click Screening Room "Promo" @ (${Math.round(promoBtnRect.x)}, ${Math.round(promoBtnRect.y)})`)
          await moveCursorSmooth(page, promoBtnRect.x, promoBtnRect.y, 480)
          await rippleAt(page, promoBtnRect.x, promoBtnRect.y)
          await page.mouse.click(promoBtnRect.x, promoBtnRect.y)
          await sleep(1800)
          const frameTime = await page
            .evaluate(async () => {
              const deadline = Date.now() + 14_000
              while (Date.now() < deadline) {
                const videos = Array.from(document.querySelectorAll('video'))
                for (const v of videos) {
                  const r = v.getBoundingClientRect()
                  if (r.width > 200 && r.height > 120 && v.currentSrc) {
                    if (v.readyState < 2) {
                      try {
                        v.load()
                      } catch {
                        // Ignore
                      }
                      await new Promise<void>((resolve) => {
                        const done = () => resolve()
                        v.addEventListener('loadeddata', done, { once: true })
                        v.addEventListener('canplay', done, { once: true })
                        setTimeout(done, 4000)
                      })
                    }
                    if (v.readyState >= 1 && Number.isFinite(v.duration) && v.duration > 6) {
                      v.muted = true
                      v.currentTime = 5.5
                      await new Promise<void>((resolve) => {
                        v.addEventListener('seeked', () => resolve(), { once: true })
                        setTimeout(resolve, 3000)
                      })
                      if (v.readyState >= 2 && v.currentTime >= 4.0) {
                        return Number(v.currentTime.toFixed(1))
                      }
                    }
                  }
                }
                await new Promise((r) => setTimeout(r, 400))
              }
              return 0
            })
            .catch(() => 0)
          console.log(`   [ui] Screening Room Promo video frame ready @ t=${frameTime}s`)
        }

        await moveCursorSmooth(page, 960, 520, 900)
        await sleep(2200)
      })
    }

    // Download the real rendered Promo MP4 locally for Chapter 01 Tease & Chapter 11 Finale!
    if (!state.promoMp4Url && prodProjectId) {
      const p = await fetchJsonInPage<any>(page, `/api/projects/${prodProjectId}`)
      const discovered = extractPromoMp4UrlFromProject(p)
      if (discovered) {
        state.promoMp4Url = discovered
        saveState(state)
      }
    }

    if (state.promoMp4Url) {
      const promoDest = join(RAW_DIR, 'promo-master.mp4')
      console.log(`\n⬇ Downloading rendered Promo Master -> ${promoDest}`)
      await downloadFile(state.promoMp4Url, promoDest)
      console.log(`✅ Promo Master saved (${(statSync(promoDest).size / (1024 * 1024)).toFixed(2)} MB)`)
    } else {
      console.warn(
        '\n⚠ No rendered promoMp4Url detected yet. Once Promo MP4 finishes rendering, re-run with --chapters ch10-screening-mixer-render or place promo-master.mp4 in tmp/series-to-promo-walkthrough/raw/promo-master.mp4'
      )
    }

    console.log('\n🎉 Live capture stage finished! Next step:')
    console.log('   npx tsx scripts/produce-series-to-promo-youtube.ts')
  } finally {
    await browser.close().catch(() => undefined)
  }
}

run().catch((err) => {
  console.error('\n❌ Walkthrough capture failed:', err)
  process.exit(1)
})

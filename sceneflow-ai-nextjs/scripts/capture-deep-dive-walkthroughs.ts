#!/usr/bin/env npx tsx
/**
 * Automated Zero-Credit Live-Production 1080p30 Capture Driver for the 3 Deep-Dive Walkthroughs:
 *   1. `automation` — Baseline Automation & 4x Concurrent Agents
 *   2. `review`     — Audience Resonance, FlowDirector & Team/Client Collaboration
 *   3. `director`   — Interactive Directors (Voice/Text) & Scene Production Mixer
 *
 * Strictly obeys AGENTS.md:
 *   - Runs against live production (`https://www.sceneflowai.studio`, NEVER localhost).
 *   - Uses the already-populated "The Meridian Protocol" Series, Blueprint, and Production Stage
 *     assets — ZERO new AI generation calls and ZERO credits spent!
 *   - Saves resumable checkpoints in `tmp/deep-dive-walkthroughs/state.json`.
 *
 * Usage:
 *   npx tsx scripts/capture-deep-dive-walkthroughs.ts
 *   npx tsx scripts/capture-deep-dive-walkthroughs.ts --tracks automation,review
 *   npx tsx scripts/capture-deep-dive-walkthroughs.ts --force
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ffmpegStatic from 'ffmpeg-static'
import puppeteer, { type Browser, type CDPSession, type Page } from 'puppeteer-core'
import {
  DEEP_DIVE_TRACKS,
  type DeepDiveTrackId,
} from '../src/config/walkthrough/deepDiveWalkthroughs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const PROFILE_DIR = join(ROOT, '.tmp-capture-profile')
const WORK_DIR = join(ROOT, 'tmp', 'deep-dive-walkthroughs')
const STATE_PATH = join(WORK_DIR, 'state.json')
const FFMPEG = ffmpegStatic && existsSync(ffmpegStatic) ? ffmpegStatic : 'ffmpeg'

const DEFAULT_BASE_URL = 'https://www.sceneflowai.studio'
const DEFAULT_SERIES_ID = '2d6e5a2e-0eb3-406d-93b3-705ca3ee9d5a'
const DEFAULT_BLUEPRINT_PROJECT_ID = 'c4ef461e-b710-4806-b1d2-0fb2a357db67'
const DEFAULT_PRODUCTION_PROJECT_ID = 'e8a2725a-b772-4def-975e-ee242c806769'
const VIEWPORT = { width: 1920, height: 1080 } as const

interface DeepDiveCaptureState {
  updatedAt: string
  chapters: Record<string, { rawPath: string; durationSec: number; sizeMb: string; capturedAt: string }>
}

function loadState(): DeepDiveCaptureState {
  if (existsSync(STATE_PATH)) {
    try {
      return JSON.parse(readFileSync(STATE_PATH, 'utf8')) as DeepDiveCaptureState
    } catch {
      // Fresh state
    }
  }
  return { updatedAt: new Date().toISOString(), chapters: {} }
}

function saveState(state: DeepDiveCaptureState): void {
  mkdirSync(dirname(STATE_PATH), { recursive: true })
  state.updatedAt = new Date().toISOString()
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), 'utf8')
}

function assertProductionUrl(url: string): void {
  const low = url.toLowerCase()
  if (low.includes('localhost') || low.includes('127.0.0.1') || low.includes('0.0.0.0')) {
    throw new Error(`Refusing to run browser capture against local server (${url}). AGENTS.md requires live production.`)
  }
}

function findChromeBinary(): string {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ].filter(Boolean) as string[]
  for (const bin of candidates) {
    if (existsSync(bin)) return bin
  }
  throw new Error('Google Chrome binary not found.')
}

function parseArgs(argv: string[]) {
  const get = (flag: string) => {
    const idx = argv.indexOf(flag)
    return idx >= 0 ? argv[idx + 1] : undefined
  }
  const has = (flag: string) => argv.includes(flag)
  const baseUrl = (get('--base-url') || DEFAULT_BASE_URL).replace(/\/$/, '')
  assertProductionUrl(baseUrl)

  const rawTracks = get('--tracks')
  const trackIds: DeepDiveTrackId[] = rawTracks
    ? (rawTracks
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is DeepDiveTrackId => ['automation', 'review', 'director'].includes(s)))
    : ['automation', 'review', 'director']

  const rawChapters = get('--chapters')
  const chapterFilter = rawChapters
    ? rawChapters
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : null

  return {
    baseUrl,
    seriesId: get('--series') || DEFAULT_SERIES_ID,
    blueprintProjectId: get('--blueprint') || DEFAULT_BLUEPRINT_PROJECT_ID,
    productionProjectId: get('--production') || DEFAULT_PRODUCTION_PROJECT_ID,
    trackIds,
    chapterFilter,
    force: has('--force'),
    headless: has('--headless'),
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

class CdpRecorder {
  private cdp: CDPSession | null = null
  private ffmpeg: ChildProcess | null = null
  private latestFrame: Buffer | null = null
  private timer: NodeJS.Timeout | null = null
  private writing = false
  private paused = false
  private stopped = false
  private frameCount = 0

  constructor(private readonly page: Page, private readonly outPath: string) {}

  async start(): Promise<void> {
    mkdirSync(dirname(this.outPath), { recursive: true })
    this.cdp = await this.page.createCDPSession()
    const initialBuf = (await this.page.screenshot({ type: 'jpeg', quality: 92 })) as Buffer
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
      if (this.stopped || this.paused || this.writing || !this.latestFrame || !this.ffmpeg?.stdin?.writable) return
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
      const fresh = (await this.page.screenshot({ type: 'jpeg', quality: 92 })) as Buffer
      this.latestFrame = Buffer.from(fresh)
    } catch {
      // Keep latest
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

async function ensureCursor(page: Page): Promise<void> {
  await page
    .evaluate(() => {
      if (document.getElementById('sf-capture-cursor')) return
      const style = document.createElement('style')
      style.id = 'sf-capture-cursor-style'
      style.textContent = `
        #sf-capture-cursor {
          position: fixed; top: 0; left: 0; width: 28px; height: 28px;
          pointer-events: none; z-index: 2147483647;
          transform: translate3d(960px, 540px, 0);
          transition: transform 0.04s linear;
          filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.55));
        }
        .sf-capture-ripple {
          position: fixed; width: 34px; height: 34px; border-radius: 9999px;
          border: 2.5px solid rgba(34, 211, 238, 0.92); background: rgba(34, 211, 238, 0.22);
          pointer-events: none; z-index: 2147483646;
          transform: translate(-50%, -50%) scale(0.35); opacity: 1;
          animation: sfRipplePop 0.55s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        @keyframes sfRipplePop {
          to { transform: translate(-50%, -50%) scale(1.85); opacity: 0; }
        }
      `
      document.head.appendChild(style)
      const cursor = document.createElement('div')
      cursor.id = 'sf-capture-cursor'
      cursor.innerHTML = `<svg viewBox="0 0 28 28" width="28" height="28" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 3.5L22.5 13.8L14.3 15.8L10.8 23.8L5 3.5Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="2" stroke-linejoin="round"/></svg>`
      document.body.appendChild(cursor)
      ;(window as any).__sfCursorPos = { x: 960, y: 540 }
    })
    .catch(() => undefined)
}

async function moveCursorSmooth(page: Page, tx: number, ty: number, durationMs = 480): Promise<void> {
  await ensureCursor(page)
  const start = await page
    .evaluate(() => (window as any).__sfCursorPos || { x: 960, y: 540 })
    .catch(() => ({ x: 960, y: 540 }))
  const steps = Math.max(8, Math.round(durationMs / 25))
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
    const x = start.x + (tx - start.x) * ease
    const y = start.y + (ty - start.y) * ease
    await page.mouse.move(x, y)
    await page
      .evaluate(
        (cx: number, cy: number) => {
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
      (cx: number, cy: number) => {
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

interface ClickOpts {
  selector?: string
  textPatterns?: string[]
  ariaLabelContains?: string
  hoverOnly?: boolean
  pauseAfterMs?: number
  moveMs?: number
  withinDialog?: boolean
}

/** Zero named inner functions inside page.evaluate to stay 100% immune to tsx/esbuild keepNames __name injection. */
async function interactWith(page: Page, opts: ClickOpts): Promise<boolean> {
  const rect = await page
    .evaluate((o: ClickOpts) => {
      const root: ParentNode = o.withinDialog
        ? document.querySelector('[role="dialog"]') || document
        : document

      let found: Element | null = null

      if (o.selector) {
        found =
          Array.from(root.querySelectorAll(o.selector)).find((el) => {
            const st = window.getComputedStyle(el)
            if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false
            const r = el.getBoundingClientRect()
            return r.width > 4 && r.height > 4
          }) || null
      }

      if (!found && o.ariaLabelContains) {
        const needle = o.ariaLabelContains.toLowerCase()
        found =
          Array.from(root.querySelectorAll('[aria-label], [title]')).find((el) => {
            const st = window.getComputedStyle(el)
            if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false
            const r = el.getBoundingClientRect()
            if (r.width <= 4 || r.height <= 4) return false
            const aria = (el.getAttribute('aria-label') || '').toLowerCase()
            const title = (el.getAttribute('title') || '').toLowerCase()
            return aria.includes(needle) || title.includes(needle)
          }) || null
      }

      if (!found && o.textPatterns && o.textPatterns.length > 0) {
        const candidates = Array.from(
          root.querySelectorAll('button, a, [role="tab"], [role="radio"], [role="menuitem"], [role="option"]')
        ).filter((el) => {
          const st = window.getComputedStyle(el)
          if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false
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
    .catch(() => null)

  if (!rect) {
    console.log(`   [ui] not found: ${JSON.stringify(opts.textPatterns || opts.selector || opts.ariaLabelContains)}`)
    return false
  }

  console.log(`   [ui] ${opts.hoverOnly ? 'hover' : 'click'} "${rect.matchedText || opts.selector || ''}" @ (${Math.round(rect.x)}, ${Math.round(rect.y)})`)
  await sleep(140)
  await moveCursorSmooth(page, rect.x, rect.y, opts.moveMs ?? 480)
  if (!opts.hoverOnly) {
    await rippleAt(page, rect.x, rect.y)
    await page.mouse.click(rect.x, rect.y)
  }
  if (opts.pauseAfterMs) await sleep(opts.pauseAfterMs)
  return true
}

async function smoothScroll(page: Page, deltaY: number, durationMs = 2000): Promise<void> {
  const steps = Math.max(10, Math.round(durationMs / 45))
  const stepY = deltaY / steps
  for (let i = 0; i < steps; i++) {
    await page
      .evaluate((dy: number) => {
        const dlg = document.querySelector('[role="dialog"] .overflow-y-auto, [role="dialog"] [data-radix-scroll-area-viewport]')
        if (dlg && dlg.scrollHeight > dlg.clientHeight + 20) {
          dlg.scrollTop += dy
          return
        }
        window.scrollBy(0, dy)
      }, stepY)
      .catch(() => undefined)
    await sleep(Math.round(durationMs / steps))
  }
}

async function navigateClean(page: Page, url: string, waitMs = 2200): Promise<void> {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForNetworkIdle({ idleTime: 600, timeout: 8000 }).catch(() => undefined)
  await sleep(waitMs)
  await ensureCursor(page)
}

async function openPromoSceneInStudio(page: Page): Promise<void> {
  await interactWith(page, { textPatterns: ['Promo'], pauseAfterMs: 1200 })
  const opened = await interactWith(page, {
    selector: '[data-testid="open-promo-in-studio-btn"]',
    withinDialog: true,
    pauseAfterMs: 1800,
  })
  if (!opened) {
    await page.keyboard.press('Escape').catch(() => undefined)
    await sleep(600)
  }
}

/**
 * Inside Screening Room (`AudioGalleryPlayer`), clicks the `Promo` playback mode button
 * (adjacent to `Chapter` and `Master`) so the rendered 60s Promo displays on the cinema
 * monitor instead of an unrendered Scene 1 blank screen. Zero named inner functions.
 */
async function selectPromoInScreeningRoom(page: Page): Promise<boolean> {
  const rect = await page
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

  if (!rect) {
    console.log('   [ui] Screening Room Promo button not found or disabled')
    return false
  }

  console.log(`   [ui] click Screening Room "Promo" @ (${Math.round(rect.x)}, ${Math.round(rect.y)})`)
  await sleep(150)
  await moveCursorSmooth(page, rect.x, rect.y, 480)
  await rippleAt(page, rect.x, rect.y)
  await page.mouse.click(rect.x, rect.y)
  await sleep(1800)

  // Reliably decode & seek Promo <video> to a vivid mid-trailer frame (5.5s) — NEVER blank/0:00 fade-in!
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
  await sleep(900)
  return true
}

async function pollCondition(
  label: string,
  check: () => Promise<boolean>,
  timeoutMs = 240_000,
  intervalMs = 4000
): Promise<boolean> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (await check()) return true
    console.log(`   [poll] waiting for ${label} (${Math.round((Date.now() - started) / 1000)}s)...`)
    await sleep(intervalMs)
  }
  console.warn(`   [poll] timed out waiting for ${label}`)
  return false
}

async function recordChapter(
  page: Page,
  trackId: DeepDiveTrackId,
  chapterId: string,
  title: string,
  state: DeepDiveCaptureState,
  fn: (rec: CdpRecorder) => Promise<void>
): Promise<void> {
  const outPath = join(WORK_DIR, trackId, 'raw', `${chapterId}.mp4`)
  console.log(`\n🎬 [${trackId}/${chapterId}] ${title}`)
  const rec = new CdpRecorder(page, outPath)
  await ensureCursor(page)
  await rec.start()
  let ok = false
  try {
    await fn(rec)
    ok = true
  } finally {
    const stats = await rec.stop()
    if (ok) {
      state.chapters[chapterId] = {
        rawPath: outPath,
        durationSec: stats.durationSec,
        sizeMb: stats.sizeMb,
        capturedAt: new Date().toISOString(),
      }
      saveState(state)
      console.log(`   Saved ${outPath} (${stats.durationSec}s · ${stats.sizeMb} MB)`)
    }
  }
}

async function run(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  const state = loadState()
  const chromeBin = findChromeBinary()
  console.log(`Launching Chrome (${chromeBin}) against ${args.baseUrl}...`)

  const browser: Browser = await puppeteer.launch({
    executablePath: chromeBin,
    headless: args.headless,
    userDataDir: PROFILE_DIR,
    defaultViewport: VIEWPORT,
    args: [`--window-size=${VIEWPORT.width},${VIEWPORT.height}`, '--no-first-run', '--no-default-browser-check'],
  })

  try {
    const pages = await browser.pages()
    const page = pages[0] || (await browser.newPage())
    await page.setViewport(VIEWPORT)

    // Verify authenticated session
    await navigateClean(page, `${args.baseUrl}/dashboard/series/${args.seriesId}`, 2000)
    const email = await page
      .evaluate(async () => {
        const res = await fetch('/api/auth/session')
        const data = await res.json().catch(() => null)
        return data?.user?.email || null
      })
      .catch(() => null)
    if (!email) throw new Error('Chrome profile is not signed in on sceneflowai.studio. Run walkthrough:preflight first.')
    console.log(`✅ Authenticated as ${email}`)

    const shouldCapture = (trackId: DeepDiveTrackId, chId: string) => {
      if (!args.trackIds.includes(trackId)) return false
      if (args.chapterFilter && !args.chapterFilter.includes(chId)) return false
      if (!args.force && state.chapters[chId]?.rawPath && existsSync(state.chapters[chId].rawPath)) {
        console.log(`⏭  Skipping cached ${trackId}/${chId}`)
        return false
      }
      return true
    }

    const seriesUrl = `${args.baseUrl}/dashboard/series/${args.seriesId}`
    const blueprintUrl = `${args.baseUrl}/dashboard/studio/${args.blueprintProjectId}`
    const prodUrl = `${args.baseUrl}/dashboard/workflow/vision/${args.productionProjectId}`

    const findTitle = (id: string) =>
      DEEP_DIVE_TRACKS.flatMap((t) => t.chapters).find((c) => c.id === id)?.youtubeChapterTitle || id

    // ═════════════════════════════════════════════════════════════════════════
    // TRACK 1: AUTOMATION & 4× CONCURRENT AGENTS
    // ═════════════════════════════════════════════════════════════════════════
    if (shouldCapture('automation', 'auto-ch01-baseline-cascade')) {
      await navigateClean(page, seriesUrl, 2000)
      await recordChapter(page, 'automation', 'auto-ch01-baseline-cascade', findTitle('auto-ch01-baseline-cascade'), state, async (rec) => {
        // Series Room: Bible + Episodes
        await smoothScroll(page, 340, 1600)
        await interactWith(page, { textPatterns: ['Episodes'], pauseAfterMs: 1600 })
        await smoothScroll(page, 260, 1400)

        // Blueprint Room: Core -> Beats -> Continuity
        rec.pause()
        await navigateClean(page, blueprintUrl, 2000)
        await rec.resume()
        await interactWith(page, { textPatterns: ['Beats'], pauseAfterMs: 1600 })
        await smoothScroll(page, 300, 1600)
        await interactWith(page, { textPatterns: ['Continuity'], pauseAfterMs: 1400 })

        // Production Stage: 26-scene script with pre-populated scene/shot direction & still/clip prompts
        rec.pause()
        await navigateClean(page, prodUrl, 2200)
        await rec.resume()
        await smoothScroll(page, 460, 2200)
        await interactWith(page, { selector: '[data-testid="scene-stage-visuals"]', pauseAfterMs: 1800 })
        await smoothScroll(page, 300, 1600)
      })
    }

    if (shouldCapture('automation', 'auto-ch02-production-agent')) {
      await navigateClean(page, prodUrl, 2200)
      await recordChapter(page, 'automation', 'auto-ch02-production-agent', findTitle('auto-ch02-production-agent'), state, async () => {
        await interactWith(page, { textPatterns: ['Production Agent'], pauseAfterMs: 1800 })
        await smoothScroll(page, 240, 1400)
        // Toggle Draft (Fast) vs Final (Master)
        await interactWith(page, { textPatterns: ['Final (Master)'], withinDialog: true, pauseAfterMs: 1400 })
        await interactWith(page, { textPatterns: ['Draft (Fast)'], withinDialog: true, pauseAfterMs: 1400 })
        // Showcase Concurrent Runs 1 (Safest) -> 2 -> 4 (75% wall-clock reduction!)
        await interactWith(page, {
          selector: '[aria-label="Production Agent concurrent runs"] button:nth-child(2)',
          withinDialog: true,
          pauseAfterMs: 1300,
        })
        await interactWith(page, {
          selector: '[aria-label="Production Agent concurrent runs"] button:nth-child(4)',
          withinDialog: true,
          pauseAfterMs: 2600,
        })
        await smoothScroll(page, 260, 1800)
        await sleep(900)
        await page.keyboard.press('Escape').catch(() => undefined)
        await sleep(700)
      })
    }

    if (shouldCapture('automation', 'auto-ch03-scene-and-stage-agents')) {
      await navigateClean(page, prodUrl, 2200)
      await recordChapter(page, 'automation', 'auto-ch03-scene-and-stage-agents', findTitle('auto-ch03-scene-and-stage-agents'), state, async () => {
        await openPromoSceneInStudio(page)
        await interactWith(page, { textPatterns: ['Scene Agent'], hoverOnly: true, pauseAfterMs: 1400 })
        await interactWith(page, { selector: '[data-testid="scene-stage-sound"]', pauseAfterMs: 1600 })
        await interactWith(page, { textPatterns: ['Audio Agent'], hoverOnly: true, pauseAfterMs: 1400 })
        await interactWith(page, { textPatterns: ['Narration'], pauseAfterMs: 1400 })
        await interactWith(page, { textPatterns: ['Music'], pauseAfterMs: 1400 })
        await interactWith(page, { selector: '[data-testid="scene-stage-visuals"]', pauseAfterMs: 1600 })
        await interactWith(page, { textPatterns: ['Stills'], pauseAfterMs: 1400 })
        await interactWith(page, { textPatterns: ['Stills Agent'], hoverOnly: true, pauseAfterMs: 1200 })
        await interactWith(page, { textPatterns: ['Clips'], pauseAfterMs: 1800 })
        // Showcase Draft/Final & Standard/Creative controls in Visuals -> Clips
        await interactWith(page, { textPatterns: ['Creative'], hoverOnly: true, pauseAfterMs: 1300 })
        await interactWith(page, { textPatterns: ['Standard'], hoverOnly: true, pauseAfterMs: 1200 })
        await interactWith(page, { textPatterns: ['Clips Agent', 'Generate Clips'], hoverOnly: true, pauseAfterMs: 1500 })
        await smoothScroll(page, 380, 2000)
      })
    }

    if (shouldCapture('automation', 'auto-ch04-velocity-summary')) {
      await navigateClean(page, prodUrl, 2200)
      await recordChapter(page, 'automation', 'auto-ch04-velocity-summary', findTitle('auto-ch04-velocity-summary'), state, async () => {
        await openPromoSceneInStudio(page)
        for (const st of ['scene-stage-prep', 'scene-stage-visuals', 'scene-stage-review', 'scene-stage-deliver']) {
          await interactWith(page, { selector: `[data-testid="${st}"]`, pauseAfterMs: 1300 })
        }
        await interactWith(page, { textPatterns: ['Streams'], pauseAfterMs: 1600 })
        await interactWith(page, { textPatterns: ['Screening Room'], pauseAfterMs: 1400 })
        await selectPromoInScreeningRoom(page)
        await moveCursorSmooth(page, 960, 520, 800)
        await sleep(1600)
      })
    }

    // ═════════════════════════════════════════════════════════════════════════
    // TRACK 2: REVIEW & COLLABORATION
    // ═════════════════════════════════════════════════════════════════════════
    if (shouldCapture('review', 'rev-ch01-ar-series-blueprint')) {
      await navigateClean(page, seriesUrl, 2000)
      await recordChapter(page, 'review', 'rev-ch01-ar-series-blueprint', findTitle('rev-ch01-ar-series-blueprint'), state, async (rec) => {
        await interactWith(page, { textPatterns: ['Audience Resonance'], pauseAfterMs: 2000 })
        await smoothScroll(page, 360, 2000)
        await page.keyboard.press('Escape').catch(() => undefined)
        await sleep(800)

        rec.pause()
        await navigateClean(page, blueprintUrl, 2200)
        await rec.resume()
        await smoothScroll(page, 360, 2200)
        await interactWith(page, { textPatterns: ['Re-analyze', 'Apply', 'Blueprint Director'], hoverOnly: true, pauseAfterMs: 1800 })
        await smoothScroll(page, 260, 1600)
      })
    }

    if (shouldCapture('review', 'rev-ch02-ar-production-writers-room')) {
      await navigateClean(page, prodUrl, 2400)

      // Pre-flight ONLY if Production Stage AR is not yet persisted on this project
      const checkArPersisted = async () =>
        page
          .evaluate(async (pid: string) => {
            const res = await fetch(`/api/projects/${pid}`, { cache: 'no-store' })
            const data = await res.json().catch(() => null)
            const vp = data?.project?.metadata?.visionPhase || data?.metadata?.visionPhase || {}
            const score = vp?.audienceReview?.overallScore ?? vp?.reviews?.audience?.overallScore
            return typeof score === 'number' && score > 0
          }, args.productionProjectId)
          .catch(() => false)

      if (!(await checkArPersisted())) {
        console.log('   [ar] Triggering live Production Stage Audience Resonance analysis before recording...')
        const alreadyRunning = await page
          .evaluate(() => (document.body.innerText || '').includes('Audience Resonance analysis'))
          .catch(() => false)
        if (!alreadyRunning) {
          await interactWith(page, { textPatterns: ['Audience Resonance'], pauseAfterMs: 1500 })
        }
        await pollCondition('Production Stage AR persisted in project', checkArPersisted, 420_000, 6000)
        await navigateClean(page, prodUrl, 2600)
      }

      await recordChapter(page, 'review', 'rev-ch02-ar-production-writers-room', findTitle('rev-ch02-ar-production-writers-room'), state, async () => {
        // Click Audience Resonance (87) in Production Stage toolbar to open ScriptReviewModal cleanly
        await interactWith(page, { textPatterns: ['Audience Resonance'], pauseAfterMs: 2200 })

        // Wait up to 6s for dynamic ScriptReviewModal to hydrate cleanly
        await pollCondition(
          'Audience Analysis dialog visible',
          async () =>
            page
              .evaluate(() => Boolean(document.querySelector('[aria-labelledby="script-review-dialog-title"]')))
              .catch(() => false),
          8000,
          400
        )
        await sleep(900)

        // 1. Selections: Target audience popover
        await interactWith(page, { textPatterns: ['Target audience'], withinDialog: true, pauseAfterMs: 2400 })
        await interactWith(page, { textPatterns: ['Done'], pauseAfterMs: 900 })

        // 2. Selections: Global Filming Style & Shot Grammar popover
        await interactWith(page, {
          ariaLabelContains: 'project-wide filming style',
          withinDialog: true,
          pauseAfterMs: 2600,
        })
        // Close Filming Style popover by clicking its trigger again (keeps Audience Analysis modal open)
        await interactWith(page, {
          ariaLabelContains: 'project-wide filming style',
          withinDialog: true,
          pauseAfterMs: 900,
        })

        // 3. Overview tab (Overall Resonance Score 87 + Dimensional Analysis Radar Chart + Target Demographic)
        await interactWith(page, {
          selector: '[aria-labelledby="script-review-dialog-title"] [role="tab"]:nth-child(1)',
          pauseAfterMs: 1800,
        })
        await smoothScroll(page, 380, 2000)
        await sleep(1100)
        await smoothScroll(page, -380, 800)

        // 4. Analysis tab (Strengths, Improvements & AI Feedback)
        await interactWith(page, {
          selector: '[aria-labelledby="script-review-dialog-title"] [role="tab"]:nth-child(2)',
          pauseAfterMs: 2000,
        })
        await smoothScroll(page, 460, 2200)
        await sleep(1100)
        await smoothScroll(page, -460, 800)

        // 5. Scene Breakdown & Director (57/57) + expand Options -> Global Director Note
        await interactWith(page, {
          selector: '[aria-labelledby="script-review-dialog-title"] [role="tab"]:nth-child(3)',
          pauseAfterMs: 1200,
        })
        // Reset modal scroll to top so Scene Director Agent header, Options button, and bulk selectors sit cleanly in view
        await page
          .evaluate(() => {
            const dlg = document.querySelector('[aria-labelledby="script-review-dialog-title"]')
            if (!dlg) return
            dlg.querySelectorAll('.overflow-y-auto, [data-radix-scroll-area-viewport]').forEach((el) => {
              el.scrollTop = 0
            })
          })
          .catch(() => undefined)
        await sleep(1400)

        // Click "Options" inside Scene Director Agent header to expand Revision Depth & Global Director Note!
        await interactWith(page, {
          textPatterns: ['Options'],
          withinDialog: true,
          pauseAfterMs: 1200,
        })
        // Click into the Global Director Note textarea so its focus border highlights clearly on camera
        await interactWith(page, {
          selector: '[aria-labelledby="script-review-dialog-title"] textarea',
          pauseAfterMs: 3200,
        })

        // Scroll smoothly down into the per-scene Scene Breakdown & Director cards (Scene 1, Scene 2, checkboxes, Direct Scene)
        await smoothScroll(page, 460, 2200)
        await sleep(2200)
        await smoothScroll(page, 380, 1800)
        await sleep(1600)
      })
    }

    if (shouldCapture('review', 'rev-ch03-flowdirector-visual-review')) {
      await navigateClean(page, prodUrl, 2200)
      await recordChapter(page, 'review', 'rev-ch03-flowdirector-visual-review', findTitle('rev-ch03-flowdirector-visual-review'), state, async () => {
        await openPromoSceneInStudio(page)
        await interactWith(page, { selector: '[data-testid="scene-stage-review"]', pauseAfterMs: 2200 })
        // Hover Stills | Clips | Scene tabs and Quality Bar (Social | Creator | Cinema)
        await interactWith(page, { textPatterns: ['Stills'], hoverOnly: true, pauseAfterMs: 900 })
        await interactWith(page, { textPatterns: ['Clips'], hoverOnly: true, pauseAfterMs: 900 })
        await interactWith(page, { textPatterns: ['Social'], hoverOnly: true, pauseAfterMs: 800 })
        await interactWith(page, { textPatterns: ['Cinema'], hoverOnly: true, pauseAfterMs: 900 })
        // Scroll smoothly through 5-dimension visual breakdown, shot-by-shot scores & one-click Shot Director pickup!
        await smoothScroll(page, 520, 2800)
        await sleep(1200)
        await smoothScroll(page, 460, 2600)
        await sleep(1400)
      })
    }

    if (shouldCapture('review', 'rev-ch04-collaboration-sharing')) {
      await navigateClean(page, seriesUrl, 2000)
      await recordChapter(page, 'review', 'rev-ch04-collaboration-sharing', findTitle('rev-ch04-collaboration-sharing'), state, async (rec) => {
        // Series Room: Share Series Room
        await smoothScroll(page, 780, 2200)
        await sleep(1400)

        // Blueprint Room: Collaborate tab
        rec.pause()
        await navigateClean(page, blueprintUrl, 2200)
        await rec.resume()
        await interactWith(page, { textPatterns: ['Collaborate'], pauseAfterMs: 2200 })
        await smoothScroll(page, 260, 1600)

        // Production Stage: Screening Room -> click Promo (non-blank!) -> Share dialog
        rec.pause()
        await navigateClean(page, prodUrl, 2200)
        await rec.resume()
        await interactWith(page, { textPatterns: ['Screening Room'], pauseAfterMs: 1500 })
        await selectPromoInScreeningRoom(page)
        await sleep(1200)
        await interactWith(page, { textPatterns: ['Share'], pauseAfterMs: 2400 })
        await sleep(1200)
        await page.keyboard.press('Escape').catch(() => undefined)
        await sleep(800)
      })
    }

    // ═════════════════════════════════════════════════════════════════════════
    // TRACK 3: DIRECTOR CONTROL & PRODUCTION MIXER
    // ═════════════════════════════════════════════════════════════════════════
    if (shouldCapture('director', 'dir-ch01-macro-directors')) {
      await navigateClean(page, seriesUrl, 2000)
      await recordChapter(page, 'director', 'dir-ch01-macro-directors', findTitle('dir-ch01-macro-directors'), state, async (rec) => {
        // Series Director (with Voice Dictation mic)
        await interactWith(page, { textPatterns: ['Series Director'], pauseAfterMs: 2200 })
        await smoothScroll(page, 260, 1500)
        await page.keyboard.press('Escape').catch(() => undefined)
        await sleep(700)

        // Blueprint Director
        rec.pause()
        await navigateClean(page, blueprintUrl, 2000)
        await rec.resume()
        await interactWith(page, { textPatterns: ['Blueprint Director'], pauseAfterMs: 2200 })
        await smoothScroll(page, 240, 1500)
        await page.keyboard.press('Escape').catch(() => undefined)
        await sleep(700)

        // Scene Director on Production Stage
        rec.pause()
        await navigateClean(page, prodUrl, 2200)
        await rec.resume()
        await interactWith(page, { textPatterns: ['Scene Director'], pauseAfterMs: 2400 })
        await smoothScroll(page, 240, 1600)
        await page.keyboard.press('Escape').catch(() => undefined)
        await sleep(800)
      })
    }

    if (shouldCapture('director', 'dir-ch02-shot-director-craft')) {
      await navigateClean(page, prodUrl, 2200)
      await recordChapter(page, 'director', 'dir-ch02-shot-director-craft', findTitle('dir-ch02-shot-director-craft'), state, async () => {
        await openPromoSceneInStudio(page)
        await interactWith(page, { selector: '[data-testid="scene-stage-visuals"]', pauseAfterMs: 1500 })
        await interactWith(page, { textPatterns: ['Clips'], pauseAfterMs: 1600 })
        await smoothScroll(page, 240, 1200)
        const openedShotDir = await interactWith(page, {
          textPatterns: ['Shot Director'],
          ariaLabelContains: 'Shot Director',
          pauseAfterMs: 2400,
        })
        if (openedShotDir) {
          await smoothScroll(page, 380, 2400)
          await sleep(1000)
          await smoothScroll(page, 380, 2200)
          await sleep(1200)
          await page.keyboard.press('Escape').catch(() => undefined)
          await sleep(800)
        } else {
          await interactWith(page, { textPatterns: ['Stills'], pauseAfterMs: 1600 })
          await interactWith(page, { textPatterns: ['Shot Director'], pauseAfterMs: 2400 })
          await smoothScroll(page, 380, 2200)
        }
      })
    }

    if (shouldCapture('director', 'dir-ch03-production-mixer')) {
      await navigateClean(page, prodUrl, 2200)
      await recordChapter(page, 'director', 'dir-ch03-production-mixer', findTitle('dir-ch03-production-mixer'), state, async () => {
        await openPromoSceneInStudio(page)
        await interactWith(page, { selector: '[data-testid="scene-stage-deliver"]', pauseAfterMs: 1800 })
        await interactWith(page, { textPatterns: ['Mixer'], pauseAfterMs: 3600 })
        await smoothScroll(page, 360, 1800)
        await interactWith(page, { textPatterns: ['Audio Tracks'], pauseAfterMs: 2200 })
        await smoothScroll(page, 340, 2000)
        await interactWith(page, { textPatterns: ['Shots & Cuts'], pauseAfterMs: 2200 })
        await interactWith(page, { textPatterns: ['Text & Languages'], pauseAfterMs: 2000 })
        await sleep(1000)
      })
    }

    if (shouldCapture('director', 'dir-ch04-balance-automation-and-control')) {
      await navigateClean(page, prodUrl, 2200)
      await recordChapter(page, 'director', 'dir-ch04-balance-automation-and-control', findTitle('dir-ch04-balance-automation-and-control'), state, async () => {
        await openPromoSceneInStudio(page)
        await interactWith(page, { textPatterns: ['Scene Director'], hoverOnly: true, pauseAfterMs: 1300 })
        await interactWith(page, { textPatterns: ['Scene Agent'], hoverOnly: true, pauseAfterMs: 1300 })
        await interactWith(page, { textPatterns: ['Production Agent'], hoverOnly: true, pauseAfterMs: 1300 })
        await interactWith(page, { textPatterns: ['Screening Room'], pauseAfterMs: 1500 })
        await selectPromoInScreeningRoom(page)
        await moveCursorSmooth(page, 960, 540, 1000)
        await sleep(1800)
      })
    }

    console.log('\n🎉 All Deep-Dive live captures finished! Next step:')
    console.log('   npx tsx scripts/produce-deep-dive-walkthroughs.ts --publish-blob')
  } finally {
    await browser.close().catch(() => undefined)
  }
}

run().catch((err) => {
  console.error('\n❌ Deep-dive capture failed:', err)
  process.exit(1)
})

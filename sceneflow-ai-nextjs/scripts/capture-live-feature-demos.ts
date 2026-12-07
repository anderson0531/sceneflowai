#!/usr/bin/env npx tsx
/**
 * Automated Option-A Live App Screen Capture Producer for SceneFlow Landing Page (`#key-features`).
 *
 * Drives real Google Chrome against live production (`https://sceneflowai.studio` — never localhost),
 * lets you sign in once interactively into a persistent local profile (`.tmp-capture-profile`),
 * records razor-sharp 1920x1080 30fps silent screen captures with a smooth virtual cursor & click
 * ripple for all 9 Live Walkthrough Chapters, and optionally masters them immediately with studio
 * voiceover + ducked background score via `scripts/produce-live-feature-demos.ts`.
 *
 * Usage:
 *   npx tsx scripts/capture-live-feature-demos.ts
 *   npx tsx scripts/capture-live-feature-demos.ts --project 00000000-0000-4000-8000-000000000003
 *   npx tsx scripts/capture-live-feature-demos.ts --inspect-only
 *   npx tsx scripts/capture-live-feature-demos.ts --chapters clips-flowdirector,mixer-screening,global-localization
 */

import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ffmpegStatic from 'ffmpeg-static'
import puppeteer, { type Browser, type CDPSession, type Page } from 'puppeteer-core'
import { LIVE_FEATURE_DEMOS, type LiveFeatureDemoId } from '../src/config/landing/liveFeatureDemos'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const PROFILE_DIR = join(ROOT, '.tmp-capture-profile')
const RAW_DIR = join(ROOT, 'scripts', 'raw-feature-captures')
const FFMPEG = ffmpegStatic && existsSync(ffmpegStatic) ? ffmpegStatic : 'ffmpeg'

const DEFAULT_BASE_URL = 'https://www.sceneflowai.studio'
const DEFAULT_PROJECT_ID = '00000000-0000-4000-8000-000000000003'
const FALLBACK_MOTION_PROJECT_ID = '00000000-0000-4000-8000-000000000001'
const VIEWPORT = { width: 1920, height: 1080 } as const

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

function parseArgs(argv: string[]) {
  const get = (flag: string) => {
    const idx = argv.indexOf(flag)
    return idx >= 0 ? argv[idx + 1] : undefined
  }
  const has = (flag: string) => argv.includes(flag)
  const rawChapters = get('--chapters')
  const chapters = rawChapters
    ? (rawChapters
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean) as LiveFeatureDemoId[])
    : LIVE_FEATURE_DEMOS.map((d) => d.id)

  return {
    baseUrl: (get('--base-url') || DEFAULT_BASE_URL).replace(/\/$/, ''),
    projectId: get('--project') || DEFAULT_PROJECT_ID,
    seriesId: get('--series') || null,
    chapters,
    inspectOnly: has('--inspect-only'),
    prepareMedia: has('--prepare-media'),
    headless: has('--headless'),
    skipMaster: has('--skip-master'),
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Wall-clock 30fps CDP Screencast -> ffmpeg-static H.264 MP4 recorder.
 * Repeating the latest JPEG frame at steady 30fps guarantees rock-solid real-time
 * pacing even during quiet UI reading pauses.
 */
class CdpScreenRecorder {
  private cdp: CDPSession | null = null
  private ffmpeg: ChildProcess | null = null
  private latestFrame: Buffer | null = null
  private timer: NodeJS.Timeout | null = null
  private writing = false
  private stopped = false
  private frameCount = 0
  private readonly outPath: string

  constructor(private readonly page: Page, outPath: string) {
    this.outPath = outPath
  }

  async start(): Promise<void> {
    mkdirSync(dirname(this.outPath), { recursive: true })
    this.cdp = await this.page.createCDPSession()

    // Seed with an immediate screenshot so frame #1 is guaranteed crisp before any interaction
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

    let ffmpegErr = ''
    this.ffmpeg.stderr?.on('data', (chunk) => {
      ffmpegErr += chunk.toString()
      if (ffmpegErr.length > 4000) ffmpegErr = ffmpegErr.slice(-4000)
    })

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
      if (this.stopped || this.writing || !this.latestFrame || !this.ffmpeg?.stdin?.writable) return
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

  async stop(): Promise<{ durationSec: number; sizeMb: string }> {
    this.stopped = true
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

/**
 * Injects a sleek macOS-style virtual pointer + soft cyan click ripple into the page
 * so viewers can follow every navigation, hover, and click cleanly.
 */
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
}

/**
 * Finds a visible interactive element by CSS selector, aria-label, or text match,
 * glides the virtual cursor to its center, shows a click ripple, and clicks it.
 */
async function interactWith(page: Page, opts: ClickTargetOptions): Promise<boolean> {
  const rect = await page
    .evaluate((o: ClickTargetOptions) => {
      function isVisible(el: Element): boolean {
        const style = window.getComputedStyle(el)
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
          return false
        }
        const r = el.getBoundingClientRect()
        return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < window.innerHeight
      }

      let found: Element | null = null

      if (o.selector) {
        const all = Array.from(document.querySelectorAll(o.selector))
        found = all.find(isVisible) || null
      }

      if (!found && o.ariaLabelContains) {
        const needle = o.ariaLabelContains.toLowerCase()
        const all = Array.from(document.querySelectorAll('[aria-label], [title]'))
        found =
          all.find((el) => {
            if (!isVisible(el)) return false
            const aria = (el.getAttribute('aria-label') || '').toLowerCase()
            const title = (el.getAttribute('title') || '').toLowerCase()
            return aria.includes(needle) || title.includes(needle)
          }) || null
      }

      if (!found && o.textPatterns && o.textPatterns.length > 0) {
        const candidates = Array.from(
          document.querySelectorAll(
            'button, a, [role="tab"], [role="menuitem"], [role="option"], [cmdk-item]'
          )
        ).filter(isVisible)

        for (const rawPattern of o.textPatterns) {
          const needle = rawPattern.toLowerCase()
          // Exact match first, then startsWith, then includes
          found =
            candidates.find((el) => (el.textContent || '').trim().toLowerCase() === needle) ||
            candidates.find((el) => (el.textContent || '').trim().toLowerCase().startsWith(needle)) ||
            candidates.find((el) => (el.textContent || '').trim().toLowerCase().includes(needle)) ||
            null
          if (found) break
        }
      }

      if (!found) return null
      found.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
      const r = found.getBoundingClientRect()
      return {
        x: Math.max(12, Math.min(window.innerWidth - 12, r.left + r.width / 2)),
        y: Math.max(12, Math.min(window.innerHeight - 12, r.top + r.height / 2)),
      }
    }, opts)
    .catch(() => null)

  if (!rect) return false

  await sleep(180)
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

async function smoothScrollPage(
  page: Page,
  totalDeltaY: number,
  durationMs = 2600,
  scrollableSelector?: string
): Promise<void> {
  const steps = Math.max(12, Math.round(durationMs / 45))
  const deltaPerStep = totalDeltaY / steps
  for (let i = 0; i < steps; i++) {
    await page
      .evaluate(
        (dy, sel) => {
          if (sel) {
            const container = document.querySelector(sel)
            if (container) {
              container.scrollTop += dy
              return
            }
          }
          // Prefer an open dialog's scrollable body if a modal is active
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

async function dismissOnboardingAndOverlays(page: Page): Promise<void> {
  // Dismiss any first-run "Skip tour" / "Continue in Background" / welcome modals
  for (let attempt = 0; attempt < 3; attempt++) {
    const dismissed = await page
      .evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button'))
        const target = buttons.find((b) => {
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
    if (!dismissed) break
    await sleep(600)
  }
}

async function navigateClean(page: Page, url: string, waitMs = 3000): Promise<void> {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 })
  await page.waitForNetworkIdle({ idleTime: 600, timeout: 6000 }).catch(() => undefined)
  await sleep(waitMs)
  await dismissOnboardingAndOverlays(page)
  await ensureStudioCursor(page)
}

/**
 * Option A Authentication: opens live `https://sceneflowai.studio` in visible Chrome
 * using a persistent profile so the user signs in once manually (supports Google/2FA/email)
 * with zero credentials ever written to disk or code.
 */
async function ensureAuthenticatedOptionA(page: Page, baseUrl: string): Promise<void> {
  console.log(`\nChecking authentication on ${baseUrl}...`)
  await navigateClean(page, `${baseUrl}/dashboard/projects`, 2500)

  const checkSession = async (): Promise<{ authenticated: boolean; email?: string }> => {
    return page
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
  }

  let status = await checkSession()
  if (status.authenticated) {
    console.log(`✅ Already authenticated as ${status.email || 'user'}`)
    return
  }

  await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => undefined)

  // Show a helpful non-intrusive banner inside Chrome so the user knows what to do
  await page
    .evaluate(() => {
      const existing = document.getElementById('sf-option-a-banner')
      if (existing) return
      const banner = document.createElement('div')
      banner.id = 'sf-option-a-banner'
      banner.style.cssText =
        'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#0f172a;color:#e2e8f0;border:1px solid #22d3ee;border-radius:12px;padding:10px 18px;font:600 13px/1.4 system-ui,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,0.45);'
      banner.textContent =
        'SceneFlow Capture Ready — Sign in once in this Chrome window. Automated recording begins automatically once signed in.'
      document.body.appendChild(banner)
    })
    .catch(() => undefined)

  console.log('\n════════════════════════════════════════════════════════════════════')
  console.log('  ACTION REQUIRED (Option A): Sign in inside the opened Chrome window')
  console.log('  Waiting up to 5 minutes for authentication to complete...')
  console.log('════════════════════════════════════════════════════════════════════\n')

  const deadline = Date.now() + 5 * 60 * 1000
  while (Date.now() < deadline) {
    await sleep(2000)
    status = await checkSession()
    if (status.authenticated) {
      await page
        .evaluate(() => document.getElementById('sf-option-a-banner')?.remove())
        .catch(() => undefined)
      console.log(`✅ Signed in as ${status.email || 'user'}! Taking over automatically...`)
      await sleep(1500)
      return
    }
  }
  throw new Error('Timed out waiting for Option A sign-in in Chrome.')
}

interface ProjectInspection {
  projectId: string
  title: string
  seriesId: string | null
  characterCount: number
  locationCount: number
  propCount: number
  sceneCount: number
  scenesWithKeyframes: number
  scenesWithClips: number
  clipCount: number
  bestClipSceneIndex: number
  bestKeyframeSceneIndex: number
  dubLanguages: string[]
  bestSeriesId: string | null
  bestSeriesTitle: string | null
  topScenes: Array<{
    index: number
    id: string
    heading: string
    beats: number
    beatKeyframes: number
    clips: number
    dubs: string[]
  }>
  normalProjects: Array<{ id: string; title: string; scenes: number }>
}

async function inspectProjectAndSeries(
  page: Page,
  projectId: string,
  explicitSeriesId: string | null
): Promise<ProjectInspection> {
  return page.evaluate(
    async (pid: string, forcedSeriesId: string | null) => {
      function fetchJson(url: string) {
        const ctrl = new AbortController()
        const t = setTimeout(() => ctrl.abort(), 55000)
        return fetch(url, { signal: ctrl.signal })
          .then((r) => r.json())
          .catch(() => null)
          .finally(() => clearTimeout(t))
      }
      const [projRes, prodRes, seriesRes, listRes] = await Promise.all([
        fetchJson(`/api/projects/${pid}?lite=true`),
        fetchJson(`/api/projects/${pid}/production`),
        fetchJson(`/api/series?summary=1&pageSize=20`),
        fetchJson(`/api/projects?summary=1&pageSize=20`),
      ])

      const project = projRes?.project || {}
      const meta = project?.metadata || {}
      const vp = meta?.visionPhase || {}
      const scenes: any[] = vp?.script?.script?.scenes || vp?.scenes || []
      const prodScenes: Record<string, any> = prodRes?.production?.scenes || {}

      let scenesWithKeyframes = 0
      let scenesWithClips = 0
      let clipCount = 0
      let bestClipSceneIndex = 0
      let bestClipSceneCount = 0
      let bestKeyframeSceneIndex = 0
      let bestKeyframeCount = 0
      const dubLangSet = new Set<string>(['en'])
      const topScenes: Array<{
        index: number
        id: string
        heading: string
        beats: number
        beatKeyframes: number
        clips: number
        dubs: string[]
      }> = []

      scenes.forEach((sc: any, idx: number) => {
        const sceneId = sc?.id || `scene-${idx + 1}`
        const beats: any[] = Array.isArray(sc?.beats) ? sc.beats : []
        const kfCount =
          beats.filter(
            (b: any) =>
              b?.imageUrl ||
              b?.startFrameUrl ||
              b?.storyboardImageUrl ||
              b?.stillUrl ||
              b?.frameUrl
          ).length + (sc?.imageUrl ? 1 : 0)
        if (kfCount > 0) scenesWithKeyframes++
        if (kfCount > bestKeyframeCount) {
          bestKeyframeCount = kfCount
          bestKeyframeSceneIndex = idx
        }

        // Check production segments & rendered clips
        const prod = prodScenes[sceneId] || prodScenes[`scene-${idx + 1}`] || {}
        const segs: any[] = Array.isArray(prod?.segments) ? prod.segments : []
        const scClips =
          segs.filter(
            (s: any) =>
              s?.activeAssetUrl ||
              s?.videoUrl ||
              (Array.isArray(s?.takes) && s.takes.length > 0)
          ).length + beats.filter((b: any) => b?.videoUrl || b?.clipUrl).length
        if (scClips > 0) {
          scenesWithClips++
          clipCount += scClips
          if (scClips > bestClipSceneCount) {
            bestClipSceneCount = scClips
            bestClipSceneIndex = idx
          }
        }

        const scDubs = new Set<string>()
        for (const key of ['dialogueAudio', 'narrationAudio', 'audioTracks', 'languageStreams']) {
          const obj = sc?.[key]
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            for (const lang of Object.keys(obj)) {
              if (lang.length >= 2 && lang.length <= 10) {
                dubLangSet.add(lang)
                scDubs.add(lang)
              }
            }
          }
        }

        if (idx < 5 || kfCount > 0 || scClips > 0) {
          topScenes.push({
            index: idx + 1,
            id: sceneId,
            heading: String(sc?.heading || `Scene ${idx + 1}`).slice(0, 48),
            beats: beats.length,
            beatKeyframes: kfCount,
            clips: scClips,
            dubs: Array.from(scDubs),
          })
        }
      })

      if (meta?.finalCut?.streams && Array.isArray(meta.finalCut.streams)) {
        for (const st of meta.finalCut.streams) {
          if (st?.language) dubLangSet.add(String(st.language))
        }
      }

      const seriesList: any[] = Array.isArray(seriesRes?.series) ? seriesRes.series : []
      let bestSeriesId: string | null = forcedSeriesId || project?.series_id || meta?.seriesId || null
      let bestSeriesTitle: string | null = null
      if (!bestSeriesId && seriesList.length > 0) {
        const sorted = [...seriesList].sort((a, b) => (b.episodeCount || 0) - (a.episodeCount || 0))
        bestSeriesId = sorted[0]?.id || null
        bestSeriesTitle = sorted[0]?.title || null
      } else if (bestSeriesId) {
        bestSeriesTitle = seriesList.find((s) => s.id === bestSeriesId)?.title || null
      }

      const normalProjects = (Array.isArray(listRes?.projects) ? listRes.projects : [])
        .slice(0, 8)
        .map((p: any) => ({
          id: p.id,
          title: p.title,
          scenes: Number(p.metadata?.sceneCount || 0),
        }))

      return {
        projectId: pid,
        title: project?.title || pid,
        seriesId: project?.series_id || meta?.seriesId || null,
        characterCount: Array.isArray(vp?.characters) ? vp.characters.length : 0,
        locationCount: Array.isArray(vp?.references?.locationReferences)
          ? vp.references.locationReferences.length
          : 0,
        propCount: Array.isArray(vp?.references?.objectReferences)
          ? vp.references.objectReferences.length
          : 0,
        sceneCount: scenes.length,
        scenesWithKeyframes,
        scenesWithClips,
        clipCount,
        bestClipSceneIndex,
        bestKeyframeSceneIndex,
        dubLanguages: Array.from(dubLangSet),
        bestSeriesId,
        bestSeriesTitle,
        topScenes,
        normalProjects,
      }
    },
    projectId,
    explicitSeriesId
  )
}

async function waitForVisionLoaded(page: Page): Promise<void> {
  await page
    .waitForFunction(
      () => {
        const text = document.body?.innerText || ''
        const stillBusy =
          text.includes('Loading project') ||
          text.includes('Loading Production Stage') ||
          text.includes('Writing Script') ||
          text.includes('Drafting story outline') ||
          text.includes('Polishing dialogue')
        if (stillBusy) return false
        return (
          text.includes('Continuity') &&
          (text.includes('Stills') || text.includes('Clips') || text.includes('Production Agent'))
        )
      },
      { timeout: 110000 }
    )
    .catch(() => undefined)
  await sleep(1800)
  await dismissOnboardingAndOverlays(page)
  await sleep(800)
  await ensureStudioCursor(page)
}

async function ensureVisionPageOpen(
  page: Page,
  baseUrl: string,
  targetProjectId: string
): Promise<void> {
  const targetUrl = `${baseUrl}/dashboard/workflow/vision/${targetProjectId}`
  const currentUrl = page.url()
  if (currentUrl.includes(`/dashboard/workflow/vision/${targetProjectId}`)) {
    // Close any open modal/drawer cleanly so we start fresh without reloading 7.6MB JSON
    await page.keyboard.press('Escape').catch(() => undefined)
    await sleep(400)
    await page.keyboard.press('Escape').catch(() => undefined)
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })).catch(() => undefined)
    await sleep(600)
    await ensureStudioCursor(page)
    return
  }
  await navigateClean(page, targetUrl, 2000)
  await waitForVisionLoaded(page)
}

async function recordChapter(
  page: Page,
  chapterId: LiveFeatureDemoId,
  fn: () => Promise<void>
): Promise<void> {
  const outPath = join(RAW_DIR, `${chapterId}.mp4`)
  console.log(`\n🎬 Recording chapter: ${chapterId} → ${outPath}`)
  const recorder = new CdpScreenRecorder(page, outPath)
  await recorder.start()
  try {
    await fn()
  } finally {
    const result = await recorder.stop()
    console.log(`   ✅ Saved raw capture: ${chapterId}.mp4 (${result.durationSec}s, ${result.sizeMb} MB)`)
  }
}

async function captureAllChapters(args: {
  page: Page
  baseUrl: string
  inspection: ProjectInspection
  chapters: LiveFeatureDemoId[]
}) {
  const { page, baseUrl, inspection, chapters } = args
  const pid = inspection.projectId
  const motionPid = inspection.clipCount > 0 ? pid : FALLBACK_MOTION_PROJECT_ID
  const seriesTargetUrl = inspection.bestSeriesId
    ? `${baseUrl}/dashboard/series/${inspection.bestSeriesId}`
    : `${baseUrl}/dashboard/series`

  for (const chapterId of chapters) {
    if (chapterId === 'series-bible') {
      await navigateClean(page, seriesTargetUrl, 3500)
      await recordChapter(page, 'series-bible', async () => {
        // 0:00-0:12: Hold on Series Room overview, season tabs & episode slate
        await moveCursorSmooth(page, 640, 260, 700)
        await sleep(3200)
        await smoothScrollPage(page, 420, 4000)
        await sleep(2800)
        await smoothScrollPage(page, -420, 2200)

        // 0:12-0:25: Open Series Bible / Continuity tab
        await interactWith(page, {
          textPatterns: ['Series Bible', 'Continuity', 'Reference Library', 'Cast & Bible'],
          pauseAfterMs: 3200,
        })
        await smoothScrollPage(page, 380, 3800)
        await sleep(3200)
        await smoothScrollPage(page, -380, 2000)

        // 0:25-0:37: Open Series Resonance / Series Director
        const openedRes = await interactWith(page, {
          textPatterns: ['Audience Resonance', 'Resonance', 'Series Review'],
          pauseAfterMs: 4200,
        })
        if (!openedRes) await sleep(3500)
        await interactWith(page, {
          textPatterns: ['Series Director', 'Refine', 'Episodes'],
          pauseAfterMs: 4200,
        })

        // 0:37-0:46: Hover an episode launch CTA
        await interactWith(page, {
          textPatterns: ['Continue Project', 'Open in Blueprint', 'Start Project', 'Launch Episode'],
          hoverOnly: true,
          pauseAfterMs: 4500,
        })
        await sleep(2500)
      })
    } else if (chapterId === 'blueprint-lock') {
      await navigateClean(page, `${baseUrl}/dashboard/studio/${pid}`, 3000)
      await dismissOnboardingAndOverlays(page)
      // Wait for the full Film Treatment (7.6MB project JSON) to hydrate so "Start Your Project" is gone
      await page
        .waitForFunction(
          () => {
            const txt = document.body?.innerText || ''
            return (
              !txt.includes('Welcome to Blueprint Room') &&
              !txt.includes('Start Your Project') &&
              (txt.includes('Treatment') ||
                txt.includes('Beats') ||
                txt.includes('Act ') ||
                txt.includes('Go to Production') ||
                txt.includes('Synopsis'))
            )
          },
          { timeout: 85000 }
        )
        .catch(() => undefined)
      await dismissOnboardingAndOverlays(page)
      await sleep(1800)
      await recordChapter(page, 'blueprint-lock', async () => {
        // 0:00-0:13: Film Treatment & beat sheet scroll
        await moveCursorSmooth(page, 720, 300, 700)
        await sleep(3600)
        await smoothScrollPage(page, 760, 5600)
        await sleep(3200)
        await smoothScrollPage(page, -760, 2600)

        // 0:13-0:25: Click Cast / Locations / Props / Visual Style tabs
        await interactWith(page, { textPatterns: ['Cast', 'Characters'], pauseAfterMs: 4200 })
        await interactWith(page, { textPatterns: ['Locations', 'Sets'], pauseAfterMs: 3800 })
        await interactWith(page, { textPatterns: ['Props', 'Art Style', 'Treatment'], pauseAfterMs: 4000 })

        // 0:25-0:36: Audience Resonance & Blueprint Director
        await interactWith(page, {
          textPatterns: ['Resonance', 'Audience Resonance'],
          pauseAfterMs: 5200,
        })
        await interactWith(page, {
          textPatterns: ['Blueprint Director', 'Refine', 'Collaborate'],
          pauseAfterMs: 4800,
        })

        // 0:36-0:44: Highlight Production Stage handoff CTA
        await interactWith(page, {
          textPatterns: ['Go to Production Stage', 'Production Stage', 'Start Production'],
          hoverOnly: true,
          pauseAfterMs: 5200,
        })
        await sleep(2200)
      })
    } else if (chapterId === 'continuity-library') {
      await ensureVisionPageOpen(page, baseUrl, pid)
      await recordChapter(page, 'continuity-library', async () => {
        // 0:00-0:16: Open Continuity Library dialog (toolbar button) -> Cast tab
        await interactWith(page, {
          textPatterns: ['Continuity', 'Continuity Library', 'Reference Library'],
          pauseAfterMs: 4500,
        })
        await interactWith(page, { textPatterns: ['Cast', 'Characters'], pauseAfterMs: 4200 })
        await smoothScrollPage(page, 380, 4400)
        await sleep(4200)

        // 0:16-0:30: Highlight Character Name Unifier / Cast stoplights
        await interactWith(page, {
          textPatterns: ['Fix Names', 'Unify character names', 'Unify', 'Library Agent', 'Voice'],
          hoverOnly: true,
          pauseAfterMs: 5600,
        })
        await smoothScrollPage(page, -380, 2400)
        await sleep(4400)

        // 0:30-0:44: Switch to Locations tab + Set Versions
        await interactWith(page, { textPatterns: ['Locations', 'Sets'], pauseAfterMs: 5200 })
        await smoothScrollPage(page, 420, 5200)
        await sleep(5000)

        // 0:44-1:03: Switch to Props tab + scene badges & Prop Variations
        await interactWith(page, { textPatterns: ['Props', 'Objects'], pauseAfterMs: 5200 })
        await smoothScrollPage(page, 480, 5600)
        await interactWith(page, {
          textPatterns: ['Prop Variations', 'Add variation', 'Variations'],
          hoverOnly: true,
          pauseAfterMs: 5400,
        })
        await sleep(4600)
      })
    } else if (chapterId === 'beat-first-production') {
      await ensureVisionPageOpen(page, baseUrl, pid)
      await recordChapter(page, 'beat-first-production', async () => {
        // 0:00-0:14: Expanded Scene screenplay + Direction / beat breakdown
        await interactWith(page, { textPatterns: ['Direction', 'Script'], pauseAfterMs: 3200 })
        await moveCursorSmooth(page, 680, 360, 700)
        await sleep(3400)
        await smoothScrollPage(page, 520, 4800)
        await sleep(3000)
        await smoothScrollPage(page, -400, 2400)

        // 0:14-0:29: Open Stills tab + Direct Shot showing bound references
        await interactWith(page, { textPatterns: ['Stills', 'Storyboard'], pauseAfterMs: 4200 })
        await interactWith(page, {
          textPatterns: ['Direct Shot', 'Direct Beat', 'Edit Direction'],
          pauseAfterMs: 6000,
        })
        await smoothScrollPage(page, 280, 3400)
        await sleep(3400)
        await page.keyboard.press('Escape')
        await sleep(1400)

        // 0:29-0:41: Inspect Start / End Keyframe pair
        await smoothScrollPage(page, 340, 3800)
        await interactWith(page, {
          textPatterns: ['End Frame', 'Start Frame', 'Fullscreen', 'Compare'],
          hoverOnly: true,
          pauseAfterMs: 4500,
        })

        // 0:41-0:52: Launch Screening Room / Animatic preview
        await interactWith(page, {
          textPatterns: ['Screening Room', 'Preview', 'Animatic', 'Play'],
          pauseAfterMs: 8000,
        })
        await sleep(3000)
      })
    } else if (chapterId === 'clips-flowdirector') {
      await ensureVisionPageOpen(page, baseUrl, motionPid)
      await recordChapter(page, 'clips-flowdirector', async () => {
        // 0:00-0:15: Open Clips tab & click Play directly inside the Clip Preview
        await interactWith(page, { textPatterns: ['Clips'], pauseAfterMs: 2200 })
        // Click the big play button or Play Scene so motion video plays live right away!
        const played = await interactWith(page, {
          textPatterns: ['Play Scene', 'Play'],
          pauseAfterMs: 800,
        })
        if (!played) {
          await moveCursorSmooth(page, 900, 610, 450)
          await rippleAt(page, 900, 610)
          await page.mouse.click(900, 610)
        }
        await page
          .evaluate(() => {
            const vids = Array.from(document.querySelectorAll('video'))
            for (const v of vids) {
              v.muted = true
              v.loop = true
              void v.play().catch(() => undefined)
            }
          })
          .catch(() => undefined)
        await sleep(10500)

        // 0:15-0:26: Multi-take selector pills (v1 / v2)
        await interactWith(page, {
          textPatterns: ['v1', 'Take 1', 'v2', 'Take 2'],
          pauseAfterMs: 3600,
        })
        await interactWith(page, {
          textPatterns: ['v2', 'Take 2'],
          pauseAfterMs: 3600,
        })
        await smoothScrollPage(page, 280, 3000)
        await sleep(2200)

        // 0:26-0:36: Open Production Agent modal briefly
        await interactWith(page, {
          textPatterns: ['Production Agent'],
          pauseAfterMs: 6200,
        })
        await page.keyboard.press('Escape')
        await sleep(1400)

        // 0:36-0:46: Open FlowDirector tab showing continuity & pacing audit
        await interactWith(page, {
          textPatterns: ['FlowDirector', 'Scene Review'],
          pauseAfterMs: 5200,
        })
        await smoothScrollPage(page, 340, 3400)
        await sleep(2800)
      })
    } else if (chapterId === 'mixer-screening') {
      await ensureVisionPageOpen(page, baseUrl, motionPid)
      await recordChapter(page, 'mixer-screening', async () => {
        // 0:00-0:15: Open Mixer tab showing Dialogue, Narration, SFX, Music tracks
        await interactWith(page, { textPatterns: ['Mixer', 'Audio Mixer'], pauseAfterMs: 4000 })
        await smoothScrollPage(page, 300, 3600)
        await sleep(4000)

        // 0:15-0:29: Show + Add Language (70+ Audio Dubs) and Streams tab
        await interactWith(page, {
          textPatterns: ['+ Add Language', 'Add Language'],
          pauseAfterMs: 3600,
        })
        await smoothScrollPage(page, 220, 2200)
        await page.keyboard.press('Escape')
        await sleep(600)
        await interactWith(page, { textPatterns: ['Streams', 'Language Streams'], pauseAfterMs: 4200 })
        await smoothScrollPage(page, 280, 3200)
        await interactWith(page, {
          textPatterns: ['Spanish', 'Español', 'Japanese', '日本語', 'French', 'English'],
          hoverOnly: true,
          pauseAfterMs: 3500,
        })

        // 0:29-0:41: Open Screening Room player & play assembled cut
        await interactWith(page, {
          textPatterns: ['Screening Room', 'Preview', 'Share Screening Room'],
          pauseAfterMs: 3200,
        })
        await page
          .evaluate(() => {
            const vids = Array.from(document.querySelectorAll('video'))
            for (const v of vids) {
              v.muted = true
              void v.play().catch(() => undefined)
            }
          })
          .catch(() => undefined)
        await sleep(7500)

        // 0:41-0:51: Review Notes / Export controls
        await interactWith(page, {
          textPatterns: ['Notes', 'Feedback', 'Export', 'Publish', 'Share'],
          hoverOnly: true,
          pauseAfterMs: 5500,
        })
        await sleep(2500)
      })
    } else if (chapterId === 'producer-ops') {
      await navigateClean(page, `${baseUrl}/dashboard/producer`, 2000)
      // Wait for Producer & Team Studio telemetry strip and folder tabs to finish loading
      await page
        .waitForFunction(
          () => {
            const txt = document.body?.innerText || ''
            return (
              txt.includes('Studio Team Roster') ||
              txt.includes('Invite & Delegate') ||
              txt.includes('Commercial Addendum')
            )
          },
          { timeout: 60000 }
        )
        .catch(() => undefined)
      await sleep(1800)
      await recordChapter(page, 'producer-ops', async () => {
        // 0:00-0:15: Telemetry strip & Brand & Legal preview
        await moveCursorSmooth(page, 620, 250, 700)
        await sleep(3800)
        await interactWith(page, { textPatterns: ['Brand & Legal', 'Branding'], pauseAfterMs: 4200 })
        await smoothScrollPage(page, 360, 3400)
        await smoothScrollPage(page, -360, 1800)

        // 0:15-0:32: Team & Seats (RBAC, delegation, 14-language Locale Auto-Routing)
        await interactWith(page, { textPatterns: ['Team & Seats', 'Team'], pauseAfterMs: 4000 })
        await smoothScrollPage(page, 540, 4800)
        await sleep(4200)
        await smoothScrollPage(page, -540, 2000)

        // 0:32-0:46: Client Intake & Continuity Quarantine
        await interactWith(page, { textPatterns: ['Client Intake', 'Intake'], pauseAfterMs: 3800 })
        await interactWith(page, {
          textPatterns: ['Continuity & Quarantine', 'Quarantine'],
          pauseAfterMs: 5500,
        })
        await smoothScrollPage(page, 280, 2600)

        // 0:46-1:02: Jump into Clients & Agency Ops (/dashboard/clients)
        await navigateClean(page, `${baseUrl}/dashboard/clients`, 2200)
        await sleep(3200)
        await interactWith(page, { textPatterns: ['Blueprint Funnel', 'Funnel'], pauseAfterMs: 3200 })
        await interactWith(page, { textPatterns: ['PM Scorecard', 'Scorecard'], pauseAfterMs: 3200 })
        await interactWith(page, { textPatterns: ['Storage Hygiene', 'Storage'], pauseAfterMs: 3200 })
      })
    } else if (chapterId === 'studio-academy') {
      await ensureVisionPageOpen(page, baseUrl, pid)
      await recordChapter(page, 'studio-academy', async () => {
        // 0:00-0:16: Open Press-? JIT Coach Screen Map drawer
        await moveCursorSmooth(page, 1780, 34, 700)
        const clickedHelp = await interactWith(page, {
          ariaLabelContains: 'help',
          textPatterns: ['?'],
          pauseAfterMs: 3200,
        })
        if (!clickedHelp) {
          await page.keyboard.press('?')
          await sleep(3200)
        }
        await sleep(5500)

        // 0:16-0:31: Scroll 60-second checklist & hover 1-click actions
        await smoothScrollPage(page, 420, 5000)
        await sleep(5200)
        await page.keyboard.press('Escape')
        await sleep(1500)

        // 0:31-0:56: Navigate to Studio Academy (/dashboard/help)
        await navigateClean(page, `${baseUrl}/dashboard/help`, 2500)
        await sleep(4500)
        await smoothScrollPage(page, 540, 5200)
        await sleep(3800)
        await interactWith(page, {
          textPatterns: ['Continuity', 'Producer', 'Series', 'Start Course', 'Open'],
          pauseAfterMs: 6500,
        })
      })
    } else if (chapterId === 'global-localization') {
      // Pre-load Production Stage BEFORE recording starts so zero loading spinner appears
      await ensureVisionPageOpen(page, baseUrl, motionPid)
      await recordChapter(page, 'global-localization', async () => {
        // Helper to switch the top-bar 14-language Interface Language picker
        const switchHeaderLocale = async (targetLabel: string, holdMs: number) => {
          const opened = await interactWith(page, {
            ariaLabelContains: 'interface language',
            pauseAfterMs: 1100,
          })
          if (!opened) return false
          const picked = await interactWith(page, {
            textPatterns: [targetLabel],
            pauseAfterMs: holdMs,
          })
          return picked
        }

        // 0:00-0:13: Open top-bar 14-Language Studio UI switcher right on Production Stage
        await moveCursorSmooth(page, 1740, 36, 700)
        await interactWith(page, {
          ariaLabelContains: 'interface language',
          pauseAfterMs: 4200,
        })
        await sleep(2200)

        // 0:13-0:28: Live UI translation across Spanish -> Japanese -> Arabic (full RTL mirror!) -> English
        await interactWith(page, { textPatterns: ['Español'], pauseAfterMs: 4800 })
        await switchHeaderLocale('日本語', 4800)
        await switchHeaderLocale('العربية', 5600)
        await switchHeaderLocale('English', 2600)

        // 0:28-0:40: Navigate to Settings -> Language (UI Language vs. Story Language independence)
        await navigateClean(page, `${baseUrl}/dashboard/settings`, 2200)
        await interactWith(page, { textPatterns: ['Language', 'Languages'], pauseAfterMs: 3200 })
        await smoothScrollPage(page, 380, 3600)
        await sleep(3200)

        // 0:40-0:54: Show Multiple Synchronized Audio Dubs inside Streams (fast back navigation or Glass Ledger)
        await page.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => undefined)
        await sleep(2400)
        await ensureStudioCursor(page)
        await interactWith(page, { textPatterns: ['Streams', 'Language Streams'], pauseAfterMs: 5500 })
        await smoothScrollPage(page, 240, 2600)
        await sleep(2500)
      })
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const chromePath = findChromeBinary()
  mkdirSync(PROFILE_DIR, { recursive: true })
  mkdirSync(RAW_DIR, { recursive: true })

  console.log('\n🎥 SceneFlow Automated Live App Screen Capture Producer (Option A)')
  console.log(`   Target URL: ${args.baseUrl}`)
  console.log(`   Project ID: ${args.projectId}`)
  console.log(`   Chapters:   ${args.chapters.join(', ')}`)
  console.log(`   Chrome:     ${chromePath}`)

  const browser: Browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: args.headless,
    userDataDir: PROFILE_DIR,
    defaultViewport: { ...VIEWPORT, deviceScaleFactor: 1 },
    args: [
      `--window-size=${VIEWPORT.width},${VIEWPORT.height + 90}`,
      '--force-device-scale-factor=1',
      '--disable-infobars',
      '--disable-notifications',
      '--no-first-run',
      '--no-default-browser-check',
      '--autoplay-policy=no-user-gesture-required',
    ],
  })

  try {
    const pages = await browser.pages()
    const page = pages[0] || (await browser.newPage())
    // Guard against tsx/esbuild keepNames helper (`__name`) inside serialized page.evaluate callbacks
    await page.evaluateOnNewDocument('window.__name = function(fn) { return fn; }')
    await page.setViewport({ ...VIEWPORT, deviceScaleFactor: 1 })
    const emu = await page.createCDPSession()
    await emu.send('Emulation.setDeviceMetricsOverride', {
      width: VIEWPORT.width,
      height: VIEWPORT.height,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await emu.detach().catch(() => undefined)

    await ensureAuthenticatedOptionA(page, args.baseUrl)

    const inspection = args.inspectOnly
      ? await inspectProjectAndSeries(page, args.projectId, args.seriesId)
      : {
          projectId: args.projectId,
          title: args.projectId,
          seriesId: args.seriesId,
          characterCount: 0,
          locationCount: 0,
          propCount: 0,
          sceneCount: 0,
          scenesWithKeyframes: 0,
          scenesWithClips: 0,
          clipCount: 0,
          bestClipSceneIndex: 0,
          bestKeyframeSceneIndex: 0,
          dubLanguages: ['en', 'es'],
          bestSeriesId: args.seriesId,
          bestSeriesTitle: null,
          topScenes: [],
          normalProjects: [],
        }

    if (args.inspectOnly) {
      console.log('\n📊 Live Project & Series Inspection:')
      console.log(`   Project:    ${inspection.title} (${inspection.projectId})`)
      console.log(`   Continuity: ${inspection.characterCount} cast · ${inspection.locationCount} locations · ${inspection.propCount} props`)
      console.log(`   Scenes:     ${inspection.sceneCount} total · ${inspection.scenesWithKeyframes} with keyframes · ${inspection.scenesWithClips} with motion clips (${inspection.clipCount} clips)`)
      console.log(`   Audio Dubs: ${inspection.dubLanguages.join(', ')}`)
      console.log(`   Series:     ${inspection.bestSeriesTitle || 'Auto'} (${inspection.bestSeriesId || 'list view'})`)
      console.log('   Scene Details:', JSON.stringify(inspection.topScenes, null, 2))
      console.log('   Normal Projects:', JSON.stringify(inspection.normalProjects, null, 2))
      console.log('\n✅ Inspection complete (--inspect-only).')
      return
    }

    await captureAllChapters({
      page,
      baseUrl: args.baseUrl,
      inspection,
      chapters: args.chapters,
    })
  } finally {
    await browser.close().catch(() => undefined)
  }

  if (!args.skipMaster) {
    console.log('\n🎞️  Mastering captured videos with automated VO + ducked background music...')
    const masterArgs = ['tsx', 'scripts/produce-live-feature-demos.ts', '--force-video']
    if (args.chapters.length === 1) {
      masterArgs.push('--id', args.chapters[0])
    } else {
      masterArgs.push('--all')
    }
    const res = spawnSync('npx', masterArgs, { cwd: ROOT, stdio: 'inherit' })
    if (res.status !== 0) {
      throw new Error(`Mastering failed with exit code ${res.status}`)
    }
  }

  console.log('\n✅ All requested Live App Walkthrough videos captured and mastered!')
}

main().catch((err) => {
  console.error('\n❌ Capture failed:', err instanceof Error ? err.message : err)
  process.exit(1)
})
